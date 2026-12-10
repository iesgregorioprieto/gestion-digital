import { createClient } from '@supabase/supabase-js';
import { verificarSesion, esDirectivo, COOKIE } from '@/lib/sesion';
import { claveServidor } from '@/lib/claveServidor';
import {
  INVENTARIO_ABIERTO, entraEnPruebas, ESTADOS, INCIDENCIAS, hojasDe, hoyMadrid, cantidadValida, INVENTARIO_RECURSO, esInventarioDeAula,
} from '@/lib/inventario';

export const dynamic = 'force-dynamic';

/**
 * INVENTARIO DEL CENTRO
 *
 *   · Jefe/a de departamento: solo los bienes de SU departamento (el de su
 *     ficha en profesores). Revisa, cambia la dependencia y da de alta.
 *     No da de baja: lo propone marcando 🗑 o ✘.
 *   · Responsable de un aula especial (Aula ATECA, Aula del Futuro): el
 *     inventario de su aula, con lo mismo que un jefe. Sale del responsable
 *     del recurso en «Aulas Diversificadas y Materiales» (reserva_recursos).
 *   · Equipo directivo (Secretaría): todos los bienes, incluidos los de
 *     departamento NULL (Aula ATECA, Aula del Futuro, Aulas Althia,
 *     Cafetería). Además da de baja y traspasa.
 *   · Nadie borra filas: las bajas se registran, no se borran.
 *
 * Todo el filtrado por departamento se hace AQUÍ con la sesión firmada;
 * el navegador no decide nada. Las tablas están cerradas a la clave
 * pública: todo pasa por esta ruta con la clave de servicio.
 *
 * REVISIÓN POR AÑO NATURAL (como la contabilidad): hay una revisión abierta
 * («2026») en inventario_campanas. Todas las marcas van a ella. En diciembre
 * Secretaría la cierra (función SQL inventario_cerrar): se guarda la foto
 * del inventario en inventario_archivo y se abre sola la siguiente («2027»).
 * La columna «curso» de inventario_revisiones guarda el nombre de la revisión.
 *
 * Mientras INVENTARIO_ABIERTO (lib/inventario.js) sea false, solo entra
 * el equipo directivo.
 */

const BIENES = 'inventario_bienes';
const REVISIONES = 'inventario_revisiones';
const CAMPANAS = 'inventario_campanas';
const ARCHIVO = 'inventario_archivo';
const TROZO = 1000;

function supa() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    claveServidor(),
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

async function sesionDe(request) {
  const secreto = process.env.SESSION_SECRET;
  if (!secreto) return null;
  const m = (request.headers.get('cookie') || '').match(new RegExp(`${COOKIE}=([^;]+)`));
  if (!m) return null;
  return verificarSesion(m[1], secreto);
}

const rolesDe = p => Array.isArray(p?.rol) ? p.rol : [];
const nombreDe = p => p ? `${p.nombre || ''} ${p.apellidos || ''}`.trim() : '';
const texto = (v, max = 500) => String(v ?? '').trim().slice(0, max);

/** Mensaje claro si aún no se han ejecutado los SQL del inventario */
function errorBD(error) {
  const msg = error?.message || String(error || '');
  if (/propiedad|cedente|cesion_desde|cesion_hasta/i.test(msg) && /column|columna/i.test(msg)) {
    return Response.json({ error: 'Falta ejecutar en Supabase supabase/inventario_cedidos.sql (bienes cedidos).' }, { status: 500 });
  }
  if (/inventario_campanas|inventario_archivo|inventario_cerrar/i.test(msg) && /does not exist|no existe|Could not find|schema cache/i.test(msg)) {
    return Response.json({ error: 'Falta ejecutar en Supabase supabase/inventario_revisiones_anuales.sql (revisiones por año).' }, { status: 500 });
  }
  if (/does not exist|no existe|Could not find the table|schema cache/i.test(msg) && /inventario_/i.test(msg)) {
    return Response.json({ error: 'Faltan las tablas del inventario: ejecuta en Supabase inventario_01_tablas.sql y los cuatro de datos.' }, { status: 500 });
  }
  return Response.json({ error: msg }, { status: 500 });
}

/** Lee todas las filas, de 1000 en 1000 (Supabase no da más de una vez) */
async function todas(construir) {
  const filas = [];
  for (let desde = 0; ; desde += TROZO) {
    const { data, error } = await construir().range(desde, desde + TROZO - 1);
    if (error) throw error;
    filas.push(...(data || []));
    if (!data || data.length < TROZO) break;
  }
  return filas;
}

/** La revisión abierta («2026») */
async function revisionAbierta(sb) {
  const { data, error } = await sb.from(CAMPANAS).select('nombre').eq('abierta', true);
  if (error) throw error;
  if (!data?.length) throw new Error('No hay ninguna revisión de inventario abierta.');
  return data[0].nombre;
}

/** La última revisión cerrada (para enseñar cómo quedó cada bien), o null */
async function revisionAnterior(sb) {
  const { data, error } = await sb.from(CAMPANAS).select('nombre')
    .eq('abierta', false).order('cerrada_at', { ascending: false }).limit(1);
  if (error) throw error;
  return data?.[0]?.nombre || null;
}

/** Revisiones del curso de esos bienes, en tandas para no alargar la URL */
async function revisionesDe(sb, ids, curso) {
  const out = [];
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await sb.from(REVISIONES).select('*')
      .eq('curso', curso).in('bien_id', ids.slice(i, i + 150));
    if (error) throw error;
    out.push(...(data || []));
  }
  return out;
}

/** Inventarios de aula especial de los que es responsable (por su correo) */
async function aulasDe(sb, yo) {
  const email = (yo?.email || '').toLowerCase();
  if (!email) return [];
  const ids = Object.values(INVENTARIO_RECURSO);
  const { data, error } = await sb.from('reserva_recursos').select('id, responsable_email').in('id', ids);
  if (error) return [];
  const mios = new Set((data || []).filter(r => (r.responsable_email || '').toLowerCase() === email).map(r => r.id));
  return Object.entries(INVENTARIO_RECURSO).filter(([, id]) => mios.has(id)).map(([inv]) => inv);
}

/** Quién es y qué puede: { yo, directivo, jefe, departamento, aulas } o { error } */
async function perfilDe(sb, sesion) {
  const { data } = await sb.from('profesores')
    .select('id, nombre, apellidos, email, departamento, rol').eq('id', sesion.id);
  const yo = (data || [])[0] || null;
  const directivo = esDirectivo(sesion);
  const jefe = rolesDe(yo).includes('jefe_departamento') && !!yo?.departamento;
  const aulas = directivo ? [] : await aulasDe(sb, yo);

  if (!INVENTARIO_ABIERTO && !entraEnPruebas(sesion.rol)) {
    return { error: 'El módulo de inventario está en pruebas y todavía no está abierto.', status: 403 };
  }
  if (!directivo && !jefe && !aulas.length) {
    return { error: 'El inventario es para jefes de departamento, responsables de aulas especiales y el equipo directivo.', status: 403 };
  }
  return { yo, directivo, jefe, aulas, departamento: (jefe || directivo) ? (yo?.departamento || '') : '' };
}

/**
 * ¿Puede tocar este bien? Directivo: todos. Jefe: los de su departamento.
 * Responsable de aula: los del inventario de su aula.
 */
const puedeConBien = (p, bien) => p.directivo
  || (p.jefe && !!bien?.departamento && bien.departamento === p.departamento)
  || p.aulas.includes(bien?.inventario);

/**
 * Datos de propiedad que vienen del formulario. null = propio. Lanza un
 * error con mensaje si falta el cedente.
 */
function datosCesion(datos) {
  if (datos.propiedad !== 'cedido') return { propiedad: 'propio', cedente: null, cesion_desde: null, cesion_hasta: null };
  const cedente = texto(datos.cedente, 200);
  if (!cedente) throw Object.assign(new Error('Indica quién lo cede'), { status: 400 });
  const fecha = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null;
  const desde = fecha(datos.cesion_desde), hasta = fecha(datos.cesion_hasta);
  if (desde && hasta && hasta < desde) throw Object.assign(new Error('La fecha de fin de la cesión es anterior a la de inicio'), { status: 400 });
  return { propiedad: 'cedido', cedente, cesion_desde: desde, cesion_hasta: hasta };
}

/** Inventarios que existen, con su departamento y cuántos bienes tienen */
async function listaInventarios(sb) {
  // Con propiedad (bienes cedidos); si aún no se ha ejecutado inventario_cedidos.sql, sin ella
  let filas;
  try {
    filas = await todas(() => sb.from(BIENES).select('id, inventario, departamento, quedan, fecha_alta, fecha_baja, propiedad, cesion_hasta').order('id'));
  } catch (e) {
    if (!/propiedad|cesion_hasta/i.test(e?.message || '')) throw e;
    filas = await todas(() => sb.from(BIENES).select('id, inventario, departamento, quedan, fecha_alta, fecha_baja').order('id'));
  }
  const mapa = new Map();
  for (const b of filas) {
    const inv = mapa.get(b.inventario) || { inventario: b.inventario, departamento: b.departamento, total: 0, en_uso: 0 };
    inv.total++;
    if (Number(b.quedan) > 0) inv.en_uso++;
    if (!inv.departamento && b.departamento) inv.departamento = b.departamento;
    mapa.set(b.inventario, inv);
  }
  // Aulas especiales sin inventario anterior (Aula de Emprendimiento): salen
  // vacías para que su responsable o Secretaría empiecen dando altas
  for (const nombre of Object.keys(INVENTARIO_RECURSO)) {
    if (!mapa.has(nombre)) mapa.set(nombre, { inventario: nombre, departamento: null, total: 0, en_uso: 0, nuevo: true });
  }
  return { inventarios: [...mapa.values()].sort((a, b) => a.inventario.localeCompare(b.inventario, 'es')), filas };
}

/** Inventarios que esta persona puede abrir */
async function misInventarios(sb, p) {
  const { inventarios } = await listaInventarios(sb);
  if (p.directivo) return inventarios;
  const mios = p.jefe ? inventarios.filter(i => i.departamento === p.departamento) : [];
  // Departamento sin bienes todavía (Geografía e Historia): empieza dando altas
  if (p.jefe && !mios.length) mios.push({ inventario: p.departamento, departamento: p.departamento, total: 0, en_uso: 0, nuevo: true });
  // Y las aulas especiales de las que es responsable
  return [...mios, ...inventarios.filter(i => p.aulas.includes(i.inventario))];
}

async function bienDe(sb, id) {
  const { data, error } = await sb.from(BIENES).select('*').eq('id', id);
  if (error) throw error;
  return (data || [])[0] || null;
}

// ─────────────────────────────────────────────────────────────────────
// LECTURA
//   ?accion=inicio                     → perfil, curso e inventarios que puede abrir
//   ?accion=bienes&inventario=X        → bienes de ese inventario + su revisión del curso
//   ?accion=resumen                    → (directivo) una fila por inventario
//   ?accion=tramitar                   → (directivo) bienes con ⚠ 🗑 ✘ ↪ del curso
//   ?accion=exportar&inventario=X|*    → (directivo) para el PDF y el CSV
// ─────────────────────────────────────────────────────────────────────
export async function GET(request) {
  try {
    const sesion = await sesionDe(request);
    if (!sesion?.id) return Response.json({ error: 'sin_sesion' }, { status: 401 });

    const sb = supa();
    const p = await perfilDe(sb, sesion);
    if (p.error) return Response.json({ error: p.error }, { status: p.status });

    const params = new URL(request.url).searchParams;
    const accion = params.get('accion') || 'inicio';
    const curso = await revisionAbierta(sb);

    if (accion === 'inicio') {
      return Response.json({
        curso,
        directivo: p.directivo,
        jefe: p.jefe,
        departamento: p.departamento,
        aulas: p.aulas,
        nombre: nombreDe(p.yo),
        enPruebas: !INVENTARIO_ABIERTO,
        inventarios: await misInventarios(sb, p),
      });
    }

    if (accion === 'bienes') {
      const inventario = texto(params.get('inventario'), 200);
      if (!inventario) return Response.json({ error: 'Falta el inventario' }, { status: 400 });

      let bienes = await todas(() => sb.from(BIENES).select('*')
        .eq('inventario', inventario).order('hoja').order('orden').order('id'));
      // Cada uno recibe solo lo suyo, pida lo que pida
      if (!p.directivo && !p.aulas.includes(inventario)) {
        const ajeno = !p.jefe
          || bienes.some(b => b.departamento !== p.departamento)
          || (!bienes.length && inventario !== p.departamento);
        if (ajeno) return Response.json({ error: 'Ese inventario no es de tu departamento' }, { status: 403 });
      }
      const ids = bienes.map(b => b.id);
      const revs = await revisionesDe(sb, ids, curso);
      const porBien = Object.fromEntries(revs.map(r => [r.bien_id, r]));
      // Cómo quedó cada bien en la revisión anterior, para ir más rápido
      const anterior = await revisionAnterior(sb);
      const previas = anterior ? Object.fromEntries((await revisionesDe(sb, ids, anterior)).map(r => [r.bien_id, r.estado])) : {};
      bienes = bienes.map(b => ({ ...b, revision: porBien[b.id] || null, anterior: previas[b.id] || null }));
      return Response.json({ curso, anterior, inventario, bienes });
    }

    // ── Lo que sigue es de Secretaría / equipo directivo ──
    if (!p.directivo) return Response.json({ error: 'Solo Secretaría y el equipo directivo' }, { status: 403 });

    if (accion === 'resumen') {
      const { inventarios, filas } = await listaInventarios(sb);
      const revs = await todas(() => sb.from(REVISIONES).select('id, bien_id, estado').eq('curso', curso).order('id'));
      const estadoDe = Object.fromEntries(revs.map(r => [r.bien_id, r.estado]));
      const res = Object.fromEntries(inventarios.map(i => [i.inventario, {
        inventario: i.inventario, departamento: i.departamento, en_uso: 0, revisados: 0,
        correcto: 0, averiado: 0, baja: 0, no_esta: 0, traspasado: 0,
        pendientes: 0, altas: 0, bajas: 0, cedidos: 0, cesion_vencida: 0,
      }]));
      const hoy = hoyMadrid();
      // Año de la revisión: altas y bajas registradas ese año
      const anio = /^\d{4}$/.test(curso) ? curso : String(new Date().getFullYear());
      for (const b of filas) {
        const r = res[b.inventario];
        if (String(b.fecha_alta || '').startsWith(anio)) r.altas++;
        if (String(b.fecha_baja || '').startsWith(anio)) r.bajas++;
        if (Number(b.quedan) <= 0) continue;
        r.en_uso++;
        if (b.propiedad === 'cedido') {
          r.cedidos++;
          if (b.cesion_hasta && b.cesion_hasta < hoy) r.cesion_vencida++;
        }
        const e = estadoDe[b.id];
        if (e && ESTADOS[e]) { r.revisados++; r[e]++; }
        if (e && INCIDENCIAS.includes(e) && e !== 'averiado') r.pendientes++;   // 🗑 ✘ ↪ sin tramitar
      }
      const { data: campanas, error: ec } = await sb.from(CAMPANAS).select('*').order('nombre', { ascending: false });
      if (ec) throw ec;
      return Response.json({ curso, anio, resumen: Object.values(res), campanas: campanas || [] });
    }

    // Foto archivada de una revisión cerrada (para el informe y el CSV)
    if (accion === 'archivo') {
      const campana = texto(params.get('campana'), 20);
      const inventario = texto(params.get('inventario'), 200);
      const { data: c, error: ec } = await sb.from(CAMPANAS).select('*').eq('nombre', campana).eq('abierta', false);
      if (ec) throw ec;
      if (!c?.length) return Response.json({ error: 'Esa revisión no está cerrada' }, { status: 400 });
      const filas = await todas(() => {
        let q = sb.from(ARCHIVO).select('*').eq('campana', campana);
        if (inventario && inventario !== '*') q = q.eq('inventario', inventario);
        return q.order('inventario').order('hoja').order('orden').order('id');
      });
      // Mismo formato que «exportar»: la revisión dentro de cada bien
      const bienes = filas.map(f => ({ ...f, id: f.bien_id ?? f.id, revision: f.estado ? { estado: f.estado, destino: f.destino } : null }));
      return Response.json({ campana: c[0], bienes });
    }

    if (accion === 'tramitar') {
      const revs = await todas(() => sb.from(REVISIONES).select('*')
        .eq('curso', curso).in('estado', INCIDENCIAS).order('id'));
      const ids = revs.map(r => r.bien_id);
      const bienes = [];
      for (let i = 0; i < ids.length; i += 150) {
        const { data, error } = await sb.from(BIENES).select('*').in('id', ids.slice(i, i + 150));
        if (error) throw error;
        bienes.push(...(data || []));
      }
      const porId = Object.fromEntries(bienes.map(b => [b.id, b]));
      const lista = revs
        .filter(r => porId[r.bien_id])
        .map(r => ({ ...porId[r.bien_id], revision: r }))
        .sort((a, b) => a.inventario.localeCompare(b.inventario, 'es') || a.hoja - b.hoja || a.orden - b.orden);
      return Response.json({ curso, bienes: lista });
    }

    if (accion === 'exportar') {
      const inventario = texto(params.get('inventario'), 200);
      const bienes = await todas(() => {
        let q = sb.from(BIENES).select('*');
        if (inventario && inventario !== '*') q = q.eq('inventario', inventario);
        return q.order('inventario').order('hoja').order('orden').order('id');
      });
      const revs = await todas(() => sb.from(REVISIONES).select('id, bien_id, estado, destino').eq('curso', curso).order('id'));
      const porBien = Object.fromEntries(revs.map(r => [r.bien_id, r]));
      return Response.json({ curso, bienes: bienes.map(b => ({ ...b, revision: porBien[b.id] || null })) });
    }

    return Response.json({ error: 'Acción desconocida' }, { status: 400 });
  } catch (e) {
    if (e?.status) return Response.json({ error: e.message }, { status: e.status });
    return errorBD(e);
  }
}

// ─────────────────────────────────────────────────────────────────────
// ESCRITURA
//   revisar · quitar · dependencia · alta · baja (directivo) · traspasar (directivo)
// ─────────────────────────────────────────────────────────────────────
export async function POST(request) {
  try {
    const sesion = await sesionDe(request);
    if (!sesion?.id) return Response.json({ error: 'sin_sesion' }, { status: 401 });

    const sb = supa();
    const p = await perfilDe(sb, sesion);
    if (p.error) return Response.json({ error: p.error }, { status: p.status });

    const { accion, bien_id, datos = {} } = await request.json();
    const curso = await revisionAbierta(sb);
    const hoy = hoyMadrid();

    // ─── Cerrar la revisión del año (Secretaría, en diciembre) ───
    // Guarda la foto, la deja cerrada y abre la siguiente. Todo o nada.
    if (accion === 'cerrar') {
      if (!p.directivo) return Response.json({ error: 'La revisión la cierra Secretaría' }, { status: 403 });
      if (String(datos.nombre || '') !== curso) {
        return Response.json({ error: `La revisión abierta es la ${curso}. Recarga la página.` }, { status: 409 });
      }
      const { data, error } = await sb.rpc('inventario_cerrar', {
        p_nombre: curso, p_profesor: sesion.id, p_profesor_nombre: nombreDe(p.yo) || null,
      });
      if (error) throw error;
      return Response.json({ ok: true, cerrada: curso, abierta: data });
    }

    // ─── «✔ Todo lo demás sigue igual» (una hoja) ───
    // Marca como correctos, en la revisión abierta, los bienes en uso que en
    // la revisión anterior estaban correctos y este año aún no tienen marca.
    // No toca los que el año pasado tenían incidencia ni las altas nuevas.
    if (accion === 'confirmar_igual') {
      const inventario = texto(datos.inventario, 200);
      const hoja = Number(datos.hoja);
      const anterior = await revisionAnterior(sb);
      if (!anterior) return Response.json({ error: 'Todavía no hay una revisión anterior con la que comparar' }, { status: 400 });
      const deHoja = await todas(() => sb.from(BIENES).select('id, inventario, departamento, quedan')
        .eq('inventario', inventario).eq('hoja', hoja).order('id'));
      if (deHoja.some(b => !puedeConBien(p, b))) return Response.json({ error: 'Ese inventario no es de tu departamento' }, { status: 403 });
      const ids = deHoja.filter(b => Number(b.quedan) > 0).map(b => b.id);
      const yaMarcados = new Set((await revisionesDe(sb, ids, curso)).map(r => r.bien_id));
      const aMarcar = (await revisionesDe(sb, ids, anterior))
        .filter(r => r.estado === 'correcto' && !yaMarcados.has(r.bien_id)).map(r => r.bien_id);
      const ahora = new Date().toISOString();   // marca de tiempo, no una fecha del calendario
      const guardadas = [];
      for (let i = 0; i < aMarcar.length; i += 500) {
        const { data, error } = await sb.from(REVISIONES).upsert(aMarcar.slice(i, i + 500).map(bien_id => ({
          bien_id, curso, estado: 'correcto', destino: null,
          profesor_id: sesion.id, profesor_nombre: nombreDe(p.yo) || null, updated_at: ahora,
        })), { onConflict: 'bien_id,curso', ignoreDuplicates: true }).select('*');
        if (error) throw error;
        guardadas.push(...(data || []));
      }
      return Response.json({ ok: true, n: guardadas.length, revisiones: guardadas });
    }

    // ─── Alta de un bien nuevo ───
    if (accion === 'alta') {
      const inventario = texto(datos.inventario, 200);
      const hoja = Number(datos.hoja);
      const denominacion = texto(datos.denominacion, 1000);
      const cantidad = Number(datos.cantidad);
      const fecha = /^\d{4}-\d{2}-\d{2}$/.test(datos.fecha_alta || '') ? datos.fecha_alta : hoy;
      if (!inventario) return Response.json({ error: 'Falta el inventario' }, { status: 400 });
      let conHoja8 = [];
      if (hoja === 8) {
        const { data: h8, error: e0 } = await sb.from(BIENES).select('id').eq('inventario', inventario).eq('hoja', 8).limit(1);
        if (e0) throw e0;
        if (h8?.length) conHoja8 = [8];
      }
      if (!hojasDe(inventario, conHoja8).some(h => h.n === hoja)) return Response.json({ error: 'Elige la hoja' }, { status: 400 });
      if (!denominacion) return Response.json({ error: 'Escribe la denominación' }, { status: 400 });
      if (!cantidadValida(cantidad)) return Response.json({ error: 'La cantidad no es válida' }, { status: 400 });
      if (fecha > hoy) return Response.json({ error: 'La fecha de alta no puede ser futura' }, { status: 400 });

      // Departamento del inventario: el que ya tienen sus bienes
      const { data: muestra, error: e1 } = await sb.from(BIENES).select('departamento').eq('inventario', inventario).limit(1);
      if (e1) throw e1;
      let departamento;
      if (muestra?.length) departamento = muestra[0].departamento;
      else if (esInventarioDeAula(inventario)) departamento = null;   // aula especial que empieza de cero
      else if (p.directivo) departamento = datos.departamento ? texto(datos.departamento, 100) : null;
      else departamento = p.departamento;   // inventario nuevo de su departamento

      const esSuAula = p.aulas.includes(inventario);
      if (!p.directivo && !esSuAula && (!p.jefe || departamento !== p.departamento || (!muestra?.length && inventario !== p.departamento))) {
        return Response.json({ error: 'Solo puedes dar de alta en el inventario de tu departamento o de tu aula' }, { status: 403 });
      }

      const { data: ult, error: e2 } = await sb.from(BIENES).select('orden')
        .eq('inventario', inventario).eq('hoja', hoja).order('orden', { ascending: false }).limit(1);
      if (e2) throw e2;
      const orden = Number(ult?.[0]?.orden || 0) + 1;

      const cesion = datosCesion(datos);
      const { data, error } = await sb.from(BIENES).insert([{
        ...(cesion.propiedad === 'cedido' ? cesion : {}),
        inventario, departamento, hoja, orden, denominacion,
        dependencia: texto(datos.dependencia, 200) || null,
        cantidad,
        fecha_alta: fecha,
        anio_alta: Number(fecha.slice(0, 4)),
        cantidad_baja: 0,
        observaciones: texto(datos.observaciones, 2000) || null,
        creado_por: sesion.id,
      }]).select('*');
      if (error) throw error;
      return Response.json({ ok: true, bien: { ...data[0], revision: null } });
    }

    // A partir de aquí todas trabajan sobre un bien existente
    if (!bien_id) return Response.json({ error: 'Falta el bien' }, { status: 400 });
    const bien = await bienDe(sb, bien_id);
    if (!bien) return Response.json({ error: 'No existe ese bien' }, { status: 404 });
    if (!puedeConBien(p, bien)) return Response.json({ error: 'Ese bien no es de tu departamento' }, { status: 403 });
    const enUso = Number(bien.quedan) > 0;

    // ─── Marcar la revisión del curso ───
    if (accion === 'revisar') {
      const estado = String(datos.estado || '');
      if (!ESTADOS[estado]) return Response.json({ error: 'Estado no válido' }, { status: 400 });
      if (!enUso) return Response.json({ error: 'Ese bien está dado de baja' }, { status: 400 });
      const destino = texto(datos.destino, 300);
      if (estado === 'traspasado' && !destino) return Response.json({ error: 'Indica adónde se ha traspasado' }, { status: 400 });

      const { data, error } = await sb.from(REVISIONES).upsert([{
        bien_id: bien.id, curso, estado,
        destino: estado === 'traspasado' ? destino : null,
        profesor_id: sesion.id,
        profesor_nombre: nombreDe(p.yo) || null,
        updated_at: new Date().toISOString(),   // marca de tiempo, no una fecha del calendario
      }], { onConflict: 'bien_id,curso' }).select('*');
      if (error) throw error;
      return Response.json({ ok: true, revision: data[0] });
    }

    // ─── Quitar la marca: vuelve a «sin revisar» ───
    if (accion === 'quitar') {
      const { error } = await sb.from(REVISIONES).delete().eq('bien_id', bien.id).eq('curso', curso);
      if (error) throw error;
      return Response.json({ ok: true });
    }

    // ─── Cambiar la dependencia (se movió de aula dentro del dpto.) ───
    if (accion === 'dependencia') {
      const dependencia = texto(datos.dependencia, 200) || null;
      const { data, error } = await sb.from(BIENES).update({ dependencia, updated_at: new Date().toISOString() }).eq('id', bien.id).select('*');
      if (error) throw error;
      return Response.json({ ok: true, bien: data[0] });
    }

    // ─── Propio o cedido (y quién lo cede) ───
    if (accion === 'propiedad') {
      const cesion = datosCesion(datos);
      const { data, error } = await sb.from(BIENES).update({ ...cesion, updated_at: new Date().toISOString() })
        .eq('id', bien.id).select('*');
      if (error) throw error;
      return Response.json({ ok: true, bien: data[0] });
    }

    // ── Bajas y traspasos: solo Secretaría / equipo directivo ──
    if (!p.directivo) return Response.json({ error: 'Las bajas las tramita Secretaría. Márcalo con 🗑 o ✘.' }, { status: 403 });

    if (accion === 'baja') {
      if (!enUso) return Response.json({ error: 'Ese bien ya está dado de baja' }, { status: 400 });
      const n = datos.cantidad_baja === undefined || datos.cantidad_baja === '' ? Number(bien.quedan) : Number(datos.cantidad_baja);
      if (!cantidadValida(n, Number(bien.quedan))) {
        return Response.json({ error: `La cantidad de baja debe estar entre 1 y ${bien.quedan}` }, { status: 400 });
      }
      const fecha = /^\d{4}-\d{2}-\d{2}$/.test(datos.fecha_baja || '') ? datos.fecha_baja : hoy;
      const motivo = texto(datos.motivo_baja, 500);
      if (!motivo) return Response.json({ error: 'Escribe el motivo de la baja' }, { status: 400 });

      const { data, error } = await sb.from(BIENES).update({
        fecha_baja: fecha,
        motivo_baja: bien.motivo_baja ? `${bien.motivo_baja}; ${motivo}` : motivo,
        cantidad_baja: Number(bien.cantidad_baja || 0) + n,
        updated_at: new Date().toISOString(),
      }).eq('id', bien.id).select('*');
      if (error) throw error;
      return Response.json({ ok: true, bien: data[0] });
    }

    // ─── Devolver un bien cedido a quien lo cedió (no es una baja por deterioro) ───
    if (accion === 'devolver') {
      if (bien.propiedad !== 'cedido') return Response.json({ error: 'Ese bien no es cedido' }, { status: 400 });
      if (!enUso) return Response.json({ error: 'Ese bien ya no está en el centro' }, { status: 400 });
      const fecha = /^\d{4}-\d{2}-\d{2}$/.test(datos.fecha || '') ? datos.fecha : hoy;
      const motivo = `Devuelto al cedente (${bien.cedente || 'cedente'})`;
      const { data, error } = await sb.from(BIENES).update({
        fecha_baja: fecha,
        motivo_baja: bien.motivo_baja ? `${bien.motivo_baja}; ${motivo}` : motivo,
        cantidad_baja: Number(bien.cantidad_baja || 0) + Number(bien.quedan),
        updated_at: new Date().toISOString(),
      }).eq('id', bien.id).select('*');
      if (error) throw error;
      return Response.json({ ok: true, bien: data[0] });
    }

    if (accion === 'traspasar') {
      if (!enUso) return Response.json({ error: 'Ese bien ya está dado de baja' }, { status: 400 });
      const destinoInv = texto(datos.inventario_destino, 200);
      if (!destinoInv) return Response.json({ error: 'Elige el inventario de destino' }, { status: 400 });
      if (destinoInv === bien.inventario) return Response.json({ error: 'El destino es el mismo inventario' }, { status: 400 });

      const { data: muestra, error: e1 } = await sb.from(BIENES).select('departamento').eq('inventario', destinoInv).limit(1);
      if (e1) throw e1;
      if (!muestra?.length && !esInventarioDeAula(destinoInv)) return Response.json({ error: 'No existe ese inventario de destino' }, { status: 400 });

      const { data: ult, error: e2 } = await sb.from(BIENES).select('orden')
        .eq('inventario', destinoInv).eq('hoja', bien.hoja).order('orden', { ascending: false }).limit(1);
      if (e2) throw e2;

      const unidades = Number(bien.quedan);
      // 1) Alta en el destino
      const { data: nuevo, error: e3 } = await sb.from(BIENES).insert([{
        inventario: destinoInv,
        departamento: muestra?.length ? muestra[0].departamento : null,
        hoja: bien.hoja,
        orden: Number(ult?.[0]?.orden || 0) + 1,
        denominacion: bien.denominacion,
        dependencia: null,
        cantidad: unidades,
        fecha_alta: hoy,
        anio_alta: Number(hoy.slice(0, 4)),
        cantidad_baja: 0,
        observaciones: `Traspasado desde ${bien.inventario} (hoja ${bien.hoja}, nº ${bien.orden})`,
        ...(bien.propiedad === 'cedido' ? { propiedad: 'cedido', cedente: bien.cedente, cesion_desde: bien.cesion_desde, cesion_hasta: bien.cesion_hasta } : {}),
        creado_por: sesion.id,
      }]).select('*');
      if (e3) throw e3;

      // 2) Baja en el origen
      const motivo = `Traspaso a ${destinoInv}`;
      const { data: viejo, error: e4 } = await sb.from(BIENES).update({
        fecha_baja: hoy,
        motivo_baja: bien.motivo_baja ? `${bien.motivo_baja}; ${motivo}` : motivo,
        cantidad_baja: Number(bien.cantidad_baja || 0) + unidades,
        updated_at: new Date().toISOString(),
      }).eq('id', bien.id).select('*');
      if (e4) {
        // Si no se pudo dar de baja el origen, se deshace el alta para no duplicar
        await sb.from(BIENES).delete().eq('id', nuevo[0].id);
        throw e4;
      }
      return Response.json({ ok: true, bien: viejo[0], nuevo: nuevo[0] });
    }

    return Response.json({ error: 'Acción desconocida' }, { status: 400 });
  } catch (e) {
    if (e?.status) return Response.json({ error: e.message }, { status: e.status });
    return errorBD(e);
  }
}

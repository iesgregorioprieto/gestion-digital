import { createClient } from '@supabase/supabase-js';
import { Resend } from 'resend';
import { verificarSesion, esDirectivo, esResponsablePRL, COOKIE } from '@/lib/sesion';
import { claveServidor } from '@/lib/claveServidor';
import { getCursoActual, getConfigCurso, calcularAntiguedad } from '@/lib/curso';
import {
  ACCIDENTES_ABIERTO, regimenDeContrato, REGIMENES, ASISTENCIAS, BAJAS,
  ESTADOS_ACCIDENTE, MAX_FOTOS, plazoAcercate,
} from '@/lib/accidentes';

export const dynamic = 'force-dynamic';

/**
 * ACCIDENTES DE TRABAJO — petición #269 de María Luz Navas (PRL)
 *
 * Pieza 2: parte de accidente o incidente del PROFESORADO.
 *   · Lo rellena el propio accidentado o un compañero en su nombre.
 *   · Salen solos de la ficha: departamento, antigüedad en el centro y
 *     régimen (MUFACE / Solimat). El DNI se escribe en el parte y solo
 *     se guarda en él.
 *   · Se avisa por correo a la responsable de PRL (sin datos personales
 *     en el correo: solo quién y cuándo). Ella lo ve en la pestaña de
 *     gestión, saca el PDF y lo pasa a ACÉRCATE.
 *   · Gestión (responsable de PRL y equipo directivo): marcar registrado
 *     en ACÉRCATE, cerrar, notas, informes.
 *
 * Datos personales y de salud: tabla cerrada al navegador y fotos en un
 * almacén privado, servidas con enlaces que caducan en 60 segundos.
 */

const TABLA = 'accidentes';
const BUCKET = 'accidentes-fotos';
const FROM = 'secretario@iesgregorioprieto.com';
const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || 'https://app.iesgregorioprieto.com';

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

const gestiona = s => esDirectivo(s) || esResponsablePRL(s);
const nombreDe = p => p ? `${p.nombre || ''} ${p.apellidos || ''}`.trim() : '';
const txt = (v, max = 500) => String(v ?? '').trim().slice(0, max);

/** Datos de la ficha que se rellenan solos */
async function datosDeFicha(sb, id) {
  const { data } = await sb.from('profesores')
    .select('id, nombre, apellidos, departamento, tipo_contrato, anio_centro, antiguedad_centro, telefono')
    .eq('id', id);
  const p = (data || [])[0];
  if (!p) return null;
  const cfg = await getConfigCurso();
  return {
    id: p.id,
    nombre: nombreDe(p),
    departamento: p.departamento || '',
    antiguedad_centro: calcularAntiguedad(p.anio_centro, p.antiguedad_centro, cfg),
    regimen: regimenDeContrato(p.tipo_contrato),
    telefono: p.telefono || '',
  };
}

/** Fecha y hora límite (72 h) en hora del centro, sin pasar por zonas horarias */
function limite72h(fecha, hora) {
  const [a, m, d] = fecha.split('-').map(Number);
  const f = new Date(Date.UTC(a, m - 1, d + 3));
  const dd = String(f.getUTCDate()).padStart(2, '0'), mm = String(f.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${f.getUTCFullYear()} a las ${String(hora).slice(0, 5)}`;
}

/** Correos de la responsable (o responsables) de PRL */
async function correosPRL(sb) {
  const { data } = await sb.from('profesores').select('email, rol, estado').contains('rol', ['responsable_prl']);
  return (data || []).filter(p => p.email && p.estado !== 'baja').map(p => p.email);
}

async function avisarPRL(sb, parte, quienRellena) {
  const destinos = await correosPRL(sb);
  if (!destinos.length) {
    console.error('[accidentes] sin destinatarios: nadie tiene el permiso responsable_prl');
    return;
  }
  const clave = process.env.RESEND_API_KEY;
  if (!clave) { console.error('[accidentes] RESEND_API_KEY no configurada'); return; }
  const plazo = plazoAcercate(parte);   // solo para saber si es inmediato
  const fecha = parte.fecha.split('-').reverse().join('/');
  const queEs = parte.clase === 'incidente' ? 'incidente' : 'accidente';
  const plazoTxt = plazo.inmediato
    ? '<strong style="color:#b91c1c">Es grave: hay que comunicarlo en ACÉRCATE de inmediato.</strong>'
    : `Plazo para comunicarlo en ACÉRCATE: 72 horas (hasta el ${limite72h(parte.fecha, parte.hora)}).`;
  // Sin DNI, descripción ni lesiones en el correo: se ven dentro de la app.
  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:560px">
      <h2 style="color:#b91c1c;margin:0 0 8px">🚑 Nuevo parte de ${queEs}</h2>
      <p style="margin:0 0 6px"><strong>${parte.nombre}</strong> · ${fecha} a las ${String(parte.hora).slice(0, 5)}</p>
      ${quienRellena && quienRellena !== parte.nombre ? `<p style="margin:0 0 6px;color:#475569">Lo ha rellenado ${quienRellena}.</p>` : ''}
      <p style="margin:12px 0">${plazoTxt}</p>
      <p><a href="${BASE_URL}/accidentes?vista=gestion" style="display:inline-block;background:#b91c1c;color:white;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:700">Ver el parte en APrieto</a></p>
      <p style="color:#94a3b8;font-size:12px">Los datos personales del parte solo se ven dentro de la aplicación.</p>
    </div>`;
  try {
    const resend = new Resend(clave);
    await resend.emails.send({
      from: FROM, to: destinos,
      subject: `${parte.grave ? '⚠️ GRAVE · ' : ''}Parte de ${queEs}: ${parte.nombre} (${fecha})`,
      html,
    });
  } catch (e) {
    console.error('[accidentes] correo a PRL:', e?.message);
  }
}

/** Valida el parte del profesorado. Devuelve { error } o { limpio } */
function validar(d) {
  if (!['accidente', 'incidente'].includes(d.clase)) return { error: 'Indica si es un accidente o un incidente' };
  if (!REGIMENES[d.regimen]) return { error: 'Indica si es de MUFACE o de Solimat' };
  const nombre = txt(d.nombre, 150);
  if (!nombre) return { error: 'Falta el nombre de la persona accidentada' };
  const dni = txt(d.dni, 12).toUpperCase().replace(/[\s-]/g, '');
  if (!/^[0-9XYZ][0-9]{7}[A-Z]$/.test(dni)) return { error: 'El DNI/NIE no es válido (8 números y la letra)' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fecha || '')) return { error: 'Falta la fecha' };
  if (!/^\d{2}:\d{2}/.test(d.hora || '')) return { error: 'Falta la hora' };
  const lugar = txt(d.lugar, 300);
  if (!lugar) return { error: 'Indica el lugar del accidente' };
  const descripcion = txt(d.descripcion, 3000);
  if (descripcion.length < 10) return { error: 'Describe brevemente qué ha pasado' };
  const asistencia = d.clase === 'incidente' ? 'ninguna' : d.asistencia;
  if (!ASISTENCIAS[asistencia]) return { error: 'Indica si ha ido al médico y adónde' };
  const baja = d.clase === 'incidente' ? 'no' : d.baja;
  if (!BAJAS[baja]) return { error: 'Indica si hay baja' };
  const antig = d.antiguedad_centro === '' || d.antiguedad_centro == null ? null : Number(d.antiguedad_centro);
  if (antig != null && (!Number.isInteger(antig) || antig < 0 || antig > 60)) return { error: 'La antigüedad en el centro no es válida' };
  return {
    limpio: {
      tipo: 'profesor',
      clase: d.clase,
      grave: d.clase === 'accidente' && !!d.grave,
      regimen: d.regimen,
      nombre, dni,
      departamento: txt(d.departamento, 100) || null,
      antiguedad_centro: antig,
      telefono: txt(d.telefono, 20) || null,
      fecha: d.fecha,
      hora: String(d.hora).slice(0, 5),
      lugar, descripcion,
      asistencia,
      centro_asistencia: asistencia === 'ninguna' ? null : (txt(d.centro_asistencia, 200) || null),
      baja,
    },
  };
}

/** Sube las fotos (data URL en base64, ya reducidas en el navegador) */
async function subirFotos(sb, fotos, carpeta) {
  const rutas = [];
  for (const [i, f] of (fotos || []).slice(0, MAX_FOTOS).entries()) {
    const m = String(f || '').match(/^data:(image\/(jpeg|png|webp));base64,(.+)$/);
    if (!m) continue;
    const bytes = Buffer.from(m[3], 'base64');
    if (bytes.length > 3 * 1024 * 1024) continue;
    const ext = m[2] === 'jpeg' ? 'jpg' : m[2];
    const ruta = `${carpeta}/foto-${i + 1}-${Date.now()}.${ext}`;
    const { error } = await sb.storage.from(BUCKET).upload(ruta, bytes, { contentType: m[1], upsert: false });
    if (!error) rutas.push(ruta);
    else console.error('[accidentes] foto:', error.message);
  }
  return rutas;
}

/** Lo que ve quien no gestiona: sin notas internas */
const vistaPublica = a => {
  const { notas_gestion, gestionado_por, ...resto } = a;
  return resto;
};

// ─────────────────────────────────────────────────────────────────────
// LECTURA
//   ?vista=yo                 → mis datos de ficha y si gestiono
//   ?vista=profesores         → compañeros, para rellenar en nombre de otro
//   ?vista=ficha&id=…         → datos de ficha de un compañero
//   ?vista=mios               → partes que he rellenado o que son míos
//   ?vista=gestion            → todos (PRL y equipo directivo)
//   ?foto=ruta&id=…           → enlace temporal a una foto
// ─────────────────────────────────────────────────────────────────────
export async function GET(request) {
  const sesion = await sesionDe(request);
  if (!sesion?.id) return Response.json({ error: 'sin_sesion' }, { status: 401 });
  if (!ACCIDENTES_ABIERTO && !gestiona(sesion)) {
    return Response.json({ error: 'El módulo está en pruebas' }, { status: 403 });
  }

  const sb = supa();
  const params = new URL(request.url).searchParams;
  const vista = params.get('vista') || 'mios';

  // Enlace temporal a una foto
  const foto = params.get('foto');
  if (foto) {
    const id = params.get('id');
    const { data } = await sb.from(TABLA).select('id, creado_por, profesor_id, fotos').eq('id', id);
    const a = (data || [])[0];
    if (!a || !(a.fotos || []).includes(foto)) return Response.json({ error: 'No existe esa foto' }, { status: 404 });
    const suyo = a.creado_por === sesion.id || a.profesor_id === sesion.id;
    if (!gestiona(sesion) && !suyo) return Response.json({ error: 'Sin permiso' }, { status: 403 });
    const { data: firmada, error } = await sb.storage.from(BUCKET).createSignedUrl(foto, 60);
    if (error) return Response.json({ error: error.message }, { status: 500 });
    return Response.json({ url: firmada.signedUrl });
  }

  if (vista === 'yo') {
    return Response.json({ ficha: await datosDeFicha(sb, sesion.id), gestiono: gestiona(sesion) });
  }

  if (vista === 'profesores') {
    const { data } = await sb.from('profesores').select('id, nombre, apellidos, tipo_contrato, estado')
      .eq('estado', 'activo').order('apellidos');
    return Response.json({
      profesores: (data || [])
        .filter(p => p.tipo_contrato !== 'Plaza vacante')
        .map(p => ({ id: p.id, nombre: `${p.apellidos || ''}, ${p.nombre || ''}`.trim() })),
    });
  }

  if (vista === 'ficha') {
    const ficha = await datosDeFicha(sb, params.get('id'));
    if (!ficha) return Response.json({ error: 'No se encuentra la ficha' }, { status: 404 });
    // Al rellenar en nombre de otro solo hace falta esto: nada del teléfono
    const { telefono, ...resto } = ficha;
    return Response.json({ ficha: resto });
  }

  if (vista === 'gestion') {
    if (!gestiona(sesion)) return Response.json({ error: 'Solo PRL y equipo directivo' }, { status: 403 });
    let q = sb.from(TABLA).select('*').order('fecha', { ascending: false }).order('hora', { ascending: false }).limit(2000);
    const desde = params.get('desde'), hasta = params.get('hasta');
    if (desde && /^\d{4}-\d{2}-\d{2}$/.test(desde)) q = q.gte('fecha', desde);
    if (hasta && /^\d{4}-\d{2}-\d{2}$/.test(hasta)) q = q.lte('fecha', hasta);
    const { data, error } = await q;
    if (error) {
      const falta = /relation .*accidentes.* does not exist|Could not find the table/i.test(error.message || '');
      return Response.json({ error: falta ? 'Falta ejecutar supabase/accidentes.sql en Supabase.' : error.message }, { status: 500 });
    }
    // Nombres de quien rellenó y de quien gestionó
    const ids = [...new Set((data || []).flatMap(a => [a.creado_por, a.gestionado_por]).filter(Boolean))];
    let nombres = {};
    if (ids.length) {
      const { data: ps } = await sb.from('profesores').select('id, nombre, apellidos').in('id', ids);
      nombres = Object.fromEntries((ps || []).map(p => [p.id, nombreDe(p)]));
    }
    return Response.json({
      partes: (data || []).map(a => ({
        ...a,
        creado_por_nombre: nombres[a.creado_por] || '',
        gestionado_por_nombre: a.gestionado_por ? (nombres[a.gestionado_por] || '') : '',
      })),
    });
  }

  // mios
  const { data, error } = await sb.from(TABLA).select('*')
    .or(`creado_por.eq.${sesion.id},profesor_id.eq.${sesion.id}`)
    .order('fecha', { ascending: false }).limit(200);
  if (error) {
    const falta = /relation .*accidentes.* does not exist|Could not find the table/i.test(error.message || '');
    return Response.json({ error: falta ? 'Falta ejecutar supabase/accidentes.sql en Supabase.' : error.message }, { status: 500 });
  }
  return Response.json({ partes: (data || []).map(vistaPublica) });
}

// ─────────────────────────────────────────────────────────────────────
// ESCRITURA
//   crear · gestionar (PRL/ED) · anular (quien lo rellenó, si está pendiente)
// ─────────────────────────────────────────────────────────────────────
export async function POST(request) {
  try {
    const sesion = await sesionDe(request);
    if (!sesion?.id) return Response.json({ error: 'sin_sesion' }, { status: 401 });
    if (!ACCIDENTES_ABIERTO && !gestiona(sesion)) {
      return Response.json({ error: 'El módulo está en pruebas' }, { status: 403 });
    }

    const { accion, id, datos, fotos } = await request.json();
    const sb = supa();

    if (accion === 'crear') {
      const v = validar(datos || {});
      if (v.error) return Response.json({ error: v.error }, { status: 400 });

      // ¿Es él mismo o un compañero? El id del accidentado se comprueba aquí
      let profesorId = String(datos?.profesor_id || '') || sesion.id;
      const { data: existe } = await sb.from('profesores').select('id').eq('id', profesorId);
      if (!existe?.length) return Response.json({ error: 'No se encuentra al profesor accidentado' }, { status: 400 });

      const { data, error } = await sb.from(TABLA).insert([{
        ...v.limpio,
        profesor_id: profesorId,
        creado_por: sesion.id,
        curso_academico: await getCursoActual(),
      }]).select('*');
      if (error) {
        const falta = /relation .*accidentes.* does not exist|Could not find the table/i.test(error.message || '');
        return Response.json({ error: falta ? 'Falta ejecutar supabase/accidentes.sql en Supabase.' : error.message }, { status: 500 });
      }
      let parte = data[0];

      // Fotos, si las hay
      if (Array.isArray(fotos) && fotos.length) {
        const rutas = await subirFotos(sb, fotos, parte.id);
        if (rutas.length) {
          const { data: act } = await sb.from(TABLA).update({ fotos: rutas }).eq('id', parte.id).select('*');
          if (act?.length) parte = act[0];
        }
      }

      const { data: yo } = await sb.from('profesores').select('nombre, apellidos').eq('id', sesion.id);
      await avisarPRL(sb, parte, nombreDe((yo || [])[0]));
      return Response.json({ ok: true, parte: vistaPublica(parte) });
    }

    if (!id) return Response.json({ error: 'Falta el parte' }, { status: 400 });
    const { data: filas } = await sb.from(TABLA).select('*').eq('id', id);
    const a = (filas || [])[0];
    if (!a) return Response.json({ error: 'No existe ese parte' }, { status: 404 });

    // ─── Gestión: estado y notas (PRL / equipo directivo) ───
    if (accion === 'gestionar') {
      if (!gestiona(sesion)) return Response.json({ error: 'Solo PRL y equipo directivo' }, { status: 403 });
      const cambios = { gestionado_por: sesion.id, gestionado_at: new Date().toISOString() };
      if (datos?.estado !== undefined) {
        if (!ESTADOS_ACCIDENTE[datos.estado]) return Response.json({ error: 'Estado no válido' }, { status: 400 });
        cambios.estado = datos.estado;
        if (datos.estado === 'registrado' && !a.registrado_at) cambios.registrado_at = new Date().toISOString();
        if (datos.estado === 'comunicado') cambios.registrado_at = null;
      }
      if (datos?.notas_gestion !== undefined) cambios.notas_gestion = txt(datos.notas_gestion, 3000) || null;
      if (datos?.grave !== undefined) cambios.grave = !!datos.grave;
      if (datos?.baja !== undefined) {
        if (!BAJAS[datos.baja]) return Response.json({ error: 'Valor de baja no válido' }, { status: 400 });
        cambios.baja = datos.baja;
      }
      const { data: act, error } = await sb.from(TABLA).update(cambios).eq('id', id).select('*');
      if (error) return Response.json({ error: error.message }, { status: 500 });
      return Response.json({ ok: true, parte: act[0] });
    }

    // ─── Anular: quien lo rellenó, mientras no esté en ACÉRCATE ───
    if (accion === 'anular') {
      if (a.creado_por !== sesion.id && !gestiona(sesion)) return Response.json({ error: 'Este parte no lo has rellenado tú' }, { status: 403 });
      if (a.estado !== 'comunicado') return Response.json({ error: 'Ya está registrado: pide a PRL que lo anule' }, { status: 400 });
      const { error } = await sb.from(TABLA).update({ estado: 'anulado' }).eq('id', id).eq('estado', 'comunicado');
      if (error) return Response.json({ error: error.message }, { status: 500 });
      return Response.json({ ok: true });
    }

    return Response.json({ error: 'Acción desconocida' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}

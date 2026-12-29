import { createClient } from '@supabase/supabase-js';
import { verificarSesion, COOKIE, ROL_ERASMUS, ROL_PRUEBA_PRESUPUESTOS } from '@/lib/sesion';
import { claveServidor } from '@/lib/claveServidor';
import { DEPARTAMENTOS } from '@/lib/sectores';
import { PRESUPUESTOS_ABIERTO, presupuestosAbiertoPara, anioProyecto, departamentoDe, leerArchivo } from '@/lib/presupuestos';

export const dynamic = 'force-dynamic';

/**
 * PRESUPUESTOS Y ERASMUS
 *
 *   · Jefe/a de departamento: solo el presupuesto de SU departamento.
 *   · Coordinador/a de Erasmus: todos los proyectos Erasmus.
 *   · Equipo directivo: todo.
 *   · Secretaría y dirección: además suben el archivo del Cuadro de Mandos.
 *   · Nadie apunta, edita ni borra gastos: GECE es la única fuente.
 *
 * Quién es cada uno se decide AQUÍ: la sesión firmada dice la persona y la
 * tabla profesores, sus roles de este momento (no los de cuando entró). El
 * navegador no decide nada. Las tablas están cerradas a la clave pública.
 *
 * Mientras PRESUPUESTOS_ABIERTO (lib/presupuestos.js) sea false, solo entran
 * el equipo directivo y los jefes o coordinadores con la casilla «Prueba de
 * Presupuestos» en su ficha.
 */

const DPTOS = 'presupuestos_dptos';
const PROYECTOS = 'erasmus_proyectos';

// Mismas formas de escribir el cargo que admite /api/auth
const CARGOS = {
  director: 'director', directora: 'director',
  secretario: 'secretario', secretaria: 'secretario',
  jefe_estudios: 'jefe_estudios', 'jefe de estudios': 'jefe_estudios',
  jefa_estudios: 'jefe_estudios', 'jefa de estudios': 'jefe_estudios',
};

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

const error = (mensaje, status, mas) => Object.assign(new Error(mensaje), { status, ...mas });

function fallo(e) {
  const msg = e?.message || String(e || '');
  if (/presupuestos_dptos|erasmus_proyectos|presupuestos_guardar/i.test(msg) && /does not exist|no existe|Could not find|schema cache/i.test(msg)) {
    return Response.json({ error: 'Falta ejecutar en Supabase supabase/presupuestos.sql.' }, { status: 500 });
  }
  return Response.json({ error: msg || 'fallo', antiguo: e?.antiguo }, { status: e?.status || 500 });
}

/** Los proyectos con su año, sin mandar todos los movimientos a la lista */
const conAnio = lista => (lista || []).map(({ movimientos, ...p }) => ({ ...p, anio: anioProyecto({ ...p, movimientos }) }));

/** Quién es y qué puede. Lanza 401 o 403 si no puede entrar. */
async function perfilDe(request, sb) {
  const sesion = await sesionDe(request);
  if (!sesion?.id) throw error('sin_sesion', 401);

  const { data, error: e } = await sb.from('profesores').select('id, departamento, rol, rol_gestion, estado').eq('id', sesion.id);
  if (e) throw e;
  const yo = (data || [])[0];
  const texto = v => String(v || '').trim().toLowerCase();
  if (!yo || texto(yo.estado) !== 'activo') throw error('No tienes acceso a este módulo.', 403);

  const cargo = CARGOS[texto(yo.rol_gestion)] || '';
  const roles = Array.isArray(yo.rol) ? yo.rol : [];
  const directivo = !!cargo;
  const jefe = roles.includes('jefe_departamento') && !!yo.departamento;
  const coordinador = roles.includes(ROL_ERASMUS);
  if (!directivo && !jefe && !coordinador) {
    throw error('Este módulo es para jefes de departamento, coordinadores de Erasmus y el equipo directivo.', 403);
  }
  if (!directivo && !presupuestosAbiertoPara(roles)) {
    throw error('Presupuestos y Erasmus está en pruebas y todavía no está abierto.', 403);
  }
  return {
    id: yo.id, departamento: yo.departamento || '', directivo,
    veDepartamento: directivo || jefe,
    veErasmus: directivo || coordinador,
    puedeSubir: cargo === 'secretario' || cargo === 'director',
  };
}

// ─────────────────────────────────────────────────────────────────────
//   ?accion=inicio                                  → qué pestañas puede ver
//   ?accion=departamento[&anio=2026][&departamento=X] → presupuesto
//   ?accion=proyectos                               → lista de Erasmus
//   ?accion=proyecto&clave=175                      → un proyecto con sus movimientos
//   ?accion=resumen                                 → (directivo) todo lo subido
// ─────────────────────────────────────────────────────────────────────
export async function GET(request) {
  try {
    const sb = supa();
    const p = await perfilDe(request, sb);
    const params = new URL(request.url).searchParams;
    const accion = params.get('accion') || 'inicio';

    if (accion === 'inicio') {
      return Response.json({ enPruebas: !PRESUPUESTOS_ABIERTO, directivo: p.directivo, veDepartamento: p.veDepartamento, veErasmus: p.veErasmus });
    }
    if (accion === 'departamento') return await verDepartamento(sb, p, params);

    if (accion === 'proyectos' || accion === 'proyecto') {
      if (!p.veErasmus) throw error('Los proyectos Erasmus son para sus coordinadores y el equipo directivo.', 403);
      if (accion === 'proyecto') {
        const { data, error: e } = await sb.from(PROYECTOS)
          .select('id, nombre, nota, ingresado, gastado, movimientos, datos_hasta, exportado').eq('id', params.get('clave') || '');
        if (e) throw e;
        if (!data?.length) throw error('Ese proyecto no está entre los subidos.', 404);
        return Response.json({ proyecto: data[0] });
      }
      const { data, error: e } = await sb.from(PROYECTOS)
        .select('id, nombre, nota, ingresado, gastado, movimientos, datos_hasta, exportado').order('nombre');
      if (e) throw e;
      return Response.json({ proyectos: conAnio(data) });
    }

    if (accion === 'resumen') {
      if (!p.directivo) throw error('Solo el equipo directivo.', 403);
      const [d, e, c, t] = await Promise.all([
        sb.from(DPTOS).select('anio, clave, nombre, departamento, presupuesto, ingresado, gastado, datos_hasta, exportado').order('anio', { ascending: false }).order('nombre'),
        sb.from(PROYECTOS).select('id, nombre, nota, ingresado, gastado, movimientos, datos_hasta, exportado').order('nombre'),
        sb.from('profesores').select('id, nombre, apellidos, departamento').contains('rol', [ROL_ERASMUS]).eq('estado', 'activo').order('apellidos'),
        sb.from('profesores').select('id, nombre, apellidos, departamento, rol').contains('rol', [ROL_PRUEBA_PRESUPUESTOS]).eq('estado', 'activo').order('apellidos'),
      ]);
      for (const r of [d, e, c, t]) if (r.error) throw r.error;
      return Response.json({ puedeSubir: p.puedeSubir, departamentos: d.data || [], proyectos: conAnio(e.data), coordinadores: c.data || [],
        probadores: (t.data || []).map(({ rol, ...x }) => ({ ...x, jefe: rol.includes('jefe_departamento'), erasmus: rol.includes(ROL_ERASMUS) })) });
    }
    throw error('Acción no válida.', 400);
  } catch (e) { return fallo(e); }
}

async function verDepartamento(sb, p, params) {
  if (!p.veDepartamento) throw error('El presupuesto es para jefes de departamento y el equipo directivo.', 403);

  // El jefe, SIEMPRE el suyo, pida lo que pida; el directivo, el que elija
  let departamento = p.departamento, departamentos = null;
  if (p.directivo) {
    const { data, error: e } = await sb.from(DPTOS).select('departamento');
    if (e) throw e;
    departamentos = [...new Set((data || []).map(f => f.departamento).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
    const pedido = params.get('departamento') || '';
    departamento = [pedido, p.departamento].find(d => departamentos.includes(d)) || departamentos[0] || '';
  }

  const { data: todas, error: e2 } = await sb.from(DPTOS)
    .select('anio, clave, nombre, presupuesto, ingresado, gastado, movimientos, datos_hasta, exportado')
    .eq('departamento', departamento).order('anio', { ascending: false }).order('nombre');
  if (e2) throw e2;
  const anios = [...new Set((todas || []).map(f => f.anio))];
  const anio = anios.includes(Number(params.get('anio'))) ? Number(params.get('anio')) : anios[0] || null;

  // Lo pedido en Compras y sin comprar todavía. Solo informa: no se resta
  let pedidos = [], falloPedidos = false;
  if (departamento && (!anio || anio === anios[0])) {
    const { data, error: e } = await sb.from('compras')
      .select('id, numero, proveedor, estado, total_estimado, created_at')
      .eq('departamento', departamento).in('estado', ['pendiente', 'aprobada'])
      .order('created_at', { ascending: false });
    if (e) falloPedidos = true;   // si falla, el presupuesto se enseña igual y se avisa
    else pedidos = data || [];
  }
  return Response.json({ directivo: p.directivo, departamento, departamentos, anios, anio, pedidos, falloPedidos, filas: (todas || []).filter(f => f.anio === anio) });
}

// ─────────────────────────────────────────────────────────────────────
// Sube el archivo del Cuadro de Mandos
//   { archivo, destinos: { clave: departamento }, aunqueAntiguo }
// Departamentos: sustituye los de ese año. Proyectos: los sustituye todos.
// Lo que no viene en el archivo no se toca.
// ─────────────────────────────────────────────────────────────────────
export async function POST(request) {
  try {
    const sb = supa();
    const p = await perfilDe(request, sb);
    if (!p.puedeSubir) throw error('Solo secretaría y dirección pueden subir el archivo.', 403);

    const cuerpo = await request.json().catch(() => null);
    if (!cuerpo) throw error('El archivo no se puede leer.', 400);
    const { archivo, aunqueAntiguo = false } = cuerpo;
    const destinos = cuerpo.destinos || {};
    const a = leerArchivo(archivo);

    // ¿Es más antiguo que lo que ya hay? Se mira solo lo que va a cambiar
    const fechas = [];
    if (a.departamentos) {
      const { data, error: e } = await sb.from(DPTOS).select('exportado').eq('anio', a.anio);
      if (e) throw e;
      fechas.push(...(data || []).map(f => f.exportado));
    }
    if (a.proyectos) {
      const { data, error: e } = await sb.from(PROYECTOS).select('exportado');
      if (e) throw e;
      fechas.push(...(data || []).map(f => f.exportado));
    }
    const ultima = fechas.sort().pop();
    if (ultima && a.exportado < ultima && aunqueAntiguo !== true) {
      throw error('El archivo es más antiguo que el que ya está subido. No se ha guardado nada.', 409, { antiguo: true });
    }

    const comun = { datos_hasta: a.hasta, exportado: a.exportado, subido_por: p.id };
    const dptos = a.departamentos?.map(d => {
      const elegido = Object.hasOwn(destinos, d.clave) ? destinos[d.clave] : departamentoDe(d.clave, d.nombre);
      return { ...d, ...comun, departamento: DEPARTAMENTOS.includes(elegido) ? elegido : null };
    }) || null;
    const proyectos = a.proyectos?.map(({ clave, ...x }) => ({ id: clave, ...x, ...comun })) || null;

    // Función SQL: o se guarda todo, o se queda lo que había
    const { error: e } = await sb.rpc('presupuestos_guardar', { p_anio: a.anio, p_dptos: dptos, p_proyectos: proyectos });
    if (e) throw e;
    return Response.json({ ok: true, departamentos: dptos?.length || 0, proyectos: proyectos?.length || 0 });
  } catch (e) { return fallo(e); }
}

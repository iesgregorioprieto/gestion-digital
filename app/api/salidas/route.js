import { createClient } from '@supabase/supabase-js';
import { verificarSesion, esDirectivo, COOKIE } from '@/lib/sesion';
import { claveServidor } from '@/lib/claveServidor';
import { getCursoActual } from '@/lib/curso';
import { horarioDe } from '@/lib/horarioDeProfesor';
import { FRANJAS, horaCoincide, diaSemanaEs, esHoraSinAlumnos, ahoraEnCentro } from '@/lib/asignacionGuardias';
import { esSectorRecreo } from '@/lib/sectores';

export const dynamic = 'force-dynamic';

/**
 * SALIDAS CORTAS DEL CENTRO — sugerencia #265 de Alberto Trujillo
 *
 * El profesor que sale un rato durante la jornada (compras para el
 * taller, visita a empresa o FP Dual, otras) lo marca al salir y pulsa
 * «He vuelto» al regresar.
 *
 *   · Lo ven: el propio profesor, su jefe de departamento y el equipo
 *     directivo. Nadie aprueba nada: es un registro.
 *   · NO es una ausencia: no genera guardias ni va a la Delegación.
 *   · Si la salida pisa una hora de CLASE con alumnos, se puede salir
 *     siempre que se quede un PROFESOR ACOMPAÑANTE con el grupo (p. ej.
 *     ir al repuesto o a comprar algo para Cocina en horario de taller).
 *     Es obligatorio indicar quién; queda anotado junto con esas horas.
 *     No genera guardia (a petición de Alberto Trujillo, 9 dic. 2026).
 *   · Si pisa una GUARDIA, no se deja registrar aquí: eso es una ausencia
 *     de tipo A y se le lleva a Ausencias, para que conste que falta un
 *     guardia. Las horas complementarias (reuniones, atención a familias,
 *     LFPDU…) no lo impiden.
 *
 * La tabla está cerrada al navegador: todo pasa por aquí.
 */

const TABLA = 'salidas_centro';
const TIPOS = {
  aprovisionamiento: 'Aprovisionamiento de materiales o materias primas para taller',
  empresa_dual: 'Visita a empresa, derivada de FP Dual',
  varias: 'Salidas varias',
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

const nombreDe = p => p ? `${p.nombre || ''} ${p.apellidos || ''}`.trim() : '';
const rolesDe = p => Array.isArray(p?.rol) ? p.rol : [];
const aMin = t => { const [h, m] = String(t || '').split(':').map(Number); return h * 60 + (m || 0); };
const aHora = min => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

async function fichaDe(sb, id) {
  const { data } = await sb.from('profesores')
    .select('id, nombre, apellidos, departamento, rol')
    .eq('id', id);
  return (data || [])[0] || null;
}

/**
 * Las horas de clase o guardia que pisa la salida.
 * Devuelve [{ hora: '4ª', tipo: 'clase'|'guardia', grupo, aula }]
 */
async function horasQuePisa(sb, profesorId, fecha, horaSalida, duracion) {
  const ini = aMin(horaSalida);
  const fin = ini + Number(duracion || 0);
  const franjas = FRANJAS.filter(f => ini < aMin(f.fin) && fin > aMin(f.inicio));
  if (!franjas.length) return [];

  const { horas } = await horarioDe(sb, profesorId, await getCursoActual(), diaSemanaEs(fecha));
  const pisadas = [];
  for (const h of horas || []) {
    const tipo = (h.tipo || '').toLowerCase();
    const esGuardia = tipo.includes('guardia') || /^guardia/i.test(h.materia || '');
    const esClase = !esGuardia && tipo.includes('clase') && !esHoraSinAlumnos(h);
    if (!esGuardia && !esClase) continue;
    const f = esSectorRecreo(h.grupo)
      ? franjas.find(x => x.id === 'recreo')
      : franjas.find(x => horaCoincide(h.hora_id, x.id));
    if (!f) continue;
    pisadas.push({ hora: f.label, orden: FRANJAS.indexOf(f), tipo: esGuardia ? 'guardia' : 'clase', grupo: h.grupo || '', aula: h.aula || '' });
  }
  // Una línea por hora y tipo
  const vistas = new Set();
  return pisadas
    .sort((a, b) => a.orden - b.orden)
    .filter(p => { const k = `${p.hora}|${p.tipo}`; if (vistas.has(k)) return false; vistas.add(k); return true; })
    .map(({ orden, ...resto }) => resto);
}

/** Valida los datos de una salida nueva. Devuelve { error } o { limpio } */
function validar(d) {
  if (!TIPOS[d.tipo]) return { error: 'Elige el tipo de salida' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fecha || '')) return { error: 'Falta la fecha' };
  if (!/^\d{2}:\d{2}/.test(d.hora_salida || '')) return { error: 'Falta la hora de salida' };
  const duracion = Number(d.duracion_min);
  if (!Number.isInteger(duracion) || duracion < 5 || duracion > 480) return { error: 'La duración aproximada no es válida' };
  const ahora = ahoraEnCentro();
  if (d.fecha < ahora.fecha) return { error: 'La salida no puede ser de un día pasado' };
  const dia = diaSemanaEs(d.fecha);
  if (dia === 'sabado' || dia === 'domingo') return { error: 'Ese día es fin de semana' };
  const hora = String(d.hora_salida).slice(0, 5);
  return {
    limpio: {
      tipo: d.tipo,
      fecha: d.fecha,
      hora_salida: hora,
      duracion_min: duracion,
      hora_vuelta_prevista: aHora(aMin(hora) + duracion),
      observaciones: String(d.observaciones || '').trim().slice(0, 2000) || null,
    },
  };
}

async function conNombres(sb, filas) {
  const ids = [...new Set((filas || []).flatMap(s => [s.profesor_id, s.acompanante_id]).filter(Boolean))];
  let nombres = {};
  if (ids.length) {
    const { data } = await sb.from('profesores').select('id, nombre, apellidos').in('id', ids);
    nombres = Object.fromEntries((data || []).map(p => [p.id, nombreDe(p)]));
  }
  return (filas || []).map(s => ({
    ...s,
    profesor_nombre: nombres[s.profesor_id] || '',
    acompanante_nombre: s.acompanante_id ? (nombres[s.acompanante_id] || '') : '',
  }));
}

// ─────────────────────────────────────────────────────────────────────
// LECTURA
//   ?vista=mias       → las del propio profesor
//   ?vista=jefe       → las de su departamento (jefes de departamento)
//   ?vista=direccion  → todas (equipo directivo)
//   &desde=AAAA-MM-DD&hasta=AAAA-MM-DD   (por defecto, el curso entero)
// ─────────────────────────────────────────────────────────────────────
export async function GET(request) {
  const sesion = await sesionDe(request);
  if (!sesion?.id) return Response.json({ error: 'sin_sesion' }, { status: 401 });

  const sb = supa();
  const params = new URL(request.url).searchParams;
  const vista = params.get('vista') || 'mias';

  // Lista de compañeros para elegir acompañante
  if (vista === 'profesores') {
    const { data } = await sb.from('profesores').select('id, nombre, apellidos, tipo_contrato')
      .eq('estado', 'activo').order('apellidos');
    return Response.json({
      profesores: (data || [])
        .filter(p => p.id !== sesion.id && p.tipo_contrato !== 'Plaza vacante')
        .map(p => ({ id: p.id, nombre: `${p.apellidos || ''}, ${p.nombre || ''}`.trim() })),
    });
  }
  const desde = params.get('desde');
  const hasta = params.get('hasta');

  const yo = await fichaDe(sb, sesion.id);
  const soyJefe = rolesDe(yo).includes('jefe_departamento') && !!yo?.departamento;
  const perfil = {
    soyJefe, soyDirectivo: esDirectivo(sesion),
    departamento: yo?.departamento || '', nombre: nombreDe(yo),
    ahora: ahoraEnCentro(),
  };

  let q = sb.from(TABLA).select('*')
    .order('fecha', { ascending: false })
    .order('hora_salida', { ascending: false })
    .limit(2000);

  if (vista === 'jefe') {
    if (!soyJefe) return Response.json({ error: 'Solo jefes de departamento' }, { status: 403 });
    q = q.eq('departamento', yo.departamento).neq('profesor_id', sesion.id);
  } else if (vista === 'direccion') {
    if (!esDirectivo(sesion)) return Response.json({ error: 'Solo el equipo directivo' }, { status: 403 });
  } else {
    q = q.eq('profesor_id', sesion.id);
  }
  if (desde && /^\d{4}-\d{2}-\d{2}$/.test(desde)) q = q.gte('fecha', desde);
  if (hasta && /^\d{4}-\d{2}-\d{2}$/.test(hasta)) q = q.lte('fecha', hasta);

  const { data, error } = await q;
  if (error) return Response.json({ error: error.message }, { status: 500 });

  return Response.json({ ...perfil, salidas: await conNombres(sb, data) });
}

// ─────────────────────────────────────────────────────────────────────
// ESCRITURA
//   comprobar · crear · volver · anular
// ─────────────────────────────────────────────────────────────────────
export async function POST(request) {
  try {
    const sesion = await sesionDe(request);
    if (!sesion?.id) return Response.json({ error: 'sin_sesion' }, { status: 401 });

    const { accion, id, datos } = await request.json();
    const sb = supa();

    // ─── ¿Pisa alguna hora de clase o de guardia? (mientras rellena) ───
    if (accion === 'comprobar' || accion === 'crear') {
      const v = validar(datos || {});
      if (v.error) return Response.json({ error: v.error }, { status: 400 });
      const s = v.limpio;

      const pisadas = await horasQuePisa(sb, sesion.id, s.fecha, s.hora_salida, s.duracion_min);
      if (accion === 'comprobar') return Response.json({ ok: true, pisadas, hora_vuelta_prevista: s.hora_vuelta_prevista });

      if (pisadas.some(p => p.tipo === 'guardia')) {
        return Response.json({
          error: 'La salida coincide con una guardia: eso es una ausencia y hay que registrarla en Ausencias.',
          pisadas,
        }, { status: 409 });
      }

      // En hora de clase: obligatorio el profesor acompañante que se queda con el grupo
      const clases = pisadas.filter(p => p.tipo === 'clase');
      let acompananteId = null;
      if (clases.length) {
        acompananteId = String(datos?.acompanante_id || '');
        if (!acompananteId) {
          return Response.json({ error: 'La salida coincide con horas de clase: indica el profesor acompañante que se queda con el grupo.', pisadas }, { status: 400 });
        }
        if (acompananteId === sesion.id) return Response.json({ error: 'El acompañante tiene que ser otro profesor' }, { status: 400 });
        const { data: ac } = await sb.from('profesores').select('id').eq('id', acompananteId).eq('estado', 'activo');
        if (!ac?.length) return Response.json({ error: 'No se encuentra al profesor acompañante' }, { status: 400 });
      }

      // Una sola salida abierta a la vez
      const { data: abiertas } = await sb.from(TABLA).select('id, fecha, hora_salida')
        .eq('profesor_id', sesion.id).eq('estado', 'fuera');
      if ((abiertas || []).length) {
        return Response.json({ error: 'Tienes una salida sin cerrar. Pulsa «He vuelto» en ella antes de registrar otra.' }, { status: 400 });
      }

      const yo = await fichaDe(sb, sesion.id);
      if (!yo) return Response.json({ error: 'No se encuentra tu ficha' }, { status: 400 });

      const { data, error } = await sb.from(TABLA).insert([{
        ...s,
        curso_academico: await getCursoActual(),
        profesor_id: yo.id,
        departamento: yo.departamento || null,
        acompanante_id: acompananteId,
        horas_clase: clases.length ? clases : null,
        estado: 'fuera',
      }]).select('*');
      if (error) {
        const falta = /acompanante_id|horas_clase/.test(error.message || '');
        return Response.json({ error: falta ? 'Falta ejecutar en Supabase la ampliación de supabase/salidas_centro.sql (acompañante).' : error.message }, { status: 500 });
      }
      return Response.json({ ok: true, salida: (data || [])[0] });
    }

    // A partir de aquí todas trabajan sobre una salida existente
    if (!id) return Response.json({ error: 'Falta la salida' }, { status: 400 });
    const { data: filas } = await sb.from(TABLA).select('*').eq('id', id);
    const s = (filas || [])[0];
    if (!s) return Response.json({ error: 'No existe esa salida' }, { status: 404 });
    if (s.profesor_id !== sesion.id) return Response.json({ error: 'Esta salida no es tuya' }, { status: 403 });

    // ─── He vuelto: guarda la hora real de regreso ───
    if (accion === 'volver') {
      if (s.estado !== 'fuera') return Response.json({ error: 'Esta salida ya está cerrada' }, { status: 400 });
      const ahora = ahoraEnCentro();
      // Si vuelve otro día (se olvidó de pulsar), se cierra con la hora prevista
      const vuelta = ahora.fecha === s.fecha ? aHora(ahora.minutos) : s.hora_vuelta_prevista;
      const { data: act, error } = await sb.from(TABLA)
        .update({ estado: 'vuelto', hora_vuelta_real: vuelta })
        .eq('id', id).eq('estado', 'fuera').select('*');
      if (error) return Response.json({ error: error.message }, { status: 500 });
      if (!act?.length) return Response.json({ error: 'La salida ha cambiado. Recarga.' }, { status: 409 });
      return Response.json({ ok: true, salida: act[0] });
    }

    // ─── Anular (se registró por error o al final no salió) ───
    if (accion === 'anular') {
      if (s.estado !== 'fuera') return Response.json({ error: 'Solo se puede anular mientras está abierta' }, { status: 400 });
      const { data: act, error } = await sb.from(TABLA)
        .update({ estado: 'anulada' })
        .eq('id', id).eq('estado', 'fuera').select('*');
      if (error) return Response.json({ error: error.message }, { status: 500 });
      if (!act?.length) return Response.json({ error: 'La salida ha cambiado. Recarga.' }, { status: 409 });
      return Response.json({ ok: true });
    }

    return Response.json({ error: 'Acción desconocida' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}

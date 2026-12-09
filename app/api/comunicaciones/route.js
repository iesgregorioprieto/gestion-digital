/**
 * COMUNICACIONES Y CONVOCATORIAS
 *
 * Un mismo circuito para dos cosas:
 *
 *   · Aviso        — llega, se lee y se da por enterado
 *   · Convocatoria — además tiene día, hora y lugar; se confirma
 *                    asistencia, se ficha en el momento de la reunión
 *                    y se pueden lanzar votaciones restringidas a
 *                    quienes hayan fichado
 *
 * Quién es destinatario lo decide SIEMPRE el servidor a partir de la
 * ficha del profesor. Si lo decidiera el navegador, bastaría con tocar
 * la petición para leer convocatorias ajenas.
 */

import { createClient } from '@supabase/supabase-js';
import { verificarSesion, esDirectivo, COOKIE } from '@/lib/sesion';
import { enviarPushA } from '@/lib/pushServidor';

let _cliente = null;
function supa() {
  if (!_cliente) {
    _cliente = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );
  }
  return _cliente;
}

async function sesionDe(request) {
  const secreto = process.env.SESSION_SECRET;
  if (!secreto) return null;
  const cookies = request.headers.get('cookie') || '';
  const m = cookies.match(new RegExp(`${COOKIE}=([^;]+)`));
  if (!m) return null;
  return verificarSesion(m[1], secreto);
}

/** Ficha del profesor, para saber a qué grupos pertenece */
async function fichaDe(cliente, id) {
  const { data } = await cliente
    .from('profesores')
    .select('id, nombre, apellidos, departamento, rol, rol_gestion')
    .eq('id', id);
  return (data || [])[0] || null;
}

const CARGOS = { director: 'director', secretario: 'secretario', jefe_estudios: 'jefe_estudios' };

function cargoDe(ficha) {
  const r = (ficha?.rol_gestion || '').toString().trim().toLowerCase();
  if (r.startsWith('director')) return 'director';
  if (r.startsWith('secretari')) return 'secretario';
  if (r.startsWith('jefe') || r.startsWith('jefa')) return 'jefe_estudios';
  return null;
}

/** Convierte lo que venga (lista, texto JSON, lista de Postgres o texto suelto) en lista */
function aLista(v) {
  if (v == null || v === '') return [];
  if (Array.isArray(v)) return v.map(x => String(x).trim()).filter(Boolean);
  const t = String(v).trim();
  if (t.startsWith('[')) {
    try { const j = JSON.parse(t); if (Array.isArray(j)) return j.map(x => String(x).trim()).filter(Boolean); } catch {}
  }
  if (t.startsWith('{') && t.endsWith('}')) {
    return t.slice(1, -1).split(',').map(x => x.replace(/^"|"$/g, '').trim()).filter(Boolean);
  }
  return [t];
}

/** ¿Le toca a esta persona? Acepta ambito como string (antiguo) o array (nuevo) */
export function esDestinatario(c, ficha) {
  if (!ficha) return false;

  // Si el ámbito es un array, basta con encajar en cualquiera de ellos.
  // Según cómo esté definida la columna, la base de datos puede devolver
  // la lista como texto ('["claustro"]' o '{claustro}') en vez de como
  // lista. Sin convertirlo, ningún ámbito casaba y el aviso no le
  // llegaba a nadie (0/0).
  const lista = aLista(c.ambito);
  const dptos = aLista(c.departamento);
  const destinatariosLista = aLista(c.destinatarios);

  const roles = Array.isArray(ficha.rol) ? ficha.rol : [];
  const cargo = cargoDe(ficha);
  const directivo = !!cargo;
  const fichaDpto = (ficha.departamento || '').trim().toLowerCase();

  for (const amb of lista) {
    switch (amb) {
      case 'claustro':        return true;
      case 'jefes_dpto':      if (roles.includes('jefe_departamento')) return true; break;
      case 'tutores':         if (roles.includes('tutor')) return true; break;
      case 'jefes_estudios':  if (cargo === 'jefe_estudios') return true; break;
      case 'director':        if (cargo === 'director') return true; break;
      case 'secretario':      if (cargo === 'secretario') return true; break;
      case 'equipo_directivo':if (directivo) return true; break;
      case 'ccp':             if (roles.includes('jefe_departamento') || directivo) return true; break;
      case 'departamento':
        if (dptos.some(d => d.trim().toLowerCase() === fichaDpto)) return true;
        break;
      case 'manual':
      case 'equipo':
        // Un equipo de trabajo se resuelve al publicar: la convocatoria
        // guarda la lista de personas tal como estaba en ese momento, no
        // una referencia al equipo. Así, si mañana se quita a alguien del
        // equipo, la convocatoria de la semana pasada -- y su acta -- no
        // cambian solas.
        if (destinatariosLista.includes(ficha.id)) return true;
        break;
    }
  }
  return false;
}

/** ¿Sigue abierto el fichaje? Lo decide el reloj del servidor */
function fichajeAbierto(c) {
  if (!c.fichaje_abierto_at) return false;
  if (!c.fichaje_minutos) return true;   // sin límite, hasta que se cierre
  const fin = new Date(c.fichaje_abierto_at).getTime() + c.fichaje_minutos * 60000;
  return Date.now() < fin;
}

export async function GET(request) {
  const sesion = await sesionDe(request);
  if (!sesion) return Response.json({ error: 'sin_sesion', comunicaciones: [] }, { status: 401 });

  const cliente = supa();
  const url = new URL(request.url);
  const todas = url.searchParams.get('todas') === '1' && esDirectivo(sesion);

  const { data: lista, error } = await cliente
    .from('comunicaciones')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) return Response.json({ error: error.message, comunicaciones: [] }, { status: 500 });

  const ficha = await fichaDe(cliente, sesion.id);
  const salida = [];

  for (const c of lista || []) {
    const mia = esDestinatario(c, ficha);

    // Dirección puede pedir todas para gestionarlas; el resto, solo las suyas
    if (!todas && !mia) continue;

    // Caducadas: no se enseñan al profesorado, sí a dirección
    if (!todas && c.caduca_at && new Date(c.caduca_at) < new Date()) continue;

    const { data: mias } = await cliente
      .from('comunicaciones_respuestas')
      .select('*')
      .eq('comunicacion_id', c.id)
      .eq('profesor_id', sesion.id);
    const miRespuesta = (mias || [])[0] || null;

    const fila = {
      ...c,
      esMia: mia,
      fichajeAbierto: fichajeAbierto(c),
      fichajeCierre: c.fichaje_abierto_at && c.fichaje_minutos
        ? new Date(new Date(c.fichaje_abierto_at).getTime() + c.fichaje_minutos * 60000)
        : null,
      miRespuesta,
    };

    // Dirección ve el detalle de quién ha respondido
    if (todas) {
      const { data: todasResp } = await cliente
        .from('comunicaciones_respuestas')
        .select('*')
        .eq('comunicacion_id', c.id);
      fila.respuestas = todasResp || [];

      // Quiénes deberían recibirla, para poder listar también a los
      // que no han respondido en el informe.
      const { data: profes } = await cliente
        .from('profesores')
        .select('id, nombre, apellidos, departamento, rol, rol_gestion, tipo_contrato')
        .eq('estado', 'activo')
        .order('apellidos');
      // Las plazas vacantes no son destinatarios (no hay nadie que lo lea)
      const destinatarios = (profes || []).filter(p => p.tipo_contrato !== 'Plaza vacante' && esDestinatario(c, p));
      fila.totalDestinatarios = destinatarios.length;
      fila.listaDestinatarios = destinatarios.map(p => ({
        id: p.id,
        nombre: `${p.apellidos}, ${p.nombre}`,
        departamento: p.departamento || '',
      }));
    }

    salida.push(fila);
  }

  return Response.json({ comunicaciones: salida });
}

export async function POST(request) {
  const sesion = await sesionDe(request);
  if (!sesion) return Response.json({ error: 'sin_sesion' }, { status: 401 });

  try {
    const { accion, id, datos } = await request.json();
    const cliente = supa();

    // ─── Responder: enterado, asistencia y fichaje ───
    if (['leida', 'asistencia', 'fichar'].includes(accion)) {
      const { data: cs } = await cliente.from('comunicaciones').select('*').eq('id', id);
      const c = (cs || [])[0];
      if (!c) return Response.json({ error: 'No existe' }, { status: 404 });

      const ficha = await fichaDe(cliente, sesion.id);
      if (!esDestinatario(c, ficha)) {
        return Response.json({ error: 'No va dirigida a ti' }, { status: 403 });
      }

      if (accion === 'fichar' && !fichajeAbierto(c)) {
        return Response.json({ error: 'El fichaje está cerrado' }, { status: 400 });
      }

      const fila = {
        comunicacion_id: c.id,
        profesor_id: sesion.id,
        profesor_nombre: `${ficha.apellidos}, ${ficha.nombre}`,
        leida_at: new Date().toISOString(),
      };
      if (accion === 'asistencia') fila.asistira = datos?.asistira === true;
      if (accion === 'fichar')     fila.fichado_at = new Date().toISOString();

      const { error } = await cliente
        .from('comunicaciones_respuestas')
        .upsert([fila], { onConflict: 'comunicacion_id,profesor_id' });
      if (error) return Response.json({ error: error.message }, { status: 500 });
      return Response.json({ ok: true });
    }

    // ─── A partir de aquí, solo dirección ───
    if (!esDirectivo(sesion)) return Response.json({ error: 'sin_permisos' }, { status: 403 });

    if (accion === 'crear') {
      if (!datos?.titulo?.trim())  return Response.json({ error: 'Falta el título' }, { status: 400 });
      if (!datos?.mensaje?.trim()) return Response.json({ error: 'Falta el mensaje' }, { status: 400 });

      // Si va dirigida a equipos de trabajo, se resuelven sus miembros
      // ahora y se guardan en 'destinatarios'. La convocatoria queda con
      // la foto del equipo en el momento de publicarla: editar el equipo
      // mañana no reescribe lo ya convocado ni su acta.
      let destinatarios = datos.destinatarios || null;
      const ambitosPedidos = Array.isArray(datos.ambito) ? datos.ambito : [datos.ambito];
      if (ambitosPedidos.includes('equipo') && Array.isArray(datos.equipos) && datos.equipos.length > 0) {
        const { data: eqs } = await cliente
          .from('equipos').select('miembros').in('id', datos.equipos);
        const deEquipos = (eqs || []).flatMap(e => e.miembros || []);
        destinatarios = [...new Set([...(destinatarios || []), ...deEquipos])];
      }

      // «banner»: una línea en el banner «Hoy» hasta una fecha (sin ventana)
      const tipo = ['convocatoria', 'banner'].includes(datos.tipo) ? datos.tipo : 'aviso';
      if (tipo === 'banner' && !datos.caduca_at) {
        return Response.json({ error: 'Indica hasta qué día se muestra en el banner' }, { status: 400 });
      }

      const fila = {
        tipo,
        titulo: datos.titulo.trim(),
        mensaje: datos.mensaje.trim(),
        ambito: datos.ambito || 'claustro',
        departamento: datos.departamento || null,
        destinatarios,
        fecha_reunion: datos.fecha_reunion || null,
        hora_reunion: datos.hora_reunion || null,
        lugar: datos.lugar || null,
        caduca_at: datos.caduca_at || null,
        creada_por: sesion.nombre || 'Dirección',
      };

      // Imágenes del aviso (capturas, carteles): solo las subidas al
      // almacén de carteles o las de la propia app (/avisos/...). Hasta 6.
      const baseCarteles = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/carteles/`;
      const imagenes = (Array.isArray(datos.imagenes) ? datos.imagenes : [])
        .map(u => String(u || '').trim())
        .filter(u => u.startsWith(baseCarteles) || /^\/avisos\/[\w.-]+$/.test(u))
        .slice(0, 6);
      if (imagenes.length) fila.imagenes = imagenes;
      // Caducidad de una ventana: un número de horas desde ahora
      const horas = Number(datos.caduca_horas);
      if (tipo === 'aviso' && Number.isFinite(horas) && horas > 0 && horas <= 24 * 60) {
        fila.caduca_at = new Date(Date.now() + horas * 3600000).toISOString();
      }

      const { data, error } = await cliente.from('comunicaciones').insert([fila]).select('id');
      if (error) {
        const falta = tipo === 'banner' && /tipo_check/.test(error.message || '');
        const sinImagenes = /imagenes/.test(error.message || '');
        return Response.json({ error: falta ? 'Falta ejecutar supabase/avisos_banner.sql en Supabase.'
          : sinImagenes ? 'Falta ejecutar supabase/comunicaciones_imagenes.sql en Supabase.' : error.message }, { status: 500 });
      }
      // Notificación al móvil de cada destinatario, para que se entere
      // aunque no tenga la aplicación abierta. Una sola, al publicar.
      // Los de «solo banner» no la llevan: son una línea discreta.
      let enviados = 0;
      const { data: profes } = await cliente
        .from('profesores')
        .select('id, departamento, rol, rol_gestion, tipo_contrato')
        .eq('estado', 'activo');
      const todosIds = (profes || [])
        .filter(p => p.tipo_contrato !== 'Plaza vacante' && esDestinatario(fila, p))
        .map(p => p.id);
      if (tipo === 'aviso') {
        const ids = todosIds.filter(pid => pid !== sesion.id);
        const r = await enviarPushA(cliente, ids, {
          titulo: `📢 ${fila.titulo}`,
          cuerpo: fila.mensaje,
          url: '/profesor',
        });
        enviados = r.enviados || 0;
      }
      return Response.json({ ok: true, id: (data || [])[0]?.id, enviados, destinatarios: todosIds.length });
    }

    if (accion === 'abrir_fichaje') {
      const { error } = await cliente.from('comunicaciones').update({
        fichaje_abierto_at: new Date().toISOString(),
        fichaje_minutos: datos?.minutos ? parseInt(datos.minutos, 10) : null,
      }).eq('id', id);
      if (error) return Response.json({ error: error.message }, { status: 500 });
      return Response.json({ ok: true });
    }

    if (accion === 'cerrar_fichaje') {
      // Se cierra dejando el minutaje a cero desde ahora
      const { error } = await cliente.from('comunicaciones')
        .update({ fichaje_minutos: 0, fichaje_abierto_at: new Date(Date.now() - 1000).toISOString() })
        .eq('id', id);
      if (error) return Response.json({ error: error.message }, { status: 500 });
      return Response.json({ ok: true });
    }

    // Fichar a mano a quien no tenga la aplicación
    if (accion === 'fichar_a_mano') {
      const { data: profes } = await cliente
        .from('profesores').select('nombre, apellidos').eq('id', datos?.profesor_id);
      const p = (profes || [])[0];
      if (!p) return Response.json({ error: 'Ese profesor no existe' }, { status: 400 });

      const { error } = await cliente.from('comunicaciones_respuestas').upsert([{
        comunicacion_id: id,
        profesor_id: datos.profesor_id,
        profesor_nombre: `${p.apellidos}, ${p.nombre}`,
        fichado_at: new Date().toISOString(),
        a_mano_por: sesion.nombre || 'Dirección',
      }], { onConflict: 'comunicacion_id,profesor_id' });
      if (error) return Response.json({ error: error.message }, { status: 500 });
      return Response.json({ ok: true });
    }

    if (accion === 'cerrar') {
      const { error } = await cliente.from('comunicaciones')
        .update({ estado: 'cerrada' }).eq('id', id);
      if (error) return Response.json({ error: error.message }, { status: 500 });
      return Response.json({ ok: true });
    }

    if (accion === 'eliminar') {
      const { error } = await cliente.from('comunicaciones').delete().eq('id', id);
      if (error) return Response.json({ error: error.message }, { status: 500 });
      return Response.json({ ok: true });
    }

    return Response.json({ error: 'Acción no reconocida' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: 'Error al procesar la petición' }, { status: 500 });
  }
}

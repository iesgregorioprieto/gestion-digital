import { conSustitutoEn } from '@/lib/sustituciones';
import { createClient } from '@supabase/supabase-js';
import { verificarSesion, esDirectivo, COOKIE } from '@/lib/sesion';
import { claveServidor } from '@/lib/claveServidor';
import { getConfigCurso, calcularAntiguedad, calcularDiasDLD, plazoSolicitudDLD, sePuedePedirDLD, clasificarDia } from '@/lib/curso';
import { avisarDireccion } from '@/lib/notificaciones';
import { coincidenciasEnServidor } from '@/lib/coincidenciasEventos';
import { rehacerReparto } from '@/lib/rehacerReparto';
import { enviarPushA } from '@/lib/pushServidor';

/**
 * DLD CONCEDIDO → AUSENCIA DEL PROFESOR (Luis Javier, 26/10/2026)
 *
 * Al aprobar José María un DLD se registra sola la ausencia del
 * profesor, con las horas y tareas que dejó en la solicitud. Desde ahí
 * el cuadrante de guardias la cubre como cualquier otra, sale en el
 * escenario del día y el profesor puede completar o cambiar sus tareas
 * en «Mis ausencias». Así nadie tiene que notificarla a mano: hacerlo
 * duplicaba las guardias (Edith Sandor, 30/10/2026).
 *
 * Se crea a través de /api/ausencias, para que pase por las mismas
 * reglas: horas día a día contra el horario, no dos ausencias el mismo
 * día y reparto de guardias al momento. Si ya tenía una ausencia ese
 * día, no se crea otra. Nunca lanza: el DLD ya está aprobado.
 *
 * Devuelve true si ha creado la ausencia (y con ella rehecho el reparto).
 */
async function registrarAusenciaDelDld(request, dldId, { sinReparto = false } = {}) {
  try {
    const { data } = await supa().from('dld')
      .select('id, profesor_id, profesor_nombre, fecha_solicitada, horas')
      .eq('id', dldId);
    const d = (data || [])[0];
    if (!d?.profesor_id || !d.fecha_solicitada) return false;

    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://app.iesgregorioprieto.com';
    const r = await fetch(`${baseUrl}/api/ausencias`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Cookie': request.headers.get('cookie') || '' },
      body: JSON.stringify({
        accion: 'crear',
        sin_reparto: sinReparto,
        datos: {
          profesor_id: d.profesor_id,
          profesor_nombre: d.profesor_nombre || null,
          fecha_inicio: d.fecha_solicitada,
          fecha_fin: d.fecha_solicitada,
          subtipo: 'dld',
          tipo: 'prevista',
          motivo: '🗓️ Día de libre disposición concedido',
          horas: Array.isArray(d.horas) ? d.horas : [],
          datos_extra: { dld_id: d.id },
        },
      }),
    });
    const creada = r.ok;
    if (!creada && r.status !== 409) {
      console.error('ausencia del DLD:', r.status, await r.text().catch(() => ''));
    }

    // Aviso al profesor: tiene que revisar o completar sus tareas. Solo si
    // se ha creado: si ya tenía otra ausencia ese día, no hay nada nuevo.
    if (!creada) return false;
    const f = d.fecha_solicitada.split('-').reverse().join('/');
    await enviarPushA(supa(), [d.profesor_id], {
      titulo: '✅ DLD concedido',
      cuerpo: `Tu día libre del ${f} ya está en Mis ausencias. Entra y rellena o revisa las tareas para tus grupos.`,
      url: '/ausencias',
    }).catch(err => console.error('push DLD concedido:', err?.message));

    return creada;
  } catch (e) {
    console.error('registrar ausencia del DLD:', e?.message);
    return false;
  }
}

/** Al revocar o borrar un DLD, su ausencia automática sobra. */
async function borrarAusenciaDelDld(dldId) {
  try {
    const { error } = await supa().from('ausencias').delete()
      .eq('subtipo', 'dld').eq('datos_extra->>dld_id', String(dldId));
    if (error) console.error('borrar ausencia del DLD:', error.message);
  } catch (e) {
    console.error('borrar ausencia del DLD:', e?.message);
  }
}

/**
 * SOLICITUDES DE DLD
 *
 * Antes el navegador escribía directamente en la tabla, y el
 * `profesor_id` salía de sessionStorage. Cualquiera podía cambiarlo
 * desde la consola y pedir un día libre a nombre de otra persona,
 * aprobarse el suyo propio o borrar solicitudes ajenas.
 *
 * Ahora:
 *   - Solicitar    → cualquiera con sesión, siempre para sí mismo
 *   - Resolver     → solo equipo directivo, y solo si sigue pendiente
 *   - Revocar      → solo equipo directivo
 *   - Borrar       → solo equipo directivo
 *
 * El estado nunca lo decide el navegador.
 */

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
  const cookies = request.headers.get('cookie') || '';
  const m = cookies.match(new RegExp(`${COOKIE}=([^;]+)`));
  if (!m) return null;
  return verificarSesion(m[1], secreto);
}

/**
 * LECTURA DE SOLICITUDES
 *
 * Cada modo devuelve solo lo que esa pantalla necesita:
 *   mias       → las propias, completas
 *   calendario → sin motivos ni causas: solo fecha, estado y quién,
 *                que es lo que pinta el semáforo del calendario
 *   cuadrante  → quién falta ese día y en qué horas, para las guardias
 *   (sin modo) → todo, y solo para el equipo directivo
 *
 * La descripción de la causa y el motivo de rechazo no salen nunca
 * salvo a quien es dueño de la solicitud o al equipo directivo.
 */
export async function GET(request) {
  const sesion = await sesionDe(request);
  if (!sesion?.id) return Response.json({ error: 'sin_sesion', solicitudes: [] }, { status: 401 });

  const url = new URL(request.url);
  const modo = url.searchParams.get('modo');

  // ── Las mías ──
  //
  // Devuelve también el perfil que hace falta para calcular los días que
  // le corresponden. Antes la pantalla lo leía de `profesores` desde el
  // navegador, pero ahí los permisos están cerrados: si la lectura
  // fallaba, la antigüedad se quedaba en 0 y a un funcionario de carrera
  // con 27 años de servicio le salía 1 día y sin derecho a CANOSO.
  if (modo === 'mias') {
    const { data, error } = await supa().from('dld').select('*')
      .eq('profesor_id', sesion.id).order('created_at', { ascending: false });
    if (error) return Response.json({ error: error.message, solicitudes: [] }, { status: 500 });

    const { data: profRows } = await supa().from('profesores')
      .select('tipo_contrato, departamento, antiguedad_centro, antiguedad_cuerpo, anio_centro, anio_cuerpo, anio_nacimiento')
      .eq('id', sesion.id);
    const prof = (profRows || [])[0] || null;

    let perfil = null;
    if (prof) {
      const cfg = await getConfigCurso();
      perfil = {
        tipo_contrato: prof.tipo_contrato || '',
        departamento: prof.departamento || '',
        anio_nacimiento: prof.anio_nacimiento || null,
        antiguedad_centro: calcularAntiguedad(prof.anio_centro, prof.antiguedad_centro, cfg),
        antiguedad_cuerpo: calcularAntiguedad(prof.anio_cuerpo, prof.antiguedad_cuerpo, cfg),
      };
    }

    return Response.json({ solicitudes: data || [], perfil });
  }

  // ── Calendario de carga: lo ve todo el claustro, sin motivos ──
  if (modo === 'calendario') {
    const desde = url.searchParams.get('desde');
    const hasta = url.searchParams.get('hasta');
    if (!desde || !hasta) return Response.json({ error: 'Faltan fechas', solicitudes: [] }, { status: 400 });

    const { data, error } = await supa().from('dld')
      .select('fecha_solicitada, estado, profesor_id, profesor_nombre, tipo_dld')
      .gte('fecha_solicitada', desde).lte('fecha_solicitada', hasta)
      .in('estado', ['aprobada', 'pendiente']);
    if (error) return Response.json({ error: error.message, solicitudes: [] }, { status: 500 });
    return Response.json({ solicitudes: data || [] });
  }

  // ── Cuadrante de guardias: quién falta ese día y qué clases deja ──
  if (modo === 'cuadrante') {
    const fecha = url.searchParams.get('fecha');
    if (!fecha) return Response.json({ error: 'Falta la fecha', solicitudes: [] }, { status: 400 });

    const { data, error } = await supa().from('dld')
      .select('profesor_id, profesor_nombre, horas, grupos_afectados, guardias_horario')
      .eq('fecha_solicitada', fecha).eq('estado', 'aprobada');
    if (error) return Response.json({ error: error.message, solicitudes: [] }, { status: 500 });
    // De baja y con sustituto: su DLD ya no deja clases que cubrir.
    const { data: profes } = await supa().from('profesores')
      .select('id, en_baja, fecha_baja, sustituto_id, titular_id');
    const sustituidos = conSustitutoEn(profes, fecha);
    return Response.json({
      solicitudes: (data || []).filter(d => !sustituidos.has(d.profesor_id)),
      concedidos: (data || []).length,   // para el cupo del día cuentan todos
    });
  }

  // ── Todo: solo equipo directivo ──
  if (!esDirectivo(sesion)) {
    return Response.json({ error: 'sin_permisos', solicitudes: [] }, { status: 403 });
  }
  const { data, error } = await supa().from('dld').select('*')
    .order('created_at', { ascending: false });
  if (error) return Response.json({ error: error.message, solicitudes: [] }, { status: 500 });

  // El contrato y la antigüedad se refrescan desde la ficha. En la fila
  // quedó una copia del día en que se pidió, con la antigüedad congelada
  // en años; si luego se corrige la ficha, dirección seguiría viendo lo
  // viejo y le saldrían días distintos a los que ve el profesor.
  const { data: profes } = await supa().from('profesores')
    .select('id, tipo_contrato, antiguedad_centro, antiguedad_cuerpo, anio_centro, anio_cuerpo, anio_nacimiento');
  const cfg = await getConfigCurso();
  const porId = {};
  for (const p of profes || []) porId[p.id] = p;

  const solicitudes = (data || []).map(s => {
    const p = porId[s.profesor_id];
    if (!p) return s;
    return {
      ...s,
      tipo_contrato: p.tipo_contrato || s.tipo_contrato,
      anio_nacimiento: p.anio_nacimiento || null,
      antiguedad_centro: calcularAntiguedad(p.anio_centro, p.antiguedad_centro, cfg),
      antiguedad_cuerpo: calcularAntiguedad(p.anio_cuerpo, p.antiguedad_cuerpo, cfg),
    };
  });

  return Response.json({ solicitudes });
}

export async function POST(request) {
  try {
    const sesion = await sesionDe(request);
    if (!sesion?.id) return Response.json({ error: 'sin_sesion' }, { status: 401 });

    const { accion, id, datos } = await request.json();
    if (!accion) return Response.json({ error: 'Falta la acción' }, { status: 400 });

    // ─── Pedir un día ───
    if (accion === 'solicitar') {
      if (!datos?.fecha_solicitada || !/^\d{4}-\d{2}-\d{2}$/.test(String(datos.fecha_solicitada))) {
        return Response.json({ error: 'Falta la fecha' }, { status: 400 });
      }

      /**
       * Tipo y día válidos, comprobados también aquí (no solo en el
       * formulario): una pantalla vieja o en caché podía mandar un tipo
       * retirado, un fin de semana o un día de vacaciones.
       */
      const TIPOS_DLD = ['no_lectivo', '1_lectivo', '2_lectivo', 'canoso'];
      if (!TIPOS_DLD.includes(datos.tipo_dld)) {
        return Response.json({ error: 'Elige el tipo de día que solicitas.' }, { status: 400 });
      }
      {
        const cfgDia = await getConfigCurso();
        if (!sePuedePedirDLD(datos.fecha_solicitada, cfgDia)) {
          const motivo = clasificarDia(datos.fecha_solicitada, cfgDia).motivo;
          return Response.json({ error: `Ese día no se puede pedir${motivo ? ': ' + motivo.toLowerCase() : ''}.` }, { status: 400 });
        }
      }

      /**
       * Un mismo tipo de día no se puede pedir dos veces en el curso
       * mientras haya otra solicitud de ese tipo pendiente o concedida.
       * El formulario solo miraba las concedidas, y el servidor nada:
       * salían dos «1º lectivo» pendientes a la vez.
       */
      {
        const { data: previas } = await supa().from('dld')
          .select('id, estado, fecha_solicitada')
          .eq('profesor_id', sesion.id)
          .eq('tipo_dld', datos.tipo_dld)
          .is('curso_archivado', null)
          .in('estado', ['pendiente', 'aprobada'])
          .limit(1);
        const previa = (previas || [])[0];
        if (previa) {
          return Response.json({ error: previa.estado === 'aprobada'
            ? 'Ya tienes concedido este tipo de día en este curso.'
            : `Ya tienes una solicitud pendiente de este tipo (${previa.fecha_solicitada}). Si quieres cambiar la fecha, retírala primero.` }, { status: 400 });
        }
      }

      /**
       * ¿Le corresponde ese tipo? El formulario ya lo bloquea, pero aquí se
       * comprueba otra vez con los datos de la ficha (la antigüedad sale de
       * la hoja de servicios): antes el servidor aceptaba cualquier tipo y
       * solo frenaba a un CANOSO sin derecho que dirección se diera cuenta.
       */
      if (datos.tipo_dld === 'canoso' || datos.tipo_dld === '2_lectivo') {
        const { data: pr } = await supa().from('profesores')
          .select('tipo_contrato, anio_cuerpo, antiguedad_cuerpo, anio_nacimiento').eq('id', sesion.id);
        const p = (pr || [])[0] || {};
        const cfg = await getConfigCurso();
        const { moscosos, tieneDerechoCanoso } = calcularDiasDLD(
          p.tipo_contrato || '', calcularAntiguedad(p.anio_cuerpo, p.antiguedad_cuerpo, cfg), p.anio_nacimiento || null);
        if (datos.tipo_dld === 'canoso' && !tieneDerechoCanoso) {
          return Response.json({ error: 'No te corresponde el día CANOSO: hacen falta 55 años o 18 años de servicio. Revisa tus datos en Mis datos (año de nacimiento y hoja de servicios).' }, { status: 400 });
        }
        if (datos.tipo_dld === '2_lectivo' && moscosos < 2) {
          return Response.json({ error: 'Con tu tipo de nombramiento no te corresponde un segundo día lectivo.' }, { status: 400 });
        }
      }

      /**
       * Plazos de la Resolución de 18/07/2024 (apartado 7): máximo 30 días
       * hábiles y mínimo 2. El formulario ya lo comprueba, pero una pantalla
       * abierta desde hace días o una versión antigua en caché lo saltaba:
       * el servidor no miraba la fecha (incidencia #229).
       */
      {
        const plazo = plazoSolicitudDLD(datos.fecha_solicitada, await getConfigCurso());
        if (plazo.estado === 'muy_pronto') {
          return Response.json({ error: '⛔ ' + plazo.mensaje }, { status: 400 });
        }
        if (plazo.estado === 'muy_tarde' && !datos.causa_sobrevenida) {
          return Response.json({ error: '⚠️ ' + plazo.mensaje + ' Si es tu caso, marca la casilla de causa sobrevenida y explica el motivo.' }, { status: 400 });
        }
      }

      // Solo los campos del formulario: el resto de columnas (estado,
      // resolución, archivado…) nunca se aceptan del navegador.
      const CAMPOS = ['profesor_nombre', 'tipo_contrato', 'tipo_dld', 'fecha_solicitada',
        'grupos_afectados', 'guardias_horario', 'horas', 'tipo_guardia', 'causa_sobrevenida',
        'descripcion_causa', 'antiguedad_centro', 'antiguedad_cuerpo', 'departamento'];
      const fila = {};
      for (const k of CAMPOS) if (datos[k] !== undefined) fila[k] = datos[k];
      // Siempre a nombre de quien tiene la sesión, y siempre pendiente.
      fila.profesor_id = sesion.id;
      if (sesion.nombre) fila.profesor_nombre = sesion.nombre;
      fila.estado = 'pendiente';

      const { data, error } = await supa().from('dld').insert([fila]).select('id');
      if (error) return Response.json({ error: error.message }, { status: 500 });

      // Aviso al director. Si el correo falla, la solicitud ya está
      // guardada: no se devuelve error por eso.
      try {
        await avisarDireccion(supa(), 'dld_solicitada', {
          profesor: fila.profesor_nombre || sesion.nombre || '',
          fecha: fila.fecha_solicitada,
          tipo_dld: fila.tipo_dld || '',
          departamento: fila.departamento || '',
          // Norma (apdo. 4): no se concede si coincide con una jornada
          // obligatoria (claustro, evaluación…). Se avisa a dirección.
          coincidencias: await coincidenciasEnServidor(supa(), { fecha_inicio: fila.fecha_solicitada }),
        });
      } catch (e) {
        console.error('aviso dld_solicitada:', e?.message);
      }

      return Response.json({ ok: true, id: (data || [])[0]?.id });
    }

    // ─── Registrar una solicitud llegada en papel ───
    // Mientras no todo el claustro use el portal, secretaría necesita
    // meter aquí las que llegan en formulario impreso. Si no, dirección
    // no ve el total del día y el límite de un tercio de la plantilla
    // se calcula sobre datos incompletos.
    //
    // Va a nombre del profesor, así que le cuenta en su cupo y la verá
    // en cuanto entre en el portal.
    if (accion === 'registrar_por_otro') {
      if (!esDirectivo(sesion)) return Response.json({ error: 'sin_permisos' }, { status: 403 });
      if (!datos?.fecha_solicitada) return Response.json({ error: 'Falta la fecha' }, { status: 400 });

      const email = (datos.email_solicitante || '').trim().toLowerCase();
      let profe = null;

      // Puede venir por dos vías: alguien que ya está en el portal, o
      // alguien que todavía no. En el segundo caso se guardan sus datos
      // y el correo, y la solicitud se vincula sola en cuanto se dé de
      // alta. Nunca se crea aquí una ficha de profesor.
      if (datos.profesor_id) {
        const { data: profes } = await supa()
          .from('profesores')
          .select('id, nombre, apellidos, departamento, tipo_contrato, antiguedad_centro, antiguedad_cuerpo')
          .eq('id', datos.profesor_id);
        profe = (profes || [])[0];
        if (!profe) return Response.json({ error: 'Ese profesor no existe' }, { status: 400 });
      } else {
        if (!datos.apellidos?.trim() || !datos.nombre?.trim()) {
          return Response.json({ error: 'Faltan el nombre y los apellidos' }, { status: 400 });
        }
        if (!email) return Response.json({ error: 'Falta el correo' }, { status: 400 });

        // Si esa dirección ya está en el portal, se usa su ficha
        const { data: porEmail } = await supa()
          .from('profesores')
          .select('id, nombre, apellidos, departamento, tipo_contrato, antiguedad_centro, antiguedad_cuerpo')
          .ilike('email', email);
        profe = (porEmail || [])[0] || null;
      }

      // No dejar dos solicitudes del mismo día para la misma persona
      const repetida = supa().from('dld').select('id')
        .eq('fecha_solicitada', datos.fecha_solicitada)
        .neq('estado', 'rechazada');
      const { data: repes } = profe
        ? await repetida.eq('profesor_id', profe.id)
        : await repetida.ilike('email_solicitante', email);
      if ((repes || []).length > 0) {
        return Response.json({ error: 'Esa persona ya tiene una solicitud para ese día' }, { status: 400 });
      }

      const fila = {
        profesor_id: profe?.id || null,
        profesor_nombre: profe
          ? `${profe.apellidos}, ${profe.nombre}`
          : `${datos.apellidos.trim()}, ${datos.nombre.trim()}`,
        email_solicitante: email || null,
        departamento: profe?.departamento || datos.departamento || null,
        tipo_contrato: profe?.tipo_contrato || null,
        antiguedad_centro: profe?.antiguedad_centro ?? null,
        antiguedad_cuerpo: profe?.antiguedad_cuerpo ?? null,
        tipo_dld: datos.tipo_dld,
        fecha_solicitada: datos.fecha_solicitada,
        causa_sobrevenida: datos.causa_sobrevenida || false,
        descripcion_causa: datos.descripcion_causa || null,
        estado: 'pendiente',
        // Queda constancia de que no la metió el interesado
        registrada_por: sesion.nombre || 'Secretaría',
      };

      const { data, error } = await supa().from('dld').insert([fila]).select('id');
      if (error) return Response.json({ error: error.message }, { status: 500 });

      // También avisa: para dirección es una solicitud más, aunque haya
      // entrado en papel.
      try {
        await avisarDireccion(supa(), 'dld_solicitada', {
          profesor: fila.profesor_nombre,
          fecha: fila.fecha_solicitada,
          tipo_dld: fila.tipo_dld || '',
          departamento: fila.departamento || '',
          // Norma (apdo. 4): no se concede si coincide con una jornada
          // obligatoria (claustro, evaluación…). Se avisa a dirección.
          coincidencias: await coincidenciasEnServidor(supa(), { fecha_inicio: fila.fecha_solicitada }),
        });
      } catch (e) {
        console.error('aviso dld_solicitada (papel):', e?.message);
      }

      return Response.json({ ok: true, id: (data || [])[0]?.id });
    }

    // ─── Resolver: aprobar o denegar ───
    if (accion === 'resolver') {
      if (!esDirectivo(sesion)) return Response.json({ error: 'sin_permisos' }, { status: 403 });
      if (!id || !datos?.estado) return Response.json({ error: 'Faltan datos' }, { status: 400 });
      if (!['aprobada', 'rechazada'].includes(datos.estado)) {
        return Response.json({ error: 'estado_no_valido' }, { status: 400 });
      }

      // Solo si sigue pendiente: si el director y jefatura la tocan casi
      // a la vez, el segundo no pisa al primero ni manda un correo que
      // contradiga al anterior.
      const { data, error } = await supa().from('dld').update({
        estado: datos.estado,
        resuelto_at: new Date().toISOString(),
        resuelto_por: datos.resuelto_por || sesion.nombre || '',
        motivo_rechazo: datos.motivo_rechazo ?? null,
      }).eq('id', id).eq('estado', 'pendiente').select('id');

      if (error) return Response.json({ error: error.message }, { status: 500 });
      if (!data || data.length === 0) {
        return Response.json({ error: 'ya_resuelta' }, { status: 409 });
      }
      // Un DLD aprobado para hoy o mañana tiene que salir ya en guardias,
      // no al día siguiente con el cron (#132).
      // Crear la ausencia ya rehace el reparto; si no se ha creado (ya
      // tenía una ese día), se rehace aquí.
      if (datos.estado === 'aprobada') {
        const creada = await registrarAusenciaDelDld(request, id);
        if (!creada) await rehacerReparto(request);
      }
      return Response.json({ ok: true });
    }

    // ─── Pasar a ausencias los DLD concedidos antes del 26/10/2026 ───
    // Desde ese día, aprobar un DLD crea sola la ausencia. Los aprobados
    // antes, de hoy en adelante, se pasan con esta acción (un botón en
    // Gestión → DLD). Se puede repetir: los que ya la tienen se saltan.
    if (accion === 'pasar_a_ausencias') {
      if (!esDirectivo(sesion)) return Response.json({ error: 'sin_permisos' }, { status: 403 });
      const hoy = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
      }).format(new Date());

      const { data: dlds, error } = await supa().from('dld')
        .select('id, profesor_id, fecha_solicitada')
        .eq('estado', 'aprobada').gte('fecha_solicitada', hoy)
        .not('profesor_id', 'is', null)
        .order('fecha_solicitada');
      if (error) return Response.json({ error: error.message }, { status: 500 });

      const { data: aus } = await supa().from('ausencias')
        .select('profesor_id, fecha_inicio, fecha_fin')
        .gte('fecha_fin', hoy);
      const tiene = d => (aus || []).some(a => a.profesor_id === d.profesor_id
        && a.fecha_inicio <= d.fecha_solicitada && (a.fecha_fin || a.fecha_inicio) >= d.fecha_solicitada);

      const pendientes = (dlds || []).filter(d => !tiene(d));
      const LOTE = 15;   // que la petición no se haga eterna
      let creadas = 0;
      for (const d of pendientes.slice(0, LOTE)) {
        if (await registrarAusenciaDelDld(request, d.id, { sinReparto: true })) creadas++;
      }
      if (creadas > 0) await rehacerReparto(request);
      return Response.json({
        ok: true, creadas,
        ya_tenian: (dlds || []).length - pendientes.length,
        quedan: Math.max(0, pendientes.length - LOTE),
      });
    }

    // ─── Revocar un permiso ya concedido ───
    if (accion === 'revocar') {
      if (!esDirectivo(sesion)) return Response.json({ error: 'sin_permisos' }, { status: 403 });
      if (!id) return Response.json({ error: 'Falta el identificador' }, { status: 400 });

      const { error } = await supa().from('dld').update({
        estado: 'rechazada',
        resuelto_at: new Date().toISOString(),
        resuelto_por: datos?.resuelto_por || sesion.nombre || '',
        motivo_rechazo: datos?.motivo_rechazo ?? null,
      }).eq('id', id);

      if (error) return Response.json({ error: error.message }, { status: 500 });
      // Revocado: el profesor vuelve a estar en el centro y nadie tiene
      // que cubrirle. Su ausencia automática desaparece con él.
      await borrarAusenciaDelDld(id);
      await rehacerReparto(request);
      return Response.json({ ok: true });
    }

    // ─── Reabrir una solicitud rechazada (o revocada) ───
    //
    // Petición de José María (30/09/2026): si se rechazó por error o ha
    // cambiado la situación, la solicitud vuelve a pendiente y la
    // dirección la resuelve de nuevo por el camino normal (aprobar o
    // rechazar), con sus alertas, límites y avisos al profesor.
    // Solo desde 'rechazada': no toca aprobadas ni canceladas.
    if (accion === 'reabrir') {
      if (!esDirectivo(sesion)) return Response.json({ error: 'sin_permisos' }, { status: 403 });
      if (!id) return Response.json({ error: 'Falta el identificador' }, { status: 400 });

      const { data, error } = await supa().from('dld').update({
        estado: 'pendiente',
        resuelto_at: null,
        resuelto_por: null,
        motivo_rechazo: null,
      }).eq('id', id).eq('estado', 'rechazada').select('id');

      if (error) return Response.json({ error: error.message }, { status: 500 });
      if (!data || data.length === 0) {
        return Response.json({ error: 'no_rechazada' }, { status: 409 });
      }
      return Response.json({ ok: true });
    }

    // ─── Borrar ───
    if (accion === 'borrar') {
      if (!esDirectivo(sesion)) return Response.json({ error: 'sin_permisos' }, { status: 403 });
      if (!id) return Response.json({ error: 'Falta el identificador' }, { status: 400 });

      const { error } = await supa().from('dld').delete().eq('id', id);
      if (error) return Response.json({ error: error.message }, { status: 500 });
      await borrarAusenciaDelDld(id);
      await rehacerReparto(request);
      return Response.json({ ok: true });
    }

    // ─── Marcar/desmarcar «Tramitado en Delphos» en el informe para la
    // Delegación (mismo mecanismo que en Ausencias). ───
    if (accion === 'tramitar') {
      if (!esDirectivo(sesion)) return Response.json({ error: 'sin_permisos' }, { status: 403 });
      if (!id) return Response.json({ error: 'Falta el identificador' }, { status: 400 });

      // El checkbox y las observaciones se guardan por separado: escribir
      // una nota no tiene por qué marcar la fila como tramitada, y
      // marcarla no debe borrar lo que Elena ya había anotado.
      const cambios = {};
      if (datos?.tramitado !== undefined) {
        const marcar = !!datos.tramitado;
        cambios.tramitado = marcar;
        cambios.tramitado_por = marcar ? sesion.id : null;
        cambios.tramitado_at = marcar ? new Date().toISOString() : null;
      }
      if (datos?.observaciones !== undefined) {
        cambios.tramitado_obs = String(datos.observaciones).trim() || null;
      }
      if (Object.keys(cambios).length === 0) {
        return Response.json({ error: 'Faltan datos' }, { status: 400 });
      }

      const { error } = await supa().from('dld').update(cambios).eq('id', id);

      if (error) return Response.json({ error: error.message }, { status: 500 });
      return Response.json({ ok: true });
    }

    // ─── El profesor retira su propia solicitud ───
    if (accion === 'retirar') {
      if (!id) return Response.json({ error: 'Falta el identificador' }, { status: 400 });

      // Solo la suya, y solo si aún está pendiente
      let consulta = supa().from('dld').update({
        estado: 'cancelada',
        resuelto_at: new Date().toISOString(),
        resuelto_por: 'Retirada por el solicitante',
      }).eq('id', id).eq('estado', 'pendiente');

      if (!esDirectivo(sesion)) consulta = consulta.eq('profesor_id', sesion.id);

      const { data, error } = await consulta.select('id');
      if (error) return Response.json({ error: error.message }, { status: 500 });
      if (!data || data.length === 0) {
        return Response.json({ error: 'no_se_puede_retirar' }, { status: 403 });
      }
      return Response.json({ ok: true });
    }

    /**
     * EL PROFESOR AÑADE O CAMBIA SUS TAREAS (nov. 2026)
     *
     * Hasta el mismo día del DLD puede cambiar lo que deben hacer sus
     * alumnos, esté pendiente o ya concedido. Solo se tocan las tareas
     * (texto y archivo) de las horas que ya tenía: el día, las horas y
     * los grupos son lo que autorizó el director y no se mueven.
     *
     * Si ya está concedido, el cambio pasa también a su ausencia y a las
     * guardias repartidas, por el mismo camino que «Mis ausencias».
     */
    if (accion === 'editar_tareas') {
      if (!id || !Array.isArray(datos?.tareas)) {
        return Response.json({ error: 'Faltan datos' }, { status: 400 });
      }
      const { data: filas, error: errLee } = await supa().from('dld')
        .select('id, profesor_id, estado, fecha_solicitada, horas').eq('id', id);
      if (errLee) return Response.json({ error: errLee.message }, { status: 500 });
      const d = (filas || [])[0];
      if (!d) return Response.json({ error: 'no_encontrada' }, { status: 404 });
      if (d.profesor_id !== sesion.id && !esDirectivo(sesion)) {
        return Response.json({ error: 'sin_permisos' }, { status: 403 });
      }
      if (!['pendiente', 'aprobada'].includes(d.estado)) {
        const texto = 'Solo se pueden cambiar las tareas de un DLD pendiente o concedido.';
        return Response.json({ error: texto, message: texto }, { status: 400 });
      }
      const hoy = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
      }).format(new Date());
      if (d.fecha_solicitada < hoy) {
        const texto = 'Ese día ya ha pasado: las tareas ya no se pueden cambiar.';
        return Response.json({ error: texto, message: texto }, { status: 400 });
      }

      const numHora = h => String(h?.hora || '').trim().match(/^(\d)/)?.[1] || String(h?.hora || '').trim();
      const horas = Array.isArray(d.horas) ? d.horas : [];
      const nuevas = horas.map(h => {
        const llega = datos.tareas.find(t => numHora(t) === numHora(h));
        if (!llega || h?.tipo !== 'clase') return h;
        const url = llega.archivo_url ? String(llega.archivo_url) : null;
        const nombre = url ? String(llega.archivo_nombre || 'Archivo') : null;
        const fila = {
          ...h,
          instrucciones: String(llega.instrucciones || '').trim() || null,
          archivo_url: url,
          archivo_nombre: nombre,
        };
        delete fila.archivos;  // el DLD guarda un solo archivo por hora
        return fila;
      });

      const porGrupo = {};
      nuevas.forEach(h => {
        if (h?.tipo !== 'clase' || !h.grupo) return;
        (porGrupo[h.grupo] ||= []).push({
          hora: h.hora, instrucciones: h.instrucciones || '',
          archivoUrl: h.archivo_url || '', archivoNombre: h.archivo_nombre || '',
        });
      });

      const { error: errGuarda } = await supa().from('dld').update({
        horas: nuevas,
        grupos_afectados: Object.entries(porGrupo).map(([grupo, hs]) => ({ grupo, horas: hs })),
      }).eq('id', id);
      if (errGuarda) return Response.json({ error: errGuarda.message }, { status: 500 });

      // Concedido: la ausencia y sus guardias, con las mismas tareas
      let guardias = 0;
      if (d.estado === 'aprobada') {
        const { data: aus } = await supa().from('ausencias').select('id')
          .eq('subtipo', 'dld').eq('datos_extra->>dld_id', String(id));
        const ausId = (aus || [])[0]?.id;
        if (ausId) {
          const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://app.iesgregorioprieto.com';
          try {
            const r = await fetch(`${baseUrl}/api/ausencias`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Cookie': request.headers.get('cookie') || '' },
              body: JSON.stringify({
                accion: 'editar_tareas', id: ausId,
                datos: {
                  tareas: nuevas.filter(h => h?.tipo === 'clase').map(h => ({
                    hora: numHora(h),
                    instrucciones: h.instrucciones || '',
                    archivos: h.archivo_url ? [{ url: h.archivo_url, nombre: h.archivo_nombre || 'Archivo' }] : [],
                  })),
                },
              }),
            });
            const j = await r.json().catch(() => ({}));
            if (!r.ok) console.error('tareas DLD → ausencia:', r.status, j?.error);
            guardias = j?.guardias_actualizadas || 0;
          } catch (e) {
            console.error('tareas DLD → ausencia:', e?.message);
          }
        } else {
          // Aprobado sin ausencia (antiguo): el reparto lee el propio DLD
          await rehacerReparto(request);
        }
      }
      return Response.json({ ok: true, guardias_actualizadas: guardias });
    }

    // ─── Archivar las solicitudes al cambiar de curso ───
    if (accion === 'archivar_curso') {
      if (!esDirectivo(sesion)) return Response.json({ error: 'sin_permisos' }, { status: 403 });

      const { error } = await supa().from('dld')
        .update({ curso_archivado: datos?.curso || 'anterior' })
        .is('curso_archivado', null);

      if (error) return Response.json({ error: error.message }, { status: 500 });
      return Response.json({ ok: true });
    }

    return Response.json({ error: 'Acción desconocida' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}

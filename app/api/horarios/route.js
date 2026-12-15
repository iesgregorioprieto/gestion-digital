import { createClient } from '@supabase/supabase-js';
import { verificarSesion, esDirectivo, COOKIE } from '@/lib/sesion';
import { claveServidor } from '@/lib/claveServidor';
import { indiceProfesores, buscaProfesor, nombreDe } from '@/lib/asignacionGuardias';
import { getCursoActual } from '@/lib/curso';
import { titularesPorEncima, sustitutosPorDebajo, relevoFinal } from '@/lib/sustituciones';
import { hoyLocal } from '@/lib/fechas';
import { esSectorRecreo } from '@/lib/sectores';
import { invalidarCacheNombres } from '@/lib/cacheNombres';

/**
 * HORARIOS DEL PROFESORADO
 *
 * Son 3.000 registros de los que dependen el cuadrante de guardias, las
 * ausencias y las solicitudes de DLD. Con el permiso abierto en el
 * navegador, cualquiera podía vaciarlos de una sola orden y dejar el
 * centro sin cuadrante en plena mañana.
 *
 * Todas las operaciones exigen sesión de equipo directivo.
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

export async function POST(request) {
  // Cambian horarios o equivalencias: la identificación de nombres se recalcula
  invalidarCacheNombres();
  try {
    const sesion = await sesionDe(request);
    if (!esDirectivo(sesion)) {
      return Response.json({ error: 'sin_permisos' }, { status: 403 });
    }

    const cuerpo = await request.json();
    const { accion, curso, tipo, profesor_id, lote } = cuerpo;
    const datosExtra = cuerpo;

    // ─── Borrar los horarios de un curso (antes de reimportarlos) ───
    /**
     * CUADRANTE DE GUARDIAS NUEVO: fuera TODAS las guardias anteriores, de
     * cualquier curso y recreos incluidos. Y se comprueba que no queda
     * ninguna antes de dejar cargar las nuevas: mezclar un cuadrante viejo
     * con el nuevo pone guardias a quien ya no las tiene.
     */
    if (accion === 'borrar_todas_las_guardias') {
      const cliente = supa();
      const { error } = await cliente.from('horarios_profesores').delete().eq('tipo', 'guardia');
      if (error) return Response.json({ error: error.message }, { status: 500 });
      const { count, error: e2 } = await cliente.from('horarios_profesores')
        .select('id', { count: 'exact', head: true }).eq('tipo', 'guardia');
      if (e2) return Response.json({ error: e2.message }, { status: 500 });
      if (count > 0) return Response.json({ error: `No se han podido borrar ${count} guardias antiguas. No se ha cargado nada.` }, { status: 500 });
      return Response.json({ ok: true });
    }

    /**
     * ACTUALIZACIÓN PARCIAL DEL CUADRANTE: solo los sectores que se suben.
     *
     * Si a un profesor le cambian las guardias (p. ej. le ponen horas de
     * proyectos y le sobran guardias de INFORMÁTICA), basta con subir el
     * archivo de ese sector. Se borran las guardias de esos sectores y
     * nada más: GENERAL, RECREO y el resto se quedan como estaban.
     * Los nombres se comparan sin tildes: «HOSTELERÍA» = «HOSTELERIA».
     */
    if (accion === 'reemplazar_sectores') {
      const sectores = Array.isArray(cuerpo.sectores) ? cuerpo.sectores.filter(Boolean) : [];
      if (!curso || sectores.length === 0) {
        return Response.json({ error: 'Faltan el curso o los sectores' }, { status: 400 });
      }
      const clave = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
      const pedidos = new Set(sectores.map(clave));
      const cliente = supa();

      const { data: filas, error: e1 } = await cliente.from('horarios_profesores')
        .select('grupo').eq('curso_academico', curso).eq('tipo', 'guardia');
      if (e1) return Response.json({ error: e1.message }, { status: 500 });
      const borrar = [...new Set((filas || []).map(f => f.grupo))].filter(g => g && pedidos.has(clave(g)));

      if (borrar.length) {
        const { error } = await cliente.from('horarios_profesores').delete()
          .eq('curso_academico', curso).eq('tipo', 'guardia').in('grupo', borrar);
        if (error) return Response.json({ error: error.message }, { status: 500 });
        const { count, error: e2 } = await cliente.from('horarios_profesores')
          .select('id', { count: 'exact', head: true })
          .eq('curso_academico', curso).eq('tipo', 'guardia').in('grupo', borrar);
        if (e2) return Response.json({ error: e2.message }, { status: 500 });
        if (count > 0) return Response.json({ error: `No se han podido borrar ${count} guardias de esos sectores. No se ha cargado nada.` }, { status: 500 });
      }
      return Response.json({ ok: true, borrados: borrar });
    }

    /**
     * ACTUALIZACIÓN PARCIAL DE HORARIOS: solo los profesores que se suben.
     *
     * Peñalara saca un archivo por profesor. Si a uno le cambian el
     * horario, se sube su archivo y se sustituyen sus clases y
     * complementarias; las de los demás no se tocan. Las guardias van
     * en el cuadrante y aquí no se tocan nunca.
     *
     * Se borran:
     *   · las filas a su nombre que sean suyas (no las que tenga
     *     prestadas de un titular al que sustituye), y
     *   · las suyas que se pasaron a un sustituto (nombre_original_pdf),
     *     que el paso de «pasar a los sustitutos» vuelve a traspasar.
     */
    if (accion === 'reemplazar_profesores') {
      const nombres = Array.isArray(cuerpo.nombres) ? [...new Set(cuerpo.nombres.filter(Boolean))] : [];
      if (!curso || nombres.length === 0) {
        return Response.json({ error: 'Faltan el curso o los profesores' }, { status: 400 });
      }
      if (nombres.length > 200) return Response.json({ error: 'Demasiados profesores' }, { status: 400 });
      const cliente = supa();

      const { error: e1 } = await cliente.from('horarios_profesores').delete()
        .eq('curso_academico', curso).neq('tipo', 'guardia')
        .in('profesor_nombre_pdf', nombres).is('titular_original_id', null);
      if (e1) return Response.json({ error: e1.message }, { status: 500 });

      const { error: e2 } = await cliente.from('horarios_profesores').delete()
        .eq('curso_academico', curso).neq('tipo', 'guardia')
        .in('nombre_original_pdf', nombres);
      if (e2) return Response.json({ error: e2.message }, { status: 500 });

      return Response.json({ ok: true, profesores: nombres.length });
    }

    if (accion === 'borrar_curso') {
      if (!curso) return Response.json({ error: 'Falta el curso' }, { status: 400 });

      let consulta = supa().from('horarios_profesores').delete().eq('curso_academico', curso);
      if (tipo) consulta = consulta.eq('tipo', tipo);   // solo guardias, por ejemplo
      // Carga de horarios: el cuadrante de guardias no viene en ella y no
      // se borra (antes se borraba y había que volver a subirlo).
      if (cuerpo.excepto_guardias) consulta = consulta.neq('tipo', 'guardia');

      /**
       * Carga del cuadrante de guardias: se sustituye TODO lo de guardia
       * (como siempre) salvo los sectores de RECREO que no vengan en esta
       * carga. Así los recreos se pueden subir aparte, en otro momento,
       * sin que una carga borre la otra.
       * Los nombres se comparan sin tildes: «HOSTELERÍA» y «HOSTELERIA»
       * son el mismo sector.
       */
      if (Array.isArray(cuerpo.sectoresNuevos)) {
        const clave = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
        const nuevos = new Set(cuerpo.sectoresNuevos.map(clave));
        const { data: filas } = await supa().from('horarios_profesores')
          .select('grupo').eq('curso_academico', curso).eq('tipo', 'guardia');
        const existentes = [...new Set((filas || []).map(f => f.grupo))];
        // Si la carga trae SOLO recreos, se sustituyen solo esos. Si trae
        // el cuadrante normal, se sustituye todo salvo los recreos que no
        // vengan en ella.
        const soloRecreos = cuerpo.sectoresNuevos.length > 0 && cuerpo.sectoresNuevos.every(esSectorRecreo);
        const borrar = existentes.filter(g => g && (soloRecreos
          ? nuevos.has(clave(g))
          : !(esSectorRecreo(g) && !nuevos.has(clave(g)))));
        if (borrar.length) {
          const { error } = await supa().from('horarios_profesores').delete()
            .eq('curso_academico', curso).eq('tipo', 'guardia').in('grupo', borrar);
          if (error) return Response.json({ error: error.message }, { status: 500 });
        }
        // Filas de guardia sin sector (no deberían existir): fuera también
        await supa().from('horarios_profesores').delete()
          .eq('curso_academico', curso).eq('tipo', 'guardia').or('grupo.is.null,grupo.eq.');
        return Response.json({ ok: true, borrados: borrar });
      }

      const { error } = await consulta;
      if (error) return Response.json({ error: error.message }, { status: 500 });
      return Response.json({ ok: true });
    }

    // ─── Insertar un lote de la importación ───
    if (accion === 'insertar') {
      if (!Array.isArray(lote) || lote.length === 0) {
        return Response.json({ error: 'Lote vacío' }, { status: 400 });
      }
      if (lote.length > 600) {
        return Response.json({ error: 'Lote demasiado grande' }, { status: 400 });
      }

      const { error } = await supa().from('horarios_profesores').insert(lote);
      if (error) return Response.json({ error: error.message }, { status: 500 });
      return Response.json({ ok: true, insertados: lote.length });
    }

    // ─── Borrar el horario de una persona (sustituciones) ───
    if (accion === 'borrar_de_profesor') {
      if (!profesor_id) return Response.json({ error: 'Falta el profesor' }, { status: 400 });

      // NUNCA las horas prestadas de un titular (titular_original_id): son
      // SU horario, traspasado mientras está de baja. Borrarlas al liberar
      // al sustituto dejaba al titular sin horario al incorporarse.
      const { error } = await supa().from('horarios_profesores')
        .delete().eq('profesor_id', profesor_id).is('titular_original_id', null);

      if (error) return Response.json({ error: error.message }, { status: 500 });
      return Response.json({ ok: true });
    }

    // ─── Copiar el horario de un titular a su sustituto ───
    //
    // Antes lo hacía el navegador: buscaba el horario del titular con un
    // "se parece a su primer apellido", así que a un titular apellidado
    // Gómez le copiaba el horario de todos los Gómez del centro. Y grababa
    // el del sustituto con una abreviatura inventada, cuando las clases se
    // guardan con el nombre completo.
    //
    // Ahora se identifica a cada persona igual que lo hace el motor de
    // guardias, y el horario copiado lleva el nombre completo.
    /**
     * TRASPASAR EL HORARIO AL SUSTITUTO
     *
     * Antes esto COPIABA el horario y dejaba el del titular intacto. El
     * resultado era que dos personas ocupaban el mismo horario: Consuegra
     * seguía con sus 18 clases y sus 3 guardias, y Laura Martín, su
     * sustituta, con otras 18 y otras 3. El centro contaba el doble de
     * gente de la que tenía.
     *
     * Y lo peor eran las guardias. La copia se hacía con el nombre
     * completo, pero el cuadrante de guardias lleva la abreviatura
     * ("Con. M, VA"), que es otra fila. Así que las guardias del titular
     * se quedaban a su nombre pasara lo que pasara con sus ausencias:
     * jefatura registraba una baja tras otra y él seguía saliendo en el
     * cuadrante, porque el motor lee el cuadrante y allí seguía estando.
     *
     * Ahora se TRASPASA. Las filas cambian de dueño —las de clase y las
     * de guardia, con abreviatura incluida— y se guarda de quién eran,
     * para poder devolverlas el día del alta. El titular desaparece del
     * cuadrante porque deja de estar en él, sin tocar el motor.
     */
    if (accion === 'traspasar_horario') {
      const { titular_id, sustituto_id } = datosExtra;
      if (!titular_id || !sustituto_id) {
        return Response.json({ error: 'Faltan el titular o el sustituto' }, { status: 400 });
      }

      const cliente = supa();
      const cursoActivo = curso || await getCursoActual();

      const { data: profesores } = await cliente
        .from('profesores').select('id,nombre,apellidos');
      const titular = (profesores || []).find(p => p.id === titular_id);
      const sustituto = (profesores || []).find(p => p.id === sustituto_id);
      if (!titular || !sustituto) {
        return Response.json({ error: 'Profesor no encontrado' }, { status: 404 });
      }

      // Con las equivalencias confirmadas a mano: sin ellas, un nombre de
      // Peñalara que no casa con la ficha («Interino1 Hosteleria» frente a
      // «Plaza vacante, Int1 Hos») no se traspasaba nunca.
      const { data: equivalencias } = await cliente
        .from('equivalencias_horario').select('nombre_horario, profesor_id');
      const indice = indiceProfesores(profesores || [], equivalencias || []);

      let horarios = [];
      for (let offset = 0; ; offset += 1000) {
        const { data } = await cliente.from('horarios_profesores')
          .select('*').eq('curso_academico', cursoActivo).range(offset, offset + 999);
        if (!data || data.length === 0) break;
        horarios = horarios.concat(data);
        if (data.length < 1000) break;
      }

      // Suyas y solo suyas: se identifica a la persona, no se busca un
      // parecido en el apellido. Aquí entran también las filas del
      // cuadrante de guardias, que van con su abreviatura.
      const suyas = horarios.filter(h =>
        buscaProfesor(indice, h.profesor_nombre_pdf)?.id === titular.id);

      if (suyas.length === 0) {
        return Response.json({ ok: true, traspasados: 0, motivo: 'el titular no tiene horario' });
      }

      // Restos de copias antiguas del sustituto, si los hubiera. Nunca las
      // horas prestadas de OTRO titular (si sustituye a dos personas).
      await cliente.from('horarios_profesores')
        .delete().eq('profesor_id', sustituto_id).eq('curso_academico', cursoActivo)
        .is('titular_original_id', null);

      let traspasados = 0;
      for (const h of suyas) {
        const { error } = await cliente.from('horarios_profesores')
          .update({
            profesor_id: sustituto_id,
            profesor_nombre_pdf: nombreDe(sustituto),
            // De quién era y cómo se llamaba aquí: es lo que permite
            // devolvérselo intacto el día que se incorpore. Si ya venía
            // prestada (se sustituye a un sustituto, #274), sigue constando
            // el dueño de ORIGEN, no el sustituto que la tenía.
            titular_original_id: h.titular_original_id || titular.id,
            nombre_original_pdf: h.titular_original_id ? h.nombre_original_pdf : h.profesor_nombre_pdf,
          })
          .eq('id', h.id);
        if (error) return Response.json({ error: error.message }, { status: 500 });
        traspasados++;
      }

      return Response.json({ ok: true, traspasados, nombre: nombreDe(sustituto) });
    }

    /**
     * VOLVER A APLICAR LAS SUSTITUCIONES (tras cargar horarios o cuadrante)
     *
     * Peñalara trae el horario a nombre del TITULAR aunque esté de baja.
     * Cada carga nueva devolvía sus clases y guardias al titular, y había
     * que repetir «Asignar sustituto» baja por baja. Ahora, para cada
     * sustitución vigente (el sustituto tiene anotado su titular y el
     * titular sigue de baja), se pasan al sustituto las filas que sigan a
     * nombre del titular.
     *
     * A diferencia del traspaso inicial, aquí NO se borra nada del
     * sustituto: lo que ya tenía pasado de antes (sus clases, si ahora se
     * ha subido solo el cuadrante) se queda donde está.
     */
    if (accion === 'reaplicar_sustituciones') {
      const cliente = supa();
      const cursoActivo = curso || await getCursoActual();

      const { data: profesores } = await cliente
        .from('profesores').select('id,nombre,apellidos,en_baja,titular_id,sustituto_id,estado');
      const porId = new Map((profesores || []).map(p => [p.id, p]));
      // El par puede estar apuntado por cualquiera de los dos lados: el
      // sustituto con su titular_id, o el titular de baja con su
      // sustituto_id (el reparto ya los miraba los dos; esto solo uno).
      const paresPorTitular = new Map();
      (profesores || []).forEach(s => {
        const t = s.titular_id && porId.get(s.titular_id);
        if (t?.en_baja && s.estado !== 'inactivo') paresPorTitular.set(t.id, { sustituto: s, titular: t });
      });
      (profesores || []).forEach(t => {
        const s = t.en_baja && t.sustituto_id && porId.get(t.sustituto_id);
        if (s && s.estado !== 'inactivo' && !paresPorTitular.has(t.id)) paresPorTitular.set(t.id, { sustituto: s, titular: t });
      });
      // Si el sustituto también está de baja y tiene el suyo (#274), las
      // horas van a quien da las clases de verdad: el último de la cadena.
      const relevo = new Map([...paresPorTitular].map(([t, par]) => [t, par.sustituto.id]));
      const pares = [...paresPorTitular.values()].map(({ titular }) =>
        ({ titular, sustituto: porId.get(relevoFinal(relevo, titular.id)) })).filter(par => par.sustituto);
      if (pares.length === 0) return Response.json({ ok: true, sustituciones: 0, traspasados: 0, detalle: [] });

      const { data: equivalencias } = await cliente
        .from('equivalencias_horario').select('nombre_horario, profesor_id');
      const indice = indiceProfesores(profesores || [], equivalencias || []);
      let horarios = [];
      for (let offset = 0; ; offset += 1000) {
        const { data } = await cliente.from('horarios_profesores')
          .select('id, profesor_nombre_pdf, titular_original_id, nombre_original_pdf').eq('curso_academico', cursoActivo).range(offset, offset + 999);
        if (!data || data.length === 0) break;
        horarios = horarios.concat(data);
        if (data.length < 1000) break;
      }

      let total = 0;
      const detalle = [];
      for (const { titular, sustituto } of pares) {
        const suyas = horarios.filter(h => buscaProfesor(indice, h.profesor_nombre_pdf)?.id === titular.id);
        for (const h of suyas) {
          const { error } = await cliente.from('horarios_profesores').update({
            profesor_id: sustituto.id,
            profesor_nombre_pdf: nombreDe(sustituto),
            titular_original_id: h.titular_original_id || titular.id,
            nombre_original_pdf: h.titular_original_id ? h.nombre_original_pdf : h.profesor_nombre_pdf,
          }).eq('id', h.id);
          if (error) return Response.json({ error: error.message }, { status: 500 });
        }
        total += suyas.length;
        detalle.push({ titular: nombreDe(titular), sustituto: nombreDe(sustituto), horas: suyas.length });
      }
      return Response.json({ ok: true, sustituciones: pares.length, traspasados: total, detalle });
    }

    /**
     * DEVOLVER EL HORARIO AL TITULAR
     *
     * El día del alta, cada fila vuelve a su dueño con el nombre que
     * tenía, abreviatura del cuadrante incluida. Si no se hace, el
     * sustituto seguiría dando sus clases y haciendo sus guardias
     * aunque ya se hubiera ido del centro.
     */
    if (accion === 'devolver_horario') {
      const { titular_id, sustituto_id } = datosExtra;
      if (!titular_id) return Response.json({ error: 'Falta el titular' }, { status: 400 });
      // Primer día en que el titular vuelve a tener su horario. Por defecto, hoy.
      const desde = /^\d{4}-\d{2}-\d{2}$/.test(datosExtra.fecha || '') ? datosExtra.fecha : hoyLocal();

      const cliente = supa();

      // La cadena entera (#274): por debajo, todos los que han dado sus
      // clases (el sustituto y el sustituto del sustituto); por encima, a
      // quién estaba sustituyendo él mismo, si quien vuelve es un sustituto.
      const { data: fichas, error: eFichas } = await cliente.from('profesores')
        .select('id, nombre, apellidos, titular_id');
      if (eFichas) return Response.json({ error: eFichas.message }, { status: 500 });
      const quienVuelve = (fichas || []).find(p => p.id === titular_id);
      if (!quienVuelve) return Response.json({ error: 'Profesor no encontrado' }, { status: 404 });
      const cadena = [...new Set([sustituto_id, ...sustitutosPorDebajo(fichas, titular_id).map(p => p.id)])]
        .filter(x => x && x !== titular_id);
      const titularesDeOrigen = titularesPorEncima(fichas, titular_id).map(p => p.id);

      const { data: prestadas } = await cliente.from('horarios_profesores')
        .select('id, nombre_original_pdf, tipo, hora_id').eq('titular_original_id', titular_id);

      // Cómo se llama el titular en el cuadrante de guardias (abreviatura de
      // Peñalara): con ese nombre se le vuelven a poner las guardias que el
      // reparto ya le había preparado al sustituto.
      const cuenta = {};
      (prestadas || []).filter(h => h.tipo === 'guardia' && h.nombre_original_pdf)
        .forEach(h => { cuenta[h.nombre_original_pdf] = (cuenta[h.nombre_original_pdf] || 0) + 1; });
      const nombreCuadrante = Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

      let devueltos = 0;
      for (const h of (prestadas || [])) {
        const { error } = await cliente.from('horarios_profesores')
          .update({
            profesor_id: titular_id,
            profesor_nombre_pdf: h.nombre_original_pdf,
            titular_original_id: null,
            nombre_original_pdf: null,
          })
          .eq('id', h.id);
        if (error) return Response.json({ error: error.message }, { status: 500 });
        devueltos++;
      }

      // Quien vuelve es un sustituto: recupera las horas que tenía
      // prestadas, que siguen constando como del titular de origen.
      let recuperadas = 0;
      if (cadena.length && titularesDeOrigen.length) {
        const { data: heredadas, error: eHer } = await cliente.from('horarios_profesores')
          .update({ profesor_id: titular_id, profesor_nombre_pdf: nombreDe(quienVuelve) })
          .in('profesor_id', cadena).in('titular_original_id', titularesDeOrigen)
          .select('id');
        if (eHer) return Response.json({ error: eHer.message }, { status: 500 });
        recuperadas = (heredadas || []).length;
        devueltos += recuperadas;
      }

      if (cadena.length === 0) {
        return Response.json({ ok: true, devueltos, guardiasDevueltas: 0, guardiasAcreditadas: 0 });
      }

      /**
       * LAS GUARDIAS QUE EL SUSTITUTO TENÍA PREPARADAS, AL TITULAR
       *
       * El reparto deja preparadas las de los próximos días. Las de recreo
       * no las vuelve a calcular nunca, así que se quedaban a nombre de
       * alguien que ya no está en el centro. Desde el día del alta pasan
       * al titular, que es quien vuelve a tener esas guardias.
       */
      const cambio = { profesor_id: titular_id };
      if (nombreCuadrante) cambio.profesor_nombre_pdf = nombreCuadrante;
      else if (recuperadas) cambio.profesor_nombre_pdf = nombreDe(quienVuelve);
      const { data: movidas, error: eMov } = await cliente.from('apoyos_asignados')
        .update(cambio)
        .in('profesor_id', cadena).eq('estado', 'pendiente').gte('fecha', desde)
        .select('id');
      if (eMov) return Response.json({ error: eMov.message }, { status: 500 });

      /**
       * EL CONTADOR DE GUARDIAS VUELVE CON EL TITULAR
       *
       * Mientras sustituía, el sustituto heredó lo que llevaba el titular.
       * Al volver, el titular debe heredar lo que hizo el sustituto en su
       * lugar: si no, vuelve con el contador de antes de la baja y la
       * rotación le saca a él el primero (queja de Javier Sánchez Anegas,
       * 23/10/2026). Se anota en cuenta_para: quien la hizo sigue siendo
       * el sustituto (informes, Delegación); para la rotación cuenta el
       * titular. Así sobrevive aunque luego se borre la ficha del sustituto.
       */
      const { data: tit } = await cliente.from('profesores').select('fecha_baja').eq('id', titular_id);
      const inicioBaja = tit?.[0]?.fecha_baja || null;
      let consultaCredito = cliente.from('apoyos_asignados')
        .update({ cuenta_para: titular_id })
        .in('profesor_id', cadena)
        .in('estado', ['confirmado', 'realizado', 'incidencia'])
        .is('cuenta_para', null)
        .lt('fecha', desde);
      if (inicioBaja) consultaCredito = consultaCredito.gte('fecha', inicioBaja);
      const { data: acreditadas, error: eCred } = await consultaCredito.select('id');
      if (eCred) return Response.json({ error: eCred.message }, { status: 500 });

      // Y las que ya estaban apuntadas a un sustituto intermedio (las hizo
      // su propio sustituto mientras él estaba de baja): también son suyas.
      let consultaIntermedias = cliente.from('apoyos_asignados')
        .update({ cuenta_para: titular_id })
        .in('cuenta_para', cadena)
        .lt('fecha', desde);
      if (inicioBaja) consultaIntermedias = consultaIntermedias.gte('fecha', inicioBaja);
      const { data: intermedias, error: eInt } = await consultaIntermedias.select('id');
      if (eInt) return Response.json({ error: eInt.message }, { status: 500 });

      return Response.json({
        ok: true, devueltos,
        guardiasDevueltas: (movidas || []).length,
        guardiasAcreditadas: (acreditadas || []).length + (intermedias || []).length,
      });
    }


    return Response.json({ error: 'Acción desconocida' }, { status: 400 });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}

'use client';

/**
 * BAJAS Y SUSTITUCIONES
 *
 * Antes esto vivía dentro de la ficha de cada profesor, y obligaba a
 * jefatura a acordarse de a quién abrir para enterarse de algo que quiere
 * ver de un vistazo: quién falta hoy y quién le está cubriendo.
 *
 * Una baja no es una propiedad de la ficha: es un suceso con fechas.
 * Empieza, a veces llega un sustituto, y termina. Por eso tiene pantalla
 * propia, y es el único sitio desde el que se toca.
 *
 * Cada baja mueve dos cosas a la vez, y las dos se hacen aquí para que no
 * se queden descuadradas:
 *   - la ficha del profesor (en_baja, tipo_baja, sustituto)
 *   - una ausencia abierta, que es lo que hace salir a sus grupos en el
 *     cuadrante de guardias
 */

import { hoyLocal } from '@/lib/fechas';
import { useState, useEffect } from 'react';
import { consulta } from '@/lib/consulta';
import { sustitutosPorDebajo } from '@/lib/sustituciones';

const azul = '#1a56db';

// Buscar sin que las tildes importen: "cardenas" tiene que encontrar
// a "Cárdenas". Comparar letra a letra dejaba fuera justo los nombres
// que es más probable que alguien escriba rápido, sin tildes.
function sinTildes(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function hoyISO() {
  return hoyLocal();   // fecha de Madrid, no la UTC
}

function diasDesde(fecha) {
  if (!fecha) return 0;
  const ini = new Date(fecha + 'T12:00:00');
  return Math.max(0, Math.round((Date.now() - ini.getTime()) / 86400000));
}

function fechaLarga(f) {
  if (!f) return '';
  return new Date(f + 'T12:00:00').toLocaleDateString('es-ES', {
    day: 'numeric', month: 'long', year: 'numeric',
  });
}

export default function PanelBajas() {

  const [cargando, setCargando] = useState(true);
  const [profesores, setProfesores] = useState([]);
  const [mensaje, setMensaje] = useState(null);
  const [trabajando, setTrabajando] = useState(false);

  // Alta de baja
  const [abriendo, setAbriendo] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [elegido, setElegido] = useState(null);
  const [fechaInicio, setFechaInicio] = useState(hoyISO());

  // Asignación de sustituto
  const [asignandoA, setAsignandoA] = useState(null);
  const [busquedaSust, setBusquedaSust] = useState('');
  const [fechaIncorporacion, setFechaIncorporacion] = useState(hoyISO());

  useEffect(() => { cargar(); }, []);

  async function cargar() {
    setCargando(true);
    // 'profesores_gestion' y no 'profesores': la lista de columnas
    // permitidas para 'profesores' no incluye fecha_baja, así que pedirla
    // ahí rechazaba la consulta entera en silencio y dejaba esta pantalla
    // sin nadie que buscar. 'profesores_gestion' es la misma tabla, con
    // más columnas, solo para equipo directivo — que es justo quien usa
    // esta pantalla.
    const { data, error } = await consulta('profesores_gestion')
      .select('id,nombre,apellidos,email,departamento,estado,en_baja,tipo_baja,fecha_baja,sustituto_id,titular_id');
    if (error) console.error('cargar profesores (bajas):', error.message);
    setProfesores(data || []);
    setCargando(false);
  }

  const nombreDe = p => `${p?.nombre || ''} ${p?.apellidos || ''}`.trim();

  function aviso(texto, tipo = 'ok') {
    setMensaje({ texto, tipo });
    setTimeout(() => setMensaje(null), 5000);
  }

  const deBaja = profesores
    .filter(p => p.en_baja)
    .sort((a, b) => (a.fecha_baja || '').localeCompare(b.fecha_baja || ''));

  /**
   * QUIÉN PUEDE SER SUSTITUTO.
   *
   * Antes se exigía estado 'activo', y ese era justo el problema: el
   * sustituto acaba de llegar al centro, se registra en la aplicación y
   * queda en 'pendiente' hasta que secretaría le da el visto bueno. O
   * sea, la única persona a la que hacía falta asignar era la única que
   * no salía en la búsqueda.
   *
   * Ahora sale también el pendiente, avisado con su etiqueta, y al
   * asignarlo se le activa de paso: si jefatura lo pone a dar clase, es
   * que esa persona está en el centro.
   */
  const disponibles = profesores.filter(p =>
    !p.en_baja && p.estado !== 'inactivo' && !p.titular_id);

  /**
   * A QUIÉN SE LE PUEDE REGISTRAR UNA BAJA (incidencia #274).
   *
   * A cualquiera que esté trabajando, también a quien ya está
   * sustituyendo a otro. Antes se usaba la lista de arriba, que deja
   * fuera a los sustitutos, y no había forma de dar de baja a uno.
   */
  const puedenCausarBaja = profesores.filter(p => !p.en_baja && p.estado !== 'inactivo');

  const titularDe = p => (p?.titular_id ? profesores.find(x => x.id === p.titular_id) : null);

  /**
   * Si el sustituto está de baja y tiene a su vez sustituto, primero hay
   * que resolver el último eslabón: si no, quedaría alguien enlazado a una
   * persona que ya no da clase a nadie.
   */
  function frenaPorCadena(sustituto) {
    const suyos = sustituto ? sustitutosPorDebajo(profesores, sustituto.id) : [];
    if (suyos.length === 0) return false;
    alert(`${nombreDe(sustituto)} está de baja y le sustituye ${nombreDe(suyos[0])}.\n\n` +
      `Quita antes a ${nombreDe(suyos[0])} en la baja de ${nombreDe(sustituto)}.`);
    return true;
  }

  // ─── Acciones ───

  async function registrarBaja() {
    if (!elegido || !fechaInicio) return;
    setTrabajando(true);
    try {
      await fetch('/api/profesores', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: 'baja', id: elegido.id,
          datos: { en_baja: true, tipo_baja: 'temporal', fecha_baja: fechaInicio },
        }),
      });

      // Ausencia abierta: es lo que hace que sus grupos salgan en el
      // cuadrante de guardias mientras no haya sustituto.
      const rAus = await fetch('/api/ausencias', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: 'crear',
          datos: {
            profesor_id: elegido.id,
            profesor_nombre: `${elegido.nombre} ${elegido.apellidos}`,
            departamento: elegido.departamento || null,
            fecha_inicio: fechaInicio,
            fecha_fin: null,
            horas: null,
            categoria: 'baja_sin_sustituto',
            estado: 'aprobada',
          },
        }),
      });

      // Si ya tenía una ausencia esos días, la baja queda marcada en su
      // ficha pero no se crea otra ausencia encima: se avisa a jefatura.
      if (!rAus.ok) {
        const j = await rAus.json().catch(() => ({}));
        aviso('Baja marcada en su ficha, pero no se ha creado la ausencia: ' + (j.message || j.error || 'error'), 'error');
        setAbriendo(false); setElegido(null); setBusqueda(''); setFechaInicio(hoyISO());
        cargar();
        setTrabajando(false);
        return;
      }

      aviso(`Baja registrada. Sus grupos ya salen en el cuadrante de guardias.`);
      setAbriendo(false); setElegido(null); setBusqueda(''); setFechaInicio(hoyISO());
      cargar();
    } catch (e) {
      aviso('No se ha podido registrar: ' + e.message, 'error');
    }
    setTrabajando(false);
  }

  async function asignarSustituto(titular, sustituto) {
    if (!confirm(
      `¿Asignar a ${sustituto.nombre} ${sustituto.apellidos} como sustituto de ` +
      `${titular.nombre} ${titular.apellidos}?\n\n` +
      `El horario del titular PASA A SER SUYO: sus clases y sus guardias. ` +
      `El titular deja de aparecer en el cuadrante.\n\n` +
      `Se incorpora el ${fechaLarga(fechaIncorporacion)}. Las guardias de sus ` +
      `grupos se mantienen hasta el día anterior.\n\n` +
      `Si ya era su sustituto, esto repara el horario y no duplica nada.`
    )) return;

    setTrabajando(true);
    try {
      // 0. Si venía recién registrado, queda activado: jefatura lo está
      //    poniendo a dar clase, no hace falta un visto bueno aparte.
      if (sustituto.estado !== 'activo') {
        await fetch('/api/profesores', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accion: 'cambiar_estado', id: sustituto.id,
            datos: { estado: 'activo' } }),
        });
      }

      // 1. Enlazar titular y sustituto
      await fetch('/api/profesores', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'baja', id: titular.id,
          datos: { sustituto_id: sustituto.id, tipo_baja: 'con_sustituto' } }),
      });
      await fetch('/api/profesores', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'baja', id: sustituto.id,
          datos: { titular_id: titular.id } }),
      });

      // 2. Traspasar el horario, no copiarlo. Las clases y las guardias
      //    del titular pasan a ser del sustituto, y el titular desaparece
      //    del cuadrante porque deja de estar en él. Antes se copiaba y
      //    quedaban los dos, con lo que el centro contaba el doble de
      //    gente y al de baja se le seguían asignando guardias.
      const r = await fetch('/api/horarios', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'traspasar_horario',
          titular_id: titular.id, sustituto_id: sustituto.id }),
      });
      const copia = await r.json();
      if (copia.error) throw new Error(copia.error);

      // 3. Cerrar la ausencia abierta el día ANTES de la incorporación:
      //    hasta entonces siguen cubriendo los de guardia.
      const vispera = new Date(fechaIncorporacion + 'T12:00:00');
      vispera.setDate(vispera.getDate() - 1);
      await fetch('/api/ausencias', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'cerrar_baja',
          datos: { profesor_id: titular.id, fecha_fin: vispera.toISOString().slice(0, 10) } }),
      });

      // El horario pasa a ser del sustituto, así que la ausencia del
      // titular deja de generar horas que cubrir. Se rehace ahora mismo:
      // si no, al de baja le quedarían guardadas las horas de antes y
      // seguiría apareciendo como si hubiera que cubrirle.
      await fetch('/api/ausencias', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'recalcular_dias', datos: { profesor_id: titular.id } }),
      }).catch(() => {});

      aviso(`Sustituto asignado. Horario traspasado (${copia.traspasados || 0} registros): sus clases y sus guardias pasan a ${nombreDe(sustituto)}.`);
      setAsignandoA(null); setBusquedaSust(''); setFechaIncorporacion(hoyISO());
      cargar();
    } catch (e) {
      aviso('No se ha podido asignar: ' + e.message, 'error');
    }
    setTrabajando(false);
  }

  /**
   * QUITAR EL SUSTITUTO SIN DAR DE ALTA AL TITULAR
   *
   * Hacía falta y no existía. Si la sustituta se pone enferma o se va a
   * otro centro, hoy la única salida era pulsar «Se incorpora», que es
   * mentira: el titular sigue de baja. Y mientras tanto su horario se
   * quedaba en manos de alguien que ya no está.
   *
   * Esto devuelve el horario al titular —las filas vuelven a su nombre,
   * abreviatura del cuadrante incluida— y rompe el enlace, dejando la
   * baja abierta. Para cambiar de sustituto: quitar y asignar al nuevo.
   */
  async function quitarSustituto(titular, sustituto) {
    if (frenaPorCadena(sustituto)) return;
    if (!confirm(
      `¿Quitar a ${nombreDe(sustituto)} como sustituto de ${nombreDe(titular)}?\n\n` +
      `El horario vuelve al titular: sus clases y sus guardias dejan de ser ` +
      `de ${sustituto.nombre}.\n\n` +
      `${nombreDe(titular)} SIGUE DE BAJA, y sus grupos volverán a cubrirlos ` +
      `los profesores de guardia.\n\n` +
      `Si lo que quieres es cambiar de sustituto, quita este y asigna al nuevo.`
    )) return;

    setTrabajando(true);
    try {
      // 1. El horario vuelve a su dueño. Primero esto: si fallara, el
      //    enlace sigue en pie y no se pierde de quién era cada hora.
      const r = await fetch('/api/horarios', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'devolver_horario', titular_id: titular.id,
          sustituto_id: sustituto.id, fecha: hoyISO() }),
      });
      const vuelta = await r.json();
      if (vuelta.error) throw new Error(vuelta.error);

      // 2. Romper el enlace por los dos lados. La baja se queda abierta.
      await fetch('/api/profesores', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'baja', id: titular.id,
          datos: { sustituto_id: null, tipo_baja: 'sin_sustituto' } }),
      });
      await fetch('/api/profesores', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'baja', id: sustituto.id, datos: { titular_id: null } }),
      });

      // 3. Su ausencia vuelve a generar horas que cubrir: ya no hay quien
      //    dé sus clases.
      await fetch('/api/ausencias', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'recalcular_dias', datos: { profesor_id: titular.id } }),
      }).catch(() => {});

      aviso(`Sustituto retirado. ${vuelta.devueltos || 0} horas vuelven a ${nombreDe(titular)}, que sigue de baja.`);
      await cargar();
    } catch (e) {
      aviso('No se ha podido quitar: ' + e.message, 'error');
    }
    setTrabajando(false);
  }

  /**
   * EDITAR una baja registrada.
   *
   * Se pregunta solo la fecha, que es lo más frecuente de rectificar:
   * meter una baja del jueves en el miércoles pasa. El motivo y las
   * observaciones se editan desde la ficha del profesor, como el resto
   * de datos.
   */
  async function editarFechaBaja(titular) {
    const nueva = prompt(
      `Fecha de baja de ${titular.nombre} ${titular.apellidos} (AAAA-MM-DD):`,
      titular.fecha_baja || hoyISO(),
    );
    if (!nueva || nueva === titular.fecha_baja) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nueva)) {
      alert('La fecha debe tener el formato AAAA-MM-DD.'); return;
    }

    setTrabajando(true);
    const r = await fetch('/api/profesores', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: 'baja', id: titular.id,
        datos: { fecha_baja: nueva } }),
    });
    setTrabajando(false);
    if (!r.ok) { alert('No se pudo cambiar la fecha.'); return; }
    setMensaje({ tipo: 'ok', texto: `Fecha actualizada al ${fechaLarga(nueva)}` });
    cargar();
  }

  /**
   * ELIMINAR una baja registrada por error.
   *
   * Deshace todo: si tenía sustituto, le devuelve el horario y lo
   * desactiva; y quita la baja del titular. NO llama a incorporación
   * porque la baja no fue real: no hay fecha de alta que registrar,
   * simplemente no existió.
   */
  async function eliminarBaja(titular) {
    const sustituto = titular.sustituto_id
      ? profesores.find(p => p.id === titular.sustituto_id) : null;
    if (frenaPorCadena(sustituto)) return;

    if (!confirm(
      `¿ELIMINAR la baja de ${titular.nombre} ${titular.apellidos}?\n\n` +
      `Se borra por completo, como si no se hubiera registrado.\n` +
      (sustituto
        ? `Además, ${sustituto.nombre} ${sustituto.apellidos} volverá a estar libre y perderá el horario copiado.\n\n`
        : '') +
      `Solo debe usarse para corregir un error al registrarla.`
    )) return;

    setTrabajando(true);
    try {
      if (sustituto) {
        // Devolver al titular sus horas (no borrarlas: son SU horario)
        await fetch('/api/horarios', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accion: 'devolver_horario', titular_id: titular.id,
            sustituto_id: sustituto.id, fecha: hoyISO() }),
        });
        await fetch('/api/profesores', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accion: 'baja', id: sustituto.id,
            datos: { titular_id: null, estado: 'inactivo' } }),
        });
      }
      const r = await fetch('/api/profesores', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'baja', id: titular.id,
          // Al no ser un alta real, no se guarda fecha_alta: la baja
          // simplemente desaparece.
          datos: { en_baja: false, tipo_baja: null, fecha_baja: null,
                   sustituto_id: null, fecha_alta: null } }),
      });
      if (!r.ok) throw new Error();
      setMensaje({ tipo: 'ok', texto: `Baja de ${titular.apellidos} eliminada` });
      cargar();
    } catch {
      setMensaje({ tipo: 'error', texto: 'No se pudo eliminar la baja' });
    }
    setTrabajando(false);
  }

  async function darDeAlta(titular) {
    const sustituto = titular.sustituto_id
      ? profesores.find(p => p.id === titular.sustituto_id) : null;
    // Todos los que le han ido sustituyendo: su sustituto y, si este se
    // puso de baja, el que vino después (#274). Se van todos a la vez.
    const cadena = sustitutosPorDebajo(profesores, titular.id);
    if (sustituto && !cadena.some(x => x.id === sustituto.id)) cadena.unshift(sustituto);

    // Se pregunta la fecha de vuelta: sin ella la baja quedaba cerrada
    // pero sin constar cuándo terminó. Por defecto, hoy.
    const fechaAlta = prompt(
      `Fecha de incorporación de ${titular.nombre} ${titular.apellidos} (AAAA-MM-DD):`,
      hoyISO(),
    );
    if (!fechaAlta) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaAlta)) {
      alert('La fecha debe tener el formato AAAA-MM-DD.'); return;
    }
    // El horario se devuelve en el momento: si se registrara por adelantado,
    // el sustituto se quedaría sin horario los días que aún le quedan.
    if (fechaAlta > hoyISO()) {
      alert('La incorporación se registra el mismo día en que vuelve (o después), no por adelantado.');
      return;
    }

    if (!confirm(
      `¿${titular.nombre} ${titular.apellidos} se incorpora el ${fechaLarga(fechaAlta)}?\n\n` +
      (cadena.length > 1
        ? `${cadena.map(nombreDe).join(' y ')} dejan de sustituirle: el horario vuelve al titular se cierran también sus bajas y quedan desactivados.`
        : sustituto
        ? `${sustituto.nombre} ${sustituto.apellidos} dejará de tener su horario (vuelve al titular) y quedará desactivado.`
        : `Sus grupos dejarán de salir en el cuadrante de guardias.`)
    )) return;

    setTrabajando(true);
    try {
      // 1. LO PRIMERO, devolverle su horario. Antes se borraba antes el
      //    horario del sustituto, y como el del titular se TRASPASA (no se
      //    copia), se borraban sus propias clases y guardias: al volver no
      //    tenía horario. Ahora no se borra nada: lo que era suyo vuelve a él.
      const rd = await fetch('/api/horarios', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        // Con el sustituto: sus guardias preparadas desde el alta pasan al
        // titular, y las que fichó en su lugar cuentan para el titular.
        body: JSON.stringify({ accion: 'devolver_horario', titular_id: titular.id,
          sustituto_id: sustituto?.id || null, fecha: fechaAlta }),
      });
      const dev = await rd.json().catch(() => ({}));
      if (!rd.ok) throw new Error(dev.error || 'No se pudo devolver el horario');

      const vispera = new Date(fechaAlta + 'T12:00:00');
      vispera.setDate(vispera.getDate() - 1);
      const diaAntes = vispera.toISOString().slice(0, 10);

      for (const s of cadena) {
        const rs = await fetch('/api/profesores', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accion: 'baja', id: s.id,
            datos: { titular_id: null,
              ...(s.en_baja ? { en_baja: false, tipo_baja: null, sustituto_id: null } : {}) } }),
        });
        if (!rs.ok) throw new Error(`no se pudo desligar a ${nombreDe(s)}`);
        // El sustituto que estaba de baja: su ausencia abierta se cierra
        // también, o seguiría pidiendo guardias para un horario que no tiene.
        if (s.en_baja) {
          await fetch('/api/ausencias', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accion: 'cerrar_baja', datos: { profesor_id: s.id,
              fecha_fin: s.fecha_baja && s.fecha_baja > diaAntes ? s.fecha_baja : diaAntes } }),
          });
        }
      }

      await fetch('/api/profesores', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'baja', id: titular.id,
          datos: {
            en_baja: false, tipo_baja: null, sustituto_id: null,
            // fecha_baja se conserva como inicio y se añade la de alta,
            // para que en el histórico conste el tramo cerrado.
            fecha_alta: fechaAlta,
          } }),
      });

      // Cierra la ausencia abierta si quedaba alguna, y con ella se van
      // las guardias pendientes que ya no hacen falta.
      // Hasta la víspera del alta: antes se cerraba con la fecha de hoy, y si
      // el alta se registraba días después, esos días seguía «de baja».
      await fetch('/api/ausencias', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'cerrar_baja',
          datos: { profesor_id: titular.id, fecha_fin: diaAntes } }),
      });


      // Vuelve a su horario: sus ausencias abiertas vuelven a generar
      // horas que cubrir con normalidad.
      await fetch('/api/ausencias', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'recalcular_dias', datos: { profesor_id: titular.id } }),
      }).catch(() => {});

      // Guardias de hoy y del próximo día lectivo con él de vuelta
      await fetch('/api/guardias/preasignar', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fecha: hoyISO() }),
      }).catch(() => {});

      // El sustituto se va del centro: su ficha queda inactiva (no se borra,
      // conserva su historial). Si vuelve, se le reactiva en Personal. Va al
      // final y aparte: si fallara, el titular ya está incorporado.
      const sinDesactivar = [];
      for (const s of cadena) {
        const rd2 = await fetch('/api/profesores', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accion: 'cambiar_estado', id: s.id, datos: { estado: 'inactivo' } }),
        }).catch(() => null);
        if (!rd2?.ok) sinDesactivar.push(nombreDe(s));
      }
      if (sinDesactivar.length) {
        aviso(`Titular incorporado con su horario, pero no se ha podido desactivar a ${sinDesactivar.join(' y ')}: hazlo en Personal.`, 'error');
        await cargar();
        setTrabajando(false);
        return;
      }

      aviso(`Titular incorporado. Recupera su horario (${dev.devueltos || 0} horas)` +
        (sustituto ? ` y se le suman ${dev.guardiasAcreditadas || 0} guardias que ${cadena.length > 1 ? 'ficharon sus sustitutos' : `fichó ${sustituto.nombre}`} en su lugar.` : '.'));
      cargar();
    } catch (e) {
      aviso('No se ha podido dar de alta: ' + e.message, 'error');
    }
    setTrabajando(false);
  }

  // ─── Pantalla ───

  const caja = {
    backgroundColor: 'white', borderRadius: 12, padding: 16,
    border: '1px solid #e5e7eb', marginBottom: 12,
  };

  return (
    <div style={{ maxWidth: 900 }}>
      <p style={{ fontSize: 13, color: '#666', margin: '0 0 18px' }}>
        Mientras no hay sustituto, los grupos del profesor de baja salen en el
        cuadrante de guardias y los cubren los compañeros por rotación.
      </p>

      {mensaje && (
        <div style={{
          padding: '10px 14px', borderRadius: 8, marginBottom: 14, fontSize: 13, fontWeight: 600,
          backgroundColor: mensaje.tipo === 'error' ? '#fef2f2' : '#d1fae5',
          color: mensaje.tipo === 'error' ? '#b91c1c' : '#065f46',
        }}>{mensaje.texto}</div>
      )}

      {!abriendo && (
        <button onClick={() => setAbriendo(true)}
          style={{ padding: '11px 18px', borderRadius: 9, border: 'none', backgroundColor: azul,
                   color: 'white', fontWeight: 700, fontSize: 14, cursor: 'pointer', marginBottom: 18 }}>
          + Registrar baja
        </button>
      )}

      {/* ─── Alta de una baja ─── */}
      {abriendo && (
        <div style={{ ...caja, border: `2px solid ${azul}` }}>
          <div style={{ fontWeight: 800, color: azul, marginBottom: 12 }}>Registrar una baja</div>

          {!elegido ? (
            <>
              <input value={busqueda} onChange={e => setBusqueda(e.target.value)}
                placeholder="Busca al profesor por nombre o apellidos"
                style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1.5px solid #ddd', fontSize: 14 }} />
              <div style={{ maxHeight: 220, overflowY: 'auto', marginTop: 8 }}>
                {busqueda.length >= 2 && puedenCausarBaja
                  .filter(p => sinTildes(`${p.nombre} ${p.apellidos}`).toLowerCase().includes(sinTildes(busqueda).toLowerCase()))
                  .slice(0, 12)
                  .map(p => (
                    <button key={p.id} onClick={() => setElegido(p)}
                      style={{ display: 'block', width: '100%', textAlign: 'left', padding: '9px 12px',
                               border: '1px solid #eee', borderRadius: 8, backgroundColor: 'white',
                               cursor: 'pointer', marginBottom: 5, fontSize: 13 }}>
                      <strong>{p.apellidos}, {p.nombre}</strong>
                      <span style={{ color: '#888' }}> · {p.departamento || 'sin departamento'}</span>
                      {titularDe(p) && (
                        <span style={{ color: '#92400e', fontWeight: 600 }}> · sustituye a {nombreDe(titularDe(p))}</span>
                      )}
                    </button>
                  ))}
              </div>
            </>
          ) : (
            <>
              <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>
                {elegido.apellidos}, {elegido.nombre}
                <button onClick={() => setElegido(null)}
                  style={{ marginLeft: 10, background: 'none', border: 'none', color: azul, cursor: 'pointer', fontSize: 12 }}>
                  cambiar
                </button>
              </div>
              <label style={{ fontSize: 12, fontWeight: 700, color: '#555', display: 'block', marginBottom: 4 }}>
                Primer día de la baja
              </label>
              <input type="date" value={fechaInicio} onChange={e => setFechaInicio(e.target.value)}
                style={{ padding: '9px 12px', borderRadius: 8, border: '1.5px solid #ddd', fontSize: 14, marginBottom: 14 }} />
              <div style={{ fontSize: 12, color: '#666', marginBottom: 14 }}>
                Se registra sin sustituto. Cuando llegue, se le asigna desde esta
                misma pantalla y se le copia el horario.
              </div>
              <button onClick={registrarBaja} disabled={trabajando}
                style={{ padding: '11px 18px', borderRadius: 9, border: 'none', backgroundColor: '#b91c1c',
                         color: 'white', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>
                {trabajando ? 'Registrando…' : 'Registrar baja'}
              </button>
            </>
          )}

          <button onClick={() => { setAbriendo(false); setElegido(null); setBusqueda(''); }}
            style={{ marginLeft: 10, background: 'none', border: 'none', color: '#888', cursor: 'pointer', fontSize: 13 }}>
            Cancelar
          </button>
        </div>
      )}

      {/* ─── Bajas activas ─── */}
      <h2 style={{ fontSize: 15, fontWeight: 800, color: '#444', margin: '22px 0 10px' }}>
        Bajas activas {deBaja.length > 0 && <span style={{ color: '#888', fontWeight: 600 }}>({deBaja.length})</span>}
      </h2>

      {cargando && <div style={{ color: '#888', fontSize: 13 }}>Cargando…</div>}

      {!cargando && deBaja.length === 0 && (
        <div style={{ ...caja, color: '#888', fontSize: 13, textAlign: 'center' }}>
          No hay ninguna baja activa.
        </div>
      )}

      {deBaja.map(p => {
        const sustituto = p.sustituto_id ? profesores.find(x => x.id === p.sustituto_id) : null;
        const dias = diasDesde(p.fecha_baja);
        const largaSinSustituto = !sustituto && dias >= 10;

        return (
          <div key={p.id} style={{ ...caja, borderLeft: `4px solid ${sustituto ? '#059669' : '#f59e0b'}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: 15 }}>{p.apellidos}, {p.nombre}</div>
                <div style={{ fontSize: 12, color: '#666', marginTop: 3 }}>
                  {p.departamento || 'sin departamento'} · desde el {fechaLarga(p.fecha_baja)}
                  {dias > 0 && ` · ${dias} día${dias !== 1 ? 's' : ''}`}
                </div>
                {titularDe(p) && (
                  <div style={{ fontSize: 12, color: '#92400e', fontWeight: 600, marginTop: 3 }}>
                    Estaba sustituyendo a {nombreDe(titularDe(p))}
                  </div>
                )}
                <div style={{ fontSize: 13, marginTop: 6, fontWeight: 600,
                              color: sustituto ? '#065f46' : '#92400e' }}>
                  {sustituto
                    ? `Sustituido por ${sustituto.nombre} ${sustituto.apellidos}${sustituto.en_baja ? ' (también de baja)' : ''}`
                    : 'Sin sustituto — sus grupos los cubren los de guardia'}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {!sustituto ? (
                  <button onClick={() => { setAsignandoA(p.id); setBusquedaSust(''); }}
                    disabled={trabajando}
                    style={{ padding: '8px 14px', borderRadius: 8, border: `1.5px solid ${azul}`,
                             backgroundColor: 'white', color: azul, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                    Asignar sustituto
                  </button>
                ) : (
                  <button onClick={() => quitarSustituto(p, sustituto)} disabled={trabajando}
                    title="Devuelve el horario al titular y deja la baja abierta"
                    style={{ padding: '8px 14px', borderRadius: 8, border: '1.5px solid #d97706',
                             backgroundColor: 'white', color: '#b45309', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                    Quitar sustituto
                  </button>
                )}
                <button onClick={() => editarFechaBaja(p)} disabled={trabajando}
                  title="Cambiar la fecha de inicio si se registró mal"
                  style={{ padding: '8px 14px', borderRadius: 8, border: '1.5px solid #94a3b8',
                           backgroundColor: 'white', color: '#334155', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                  Editar fecha
                </button>
                <button onClick={() => darDeAlta(p)} disabled={trabajando}
                  style={{ padding: '8px 14px', borderRadius: 8, border: 'none',
                           backgroundColor: '#059669', color: 'white', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                  Se incorpora
                </button>
                <button onClick={() => eliminarBaja(p)} disabled={trabajando}
                  title="Solo para deshacer una baja registrada por error"
                  style={{ padding: '8px 14px', borderRadius: 8, border: '1.5px solid #dc2626',
                           backgroundColor: 'white', color: '#dc2626', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                  Eliminar
                </button>
              </div>
            </div>

            {largaSinSustituto && (
              <div style={{ marginTop: 10, padding: '8px 12px', borderRadius: 8,
                            backgroundColor: '#fffbeb', border: '1px solid #fde68a',
                            fontSize: 12, color: '#92400e', fontWeight: 600 }}>
                Lleva {dias} días cubierta con guardias de los compañeros.
              </div>
            )}

            {/* Asignar sustituto */}
            {asignandoA === p.id && (
              <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid #eee' }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: '#555', display: 'block', marginBottom: 4 }}>
                  Fecha de incorporación del sustituto
                </label>
                <input type="date" value={fechaIncorporacion} onChange={e => setFechaIncorporacion(e.target.value)}
                  style={{ padding: '9px 12px', borderRadius: 8, border: '1.5px solid #ddd', fontSize: 14, marginBottom: 10 }} />
                <div style={{ fontSize: 12, color: '#666', marginBottom: 10 }}>
                  Hasta el día anterior siguen cubriendo los compañeros de guardia.
                </div>

                <input value={busquedaSust} onChange={e => setBusquedaSust(e.target.value)}
                  placeholder="Busca al sustituto por nombre o correo"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1.5px solid #ddd', fontSize: 14 }} />

                <div style={{ maxHeight: 200, overflowY: 'auto', marginTop: 8 }}>
                  {busquedaSust.length >= 2 && disponibles
                    .filter(x => x.id !== p.id &&
                      sinTildes(`${x.nombre} ${x.apellidos} ${x.email || ''}`).toLowerCase().includes(sinTildes(busquedaSust).toLowerCase()))
                    .slice(0, 10)
                    .map(x => (
                      <button key={x.id} onClick={() => asignarSustituto(p, x)} disabled={trabajando}
                        style={{ display: 'block', width: '100%', textAlign: 'left', padding: '9px 12px',
                                 border: '1px solid #eee', borderRadius: 8, backgroundColor: 'white',
                                 cursor: 'pointer', marginBottom: 5, fontSize: 13 }}>
                        <strong>{x.apellidos}, {x.nombre}</strong>
                        <span style={{ color: '#888' }}> · {x.email}</span>
                        {x.estado !== 'activo' && (
                          <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 700,
                                         color: '#92400e', backgroundColor: '#fef3c7',
                                         border: '1px solid #fde68a', borderRadius: 12,
                                         padding: '1px 8px' }}>
                            recién registrado · se activará al asignarlo
                          </span>
                        )}
                      </button>
                    ))}
                  {busquedaSust.length >= 2 && disponibles.filter(x => x.id !== p.id &&
                    sinTildes(`${x.nombre} ${x.apellidos} ${x.email || ''}`).toLowerCase().includes(sinTildes(busquedaSust).toLowerCase())).length === 0 && (
                    <div style={{ fontSize: 12, color: '#92400e', padding: '8px 0' }}>
                      No aparece nadie con ese nombre. El sustituto tiene que registrarse
                      antes en la aplicación para poder asignarlo.
                    </div>
                  )}
                </div>

                <button onClick={() => setAsignandoA(null)}
                  style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer', fontSize: 13, marginTop: 6 }}>
                  Cancelar
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

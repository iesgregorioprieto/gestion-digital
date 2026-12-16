'use client';
export const dynamic = 'force-dynamic';
// v3.0 - GESTIÓN COMPLETA CON CONTADOR Y APOYOS MANUALES

import { useState, useEffect } from 'react';
import { enlaceDocumento } from '@/lib/adjuntos';
import FicharPorJefatura from '@/components/FicharPorJefatura';
import CrearGuardiaImprevista from '@/components/CrearGuardiaImprevista';
import { hoyLocal } from '@/lib/fechas';
import { consulta } from '@/lib/consulta';
import { departamentoASector } from '@/lib/sectores';
import { getCursoActual } from '@/lib/curso';
import RepartoGuardias from '@/components/RepartoGuardias';
import { esHoraSinAlumnos, actividadOcupaHora, companeroDeDesdoble, indiceProfesores, buscaProfesor, anadirBiblioteca } from '@/lib/asignacionGuardias';
import { esGrupoCiclo, normGrupo } from '@/lib/grupos';
import { esSectorFP } from '@/lib/sectores';

const azul = '#1e3a5f';
const verde = '#1e6b2e';
const rojo = '#b91c1c';

const HORAS = [
  { id: '1',      label: '1ª',     horario: '8:30–9:25'   },
  { id: '2',      label: '2ª',     horario: '9:25–10:20'  },
  { id: '3',      label: '3ª',     horario: '10:20–11:15' },
  { id: 'recreo', label: 'Recreo', horario: '11:15–11:45' },
  { id: '4',      label: '4ª',     horario: '11:45–12:40' },
  { id: '5',      label: '5ª',     horario: '12:40–13:35' },
  { id: '6',      label: '6ª',     horario: '13:35–14:30' },
];

// La lista viene de lib/sectores para que gestión y el módulo del
// profesorado usen exactamente la misma. La copia que había aquí se
// había quedado sin FOL, y por eso FOL contaba como guardia general.
function normHora(h) { return (h||'').toString().replace(/[aª]$/,'').toLowerCase(); }
function horaCoincide(horaGuardada, horaId) {
  if (!horaGuardada) return false;
  const s = horaGuardada.toString().toLowerCase().trim();
  const m = s.match(/^(\d)/);
  if (m) return m[1] === horaId;
  if (s.includes('recreo') && horaId === 'recreo') return true;
  return false;
}
function diaSemanaEs(fecha) {
  const dias = ['domingo','lunes','martes','miercoles','jueves','viernes','sabado'];
  return dias[new Date(fecha+'T12:00:00').getDay()];
}
// Horas de una ausencia en una fecha: las de 'dias' si las tiene
// calculadas para ese día; si no, las que marcó el profesor.
function horasDelDia(falta, fecha) {
  const dias = Array.isArray(falta?.dias) ? falta.dias : [];
  const delDia = dias.find(d => d?.fecha === fecha);
  if (delDia && Array.isArray(delDia.horas) && delDia.horas.length > 0) return delDia.horas;
  return falta?.horas || [];
}
function sumarDias(fecha, n) {
  const d = new Date(fecha+'T12:00:00');
  d.setDate(d.getDate()+n);
  return d.toISOString().split('T')[0];
}
function fechaCorta(fecha) {
  const d = new Date(fecha+'T12:00:00');
  return d.toLocaleDateString('es-ES',{ weekday:'long', day:'numeric', month:'long' });
}
function emojiSector(n) {
  const u = (n||'').toUpperCase();
  if (u.includes('TMV')) return '🚗';
  if (u.includes('COMERC')) return '🛍️';
  if (u.includes('ELECTR')) return '⚡';
  if (u.includes('INFORM')) return '💻';
  if (u.includes('HOSTEL')) return '🍽️';
  if (u.includes('INDUSTR') || u.includes('ALIMENT')) return '🥖';
  if (u.includes('ADMIN')) return '🏢';
  if (u.includes('FOL')) return '📚';
  if (u.includes('GENERAL')) return '🌐';
  if (u.includes('BIBLIOTECA')) return '📖';
  if (u.includes('ACOMPAÑ')) return '🤝';
  return '📌';
}
function abreviarApellido(apellidos) {
  if (!apellidos) return '';
  const partes = apellidos.trim().split(/\s+/);
  const primero = partes[0].slice(0, 3);
  const iniciales = partes.slice(1).map(p => p[0]).join('');
  return iniciales ? `${primero}. ${iniciales}` : `${primero}.`;
}
function inicialesNombre(nombre) {
  if (!nombre) return '';
  return nombre.trim().split(/\s+/).map(p => p[0]).join('');
}
function claveAbreviatura(apellidos, nombre) {
  const ap = abreviarApellido(apellidos);
  const nom = inicialesNombre(nombre);
  return sinTildes(`${ap}, ${nom}`).toLowerCase().replace(/\s/g, '');
}

// Quita tildes: Delphos y las fichas del profesorado no siempre las
// escriben igual, y por una tilde se dejaba de reconocer a la persona.
function sinTildes(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}
// Clave laxa: tres letras del primer apellido e iniciales del nombre,
// ignorando el resto de apellidos. Red de seguridad cuando la ficha y el
// cuadrante no traen el mismo número de apellidos.
function claveLaxa(apellidos, nombre) {
  const raiz = (apellidos || '').trim().split(/\s+/)[0] || '';
  const nom = (nombre || '').trim().split(/\s+/).filter(Boolean).map(p => p[0]).join('');
  if (!raiz || !nom) return '';
  return sinTildes(`${raiz.slice(0, 3)}|${nom}`).toLowerCase();
}
function claveLaxaDeAbrev(abrev) {
  const [ap, nom] = (abrev || '').split(',');
  if (!ap || !nom) return '';
  const raiz = ap.trim().replace(/\..*$/, '').trim();
  return sinTildes(`${raiz.slice(0, 3)}|${nom.replace(/\./g, '').trim()}`).toLowerCase();
}
// Nombre completo del compañero a partir de la abreviatura del cuadrante.
// En la aplicación nunca se enseñan siglas: se muestra a la persona.
function nombreLargo(mapa, abrev) {
  if (!abrev) return '';
  const directo = mapa[sinTildes(abrev).toLowerCase().replace(/\s/g, '')];
  if (directo) return directo;
  // El mismo motor que asigna en el servidor (iniciales de los dos
  // apellidos). La clave laxa solo si no es ambigua: «gar|a» pintaba a
  // Alfonso García Cámara en la guardia de Arturo García Casarrubios.
  const p = mapa.__indice ? buscaProfesor(mapa.__indice, abrev) : null;
  if (p) return `${p.apellidos}, ${p.nombre}`;
  const laxo = mapa['~' + claveLaxaDeAbrev(abrev)];
  return laxo || abrev;
}
function normAbrev(str) { return (str || '').toLowerCase().replace(/\s/g, ''); }

export default function GestionGuardias() {
  const [usuario, setUsuario] = useState(null);
  const [fecha, setFecha] = useState(hoyLocal());
  const [, setCursoRotulo] = useState('');
  const [horaActiva, setHoraActiva] = useState('1');
  const [horarioCentro, setHC] = useState([]);
  const [, setSectores] = useState([]);
  const [horarioGuardias, setHG] = useState({});
  const [profesoresList, setProfsList] = useState([]);
  const [mapaProfesores, setMapaProf] = useState({});
  const [ausenciasDia, setAusDia] = useState([]);
  // Grupos que ese día se van enteros de actividad: su clase no se cubre.
  const [gruposFueraDia, setGruposFueraDia] = useState([]);   // [{ g, titulo }]
  const [apoyosAsignados, setApAsig] = useState([]);
  // El cuadrante real de la hora que se está mirando, calculado en el
  // servidor: quién está de guardia y en qué estado. Esta línea faltaba:
  // se usaba en tres sitios sin estar declarada y la pantalla entera
  // dejaba de cargar.
  const [libresHora, setLibresHora] = useState(null);
  const [, setContApoyos] = useState({});
  const [apoyosPorProfesor, setApoyosPorProfesor] = useState({});
  const [cargando, setCargando] = useState(true);
  const [cargandoDia, setCargandoDia] = useState(false);
  const [errorCarga, setErrorCarga] = useState('');
  const [recalculando, setRecalculando] = useState(false);
  // Evita que un doble clic cree dos apoyos para el mismo profesor y hora.
  // En una mañana de guardias, con prisa, el doble clic pasa.
  const [procesandoApoyo, setProcesandoApoyo] = useState(false);
  const [modalActivar, setModalActivar] = useState(null);

  useEffect(() => {
    const id = sessionStorage.getItem('profesor_id');
    const rol = sessionStorage.getItem('profesor_rol_gestion');
    if (!id || !['director','secretario','jefe_estudios'].includes(rol)) {
      window.location.href = '/login';
      return;
    }
    setUsuario({ id, nombre: sessionStorage.getItem('profesor_nombre') || 'Usuario' });
  }, []);

  useEffect(() => {
    if (usuario) cargarBase();
  }, [usuario]);

  useEffect(() => {
    if (!cargando && usuario) cargarDia(fecha);
  }, [fecha, cargando]);

  async function cargarBase() {
    setCargando(true);
    // Todos los horarios (con paginación)
    let horarios = [];
    let offset = 0;
    const limit = 1000;
    while (true) {
      const { data } = await consulta('horarios_profesores')
        .select('profesor_nombre_pdf,hora_id,dia,tipo,grupo,materia,aula')
        .eq('curso_academico',await getCursoActual())
        .range(offset, offset + limit - 1);
      if (!data || data.length === 0) break;
      horarios = horarios.concat(data);
      if (data.length < limit) break;
      offset += limit;
    }
    setHC(horarios);

    // Profesores
    const { data: profes } = await consulta('profesores')
      .select('id,nombre,apellidos,departamento,especialidad');
    const mapa = {};
    (profes || []).forEach(p => {
      mapa[claveAbreviatura(p.apellidos, p.nombre)] = `${p.apellidos}, ${p.nombre}`;
      // Si dos personas comparten la clave laxa, no vale para ninguna.
      const kl = '~' + claveLaxa(p.apellidos, p.nombre);
      const nl = `${p.apellidos}, ${p.nombre}`;
      mapa[kl] = (kl in mapa && mapa[kl] !== nl) ? '' : nl;
    });
    Object.defineProperty(mapa, '__indice', { value: indiceProfesores(profes || [], []), enumerable: false });
    setMapaProf(mapa);
    setProfsList(profes || []);

    // Contador de apoyos por sector del curso
    const { data: apoyos } = await consulta('apoyos_asignados')
      .select('sector_apoyo,profesor_id,cuenta_para,estado')
      .eq('curso_academico', await getCursoActual());
    const cont = {};
    const contProf = {};
    (apoyos || []).forEach(a => {
      if (a.estado === 'confirmado' || a.estado === 'realizado') {
        cont[a.sector_apoyo] = (cont[a.sector_apoyo] || 0) + 1;
        const quien = a.cuenta_para || a.profesor_id;   // sustituto → su titular, ya de vuelta
        if (quien) contProf[quien] = (contProf[quien] || 0) + 1;
      }
    });
    setContApoyos(cont);
    setApoyosPorProfesor(contProf);

    // Sectores del cuadrante
    const guardias = horarios.filter(h => h.tipo === 'guardia');
    const porSector = {};
    guardias.forEach(g => {
      const sector = g.grupo?.trim() || g.materia?.trim() || 'Sin clasificar';
      const hora = normHora(g.hora_id);
      const dia = (g.dia||'').toLowerCase();
      if (!porSector[sector]) porSector[sector] = {};
      if (!porSector[sector][dia]) porSector[sector][dia] = {};
      if (!porSector[sector][dia][hora]) porSector[sector][dia][hora] = [];
      porSector[sector][dia][hora].push(g.profesor_nombre_pdf);
    });
    setSectores(Object.keys(porSector).sort());
    setHG(porSector);
    setCargando(false);
  }

  useEffect(() => { getCursoActual().then(c => setCursoRotulo(c || '')); }, []);

  async function cargarDia(f) {
    setCargandoDia(true);
    setErrorCarga('');
    setAusDia([]);
    setApAsig([]);

    const diaSem = diaSemanaEs(f);
    if (diaSem === 'sabado' || diaSem === 'domingo') { setCargandoDia(false); return; }

    let aus = [], dlds = [];
    try {
      const r = await fetch(`/api/ausencias?cuadrante=${f}`).then(x => x.json());
      if (r.error) throw new Error(r.error);
      aus = r.ausencias || [];
    } catch(e) {
      // Antes este fallo se tragaba en silencio y el cuadrante salía
      // vacío como si no faltara nadie, que es lo peor que puede pasar
      // en una mañana de guardias.
      console.error('No se pudieron cargar las ausencias del día:', e);
      setErrorCarga('No se han podido cargar las ausencias: ' + (e.message || e));
    }
    try {
      const r = await fetch(`/api/dld?modo=cuadrante&fecha=${f}`).then(x => x.json());
      dlds = (r.solicitudes || []).map(d => {
        // Si el DLD ya trae 'horas' (formato nuevo) se usa tal cual.
        if (Array.isArray(d.horas) && d.horas.length > 0) return d;
        // Compatibilidad con DLD antiguos: reconstruir 'horas' desde los campos separados
        const reconstruidas = [];
        (Array.isArray(d.grupos_afectados) ? d.grupos_afectados : []).forEach(g => {
          const horasGrupo = Array.isArray(g.horas) ? g.horas : (g.hora ? [g.hora] : []);
          horasGrupo.forEach(h => {
            reconstruidas.push({
              hora: typeof h === 'object' ? h.hora : h,
              tipo: 'clase',
              grupo: g.grupo || null,
              materia: g.materia || null,
              aula: g.aula || null,
              instrucciones: g.instrucciones || (typeof h === 'object' ? h.instrucciones : null) || null,
            });
          });
        });
        (Array.isArray(d.guardias_horario) ? d.guardias_horario : []).forEach(g => {
          reconstruidas.push({
            hora: g.hora,
            tipo: 'guardia',
            grupo: g.tipo_guardia || null,
            materia: null,
            aula: null,
            instrucciones: null,
          });
        });
        return { ...d, horas: reconstruidas };
      });
    } catch(e) {
      // Si fallan los DLD, el cuadrante mostraría menos ausentes de los
      // que hay y se repartirían mal las guardias. Hay que avisar.
      console.error('No se pudieron cargar los DLD del día:', e);
      setErrorCarga('No se han podido cargar los permisos de libre disposición: ' + (e.message || e));
    }

    // Mismo criterio que el motor del servidor (preasignar): si un grupo
    // va entero a una actividad no rechazada, su clase no hay que
    // cubrirla. Esta pantalla no lo miraba y pintaba en rojo como «sin
    // cubrir» las clases de grupos que estaban en Halloween (30/10/2026).
    try {
      const { data: acts } = await consulta('actividades')
        .select('titulo, grupos, alumnos_asistentes, fecha_inicio, fecha_fin, estado, horas, hora_salida, hora_regreso')
        .lte('fecha_inicio', f);
      const fuera = [];
      (acts || [])
        .filter(a => a.estado !== 'rechazada' && (a.fecha_fin || a.fecha_inicio) >= f)
        .forEach(a => {
          const asistentes = a.alumnos_asistentes || {};
          (Array.isArray(a.grupos) ? a.grupos : []).forEach(g => {
            if (asistentes[g] === 'todos') fuera.push({ g: normGrupo(g), titulo: a.titulo || 'una actividad', act: a });
          });
        });
      setGruposFueraDia(fuera);
    } catch (e) {
      console.error('No se pudieron cargar las actividades del día:', e);
      setGruposFueraDia([]);
    }

    // Un DLD concedido tiene además su ausencia «Día de libre disposición
    // concedido». Son el mismo día libre: manda la ausencia, que es donde
    // el profesor deja las tareas, y el DLD sobra (Edith Sandor salía
    // dos veces a cada hora el 30/10/2026). Mismo criterio que el motor.
    const conAusDld = new Set(aus.filter(a => a.subtipo === 'dld').map(a => a.profesor_id));
    dlds = dlds.filter(d => !conAusDld.has(d.profesor_id));

    const todas = [
      ...aus.map(a => ({...a, tipo_falta:'ausencia'})),
      ...dlds.map(d => ({...d, tipo_falta:'dld'})),
    ];

    try {
      const r = await consulta('apoyos_asignados')
        .select('*')
        .eq('fecha', f)
        .eq('curso_academico', await getCursoActual());
      setApAsig(r.data || []);
    } catch(e) {
      // Sin los apoyos ya asignados se podría asignar dos veces a la
      // misma persona sin darse cuenta.
      console.error('No se pudieron cargar los apoyos del día:', e);
      setErrorCarga('No se han podido cargar los apoyos ya asignados: ' + (e.message || e));
    }

    const resultado = [];
    for (const falta of todas) {
      const prof = profesoresList.find(p => p.id === falta.profesor_id);
      if (!prof) continue;
      const nombrePdf = `${prof.apellidos}, ${prof.nombre}`;
      // Derivar sector automáticamente del departamento (fallback: especialidad legacy)
      let sectorProf = departamentoASector(prof.departamento);
      if (sectorProf === 'GENERAL' && prof.especialidad && prof.especialidad !== 'ESO/BACHILLERATO' && prof.especialidad !== 'GENERAL') {
        sectorProf = prof.especialidad;
      }
      resultado.push({
        profesorId: falta.profesor_id,
        profesor: nombrePdf,
        nombrePdf,
        abrev: claveAbreviatura(prof.apellidos, prof.nombre),
        sector: sectorProf,
        tipo: falta.tipo_falta,
        // Las horas de ESE día, si la ausencia las tiene calculadas. Una
        // ausencia de varios días guarda en 'horas' solo «Ausencia larga»
        // y no contaba en ninguna hora (Córdoba, 21/10/2026).
        horas: horasDelDia(falta, f),
      });
    }
    setAusDia(resultado);
    setCargandoDia(false);
  }

  // Ficha completa de un profesor por su identificador, para poder mostrar
  // su nombre y apellidos a partir de una fila de apoyos_asignados.
  const fichaPorId = id => (profesoresList || []).find(p => String(p.id) === String(id));

  /**
   * GUARDIAS QUE HAY QUE CUBRIR = todas menos las ANULADAS.
   *
   * Una guardia anulada (el grupo no está: ciclo que se va a 6ª, salida,
   * visita...) solo debe salir en el recuadro de "Guardias anuladas hoy",
   * donde se puede deshacer. En el cuadrante de la hora, en los contadores
   * y en "TODAS CUBIERTAS" no pinta nada: antes seguía saliendo con su
   * profesor de guardia como si hubiera que ir, y llevaba a dudas.
   * apoyosAsignados se sigue usando para el recuadro de anuladas y para
   * buscar una fila por su id.
   */
  const apoyosVivos = apoyosAsignados.filter(a => a.estado !== 'anulada');
  const anuladaA = (profesorId, horaId) =>
    apoyosAsignados.some(a => a.estado === 'anulada' && horaCoincide(a.hora, horaId)
      && String(a.profesor_ausente_id) === String(profesorId))
    && !apoyosVivos.some(a => horaCoincide(a.hora, horaId)
      && String(a.profesor_ausente_id) === String(profesorId));

  /**
   * LO QUE NO TIENE A NADIE A ESTA HORA.
   *
   * El reparto solo guarda las guardias que ha podido dar. Si a una hora
   * faltan más de los que hay de guardia, lo que no cabe no se guardaba en
   * ningún sitio, y esta pantalla —que pinta lo guardado— decía «Todas las
   * clases cubiertas» con un grupo solo en el aula. Pasó el 21/10/2026 a
   * 6ª: 4 ausentes en la pestaña, 2 en la lista (David Delgado, 4º ESO,
   * sin nadie). Aquí se cruzan los ausentes de la hora con lo repartido:
   *
   *   rojos  · clase con alumnos y nadie asignado → hay que poner a alguien
   *   grises · no hay grupo que cubrir (6ª de GM/GS, guardia, complementaria)
   *   ids    · todos los ausentes de la hora, para que el número coincida
   *            con el de la pestaña
   */
  const estadoHora = (hid) => {
    const conApoyo = new Set(apoyosVivos
      .filter(ap => horaCoincide(ap.hora, hid) && ap.profesor_ausente_id)
      .map(ap => String(ap.profesor_ausente_id)));
    const rojos = [], grises = [], ids = new Set();
    // Desdobles: quién no está a esta hora, para saber si el otro
    // profesor del grupo está en el aula (mismo criterio que el motor).
    const fueraAhora = new Set(ausenciasDia
      .filter(a => (a.horas || []).some(hh => horaCoincide(hh.hora, hid)))
      .map(a => a.profesorId));
    const indiceDesdoble = indiceProfesores(profesoresList || []);
    const diaDesdoble = diaSemanaEs(fecha);
    // Biblioteca sin su encargado (mismo criterio que el motor). Solo de
    // hoy en adelante: antes del 16/12/2026 no se cubría y saldría en rojo.
    const bibliotecaDe = new Set(fecha < hoyLocal() ? [] : anadirBiblioteca(
      ausenciasDia.map(a => ({
        profesorId: a.profesorId,
        diaCompleto: a.tipo === 'dld' || !(a.horas || []).length,
        horasAusente: (a.horas || []).map(hh => hh.hora),
      })),
      { horarios: horarioCentro, profesores: profesoresList || [], dia: diaDesdoble },
    ).filter(x => (x.biblioteca || []).includes(hid)).map(x => x.profesorId));
    ausenciasDia.forEach(a => {
      if (bibliotecaDe.has(a.profesorId) && !anuladaA(a.profesorId, hid)) {
        ids.add(String(a.profesorId));
        if (!conApoyo.has(String(a.profesorId))) rojos.push({ a, hh: { hora: hid, grupo: 'Biblioteca' } });
        return;
      }
      const deHora = (a.horas || []).filter(hh => horaCoincide(hh.hora, hid));
      if (deHora.length === 0 || anuladaA(a.profesorId, hid)) return;
      ids.add(String(a.profesorId));
      if (conApoyo.has(String(a.profesorId))) return;
      const clases = deHora.filter(hh => {
        const t = (hh.tipo || '').toLowerCase();
        return (!t || t.includes('clase')) && !esHoraSinAlumnos(hh);
      });
      if (clases.length === 0) {
        grises.push({ a, hh: deHora[0], motivo: 'Sin clase a esta hora (guardia u hora complementaria): no hay grupo que cubrir.' });
        return;
      }
      clases.forEach(hh => {
        const t = normGrupo(hh.grupo);
        // Solo a las horas que dura la actividad (queja #230).
        const act = t && gruposFueraDia.find(x => x.g && t.includes(x.g) && actividadOcupaHora(x.act, hid));
        if (act) {
          grises.push({ a, hh, motivo: `El grupo está en la actividad «${act.titulo}»: no hay que cubrirlo.` });
          return;
        }
        const ciclo = esGrupoCiclo(hh.grupo);
        const seVan = hid === '6' && (ciclo === null ? esSectorFP(a.sector) : ciclo);
        if (seVan) { grises.push({ a, hh, motivo: '6ª de Grado Medio o Superior: los alumnos se van a casa y no se cubre.' }); return; }
        const otro = companeroDeDesdoble({
          profesorId: a.profesorId, ficha: fichaPorId(a.profesorId), hora: hid, fila: hh,
          dia: diaDesdoble, horarios: horarioCentro, indice: indiceDesdoble, ausentesIds: fueraAhora,
        });
        if (otro?.presente) grises.push({ a, hh, motivo: `Desdoble: ${otro.nombre} está en el aula con el grupo; no hay que cubrirlo.` });
        else rojos.push({ a, hh });
      });
    });
    return { rojos, grises, ids };
  };
  const estadoActiva = estadoHora(horaActiva);
  const recargarApoyos = async () => {
    const r = await consulta('apoyos_asignados').select('*').eq('fecha', fecha).eq('curso_academico', await getCursoActual());
    setApAsig(r.data || []);
  };

  useEffect(() => {
    if (!fecha || !horaActiva) return;
    let vivo = true;
    fetch(`/api/guardias/libres?fecha=${fecha}&hora=${horaActiva}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (vivo) setLibresHora(d && d.ok ? d : null); })
      .catch(() => { if (vivo) setLibresHora(null); });
    return () => { vivo = false; };
  // Se vuelve a pedir cuando cambia QUIÉN cubre, no solo cuántas guardias
  // hay. Al cambiar a Carlos por Federico el número sigue siendo el mismo,
  // y con solo mirar la cantidad el semáforo se quedaba con la foto de
  // antes: Carlos en rojo estando ya libre.
  }, [fecha, horaActiva, apoyosAsignados.map(a => `${a.id}:${a.profesor_id}`).join('|')]);

  const diaSem = diaSemanaEs(fecha);
  const esFinde = diaSem === 'sabado' || diaSem === 'domingo';
  const horaInfo = HORAS.find(h => h.id === horaActiva);





  /**
   * QUIÉN PUEDE CUBRIR ESTA HORA
   *
   * Antes esto se calculaba aquí, en el navegador, y se equivocaba en lo
   * que más importa: no sabía quién está de baja, ni quién tiene
   * sustituto, ni quién YA está cubriendo otra guardia a esa misma hora.
   * Así que proponía a gente que no está en el centro y podía poner a la
   * misma persona en dos aulas a la vez.
   *
   * Ahora lo calcula el servidor con los mismos datos que el reparto, y
   * aquí solo se pinta. Se devuelven TODOS los de guardia de esa hora, de
   * todos los departamentos, con su estado: no se oculta a nadie, se
   * marca. Quien decide es jefatura.
   */
  // Un solo código de colores para toda la pantalla: la lista de la hora
  // y el desplegable de Cambiar usan exactamente el mismo.
  const SEMAFORO = {
    libre:           { icono:'🟢', texto:'Libre a esta hora',                     fondo:'#f0fdf4', tinta:'#166534', borde:'#bbf7d0' },
    ocupado:         { icono:'🔴', texto:'Ya está cubriendo otra guardia',        fondo:'#fee2e2', tinta:'#991b1b', borde:'#fca5a5' },
    en_clase:        { icono:'🔴', texto:'Tiene clase a esta hora',               fondo:'#fee2e2', tinta:'#991b1b', borde:'#fca5a5' },
    ausente:         { icono:'🚫', texto:'Hoy no está',                           fondo:'#f4f4f5', tinta:'#9ca3af', borde:'#d4d4d8', tachado:true },
    de_baja:         { icono:'🚫', texto:'De baja',                               fondo:'#f4f4f5', tinta:'#9ca3af', borde:'#d4d4d8', tachado:true },
    sin_identificar: { icono:'❓', texto:'En el cuadrante, pero sin identificar', fondo:'#fffbeb', tinta:'#92400e', borde:'#fde68a' },
  };

  function profesoresLibresParaApoyo(asignadosAbrev = new Set()) {
    const todos = Object.values(libresHora?.sectores || {}).flat();
    return todos
      .filter(p => !asignadosAbrev.has(normAbrev(p.nombre)))
      .map(p => ({
        abrev: p.nombre,
        nombre: p.nombre,
        profesorId: p.profesorId,
        sectorOriginal: p.sector,
        departamento: p.departamento,
        estado: p.estado,
        disponible: p.estado === 'libre',
        apoyosPrevios: 0,
        apoyosSector: 0,
      }));
  }



  // El auto-registro que había aquí (useEffect + autoRegistrarApoyosObligatorios)
  // se ha retirado: escribía en apoyos_asignados con la lógica antigua del
  // navegador cada vez que jefatura abría esta pantalla, y marcaba las filas
  // como puestas a mano (asignado_por: usuario.id) aunque no lo estaban — por
  // lo que quedaban fuera de cualquier limpieza o recálculo posterior. El
  // servidor ya cubre estos huecos al registrarse la ausencia; si hace falta
  // forzarlo, está el botón "Recalcular guardias de este día" más abajo.
  // Activar apoyo (jefe pulsa botón cuando no era obligatorio)
  async function activarApoyoUrgente(asig, profesorSeleccionado) {
    if (procesandoApoyo) return;   // ya hay uno en marcha
    setProcesandoApoyo(true);
    try {
    const _ru = await fetch('/api/apoyos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accion: 'asignar',
        datos: {
          fecha,
          hora: horaActiva,
          sector_apoyo: profesorSeleccionado.sectorOriginal,
          sector_destino: asig.ausencia.sector.toUpperCase(),
          profesor_id: profesorSeleccionado.profesorId,
          grupo: asig.clase.grupo || null,
          aula: asig.clase.aula || null,
          materia: asig.clase.materia || null,
          tarea: asig.clase.instrucciones || null,
          estado: 'confirmado', // urgente: cuenta desde el momento de asignarlo
          tipo_apoyo: 'urgente',
          curso_academico: await getCursoActual(),
        },
      }),
    });
    const data = _ru.ok ? (await _ru.json()).apoyos : null;
    if (!_ru.ok) { alert('No se pudo asignar el apoyo'); return; }
    if (data) {
      setApAsig(prev => [...prev, ...data]);
      // Actualizar contadores locales para que la lista se reordene
      setContApoyos(prev => ({
        ...prev,
        [profesorSeleccionado.sectorOriginal]: (prev[profesorSeleccionado.sectorOriginal] || 0) + 1
      }));
      if (profesorSeleccionado.profesorId) {
        setApoyosPorProfesor(prev => ({
          ...prev,
          [profesorSeleccionado.profesorId]: (prev[profesorSeleccionado.profesorId] || 0) + 1
        }));
      }
    }
    // Email al profesor avisando de la guardia asignada
    if (data && data[0] && profesorSeleccionado.profesorId) {
      try {
        const pRows = await consulta('profesores').select('nombre,apellidos,email').eq('id', profesorSeleccionado.profesorId);
        const prof = (pRows.data || [])[0];
        if (prof?.email) {
          const HORAS_LABEL = { '1': '1ª (8:30–9:25)', '2': '2ª (9:25–10:20)', '3': '3ª (10:20–11:15)', 'recreo': 'Recreo (11:15–11:45)', '4': '4ª (11:45–12:40)', '5': '5ª (12:40–13:35)', '6': '6ª (13:35–14:30)' };
          await fetch('/api/enviar-email', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tipo: 'guardia_asignada', datos: {
              nombre: prof.nombre + ' ' + prof.apellidos,
              email: prof.email,
              fecha,
              hora: HORAS_LABEL[horaActiva] || horaActiva,
              grupo: data[0].grupo || null,
              aula: data[0].aula || null,
            }})
          });
        }
      } catch(e) { console.error('Email guardia asignada:', e); }
      // Push al profesor
      try {
        const HORAS_LABEL = { '1': '1ª (8:30–9:25)', '2': '2ª (9:25–10:20)', '3': '3ª (10:20–11:15)', 'recreo': 'Recreo (11:15–11:45)', '4': '4ª (11:45–12:40)', '5': '5ª (12:40–13:35)', '6': '6ª (13:35–14:30)' };
        await fetch('/api/push', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            accion: 'enviar',
            profesor_id: profesorSeleccionado.profesorId,
            titulo: '🛡️ Apoyo de guardia asignado',
            cuerpo: `Tienes un apoyo el ${fecha} a las ${HORAS_LABEL[horaActiva] || horaActiva}${data[0]?.grupo ? ' — ' + data[0].grupo : ''}`,
            url: '/guardias',
          }),
        });
      } catch(e) { console.error('Push guardia urgente:', e); }
    }
    setModalActivar(null);
    } finally {
      setProcesandoApoyo(false);   // se suelta pase lo que pase
    }
  }

  // Deshacer una anulación (se equivocaron): vuelve a hueco por cubrir
  async function reactivarGuardia(apoyoId) {
    const r = await fetch('/api/apoyos', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: 'desactivar', id: apoyoId }),
    });
    if (!r.ok) { alert('No se pudo deshacer'); return; }
    // Se borra la anulada y se recalcula, para que vuelva a salir el hueco
    await fetch('/api/guardias/preasignar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fecha }) }).catch(() => {});
    const rr = await consulta('apoyos_asignados').select('*').eq('fecha', fecha).eq('curso_academico', await getCursoActual());
    setApAsig(rr.data || []);
  }

  // Anular esta guardia (esta hora): el grupo no está, no hay que cubrirla
  async function anularGuardia(apoyoId) {
    if (!apoyoId) { alert('La guardia aún se está registrando. Espera 2 segundos y reinténtalo.'); return; }
    const motivo = prompt('¿Por qué no hace falta cubrir esta guardia? (opcional)\nEj.: 2º Cocina está en una salida', '');
    if (motivo === null) return;   // canceló
    const r = await fetch('/api/apoyos', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: 'anular', id: apoyoId, datos: { motivo } }),
    });
    if (!r.ok) { const d = await r.json().catch(() => ({})); alert(d.error || 'No se pudo anular'); return; }
    const rr = await consulta('apoyos_asignados').select('*').eq('fecha', fecha).eq('curso_academico', await getCursoActual());
    setApAsig(rr.data || []);
    setModalActivar(null);
  }

  // Cambiar profesor de un apoyo ya registrado
  async function cambiarProfesor(apoyoId, nuevoProfesor) {
    // Sin identificador no se puede asignar a nadie: la guardia quedaría
    // sin dueño real, no se le podría avisar, ni fichar, ni contaría para
    // la rotación. Pasa con los nombres del cuadrante que todavía no se
    // han casado con ninguna ficha ("MS Dia."). Antes el servidor lo
    // rechazaba con un escueto "No se pudo cambiar el apoyo", sin decir
    // por qué ni qué hacer.
    if (!nuevoProfesor?.profesorId) {
      alert(
        `"${nuevoProfesor?.nombre || nuevoProfesor?.abrev || 'Ese profesor'}" es un nombre del ` +
        `cuadrante que todavía no está asociado a ninguna ficha del profesorado, ` +
        `así que no se le puede asignar la guardia.\n\n` +
        `Resuélvelo en Personal → Nombres del horario y vuelve a intentarlo.`
      );
      return;
    }

    const _rc = await fetch('/api/apoyos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accion: 'cambiar',
        id: apoyoId,
        datos: { profesor_id: nuevoProfesor.profesorId, sector_apoyo: nuevoProfesor.sectorOriginal },
      }),
    });
    if (!_rc.ok) { alert('No se pudo cambiar el apoyo'); return; }
    const r = await consulta('apoyos_asignados').select('*').eq('fecha', fecha).eq('curso_academico',await getCursoActual());
    setApAsig(r.data || []);
    setModalActivar(null);
  }

  // Eliminar apoyo urgente activado por error
  async function desactivarApoyo(apoyoId) {
    if (procesandoApoyo) return;
    if (!confirm('¿Desactivar este apoyo? El profesor dejará de estar asignado y no contará en la rotación.')) return;
    setProcesandoApoyo(true);
    try {
    const apoyo = apoyosAsignados.find(a => a.id === apoyoId);
    const _rd = await fetch('/api/apoyos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: 'desactivar', id: apoyoId }),
    });
    if (!_rd.ok) { alert('No se pudo desactivar el apoyo'); return; }
    setApAsig(prev => prev.filter(a => a.id !== apoyoId));
    // Decrementar contador local si era confirmado o realizado
    if (apoyo && (apoyo.estado === 'confirmado' || apoyo.estado === 'realizado')) {
      if (apoyo.profesor_id) {
        setApoyosPorProfesor(prev => ({
          ...prev,
          [apoyo.profesor_id]: Math.max(0, (prev[apoyo.profesor_id] || 0) - 1)
        }));
      }
      setContApoyos(prev => ({
        ...prev,
        [apoyo.sector_apoyo]: Math.max(0, (prev[apoyo.sector_apoyo] || 0) - 1)
      }));
    }
    } finally {
      setProcesandoApoyo(false);
    }
  }

  const btnNav = {
    padding:'8px 14px', borderRadius:10, cursor:'pointer', fontSize:13,
    backgroundColor:'white', border:'1.5px solid #d1d5db',
  };

  if (!usuario) return <div style={{ padding:40 }}>Cargando…</div>;
  if (cargando) return <div style={{ padding:40, textAlign:'center' }}>Cargando cuadrante…</div>;

  return (
    <div style={{ minHeight:'100vh', backgroundColor:'#f9fafb', fontFamily:'system-ui,sans-serif', paddingBottom:60 }}>
      {/* HEADER */}
      <div style={{ backgroundColor:azul, color:'white', padding:'14px 18px', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
        <div>
          <div style={{ fontSize:16, fontWeight:800 }}>🛡️ Gestión de Guardias</div>
          <div style={{ fontSize:11, opacity:0.85 }}>{usuario.nombre}</div>
        </div>
        <div style={{ display:'flex', gap:8, alignItems:'center' }}>
          <a href="/gestion/guardias/informe" style={{ color:'white', padding:'6px 12px', border:'1px solid rgba(255,255,255,0.3)', borderRadius:6, fontSize:13, textDecoration:'none' }}>📄 Informe</a>
          <a href="/gestion/guardias/contador" style={{ color:'white', padding:'6px 12px', border:'1px solid rgba(255,255,255,0.3)', borderRadius:6, fontSize:13, textDecoration:'none' }}>📊 Contador</a>
          <RepartoGuardias />
                  <a href="/gestion" style={{ color:'white', padding:'6px 12px', border:'1px solid rgba(255,255,255,0.3)', borderRadius:6, fontSize:13, textDecoration:'none' }}>← Volver</a>
        </div>
      </div>

      {/* CONTADOR DE GUARDIAS: el antiguo contaba solo los apoyos de FP a
          GENERAL (regla de agosto). El nuevo, en su propia pantalla, cuenta a
          todos los profesores de todos los sectores. */}
      {/* Fichar desde jefatura las guardias que nadie fichó */}
      <FicharPorJefatura fecha={fecha} />

      {/* Un grupo se encuentra sin profesor: crear la guardia ahora mismo */}
      <div style={{ padding:'10px 16px', backgroundColor:'#fff', borderBottom:'1px solid #e5e7eb' }}>
        <CrearGuardiaImprevista fecha={fecha} onCreada={async () => {
          const r = await consulta('apoyos_asignados').select('*').eq('fecha', fecha).eq('curso_academico', await getCursoActual());
          setApAsig(r.data || []);
        }} />
      </div>
      <a href="/gestion/guardias/contador" style={{ display:'block', backgroundColor:'#f3f4f6', borderBottom:'1px solid #e5e7eb', padding:'12px 16px', fontSize:12, fontWeight:800, color:azul, textDecoration:'none' }}>
        📊 Contador de guardias del curso: quién lleva cuántas, y si alguien va por encima de lo que le toca →
      </a>


      {/* NAV FECHA */}
      <div style={{ padding:'14px 16px', backgroundColor:'white', borderBottom:'1px solid #e5e7eb', display:'flex', alignItems:'center', gap:8 }}>
        <button onClick={() => setFecha(sumarDias(fecha, -1))} style={btnNav}>←</button>
        <div style={{ flex:1, textAlign:'center' }}>
          <div style={{ fontWeight:800, fontSize:15, color:azul, textTransform:'capitalize' }}>{fechaCorta(fecha)}</div>
          <input type="date" value={fecha} onChange={e=>setFecha(e.target.value)} style={{ padding:'2px 6px', borderRadius:6, border:'1px solid #ddd', fontSize:11, marginTop:4 }} />
        </div>
        <button onClick={() => setFecha(sumarDias(fecha, 1))} style={btnNav}>→</button>
        <button onClick={() => setFecha(hoyLocal())} style={{ ...btnNav, backgroundColor:azul, color:'white', border:'none' }}>Hoy</button>
        <button onClick={() => setFecha(sumarDias(hoyLocal(), 7))} style={btnNav} title="Mismo día de la semana que viene">+1 sem</button>
      </div>

      {/* RECALCULAR
          Único punto desde el que se pide al servidor que preasigne.
          Antes lo disparaba automáticamente cada profesor al abrir
          /guardias, y si dos lo abrían casi a la vez, las dos peticiones
          leían la base de datos antes de que la otra terminara de guardar
          y duplicaban la asignación. Aquí es un clic explícito de
          jefatura, uno cada vez. */}
      <div style={{ padding:'8px 16px', backgroundColor:'#fafafa', borderBottom:'1px solid #e5e7eb',
        display:'flex', alignItems:'center', gap:10 }}>
        <button
          onClick={async () => {
            setRecalculando(true);
            try {
              await fetch('/api/guardias/preasignar', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ fecha }),
              });
              await cargarDia(fecha);
            } catch (e) {
              alert('No se ha podido recalcular: ' + e.message);
            }
            setRecalculando(false);
          }}
          disabled={recalculando}
          style={{
            padding:'8px 14px', borderRadius:8, border:'1.5px solid ' + azul,
            backgroundColor: recalculando ? '#e5e7eb' : 'white', color: azul,
            fontWeight:700, fontSize:12.5, cursor: recalculando ? 'default' : 'pointer',
          }}>
          {recalculando
            ? '⏳ Calculando…'
            : (fecha > hoyLocal() ? '🔮 Preparar la previsión de este día' : '🔄 Recalcular guardias de este día')}
        </button>
        <span style={{ fontSize:11.5, color:'#94a3b8' }}>
          {fecha > hoyLocal()
            ? 'Con las ausencias y los DLD que hay registrados a día de hoy. Respeta lo que ya esté fichado.'
            : 'Úsalo si has borrado guardias a mano o si algo no cuadra. Respeta lo que ya esté fichado.'}
        </span>
      </div>

      {/* GUARDIAS ANULADAS HOY: jefatura decidió que no hacía falta cubrirlas */}
      {(() => {
        const anuladas = apoyosAsignados.filter(a => a.estado === 'anulada' && a.fecha === fecha);
        if (!anuladas.length) return null;
        return (
          <div style={{ margin:'0 16px 10px', padding:'10px 13px', backgroundColor:'#fafafa', border:'1px solid #e5e7eb', borderRadius:10 }}>
            <div style={{ fontSize:12, fontWeight:800, color:'#6b7280', marginBottom:6 }}>🚫 Guardias anuladas hoy (no se cubren)</div>
            {anuladas.sort((a,b)=>String(a.hora).localeCompare(String(b.hora))).map(a => (
              <div key={a.id} style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap', fontSize:12.5, color:'#4b5563', padding:'4px 0' }}>
                <strong>{a.hora === 'recreo' ? 'Recreo' : `${a.hora}ª`}</strong>
                <span>{a.grupo || a.sector_destino || a.sector_apoyo || ''}</span>
                {a.incidencia && <span style={{ color:'#94a3b8' }}>· {a.incidencia}</span>}
                <button onClick={() => reactivarGuardia(a.id)} style={{ marginLeft:'auto', padding:'4px 10px', borderRadius:7, border:'1px solid #cbd5e1', background:'white', color:'#334155', fontSize:11.5, fontWeight:700, cursor:'pointer' }}>Deshacer</button>
              </div>
            ))}
          </div>
        );
      })()}

      {/* PREVISIÓN: jefatura sí puede adelantarse; el profesorado no.
          A ellos se les enseña hoy y mañana para que no organicen su
          semana sobre un reparto que va a cambiar en cuanto falte
          alguien. Aquí, en cambio, hace falta ver venir los días. */}
      {fecha > sumarDias(hoyLocal(), 1) && (
        <div style={{ margin:'10px 16px', padding:'12px 14px', borderRadius:10,
          backgroundColor:'#eff6ff', border:'1.5px solid #93c5fd' }}>
          <div style={{ fontSize:13, fontWeight:800, color:'#1e40af', marginBottom:4 }}>
            🔮 Estás viendo una previsión
          </div>
          <div style={{ fontSize:12.5, color:'#1e3a8a', lineHeight:1.5 }}>
            Este reparto se hace con lo que hay registrado ahora mismo y se
            volverá a calcular entero esa misma mañana, y otra vez cada hora
            del día. Sirve para ver venir los huecos y buscar solución con
            tiempo, no para avisar a nadie todavía: el profesorado solo ve hoy
            y mañana.
          </div>
        </div>
      )}

      {/* ACCESO RÁPIDO: registrar ausencia que falta */}
      <div style={{ padding:'10px 16px', backgroundColor:'#f8fafc', borderBottom:'1px solid #e5e7eb', display:'flex', alignItems:'center', gap:10, flexWrap:'wrap' }}>
        <span style={{ fontSize:12, color:'#64748b' }}>
          ¿Falta alguien que no aparece aquí?
        </span>
        <a
          href="/gestion/ausencias"
          style={{
            padding:'6px 14px', borderRadius:7, fontSize:12, fontWeight:700,
            backgroundColor:'white', color:azul, border:'1.5px solid ' + azul,
            textDecoration:'none', display:'inline-flex', alignItems:'center', gap:6,
          }}
        >
          🏥 Registrar ausencia
        </a>
        <span style={{ fontSize:11, color:'#94a3b8' }}>
          El profesor podrá luego añadir tareas y justificarla desde su panel.
        </span>
      </div>

      {/* HORAS */}
      {!esFinde && (
        <div style={{ padding:'10px 16px 0', backgroundColor:'white', borderBottom:'1px solid #e5e7eb' }}>
          <div style={{ display:'flex', gap:6, overflowX:'auto', paddingBottom:8 }}>
            {HORAS.map(h => {
              const activa = h.id === horaActiva;
              // Las que jefatura ha anulado a esta hora no cuentan en el número rojo.
              const ausentesH = ausenciasDia.filter(a => a.horas.some(hh => horaCoincide(hh.hora, h.id))
                && !anuladaA(a.profesorId, h.id));
              const cnt = ausentesH.length;
              return (
                <button key={h.id} onClick={() => setHoraActiva(h.id)} style={{
                  flexShrink:0, padding:'8px 14px', borderRadius:10, cursor:'pointer',
                  backgroundColor: activa ? azul : (cnt > 0 ? '#fef2f2' : 'white'),
                  color: activa ? 'white' : (cnt > 0 ? rojo : '#555'),
                  border: activa ? 'none' : '1.5px solid ' + (cnt > 0 ? '#fca5a5' : '#d1d5db'),
                  fontWeight:700, fontSize:13, position:'relative',
                }}>
                  {h.label}
                  {cnt > 0 && (
                    <span style={{
                      position:'absolute', top:-6, right:-6, backgroundColor:rojo, color:'white',
                      borderRadius:'50%', width:18, height:18, fontSize:10, fontWeight:800,
                      display:'flex', alignItems:'center', justifyContent:'center'
                    }}>{cnt}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!esFinde && horaInfo && (
        <div style={{ textAlign:'center', padding:'8px 16px', backgroundColor:'#f3f4f6', fontSize:12, color:'#666' }}>
          ⏰ {horaInfo.horario}
        </div>
      )}

      {/* CONTENIDO */}
      <div style={{ padding:16 }}>
        {cargandoDia ? (
          <div style={{ textAlign:'center', padding:40, color:'#888' }}>Cargando…</div>
        ) : esFinde ? (
          <div style={{ backgroundColor:'white', borderRadius:12, padding:30, textAlign:'center', color:'#666' }}>
            🏖️ Fin de semana
          </div>
        ) : apoyosVivos.filter(ap => horaCoincide(ap.hora, horaActiva)).length === 0
            && estadoActiva.ids.size === 0 ? (
          errorCarga ? (
            <div style={{
              backgroundColor:'#fef2f2', border:'1.5px solid #fca5a5', borderRadius:12,
              padding:20, textAlign:'center', color:'#991b1b', fontSize:14,
            }}>
              ⚠️ <strong>No se han podido cargar las ausencias.</strong>
              <div style={{ fontSize:12, marginTop:6, color:'#7f1d1d' }}>{errorCarga}</div>
              <div style={{ fontSize:12, marginTop:6 }}>
                El cuadrante puede estar incompleto. Avisa antes de repartir guardias.
              </div>
            </div>
          ) : (
          <div style={{
            backgroundColor:'#f0fdf4', border:'1.5px solid #86efac', borderRadius:12,
            padding:20, textAlign:'center', color:verde, fontSize:14,
          }}>
            ✅ No hay profesores ausentes esta hora
          </div>
          )
        ) : (
          <>
            {/* Todo esto se agrupa a partir de las filas REALES de
                apoyos_asignados, no de asignacionAutomatica(). Antes el
                "quién cubre" de cada fila ya venía corregido, pero QUÉ
                AUSENCIAS EXISTEN seguía saliendo del cálculo antiguo del
                navegador, que no ve las ausencias de varios días (se
                guardan como "Ausencia larga", no como una hora concreta).
                Por eso a jefatura le faltaba gente que sí aparecía en la
                pantalla del profesor: dos fuentes para la misma pregunta,
                otra vez. */}
            {(() => {
              const filasHoraReales = apoyosVivos.filter(ap =>
                ap.hora === horaActiva && !(ap.sector_apoyo || '').toUpperCase().includes('RECREO'));
              // Los ausentes son los de la pestaña más los de las filas
              // guardadas: así la cabecera y el número rojo dicen lo mismo.
              const idsAusentes = new Set([
                ...filasHoraReales.map(ap => String(ap.profesor_ausente_id || ap.id)),
                ...estadoActiva.ids,
              ]);
              const ausentesReales = idsAusentes.size;
              const cubiertasPorApoyo = filasHoraReales.filter(ap => ap.tipo_apoyo === 'obligatorio').length;
              const nRojos = estadoActiva.rojos.length;

              if (nRojos > 0) {
                return (
                  <div style={{ fontWeight:800, fontSize:14, color:rojo, marginBottom:12 }}>
                    🚨 {nRojos} CLASE{nRojos !== 1 ? 'S' : ''} SIN CUBRIR — {ausentesReales} ausente{ausentesReales !== 1 ? 's' : ''}
                  </div>
                );
              } else if (ausentesReales === 0) {
                return (
                  <div style={{ fontWeight:800, fontSize:14, color:verde, marginBottom:12 }}>
                    ✅ NO FALTA NADIE
                  </div>
                );
              } else if (cubiertasPorApoyo > 0) {
                return (
                  <div style={{ fontWeight:800, fontSize:14, color:'#78350f', marginBottom:12 }}>
                    ⚠️ TODAS CUBIERTAS ({cubiertasPorApoyo} con guardia de otro sector) — {ausentesReales} ausente{ausentesReales !== 1 ? 's' : ''}
                  </div>
                );
              } else {
                return (
                  <div style={{ fontWeight:800, fontSize:14, color:verde, marginBottom:12 }}>
                    ✅ TODAS LAS CLASES CUBIERTAS — {ausentesReales} ausente{ausentesReales !== 1 ? 's' : ''}
                  </div>
                );
              }
            })()}

            {estadoActiva.rojos.length > 0 && (
              <div style={{ border:'2px solid #fca5a5', backgroundColor:'#fef2f2', borderRadius:12, padding:12, marginBottom:14 }}>
                <div style={{ fontWeight:800, fontSize:13.5, color:rojo, marginBottom:4 }}>
                  🚨 Sin cubrir — no queda nadie de guardia libre
                </div>
                <div style={{ fontSize:12, color:'#7f1d1d', marginBottom:10 }}>
                  Hay que poner a alguien a mano. Si el grupo está fuera de actividad, no hace falta.
                </div>
                {estadoActiva.rojos.map(({ a, hh }, i) => (
                  <div key={i} style={{ backgroundColor:'white', border:'1px solid #fecaca', borderRadius:10, padding:'10px 12px', marginBottom:8 }}>
                    <div style={{ fontWeight:800, fontSize:14, color:'#1e293b' }}>{a.profesor}</div>
                    {hh.grupo && <div style={{ fontSize:12.5, color:'#475569', marginTop:3 }}>👥 {hh.grupo}</div>}
                    {hh.instrucciones && (
                      <div style={{ fontSize:12.5, color:'#78350f', backgroundColor:'#fffbeb', border:'1px solid #fde68a', borderRadius:8, padding:'6px 8px', marginTop:6 }}>
                        📝 <strong>Tarea:</strong> {hh.instrucciones}
                      </div>
                    )}
                    <div style={{ marginTop:8 }}>
                      <CrearGuardiaImprevista fecha={fecha} onCreada={recargarApoyos}
                        etiqueta="👤 Poner a alguien"
                        inicial={{ hora: horaActiva, grupo: hh.grupo || '', aula: hh.aula || '',
                          sectorDestino: (a.sector || '').toUpperCase(), profesorAusenteId: a.profesorId,
                          tarea: hh.instrucciones || '' }} />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {estadoActiva.grises.length > 0 && (
              <div style={{ border:'1px solid #e5e7eb', backgroundColor:'#f9fafb', borderRadius:12, padding:12, marginBottom:14 }}>
                <div style={{ fontWeight:800, fontSize:13, color:'#475569', marginBottom:6 }}>
                  Ausentes sin grupo que cubrir a esta hora
                </div>
                {estadoActiva.grises.map(({ a, hh, motivo }, i) => (
                  <div key={i} style={{ fontSize:12.5, color:'#475569', padding:'6px 0', borderTop: i ? '1px solid #e5e7eb' : 'none' }}>
                    <strong style={{ color:'#334155' }}>{a.profesor}</strong>
                    {hh?.grupo ? <span> · {hh.grupo}</span> : null}
                    <div style={{ fontSize:12, color:'#64748b' }}>{motivo}</div>
                  </div>
                ))}
              </div>
            )}

            {(() => {
              const gruposReales = {};
              apoyosVivos
                .filter(ap => ap.hora === horaActiva && !(ap.sector_apoyo || '').toUpperCase().includes('RECREO'))
                .forEach(ap => {
                  const s = (ap.sector_destino || 'SIN SECTOR').toUpperCase();
                  (gruposReales[s] = gruposReales[s] || []).push(ap);
                });
              return Object.entries(gruposReales);
            })().map(([sectorSup, filasSectorReales]) => {
              const asignaciones = filasSectorReales;

              const totalClases = asignaciones.length;
              const cubiertasPorGuardia = filasSectorReales.filter(ap => ap.tipo_apoyo === 'sector').length;
              const cubiertasPorApoyo = filasSectorReales.filter(ap => ap.tipo_apoyo === 'obligatorio').length;
              const sinCubrir = 0; // si no hay fila real, no hay clase en este grupo: no puede quedar "sin cubrir" aquí
              const ausentesSector = new Set(filasSectorReales.map(ap => ap.profesor_ausente_id || ap.id)).size;

              // El aviso de "pierde profesorado de guardia" es del mundo del
              // navegador antiguo y contradice la regla acordada (si a
              // alguien le tocaba guardia, no hay nada que cubrir). Se deja
              // desactivado en vez de borrar el bloque de abajo entero.
              const perdidaGuardia = false;
              
              // Colores: verde si todo cubierto por guardia, ámbar si hay apoyo o guardia perdida, rojo si falta alguna
              let bgCabecera, borderCabecera, colorTexto, colorSub;
              if (sinCubrir > 0) {
                // Hay clases sin cubrir → ROJO real
                bgCabecera = '#fef2f2';
                borderCabecera = '#fca5a5';
                colorTexto = rojo;
                colorSub = '#7f1d1d';
              } else if (cubiertasPorApoyo > 0 || perdidaGuardia) {
                // Cubiertas pero con apoyo, o guardia perdida → ÁMBAR
                bgCabecera = '#fffbeb';
                borderCabecera = '#fbbf24';
                colorTexto = '#78350f';
                colorSub = '#92400e';
              } else {
                // Todo cubierto por guardias del sector → VERDE
                bgCabecera = '#f0fdf4';
                borderCabecera = '#86efac';
                colorTexto = verde;
                colorSub = '#166534';
              }
              
              // Texto resumen
              let resumen;
              if (totalClases === 0) {
                // No debería darse: solo se crea un grupo cuando hay al
                // menos una fila real. Se deja como red de seguridad.
                resumen = `${ausentesSector} ausente${ausentesSector !== 1 ? 's' : ''}`;
              } else if (sinCubrir > 0) {
                resumen = `${sinCubrir} sin cubrir · ${cubiertasPorGuardia + cubiertasPorApoyo}/${totalClases} cubiertas`;
              } else if (cubiertasPorApoyo > 0) {
                resumen = `✓ Cubiertas ${totalClases}/${totalClases} (${cubiertasPorApoyo} con guardia de otro sector)`;
              } else {
                resumen = `✓ Cubiertas ${totalClases}/${totalClases}`;
              }
              
              return (
                <div key={sectorSup} style={{ marginBottom:16 }}>
                  <div style={{
                    backgroundColor: bgCabecera, border:'1.5px solid ' + borderCabecera, borderRadius:'10px 10px 0 0',
                    padding:'8px 14px', display:'flex', alignItems:'center', gap:8,
                  }}>
                    <span style={{ fontSize:16 }}>{emojiSector(sectorSup)}</span>
                    <span style={{ fontWeight:800, fontSize:13, color: colorTexto }}>{sectorSup}</span>
                    <span style={{ fontSize:11, color: colorSub, marginLeft:'auto' }}>
                      {resumen}
                    </span>
                  </div>

                  <div style={{ backgroundColor:'white', border:'1.5px solid ' + borderCabecera, borderTop:'none', borderRadius:'0 0 10px 10px', padding:12 }}>
                    {/* El aviso de "guardia perdida" se ha retirado: iba
                        contra la regla acordada (si a alguien le tocaba
                        guardia, no hay nada que cubrir). perdidaGuardia
                        está fijo a false más arriba. */}

                    {/* Cada bloque de sector existe porque tiene guardias: aquí había una
                        rama para «sector sin guardias» que nunca se ejecutaba y usaba una
                        variable (ausentes) borrada hace tiempo. Fuera. */}
                    {asignaciones.map((filaReal, idx) => {
                      // Cada elemento es ya la FILA REAL de apoyos_asignados.
                      // El resto del bloque, escrito para el formato antiguo
                      // del navegador, espera un objeto con .ausencia y .clase
                      // dentro; se construye aquí a partir de la fila para no
                      // reescribir toda la vista.
                      const fichaAusente = fichaPorId(filaReal.profesor_ausente_id);
                      const asig = {
                        tipoHora: 'clase',
                        ausencia: {
                          profesorId: filaReal.profesor_ausente_id,
                          profesor: fichaAusente
                            ? `${fichaAusente.apellidos}, ${fichaAusente.nombre}`
                            : (filaReal.profesor_nombre_pdf || '—'),
                          sector: filaReal.sector_destino || sectorSup,
                          tipo: 'ausencia',
                        },
                        clase: {
                          grupo: filaReal.grupo || '',
                          aula: filaReal.aula || null,
                          materia: filaReal.materia || null,
                          instrucciones: filaReal.tarea || null,
                          archivos: filaReal.tarea_archivos || [],
                        },
                      };

                      // El nombre se saca del IDENTIFICADOR de la fila, no del
                      // texto. Antes se resolvía por parecido
                      // (nombreLargo sobre profesor_nombre_pdf), y eso
                      // confundía a personas con apellidos parecidos: donde el
                      // motor había asignado a "Romero Pacheco, Ana Isabel", la
                      // pantalla pintaba a "Romero de Ávila, Carlos", y el mismo
                      // profesor aparecía cubriendo dos guardias a la vez.
                      // La fila ya trae el id: no hay nada que adivinar.
                      const fichaCubre = fichaPorId(filaReal?.profesor_id);
                      const cubre = filaReal ? {
                        nombre: fichaCubre
                          ? `${fichaCubre.apellidos}, ${fichaCubre.nombre}`
                          : nombreLargo(mapaProfesores, filaReal.profesor_nombre_pdf),
                        abrev: filaReal.profesor_nombre_pdf,
                        profesorId: filaReal.profesor_id,
                        sectorOriginal: fichaCubre?.departamento || filaReal.sector_apoyo,
                        tipo: filaReal.tipo_apoyo === 'sector' ? 'guardia_sector' : 'apoyo_obligatorio',
                        apoyosPrevios: filaReal.profesor_id ? (apoyosPorProfesor[filaReal.profesor_id] || 0) : 0,
                        // Para poder seguir ofreciendo el botón "Cambiar ▾" en el
                        // apoyo obligatorio: mismos candidatos que ya se calculan
                        // para las sugerencias de refuerzo, un poco más abajo.
                        // Las alternativas se ofrecen SIEMPRE, sea la guardia del
                        // mismo departamento o de otro. Antes solo se calculaban
                        // cuando venía de fuera, así que no había forma de
                        // cambiar a un compañero por otro del mismo
                        // departamento: Carlos por Federico, en TMV, era
                        // imposible desde la pantalla.
                        alternativas: profesoresLibresParaApoyo(new Set([normAbrev(filaReal.profesor_nombre_pdf)])),
                        apoyoId: filaReal.id,
                      } : null;

                      // Buscar apoyo registrado si es obligatorio
                      const apoyoReg = cubre?.tipo === 'apoyo_obligatorio'
                        ? apoyosVivos.find(ap =>
                            ap.hora === horaActiva &&
                            ap.grupo === (asig.clase.grupo || null) &&
                            ap.sector_destino === asig.ausencia.sector.toUpperCase()
                          )
                        : null;

                      // Sugerencias para "apoyo urgente" cuando el sector YA está cubierto
                      const sectorEstaCubierto = cubre?.tipo === 'guardia_sector';
                      const sugerenciasBackup = sectorEstaCubierto
                        ? profesoresLibresParaApoyo(new Set([normAbrev(cubre.abrev)]))
                        : [];

                      // Ya hay un apoyo urgente activado para esta clase específica?
                      const apoyoUrgenteExistente = apoyosVivos.find(ap =>
                        ap.hora === horaActiva &&
                        ap.grupo === (asig.clase.grupo || null) &&
                        ap.sector_destino === asig.ausencia.sector.toUpperCase() &&
                        ap.tipo_apoyo === 'urgente'
                      );

                      return (
                        <div key={idx} style={{
                          padding:'10px 12px', marginBottom:10,
                          backgroundColor:'#fafafa', borderRadius:8, border:'1px solid #e5e7eb',
                        }}>
                          {/* Profesor ausente */}
                          <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:8 }}>
                            <span style={{ fontSize:13, fontWeight:700 }}>{asig.ausencia.profesor}</span>
                            {asig.ausencia.tipo === 'dld' && (
                              <span style={{ fontSize:10, padding:'2px 6px', backgroundColor:'#dbeafe', color:'#1e40af', borderRadius:8, fontWeight:700 }}>DLD</span>
                            )}
                          </div>

                          {/* Clase huérfana */}
                          <div style={{ fontSize:12, color:'#555', marginBottom:6, display:'flex', gap:12, flexWrap:'wrap' }}>
                            {asig.clase.grupo && <span>👥 <strong>{asig.clase.grupo}</strong></span>}
                            {asig.clase.aula && <span>📍 {asig.clase.aula}</span>}
                            {asig.clase.materia && <span>📚 {asig.clase.materia}</span>}
                          </div>

                          {/* Tarea */}
                          {(asig.clase.instrucciones || asig.clase.archivos?.length > 0) && (
                            <div style={{
                              padding:'8px 10px', backgroundColor:'#fffbeb', borderRadius:6,
                              fontSize:12, color:'#78350f', marginBottom:8, border:'1px solid #fde68a',
                            }}>
                              📝 <strong>Tarea:</strong> {asig.clase.instrucciones || '(ver archivos)'}
                              {Array.isArray(asig.clase.archivos) && asig.clase.archivos.length > 0 && (
  <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
    {asig.clase.archivos.map((f, k) => (
      <a key={k} href={enlaceDocumento(f.url)} target="_blank" rel="noopener noreferrer"
        style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '5px 10px', borderRadius: 7, backgroundColor: '#1e40af', color: 'white', fontSize: 12, fontWeight: 700, textDecoration: 'none' }}>
        📎 {f.nombre || 'Archivo'}
      </a>
    ))}
  </div>
)}
                            </div>
                          )}

                          {/* CUBIERTO POR GUARDIA DEL SECTOR (VERDE) */}
                          {cubre?.tipo === 'guardia_sector' && (
                            <div style={{
                              padding:'8px 10px', borderRadius:6, backgroundColor:'#dcfce7',
                              border:'1px solid #86efac', display:'flex', alignItems:'center', gap:8, fontSize:12,
                              marginBottom: apoyoUrgenteExistente ? 6 : 0,
                            }}>
                              <span style={{ fontWeight:700, color:verde }}>✅ CUBRE:</span>
                              <span style={{ fontWeight:800 }}>
                                {cubre.nombre}
                                {cubre.sectorOriginal && (
                                  <span style={{ fontWeight:700, fontSize:11, color:'#166534', backgroundColor:'#bbf7d0', borderRadius:5, padding:'1px 6px', marginLeft:6 }}>
                                    {cubre.sectorOriginal}
                                  </span>
                                )}
                              </span>
                              <span style={{ fontSize:11, color:'#666', marginLeft:'auto' }}>guardia</span>
                              {cubre.apoyoId && (
                                <button
                                  onClick={() => setModalActivar({
                                    modo: 'cambiar',
                                    apoyoId: cubre.apoyoId,
                                    asig,
                                    sugeridos: cubre.alternativas,
                                    actual: cubre,
                                  })}
                                  style={{ padding:'4px 10px', borderRadius:6, border:'none',
                                    backgroundColor:'#f59e0b', color:'white', fontSize:11,
                                    fontWeight:700, cursor:'pointer' }}>
                                  Cambiar ▾
                                </button>
                              )}
                            </div>
                          )}

                          {/* APOYO URGENTE YA ACTIVADO — TAMBIÉN EN VERDE (como cover activo) */}
                          {apoyoUrgenteExistente && (() => {
                            const prof = profesoresList.find(p => p.id === apoyoUrgenteExistente.profesor_id);
                            const nombreAp = prof ? `${prof.apellidos}, ${prof.nombre}` : 'Profesor';
                            const confirmado = apoyoUrgenteExistente.estado === 'confirmado' || apoyoUrgenteExistente.estado === 'realizado';
                            return (
                              <div style={{
                                padding:'8px 10px', borderRadius:6,
                                backgroundColor: '#dcfce7',
                                border:'1.5px solid ' + verde,
                                display:'flex', alignItems:'center', gap:8, fontSize:12,
                              }}>
                                <span style={{ fontWeight:800, color:verde }}>
                                  {confirmado ? '✅' : '⏳'} APOYO ACTIVO:
                                </span>
                                <span style={{ fontWeight:800, color:verde }}>{nombreAp}</span>
                                <span style={{ fontSize:11, color:'#666', marginLeft:'auto' }}>
                                  {apoyoUrgenteExistente.sector_apoyo} · contado
                                </span>
                                <button
                                  onClick={() => desactivarApoyo(apoyoUrgenteExistente.id)}
                                        disabled={procesandoApoyo}
                                  style={{
                                    padding:'4px 8px', borderRadius:6, border:'none',
                                    backgroundColor:'#6b7280', color:'white', fontSize:10, fontWeight:700, cursor:'pointer',
                                  }}
                                  title="Desactivar y restar del contador"
                                >✕</button>
                              </div>
                            );
                          })()}

                          {/* GUARDIA ASIGNADA FUERA DE SU SECTOR (NARANJA) */}
                          {cubre?.tipo === 'apoyo_obligatorio' && (
                            <div style={{
                              padding:'8px 10px', borderRadius:6, backgroundColor:'#fef3c7',
                              border:'2px solid #f59e0b', display:'flex', alignItems:'center', gap:8, fontSize:12, flexWrap:'wrap',
                            }}>
                              <span style={{ fontWeight:800, color:'#78350f' }}>
                                {cubre.profesorId ? "🚨 GUARDIA ASIGNADA:" : "❓ SIN IDENTIFICAR:"}
                              </span>
                              <span style={{ fontWeight:800, color: cubre.profesorId ? "#78350f" : rojo }}>
                                {cubre.nombre}
                                {cubre.sectorOriginal && (
                                  <span style={{ fontWeight:700, fontSize:11, color:'#92400e', backgroundColor:'#fde68a', borderRadius:5, padding:'1px 6px', marginLeft:6 }}>
                                    {cubre.sectorOriginal}
                                  </span>
                                )}
                              </span>
                              <span style={{ fontSize:11, color:'#666', marginLeft:'auto' }}>
                                {cubre.apoyosPrevios} apoyos
                              </span>
                              {cubre.alternativas && cubre.alternativas.length > 0 && (
                                <button
                                  onClick={() => {
                                    // Buscar el apoyo registrado o el más reciente que coincida
                                    let apoyoParaCambiar = apoyoReg;
                                    if (!apoyoParaCambiar) {
                                      apoyoParaCambiar = apoyosVivos.find(ap =>
                                        ap.hora === horaActiva &&
                                        ap.grupo === (asig.clase.grupo || null) &&
                                        ap.sector_destino === asig.ausencia.sector.toUpperCase()
                                      );
                                    }
                                    if (!apoyoParaCambiar) {
                                      alert('El apoyo todavía se está registrando. Espera 2 segundos y vuelve a intentar.');
                                      return;
                                    }
                                    setModalActivar({
                                      modo: 'cambiar',
                                      apoyoId: apoyoParaCambiar.id,
                                      asig,
                                      sugeridos: cubre.alternativas,
                                      actual: cubre,
                                    });
                                  }}
                                  style={{
                                    padding:'4px 10px', borderRadius:6, border:'none',
                                    backgroundColor:'#f59e0b', color:'white', fontSize:11, fontWeight:700, cursor:'pointer',
                                  }}
                                >Cambiar ▾</button>
                              )}
                            </div>
                          )}

                          {/* SIN COBERTURA POSIBLE */}
                          {!cubre && (
                            <div style={{
                              padding:'8px 10px', backgroundColor:'#fef2f2', borderRadius:6,
                              fontSize:12, color:rojo, fontWeight:700,
                            }}>
                              ⚠️ NO HAY QUIEN CUBRA — sin profesores disponibles
                            </div>
                          )}

                          {/* PANEL DE SUGERENCIAS BACKUP (colapsable) */}
                          {sectorEstaCubierto && sugerenciasBackup.length > 0 && !apoyoUrgenteExistente && (
                            <details style={{ marginTop:10, backgroundColor:'#fffbeb', borderRadius:8, border:'1px dashed #fbbf24' }}>
                              <summary style={{
                                cursor:'pointer', padding:'8px 12px', fontSize:11, fontWeight:700,
                                color:'#78350f', display:'flex', alignItems:'center', gap:6,
                                userSelect:'none',
                              }}>
                                💡 Ver otros profesores libres a esta hora ({sugerenciasBackup.length})
                                <span style={{ fontSize:10, fontWeight:400, opacity:0.75, marginLeft:'auto' }}>
                                  rotación · pulsa para ver
                                </span>
                              </summary>
                              <div style={{ padding:'4px 12px 10px 12px' }}>
                                <div style={{ fontSize:10, color:'#92400e', marginBottom:8 }}>
                                  Si activas alguno subirá arriba en verde y contará en el contador.
                                </div>
                                <div style={{ display:'flex', flexDirection:'column', gap:5 }}>
                                  {sugerenciasBackup.slice(0, 6).map((p, i) => (
                                    <div key={i} style={{
                                      display:'flex', alignItems:'center', gap:8,
                                      padding:'6px 10px', borderRadius:6,
                                      backgroundColor: i === 0 ? '#fef3c7' : 'white',
                                      border: i === 0 ? '1.5px solid #f59e0b' : '1px solid #fde68a',
                                    }}>
                                      <span style={{ fontSize:12, fontWeight:800 }}>
                                        {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i+1}`}
                                      </span>
                                      <div style={{ flex:1 }}>
                                        <div style={{ fontSize:11, fontWeight:700, color:'#78350f' }}>{p.nombre}</div>
                                        <div style={{ fontSize:10, color:'#92400e' }}>{p.sectorOriginal} · {p.apoyosPrevios} apoyo{p.apoyosPrevios !== 1 ? 's' : ''}</div>
                                      </div>
                                      <button
                                        onClick={() => activarApoyoUrgente(asig, p)}
                                        disabled={procesandoApoyo}
                                        style={{
                                          padding:'4px 10px', borderRadius:6, border:'none',
                                          backgroundColor: i === 0 ? '#059669' : '#f59e0b',
                                          color:'white', fontSize:10, fontWeight:700, cursor:'pointer',
                                        }}
                                      >✅ Activar</button>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </details>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* PROFESORES DE GUARDIA ESTA HORA (colapsable, con nombres completos) */}
            <details style={{ marginTop:20, backgroundColor:'white', border:'1px solid #e5e7eb', borderRadius:10 }}>
              <summary style={{
                cursor:'pointer', padding:'12px 16px', fontSize:13, fontWeight:700, color:'#555',
                display:'flex', alignItems:'center', gap:8, userSelect:'none',
              }}>
                📊 Profesores de guardia esta hora — 🟢 libre · 🔴 ocupado · 🚫 no está
              </summary>
              <div style={{ padding:'0 16px 16px' }}>
                {/* El estado de cada uno lo da el SERVIDOR, que sabe quién
                    está cubriendo, quién está en clase y quién de baja.
                    Antes se comparaban nombres aquí: «Carlos Romero» en el
                    cuadrante frente a «Romero de Ávila Díaz de los
                    Bernardos, Carlos» en la asignación. No casaban, y quien
                    estaba cubriendo salía en verde como libre. */}
                {!libresHora ? (
                  <div style={{ fontSize:12.5, color:'#888', padding:'8px 0' }}>Cargando…</div>
                ) : Object.entries(libresHora.sectores || {}).map(([sector, gente]) => (
                  <div key={sector} style={{ padding:'10px 0', borderTop:'1px solid #f3f4f6' }}>
                    <div style={{ fontSize:12.5, fontWeight:800, color:azul, marginBottom:7 }}>
                      {emojiSector(sector)} {sector}
                    </div>
                    <div style={{ display:'flex', flexWrap:'wrap', gap:6 }}>
                      {gente.map((p, i) => {
                        const est = SEMAFORO[p.estado] || SEMAFORO.libre;
                        return (
                          <span key={(p.profesorId || p.nombre) + i} title={est.texto}
                            style={{ padding:'4px 10px', borderRadius:20, fontSize:11.5, fontWeight:700,
                              backgroundColor: est.fondo, color: est.tinta,
                              border:'1.5px solid ' + est.borde,
                              textDecoration: est.tachado ? 'line-through' : 'none' }}>
                            {est.icono} {p.nombre}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </details>
          </>
        )}
      </div>

      {/* MODAL CAMBIAR PROFESOR */}
      {modalActivar && modalActivar.modo === 'cambiar' && (
        <div style={{ position:'fixed', inset:0, backgroundColor:'rgba(0,0,0,0.55)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center', padding:16 }}
          onClick={() => setModalActivar(null)}>
          <div style={{ backgroundColor:'white', borderRadius:16, padding:24, maxWidth:500, width:'100%', maxHeight:'80vh', overflowY:'auto' }}
            onClick={e => e.stopPropagation()}>
            <div style={{ fontWeight:800, fontSize:16, color:azul, marginBottom:6 }}>Cambiar profesor</div>
            <div style={{ fontSize:12, color:'#666', marginBottom:14 }}>
              Grupo <strong>{modalActivar.asig.clase.grupo}</strong> · Actual: <strong>{modalActivar.actual.nombre}</strong>
            </div>
            <div style={{ fontSize:11.5, color:'#666', marginBottom:10 }}>
              Todos los que están de guardia a esta hora. Los libres, primero.
            </div>

            {/* Todos los de guardia de esa hora, agrupados por
                departamento y con el mismo semáforo que la lista de abajo.
                Se puede elegir a cualquiera: quien decide es jefatura.
                Los ocupados no se esconden, se avisa. */}
            {(() => {
              const orden = { libre:0, sin_identificar:1, ocupado:2, en_clase:3, ausente:4, de_baja:5 };
              const porSector = {};
              (modalActivar.sugeridos || [])
                .filter(p => p.nombre !== modalActivar.actual?.nombre)
                .forEach(p => { (porSector[p.sectorOriginal] = porSector[p.sectorOriginal] || []).push(p); });

              const sectoresOrd = Object.keys(porSector).sort((a, b) => {
                const libresA = porSector[a].filter(p => p.estado === 'libre').length;
                const libresB = porSector[b].filter(p => p.estado === 'libre').length;
                return libresB - libresA || a.localeCompare(b, 'es');
              });

              if (sectoresOrd.length === 0) {
                return <div style={{ fontSize:13, color:'#888', padding:'10px 0' }}>No hay nadie más de guardia a esta hora.</div>;
              }

              return sectoresOrd.map(sector => (
                <div key={sector} style={{ marginBottom:12 }}>
                  <div style={{ fontSize:11.5, fontWeight:800, color:azul, margin:'4px 0 6px' }}>
                    {emojiSector(sector)} {sector}
                  </div>
                  <div style={{ display:'flex', flexDirection:'column', gap:5 }}>
                    {[...porSector[sector]]
                      .sort((a, b) => (orden[a.estado] ?? 9) - (orden[b.estado] ?? 9))
                      .map((p, i) => {
                        const est = SEMAFORO[p.estado] || SEMAFORO.libre;
                        const sePuede = !!p.profesorId && p.estado !== 'de_baja' && p.estado !== 'ausente';
                        return (
                          <button key={(p.profesorId || p.nombre) + i}
                            disabled={!sePuede}
                            onClick={() => {
                              if (p.estado !== 'libre' && !confirm(
                                `${p.nombre}: ${est.texto.toLowerCase()}.\n\n¿Asignarle esta guardia de todas formas?`
                              )) return;
                              cambiarProfesor(modalActivar.apoyoId, p);
                            }}
                            style={{
                              display:'flex', alignItems:'center', gap:10, padding:'9px 12px',
                              borderRadius:9, textAlign:'left', cursor: sePuede ? 'pointer' : 'not-allowed',
                              backgroundColor: est.fondo, border:'1.5px solid ' + est.borde,
                              opacity: sePuede ? 1 : 0.55,
                            }}>
                            <span style={{ fontSize:15 }}>{est.icono}</span>
                            <div style={{ flex:1 }}>
                              <div style={{ fontWeight:700, fontSize:13, color:est.tinta,
                                textDecoration: est.tachado ? 'line-through' : 'none' }}>
                                {p.nombre}
                              </div>
                              <div style={{ fontSize:11, color:'#6b7280' }}>{est.texto}</div>
                            </div>
                          </button>
                        );
                      })}
                  </div>
                </div>
              ));
            })()}
            <div style={{ marginTop:14, paddingTop:14, borderTop:'1px dashed #e5e7eb' }}>
              <div style={{ fontSize:12, color:'#78350f', marginBottom:8, lineHeight:1.5 }}>
                ¿No hay que cubrir esta hora? (el grupo está en una salida, visita…). Anúlala y el profesor de guardia queda libre.
              </div>
              <button onClick={() => anularGuardia(modalActivar.apoyoId)}
                style={{ padding:'9px 16px', width:'100%', borderRadius:8, border:'2px solid #dc2626', backgroundColor:'#fef2f2', color:'#b91c1c', cursor:'pointer', fontSize:13, fontWeight:700 }}>
                🚫 No hace falta cubrir esta guardia
              </button>
            </div>
            <button onClick={() => setModalActivar(null)} style={{ marginTop:10, padding:'8px 16px', width:'100%', borderRadius:8, border:'1px solid #ddd', backgroundColor:'white', color:'#666', cursor:'pointer', fontSize:13 }}>Cancelar</button>
          </div>
        </div>
      )}
    </div>
  );
}

'use client';
export const dynamic = 'force-dynamic';

import { useState, useEffect, useRef } from 'react';
import { HORAS_EXTRA } from '@/lib/horasExtra';
import { adjuntosDe, enlaceDocumento, MAX_ADJUNTOS } from '@/lib/adjuntos';
import { hoyLocal, sumarDias } from '@/lib/fechas';
import { consulta } from '@/lib/consulta';
import { cursoPorFecha, getConfigCurso, esDiaLectivo } from '@/lib/curso';
import { MOTIVOS_AUSENCIA, etiquetaMotivo, tipoDeMotivo, avisoDeMotivo, camposExtraDe, exigeLicencia, AVISO_VARIOS_DIAS } from '@/lib/motivosAusencia';
import { problemaFechas } from '@/lib/validarFechas';
const verde = '#1e6b2e';
const verdeClaro = '#f0fdf4';
const azul = '#1e3a5f';
const rojo = '#991b1b';

// Al editar, `motivo` viene con la etiqueta del motivo delante.
// Esto devuelve solo las observaciones que escribio el profesor.
function observacionesDe(motivoGuardado, subtipoGuardado) {
  const txt = (motivoGuardado || '').trim();
  const etq = etiquetaMotivo(subtipoGuardado);
  if (etq && txt.startsWith(etq)) return txt.slice(etq.length).replace(/^\s*—\s*/, '');
  return txt;
}

const HORAS = [
  { id: '1', label: '1ª hora' },
  { id: '2', label: '2ª hora' },
  { id: '3', label: '3ª hora' },
  { id: 'recreo', label: 'Recreo', soloGuardia: true },
  { id: '4', label: '4ª hora' },
  { id: '5', label: '5ª hora' },
  { id: '6', label: '6ª hora' },
];

// 7ª y tarde (grupos de tarde de TLO, reuniones de 14:30): solo aparecen
// si el profesor tiene algo a esas horas. Se registran, pero no generan
// guardia. Su nombre empieza por letra a propósito (ver lib/horasExtra).
const TODAS_HORAS = [...HORAS, ...HORAS_EXTRA.map(x => ({ id: x.id, label: x.label, extra: true }))];

const ETAPAS = {
  'ESO':    ['ESO-1AM','ESO-1AZ','ESO-1NA','ESO-1VE','ESO-2AM','ESO-2AZ','ESO-2VE','ESO-3AM','ESO-3AZ','ESO-3DIV','ESO-3NA','ESO-3VE','ESO-4AM','ESO-4AZ','ESO-4VE'],
  'BTO':    ['BTO-1CT','BTO-1HCS','BTO-2A','BTO-2B'],
  'GB':     ['GB-1CR','GB-1EE','GB-1MV','GB-1SC','GB-2CR','GB-2EE','GB-2MV','GB-2SC'],
  'GM':     ['GM-1ACC','GM-1AOV','GM-1CAR','GM-1COC','GM-1EVA.A','GM-1EVA.B','GM-1GAD','GM-1IEA','GM-1ITE','GM-1SMR.A','GM-1SMR.B','GM-2ACC','GM-2AOV','GM-2CAR','GM-2COC','GM-2EVA','GM-2GAD','GM-2IEA','GM-2ITE','GM-2SMR.A','GM-2SMR.B'],
  'GS':     ['GS-1AAD','GS-1AFI','GS-1ASIR','GS-1AUT','GS-1DAM','GS-1DAW','GS-1DDC','GS-1GVEC','GS-1SEA','GS-1STI','GS-1TLO','GS-1VIT','GS-2AFI','GS-2ASIR','GS-2AUT','GS-2DAM','GS-2DAW','GS-2DDC','GS-2GVEC','GS-2SEA','GS-2STI','GS-2TLO','GS-2VITI'],
  'CA':     ['CA-CFGS-A','CA-CFGS-B','CA-CFGS-C'],
  'FPPE':   ['FPPE-1JAR','FPPE-2JAR'],
  'GUARDIA':['Cuadrante general','Familias profesionales','Guardia de recreo','Otras situaciones'],
};

const ESTADOS = {
  pendiente:      { label: 'Pendiente',       bg: '#fef3c7', color: '#92400e', emoji: '⏳' },
  justificada:    { label: 'Justificada',      bg: '#d1fae5', color: '#065f46', emoji: '✅' },
  sin_justificar: { label: 'Sin justificar',   bg: '#fee2e2', color: '#991b1b', emoji: '❌' },
};

/**
 * Varios archivos por tarea: los ya guardados (previos: [{url, nombre}])
 * y los nuevos elegidos ahora (nuevos: File[]). Se pueden quitar antes de
 * enviar. Máximo MAX_ADJUNTOS.
 */
function AdjuntosTarea({ previos = [], nuevos = [], onCambio, fondo = 'white' }) {
  const total = previos.length + nuevos.length;
  const anadir = lista => {
    const juntos = [...nuevos];
    Array.from(lista || []).forEach(f => { if (!juntos.some(x => x.name === f.name && x.size === f.size)) juntos.push(f); });
    onCambio({ previos, nuevos: juntos.slice(0, Math.max(0, MAX_ADJUNTOS - previos.length)) });
  };
  const fila = (texto, quitar, enlace) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', backgroundColor: '#d1fae5', borderRadius: 7, marginBottom: 4 }}>
      <span>📎</span>
      {enlace
        ? <a href={enlace} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: '#1e6b2e', fontWeight: 600, flex: 1, wordBreak: 'break-all' }}>{texto}</a>
        : <span style={{ fontSize: 12, color: '#1e6b2e', fontWeight: 600, flex: 1, wordBreak: 'break-all' }}>{texto}</span>}
      <button type="button" onClick={quitar} title="Quitar" style={{ background: 'none', border: 'none', color: '#64748b', fontSize: 14, cursor: 'pointer' }}>✕</button>
    </div>
  );
  return (
    <div>
      {previos.map((a, i) => fila(a.nombre || 'Archivo', () => onCambio({ previos: previos.filter((_, n) => n !== i), nuevos }), enlaceDocumento(a.url)))}
      {nuevos.map((f, i) => fila(f.name, () => onCambio({ previos, nuevos: nuevos.filter((_, n) => n !== i) })))}
      {total < MAX_ADJUNTOS && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 7, border: '2px dashed #fbbf24', backgroundColor: fondo, color: '#92400e', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
          <span style={{ fontSize: 18 }}>📎</span>
          <span>{total ? 'Añadir otro archivo' : 'Adjuntar archivos (examen, ficha, PDF...)'} <span style={{ fontWeight: 400, color: '#a16207' }}>· hasta {MAX_ADJUNTOS}</span></span>
          <input type="file" multiple accept=".pdf,.doc,.docx,.odt,.jpg,.jpeg,.png,.webp,.heic,.xls,.xlsx,.ods,.txt"
            onChange={e => { anadir(e.target.files); e.target.value = ''; }} style={{ display: 'none' }} />
        </label>
      )}
    </div>
  );
}

export default function Ausencias() {
  const [profesorId, setProfesorId] = useState('');
  const [profesorNombre, setProfesorNombre] = useState('');
  const [departamento, setDepartamento] = useState('');
  const [, setNombrePdf] = useState(''); // nombre en horarios_profesores
  const [esDirectivo, setEsDirectivo] = useState(false); // 🔑 aviso de acceso a panel completo
  const [vista, setVista] = useState('formulario');
  const [historial, setHistorial] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [mensaje, setMensaje] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [cargandoHorario, setCargandoHorario] = useState(false);
  const [modoManual, setModoManual] = useState(false);
  // Día completo (por defecto) o solo algunas horas. Solo aplica a
  // ausencias de un día: las de varios días siempre van completas.
  const [diaCompleto, setDiaCompleto] = useState(true);
  const [editandoId, setEditandoId] = useState(null);
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [motivo, setMotivo] = useState('');
  const [, setTipo] = useState('');
  const [subtipo, setSubtipo] = useState('');
  const [datosExtra, setDatosExtra] = useState({});
  // Baja abierta (Licencia por enfermedad, hasta el alta) que se está
  // editando: la fecha de fin que se ve es solo para dejar las tareas.
  const [bajaAbierta, setBajaAbierta] = useState(false);
  // #254: motivo de salud de un día puesto en varios días.
  const pideLicencia = exigeLicencia(subtipo, fechaInicio, fechaFin);
  const avisadoLicencia = useRef(false);
  useEffect(() => {
    if (pideLicencia && !avisadoLicencia.current) {
      avisadoLicencia.current = true;
      alert(`⚠️ ${AVISO_VARIOS_DIAS}`);
    }
    if (!pideLicencia) avisadoLicencia.current = false;
  }, [pideLicencia]);

  // Una Licencia por enfermedad es siempre de días completos (baja hasta
  // el alta): no tiene sentido «algunas horas».
  useEffect(() => {
    if (subtipo === 'lic_enfermedad' && !diaCompleto) {
      setDiaCompleto(true);
      setHorario(h => Object.fromEntries(Object.entries(h).map(([k, v]) => [k, { ...v, incluida: true }])));
    }
  }, [subtipo]);

  function pasarALicencia() {
    setSubtipo('lic_enfermedad');
    setTipo(tipoDeMotivo('lic_enfermedad'));
    setDatosExtra({ fecha_inicio_baja: fechaInicio });
    setFormacionId(''); setComisionId('');
  }
  // Formación: solo con solicitud autorizada en el módulo de Formación
  const [formacionesAut, setFormacionesAut] = useState([]);
  const [formacionId, setFormacionId] = useState('');
  // Comisión de servicio autorizada (?comision=<id>): se enlaza al guardar
  const [comisionId, setComisionId] = useState('');
  const [horarioPendiente, setHorarioPendiente] = useState(null); // {inicio, fin}
  // Configuración del curso, para saber si el día elegido tiene clases
  const [configCurso, setConfigCurso] = useState(null);
  const [horario, setHorario] = useState({});
  const [horaEditando, setHoraEditando] = useState(null);
  const [etapaSeleccionada, setEtapaSeleccionada] = useState('');
  const [ausenciaJustificando, setAusenciaJustificando] = useState(null);
  // Modificar una ausencia que YA está justificada: los documentos que
  // ya tenía (puede quitarlos) más los nuevos que añada.
  const [modoEdicionJust, setModoEdicionJust] = useState(false);
  const [justDocsExistentes, setJustDocsExistentes] = useState([]);
  const turnoHorario = useRef(0);   // última petición de horario
  const horasGuardadas = useRef(new Set());   // horas que ya tenía la ausencia que se edita
  const [gruposUnicos, setGruposUnicos] = useState([]); // para ausencias largas (3+ días)
  const [tareasBloque, setTareasBloque] = useState({}); // {grupo_materia: {instrucciones, archivo, archivoNombre}}
  const [justTexto, setJustTexto] = useState('');
  const [justArchivos, setJustArchivos] = useState([]);   // varios, no uno
  const [justError, setJustError] = useState('');
  const [justProgreso, setJustProgreso] = useState('');
  const [enviandoJust, setEnviandoJust] = useState(false);


  // buscarNombrePdf ya no existe: el servidor lo resuelve dentro de
  // /api/ausencias?horario_dia=1. Si hace falta el nombre por separado,
  // viene en la respuesta.

  function calcularDiasAusencia(inicio, fin) {
    if (!inicio || !fin) return 0;
    const d1 = new Date(inicio + 'T12:00:00');
    const d2 = new Date(fin + 'T12:00:00');
    return Math.round((d2 - d1) / (1000 * 60 * 60 * 24)) + 1;
  }

  // cargarGruposUnicos fusionado en cargarHorarioDelDia

  useEffect(() => { getConfigCurso().then(setConfigCurso).catch(() => {}); }, []);

  // Se puede llegar aquí desde otro sitio con el día ya puesto, por
  // ejemplo desde el recordatorio de una actividad aprobada.
  useEffect(() => {
    try {
      const f = new URLSearchParams(window.location.search).get('fecha');
      if (f && /^\d{4}-\d{2}-\d{2}$/.test(f)) {
        setFechaInicio(f);
        setFechaFin(f);
        setVista('formulario');
      }
    } catch (e) { /* si no se puede leer, se empieza en blanco */ }
  }, []);

  // Formaciones autorizadas de este profesor. Si se llega con
  // ?formacion=<id> (desde el correo o las tareas pendientes), se deja
  // el formulario ya rellenado con esa formación.
  useEffect(() => {
    let vivo = true;
    fetch('/api/formacion?vista=mias').then(r => r.ok ? r.json() : { solicitudes: [] }).then(d => {
      if (!vivo) return;
      const aut = (d.solicitudes || []).filter(x => x.estado === 'autorizada')
        .sort((x, y) => x.fecha_inicio.localeCompare(y.fecha_inicio));
      setFormacionesAut(aut);
      const pedida = new URLSearchParams(window.location.search).get('formacion');
      const f = pedida && aut.find(x => x.id === pedida);
      if (f) {
        setSubtipo('permiso_formacion');
        setTipo(tipoDeMotivo('permiso_formacion'));
        elegirFormacion(f);
        setVista('formulario');
      }
    }).catch(() => {});
    return () => { vivo = false; };
  }, []);

  // Comisión de servicio autorizada: si se llega con ?comision=<id>
  // (desde el correo, las tareas pendientes o el módulo), el formulario
  // sale con el motivo «Actividad complementaria o extraescolar», las
  // fechas y el horario de esos días.
  useEffect(() => {
    const pedida = new URLSearchParams(window.location.search).get('comision');
    if (!pedida) return;
    let vivo = true;
    fetch('/api/comisiones?vista=mias').then(r => r.ok ? r.json() : { solicitudes: [] }).then(d => {
      if (!vivo) return;
      const c = (d.solicitudes || []).find(x => x.id === pedida && x.estado === 'autorizada');
      if (!c) return;
      const fin = c.fecha_fin || c.fecha_inicio;
      setComisionId(c.id);
      setSubtipo('act_complementarias');
      setTipo(tipoDeMotivo('act_complementarias'));
      setDatosExtra({});
      setFechaInicio(c.fecha_inicio);
      setFechaFin(fin);
      setModoManual(false);
      setHorario({});
      setGruposUnicos([]);
      setMotivo(`Comisión de servicio: ${c.motivo}${c.destino ? ' (' + c.destino + ')' : ''}`);
      setHorarioPendiente({ inicio: c.fecha_inicio, fin });
      setVista('formulario');
    }).catch(() => {});
    return () => { vivo = false; };
  }, []);

  // El horario se carga cuando ya se sabe quién es (profesorId)
  useEffect(() => {
    if (!horarioPendiente || !profesorId) return;
    cargarHorarioDelDia(horarioPendiente.inicio, horarioPendiente.inicio, horarioPendiente.fin);
    setHorarioPendiente(null);
  }, [horarioPendiente, profesorId]);

  function elegirFormacion(f) {
    setFormacionId(f.id);
    const fin = f.fecha_fin || f.fecha_inicio;
    setFechaInicio(f.fecha_inicio);
    setFechaFin(fin);
    setModoManual(false);
    setHorario({});
    setGruposUnicos([]);
    const hi = f.hora_inicio ? String(f.hora_inicio).slice(0, 5) : '';
    const hf = f.hora_fin ? String(f.hora_fin).slice(0, 5) : '';
    let horas = '';
    if (hi && hf) {
      const min = (Number(hf.slice(0, 2)) * 60 + Number(hf.slice(3))) - (Number(hi.slice(0, 2)) * 60 + Number(hi.slice(3)));
      const nDias = Math.round((new Date(fin + 'T12:00:00') - new Date(f.fecha_inicio + 'T12:00:00')) / 86400000) + 1;
      if (min > 0) horas = String(Math.round(min / 60 * nDias * 10) / 10);
    }
    setDatosExtra({
      curso: f.titulo || '',
      lugar: f.lugar || (f.modalidad === 'online' ? 'Online' : ''),
      entidad: f.entidad || '',
      horario: hi ? `de ${hi}${hf ? ' a ' + hf : ''}` : '',
      horas,
    });
    setHorarioPendiente({ inicio: f.fecha_inicio, fin });
  }

  const esMotivoFormacion = ['permiso_formacion', 'act_formacion'].includes(subtipo);
  const formacionBloqueada = esMotivoFormacion && !esDirectivo && !editandoId;

  // ¿Hay clases el día elegido? Fuera del periodo lectivo o en vacaciones
  // no las hay, pero la ausencia se registra igual: el profesorado tiene
  // jornada (claustros, evaluaciones, preparación) aunque no haya alumnado.
  const diaLectivo = esDiaLectivo(fechaInicio, configCurso);

  /**
   * Carga lo necesario para poner tareas.
   *
   * Las fechas se pasan como parámetro a propósito: esta función se
   * llama justo después de un setState, y en ese momento fechaInicio y
   * fechaFin todavía valen lo de antes. Leerlas del estado elegiría el
   * modo con la fecha vieja.
   */
  // Al escribir la fecha con el teclado salen varias peticiones seguidas
  // («2» → día 2, «21» → día 21). Si la primera contestaba la última, se
  // quedaba en pantalla el horario de otro día. Solo vale la más reciente.
  async function cargarHorarioDelDia(fecha, inicio, fin) {
    const turno = ++turnoHorario.current;
    if (!fecha || !profesorId) return;
    const desde = inicio || fecha;
    const hasta = fin || inicio || fecha;

    setCargandoHorario(true);
    try {
      const r = await fetch(`/api/ausencias?horario_dia=1&fecha=${fecha}`);
      const d = await r.json();
      if (turno !== turnoHorario.current) return;

      if (d.nombrePdf) setNombrePdf(d.nombrePdf);

      // El modo lo decide la duración, no lo que devuelva el servidor.
      // La API manda siempre las dos cosas; aquí se usa la que toca.
      // Con un solo día se dejan tareas hora por hora; con dos o más,
      // por grupo y materia, porque cada día tiene horas distintas.
      const porBloques = calcularDiasAusencia(desde, hasta) >= 2;

      if (porBloques && d.gruposUnicos?.length > 0) {
        setGruposUnicos(d.gruposUnicos);
        const bloque = {};
        d.gruposUnicos.forEach(u => { bloque[`${u.grupo}|${u.materia}`] = { instrucciones: '', archivo: null, archivoNombre: '' }; });
        setTareasBloque(bloque);
        setHorario({});
        setCargandoHorario(false);
        return;
      }

      setGruposUnicos([]);
      setTareasBloque({});

      // Horario del día concreto (modo de un solo día)
      if (d.horas?.length > 0) {
        const nuevoHorario = {};
        d.horas.forEach(h => {
          const horaIdNorm = h.hora_id.replace(/a$/, '').replace(/ª$/, '');
          nuevoHorario[horaIdNorm] = {
            tipo: h.tipo,
            grupo: h.grupo || '',
            materia: h.materia || '',
            instrucciones: '',
            archivo: null,
            archivoNombre: '',
            archivoUrl: null,
            precargado: true,
            // Con "día completo" todas cuentan. Con "algunas horas" no se
            // marca ninguna: el profesor elige cuáles.
            incluida: diaCompleto,
          };
        });
        setHorario(nuevoHorario);
      }
    } catch { /* fallo de red: se deja en modo manual */ }
    if (turno === turnoHorario.current) setCargandoHorario(false);
  }

  useEffect(() => {
    const id = sessionStorage.getItem('profesor_id');
    if (!id) { window.location.href = '/login'; return; }
    const rolGestion = sessionStorage.getItem('profesor_rol_gestion') || '';
    setEsDirectivo(['secretario', 'director', 'jefe_estudios'].includes(rolGestion));
    setProfesorId(id);
    setProfesorNombre(sessionStorage.getItem('profesor_nombre') || '');
    consulta('profesores').select('departamento').eq('id', id).then(({ data }) => {
      if (data?.[0]) setDepartamento(data[0].departamento || '');
    });
    cargarHistorial(id);
  }, []);

  async function cargarHistorial(id) {
    setCargando(true);
    // Se piden al servidor: el texto de la justificación puede contener
    // datos médicos y ya no está disponible directamente para el navegador.
    const resp = await fetch('/api/ausencias?mias=1');
    const cuerpo = await resp.json();
    const data = cuerpo.ausencias || [];
    setHistorial(data || []);
    setCargando(false);
  }

  // Cursos de formacion que este profesor ya registro antes, para no
  // tener que reescribir los datos en cada dia suelto del mismo curso.
  function cursosPrevios() {
    const cursoAcad = cursoPorFecha(new Date());
    const vistos = new Map();
    (historial || []).forEach(a => {
      if (a.subtipo !== 'permiso_formacion') return;
      const d = a.datos_extra;
      if (!d || !d.curso) return;
      // Solo el curso academico en marcha
      if (a.fecha_inicio && cursoPorFecha(new Date(a.fecha_inicio + 'T12:00:00')) !== cursoAcad) return;
      const ya = vistos.get(d.curso);
      if (ya) { ya.dias += 1; }
      else { vistos.set(d.curso, { datos: d, dias: 1, horas: parseFloat(d.horas) || 0 }); }
    });
    return Array.from(vistos.values());
  }

  // Horas de formacion acumuladas este curso academico (cada curso cuenta una vez)
  function horasFormacionCurso() {
    return cursosPrevios().reduce((t, c) => t + c.horas, 0);
  }

  function mostrarMensaje(texto, tipo) {
    setMensaje({ texto, tipo });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => setMensaje(null), tipo === 'error' ? 10000 : 5000);
  }

  // ===== HORARIO =====
  function setHoraTipo(horaId, tipo) {
    setHorario(h => ({ ...h, [horaId]: { tipo, grupo: '', instrucciones: '', archivo: null, archivoNombre: '', archivoUrl: null } }));
    setHoraEditando(horaId);
    setEtapaSeleccionada(tipo === 'guardia' ? 'GUARDIA' : '');
  }

  function limpiarHora(horaId) {
    setHorario(h => { const n = { ...h }; delete n[horaId]; return n; });
    if (horaEditando === horaId) setHoraEditando(null);
  }

  function setGrupo(horaId, grupo) {
    setHorario(h => ({ ...h, [horaId]: { ...h[horaId], grupo } }));
    setHoraEditando(null);
    setEtapaSeleccionada('');
  }

  function setInstrucciones(horaId, instrucciones) {
    setHorario(h => ({ ...h, [horaId]: { ...h[horaId], instrucciones } }));
  }


  // ===== SUBIR ARCHIVO =====
  /**
   * Sube un archivo y AVISA SI FALLA.
   *
   * Antes devolvía null en silencio ante cualquier problema, y quien
   * llamaba seguía adelante: la ausencia quedaba marcada como justificada
   * con el documento vacío y al profesor le salía el mensaje verde de
   * "justificada correctamente". Ante la Delegación eso es una falta sin
   * justificante con el sello puesto.
   */
  async function subirArchivo(archivo, carpeta) {
    const form = new FormData();
    form.append('archivo', archivo);
    form.append('carpeta', carpeta);
    form.append('bucket', 'ausencias-docs');

    let r;
    try {
      r = await fetch('/api/documento', { method: 'POST', body: form });
    } catch {
      throw new Error('No hay conexión. Inténtalo otra vez cuando tengas cobertura.');
    }

    if (r.status === 413) {
      throw new Error(`«${archivo.name}» es demasiado grande para enviarlo. Hazle una foto con menos calidad o mándalo en PDF.`);
    }
    let d = {};
    try { d = await r.json(); } catch {}
    if (!r.ok || !d.url) {
      throw new Error(d.error || `No se ha podido subir «${archivo.name}».`);
    }
    return d.url;
  }

  /**
   * Las fotos de móvil pesan cinco o seis megas y no llegan a pasar: el
   * servidor corta las peticiones muy por debajo de eso. Aquí se reducen
   * antes de enviarlas, que para leer un parte médico sobra de largo.
   * Si algo falla, se manda el original y que el servidor decida.
   */
  async function encogerSiEsFoto(archivo) {
    if (!archivo.type?.startsWith('image/')) return archivo;
    if (archivo.size < 800 * 1024) return archivo;
    try {
      const bitmap = await createImageBitmap(archivo);
      const LADO = 1800;
      const escala = Math.min(1, LADO / Math.max(bitmap.width, bitmap.height));
      const lienzo = document.createElement('canvas');
      lienzo.width = Math.round(bitmap.width * escala);
      lienzo.height = Math.round(bitmap.height * escala);
      lienzo.getContext('2d').drawImage(bitmap, 0, 0, lienzo.width, lienzo.height);
      const blob = await new Promise(res => lienzo.toBlob(res, 'image/jpeg', 0.82));
      if (!blob || blob.size >= archivo.size) return archivo;
      const base = archivo.name.replace(/\.[^.]+$/, '');
      return new File([blob], `${base}.jpg`, { type: 'image/jpeg' });
    } catch {
      return archivo;
    }
  }

  // Sube los archivos nuevos de una tarea y devuelve la lista completa
  // (los que ya estaban guardados + los nuevos).
  async function subirAdjuntos(t) {
    const previos = Array.isArray(t?.adjPrevios) ? t.adjPrevios : [];
    const nuevos = Array.isArray(t?.adjNuevos) ? t.adjNuevos : [];
    const subidos = await Promise.all(nuevos.map(async f => ({
      url: await subirArchivo(await encogerSiEsFoto(f), 'tareas'),
      nombre: f.name,
    })));
    return [...previos, ...subidos];
  }
  const numAdjuntos = t => (t?.adjPrevios?.length || 0) + (t?.adjNuevos?.length || 0);

  // ===== ENVIAR AUSENCIA =====
  async function enviar() {
    if (!fechaInicio) { mostrarMensaje('Indica la fecha de inicio.', 'error'); return; }
    if (!fechaFin) { mostrarMensaje('Indica la fecha de fin.', 'error'); return; }
    const malFechas = problemaFechas(fechaInicio, fechaFin);
    if (malFechas) { mostrarMensaje(`No se puede crear esta ausencia. ${malFechas}`, 'error'); return; }
    if (!subtipo) { mostrarMensaje('Selecciona el motivo de la ausencia.', 'error'); return; }
    if (exigeLicencia(subtipo, fechaInicio, fechaFin)) { mostrarMensaje(AVISO_VARIOS_DIAS, 'error'); return; }
    if (subtipo === 'otros' && !motivo.trim()) { mostrarMensaje('Especifica el motivo en el campo de observaciones.', 'error'); return; }
    if (formacionBloqueada && !formacionId) {
      mostrarMensaje('Para una ausencia por formación, elige la formación autorizada. Si aún no la tienes, pídela en el módulo de Formación.', 'error');
      return;
    }
    const bloqueExtra = camposExtraDe(subtipo);
    if (bloqueExtra) {
      const falta = bloqueExtra.campos.find(c => c.requerido && !(datosExtra[c.id] || '').trim());
      if (falta) { mostrarMensaje(`Falta rellenar: ${falta.label}.`, 'error'); return; }
    }

    const diasAusencia = calcularDiasAusencia(fechaInicio, fechaFin);
    const esAusenciaLarga = diasAusencia >= 2;

    // Aviso (no bloqueante) si faltan tareas: la ausencia puede ser imprevista
    let labelsSinTarea = '';
    if (esAusenciaLarga) {
      const sinTarea = gruposUnicos.filter(u => {
        const key = `${u.grupo}|${u.materia}`;
        const t = tareasBloque[key];
        return !t?.instrucciones?.trim() && !numAdjuntos(t);
      });
      if (sinTarea.length > 0) {
        labelsSinTarea = sinTarea.map(u => `${u.grupo}${u.materia ? ` (${u.materia})` : ''}`).join(', ');
      }
    } else {
      const horasIncluidas = Object.entries(horario).filter(([_, v]) => diaCompleto || v.incluida);
      const horasClase = horasIncluidas.filter(([_, v]) => v.tipo === 'clase');
      const sinTarea = horasClase.filter(([_, v]) => !v.instrucciones?.trim() && !numAdjuntos(v));
      if (sinTarea.length > 0) {
        labelsSinTarea = sinTarea.map(([id]) => TODAS_HORAS.find(h => h.id === id)?.label || id).join(', ');
      }
    }

    // En un día sin clases no hay tareas que dejar: no se avisa.
    if (labelsSinTarea && diaLectivo.lectivo) {
      const seguir = confirm(
        `Vas a enviar la ausencia sin tareas en: ${labelsSinTarea}.\n\n` +
        `Tu ausencia aparecerá igualmente en el cuadrante de guardias, pero el profesorado de guardia ` +
        `no tendrá trabajo que dar a tus grupos.\n\n` +
        `Si te es posible, añade las tareas ahora. Si no, puedes enviarla y editarla más tarde.\n\n` +
        `¿Enviar de todos modos?`
      );
      if (!seguir) return;
    }

    setEnviando(true);

    let horasConUrl;

    if (esAusenciaLarga) {
      // Subir archivos de tareas en bloque
      horasConUrl = await Promise.all(
        gruposUnicos.map(async u => {
          const key = `${u.grupo}|${u.materia}`;
          const tarea = tareasBloque[key] || {};
          const archivos = await subirAdjuntos(tarea);
          return {
            hora: 'Ausencia larga',
            tipo: 'clase',
            grupo: u.grupo,
            materia: u.materia || null,
            instrucciones: tarea.instrucciones?.trim() || null,
            archivos,
            archivo_url: archivos[0]?.url || null,
            archivo_nombre: archivos[0]?.nombre || null,
          };
        })
      );
    } else {
      // Subir archivos de cada hora. Con "algunas horas", solo las que el
      // profesor ha marcado como incluidas: las demás las da él con
      // normalidad y no deben salir en el cuadrante de guardias.
      horasConUrl = await Promise.all(
        Object.entries(horario)
          .filter(([_, val]) => diaCompleto || val.incluida)
          .map(async ([horaId, val]) => {
          const archivos = await subirAdjuntos(val);
          return {
            hora: TODAS_HORAS.find(h => h.id === horaId)?.label || horaId,
            tipo: val.tipo,
            grupo: val.grupo || null,
            materia: val.materia || null,
            instrucciones: val.instrucciones?.trim() || null,
            archivos,
            archivo_url: archivos[0]?.url || null,
            archivo_nombre: archivos[0]?.nombre || null,
          };
        })
      );
    }

    const datosAusencia = {
      profesor_id: profesorId,
      profesor_nombre: profesorNombre,
      departamento,
      fecha_inicio: fechaInicio,
      fecha_fin: fechaFin,
      motivo: motivo.trim() ? `${etiquetaMotivo(subtipo)} — ${motivo.trim()}` : etiquetaMotivo(subtipo),
      tipo: tipoDeMotivo(subtipo),
      subtipo,
      datos_extra: camposExtraDe(subtipo) ? datosExtra : null,
      horas: horasConUrl,
    };

    // La escritura pasa por el servidor: el profesor_id sale de la cookie
    // firmada, no de sessionStorage. Antes se podía cambiar desde la
    // consola y notificar una ausencia a nombre de otra persona.
    let error;
    if (editandoId) {
      const r = await fetch('/api/ausencias', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'editar', id: editandoId, datos: datosAusencia }),
      });
      error = r.ok ? null : await r.json();
    } else {
      const r = await fetch('/api/ausencias', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'crear', datos: {
          ...datosAusencia,
          ...(formacionId && esMotivoFormacion ? { formacion_id: formacionId } : {}),
          ...(comisionId && subtipo === 'act_complementarias' ? { comision_id: comisionId } : {}),
        } }),
      });
      error = r.ok ? null : await r.json();
    }

    setEnviando(false);
    if (error) {
      const extra = [error.code, error.details].filter(Boolean).join(' ');
      mostrarMensaje(`Error: ${error.message || error.error}${extra ? ` (${extra})` : ''}`, 'error');
      return;
    }

    mostrarMensaje(
      editandoId
        ? '✅ Ausencia actualizada correctamente.'
        : '✅ Ausencia notificada correctamente. Recuerda justificarla en un plazo de 3 días.',
      'ok'
    );
    setEditandoId(null);
    setBajaAbierta(false);
    setFechaInicio(''); setFechaFin(''); setMotivo(''); setTipo(''); setSubtipo(''); setDatosExtra({}); setHorario({}); setModoManual(false); setDiaCompleto(true);
    setFormacionId(''); setComisionId('');
    setGruposUnicos([]); setTareasBloque({});
    cargarHistorial(profesorId);
    setTimeout(() => setVista('historial'), 2000);
  }

  // ===== EDITAR AUSENCIA EXISTENTE =====
  function editarAusencia(a) {
    setEditandoId(a.id);
    // Al editar se ven las horas tal como se guardaron; todas cuentan
    // como incluidas, sea cual fuese el modo con el que se enviaron.
    setDiaCompleto(true);
    setFechaInicio(a.fecha_inicio || '');
    // Baja abierta (sin fecha de fin): se muestra como de varios días para
    // que salgan las tareas por grupo; el servidor la mantiene abierta.
    const abierta = !a.fecha_fin && a.categoria === 'baja_sin_sustituto';
    setBajaAbierta(abierta);
    const hoyStr = hoyLocal();
    const finVista = abierta
      ? (hoyStr > a.fecha_inicio ? hoyStr : sumarDias(a.fecha_inicio, 1))
      : (a.fecha_fin || a.fecha_inicio || '');
    setFechaFin(finVista);
    setMotivo(observacionesDe(a.motivo, a.subtipo));
    setDatosExtra(a.datos_extra || {});
    setTipo(a.tipo || '');
    setSubtipo(a.subtipo || '');
    setModoManual(false);
    setGruposUnicos([]);
    setTareasBloque({});

    // Reconstruir el horario desde las horas guardadas
    let horas = Array.isArray(a.horas) ? a.horas : [];
    // Ausencias de actividad creadas antes del 25/11/2026: solo guardaban
    // el número de las horas, sin grupo. Se monta su horario real desde
    // 'dias', que el servidor calculó contra el horario (fallo de Pilar
    // Sánchez: salían horas «Complementaria» sin sitio para la tarea).
    if (a.subtipo === 'act_complementarias' && Array.isArray(a.dias) && !horas.some(h => h?.grupo)) {
      const unDia = !a.fecha_fin || a.fecha_fin === a.fecha_inicio;
      if (unDia) {
        horas = (a.dias[0]?.horas || []).filter(h => /^\d$/.test(String(h.hora))).map(h => ({
          hora: `${h.hora}ª hora`, tipo: h.tipo, grupo: h.grupo || '', materia: h.materia || '', aula: h.aula || '',
        }));
      } else {
        const vistos = new Set();
        horas = [];
        a.dias.forEach(d => (d.horas || []).forEach(h => {
          const k = `${h.grupo}|${h.materia || ''}`;
          if (h.tipo !== 'clase' || !h.grupo || vistos.has(k)) return;
          vistos.add(k);
          horas.push({ hora: 'Ausencia larga', tipo: 'clase', grupo: h.grupo, materia: h.materia || '' });
        }));
      }
    }
    const esLarga = horas.length > 0 && horas[0].hora === 'Ausencia larga';

    if (esLarga) {
      // Ausencia de varios días: reconstruir bloques por grupo
      const unicos = [];
      const tareas = {};
      horas.forEach(h => {
        const key = `${h.grupo}|${h.materia || ''}`;
        if (!unicos.some(u => `${u.grupo}|${u.materia || ''}` === key)) {
          unicos.push({ grupo: h.grupo, materia: h.materia || '' });
        }
        tareas[key] = {
          instrucciones: h.instrucciones || '',
          adjPrevios: adjuntosDe(h),
          adjNuevos: [],
        };
      });
      setGruposUnicos(unicos);
      setTareasBloque(tareas);
      setHorario({});
    } else {
      // Ausencia corta: reconstruir hora por hora
      const nuevoHorario = {};
      horas.forEach(h => {
        const horaObj = TODAS_HORAS.find(hh => hh.label === h.hora || hh.id === h.hora);
        if (!horaObj) return;
        nuevoHorario[horaObj.id] = {
          tipo: h.tipo,
          grupo: h.grupo || '',
          materia: h.materia || '',
          aula: h.aula || '',
          instrucciones: h.instrucciones || '',
          adjPrevios: adjuntosDe(h),
          adjNuevos: [],
          precargado: true,
          incluida: true,
        };
      });
      setHorario(nuevoHorario);
      horasGuardadas.current = new Set(Object.keys(nuevoHorario));
      const unDia = !abierta && (!a.fecha_fin || a.fecha_fin === a.fecha_inicio);
      if (unDia && a.fecha_inicio >= hoyLocal()) completarConHorarioReal(a.fecha_inicio, horas.length === 0);
    }

    setVista('formulario');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /**
   * AL EDITAR, EL DÍA ENTERO Y NO SOLO LO GUARDADO
   *
   * Solo se enseñaban las horas guardadas: las demás salían como «Libre» y
   * «Día completo» no las añadía (Esther López, 21/12/2026: guardadas 1ª y
   * 6ª, y su 4ª con ESO-2A no aparecía). Ahora se junta con su horario de
   * ese día: lo guardado sigue marcado con su tarea y lo demás sale sin
   * marcar. Si en una hora de clase ha cambiado el grupo, manda el horario
   * actual. Solo en ausencias de hoy en adelante: las pasadas no se tocan.
   */
  async function completarConHorarioReal(fecha, todoElDia) {
    const turno = ++turnoHorario.current;
    setCargandoHorario(true);
    try {
      const d = await fetch(`/api/ausencias?horario_dia=1&fecha=${fecha}`).then(r => r.json());
      if (turno !== turnoHorario.current) return;
      const reales = {};
      (d.horas || []).forEach(h => { reales[String(h.hora_id).replace(/[aª]$/, '')] = h; });
      setHorario(previo => {
        const junto = { ...previo };
        Object.entries(reales).forEach(([id, h]) => {
          const ya = previo[id];
          if (!ya) {
            junto[id] = { tipo: h.tipo, grupo: h.grupo || '', materia: h.materia || '', instrucciones: '',
              adjPrevios: [], adjNuevos: [], precargado: true, incluida: todoElDia };
          } else if (h.tipo === 'clase' && h.grupo) {
            junto[id] = { ...ya, tipo: 'clase', grupo: h.grupo, materia: h.materia || '' };
          }
        });
        return junto;
      });
      const guardadas = new Set(Object.keys(reales).filter(id => horasGuardadas.current.has(id)));
      setDiaCompleto(todoElDia || guardadas.size === Object.keys(reales).length);
    } catch { /* sin conexión: se queda con lo guardado */ }
    if (turno === turnoHorario.current) setCargandoHorario(false);
  }

  function cancelarEdicion() {
    setEditandoId(null);
    setBajaAbierta(false);
    setFechaInicio(''); setFechaFin(''); setMotivo(''); setTipo(''); setSubtipo(''); setDatosExtra({}); setFormacionId(''); setComisionId('');
    setHorario({}); setModoManual(false); setGruposUnicos([]); setTareasBloque({});
    setVista('historial');
  }

  // ===== JUSTIFICAR =====

  function anadirJustificantes(lista) {
    const nuevos = Array.from(lista || []);
    if (nuevos.length === 0) return;
    setJustError('');
    setJustArchivos(prev => {
      const juntos = [...prev];
      nuevos.forEach(f => {
        if (!juntos.some(x => x.name === f.name && x.size === f.size)) juntos.push(f);
      });
      return juntos.slice(0, 6);
    });
  }

  function quitarJustificante(i) {
    setJustArchivos(prev => prev.filter((_, n) => n !== i));
  }

  function quitarDocExistente(i) {
    setJustDocsExistentes(prev => prev.filter((_, n) => n !== i));
  }

  /**
   * Los justificantes de una ausencia ya enviada. Las registradas con el
   * formulario antiguo traen uno solo en 'justificacion_url'; desde que se
   * puede adjuntar varios va en 'justificacion_urls'. Se miran las dos
   * para no perder ningún documento al editar.
   */
  function justificantesDe(a) {
    const varios = Array.isArray(a?.justificacion_urls) ? a.justificacion_urls.filter(Boolean) : [];
    if (varios.length > 0) return varios;
    return a?.justificacion_url ? [a.justificacion_url] : [];
  }

  function abrirModificarJustificante(a) {
    setAusenciaJustificando(a);
    setJustTexto(a.justificacion_texto || '');
    setJustDocsExistentes(justificantesDe(a));
    setJustArchivos([]); setJustError(''); setJustProgreso('');
    setModoEdicionJust(true);
  }

  /**
   * Una ausencia solo queda justificada si TODO ha llegado.
   *
   * Si falla la subida de un archivo, no se marca nada: se dice qué ha
   * pasado y los archivos siguen ahí para reintentarlo. Antes se daba por
   * justificada igualmente y el documento se perdía sin que nadie se
   * enterara.
   */
  async function justificar() {
    setJustError('');
    const quedanDocs = modoEdicionJust ? justDocsExistentes.length : 0;
    if (!justTexto.trim() && justArchivos.length === 0 && quedanDocs === 0) {
      setJustError('Adjunta el justificante o explica por escrito por qué no lo tienes.');
      return;
    }

    setEnviandoJust(true);
    const urls = [];
    try {
      for (let i = 0; i < justArchivos.length; i++) {
        setJustProgreso(`Subiendo ${i + 1} de ${justArchivos.length}…`);
        const listo = await encogerSiEsFoto(justArchivos[i]);
        urls.push(await subirArchivo(listo, 'justificantes'));
      }
    } catch (e) {
      setJustProgreso('');
      setEnviandoJust(false);
      setJustError(`${e.message} La ausencia NO se ha justificado; tus archivos siguen aquí para volver a intentarlo.`);
      return;
    }

    setJustProgreso('Guardando…');

    // Al modificar una ausencia ya justificada se conservan los
    // documentos que no se hayan quitado, más los nuevos. No se toca ni
    // el estado ni la fecha/plazo original: eso solo se fija la primera
    // vez que se justifica.
    const urlsFinal = modoEdicionJust ? [...justDocsExistentes, ...urls] : urls;
    const fueraDePlazo = ausenciaJustificando.estado === 'sin_justificar'
      || diasParaJustificar(ausenciaJustificando.fecha_inicio) <= 0;

    const datos = {
      justificacion_texto: justTexto.trim() || null,
      // Se sigue guardando el primero en la columna de siempre, para
      // que nada de lo ya registrado deje de verse.
      justificacion_url: urlsFinal[0] || null,
      justificacion_urls: urlsFinal,
    };
    if (!modoEdicionJust) {
      datos.estado = 'justificada';
      datos.justificada_at = new Date().toISOString();
      datos.justificada_fuera_plazo = fueraDePlazo;
    }

    let r;
    try {
      r = await fetch('/api/ausencias', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'editar', id: ausenciaJustificando.id, datos }),
      });
    } catch {
      setJustProgreso(''); setEnviandoJust(false);
      setJustError('Los archivos se han subido pero no se ha podido guardar. Inténtalo de nuevo.');
      return;
    }

    setJustProgreso('');
    setEnviandoJust(false);

    if (!r.ok) {
      setJustError('No se ha podido guardar la justificación. Inténtalo de nuevo.');
      return;
    }

    setAusenciaJustificando(null);
    setJustTexto(''); setJustArchivos([]); setJustDocsExistentes([]); setModoEdicionJust(false);
    mostrarMensaje(
      modoEdicionJust
        ? '✅ Justificante actualizado correctamente.'
        : fueraDePlazo
          ? '✅ Justificación enviada. Se ha registrado que se entregó fuera de plazo.'
          : '✅ Ausencia justificada correctamente.',
      'ok'
    );
    cargarHistorial(profesorId);
  }

  // Días restantes para justificar
  // El plazo cuenta desde el DÍA DE LA FALTA, no desde que se registra la
  // ausencia. Antes contaba desde el registro: si alguien anotaba hoy una
  // ausencia de la semana que viene, el plazo ya estaba corriendo antes
  // incluso de faltar.
  function diasParaJustificar(fechaInicio) {
    const limite = new Date(fechaInicio + 'T00:00:00');
    limite.setDate(limite.getDate() + 3);
    const hoy = new Date();
    const diff = Math.ceil((limite - hoy) / (1000 * 60 * 60 * 24));
    return diff;
  }

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f0f4f0', fontFamily: 'system-ui, sans-serif' }}>

      {/* HEADER */}
      <div style={{ backgroundColor: '#7c2d12', color: 'white', padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={() => window.location.href = '/profesor'} style={{ background: 'none', border: 'none', color: 'white', fontSize: 22, cursor: 'pointer' }}>←</button>
        <span style={{ fontSize: 22 }}>🏥</span>
        <div>
          <div style={{ fontWeight: 800, fontSize: 17 }}>Notifica una Ausencia</div>
          <div style={{ fontSize: 12, opacity: 0.85 }}>{profesorNombre} · {departamento}</div>
        </div>
      </div>

      {/* MENSAJE */}
      {mensaje && (
        <div style={{ margin: '12px 16px 0', padding: '12px 16px', borderRadius: 10, backgroundColor: mensaje.tipo === 'ok' ? '#d1fae5' : '#fee2e2', color: mensaje.tipo === 'ok' ? '#065f46' : rojo, fontWeight: 600, fontSize: 14 }}>
          {mensaje.texto}
        </div>
      )}

      {/* AVISO DIRECTIVO */}
      {esDirectivo && (
        <div style={{ margin: '12px 16px 0', padding: '10px 14px', borderRadius: 10, backgroundColor: '#eff6ff', border: '1.5px solid #bfdbfe', color: '#1e3a5f', fontSize: 13, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span>ℹ️ Aquí registras <strong>tus propias</strong> ausencias. Para gestionar las del centro entra en el panel de jefatura.</span>
          <button onClick={() => window.location.href = '/jefe-estudios/ausencias'} style={{ padding: '6px 12px', borderRadius: 8, border: 'none', backgroundColor: '#1e3a5f', color: 'white', fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
            🏥 Ir a Gestión
          </button>
        </div>
      )}

      {/* TABS */}
      <div style={{ display: 'flex', gap: 8, padding: '16px 16px 0' }}>
        {[{ id: 'formulario', label: '🏥 Nueva ausencia' }, { id: 'historial', label: `📋 Mis ausencias (${historial.length})` }].map(t => (
          <button key={t.id} onClick={() => setVista(t.id)} style={{ padding: '9px 18px', borderRadius: 10, border: `2px solid ${vista === t.id ? '#7c2d12' : '#ddd'}`, backgroundColor: vista === t.id ? '#7c2d12' : 'white', color: vista === t.id ? 'white' : '#555', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
            {t.label}
          </button>
        ))}
      </div>

      <div style={{ padding: 16 }}>

        {/* ===== FORMULARIO ===== */}
        {vista === 'formulario' && (
          <div style={{ backgroundColor: 'white', borderRadius: 14, padding: 20, boxShadow: '0 2px 12px rgba(0,0,0,0.07)' }}>

            {/* BANNER MODO EDICIÓN */}
            {editandoId && (
              <div style={{ backgroundColor: '#eff6ff', border: '2px solid #3b82f6', borderRadius: 10, padding: '12px 16px', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: '#1e40af', marginBottom: 2 }}>
                    ✏️ Editando una ausencia ya enviada
                  </div>
                  <div style={{ fontSize: 12, color: '#1e3a8a' }}>
                    Los cambios sustituirán lo que enviaste. La justificación no se ve afectada.
                  </div>
                </div>
                <button
                  onClick={cancelarEdicion}
                  style={{ padding: '8px 14px', borderRadius: 8, border: '1.5px solid #93c5fd', backgroundColor: 'white', color: '#1e40af', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                >
                  ✕ Cancelar edición
                </button>
              </div>
            )}

            {/* AVISO */}
            {!editandoId && (
              <div style={{ backgroundColor: '#fff7ed', border: '1.5px solid #fed7aa', borderRadius: 10, padding: '12px 16px', marginBottom: 20, fontSize: 13, color: '#92400e' }}>
                ⚠️ <strong>Importante:</strong> Tienes <strong>3 días</strong> para justificar tu ausencia tras notificarla.
              </div>
            )}

            {/* FECHAS */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
              <div>
                <label style={{ fontSize: 13, fontWeight: 700, color: azul, display: 'block', marginBottom: 5 }}>📅 Fecha inicio *</label>
                <input type="date" value={fechaInicio} onChange={async e => {
                const nuevaFechaInicio = e.target.value;
                // En modo edición, avisar antes de recargar el horario (se perderían las tareas)
                if (editandoId) {
                  const ok = confirm('Al cambiar la fecha se recargará el horario de ese día y se perderán las tareas que ya tenías escritas.\n\n¿Continuar?');
                  if (!ok) return;
                }
                setFechaInicio(nuevaFechaInicio);
                setModoManual(false);
                // Si el fin queda vacío o por delante del inicio, se iguala:
                // así una ausencia de un día no pasa nunca por un fin roto.
                const finAjustado = (!fechaFin || fechaFin < nuevaFechaInicio) ? nuevaFechaInicio : fechaFin;
                if (finAjustado !== fechaFin) setFechaFin(finAjustado);
                setHorario({});
                setGruposUnicos([]);
                cargarHorarioDelDia(nuevaFechaInicio, nuevaFechaInicio, finAjustado);
              }} style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1.5px solid #ddd', fontSize: 14, boxSizing: 'border-box' }} />
              </div>
              <div>
                <label style={{ fontSize: 13, fontWeight: 700, color: azul, display: 'block', marginBottom: 5 }}>📅 Fecha fin *</label>
                <input type="date" value={fechaFin} min={fechaInicio} disabled={bajaAbierta} onChange={async e => {
                const nuevaFechaFin = e.target.value;
                setFechaFin(nuevaFechaFin);
                setHorario({});
                setGruposUnicos([]);
                if (fechaInicio) cargarHorarioDelDia(fechaInicio, fechaInicio, nuevaFechaFin);
              }} style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1.5px solid #ddd', fontSize: 14, boxSizing: 'border-box' }} />
              </div>
            </div>
            {fechaInicio && problemaFechas(fechaInicio, fechaFin) && (
              <div style={{ marginTop: -6, marginBottom: 16, padding: '10px 13px', borderRadius: 8, backgroundColor: '#fef2f2', border: '2px solid #fca5a5', color: '#991b1b', fontSize: 13, fontWeight: 600, lineHeight: 1.45 }}>
                <div style={{ fontWeight: 800, marginBottom: 3 }}>⛔ No se puede crear esta ausencia</div>
                {problemaFechas(fechaInicio, fechaFin)} Corrige la fecha para poder enviarla.
                {fechaFin && fechaFin !== fechaInicio && (
                  <button type="button" onClick={() => {
                    setFechaFin(fechaInicio);
                    setHorario({});
                    setGruposUnicos([]);
                    cargarHorarioDelDia(fechaInicio, fechaInicio, fechaInicio);
                  }} style={{ display: 'block', marginTop: 8, padding: '7px 12px', borderRadius: 7, border: '1.5px solid #991b1b', backgroundColor: 'white', color: '#991b1b', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' }}>
                    Es un solo día: poner fin = inicio
                  </button>
                )}
              </div>
            )}

            {/* MOTIVO (lista unica Delphos) */}
            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 13, fontWeight: 700, color: azul, display: 'block', marginBottom: 8 }}>📋 Motivo de la ausencia *</label>
              <select value={subtipo} onChange={e => { const v = e.target.value; setSubtipo(v); setTipo(v ? tipoDeMotivo(v) : ''); setDatosExtra({}); setFormacionId(''); setComisionId(''); }}
                style={{ width: '100%', padding: '12px', borderRadius: 8, border: `1.5px solid ${subtipo ? verde : '#ddd'}`, fontSize: 14, boxSizing: 'border-box', backgroundColor: subtipo ? verdeClaro : 'white', fontWeight: subtipo ? 600 : 400, color: subtipo ? verde : '#666', cursor: 'pointer' }}>
                <option value="">-- Selecciona el motivo --</option>
                {MOTIVOS_AUSENCIA.map(m => (
                  // El DLD no se registra aquí: se pide en el módulo DLD y,
                  // al concederlo el director, la ausencia aparece sola. Se
                  // deja a la vista pero en gris, para que se sepa por qué.
                  m.valor === 'dld' && subtipo !== 'dld'
                    ? <option key={m.valor} value={m.valor} disabled style={{ color: '#9ca3af' }}>
                        {m.emoji} {m.label} — no se selecciona: lo concede el director
                      </option>
                    : <option key={m.valor} value={m.valor}>{m.emoji} {m.label}</option>
                ))}
              </select>
              {subtipo !== 'dld' && (
                <div style={{ marginTop: 8, padding: '9px 12px', borderRadius: 8, backgroundColor: '#f3f4f6', border: '1px solid #d1d5db', fontSize: 12, color: '#6b7280', lineHeight: 1.5 }}>
                  🗓️ <strong>Día de libre disposición:</strong> no se registra aquí. Se solicita en el módulo
                  <strong> DLD</strong> y lo autoriza el director. Cuando te lo conceda, aparecerá solo en tus
                  ausencias: entra entonces en ella y marca las actividades que deben hacer tus alumnos.
                </div>
              )}
              {pideLicencia && (
                <div style={{ marginTop: 8, padding: '12px 14px', borderRadius: 8, backgroundColor: '#fef2f2', border: '2px solid #fca5a5', color: '#991b1b', fontSize: 13, lineHeight: 1.5 }}>
                  <div style={{ fontWeight: 800, marginBottom: 4 }}>⛔ Ausencia de más de 1 día</div>
                  {AVISO_VARIOS_DIAS} Así queda registrada como baja y dirección puede valorar la sustitución.
                  <button type="button" onClick={pasarALicencia} style={{ display: 'block', marginTop: 9, padding: '8px 13px', borderRadius: 7, border: 'none', backgroundColor: '#991b1b', color: 'white', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
                    🏥 Cambiar a Licencia por enfermedad
                  </button>
                  <div style={{ marginTop: 6, fontSize: 12 }}>Si en realidad es un solo día, corrige la fecha de fin.</div>
                </div>
              )}
              {bajaAbierta && (
                <div style={{ marginTop: 8, padding: '9px 12px', borderRadius: 8, backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', fontSize: 12.5, color: '#1e40af', lineHeight: 1.45 }}>
                  🏥 Estás de baja hasta tu alta: la fecha de fin no se cambia desde aquí. Puedes añadir o cambiar las tareas de tus grupos.
                </div>
              )}
              {subtipo && avisoDeMotivo(subtipo) && (
                <div style={{ marginTop: 8, padding: '11px 13px', borderRadius: 8, backgroundColor: '#fffbeb', border: '1.5px solid #fcd34d', fontSize: 12.5, color: '#78350f', lineHeight: 1.5 }}>
                  <div style={{ fontWeight: 800, marginBottom: 3 }}>{avisoDeMotivo(subtipo).titulo}</div>
                  {avisoDeMotivo(subtipo).texto}
                </div>
              )}
              {subtipo && tipoDeMotivo(subtipo) === 'imprevista' && !avisoDeMotivo(subtipo) && (
                <div style={{ marginTop: 8, padding: '9px 12px', borderRadius: 8, backgroundColor: '#fef2f2', border: '1px solid #fecaca', fontSize: 12, color: '#991b1b', lineHeight: 1.4 }}>
                  ℹ️ Recuerda aportar justificación en un plazo de 3 días hábiles.
                </div>
              )}
            </div>

            {/* FORMACIÓN: hay que elegir una autorizada */}
            {formacionBloqueada && (
              formacionesAut.length === 0 ? (
                <div style={{ marginBottom: 16, padding: '14px 16px', borderRadius: 10, backgroundColor: '#fef2f2', border: '2px solid #fca5a5', color: '#991b1b', fontSize: 13.5, lineHeight: 1.55 }}>
                  <div style={{ fontWeight: 800, marginBottom: 4 }}>🔒 No tienes ninguna formación autorizada</div>
                  Antes de registrar la ausencia hay que pedir la formación en el módulo de Formación y que la autorice el director.
                  <a href="/formacion?vista=nueva" style={{ display: 'inline-block', marginTop: 10, padding: '9px 16px', borderRadius: 8, backgroundColor: '#5b21b6', color: 'white', fontWeight: 700, textDecoration: 'none' }}>
                    🎓 Pedir la formación →
                  </a>
                </div>
              ) : (
                <div style={{ marginBottom: 16, padding: 14, borderRadius: 10, backgroundColor: '#f5f3ff', border: '1.5px solid #c4b5fd' }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: '#5b21b6', marginBottom: 8 }}>🎓 ¿Qué formación autorizada? *</div>
                  {formacionesAut.map(f => {
                    const activa = formacionId === f.id;
                    const rango = f.fecha_fin && f.fecha_fin !== f.fecha_inicio
                      ? `${new Date(f.fecha_inicio + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} – ${new Date(f.fecha_fin + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}`
                      : new Date(f.fecha_inicio + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
                    return (
                      <button key={f.id} type="button" onClick={() => elegirFormacion(f)} style={{
                        display: 'block', width: '100%', textAlign: 'left', marginBottom: 6, padding: '9px 12px', borderRadius: 8, cursor: 'pointer',
                        border: `1.5px solid ${activa ? '#5b21b6' : '#ddd6fe'}`, backgroundColor: activa ? '#ede9fe' : 'white', fontFamily: 'inherit',
                      }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: '#3b0764' }}>{activa ? '✓ ' : ''}{f.titulo}</div>
                        <div style={{ fontSize: 11.5, color: '#6b7280', marginTop: 2 }}>
                          {rango}{f.entidad ? ` · ${f.entidad}` : ''}{f.ausencia_id ? ' · ya tiene una ausencia registrada' : ''}
                        </div>
                      </button>
                    );
                  })}
                  <div style={{ fontSize: 11.5, color: '#6b7280', marginTop: 4 }}>
                    Las fechas de la ausencia tienen que estar dentro de las autorizadas. Si solo faltas unas horas, cambia las fechas a ese día.
                  </div>
                </div>
              )
            )}

            {/* CAMPOS PROPIOS DEL MOTIVO */}
            {camposExtraDe(subtipo) && (
              <div style={{ marginBottom: 16, padding: 14, borderRadius: 10, backgroundColor: '#f8fafc', border: '1.5px solid #cbd5e1' }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: azul, marginBottom: 10 }}>
                  {camposExtraDe(subtipo).titulo}
                </div>
                {subtipo === 'permiso_formacion' && cursosPrevios().length > 0 && (
                  <div style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid #e2e8f0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>
                        📊 Tu formación este curso
                      </span>
                      <span style={{ fontSize: 11.5, fontWeight: 700, color: '#1e40af', backgroundColor: '#eff6ff', padding: '3px 10px', borderRadius: 20 }}>
                        {horasFormacionCurso()} h en {cursosPrevios().length} curso{cursosPrevios().length !== 1 ? 's' : ''}
                      </span>
                    </div>
                    {cursosPrevios().map((c, i) => (
                      <button key={i} type="button" onClick={() => setDatosExtra({ ...c.datos })}
                        style={{ display: 'block', width: '100%', textAlign: 'left', marginBottom: 5, padding: '8px 11px',
                          borderRadius: 8, border: '1.5px solid #cbd5e1', backgroundColor: 'white', cursor: 'pointer' }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: '#334155' }}>↩️ {c.datos.curso}</div>
                        <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                          {c.horas > 0 ? `${c.horas} h` : 'sin horas'} · {c.dias} día{c.dias !== 1 ? 's' : ''} ya registrado{c.dias !== 1 ? 's' : ''}
                          {c.datos.entidad ? ` · ${c.datos.entidad}` : ''}
                        </div>
                      </button>
                    ))}
                    <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>
                      Pulsa un curso para reutilizar sus datos en este día.
                    </div>
                  </div>
                )}
                {camposExtraDe(subtipo).campos.map(c => (
                  <div key={c.id} style={{ marginBottom: 10 }}>
                    <label style={{ fontSize: 12, fontWeight: 600, color: '#475569', display: 'block', marginBottom: 4 }}>
                      {c.label}{c.requerido ? ' *' : ''}
                    </label>
                    {c.tipo === 'select' ? (
                      <select value={datosExtra[c.id] || ''}
                        onChange={e => setDatosExtra(d => ({ ...d, [c.id]: e.target.value }))}
                        style={{ width: '100%', padding: '9px 11px', borderRadius: 8, fontSize: 13, boxSizing: 'border-box',
                          border: `1.5px solid ${c.requerido && !(datosExtra[c.id] || '').trim() ? '#fca5a5' : '#ddd'}` }}>
                        <option value="">— Elige —</option>
                        {(c.opciones || []).map(o => <option key={o} value={o}>{o}</option>)}
                      </select>
                    ) : (
                      <input type={c.tipo === 'number' ? 'number' : c.tipo === 'date' ? 'date' : 'text'}
                        min={c.tipo === 'number' ? '0' : undefined} value={datosExtra[c.id] || ''}
                        onChange={e => setDatosExtra(d => ({ ...d, [c.id]: e.target.value }))}
                        style={{ width: '100%', padding: '9px 11px', borderRadius: 8, fontSize: 13, boxSizing: 'border-box',
                          border: `1.5px solid ${c.requerido && !(datosExtra[c.id] || '').trim() ? '#fca5a5' : '#ddd'}` }} />
                    )}
                    {c.ayuda && <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 3 }}>{c.ayuda}</div>}
                  </div>
                ))}
              </div>
            )}

            {/* OBSERVACIONES */}
            <div style={{ marginBottom: 20 }}>
              <label style={{ fontSize: 13, fontWeight: 700, color: azul, display: 'block', marginBottom: 5 }}>
                📝 {subtipo === 'otros' ? 'Especifica el motivo *' : 'Observaciones (opcional)'}
              </label>
              <textarea value={motivo} onChange={e => setMotivo(e.target.value)}
                placeholder={subtipo === 'otros' ? 'Especifica el motivo de la ausencia...' : 'Añade cualquier detalle adicional si lo necesitas...'}
                rows={3} style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: `1.5px solid ${subtipo === 'otros' && !motivo.trim() ? '#fca5a5' : '#ddd'}`, fontSize: 13, boxSizing: 'border-box', resize: 'vertical' }} />
            </div>

            {/* AVISO DE DÍA SIN CLASES */}
            {fechaInicio && !diaLectivo.lectivo && (
              <div style={{ marginBottom: 18, padding: '13px 15px', borderRadius: 10, backgroundColor: '#eff6ff', border: '1.5px solid #bfdbfe', fontSize: 13, color: '#1e40af', lineHeight: 1.6 }}>
                <div style={{ fontWeight: 800, marginBottom: 3 }}>
                  📅 Ese día no hay clases con alumnado
                </div>
                {diaLectivo.motivo}. Registra la ausencia igual: queda constancia para
                dirección. No hace falta indicar horario ni dejar tareas, porque no hay
                nada que cubrir en el cuadrante de guardias.
              </div>
            )}

            {/* HORARIO / GRUPOS EN BLOQUE */}

              {/* ===== AUSENCIA LARGA: grupos en bloque ===== */}
              {gruposUnicos.length > 0 && (
                <div style={{ marginBottom: 20 }}>
                  <div style={{ backgroundColor: '#fef3c7', border: '1.5px solid #fbbf24', borderRadius: 10, padding: '10px 14px', marginBottom: 10, fontSize: 13, color: '#92400e' }}>
                    📅 Ausencia de varios días — indica las tareas por módulo/grupo:
                  </div>
                  <div style={{ padding: '10px 14px', backgroundColor: '#eff6ff', borderRadius: 8, marginBottom: 14, border: '1px solid #bfdbfe' }}>
                    <div style={{ fontSize: 12, color: '#1e40af', lineHeight: 1.5 }}>
                      📋 <strong>Tu ausencia pasa directamente al cuadrante de guardias.</strong> Es muy aconsejable dejar tarea
                      para cada grupo, así el profesorado de guardia sabrá qué hacer con tus alumnos.
                      <br />
                      <span style={{ color: '#3b82f6' }}>Si la ausencia es imprevista y no te da tiempo, puedes enviarla igualmente y añadir las tareas después.</span>
                    </div>
                  </div>
                  {gruposUnicos.map(u => {
                    const key = `${u.grupo}|${u.materia}`;
                    const tarea = tareasBloque[key] || {};
                    return (
                      <div key={key} style={{ backgroundColor: '#fffbeb', borderRadius: 10, border: '1.5px solid #fbbf24', padding: 14, marginBottom: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                          <span style={{ fontSize: 13, fontWeight: 800, color: '#3730a3', backgroundColor: '#e0e7ff', padding: '4px 12px', borderRadius: 20 }}>{u.grupo}</span>
                          {u.materia && <span style={{ fontSize: 12, fontWeight: 600, color: '#92400e', backgroundColor: '#fef3c7', padding: '3px 10px', borderRadius: 20 }}>{u.materia}</span>}
                        </div>
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#1e40af', marginBottom: 6 }}>📝 Tarea (recomendada)</div>
                        <textarea
                          value={tarea.instrucciones || ''}
                          onChange={e => setTareasBloque(t => ({ ...t, [key]: { ...t[key], instrucciones: e.target.value } }))}
                          placeholder="Ej: Unidad 5, páginas 80-85. Actividades 1, 2 y 3..."
                          rows={3}
                          style={{ width: '100%', padding: '8px 10px', borderRadius: 7, border: `1.5px solid ${!tarea.instrucciones?.trim() && !numAdjuntos(tarea) ? '#fca5a5' : '#ddd'}`, fontSize: 13, boxSizing: 'border-box', resize: 'vertical', marginBottom: 8 }}
                        />
                        <AdjuntosTarea previos={tarea.adjPrevios || []} nuevos={tarea.adjNuevos || []}
                          onCambio={({ previos, nuevos }) => setTareasBloque(t => ({ ...t, [key]: { ...t[key], adjPrevios: previos, adjNuevos: nuevos } }))} />
                      </div>
                    );
                  })}
                </div>
              )}

              {/* ===== AUSENCIA CORTA: horario hora por hora ===== */}
              {gruposUnicos.length === 0 && (
                <div style={{ marginBottom: 20 }}>
                  <label style={{ fontSize: 13, fontWeight: 700, color: azul, display: 'block', marginBottom: 4 }}>🕐 Horario afectado</label>

                  {cargandoHorario && (
                    <div style={{ padding: '10px 14px', backgroundColor: '#eff6ff', borderRadius: 8, fontSize: 13, color: '#1e40af', marginBottom: 10 }}>
                      ⏳ Cargando tu horario del día...
                    </div>
                  )}

              {!cargandoHorario && Object.values(horario).some(h => h.precargado) && !modoManual && (
                <div style={{ padding: '12px 14px', backgroundColor: '#d1fae5', borderRadius: 10, marginBottom: 10, border: '1.5px solid #6ee7b7' }}>
                  <div style={{ fontSize: 13, color: '#065f46', fontWeight: 700, marginBottom: 4 }}>
                    ✅ Horario cargado automáticamente
                  </div>
                  <div style={{ fontSize: 12, color: '#047857', marginBottom: 10 }}>
                    Revisa que sea correcto y añade las tareas para tus grupos.
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm('¿Rellenar el horario manualmente?\n\nSe borrará el horario cargado automáticamente y tendrás que indicar hora por hora lo que tenías.')) {
                        setHorario({});
                        setModoManual(true);
                      }
                    }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 8,
                      padding: '8px 14px', borderRadius: 8,
                      border: '1.5px solid #059669', backgroundColor: 'white',
                      color: '#047857', fontSize: 12, fontWeight: 700, cursor: 'pointer',
                    }}
                  >
                    ✏️ ¿No es correcto? Rellenar a mano
                  </button>
                </div>
              )}

              {!cargandoHorario && modoManual && (
                <div style={{ padding: '12px 14px', backgroundColor: '#fffbeb', borderRadius: 10, marginBottom: 10, border: '1.5px solid #fbbf24' }}>
                  <div style={{ fontSize: 13, color: '#92400e', fontWeight: 700, marginBottom: 4 }}>
                    ✏️ Modo manual activado
                  </div>
                  <div style={{ fontSize: 12, color: '#b45309', marginBottom: 10 }}>
                    Indica hora por hora qué tenías ese día: clase, guardia o complementaria.
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setModoManual(false);
                      setHorario({});
                      if (fechaInicio) cargarHorarioDelDia(fechaInicio, fechaInicio, fechaFin);
                    }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 8,
                      padding: '8px 14px', borderRadius: 8,
                      border: '1.5px solid #d97706', backgroundColor: 'white',
                      color: '#b45309', fontSize: 12, fontWeight: 700, cursor: 'pointer',
                    }}
                  >
                    🔄 Volver al horario automático
                  </button>
                </div>
              )}

              {!cargandoHorario && !modoManual && !Object.values(horario).some(h => h.precargado) && fechaInicio && (
                <div style={{ padding: '12px 14px', backgroundColor: '#fef2f2', borderRadius: 10, marginBottom: 10, border: '1.5px solid #fca5a5' }}>
                  <div style={{ fontSize: 13, color: '#b91c1c', fontWeight: 700, marginBottom: 4 }}>
                    ⚠️ No se ha encontrado tu horario para ese día
                  </div>
                  <div style={{ fontSize: 12, color: '#7f1d1d', marginBottom: 10 }}>
                    Puede que sea festivo o que aún no se haya cargado el horario del curso. Indícalo manualmente.
                  </div>
                  <button
                    type="button"
                    onClick={() => setModoManual(true)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 8,
                      padding: '8px 14px', borderRadius: 8,
                      border: 'none', backgroundColor: '#b91c1c',
                      color: 'white', fontSize: 12, fontWeight: 700, cursor: 'pointer',
                    }}
                  >
                    ✏️ Rellenar horario a mano
                  </button>
                </div>
              )}

              {/* DÍA COMPLETO / ALGUNAS HORAS — solo para ausencias de un día */}
              {gruposUnicos.length === 0 && subtipo !== 'lic_enfermedad' && (modoManual || Object.values(horario).some(h => h.precargado)) && (
                <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                  {[
                    { id: true, label: '📅 Día completo' },
                    { id: false, label: '🕐 Algunas horas' },
                  ].map(op => (
                    <button key={String(op.id)} type="button"
                      onClick={() => {
                        setDiaCompleto(op.id);
                        setHorario(h => Object.fromEntries(
                          Object.entries(h).map(([k, v]) => [k, { ...v, incluida: op.id }])
                        ));
                      }}
                      style={{
                        flex: 1, padding: '10px 14px', borderRadius: 8, cursor: 'pointer',
                        border: `2px solid ${diaCompleto === op.id ? verde : '#ddd'}`,
                        backgroundColor: diaCompleto === op.id ? verdeClaro : 'white',
                        color: diaCompleto === op.id ? verde : '#555',
                        fontWeight: diaCompleto === op.id ? 700 : 500, fontSize: 13,
                      }}>
                      {op.label}
                    </button>
                  ))}
                </div>
              )}
              {!diaCompleto && gruposUnicos.length === 0 && (
                <div style={{ padding: '9px 12px', backgroundColor: '#fffbeb', borderRadius: 8, marginBottom: 12, border: '1px solid #fcd34d', fontSize: 12, color: '#78350f' }}>
                  Marca solo las horas en las que vas a faltar. Las demás las darás tú con normalidad.
                </div>
              )}

              {(modoManual || Object.values(horario).some(h => h.precargado)) && (
                <div style={{ padding: '10px 14px', backgroundColor: '#eff6ff', borderRadius: 8, marginBottom: 12, border: '1px solid #bfdbfe' }}>
                  <div style={{ fontSize: 12, color: '#1e40af', lineHeight: 1.5 }}>
                    📋 <strong>Tu ausencia pasa directamente al cuadrante de guardias.</strong> Es muy aconsejable dejar tarea
                    para cada grupo, así el profesorado de guardia sabrá qué hacer con tus alumnos.
                    <br />
                    <span style={{ color: '#3b82f6' }}>Si la ausencia es imprevista y no te da tiempo, puedes enviarla igualmente y añadir las tareas después.</span>
                  </div>
                </div>
              )}

              {(modoManual || Object.values(horario).some(h => h.precargado)) && [...HORAS, ...TODAS_HORAS.filter(x => x.extra && horario[x.id])].map(hora => {
                const val = horario[hora.id];
                const esRecreo = hora.id === 'recreo';
                const esEditando = horaEditando === hora.id;
                const hayPrecarga = !modoManual && Object.values(horario).some(h => h.precargado);

                // ===== VISTA PRECARGADA =====
                if (hayPrecarga) {
                  if (!val) {
                    return (
                      <div key={hora.id} style={{ borderRadius: 10, border: '1.5px solid #e0e0e0', marginBottom: 8, padding: '10px 14px', backgroundColor: '#fafafa', display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ fontSize: 13, fontWeight: 700, color: '#bbb', minWidth: 70 }}>{hora.label}</span>
                        <span style={{ fontSize: 12, color: '#ccc' }}>— Libre</span>
                      </div>
                    );
                  }
                  const colorBg = val.tipo === 'clase' ? '#fffbeb' : val.tipo === 'guardia' ? '#eff6ff' : '#f5f0ff';
                  const colorBorder = val.tipo === 'clase' ? '#fbbf24' : val.tipo === 'guardia' ? '#93c5fd' : '#a78bfa';
                  const colorText = val.tipo === 'clase' ? '#92400e' : val.tipo === 'guardia' ? '#1e40af' : '#6d28d9';
                  const labelTipo = val.tipo === 'clase' ? '📚 Clase' : val.tipo === 'guardia' ? '🛡️ Guardia' : '📋 Complementaria';
                  const avisoTarde = hora.extra ? ' · sin guardia (no hay profesorado de guardia a esta hora)' : '';

                  // En "algunas horas", una hora no marcada se enseña
                  // atenuada, sin tarea, y solo con la casilla para
                  // incluirla. Con "día completo" esto no se toca: se ve
                  // exactamente igual que siempre.
                  const incluida = diaCompleto || val.incluida;
                  if (!incluida) {
                    return (
                      <label key={hora.id} style={{ display: 'flex', alignItems: 'center', gap: 10, borderRadius: 10, border: '1.5px solid #e0e0e0', marginBottom: 8, padding: '10px 14px', backgroundColor: '#fafafa', cursor: 'pointer' }}>
                        <input type="checkbox" checked={false}
                          onChange={() => setHorario(h => ({ ...h, [hora.id]: { ...h[hora.id], incluida: true } }))}
                          style={{ width: 16, height: 16 }} />
                        <span style={{ fontSize: 13, fontWeight: 700, color: '#999', minWidth: 70 }}>{hora.label}</span>
                        <span style={{ fontSize: 12, color: '#bbb' }}>{labelTipo} · la das tú con normalidad</span>
                      </label>
                    );
                  }

                  return (
                    <div key={hora.id} style={{ borderRadius: 10, border: `1.5px solid ${colorBorder}`, marginBottom: 8, overflow: 'hidden' }}>
                      <div style={{ padding: '10px 14px', backgroundColor: colorBg, display: 'flex', alignItems: 'center', gap: 10 }}>
                        {!diaCompleto && (
                          <input type="checkbox" checked={true}
                            onChange={() => setHorario(h => ({ ...h, [hora.id]: { ...h[hora.id], incluida: false } }))}
                            style={{ width: 16, height: 16 }} />
                        )}
                        <span style={{ fontSize: 13, fontWeight: 700, color: '#1e3a5f', minWidth: 70 }}>{hora.label}</span>
                        <span style={{ fontSize: 12, fontWeight: 700, color: colorText, backgroundColor: 'white', padding: '3px 10px', borderRadius: 20, border: `1px solid ${colorBorder}` }}>{labelTipo}{avisoTarde}</span>
                        {val.grupo && <span style={{ fontSize: 12, backgroundColor: '#e0e7ff', color: '#3730a3', padding: '3px 10px', borderRadius: 20, fontWeight: 700 }}>{val.grupo}{val.materia ? ` · ${val.materia}` : ''}</span>}
                      </div>
                      {val.tipo === 'clase' && (
                        <div style={{ padding: '10px 14px', borderTop: '1px solid #eee', backgroundColor: '#fffbeb' }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: '#1e40af', marginBottom: 6 }}>📝 Tarea para {val.grupo}{val.materia ? ` (${val.materia})` : ''} (recomendada)</div>
                          <textarea value={val.instrucciones || ''} onChange={e => setInstrucciones(hora.id, e.target.value)} placeholder="Ej: Página 45, ejercicios 1-5..." rows={2} style={{ width: '100%', padding: '8px 10px', borderRadius: 7, border: `1.5px solid ${!val.instrucciones?.trim() && !numAdjuntos(val) ? '#fca5a5' : '#ddd'}`, fontSize: 12, boxSizing: 'border-box', resize: 'vertical', marginBottom: 8 }} />
                          <AdjuntosTarea previos={val.adjPrevios || []} nuevos={val.adjNuevos || []}
                            onCambio={({ previos, nuevos }) => setHorario(h => ({ ...h, [hora.id]: { ...h[hora.id], adjPrevios: previos, adjNuevos: nuevos } }))} />
                        </div>
                      )}
                    </div>
                  );
                }

                // ===== VISTA MANUAL =====
                return (
                  <div key={hora.id} style={{ borderRadius: 10, border: `1.5px solid ${val ? (val.tipo === 'clase' ? '#fbbf24' : '#93c5fd') : '#e0e0e0'}`, marginBottom: 8, overflow: 'hidden' }}>
                    {/* FILA PRINCIPAL */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', backgroundColor: val ? (val.tipo === 'clase' ? '#fffbeb' : '#eff6ff') : 'white' }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: azul, minWidth: 60 }}>{hora.label}</span>
                      <div style={{ display: 'flex', gap: 6, flex: 1 }}>
                        {!esRecreo && (
                          <button onClick={() => val?.tipo === 'clase' ? limpiarHora(hora.id) : setHoraTipo(hora.id, 'clase')}
                            style={{ padding: '5px 12px', borderRadius: 7, border: `1.5px solid ${val?.tipo === 'clase' ? '#fbbf24' : '#e0e0e0'}`, backgroundColor: val?.tipo === 'clase' ? '#fef3c7' : 'white', color: val?.tipo === 'clase' ? '#92400e' : '#555', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>
                            📚 Clase
                          </button>
                        )}
                        <button onClick={() => val?.tipo === 'guardia' ? limpiarHora(hora.id) : setHoraTipo(hora.id, 'guardia')}
                          style={{ padding: '5px 12px', borderRadius: 7, border: `1.5px solid ${val?.tipo === 'guardia' ? '#93c5fd' : '#e0e0e0'}`, backgroundColor: val?.tipo === 'guardia' ? '#dbeafe' : 'white', color: val?.tipo === 'guardia' ? '#1e40af' : '#555', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>
                          🛡️ Guardia
                        </button>
                        {!esRecreo && (
                          <button onClick={() => val?.tipo === 'complementaria' ? limpiarHora(hora.id) : setHoraTipo(hora.id, 'complementaria')}
                            style={{ padding: '5px 12px', borderRadius: 7, border: `1.5px solid ${val?.tipo === 'complementaria' ? '#a78bfa' : '#e0e0e0'}`, backgroundColor: val?.tipo === 'complementaria' ? '#ede9fe' : 'white', color: val?.tipo === 'complementaria' ? '#6d28d9' : '#555', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>
                            📋 Complementaria
                          </button>
                        )}
                      </div>
                      {val && <button onClick={() => limpiarHora(hora.id)} style={{ background: 'none', border: 'none', color: '#ccc', fontSize: 18, cursor: 'pointer' }}>✕</button>}
                    </div>

                    {/* SELECTOR DE GRUPO */}
                    {esEditando && val && (
                      <div style={{ padding: '12px 14px', backgroundColor: '#f8f8f8', borderTop: '1px solid #eee' }}>
                        {!etapaSeleccionada ? (
                          <div>
                            <div style={{ fontSize: 12, fontWeight: 600, color: '#666', marginBottom: 8 }}>Selecciona la etapa:</div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                              {Object.keys(ETAPAS).filter(e => val.tipo === 'guardia' ? e === 'GUARDIA' : e !== 'GUARDIA').map(etapa => (
                                <button key={etapa} onClick={() => setEtapaSeleccionada(etapa)} style={{ padding: '6px 14px', borderRadius: 7, border: '1.5px solid #ddd', backgroundColor: 'white', cursor: 'pointer', fontSize: 13, fontWeight: 600, color: azul }}>
                                  {etapa}
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <button onClick={() => setEtapaSeleccionada('')} style={{ fontSize: 12, color: '#888', background: 'none', border: 'none', cursor: 'pointer', marginBottom: 8 }}>← Cambiar etapa</button>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                              {ETAPAS[etapaSeleccionada].map(g => (
                                <button key={g} onClick={() => setGrupo(hora.id, g)} style={{ padding: '6px 12px', borderRadius: 7, border: '1.5px solid #ddd', backgroundColor: 'white', cursor: 'pointer', fontSize: 12, color: '#333', fontWeight: 500 }}>
                                  {g}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* GRUPO SELECCIONADO + TAREA */}
                    {val && val.grupo && !esEditando && (
                      <div style={{ padding: '10px 14px', borderTop: '1px solid #eee', backgroundColor: '#fafafa' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: val.tipo === 'clase' ? 10 : 0 }}>
                          <span style={{ fontSize: 12, backgroundColor: '#e0e7ff', color: '#3730a3', padding: '3px 10px', borderRadius: 20, fontWeight: 700 }}>{val.grupo}</span>
                          <button onClick={() => { setHoraEditando(hora.id); setEtapaSeleccionada(''); }} style={{ fontSize: 11, color: '#888', background: 'none', border: 'none', cursor: 'pointer' }}>Cambiar</button>
                        </div>

                        {/* TAREA (solo para clase) */}
                        {val.tipo === 'clase' && (
                          <div>
                            <div style={{ fontSize: 11, fontWeight: 700, color: '#1e40af', marginBottom: 6 }}>📝 Tarea para el alumnado (recomendada)</div>
                            <textarea value={val.instrucciones || ''} onChange={e => setInstrucciones(hora.id, e.target.value)} placeholder="Ej: Página 45, ejercicios 1-5. Copiar en el cuaderno..." rows={2} style={{ width: '100%', padding: '8px 10px', borderRadius: 7, border: `1.5px solid ${!val.instrucciones?.trim() && !numAdjuntos(val) ? '#fca5a5' : '#ddd'}`, fontSize: 12, boxSizing: 'border-box', resize: 'vertical', marginBottom: 8 }} />
                            <AdjuntosTarea previos={val.adjPrevios || []} nuevos={val.adjNuevos || []}
                            onCambio={({ previos, nuevos }) => setHorario(h => ({ ...h, [hora.id]: { ...h[hora.id], adjPrevios: previos, adjNuevos: nuevos } }))} />
                          </div>
                        )}
                      </div>
                    )}

                    {/* GRUPO SIN SELECCIONAR AÚN */}
                    {val && !val.grupo && !esEditando && (
                      <div style={{ padding: '8px 14px', borderTop: '1px solid #eee', fontSize: 12, color: '#888' }}>
                        <button onClick={() => { setHoraEditando(hora.id); setEtapaSeleccionada(val.tipo === 'guardia' ? 'GUARDIA' : ''); }} style={{ color: '#1e40af', fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', fontSize: 12 }}>
                          + Seleccionar grupo →
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
                </div>
              )}

              {/* ===== AUSENCIA CORTA: horario hora por hora ===== */}
              {gruposUnicos.length === 0 && (
                <div style={{ marginBottom: 20 }}>

              </div>
              )}

            {/* ENLACE MANUAL */}
            {gruposUnicos.length === 0 && Object.values(horario).some(h => h.precargado) && (
              <div style={{ textAlign: 'center', marginBottom: 16 }}>
                <button onClick={() => setHorario({})} style={{ background: 'none', border: 'none', color: '#aaa', fontSize: 12, cursor: 'pointer', textDecoration: 'underline' }}>
                  ¿Tu horario no es correcto? Rellenar manualmente
                </button>
              </div>
            )}

            {/* BOTÓN ENVIAR */}
            <button onClick={enviar} disabled={enviando || !!(fechaInicio && problemaFechas(fechaInicio, fechaFin))} style={{ width: '100%', padding: 14, borderRadius: 10, border: 'none', backgroundColor: (fechaInicio && problemaFechas(fechaInicio, fechaFin)) ? '#9ca3af' : (editandoId ? '#1e40af' : '#7c2d12'), color: 'white', fontWeight: 800, fontSize: 15, cursor: (enviando || (fechaInicio && problemaFechas(fechaInicio, fechaFin))) ? 'not-allowed' : 'pointer', opacity: enviando ? 0.7 : 1 }}>
              {enviando ? '⏳ Guardando...' : (editandoId ? '💾 Guardar cambios' : '🏥 Notificar ausencia')}
            </button>
          </div>
        )}

        {/* ===== HISTORIAL ===== */}
        {vista === 'historial' && (
          <div>
            {cargando ? (
              <div style={{ textAlign: 'center', padding: 40, color: '#888' }}>Cargando...</div>
            ) : historial.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 40, color: '#888' }}>
                <div style={{ fontSize: 40, marginBottom: 10 }}>🏥</div>
                <div>No has notificado ninguna ausencia</div>
              </div>
            ) : historial.map(a => {
              const est = ESTADOS[a.estado] || ESTADOS.pendiente;
              const dias = diasParaJustificar(a.fecha_inicio);
              const horas = Array.isArray(a.horas) ? a.horas : [];
              return (
                <div key={a.id} style={{ backgroundColor: 'white', borderRadius: 12, padding: 16, marginBottom: 12, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', borderLeft: `4px solid ${est.color}` }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 15, color: azul }}>
                        {!a.fecha_fin
                          ? `Desde el ${new Date(a.fecha_inicio + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })} · hasta el alta`
                          : a.fecha_inicio === a.fecha_fin
                          ? new Date(a.fecha_inicio + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })
                          : `${new Date(a.fecha_inicio + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} — ${new Date(a.fecha_fin + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })}`}
                      </div>
                      <div style={{ fontSize: 12, color: '#888', marginTop: 2 }}>
{a.tipo === 'prevista' ? '📆 Prevista' : '🚨 Imprevista'}
                        {a.subtipo && ` · ${etiquetaMotivo(a.subtipo)}`}
                        {` · ${horas.length} hora${horas.length !== 1 ? 's' : ''} afectada${horas.length !== 1 ? 's' : ''}`}
                      </div>
                      <div style={{ fontSize: 13, color: '#555', marginTop: 4 }}>{a.motivo}</div>
                    </div>
                    <span style={{ padding: '4px 10px', borderRadius: 20, backgroundColor: est.bg, color: est.color, fontWeight: 700, fontSize: 12, whiteSpace: 'nowrap' }}>{est.emoji} {est.label}</span>
                  </div>

                  {/* Horas */}
                  {horas.length > 0 && (
                    <div style={{ marginTop: 10 }}>
                      {horas.map((h, i) => (
                        <div key={i} style={{ marginBottom: 6 }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, padding: '4px 10px', borderRadius: 20, backgroundColor: h.tipo === 'clase' ? '#fef3c7' : h.tipo === 'guardia' ? '#dbeafe' : '#ede9fe', color: h.tipo === 'clase' ? '#92400e' : h.tipo === 'guardia' ? '#1e40af' : '#6d28d9', fontWeight: 600 }}>
                            {h.hora} · {h.grupo || h.tipo}
                          </div>
                          {/* Mostrar tarea e instrucciones para horas de clase */}
                          {h.tipo === 'clase' && (h.instrucciones || adjuntosDe(h).length) && (
                            <div style={{ marginTop: 4, marginLeft: 8, padding: '6px 10px', backgroundColor: '#fffbeb', borderRadius: 7, border: '1px solid #fcd34d', fontSize: 12 }}>
                              {h.instrucciones && <div style={{ color: '#92400e', marginBottom: h.archivo_url ? 4 : 0 }}>📝 {h.instrucciones}</div>}
                              {adjuntosDe(h).map((f, k) => (
                            <a key={k} href={enlaceDocumento(f.url)} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#1e40af', fontWeight: 600, textDecoration: 'none' }}>📎 {f.nombre || 'Archivo'}</a>
                          ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Botón de tareas: siempre, hasta el último día de la ausencia (o si sigue pendiente) */}
                  {(() => {
                    const hoyStr = hoyLocal();
                    const finAusencia = a.fecha_fin || a.fecha_inicio;
                    const puedeEditar = a.estado === 'pendiente' || finAusencia >= hoyStr;
                    if (!puedeEditar) return null;
                    return (
                      <div style={{ marginTop: 10 }}>
                        <button
                          onClick={() => editarAusencia(a)}
                          style={{
                            padding: '8px 16px', borderRadius: 8,
                            border: '1.5px solid #1e40af', backgroundColor: '#eff6ff',
                            color: '#1e40af', fontWeight: 700, fontSize: 13, cursor: 'pointer',
                            display: 'inline-flex', alignItems: 'center', gap: 6,
                          }}
                        >
                          ✏️ Añadir o cambiar tareas
                        </button>
                        <div style={{ fontSize: 11, color: '#6b7280', marginTop: 4 }}>
                          Puedes cambiarlas hasta el mismo día{a.subtipo === 'dld' ? ', también con el DLD ya concedido' : ''}.
                        </div>
                      </div>
                    );
                  })()}

                  {/* Aviso justificación — siempre se puede justificar, aunque
                      haya vencido el plazo: es una obligación del profesorado */}
                  {(a.estado === 'pendiente' || a.estado === 'sin_justificar') && (
                    <div style={{ marginTop: 10 }}>
                      {a.estado === 'sin_justificar' ? (
                        <div style={{ fontSize: 12, color: '#78350f', backgroundColor: '#fef3c7', border: '1px solid #fbbf24', padding: '8px 12px', borderRadius: 7, marginBottom: 8, lineHeight: 1.5 }}>
                          ⏰ <strong>Fuera de plazo.</strong> Puedes justificarla igualmente:
                          quedará registrada la fecha de entrega para que la dirección la valore.
                        </div>
                      ) : dias > 0 ? (
                        <div style={{ fontSize: 12, color: dias <= 1 ? rojo : '#92400e', backgroundColor: dias <= 1 ? '#fee2e2' : '#fef3c7', padding: '6px 12px', borderRadius: 7, marginBottom: 8 }}>
                          ⏰ Te quedan <strong>{dias} día{dias !== 1 ? 's' : ''}</strong> para justificar esta ausencia
                        </div>
                      ) : (
                        <div style={{ fontSize: 12, color: rojo, backgroundColor: '#fee2e2', padding: '6px 12px', borderRadius: 7, marginBottom: 8 }}>
                          ⏰ Plazo vencido — puedes justificarla igualmente
                        </div>
                      )}
                      <button onClick={() => { setAusenciaJustificando(a); setJustTexto(''); setJustArchivos([]); setJustDocsExistentes([]); setModoEdicionJust(false); setJustError(''); setJustProgreso(''); }} style={{ padding: '8px 16px', borderRadius: 8, border: 'none', backgroundColor: verde, color: 'white', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                        📄 Justificar ausencia
                      </button>
                    </div>
                  )}

                  {/* Ya justificada */}
                  {a.estado === 'justificada' && (a.justificacion_texto || justificantesDe(a).length > 0) && (
                    <div style={{ marginTop: 10, padding: '8px 12px', backgroundColor: verdeClaro, borderRadius: 8, fontSize: 13 }}>
                      <strong>Justificación:</strong> {a.justificacion_texto}
                      {justificantesDe(a).map((u, i) => (
                        <a key={i} href={`/api/documento?url=${encodeURIComponent(u)}`} target="_blank" rel="noopener noreferrer" style={{ marginLeft: 8, color: verde, fontWeight: 600 }}>📎 Ver documento{justificantesDe(a).length > 1 ? ` ${i + 1}` : ''}</a>
                      ))}
                      <div style={{ marginTop: 8 }}>
                        <button onClick={() => abrirModificarJustificante(a)} style={{ padding: '6px 12px', borderRadius: 7, border: '1.5px solid #1e40af', backgroundColor: '#eff6ff', color: '#1e40af', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                          ✏️ Modificar justificante
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* MODAL JUSTIFICACIÓN */}
      {ausenciaJustificando && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }} onClick={e => e.target === e.currentTarget && setAusenciaJustificando(null)}>
          <div style={{ backgroundColor: 'white', borderRadius: 14, padding: 24, maxWidth: 500, width: '100%', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontWeight: 800, fontSize: 16, color: azul }}>{modoEdicionJust ? '✏️ Modificar justificante' : '📄 Justificar ausencia'}</div>
              <button onClick={() => setAusenciaJustificando(null)} style={{ background: 'none', border: 'none', fontSize: 22, cursor: 'pointer', color: '#888' }}>✕</button>
            </div>
            <div style={{ fontSize: 13, color: '#888', marginBottom: 16 }}>
              {new Date(ausenciaJustificando.fecha_inicio + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })} · {ausenciaJustificando.motivo}
            </div>
            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 13, fontWeight: 600, color: azul, display: 'block', marginBottom: 6 }}>📝 Explicación</label>
              <textarea value={justTexto} onChange={e => setJustTexto(e.target.value)} placeholder="Explica el motivo justificado de tu ausencia..." rows={4} style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1.5px solid #ddd', fontSize: 13, boxSizing: 'border-box', resize: 'vertical' }} />
            </div>
            <div style={{ marginBottom: 14 }}>
              {justDocsExistentes.length > 0 && (
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 12, color: '#888', marginBottom: 5 }}>Ya subidos:</div>
                  {justDocsExistentes.map((u, i) => (
                    <div key={u + i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', backgroundColor: verdeClaro, border: '1px solid #bbf7d0', borderRadius: 8, marginTop: 6 }}>
                      <a href={`/api/documento?url=${encodeURIComponent(u)}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12.5, color: verde, fontWeight: 600, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        📎 Ver documento {justDocsExistentes.length > 1 ? i + 1 : ''}
                      </a>
                      <button onClick={() => quitarDocExistente(i)} disabled={enviandoJust}
                        title="Quitar este documento"
                        style={{ background: 'none', border: 'none', color: '#aaa', fontSize: 15, cursor: 'pointer' }}>✕</button>
                    </div>
                  ))}
                </div>
              )}
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderRadius: 8, border: '2px dashed #93c5fd', backgroundColor: '#f0f7ff', color: '#1e40af', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                <span style={{ fontSize: 20 }}>📎</span>
                <span>{justArchivos.length === 0 ? 'Adjuntar justificante' : 'Añadir otro'}</span>
                <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.doc,.docx"
                  onChange={e => { anadirJustificantes(e.target.files); e.target.value = ''; }}
                  style={{ display: 'none' }} />
              </label>
              <div style={{ fontSize: 11.5, color: '#888', marginTop: 5 }}>
                Puedes adjuntar varios. Las fotos se reducen solas antes de enviarlas.
              </div>

              {justArchivos.map((f, i) => (
                <div key={f.name + f.size} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', backgroundColor: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, marginTop: 7 }}>
                  <span>{f.type?.startsWith('image/') ? '🖼️' : '📄'}</span>
                  <span style={{ fontSize: 12.5, color: verde, fontWeight: 600, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {f.name}
                  </span>
                  <span style={{ fontSize: 11, color: '#999' }}>
                    {f.size > 1048576 ? `${(f.size / 1048576).toFixed(1)} MB` : `${Math.round(f.size / 1024)} KB`}
                  </span>
                  <button onClick={() => quitarJustificante(i)} disabled={enviandoJust}
                    title="Quitar este archivo"
                    style={{ background: 'none', border: 'none', color: '#aaa', fontSize: 15, cursor: 'pointer' }}>✕</button>
                </div>
              ))}
            </div>

            {justError && (
              <div style={{ padding: '10px 13px', borderRadius: 8, backgroundColor: '#fef2f2', border: '1.5px solid #fca5a5', color: '#991b1b', fontSize: 12.5, fontWeight: 600, marginBottom: 14, lineHeight: 1.5 }}>
                ⚠️ {justError}
              </div>
            )}

            <button onClick={justificar} disabled={enviandoJust} style={{ width: '100%', padding: 13, borderRadius: 9, border: 'none', backgroundColor: verde, color: 'white', fontWeight: 800, fontSize: 15, cursor: enviandoJust ? 'not-allowed' : 'pointer', opacity: enviandoJust ? 0.7 : 1 }}>
              {enviandoJust ? `⏳ ${justProgreso || 'Enviando…'}` : modoEdicionJust ? '✅ Guardar cambios' : '✅ Enviar justificación'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

'use client';
export const dynamic = 'force-dynamic';

import { useState, useEffect, useRef } from 'react';
import { adjuntosDe, enlaceDocumento } from '@/lib/adjuntos';
import EditarHorasAusencia from '@/components/EditarHorasAusencia';
import EditarTareasAusencia from '@/components/EditarTareasAusencia';
import IncorporarAusencia from '@/components/IncorporarAusencia';
import { hoyLocal } from '@/lib/fechas';
import { MOTIVOS_AUSENCIA, MOTIVOS_MAP, etiquetaMotivo, tipoDeMotivo, computaComoFalta } from '@/lib/motivosAusencia';
import EscenarioDia from '@/components/EscenarioDia';
import { consulta } from '@/lib/consulta';
import PanelBajas from './PanelBajas';
import { problemaFechas } from '@/lib/validarFechas';
const verde = '#1e6b2e';
const azul = '#1e3a5f';
const rojo = '#991b1b';
const naranja = '#7c2d12';

const HORAS = [
  { id: '1', label: '1ª hora' },
  { id: '2', label: '2ª hora' },
  { id: '3', label: '3ª hora' },
  { id: 'recreo', label: 'Recreo', soloGuardia: true },
  { id: '4', label: '4ª hora' },
  { id: '5', label: '5ª hora' },
  { id: '6', label: '6ª hora' },
];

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
  pendiente:      { label: 'Pendiente',     bg: '#fef3c7', color: '#92400e', emoji: '⏳' },
  justificada:    { label: 'Justificada',   bg: '#d1fae5', color: '#065f46', emoji: '✅' },
  sin_justificar: { label: 'Sin justif.',   bg: '#fee2e2', color: '#991b1b', emoji: '❌' },
};

export default function GestionAusencias() {
  const [nombre, setNombre] = useState('');
  /**
   * Se puede entrar directamente a una pestaña desde otra pantalla, con
   * /gestion/ausencias?vista=bajas.
   *
   * Esto SIEMPRE tiene que arrancar en 'lista' y cambiar después, en un
   * useEffect. Leer la URL directamente en el useState (como estaba)
   * hace que el servidor, que no ve la URL real de la pestaña del
   * navegador, renderice siempre 'lista', mientras que el navegador
   * calcula 'bajas' o 'manual' desde el primer instante: React compara
   * las dos versiones al hidratar, no coinciden, y la página entera se
   * rompe. Cambiarlo en un efecto ocurre DESPUÉS de que la primera
   * versión ya coincidió con la del servidor, así que no hay nada que
   * comparar mal.
   */
  const [vista, setVista] = useState('lista');
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get('vista');
    if (['lista', 'manual', 'escenario', 'bajas'].includes(v)) setVista(v);
  }, []);
  const [fechaEscenario, setFechaEscenario] = useState(hoyLocal());
  const [ausencias, setAusencias] = useState([]);
  const [profesores, setProfesores] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [cargandoHorario, setCargandoHorario] = useState(false);
  const turnoHorario = useRef(0);   // última petición de horario
  const [horario, setHorario] = useState({});
  const [mensaje, setMensaje] = useState(null);

  // Filtros
  const [filtroEstado, setFiltroEstado] = useState('todos');
  const [filtroProfesor, setFiltroProfesor] = useState('');
  const [filtroFechaDesde, setFiltroFechaDesde] = useState('');
  // DLD aprobados: el informe para la Delegación los incluye como «día completo»
  const [dldAprobados, setDldAprobados] = useState([]);
  const [periodoInforme, setPeriodoInforme] = useState(null);   // ventana para elegir el periodo
  const [editandoHoras, setEditandoHoras] = useState(null);
  const [incorporando, setIncorporando] = useState(null);
  const [editandoTareas, setEditandoTareas] = useState(null);
  const [filtroFechaHasta, setFiltroFechaHasta] = useState('');
  const [filtroJustificado, setFiltroJustificado] = useState('todos'); // 'todos' | 'justificado' | 'pendiente'
  const [filtroCategoria, setFiltroCategoria] = useState('todos');

  // Modal justificación
  const [ausenciaGestion, setAusenciaGestion] = useState(null);
  const [comentarioJust, setComentarioJust] = useState('');
  const [obsDirectivo, setObsDirectivo] = useState('');
  const [procesando, setProcesando] = useState(false);

  // Formulario manual
  const [profesorSeleccionado, setProfesorSeleccionado] = useState('');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  // Corregir en el sitio las fechas rotas de una ausencia ya guardada
  const [corrigiendo, setCorrigiendo] = useState(null);   // { id, ini, fin }
  const [motivo, setMotivo] = useState('');
  const [, setTipo] = useState('imprevista');
  const [subtipo, setSubtipo] = useState('');
  const [horaEditando, setHoraEditando] = useState(null);
  const [etapaSeleccionada, setEtapaSeleccionada] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [bajaProlongada, setBajaProlongada] = useState(false);
  // Mismo mecanismo que en el formulario del profesorado para las
  // ausencias de varios días: la tarea se deja por módulo/grupo. Para
  // un solo día, esta pantalla ya dejaba marcar y desmarcar cada hora
  // con los botones de abajo (pulsar de nuevo un tipo ya activo lo quita).
  const [gruposUnicos, setGruposUnicos] = useState([]);
  const [tareasBloque, setTareasBloque] = useState({});

  /**
   * Quién puede entrar aquí YA lo decide el servidor: el middleware
   * comprueba la cookie firmada antes de dejar pasar a nadie a
   * /gestion/*. Esto de aquí era una segunda comprobación, con
   * sessionStorage, que depende de la PESTAÑA — se vacía al abrir una
   * pestaña nueva o al reabrir la app instalada, aunque la sesión de
   * verdad (la cookie, que dura 12 horas) siga siendo válida.
   *
   * Si alguien entraba directamente aquí sin pasar antes por /profesor
   * en esa misma pestaña, esta comprobación lo mandaba de vuelta al
   * login aunque su sesión fuera perfectamente válida — es lo que
   * pasaba al abrir la app instalada o un enlace directo.
   *
   * Ahora esto solo rellena el nombre para el saludo, sin bloquear
   * nada: si de verdad no hay sesión válida, cargarTodo() lo va a saber
   * porque el servidor le devuelve 401, y de eso ya se encarga el
   * propio fetch.
   */
  useEffect(() => {
    setNombre(sessionStorage.getItem('profesor_nombre') || '');
    cargarTodo();
  }, []);

  async function cargarTodo() {
    setCargando(true);
    // El único "no tienes sesión" que vale es el que dice el servidor:
    // un 401 de verdad, no una lectura de sessionStorage.
    const respAusencias = await fetch('/api/ausencias');
    if (respAusencias.status === 401) {
      window.location.href = '/login';
      return;
    }
    const [{ data: aus }, { data: profs }] = await Promise.all([
      respAusencias.json().then(d => ({ data: d.ausencias || [] })),
      consulta('profesores').select('id, nombre, apellidos, departamento').eq('estado', 'activo').order('apellidos'),
    ]);
    setAusencias(aus || []);
    setProfesores(profs || []);
    setCargando(false);

    // DLD aprobados, para el informe. Si falla, el informe sale igual sin ellos.
    try {
      const rd = await fetch('/api/dld');
      const dd = await rd.json();
      setDldAprobados((dd.solicitudes || []).filter(d => d.estado === 'aprobada'));
    } catch { setDldAprobados([]); }
  }

  function mostrarMensaje(texto, tipo) {
    setMensaje({ texto, tipo });
    setTimeout(() => setMensaje(null), 5000);
  }

  // ===== FILTROS =====
  const ausenciasFiltradas = ausencias.filter(a => {
    if (filtroEstado !== 'todos' && a.estado !== filtroEstado) return false;
    if (filtroProfesor && !a.profesor_nombre?.toLowerCase().includes(filtroProfesor.toLowerCase())) return false;
    if (filtroFechaDesde && a.fecha_inicio < filtroFechaDesde) return false;
    if (filtroFechaHasta && a.fecha_inicio > filtroFechaHasta) return false;
    return true;
  });

  // Los DLD y las extraescolares se registran para el cuadrante de
  // guardias, pero no son faltas: no entran en estos recuentos.
  const soloFaltas = ausencias.filter(a => !a.subtipo || computaComoFalta(a.subtipo));


  // ===== MÉTRICAS DEL DASHBOARD =====
  const hoyStr = hoyLocal();
  const dashboard = {
    ausentesHoy: ausencias.filter(a => {
      const ini = a.fecha_inicio;
      const fin = a.fecha_fin || a.fecha_inicio;
      return ini <= hoyStr && hoyStr <= fin;
    }).length,
    bajasActivas: ausencias.filter(a => {
      const esBaja = a.categoria === 'baja_sin_sustituto' || a.categoria === 'baja_indefinida';
      const fin = a.fecha_fin;
      // Activa: es baja y (no tiene fecha fin O la fecha fin es futura)
      return esBaja && (!fin || fin >= hoyStr);
    }).length,
    pendientesJustificar: soloFaltas.filter(a => !a.justificado && a.estado !== 'justificada').length,
    fueraDePlazo: soloFaltas.filter(a => {
      if (a.justificado || a.estado === 'justificada') return false;
      if (!a.created_at) return false;
      const limite = new Date(a.created_at);
      limite.setDate(limite.getDate() + 3);
      return new Date() > limite;
    }).length,
  };

  // ===== INFORME INDIVIDUAL PARA LA DELEGACIÓN =====

  /**
   * Los justificantes son datos médicos: no se enlazan directamente al
   * almacén, sino que pasan por el servidor, que comprueba permisos y
   * devuelve un enlace que caduca en un minuto.
   */
  function urlDescarga(url, ausencia) {
    if (!url) return '';
    const ext = (url.split('.').pop() || 'pdf').split('?')[0];
    const nombre = `justificante_${(ausencia?.profesor_nombre || 'profesor').replace(/[^a-zA-Z0-9]/g, '_')}_${ausencia?.fecha_inicio || ''}.${ext}`;
    return `/api/documento?url=${encodeURIComponent(url)}&descargar=${encodeURIComponent(nombre)}`;
  }

  /**
   * Los justificantes de una ausencia.
   *
   * Desde que se pueden adjuntar varios, van en 'justificacion_urls'. Las
   * ausencias registradas antes tienen uno solo en 'justificacion_url':
   * se siguen leyendo igual, así que no se pierde ninguno.
   */
  function justificantesDe(a) {
    const varios = Array.isArray(a?.justificacion_urls) ? a.justificacion_urls.filter(Boolean) : [];
    if (varios.length > 0) return varios;
    return a?.justificacion_url ? [a.justificacion_url] : [];
  }

  /** Ver el documento sin descargarlo */
  function urlVer(url) {
    if (!url) return '';
    return `/api/documento?url=${encodeURIComponent(url)}`;
  }

  /**
   * INFORME MENSUAL PARA LA DELEGACIÓN
   *
   * Antes esto salía como CSV pelado, que no es presentable ante la
   * Administración. Ahora genera un documento con la cabecera del
   * centro, un resumen por profesor, el detalle de cada ausencia y pie
   * de firma para el secretario y el director.
   *
   * Se abre en una ventana con botón de imprimir: desde ahí se guarda
   * como PDF con "Guardar como PDF" del propio navegador.
   */
  /**
   * INFORME MENSUAL PARA LA DELEGACIÓN
   *
   * Reforma pedida por José María (13 sept.):
   * - Detalle agrupado por meses.
   * - Dentro del mes, ordenado por apellidos del profesor y por fecha.
   * - Se quita la columna «Tipo».
   * - En lugar del NÚMERO de horas de clase, sale QUÉ horas: 1ª, 2ª, 3ª,
   *   4ª, 5ª, 6ª o «día completo» cuando marca todas.
   * - Columna con enlace al justificante.
   * - Los DLD entran en este listado.
   * - Un botón «Tramitación en Delphos» por fila, para dejar constancia
   *   de que se ha subido allí. Se marca localmente en el navegador: al
   *   generar el informe se recuerda lo tramitado la última vez.
   *
   * La descarga masiva de justificantes en zip la sirve el servidor y
   * se lanza desde el propio informe.
   */
  function generarInformeMensual(lista, rango = {}) {
    // Periodo elegido en la ventana; si no, los filtros de la lista
    const rDesde = rango.desde ?? filtroFechaDesde;
    const rHasta = rango.hasta ?? filtroFechaHasta;
    if (!lista || lista.length === 0) {
      mostrarMensaje('No hay ausencias en el periodo seleccionado', 'error');
      return;
    }

    const fmt = f => f ? new Date(f + 'T12:00:00').toLocaleDateString('es-ES',
      { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
    const mesLargo = c => new Date(c + '-01T12:00:00').toLocaleDateString('es-ES',
      { month: 'long', year: 'numeric' });

    // Los DLD también van en el informe, como pide José María.
    // Con los mismos filtros que el resto del informe (fechas y profesor).
    const fichaDe = id => profesores.find(p => p.id === id) || {};
    const dld = (Array.isArray(dldAprobados) ? dldAprobados : [])
      .filter(d => d.fecha_solicitada
        && (!rDesde || d.fecha_solicitada >= rDesde)
        && (!rHasta || d.fecha_solicitada <= rHasta)
        && (!filtroProfesor || (d.profesor_nombre || '').toLowerCase().includes(filtroProfesor.toLowerCase())))
      .map(d => ({
        id: 'dld-' + d.id,
        fecha_inicio: d.fecha_solicitada, fecha_fin: d.fecha_solicitada,
        profesor_nombre: d.profesor_nombre,
        apellidos: fichaDe(d.profesor_id).apellidos || '',
        nombre: fichaDe(d.profesor_id).nombre || d.profesor_nombre || '',
        departamento: fichaDe(d.profesor_id).departamento || '—',
        motivo: 'Día de libre disposición',
        estado: 'justificada',
        horas: [], // los DLD se cuentan como día completo
        justificacion_urls: [], subtipo: null,
        esDLD: true,
        tramitado: !!d.tramitado,
        tramitado_obs: d.tramitado_obs || '',
      }));
    // Las ausencias normales solo traen profesor_id y profesor_nombre —
    // los apellidos hay que sacarlos de su ficha para poder agrupar y
    // ordenar por apellidos (lo que pide Elena). Los DLD ya vienen con
    // apellidos puestos arriba.
    const ausEnriquecidas = lista.map(a => ({
      ...a,
      apellidos: a.apellidos || fichaDe(a.profesor_id).apellidos || '',
      nombre: a.nombre || fichaDe(a.profesor_id).nombre || '',
    }));
    const todo = [...ausEnriquecidas, ...dld];

    // ── Qué horas de clase se perdieron, en texto ──
    // Si el profesor tiene 6 horas y marcó las 6, sale «día completo»;
    // si marcó algunas, salen enumeradas: «1ª, 3ª, 5ª».
    const nombreHora = h => (h.hora || h.hora_id || '')
      .toString().replace(/a$/i, 'ª').replace(/^r$/i, 'Recreo');
    const horasClase = a => {
      const c = (a.horas || []).filter(h => h.tipo === 'clase');
      if (a.esDLD) return 'Día completo';
      if (!c.length) return '—';
      const dias = new Set(c.map(h => h.dia || h.fecha).filter(Boolean));
      if (dias.size > 1) return `${c.length} clases · varios días`;
      return c.map(nombreHora).join(', ');
    };

    // ── Agrupar por mes ──
    const porMes = {};
    todo.forEach(a => {
      const clave = (a.fecha_inicio || '').slice(0, 7);
      if (!clave) return;
      (porMes[clave] = porMes[clave] || []).push(a);
    });
    const meses = Object.keys(porMes).sort();

    // Las ausencias registradas con el formulario antiguo guardan el
    // justificante en 'justificacion_url' (uno solo), no en el array
    // 'justificacion_urls'. Si no se mira esa columna también, el
    // documento existe pero el informe lo da por no subido.
    const urlsDe = a => {
      const varios = Array.isArray(a.justificacion_urls) ? a.justificacion_urls.filter(Boolean) : [];
      if (varios.length > 0) return varios;
      return a.justificacion_url ? [a.justificacion_url] : [];
    };

    const filaDetalle = a => {
      const nombre = (a.apellidos || '') + ', ' + (a.nombre || a.profesor_nombre || '');
      const urls = urlsDe(a);
      const just = a.estado === 'justificada' ? '<span class="ok">Sí</span>'
                 : a.estado === 'sin_justificar' ? '<span class="rojo">No</span>'
                 : '<span class="pend">Pendiente</span>';
      const enlaces = urls.length
        ? urls.map((u, i) => `<a href="${location.origin}/api/documento?url=${encodeURIComponent(u)}" target="_blank" rel="noopener">📎${urls.length > 1 ? (i + 1) : ''}</a>`).join(' ')
        : a.justificantes_eliminados_en
          ? `<span title="Justificante eliminado del servidor el ${fmt(a.justificantes_eliminados_en)}">🗑️ Eliminado</span>`
          : '—';
      const yaTram = a.tramitado ? 'checked' : '';
      const idAt = String(a.id).replace(/"/g, '&quot;');
      const obsAt = (a.tramitado_obs || '').replace(/"/g, '&quot;');
      return `
      <tr>
        <td>${nombre.replace(/^,\s*/, '').replace(/,\s*$/, '') || '—'}</td>
        <td>${fmt(a.fecha_inicio)}${a.fecha_fin && a.fecha_fin !== a.fecha_inicio ? ' a ' + fmt(a.fecha_fin) : ''}</td>
        <td>${(a.motivo || '—').replace(/</g, '&lt;')}</td>
        <td>${horasClase(a)}</td>
        <td class="c">${just}</td>
        <td class="c">${enlaces}</td>
        <td class="c">
          <label><input type="checkbox" data-id="${idAt}" ${yaTram} onchange="marcarTramitado(this)"> Sí</label>
        </td>
        <td>
          <input type="text" class="obs" data-id="${idAt}" value="${obsAt}" placeholder="…"
            onblur="guardarObservacion(this)" onkeydown="if(event.key==='Enter')this.blur()">
        </td>
      </tr>`;
    };

    const mesActual = hoyLocal().slice(0, 7);
    const bloquesMes = meses.map(clave => {
      // Orden pedido por Elena: alfabético por apellidos y nombre, y
      // dentro de cada profesor, todas sus ausencias seguidas por fecha
      // — nunca por fecha primero, que es lo que las mezclaba.
      const delMes = porMes[clave].slice().sort((a, b) =>
        (a.apellidos || '').localeCompare(b.apellidos || '', 'es')
        || (a.nombre || '').localeCompare(b.nombre || '', 'es')
        || (a.fecha_inicio || '').localeCompare(b.fecha_inicio || ''));
      // #247: borrar del servidor los justificantes del mes. Solo en
      // meses ya terminados y si queda alguno por borrar.
      const conDocs = delMes.filter(a => !a.esDLD && urlsDe(a).length > 0).length;
      const botonBorrar = clave < mesActual && conDocs > 0
        ? `<button class="btn btn-borrar" onclick="eliminarJustificantes('${clave}', ${JSON.stringify(mesLargo(clave)).replace(/"/g, '&quot;')}, this)">🗑️ Eliminar justificantes del mes</button>`
        : '';
      return `
      <h2>${mesLargo(clave)} <span class="mes-total">· ${delMes.length} ausencias</span>${botonBorrar}</h2>
      <table>
        <thead><tr>
          <th>Profesor/a</th><th>Fecha</th><th>Motivo</th><th>Horas de clase</th>
          <th class="c">Justif.</th><th class="c">Documento</th><th class="c">Tramitado</th><th>Observaciones</th>
        </tr></thead>
        <tbody>${delMes.map(filaDetalle).join('')}</tbody>
      </table>`;
    }).join('');

    // ── Descarga masiva de justificantes ──
    // El servidor arma el zip con los justificantes del rango que se
    // esté viendo, renombrados: «Apellidos, Nombre - DD-MM».
    const fechas = todo.map(a => a.fecha_inicio).filter(Boolean).sort();
    const desde = rDesde || fechas[0] || '';
    const hasta = rHasta || (todo.map(a => a.fecha_fin || a.fecha_inicio).filter(Boolean).sort().pop()) || '';

    const hoy = new Date().toLocaleDateString('es-ES',
      { day: 'numeric', month: 'long', year: 'numeric' });

    const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
<title>Informe de ausencias — IES Gregorio Prieto</title>
<style>
  @page { size: A4; margin: 18mm 14mm; }
  body { font-family: Arial, Helvetica, sans-serif; margin: 0; padding: 28px; color: #1a1a1a; font-size: 12px; }
  .header { background: #1e3a5f; color: white; padding: 20px 24px; border-radius: 8px; margin-bottom: 20px; }
  .header h1 { margin: 0 0 4px; font-size: 19px; }
  .header p { margin: 2px 0; opacity: .9; font-size: 12px; }
  .barra { display: flex; gap: 8px; margin: 10px 0 18px; flex-wrap: wrap; }
  .btn { padding: 9px 14px; border-radius: 6px; border: none; font-size: 12.5px; font-weight: 700;
    cursor: pointer; text-decoration: none; display: inline-block; }
  .btn-p { background: #1e3a5f; color: white; }
  .btn-s { background: white; color: #1e3a5f; border: 1.5px solid #1e3a5f; }
  h2 { font-size: 14px; color: #1e3a5f; margin: 22px 0 8px; padding-bottom: 5px; border-bottom: 2px solid #dbeafe; text-transform: capitalize; }
  h2 .mes-total { font-weight: 500; font-size: 12px; color: #666; }
  .btn-borrar { float: right; background: white; color: #991b1b; border: 1.5px solid #991b1b;
    padding: 4px 10px; font-size: 11.5px; text-transform: none; }
  table { width: 100%; border-collapse: collapse; font-size: 11.5px; margin-bottom: 12px; }
  th { background: #1e3a5f; color: white; text-align: left; padding: 7px 8px; font-size: 11px; }
  td { padding: 6px 8px; border-bottom: 1px solid #e8e8e8; vertical-align: top; }
  tr:nth-child(even) td { background: #fafbfc; }
  .c { text-align: center; }
  .ok { color: #065f46; font-weight: 700; }
  .rojo { color: #991b1b; font-weight: 700; }
  .pend { color: #92400e; font-weight: 700; }
  a { color: #1e3a5f; }
  input[type=checkbox] { transform: scale(1.15); margin-right: 4px; }
  input.obs { width: 100%; box-sizing: border-box; border: 1px solid #ddd; border-radius: 4px;
    padding: 4px 6px; font-size: 11px; font-family: inherit; }
  input.obs:focus { border-color: #1e3a5f; outline: none; }
  @media print {
    .barra { display: none; }
    a { color: #1a1a1a; text-decoration: none; }
    input.obs { border: none; padding: 0; }
  }
</style></head><body>

<div class="header">
  <h1>Informe de ausencias del profesorado</h1>
  <p><strong>IES Gregorio Prieto</strong> · Valdepeñas</p>
  <p>Periodo: ${desde ? fmt(desde) : '—'} a ${hasta ? fmt(hasta) : '—'} · Emitido el ${hoy}</p>
  <p>${todo.length} ausencias en total (incluye DLD)</p>
</div>

<div class="barra">
  <button class="btn btn-p" onclick="window.print()">🖨️ Imprimir / Guardar PDF</button>
  ${desde && hasta ? `<a class="btn btn-s" href="${location.origin}/api/ausencias/justificantes-zip?desde=${desde}&hasta=${hasta}" target="_blank" rel="noopener">📥 Descargar justificantes (zip)</a>` : ''}
</div>

${bloquesMes || '<p>No hay ausencias en el periodo.</p>'}

<script>
// #247 — Eliminar del servidor los justificantes de un mes, con doble
// confirmación: primero un aviso con las cifras reales que da el
// servidor; después hay que escribir el nombre del mes. El servidor
// vuelve a comprobarlo todo (rol, mes terminado y confirmación).
function eliminarJustificantes(mes, nombreMes, boton) {
  boton.disabled = true;
  fetch('/api/ausencias/justificantes-eliminar?mes=' + mes)
    .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
    .then(function (res) {
      var d = res.d;
      if (!res.ok) { alert(d.error || 'No se ha podido consultar.'); boton.disabled = false; return; }
      if (!d.archivos) { alert('No quedan justificantes en el servidor de ' + nombreMes + '.'); boton.disabled = false; return; }
      var aviso = '⚠️ PRIMERA CONFIRMACIÓN\\n\\n' +
        'Se van a ELIMINAR DEL SERVIDOR ' + d.archivos + ' justificante(s) de ' + d.ausencias +
        ' ausencia(s) de ' + nombreMes + '.\\n\\n' +
        (d.sinTramitar ? '❗ ' + d.sinTramitar + ' de esas ausencias aún NO están marcadas como tramitadas.\\n\\n' : '') +
        'No se puede deshacer y las copias de seguridad no guardan los archivos. ' +
        'Descarga antes el zip si los necesitas.\\n\\n¿Continuar?';
      if (!confirm(aviso)) { boton.disabled = false; return; }
      var escrito = prompt('SEGUNDA CONFIRMACIÓN\\n\\nPara confirmar, escribe el nombre del mes: ' + nombreMes.split(' ')[0]);
      if (escrito === null) { boton.disabled = false; return; }
      var limpio = function (t) { return String(t).toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').trim(); };
      if (limpio(escrito) !== limpio(nombreMes.split(' ')[0])) {
        alert('No coincide. No se ha borrado nada.'); boton.disabled = false; return;
      }
      boton.textContent = 'Eliminando…';
      return fetch('/api/ausencias/justificantes-eliminar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mes: mes, confirmacion: mes }),
      }).then(function (r) { return r.json().then(function (x) { return { ok: r.ok, x: x }; }); })
        .then(function (res2) {
          if (!res2.ok) {
            alert(res2.x.error || 'No se ha podido eliminar.');
            boton.disabled = false; boton.textContent = '🗑️ Eliminar justificantes del mes';
            return;
          }
          alert('✅ Eliminados ' + res2.x.borrados + ' justificante(s) de ' + res2.x.ausencias + ' ausencia(s) de ' + nombreMes + '.\\n\\nLas ausencias siguen justificadas y tramitadas. Vuelve a generar el informe para verlo actualizado.');
          boton.textContent = '✔ Justificantes eliminados';
        });
    })
    .catch(function () { alert('Error de conexión. No se ha borrado nada.'); boton.disabled = false; });
}

// Se guarda en la base de datos (quien lo marca y cuándo), no en el
// navegador: así lo ve igual todo el equipo directivo, lo marque quien
// lo marque y desde donde lo marque. Los DLD van a /api/dld (su id
// lleva el prefijo "dld-" para distinguirlos en esta misma tabla);
// las ausencias, a /api/ausencias.
function marcarTramitado(chk) {
  chk.disabled = true;
  var id = chk.dataset.id;
  var esDld = id.indexOf('dld-') === 0;
  var idReal = esDld ? id.slice(4) : id;
  fetch(esDld ? '/api/dld' : '/api/ausencias', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      accion: 'tramitar',
      id: idReal,
      datos: { tramitado: chk.checked },
    }),
  }).then(function (r) {
    chk.disabled = false;
    if (!r.ok) { chk.checked = !chk.checked; alert('No se ha podido guardar. Inténtalo de nuevo.'); }
  }).catch(function () {
    chk.disabled = false;
    chk.checked = !chk.checked;
    alert('No se ha podido guardar. Inténtalo de nuevo.');
  });
}

// Observaciones de Elena sobre la tramitación. Se guarda al salir del
// campo (o al pulsar Intro), no en cada tecla, e independientemente de
// si la fila está marcada como tramitada o no.
function guardarObservacion(input) {
  var valorOriginal = input.defaultValue;
  var valor = input.value;
  if (valor === valorOriginal) return;
  var id = input.dataset.id;
  var esDld = id.indexOf('dld-') === 0;
  var idReal = esDld ? id.slice(4) : id;
  input.style.opacity = '0.6';
  fetch(esDld ? '/api/dld' : '/api/ausencias', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      accion: 'tramitar',
      id: idReal,
      datos: { observaciones: valor },
    }),
  }).then(function (r) {
    input.style.opacity = '1';
    if (r.ok) { input.defaultValue = valor; }
    else { input.value = valorOriginal; alert('No se ha podido guardar la observación.'); }
  }).catch(function () {
    input.style.opacity = '1';
    input.value = valorOriginal;
    alert('No se ha podido guardar la observación.');
  });
}
</script>
</body></html>`;

    const v = window.open('', '_blank');
    if (!v) { mostrarMensaje('El navegador ha bloqueado la ventana emergente. Permítelas para este sitio.', 'error'); return; }
    v.document.write(html);
    v.document.close();
  }

  function generarInformeAusencia(a) {
    const horas = Array.isArray(a.horas) ? a.horas : [];
    const fmt = f => f ? new Date(f + 'T12:00:00').toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' }) : '—';
    const esImagen = url => /\.(jpe?g|png|gif|webp|heic)$/i.test(url || '');
    const esPdf = url => /\.pdf$/i.test(url || '');
    // El primero, para la vista previa del informe. Los demás se
    // listan debajo con su enlace de descarga.
    const just = justificantesDe(a)[0] || null;
    // Supabase Storage fuerza la descarga con el parámetro ?download=
    // (el atributo download del navegador se ignora entre dominios distintos)
    const nombreArchivo = `justificante_${(a.profesor_nombre || 'profesor').replace(/[^a-zA-Z0-9]/g, '_')}_${a.fecha_inicio || ''}.${(just || '').split('.').pop().split('?')[0] || 'pdf'}`;
    // A través del servidor: comprueba permisos y caduca en un minuto
    const justDescarga = just ? `/api/documento?url=${encodeURIComponent(just)}&descargar=${encodeURIComponent(nombreArchivo)}` : '';
    const justVer = just ? `/api/documento?url=${encodeURIComponent(just)}` : '';

    const filasHoras = horas.map(h => `
      <tr>
        <td>${h.hora || ''}</td>
        <td>${h.tipo === 'clase' ? 'Clase' : h.tipo === 'guardia' ? 'Guardia' : 'Complementaria'}</td>
        <td>${h.grupo || '—'}</td>
        <td>${h.materia || '—'}</td>
        <td>${h.instrucciones || '—'}</td>
      </tr>`).join('');

    const html = `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8">
<title>Ausencia ${a.profesor_nombre} ${fmt(a.fecha_inicio)}</title>
<style>
  @page { size: A4; margin: 18mm; }
  body { font-family: Georgia, 'Times New Roman', serif; color: #1a1a1a; line-height: 1.5; font-size: 11pt; }
  .cabecera { border-bottom: 2px solid #1e3a5f; padding-bottom: 12px; margin-bottom: 22px; }
  .centro { font-size: 15pt; font-weight: bold; color: #1e3a5f; }
  .sub { font-size: 9pt; color: #666; margin-top: 2px; }
  h1 { font-size: 13pt; margin: 22px 0 14px; color: #1e3a5f; text-transform: uppercase; letter-spacing: .5px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
  .datos td { padding: 6px 0; vertical-align: top; }
  .datos td:first-child { width: 170px; font-weight: bold; color: #444; }
  .horario { font-size: 9.5pt; }
  .horario th { background: #f0f4f0; text-align: left; padding: 7px 9px; border: 1px solid #ccc; font-size: 9pt; }
  .horario td { padding: 6px 9px; border: 1px solid #ddd; }
  .pie { margin-top: 36px; font-size: 9pt; color: #666; border-top: 1px solid #ddd; padding-top: 10px; }
  .firma { margin-top: 48px; }
  .salto { page-break-before: always; }
  .justif img { max-width: 100%; max-height: 235mm; display: block; margin: 0 auto; }
  .justif embed, .justif iframe { width: 100%; height: 235mm; border: 1px solid #ccc; }
  .aviso { background: #fff8e1; border: 1px solid #e6c65c; padding: 12px 14px; font-size: 10pt; }
  @media print { .noprint { display: none; } }
  .noprint { position: fixed; top: 12px; right: 12px; }
  .noprint button { font-family: system-ui, sans-serif; font-size: 13px; font-weight: 600; padding: 9px 18px; border-radius: 7px; border: none; background: #1e3a5f; color: #fff; cursor: pointer; }
    .btn-descarga { display:inline-block; margin-left:10px; padding:10px 18px; background:#065f46; color:#fff;
      border-radius:6px; text-decoration:none; font-size:14px; font-weight:700; }
    .noprint .btn-principal { background:#1e3a5f; font-size:14px; padding:10px 20px; }
    .noprint .btn-secundario { background:#fff; color:#555; border:1.5px solid #ccc; margin-left:10px; }
</style></head><body>

<div class="noprint">
  <button class="btn-principal" onclick="descargarInforme()">💾 Descargar informe</button>
  ${just ? `<a class="btn-descarga" href="${justDescarga}">📎 Descargar justificante</a>` : ''}
  <button class="btn-secundario" onclick="window.print()">🖨️ Imprimir</button>
</div>

<div class="cabecera">
  <div class="centro">IES Gregorio Prieto</div>
  <div class="sub">Valdepeñas · Ciudad Real · Consejería de Educación, Cultura y Deportes</div>
</div>

<h1>Comunicación de ausencia del profesorado</h1>

<table class="datos">
  <tr><td>Docente</td><td>${a.profesor_nombre || '—'}</td></tr>
  <tr><td>Departamento</td><td>${a.departamento || '—'}</td></tr>
  <tr><td>Motivo</td><td>${a.subtipo ? etiquetaMotivo(a.subtipo) : (a.tipo === 'prevista' ? 'Prevista' : 'Imprevista')}</td></tr>
  <tr><td>Fecha de inicio</td><td>${fmt(a.fecha_inicio)}</td></tr>
  <tr><td>Fecha de fin</td><td>${a.fecha_fin ? fmt(a.fecha_fin) : 'Sin determinar (baja prolongada)'}</td></tr>
  <tr><td>Motivo declarado</td><td>${a.motivo || '—'}</td></tr>
  <tr><td>Fecha de notificación</td><td>${a.created_at ? new Date(a.created_at).toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' }) : '—'}</td></tr>
  <tr><td>Estado</td><td>${a.estado === 'justificada' ? 'Justificada' : 'Pendiente de justificar'}</td></tr>
</table>

${horas.length ? `
<h1>Horario afectado</h1>
<table class="horario">
  <thead><tr><th>Hora</th><th>Tipo</th><th>Grupo</th><th>Materia</th><th>Tarea encomendada</th></tr></thead>
  <tbody>${filasHoras}</tbody>
</table>` : ''}

${a.justificacion_texto ? `<h1>Justificación aportada</h1><p>${a.justificacion_texto}</p>` : ''}

<div class="firma">
  <table style="width:100%"><tr>
    <td style="width:50%">Valdepeñas, a ${new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}<br><br><br>Fdo.: La Dirección del centro</td>
    <td style="width:50%">Sello del centro</td>
  </tr></table>
</div>

<div class="pie">Documento generado desde el portal de gestión del IES Gregorio Prieto.</div>

${just ? `
<div class="salto"></div>
<h1>Documento justificativo aportado</h1>
<div class="noprint" style="margin-bottom:14px">
  <a class="btn-descarga" style="margin-left:0" href="${justDescarga}">📎 Descargar el archivo original</a>
</div>
<div class="justif">
  ${esImagen(just) ? `<img src="${justVer}" alt="Justificante">`
    : esPdf(just) ? `<embed src="${justVer}" type="application/pdf">`
    : `<div class="aviso">El justificante está disponible en el siguiente enlace:<br><br><a href="${justDescarga}">${justDescarga}</a></div>`}
</div>
<div class="aviso noprint" style="margin-top:10px;font-size:12px">
  Si el documento no se ve aquí arriba, usa el botón de descarga.
</div>` : `
<div class="salto"></div>
<h1>Documento justificativo</h1>
<div class="aviso">${a.justificantes_eliminados_en
  ? `El documento justificativo se eliminó del servidor el ${fmt(a.justificantes_eliminados_en)}, una vez tramitada la ausencia.`
  : 'No consta documento justificativo adjunto a esta ausencia en el momento de generar el informe.'}</div>`}

<script>
function descargarInforme() {
  var doc = document.documentElement.outerHTML;
  var blob = new Blob(['<!DOCTYPE html>' + doc], { type: 'text/html;charset=utf-8' });
  var enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(blob);
  enlace.download = ${JSON.stringify(`Informe_ausencia_${(a.profesor_nombre || 'profesor').replace(/[^a-zA-Z0-9]/g, '_')}_${a.fecha_inicio || ''}.html`)};
  document.body.appendChild(enlace);
  enlace.click();
  document.body.removeChild(enlace);
  setTimeout(function() { URL.revokeObjectURL(enlace.href); }, 1000);
}
</script>
</body></html>`;

    const ventana = window.open('', '_blank');
    if (!ventana) { alert('El navegador ha bloqueado la ventana emergente. Permite las ventanas emergentes para este sitio.'); return; }
    ventana.document.write(html);
    ventana.document.close();
  }

  // ===== GESTIÓN JUSTIFICACIÓN =====
  async function aprobarJustificacion(id) {
    setProcesando(true);
    await fetch('/api/ausencias', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: 'resolver', id, datos: { estado: 'justificada', comentario_secretario: comentarioJust || null, observaciones_directivo: obsDirectivo || null } }),
    });
    setProcesando(false);
    setAusenciaGestion(null);
    setComentarioJust('');
    setObsDirectivo('');
    mostrarMensaje('✅ Justificación aprobada', 'ok');
    cargarTodo();
  }

  async function rechazarJustificacion(id) {
    if (!comentarioJust.trim()) { mostrarMensaje('Indica el motivo del rechazo.', 'error'); return; }
    setProcesando(true);
    await fetch('/api/ausencias', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: 'resolver', id, datos: { estado: 'sin_justificar', comentario_secretario: comentarioJust, observaciones_directivo: obsDirectivo || null } }),
    });
    setProcesando(false);
    setAusenciaGestion(null);
    setComentarioJust('');
    setObsDirectivo('');
    mostrarMensaje('❌ Justificación rechazada', 'ok');
    cargarTodo();
  }

  async function eliminarAusencia(id) {
    if (!confirm('¿Eliminar esta ausencia? No se puede deshacer.')) return;
    await fetch('/api/ausencias', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: 'borrar', id }),
    });
    mostrarMensaje('🗑️ Ausencia eliminada', 'ok');
    cargarTodo();
  }

  // ===== FORMULARIO MANUAL =====
  function setHoraTipo(horaId, tipoH) {
    setHorario(h => ({ ...h, [horaId]: { tipo: tipoH, grupo: '', instrucciones: '' } }));
    setHoraEditando(horaId);
    setEtapaSeleccionada(tipoH === 'guardia' ? 'GUARDIA' : '');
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

  async function enviarManual() {
    if (!profesorSeleccionado) { mostrarMensaje('Selecciona el profesor.', 'error'); return; }
    if (!fechaInicio) { mostrarMensaje('Indica la fecha.', 'error'); return; }
    {
      const malFechas = problemaFechas(fechaInicio, bajaProlongada ? null : (fechaFin || fechaInicio));
      if (malFechas) { mostrarMensaje(`No se puede crear esta ausencia. ${malFechas}`, 'error'); return; }
    }
    if (!subtipo) { mostrarMensaje('Selecciona el motivo de la ausencia.', 'error'); return; }
    if (subtipo === 'otros' && !motivo.trim()) { mostrarMensaje('Especifica el motivo en el campo de observaciones.', 'error'); return; }

    const prof = profesores.find(p => p.id === profesorSeleccionado);
    setEnviando(true);

    // Varios días: una tarea por módulo/grupo, igual que en el formulario
    // del propio profesorado. Un solo día: hora por hora, como hasta ahora.
    const horasConDatos = gruposUnicos.length > 0
      ? gruposUnicos.map(u => ({
          hora: 'Ausencia larga',
          tipo: 'clase',
          grupo: u.grupo,
          materia: u.materia || null,
          instrucciones: (tareasBloque[`${u.grupo}|${u.materia}`]?.instrucciones || '').trim() || null,
        }))
      : Object.entries(horario).map(([horaId, val]) => ({
          hora: HORAS.find(h => h.id === horaId)?.label || horaId,
          tipo: val.tipo,
          grupo: val.grupo || null,
          instrucciones: val.instrucciones?.trim() || null,
        }));

    const _resp = await fetch('/api/ausencias', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accion: 'crear',
        datos: {
          profesor_id: prof.id,
          profesor_nombre: `${prof.nombre} ${prof.apellidos}`,
          departamento: prof.departamento || '',
          fecha_inicio: fechaInicio,
          fecha_fin: bajaProlongada ? null : (fechaFin || fechaInicio),
          motivo: motivo.trim() ? `${etiquetaMotivo(subtipo)} — ${motivo.trim()}` : etiquetaMotivo(subtipo),
          tipo: tipoDeMotivo(subtipo),
          subtipo,
          horas: horasConDatos,
        },
      }),
    });
    const error = _resp.ok ? null : await _resp.json();

    setEnviando(false);
    if (error) { mostrarMensaje('Error: ' + error.message, 'error'); return; }

    mostrarMensaje(`✅ Ausencia de ${prof.nombre} ${prof.apellidos} registrada correctamente`, 'ok');
    setBajaProlongada(false); setProfesorSeleccionado(''); setFechaInicio(''); setFechaFin('');
    setMotivo(''); setTipo('imprevista'); setSubtipo(''); setHorario({});
    setGruposUnicos([]); setTareasBloque({});
    setVista('lista');
    cargarTodo();
  }

  /**
   * Carga el horario del profesor elegido, para la fecha de inicio Y para
   * saber si el rango completo (hasta fecha_fin) es de varios días.
   *
   * Usa la MISMA API que el formulario del propio profesorado
   * (GET /api/ausencias?horario_dia=1), con profesor_id para pedir el
   * horario de otra persona — antes tenía su propia consulta aparte por
   * RPC, que solo sabía leer un día suelto y no sabía nada de ausencias
   * de varios días: si jefatura registraba por teléfono una baja de
   * lunes a miércoles, se mandaban las horas del lunes también para el
   * martes y el miércoles, aunque el horario fuera distinto esos días.
   */
  async function cargarHorarioProfesor(profId, fecha, fechaHasta) {
    const turno = ++turnoHorario.current;   // solo vale la última petición
    if (!profId || !fecha) return;
    setCargandoHorario(true);
    setHorario({});
    setGruposUnicos([]);
    setTareasBloque({});

    const hasta = fechaHasta || fechaFin || fecha;
    const varios = calcularDiasAusencia(fecha, hasta) >= 2;

    try {
      const r = await fetch(
        `/api/ausencias?horario_dia=1&fecha=${fecha}&profesor_id=${profId}`);
      const d = await r.json();
      if (turno !== turnoHorario.current) return;

      if (varios && d.gruposUnicos?.length > 0) {
        setGruposUnicos(d.gruposUnicos);
        const bloque = {};
        d.gruposUnicos.forEach(u => {
          bloque[`${u.grupo}|${u.materia}`] = { instrucciones: '' };
        });
        setTareasBloque(bloque);
        setCargandoHorario(false);
        return;
      }

      if (d.horas?.length > 0) {
        const nuevoHorario = {};
        d.horas.forEach(h => {
          const horaIdNorm = h.hora_id.replace(/[aª]$/, '');
          nuevoHorario[horaIdNorm] = {
            tipo: h.tipo === 'complementaria' ? 'guardia' : h.tipo,
            grupo: h.grupo || '',
            materia: h.materia || '',
            instrucciones: '',
            precargado: true,
          };
        });
        setHorario(nuevoHorario);
      }
    } catch (e) {
      console.warn('cargarHorarioProfesor:', e?.message);
    }
    if (turno === turnoHorario.current) setCargandoHorario(false);
  }

  // Igual que en el formulario del profesorado: cuántos días son.
  function calcularDiasAusencia(inicio, fin) {
    if (!inicio || !fin) return 1;
    const d1 = new Date(inicio + 'T12:00:00');
    const d2 = new Date(fin + 'T12:00:00');
    return Math.round((d2 - d1) / 86400000) + 1;
  }

  // El plazo cuenta desde el día de la falta (fecha_inicio), no desde que
  // se registró la ausencia. Mismo criterio que en app/ausencias/page.js.
  function diasParaJustificar(fechaInicio) {
    const limite = new Date(fechaInicio + 'T00:00:00');
    limite.setDate(limite.getDate() + 3);
    return Math.ceil((limite - new Date()) / (1000 * 60 * 60 * 24));
  }

  const SUBTIPOS = MOTIVOS_MAP;

  function generarPDFAusencia(a) {
    const SUBT = SUBTIPOS[a.subtipo];
    const horas = Array.isArray(a.horas) ? a.horas : [];
    const horasClase = horas.filter(h => h.tipo === 'clase');
    const fechaStr = a.fecha_inicio === a.fecha_fin
      ? new Date(a.fecha_inicio + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
      : `${new Date(a.fecha_inicio + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })} — ${new Date(a.fecha_fin + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}`;

    const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
<title>Informe Ausencia — ${a.profesor_nombre}</title>
<style>
  body { font-family: Arial, sans-serif; margin: 0; padding: 40px; color: #1a1a1a; font-size: 13px; }
  .header { background: #7c2d12; color: white; padding: 20px 24px; border-radius: 8px; margin-bottom: 24px; }
  .header h1 { margin: 0 0 4px; font-size: 18px; }
  .header p { margin: 0; opacity: 0.85; font-size: 12px; }
  .seccion { margin-bottom: 20px; padding: 16px; border: 1px solid #e0e0e0; border-radius: 8px; }
  .seccion h2 { font-size: 13px; font-weight: 700; color: #7c2d12; margin: 0 0 12px; padding-bottom: 6px; border-bottom: 1px solid #f0e0d0; }
  .fila { display: flex; gap: 8px; margin-bottom: 8px; font-size: 12px; }
  .label { font-weight: 700; color: #555; min-width: 160px; }
  .valor { color: #1a1a1a; flex: 1; }
  .badge { display: inline-block; padding: 3px 10px; border-radius: 20px; font-size: 11px; font-weight: 700; }
  .badge-prevista { background: #fff7ed; color: #92400e; border: 1px solid #fbbf24; }
  .badge-imprevista { background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5; }
  .badge-just { background: #d1fae5; color: #065f46; border: 1px solid #6ee7b7; }
  .badge-sinj { background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5; }
  .badge-pend { background: #fef3c7; color: #92400e; border: 1px solid #fbbf24; }
  .tarea { margin-top: 8px; padding: 10px; background: #fffbeb; border: 1px solid #fcd34d; border-radius: 6px; font-size: 12px; }
  .privado { background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 12px 16px; margin-bottom: 20px; }
  .privado h2 { color: #1e40af; }
  footer { margin-top: 32px; padding-top: 12px; border-top: 1px solid #e0e0e0; font-size: 11px; color: #888; text-align: center; }
</style></head><body>
<div class="header">
  <h1>📋 Informe de Ausencia — IES Gregorio Prieto</h1>
  <p>Generado el ${new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · Confidencial — Uso interno del Equipo Directivo</p>
</div>

<div class="seccion">
  <h2>DATOS DE LA AUSENCIA</h2>
  <div class="fila"><span class="label">Profesor/a:</span><span class="valor"><strong>${a.profesor_nombre}</strong></span></div>
  <div class="fila"><span class="label">Departamento:</span><span class="valor">${a.departamento || '—'}</span></div>
  <div class="fila"><span class="label">Fecha:</span><span class="valor">${fechaStr}</span></div>
  <div class="fila"><span class="label">Tipo:</span><span class="valor">
    <span class="badge badge-${a.tipo}">${a.tipo === 'prevista' ? '📆 Prevista' : '🚨 Imprevista'}</span>
    ${SUBT ? `&nbsp;<span class="badge badge-prevista">${SUBT.emoji} ${SUBT.label}</span>` : ''}
  </span></div>
  <div class="fila"><span class="label">Estado:</span><span class="valor">
    <span class="badge ${a.estado === 'justificada' ? 'badge-just' : a.estado === 'sin_justificar' ? 'badge-sinj' : 'badge-pend'}">
      ${a.estado === 'justificada' ? '✅ Justificada' : a.estado === 'sin_justificar' ? '❌ Sin justificar' : '⏳ Pendiente'}
    </span>
  </span></div>
  ${a.motivo ? `<div class="fila"><span class="label">Motivo:</span><span class="valor">${a.motivo}</span></div>` : ''}
</div>

${a.justificacion_texto || justificantesDe(a).length ? `
<div class="seccion">
  <h2>JUSTIFICACIÓN APORTADA POR EL PROFESOR</h2>
  ${a.justificacion_texto ? `<div class="fila"><span class="label">Texto:</span><span class="valor">${a.justificacion_texto}</span></div>` : ''}
  ${justificantesDe(a).map((u, i) => `<div class="fila"><span class="label">${i === 0 ? 'Documentos:' : ''}</span><span class="valor"><a href="/api/documento?url=${encodeURIComponent(u)}&descargar=${encodeURIComponent(`justificante_${(a.profesor_nombre||'').replace(/[^a-zA-Z0-9]/g,'_')}_${a.fecha_inicio}_${i + 1}`)}" target="_blank">📎 Justificante ${i + 1} — descargar</a></span></div>`).join('')}
  ${a.comentario_secretario ? `<div class="fila"><span class="label">Comentario secretaría:</span><span class="valor">${a.comentario_secretario}</span></div>` : ''}
</div>` : '<div class="seccion"><h2>JUSTIFICACIÓN</h2><p style="color:#aaa;font-style:italic">El profesor aún no ha aportado justificación.</p></div>'}

${horasClase.length > 0 ? `
<div class="seccion">
  <h2>HORAS DE CLASE AFECTADAS Y TAREAS</h2>
  ${horasClase.map(h => `
    <div style="margin-bottom:12px;padding:10px;border:1px solid #e0e0e0;border-radius:6px;">
      <div class="fila">
        <span class="label">Hora · Grupo:</span>
        <span class="valor"><strong>${h.hora}</strong> · ${h.grupo || '—'}${h.materia ? ' · ' + h.materia : ''}</span>
      </div>
      ${h.instrucciones ? `<div class="tarea"><strong>📝 Tarea:</strong> ${h.instrucciones}</div>` : '<div style="color:#aaa;font-size:11px;font-style:italic;margin-top:4px">Sin tarea asignada</div>'}
      ${adjuntosDe(h).map(f => `<div style="margin-top:6px;font-size:11px">📎 <a href="${location.origin}${enlaceDocumento(f.url)}">Archivo adjunto: ${(f.nombre || 'Archivo').replace(/</g, '&lt;')}</a></div>`).join('')}
    </div>
  `).join('')}
</div>` : ''}

${a.observaciones_directivo ? `
<div class="privado">
  <h2>🔒 OBSERVACIONES INTERNAS DEL EQUIPO DIRECTIVO</h2>
  <p>${a.observaciones_directivo}</p>
</div>` : ''}

<footer>IES Gregorio Prieto · Valdepeñas · Documento de uso interno · No distribuir</footer>
</body></html>`;

    const ventana = window.open('', '_blank');
    ventana.document.write(html);
    ventana.document.close();
    ventana.onload = () => { ventana.print(); };
  }

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f0f4f0', fontFamily: 'system-ui, sans-serif' }}>

      {/* HEADER */}
      <div style={{ backgroundColor: naranja, color: 'white', padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={() => { window.location.href = '/gestion'; }} style={{ background: 'none', border: 'none', color: 'white', fontSize: 22, cursor: 'pointer' }}>←</button>
        <span style={{ fontSize: 22 }}>🏥</span>
        <div>
          <div style={{ fontWeight: 800, fontSize: 17 }}>Gestión de Ausencias</div>
          <div style={{ fontSize: 12, opacity: 0.85 }}>{nombre}</div>
        </div>
      </div>

      {periodoInforme && (() => {
        const iso = d => d.toLocaleDateString('sv-SE');
        const hoy = new Date();
        const lunes = new Date(hoy); lunes.setDate(hoy.getDate() - ((hoy.getDay() + 6) % 7));
        const domingo = d => { const x = new Date(d); x.setDate(x.getDate() + 6); return x; };
        const lunesPasado = new Date(lunes); lunesPasado.setDate(lunes.getDate() - 7);
        const ini = (a, m) => new Date(a, m, 1), fin = (a, m) => new Date(a, m + 1, 0);
        const OPC = {
          semana:      { t: 'Esta semana',     d: iso(lunes),                                  h: iso(domingo(lunes)) },
          semana_pas:  { t: 'Semana pasada',   d: iso(lunesPasado),                            h: iso(domingo(lunesPasado)) },
          mes:         { t: 'Este mes',        d: iso(ini(hoy.getFullYear(), hoy.getMonth())), h: iso(fin(hoy.getFullYear(), hoy.getMonth())) },
          mes_pasado:  { t: 'Mes pasado',      d: iso(ini(hoy.getFullYear(), hoy.getMonth() - 1)), h: iso(fin(hoy.getFullYear(), hoy.getMonth() - 1)) },
        };
        // Meses con ausencias registradas, para elegir uno concreto
        const meses = [...new Set(ausencias.map(a => (a.fecha_inicio || '').slice(0, 7)).filter(Boolean))].sort().reverse();
        const p = periodoInforme;
        const rango = OPC[p.tipo] ? { desde: OPC[p.tipo].d, hasta: OPC[p.tipo].h }
          : p.tipo === 'mes_concreto' && p.mes ? { desde: `${p.mes}-01`, hasta: iso(fin(+p.mes.slice(0, 4), +p.mes.slice(5, 7) - 1)) }
          : p.tipo === 'fechas' ? { desde: p.desde || '', hasta: p.hasta || '' } : { desde: '', hasta: '' };
        const fmt = f => f ? f.split('-').reverse().join('/') : '…';
        const valido = rango.desde && rango.hasta && rango.desde <= rango.hasta;
        const lista = valido ? ausencias.filter(a =>
          (!a.subtipo || computaComoFalta(a.subtipo))
          && (!filtroProfesor || a.profesor_nombre?.toLowerCase().includes(filtroProfesor.toLowerCase()))
          && a.fecha_inicio <= rango.hasta && (a.fecha_fin || a.fecha_inicio) >= rango.desde) : [];
        const boton = (clave, texto) => (
          <button key={clave} type="button" onClick={() => setPeriodoInforme({ ...p, tipo: clave })} style={{
            padding: '8px 10px', borderRadius: 8, fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
            border: `2px solid ${p.tipo === clave ? azul : '#e2e8f0'}`, backgroundColor: p.tipo === clave ? '#e0e7ff' : 'white', color: azul,
          }}>{texto}</button>
        );
        return (
          <div style={{ position: 'fixed', inset: 0, zIndex: 9500, backgroundColor: 'rgba(15,23,42,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
            <div style={{ backgroundColor: 'white', borderRadius: 12, width: 'min(440px, 100%)', maxHeight: '90vh', overflowY: 'auto', padding: 16 }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: azul, marginBottom: 4 }}>📄 Informe para la Delegación</div>
              <div style={{ fontSize: 12.5, color: '#64748b', marginBottom: 12 }}>¿De qué periodo?</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
                {Object.entries(OPC).map(([k, o]) => boton(k, o.t))}
                {boton('mes_concreto', 'Un mes concreto')}
                {boton('fechas', 'Entre dos fechas')}
              </div>
              {p.tipo === 'mes_concreto' && (
                <select value={p.mes || ''} onChange={e => setPeriodoInforme({ ...p, mes: e.target.value })}
                  style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, marginBottom: 8 }}>
                  <option value="">Elige el mes…</option>
                  {meses.map(m => <option key={m} value={m}>{new Date(m + '-01T12:00:00').toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })}</option>)}
                </select>
              )}
              {p.tipo === 'fechas' && (
                <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <label style={{ flex: 1, fontSize: 12, color: '#475569' }}>Desde
                    <input type="date" value={p.desde || ''} onChange={e => setPeriodoInforme({ ...p, desde: e.target.value })} style={{ width: '100%', padding: 7, borderRadius: 7, border: '1px solid #cbd5e1' }} /></label>
                  <label style={{ flex: 1, fontSize: 12, color: '#475569' }}>Hasta
                    <input type="date" value={p.hasta || ''} onChange={e => setPeriodoInforme({ ...p, hasta: e.target.value })} style={{ width: '100%', padding: 7, borderRadius: 7, border: '1px solid #cbd5e1' }} /></label>
                </div>
              )}
              <div style={{ fontSize: 13, color: '#334155', backgroundColor: '#f8fafc', borderRadius: 8, padding: '8px 10px', margin: '6px 0 12px' }}>
                {valido ? <>Del <strong>{fmt(rango.desde)}</strong> al <strong>{fmt(rango.hasta)}</strong> · <strong>{lista.length}</strong> ausencias{filtroProfesor ? ` de «${filtroProfesor}»` : ''} (más los DLD del periodo)</>
                  : <span style={{ color: '#94a3b8' }}>Elige el periodo</span>}
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => setPeriodoInforme(null)} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #cbd5e1', background: 'white', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>Cancelar</button>
                <button type="button" disabled={!valido} onClick={() => { setPeriodoInforme(null); generarInformeMensual(lista, rango); }} style={{
                  padding: '8px 14px', borderRadius: 8, border: 'none', backgroundColor: azul, color: 'white', fontSize: 13, fontWeight: 700,
                  cursor: valido ? 'pointer' : 'not-allowed', opacity: valido ? 1 : 0.5,
                }}>Generar informe</button>
              </div>
            </div>
          </div>
        );
      })()}
      {editandoTareas && (
        <EditarTareasAusencia ausencia={editandoTareas} onCerrar={() => setEditandoTareas(null)}
          onGuardado={(horas, guardias, cambiadas) => {
            setAusencias(l => l.map(x => x.id === editandoTareas.id ? { ...x, horas } : x));
            setEditandoTareas(null);
            mostrarMensaje(cambiadas === 0 ? 'No había cambios en las tareas'
              : `Tareas guardadas${guardias ? ` · actualizadas en ${guardias} guardia${guardias === 1 ? '' : 's'} ya repartida${guardias === 1 ? '' : 's'}` : ''}`, 'ok');
          }} />
      )}
      {editandoHoras && (
        <EditarHorasAusencia ausencia={editandoHoras} onCerrar={() => setEditandoHoras(null)}
          onGuardado={horas => {
            setAusencias(l => l.map(x => x.id === editandoHoras.id ? { ...x, horas } : x));
            setEditandoHoras(null);
            mostrarMensaje('Horas cambiadas y guardias recalculadas', 'ok');
          }} />
      )}
      {incorporando && (
        <IncorporarAusencia ausencia={incorporando} onCerrar={() => setIncorporando(null)}
          onGuardado={() => {
            setIncorporando(null);
            mostrarMensaje('✅ Incorporación registrada. Se han quitado las guardias que ya no hacen falta y se ha recalculado el reparto.', 'ok');
            cargarTodo();
          }} />
      )}
      {mensaje && (
        <div style={{ margin: '12px 16px 0', padding: '12px 16px', borderRadius: 10, backgroundColor: mensaje.tipo === 'ok' ? '#d1fae5' : '#fee2e2', color: mensaje.tipo === 'ok' ? '#065f46' : rojo, fontWeight: 600, fontSize: 14 }}>
          {mensaje.texto}
        </div>
      )}

      {/* TABS */}
      <div style={{ display: 'flex', gap: 8, padding: '16px 16px 0' }}>
        {[
          { id: 'lista', label: `📋 Todas las ausencias (${ausencias.length})` },
          { id: 'manual', label: '✍️ Registrar ausencia' },
          { id: 'escenario', label: '📅 Escenario del día' },
          { id: 'bajas', label: '🏥 Bajas y sustituciones' },
        ].map(t => (
          <button key={t.id} onClick={() => setVista(t.id)} style={{ padding: '9px 18px', borderRadius: 10, border: `2px solid ${vista === t.id ? naranja : '#ddd'}`, backgroundColor: vista === t.id ? naranja : 'white', color: vista === t.id ? 'white' : '#555', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
            {t.label}
          </button>
        ))}
      </div>

      <div style={{ padding: 16 }}>

        {/* ===== LISTA ===== */}
        {vista === 'lista' && (
          <div>
            {/* DASHBOARD PRINCIPAL */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 10, marginBottom: 12 }}>
              <div style={{ backgroundColor: '#dbeafe', borderRadius: 12, padding: '16px 14px', textAlign: 'center', border: '2px solid #93c5fd' }}>
                <div style={{ fontSize: 24 }}>🟢</div>
                <div style={{ fontSize: 30, fontWeight: 800, color: '#1e40af' }}>{dashboard.ausentesHoy}</div>
                <div style={{ fontSize: 12, color: '#1e40af', fontWeight: 700 }}>Ausentes hoy</div>
              </div>
              <div style={{ backgroundColor: '#fef2f2', borderRadius: 12, padding: '16px 14px', textAlign: 'center', border: '2px solid #fca5a5' }}>
                <div style={{ fontSize: 24 }}>🏥</div>
                <div style={{ fontSize: 30, fontWeight: 800, color: '#b91c1c' }}>{dashboard.bajasActivas}</div>
                <div style={{ fontSize: 12, color: '#b91c1c', fontWeight: 700 }}>Bajas activas</div>
              </div>
              <div style={{ backgroundColor: '#fffbeb', borderRadius: 12, padding: '16px 14px', textAlign: 'center', border: '2px solid #fcd34d', cursor: 'pointer' }}
                onClick={() => setFiltroJustificado(filtroJustificado === 'pendiente' ? 'vencido' : filtroJustificado === 'vencido' ? 'todos' : 'pendiente')}>
                <div style={{ fontSize: 24 }}>⚠️</div>
                <div style={{ fontSize: 30, fontWeight: 800, color: '#b45309' }}>{dashboard.pendientesJustificar}</div>
                <div style={{ fontSize: 12, color: '#b45309', fontWeight: 700 }}>Sin justificar</div>
                {dashboard.fueraDePlazo > 0 && (
                  <div style={{ fontSize: 11, color: '#b91c1c', fontWeight: 800, marginTop: 4, backgroundColor: '#fee2e2', borderRadius: 6, padding: '2px 6px' }}>
                    {dashboard.fueraDePlazo} fuera de plazo
                  </div>
                )}
              </div>
            </div>


            {/* FILTROS */}
            <div style={{ backgroundColor: 'white', borderRadius: 12, padding: 14, marginBottom: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px,1fr))', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 11, color: '#888', display: 'block', marginBottom: 3 }}>Tipo</label>
                  <select value={filtroCategoria} onChange={e => setFiltroCategoria(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: 7, border: '1.5px solid #ddd', fontSize: 13 }}>
                    <option value="todos">Todos</option>
                    <option value="ausencia_1dia">📅 Ausencia 1 día</option>
                    <option value="ausencia_varios">📆 Ausencia varios días</option>
                    <option value="baja_sin_sustituto">🏥 Baja sin sustituto</option>
                    <option value="baja_indefinida">🔄 Baja con sustituto</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 11, color: '#888', display: 'block', marginBottom: 3 }}>Estado</label>
                  <select value={filtroJustificado} onChange={e => setFiltroJustificado(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: 7, border: '1.5px solid #ddd', fontSize: 13 }}>
                    <option value="todos">Todas</option>
                    <option value="justificado">✅ Justificadas</option>
                    <option value="pendiente">⏳ Pendientes de justificar</option>
                    <option value="vencido">⏰ Fuera de plazo</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 11, color: '#888', display: 'block', marginBottom: 3 }}>Profesor</label>
                  <input value={filtroProfesor} onChange={e => setFiltroProfesor(e.target.value)} placeholder="Buscar..." style={{ width: '100%', padding: '8px 10px', borderRadius: 7, border: '1.5px solid #ddd', fontSize: 13, boxSizing: 'border-box' }} />
                </div>
                <div>
                  <label style={{ fontSize: 11, color: '#888', display: 'block', marginBottom: 3 }}>Desde</label>
                  <input type="date" value={filtroFechaDesde} onChange={e => setFiltroFechaDesde(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: 7, border: '1.5px solid #ddd', fontSize: 13, boxSizing: 'border-box' }} />
                </div>
                <div>
                  <label style={{ fontSize: 11, color: '#888', display: 'block', marginBottom: 3 }}>Hasta</label>
                  <input type="date" value={filtroFechaHasta} onChange={e => setFiltroFechaHasta(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: 7, border: '1.5px solid #ddd', fontSize: 13, boxSizing: 'border-box' }} />
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                  <button onClick={() => { setFiltroEstado('todos'); setFiltroProfesor(''); setFiltroFechaDesde(''); setFiltroFechaHasta(''); setFiltroJustificado('todos'); setFiltroCategoria('todos'); }} style={{ width: '100%', padding: '8px 10px', borderRadius: 7, border: '1.5px solid #ddd', backgroundColor: '#f5f5f5', color: '#555', fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>🔄 Borrar filtros</button>
                  <button onClick={() => {
                    const filas = ausenciasFiltradas.map(a => {
                      const horas = Array.isArray(a.horas) ? a.horas : [];
                      const grupos = horas.filter(h => h.tipo === 'clase').map(h => `${h.hora}:${h.grupo || ''}`).join(' | ');
                      return [
                        new Date(a.created_at).toLocaleDateString('es-ES'),
                        a.profesor_nombre || '',
                        a.departamento || '',
                        a.tipo || '',
                        new Date(a.fecha_inicio + 'T12:00:00').toLocaleDateString('es-ES'),
                        new Date(a.fecha_fin + 'T12:00:00').toLocaleDateString('es-ES'),
                        a.motivo || '',
                        a.estado || '',
                        grupos,
                        a.justificacion_texto || '',
                        justificantesDe(a).length,
                        justificantesDe(a).length ? 'SÍ' : 'NO',
                        a.justificada_fuera_plazo ? 'FUERA DE PLAZO' : '',
                        // Enlace directo a cada justificante: desde la hoja se
                        // abre y se guarda. Sin esto habría que ir uno a uno por
                        // la pantalla, y al cerrar el curso se perderían.
                        justificantesDe(a).map(u => `${window.location.origin}${urlDescarga(u, a)}`).join(' | '),
                      ];
                    });
                    const cab = ['Fecha notif.','Profesor','Departamento','Tipo','Fecha inicio','Fecha fin','Motivo','Estado','Grupos/Horas','Justificación','Nº justificantes','Con documento','Plazo','Enlaces a los justificantes'];
                    // Punto y coma, no coma: Excel en español espera punto y
                    // coma y con comas lo metía todo en una sola columna.
                    // La marca del principio es para que respete las tildes.
                    const csv = [cab, ...filas]
                      .map(f => f.map(c => `"${String(c).replace(/"/g,'""')}"`).join(';'))
                      .join('\r\n');
                    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `ausencias_${new Date().toLocaleDateString('es-ES').replace(/\//g,'-')}.csv`;
                    a.click();
                    URL.revokeObjectURL(url);

                    // El listado NO se lleva los documentos dentro. Quien lo
                    // descarga tiene que saberlo: al cerrar el curso, lo que
                    // no se haya guardado fuera se pierde.
                    const conDoc = ausenciasFiltradas.reduce((n, x) => n + justificantesDe(x).length, 0);
                    if (conDoc > 0) {
                      alert(
                        `Listado descargado.\n\n` +
                        `⚠️ Este archivo NO contiene los justificantes: lleva ` +
                        `los ENLACES a los ${conDoc} documentos, en la última columna.\n\n` +
                        `Si necesitas conservarlos, ábrelos desde ahí y guárdalos ` +
                        `fuera de la aplicación. Al cerrar el curso, lo que no se ` +
                        `haya guardado se pierde.`
                      );
                    }
                  }} style={{ width: '100%', padding: '7px 10px', borderRadius: 7, border: '1.5px solid #cbd5e1', backgroundColor: '#f1f5f9', color: '#475569', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}>📊 Descargar en Excel</button>

                  {/* Informe oficial para la Delegación */}
                  <button
                    onClick={() => setPeriodoInforme({ tipo: 'mes_pasado' })}
                    style={{ width: '100%', marginTop: 6, padding: '10px', borderRadius: 7, border: 'none', backgroundColor: '#1e3a5f', color: 'white', fontSize: 13, cursor: 'pointer', fontWeight: 700 }}
                  >🖨️ Informe para la Delegación (PDF)</button>
                </div>
              </div>
              <div style={{ marginTop: 8, fontSize: 12, color: '#888' }}><strong style={{ color: azul }}>{ausenciasFiltradas.length}</strong> ausencias</div>
            </div>

            {/* LISTA */}
            {cargando ? (
              <div style={{ textAlign: 'center', padding: 40, color: '#888' }}>Cargando...</div>
            ) : ausenciasFiltradas.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 40, color: '#888' }}><div style={{ fontSize: 36, marginBottom: 8 }}>🏥</div>No hay ausencias con esos filtros</div>
            ) : ausenciasFiltradas.map(a => {
              const est = ESTADOS[a.estado] || ESTADOS.pendiente;
              const horas = Array.isArray(a.horas) ? a.horas : [];
              const dias = diasParaJustificar(a.fecha_inicio);
              const vencida = !a.justificado && a.estado !== 'justificada' && dias < 0;
              return (
                <div key={a.id} style={{ backgroundColor: vencida ? '#fffbfb' : 'white', borderRadius: 12, padding: 16, marginBottom: 10, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', borderLeft: `4px solid ${vencida ? '#b91c1c' : est.color}` }}>
                  {vencida && (
                    <div style={{ backgroundColor: '#fee2e2', border: '1px solid #fca5a5', borderRadius: 8, padding: '6px 12px', marginBottom: 10, fontSize: 12, fontWeight: 700, color: '#b91c1c' }}>
                      ⏰ FUERA DE PLAZO — han pasado {Math.abs(dias)} día{Math.abs(dias) !== 1 ? 's' : ''} desde que venció el plazo de justificación
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 15, color: azul }}>{a.profesor_nombre}</div>
                      <div style={{ fontSize: 12, color: '#888', marginTop: 2 }}>
                        {a.subtipo ? etiquetaMotivo(a.subtipo) : (a.tipo === 'prevista' ? '📆 Prevista' : '🚨 Imprevista')} ·
                        {a.fecha_inicio === a.fecha_fin
                          ? ` ${new Date(a.fecha_inicio + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })}`
                          : !a.fecha_fin
                            ? ` desde ${new Date(a.fecha_inicio + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} (abierta)`
                            : ` ${new Date(a.fecha_inicio + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} — ${new Date(a.fecha_fin + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })}`}
                      </div>
                      {problemaFechas(a.fecha_inicio, a.fecha_fin) && (
                        <div style={{ marginTop: 6, padding: '6px 10px', borderRadius: 8, backgroundColor: '#fee2e2', border: '1px solid #fca5a5', fontSize: 12, fontWeight: 700, color: '#b91c1c' }}>
                          ⚠️ Fechas erróneas: no genera guardias. {problemaFechas(a.fecha_inicio, a.fecha_fin)}
                          {corrigiendo?.id === a.id ? (
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
                              <input type="date" value={corrigiendo.ini} onChange={e => setCorrigiendo(c => ({ ...c, ini: e.target.value }))} style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid #fca5a5', fontSize: 13 }} />
                              <span>→</span>
                              <input type="date" value={corrigiendo.fin} min={corrigiendo.ini} onChange={e => setCorrigiendo(c => ({ ...c, fin: e.target.value }))} style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid #fca5a5', fontSize: 13 }} />
                              <button type="button" onClick={async () => {
                                const mal = problemaFechas(corrigiendo.ini, corrigiendo.fin || corrigiendo.ini);
                                if (mal) { mostrarMensaje(mal, 'error'); return; }
                                const r = await fetch('/api/ausencias', {
                                  method: 'POST', headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ accion: 'editar', id: a.id, datos: { fecha_inicio: corrigiendo.ini, fecha_fin: corrigiendo.fin || corrigiendo.ini } }),
                                });
                                const j = await r.json().catch(() => ({}));
                                if (!r.ok) { mostrarMensaje('Error: ' + (j.message || j.error || r.status), 'error'); return; }
                                setCorrigiendo(null);
                                mostrarMensaje('✅ Fechas corregidas. Se han recalculado sus horas y las guardias.', 'ok');
                                cargarTodo();
                              }} style={{ padding: '5px 12px', borderRadius: 6, border: 'none', backgroundColor: '#b91c1c', color: 'white', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>Guardar</button>
                              <button type="button" onClick={() => setCorrigiendo(null)} style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #fca5a5', backgroundColor: 'white', color: '#b91c1c', fontSize: 12.5, cursor: 'pointer' }}>Cancelar</button>
                            </div>
                          ) : (
                            <button type="button" onClick={() => setCorrigiendo({ id: a.id, ini: a.fecha_inicio, fin: a.fecha_inicio })} style={{ display: 'block', marginTop: 6, padding: '5px 12px', borderRadius: 6, border: '1.5px solid #b91c1c', backgroundColor: 'white', color: '#b91c1c', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>✏️ Corregir fechas</button>
                          )}
                        </div>
                      )}
                      <div style={{ fontSize: 13, color: '#555', marginTop: 4 }}>
                        {a.subtipo && SUBTIPOS[a.subtipo] && (
                          <span style={{ display:'inline-block', padding:'2px 8px', borderRadius:20, fontSize:11, fontWeight:700, backgroundColor:'#eff6ff', color:'#1e40af', border:'1px solid #bfdbfe', marginRight:6 }}>
                            {SUBTIPOS[a.subtipo].emoji} {SUBTIPOS[a.subtipo].label}
                          </span>
                        )}
                        {a.motivo}
                      </div>
                      {a.datos_extra && Object.keys(a.datos_extra).length > 0 && (
                        <div style={{ marginTop: 8, padding: '8px 11px', borderRadius: 8, backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', fontSize: 12, lineHeight: 1.6, maxWidth: 520 }}>
                          {a.datos_extra.curso &&        <div><strong>Curso:</strong> {a.datos_extra.curso}</div>}
                          {a.datos_extra.entidad &&      <div><strong>Organiza:</strong> {a.datos_extra.entidad}</div>}
                          {a.datos_extra.lugar &&        <div><strong>Lugar:</strong> {a.datos_extra.lugar}</div>}
                          {a.datos_extra.horario &&      <div><strong>Horario:</strong> {a.datos_extra.horario}</div>}
                          {a.datos_extra.horas &&        <div><strong>Horas del curso:</strong> {a.datos_extra.horas} h</div>}
                          {a.datos_extra.dias_totales && <div><strong>Días que supone:</strong> {a.datos_extra.dias_totales}</div>}
                        </div>
                      )}
                    </div>
                    <span style={{ padding: '4px 10px', borderRadius: 20, backgroundColor: est.bg, color: est.color, fontWeight: 700, fontSize: 12 }}>{est.emoji} {est.label}</span>
                  </div>

                  {/* Horas */}
                  {horas.length > 0 && (
                    <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {horas.map((h, i) => (
                        <div key={i} style={{ fontSize: 12, padding: '4px 10px', borderRadius: 20, backgroundColor: h.tipo === 'clase' ? '#fef3c7' : h.tipo === 'guardia' ? '#dbeafe' : '#ede9fe', color: h.tipo === 'clase' ? '#92400e' : h.tipo === 'guardia' ? '#1e40af' : '#6d28d9', fontWeight: 600 }}>
                          {h.hora} · {h.grupo || h.tipo}
                          {h.instrucciones && <span style={{ marginLeft: 4, opacity: 0.7 }}>📝</span>}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Tarea detalle */}
                  {horas.filter(h => h.instrucciones || adjuntosDe(h).length).length > 0 && (
                    <div style={{ marginTop: 8, backgroundColor: '#fffbeb', borderRadius: 8, padding: '8px 12px' }}>
                      {horas.filter(h => h.instrucciones || adjuntosDe(h).length).map((h, i) => (
                        <div key={i} style={{ fontSize: 12, color: '#92400e', marginBottom: 6 }}>
                          <strong>{h.hora} — {h.grupo}{h.materia ? ` (${h.materia})` : ''}:</strong>
                          {h.instrucciones && <span> {h.instrucciones}</span>}
                          {adjuntosDe(h).map((f, k) => (
                            <a key={k} href={enlaceDocumento(f.url)} target="_blank" rel="noopener noreferrer" style={{ marginLeft: 8, color: '#1e40af', fontWeight: 600 }}>📎 {f.nombre || 'Archivo'}</a>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Justificación pendiente */}
                  {a.estado === 'pendiente' && a.justificacion_texto && (
                    <div style={{ marginTop: 10, padding: '8px 12px', backgroundColor: '#eff6ff', borderRadius: 8, fontSize: 13, border: '1px solid #93c5fd' }}>
                      <div style={{ fontWeight: 700, color: '#1e40af', marginBottom: 4 }}>📄 Justificación presentada:</div>
                      <div style={{ color: '#1e40af', marginBottom: justificantesDe(a).length ? 8 : 0 }}>{a.justificacion_texto}</div>
                      {justificantesDe(a).map((u, i) => (
                        <a key={u} href={urlDescarga(u, a)}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', marginRight: 6, marginTop: 4, backgroundColor: '#1e40af', color: 'white', borderRadius: 7, fontSize: 12, fontWeight: 700, textDecoration: 'none' }}>
                          📥 Justificante{justificantesDe(a).length > 1 ? ` ${i + 1}` : ''}
                        </a>
                      ))}
                    </div>
                  )}

                  {a.estado === 'justificada' && (a.justificacion_texto || justificantesDe(a).length > 0) && (
                    <div style={{ marginTop: 10, padding: '8px 12px', backgroundColor: '#d1fae5', borderRadius: 8, fontSize: 13, border: '1px solid #6ee7b7' }}>
                      <div style={{ fontWeight: 700, color: '#065f46', marginBottom: 4 }}>✅ Justificación aprobada:</div>
                      {a.justificacion_texto && <div style={{ color: '#065f46', marginBottom: justificantesDe(a).length ? 8 : 0 }}>{a.justificacion_texto}</div>}
                      {justificantesDe(a).map((u, i) => (
                        <a key={u} href={urlDescarga(u, a)}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', marginRight: 6, marginTop: 4, backgroundColor: '#065f46', color: 'white', borderRadius: 7, fontSize: 12, fontWeight: 700, textDecoration: 'none' }}>
                          📥 Justificante{justificantesDe(a).length > 1 ? ` ${i + 1}` : ''}
                        </a>
                      ))}
                    </div>
                  )}

                  {/* Informe para la Delegación */}
                  <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {/* Cambiar horas: solo ausencias de un día, de hoy o futuras */}
                    {(a.fecha_inicio === (a.fecha_fin || a.fecha_inicio)) && a.fecha_fin
                      && a.fecha_inicio >= new Date().toLocaleDateString('sv-SE') && (
                      <button onClick={() => setEditandoHoras(a)} style={{
                        padding: '7px 14px', borderRadius: 7, border: '1.5px solid #b45309', backgroundColor: '#fffbeb',
                        color: '#92400e', fontSize: 12, fontWeight: 700, cursor: 'pointer',
                      }} title="Añadir o quitar horas (p. ej. el médico se retrasa o sale antes)">🕐 Cambiar horas</button>
                    )}
                    {/* Se incorpora antes de tiempo: ausencias de varios días aún en curso (Delia, nov. 2026) */}
                    {a.fecha_fin && a.fecha_fin !== a.fecha_inicio && a.fecha_fin >= new Date().toLocaleDateString('sv-SE') && (
                      <button onClick={() => setIncorporando(a)} style={{
                        padding: '7px 14px', borderRadius: 7, border: '1.5px solid #15803d', backgroundColor: '#f0fdf4',
                        color: '#166534', fontSize: 12, fontWeight: 700, cursor: 'pointer',
                      }} title="Vuelve antes de la fecha prevista: indica el día y la hora a la que se incorpora">↩️ Se incorpora antes</button>
                    )}
                    {/* Tareas: las que el profesor manda después por correo (Sebas, oct. 2026) */}
                    {(!a.fecha_fin || a.fecha_fin >= new Date().toLocaleDateString('sv-SE')) && (
                      <button onClick={() => setEditandoTareas(a)} style={{
                        padding: '7px 14px', borderRadius: 7, border: '1.5px solid #7c3aed', backgroundColor: '#f5f3ff',
                        color: '#5b21b6', fontSize: 12, fontWeight: 700, cursor: 'pointer',
                      }} title="Escribir o cambiar las tareas que ha mandado el profesor">✏️ Tareas</button>
                    )}
                    <button
                      onClick={() => generarInformeAusencia(a)}
                      style={{
                        padding: '7px 14px', borderRadius: 7,
                        border: '1.5px solid #1e3a5f', backgroundColor: 'white',
                        color: '#1e3a5f', fontSize: 12, fontWeight: 700, cursor: 'pointer',
                        display: 'inline-flex', alignItems: 'center', gap: 6,
                      }}
                      title="Abre un documento imprimible con los datos de la ausencia y el justificante en la segunda página"
                    >
                      🖨️ Informe para la Delegación
                    </button>
                  </div>

                  {/* Aviso plazo */}
                  {a.estado === 'pendiente' && !a.justificacion_texto && (
                    <div style={{ marginTop: 8, fontSize: 12, color: dias <= 0 ? rojo : dias <= 1 ? '#92400e' : '#888' }}>
                      {dias <= 0 ? '❌ Plazo de justificación vencido' : `⏰ ${dias} día${dias !== 1 ? 's' : ''} para justificar`}
                    </div>
                  )}

                  {/* BOTONES */}
                  <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {/* Antes este botón solo salía si la ausencia estaba
                        pendiente, así que en cuanto el profesor la
                        justificaba dirección se quedaba sin poder
                        revisarla ni añadir observaciones. */}
                    <button onClick={() => { setAusenciaGestion(a); setComentarioJust(a.comentario_secretario||''); setObsDirectivo(a.observaciones_directivo||''); }} style={{ padding: '7px 14px', borderRadius: 7, border: '1.5px solid #93c5fd', backgroundColor: '#dbeafe', color: '#1e40af', fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>📋 Gestionar</button>
                    <button onClick={() => generarPDFAusencia(a)} style={{ padding: '7px 14px', borderRadius: 7, border: '1.5px solid #6ee7b7', backgroundColor: '#d1fae5', color: '#065f46', fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>📄 PDF</button>
                    <button onClick={() => eliminarAusencia(a.id)} style={{ padding: '7px 14px', borderRadius: 7, border: '1.5px solid #fca5a5', backgroundColor: '#fee2e2', color: rojo, fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>🗑️ Eliminar</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ===== FORMULARIO MANUAL ===== */}
        {/* ===== ESCENARIO DEL DIA ===== */}
        {vista === 'escenario' && (
          <div>
            <div style={{ backgroundColor: 'white', borderRadius: 12, padding: 16, marginBottom: 14, border: '1px solid #e5e7eb' }}>
              <label style={{ fontSize: 13, fontWeight: 700, color: azul, display: 'block', marginBottom: 8 }}>
                📅 ¿Qué día quieres consultar?
              </label>
              <input type="date" value={fechaEscenario} onChange={e => setFechaEscenario(e.target.value)}
                style={{ padding: '11px 12px', borderRadius: 8, border: '1.5px solid #ddd', fontSize: 14, width: '100%', maxWidth: 260, boxSizing: 'border-box' }} />
              <div style={{ marginTop: 8, fontSize: 12, color: '#666', lineHeight: 1.5 }}>
                Todo lo que hay previsto ese día, por orden de prioridad: ausencias, extraescolares, formación y DLD.
              </div>
            </div>
            <EscenarioDia fecha={fechaEscenario} />
          </div>
        )}

        {vista === 'bajas' && <PanelBajas />}

        {vista === 'manual' && (
          <div style={{ backgroundColor: 'white', borderRadius: 14, padding: 20, boxShadow: '0 2px 12px rgba(0,0,0,0.07)' }}>
            <div style={{ backgroundColor: '#fff7ed', border: '1.5px solid #fed7aa', borderRadius: 10, padding: '10px 14px', marginBottom: 20, fontSize: 13, color: '#92400e' }}>
              ✍️ Estás registrando una ausencia <strong>en nombre de un profesor</strong>. Las tareas son opcionales.
            </div>

            {/* PROFESOR */}
            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 13, fontWeight: 700, color: azul, display: 'block', marginBottom: 5 }}>👨‍🏫 Profesor *</label>
              <select value={profesorSeleccionado} onChange={e => { setProfesorSeleccionado(e.target.value); cargarHorarioProfesor(e.target.value, fechaInicio, fechaFin); }} style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1.5px solid #ddd', fontSize: 14, boxSizing: 'border-box' }}>
                <option value="">-- Selecciona el profesor --</option>
                {profesores.map(p => <option key={p.id} value={p.id}>{p.apellidos}, {p.nombre} {p.departamento ? `· ${p.departamento}` : ''}</option>)}
              </select>
            </div>

            {/* FECHAS */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
              <div>
                <label style={{ fontSize: 13, fontWeight: 700, color: azul, display: 'block', marginBottom: 5 }}>📅 Fecha inicio *</label>
                <input type="date" value={fechaInicio} onChange={e => { const nueva = e.target.value; setFechaInicio(nueva); const hasta = fechaFin || nueva; if (!fechaFin) setFechaFin(nueva); cargarHorarioProfesor(profesorSeleccionado, nueva, hasta); }} style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1.5px solid #ddd', fontSize: 14, boxSizing: 'border-box' }} />
              </div>
              <div>
                <label style={{ fontSize: 13, fontWeight: 700, color: azul, display: 'block', marginBottom: 5 }}>📅 Fecha fin</label>
                {!bajaProlongada ? (
                  <input type="date" value={fechaFin} min={fechaInicio} onChange={e => { const nueva = e.target.value; setFechaFin(nueva); cargarHorarioProfesor(profesorSeleccionado, fechaInicio, nueva); }} style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1.5px solid #ddd', fontSize: 14, boxSizing: 'border-box' }} />
                ) : (
                  <div style={{ padding: '10px 12px', borderRadius: 8, backgroundColor: '#fef2f2', border: '1.5px solid #fca5a5', fontSize: 13, color: '#b91c1c', fontWeight: 600 }}>
                    🏥 Sin fecha fin — Baja prolongada
                  </div>
                )}
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, cursor: 'pointer', fontSize: 12, color: '#b91c1c', fontWeight: 700 }}>
                  <input type="checkbox" checked={bajaProlongada} onChange={e => setBajaProlongada(e.target.checked)} style={{ width: 16, height: 16 }} />
                  🏥 Baja prolongada (sin fecha fin — hasta que vuelva o llegue sustituto)
                </label>
              </div>
            </div>

            {/* HORARIO CARGADO AUTOMÁTICAMENTE */}
            {cargandoHorario && (
              <div style={{ marginBottom: 16, padding: '10px 14px', backgroundColor: '#eff6ff', borderRadius: 8, fontSize: 13, color: '#1e40af' }}>
                ⏳ Cargando horario del profesor...
              </div>
            )}
            {!cargandoHorario && Object.keys(horario).length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: azul, marginBottom: 8 }}>📅 Horario del día (cargado automáticamente)</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px,1fr))', gap: 8 }}>
                  {HORAS.map(h => {
                    const datos = horario[h.id];
                    if (!datos) return (
                      <div key={h.id} style={{ padding: '8px 10px', borderRadius: 8, backgroundColor: '#f3f4f6', fontSize: 12, color: '#aaa', textAlign: 'center' }}>
                        {h.label}<br/><span style={{ fontSize: 10 }}>Libre</span>
                      </div>
                    );
                    const esClase = datos.tipo === 'clase';
                    return (
                      <div key={h.id} style={{ padding: '8px 10px', borderRadius: 8, backgroundColor: esClase ? '#dbeafe' : '#fef3c7', border: `1.5px solid ${esClase ? '#93c5fd' : '#fcd34d'}`, fontSize: 12 }}>
                        <div style={{ fontWeight: 700, color: esClase ? '#1e40af' : '#92400e' }}>{h.label}</div>
                        {esClase && <div style={{ fontSize: 11, marginTop: 2, color: '#1e40af' }}>{datos.grupo}</div>}
                        {!esClase && <div style={{ fontSize: 11, marginTop: 2, color: '#92400e' }}>🛡️ Guardia</div>}
                      </div>
                    );
                  })}
                </div>
                <div style={{ marginTop: 8, fontSize: 12, color: '#888' }}>
                  Las horas de clase serán cubiertas por los profesores de guardia asignados en el cuadrante.
                </div>
              </div>
            )}

            {/* MOTIVO (lista unica Delphos) */}
            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 13, fontWeight: 700, color: azul, display: 'block', marginBottom: 8 }}>📋 Motivo de la ausencia *</label>
              <select value={subtipo} onChange={e => { const v = e.target.value; setSubtipo(v); setTipo(v ? tipoDeMotivo(v) : 'imprevista'); }}
                style={{ width: '100%', padding: '12px', borderRadius: 8, border: `1.5px solid ${subtipo ? verde : '#ddd'}`, fontSize: 14, boxSizing: 'border-box', backgroundColor: subtipo ? '#f0fdf4' : 'white', fontWeight: subtipo ? 600 : 400, color: subtipo ? verde : '#666', cursor: 'pointer' }}>
                <option value="">-- Selecciona el motivo --</option>
                {MOTIVOS_AUSENCIA.map(m => (
                  <option key={m.valor} value={m.valor}>{m.emoji} {m.label}</option>
                ))}
              </select>
              {subtipo && tipoDeMotivo(subtipo) === 'imprevista' && (
                <div style={{ marginTop: 8, padding: '9px 12px', borderRadius: 8, backgroundColor: '#fef2f2', border: '1px solid #fecaca', fontSize: 12, color: '#991b1b', lineHeight: 1.4 }}>
                  ℹ️ El profesor debe aportar justificación en un plazo de 3 días hábiles.
                </div>
              )}
            </div>

            {/* OBSERVACIONES */}
            <div style={{ marginBottom: 20 }}>
              <label style={{ fontSize: 13, fontWeight: 700, color: azul, display: 'block', marginBottom: 5 }}>
                📝 {subtipo === 'otros' ? 'Especifica el motivo *' : 'Observaciones (opcional)'}
              </label>
              <textarea value={motivo} onChange={e => setMotivo(e.target.value)}
                placeholder={subtipo === 'otros' ? 'Especifica el motivo de la ausencia...' : 'Detalle adicional si es necesario...'}
                rows={2} style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: `1.5px solid ${subtipo === 'otros' && !motivo.trim() ? '#fca5a5' : '#ddd'}`, fontSize: 13, boxSizing: 'border-box', resize: 'vertical' }} />
            </div>

            {/* VARIOS DÍAS: tarea por módulo/grupo, igual que en el
                formulario del propio profesorado. Antes esta pantalla no
                distinguía: si se registraba una baja de varios días por
                teléfono, se mandaban las horas de un solo día (el de
                inicio) como si valieran para todos los días del rango,
                aunque el horario cambie de un día a otro. */}
            {gruposUnicos.length > 0 && (
              <div style={{ marginBottom: 20 }}>
                <div style={{ backgroundColor: '#fef3c7', border: '1.5px solid #fbbf24', borderRadius: 10, padding: '10px 14px', marginBottom: 10, fontSize: 13, color: '#92400e' }}>
                  📅 Ausencia de varios días — la tarea se deja por módulo/grupo, no hora por hora.
                </div>
                {gruposUnicos.map(u => {
                  const key = `${u.grupo}|${u.materia}`;
                  const t = tareasBloque[key] || {};
                  return (
                    <div key={key} style={{ borderRadius: 10, border: '1.5px solid #ddd', marginBottom: 8, padding: '10px 14px' }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: azul, marginBottom: 6 }}>
                        {u.grupo}{u.materia ? ` · ${u.materia}` : ''}
                      </div>
                      <textarea value={t.instrucciones || ''}
                        onChange={e => setTareasBloque(tb => ({ ...tb, [key]: { ...tb[key], instrucciones: e.target.value } }))}
                        placeholder="Tarea para este grupo (opcional — ponla solo si el profesor la dictó por teléfono)"
                        rows={2}
                        style={{ width: '100%', padding: '8px 10px', borderRadius: 7, border: '1.5px solid #ddd', fontSize: 12, boxSizing: 'border-box', resize: 'vertical' }} />
                    </div>
                  );
                })}
              </div>
            )}

            {/* UN SOLO DÍA: horario hora por hora */}
            {gruposUnicos.length === 0 && (
            <div style={{ marginBottom: 20 }}>
              <label style={{ fontSize: 13, fontWeight: 700, color: azul, display: 'block', marginBottom: 4 }}>🕐 Horario afectado</label>
              <div style={{ fontSize: 12, color: '#888', marginBottom: 10 }}>Marca las horas. Las tareas son opcionales — ponlas solo si el profesor las dictó por teléfono. Pulsa de nuevo un tipo ya marcado para quitarlo si esa hora no es de ausencia.</div>

              {HORAS.map(hora => {
                const val = horario[hora.id];
                const esRecreo = hora.id === 'recreo';
                const esEditando = horaEditando === hora.id;
                return (
                  <div key={hora.id} style={{ borderRadius: 10, border: `1.5px solid ${val ? (val.tipo === 'clase' ? '#fbbf24' : '#93c5fd') : '#e0e0e0'}`, marginBottom: 8, overflow: 'hidden' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', backgroundColor: val ? (val.tipo === 'clase' ? '#fffbeb' : '#eff6ff') : 'white' }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: azul, minWidth: 60 }}>{hora.label}</span>
                      <div style={{ display: 'flex', gap: 6, flex: 1, flexWrap: 'wrap' }}>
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
                                <button key={g} onClick={() => setGrupo(hora.id, g)} style={{ padding: '6px 12px', borderRadius: 7, border: '1.5px solid #ddd', backgroundColor: 'white', cursor: 'pointer', fontSize: 12, color: '#333' }}>
                                  {g}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* GRUPO + TAREA OPCIONAL */}
                    {val && val.grupo && !esEditando && (
                      <div style={{ padding: '10px 14px', borderTop: '1px solid #eee', backgroundColor: '#fafafa' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: val.tipo === 'clase' ? 8 : 0 }}>
                          <span style={{ fontSize: 12, backgroundColor: '#e0e7ff', color: '#3730a3', padding: '3px 10px', borderRadius: 20, fontWeight: 700 }}>{val.grupo}</span>
                          <button onClick={() => { setHoraEditando(hora.id); setEtapaSeleccionada(''); }} style={{ fontSize: 11, color: '#888', background: 'none', border: 'none', cursor: 'pointer' }}>Cambiar</button>
                        </div>
                        {val.tipo === 'clase' && (
                          <textarea value={val.instrucciones || ''} onChange={e => setHorario(h => ({ ...h, [hora.id]: { ...h[hora.id], instrucciones: e.target.value } }))}
                            placeholder="📝 Tarea para el alumnado (opcional — si la dictó por teléfono)" rows={2}
                            style={{ width: '100%', padding: '8px 10px', borderRadius: 7, border: '1.5px solid #ddd', fontSize: 12, boxSizing: 'border-box', resize: 'vertical' }} />
                        )}
                      </div>
                    )}

                    {val && !val.grupo && !esEditando && (
                      <div style={{ padding: '8px 14px', borderTop: '1px solid #eee' }}>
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

            <button onClick={enviarManual} disabled={enviando} style={{ width: '100%', padding: 14, borderRadius: 10, border: 'none', backgroundColor: naranja, color: 'white', fontWeight: 800, fontSize: 15, cursor: enviando ? 'not-allowed' : 'pointer', opacity: enviando ? 0.7 : 1 }}>
              {enviando ? '⏳ Registrando...' : '✍️ Registrar ausencia'}
            </button>
          </div>
        )}
      </div>

      {/* MODAL GESTIÓN JUSTIFICACIÓN */}
      {ausenciaGestion && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }} onClick={e => e.target === e.currentTarget && setAusenciaGestion(null)}>
          <div style={{ backgroundColor: 'white', borderRadius: 14, padding: 24, maxWidth: 500, width: '100%', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontWeight: 800, fontSize: 16, color: azul }}>📋 Gestionar justificación</div>
              <button onClick={() => setAusenciaGestion(null)} style={{ background: 'none', border: 'none', fontSize: 22, cursor: 'pointer', color: '#888' }}>✕</button>
            </div>
            <div style={{ fontSize: 14, color: '#555', marginBottom: 4 }}><strong>{ausenciaGestion.profesor_nombre}</strong></div>
            <div style={{ fontSize: 13, color: '#888', marginBottom: 8 }}>
              {ausenciaGestion.tipo === 'prevista' ? '📆 Prevista' : '🚨 Imprevista'}
              {ausenciaGestion.subtipo && SUBTIPOS[ausenciaGestion.subtipo] && (
                <span style={{ marginLeft: 8, padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 700, backgroundColor: '#eff6ff', color: '#1e40af', border: '1px solid #bfdbfe' }}>
                  {SUBTIPOS[ausenciaGestion.subtipo].emoji} {SUBTIPOS[ausenciaGestion.subtipo].label}
                </span>
              )}
              {ausenciaGestion.motivo && <span style={{ marginLeft: 8 }}>· {ausenciaGestion.motivo}</span>}
            </div>

            {/* JUSTIFICACIÓN DEL PROFESOR */}
            <div style={{ padding: '10px 12px', backgroundColor: '#eff6ff', borderRadius: 8, marginBottom: 12, fontSize: 13 }}>
              <strong style={{ color: '#1e40af' }}>Justificación del profesor:</strong>
              {ausenciaGestion.justificacion_texto
                ? <div style={{ color: '#1e40af', marginTop: 4 }}>{ausenciaGestion.justificacion_texto}</div>
                : <div style={{ color: '#aaa', fontStyle: 'italic', marginTop: 4 }}>Aún no ha aportado justificación.</div>
              }
              {ausenciaGestion.justificacion_url && (
                <div style={{ display: 'flex', gap: 10, marginTop: 6, flexWrap: 'wrap' }}>
                  <a href={urlVer(ausenciaGestion.justificacion_url)} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#1e40af', fontWeight: 600, fontSize: 12 }}>👁️ Ver documento</a>
                  <a href={urlDescarga(ausenciaGestion.justificacion_url, ausenciaGestion)} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#065f46', fontWeight: 600, fontSize: 12 }}>📥 Descargar</a>
                </div>
              )}
            </div>

            {/* OBSERVACIONES PRIVADAS DIRECTIVO */}
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 13, fontWeight: 700, color: '#1e40af', display: 'block', marginBottom: 5 }}>🔒 Observaciones internas (solo directivo)</label>
              <textarea value={obsDirectivo} onChange={e => setObsDirectivo(e.target.value)}
                placeholder="Notas internas sobre esta ausencia (no visibles para el profesor)..."
                rows={2} style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1.5px solid #bfdbfe', backgroundColor: '#eff6ff', fontSize: 13, boxSizing: 'border-box', resize: 'vertical' }} />
            </div>

            {/* COMENTARIO PARA EL PROFESOR */}
            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 13, fontWeight: 600, color: azul, display: 'block', marginBottom: 5 }}>💬 Comentario para el profesor (obligatorio si rechazas)</label>
              <textarea value={comentarioJust} onChange={e => setComentarioJust(e.target.value)} placeholder="Motivo de aprobación o rechazo..." rows={2} style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1.5px solid #ddd', fontSize: 13, boxSizing: 'border-box', resize: 'vertical' }} />
            </div>

            <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
              <button onClick={() => aprobarJustificacion(ausenciaGestion.id)} disabled={procesando} style={{ flex: 1, padding: 11, borderRadius: 8, border: 'none', backgroundColor: '#d1fae5', color: '#065f46', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>✅ Aprobar</button>
              <button onClick={() => rechazarJustificacion(ausenciaGestion.id)} disabled={procesando} style={{ flex: 1, padding: 11, borderRadius: 8, border: 'none', backgroundColor: '#fee2e2', color: rojo, fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>❌ Rechazar</button>
            </div>
            <button onClick={() => generarPDFAusencia(ausenciaGestion)} style={{ width: '100%', padding: 11, borderRadius: 8, border: '1.5px solid #6ee7b7', backgroundColor: '#f0fdf4', color: '#065f46', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
              📄 Generar PDF completo (con justificación y observaciones)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

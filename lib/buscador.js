/**
 * BUSCADOR DE LA APP
 *
 * Petición de José María (03/12/2026): un buscador para escribir lo que
 * se quiere hacer y que lleve directamente a la pantalla. Decidido con
 * Luis Javier: de momento sin IA, solo un catálogo de destinos con las
 * palabras con las que la gente los busca.
 *
 * CADA MÓDULO NUEVO SE AÑADE AQUÍ con sus palabras, y aparece solo en el
 * buscador. Las palabras son como habla el claustro: «moscoso», «día
 * libre», «baja», «excursión»… No hace falta poner tildes ni plurales:
 * se buscan sin tildes y por el principio de la palabra.
 *
 * 'acceso' — quién lo ve (el servidor sigue protegiendo cada pantalla;
 * esto es solo para no enseñar lo que alguien no puede abrir):
 *   todos       · todo el profesorado
 *   gestion     · director, secretario y jefatura de estudios
 *   jefe_dpto   · jefes de departamento y equipo directivo
 *   tutor       · tutores y equipo directivo
 *   planos      · equipo directivo y responsable de PRL (#271)
 *   presupuestos· jefes de departamento, coordinadores de Erasmus y equipo directivo
 */

import { INVENTARIO_ABIERTO } from '@/lib/inventario';
import { PRESUPUESTOS_ABIERTO } from '@/lib/presupuestos';

export const DESTINOS = [
  // ── Módulos del profesorado ──────────────────────────────────
  { id: 'guardias', emoji: '🛡️', titulo: 'Guardias', href: '/guardias', seccion: 'Módulos', acceso: 'todos',
    palabras: ['mis guardias', 'cuadrante', 'cubrir', 'fichar guardia', 'quien falta', 'ausentes hoy', 'contador de guardias', 'franjas', 'planilla'] },
  { id: 'ausencias', emoji: '🏥', titulo: 'Notifica una Ausencia', href: '/ausencias', seccion: 'Módulos', acceso: 'todos',
    palabras: ['ausencia', 'faltar', 'falta', 'no vengo', 'medico', 'cita medica', 'enfermo', 'baja', 'licencia por enfermedad', 'tareas', 'dejar tarea', 'justificante', 'justificar'] },
  { id: 'dld', emoji: '📄', titulo: 'Días de libre disposición', href: '/dld', seccion: 'Módulos', acceso: 'todos',
    palabras: ['dld', 'moscoso', 'dia libre', 'libre disposicion', 'asuntos propios', 'canoso', 'pedir dia'] },
  { id: 'actividades', emoji: '🎒', titulo: 'Actividades Complementarias', href: '/actividades', seccion: 'Módulos', acceso: 'todos',
    palabras: ['actividad', 'excursion', 'salida', 'extraescolar', 'complementaria', 'visita', 'viaje', 'pga', 'charla', 'feria'] },
  { id: 'formacion', emoji: '🎓', titulo: 'Formación', href: '/formacion', seccion: 'Módulos', acceso: 'todos',
    palabras: ['curso', 'jornada', 'formacion', 'cursillo', 'congreso', 'permiso de formacion'] },
  { id: 'eventos', emoji: '🗓️', titulo: 'Calendario', href: '/eventos', seccion: 'Módulos', acceso: 'todos',
    palabras: ['calendario', 'eventos', 'evaluacion', 'evaluaciones', 'reunion', 'fechas', 'festivos', 'calendario escolar'] },
  { id: 'calendario-oficial', emoji: '📆', titulo: 'Calendario oficial del curso', href: '/eventos?vista=oficial', seccion: 'Módulos', acceso: 'todos',
    palabras: ['calendario oficial', 'consejeria', 'festivos', 'vacaciones', 'navidad', 'semana santa', 'dias lectivos'] },
  { id: 'autorizaciones', emoji: '📋', titulo: 'Autorizaciones del alumnado', href: '/autorizaciones', seccion: 'Módulos', acceso: 'todos',
    palabras: ['autorizaciones', 'alumnos', 'permiso', 'imagen', 'fotos', 'seguro escolar', 'tutoria', 'mi tutoria', 'restricciones'] },
  { id: 'horario', emoji: '🕐', titulo: 'Mi horario de la semana', href: '/horario', seccion: 'Módulos', acceso: 'todos',
    palabras: ['horario', 'mi horario', 'semana', 'horario de un compañero', 'donde esta', 'horarios del centro', 'aula de'] },
  { id: 'horario-hoy', emoji: '📅', titulo: 'Mi horario de hoy', href: '/horario?vista=hoy', seccion: 'Módulos', acceso: 'todos',
    palabras: ['hoy', 'que tengo hoy', 'clases de hoy', 'horario hoy'] },
  { id: 'aulas', emoji: '🧭', titulo: 'Dónde está un aula', href: '/aulas', seccion: 'Módulos', acceso: 'todos',
    palabras: ['aula', 'aulas', 'plano', 'croquis', 'edificio', 'planta', 'donde esta el aula', 'buscar aula'] },
  { id: 'mantenimiento', emoji: '🔧', titulo: 'Incidencias de mantenimiento', href: '/mantenimiento', seccion: 'Módulos', acceso: 'todos',
    palabras: ['averia', 'roto', 'rota', 'arreglar', 'persiana', 'cristal', 'puerta', 'cerradura', 'enchufe', 'luz', 'calefaccion', 'aire', 'grifo', 'mantenimiento', 'desperfecto'] },
  { id: 'limpieza', emoji: '🧹', titulo: 'Incidencia de limpieza', href: '/limpieza', seccion: 'Módulos', acceso: 'todos',
    palabras: ['limpieza', 'sucio', 'papel', 'jabon', 'baño', 'basura', 'qr limpieza'] },
  { id: 'compras', emoji: '🛒', titulo: 'Solicitud de compras', href: '/compras', seccion: 'Módulos', acceso: 'jefe_dpto',
    palabras: ['compra', 'comprar', 'material', 'pedido', 'factura', 'presupuesto', 'gasto departamento'] },
  { id: 'inventario', emoji: '📦', titulo: 'Inventario', href: '/inventario', seccion: 'Módulos', acceso: 'jefe_dpto', oculto: !INVENTARIO_ABIERTO,
    palabras: ['inventario', 'material', 'revision', 'bienes', 'libro de inventario', 'alta de bien'] },
  { id: 'presupuestos', emoji: '💶', titulo: 'Presupuestos y Erasmus', href: '/presupuestos', seccion: 'Módulos', acceso: 'presupuestos', oculto: !PRESUPUESTOS_ABIERTO,
    palabras: ['presupuesto', 'presupuesto del departamento', 'cuanto queda', 'dinero', 'gastos', 'ingresos', 'erasmus', 'proyecto erasmus', 'gece'] },
  { id: 'reservas', emoji: '🏫', titulo: 'Reservar aulas y materiales', href: '/reservas', seccion: 'Módulos', acceso: 'todos',
    palabras: ['reservar', 'reserva', 'aula libre', 'salon de actos', 'chromebook', 'tablets', 'carro', 'robotica', 'aula diversificada', 'examen'] },
  { id: 'comisiones', emoji: '🚐', titulo: 'Comisiones de servicio', href: '/comisiones', seccion: 'Módulos', acceso: 'gestion',
    palabras: ['comision de servicio', 'dietas', 'kilometraje', 'fct', 'visita fct', 'desplazamiento', 'impreso comision'] },
  { id: 'salidas', emoji: '🚪', titulo: 'Salidas del centro', href: '/salidas', seccion: 'Módulos', acceso: 'todos',
    palabras: ['salida', 'salgo', 'salir un rato', 'compras taller', 'comprar material', 'visita empresa', 'dual', 'fp dual', 'he vuelto', 'salida corta'] },
  { id: 'incidencias-app', emoji: '🐞', titulo: 'Incidencias y sugerencias de la app', href: '/incidencias', seccion: 'Módulos', acceso: 'todos',
    palabras: ['fallo', 'error', 'no funciona', 'sugerencia', 'idea', 'mejora', 'bug', 'problema app'] },
  { id: 'mis-datos', emoji: '👤', titulo: 'Mis datos', href: '/mis-datos', seccion: 'Módulos', acceso: 'todos',
    palabras: ['mis datos', 'perfil', 'correo', 'telefono', 'departamento', 'antiguedad', 'soy tutor', 'tamaño de letra', 'letra grande', 'contraseña'] },
  { id: 'hoja-servicios', emoji: '📑', titulo: 'Subir la hoja de servicios', href: '/mis-datos#hoja-servicios', seccion: 'Módulos', acceso: 'todos',
    palabras: ['hoja de servicios', 'servicios prestados', 'antiguedad en el cuerpo', 'trienios', 'sexenios'] },

  // ── Panel de Gestión (equipo directivo) ──────────────────────
  { id: 'g-guardias', emoji: '🛡️', titulo: 'Gestión de guardias', href: '/gestion/guardias', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['guardias', 'recalcular', 'asignar guardia', 'anular guardia', 'guardia imprevista', 'informe de guardias', 'sin cubrir'] },
  { id: 'g-ausencias', emoji: '🏥', titulo: 'Gestión de ausencias', href: '/gestion/ausencias', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['ausencias', 'justificantes', 'faltas del profesorado', 'informe mensual', 'delegacion', 'registrar ausencia'] },
  { id: 'g-escenario', emoji: '🗺️', titulo: 'Escenario del día', href: '/gestion/ausencias?vista=escenario', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['escenario', 'quien falta hoy', 'resumen del dia', 'analisis del dia'] },
  { id: 'g-bajas', emoji: '🩺', titulo: 'Bajas y sustituciones', href: '/gestion/ausencias?vista=bajas', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['baja', 'sustituto', 'sustitucion', 'alta', 'se incorpora', 'interino'] },
  { id: 'g-dld', emoji: '📄', titulo: 'Gestión de DLD', href: '/gestion/dld', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['dld', 'moscosos', 'conceder dia', 'resolver dld', 'libre disposicion'] },
  { id: 'g-actividades', emoji: '🎒', titulo: 'Gestión de actividades', href: '/gestion/actividades', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['actividades', 'autorizar actividad', 'excursiones', 'pga', 'cargar pga'] },
  { id: 'g-formacion', emoji: '🎓', titulo: 'Formación del profesorado', href: '/gestion/formacion', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['formacion', 'autorizar curso', 'informe formacion'] },
  { id: 'g-comisiones', emoji: '🚐', titulo: 'Gestión de comisiones de servicio', href: '/gestion/comisiones', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['comisiones', 'dietas', 'fct', 'autorizar comision'] },
  { id: 'g-salidas', emoji: '🚪', titulo: 'Registro de salidas del centro', href: '/salidas?vista=direccion', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['salidas', 'quien esta fuera', 'fuera del centro', 'registro salidas'] },
  { id: 'g-autorizaciones', emoji: '📋', titulo: 'Autorizaciones del alumnado (gestión)', href: '/gestion/autorizaciones', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['autorizaciones', 'seguro escolar', 'imagen', 'alumnado'] },
  { id: 'g-sala', emoji: '📺', titulo: 'Panel de la sala de profesores', href: '/gestion/sala', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['tele', 'television', 'pantalla sala', 'sala de profesores', 'cartel', 'aviso en la tele'] },
  { id: 'sala', emoji: '🖥️', titulo: 'Abrir la pantalla de la sala', href: '/sala', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['pantalla', 'tele', 'sala'] },
  { id: 'g-personal', emoji: '👥', titulo: 'Personal (profesorado)', href: '/gestion/personal', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['profesores', 'personal', 'fichas', 'roles', 'permisos', 'alta profesor', 'claustro', 'telefono de'] },
  { id: 'g-mantenimiento', emoji: '🔧', titulo: 'Gestión de mantenimiento', href: '/gestion/mantenimiento', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['averias', 'mantenimiento', 'conserjes', 'reparaciones', 'hoja conserjes'] },
  { id: 'g-compras', emoji: '🛒', titulo: 'Gestión de compras', href: '/gestion/compras', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['compras', 'pedidos', 'facturas', 'material'] },
  { id: 'g-inventario', emoji: '📦', titulo: 'Gestión de inventario', href: '/gestion/inventario', seccion: 'Gestión', acceso: 'gestion', oculto: !INVENTARIO_ABIERTO,
    palabras: ['inventario', 'material', 'revision', 'bienes', 'libro de inventario', 'dar de baja', 'traspaso'] },
  { id: 'g-presupuestos', emoji: '💶', titulo: 'Gestión de presupuestos y Erasmus', href: '/gestion/presupuestos', seccion: 'Gestión', acceso: 'gestion', oculto: !PRESUPUESTOS_ABIERTO,
    palabras: ['presupuesto', 'presupuestos', 'erasmus', 'gece', 'cuadro de mandos', 'subir presupuestos', 'coordinador erasmus', 'gastos'] },
  { id: 'g-datos', emoji: '🗄️', titulo: 'Datos del centro', href: '/gestion/datos', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['delphos', 'penalara', 'importar', 'subir horarios', 'alumnos', 'matriculas', 'grupos', 'cargar datos', 'curso academico'] },
  { id: 'g-valoraciones', emoji: '⭐', titulo: 'Valoración de módulos', href: '/gestion/valoraciones', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['valoracion', 'encuesta', 'estrellas', 'ronda'] },
  { id: 'g-planos', emoji: '🗺️', titulo: 'Planos del centro', href: '/gestion/planos', seccion: 'Gestión', acceso: 'planos',
    palabras: ['plano', 'planos', 'cuadro electrico', 'cuadro de luces', 'diferencial', 'llave de paso', 'cortar el agua', 'cortar la luz', 'gas', 'extintor', 'bie', 'hidrante', 'desfibrilador', 'contador', 'arqueta', 'emergencia', 'evacuacion'] },
  { id: 'g-copia', emoji: '💾', titulo: 'Copia de seguridad', href: '/gestion/copia', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['copia', 'backup', 'seguridad', 'descargar datos', 'respaldo'] },
  { id: 'g-avisos', emoji: '📣', titulo: 'Avisos al claustro', href: '/gestion/comunicaciones', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['aviso', 'avisar', 'comunicado', 'mensaje', 'notificacion', 'enviar aviso', 'push'] },
  { id: 'g-equipos', emoji: '👪', titulo: 'Equipos para avisos', href: '/gestion/comunicaciones?seccion=equipos', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['equipos', 'grupos de profesores', 'lista de envio'] },
  { id: 'g-votaciones', emoji: '🗳️', titulo: 'Votaciones sueltas', href: '/gestion/votaciones', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['votacion', 'votar', 'urna'] },
  { id: 'g-convocatorias', emoji: '🏛️', titulo: 'Convocatorias oficiales', href: '/gestion/convocatorias', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['convocatoria', 'claustro', 'reunion', 'consejo escolar', 'ccp', 'orden del dia', 'acta', 'fichaje', 'votaciones'] },
  { id: 'g-incidencias', emoji: '🐞', titulo: 'Incidencias y sugerencias (gestión)', href: '/gestion/incidencias', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['incidencias', 'sugerencias', 'quejas', 'fallos app'] },
  { id: 'gestion', emoji: '⚙️', titulo: 'Panel de Gestión', href: '/gestion', seccion: 'Gestión', acceso: 'gestion',
    palabras: ['gestion', 'panel de gestion', 'direccion'] },
];

/**
 * Listado sencillo de los módulos que esta persona puede abrir, por orden
 * alfabético (lo que sale al pinchar en el buscador del panel del
 * profesor, antes de escribir). Solo los módulos en sí: los atajos a una
 * vista concreta (con «?» o «#», p. ej. «Mi horario de hoy») salen solo
 * al buscar.
 */
export function listar(perfil, seccion = 'Módulos') {
  return DESTINOS
    .filter(d => !d.oculto && d.seccion === seccion && !/[?#]/.test(d.href) && puedeVer(d, perfil))
    .sort((a, b) => a.titulo.localeCompare(b.titulo, 'es'));
}

/** Sin tildes, en minúsculas y sin signos: «Baño» → «bano». */
export function normalizar(t) {
  return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** ¿Puede esta persona ver este destino? */
export function puedeVer(destino, { rolGestion = '', roles = [] } = {}) {
  const directivo = ['director', 'secretario', 'jefe_estudios'].includes(rolGestion);
  switch (destino.acceso) {
    case 'todos': return true;
    case 'gestion': return directivo;
    case 'jefe_dpto': return directivo || roles.includes('jefe_departamento');
    case 'tutor': return directivo || roles.includes('tutor');
    case 'planos': return directivo || roles.includes('responsable_prl');
    case 'presupuestos': return directivo || roles.includes('jefe_departamento') || roles.includes('coordinador_erasmus');
    default: return false;
  }
}

// Palabras que no ayudan a buscar: «quiero pedir un día» busca «pedir dia».
const VACIAS = new Set(['el', 'la', 'los', 'las', 'un', 'una', 'de', 'del', 'a', 'al', 'en', 'y', 'o',
  'mi', 'mis', 'me', 'para', 'por', 'con', 'que', 'quiero', 'como', 'donde', 'se', 'lo', 'le', 'es',
  'esta', 'estan', 'hay', 'hacer', 'tengo', 'necesito', 'puedo', 'ver']);

/**
 * Busca lo escrito y devuelve los destinos ordenados (los mejores
 * primero). Cada palabra escrita tiene que aparecer en el título o en
 * sus palabras, por el principio de una palabra («excur» → excursión).
 */
export function buscar(texto, perfil, max = 8, seccion = null) {
  const q = normalizar(texto);
  if (!q) return [];
  let terminos = q.split(' ').filter(t => !VACIAS.has(t));
  if (terminos.length === 0) terminos = q.split(' ');

  // Un código de aula («A141», «b005»): directo al croquis con el aula.
  const aula = terminos.find(t => /^[a-z]\d{2,4}$/.test(t));
  const deAula = aula ? [{
    id: 'aula-' + aula, emoji: '🧭', titulo: `Dónde está el aula ${aula.toUpperCase()}`,
    href: `/aulas?aula=${aula.toUpperCase()}`, seccion: 'Módulos', puntos: 100,
  }] : [];
  const resto = terminos.filter(t => t !== aula);
  if (aula && resto.length === 0) return deAula;

  const todas = puntuar(resto.length ? resto : terminos, q, perfil, true, seccion);
  // Si nada casa con todas las palabras, lo que case con alguna.
  const lista = todas.length ? todas : puntuar(resto.length ? resto : terminos, q, perfil, false, seccion);
  return [...deAula, ...lista].slice(0, max);
}

function puntuar(terminos, q, perfil, exigirTodas, seccion = null) {

  const resultados = [];
  for (const d of DESTINOS) {
    if (d.oculto) continue;   // módulo en pruebas (p. ej. inventario)
    if (seccion && d.seccion !== seccion) continue;
    if (!puedeVer(d, perfil)) continue;
    const titulo = normalizar(d.titulo);
    const palabras = d.palabras.map(normalizar);
    const todo = [titulo, ...palabras];
    const empiezaPalabra = (texto, t) => (' ' + texto).includes(' ' + t);

    let puntos = 0, valido = true;
    for (const t of terminos) {
      if (empiezaPalabra(titulo, t)) puntos += 10;
      // Con 1-2 letras solo cuenta el nombre: «g» no debe sacar
      // Mantenimiento por «grifo».
      else if (t.length < 3) { if (exigirTodas) { valido = false; break; } }
      else if (palabras.some(p => p === t)) puntos += 9;
      else if (palabras.some(p => empiezaPalabra(p, t))) puntos += 6;
      else if (todo.some(p => p.includes(t)) && t.length >= 4) puntos += 2;
      else if (exigirTodas) { valido = false; break; }
    }
    if (!valido || puntos === 0) continue;
    // La frase entera coincide con una de sus palabras: ese es.
    if (palabras.includes(q) || titulo === q) puntos += 15;
    else if (palabras.some(p => p.startsWith(q))) puntos += 5;
    resultados.push({ ...d, puntos });
  }
  return resultados.sort((a, b) => b.puntos - a.puntos || a.titulo.localeCompare(b.titulo, 'es'));
}

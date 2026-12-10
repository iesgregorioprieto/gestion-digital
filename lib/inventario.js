/**
 * INVENTARIO DEL CENTRO — datos comunes a las pantallas y a la API
 *
 * Lo usan los jefes de departamento (revisan el material de su
 * departamento cada curso) y Secretaría (lleva el Libro de Inventario).
 *
 * ── INTERRUPTOR ─────────────────────────────────────────────────────
 * Mientras INVENTARIO_ABIERTO sea false, el módulo está EN PRUEBAS:
 *   · Solo entra el equipo directivo: director, secretario y jefatura de
 *     estudios (lo comprueba el servidor, no el navegador).
 *   · No aparece en el panel del profesorado ni en el buscador.
 *   · En el panel de Gestión lo ve el equipo directivo, marcado «En pruebas».
 * Para abrirlo a jefes de departamento y equipo directivo (tras la
 * reunión del equipo directivo), basta con poner true aquí.
 */
export const INVENTARIO_ABIERTO = true;   // abierto el 10/12/2026

/** ¿Puede esta sesión entrar mientras el módulo está en pruebas? Todo el equipo directivo. */
export function entraEnPruebas(rolGestion) {
  return ['director', 'secretario', 'jefe_estudios'].includes(rolGestion);
}

/**
 * Inventarios de aulas especiales: los gestiona, además de Secretaría, el
 * responsable de esa aula en «Aulas Diversificadas y Materiales» (columna
 * responsable_email de reserva_recursos). Inventario → id del recurso.
 * Si cambia el responsable en reservas, cambia también aquí sin tocar nada.
 */
export const INVENTARIO_RECURSO = {
  'Aula ATECA': 'A142',
  'Aula del Futuro': 'A143',
  'Aula de Emprendimiento': 'A103',   // sin inventario anterior: empieza vacío y se llena con altas
  // Sin responsable en reservas: lo lleva cualquiera del equipo directivo
  'Salón de Actos Tomás Ángel González Molina': 'A200',
};
// Aulas Althia: pendiente de saber quién es su responsable (de momento, solo Secretaría)

/** ¿Es el inventario de un aula especial? (sin departamento, lo lleva su responsable) */
export const esInventarioDeAula = inv => Object.prototype.hasOwnProperty.call(INVENTARIO_RECURSO, inv);

export const HOJAS = [
  { n: 1, label: 'Bibliografía' },
  { n: 2, label: 'Equipos informáticos y sonido' },
  { n: 3, label: 'Mobiliario' },
  { n: 4, label: 'Maquinaria y equipos' },
  { n: 5, label: 'Material diverso' },
  { n: 6, label: 'Productos elaborados' },
  { n: 7, label: 'Otros' },
  { n: 8, label: 'Material de laboratorio' }, // solo Física y Química
];
export const nombreHoja = n => (HOJAS.find(h => h.n === Number(n)) || { label: `Hoja ${n}` }).label;
/**
 * Hojas en las que se puede dar de alta en ese inventario. La 8
 * (laboratorio) es de Física y Química, y de quien ya tenga bienes en ella
 * (Industrias Alimentarias los tiene en su inventario).
 */
export const hojasDe = (inventario, conBienes = []) =>
  HOJAS.filter(h => h.n !== 8 || inventario === 'Física y Química' || conBienes.includes(8));

/** Cantidad válida: mayor que 0, admite decimales (litros de reactivo…) */
export const cantidadValida = (n, max = 100000) => Number.isFinite(n) && n > 0 && n <= max && Math.abs(Math.round(n * 100) - n * 100) < 1e-9;

/** Una línea: algunas dependencias del inventario antiguo traen saltos de línea */
export const unaLinea = t => String(t ?? '').replace(/\s+/g, ' ').trim();

export const ESTADOS = {
  correcto:   { emoji: '✔', label: 'Correcto',                   corto: 'Correcto',    bg: '#dcfce7', borde: '#86efac', color: '#166534' },
  averiado:   { emoji: '⚠', label: 'Averiado / se puede reparar', corto: 'Averiado',    bg: '#fef9c3', borde: '#fde047', color: '#854d0e' },
  baja:       { emoji: '🗑', label: 'Para dar de baja',           corto: 'Para baja',   bg: '#ffedd5', borde: '#fdba74', color: '#9a3412' },
  no_esta:    { emoji: '✘', label: 'No está',                     corto: 'No está',     bg: '#fee2e2', borde: '#fca5a5', color: '#991b1b' },
  traspasado: { emoji: '↪', label: 'Traspasado a otro dpto.',     corto: 'Traspasado',  bg: '#dbeafe', borde: '#93c5fd', color: '#1e40af' },
};
export const ORDEN_ESTADOS = ['correcto', 'averiado', 'baja', 'no_esta', 'traspasado'];
export const INCIDENCIAS = ['averiado', 'baja', 'no_esta', 'traspasado'];

/** Dado de baja del todo: no se revisa ni cuenta para el % */
export const dadoDeBaja = b => Number(b?.quedan ?? (Number(b?.cantidad || 0) - Number(b?.cantidad_baja || 0))) <= 0;

/** «12/03/2019», o el año si el inventario antiguo no tenía fecha */
export function fechaAlta(b) {
  if (b?.fecha_alta) {
    const [a, m, d] = String(b.fecha_alta).slice(0, 10).split('-');
    return `${d}/${m}/${a}`;
  }
  return b?.anio_alta ? String(b.anio_alta) : '';
}
export function fechaCorta(f) {
  if (!f) return '';
  const [a, m, d] = String(f).slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

/** Hoy en Valdepeñas (AAAA-MM-DD), también en el servidor, que va en UTC */
export const hoyMadrid = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date());

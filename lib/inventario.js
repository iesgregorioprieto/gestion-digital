/**
 * INVENTARIO DEL CENTRO — datos comunes a las pantallas y a la API
 *
 * Lo usan los jefes de departamento (revisan el material de su
 * departamento cada curso) y Secretaría (lleva el Libro de Inventario).
 *
 * ── INTERRUPTOR ─────────────────────────────────────────────────────
 * Mientras INVENTARIO_ABIERTO sea false, el módulo está EN PRUEBAS:
 *   · Solo entra el secretario (lo comprueba el servidor, no el navegador).
 *   · No aparece en el panel del profesorado ni en el buscador.
 *   · En el panel de Gestión solo lo ve el secretario, marcado «En pruebas».
 * Para abrirlo a jefes de departamento y equipo directivo (tras la
 * reunión del equipo directivo), basta con poner true aquí.
 */
export const INVENTARIO_ABIERTO = false;

/** ¿Puede esta sesión entrar mientras el módulo está en pruebas? */
export function entraEnPruebas(rolGestion) {
  return rolGestion === 'secretario';
}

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
/** Hojas en las que se puede dar de alta en ese inventario */
export const hojasDe = inventario =>
  HOJAS.filter(h => h.n !== 8 || inventario === 'Física y Química');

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

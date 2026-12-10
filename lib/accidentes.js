/**
 * ACCIDENTES DE TRABAJO — datos comunes a las pantallas, la API y el
 * middleware (petición #269 de María Luz Navas, PRL).
 *
 * El módulo es para todo el claustro (qué hacer ante un accidente y
 * notificarlo) y dentro lleva la gestión e informes, que solo ven la
 * responsable de PRL y el equipo directivo.
 *
 * ── INTERRUPTOR ─────────────────────────────────────────────────────
 * Mientras ACCIDENTES_ABIERTO sea false, el módulo está EN PRUEBAS:
 *   · Solo entran la responsable de PRL y el equipo directivo (lo
 *     comprueba el servidor, en middleware.js).
 *   · La tarjeta del panel del profesor solo les sale a ellos.
 * Para abrirlo a todo el claustro, basta con poner true aquí.
 */
export const ACCIDENTES_ABIERTO = false;

const DIRECTIVOS = ['director', 'secretario', 'jefe_estudios'];
const ROL_PRL = 'responsable_prl';

/** ¿Gestiona accidentes? (responsable de PRL o equipo directivo). Para pantallas. */
export function gestionaAccidentes(roles = [], rolGestion = '') {
  return DIRECTIVOS.includes(rolGestion) || (Array.isArray(roles) && roles.includes(ROL_PRL));
}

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

// ── Datos comunes del parte ────────────────────────────────────────

/** Régimen según el tipo de contrato de la ficha (FAQ de la Consejería, marzo 2024) */
export function regimenDeContrato(tipoContrato) {
  const t = String(tipoContrato || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (!t) return null;
  if (t.includes('funcionari')) return 'muface';    // de carrera y en prácticas
  if (t.includes('interin') || t.includes('laboral')) return 'solimat';
  return null;
}

export const REGIMENES = {
  muface:  { label: 'MUFACE', largo: 'Funcionario de carrera o en prácticas (MUFACE)' },
  solimat: { label: 'Solimat', largo: 'Interino o personal laboral (Seguridad Social · Solimat)' },
};

export const ASISTENCIAS = {
  ninguna:          { label: 'No ha necesitado médico (botiquín)' },
  mutua:            { label: 'Urgencias de la Mutua (Solimat / FREMAP)' },
  muface:           { label: 'Su entidad de MUFACE' },
  seguridad_social: { label: 'Urgencias de la Seguridad Social (SESCAM)' },
  emergencias:      { label: 'Emergencias (112)' },
};

export const BAJAS = {
  si:    'Sí, con baja',
  no:    'No, sin baja',
  no_se: 'Aún no se sabe',
};

export const ESTADOS_ACCIDENTE = {
  comunicado: { label: 'Pendiente de ACÉRCATE', emoji: '🕐', color: '#b45309', bg: '#fffbeb', borde: '#fcd34d' },
  registrado: { label: 'Registrado en ACÉRCATE', emoji: '📝', color: '#1d4ed8', bg: '#eff6ff', borde: '#93c5fd' },
  cerrado:    { label: 'Cerrado', emoji: '✅', color: '#166534', bg: '#f0fdf4', borde: '#86efac' },
  anulado:    { label: 'Anulado', emoji: '↩️', color: '#4b5563', bg: '#f3f4f6', borde: '#d1d5db' },
};

/**
 * Plazo para comunicarlo en ACÉRCATE: inmediato si es grave (grave, muy
 * grave, mortal o más de 4 afectados); 72 horas desde el accidente si es
 * leve o un incidente. Devuelve { inmediato, limite: Date|null, horasRestantes }.
 */
export function plazoAcercate(parte, ahora = new Date()) {
  if (parte?.grave) return { inmediato: true, limite: null, horasRestantes: 0 };
  const hora = String(parte?.hora || '00:00').slice(0, 5);
  // Hora de Madrid aproximada: el accidente se anota en hora local del centro
  const inicio = new Date(`${parte?.fecha}T${hora}:00`);
  if (isNaN(inicio)) return { inmediato: false, limite: null, horasRestantes: null };
  const limite = new Date(inicio.getTime() + 72 * 3600 * 1000);
  return { inmediato: false, limite, horasRestantes: Math.round((limite - ahora) / 3600000) };
}

export const MAX_FOTOS = 3;

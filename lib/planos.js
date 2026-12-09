/**
 * PLANOS DEL CENTRO (petición de José María, dic. 2026)
 *
 * Planos de la Unidad Técnica (Catálogo de Centros Públicos) sobre los
 * que el equipo directivo marca cuadros eléctricos, llaves de paso,
 * extintores… con foto y lo que controla cada uno.
 *
 * Decidido con Luis Javier: de momento solo lo ve el equipo directivo,
 * para no confundir al claustro.
 *
 * PARA AÑADIR UN PLANO: el DWG se pasa a PDF, el PDF a SVG
 * (pdftocairo -svg) y se guarda en lib/planos/<id>.js como texto; luego
 * se añade aquí con su id. Los puntos se guardan por posición de 0 a 1,
 * así que si llega un plano nuevo con el mismo encuadre, se cambia el
 * dibujo y los puntos siguen en su sitio.
 */

export const PLANOS = [
  // Todo según el PDF «Planos aulas» del centro, que es el que rige
  // (Luis Javier, 03/12/2026). Las plantas 1ª y 2ª del A van con los
  // planos de evacuación vectoriales, que son los mismos y se ven más nítidos.
  { id: 'PB', corto: 'Planta baja (A, B y C)', titulo: 'Planta baja · edificios A, B y C',
    fuente: 'Planos aulas · planta baja', ancho: 2600, alto: 2342 },
  { id: 'A1', corto: 'A · 1ª planta', titulo: 'Edificio A · planta primera',
    fuente: 'Plano de evacuación · planta primera', ancho: 842, alto: 595 },
  { id: 'A2', corto: 'A · 2ª planta', titulo: 'Edificio A · planta segunda',
    fuente: 'Plano de evacuación · planta segunda', ancho: 842, alto: 595 },
  { id: 'C1', corto: 'C · 1ª planta', titulo: 'Edificio C (Administración) · planta primera',
    fuente: 'Planos aulas · edificio Secretaría', ancho: 528, alto: 402 },
  { id: 'DEG', corto: 'D, E y G', titulo: 'Planta baja · edificios D, E y G',
    fuente: 'Planos aulas · Industrias Alimentarias, Cocina y Juan Alcaide', ancho: 1191, alto: 1540 },
  { id: 'F0', corto: 'F · baja', titulo: 'Edificio F (Comercio y FPB) · planta baja',
    fuente: 'Planos aulas · edificio F', ancho: 2400, alto: 1088 },
  { id: 'F1', corto: 'F · 1ª planta', titulo: 'Edificio F (Comercio y FPB) · planta primera',
    fuente: 'Planos aulas · edificio F', ancho: 2400, alto: 1088 },
];

export const planoPorId = id => PLANOS.find(p => p.id === id) || null;

/**
 * Tipos de punto. El color distingue de un vistazo; el emoji va dentro
 * del círculo. El orden es el de los filtros.
 */
export const TIPOS_PUNTO = [
  { id: 'cuadro_electrico', label: 'Cuadro eléctrico',        emoji: '⚡', color: '#ca8a04' },
  { id: 'llave_agua',       label: 'Llave de paso de agua',   emoji: '💧', color: '#2563eb' },
  { id: 'llave_gas',        label: 'Llave de gas',            emoji: '🔥', color: '#ea580c' },
  { id: 'contador',         label: 'Contador',                emoji: '🔢', color: '#475569' },
  { id: 'arqueta',          label: 'Arqueta',                 emoji: '⬛', color: '#57534e' },
  { id: 'extintor',         label: 'Extintor',                emoji: '🧯', color: '#dc2626' },
  { id: 'bie',              label: 'BIE (manguera)',          emoji: '🚒', color: '#b91c1c' },
  { id: 'hidrante',         label: 'Hidrante',                emoji: '🚰', color: '#9f1239' },
  { id: 'alarma',           label: 'Alarma / pulsador',       emoji: '🔔', color: '#c026d3' },
  { id: 'desfibrilador',    label: 'Desfibrilador',           emoji: '❤️', color: '#16a34a' },
  { id: 'coordinadora',     label: 'Aula coordinadora',       emoji: '🟧', color: '#d97706' },
  { id: 'salida',           label: 'Salida de emergencia',    emoji: '🚪', color: '#15803d' },
  { id: 'climatizacion',    label: 'Climatización',           emoji: '❄️', color: '#0891b2' },
  // Silbatos de emergencia para la evacuación si falla la luz (Luis Javier,
  // 09/12/2026). Sin emoji de silbato en Unicode: lleva pictograma propio
  // (components/IconoTipo.js); el emoji es solo el de reserva.
  { id: 'silbato',          label: 'Silbato de emergencia',   emoji: '📢', color: '#0f766e', pictograma: 'silbato' },
  { id: 'otro',             label: 'Otro',                    emoji: '📍', color: '#6b7280' },
];

export const tipoPorId = (id, extra = []) =>
  TIPOS_PUNTO.find(t => t.id === id) || extra.find(t => t.id === id) || TIPOS_PUNTO[TIPOS_PUNTO.length - 1];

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
  {
    id: 'emplazamiento',
    titulo: 'Emplazamiento (vista general)',
    corto: 'General',
    fuente: 'Plano 2.1 · Catálogo de Centros Públicos · Unidad Técnica · mayo 2007',
    ancho: 590, alto: 420,   // proporción del dibujo (viewBox)
  },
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
  { id: 'salida',           label: 'Salida de emergencia',    emoji: '🚪', color: '#15803d' },
  { id: 'climatizacion',    label: 'Climatización',           emoji: '❄️', color: '#0891b2' },
  { id: 'otro',             label: 'Otro',                    emoji: '📍', color: '#6b7280' },
];

export const tipoPorId = id => TIPOS_PUNTO.find(t => t.id === id) || TIPOS_PUNTO[TIPOS_PUNTO.length - 1];

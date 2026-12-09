/**
 * El dibujo de un tipo de punto del módulo Planos: su emoji o, si lo
 * tiene, su pictograma propio (el silbato, que no tiene emoji).
 * Se pinta en blanco, para ir dentro del círculo de color del marcador,
 * salvo que se pida otro color (en listas sobre fondo blanco).
 */
export default function IconoTipo({ t, tam = 14, color = 'white' }) {
  if (t?.pictograma === 'silbato') {
    return (
      <svg width={tam * 1.15} height={tam * 1.15} viewBox="0 0 24 24" aria-label={t.label} role="img"
        style={{ display: 'inline-block', verticalAlign: 'middle' }}>
        {/* cuerpo redondo con su agujero, boquilla y anilla */}
        <circle cx="9" cy="14" r="6.2" fill={color} />
        <rect x="9" y="7.8" width="12.5" height="4.6" rx="1.4" fill={color} />
        <circle cx="9" cy="14" r="2.1" fill={color === 'white' ? 'rgba(0,0,0,0.28)' : 'white'} />
        <circle cx="4.2" cy="7.2" r="2.1" fill="none" stroke={color} strokeWidth="1.6" />
      </svg>
    );
  }
  return <span style={{ fontSize: tam, lineHeight: 1 }}>{t?.emoji}</span>;
}

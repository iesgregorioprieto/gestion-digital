'use client';
/**
 * TIPOS DE COMPONENTE NUEVOS (sugerencia #263 de José María, dic. 2026)
 *
 * Además de los de serie (cuadro, llave de agua, extintor, silbato…), el
 * equipo directivo puede crear los suyos con nombre, emoji y color. Un
 * tipo creado se puede borrar mientras ningún punto lo use.
 */
import { useState } from 'react';
import { Ventana, etiqueta, campo, boton } from './NuevoPlano';

const SUGERIDOS = ['🔌', '💡', '🚿', '🚽', '🔑', '📡', '🖥️', '🪜', '🧰', '🔥', '🌡️', '🚨', '🩹', '📦'];

export default function GestorTipos({ tiposExtra, usados, onCambio, onCerrar }) {
  const [label, setLabel] = useState('');
  const [emoji, setEmoji] = useState('🔌');
  const [color, setColor] = useState('#0ea5e9');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const llamar = async cuerpo => {
    const r = await fetch('/api/planos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'No se pudo guardar');
    return d;
  };
  const crear = async () => {
    if (!label.trim()) { setError('Pon un nombre al tipo.'); return; }
    setOcupado(true); setError('');
    try {
      const d = await llamar({ accion: 'crear_tipo', label, emoji, color });
      onCambio([...tiposExtra, d.tipo]);
      setLabel('');
    } catch (e) { setError(e.message); }
    setOcupado(false);
  };
  const borrar = async t => {
    setOcupado(true); setError('');
    try {
      await llamar({ accion: 'borrar_tipo', id: t.id });
      onCambio(tiposExtra.filter(x => x.id !== t.id));
    } catch (e) { setError(e.message); }
    setOcupado(false);
  };

  return (
    <Ventana titulo="🧩 Tipos de componente" onCerrar={onCerrar}>
      <label style={etiqueta}>Nombre del tipo nuevo *</label>
      <input value={label} onChange={e => setLabel(e.target.value)} placeholder="Detector de humo, Enchufe de taller…" maxLength={60} style={campo} />

      <label style={etiqueta}>Dibujo (emoji)</label>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 6 }}>
        {SUGERIDOS.map(e => (
          <button key={e} onClick={() => setEmoji(e)}
            style={{ width: 36, height: 36, fontSize: 18, borderRadius: 8, cursor: 'pointer',
              border: `2px solid ${emoji === e ? '#1a3a6b' : '#e5e7eb'}`, backgroundColor: emoji === e ? '#eef2ff' : 'white' }}>{e}</button>
        ))}
      </div>
      <input value={emoji} onChange={e => setEmoji(e.target.value)} maxLength={8} aria-label="Otro emoji"
        style={{ ...campo, width: 90 }} />

      <label style={etiqueta}>Color</label>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        <input type="color" value={color} onChange={e => setColor(e.target.value)} style={{ width: 50, height: 36, border: 'none', background: 'none' }} />
        <span style={{ width: 30, height: 30, borderRadius: '50%', backgroundColor: color, border: '3px solid white',
          boxShadow: '0 1px 4px rgba(0,0,0,0.4)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>{emoji}</span>
        <span style={{ fontSize: 12, color: '#6b7280' }}>así se verá en el plano</span>
      </div>

      {error && <div style={{ fontSize: 13, color: '#b91c1c', marginBottom: 10 }}>{error}</div>}
      <button onClick={crear} disabled={ocupado} style={{ ...boton, width: '100%', backgroundColor: '#1a3a6b', color: 'white', borderColor: '#1a3a6b', opacity: ocupado ? 0.6 : 1 }}>
        ➕ Crear tipo
      </button>

      {tiposExtra.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <div style={{ ...etiqueta, marginBottom: 8 }}>Tipos añadidos</div>
          {tiposExtra.map(t => (
            <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderTop: '1px solid #f3f4f6' }}>
              <span style={{ width: 26, height: 26, borderRadius: '50%', backgroundColor: t.color, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 13 }}>{t.emoji}</span>
              <span style={{ flex: 1, fontSize: 14, fontWeight: 700 }}>{t.label}</span>
              <span style={{ fontSize: 12, color: '#6b7280' }}>{usados[t.id] || 0} puntos</span>
              <button onClick={() => borrar(t)} disabled={ocupado || usados[t.id] > 0}
                title={usados[t.id] ? 'Tiene puntos: cámbialos antes' : 'Borrar el tipo'}
                style={{ ...boton, padding: '4px 9px', color: '#dc2626', borderColor: '#fca5a5', opacity: usados[t.id] ? 0.4 : 1 }}>🗑️</button>
            </div>
          ))}
        </div>
      )}
    </Ventana>
  );
}

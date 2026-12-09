'use client';
/**
 * MARCAS SOBRE UNA FOTO (sugerencia #263 de José María, dic. 2026)
 *
 * Sobre la foto de un punto (p. ej. un cuadro eléctrico) se marcan sus
 * componentes: tocando cada magnetotérmico se escribe a qué alimenta.
 * Las marcas salen numeradas sobre la foto y en una lista debajo.
 * Se guardan dentro de la propia foto del punto (columna fotos).
 */
import { useRef, useState } from 'react';
import { enlaceDocumento } from '@/lib/adjuntos';
import { Ventana, campo, boton } from './NuevoPlano';

export default function VisorFoto({ foto, color = '#1a3a6b', onGuardar, onCerrar }) {
  const [marcas, setMarcas] = useState(foto.marcas || []);
  const [marcando, setMarcando] = useState(false);
  const [nueva, setNueva] = useState(null);       // { x, y, texto } aún sin confirmar
  const [elegida, setElegida] = useState(null);   // índice resaltado
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const img = useRef(null);
  const cambiado = JSON.stringify(marcas) !== JSON.stringify(foto.marcas || []);

  const tocar = e => {
    if (!marcando) return;
    const r = img.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    setNueva({ x, y, texto: '' });
    setMarcando(false);
  };
  const confirmar = () => {
    if (!nueva.texto.trim()) return;
    setMarcas(m => [...m, { ...nueva, texto: nueva.texto.trim() }]);
    setNueva(null);
  };
  const guardar = async () => {
    setGuardando(true); setError('');
    try { await onGuardar(marcas); } catch (e) { setError(e.message); setGuardando(false); }
  };

  const Marca = ({ m, n, pendiente }) => (
    <div onClick={e => { e.stopPropagation(); if (!pendiente) setElegida(n - 1); }}
      style={{
        position: 'absolute', left: `${m.x * 100}%`, top: `${m.y * 100}%`, transform: 'translate(-50%,-50%)',
        minWidth: 24, height: 24, padding: '0 4px', borderRadius: 12, boxSizing: 'border-box',
        backgroundColor: pendiente ? '#f59e0b' : elegida === n - 1 ? '#dc2626' : color, color: 'white',
        border: '2px solid white', boxShadow: '0 1px 4px rgba(0,0,0,0.5)',
        fontSize: 12, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
      }}>{pendiente ? '?' : n}</div>
  );

  return (
    <Ventana titulo="📷 Foto y sus componentes" onCerrar={onCerrar} ancho={860}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <button onClick={() => { setMarcando(!marcando); setNueva(null); }}
          style={{ ...boton, backgroundColor: marcando ? '#16a34a' : 'white', color: marcando ? 'white' : '#16a34a', borderColor: '#16a34a' }}>
          {marcando ? '👆 Toca en la foto el componente…' : '➕ Marcar componente'}
        </button>
        <a href={enlaceDocumento(foto.url)} target="_blank" rel="noreferrer" style={{ fontSize: 13, color: '#1e3a8a' }}>Abrir la foto a tamaño completo ↗</a>
      </div>

      <div style={{ position: 'relative', display: 'inline-block', maxWidth: '100%', cursor: marcando ? 'crosshair' : 'default' }} onClick={tocar}>
        <img ref={img} src={enlaceDocumento(foto.url)} alt={foto.nombre} draggable={false}
          style={{ display: 'block', maxWidth: '100%', maxHeight: '62vh', borderRadius: 8, userSelect: 'none' }} />
        {marcas.map((m, i) => <Marca key={i} m={m} n={i + 1} />)}
        {nueva && <Marca m={nueva} pendiente />}
      </div>

      {nueva && (
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <input autoFocus value={nueva.texto} onChange={e => setNueva(n => ({ ...n, texto: e.target.value }))}
            onKeyDown={e => { if (e.key === 'Enter') confirmar(); if (e.key === 'Escape') setNueva(null); }}
            placeholder="¿Qué es? Ej.: Magnetotérmico 3 · enchufes aulas A101-A105" maxLength={200}
            style={{ ...campo, marginBottom: 0, flex: 1 }} />
          <button onClick={confirmar} style={{ ...boton, backgroundColor: '#16a34a', color: 'white', borderColor: '#16a34a' }}>Añadir</button>
          <button onClick={() => setNueva(null)} style={boton}>✕</button>
        </div>
      )}

      {marcas.length > 0 && (
        <div style={{ marginTop: 14 }}>
          {marcas.map((m, i) => (
            <div key={i} onMouseEnter={() => setElegida(i)} onMouseLeave={() => setElegida(null)}
              style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 4px', borderTop: '1px solid #f3f4f6',
                backgroundColor: elegida === i ? '#fef2f2' : 'transparent' }}>
              <span style={{ minWidth: 24, height: 24, borderRadius: 12, backgroundColor: elegida === i ? '#dc2626' : color, color: 'white',
                fontSize: 12, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</span>
              <input value={m.texto} onChange={e => setMarcas(ms => ms.map((x, j) => j === i ? { ...x, texto: e.target.value } : x))}
                maxLength={200} style={{ flex: 1, border: 'none', borderBottom: '1px dashed #e5e7eb', fontSize: 14, padding: '3px 2px', fontFamily: 'inherit', background: 'transparent' }} />
              <button onClick={() => setMarcas(ms => ms.filter((_, j) => j !== i))} aria-label="Quitar marca"
                style={{ border: 'none', background: 'none', color: '#dc2626', fontSize: 15, cursor: 'pointer' }}>🗑️</button>
            </div>
          ))}
        </div>
      )}
      {marcas.length === 0 && !nueva && (
        <div style={{ fontSize: 13, color: '#6b7280', marginTop: 10 }}>
          Pulsa «➕ Marcar componente» y toca en la foto cada magnetotérmico, llave o lo que sea para escribir a qué corresponde.
        </div>
      )}

      {error && <div style={{ fontSize: 13, color: '#b91c1c', marginTop: 10 }}>{error}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
        <button onClick={guardar} disabled={!cambiado || guardando || !!nueva}
          style={{ ...boton, flex: 1, backgroundColor: '#1a3a6b', color: 'white', borderColor: '#1a3a6b', opacity: !cambiado || guardando || nueva ? 0.5 : 1 }}>
          {guardando ? 'Guardando…' : '💾 Guardar marcas'}
        </button>
        <button onClick={onCerrar} style={boton}>{cambiado ? 'Cerrar sin guardar' : 'Cerrar'}</button>
      </div>
    </Ventana>
  );
}

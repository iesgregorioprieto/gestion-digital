'use client';
/**
 * EL PLANO DE LA PLANTA CON EL AULA MARCADA (dic. 2026)
 *
 * Se abre ya ampliado y centrado en el aula, con un círculo que late
 * encima. Se puede ampliar (rueda, pellizco o ＋ －) y moverse
 * arrastrando, para ver el camino hasta el aula.
 *
 * Solo el dibujo de la planta: los puntos del módulo Planos (cuadros,
 * llaves…) no salen aquí, son del equipo directivo.
 */
import { useEffect, useRef, useState } from 'react';
import { planoPorId } from '@/lib/planos';

const ZOOM_MIN = 1, ZOOM_MAX = 8, ZOOM_INICIAL = 3;

export default function PlanoAula({ plano: planoId, x, y, codigo }) {
  const plano = planoPorId(planoId);
  const marco = useRef(null);
  const [caja, setCaja] = useState({ w: 0, h: 0 });
  const [vista, setVistaState] = useState({ s: 1, x: 0, y: 0 });
  const vistaRef = useRef(vista);
  const setVista = v => { vistaRef.current = v; setVistaState(v); };
  const punteros = useRef(new Map());
  const gesto = useRef(null);

  const baseW = caja.w ? Math.min(caja.w, caja.h * plano.ancho / plano.alto) : 0;
  const baseH = baseW * plano.alto / plano.ancho;

  const limitar = (s, px, py) => ({
    s,
    x: Math.min(Math.max(px, caja.w / 2 - baseW * s), caja.w / 2),
    y: Math.min(Math.max(py, caja.h / 2 - baseH * s), caja.h / 2),
  });
  const centrarAula = (s = ZOOM_INICIAL) =>
    setVista(limitar(s, caja.w / 2 - x * baseW * s, caja.h / 2 - y * baseH * s));
  const entero = () => setVista({ s: 1, x: (caja.w - baseW) / 2, y: (caja.h - baseH) / 2 });

  useEffect(() => {
    const m = marco.current; if (!m) return;
    const medir = () => setCaja({ w: m.clientWidth, h: m.clientHeight });
    medir();
    const ro = new ResizeObserver(medir); ro.observe(m);
    return () => ro.disconnect();
  }, []);
  // Al abrir (o al cambiar de aula o de tamaño), centrado en el aula.
  useEffect(() => { if (baseW) centrarAula(); }, [baseW, caja.w, caja.h, planoId, x, y]);

  const zoomEn = (factor, cx, cy) => {
    const v = vistaRef.current;
    const s = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, v.s * factor));
    const k = s / v.s;
    setVista(limitar(s, cx - (cx - v.x) * k, cy - (cy - v.y) * k));
  };
  useEffect(() => {
    const m = marco.current; if (!m) return;
    const rueda = e => {
      e.preventDefault();
      const r = m.getBoundingClientRect();
      zoomEn(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top);
    };
    m.addEventListener('wheel', rueda, { passive: false });
    return () => m.removeEventListener('wheel', rueda);
  });

  const alBajar = e => {
    marco.current.setPointerCapture?.(e.pointerId);
    punteros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const v = vistaRef.current;
    if (punteros.current.size === 1) gesto.current = { tipo: 'arrastre', x0: e.clientX, y0: e.clientY, v0: v };
    else if (punteros.current.size === 2) {
      const [a, b] = [...punteros.current.values()];
      gesto.current = { tipo: 'pellizco', d0: Math.hypot(a.x - b.x, a.y - b.y), v0: v };
    }
  };
  const alMover = e => {
    if (!punteros.current.has(e.pointerId)) return;
    punteros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesto.current; if (!g) return;
    if (g.tipo === 'arrastre' && punteros.current.size === 1) {
      setVista(limitar(g.v0.s, g.v0.x + e.clientX - g.x0, g.v0.y + e.clientY - g.y0));
    } else if (g.tipo === 'pellizco' && punteros.current.size === 2) {
      const [a, b] = [...punteros.current.values()];
      const r = marco.current.getBoundingClientRect();
      const cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top;
      const s = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, g.v0.s * Math.hypot(a.x - b.x, a.y - b.y) / g.d0));
      const k = s / g.v0.s;
      setVista(limitar(s, cx - (cx - g.v0.x) * k, cy - (cy - g.v0.y) * k));
    }
  };
  const alSubir = e => {
    punteros.current.delete(e.pointerId);
    if (punteros.current.size === 0) gesto.current = null;
  };

  const btn = { width: 38, height: 36, borderRadius: 8, border: '1px solid #cbd5e1', backgroundColor: 'white',
    fontSize: 17, fontWeight: 700, cursor: 'pointer', color: '#0f172a' };

  return (
    <div>
      <style>{`@keyframes latido-aula { 0% { transform: translate(-50%,-50%) scale(0.6); opacity: 0.9 }
        100% { transform: translate(-50%,-50%) scale(1.8); opacity: 0 } }`}</style>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 160, fontSize: 14, fontWeight: 800, color: '#1e3a5f' }}>
          🗺️ {plano.titulo}
        </div>
        <button onClick={() => zoomEn(1.4, caja.w / 2, caja.h / 2)} style={btn} aria-label="Ampliar">＋</button>
        <button onClick={() => zoomEn(1 / 1.4, caja.w / 2, caja.h / 2)} style={btn} aria-label="Reducir">－</button>
        <button onClick={entero} style={{ ...btn, width: 'auto', padding: '0 10px', fontSize: 13 }}>Planta entera</button>
        <button onClick={() => centrarAula()} style={{ ...btn, width: 'auto', padding: '0 10px', fontSize: 13 }}>📍 {codigo}</button>
      </div>
      <div ref={marco} onPointerDown={alBajar} onPointerMove={alMover} onPointerUp={alSubir} onPointerCancel={alSubir}
        style={{ position: 'relative', overflow: 'hidden', height: '60vh', minHeight: 320, borderRadius: 10,
          border: '1px solid #e2e8f0', backgroundColor: 'white', touchAction: 'none', userSelect: 'none', cursor: 'grab' }}>
        <div style={{
          position: 'absolute', left: 0, top: 0, width: baseW || '100%', height: baseH || 'auto',
          transform: `translate(${vista.x}px, ${vista.y}px) scale(${vista.s})`, transformOrigin: '0 0',
        }}>
          <img src={`/api/planos?svg=${planoId}`} alt={plano.titulo} draggable={false}
            style={{ width: '100%', height: '100%', display: 'block', pointerEvents: 'none' }} />
          {/* El aula: anillo que late + círculo fijo; no crecen al ampliar */}
          <div style={{ position: 'absolute', left: `${x * 100}%`, top: `${y * 100}%`,
            transform: `scale(${1 / vista.s})`, transformOrigin: '0 0', pointerEvents: 'none' }}>
            <div style={{ position: 'absolute', left: 0, top: 0, width: 70, height: 70, borderRadius: '50%',
              border: '5px solid #dc2626', animation: 'latido-aula 1.4s ease-out infinite' }} />
            <div style={{ position: 'absolute', left: 0, top: 0, width: 46, height: 46, borderRadius: '50%',
              transform: 'translate(-50%,-50%)', border: '4px solid #dc2626', backgroundColor: 'rgba(220,38,38,0.12)' }} />
          </div>
        </div>
      </div>
      <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 6 }}>
        Arrastra para moverte; rueda o pellizco para ampliar.
      </div>
    </div>
  );
}

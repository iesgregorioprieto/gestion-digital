'use client';
export const dynamic = 'force-dynamic';

/**
 * PLANOS DEL CENTRO (petición de José María, dic. 2026) — solo equipo directivo
 *
 * Sobre el plano se marcan cuadros eléctricos, llaves de paso, extintores…
 * Cada punto lleva su ficha: qué controla, observaciones, fecha de la
 * última revisión y fotos. Se filtra por tipo («solo las llaves de agua»)
 * y se busca por nombre.
 *
 * Plano: rueda del ratón o pellizco para ampliar, arrastrar para moverse.
 * Para marcar: «➕ Añadir punto» y tocar el sitio en el plano.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { PLANOS, TIPOS_PUNTO, tipoPorId } from '@/lib/planos';
import { reducirImagen } from '@/lib/reducirImagen';
import { enlaceDocumento } from '@/lib/adjuntos';
import IconoTipo from '@/components/IconoTipo';
import NuevoPlano from '@/components/planos/NuevoPlano';
import GestorTipos from '@/components/planos/GestorTipos';
import VisorFoto from '@/components/planos/VisorFoto';

const azul = '#1a3a6b';
const ZOOM_MIN = 1, ZOOM_MAX = 8;
const VACIO = { tipo: 'cuadro_electrico', nombre: '', controla: '', observaciones: '', revisado: '', fotos: [] };

const normal = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export default function Planos() {
  const [planoId, setPlanoId] = useState(PLANOS[0].id);
  // Planos subidos y tipos creados desde la app (sugerencia #263)
  const [planosExtra, setPlanosExtra] = useState([]);
  const [tiposExtra, setTiposExtra] = useState([]);
  const [faltaAmpliacion, setFaltaAmpliacion] = useState(false);
  const [ventana, setVentana] = useState(null);       // 'plano' · 'tipos' · { foto } · 'borrar_plano'
  const todosPlanos = useMemo(() => [...PLANOS, ...planosExtra], [planosExtra]);
  const plano = todosPlanos.find(p => p.id === planoId) || PLANOS[0];
  const esSubido = !PLANOS.some(p => p.id === planoId);
  const todosTipos = useMemo(() => [...TIPOS_PUNTO, ...tiposExtra], [tiposExtra]);
  const tipoDe = id => tipoPorId(id, tiposExtra);
  const [puntos, setPuntos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [faltaTabla, setFaltaTabla] = useState(false);
  const [aviso, setAviso] = useState('');

  const [filtro, setFiltro] = useState(new Set());   // tipos marcados; vacío = todos
  const [busca, setBusca] = useState('');
  const [modo, setModo] = useState('ver');            // ver · añadir · mover
  const [sel, setSel] = useState(null);               // id del punto abierto
  const [form, setForm] = useState(null);             // ficha en edición (o nueva)
  const [guardando, setGuardando] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [confirmaBorrar, setConfirmaBorrar] = useState(false);

  // Zoom y desplazamiento
  const [vista, setVistaState] = useState({ s: 1, x: 0, y: 0 });
  const vistaRef = useRef(vista);
  const setVista = v => { vistaRef.current = v; setVistaState(v); };
  const marco = useRef(null);
  const lamina = useRef(null);
  const punteros = useRef(new Map());
  const gesto = useRef(null);
  // Tamaño del recuadro: el plano entra entero al abrir («encajado»).
  const [caja, setCaja] = useState({ w: 0, h: 0 });
  const baseW = caja.w ? Math.min(caja.w, caja.h * plano.ancho / plano.alto) : 0;
  const baseH = baseW * plano.alto / plano.ancho;
  const encajado = () => ({ s: 1, x: (caja.w - baseW) / 2, y: (caja.h - baseH) / 2 });
  useEffect(() => {
    const m = marco.current; if (!m) return;
    const medir = () => setCaja({ w: m.clientWidth, h: m.clientHeight });
    medir();
    const ro = new ResizeObserver(medir); ro.observe(m);
    return () => ro.disconnect();
  }, []);
  // Al cambiar el tamaño (abrir la ficha, girar el móvil): si no se ha
  // ampliado, se vuelve a encajar; si se había ampliado, se respeta.
  useEffect(() => {
    if (!baseW) return;
    const v = vistaRef.current;
    setVista(v.s <= 1 ? encajado() : limitar(v.s, v.x, v.y));
  }, [baseW, caja.w, caja.h]);

  // ─── Datos ───
  const cargar = async () => {
    try {
      const r = await fetch('/api/planos');
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'No se pudieron cargar los puntos');
      setPuntos(d.puntos || []);
      setPlanosExtra(d.planos || []);
      setTiposExtra(d.tipos || []);
      setFaltaTabla(!!d.falta_tabla);
      setFaltaAmpliacion(!!d.falta_ampliacion);
    } catch (e) { setAviso(e.message); }
    setCargando(false);
  };
  useEffect(() => { cargar(); }, []);

  // La responsable de PRL (#271) no entra en Gestión: su flecha vuelve a su panel.
  const [volver, setVolver] = useState('/gestion');
  useEffect(() => {
    const rg = sessionStorage.getItem('profesor_rol_gestion') || '';
    if (!['director', 'secretario', 'jefe_estudios'].includes(rg)) setVolver('/profesor');
  }, []);

  const delPlano = useMemo(() => puntos.filter(p => p.plano === planoId), [puntos, planoId]);
  const visibles = useMemo(() => {
    const q = normal(busca);
    return delPlano.filter(p =>
      (filtro.size === 0 || filtro.has(p.tipo)) &&
      (!q || normal(`${p.nombre} ${p.controla || ''} ${p.observaciones || ''} ${tipoDe(p.tipo).label}`).includes(q)));
  }, [delPlano, filtro, busca]);
  const cuenta = useMemo(() => {
    const c = {}; delPlano.forEach(p => { c[p.tipo] = (c[p.tipo] || 0) + 1; }); return c;
  }, [delPlano]);
  const abierto = puntos.find(p => p.id === sel) || null;

  // ─── Zoom ───
  const limitar = (s, x, y) => {
    const w = caja.w, h = caja.h;
    if (!w) return { s, x, y };
    const lw = baseW * s, lh = baseH * s;
    // Que el plano no se pueda sacar de la vista: siempre queda la mitad.
    return {
      s,
      x: Math.min(Math.max(x, w / 2 - lw), w / 2),
      y: Math.min(Math.max(y, h / 2 - lh), h / 2),
    };
  };
  const zoomEn = (factor, cx, cy) => {
    const v = vistaRef.current;
    const s = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, v.s * factor));
    const k = s / v.s;
    setVista(limitar(s, cx - (cx - v.x) * k, cy - (cy - v.y) * k));
  };
  const zoomCentro = factor => {
    const m = marco.current; if (!m) return;
    zoomEn(factor, m.clientWidth / 2, m.clientHeight / 2);
  };
  const reiniciar = () => setVista(encajado());
  const centrarEn = p => {
    const s = Math.max(vistaRef.current.s, 3);
    setVista(limitar(s, caja.w / 2 - p.x * baseW * s, caja.h / 2 - p.y * baseH * s));
  };

  // Rueda: con { passive: false } para poder evitar que se mueva la página.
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

  // Ratón y dedos: arrastrar mueve, pellizcar amplía, tocar sin mover marca.
  const alBajar = e => {
    if (e.target.closest('[data-punto]')) return;
    marco.current.setPointerCapture?.(e.pointerId);
    punteros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const v = vistaRef.current;
    if (punteros.current.size === 1) {
      gesto.current = { tipo: 'arrastre', x0: e.clientX, y0: e.clientY, v0: v, movido: false };
    } else if (punteros.current.size === 2) {
      const [a, b] = [...punteros.current.values()];
      gesto.current = { tipo: 'pellizco', d0: Math.hypot(a.x - b.x, a.y - b.y), v0: v, movido: true };
    }
  };
  const alMover = e => {
    if (!punteros.current.has(e.pointerId)) return;
    punteros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesto.current; if (!g) return;
    if (g.tipo === 'arrastre' && punteros.current.size === 1) {
      const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
      if (Math.abs(dx) + Math.abs(dy) > 6) g.movido = true;
      if (g.movido) setVista(limitar(g.v0.s, g.v0.x + dx, g.v0.y + dy));
    } else if (g.tipo === 'pellizco' && punteros.current.size === 2) {
      const [a, b] = [...punteros.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const r = marco.current.getBoundingClientRect();
      const cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top;
      const s = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, g.v0.s * d / g.d0));
      const k = s / g.v0.s;
      setVista(limitar(s, cx - (cx - g.v0.x) * k, cy - (cy - g.v0.y) * k));
    }
  };
  const alSubir = e => {
    const g = gesto.current;
    punteros.current.delete(e.pointerId);
    if (punteros.current.size > 0) return;
    gesto.current = null;
    if (!g || g.movido || g.tipo !== 'arrastre') return;
    // Toque sin arrastrar: si se está añadiendo o moviendo, ese es el sitio.
    const r = lamina.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    if (modo === 'añadir') {
      setForm({ ...VACIO, nuevo: true, x, y });
      setSel(null);
      setModo('ver');
    } else if (modo === 'mover' && abierto) {
      mover(abierto, x, y);
    } else {
      setSel(null);
    }
  };

  // ─── Guardar ───
  const llamar = async cuerpo => {
    const r = await fetch('/api/planos', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'No se pudo guardar');
    return d;
  };
  const guardar = async () => {
    if (!form.nombre.trim()) { setAviso('Pon un nombre al punto (p. ej. «Cuadro B-2»).'); return; }
    setGuardando(true); setAviso('');
    try {
      const d = await llamar(form.nuevo
        ? { accion: 'crear', plano: planoId, ...form }
        : { accion: 'editar', ...form });
      setPuntos(ps => form.nuevo ? [...ps, d.punto] : ps.map(p => p.id === d.punto.id ? d.punto : p));
      setSel(d.punto.id);
      setForm(null);
    } catch (e) { setAviso(e.message); }
    setGuardando(false);
  };
  const mover = async (p, x, y) => {
    setModo('ver');
    try {
      const d = await llamar({ accion: 'mover', id: p.id, x, y });
      setPuntos(ps => ps.map(q => q.id === p.id ? d.punto : q));
    } catch (e) { setAviso(e.message); }
  };
  const borrar = async () => {
    try {
      await llamar({ accion: 'borrar', id: abierto.id });
      setPuntos(ps => ps.filter(p => p.id !== abierto.id));
      setSel(null); setConfirmaBorrar(false);
    } catch (e) { setAviso(e.message); }
  };
  const subirFotos = async archivos => {
    setSubiendo(true); setAviso('');
    try {
      const nuevas = [];
      for (const original of [...archivos].slice(0, 6 - form.fotos.length)) {
        const archivo = await reducirImagen(original);
        const fd = new FormData();
        fd.append('archivo', archivo);
        fd.append('bucket', 'planos-fotos');
        fd.append('carpeta', 'puntos');
        const r = await fetch('/api/documento', { method: 'POST', body: fd });
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d.url) throw new Error(d.error || 'No se pudo subir la foto');
        nuevas.push({ url: d.url, nombre: original.name || 'Foto' });
      }
      setForm(f => ({ ...f, fotos: [...f.fotos, ...nuevas] }));
    } catch (e) { setAviso(e.message); }
    setSubiendo(false);
  };

  const imprimir = () => { reiniciar(); setSel(null); setTimeout(() => window.print(), 300); };

  const alternarFiltro = id => setFiltro(f => {
    const n = new Set(f); n.has(id) ? n.delete(id) : n.add(id); return n;
  });

  // ─── Pintar ───
  const tipoForm = form ? tipoDe(form.tipo) : null;
  const cuentaTodos = {}; puntos.forEach(p => { cuentaTodos[p.tipo] = (cuentaTodos[p.tipo] || 0) + 1; });
  const fotoAbierta = ventana?.foto && abierto ? (abierto.fotos || []).find(f => f.url === ventana.foto) : null;

  const quitarPlano = async () => {
    try {
      await llamar({ accion: 'borrar_plano', id: planoId });
      setPlanosExtra(ps => ps.filter(p => p.id !== planoId));
      setPlanoId(PLANOS[0].id); setVentana(null); reiniciar();
    } catch (e) { setAviso(e.message); setVentana(null); }
  };
  const guardarMarcas = async marcas => {
    const d = await llamar({ accion: 'marcas_foto', id: abierto.id, url: ventana.foto, marcas });
    setPuntos(ps => ps.map(p => p.id === d.punto.id ? d.punto : p));
    setVentana(null);
  };

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f0f4f0', fontFamily: 'system-ui, sans-serif' }}>
      <style>{`
        @media print {
          .no-imprimir { display: none !important; }
          .marco-plano { height: auto !important; border: none !important; }
          body { background: white !important; }
        }
        .lista-puntos tr:hover td { background: #f8fafc; }
      `}</style>

      {/* CABECERA */}
      <div className="no-imprimir" style={{ backgroundColor: azul, color: 'white', padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 12 }}>
        <a href={volver} style={{ color: 'white', textDecoration: 'none', fontSize: 20 }}>←</a>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 16, fontWeight: 800 }}>🗺️ Planos del centro</div>
          <div style={{ fontSize: 11, opacity: 0.85 }}>Cuadros eléctricos, llaves de paso, extintores… · equipo directivo y responsable de PRL</div>
        </div>
        <button onClick={imprimir} style={btnCabecera}>🖨️ Imprimir</button>
      </div>

      <div style={{ maxWidth: 1300, margin: '0 auto', padding: '16px 12px' }}>

        {faltaTabla && (
          <div className="no-imprimir" style={cajaAviso('#fffbeb', '#fbbf24', '#78350f')}>
            ⚠️ Falta preparar la base de datos: ejecuta <b>supabase/planos.sql</b> en Supabase → SQL Editor. Mientras tanto se ve el plano pero no se pueden guardar puntos.
          </div>
        )}
        {faltaAmpliacion && !faltaTabla && (
          <div className="no-imprimir" style={cajaAviso('#fffbeb', '#fbbf24', '#78350f')}>
            ⚠️ Para añadir planos y tipos nuevos falta ejecutar <b>supabase/planos_ampliacion.sql</b> en Supabase → SQL Editor.
          </div>
        )}
        {aviso && (
          <div className="no-imprimir" style={cajaAviso('#fef2f2', '#fca5a5', '#991b1b')} onClick={() => setAviso('')}>
            {aviso} <span style={{ float: 'right', cursor: 'pointer' }}>✕</span>
          </div>
        )}

        {/* PLANOS: los del centro y los subidos desde la app */}
        <div className="no-imprimir" style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          {todosPlanos.map(p => (
            <button key={p.id} onClick={() => { setPlanoId(p.id); setSel(null); setForm(null); reiniciar(); }}
              style={chip(p.id === planoId, azul)}>{p.corto}</button>
          ))}
          <button onClick={() => setVentana('plano')} disabled={faltaAmpliacion}
            style={{ ...chip(false, '#16a34a'), borderStyle: 'dashed', opacity: faltaAmpliacion ? 0.4 : 1 }}>➕ Añadir plano</button>
          {esSubido && (
            <button onClick={() => setVentana('borrar_plano')} style={{ ...chip(false, '#dc2626'), borderStyle: 'dashed' }}>🗑️ Quitar este plano</button>
          )}
        </div>
        {ventana === 'borrar_plano' && (
          <div className="no-imprimir" style={cajaAviso('#fef2f2', '#fca5a5', '#991b1b')}>
            ¿Quitar el plano «{plano.titulo}»? Solo se puede si no tiene puntos.
            <button onClick={quitarPlano} style={{ ...btn, marginLeft: 10, padding: '3px 10px', backgroundColor: '#dc2626', color: 'white', borderColor: '#dc2626' }}>Sí, quitar</button>
            <button onClick={() => setVentana(null)} style={{ ...btn, marginLeft: 6, padding: '3px 10px' }}>No</button>
          </div>
        )}

        {/* FILTROS POR TIPO (sirven de leyenda) */}
        <div className="no-imprimir" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          <button onClick={() => setFiltro(new Set())} style={chip(filtro.size === 0, azul)}>Todos · {delPlano.length}</button>
          {todosTipos.map(t => (
            <button key={t.id} onClick={() => alternarFiltro(t.id)} style={chip(filtro.has(t.id), t.color)}>
              <IconoTipo t={t} tam={13} color={filtro.has(t.id) ? 'white' : t.color} /> {t.label}{cuenta[t.id] ? ` · ${cuenta[t.id]}` : ''}
            </button>
          ))}
          <button onClick={() => setVentana('tipos')} disabled={faltaAmpliacion}
            style={{ ...chip(false, '#16a34a'), borderStyle: 'dashed', opacity: faltaAmpliacion ? 0.4 : 1 }}>➕ Tipo de componente</button>
        </div>

        <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', flexWrap: 'wrap' }}>

          {/* PLANO */}
          <div style={{ flex: '1 1 640px', minWidth: 0 }}>
            <div className="no-imprimir" style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button onClick={() => { setModo(modo === 'añadir' ? 'ver' : 'añadir'); setForm(null); }}
                style={{ ...btn, backgroundColor: modo === 'añadir' ? '#16a34a' : 'white', color: modo === 'añadir' ? 'white' : '#16a34a', borderColor: '#16a34a' }}>
                {modo === 'añadir' ? '👆 Toca en el plano dónde está…' : '➕ Añadir punto'}
              </button>
              <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="🔍 Buscar (cuadro B-2, taller, aseos…)"
                style={{ flex: 1, minWidth: 180, padding: '8px 12px', borderRadius: 10, border: '1.5px solid #d1d5db', fontSize: 14 }} />
              <div style={{ display: 'flex', gap: 4 }}>
                <button onClick={() => zoomCentro(1.4)} style={btnZoom} aria-label="Ampliar">＋</button>
                <button onClick={() => zoomCentro(1 / 1.4)} style={btnZoom} aria-label="Reducir">－</button>
                <button onClick={reiniciar} style={btnZoom} aria-label="Ver entero">⟲</button>
              </div>
            </div>

            {modo === 'mover' && (
              <div className="no-imprimir" style={cajaAviso('#eff6ff', '#93c5fd', '#1e3a8a')}>
                ✋ Toca en el plano el sitio nuevo de «{abierto?.nombre}». <button onClick={() => setModo('ver')} style={{ ...btn, padding: '3px 10px', marginLeft: 8 }}>Cancelar</button>
              </div>
            )}

            <div ref={marco} className="marco-plano"
              onPointerDown={alBajar} onPointerMove={alMover} onPointerUp={alSubir} onPointerCancel={alSubir}
              style={{
                position: 'relative', overflow: 'hidden', height: '68vh', minHeight: 360,
                backgroundColor: 'white', borderRadius: 12, border: '1.5px solid #d1d5db',
                touchAction: 'none', userSelect: 'none',
                cursor: modo !== 'ver' ? 'crosshair' : (gesto.current?.movido ? 'grabbing' : 'grab'),
              }}>
              <div ref={lamina} style={{
                position: 'absolute', left: 0, top: 0, width: baseW || '100%', height: baseH || 'auto',
                aspectRatio: `${plano.ancho} / ${plano.alto}`,
                transform: `translate(${vista.x}px, ${vista.y}px) scale(${vista.s})`, transformOrigin: '0 0',
              }}>
                <img src={`/api/planos?svg=${planoId}`} alt={plano.titulo} draggable={false}
                  style={{ width: '100%', height: '100%', display: 'block', pointerEvents: 'none' }} />

                {visibles.map(p => {
                  const t = tipoDe(p.tipo);
                  const activo = p.id === sel;
                  return (
                    <button key={p.id} data-punto title={`${t.label}: ${p.nombre}`}
                      onClick={() => { setSel(p.id); setForm(null); setConfirmaBorrar(false); if (modo === 'añadir') setModo('ver'); }}
                      style={{
                        position: 'absolute', left: `${p.x * 100}%`, top: `${p.y * 100}%`,
                        transform: `translate(-50%, -50%) scale(${1 / vista.s})`,
                        width: 24, height: 24, borderRadius: '50%', padding: 0,
                        border: `3px solid ${activo ? '#111827' : 'white'}`,
                        backgroundColor: t.color, color: 'white', fontSize: 11, lineHeight: 1,
                        boxShadow: activo ? '0 0 0 4px rgba(17,24,39,0.25)' : '0 1px 4px rgba(0,0,0,0.45)',
                        cursor: 'pointer', zIndex: activo ? 3 : 2,
                      }}><IconoTipo t={t} tam={11} /></button>
                  );
                })}

                {form?.nuevo && (
                  <div style={{
                    position: 'absolute', left: `${form.x * 100}%`, top: `${form.y * 100}%`,
                    transform: `translate(-50%, -50%) scale(${1 / vista.s})`,
                    width: 30, height: 30, borderRadius: '50%', border: '3px dashed #111827',
                    backgroundColor: tipoForm.color, opacity: 0.85, zIndex: 4,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14,
                  }}><IconoTipo t={tipoForm} tam={13} /></div>
                )}
              </div>
              {cargando && <div style={{ position: 'absolute', top: 10, left: 12, fontSize: 12, color: '#6b7280' }}>Cargando puntos…</div>}
            </div>
            <div style={{ fontSize: 11, color: '#6b7280', marginTop: 6 }}>
              {plano.fuente}. Rueda o pellizco para ampliar; arrastra para moverte.
            </div>
          </div>

          {/* FICHA */}
          {(form || abierto) && (
            <div className="no-imprimir" style={{ flex: '0 1 360px', minWidth: 280, backgroundColor: 'white', borderRadius: 12, border: '1.5px solid #e5e7eb', padding: 16, boxShadow: '0 1px 6px rgba(0,0,0,0.06)' }}>
              {form ? (
                <>
                  <div style={{ fontSize: 15, fontWeight: 800, color: azul, marginBottom: 12 }}>
                    {form.nuevo ? '➕ Punto nuevo' : '✏️ Editar punto'}
                  </div>

                  <label style={etiqueta}>Tipo</label>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 12 }}>
                    {todosTipos.map(t => (
                      <button key={t.id} onClick={() => setForm(f => ({ ...f, tipo: t.id }))}
                        style={{ ...chip(form.tipo === t.id, t.color), fontSize: 12 }}>
                        <IconoTipo t={t} tam={12} color={form.tipo === t.id ? 'white' : t.color} /> {t.label}
                      </button>
                    ))}
                  </div>

                  <label style={etiqueta}>Nombre *</label>
                  <input value={form.nombre} onChange={e => setForm(f => ({ ...f, nombre: e.target.value }))}
                    placeholder="Cuadro B-2, Llave general aseos planta 1…" style={campo} autoFocus />

                  <label style={etiqueta}>Qué controla</label>
                  <input value={form.controla} onChange={e => setForm(f => ({ ...f, controla: e.target.value }))}
                    placeholder="Aulas B101 a B110 y taller de Carrocería" style={campo} />

                  <label style={etiqueta}>Observaciones</label>
                  <textarea value={form.observaciones} onChange={e => setForm(f => ({ ...f, observaciones: e.target.value }))}
                    rows={3} placeholder="Detrás de la puerta del almacén; la llave la tiene conserjería…" style={{ ...campo, resize: 'vertical' }} />

                  <label style={etiqueta}>Última revisión</label>
                  <input type="date" value={form.revisado || ''} onChange={e => setForm(f => ({ ...f, revisado: e.target.value }))} style={campo} />

                  <label style={etiqueta}>Fotos ({form.fotos.length}/6)</label>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                    {form.fotos.map((f, i) => (
                      <div key={f.url} style={{ position: 'relative' }}>
                        <img src={enlaceDocumento(f.url)} alt={f.nombre} style={miniatura} />
                        <button onClick={() => setForm(x => ({ ...x, fotos: x.fotos.filter((_, j) => j !== i) }))}
                          style={{ position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: '50%', border: 'none', backgroundColor: '#dc2626', color: 'white', fontSize: 11, cursor: 'pointer' }}>✕</button>
                      </div>
                    ))}
                  </div>
                  {form.fotos.length < 6 && (
                    <label style={{ ...btn, display: 'inline-block', marginBottom: 14, opacity: subiendo ? 0.6 : 1 }}>
                      {subiendo ? 'Subiendo…' : '📷 Añadir foto'}
                      <input type="file" accept="image/*" multiple hidden disabled={subiendo}
                        onChange={e => { if (e.target.files?.length) subirFotos(e.target.files); e.target.value = ''; }} />
                    </label>
                  )}

                  <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                    <button onClick={guardar} disabled={guardando || subiendo || faltaTabla}
                      style={{ ...btn, flex: 1, backgroundColor: azul, color: 'white', borderColor: azul, opacity: guardando || faltaTabla ? 0.6 : 1 }}>
                      {guardando ? 'Guardando…' : '💾 Guardar'}
                    </button>
                    <button onClick={() => setForm(null)} style={btn}>Cancelar</button>
                  </div>
                </>
              ) : (
                <FichaPunto p={abierto} t={tipoDe(abierto.tipo)}
                  onAbrirFoto={url => setVentana({ foto: url })}
                  onEditar={() => setForm({ ...VACIO, ...abierto, controla: abierto.controla || '', observaciones: abierto.observaciones || '', revisado: abierto.revisado || '', fotos: abierto.fotos || [] })}
                  onMover={() => setModo('mover')}
                  onCerrar={() => setSel(null)}
                  confirmaBorrar={confirmaBorrar} setConfirmaBorrar={setConfirmaBorrar} onBorrar={borrar} />
              )}
            </div>
          )}
        </div>

        {/* LISTADO */}
        <div style={{ marginTop: 18, backgroundColor: 'white', borderRadius: 12, border: '1.5px solid #e5e7eb', overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', fontWeight: 800, color: azul, fontSize: 14, borderBottom: '1px solid #f3f4f6' }}>
            📋 Puntos marcados{filtro.size || busca ? ` (filtrados: ${visibles.length} de ${delPlano.length})` : ` · ${delPlano.length}`}
          </div>
          {visibles.length === 0 ? (
            <div style={{ padding: 16, fontSize: 13.5, color: '#6b7280' }}>
              {delPlano.length === 0
                ? 'Aún no hay puntos en este plano. Pulsa «➕ Añadir punto» y toca en el plano dónde está.'
                : 'Ningún punto con ese filtro.'}
            </div>
          ) : (
            <table className="lista-puntos" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
              <thead>
                <tr style={{ backgroundColor: '#f8fafc', textAlign: 'left', color: '#475569' }}>
                  <th style={celda}>Tipo</th><th style={celda}>Nombre</th><th style={celda}>Qué controla</th><th style={celda}>Revisado</th>
                </tr>
              </thead>
              <tbody>
                {[...visibles].sort((a, b) => a.tipo.localeCompare(b.tipo) || a.nombre.localeCompare(b.nombre, 'es')).map(p => {
                  const t = tipoDe(p.tipo);
                  return (
                    <tr key={p.id} onClick={() => { setSel(p.id); setForm(null); centrarEn(p); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                      style={{ cursor: 'pointer', borderTop: '1px solid #f3f4f6' }}>
                      <td style={celda}><span style={{ color: t.color, fontWeight: 700 }}><IconoTipo t={t} tam={13} color={t.color} /> {t.label}</span></td>
                      <td style={{ ...celda, fontWeight: 700 }}>{p.nombre}</td>
                      <td style={celda}>{p.controla || '—'}</td>
                      <td style={celda}>{p.revisado ? new Date(p.revisado + 'T12:00:00').toLocaleDateString('es-ES') : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {ventana === 'plano' && (
        <NuevoPlano onCerrar={() => setVentana(null)}
          onCreado={p => { setPlanosExtra(ps => [...ps, p]); setPlanoId(p.id); setSel(null); setForm(null); setVentana(null); }} />
      )}
      {ventana === 'tipos' && (
        <GestorTipos tiposExtra={tiposExtra} usados={cuentaTodos} onCambio={setTiposExtra} onCerrar={() => setVentana(null)} />
      )}
      {fotoAbierta && (
        <VisorFoto key={fotoAbierta.url} foto={fotoAbierta} color={tipoDe(abierto.tipo).color}
          onGuardar={guardarMarcas} onCerrar={() => setVentana(null)} />
      )}
    </div>
  );
}

function FichaPunto({ p, t, onAbrirFoto, onEditar, onMover, onCerrar, confirmaBorrar, setConfirmaBorrar, onBorrar }) {
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 10 }}>
        <div style={{ width: 38, height: 38, borderRadius: '50%', backgroundColor: t.color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0 }}><IconoTipo t={t} tam={18} /></div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: '#111827' }}>{p.nombre}</div>
          <div style={{ fontSize: 12, color: t.color, fontWeight: 700 }}>{t.label}</div>
        </div>
        <button onClick={onCerrar} style={{ border: 'none', background: 'none', fontSize: 18, color: '#9ca3af', cursor: 'pointer' }}>✕</button>
      </div>

      {p.controla && <Dato titulo="Qué controla" texto={p.controla} />}
      {p.observaciones && <Dato titulo="Observaciones" texto={p.observaciones} />}
      <Dato titulo="Última revisión" texto={p.revisado ? new Date(p.revisado + 'T12:00:00').toLocaleDateString('es-ES') : 'Sin anotar'} />

      {(p.fotos || []).length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '4px 0 12px' }}>
          {p.fotos.map(f => (
            <button key={f.url} onClick={() => onAbrirFoto(f.url)} title="Abrir la foto y marcar sus componentes"
              style={{ position: 'relative', padding: 0, border: 'none', background: 'none', cursor: 'pointer' }}>
              <img src={enlaceDocumento(f.url)} alt={f.nombre} style={{ ...miniatura, width: 96, height: 96 }} />
              <span style={{ position: 'absolute', bottom: 4, left: 4, right: 4, fontSize: 10.5, fontWeight: 700, color: 'white',
                backgroundColor: 'rgba(15,23,42,0.7)', borderRadius: 5, padding: '1px 4px', textAlign: 'center' }}>
                {f.marcas?.length ? `🔖 ${f.marcas.length} marca${f.marcas.length > 1 ? 's' : ''}` : '➕ marcar'}
              </span>
            </button>
          ))}
        </div>
      )}

      {confirmaBorrar ? (
        <div style={{ backgroundColor: '#fef2f2', border: '1.5px solid #fca5a5', borderRadius: 10, padding: 12 }}>
          <div style={{ fontSize: 13, color: '#991b1b', marginBottom: 8 }}>¿Borrar «{p.nombre}» y sus fotos? No se puede deshacer.</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={onBorrar} style={{ ...btn, backgroundColor: '#dc2626', color: 'white', borderColor: '#dc2626' }}>Sí, borrar</button>
            <button onClick={() => setConfirmaBorrar(false)} style={btn}>No</button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button onClick={onEditar} style={btn}>✏️ Editar</button>
          <button onClick={onMover} style={btn}>✋ Mover</button>
          <button onClick={() => setConfirmaBorrar(true)} style={{ ...btn, color: '#dc2626', borderColor: '#fca5a5' }}>🗑️ Borrar</button>
        </div>
      )}
    </>
  );
}

function Dato({ titulo, texto }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: 0.4 }}>{titulo}</div>
      <div style={{ fontSize: 14, color: '#1f2937', whiteSpace: 'pre-wrap' }}>{texto}</div>
    </div>
  );
}

const btn = { padding: '8px 14px', borderRadius: 10, border: '1.5px solid #d1d5db', backgroundColor: 'white', color: '#374151', fontSize: 13.5, fontWeight: 700, cursor: 'pointer' };
const btnZoom = { ...btn, width: 38, padding: '8px 0', fontSize: 16 };
const btnCabecera = { padding: '7px 14px', borderRadius: 8, border: '1.5px solid rgba(255,255,255,0.35)', backgroundColor: 'transparent', color: 'white', fontSize: 13, fontWeight: 700, cursor: 'pointer' };
const chip = (activo, color) => ({
  padding: '5px 11px', borderRadius: 20, fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
  border: `1.5px solid ${color}`, backgroundColor: activo ? color : 'white', color: activo ? 'white' : color,
});
const etiqueta = { display: 'block', fontSize: 12, fontWeight: 700, color: '#374151', marginBottom: 4 };
const campo = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1.5px solid #d1d5db', fontSize: 14, marginBottom: 12, fontFamily: 'inherit' };
const miniatura = { width: 64, height: 64, objectFit: 'cover', borderRadius: 8, border: '1px solid #e5e7eb', display: 'block' };
const celda = { padding: '9px 14px' };
const cajaAviso = (bg, borde, color) => ({ backgroundColor: bg, border: `1.5px solid ${borde}`, color, borderRadius: 10, padding: '10px 14px', fontSize: 13.5, marginBottom: 10 });

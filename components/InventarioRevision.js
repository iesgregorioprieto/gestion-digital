'use client';

import { useState, useEffect, useMemo } from 'react';
import {
  HOJAS, nombreHoja, hojasDe, ESTADOS, ORDEN_ESTADOS, INCIDENCIAS,
  dadoDeBaja, fechaAlta, fechaCorta, hoyMadrid, unaLinea,
} from '@/lib/inventario';

/**
 * REVISIÓN DE UN INVENTARIO
 *
 * La misma pantalla para el jefe de departamento (/inventario) y para
 * Secretaría (/gestion/inventario → «Ver o editar»). Pensada para el
 * móvil: el jefe va por el taller con el teléfono.
 *
 *   · Pestañas por hoja (solo las que tienen bienes).
 *   · Desplegable de revisión: al elegir, se guarda al momento.
 *     ↪ Traspasado pide «¿Adónde?» antes de guardar.
 *   · Dependencia editable en la fila (✏️).
 *   · Dados de baja: tachados, al final, sin desplegable y fuera del %.
 *
 * Quién puede qué lo decide /api/inventario; aquí solo se pinta.
 */

const COLOR = '#7c2d12';      // teja: el color del módulo
const FONDO = '#fff7ed';
const ROJO = '#991b1b';
const VERDE = '#166534';

const sinTildes = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

async function post(accion, bien_id, datos) {
  const r = await fetch('/api/inventario', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accion, bien_id, datos }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || 'No se ha podido guardar');
  return d;
}

export default function InventarioRevision({ inventarios = [], curso = '', directivo = false, inicial = '', onCambio }) {
  const [inventario, setInventario] = useState(inicial || inventarios[0]?.inventario || '');
  const [bienes, setBienes] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [hoja, setHoja] = useState(null);
  const [filtro, setFiltro] = useState('todos');       // todos | sin | incidencia
  const [busca, setBusca] = useState('');
  const [aviso, setAviso] = useState(null);
  const [guardando, setGuardando] = useState({});       // bien_id → true
  const [traspaso, setTraspaso] = useState({});         // bien_id → texto «¿Adónde?» (abierto)
  const [editDep, setEditDep] = useState({});           // bien_id → texto de dependencia (editando)
  const [alta, setAlta] = useState(null);               // formulario de alta abierto
  const [anterior, setAnterior] = useState(null);       // nombre de la revisión cerrada anterior

  useEffect(() => { if (inicial) setInventario(inicial); }, [inicial]);
  useEffect(() => { if (inventario) cargar(inventario); }, [inventario]);

  function avisar(texto, tipo = 'error') {
    setAviso({ texto, tipo });
    setTimeout(() => setAviso(null), tipo === 'ok' ? 2500 : 5000);
  }

  async function cargar(inv) {
    setCargando(true); setError('');
    try {
      const r = await fetch(`/api/inventario?accion=bienes&inventario=${encodeURIComponent(inv)}`);
      const d = await r.json();
      if (!r.ok || d.error) throw new Error(d.error || 'No se ha podido cargar');
      setBienes(d.bienes || []);
      setAnterior(d.anterior || null);
      const conBienes = [...new Set((d.bienes || []).map(b => b.hoja))].sort((a, b) => a - b);
      setHoja(h => (h && conBienes.includes(h)) ? h : (conBienes[0] || null));
      setTraspaso({}); setEditDep({});
    } catch (e) {
      setError(e.message); setBienes([]);
    } finally {
      setCargando(false);
    }
  }

  const ponBien = (id, cambio) => setBienes(prev => prev.map(b => b.id === id ? { ...b, ...cambio } : b));

  // ── Revisión ──
  async function marcar(b, estado) {
    if (estado === 'traspasado') {
      setTraspaso(t => ({ ...t, [b.id]: b.revision?.destino || '' }));
      return;
    }
    const antes = b.revision;
    setTraspaso(t => { const n = { ...t }; delete n[b.id]; return n; });
    setGuardando(g => ({ ...g, [b.id]: true }));
    try {
      if (!estado) {
        ponBien(b.id, { revision: null });
        await post('quitar', b.id);
      } else {
        ponBien(b.id, { revision: { ...(antes || {}), estado, destino: null } });
        const d = await post('revisar', b.id, { estado });
        ponBien(b.id, { revision: d.revision });
      }
      onCambio && onCambio();
    } catch (e) {
      ponBien(b.id, { revision: antes });
      avisar(e.message);
    } finally {
      setGuardando(g => { const n = { ...g }; delete n[b.id]; return n; });
    }
  }

  async function guardarTraspaso(b) {
    const destino = (traspaso[b.id] || '').trim();
    if (!destino) return avisar('Escribe adónde se ha traspasado para poder guardarlo.');
    setGuardando(g => ({ ...g, [b.id]: true }));
    try {
      const d = await post('revisar', b.id, { estado: 'traspasado', destino });
      ponBien(b.id, { revision: d.revision });
      setTraspaso(t => { const n = { ...t }; delete n[b.id]; return n; });
      onCambio && onCambio();
    } catch (e) { avisar(e.message); }
    finally { setGuardando(g => { const n = { ...g }; delete n[b.id]; return n; }); }
  }

  // ── Dependencia ──
  async function guardarDependencia(b) {
    const dependencia = (editDep[b.id] ?? '').trim();
    setGuardando(g => ({ ...g, [b.id]: true }));
    try {
      const d = await post('dependencia', b.id, { dependencia });
      ponBien(b.id, { dependencia: d.bien.dependencia });
      setEditDep(t => { const n = { ...t }; delete n[b.id]; return n; });
    } catch (e) { avisar(e.message); }
    finally { setGuardando(g => { const n = { ...g }; delete n[b.id]; return n; }); }
  }

  // ── Alta ──
  function abrirAlta() {
    setAlta({ hoja: hoja || hojasDe(inventario, hojasPresentes)[0].n, denominacion: '', dependencia: '', cantidad: 1, fecha_alta: hoyMadrid(), observaciones: '' });
  }
  async function guardarAlta() {
    if (!alta.denominacion.trim()) return avisar('Escribe la denominación.');
    setGuardando(g => ({ ...g, alta: true }));
    try {
      const d = await post('alta', null, { ...alta, inventario, cantidad: Number(alta.cantidad) });
      setBienes(prev => [...prev, d.bien]);
      setHoja(d.bien.hoja);
      setAlta(null);
      avisar(`✅ Alta registrada con el nº ${d.bien.orden} en ${nombreHoja(d.bien.hoja)}.`, 'ok');
      onCambio && onCambio();
    } catch (e) { avisar(e.message); }
    finally { setGuardando(g => { const n = { ...g }; delete n.alta; return n; }); }
  }

  // ── Cálculos ──
  const enUso = bienes.filter(b => !dadoDeBaja(b));
  const revisados = enUso.filter(b => b.revision && ESTADOS[b.revision.estado]).length;
  const pct = enUso.length ? Math.round(revisados * 100 / enUso.length) : 0;
  const hojasConBienes = HOJAS.filter(h => bienes.some(b => b.hoja === h.n));
  const hojasPresentes = hojasConBienes.map(h => h.n);
  const actual = inventarios.find(i => i.inventario === inventario);

  const visibles = useMemo(() => {
    const q = sinTildes(busca);
    const lista = bienes.filter(b => {
      if (b.hoja !== hoja) return false;
      if (q && !sinTildes(`${b.denominacion} ${b.dependencia || ''} ${b.orden}`).includes(q)) return false;
      if (filtro === 'sin') return !dadoDeBaja(b) && !b.revision;
      if (filtro === 'incidencia') return !dadoDeBaja(b) && b.revision && INCIDENCIAS.includes(b.revision.estado);
      return true;
    });
    // Los dados de baja, al final
    return [...lista.filter(b => !dadoDeBaja(b)), ...lista.filter(dadoDeBaja)];
  }, [bienes, hoja, filtro, busca]);

  const pendientesHoja = h => bienes.filter(b => b.hoja === h && !dadoDeBaja(b) && !b.revision).length;

  return (
    <div>
      {aviso && (
        <div style={{
          position: 'sticky', top: 8, zIndex: 20, padding: '11px 14px', borderRadius: 10, marginBottom: 12, fontSize: 14, fontWeight: 600,
          backgroundColor: aviso.tipo === 'ok' ? '#dcfce7' : '#fee2e2', color: aviso.tipo === 'ok' ? VERDE : ROJO,
          border: `1.5px solid ${aviso.tipo === 'ok' ? '#86efac' : '#fca5a5'}`, boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
        }}>{aviso.texto}</div>
      )}

      {/* Cabecera: inventario, curso y progreso */}
      <div style={tarjeta}>
        {inventarios.length > 1 ? (
          <select value={inventario} onChange={e => { setInventario(e.target.value); setBusca(''); setFiltro('todos'); }}
            style={{ ...input, fontSize: 16, fontWeight: 800, color: COLOR, marginBottom: 8 }}>
            {inventarios.map(i => (
              <option key={i.inventario} value={i.inventario}>
                {i.inventario}{directivo ? ` · ${i.departamento || 'Secretaría'}` : ''}
              </option>
            ))}
          </select>
        ) : (
          <div style={{ fontSize: 17, fontWeight: 800, color: COLOR, marginBottom: 4 }}>📦 {inventario}</div>
        )}
        <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 10 }}>
          {actual?.departamento || (directivo ? 'Secretaría' : '')} · Revisión <strong>{curso}</strong>
        </div>
        <div style={{ fontSize: 14, fontWeight: 700, color: '#374151', marginBottom: 6 }}>
          {revisados} de {enUso.length} revisados · {pct} %
        </div>
        <div style={{ height: 10, borderRadius: 6, backgroundColor: '#f3f4f6', overflow: 'hidden' }}>
          <div style={{ width: `${pct}%`, height: '100%', backgroundColor: pct === 100 ? VERDE : '#ea580c', transition: 'width .3s' }} />
        </div>
      </div>

      {error && <div style={{ ...tarjeta, color: ROJO, fontWeight: 600 }}>⚠️ {error}</div>}
      {cargando && <div style={{ textAlign: 'center', color: '#9ca3af', padding: 30 }}>⏳ Cargando bienes…</div>}

      {!cargando && !error && (
        <>
          {/* Pestañas por hoja + alta */}
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 6, marginBottom: 10 }}>
            {hojasConBienes.map(h => {
              const pend = pendientesHoja(h.n);
              return (
                <button key={h.n} onClick={() => setHoja(h.n)} style={{
                  flex: '0 0 auto', padding: '9px 12px', borderRadius: 20, cursor: 'pointer', fontSize: 13, fontWeight: 700, fontFamily: 'inherit',
                  border: hoja === h.n ? 'none' : '1.5px solid #e5e7eb',
                  backgroundColor: hoja === h.n ? COLOR : 'white', color: hoja === h.n ? 'white' : '#4b5563',
                }}>
                  {h.n}. {h.label}{pend > 0 && <span style={{ marginLeft: 6, opacity: 0.85 }}>({pend})</span>}
                </button>
              );
            })}
            <button onClick={abrirAlta} style={{
              flex: '0 0 auto', padding: '9px 14px', borderRadius: 20, cursor: 'pointer', fontSize: 13, fontWeight: 800, fontFamily: 'inherit',
              border: `1.5px dashed ${COLOR}`, backgroundColor: FONDO, color: COLOR,
            }}>+ Alta de bien</button>
          </div>

          {!bienes.length && (
            <div style={{ ...tarjeta, textAlign: 'center', color: '#6b7280' }}>
              Este inventario todavía no tiene bienes. Empieza con <strong>«+ Alta de bien»</strong>.
            </div>
          )}

          {bienes.length > 0 && (
            <>
              {/* Filtro rápido + buscar */}
              <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
                {[['todos', 'Todos'], ['sin', 'Sin revisar'], ['incidencia', 'Con incidencia ⚠🗑✘↪']].map(([v, l]) => (
                  <button key={v} onClick={() => setFiltro(v)} style={{
                    padding: '7px 12px', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 700, fontFamily: 'inherit',
                    border: filtro === v ? `2px solid ${COLOR}` : '1.5px solid #e5e7eb',
                    backgroundColor: filtro === v ? FONDO : 'white', color: filtro === v ? COLOR : '#6b7280',
                  }}>{l}</button>
                ))}
              </div>
              <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="🔍 Buscar por nombre, nº o dependencia"
                style={{ ...input, marginBottom: 10 }} />

              {!visibles.length && <div style={{ textAlign: 'center', color: '#9ca3af', padding: 20, fontSize: 14 }}>Nada que mostrar con este filtro.</div>}

              {visibles.map(b => {
                const baja = dadoDeBaja(b);
                const est = b.revision && ESTADOS[b.revision.estado];
                const abiertoTr = traspaso[b.id] !== undefined;
                const editando = editDep[b.id] !== undefined;
                return (
                  <div key={b.id} style={{
                    borderRadius: 10, padding: '10px 12px', marginBottom: 6,
                    backgroundColor: baja ? '#f3f4f6' : (est ? est.bg : 'white'),
                    border: `1.5px solid ${baja ? '#e5e7eb' : (est ? est.borde : '#e5e7eb')}`,
                    opacity: guardando[b.id] ? 0.6 : 1,
                  }}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                      <div style={{ fontSize: 12, fontWeight: 800, color: '#9ca3af', minWidth: 30, paddingTop: 2 }}>{b.orden}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{
                          fontSize: 14.5, fontWeight: 600, lineHeight: 1.3, wordBreak: 'break-word',
                          color: baja ? '#9ca3af' : '#1f2937', textDecoration: baja ? 'line-through' : 'none',
                        }}>{b.denominacion}</div>

                        <div style={{ fontSize: 12.5, color: '#6b7280', marginTop: 3, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                          {!editando ? (
                            <span>
                              📍 {unaLinea(b.dependencia) || <em>sin dependencia</em>}
                              {!baja && (
                                <button onClick={() => setEditDep(t => ({ ...t, [b.id]: unaLinea(b.dependencia) }))}
                                  title="Cambiar dependencia" style={{ ...mini, marginLeft: 4 }}>✏️</button>
                              )}
                            </span>
                          ) : (
                            <span style={{ display: 'flex', gap: 4, flex: '1 1 100%' }}>
                              <input autoFocus value={editDep[b.id]} onChange={e => setEditDep(t => ({ ...t, [b.id]: e.target.value }))}
                                onKeyDown={e => e.key === 'Enter' && guardarDependencia(b)}
                                style={{ ...input, padding: '6px 8px', fontSize: 14 }} placeholder="Dependencia" />
                              <button onClick={() => guardarDependencia(b)} style={{ ...botonP, padding: '6px 10px' }}>Guardar</button>
                              <button onClick={() => setEditDep(t => { const n = { ...t }; delete n[b.id]; return n; })} style={mini}>✕</button>
                            </span>
                          )}
                          <span>· {baja ? `0 de ${b.cantidad}` : `${b.quedan ?? b.cantidad} ud.`}</span>
                          {fechaAlta(b) && <span>· alta {fechaAlta(b)}</span>}
                        </div>

                        {baja && (
                          <div style={{ fontSize: 12, color: '#6b7280', marginTop: 3 }}>
                            🗑 Baja {fechaCorta(b.fecha_baja)}{b.motivo_baja ? ` · ${b.motivo_baja}` : ''}
                          </div>
                        )}
                        {b.observaciones && !baja && <div style={{ fontSize: 12, color: '#6b7280', marginTop: 3 }}>📝 {b.observaciones}</div>}
                        {!baja && anterior && (
                          <div style={{ fontSize: 11.5, color: '#9ca3af', marginTop: 3 }}>
                            Revisión {anterior}: {b.anterior && ESTADOS[b.anterior] ? `${ESTADOS[b.anterior].emoji} ${ESTADOS[b.anterior].corto}` : 'sin revisar'}
                          </div>
                        )}
                        {b.revision?.estado === 'traspasado' && b.revision.destino && !abiertoTr && (
                          <div style={{ fontSize: 12.5, color: ESTADOS.traspasado.color, fontWeight: 700, marginTop: 3 }}>↪ {b.revision.destino}</div>
                        )}
                      </div>
                    </div>

                    {!baja && (
                      <select
                        value={abiertoTr ? 'traspasado' : (b.revision?.estado || '')}
                        onChange={e => marcar(b, e.target.value)}
                        disabled={!!guardando[b.id]}
                        style={{
                          ...input, marginTop: 8, fontSize: 16, padding: '11px 10px', fontWeight: 700,
                          color: est ? est.color : '#6b7280', backgroundColor: 'white',
                        }}>
                        <option value="">— Sin revisar —</option>
                        {ORDEN_ESTADOS.map(k => <option key={k} value={k}>{ESTADOS[k].emoji} {ESTADOS[k].label}</option>)}
                      </select>
                    )}

                    {abiertoTr && (
                      <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <input autoFocus value={traspaso[b.id]} onChange={e => setTraspaso(t => ({ ...t, [b.id]: e.target.value }))}
                          onKeyDown={e => e.key === 'Enter' && guardarTraspaso(b)}
                          placeholder="¿Adónde? Ej.: Informática – aula 205" style={{ ...input, flex: '1 1 200px' }} />
                        <button onClick={() => guardarTraspaso(b)} disabled={!(traspaso[b.id] || '').trim()}
                          style={{ ...botonP, backgroundColor: (traspaso[b.id] || '').trim() ? ESTADOS.traspasado.color : '#9ca3af' }}>
                          ↪ Guardar
                        </button>
                        <button onClick={() => setTraspaso(t => { const n = { ...t }; delete n[b.id]; return n; })} style={mini}>Cancelar</button>
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </>
      )}

      {/* Formulario de alta */}
      {alta && (
        <div onClick={() => setAlta(null)} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.45)', zIndex: 50, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div onClick={e => e.stopPropagation()} style={{ backgroundColor: 'white', width: '100%', maxWidth: 560, borderRadius: '16px 16px 0 0', padding: 18, maxHeight: '92vh', overflowY: 'auto' }}>
            <div style={{ fontSize: 17, fontWeight: 800, color: COLOR, marginBottom: 4 }}>+ Alta de bien</div>
            <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 14 }}>{inventario} · se le da el siguiente nº de orden de la hoja</div>

            <Etiqueta>Hoja *</Etiqueta>
            <select value={alta.hoja} onChange={e => setAlta(a => ({ ...a, hoja: Number(e.target.value) }))} style={{ ...input, marginBottom: 12 }}>
              {hojasDe(inventario, hojasPresentes).map(h => <option key={h.n} value={h.n}>{h.n}. {h.label}</option>)}
            </select>

            <Etiqueta>Denominación * <span style={{ fontWeight: 400 }}>(con nº de serie si lo tiene)</span></Etiqueta>
            <textarea value={alta.denominacion} onChange={e => setAlta(a => ({ ...a, denominacion: e.target.value }))} rows={2}
              style={{ ...input, marginBottom: 12, resize: 'vertical' }} placeholder="Ej.: Elevador de dos columnas Ravaglioli KPX337 · nº serie 12345" />

            <Etiqueta>Dependencia</Etiqueta>
            <input value={alta.dependencia} onChange={e => setAlta(a => ({ ...a, dependencia: e.target.value }))}
              style={{ ...input, marginBottom: 12 }} placeholder="Ej.: Taller de carrocería" />

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
              <div>
                <Etiqueta>Cantidad *</Etiqueta>
                <input type="number" min={0.01} step="any" value={alta.cantidad} onChange={e => setAlta(a => ({ ...a, cantidad: e.target.value }))} style={input} />
              </div>
              <div>
                <Etiqueta>Fecha de alta</Etiqueta>
                <input type="date" max={hoyMadrid()} value={alta.fecha_alta} onChange={e => setAlta(a => ({ ...a, fecha_alta: e.target.value }))} style={input} />
              </div>
            </div>

            <Etiqueta>Observaciones</Etiqueta>
            <input value={alta.observaciones} onChange={e => setAlta(a => ({ ...a, observaciones: e.target.value }))} style={{ ...input, marginBottom: 16 }} />

            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={guardarAlta} disabled={!!guardando.alta} style={{ ...botonP, flex: 1, padding: '13px', fontSize: 15 }}>
                {guardando.alta ? '⏳ Guardando…' : '✅ Dar de alta'}
              </button>
              <button onClick={() => setAlta(null)} style={{ ...mini, padding: '13px 16px' }}>Cancelar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const Etiqueta = ({ children }) => <div style={{ fontSize: 12.5, fontWeight: 700, color: '#374151', marginBottom: 5 }}>{children}</div>;
const tarjeta = { backgroundColor: 'white', borderRadius: 12, padding: 14, marginBottom: 12, boxShadow: '0 1px 6px rgba(0,0,0,0.06)' };
const input = { width: '100%', padding: '10px 11px', borderRadius: 8, border: '1.5px solid #d1d5db', fontSize: 15, fontFamily: 'inherit', boxSizing: 'border-box', backgroundColor: 'white' };
const botonP = { padding: '10px 16px', borderRadius: 8, border: 'none', backgroundColor: COLOR, color: 'white', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' };
const mini = { padding: '5px 9px', borderRadius: 7, border: '1.5px solid #e5e7eb', backgroundColor: 'white', color: '#4b5563', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' };

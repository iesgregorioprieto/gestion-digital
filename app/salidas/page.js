'use client';
export const dynamic = 'force-dynamic';

import { useState, useEffect, useRef } from 'react';

/**
 * SALIDAS CORTAS DEL CENTRO — sugerencia #265 de Alberto Trujillo
 *
 *   · Salgo ahora      → todo el profesorado: marca la salida al irse
 *   · Mis salidas      → su historial, con «He vuelto» en la abierta
 *   · Mi departamento  → jefes de departamento: las de su departamento
 *   · Dirección        → equipo directivo: todas, con filtros y CSV
 *
 * No es una ausencia: no genera guardias. Si la salida coincide con una
 * hora de clase, hay que indicar el profesor acompañante que se queda con
 * el grupo. Si coincide con una guardia, no se deja registrar aquí y se
 * lleva a Ausencias. Todo pasa por /api/salidas, que es quien comprueba quién
 * puede qué.
 */

const COLOR = '#0369a1';
const FONDO = '#f0f9ff';
const VERDE = '#166534';
const ROJO  = '#991b1b';
const AMBAR = '#b45309';

const TIPOS = [
  { valor: 'aprovisionamiento', emoji: '🛒', label: 'Aprovisionamiento para taller', largo: 'Salida para aprovisionamiento de materiales o materias primas para taller' },
  { valor: 'empresa_dual',      emoji: '🏭', label: 'Visita a empresa / FP Dual',   largo: 'Salida para visita a empresa, derivada de FP Dual' },
  { valor: 'varias',            emoji: '🚶', label: 'Salidas varias',               largo: 'Salidas varias' },
];
const tipoDe = v => TIPOS.find(t => t.valor === v) || { emoji: '🚶', label: v, largo: v };

const DURACIONES = [15, 30, 45, 60, 90, 120, 150, 180, 240];
const fmtDur = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;

const ESTADOS = {
  fuera:   { label: 'Fuera del centro', emoji: '🚪', bg: '#fffbeb', color: '#78350f', borde: '#fcd34d' },
  vuelto:  { label: 'Ha vuelto',        emoji: '✅', bg: '#f0fdf4', color: VERDE,     borde: '#86efac' },
  anulada: { label: 'Anulada',          emoji: '↩️', bg: '#f3f4f6', color: '#4b5563', borde: '#d1d5db' },
};

function fmtFecha(f) {
  if (!f) return '';
  return new Date(f + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'long' });
}
const fmtHora = h => h ? String(h).slice(0, 5) : '';
const ahoraHHMM = () => {
  const p = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
  return p.slice(0, 5);
};
const hoyMadrid = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date());
const inicioCurso = () => {
  const h = hoyMadrid(); const a = Number(h.slice(0, 4)); const m = Number(h.slice(5, 7));
  return `${m >= 9 ? a : a - 1}-09-01`;
};

export default function Salidas() {
  const [cargando, setCargando] = useState(true);
  const [perfil, setPerfil]     = useState({ soyJefe: false, soyDirectivo: false, departamento: '', nombre: '' });
  const [vista, setVista]       = useState('salir');
  const [mensaje, setMensaje]   = useState(null);

  const [mias, setMias]         = useState([]);
  const [delDpto, setDelDpto]   = useState([]);
  const [todas, setTodas]       = useState([]);

  const [form, setForm] = useState({ tipo: '', fecha: hoyMadrid(), hora_salida: ahoraHHMM(), duracion_min: 60, observaciones: '', acompanante_id: '' });
  const [companeros, setCompaneros] = useState([]);   // para elegir acompañante
  const [comprobacion, setComprobacion] = useState(null);   // { pisadas, hora_vuelta_prevista } | { error }
  const [enviando, setEnviando] = useState(false);
  const temporizador = useRef(null);

  // Filtros de dirección
  const [filtro, setFiltro] = useState({ desde: inicioCurso(), hasta: hoyMadrid(), departamento: '', tipo: '', texto: '' });

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const avisar = (texto, tipo = 'error') => {
    setMensaje({ texto, tipo });
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) {}
    setTimeout(() => setMensaje(null), 6000);
  };

  useEffect(() => {
    if (!sessionStorage.getItem('profesor_id')) { window.location.href = '/login'; return; }
    const p = new URLSearchParams(window.location.search).get('vista');
    cargar(p);
  }, []);

  async function leer(v, extra = '') {
    const r = await fetch(`/api/salidas?vista=${v}${extra}`);
    if (r.status === 401) { window.location.href = '/login'; return null; }
    return r.ok ? r.json() : null;
  }

  async function cargar(vistaInicial = null) {
    setCargando(true);
    try {
      const d = await leer('mias');
      if (!d) return;
      const pf = { soyJefe: d.soyJefe, soyDirectivo: d.soyDirectivo, departamento: d.departamento, nombre: d.nombre };
      setPerfil(pf);
      setMias(d.salidas || []);
      const [dj, dd] = await Promise.all([
        pf.soyJefe ? leer('jefe') : null,
        pf.soyDirectivo ? leer('direccion', `&desde=${filtro.desde}&hasta=${filtro.hasta}`) : null,
      ]);
      setDelDpto(dj?.salidas || []);
      setTodas(dd?.salidas || []);

      if (vistaInicial === 'jefe' && pf.soyJefe) setVista('jefe');
      else if (vistaInicial === 'direccion' && pf.soyDirectivo) setVista('direccion');
      else if (vistaInicial === 'mias') setVista('mias');
    } finally {
      setCargando(false);
    }
  }

  async function recargarDireccion() {
    const dd = await leer('direccion', `&desde=${filtro.desde}&hasta=${filtro.hasta}`);
    setTodas(dd?.salidas || []);
  }

  async function post(accion, id, datos) {
    const r = await fetch('/api/salidas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion, id, datos }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(d.error || 'No se ha podido guardar'); e.pisadas = d.pisadas; throw e; }
    return d;
  }

  // Comprobación en vivo contra su horario mientras rellena
  useEffect(() => {
    if (vista !== 'salir' || !form.fecha || !form.hora_salida || !form.duracion_min) return;
    clearTimeout(temporizador.current);
    temporizador.current = setTimeout(async () => {
      try {
        const d = await post('comprobar', null, { ...form, tipo: form.tipo || 'varias' });
        setComprobacion({ pisadas: d.pisadas || [], hora_vuelta_prevista: d.hora_vuelta_prevista });
      } catch (e) {
        setComprobacion({ error: e.message, pisadas: [] });
      }
    }, 400);
    return () => clearTimeout(temporizador.current);
  }, [form.fecha, form.hora_salida, form.duracion_min, vista]);

  // La lista de compañeros solo se pide si hace falta elegir acompañante
  useEffect(() => {
    const hace = (comprobacion?.pisadas || []).some(p => p.tipo === 'clase');
    if (!hace || companeros.length) return;
    leer('profesores').then(d => setCompaneros(d?.profesores || []));
  }, [comprobacion]);

  async function salir() {
    if (!form.tipo) return avisar('Elige el tipo de salida.');
    if (faltaAcompanante) return avisar('Indica el profesor acompañante que se queda con el grupo.');
    setEnviando(true);
    try {
      await post('crear', null, form);
      setForm(f => ({ ...f, tipo: '', observaciones: '', acompanante_id: '' }));
      await cargar('mias');
      setVista('mias');
      avisar('✅ Salida registrada. Cuando vuelvas, pulsa «He vuelto».', 'ok');
    } catch (e) {
      if (e.pisadas) setComprobacion({ pisadas: e.pisadas });
      avisar(e.message);
    } finally {
      setEnviando(false);
    }
  }

  async function volver(s) {
    try {
      await post('volver', s.id);
      await cargar('mias');
      avisar('✅ Bienvenido/a de vuelta. Queda anotada la hora de regreso.', 'ok');
    } catch (e) { avisar(e.message); }
  }

  async function anular(s) {
    if (!confirm('¿Anular esta salida? Úsalo solo si se registró por error o al final no saliste.')) return;
    try {
      await post('anular', s.id);
      await cargar('mias');
      avisar('✅ Salida anulada.', 'ok');
    } catch (e) { avisar(e.message); }
  }

  function descargarCSV(filas) {
    const cab = ['Fecha', 'Profesor/a', 'Departamento', 'Tipo', 'Hora salida', 'Duración (min)', 'Vuelta prevista', 'Vuelta real', 'Estado', 'Horas de clase', 'Profesor acompañante', 'Observaciones'];
    const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lineas = filas.map(s => [
      s.fecha, s.profesor_nombre, s.departamento, tipoDe(s.tipo).largo, fmtHora(s.hora_salida), s.duracion_min,
      fmtHora(s.hora_vuelta_prevista), fmtHora(s.hora_vuelta_real), ESTADOS[s.estado]?.label || s.estado,
      Array.isArray(s.horas_clase) ? s.horas_clase.map(h => `${h.hora} ${h.grupo || ''}`.trim()).join(', ') : '', s.acompanante_nombre, s.observaciones,
    ].map(esc).join(';'));
    const blob = new Blob(['﻿' + [cab.map(esc).join(';'), ...lineas].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `salidas-centro-${filtro.desde}-a-${filtro.hasta}.csv`;
    a.click();
  }

  if (cargando) {
    return (
      <div style={{ minHeight: '100vh', backgroundColor: FONDO, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'system-ui, sans-serif', color: '#888' }}>
        ⏳ Cargando salidas...
      </div>
    );
  }

  const abierta = mias.find(s => s.estado === 'fuera');
  const fueraDpto = delDpto.filter(s => s.estado === 'fuera');
  const fueraTodas = todas.filter(s => s.estado === 'fuera');
  const pisadas = comprobacion?.pisadas || [];
  const guardiasPisadas = pisadas.filter(p => p.tipo === 'guardia');
  const clasesPisadas = pisadas.filter(p => p.tipo === 'clase');
  const bloqueada = guardiasPisadas.length > 0;
  const faltaAcompanante = !bloqueada && clasesPisadas.length > 0 && !form.acompanante_id;

  const pestañas = [
    { id: 'salir', label: '🚪 Salgo ahora' },
    { id: 'mias',  label: '📋 Mis salidas' },
    perfil.soyJefe && { id: 'jefe', label: '👥 Mi departamento', n: fueraDpto.length },
    perfil.soyDirectivo && { id: 'direccion', label: '🏛️ Dirección', n: fueraTodas.length },
  ].filter(Boolean);

  const departamentos = [...new Set(todas.map(s => s.departamento).filter(Boolean))].sort();
  const sinTildes = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const filtradas = todas.filter(s =>
    (!filtro.departamento || s.departamento === filtro.departamento) &&
    (!filtro.tipo || s.tipo === filtro.tipo) &&
    (!filtro.texto || sinTildes(s.profesor_nombre).includes(sinTildes(filtro.texto))));

  return (
    <div style={{ minHeight: '100vh', backgroundColor: FONDO, fontFamily: 'system-ui, sans-serif' }}>

      <div style={{ backgroundColor: COLOR, color: 'white', padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={() => window.location.href = '/profesor'} style={{ background: 'none', border: 'none', color: 'white', fontSize: 22, cursor: 'pointer' }}>←</button>
        <span style={{ fontSize: 22 }}>🚪</span>
        <div>
          <div style={{ fontWeight: 800, fontSize: 17 }}>Salidas del centro</div>
          <div style={{ fontSize: 12, opacity: 0.85 }}>Salidas cortas durante la jornada</div>
        </div>
      </div>

      <div style={{ maxWidth: 760, margin: '0 auto', padding: '20px 16px 50px' }}>

        {mensaje && (
          <div style={{
            padding: '12px 16px', borderRadius: 10, marginBottom: 16, fontSize: 13.5, fontWeight: 600,
            backgroundColor: mensaje.tipo === 'ok' ? '#dcfce7' : '#fee2e2',
            color:           mensaje.tipo === 'ok' ? VERDE : ROJO,
            border: `1.5px solid ${mensaje.tipo === 'ok' ? '#86efac' : '#fca5a5'}`,
          }}>{mensaje.texto}</div>
        )}

        {/* Salida abierta: siempre arriba, con «He vuelto» */}
        {abierta && (vista === 'salir' || vista === 'mias') && (
          <div style={{ ...tarjeta, border: '2px solid #f59e0b', backgroundColor: '#fffbeb', marginBottom: 18 }}>
            <div style={{ fontWeight: 800, color: '#78350f', fontSize: 16, marginBottom: 4 }}>🚪 Estás fuera del centro</div>
            <div style={{ fontSize: 14, color: '#78350f' }}>
              {tipoDe(abierta.tipo).emoji} {tipoDe(abierta.tipo).label} · salida {fmtFecha(abierta.fecha)} a las <strong>{fmtHora(abierta.hora_salida)}</strong> · vuelta prevista <strong>{fmtHora(abierta.hora_vuelta_prevista)}</strong>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
              <button onClick={() => volver(abierta)} style={{ ...boton, backgroundColor: VERDE, padding: '13px 26px', fontSize: 16 }}>✅ He vuelto</button>
              <button onClick={() => anular(abierta)} style={botonSec}>↩️ Anular (no salí)</button>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, marginBottom: 18, flexWrap: 'wrap' }}>
          {pestañas.map(t => (
            <button key={t.id} onClick={() => setVista(t.id)} style={{
              flex: '1 1 140px', padding: '11px', borderRadius: 10, cursor: 'pointer', fontSize: 14, fontWeight: 700,
              border: vista === t.id ? 'none' : '1.5px solid #ddd',
              backgroundColor: vista === t.id ? COLOR : 'white',
              color: vista === t.id ? 'white' : '#666', fontFamily: 'inherit',
            }}>
              {t.label}
              {t.n > 0 && (
                <span style={{ marginLeft: 7, backgroundColor: AMBAR, color: 'white', borderRadius: 20, padding: '1px 8px', fontSize: 12 }}>{t.n} fuera</span>
              )}
            </button>
          ))}
        </div>

        {/* ── SALGO AHORA ── */}
        {vista === 'salir' && !abierta && (
          <div style={tarjeta}>
            <div style={nota('#f0f9ff', '#7dd3fc', '#075985')}>
              Para salidas cortas durante la jornada: compras para el taller, ir al repuesto, visitas a empresa… Si es en hora de clase, se queda con el grupo un profesor acompañante.
              {' '}Lo ven tu jefe de departamento y el equipo directivo. Al volver, pulsa <strong>«He vuelto»</strong>.
            </div>

            <Etiqueta>Tipo de salida *</Etiqueta>
            <div style={{ display: 'grid', gap: 8, marginBottom: 16 }}>
              {TIPOS.map(t => (
                <button key={t.valor} onClick={() => set('tipo', t.valor)} style={{
                  textAlign: 'left', padding: '13px 14px', borderRadius: 10, cursor: 'pointer', fontSize: 14.5, fontFamily: 'inherit',
                  border: form.tipo === t.valor ? `2px solid ${COLOR}` : '1.5px solid #d1d5db',
                  backgroundColor: form.tipo === t.valor ? '#e0f2fe' : 'white',
                  color: '#1f2937', fontWeight: form.tipo === t.valor ? 700 : 500,
                }}>
                  <span style={{ fontSize: 18, marginRight: 8 }}>{t.emoji}</span>{t.largo}
                </button>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginBottom: 14 }}>
              <div>
                <Etiqueta>Fecha *</Etiqueta>
                <input type="date" style={input} value={form.fecha} min={hoyMadrid()} onChange={e => set('fecha', e.target.value)} />
              </div>
              <div>
                <Etiqueta>Hora de salida *</Etiqueta>
                <input type="time" style={input} value={form.hora_salida} onChange={e => set('hora_salida', e.target.value)} />
              </div>
              <div>
                <Etiqueta>Duración aproximada *</Etiqueta>
                <select style={input} value={form.duracion_min} onChange={e => set('duracion_min', Number(e.target.value))}>
                  {DURACIONES.map(m => <option key={m} value={m}>{fmtDur(m)}</option>)}
                </select>
              </div>
            </div>

            {comprobacion?.hora_vuelta_prevista && !bloqueada && (
              <div style={{ fontSize: 13.5, color: '#075985', marginBottom: 14 }}>
                🕐 Vuelta prevista: <strong>{fmtHora(comprobacion.hora_vuelta_prevista)}</strong>
                {clasesPisadas.length === 0 && ' · ✓ no coincide con ninguna clase ni guardia'}
              </div>
            )}

            {!bloqueada && clasesPisadas.length > 0 && (
              <div style={{ ...nota('#fffbeb', '#fcd34d', '#78350f'), marginBottom: 14 }}>
                <div style={{ fontWeight: 800, marginBottom: 6 }}>👥 Coincide con tu horario de clase:</div>
                <ul style={{ margin: '0 0 10px 18px', padding: 0 }}>
                  {clasesPisadas.map((p, i) => (
                    <li key={i}>{p.hora} · clase{p.grupo ? ` con ${p.grupo}` : ''}{p.aula ? ` (${p.aula})` : ''}</li>
                  ))}
                </ul>
                Puedes salir si se queda con el grupo un <strong>profesor acompañante</strong>. Indica quién:
                <select style={{ ...input, marginTop: 8 }} value={form.acompanante_id} onChange={e => set('acompanante_id', e.target.value)}>
                  <option value="">— Elige al profesor acompañante —</option>
                  {companeros.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                </select>
                <div style={{ fontSize: 12.5, marginTop: 6 }}>Si no se queda nadie con el grupo, no es una salida corta: regístrala en <a href={`/ausencias?fecha=${form.fecha}`} style={{ color: '#78350f', fontWeight: 700 }}>Ausencias</a> para que se cubra.</div>
              </div>
            )}

            {bloqueada && (
              <div style={{ ...nota('#fef2f2', '#fca5a5', ROJO), marginBottom: 14 }}>
                <div style={{ fontWeight: 800, marginBottom: 6 }}>⛔ Esta salida coincide con una guardia:</div>
                <ul style={{ margin: '0 0 10px 18px', padding: 0 }}>
                  {guardiasPisadas.map((p, i) => <li key={i}>{p.hora} · guardia</li>)}
                </ul>
                Eso no es una salida corta, es una <strong>ausencia</strong>: regístrala en Ausencias marcando esa hora, para que conste que falta un profesor de guardia.
                <div style={{ marginTop: 10 }}>
                  <a href={`/ausencias?fecha=${form.fecha}`} style={{ ...boton, backgroundColor: '#b91c1c', textDecoration: 'none', display: 'inline-block' }}>Ir a Ausencias →</a>
                </div>
              </div>
            )}

            <Etiqueta>Observaciones</Etiqueta>
            <textarea style={{ ...input, minHeight: 80, resize: 'vertical' }} maxLength={2000}
              placeholder="Dónde vas, qué vas a comprar, empresa que visitas…"
              value={form.observaciones} onChange={e => set('observaciones', e.target.value)} />

            <button onClick={salir} disabled={enviando || bloqueada || faltaAcompanante || !form.tipo} style={{
              ...boton, width: '100%', marginTop: 16, padding: '14px', fontSize: 16,
              opacity: (enviando || bloqueada || faltaAcompanante || !form.tipo) ? 0.5 : 1,
              cursor: (enviando || bloqueada || faltaAcompanante || !form.tipo) ? 'not-allowed' : 'pointer',
            }}>
              {enviando ? '⏳ Registrando...' : '🚪 Registrar la salida'}
            </button>
          </div>
        )}

        {/* ── MIS SALIDAS ── */}
        {vista === 'mias' && (
          mias.length === 0 ? (
            <div style={{ ...tarjeta, textAlign: 'center', padding: 36 }}>
              <div style={{ fontSize: 42, marginBottom: 10 }}>🚪</div>
              <div style={{ fontWeight: 700, color: '#555', marginBottom: 18 }}>No has registrado ninguna salida este curso</div>
              <button onClick={() => setVista('salir')} style={{ ...boton, padding: '11px 24px' }}>🚪 Registrar una salida</button>
            </div>
          ) : mias.map(s => <Fila key={s.id} s={s} />)
        )}

        {/* ── MI DEPARTAMENTO (jefes) ── */}
        {vista === 'jefe' && (
          <div>
            <div style={nota('#f0f9ff', '#7dd3fc', '#075985')}>
              Salidas del profesorado de <strong>{perfil.departamento}</strong>. Solo consulta: no hay que aprobar nada.
            </div>
            {fueraDpto.length > 0 && <Titulo>🚪 Fuera ahora ({fueraDpto.length})</Titulo>}
            {fueraDpto.map(s => <Fila key={s.id} s={s} conNombre />)}
            <Titulo>📋 Todas</Titulo>
            {delDpto.filter(s => s.estado !== 'fuera').length === 0
              ? <div style={{ ...tarjeta, color: '#888', textAlign: 'center' }}>Sin salidas registradas</div>
              : delDpto.filter(s => s.estado !== 'fuera').map(s => <Fila key={s.id} s={s} conNombre />)}
          </div>
        )}

        {/* ── DIRECCIÓN ── */}
        {vista === 'direccion' && (
          <div>
            {fueraTodas.length > 0 && (
              <>
                <Titulo>🚪 Fuera del centro ahora ({fueraTodas.length})</Titulo>
                {fueraTodas.map(s => <Fila key={s.id} s={s} conNombre />)}
              </>
            )}

            <div style={{ ...tarjeta, marginTop: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                <div><Etiqueta>Desde</Etiqueta><input type="date" style={input} value={filtro.desde} onChange={e => setFiltro(f => ({ ...f, desde: e.target.value }))} /></div>
                <div><Etiqueta>Hasta</Etiqueta><input type="date" style={input} value={filtro.hasta} onChange={e => setFiltro(f => ({ ...f, hasta: e.target.value }))} /></div>
                <div>
                  <Etiqueta>Departamento</Etiqueta>
                  <select style={input} value={filtro.departamento} onChange={e => setFiltro(f => ({ ...f, departamento: e.target.value }))}>
                    <option value="">Todos</option>
                    {departamentos.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <Etiqueta>Tipo</Etiqueta>
                  <select style={input} value={filtro.tipo} onChange={e => setFiltro(f => ({ ...f, tipo: e.target.value }))}>
                    <option value="">Todos</option>
                    {TIPOS.map(t => <option key={t.valor} value={t.valor}>{t.label}</option>)}
                  </select>
                </div>
              </div>
              <input style={{ ...input, marginTop: 10 }} placeholder="🔍 Buscar profesor/a" value={filtro.texto}
                onChange={e => setFiltro(f => ({ ...f, texto: e.target.value }))} />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                <button onClick={recargarDireccion} style={boton}>🔄 Aplicar fechas</button>
                <button onClick={() => descargarCSV(filtradas)} disabled={!filtradas.length} style={{ ...botonSec, opacity: filtradas.length ? 1 : 0.5 }}>⬇️ Descargar CSV ({filtradas.length})</button>
              </div>
            </div>

            <Titulo>📋 Registro ({filtradas.length})</Titulo>
            {filtradas.length === 0
              ? <div style={{ ...tarjeta, color: '#888', textAlign: 'center' }}>Sin salidas en esas fechas</div>
              : filtradas.map(s => <Fila key={s.id} s={s} conNombre />)}
          </div>
        )}
      </div>
    </div>
  );
}

function Fila({ s, conNombre = false }) {
  const e = ESTADOS[s.estado] || ESTADOS.vuelto;
  const t = tipoDe(s.tipo);
  const tarde = s.estado === 'vuelto' && s.hora_vuelta_real && s.hora_vuelta_prevista && s.hora_vuelta_real > s.hora_vuelta_prevista;
  return (
    <div style={{ ...tarjeta, marginBottom: 10, borderLeft: `5px solid ${e.borde}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div>
          {conNombre && (
            <div style={{ fontWeight: 800, color: '#1f2937', fontSize: 15 }}>
              {s.profesor_nombre}{s.departamento ? <span style={{ fontWeight: 500, color: '#6b7280' }}> · {s.departamento}</span> : null}
            </div>
          )}
          <div style={{ fontWeight: conNombre ? 600 : 800, color: '#1f2937', fontSize: conNombre ? 13.5 : 15 }}>{t.emoji} {t.label}</div>
          <div style={{ fontSize: 13, color: '#4b5563', marginTop: 3 }}>
            {fmtFecha(s.fecha)} · sale {fmtHora(s.hora_salida)} · {fmtDur(s.duracion_min)} · vuelta prevista {fmtHora(s.hora_vuelta_prevista)}
            {s.hora_vuelta_real && <> · <strong style={{ color: tarde ? AMBAR : VERDE }}>volvió {fmtHora(s.hora_vuelta_real)}</strong></>}
          </div>
        </div>
        <span style={{ backgroundColor: e.bg, color: e.color, border: `1px solid ${e.borde}`, borderRadius: 20, padding: '3px 10px', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' }}>
          {e.emoji} {e.label}
        </span>
      </div>
      {s.acompanante_id && (
        <div style={{ fontSize: 13, color: '#78350f', marginTop: 6 }}>
          👥 En hora de clase{Array.isArray(s.horas_clase) && s.horas_clase.length ? ` (${s.horas_clase.map(h => `${h.hora}${h.grupo ? ` ${h.grupo}` : ''}`).join(', ')})` : ''} · se queda con el grupo <strong>{s.acompanante_nombre || 'un compañero'}</strong>
        </div>
      )}
      {s.observaciones && <div style={{ fontSize: 13, color: '#374151', marginTop: 8, whiteSpace: 'pre-wrap' }}>📝 {s.observaciones}</div>}
    </div>
  );
}

const Etiqueta = ({ children }) => <div style={{ fontSize: 13, fontWeight: 700, color: '#374151', marginBottom: 6 }}>{children}</div>;
const Titulo = ({ children }) => <div style={{ fontWeight: 800, color: COLOR, fontSize: 15, margin: '18px 0 10px' }}>{children}</div>;

const tarjeta = { backgroundColor: 'white', borderRadius: 12, padding: 16, boxShadow: '0 1px 3px rgba(0,0,0,0.08)' };
const input = { width: '100%', padding: '10px 12px', borderRadius: 8, border: '1.5px solid #d1d5db', fontSize: 14.5, fontFamily: 'inherit', boxSizing: 'border-box', backgroundColor: 'white' };
const boton = { padding: '10px 18px', borderRadius: 8, border: 'none', backgroundColor: COLOR, color: 'white', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' };
const botonSec = { padding: '9px 16px', borderRadius: 8, border: '1.5px solid #d1d5db', backgroundColor: 'white', color: '#374151', fontWeight: 600, fontSize: 13.5, cursor: 'pointer', fontFamily: 'inherit' };
const nota = (bg, borde, color) => ({ backgroundColor: bg, border: `1.5px solid ${borde}`, color, borderRadius: 10, padding: '11px 14px', fontSize: 13.5, marginBottom: 16, lineHeight: 1.5 });

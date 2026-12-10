'use client';
export const dynamic = 'force-dynamic';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import QueHacer from '@/components/accidentes/QueHacer';
import Formulario from '@/components/accidentes/Formulario';
import Gestion from '@/components/accidentes/Gestion';
import { ESTADOS_ACCIDENTE } from '@/lib/accidentes';

/**
 * ACCIDENTES DE TRABAJO — petición #269 de María Luz Navas (PRL)
 *
 *   · ¿Qué hago?         → todos: infografía imprimible
 *   · Notificar          → todos: parte de accidente o incidente
 *   · Mis partes         → los que he rellenado o son míos
 *   · Gestión e informes → responsable de PRL y equipo directivo
 *
 * Mientras ACCIDENTES_ABIERTO (lib/accidentes.js) sea false solo entran
 * PRL y el equipo directivo (lo impide el middleware).
 */

const AZUL = '#1e3a5f';
const ROJO = '#b91c1c';
const fFecha = f => f ? f.split('-').reverse().join('/') : '';

function MisPartes({ recarga }) {
  const [partes, setPartes] = useState(null);
  const [error, setError] = useState('');

  const [vuelta, setVuelta] = useState(0);
  const cargar = () => setVuelta(n => n + 1);
  useEffect(() => {
    let vivo = true;
    fetch('/api/accidentes?vista=mios')
      .then(async r => {
        const j = await r.json().catch(() => ({}));
        if (!vivo) return;
        if (!r.ok) { setError(j.error || 'No se han podido cargar'); setPartes([]); return; }
        setPartes(j.partes || []);
      })
      .catch(() => { if (vivo) { setError('Sin conexión'); setPartes([]); } });
    return () => { vivo = false; };
  }, [recarga, vuelta]);

  async function anular(id) {
    if (!window.confirm('¿Anular este parte? PRL dejará de verlo como pendiente.')) return;
    const r = await fetch('/api/accidentes', { method: 'POST', headers: { 'Content-Type': 'application/json' },
                                                body: JSON.stringify({ accion: 'anular', id }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error || 'No se ha podido anular'); return; }
    cargar();
  }

  if (error) return <div role="alert" style={{ color:'#991b1b', fontWeight:700 }}>{error}</div>;
  if (!partes) return <div style={{ color:'#64748b' }}>Cargando…</div>;
  if (!partes.length) return <div style={{ color:'#64748b' }}>No has rellenado ningún parte.</div>;

  return (
    <div style={{ display:'grid', gap:8 }}>
      {partes.map(a => {
        const e = ESTADOS_ACCIDENTE[a.estado] || ESTADOS_ACCIDENTE.comunicado;
        return (
          <div key={a.id} style={{ backgroundColor:'white', border:'1px solid #e2e8f0', borderRadius:12, padding:'12px 14px', display:'grid', gap:4 }}>
            <div style={{ display:'flex', justifyContent:'space-between', gap:8, flexWrap:'wrap', alignItems:'center' }}>
              <span style={{ fontWeight:800, fontSize:15.5 }}>{a.clase === 'incidente' ? '⚠️ Incidente' : '🤕 Accidente'} · {a.nombre}</span>
              <span style={{ fontSize:12.5, fontWeight:800, padding:'3px 10px', borderRadius:999, color:e.color, backgroundColor:e.bg, border:`1px solid ${e.borde}` }}>
                {e.emoji} {e.label}
              </span>
            </div>
            <div style={{ fontSize:13.5, color:'#475569' }}>{fFecha(a.fecha)} {String(a.hora).slice(0, 5)} · {a.lugar}</div>
            {a.estado === 'comunicado' && (
              <button onClick={() => anular(a.id)}
                      style={{ justifySelf:'start', background:'none', border:'none', color:'#4b5563', fontWeight:700, cursor:'pointer', padding:0, fontSize:13.5 }}>
                Anular (lo rellené por error)
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Contenido() {
  const params = useSearchParams();
  const [vista, setVista] = useState(params.get('vista') || 'que-hacer');
  const [yo, setYo] = useState(null);
  const [error, setError] = useState('');
  const [recarga, setRecarga] = useState(0);
  const [inicial, setInicial] = useState(null);   // lo contestado en la guía, para el parte

  useEffect(() => {
    if (!sessionStorage.getItem('profesor_id')) { window.location.href = '/login'; return; }
    fetch('/api/accidentes?vista=yo').then(async r => {
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setError(j.error || 'No se ha podido cargar'); return; }
      setYo(j);
    }).catch(() => setError('Sin conexión'));
  }, []);

  function ir(v) {
    setVista(v);
    const u = new URL(window.location.href);
    u.searchParams.set('vista', v);
    window.history.replaceState(null, '', u);
  }

  const pestanas = [
    ['que-hacer', '🧭 ¿Qué hago?'],
    ['notificar', '📝 Notificar'],
    ['mios', '📂 Mis partes'],
    ...(yo?.gestiono ? [['gestion', '🗂️ Gestión e informes']] : []),
  ];
  const actual = pestanas.some(([k]) => k === vista) ? vista : 'que-hacer';

  return (
    <div className="acc-pagina" style={{ minHeight:'100vh', backgroundColor:'#f1f5f9', padding:'16px 16px 40px' }}>
      <div style={{ maxWidth:900, margin:'0 auto', display:'grid', gap:14 }}>
        <div className="acc-noimprimir" style={{ display:'grid', gap:10 }}>
          <a href="/profesor" style={{ color:AZUL, fontWeight:700, fontSize:14, textDecoration:'none' }}>← Volver</a>
          <h1 style={{ fontSize:22, color:ROJO, margin:0 }}>🚑 Accidentes de trabajo</h1>
          <div role="tablist" style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
            {pestanas.map(([k, l]) => (
              <button key={k} role="tab" aria-selected={actual === k} onClick={() => ir(k)}
                      style={{ padding:'9px 14px', borderRadius:10, fontSize:14.5, fontWeight:800, cursor:'pointer',
                               border:`1.5px solid ${actual === k ? AZUL : '#cbd5e1'}`,
                               backgroundColor: actual === k ? AZUL : 'white', color: actual === k ? 'white' : '#334155' }}>
                {l}
              </button>
            ))}
          </div>
        </div>

        {error && <div role="alert" style={{ backgroundColor:'#fef2f2', border:'1px solid #fca5a5', color:'#991b1b', borderRadius:8, padding:'10px 12px', fontWeight:600 }}>{error}</div>}

        {actual === 'que-hacer' && <QueHacer miFicha={yo?.ficha} onNotificar={ini => { setInicial(ini); ir('notificar'); window.scrollTo(0, 0); }} />}
        {actual === 'notificar' && (yo
          ? <Formulario key={JSON.stringify(inicial)} miFicha={yo.ficha} inicial={inicial} onCreado={() => setRecarga(n => n + 1)} />
          : !error && <div style={{ color:'#64748b' }}>Cargando…</div>)}
        {actual === 'mios' && <MisPartes recarga={recarga} />}
        {actual === 'gestion' && yo?.gestiono && <Gestion />}
      </div>
    </div>
  );
}

export default function AccidentesPage() {
  return (
    <Suspense fallback={null}>
      <Contenido />
    </Suspense>
  );
}

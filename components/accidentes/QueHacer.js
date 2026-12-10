'use client';
import { useState, useRef, useEffect } from 'react';
import { pasosDe, QUIENES, ESTADOS } from './pasos';

/**
 * ACCIDENTES DE TRABAJO · ¿QUÉ HAGO? — petición #269 de María Luz Navas (PRL)
 *
 * Pestaña «¿Qué hago?» del módulo: cartel INTERACTIVO. Se toca un cuadro
 * de «¿Cómo está?» y otro de «¿Quién?» y debajo se abren solo los pasos de
 * esa combinación, con botones (llamar, cómo llegar, rellenar el parte).
 * Al imprimir sale el cartel completo, sin nada marcado, para los talleres.
 *
 * Fuentes:
 *   · Preguntas frecuentes de la Consejería (marzo 2024): MUFACE para
 *     funcionarios de carrera y en prácticas; Solimat para interinos y
 *     personal laboral; comunicación en ACÉRCATE (72 h leves e incidentes,
 *     inmediato los graves).
 *   · Protocolo Solimat–JCCM alumnado en prácticas formativas (rev. sept. 2026)
 *     y su Anexo I (semáforo de gravedad).
 *
 * Los teléfonos y centros están en ./datos.js, para cambiarlos sin
 * tocar el resto de la página.
 */

const AZUL = '#1e3a5f';

import { CENTRO, TELEFONOS, SOLIMAT_CERCANO, RED_SOLIMAT, SEMAFORO, CASOS } from './datos';

function Fila({ etiqueta, children }) {
  return (
    <div style={{ display:'grid', gridTemplateColumns:'72px 1fr', gap:8, fontSize:14.5, lineHeight:1.4 }}>
      <div style={{ fontWeight:800, color:'#475569', fontSize:12.5, textTransform:'uppercase', letterSpacing:0.4, paddingTop:2 }}>{etiqueta}</div>
      <div style={{ color:'#0f172a' }}>{children}</div>
    </div>
  );
}

function Titulo({ n, children }) {
  return (
    <h2 style={{ display:'flex', alignItems:'center', gap:10, fontSize:18, color:AZUL, margin:'4px 0 0' }}>
      <span style={{ display:'grid', placeItems:'center', width:28, height:28, borderRadius:'50%',
                     backgroundColor:AZUL, color:'white', fontSize:15, flex:'none' }}>{n}</span>
      {children}
    </h2>
  );
}

/** Estilo de un cuadro que se puede tocar: el elegido resalta y los demás se apagan */
function estiloElegible(elegido, hayEleccion, color) {
  return {
    cursor:'pointer', transition:'opacity .15s, box-shadow .15s, transform .15s',
    boxShadow: elegido ? `0 0 0 4px ${color}` : 'none',
    transform: elegido ? 'scale(1.01)' : 'none',
  };
}
const claseElegible = (elegido, hayEleccion) => `acc-tarjeta acc-tocable${hayEleccion && !elegido ? ' acc-apagado' : ''}`;
const teclado = fn => ({ role:'button', tabIndex:0, onClick:fn,
  onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } } });

function Elegido({ color }) {
  return (
    <span className="acc-noimprimir" style={{ position:'absolute', top:8, right:8, backgroundColor:color, color:'white',
                                              fontSize:12, fontWeight:900, borderRadius:999, padding:'2px 8px' }}>✓ Elegido</span>
  );
}

function PanelPasos({ quien, estado, soyYo, onParte, onReiniciar, refPanel }) {
  if (!quien && !estado) return null;
  if (!quien || !estado) {
    return (
      <div ref={refPanel} className="acc-noimprimir" style={{ backgroundColor:'#eff6ff', border:'2px dashed #93c5fd', borderRadius:12,
                                                             padding:'12px 14px', fontSize:15, color:'#1e3a8a', fontWeight:700 }}>
        👉 Ahora toca {estado ? '¿quién se ha accidentado?' : '¿cómo está?'}
      </div>
    );
  }
  const pasos = pasosDe(quien, estado, onParte);
  const q = QUIENES[quien], e = ESTADOS[estado];
  return (
    <section ref={refPanel} className="acc-noimprimir"
             style={{ backgroundColor:'white', border:`3px solid ${AZUL}`, borderRadius:14, padding:14, display:'grid', gap:12,
                      scrollMarginTop:12 }}>
      <div style={{ display:'flex', gap:8, flexWrap:'wrap', alignItems:'center', justifyContent:'space-between' }}>
        <h2 style={{ fontSize:20, color:AZUL, margin:0 }}>✅ Qué hacer ahora</h2>
        <button onClick={onReiniciar} style={{ background:'none', border:'none', color:AZUL, fontWeight:800, fontSize:14, cursor:'pointer', padding:0 }}>
          ↺ Empezar de nuevo
        </button>
      </div>
      <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
        <span style={{ fontSize:13.5, padding:'4px 10px', borderRadius:999, backgroundColor:e.bg, border:`1.5px solid ${e.color}` }}>{e.icono} <strong>{e.titulo}</strong></span>
        <span style={{ fontSize:13.5, padding:'4px 10px', borderRadius:999, backgroundColor:q.bg, border:`1.5px solid ${q.color}` }}>{soyYo ? '🙋 Yo · ' : `${q.icono} `}<strong>{q.titulo}</strong></span>
      </div>
      <ol style={{ listStyle:'none', margin:0, padding:0, display:'grid', gap:10 }}>
        {pasos.map((p, i) => (
          <li key={i} style={{ display:'grid', gridTemplateColumns:'36px 1fr', gap:12, borderRadius:12, padding:'12px 14px',
                               backgroundColor: p.aviso ? '#fef2f2' : '#f8fafc', border:`1.5px solid ${p.aviso ? '#fca5a5' : '#e2e8f0'}` }}>
            <span style={{ display:'grid', placeItems:'center', width:32, height:32, borderRadius:'50%', fontWeight:900, fontSize:16,
                           backgroundColor: p.aviso ? '#b91c1c' : AZUL, color:'white' }}>{p.aviso ? '!' : i + 1}</span>
            <div style={{ display:'grid', gap:6, minWidth:0 }}>
              <div style={{ fontSize:16.5, fontWeight:900, color: p.aviso ? '#b91c1c' : '#0f172a', lineHeight:1.3 }}>{p.t}</div>
              {p.d && <div style={{ fontSize:14.5, color:'#334155', lineHeight:1.45 }}>{p.d}</div>}
              {p.acciones && <div style={{ display:'flex', gap:8, flexWrap:'wrap', marginTop:2 }}>{p.acciones}</div>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function QueHacer({ miFicha, onNotificar }) {
  const [estado, setEstado] = useState(null);   // 'grave' | 'medico' | 'leve' | 'incidente'
  const [quien, setQuien] = useState(null);     // 'muface' | 'solimat' | 'dual' | 'contrato'
  const [soyYo, setSoyYo] = useState(false);
  const refPanel = useRef(null);
  const miRegimen = miFicha?.regimen;

  // Al completar las dos elecciones, baja hasta los pasos
  useEffect(() => {
    if (estado && quien && refPanel.current) refPanel.current.scrollIntoView({ behavior:'smooth', block:'start' });
  }, [estado, quien, soyYo]);

  const elegirEstado = id => setEstado(e => e === id ? null : id);
  const elegirQuien = (id, yo = false) => {
    if (quien === id && soyYo === yo) { setQuien(null); setSoyYo(false); return; }
    setQuien(id); setSoyYo(yo);
  };
  const reiniciar = () => { setEstado(null); setQuien(null); setSoyYo(false); window.scrollTo({ top:0, behavior:'smooth' }); };
  const abrirParte = () => onNotificar && onNotificar({
    clase: estado === 'incidente' ? 'incidente' : 'accidente',
    grave: estado === 'grave',
    quien: soyYo ? 'yo' : 'otro',
    regimen: quien,
  });

  const panel = <PanelPasos quien={quien} estado={estado} soyYo={soyYo} onParte={abrirParte} onReiniciar={reiniciar} refPanel={refPanel} />;

  return (
    <div className="acc-pagina">
      <style>{`
        .acc-rejilla3 { display:grid; gap:10px; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); }
        .acc-rejilla2 { display:grid; gap:12px; grid-template-columns:repeat(auto-fit, minmax(300px, 1fr)); }
        .acc-tocable { position:relative; }
        .acc-tocable:hover { filter: brightness(0.98); }
        .acc-tocable:focus-visible { outline: 3px solid #1e3a5f; outline-offset: 2px; }
        .acc-apagado { opacity: 0.4; }
        @media print {
          .acc-apagado { opacity: 1 !important; }
          .acc-tocable { box-shadow:none !important; transform:none !important; }
          @page { size: A4; margin: 10mm; }
          .acc-noimprimir { display:none !important; }
          .acc-pagina { background:white !important; padding:0 !important; min-height:0 !important; }
          .acc-rejilla3 { grid-template-columns:repeat(3, 1fr); }
          .acc-rejilla2 { grid-template-columns:repeat(2, 1fr); }
          .acc-tarjeta { break-inside: avoid; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      <div style={{ display:'grid', gap:16 }}>
        <div className="acc-noimprimir" style={{ display:'flex', justifyContent:'space-between', gap:8, flexWrap:'wrap', alignItems:'center' }}>
          <span style={{ fontSize:14.5, fontWeight:700, color:'#1e3a8a', backgroundColor:'#eff6ff', border:'1px solid #bfdbfe',
                         borderRadius:999, padding:'6px 12px' }}>
            👆 Toca cómo está y quién es: te decimos qué hacer
          </span>
          <button onClick={() => window.print()}
                  style={{ backgroundColor:'white', border:`1px solid ${AZUL}`, color:AZUL, fontWeight:700, fontSize:14,
                           padding:'8px 14px', borderRadius:8, cursor:'pointer' }}>
            🖨️ Imprimir cartel
          </button>
        </div>

        <header>
          <div style={{ fontSize:13, fontWeight:800, color:'#64748b', textTransform:'uppercase', letterSpacing:0.6 }}>
            {CENTRO.nombre} · Prevención de riesgos laborales
          </div>
          <h1 style={{ fontSize:26, color:AZUL, margin:'4px 0 2px', lineHeight:1.15 }}>Accidente de trabajo: ¿qué hago?</h1>
          <p style={{ color:'#475569', margin:0, fontSize:15 }}>
            Primero mira cómo está la persona. Después, quién es: de eso depende adónde va.
          </p>
        </header>

        <a href="tel:112" style={{ textDecoration:'none', display:'flex', alignItems:'center', gap:14, backgroundColor:'#b91c1c',
                                   color:'white', borderRadius:12, padding:'12px 16px' }}>
          <span style={{ fontSize:34, fontWeight:900, letterSpacing:1 }}>112</span>
          <span style={{ fontSize:15, lineHeight:1.35 }}>
            <strong>Urgencia vital:</strong> llama sin esperar y sin volante. Se puede ir a las urgencias
            del SESCAM (Hospital de Valdepeñas, en la misma avenida que el instituto).
          </span>
        </a>

        <Titulo n={1}>¿Cómo está?</Titulo>
        <div className="acc-rejilla3">
          {SEMAFORO.map(s => (
            <div key={s.titulo} className={claseElegible(estado === s.id, !!estado)} {...teclado(() => elegirEstado(s.id))}
                 aria-pressed={estado === s.id}
                 style={{ backgroundColor:s.bg, border:`2px solid ${s.borde}`, borderTop:`8px solid ${s.color}`, borderRadius:12, padding:14,
                          ...estiloElegible(estado === s.id, !!estado, s.color) }}>
              {estado === s.id && <Elegido color={s.color} />}
              <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                <span style={{ fontSize:26 }} aria-hidden="true">{s.icono}</span>
                <div>
                  <div style={{ fontSize:18, fontWeight:900, color:s.color }}>{s.titulo}</div>
                  <div style={{ fontSize:13, color:'#475569' }}>{s.sub}</div>
                </div>
              </div>
              <ul style={{ margin:'10px 0 0', paddingLeft:18, fontSize:14.5, lineHeight:1.45, color:'#0f172a' }}>
                {s.pasos.map(p => <li key={p}>{p}</li>)}
              </ul>
            </div>
          ))}
        </div>

        <Titulo n={2}>¿Quién se ha accidentado?</Titulo>
        {miRegimen && (
          <button className="acc-noimprimir" onClick={() => elegirQuien(miRegimen, true)} aria-pressed={soyYo}
                  style={{ justifySelf:'start', display:'flex', alignItems:'center', gap:8, padding:'8px 14px', borderRadius:999, cursor:'pointer',
                           fontSize:14.5, fontWeight:800, color:AZUL, backgroundColor: soyYo ? '#eff6ff' : 'white',
                           border:`2px solid ${soyYo ? AZUL : '#cbd5e1'}` }}>
            🙋 Soy yo <span style={{ fontWeight:600, color:'#64748b' }}>· según tu ficha, {miRegimen === 'muface' ? 'MUFACE' : 'Solimat'}</span>
          </button>
        )}
        <div className="acc-rejilla2">
          {CASOS.map(c => (
            <div key={c.id} className={claseElegible(quien === c.id, !!quien)} {...teclado(() => elegirQuien(c.id))}
                 aria-pressed={quien === c.id}
                 style={{ backgroundColor:'white', border:`2px solid ${c.borde}`, borderRadius:12, overflow:'hidden',
                          ...estiloElegible(quien === c.id, !!quien, c.color) }}>
              {quien === c.id && <Elegido color={c.color} />}
              <div style={{ backgroundColor:c.bg, borderBottom:`2px solid ${c.borde}`, padding:'10px 14px',
                            display:'flex', alignItems:'center', gap:10 }}>
                <span style={{ fontSize:28 }} aria-hidden="true">{c.icono}</span>
                <div style={{ minWidth:0 }}>
                  <div style={{ fontSize:16, fontWeight:800, color:'#0f172a', lineHeight:1.25 }}>{c.quien}</div>
                  <div style={{ display:'inline-block', marginTop:4, fontSize:12.5, fontWeight:800, color:'white',
                                backgroundColor:c.color, borderRadius:999, padding:'2px 10px' }}>{c.regimen}</div>
                </div>
              </div>
              <div style={{ padding:14, display:'grid', gap:8 }}>
                <Fila etiqueta="Va">
                  {c.donde}{c.nunca && <> <strong style={{ color:'#b91c1c' }}>{c.nunca}</strong></>}
                </Fila>
                <Fila etiqueta="Lleva">{c.lleva}</Fila>
                <Fila etiqueta="Avisa">{c.avisa}</Fila>
              </div>
            </div>
          ))}
        </div>

        {panel}

        <div className={claseElegible(estado === 'incidente', !!estado)} {...teclado(() => elegirEstado('incidente'))}
             aria-pressed={estado === 'incidente'}
             style={{ backgroundColor:'#fffbeb', border:'1px solid #fcd34d', borderRadius:12,
                      padding:'12px 14px', fontSize:14.5, lineHeight:1.45, color:'#78350f',
                      ...estiloElegible(estado === 'incidente', !!estado, '#b45309') }}>
          {estado === 'incidente' && <Elegido color="#b45309" />}
          <strong>⚠️ Avísalo pronto, aunque no haya lesión.</strong> Los incidentes (un susto sin daño) también se comunican
          a PRL. Los leves, en 72 horas; los graves, muy graves o con más de 4 afectados, de inmediato.
        </div>

        <Titulo n={3}>Teléfonos y centros</Titulo>
        <div className="acc-rejilla2">
          <div className="acc-tarjeta" style={{ backgroundColor:'white', border:'1px solid #e2e8f0', borderRadius:12, padding:14, display:'grid', gap:10 }}>
            {TELEFONOS.map(t => (
              <a key={t.num} href={`tel:${t.tel}`} style={{ textDecoration:'none', display:'grid', gridTemplateColumns:'150px 1fr', gap:8, alignItems:'baseline' }}>
                <span style={{ fontSize:17, fontWeight:900, color:AZUL, whiteSpace:'nowrap' }}>{t.num}</span>
                <span style={{ fontSize:14, color:'#0f172a', lineHeight:1.35 }}>
                  <strong>{t.txt}</strong><br /><span style={{ color:'#64748b' }}>{t.nota}</span>
                </span>
              </a>
            ))}
          </div>
          <div className="acc-tarjeta" style={{ backgroundColor:'white', border:'1px solid #e2e8f0', borderRadius:12, padding:14, fontSize:14.5, lineHeight:1.45 }}>
            <div style={{ fontSize:12.5, fontWeight:800, color:'#64748b', textTransform:'uppercase', letterSpacing:0.4 }}>
              Solimat en Valdepeñas
            </div>
            <div style={{ fontSize:16, fontWeight:800, color:'#0f172a', marginTop:4 }}>{SOLIMAT_CERCANO.nombre}</div>
            <div>{SOLIMAT_CERCANO.direccion}</div>
            <div>Tel. {SOLIMAT_CERCANO.tel}</div>
            <div style={{ color:'#64748b' }}>{SOLIMAT_CERCANO.horario}</div>
            <p style={{ margin:'10px 0 0', color:'#475569' }}>
              Fuera de ese horario, o si estás en otra localidad, llama al <strong>900 111 072</strong> y te dicen
              cuál es el más cercano. También valen los centros de FREMAP por convenio con Solimat.
            </p>
            <a className="acc-noimprimir" href={RED_SOLIMAT} target="_blank" rel="noopener noreferrer"
               style={{ display:'inline-block', marginTop:8, color:AZUL, fontWeight:700 }}>
              Ver la red de centros de Solimat →
            </a>
          </div>
        </div>

        <p style={{ color:'#94a3b8', fontSize:12.5, margin:0 }}>
          Según las preguntas frecuentes de la Consejería de Educación (marzo 2024) y el protocolo Solimat–JCCM
          de alumnado en prácticas formativas (rev. septiembre 2026).
        </p>
      </div>
    </div>
  );
}

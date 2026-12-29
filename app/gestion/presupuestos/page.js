'use client';
export const dynamic = 'force-dynamic';

import { useState, useEffect } from 'react';
import CargaPresupuestos from '@/components/CargaPresupuestos';
import { PRESUPUESTOS_ABIERTO, queda, euros, textoDatos, etapaDe, porAnios, r2 } from '@/lib/presupuestos';

/**
 * GESTIÓN → PRESUPUESTOS Y ERASMUS (equipo directivo)
 *
 *   · Dos bloques: Presupuestos (tarjetas, con filtro FP / Secundaria) y
 *     Gastos Erasmus (listado por años). Cada línea abre lo que ve su
 *     responsable.
 *   · Subir el archivo del Cuadro de Mandos: solo secretaría y dirección.
 *   · Quiénes lo prueban y quiénes son los coordinadores de Erasmus.
 *
 * Los permisos los comprueba /api/presupuestos en el servidor.
 */

const COLOR = '#115e59';
const AZUL = '#1e40af';
const ROJO = '#991b1b';
const VERDE = '#166534';
const caja = { backgroundColor: 'white', borderRadius: 14, padding: 18, boxShadow: '0 1px 4px rgba(0,0,0,0.08)', marginBottom: 16 };
const titulo = { margin: '0 0 4px', fontSize: 17, fontWeight: 800, color: COLOR };
const sub = { fontSize: 13, color: '#64748b', margin: '0 0 8px' };
const RECUERDO = 'gestion_presupuestos_vista';   // para volver donde se estaba

const suma = lista => lista.reduce((t, f) => ({
  presupuesto: r2(t.presupuesto + Number(f.presupuesto || 0)),
  ingresado: r2(t.ingresado + Number(f.ingresado)),
  gastado: r2(t.gastado + Number(f.gastado)),
}), { presupuesto: 0, ingresado: 0, gastado: 0 });

/** Parte gastada de lo que hay (presupuesto + ingresos), en % */
function gastadoPct(f) {
  const hay = Number(f.presupuesto || 0) + Number(f.ingresado);
  return hay > 0 ? Number(f.gastado) / hay * 100 : Number(f.gastado) > 0 ? 100 : 0;
}

function Barra({ f, color, fondo = '#e2e8f0' }) {
  const pct = gastadoPct(f);
  return (
    <div role="img" aria-label={`Gastado el ${pct.toFixed(0)} por ciento`} style={{ height: 8, backgroundColor: fondo, borderRadius: 4, overflow: 'hidden' }}>
      <div style={{ height: '100%', width: `${Math.min(100, Math.max(0, pct))}%`, backgroundColor: color, borderRadius: 4 }} />
    </div>
  );
}

/** Botón grande de arriba: elige Presupuestos o Erasmus */
function Bloque({ activo, onClick, color, emoji, nombre, cifra, etiqueta, detalle, f }) {
  return (
    <button aria-pressed={activo} onClick={onClick} style={{
      flex: '1 1 280px', textAlign: 'left', padding: 18, borderRadius: 16, cursor: 'pointer', fontFamily: 'inherit',
      border: `2px solid ${color}`, backgroundColor: activo ? color : 'white', color: activo ? 'white' : '#1f2937',
    }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 18, fontWeight: 800, color: activo ? 'white' : color }}><span style={{ fontSize: 26 }}>{emoji}</span>{nombre}</span>
      <span style={{ display: 'block', fontSize: 30, fontWeight: 800, margin: '10px 0 0', whiteSpace: 'nowrap' }}>{cifra}</span>
      <span style={{ display: 'block', fontSize: 13, marginBottom: 10, color: activo ? 'white' : '#64748b' }}>{etiqueta}</span>
      <Barra f={f} color={activo ? 'white' : color} fondo={activo ? 'rgba(255,255,255,0.3)' : undefined} />
      <span style={{ display: 'block', fontSize: 12.5, marginTop: 8, color: activo ? 'white' : '#64748b' }}>{detalle}</span>
    </button>
  );
}

function Tarjeta({ f }) {
  const q = queda(f), pct = gastadoPct(f);
  const [color, fondo] = q < 0 ? ['#b91c1c', '#fef2f2'] : pct >= 80 ? ['#b45309', '#fffbeb'] : ['#0f766e', '#f0fdf4'];
  const dentro = (
    <>
      <div style={{ fontWeight: 800, fontSize: 15, overflowWrap: 'anywhere' }}>{f.nombre}</div>
      <div style={{ fontSize: 12.5, color: f.departamento ? '#64748b' : '#92400e', fontWeight: f.departamento ? 400 : 700, minHeight: 18 }}>
        {!f.departamento ? '⚠️ Sin asignar: no lo ve ningún jefe' : f.departamento !== f.nombre ? `Lo ve ${f.departamento}` : ''}
      </div>
      <div style={{ backgroundColor: fondo, borderRadius: 10, padding: '8px 12px', margin: '8px 0 12px' }}>
        <div style={{ fontSize: 12, color: '#475569' }}>{q < 0 ? 'Se ha pasado' : 'Queda'}</div>
        <div style={{ fontSize: 24, fontWeight: 800, color: q < 0 ? ROJO : pct >= 80 ? '#92400e' : VERDE, whiteSpace: 'nowrap' }}>{euros(q)}</div>
      </div>
      <Barra f={f} color={color} />
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12.5, color: '#475569', marginTop: 8 }}>
        <span>Gastado <strong>{euros(f.gastado)}</strong></span><strong style={{ color }}>{pct.toFixed(0)} %</strong>
      </div>
      <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>de {euros(f.presupuesto)}{Number(f.ingresado) ? ` + ${euros(f.ingresado)} ingresados` : ''}</div>
    </>
  );
  const estilo = { display: 'block', backgroundColor: 'white', borderRadius: 14, padding: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.08)', borderTop: `4px solid ${color}`, color: 'inherit', textDecoration: 'none' };
  return f.departamento
    ? <a href={`/presupuestos?departamento=${encodeURIComponent(f.departamento)}&anio=${f.anio}`} style={estilo}>{dentro}</a>
    : <div style={estilo}>{dentro}</div>;
}

const ETAPAS = [['fp', '🛠️ Formación Profesional'], ['secundaria', '📚 Secundaria y Bachillerato'], ['', '⚠️ Sin asignar']];

function Presupuestos({ dptos, anios, anio, setAnio, filtro, setFiltro }) {
  const de = e => dptos.filter(f => etapaDe(f.departamento) === e);
  const vistos = filtro === 'todos' ? dptos : de(filtro);
  const t = suma(vistos);
  if (!dptos.length) return <div style={caja}><p style={{ ...sub, margin: 0 }}>Todavía no se ha subido ningún departamento.</p></div>;
  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 }}>
        {[['todos', 'Todos', dptos.length], ['fp', '🛠️ FP', de('fp').length], ['secundaria', '📚 Secundaria', de('secundaria').length]].map(([id, texto, n]) => (
          <button key={id} aria-pressed={filtro === id} onClick={() => setFiltro(id)} style={{ padding: '10px 18px', borderRadius: 22, border: `1.5px solid ${COLOR}`, backgroundColor: filtro === id ? COLOR : 'white', color: filtro === id ? 'white' : COLOR, fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>{texto} ({n})</button>
        ))}
        {anios.length > 1 && (
          <select aria-label="Año" value={anio} onChange={e => setAnio(Number(e.target.value))} style={{ marginLeft: 'auto', padding: '9px 12px', borderRadius: 8, border: '1.5px solid #cbd5e1', fontSize: 14, backgroundColor: 'white' }}>{anios.map(x => <option key={x}>{x}</option>)}</select>
        )}
      </div>
      <div style={{ ...caja, padding: '14px 18px', display: 'flex', flexWrap: 'wrap', gap: '10px 28px' }}>
        {[['Presupuesto', t.presupuesto], ['Ingresado', t.ingresado], ['Gastado', t.gastado], ['Queda', queda(t)]].map(([n, v]) => (
          <div key={n}><div style={{ fontSize: 12.5, color: '#64748b' }}>{n}</div><div style={{ fontSize: 18, fontWeight: 800, whiteSpace: 'nowrap', color: n !== 'Queda' ? '#1f2937' : v < 0 ? ROJO : VERDE }}>{euros(v)}</div></div>
        ))}
      </div>
      {ETAPAS.filter(([e]) => (filtro === 'todos' || filtro === e) && de(e).length > 0).map(([e, nombre]) => (
        <section key={e} style={{ marginBottom: 22 }}>
          <h2 style={{ ...titulo, margin: '0 4px 10px' }}>{nombre}</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 14 }}>
            {de(e).map(f => <Tarjeta key={f.clave} f={f} />)}
          </div>
        </section>
      ))}
    </>
  );
}

function Erasmus({ proyectos }) {
  if (!proyectos.length) return <div style={caja}><p style={{ ...sub, margin: 0 }}>Todavía no se ha subido ningún proyecto.</p></div>;
  return porAnios(proyectos).map(g => {
    const t = suma(g.lista);
    return (
      <section key={g.anio} style={{ ...caja, padding: 0, overflow: 'hidden' }}>
        <div style={{ backgroundColor: '#eff6ff', padding: '12px 18px', display: 'flex', flexWrap: 'wrap', gap: '4px 16px', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: AZUL }}>{g.titulo}</h2>
          <span style={{ fontSize: 13, color: '#334155' }}>{g.lista.length} {g.lista.length === 1 ? 'proyecto' : 'proyectos'} · Gastado {euros(t.gastado)} · Disponible <strong style={{ whiteSpace: 'nowrap', color: queda(t) < 0 ? ROJO : VERDE }}>{euros(queda(t))}</strong></span>
        </div>
        {g.lista.map(f => {
          const q = queda(f);
          return (
            <a key={f.id} href={`/presupuestos?vista=erasmus&proyecto=${encodeURIComponent(f.id)}`} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 18px', padding: '12px 18px', borderTop: '1px solid #e2e8f0', color: 'inherit', textDecoration: 'none' }}>
              <span style={{ flex: '1 1 260px', minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 14.5, fontWeight: 700, overflowWrap: 'anywhere' }}>{f.nombre}</span>
                <span style={{ display: 'block', fontSize: 12.5, color: '#64748b', overflowWrap: 'anywhere' }}>Grupo {f.id}{f.nota ? ` · ${f.nota}` : ''}</span>
              </span>
              <span style={{ flex: '1 1 200px' }}>
                <Barra f={f} color={q < 0 ? '#b91c1c' : AZUL} />
                <span style={{ display: 'block', fontSize: 12.5, color: '#475569', marginTop: 5 }}>Gastado <strong>{euros(f.gastado)}</strong> de {euros(f.ingresado)}</span>
              </span>
              <span style={{ flex: '0 0 125px', marginLeft: 'auto', textAlign: 'right' }}>
                <span style={{ display: 'block', fontSize: 12, color: '#64748b' }}>Disponible</span>
                <span style={{ fontWeight: 800, fontSize: 16, whiteSpace: 'nowrap', color: q < 0 ? ROJO : VERDE }}>{euros(q)}</span>
              </span>
            </a>
          );
        })}
      </section>
    );
  });
}

export default function GestionPresupuestos() {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [anioElegido, setAnioElegido] = useState(null);
  const [vista, setVista] = useState('presupuestos');
  const [filtro, setFiltro] = useState('todos');
  const [subiendo, setSubiendo] = useState(false);

  async function cargar() {
    try {
      const r = await fetch('/api/presupuestos?accion=resumen');
      const d = await r.json().catch(() => ({}));
      if (r.status === 401) { window.location.href = '/login'; return; }
      if (!r.ok) throw new Error(d.error || 'No se han podido leer los presupuestos');
      setDatos(d); setError('');
    } catch (e) { setError(e.message); }
  }
  useEffect(() => {
    cargar();
    try {
      const g = JSON.parse(sessionStorage.getItem(RECUERDO) || '{}');
      if (g.vista === 'erasmus') setVista('erasmus');
      if (['fp', 'secundaria'].includes(g.filtro)) setFiltro(g.filtro);
    } catch { /* se empieza por Presupuestos */ }
  }, []);
  function ir(v, f) {
    setVista(v); setFiltro(f);
    try { sessionStorage.setItem(RECUERDO, JSON.stringify({ vista: v, filtro: f })); } catch { /* no pasa nada */ }
  }

  const anios = [...new Set((datos?.departamentos || []).map(f => f.anio))];
  const anio = anios.includes(anioElegido) ? anioElegido : anios[0];
  const dptos = (datos?.departamentos || []).filter(f => f.anio === anio);
  const proyectos = datos?.proyectos || [];
  const vacio = datos && !datos.departamentos.length && !proyectos.length;
  const tD = suma(dptos), tE = suma(proyectos);
  const fechas = textoDatos(vista === 'erasmus' ? proyectos[0] : dptos[0]);

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f0fdfa', fontFamily: 'system-ui, sans-serif', color: '#1f2937' }}>
      <div style={{ backgroundColor: COLOR, color: 'white', padding: '16px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 800 }}>💶 Presupuestos y Erasmus</div>
          <div style={{ fontSize: 12.5, opacity: 0.85 }}>Datos de GECE, solo de consulta</div>
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          {!PRESUPUESTOS_ABIERTO && <span style={{ fontSize: 11.5, fontWeight: 800, backgroundColor: '#fde68a', color: '#78350f', padding: '3px 10px', borderRadius: 20 }}>🔒 En pruebas · acceso limitado</span>}
          <a href="/gestion" style={{ color: 'white', textDecoration: 'none', fontSize: 14 }}>← Gestión</a>
        </div>
      </div>

      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '16px 12px 60px' }}>
        {error && <div style={{ ...caja, color: ROJO, fontWeight: 600, border: '1.5px solid #fca5a5' }}>⚠️ {error}</div>}
        {!error && !datos && <div style={{ textAlign: 'center', color: '#64748b', padding: 40 }}>⏳ Cargando…</div>}

        {datos && (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginBottom: 14 }}>
              <Bloque activo={vista === 'presupuestos'} onClick={() => ir('presupuestos', filtro)} color={COLOR} emoji="💶" nombre={`Presupuestos${anio ? ` ${anio}` : ''}`}
                cifra={euros(queda(tD))} etiqueta="queda entre todos los departamentos" f={tD} detalle={`Gastado ${euros(tD.gastado)} · ${gastadoPct(tD).toFixed(0)} %`} />
              <Bloque activo={vista === 'erasmus'} onClick={() => ir('erasmus', filtro)} color={AZUL} emoji="🇪🇺" nombre="Gastos Erasmus"
                cifra={euros(tE.gastado)} etiqueta={`gastado en ${proyectos.length} ${proyectos.length === 1 ? 'proyecto' : 'proyectos'}`} f={tE} detalle={`Ingresado ${euros(tE.ingresado)} · Disponible ${euros(queda(tE))}`} />
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <span style={{ fontSize: 13, color: '#475569', flex: '1 1 260px' }}>{fechas ? `${fechas}. Pulsa en uno para verlo como su responsable.` : ''}</span>
              {datos.puedeSubir && !vacio && (
                <button aria-expanded={subiendo} onClick={() => setSubiendo(!subiendo)} style={{ padding: '9px 16px', borderRadius: 10, border: `1.5px solid ${COLOR}`, backgroundColor: 'white', color: COLOR, fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>{subiendo ? '✕ Cerrar' : '📂 Subir archivo nuevo'}</button>
              )}
            </div>
            {datos.puedeSubir && (subiendo || vacio) && (
              <div style={caja}>
                <h2 style={titulo}>Subir el archivo</h2>
                <CargaPresupuestos guardado={datos} alGuardar={async () => { setSubiendo(true); await cargar(); }} />
              </div>
            )}

            {vista === 'presupuestos'
              ? <Presupuestos dptos={dptos} anios={anios} anio={anio} setAnio={setAnioElegido} filtro={filtro} setFiltro={f => ir('presupuestos', f)} />
              : <Erasmus proyectos={proyectos} />}

            {!PRESUPUESTOS_ABIERTO && (
              <div style={{ ...caja, border: '1.5px solid #fde68a' }}>
                <h2 style={titulo}>🧪 Quién lo está probando</h2>
                <p style={sub}>Además del equipo directivo, solo entran estas personas.</p>
                {datos.probadores.length === 0 && <p style={{ ...sub, margin: 0 }}>Todavía no hay nadie.</p>}
                {datos.probadores.map(c => {
                  const ve = [c.jefe && (c.departamento ? `el presupuesto de ${c.departamento}` : ''), c.erasmus && 'los proyectos Erasmus'].filter(Boolean).join(' y ');
                  return (
                    <div key={c.id} style={{ fontSize: 14, padding: '6px 0' }}><strong>{c.nombre} {c.apellidos}</strong>{ve
                      ? <span style={{ color: '#64748b' }}> · ve {ve}</span>
                      : <span style={{ color: '#92400e', fontWeight: 600 }}> · ⚠️ no puede entrar: {c.jefe ? 'le falta el departamento en su ficha' : 'márcale también jefe/a de departamento o coordinador/a de Erasmus'}</span>}</div>
                  );
                })}
                <p style={{ ...sub, margin: '4px 0 0' }}>Se añade o se quita en su ficha de Personal, con la casilla «Prueba de Presupuestos».</p>
              </div>
            )}

            {vista === 'erasmus' && (
            <div style={caja}>
              <h2 style={titulo}>Coordinadores de Erasmus</h2>
              {datos.coordinadores.length === 0 && <p style={sub}>Todavía no hay ninguno.</p>}
              {datos.coordinadores.map(c => (
                <div key={c.id} style={{ fontSize: 14, padding: '6px 0' }}><strong>{c.nombre} {c.apellidos}</strong>{c.departamento ? <span style={{ color: '#64748b' }}> · {c.departamento}</span> : ''}</div>
              ))}
              <a href="/gestion/personal" style={{ display: 'inline-block', marginTop: 8, color: COLOR, fontWeight: 700, fontSize: 14 }}>Cambiarlos en Personal →</a>
              <p style={{ ...sub, margin: '4px 0 0' }}>En su ficha, marca la casilla «Coordinador/a de Erasmus».</p>
            </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

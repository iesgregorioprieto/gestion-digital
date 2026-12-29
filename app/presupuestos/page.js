'use client';
export const dynamic = 'force-dynamic';

import { useState, useEffect } from 'react';
import { queda, euros, fechaES, textoDatos, conSaldo, porAnios } from '@/lib/presupuestos';
import { crearInformeErasmus } from '@/lib/informeErasmusPDF';

/**
 * PRESUPUESTOS Y ERASMUS — pantalla de jefes de departamento y coordinadores
 *
 * Cada uno recibe solo lo suyo: lo decide /api/presupuestos con la sesión
 * firmada y los roles de la tabla profesores. Solo consulta.
 *
 * Desde Gestión se abre con ?departamento=X&anio=2026 o con
 * ?vista=erasmus&proyecto=175 para verlo como lo ve su responsable.
 */

const COLOR = '#115e59';
const FONDO = '#f0fdfa';
const ROJO = '#991b1b';
const VERDE = '#166534';
const tarjeta = { backgroundColor: 'white', borderRadius: 14, padding: 18, boxShadow: '0 1px 4px rgba(0,0,0,0.08)', marginBottom: 14 };
const sel = { padding: '8px 12px', borderRadius: 8, border: '1.5px solid #cbd5e1', fontSize: 14, backgroundColor: 'white', maxWidth: '100%' };

async function leer(params) {
  const r = await fetch(`/api/presupuestos?${new URLSearchParams(params)}`);
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) { window.location.href = '/login'; throw new Error('Vuelve a entrar en APrieto'); }
  if (!r.ok || d.error) throw new Error(d.error || 'No se ha podido abrir');
  return d;
}

function Cifra({ titulo, valor, color, grande }) {
  return (
    <div style={{ flex: grande ? '1 1 100%' : '1 1 100px' }}>
      <div style={{ fontSize: 12.5, color: '#64748b' }}>{titulo}</div>
      <div style={{ fontSize: grande ? 32 : 18, fontWeight: 800, color: color || '#1f2937', whiteSpace: 'nowrap' }}>{valor}</div>
    </div>
  );
}

function Movimientos({ lista, vacio }) {
  if (!lista.length) return <div style={{ fontSize: 13.5, color: '#64748b', padding: '8px 0' }}>{vacio}</div>;
  return lista.map((m, i) => {
    const neto = Number(m.ingreso) - Number(m.gasto);
    return (
      <div key={i} style={{ display: 'flex', gap: 12, padding: '9px 0', borderBottom: '1px solid #f1f5f9', alignItems: 'baseline' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{m.concepto || 'Sin concepto'}</div>
          <div style={{ fontSize: 12, color: '#64748b' }}>{fechaES(m.fecha)}{m.apunte ? ` · apunte ${m.apunte}` : ''}</div>
        </div>
        <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: neto > 0 ? VERDE : '#1f2937' }}>{neto > 0 ? '+' : ''}{euros(neto)}</div>
          <div style={{ fontSize: 12, color: m.saldo < 0 ? ROJO : '#64748b' }}>queda {euros(m.saldo)}</div>
        </div>
      </div>
    );
  });
}

const Fallo = ({ texto }) => <div role="alert" style={{ ...tarjeta, color: ROJO, fontWeight: 600, border: '1.5px solid #fca5a5' }}>⚠️ {texto}</div>;
const Cargando = () => <div style={{ textAlign: 'center', color: '#64748b', padding: 40 }}>⏳ Cargando…</div>;
const Fechas = ({ f }) => <p style={{ fontSize: 13, color: '#475569', margin: '0 4px 12px' }}>{textoDatos(f)}. Lo comprado después todavía no está restado.</p>;

// ─────────────────────────────── MI DEPARTAMENTO ─────────────────────
function Bloque({ f, conNombre }) {
  const q = queda(f), tiene = Number(f.presupuesto) + Number(f.ingresado), gastado = Number(f.gastado);
  const pct = tiene > 0 ? gastado / tiene * 100 : gastado > 0 ? 100 : 0, mal = q < 0;
  return (
    <div style={tarjeta}>
      {conNombre && <div style={{ fontWeight: 800, fontSize: 16, color: COLOR, marginBottom: 8 }}>{f.nombre}</div>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 18px' }}>
        <Cifra titulo="Queda" valor={euros(q)} color={mal ? ROJO : VERDE} grande />
        <Cifra titulo="Presupuesto" valor={euros(f.presupuesto)} />
        <Cifra titulo="Ingresado" valor={euros(f.ingresado)} />
        <Cifra titulo="Gastado" valor={euros(f.gastado)} />
      </div>
      <div role="img" aria-label={`Gastado el ${pct.toFixed(0)} por ciento`} style={{ height: 10, backgroundColor: '#e2e8f0', borderRadius: 5, overflow: 'hidden', margin: '14px 0 4px' }}>
        <div style={{ height: '100%', width: `${Math.min(100, Math.max(0, pct))}%`, backgroundColor: mal ? '#b91c1c' : COLOR }} />
      </div>
      <div style={{ fontSize: 12.5, color: '#64748b' }}>{tiene > 0 ? `Gastado el ${pct.toFixed(1).replace('.', ',')} % de lo que hay` : 'Sin presupuesto asignado'}</div>
      <div style={{ fontWeight: 800, fontSize: 14, margin: '18px 0 4px' }}>Movimientos</div>
      <Movimientos lista={conSaldo(f).reverse()} vacio="Todavía no hay movimientos." />
    </div>
  );
}

function MiDepartamento({ inicial }) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const abrir = params => leer({ accion: 'departamento', ...params }).then(d => { setDatos(d); setError(''); }).catch(e => setError(e.message));
  useEffect(() => { abrir(inicial); }, []);

  if (error) return <Fallo texto={error} />;
  if (!datos) return <Cargando />;
  const { filas, pedidos } = datos, f0 = filas[0];
  const total = pedidos.reduce((s, p) => s + (Number(p.total_estimado) || 0), 0);
  return (
    <>
      {datos.departamento && !datos.directivo && <div style={{ fontWeight: 800, fontSize: 18, color: COLOR, margin: '0 4px 4px' }}>{datos.departamento}</div>}
      {((datos.directivo && datos.departamentos.length > 0) || datos.anios.length > 1) && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
          {datos.directivo && datos.departamentos.length > 0 && (
            <select aria-label="Departamento" value={datos.departamento} onChange={e => abrir({ departamento: e.target.value })} style={sel}>{datos.departamentos.map(d => <option key={d}>{d}</option>)}</select>
          )}
          {datos.anios.length > 1 && (
            <select aria-label="Año" value={datos.anio} onChange={e => abrir({ departamento: datos.departamento, anio: e.target.value })} style={sel}>{datos.anios.map(x => <option key={x}>{x}</option>)}</select>
          )}
        </div>
      )}
      {f0 ? <Fechas f={f0} /> : <div style={tarjeta}>Secretaría todavía no ha subido {datos.directivo ? 'ningún presupuesto' : 'el presupuesto de este departamento'}.</div>}
      {filas.map(f => <Bloque key={f.clave} f={f} conNombre={filas.length > 1} />)}

      {datos.falloPedidos && <p style={{ fontSize: 13, color: ROJO, margin: '0 4px 12px' }}>No se han podido leer las solicitudes de Compras.</p>}
      {pedidos.length > 0 && (
        <div style={{ ...tarjeta, border: '1.5px solid #fde68a' }}>
          <div style={{ fontWeight: 800, fontSize: 15, color: '#92400e' }}>🛒 Pedido en Compras y sin comprar{total > 0 ? `: ${euros(total)}` : ''}</div>
          <p style={{ fontSize: 13, color: '#64748b', margin: '4px 0 6px' }}>Es solo informativo: no está restado de lo que queda. El importe es el estimado al pedirlo.</p>
          {pedidos.map(p => (
            <div key={p.id} style={{ display: 'flex', gap: 12, padding: '8px 0', borderBottom: '1px solid #fef3c7', fontSize: 13.5 }}>
              <div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{p.numero ? `Nº ${p.numero}` : 'Solicitud'}{p.proveedor ? ` · ${p.proveedor}` : ''}<div style={{ fontSize: 12, color: '#64748b' }}>{p.estado === 'aprobada' ? 'Aprobada' : 'Pendiente'} · {fechaES(p.created_at)}</div></div>
              <div style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{Number(p.total_estimado) ? euros(p.total_estimado) : 'Sin importe'}</div>
            </div>
          ))}
        </div>
      )}
      {f0 && <p style={{ fontSize: 12.5, color: '#64748b', margin: '0 4px' }}>Si algún gasto no es de este departamento, avisa en Secretaría con el número de apunte.</p>}
    </>
  );
}

// ─────────────────────────────── ERASMUS ─────────────────────────────
const normal = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const nombreArchivo = p => `${p.nombre.replace(/[^\p{L}\d _.-]/gu, '').trim() || 'Erasmus'} (grupo ${p.id})`;

/** CSV con «;», coma decimal y BOM: Excel lo abre bien y con tildes */
function descargarCSV(p) {
  const esc = v => {
    let s = String(v ?? '');
    if (/^[=+\-@\t]/.test(s)) s = `'${s}`;   // que Excel no lo tome por una fórmula
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const num = n => Number(n).toFixed(2).replace('.', ',');
  const lineas = [['Fecha', 'Apunte', 'Concepto', 'Ingreso', 'Gasto', 'Saldo'].join(';'),
    ...conSaldo(p).map(m => [fechaES(m.fecha), m.apunte || '', esc(m.concepto), num(m.ingreso), num(m.gasto), num(m.saldo)].join(';'))];
  const blob = new Blob(['﻿' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${nombreArchivo(p)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function Proyecto({ clave, volver }) {
  const [p, setP] = useState(null);
  const [error, setError] = useState('');
  const [filtro, setFiltro] = useState('todo');
  const [busca, setBusca] = useState('');
  const [pdf, setPdf] = useState('');   // '' | 'haciendo' | 'fallo'
  async function descargarPDF() {
    setPdf('haciendo');
    try { (await crearInformeErasmus(p)).save(`${nombreArchivo(p)}.pdf`); setPdf(''); } catch { setPdf('fallo'); }
  }
  useEffect(() => { leer({ accion: 'proyecto', clave }).then(d => setP(d.proyecto)).catch(e => setError(e.message)); }, [clave]);

  const atras = <button onClick={volver} style={{ background: 'none', border: 'none', color: COLOR, fontWeight: 700, fontSize: 14, cursor: 'pointer', padding: '4px 4px 12px', fontFamily: 'inherit' }}>← Todos los proyectos</button>;
  if (error) return <>{atras}<Fallo texto={error} /></>;
  if (!p) return <>{atras}<Cargando /></>;

  const q = normal(busca).trim();
  const lista = conSaldo(p).reverse()
    .filter(m => filtro === 'todo' || Number(filtro === 'ingresos' ? m.ingreso : m.gasto) !== 0)
    .filter(m => !q || normal(m.concepto).includes(q) || String(m.apunte || '').includes(q));
  return (
    <>
      {atras}
      <Fechas f={p} />
      <div style={tarjeta}>
        <div style={{ fontWeight: 800, fontSize: 16, color: COLOR, overflowWrap: 'anywhere' }}>{p.nombre}</div>
        <div style={{ fontSize: 12.5, color: '#64748b', marginBottom: 10 }}>Grupo {p.id} de GECE{p.nota ? ` · ${p.nota}` : ''}</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 18px' }}>
          <Cifra titulo="Disponible" valor={euros(queda(p))} color={queda(p) < 0 ? ROJO : VERDE} grande />
          <Cifra titulo="Ingresado" valor={euros(p.ingresado)} />
          <Cifra titulo="Gastado" valor={euros(p.gastado)} />
        </div>
        {queda(p) < 0 && <p style={{ fontSize: 13, color: ROJO, margin: '10px 0 0' }}>Es normal que salga en negativo mientras falta por llegar un libramiento.</p>}
        <button onClick={() => descargarCSV(p)} style={{ marginTop: 14, padding: '10px 16px', borderRadius: 10, border: 'none', backgroundColor: COLOR, color: 'white', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>⬇ Descargar en Excel</button>
        <button onClick={descargarPDF} disabled={pdf === 'haciendo'} style={{ marginTop: 14, marginLeft: 8, padding: '9px 16px', borderRadius: 10, border: `1.5px solid ${COLOR}`, backgroundColor: 'white', color: COLOR, fontWeight: 700, fontSize: 14, cursor: pdf === 'haciendo' ? 'default' : 'pointer', fontFamily: 'inherit' }}>{pdf === 'haciendo' ? '⏳ Preparando…' : '⬇ Descargar en PDF'}</button>
        {pdf === 'fallo' && <p role="alert" style={{ fontSize: 13, color: ROJO, margin: '10px 0 0' }}>No se ha podido crear el PDF. Vuelve a intentarlo.</p>}
      </div>
      <div style={tarjeta}>
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          {[['todo', 'Todo'], ['ingresos', 'Ingresos'], ['gastos', 'Gastos']].map(([id, texto]) => (
            <button key={id} aria-pressed={filtro === id} onClick={() => setFiltro(id)} style={{ flex: 1, padding: '8px 6px', borderRadius: 8, border: `1.5px solid ${filtro === id ? COLOR : '#cbd5e1'}`, backgroundColor: filtro === id ? COLOR : 'white', color: filtro === id ? 'white' : '#475569', fontWeight: 700, fontSize: 13.5, cursor: 'pointer', fontFamily: 'inherit' }}>{texto}</button>
          ))}
        </div>
        <input type="search" aria-label="Buscar movimientos" placeholder="Buscar por concepto o nº de apunte" value={busca} onChange={e => setBusca(e.target.value)} style={{ ...sel, width: '100%', boxSizing: 'border-box', fontSize: 16, marginBottom: 6 }} />
        <Movimientos lista={lista} vacio={p.movimientos.length ? 'No hay movimientos con ese filtro.' : 'Todavía no hay movimientos.'} />
      </div>
      {p.movimientos.length > 0 && <p style={{ fontSize: 12.5, color: '#64748b', margin: '0 4px' }}>Si algún gasto no es de este proyecto, avisa en Secretaría con el número de apunte.</p>}
    </>
  );
}

function Erasmus({ inicial }) {
  const [abierto, setAbierto] = useState(inicial || '');
  const [proyectos, setProyectos] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { leer({ accion: 'proyectos' }).then(d => setProyectos(d.proyectos)).catch(e => setError(e.message)); }, []);

  if (abierto) return <Proyecto clave={abierto} volver={() => setAbierto('')} />;
  if (error) return <Fallo texto={error} />;
  if (!proyectos) return <Cargando />;
  if (!proyectos.length) return <div style={tarjeta}>Secretaría todavía no ha subido ningún proyecto.</div>;
  return (
    <>
      <Fechas f={proyectos[0]} />
      {porAnios(proyectos).map(g => (
        <section key={g.anio}>
          <h2 style={{ fontSize: 18, fontWeight: 800, color: COLOR, margin: '18px 4px 8px' }}>{g.titulo}</h2>
      {g.lista.map(p => {
        const q = queda(p);
        return (
          <button key={p.id} onClick={() => { setAbierto(p.id); window.scrollTo(0, 0); }} style={{ ...tarjeta, display: 'block', width: '100%', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: 'inherit', border: `1.5px solid ${q < 0 ? '#fca5a5' : 'transparent'}` }}>
            <div style={{ fontWeight: 800, fontSize: 15, color: COLOR, overflowWrap: 'anywhere' }}>{p.nombre}</div>
            <div style={{ fontSize: 12.5, color: '#64748b', marginBottom: 10 }}>Grupo {p.id}{p.nota ? ` · ${p.nota}` : ''}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 18px' }}>
              <Cifra titulo="Disponible" valor={euros(q)} color={q < 0 ? ROJO : VERDE} />
              <Cifra titulo="Ingresado" valor={euros(p.ingresado)} />
              <Cifra titulo="Gastado" valor={euros(p.gastado)} />
            </div>
          </button>
        );
      })}
        </section>
      ))}
    </>
  );
}

// ─────────────────────────────── PÁGINA ──────────────────────────────
export default function Presupuestos() {
  const [yo, setYo] = useState(null);
  const [error, setError] = useState('');
  const [vista, setVista] = useState('');
  const [inicial, setInicial] = useState({});

  useEffect(() => {
    const q = Object.fromEntries(new URLSearchParams(window.location.search));
    setInicial(q);
    leer({ accion: 'inicio' }).then(d => {
      setVista(d.veErasmus && (q.vista === 'erasmus' || !d.veDepartamento) ? 'erasmus' : 'departamento');
      setYo(d);
    }).catch(e => setError(e.message));
  }, []);

  // Equipo directivo que viene de Gestión: vuelve a Gestión
  const volver = yo?.directivo ? '/gestion/presupuestos' : '/profesor';
  return (
    <div style={{ minHeight: '100vh', backgroundColor: FONDO, fontFamily: 'system-ui, sans-serif', color: '#1f2937' }}>
      <div style={{ backgroundColor: COLOR, color: 'white', padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 12 }}>
        <button aria-label="Volver" onClick={() => { window.location.href = volver; }} style={{ background: 'none', border: 'none', color: 'white', fontSize: 22, cursor: 'pointer' }}>←</button>
        <span style={{ fontSize: 22 }}>💶</span>
        <div style={{ flex: 1, fontWeight: 800, fontSize: 17 }}>{!yo || (yo.veDepartamento && yo.veErasmus) ? 'Presupuestos y Erasmus' : yo.veErasmus ? 'Proyectos Erasmus' : 'Mi presupuesto'}</div>
        {yo?.enPruebas && <span style={{ fontSize: 11, fontWeight: 800, backgroundColor: '#fde68a', color: '#78350f', padding: '3px 9px', borderRadius: 20, whiteSpace: 'nowrap' }}>🔒 En pruebas</span>}
      </div>

      <div style={{ maxWidth: 760, margin: '0 auto', padding: '14px 12px 60px' }}>
        {error && <Fallo texto={error} />}
        {!error && !yo && <Cargando />}
        {yo?.veDepartamento && yo.veErasmus && (
          <div role="tablist" style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            {[['departamento', yo.directivo ? 'Departamentos' : 'Mi departamento'], ['erasmus', 'Erasmus']].map(([id, texto]) => (
              <button key={id} role="tab" aria-selected={vista === id} onClick={() => { setVista(id); setInicial({}); }} style={{ flex: 1, padding: '11px 8px', borderRadius: 10, border: `1.5px solid ${COLOR}`, backgroundColor: vista === id ? COLOR : 'white', color: vista === id ? 'white' : COLOR, fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>{texto}</button>
            ))}
          </div>
        )}
        {yo && vista === 'departamento' && <MiDepartamento inicial={{ departamento: inicial.departamento || '', anio: inicial.anio || '' }} />}
        {yo && vista === 'erasmus' && <Erasmus inicial={inicial.proyecto} />}
      </div>
    </div>
  );
}

'use client';
export const dynamic = 'force-dynamic';

import { useState, useEffect } from 'react';
import InventarioRevision from '@/components/InventarioRevision';
import { ESTADOS, INCIDENCIAS, nombreHoja, dadoDeBaja, fechaAlta, fechaCorta, hoyMadrid, HOJAS, unaLinea } from '@/lib/inventario';

/**
 * INVENTARIO — Secretaría (y equipo directivo)
 *
 *   a) Dashboard: cifras del centro y una fila por inventario, primero los
 *      que menos llevan revisado.
 *   b) Para tramitar: lo marcado ⚠ 🗑 ✘ ↪ este curso. Desde aquí se da de
 *      baja (🗑 ✘) o se traspasa (↪) a otro inventario.
 *   c) Ver o editar: la misma pantalla que el jefe, para cualquier
 *      inventario (también los 4 de Secretaría, sin departamento).
 *   d) Exportar: PDF del Libro de Inventario y CSV, tal como está hoy.
 *   e) Cierre y archivo: en diciembre se cierra la revisión del año (como
 *      la contabilidad), se descarga el informe para la Delegación y se
 *      abre sola la del año siguiente. Las cerradas quedan archivadas.
 *
 * Todo pasa por /api/inventario, que comprueba la sesión en cada acción.
 */

const COLOR = '#7c2d12';
const FONDO = '#fff7ed';
const VERDE = '#166534';
const ROJO = '#991b1b';

async function leer(qs) {
  const r = await fetch(`/api/inventario?${qs}`);
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) { window.location.href = '/login'; return null; }
  if (!r.ok || d.error) throw new Error(d.error || 'No se ha podido cargar');
  return d;
}
async function post(accion, bien_id, datos) {
  const r = await fetch('/api/inventario', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accion, bien_id, datos }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || 'No se ha podido guardar');
  return d;
}

export default function GestionInventario() {
  const [inicio, setInicio] = useState(null);
  const [error, setError] = useState('');
  const [vista, setVista] = useState('resumen');
  const [resumen, setResumen] = useState(null);
  const [tramitar, setTramitar] = useState(null);
  const [abrir, setAbrir] = useState('');          // inventario que se abre en «Ver o editar»
  const [aviso, setAviso] = useState(null);

  function avisar(texto, tipo = 'error') {
    setAviso({ texto, tipo });
    setTimeout(() => setAviso(null), tipo === 'ok' ? 3000 : 6000);
  }

  function cargarInicio() {
    return leer('accion=inicio').then(d => d && setInicio(d)).catch(e => setError(e.message));
  }
  useEffect(() => { cargarInicio(); }, []);

  async function cargarResumen() {
    try { const d = await leer('accion=resumen'); d && setResumen(d); } catch (e) { avisar(e.message); }
  }
  async function cargarTramitar() {
    try { const d = await leer('accion=tramitar'); d && setTramitar(d.bienes); } catch (e) { avisar(e.message); }
  }

  useEffect(() => {
    if (!inicio) return;
    if (vista === 'resumen' || vista === 'cierre') cargarResumen();
    if (vista === 'tramitar') cargarTramitar();
  }, [vista, inicio]);

  // Al volver a la pestaña del navegador, el resumen se pone al día
  useEffect(() => {
    const alVolver = () => { if (document.visibilityState === 'visible' && vista === 'resumen' && inicio) cargarResumen(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
  }, [vista, inicio]);

  const pestañas = [
    { id: 'resumen', label: '📊 Dashboard' },
    { id: 'tramitar', label: '📝 Para tramitar' },
    { id: 'editar', label: '📦 Ver o editar' },
    { id: 'exportar', label: '🖨️ Exportar' },
    { id: 'cierre', label: '🗄️ Cierre y archivo' },
  ];

  return (
    <div style={{ minHeight: '100vh', backgroundColor: FONDO, fontFamily: 'system-ui, sans-serif' }}>
      <div style={{ backgroundColor: COLOR, color: 'white', padding: '16px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 700 }}>📦 Inventario del centro</div>
          <div style={{ fontSize: 13, opacity: 0.85 }}>IES Gregorio Prieto · Libro de Inventario{inicio ? ` · Revisión ${inicio.curso}` : ''}</div>
        </div>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          {inicio?.enPruebas && (
            <span style={{ fontSize: 11.5, fontWeight: 800, backgroundColor: '#fde68a', color: '#78350f', padding: '3px 10px', borderRadius: 20 }}>🔒 En pruebas · solo equipo directivo</span>
          )}
          <a href="/gestion" style={{ color: 'white', textDecoration: 'none', fontSize: 14 }}>← Gestión</a>
        </div>
      </div>

      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '20px 14px 60px' }}>
        {aviso && (
          <div style={{
            position: 'sticky', top: 8, zIndex: 30, padding: '11px 14px', borderRadius: 10, marginBottom: 12, fontSize: 14, fontWeight: 600,
            backgroundColor: aviso.tipo === 'ok' ? '#dcfce7' : '#fee2e2', color: aviso.tipo === 'ok' ? VERDE : ROJO,
            border: `1.5px solid ${aviso.tipo === 'ok' ? '#86efac' : '#fca5a5'}`,
          }}>{aviso.texto}</div>
        )}
        {error && <div style={{ ...tarjeta, color: ROJO, fontWeight: 600 }}>⚠️ {error}</div>}
        {!error && !inicio && <div style={{ textAlign: 'center', color: '#9ca3af', padding: 40 }}>⏳ Cargando…</div>}

        {inicio && (
          <>
            <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
              {pestañas.map(t => (
                <button key={t.id} onClick={() => setVista(t.id)} style={{
                  flex: '1 1 160px', padding: '11px', borderRadius: 10, cursor: 'pointer', fontSize: 14, fontWeight: 700, fontFamily: 'inherit',
                  border: vista === t.id ? 'none' : '1.5px solid #ddd',
                  backgroundColor: vista === t.id ? COLOR : 'white', color: vista === t.id ? 'white' : '#666',
                }}>{t.label}</button>
              ))}
            </div>

            {vista === 'resumen' && (
              <Resumen datos={resumen} onRecargar={cargarResumen}
                onAbrir={inv => { setAbrir(inv); setVista('editar'); }} />
            )}
            {vista === 'tramitar' && (
              <Tramitar bienes={tramitar} curso={inicio.curso} inventarios={inicio.inventarios}
                avisar={avisar} onHecho={cargarTramitar} />
            )}
            {vista === 'editar' && (
              <div style={{ maxWidth: 760, margin: '0 auto' }}>
                <InventarioRevision inventarios={inicio.inventarios} curso={inicio.curso} directivo
                  inicial={abrir || inicio.inventarios[0]?.inventario} />
              </div>
            )}
            {vista === 'exportar' && (
              <Exportar inventarios={inicio.inventarios} curso={inicio.curso} avisar={avisar} />
            )}
            {vista === 'cierre' && (
              <Cierre datos={resumen} curso={inicio.curso} avisar={avisar}
                onCerrada={async () => { await cargarInicio(); await cargarResumen(); }} />
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// a) RESUMEN
// ─────────────────────────────────────────────────────────────────────
function Resumen({ datos, onRecargar, onAbrir }) {
  if (!datos) return <div style={{ textAlign: 'center', color: '#9ca3af', padding: 30 }}>⏳ Calculando…</div>;
  const filas = datos.resumen || [];
  // Sin bienes en uso (aula que empieza de cero): sin %, al final
  const pctDe = f => f.en_uso ? Math.round(f.revisados * 100 / f.en_uso) : null;
  const orden = [...filas].sort((a, b) => (pctDe(a) ?? 101) - (pctDe(b) ?? 101) || b.en_uso - a.en_uso);
  const total = filas.reduce((t, f) => {
    for (const k of ['en_uso', 'revisados', 'correcto', 'averiado', 'baja', 'no_esta', 'traspasado']) t[k] += f[k];
    return t;
  }, { en_uso: 0, revisados: 0, correcto: 0, averiado: 0, baja: 0, no_esta: 0, traspasado: 0 });
  const sum = k => filas.reduce((t, f) => t + (f[k] || 0), 0);
  const pctCentro = total.en_uso ? Math.round(total.revisados * 100 / total.en_uso) : 0;
  const completos = filas.filter(f => f.en_uso && f.revisados === f.en_uso).length;
  const conBienes = filas.filter(f => f.en_uso).length;
  const tiles = [
    { t: '% revisado del centro', v: `${pctCentro} %`, c: pctCentro === 100 ? VERDE : COLOR, sub: `${total.revisados} de ${total.en_uso} bienes en uso` },
    { t: 'Inventarios terminados', v: `${completos} / ${conBienes}`, c: '#1e40af', sub: 'al 100 %' },
    { t: 'Pendientes de tramitar', v: sum('pendientes'), c: '#9a3412', sub: '🗑 ✘ ↪ sin dar de baja ni traspasar' },
    { t: 'Averiados', v: total.averiado, c: '#854d0e', sub: '⚠ se pueden reparar' },
    { t: `Altas en ${datos.anio}`, v: sum('altas'), c: VERDE, sub: 'bienes nuevos este año' },
    { t: `Bajas en ${datos.anio}`, v: sum('bajas'), c: '#6b7280', sub: 'registradas este año' },
    { t: 'Bienes cedidos', v: sum('cedidos'), c: '#6d28d9', sub: sum('cesion_vencida') ? `⚠ ${sum('cesion_vencida')} con la cesión vencida` : 'no son del centro' },
  ];

  const Barra = ({ pct }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 110 }}>
      <div style={{ flex: 1, height: 8, borderRadius: 5, backgroundColor: '#f3f4f6', overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', backgroundColor: pct === 100 ? VERDE : pct >= 50 ? '#ea580c' : '#dc2626' }} />
      </div>
      <span style={{ fontWeight: 800, fontSize: 13, minWidth: 38, textAlign: 'right' }}>{pct} %</span>
    </div>
  );

  return (
    <div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10, marginBottom: 12 }}>
      {tiles.map(k => (
        <div key={k.t} style={{ ...tarjeta, marginBottom: 0, padding: 14, borderTop: `4px solid ${k.c}` }}>
          <div style={{ fontSize: 12, color: '#6b7280', fontWeight: 700 }}>{k.t}</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: k.c, margin: '4px 0 2px' }}>{k.v}</div>
          <div style={{ fontSize: 11.5, color: '#9ca3af' }}>{k.sub}</div>
        </div>
      ))}
    </div>
    <div style={tarjeta}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 10, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 13, color: '#6b7280' }}>Revisión <strong>{datos.curso}</strong> · primero los que menos llevan revisado. Pulsa un inventario para abrirlo.</div>
        <button onClick={onRecargar} style={mini}>🔄 Actualizar</button>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
          <thead>
            <tr style={{ backgroundColor: '#fafaf9', color: '#57534e', textAlign: 'left' }}>
              <th style={th}>Inventario</th><th style={th}>Departamento</th>
              <th style={thN}>En uso</th><th style={thN}>Revisados</th>
              {['correcto', 'averiado', 'baja', 'no_esta', 'traspasado'].map(k => (
                <th key={k} style={{ ...thN, color: ESTADOS[k].color }} title={ESTADOS[k].label}>{ESTADOS[k].emoji}</th>
              ))}
              <th style={th}>% revisado</th>
            </tr>
          </thead>
          <tbody>
            {orden.map(f => (
              <tr key={f.inventario} onClick={() => onAbrir(f.inventario)} style={{ cursor: 'pointer', borderTop: '1px solid #f3f4f6' }}>
                <td style={{ ...td, fontWeight: 700, color: COLOR }}>{f.inventario}</td>
                <td style={{ ...td, color: '#6b7280' }}>{f.departamento || <em>Secretaría</em>}</td>
                <td style={tdN}>{f.en_uso}</td><td style={tdN}>{f.revisados}</td>
                {['correcto', 'averiado', 'baja', 'no_esta', 'traspasado'].map(k => (
                  <td key={k} style={{ ...tdN, color: f[k] ? ESTADOS[k].color : '#d1d5db', fontWeight: f[k] ? 700 : 400 }}>{f[k]}</td>
                ))}
                <td style={td}>{pctDe(f) === null ? <span style={{ color: '#9ca3af', fontSize: 12.5 }}>Sin bienes todavía</span> : <Barra pct={pctDe(f)} />}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr style={{ borderTop: '2px solid #e7e5e4', backgroundColor: '#fafaf9', fontWeight: 800 }}>
              <td style={td}>Total del centro</td><td style={td}>{filas.length} inventarios</td>
              <td style={tdN}>{total.en_uso}</td><td style={tdN}>{total.revisados}</td>
              {['correcto', 'averiado', 'baja', 'no_esta', 'traspasado'].map(k => <td key={k} style={tdN}>{total[k]}</td>)}
              <td style={td}><Barra pct={total.en_uso ? Math.round(total.revisados * 100 / total.en_uso) : 0} /></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// e) CIERRE Y ARCHIVO
// ─────────────────────────────────────────────────────────────────────
function Cierre({ datos, curso, avisar, onCerrada }) {
  const [seguro, setSeguro] = useState(false);
  const [trabajando, setTrabajando] = useState('');

  if (!datos) return <div style={{ textAlign: 'center', color: '#9ca3af', padding: 30 }}>⏳ Cargando…</div>;
  const filas = datos.resumen || [];
  const campanas = datos.campanas || [];
  const abierta = campanas.find(c => c.abierta);
  const cerradas = campanas.filter(c => !c.abierta);
  const incompletos = filas.filter(f => f.en_uso && f.revisados < f.en_uso)
    .map(f => ({ ...f, pct: Math.round(f.revisados * 100 / f.en_uso) }))
    .sort((a, b) => a.pct - b.pct);
  const siguiente = /^\d{4}$/.test(curso) ? String(Number(curso) + 1) : 'la siguiente';
  const fecha = t => t ? new Date(t).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long', year: 'numeric' }) : '';

  async function archivo(c) {
    const d = await leer(`accion=archivo&campana=${encodeURIComponent(c.nombre)}&inventario=*`);
    return d?.bienes || [];
  }
  async function informe(c) {
    setTrabajando(`pdf-${c.nombre}`);
    try { await informeCierre(c, await archivo(c)); }
    catch (e) { avisar(e.message); }
    finally { setTrabajando(''); }
  }
  async function csv(c) {
    setTrabajando(`csv-${c.nombre}`);
    try { descargarCSV(await archivo(c), c.nombre, `inventario-revision-${nombreSeguro(c.nombre)}.csv`); }
    catch (e) { avisar(e.message); }
    finally { setTrabajando(''); }
  }

  async function cerrar() {
    if (!seguro) return;
    if (!confirm(`¿Cerrar la revisión ${curso}? Quedará archivada y ya no se podrá cambiar. Se abrirá la revisión ${siguiente}.`)) return;
    setTrabajando('cerrar');
    try {
      const d = await post('cerrar', null, { nombre: curso });
      avisar(`✅ Revisión ${d.cerrada} cerrada y archivada. Abierta la revisión ${d.abierta}. Descargando el informe…`, 'ok');
      setSeguro(false);
      await onCerrada();
      // El informe para la Delegación, nada más cerrar
      const r = await leer('accion=resumen');
      const c = (r?.campanas || []).find(x => x.nombre === d.cerrada);
      if (c) await informeCierre(c, await archivo(c));
    } catch (e) { avisar(e.message); }
    finally { setTrabajando(''); }
  }

  return (
    <div style={{ maxWidth: 820, margin: '0 auto' }}>
      <div style={tarjeta}>
        <div style={{ fontSize: 16, fontWeight: 800, color: COLOR, marginBottom: 4 }}>📅 Revisión {curso} · abierta</div>
        <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 12 }}>
          {abierta?.abierta_at ? `Abierta desde el ${fecha(abierta.abierta_at)}. ` : ''}
          Se revisa por año natural, como la contabilidad: en diciembre se cierra para el informe a la Delegación y se abre sola la del año siguiente.
          El inventario (altas, bajas y traspasos) sigue funcionando siempre.
        </div>

        {incompletos.length > 0 ? (
          <div style={{ backgroundColor: '#fffbeb', border: '1.5px solid #fcd34d', borderRadius: 10, padding: 12, marginBottom: 12 }}>
            <div style={{ fontWeight: 800, color: '#78350f', fontSize: 14, marginBottom: 6 }}>⚠️ {incompletos.length} inventarios sin terminar</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {incompletos.map(f => (
                <span key={f.inventario} style={{ fontSize: 12.5, backgroundColor: 'white', border: '1px solid #fde68a', borderRadius: 20, padding: '3px 10px', color: '#78350f' }}>
                  {f.inventario} · <strong>{f.pct} %</strong>
                </span>
              ))}
            </div>
            <div style={{ fontSize: 12.5, color: '#78350f', marginTop: 8 }}>Si cierras ahora, lo que falte quedará archivado como «sin revisar».</div>
          </div>
        ) : (
          <div style={{ backgroundColor: '#dcfce7', border: '1.5px solid #86efac', borderRadius: 10, padding: 12, marginBottom: 12, color: VERDE, fontWeight: 700, fontSize: 14 }}>
            ✅ Todos los inventarios están revisados al 100 %.
          </div>
        )}

        <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13.5, color: '#374151', marginBottom: 12, cursor: 'pointer' }}>
          <input type="checkbox" checked={seguro} onChange={e => setSeguro(e.target.checked)} style={{ marginTop: 3 }} />
          <span>Quiero cerrar la revisión {curso}: se guarda tal como está hoy, ya no se podrá cambiar y se abre la revisión {siguiente}.</span>
        </label>
        <button onClick={cerrar} disabled={!seguro || !!trabajando}
          style={{ ...botonP, width: '100%', padding: 14, fontSize: 15, backgroundColor: seguro ? '#991b1b' : '#9ca3af', cursor: seguro ? 'pointer' : 'not-allowed' }}>
          {trabajando === 'cerrar' ? '⏳ Cerrando…' : `🔒 Cerrar revisión ${curso} y abrir ${siguiente}`}
        </button>
        <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 8 }}>Al cerrar se descarga el informe para la Delegación y queda en el archivo de abajo.</div>
      </div>

      <div style={tarjeta}>
        <div style={{ fontSize: 16, fontWeight: 800, color: COLOR, marginBottom: 10 }}>🗄️ Revisiones archivadas</div>
        {!cerradas.length && <div style={{ fontSize: 13.5, color: '#6b7280' }}>Todavía no se ha cerrado ninguna revisión.</div>}
        {cerradas.map(c => (
          <div key={c.nombre} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '10px 0', borderTop: '1px solid #f3f4f6' }}>
            <div style={{ flex: '1 1 220px' }}>
              <div style={{ fontWeight: 800, fontSize: 15 }}>Revisión {c.nombre}</div>
              <div style={{ fontSize: 12.5, color: '#6b7280' }}>Cerrada el {fecha(c.cerrada_at)}{c.cerrada_por_nombre ? ` por ${c.cerrada_por_nombre}` : ''}</div>
            </div>
            <button onClick={() => informe(c)} disabled={!!trabajando} style={botonP}>
              {trabajando === `pdf-${c.nombre}` ? '⏳ Generando…' : '📄 Informe para la Delegación'}
            </button>
            <button onClick={() => csv(c)} disabled={!!trabajando} style={{ ...botonP, backgroundColor: VERDE }}>
              {trabajando === `csv-${c.nombre}` ? '⏳…' : '📊 CSV'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// b) PARA TRAMITAR
// ─────────────────────────────────────────────────────────────────────
function Tramitar({ bienes, curso, inventarios, avisar, onHecho }) {
  const [tipo, setTipo] = useState('');
  const [inv, setInv] = useState('');
  const [verHechos, setVerHechos] = useState(false);
  const [baja, setBaja] = useState(null);         // { bien, fecha_baja, motivo_baja, cantidad_baja }
  const [traspaso, setTraspaso] = useState(null); // { bien, inventario_destino }
  const [enviando, setEnviando] = useState(false);

  if (!bienes) return <div style={{ textAlign: 'center', color: '#9ca3af', padding: 30 }}>⏳ Cargando…</div>;

  const lista = bienes.filter(b =>
    (!tipo || b.revision.estado === tipo) &&
    (!inv || b.inventario === inv) &&
    (verHechos || !dadoDeBaja(b)));
  const invsConAlgo = [...new Set(bienes.map(b => b.inventario))].sort((a, b) => a.localeCompare(b, 'es'));

  function abrirBaja(b) {
    setBaja({
      bien: b, fecha_baja: hoyMadrid(), cantidad_baja: b.quedan,
      motivo_baja: b.revision.estado === 'no_esta' ? `No localizado en revisión ${curso}` : 'Deterioro / obsolescencia',
    });
  }

  async function darBaja() {
    setEnviando(true);
    try {
      await post('baja', baja.bien.id, { fecha_baja: baja.fecha_baja, motivo_baja: baja.motivo_baja, cantidad_baja: Number(baja.cantidad_baja) });
      avisar(`✅ Baja registrada: ${baja.bien.denominacion}`, 'ok');
      setBaja(null); onHecho();
    } catch (e) { avisar(e.message); }
    finally { setEnviando(false); }
  }

  async function devolver(b) {
    if (!confirm(`¿Devolver «${b.denominacion}» a ${b.cedente}? Constará como «Devuelto al cedente» con fecha de hoy.`)) return;
    setEnviando(true);
    try {
      await post('devolver', b.id, {});
      avisar(`✅ Devuelto a ${b.cedente}: ${b.denominacion}`, 'ok');
      onHecho();
    } catch (e) { avisar(e.message); }
    finally { setEnviando(false); }
  }

  async function traspasar() {
    if (!traspaso.inventario_destino) return avisar('Elige el inventario de destino.');
    setEnviando(true);
    try {
      const d = await post('traspasar', traspaso.bien.id, { inventario_destino: traspaso.inventario_destino });
      avisar(`✅ Traspasado a ${traspaso.inventario_destino} (hoja ${d.nuevo.hoja}, nº ${d.nuevo.orden}).`, 'ok');
      setTraspaso(null); onHecho();
    } catch (e) { avisar(e.message); }
    finally { setEnviando(false); }
  }

  return (
    <div>
      <div style={{ ...tarjeta, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select value={tipo} onChange={e => setTipo(e.target.value)} style={{ ...input, flex: '1 1 200px' }}>
          <option value="">Todas las incidencias</option>
          {INCIDENCIAS.map(k => <option key={k} value={k}>{ESTADOS[k].emoji} {ESTADOS[k].label}</option>)}
        </select>
        <select value={inv} onChange={e => setInv(e.target.value)} style={{ ...input, flex: '1 1 200px' }}>
          <option value="">Todos los inventarios</option>
          {invsConAlgo.map(i => <option key={i} value={i}>{i}</option>)}
        </select>
        <label style={{ fontSize: 13, color: '#4b5563', display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
          <input type="checkbox" checked={verHechos} onChange={e => setVerHechos(e.target.checked)} /> Ver también los ya dados de baja
        </label>
      </div>

      <div style={{ fontSize: 13, color: '#6b7280', margin: '0 4px 8px' }}>{lista.length} bienes</div>
      {!lista.length && <div style={{ ...tarjeta, textAlign: 'center', color: '#6b7280' }}>No hay nada pendiente de tramitar con estos filtros. 👍</div>}

      {lista.map(b => {
        const est = ESTADOS[b.revision.estado];
        const hecho = dadoDeBaja(b);
        return (
          <div key={b.id} style={{
            ...tarjeta, padding: 12, marginBottom: 8,
            backgroundColor: hecho ? '#f3f4f6' : est.bg, border: `1.5px solid ${hecho ? '#e5e7eb' : est.borde}`,
          }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              <div style={{ flex: '1 1 300px', minWidth: 0 }}>
                <div style={{ fontSize: 12, color: '#6b7280', fontWeight: 700 }}>
                  {b.inventario} · {nombreHoja(b.hoja)} · nº {b.orden}
                </div>
                <div style={{ fontSize: 14.5, fontWeight: 600, color: hecho ? '#9ca3af' : '#1f2937', textDecoration: hecho ? 'line-through' : 'none', margin: '2px 0' }}>
                  {b.denominacion}
                </div>
                <div style={{ fontSize: 12.5, color: '#6b7280' }}>
                  📍 {unaLinea(b.dependencia) || 'sin dependencia'} · {b.quedan} de {b.cantidad} ud.
                  {esCedido(b) && <span style={{ color: '#6d28d9', fontWeight: 700 }}> · 🤝 Cedido por {b.cedente}</span>}
                </div>
                <div style={{ fontSize: 13, fontWeight: 700, color: est.color, marginTop: 4 }}>
                  {est.emoji} {est.label}{b.revision.destino ? ` → ${b.revision.destino}` : ''}
                </div>
                {hecho && <div style={{ fontSize: 12, color: '#6b7280', marginTop: 3 }}>Tramitado: baja {fechaCorta(b.fecha_baja)} · {b.motivo_baja}</div>}
              </div>
              {!hecho && esCedido(b) && (
                <button onClick={() => devolver(b)} disabled={enviando} style={{ ...botonP, backgroundColor: '#6d28d9' }}>↩ Devolver al cedente</button>
              )}
              {!hecho && (b.revision.estado === 'baja' || b.revision.estado === 'no_esta') && (
                <button onClick={() => abrirBaja(b)} style={{ ...botonP, backgroundColor: '#9a3412' }}>🗑 Dar de baja</button>
              )}
              {!hecho && b.revision.estado === 'traspasado' && (
                <button onClick={() => setTraspaso({ bien: b, inventario_destino: '' })} style={{ ...botonP, backgroundColor: '#1e40af' }}>↪ Traspasar</button>
              )}
            </div>
          </div>
        );
      })}

      {baja && (
        <Modal titulo="🗑 Dar de baja" onCerrar={() => setBaja(null)}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>{baja.bien.denominacion}</div>
          <Etiqueta>Fecha de baja</Etiqueta>
          <input type="date" value={baja.fecha_baja} max={hoyMadrid()} onChange={e => setBaja(x => ({ ...x, fecha_baja: e.target.value }))} style={{ ...input, marginBottom: 12 }} />
          <Etiqueta>Motivo</Etiqueta>
          <input value={baja.motivo_baja} onChange={e => setBaja(x => ({ ...x, motivo_baja: e.target.value }))} style={{ ...input, marginBottom: 12 }} />
          <Etiqueta>Cantidad de baja (quedan {baja.bien.quedan})</Etiqueta>
          <input type="number" min={0.01} step="any" max={baja.bien.quedan} value={baja.cantidad_baja} onChange={e => setBaja(x => ({ ...x, cantidad_baja: e.target.value }))} style={{ ...input, marginBottom: 16 }} />
          <button onClick={darBaja} disabled={enviando} style={{ ...botonP, width: '100%', padding: 13, backgroundColor: '#9a3412' }}>
            {enviando ? '⏳ Guardando…' : 'Registrar la baja'}
          </button>
        </Modal>
      )}

      {traspaso && (
        <Modal titulo="↪ Traspasar" onCerrar={() => setTraspaso(null)}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>{traspaso.bien.denominacion}</div>
          <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 12 }}>
            Desde {traspaso.bien.inventario} · {traspaso.bien.quedan} ud. · El jefe indicó: <strong>{traspaso.bien.revision.destino}</strong>
          </div>
          <Etiqueta>Inventario de destino</Etiqueta>
          <select value={traspaso.inventario_destino} onChange={e => setTraspaso(x => ({ ...x, inventario_destino: e.target.value }))} style={{ ...input, marginBottom: 10 }}>
            <option value="">— Elige —</option>
            {inventarios.filter(i => i.inventario !== traspaso.bien.inventario && (i.total > 0 || i.nuevo)).map(i => (
              <option key={i.inventario} value={i.inventario}>{i.inventario} · {i.departamento || 'Secretaría'}</option>
            ))}
          </select>
          <div style={{ fontSize: 12.5, color: '#6b7280', marginBottom: 16 }}>
            Se da de baja en el origen («Traspaso a …») y se crea el alta en el destino con la misma denominación y cantidad, fecha de hoy y la observación «Traspasado desde …».
          </div>
          <button onClick={traspasar} disabled={enviando} style={{ ...botonP, width: '100%', padding: 13, backgroundColor: '#1e40af' }}>
            {enviando ? '⏳ Guardando…' : 'Traspasar'}
          </button>
        </Modal>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// d) EXPORTAR
// ─────────────────────────────────────────────────────────────────────
const revisionTexto = b => {
  if (dadoDeBaja(b)) return 'Dado de baja';
  const r = b.revision;
  if (!r || !ESTADOS[r.estado]) return 'Sin revisar';
  return r.estado === 'traspasado' && r.destino ? `Traspasado: ${r.destino}` : ESTADOS[r.estado].corto;
};
const nombreSeguro = t => String(t).replace(/[^\p{L}\p{N}]+/gu, '-');

/** Descarga un CSV (punto y coma y BOM: Excel en español lo abre bien) */
function descargarCSV(bienes, curso, nombre) {
  const cab = ['Inventario', 'Departamento', 'Hoja', 'Nº orden', 'Denominación', 'Dependencia', 'Cantidad', 'Fecha alta',
    'Fecha baja', 'Motivo de la baja', 'Cantidad de baja', 'Unidades que quedan', `Revisión ${curso}`, 'Observaciones',
    'Propiedad', 'Cedido por', 'Cedido desde', 'Cedido hasta'];
  const esc = v => { const s = String(v ?? ''); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lineas = [cab, ...bienes.map(b => [
    b.inventario, b.departamento || 'Secretaría', `${b.hoja}. ${nombreHoja(b.hoja)}`, b.orden, unaLinea(b.denominacion), unaLinea(b.dependencia),
    b.cantidad, fechaAlta(b), fechaCorta(b.fecha_baja), b.motivo_baja, b.cantidad_baja || 0, b.quedan, revisionTexto(b), b.observaciones,
    b.propiedad === 'cedido' ? 'Cedido' : 'Propio', b.cedente, fechaCorta(b.cesion_desde), fechaCorta(b.cesion_hasta),
  ])].map(f => f.map(esc).join(';'));
  const blob = new Blob(['﻿' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/**
 * Añade al PDF el Libro de Inventario: una sección por inventario y hoja.
 * titulos: nº de página → texto de cabecera (se rellena aquí).
 */
const esCedido = b => b.propiedad === 'cedido';

function libroEnPDF(doc, autoTable, todos, curso, titulos, empezarEnPaginaNueva) {
  const alto = doc.internal.pageSize.getHeight();
  // El Libro es del patrimonio del centro: los cedidos van en el anexo aparte
  const bienes = todos.filter(b => !esCedido(b));
  const porInv = {};
  for (const b of bienes) (porInv[b.inventario] ||= []).push(b);
  const nombres = Object.keys(porInv).sort((a, b) => a.localeCompare(b, 'es'));
  nombres.forEach((nombre, i) => {
    if (i > 0 || empezarEnPaginaNueva) doc.addPage();
    const cab = `Inventario de ${nombre} · Revisión ${curso}`;
    let y = 24;
    for (const h of HOJAS) {
      const deHoja = porInv[nombre].filter(b => b.hoja === h.n).sort((a, b) => a.orden - b.orden);
      if (!deHoja.length) continue;
      if (y > alto - 40) { doc.addPage(); y = 24; }
      titulos[doc.getCurrentPageInfo().pageNumber] = cab;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(124, 45, 18);
      doc.text(`Hoja ${h.n} · ${h.label}`, 10, y);
      autoTable(doc, {
        startY: y + 2,
        margin: { left: 10, right: 10, top: 22, bottom: 20 },
        head: [['Nº orden', 'Denominación', 'Dependencia', 'Cantidad', 'Fecha alta', 'Fecha baja', 'Motivo de la baja', 'Cant. baja', 'Quedan', `Revisión ${curso}`]],
        body: deHoja.map(b => [
          b.orden, unaLinea(b.denominacion), unaLinea(b.dependencia), b.cantidad ?? '', fechaAlta(b),
          fechaCorta(b.fecha_baja), b.motivo_baja || '', b.cantidad_baja || '', b.quedan ?? '', revisionTexto(b),
        ]),
        styles: { fontSize: 7.5, cellPadding: 1.4, overflow: 'linebreak', valign: 'top' },
        headStyles: { fillColor: [124, 45, 18], textColor: 255, fontSize: 7.5 },
        alternateRowStyles: { fillColor: [255, 247, 237] },
        columnStyles: {
          0: { cellWidth: 14, halign: 'right' }, 1: { cellWidth: 82 }, 2: { cellWidth: 34 }, 3: { cellWidth: 15, halign: 'right' },
          4: { cellWidth: 18 }, 5: { cellWidth: 18 }, 6: { cellWidth: 40 }, 7: { cellWidth: 14, halign: 'right' },
          8: { cellWidth: 14, halign: 'right' }, 9: { cellWidth: 28 },
        },
        didDrawPage: () => { titulos[doc.getCurrentPageInfo().pageNumber] = cab; },
      });
      y = doc.lastAutoTable.finalY + 10;
    }
  });
}

/**
 * Anexo: bienes cedidos (no son propiedad del centro). Devuelve si ha
 * añadido algo. nuevaPagina=false cuando el documento aún está vacío.
 */
function anexoCedidos(doc, autoTable, todos, curso, titulos, nuevaPagina = true) {
  const cedidos = todos.filter(esCedido)
    .sort((a, b) => a.inventario.localeCompare(b.inventario, 'es') || a.hoja - b.hoja || a.orden - b.orden);
  if (!cedidos.length) return false;
  if (nuevaPagina) doc.addPage();
  const cab = `Anexo · Bienes cedidos · Revisión ${curso}`;
  titulos[doc.getCurrentPageInfo().pageNumber] = cab;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(109, 40, 217);
  doc.text('Anexo · Bienes cedidos (no son propiedad del centro)', 10, 26);
  autoTable(doc, {
    startY: 30, margin: { left: 10, right: 10, top: 22, bottom: 20 },
    head: [['Inventario', 'Hoja', 'Nº', 'Denominación', 'Dependencia', 'Cant.', 'Cedido por', 'Desde', 'Hasta', 'Situación', `Revisión ${curso}`]],
    body: cedidos.map(b => [
      b.inventario, nombreHoja(b.hoja), b.orden, unaLinea(b.denominacion), unaLinea(b.dependencia), b.cantidad ?? '',
      b.cedente || '', fechaCorta(b.cesion_desde), fechaCorta(b.cesion_hasta),
      dadoDeBaja(b) ? `${b.motivo_baja || 'Baja'} (${fechaCorta(b.fecha_baja)})` : 'En el centro', revisionTexto(b),
    ]),
    styles: { fontSize: 7.5, cellPadding: 1.4, overflow: 'linebreak', valign: 'top' },
    headStyles: { fillColor: [109, 40, 217], textColor: 255, fontSize: 7.5 },
    alternateRowStyles: { fillColor: [245, 243, 255] },
    columnStyles: {
      0: { cellWidth: 30 }, 1: { cellWidth: 24 }, 2: { cellWidth: 10, halign: 'right' }, 3: { cellWidth: 62 }, 4: { cellWidth: 26 },
      5: { cellWidth: 11, halign: 'right' }, 6: { cellWidth: 34 }, 7: { cellWidth: 17 }, 8: { cellWidth: 17 }, 9: { cellWidth: 24 }, 10: { cellWidth: 22 },
    },
    didDrawPage: () => { titulos[doc.getCurrentPageInfo().pageNumber] = cab; },
  });
  return true;
}

/** Cabecera y pie en todas las páginas */
function cabecerasYPies(doc, titulos, pieFirma = true) {
  const ancho = doc.internal.pageSize.getWidth();
  const alto = doc.internal.pageSize.getHeight();
  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(40, 40, 40);
    doc.text(`IES Gregorio Prieto · Valdepeñas · ${titulos[p] || ''}`, 10, 13);
    doc.setDrawColor(124, 45, 18); doc.setLineWidth(0.4); doc.line(10, 16, ancho - 10, 16);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(90, 90, 90);
    if (pieFirma) doc.text('Revisado por: ______________________________     Fecha: ______________', 10, alto - 8);
    doc.text(`Página ${p} de ${total}`, ancho - 10, alto - 8, { align: 'right' });
  }
}

async function nuevoPDF() {
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  return { doc: new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }), autoTable };
}

/**
 * INFORME DE CIERRE para la Delegación: resumen por inventario, altas y
 * bajas del año, y el Libro completo con la columna de esa revisión.
 */
async function informeCierre(campana, bienes) {
  const { doc, autoTable } = await nuevoPDF();
  const anio = /^\d{4}$/.test(campana.nombre) ? campana.nombre : '';
  const titulos = {};
  const cab = `Informe de inventario · Revisión ${campana.nombre}`;
  const cierre = campana.cerrada_at ? new Date(campana.cerrada_at).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' }) : '';

  // 1. Portada y resumen
  titulos[1] = cab;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.setTextColor(124, 45, 18);
  doc.text(`Inventario del centro · Revisión ${campana.nombre}`, 10, 30);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor(40, 40, 40);
  doc.text(`Cerrada el ${cierre}${campana.cerrada_por_nombre ? ` por ${campana.cerrada_por_nombre}` : ''}.`, 10, 38);
  const enUso = bienes.filter(b => !dadoDeBaja(b));
  const revisados = enUso.filter(b => b.revision && ESTADOS[b.revision.estado]);
  const altas = anio ? bienes.filter(b => String(b.fecha_alta || '').startsWith(anio)) : [];
  const bajas = anio ? bienes.filter(b => String(b.fecha_baja || '').startsWith(anio)) : [];
  const cedidosEnUso = enUso.filter(esCedido).length;
  doc.text(`Bienes en uso: ${enUso.length} · Revisados: ${revisados.length} (${enUso.length ? Math.round(revisados.length * 100 / enUso.length) : 0} %)` +
    (anio ? ` · Altas en ${anio}: ${altas.length} · Bajas en ${anio}: ${bajas.length}` : '') +
    (cedidosEnUso ? ` · Cedidos (no propios): ${cedidosEnUso}, en el anexo` : ''), 10, 45);

  const porInv = {};
  for (const b of bienes) (porInv[b.inventario] ||= []).push(b);
  const filas = Object.keys(porInv).sort((a, b) => a.localeCompare(b, 'es')).map(nombre => {
    const lista = porInv[nombre];
    const uso = lista.filter(b => !dadoDeBaja(b));
    const cuenta = k => uso.filter(b => b.revision?.estado === k).length;
    const rev = uso.filter(b => b.revision && ESTADOS[b.revision.estado]).length;
    return [nombre, lista[0].departamento || 'Secretaría', uso.length, rev,
      cuenta('correcto'), cuenta('averiado'), cuenta('baja'), cuenta('no_esta'), cuenta('traspasado'),
      uso.length ? `${Math.round(rev * 100 / uso.length)} %` : '-',
      anio ? lista.filter(b => String(b.fecha_alta || '').startsWith(anio)).length : '',
      anio ? lista.filter(b => String(b.fecha_baja || '').startsWith(anio)).length : ''];
  });
  autoTable(doc, {
    startY: 52, margin: { left: 10, right: 10, top: 22, bottom: 20 },
    head: [['Inventario', 'Departamento', 'En uso', 'Revisados', 'Correcto', 'Averiado', 'Para baja', 'No está', 'Traspasado', '% revisado', 'Altas', 'Bajas']],
    body: filas,
    styles: { fontSize: 8.5, cellPadding: 1.6 },
    headStyles: { fillColor: [124, 45, 18], textColor: 255 },
    columnStyles: Object.fromEntries([2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(i => [i, { halign: 'right' }])),
    didDrawPage: () => { titulos[doc.getCurrentPageInfo().pageNumber] = cab; },
  });

  // 2. Altas del año
  const tablaSimple = (titulo, head, body, anchos) => {
    doc.addPage();
    titulos[doc.getCurrentPageInfo().pageNumber] = cab;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(124, 45, 18);
    doc.text(titulo, 10, 26);
    autoTable(doc, {
      startY: 30, margin: { left: 10, right: 10, top: 22, bottom: 20 },
      head: [head], body: body.length ? body : [[{ content: 'Ninguna', colSpan: head.length }]],
      styles: { fontSize: 8, cellPadding: 1.4, overflow: 'linebreak' },
      headStyles: { fillColor: [124, 45, 18], textColor: 255 },
      columnStyles: anchos,
      didDrawPage: () => { titulos[doc.getCurrentPageInfo().pageNumber] = cab; },
    });
  };
  if (anio) {
    const orden = (a, b) => a.inventario.localeCompare(b.inventario, 'es') || a.hoja - b.hoja || a.orden - b.orden;
    tablaSimple(`Altas en ${anio}`, ['Inventario', 'Hoja', 'Nº', 'Denominación', 'Dependencia', 'Cantidad', 'Fecha alta'],
      [...altas].sort(orden).map(b => [b.inventario, nombreHoja(b.hoja), b.orden, unaLinea(b.denominacion), unaLinea(b.dependencia), b.cantidad, fechaAlta(b)]),
      { 0: { cellWidth: 40 }, 1: { cellWidth: 34 }, 2: { cellWidth: 12, halign: 'right' }, 3: { cellWidth: 110 }, 4: { cellWidth: 40 }, 5: { cellWidth: 16, halign: 'right' }, 6: { cellWidth: 25 } });
    tablaSimple(`Bajas en ${anio}`, ['Inventario', 'Hoja', 'Nº', 'Denominación', 'Fecha baja', 'Motivo', 'Cant. baja', 'Quedan'],
      [...bajas].sort(orden).map(b => [b.inventario, nombreHoja(b.hoja), b.orden, unaLinea(b.denominacion), fechaCorta(b.fecha_baja), b.motivo_baja || '', b.cantidad_baja || '', b.quedan ?? '']),
      { 0: { cellWidth: 36 }, 1: { cellWidth: 30 }, 2: { cellWidth: 12, halign: 'right' }, 3: { cellWidth: 85 }, 4: { cellWidth: 20 }, 5: { cellWidth: 60 }, 6: { cellWidth: 17, halign: 'right' }, 7: { cellWidth: 17, halign: 'right' } });
  }

  // 3. El Libro completo con la columna de esta revisión, y el anexo de cedidos
  libroEnPDF(doc, autoTable, bienes, campana.nombre, titulos, true);
  anexoCedidos(doc, autoTable, bienes, campana.nombre, titulos, true);
  cabecerasYPies(doc, titulos);
  doc.save(`informe-inventario-revision-${nombreSeguro(campana.nombre)}.pdf`);
}

function Exportar({ inventarios, curso, avisar }) {
  const [inv, setInv] = useState(inventarios[0]?.inventario || '*');
  const [trabajando, setTrabajando] = useState('');

  async function datos() {
    const d = await leer(`accion=exportar&inventario=${encodeURIComponent(inv)}`);
    return d?.bienes || [];
  }
  const nombreArchivo = ext => `inventario-${inv === '*' ? 'centro' : nombreSeguro(inv)}-${hoyMadrid()}.${ext}`;

  async function pdf() {
    setTrabajando('pdf');
    try {
      const bienes = await datos();
      if (!bienes.length) return avisar('Ese inventario no tiene bienes.');
      const { doc, autoTable } = await nuevoPDF();
      const titulos = {};
      const propios = bienes.filter(b => !esCedido(b)).length;
      libroEnPDF(doc, autoTable, bienes, curso, titulos, false);
      anexoCedidos(doc, autoTable, bienes, curso, titulos, propios > 0);
      cabecerasYPies(doc, titulos);
      doc.save(nombreArchivo('pdf'));
    } catch (e) { avisar(e.message); }
    finally { setTrabajando(''); }
  }

  async function csv() {
    setTrabajando('csv');
    try {
      const bienes = await datos();
      if (!bienes.length) return avisar('Ese inventario no tiene bienes.');
      descargarCSV(bienes, curso, nombreArchivo('csv'));
    } catch (e) { avisar(e.message); }
    finally { setTrabajando(''); }
  }

  return (
    <div style={{ ...tarjeta, maxWidth: 620, margin: '0 auto' }}>
      <div style={{ fontSize: 16, fontWeight: 800, color: COLOR, marginBottom: 6 }}>🖨️ Libro de Inventario</div>
      <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 14 }}>
        El Libro tal como está hoy: PDF horizontal con una sección por hoja. El CSV abre en Excel con todos los datos. El informe de cierre para la Delegación está en «Cierre y archivo».
      </div>
      <Etiqueta>Inventario</Etiqueta>
      <select value={inv} onChange={e => setInv(e.target.value)} style={{ ...input, marginBottom: 16 }}>
        <option value="*">📚 Todos los inventarios del centro</option>
        {inventarios.map(i => <option key={i.inventario} value={i.inventario}>{i.inventario} · {i.departamento || 'Secretaría'}</option>)}
      </select>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button onClick={pdf} disabled={!!trabajando} style={{ ...botonP, flex: 1, padding: 13 }}>
          {trabajando === 'pdf' ? '⏳ Generando…' : '📄 Descargar PDF'}
        </button>
        <button onClick={csv} disabled={!!trabajando} style={{ ...botonP, flex: 1, padding: 13, backgroundColor: VERDE }}>
          {trabajando === 'csv' ? '⏳ Generando…' : '📊 Descargar CSV'}
        </button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
function Modal({ titulo, onCerrar, children }) {
  return (
    <div onClick={onCerrar} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.45)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 }}>
      <div onClick={e => e.stopPropagation()} style={{ backgroundColor: 'white', width: '100%', maxWidth: 480, borderRadius: 14, padding: 18, maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ fontSize: 17, fontWeight: 800, color: COLOR }}>{titulo}</div>
          <button onClick={onCerrar} style={mini}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

const Etiqueta = ({ children }) => <div style={{ fontSize: 12.5, fontWeight: 700, color: '#374151', marginBottom: 5 }}>{children}</div>;
const tarjeta = { backgroundColor: 'white', borderRadius: 12, padding: 16, marginBottom: 12, boxShadow: '0 1px 6px rgba(0,0,0,0.06)' };
const input = { width: '100%', padding: '10px 11px', borderRadius: 8, border: '1.5px solid #d1d5db', fontSize: 14.5, fontFamily: 'inherit', boxSizing: 'border-box', backgroundColor: 'white' };
const botonP = { padding: '10px 16px', borderRadius: 8, border: 'none', backgroundColor: COLOR, color: 'white', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' };
const mini = { padding: '6px 10px', borderRadius: 7, border: '1.5px solid #e5e7eb', backgroundColor: 'white', color: '#4b5563', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' };
const th = { padding: '9px 8px', fontWeight: 700, fontSize: 12.5, whiteSpace: 'nowrap' };
const thN = { ...th, textAlign: 'right' };
const td = { padding: '8px' };
const tdN = { ...td, textAlign: 'right' };

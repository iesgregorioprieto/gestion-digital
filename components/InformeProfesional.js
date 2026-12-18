'use client';

/**
 * PARTE DE TRABAJO PARA EL PROFESIONAL (decidido por Luis Javier, 10/12/2026)
 *
 * Las reparaciones de cada sección (cristales, electricidad,
 * carpintería...) se encargan a profesionales de fuera. Esta pestaña
 * saca, por sección, un informe que les sirve de guía:
 *   1. El recorrido: qué edificios, plantas y estancias tienen trabajo.
 *   2. El checklist: cada actuación con su sitio exacto, lo que hay que
 *      hacer y la foto, con casillas «Hecho» / «No se pudo» y espacio
 *      para observaciones.
 *   3. Firmas del profesional y del centro.
 * Antes de imprimir, secretaría repasa los avisos y corrige los que
 * estén en otro oficio o mal situados (✏️). Con la hoja de vuelta,
 * marca aquí de golpe las resueltas.
 *
 * Solo salen las incidencias sin resolver (pendientes y en proceso).
 * El orden es el del recorrido (edificio → planta → estancia → llegada)
 * y la numeración es la misma en la hoja y en la lista de abajo.
 */

import { useState } from 'react';
import { SECCIONES, tipoDeIncidencia } from '@/lib/tiposMantenimiento';
import { EDIFICIOS, PLANTAS } from '@/lib/edificios';
import EditorAviso from '@/components/EditorAviso';
import { crearParteRellenable, nombreParte } from '@/lib/parteRellenable';

const azul = '#1e3a5f';
const ESTADO_TXT = { pendiente: 'Pendiente', en_proceso: 'En proceso', resuelta: 'Resuelta' };

function esc(t) {
  return String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fechaCorta(f) {
  return f ? new Date(f).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '';
}

/**
 * Dónde está una incidencia: sale del código de aula de la estancia
 * (A110 → Edificio A, 1ª planta). Las zonas comunes (Pasillo, Baños,
 * Patio...) no tienen código y van al final, en «Zonas comunes».
 */
export function lugarDe(inc) {
  const m = String(inc?.estancia || '').toUpperCase().replace(/\s+/g, ' ').match(/\b([A-Z])\s?(\d)(\d\d)\b/);
  if (m && EDIFICIOS[m[1]]) {
    const letra = m[1];
    const nPlanta = +m[2];
    return {
      clave: `${letra}${nPlanta}`,
      orden: `${letra}${m[2]}${m[3]}`,
      titulo: `Edificio ${letra} · ${EDIFICIOS[letra].nombre} · ${PLANTAS[nPlanta] || `planta ${nPlanta}`}`,
      color: EDIFICIOS[letra].color,
    };
  }
  return { clave: 'zz', orden: `zz${String(inc?.estancia || '').toLowerCase()}`, titulo: 'Zonas comunes y otros espacios', color: '#cbd5e1' };
}

const fechaMs = (i) => (i.created_at ? new Date(i.created_at).getTime() : 0);

/** Incidencias sin resolver de una sección, en el orden del recorrido. */
export function actuacionesDe(incidencias, seccionId) {
  return incidencias
    .filter(i => i.estado !== 'resuelta' && tipoDeIncidencia(i).id === seccionId)
    .map(i => ({ inc: i, lugar: lugarDe(i) }))
    .sort((a, b) => a.lugar.orden.localeCompare(b.lugar.orden, 'es', { numeric: true })
      || String(a.inc.estancia || '').localeCompare(String(b.inc.estancia || ''), 'es', { numeric: true })
      || fechaMs(a.inc) - fechaMs(b.inc))
    .map((x, n) => ({ ...x, n: n + 1 }));
}

/** Agrupa las actuaciones (ya ordenadas) por edificio y planta. */
function porBloques(acts) {
  const bloques = [];
  for (const a of acts) {
    let b = bloques[bloques.length - 1];
    if (!b || b.clave !== a.lugar.clave) { b = { ...a.lugar, items: [] }; bloques.push(b); }
    b.items.push(a);
  }
  return bloques;
}

function paginaSeccion(sec, acts, op, primera) {
  const bloques = porBloques(acts);
  const nEstancias = new Set(acts.map(a => a.inc.estancia)).size;
  const hoy = new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });

  const recorrido = bloques.map(b => {
    const cuenta = {};
    for (const a of b.items) cuenta[a.inc.estancia || '—'] = (cuenta[a.inc.estancia || '—'] || 0) + 1;
    const estancias = Object.entries(cuenta).map(([e, n]) => `${esc(e)}${n > 1 ? ` <span class="x">×${n}</span>` : ''}`).join(' · ');
    const nums = b.items.map(a => a.n);
    const rango = nums.length > 1 ? `${nums[0]}–${nums[nums.length - 1]}` : `${nums[0]}`;
    return `<tr>
      <td><span class="punto" style="background:${b.color}"></span>${esc(b.titulo)}</td>
      <td>${estancias}</td>
      <td class="c">${b.items.length}</td>
      <td class="c">${rango}</td>
      <td class="c"><span class="caja peq"></span></td>
    </tr>`;
  }).join('');

  const filas = bloques.map(b => `
    <tr class="bloque"><td colspan="${op.fotos ? 5 : 4}" style="border-left:8px solid ${b.color}">📍 ${esc(b.titulo)}</td></tr>
    ${b.items.map(({ inc, n }) => `
      <tr class="act">
        <td class="c-n">${n}</td>
        <td class="c-sitio"><b>${esc(inc.estancia)}</b>${inc.ubicacion_exacta ? `<div class="ubi">${esc(inc.ubicacion_exacta)}</div>` : ''}<div class="meta">Aviso: ${esc(fechaCorta(inc.created_at))}${inc.estado === 'en_proceso' ? ' · en proceso' : ''}</div></td>
        <td class="c-que">${esc(inc.descripcion)}${inc.comentario_secretario ? `<div class="nota">Nota del centro: ${esc(inc.comentario_secretario)}</div>` : ''}<div class="obs">Observaciones:</div></td>
        ${op.fotos ? `<td class="c-foto">${inc.foto_url ? `<img src="${esc(inc.foto_url)}" alt="">` : '<span class="sinfoto">sin foto</span>'}</td>` : ''}
        <td class="c-check">
          <div><span class="caja"></span> Hecho</div>
          <div><span class="caja"></span> No se pudo</div>
          <div><span class="caja"></span> Falta material</div>
        </td>
      </tr>`).join('')}`).join('');

  return `
  <section class="${primera ? '' : 'salto'}">
    <div class="cab">
      <div class="centro">IES Gregorio Prieto · Valdepeñas · Mantenimiento</div>
      <h1>${esc(sec.emoji)} ${esc(sec.label)} · Parte de trabajo</h1>
      <div class="sub">Emitido el ${esc(hoy)} · <b>${acts.length}</b> actuaci${acts.length === 1 ? 'ón' : 'ones'} en <b>${nEstancias}</b> estancia${nEstancias === 1 ? '' : 's'}</div>
    </div>

    <table class="datos"><tr>
      <td><span class="et">Empresa / profesional</span>${op.empresa ? esc(op.empresa) : '&nbsp;'}</td>
      <td style="width:26%"><span class="et">Fecha de la visita</span>${op.fechaVisita ? esc(new Date(op.fechaVisita + 'T12:00').toLocaleDateString('es-ES')) : '____ / ____ / ________'}</td>
      <td style="width:26%"><span class="et">Contacto en el centro</span>Secretaría y Conserjería</td>
    </tr></table>

    <div class="instr">
      <b>Cómo usar esta hoja:</b> siga el recorrido por edificios y plantas. Al terminar cada actuación marque
      <b>Hecho</b>; si no ha podido hacerla, marque <b>No se pudo</b> o <b>Falta material</b> y explique el motivo en
      Observaciones. Al acabar, firme la hoja y entréguela en Conserjería o Secretaría.
      ${op.indicaciones ? `<div class="indic"><b>Indicaciones del centro:</b> ${esc(op.indicaciones)}</div>` : ''}
    </div>

    <h2>1 · Recorrido</h2>
    <table class="recorrido">
      <thead><tr><th>Edificio y planta</th><th>Estancias</th><th class="c">Cuántas</th><th class="c">Nº en la lista</th><th class="c">Visto</th></tr></thead>
      <tbody>${recorrido}</tbody>
    </table>

    <h2>2 · Checklist de actuaciones</h2>
    <table class="lista">
      <thead><tr>
        <th class="c-n">Nº</th><th class="c-sitio">Dónde</th><th>Qué hay que hacer</th>${op.fotos ? '<th class="c-foto">Foto</th>' : ''}<th class="c-check">Resultado</th>
      </tr></thead>
      <tbody>${filas}</tbody>
    </table>

    <div class="cierre">
      <div class="tot">Realizadas: ______ de ${acts.length} &nbsp;·&nbsp; Pendientes: ______</div>
      <div class="obsg">Observaciones generales:</div>
      <div class="firmas">
        <div><div class="linea"></div>Profesional / empresa · firma, nombre y fecha</div>
        <div><div class="linea"></div>Recibido por el centro · firma y fecha</div>
      </div>
    </div>
  </section>`;
}

/**
 * Abre la ventana de impresión con el parte de una o varias secciones.
 * Devuelve false si no hay nada que imprimir o el navegador bloquea la ventana.
 */
export function imprimirParteProfesional(incidencias, seccionIds, op = {}) {
  const opciones = { fotos: true, empresa: '', fechaVisita: '', indicaciones: '', ...op };
  const partes = seccionIds
    .map(id => ({ sec: SECCIONES.find(s => s.id === id), acts: actuacionesDe(incidencias, id) }))
    .filter(p => p.sec && p.acts.length);
  if (!partes.length) return 'vacio';

  const cuerpo = partes.map((p, i) => paginaSeccion(p.sec, p.acts, opciones, i === 0)).join('');
  const titulo = partes.length === 1 ? `Parte de trabajo · ${partes[0].sec.label}` : 'Partes de trabajo · Mantenimiento';

  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8">
    <title>${esc(titulo)}</title>
    <style>
      @page { size: A4 portrait; margin: 11mm; }
      * { box-sizing: border-box; }
      body { font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; color: #111; margin: 0; font-size: 10pt; }
      .salto { page-break-before: always; break-before: page; }
      .cab { border-bottom: 3px solid ${azul}; padding-bottom: 5px; margin-bottom: 8px; }
      .centro { font-size: 8.5pt; color: #555; text-transform: uppercase; letter-spacing: .05em; }
      h1 { font-size: 17pt; margin: 2px 0; color: ${azul}; }
      h2 { font-size: 11.5pt; color: ${azul}; margin: 12px 0 5px; }
      .sub { font-size: 9.5pt; color: #444; }
      table { width: 100%; border-collapse: collapse; }
      th, td { border: 1px solid #999; padding: 5px 6px; vertical-align: top; text-align: left; }
      th { background: #e8eef5; font-size: 9pt; }
      .c { text-align: center; }
      .datos td { height: 34px; font-size: 10pt; }
      .et { display: block; font-size: 7.5pt; color: #666; text-transform: uppercase; letter-spacing: .04em; margin-bottom: 2px; }
      .instr { font-size: 9pt; color: #333; margin: 8px 0 2px; padding: 6px 8px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 4px; }
      .indic { margin-top: 4px; }
      .recorrido td { font-size: 9.5pt; }
      .punto { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 6px; vertical-align: middle; border: 1px solid #666; }
      .x { color: #666; font-size: 8.5pt; }
      tr { page-break-inside: avoid; break-inside: avoid; }
      tr.bloque td { background: #f1f5f9; font-weight: 700; color: ${azul}; font-size: 10pt; }
      .c-n { width: 30px; text-align: center; font-weight: 800; font-size: 11pt; }
      .c-sitio { width: 21%; }
      .ubi { font-size: 9pt; margin-top: 2px; }
      .meta { font-size: 7.5pt; color: #777; margin-top: 3px; }
      .nota { font-size: 8.5pt; color: #444; margin-top: 3px; font-style: italic; }
      .obs { font-size: 8pt; color: #888; margin-top: 6px; border-top: 1px dotted #bbb; padding-top: 2px; min-height: 30px; }
      .c-foto { width: 92px; text-align: center; }
      .c-foto img { max-width: 84px; max-height: 84px; object-fit: cover; border-radius: 3px; border: 1px solid #ccc; }
      .sinfoto { font-size: 7.5pt; color: #aaa; }
      .c-check { width: 108px; font-size: 9pt; white-space: nowrap; }
      .c-check div { margin: 2px 0 5px; }
      .caja { display: inline-block; width: 15px; height: 15px; border: 1.8px solid #111; border-radius: 2px; vertical-align: -3px; margin-right: 4px; }
      .caja.peq { width: 14px; height: 14px; margin: 0; }
      .cierre { margin-top: 12px; page-break-inside: avoid; break-inside: avoid; }
      .tot { font-weight: 700; font-size: 10.5pt; }
      .obsg { margin-top: 8px; font-size: 9pt; color: #555; border: 1px solid #bbb; min-height: 50px; padding: 4px 6px; }
      .firmas { display: flex; gap: 30px; margin-top: 26px; font-size: 9pt; color: #444; }
      .firmas > div { flex: 1; }
      .linea { border-bottom: 1px solid #111; height: 40px; margin-bottom: 4px; }
    </style></head><body>${cuerpo}
    <script>window.onload = function () { setTimeout(function () { window.print(); }, 400); };<\/script>
    </body></html>`;

  const w = window.open('', '_blank');
  if (!w) return 'bloqueada';
  w.document.open();
  w.document.write(html);
  w.document.close();
  return 'ok';
}

export default function InformeProfesional({ incidencias, onActualizado, onCambio, avisar, seccionInicial }) {
  const [seccion, setSeccion] = useState(seccionInicial || '');
  const [empresa, setEmpresa] = useState('');
  const [fechaVisita, setFechaVisita] = useState('');
  const [indicaciones, setIndicaciones] = useState('');
  const [fotos, setFotos] = useState(true);
  const [marcadas, setMarcadas] = useState({});
  const [guardando, setGuardando] = useState(false);
  const [editando, setEditando] = useState(null);
  const [generando, setGenerando] = useState(false);

  const conTrabajo = SECCIONES
    .map(sec => ({ sec, n: incidencias.filter(i => i.estado !== 'resuelta' && tipoDeIncidencia(i).id === sec.id).length }))
    .filter(x => x.n > 0);

  const visibles = seccion === 'todas' ? conTrabajo.map(x => x.sec.id) : (seccion ? [seccion] : []);
  const listas = visibles.map(id => ({ sec: SECCIONES.find(s => s.id === id), acts: actuacionesDe(incidencias, id) })).filter(l => l.acts.length);
  const nMarcadas = listas.flatMap(l => l.acts).filter(a => marcadas[a.inc.id]).length;

  function elegir(id) { setSeccion(id); setMarcadas({}); setEditando(null); }

  function imprimir() {
    const r = imprimirParteProfesional(incidencias, visibles, { fotos, empresa: empresa.trim(), fechaVisita, indicaciones: indicaciones.trim() });
    if (r === 'bloqueada') avisar?.('❌ El navegador ha bloqueado la ventana de impresión. Permite las ventanas emergentes.', 'error');
    if (r === 'vacio') avisar?.('No hay actuaciones pendientes en esa sección.', 'error');
  }

  async function descargarRellenable() {
    setGenerando(true);
    try {
      const { bytes, sinFoto } = await crearParteRellenable(listas, { fotos, empresa: empresa.trim(), fechaVisita, indicaciones: indicaciones.trim() });
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = nombreParte(listas);
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      if (sinFoto) avisar?.(`⚠️ PDF descargado, pero ${sinFoto} adjunto${sinFoto === 1 ? '' : 's'} no se ha${sinFoto === 1 ? '' : 'n'} podido incluir (puede que no sea${sinFoto === 1 ? '' : 'n'} una foto).`, 'error');
    } catch (e) {
      avisar?.(`❌ No se ha podido crear el PDF: ${e?.message || 'error'}`, 'error');
    } finally {
      setGenerando(false);
    }
  }

  async function guardarResueltas() {
    const ids = listas.flatMap(l => l.acts).filter(a => marcadas[a.inc.id]).map(a => a.inc.id);
    if (!ids.length) return;
    if (!confirm(`¿Marcar ${ids.length} actuaci${ids.length === 1 ? 'ón' : 'ones'} como resuelta${ids.length === 1 ? '' : 's'}? Se avisará a quien dio cada aviso.`)) return;
    setGuardando(true);
    try {
      const r = await fetch('/api/solicitudes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tabla: 'mantenimiento', accion: 'resolver_varios', datos: { ids } }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) {
        avisar?.(`❌ No se han podido marcar: ${j.error || 'error'}`, 'error');
      } else {
        avisar?.(`✅ ${j.n} marcada${j.n === 1 ? '' : 's'} como resuelta${j.n === 1 ? '' : 's'}`, 'ok');
        setMarcadas({});
        onActualizado?.();
      }
    } finally {
      setGuardando(false);
    }
  }

  const chip = (activo) => ({
    padding: '7px 12px', borderRadius: 20, fontSize: 13, fontWeight: 600, cursor: 'pointer',
    border: `1.5px solid ${activo ? azul : '#d1d5db'}`,
    backgroundColor: activo ? azul : 'white', color: activo ? 'white' : '#374151',
  });
  const campo = { width: '100%', padding: '8px 10px', borderRadius: 7, border: '1.5px solid #ddd', fontSize: 13, boxSizing: 'border-box', fontFamily: 'inherit' };
  const caja = { backgroundColor: 'white', borderRadius: 12, padding: 16, marginBottom: 14, boxShadow: '0 1px 4px rgba(0,0,0,0.08)' };

  return (
    <div>
      <div style={caja}>
        <div style={{ fontSize: 13, color: '#475569', marginBottom: 12, lineHeight: 1.5 }}>
          Parte de trabajo para la empresa o el profesional que viene a reparar: el recorrido por edificios y plantas y un checklist de cada actuación con su foto, para que marque lo que hace y lo firme.
        </div>

        <div style={{ fontWeight: 700, color: azul, marginBottom: 10 }}>1 · Elige la sección</div>
        {conTrabajo.length === 0 ? (
          <div style={{ color: '#888', fontSize: 14, marginBottom: 10 }}>No hay incidencias pendientes en ninguna sección. 🎉</div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
            {conTrabajo.map(({ sec, n }) => (
              <button key={sec.id} onClick={() => elegir(sec.id)} style={chip(seccion === sec.id)}>
                {sec.emoji} {sec.label} <span style={{ opacity: 0.75 }}>({n})</span>
              </button>
            ))}
            {conTrabajo.length > 1 && <button onClick={() => elegir('todas')} style={chip(seccion === 'todas')}>📋 Todas (un parte por sección)</button>}
          </div>
        )}

      </div>

      {listas.length > 0 && (
        <div style={caja}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
            <div>
              <div style={{ fontWeight: 700, color: azul }}>2 · Repasa los avisos</div>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>✏️ para cambiar de oficio o corregir el sitio antes de imprimir. Con el parte firmado de vuelta, marca la casilla de lo que ya está hecho.</div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setMarcadas(Object.fromEntries(listas.flatMap(l => l.acts).map(a => [a.inc.id, true])))} style={{ padding: '6px 12px', borderRadius: 7, border: '1.5px solid #d1d5db', backgroundColor: '#f8fafc', color: azul, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>☑️ Todas</button>
              <button onClick={() => setMarcadas({})} disabled={!nMarcadas} style={{ padding: '6px 12px', borderRadius: 7, border: '1.5px solid #d1d5db', backgroundColor: '#f8fafc', color: '#555', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>Quitar</button>
            </div>
          </div>

          {listas.map(({ sec, acts }) => {
            let bloqueAnterior = null;
            return (
              <div key={sec.id} style={{ marginBottom: 14 }}>
                <div style={{ fontWeight: 700, fontSize: 14, color: azul, padding: '6px 0', borderBottom: '1.5px solid #e2e8f0', marginBottom: 4 }}>{sec.emoji} {sec.label}</div>
                {acts.map(({ inc, lugar, n }) => {
                  const cabecera = lugar.clave !== bloqueAnterior;
                  bloqueAnterior = lugar.clave;
                  return (
                    <div key={inc.id}>
                      {cabecera && (
                        <div style={{ fontSize: 12, fontWeight: 700, color: '#475569', margin: '8px 0 2px', paddingLeft: 8, borderLeft: `5px solid ${lugar.color}` }}>📍 {lugar.titulo}</div>
                      )}
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6, borderBottom: '1px solid #f1f5f9' }}>
                      <label style={{ flex: 1, display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 6px', cursor: 'pointer', backgroundColor: marcadas[inc.id] ? '#ecfdf5' : 'transparent', borderRadius: 6 }}>
                        <input type="checkbox" checked={!!marcadas[inc.id]} onChange={e => setMarcadas(m => ({ ...m, [inc.id]: e.target.checked }))} style={{ width: 20, height: 20, marginTop: 1, flexShrink: 0 }} />
                        <span style={{ width: 26, fontWeight: 800, color: '#64748b', flexShrink: 0 }}>{n}</span>
                        <span style={{ flex: 1, fontSize: 13.5, color: '#333' }}>
                          <b style={{ color: azul }}>{inc.estancia}</b>{inc.ubicacion_exacta ? ` · ${inc.ubicacion_exacta}` : ''} — {inc.descripcion}
                          <span style={{ display: 'block', fontSize: 11.5, color: '#888' }}>{fechaCorta(inc.created_at)} · {ESTADO_TXT[inc.estado] || 'Pendiente'}</span>
                        </span>
                      </label>
                      <button onClick={() => setEditando(editando === inc.id ? null : inc.id)} title="Corregir oficio, sitio o descripción" style={{ marginTop: 6, padding: '5px 10px', borderRadius: 7, border: `1.5px solid ${editando === inc.id ? azul : '#d1d5db'}`, backgroundColor: editando === inc.id ? '#eef2f7' : 'white', color: azul, fontSize: 13, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>✏️</button>
                      </div>
                      {editando === inc.id && (
                        <EditorAviso inc={inc} avisar={avisar} onCerrar={() => setEditando(null)} onGuardado={(id, cambios) => { onCambio?.(id, cambios); if ('seccion' in cambios) setMarcadas(m => { const c = { ...m }; delete c[id]; return c; }); }} />
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}

          <button onClick={guardarResueltas} disabled={!nMarcadas || guardando} style={{ width: '100%', marginTop: 6, padding: 13, borderRadius: 9, border: 'none', backgroundColor: nMarcadas ? '#059669' : '#9ca3af', color: 'white', fontWeight: 700, fontSize: 15, cursor: nMarcadas ? 'pointer' : 'default' }}>
            {guardando ? 'Guardando…' : `✅ Marcar ${nMarcadas || ''} como resuelta${nMarcadas === 1 ? '' : 's'} (con el parte firmado)`}
          </button>
        </div>
      )}

      {listas.length > 0 && (
        <div style={caja}>
          <div style={{ fontWeight: 700, color: azul, marginBottom: 8 }}>3 · Datos del parte e imprimir <span style={{ fontWeight: 400, color: '#888', fontSize: 12 }}>(opcionales: si los dejas en blanco salen huecos para rellenar a mano)</span></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, marginBottom: 10 }}>
            <div>
              <label style={{ fontSize: 11, color: '#888', display: 'block', marginBottom: 4 }}>Empresa / profesional</label>
              <input value={empresa} onChange={e => setEmpresa(e.target.value)} placeholder="Ej.: Cristalería López" style={campo} />
            </div>
            <div>
              <label style={{ fontSize: 11, color: '#888', display: 'block', marginBottom: 4 }}>Fecha de la visita</label>
              <input type="date" value={fechaVisita} onChange={e => setFechaVisita(e.target.value)} style={campo} />
            </div>
          </div>
          <label style={{ fontSize: 11, color: '#888', display: 'block', marginBottom: 4 }}>Indicaciones para el profesional</label>
          <textarea value={indicaciones} onChange={e => setIndicaciones(e.target.value)} rows={2} placeholder="Ej.: Pedir las llaves en Conserjería. No trabajar en las aulas con clase; mejor a partir de las 14:30." style={{ ...campo, resize: 'vertical', marginBottom: 10 }} />
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#374151', marginBottom: 14, cursor: 'pointer' }}>
            <input type="checkbox" checked={fotos} onChange={e => setFotos(e.target.checked)} style={{ width: 18, height: 18 }} />
            Incluir la foto de cada aviso
          </label>

          <button onClick={imprimir} disabled={!listas.length} style={{ padding: '11px 18px', borderRadius: 9, border: 'none', backgroundColor: listas.length ? azul : '#9ca3af', color: 'white', fontWeight: 700, fontSize: 14, cursor: listas.length ? 'pointer' : 'default' }}>
            🖨️ Imprimir parte de trabajo
          </button>
          <button onClick={descargarRellenable} disabled={generando} style={{ marginLeft: 8, marginTop: 8, padding: '11px 18px', borderRadius: 9, border: `1.5px solid ${azul}`, backgroundColor: '#eef2f7', color: azul, fontWeight: 700, fontSize: 14, cursor: generando ? 'default' : 'pointer' }}>
            {generando ? '⏳ Preparando el PDF…' : '📝 Descargar PDF rellenable'}
          </button>
          <div style={{ fontSize: 12, color: '#6b7280', marginTop: 6 }}>
            Sale en A4 vertical. Desde la ventana de imprimir también puedes «Guardar como PDF» para mandarlo por correo.
            El <b>PDF rellenable</b> es para mandarlo al profesional: marca las casillas y escribe las observaciones en el móvil o el ordenador, lo guarda y te lo devuelve.
          </div>
        </div>
      )}
    </div>
  );
}

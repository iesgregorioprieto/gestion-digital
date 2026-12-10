'use client';
import { useState, useEffect, useMemo } from 'react';
import { REGIMENES, ASISTENCIAS, BAJAS, ESTADOS_ACCIDENTE, plazoAcercate } from '@/lib/accidentes';

/**
 * GESTIÓN E INFORMES DE ACCIDENTES — responsable de PRL y equipo directivo
 *
 * Cada parte con su plazo para ACÉRCATE (72 h, o inmediato si es grave),
 * el PDF con los datos que pide PRL para pasarlos a ACÉRCATE y el informe
 * general por fechas en PDF o CSV.
 */

const AZUL = '#1e3a5f';
const ROJO = '#b91c1c';

const fFecha = f => f ? f.split('-').reverse().join('/') : '';
const fHora = h => String(h || '').slice(0, 5);
const queEs = a => a.clase === 'incidente' ? 'Incidente' : 'Accidente';

function Chip({ estado }) {
  const e = ESTADOS_ACCIDENTE[estado] || ESTADOS_ACCIDENTE.comunicado;
  return (
    <span style={{ display:'inline-block', fontSize:12.5, fontWeight:800, padding:'3px 10px', borderRadius:999,
                   color:e.color, backgroundColor:e.bg, border:`1px solid ${e.borde}`, whiteSpace:'nowrap' }}>
      {e.emoji} {e.label}
    </span>
  );
}

function Plazo({ a }) {
  if (a.estado !== 'comunicado') return null;
  const p = plazoAcercate(a);
  if (p.inmediato) return <span style={{ fontSize:13, fontWeight:900, color:ROJO }}>⚠️ Grave: comunicar YA</span>;
  if (p.horasRestantes == null) return null;
  if (p.horasRestantes < 0) return <span style={{ fontSize:13, fontWeight:900, color:ROJO }}>⏰ Plazo vencido hace {-p.horasRestantes} h</span>;
  const color = p.horasRestantes <= 24 ? ROJO : '#b45309';
  return <span style={{ fontSize:13, fontWeight:800, color }}>⏳ Quedan {p.horasRestantes} h para ACÉRCATE</span>;
}

/** Filas de datos de un parte (las mismas para pantalla y PDF) */
function filasDe(a) {
  return [
    ['Tipo', `${queEs(a)}${a.grave ? ' · GRAVE' : ''}`],
    ['Nombre y apellidos', a.nombre],
    ['DNI / NIE', a.dni || '—'],
    ['Situación', REGIMENES[a.regimen]?.largo || '—'],
    ['Departamento', a.departamento || '—'],
    ['Antigüedad en el centro', a.antiguedad_centro != null ? `${a.antiguedad_centro} año${a.antiguedad_centro === 1 ? '' : 's'}` : '—'],
    ['Teléfono', a.telefono || '—'],
    ['Fecha y hora', `${fFecha(a.fecha)} a las ${fHora(a.hora)}`],
    ['Lugar', a.lugar],
    ['Descripción', a.descripcion],
    ['Asistencia sanitaria', ASISTENCIAS[a.asistencia]?.label || a.asistencia],
    ['Centro de asistencia', a.centro_asistencia || '—'],
    ['Baja', BAJAS[a.baja] || '—'],
  ];
}

async function fotoComoDataUrl(id, ruta) {
  const r = await fetch(`/api/accidentes?foto=${encodeURIComponent(ruta)}&id=${id}`);
  const j = await r.json();
  if (!j.url) return null;
  const b = await (await fetch(j.url)).blob();
  return new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(b); });
}

async function pdfDelParte(a) {
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setFontSize(9); doc.setTextColor(100);
  doc.text('IES Gregorio Prieto · Valdepeñas · Prevención de riesgos laborales', 14, 14);
  doc.setFontSize(16); doc.setTextColor(30, 58, 95);
  doc.text(`Parte de ${queEs(a).toLowerCase()} de trabajo`, 14, 23);
  doc.setFontSize(9); doc.setTextColor(100);
  doc.text(`Comunicado el ${new Date(a.created_at).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })}${a.creado_por_nombre ? ` por ${a.creado_por_nombre}` : ''}`, 14, 29);
  autoTable(doc, {
    startY: 33,
    body: filasDe(a),
    theme: 'grid',
    styles: { fontSize: 10, cellPadding: 2.5, valign: 'top' },
    columnStyles: { 0: { cellWidth: 52, fontStyle: 'bold', fillColor: [241, 245, 249] } },
  });
  let y = doc.lastAutoTable.finalY + 8;
  if ((a.fotos || []).length) {
    doc.setFontSize(11); doc.setTextColor(30, 58, 95);
    doc.text('Fotografías', 14, y); y += 4;
    let x = 14;
    for (const ruta of a.fotos) {
      const url = await fotoComoDataUrl(a.id, ruta).catch(() => null);
      if (!url) continue;
      const props = doc.getImageProperties(url);
      const w = 58, h = Math.min(58 * props.height / props.width, 80);
      if (y + h > 285) { doc.addPage(); y = 15; x = 14; }
      doc.addImage(url, 'JPEG', x, y, w, h);
      x += w + 5;
      if (x + w > 200) { x = 14; y += h + 5; }
    }
  }
  doc.save(`parte-${a.clase}-${a.fecha}-${a.nombre.replace(/[^\p{L}\d]+/gu, '_')}.pdf`);
}

async function informePDF(partes, desde, hasta) {
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFontSize(15); doc.setTextColor(30, 58, 95);
  doc.text('Informe de accidentes e incidentes de trabajo', 14, 16);
  doc.setFontSize(10); doc.setTextColor(100);
  const n = t => partes.filter(a => a.clase === t).length;
  doc.text(`IES Gregorio Prieto · ${desde ? fFecha(desde) : 'inicio'} – ${hasta ? fFecha(hasta) : 'hoy'} · ${n('accidente')} accidentes, ${n('incidente')} incidentes, ${partes.filter(a => a.baja === 'si').length} con baja`, 14, 22);
  autoTable(doc, {
    startY: 27,
    head: [['Fecha', 'Hora', 'Tipo', 'Nombre', 'Departamento', 'Lugar', 'Asistencia', 'Baja', 'Estado']],
    body: partes.map(a => [fFecha(a.fecha), fHora(a.hora), `${queEs(a)}${a.grave ? ' (grave)' : ''}`, a.nombre, a.departamento || '',
                           a.lugar, ASISTENCIAS[a.asistencia]?.label || '', BAJAS[a.baja] || '', ESTADOS_ACCIDENTE[a.estado]?.label || a.estado]),
    styles: { fontSize: 8.5, cellPadding: 1.8 },
    headStyles: { fillColor: [30, 58, 95] },
  });
  doc.save(`informe-accidentes-${desde || 'inicio'}-${hasta || 'hoy'}.pdf`);
}

function informeCSV(partes, desde, hasta) {
  const cab = ['Fecha', 'Hora', 'Tipo', 'Grave', 'Nombre', 'DNI', 'Situación', 'Departamento', 'Antigüedad centro', 'Lugar', 'Descripción', 'Asistencia', 'Centro asistencia', 'Baja', 'Estado', 'Registrado en ACÉRCATE', 'Notas'];
  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const filas = partes.map(a => [fFecha(a.fecha), fHora(a.hora), queEs(a), a.grave ? 'Sí' : 'No', a.nombre, a.dni, REGIMENES[a.regimen]?.label || '',
    a.departamento, a.antiguedad_centro, a.lugar, a.descripcion, ASISTENCIAS[a.asistencia]?.label || '', a.centro_asistencia, BAJAS[a.baja] || '',
    ESTADOS_ACCIDENTE[a.estado]?.label || a.estado, a.registrado_at ? new Date(a.registrado_at).toLocaleDateString('es-ES') : '', a.notas_gestion]);
  const csv = '﻿' + [cab, ...filas].map(f => f.map(esc).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const enl = document.createElement('a');
  enl.href = url; enl.download = `informe-accidentes-${desde || 'inicio'}-${hasta || 'hoy'}.csv`; enl.click();
  URL.revokeObjectURL(url);
}

function Detalle({ a, onCambio, onCerrar }) {
  const [notas, setNotas] = useState(a.notas_gestion || '');
  const [fotos, setFotos] = useState([]);
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let vivo = true;
    (async () => {
      const urls = [];
      for (const ruta of a.fotos || []) {
        const r = await fetch(`/api/accidentes?foto=${encodeURIComponent(ruta)}&id=${a.id}`);
        const j = await r.json().catch(() => ({}));
        if (j.url) urls.push(j.url);
      }
      if (vivo) setFotos(urls);
    })();
    return () => { vivo = false; };
  }, [a.id, a.fotos]);

  async function gestionar(datos, etiqueta) {
    setOcupado(etiqueta); setError('');
    try {
      const r = await fetch('/api/accidentes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'gestionar', id: a.id, datos }),
      });
      const j = await r.json();
      if (!r.ok || !j.ok) { setError(j.error || 'No se ha podido guardar'); return; }
      onCambio({ ...a, ...j.parte });
    } finally { setOcupado(''); }
  }

  const boton = (txt, datos, color = AZUL, relleno = false) => (
    <button key={txt} onClick={() => gestionar(datos, txt)} disabled={!!ocupado}
            style={{ padding:'9px 14px', borderRadius:8, fontWeight:700, fontSize:14, cursor:'pointer',
                     border:`1.5px solid ${color}`, backgroundColor: relleno ? color : 'white', color: relleno ? 'white' : color }}>
      {ocupado === txt ? 'Guardando…' : txt}
    </button>
  );

  return (
    <div style={{ display:'grid', gap:14 }}>
      <button onClick={onCerrar} style={{ justifySelf:'start', background:'none', border:'none', color:AZUL, fontWeight:700, cursor:'pointer', padding:0 }}>
        ← Todos los partes
      </button>
      <div style={{ display:'flex', flexWrap:'wrap', gap:10, alignItems:'center', justifyContent:'space-between' }}>
        <div>
          <div style={{ fontSize:20, fontWeight:900, color:'#0f172a' }}>{a.nombre}</div>
          <div style={{ color:'#475569', fontSize:14 }}>{queEs(a)} · {fFecha(a.fecha)} a las {fHora(a.hora)}</div>
        </div>
        <div style={{ display:'grid', gap:4, justifyItems:'end' }}><Chip estado={a.estado} /><Plazo a={a} /></div>
      </div>

      <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
        <button onClick={() => pdfDelParte(a)} style={{ padding:'9px 14px', borderRadius:8, fontWeight:800, fontSize:14, cursor:'pointer',
                border:'none', backgroundColor:ROJO, color:'white' }}>📄 PDF para ACÉRCATE</button>
        {a.estado === 'comunicado' && boton('Marcar registrado en ACÉRCATE', { estado: 'registrado' }, '#1d4ed8', true)}
        {a.estado === 'registrado' && boton('Cerrar', { estado: 'cerrado' }, '#166534', true)}
        {a.estado !== 'comunicado' && a.estado !== 'anulado' && boton('Volver a pendiente', { estado: 'comunicado' })}
        {a.estado === 'comunicado' && boton('Anular', { estado: 'anulado' }, '#4b5563')}
        {a.estado === 'anulado' && boton('Recuperar', { estado: 'comunicado' })}
      </div>

      <div style={{ backgroundColor:'white', border:'1px solid #e2e8f0', borderRadius:12, overflow:'hidden' }}>
        {filasDe(a).map(([k, v]) => (
          <div key={k} style={{ display:'grid', gridTemplateColumns:'minmax(120px, 190px) 1fr', borderBottom:'1px solid #f1f5f9' }}>
            <div style={{ padding:'8px 12px', backgroundColor:'#f8fafc', fontWeight:700, fontSize:13.5, color:'#475569' }}>{k}</div>
            <div style={{ padding:'8px 12px', fontSize:14.5, whiteSpace:'pre-wrap', color:'#0f172a' }}>{v}</div>
          </div>
        ))}
        <div style={{ padding:'8px 12px', fontSize:12.5, color:'#64748b' }}>
          Comunicado el {new Date(a.created_at).toLocaleString('es-ES', { timeZone:'Europe/Madrid' })}{a.creado_por_nombre ? ` por ${a.creado_por_nombre}` : ''}
          {a.registrado_at ? ` · en ACÉRCATE desde el ${new Date(a.registrado_at).toLocaleDateString('es-ES')}` : ''}
          {a.gestionado_por_nombre ? ` · último cambio: ${a.gestionado_por_nombre}` : ''}
        </div>
      </div>

      {fotos.length > 0 && (
        <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
          {fotos.map((u, i) => (
            <a key={i} href={u} target="_blank" rel="noopener noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt={`Foto ${i + 1}`} style={{ width:140, height:140, objectFit:'cover', borderRadius:8, border:'1px solid #cbd5e1' }} />
            </a>
          ))}
        </div>
      )}

      {a.clase === 'accidente' && (
        <div style={{ display:'flex', gap:8, flexWrap:'wrap', alignItems:'center', fontSize:14 }}>
          <span style={{ fontWeight:700, color:'#475569' }}>Baja:</span>
          {Object.entries(BAJAS).map(([k, l]) => (
            <button key={k} onClick={() => a.baja !== k && gestionar({ baja: k }, 'baja')} disabled={!!ocupado}
                    style={{ padding:'6px 10px', borderRadius:8, cursor:'pointer', fontSize:13.5,
                             border:`1.5px solid ${a.baja === k ? AZUL : '#e2e8f0'}`, backgroundColor: a.baja === k ? '#eff6ff' : 'white',
                             fontWeight: a.baja === k ? 800 : 500 }}>{l}</button>
          ))}
          <label style={{ display:'flex', gap:6, alignItems:'center', marginLeft:8, cursor:'pointer' }}>
            <input type="checkbox" checked={!!a.grave} onChange={e => gestionar({ grave: e.target.checked }, 'grave')} /> Grave
          </label>
        </div>
      )}

      <div style={{ display:'grid', gap:6 }}>
        <div style={{ fontSize:13.5, fontWeight:800, color:'#334155' }}>Notas de PRL <span style={{ fontWeight:500, color:'#64748b' }}>· investigación, medidas, nº en ACÉRCATE… (solo las veis PRL y dirección)</span></div>
        <textarea value={notas} onChange={e => setNotas(e.target.value)} rows={4}
                  style={{ width:'100%', boxSizing:'border-box', fontSize:14.5, padding:'10px 12px', border:'1px solid #cbd5e1', borderRadius:8, fontFamily:'inherit' }} />
        {notas !== (a.notas_gestion || '') && boton('Guardar notas', { notas_gestion: notas })}
      </div>

      {error && <div role="alert" style={{ color:'#991b1b', fontWeight:700 }}>{error}</div>}
    </div>
  );
}

export default function Gestion() {
  const [partes, setPartes] = useState(null);
  const [error, setError] = useState('');
  const [filtro, setFiltro] = useState('pendientes');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [abierto, setAbierto] = useState(null);

  useEffect(() => {
    let vivo = true;
    const q = new URLSearchParams({ vista: 'gestion' });
    if (desde) q.set('desde', desde);
    if (hasta) q.set('hasta', hasta);
    fetch(`/api/accidentes?${q}`)
      .then(async r => {
        const j = await r.json().catch(() => ({}));
        if (!vivo) return;
        if (!r.ok) { setError(j.error || 'No se han podido cargar los partes'); setPartes([]); return; }
        setError(''); setPartes(j.partes || []);
      })
      .catch(() => { if (vivo) { setError('Sin conexión'); setPartes([]); } });
    return () => { vivo = false; };
  }, [desde, hasta]);

  const lista = useMemo(() => (partes || []).filter(a =>
    filtro === 'todos' ? a.estado !== 'anulado'
      : filtro === 'pendientes' ? a.estado === 'comunicado'
      : a.estado === filtro), [partes, filtro]);

  const pendientes = (partes || []).filter(a => a.estado === 'comunicado').length;

  if (abierto) {
    const a = (partes || []).find(x => x.id === abierto);
    if (a) return <Detalle a={a} onCerrar={() => setAbierto(null)}
                           onCambio={nuevo => setPartes(ps => ps.map(x => x.id === nuevo.id ? { ...x, ...nuevo } : x))} />;
  }

  const paraInforme = (partes || []).filter(a => a.estado !== 'anulado');

  return (
    <div style={{ display:'grid', gap:14 }}>
      <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
        {[['pendientes', `Pendientes de ACÉRCATE${pendientes ? ` (${pendientes})` : ''}`], ['registrado', 'Registrados'], ['cerrado', 'Cerrados'], ['todos', 'Todos'], ['anulado', 'Anulados']]
          .map(([k, l]) => (
            <button key={k} onClick={() => setFiltro(k)}
                    style={{ padding:'7px 12px', borderRadius:999, fontSize:13.5, cursor:'pointer', fontWeight:700,
                             border:`1.5px solid ${filtro === k ? AZUL : '#cbd5e1'}`, backgroundColor: filtro === k ? AZUL : 'white',
                             color: filtro === k ? 'white' : '#334155' }}>{l}</button>
          ))}
      </div>

      <div style={{ display:'flex', gap:10, flexWrap:'wrap', alignItems:'end', backgroundColor:'white', border:'1px solid #e2e8f0', borderRadius:12, padding:12 }}>
        <label style={{ fontSize:13, fontWeight:700, color:'#475569', display:'grid', gap:4 }}>Desde
          <input type="date" value={desde} onChange={e => setDesde(e.target.value)} style={{ padding:'7px 9px', border:'1px solid #cbd5e1', borderRadius:8 }} />
        </label>
        <label style={{ fontSize:13, fontWeight:700, color:'#475569', display:'grid', gap:4 }}>Hasta
          <input type="date" value={hasta} onChange={e => setHasta(e.target.value)} style={{ padding:'7px 9px', border:'1px solid #cbd5e1', borderRadius:8 }} />
        </label>
        <div style={{ flex:1 }} />
        <button onClick={() => informePDF(paraInforme, desde, hasta)} disabled={!paraInforme.length}
                style={{ padding:'9px 14px', borderRadius:8, fontWeight:700, cursor:'pointer', border:`1.5px solid ${AZUL}`, backgroundColor:'white', color:AZUL }}>
          📄 Informe PDF
        </button>
        <button onClick={() => informeCSV(paraInforme, desde, hasta)} disabled={!paraInforme.length}
                style={{ padding:'9px 14px', borderRadius:8, fontWeight:700, cursor:'pointer', border:`1.5px solid ${AZUL}`, backgroundColor:'white', color:AZUL }}>
          📊 CSV
        </button>
      </div>

      {error && <div role="alert" style={{ backgroundColor:'#fef2f2', border:'1px solid #fca5a5', color:'#991b1b', borderRadius:8, padding:'10px 12px', fontWeight:600 }}>{error}</div>}
      {partes === null && <div style={{ color:'#64748b' }}>Cargando…</div>}
      {partes && !lista.length && !error && <div style={{ color:'#64748b', padding:'12px 0' }}>No hay partes en esta vista.</div>}

      <div style={{ display:'grid', gap:8 }}>
        {lista.map(a => (
          <button key={a.id} onClick={() => setAbierto(a.id)}
                  style={{ textAlign:'left', display:'grid', gap:4, backgroundColor:'white', borderRadius:12, padding:'12px 14px', cursor:'pointer',
                           border:`1.5px solid ${a.grave && a.estado === 'comunicado' ? '#fca5a5' : '#e2e8f0'}` }}>
            <div style={{ display:'flex', justifyContent:'space-between', gap:8, flexWrap:'wrap', alignItems:'center' }}>
              <span style={{ fontSize:16, fontWeight:800, color:'#0f172a' }}>
                {a.clase === 'incidente' ? '⚠️' : '🤕'} {a.nombre}
              </span>
              <Chip estado={a.estado} />
            </div>
            <div style={{ fontSize:13.5, color:'#475569' }}>
              {queEs(a)}{a.grave ? ' grave' : ''} · {fFecha(a.fecha)} {fHora(a.hora)} · {a.lugar}
              {a.departamento ? ` · ${a.departamento}` : ''} · {REGIMENES[a.regimen]?.label || ''}
            </div>
            <Plazo a={a} />
          </button>
        ))}
      </div>
    </div>
  );
}

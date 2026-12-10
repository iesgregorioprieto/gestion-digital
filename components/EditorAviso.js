'use client';

/**
 * CORREGIR UN AVISO DE MANTENIMIENTO (petición de Luis Javier, 10/12/2026)
 *
 * Hay compañeros que ponen el aviso en otra sección o no dicen bien
 * dónde está la avería. Antes de sacar el parte para el profesional,
 * secretaría lo repasa: cambia el oficio (sección), el aula o zona, la
 * ubicación exacta y la descripción. Solo equipo directivo (lo comprueba
 * el servidor, acción «editar_aviso»).
 */

import { useState, useEffect } from 'react';
import { SECCIONES, tipoDeIncidencia, ZONAS_MANTENIMIENTO } from '@/lib/tiposMantenimiento';

const azul = '#1e3a5f';

let _aulas = null;
async function aulasDelHorario() {
  if (_aulas) return _aulas;
  try {
    const j = await fetch('/api/solicitudes?aulas=1').then(r => r.json());
    _aulas = j.aulas || [];
  } catch { _aulas = []; }
  return _aulas;
}

/**
 * inc: el aviso. onGuardado(id, cambios) actualiza la lista sin recargar.
 * avisar(texto, tipo) enseña el mensaje. onCerrar cierra el editor.
 */
export default function EditorAviso({ inc, onGuardado, onCerrar, avisar }) {
  const [form, setForm] = useState({
    seccion: tipoDeIncidencia(inc).id,
    estancia: inc.estancia || '',
    ubicacion_exacta: inc.ubicacion_exacta || '',
    descripcion: inc.descripcion || '',
  });
  const [aulas, setAulas] = useState([]);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => { aulasDelHorario().then(setAulas); }, []);

  async function guardar() {
    const cambios = {};
    if (form.seccion !== tipoDeIncidencia(inc).id) cambios.seccion = form.seccion;
    for (const k of ['estancia', 'ubicacion_exacta', 'descripcion']) {
      if (form[k].trim() !== String(inc[k] || '').trim()) cambios[k] = form[k].trim();
    }
    if (!Object.keys(cambios).length) { onCerrar?.(); return; }
    if ('estancia' in cambios && !cambios.estancia) { avisar?.('❌ Indica el aula o la zona', 'error'); return; }
    if ('descripcion' in cambios && !cambios.descripcion) { avisar?.('❌ La descripción no puede quedar vacía', 'error'); return; }
    setGuardando(true);
    try {
      const r = await fetch('/api/solicitudes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tabla: 'mantenimiento', accion: 'editar_aviso', id: inc.id, datos: cambios }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) { avisar?.(`❌ No se ha podido guardar: ${j.error || 'error'}`, 'error'); return; }
      const fin = { ...cambios };
      if ('ubicacion_exacta' in fin && !fin.ubicacion_exacta) fin.ubicacion_exacta = null;
      onGuardado?.(inc.id, fin);
      const sec = SECCIONES.find(s => s.id === cambios.seccion);
      avisar?.(sec ? `↪️ Aviso corregido y movido a ${sec.emoji} ${sec.label}` : '✏️ Aviso corregido', 'ok');
      onCerrar?.();
    } finally {
      setGuardando(false);
    }
  }

  const campo = { width: '100%', padding: '8px 10px', borderRadius: 7, border: '1.5px solid #cbd5e1', fontSize: 13.5, boxSizing: 'border-box', backgroundColor: 'white', fontFamily: 'inherit' };
  const et = { fontSize: 11, color: '#64748b', display: 'block', marginBottom: 3, fontWeight: 600 };
  const listaId = `aulas-aviso-${inc.id}`;

  return (
    <div onClick={e => e.stopPropagation()} style={{ margin: '6px 0 10px', padding: 12, borderRadius: 10, border: `1.5px solid ${azul}`, backgroundColor: '#f8fafc' }}>
      <div style={{ fontWeight: 700, color: azul, fontSize: 13.5, marginBottom: 10 }}>✏️ Corregir aviso{inc.profesor_nombre ? <span style={{ fontWeight: 400, color: '#64748b' }}> · lo dio {inc.profesor_nombre}</span> : null}</div>

      <label style={et}>Oficio / sección</label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
        {SECCIONES.map(s => {
          const activo = form.seccion === s.id;
          return (
            <button key={s.id} type="button" onClick={() => setForm(f => ({ ...f, seccion: s.id }))} style={{ padding: '6px 10px', borderRadius: 18, fontSize: 12.5, fontWeight: 600, cursor: 'pointer', border: `1.5px solid ${activo ? s.color : '#d1d5db'}`, backgroundColor: activo ? s.fondo : 'white', color: activo ? s.color : '#475569' }}>
              {s.emoji} {s.label}
            </button>
          );
        })}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, marginBottom: 10 }}>
        <div>
          <label style={et}>Aula o zona</label>
          <input list={listaId} value={form.estancia} onChange={e => setForm(f => ({ ...f, estancia: e.target.value }))} placeholder="A110, Pasillo, Baños…" style={campo} />
          <datalist id={listaId}>
            {[...ZONAS_MANTENIMIENTO, ...aulas].map(a => <option key={a} value={a} />)}
          </datalist>
        </div>
        <div>
          <label style={et}>Ubicación exacta</label>
          <input value={form.ubicacion_exacta} onChange={e => setForm(f => ({ ...f, ubicacion_exacta: e.target.value }))} placeholder="Ventana del fondo, junto a la pizarra…" style={campo} />
        </div>
      </div>

      <label style={et}>Qué hay que hacer</label>
      <textarea value={form.descripcion} onChange={e => setForm(f => ({ ...f, descripcion: e.target.value }))} rows={2} style={{ ...campo, resize: 'vertical', marginBottom: 10 }} />

      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" onClick={guardar} disabled={guardando} style={{ padding: '8px 16px', borderRadius: 8, border: 'none', backgroundColor: azul, color: 'white', fontWeight: 700, fontSize: 13.5, cursor: 'pointer' }}>{guardando ? 'Guardando…' : '💾 Guardar'}</button>
        <button type="button" onClick={() => onCerrar?.()} style={{ padding: '8px 14px', borderRadius: 8, border: '1.5px solid #d1d5db', backgroundColor: 'white', color: '#555', fontWeight: 600, fontSize: 13.5, cursor: 'pointer' }}>Cancelar</button>
      </div>
    </div>
  );
}

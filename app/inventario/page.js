'use client';
export const dynamic = 'force-dynamic';

import { useState, useEffect } from 'react';
import InventarioRevision from '@/components/InventarioRevision';

/**
 * INVENTARIO — pantalla del jefe/a de departamento
 *
 * Ve solo los bienes de su departamento (lo impone /api/inventario con la
 * sesión firmada) y marca la revisión de cada curso desde el móvil.
 * El responsable de un aula especial (Aula ATECA, Aula del Futuro, según
 * «Aulas Diversificadas y Materiales») ve también el inventario de su aula.
 * El equipo directivo también entra y puede elegir cualquier inventario.
 */

const COLOR = '#7c2d12';
const FONDO = '#fff7ed';

export default function Inventario() {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!sessionStorage.getItem('profesor_id')) { window.location.href = '/login'; return; }
    fetch('/api/inventario?accion=inicio')
      .then(async r => {
        const d = await r.json().catch(() => ({}));
        if (r.status === 401) { window.location.href = '/login'; return; }
        if (!r.ok || d.error) throw new Error(d.error || 'No se ha podido abrir el inventario');
        setDatos(d);
      })
      .catch(e => setError(e.message));
  }, []);

  return (
    <div style={{ minHeight: '100vh', backgroundColor: FONDO, fontFamily: 'system-ui, sans-serif' }}>
      <div style={{ backgroundColor: COLOR, color: 'white', padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 12 }}>
        <button onClick={() => window.location.href = '/profesor'} style={{ background: 'none', border: 'none', color: 'white', fontSize: 22, cursor: 'pointer' }}>←</button>
        <span style={{ fontSize: 22 }}>📦</span>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 800, fontSize: 17 }}>Inventario</div>
          <div style={{ fontSize: 12, opacity: 0.85 }}>
            {datos ? `${datos.departamento || (datos.directivo ? 'Equipo directivo' : (datos.aulas || []).join(' · '))} · Revisión ${datos.curso}` : 'Revisión del material'}
          </div>
        </div>
        {datos?.enPruebas && (
          <span style={{ fontSize: 11, fontWeight: 800, backgroundColor: '#fde68a', color: '#78350f', padding: '3px 9px', borderRadius: 20 }}>🔒 En pruebas</span>
        )}
      </div>

      <div style={{ maxWidth: 760, margin: '0 auto', padding: '14px 12px 60px' }}>
        {error && (
          <div style={{ backgroundColor: 'white', borderRadius: 12, padding: 18, color: '#991b1b', fontWeight: 600, border: '1.5px solid #fca5a5' }}>
            ⚠️ {error}
          </div>
        )}
        {!error && !datos && <div style={{ textAlign: 'center', color: '#9ca3af', padding: 40 }}>⏳ Cargando…</div>}
        {datos && (
          <InventarioRevision
            inventarios={datos.inventarios}
            curso={datos.curso}
            directivo={datos.directivo}
            inicial={datos.inventarios.find(i => datos.departamento && i.departamento === datos.departamento)?.inventario || datos.inventarios[0]?.inventario}
          />
        )}
      </div>
    </div>
  );
}

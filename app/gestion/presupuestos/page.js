'use client';
export const dynamic = 'force-dynamic';

import { useState, useEffect } from 'react';
import CargaPresupuestos from '@/components/CargaPresupuestos';
import { PRESUPUESTOS_ABIERTO, queda, euros, textoDatos } from '@/lib/presupuestos';

/**
 * GESTIÓN → PRESUPUESTOS Y ERASMUS (equipo directivo)
 *
 *   · Subir el archivo del Cuadro de Mandos: solo secretaría y dirección.
 *   · Resumen de departamentos y proyectos, con acceso a verlos como los
 *     ve su responsable.
 *   · Quiénes son los coordinadores de Erasmus.
 *
 * Los permisos los comprueba /api/presupuestos en el servidor.
 */

const COLOR = '#115e59';
const caja = { backgroundColor: 'white', borderRadius: 14, padding: 18, boxShadow: '0 1px 4px rgba(0,0,0,0.08)', marginBottom: 16 };
const titulo = { margin: '0 0 4px', fontSize: 17, fontWeight: 800, color: COLOR };
const sub = { fontSize: 13, color: '#64748b', margin: '0 0 8px' };
const fila = { display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid #f1f5f9', color: 'inherit', textDecoration: 'none' };

function Linea({ href, nombre, detalle, aviso, importe }) {
  const dentro = (
    <>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 700, overflowWrap: 'anywhere' }}>{nombre}</span>
        {aviso && <span style={{ display: 'block', fontSize: 12.5, color: '#92400e', fontWeight: 600 }}>{aviso}</span>}
        <span style={{ display: 'block', fontSize: 12.5, color: '#64748b' }}>{detalle}</span>
      </span>
      <span style={{ fontWeight: 800, fontSize: 15, whiteSpace: 'nowrap', color: importe < 0 ? '#991b1b' : '#166534' }}>{euros(importe)}</span>
      <span aria-hidden style={{ color: COLOR, fontWeight: 800, width: 12 }}>{href ? '→' : ''}</span>
    </>
  );
  return href ? <a href={href} style={fila}>{dentro}</a> : <div style={fila}>{dentro}</div>;
}

export default function GestionPresupuestos() {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [anioElegido, setAnioElegido] = useState(null);

  async function cargar() {
    try {
      const r = await fetch('/api/presupuestos?accion=resumen');
      const d = await r.json().catch(() => ({}));
      if (r.status === 401) { window.location.href = '/login'; return; }
      if (!r.ok) throw new Error(d.error || 'No se han podido leer los presupuestos');
      setDatos(d); setError('');
    } catch (e) { setError(e.message); }
  }
  useEffect(() => { cargar(); }, []);

  const anios = [...new Set((datos?.departamentos || []).map(f => f.anio))];
  const anio = anios.includes(anioElegido) ? anioElegido : anios[0];
  const dptos = (datos?.departamentos || []).filter(f => f.anio === anio);
  const proyectos = datos?.proyectos || [];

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

      <div style={{ maxWidth: 1000, margin: '0 auto', padding: '16px 12px 60px' }}>
        {error && <div style={{ ...caja, color: '#991b1b', fontWeight: 600, border: '1.5px solid #fca5a5' }}>⚠️ {error}</div>}
        {!error && !datos && <div style={{ textAlign: 'center', color: '#64748b', padding: 40 }}>⏳ Cargando…</div>}

        {datos && (
          <>
            <div style={caja}>
              <h2 style={titulo}>Subir el archivo</h2>
              {datos.puedeSubir
                ? <CargaPresupuestos guardado={datos} alGuardar={cargar} />
                : <p style={{ ...sub, margin: 0 }}>Lo suben secretaría y dirección.</p>}
            </div>

            <div style={caja}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <h2 style={titulo}>Departamentos{anio ? ` · ${anio}` : ''}</h2>
                {anios.length > 1 && (
                  <select aria-label="Año" value={anio} onChange={e => setAnioElegido(Number(e.target.value))} style={{ padding: '6px 10px', borderRadius: 8, border: '1.5px solid #cbd5e1', fontSize: 14, backgroundColor: 'white' }}>{anios.map(x => <option key={x}>{x}</option>)}</select>
                )}
              </div>
              {dptos.length === 0 && <p style={sub}>Todavía no se ha subido ningún departamento.</p>}
              {dptos.length > 0 && <p style={sub}>{textoDatos(dptos[0])}. Lo que queda a cada uno; pulsa para verlo como su jefe.</p>}
              {dptos.map(f => (
                <Linea key={f.clave} nombre={f.nombre} importe={queda(f)}
                  href={f.departamento ? `/presupuestos?departamento=${encodeURIComponent(f.departamento)}&anio=${f.anio}` : null}
                  aviso={f.departamento ? '' : '⚠️ Sin asignar: no lo ve ningún jefe'}
                  detalle={`${f.departamento && f.departamento !== f.nombre ? `Lo ve ${f.departamento} · ` : ''}Presupuesto ${euros(f.presupuesto)}${Number(f.ingresado) ? ` · Ingresado ${euros(f.ingresado)}` : ''} · Gastado ${euros(f.gastado)}`} />
              ))}
            </div>

            <div style={caja}>
              <h2 style={titulo}>Proyectos Erasmus</h2>
              {proyectos.length === 0 && <p style={sub}>Todavía no se ha subido ningún proyecto.</p>}
              {proyectos.length > 0 && <p style={sub}>{textoDatos(proyectos[0])}. Lo disponible; pulsa para verlo como su coordinador.</p>}
              {proyectos.map(f => (
                <Linea key={f.id} nombre={f.nombre} importe={queda(f)} href={`/presupuestos?vista=erasmus&proyecto=${encodeURIComponent(f.id)}`}
                  detalle={`Grupo ${f.id} · Ingresado ${euros(f.ingresado)} · Gastado ${euros(f.gastado)}`} />
              ))}
            </div>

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

            <div style={caja}>
              <h2 style={titulo}>Coordinadores de Erasmus</h2>
              {datos.coordinadores.length === 0 && <p style={sub}>Todavía no hay ninguno.</p>}
              {datos.coordinadores.map(c => (
                <div key={c.id} style={{ fontSize: 14, padding: '6px 0' }}><strong>{c.nombre} {c.apellidos}</strong>{c.departamento ? <span style={{ color: '#64748b' }}> · {c.departamento}</span> : ''}</div>
              ))}
              <a href="/gestion/personal" style={{ display: 'inline-block', marginTop: 8, color: COLOR, fontWeight: 700, fontSize: 14 }}>Cambiarlos en Personal →</a>
              <p style={{ ...sub, margin: '4px 0 0' }}>En su ficha, marca la casilla «Coordinador/a de Erasmus».</p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

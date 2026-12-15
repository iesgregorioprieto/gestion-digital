'use client';

import { useState, useRef } from 'react';
import { DEPARTAMENTOS } from '@/lib/sectores';
import { departamentoDe, leerArchivo, queda, euros, fechaES } from '@/lib/presupuestos';

/**
 * SUBIR EL ARCHIVO DEL CUADRO DE MANDOS (Gestión → Presupuestos y Erasmus)
 *
 * Se elige el archivo, se enseña qué va a cambiar y solo al confirmar se
 * guarda. Los departamentos sustituyen a los de ese año; los proyectos, a
 * todos los que había. Lo que no viene en el archivo no se toca.
 *
 * El servidor vuelve a comprobar el archivo y calcula él los totales.
 */

const azul = '#1e3a5f';
const th = { textAlign: 'right', padding: '8px 10px', fontSize: 12, color: '#64748b', borderBottom: '2px solid #e2e8f0', whiteSpace: 'nowrap' };
const td = { textAlign: 'right', padding: '8px 10px', fontSize: 13, borderBottom: '1px solid #f1f5f9', whiteSpace: 'nowrap' };
const izq = { textAlign: 'left' };
const boton = { padding: '11px 20px', borderRadius: 10, border: 'none', color: 'white', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' };

function Aviso({ tipo = 'ojo', children }) {
  const [bg, color] = tipo === 'mal' ? ['#fef2f2', '#991b1b'] : tipo === 'info' ? ['#eff6ff', azul] : ['#fffbeb', '#92400e'];
  return <div style={{ backgroundColor: bg, color, borderRadius: 8, padding: 10, fontSize: 13, lineHeight: 1.5, marginBottom: 10 }}>{children}</div>;
}

function Cambio({ ahora, antes }) {
  const dif = antes ? queda(ahora) - queda(antes) : null;
  return <td style={{ ...td, color: '#64748b' }}>{!antes ? 'Nuevo' : Math.abs(dif) < 0.005 ? 'Sin cambios' : `${dif > 0 ? '+' : ''}${euros(dif)}`}</td>;
}

/** 'guardado' — { departamentos, proyectos } que hay ahora; 'alGuardar' — volver a leerlos */
export default function CargaPresupuestos({ guardado, alGuardar }) {
  const [archivo, setArchivo] = useState(null);     // { crudo, datos }
  const [destinos, setDestinos] = useState({});
  const [mensaje, setMensaje] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const ref = useRef(null);

  async function elegir(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setMensaje(null); setArchivo(null);
    try {
      let crudo;
      try { crudo = JSON.parse(await f.text()); } catch { throw new Error('El archivo no se puede leer: está dañado o no es el «Archivo para APrieto» del Cuadro de Mandos.'); }
      const datos = leerArchivo(crudo);
      const d = {};
      (datos.departamentos || []).forEach(x => {
        // Se recuerda lo elegido la última vez (la lista viene con el año más reciente primero)
        const previo = guardado.departamentos.find(y => y.clave === x.clave);
        d[x.clave] = previo ? (previo.departamento || '') : departamentoDe(x.clave, x.nombre);
      });
      setDestinos(d); setArchivo({ crudo, datos });
    } catch (err) { setMensaje({ mal: true, texto: `${err.message} No se ha guardado nada.` }); }
  }

  async function guardar(aunqueAntiguo) {
    setGuardando(true); setMensaje(null);
    try {
      const r = await fetch('/api/presupuestos', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ archivo: archivo.crudo, destinos, aunqueAntiguo }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (d.antiguo) await alGuardar();   // alguien ha subido otro más nuevo: se refresca la vista previa
        throw new Error(d.error || 'No se ha podido guardar');
      }
      setArchivo(null);
      const partes = [d.departamentos && `${d.departamentos} líneas de departamento`, d.proyectos && `${d.proyectos} proyectos Erasmus`].filter(Boolean);
      setMensaje({ texto: `✅ Guardado: ${partes.join(' y ')}.` });
      await alGuardar();
    } catch (err) { setMensaje({ mal: true, texto: err.message }); }
    setGuardando(false);
  }

  const a = archivo?.datos;
  const antesD = a ? guardado.departamentos.filter(f => f.anio === a.anio) : [];
  const antesP = guardado.proyectos;
  const ultima = a ? [...(a.departamentos ? antesD : []), ...(a.proyectos ? antesP : [])].map(f => f.exportado).sort().pop() : null;
  const antiguo = !!(ultima && a.exportado < ultima);
  const sobranD = a?.departamentos ? antesD.filter(f => !a.departamentos.some(d => d.clave === f.clave)) : [];
  const sobranP = a?.proyectos ? antesP.filter(f => !a.proyectos.some(p => p.clave === f.id)) : [];
  const sinDestino = (a?.departamentos || []).filter(d => !destinos[d.clave]);

  return (
    <div>
      <p style={{ margin: '0 0 14px', fontSize: 13.5, color: '#555', lineHeight: 1.6 }}>
        En el <strong>Cuadro de Mandos</strong>, descarga el <strong>Archivo para APrieto</strong> y elígelo aquí.
        Se te enseña qué va a cambiar y solo al confirmar se guarda.
      </p>

      {mensaje && (
        <div role="status" style={{ borderRadius: 10, padding: '10px 14px', marginBottom: 14, fontSize: 13.5, fontWeight: 600, backgroundColor: mensaje.mal ? '#fef2f2' : '#f0fdf4', color: mensaje.mal ? '#991b1b' : '#166534', border: `1.5px solid ${mensaje.mal ? '#fca5a5' : '#bbf7d0'}` }}>{mensaje.mal ? '⚠️ ' : ''}{mensaje.texto}</div>
      )}

      {!archivo && (
        <>
          <input ref={ref} type="file" accept=".json,application/json" onChange={elegir} style={{ display: 'none' }} />
          <button onClick={() => ref.current?.click()} style={{ ...boton, backgroundColor: azul }}>📂 Elegir el archivo</button>
        </>
      )}

      {a && (
        <div style={{ border: '1.5px solid #cbd5e1', borderRadius: 12, padding: 14 }}>
          <div style={{ fontWeight: 800, color: azul, fontSize: 15 }}>Qué va a cambiar</div>
          <div style={{ fontSize: 13, color: '#64748b', marginBottom: 10 }}>
            Datos de GECE del {fechaES(a.exportado)}{a.hasta ? `, con gastos hasta el ${fechaES(a.hasta)}` : ''}.
          </div>

          {antiguo && <Aviso tipo="mal">⚠️ <strong>Este archivo es más antiguo que el que ya está subido</strong> (del {fechaES(ultima)}).</Aviso>}
          {a.conNombres && <Aviso tipo="mal">⚠️ <strong>Los movimientos de Erasmus llevan los conceptos completos, con nombres de alumnos (algunos menores) y de profesores.</strong> Los verán los coordinadores de Erasmus y el equipo directivo, y también irán en la copia de seguridad. Si no hace falta, cancela y descarga el archivo sin los conceptos completos.</Aviso>}
          {sinDestino.length > 0 && <Aviso>⚠️ Sin departamento elegido no lo verá ningún jefe: <strong>{sinDestino.map(d => d.nombre).join(', ')}</strong>.</Aviso>}
          {sobranD.length > 0 && <Aviso tipo="mal">Ya no vienen en el archivo y se quitarán de {a.anio}: <strong>{sobranD.map(f => f.nombre).join(', ')}</strong>.</Aviso>}
          {sobranP.length > 0 && <Aviso tipo="mal">Proyectos que ya no vienen en el archivo y se quitarán: <strong>{sobranP.map(f => f.nombre).join(', ')}</strong>.</Aviso>}
          {!a.departamentos && <Aviso tipo="info">El archivo no trae departamentos: se quedan como están.</Aviso>}
          {!a.proyectos && <Aviso tipo="info">El archivo no trae proyectos Erasmus: se quedan como están.</Aviso>}

          {a.departamentos && (
            <>
              <div style={{ fontWeight: 800, fontSize: 14, margin: '14px 0 2px' }}>Departamentos · {a.anio}</div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                  <thead><tr><th style={{ ...th, ...izq }}>En el archivo</th><th style={{ ...th, ...izq }}>Lo verá el jefe de</th><th style={th}>Presupuesto</th><th style={th}>Ingresado</th><th style={th}>Gastado</th><th style={th}>Queda</th><th style={th}>Cambio</th></tr></thead>
                  <tbody>
                    {a.departamentos.map(d => (
                      <tr key={d.clave}>
                        <td style={{ ...td, ...izq, fontWeight: 600 }}>{d.nombre}</td>
                        <td style={{ ...td, ...izq }}>
                          <select aria-label={`Departamento de ${d.nombre}`} value={destinos[d.clave] || ''} onChange={e => setDestinos(v => ({ ...v, [d.clave]: e.target.value }))} style={{ padding: '5px 8px', borderRadius: 6, border: `1.5px solid ${destinos[d.clave] ? '#ddd' : '#f59e0b'}`, fontSize: 13 }}>
                            <option value="">— Nadie —</option>
                            {DEPARTAMENTOS.map(x => <option key={x} value={x}>{x}</option>)}
                          </select>
                        </td>
                        <td style={td}>{euros(d.presupuesto)}</td>
                        <td style={td}>{d.ingresado ? euros(d.ingresado) : ''}</td>
                        <td style={td}>{euros(d.gastado)}</td>
                        <td style={{ ...td, fontWeight: 700, color: queda(d) < 0 ? '#991b1b' : '#166534' }}>{euros(queda(d))}</td>
                        <Cambio ahora={d} antes={antesD.find(f => f.clave === d.clave)} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {a.proyectos && (
            <>
              <div style={{ fontWeight: 800, fontSize: 14, margin: '18px 0 2px' }}>Proyectos Erasmus</div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                  <thead><tr><th style={{ ...th, ...izq }}>Proyecto</th><th style={th}>Disponible</th><th style={th}>Cambio</th></tr></thead>
                  <tbody>
                    {a.proyectos.map(p => (
                      <tr key={p.clave}>
                        <td style={{ ...td, ...izq, fontWeight: 600, whiteSpace: 'normal', minWidth: 170, overflowWrap: 'anywhere' }}>{p.nombre}</td>
                        <td style={{ ...td, fontWeight: 700, color: queda(p) < 0 ? '#991b1b' : '#166534' }}>{euros(queda(p))}</td>
                        <Cambio ahora={p} antes={antesP.find(f => f.id === p.clave)} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
            <button disabled={guardando} onClick={() => guardar(antiguo)} style={{ ...boton, backgroundColor: guardando ? '#94a3b8' : antiguo ? '#991b1b' : '#1e6b2e', cursor: guardando ? 'default' : 'pointer' }}>
              {guardando ? '⏳ Guardando…' : antiguo ? 'Guardar aunque sea más antiguo' : '✔ Confirmar y guardar'}
            </button>
            <button disabled={guardando} onClick={() => { setArchivo(null); setMensaje(null); }} style={{ ...boton, border: '1.5px solid #ddd', backgroundColor: 'white', color: '#555' }}>Cancelar</button>
          </div>
        </div>
      )}
    </div>
  );
}

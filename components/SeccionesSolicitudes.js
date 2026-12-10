'use client';

/**
 * SOLICITUDES DE MANTENIMIENTO Y COMPRAS
 *
 * Las dos secciones vivían duplicadas en tres archivos: dentro de
 * Gestión de Personal y en dos módulos que eran copia literal uno del
 * otro. Cualquier arreglo había que hacerlo tres veces, y era fácil
 * dejarse alguno. Ahora el código está aquí una sola vez y las páginas
 * de /gestion/compras y /gestion/mantenimiento solo lo muestran.
 */

import { useState, useEffect } from 'react';
import { getSupabase } from '@/lib/supabase';
import { consulta, consultaRpc } from '@/lib/consulta';
import { DEPARTAMENTOS } from '@/lib/sectores';
import { SECCIONES, tipoDeIncidencia, deducirSeccion } from '@/lib/tiposMantenimiento';
import InformeConserjes from '@/components/InformeConserjes';
import InformeProfesional from '@/components/InformeProfesional';
import EditorAviso from '@/components/EditorAviso';
import { ivaDe } from '@/lib/iva';
import AdjuntosCompra, { faltaFactura } from '@/components/AdjuntosCompra';


export { DEPARTAMENTOS };

export function SeccionMantenimiento() {
  const verde = '#1e6b2e';
  const azul = '#1e3a5f';
  const [incidencias, setIncidencias] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [filtroEstado, setFiltroEstado] = useState('todos');
  const [filtroEstancia, setFiltroEstancia] = useState('');
  const [abierta, setAbierta] = useState(null);
  const [comentario, setComentario] = useState('');
  const [procesando, setProcesando] = useState(false);
  const [mensaje, setMensaje] = useState(null);
  const [fotosVisibles, setFotosVisibles] = useState({});
  const [gruposAbiertos, setGruposAbiertos] = useState({});
  const [pestana, setPestana] = useState('incidencias');
  const [seccionParte, setSeccionParte] = useState('');
  const [editandoAviso, setEditandoAviso] = useState(null);

  // Tras corregir un aviso se cambia en la lista sin recargarla.
  function aplicarCambio(id, cambios) {
    setIncidencias(prev => prev.map(i => (i.id === id ? { ...i, ...cambios } : i)));
  }

  useEffect(() => { cargar(); }, []);

  // Solo la primera carga enseña «Cargando...». Las siguientes se hacen
  // por debajo: si no, la lista desaparece un instante y la pantalla
  // vuelve arriba del todo cada vez que se toca una incidencia.
  async function cargar() {
    const { data } = await consulta('mantenimiento').select('*').order('created_at', { ascending: false });
    const filas = data || [];
    setIncidencias(filas);
    setCargando(false);

    // Las incidencias de antes de elegir sección no la tienen guardada:
    // se les asigna una vez la que se deduce de lo escrito. Si la
    // columna aún no existe en la tabla, no se hace nada.
    const sinSeccion = filas.filter(i => 'seccion' in i && !i.seccion);
    if (sinSeccion.length) {
      const lista = sinSeccion.map(i => ({ id: i.id, seccion: deducirSeccion(i).id }));
      try {
        const r = await fetch('/api/solicitudes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tabla: 'mantenimiento', accion: 'asignar_secciones', datos: { lista } }) });
        if (r.ok) {
          const mapa = Object.fromEntries(lista.map(x => [x.id, x.seccion]));
          setIncidencias(prev => prev.map(i => (mapa[i.id] && !i.seccion ? { ...i, seccion: mapa[i.id] } : i)));
        }
      } catch { /* se reintentará la próxima vez */ }
    }
  }

  async function cambiarSeccion(inc, seccion) {
    if (!seccion || seccion === tipoDeIncidencia(inc).id) return;
    const r = await fetch('/api/solicitudes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tabla: 'mantenimiento', accion: 'cambiar_seccion', id: inc.id, datos: { seccion } }) });
    if (!r.ok) { mostrarMensaje('❌ No se ha podido cambiar la sección', 'error'); return; }
    setIncidencias(prev => prev.map(i => (i.id === inc.id ? { ...i, seccion } : i)));
    const sec = SECCIONES.find(x => x.id === seccion);
    mostrarMensaje(`↪️ Movida a ${sec?.emoji} ${sec?.label}`, 'ok');
  }

  function mostrarMensaje(texto, tipo) {
    setMensaje({ texto, tipo });
    setTimeout(() => setMensaje(null), 4000);
  }

  // El cambio se aplica en la lista al momento, sin recargarla: así no
  // se pierde el sitio y la resuelta desaparece de su grupo.
  async function cambiarEstado(id, estado, comentarioDado) {
    const coment = comentarioDado !== undefined ? comentarioDado : (comentario || null);
    setProcesando(true);
    const r = await fetch('/api/solicitudes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tabla: 'mantenimiento', accion: 'resolver', id, datos: { estado, comentario_secretario: coment } }) });
    setProcesando(false);
    setAbierta(null);
    setComentario('');
    if (!r.ok) { mostrarMensaje('❌ No se ha podido guardar', 'error'); return; }
    setIncidencias(prev => prev.map(i => (i.id === id ? { ...i, estado, comentario_secretario: coment } : i)));
    mostrarMensaje(estado === 'resuelta' ? '✅ Resuelta' : '🔧 En proceso', 'ok');
  }

  async function eliminar(id) {
    if (!confirm('¿Eliminar esta incidencia? No se puede deshacer.')) return;
    const r = await fetch('/api/solicitudes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tabla: 'mantenimiento', accion: 'borrar', id }) });
    if (!r.ok) { mostrarMensaje('❌ No se ha podido eliminar', 'error'); return; }
    setIncidencias(prev => prev.filter(i => i.id !== id));
    mostrarMensaje('🗑️ Incidencia eliminada', 'ok');
  }

  function generarInforme() {
    const filas = incidenciasFiltradas.map(i => [
      new Date(i.created_at).toLocaleDateString('es-ES'),
      i.profesor_nombre || '',
      tipoDeIncidencia(i).label,
      i.estancia || '',
      i.ubicacion_exacta || '',
      i.descripcion || '',
      i.estado || '',
      i.comentario_secretario || '',
    ]);

    const cabecera = ['Fecha', 'Profesor', 'Tipo', 'Estancia', 'Ubicación', 'Descripción', 'Estado', 'Comentario secretario'];
    const contenido = [cabecera, ...filas].map(f => f.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + contenido], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `incidencias_mantenimiento_${new Date().getFullYear()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    mostrarMensaje('📊 Informe descargado correctamente', 'ok');
  }

  const ESTADOS = {
    todos:      { label: 'Todas' },
    pendiente:  { label: 'Pendiente',  bg: '#fef3c7', color: '#92400e', emoji: '⏳' },
    en_proceso: { label: 'En proceso', bg: '#dbeafe', color: '#1e40af', emoji: '🔧' },
    resuelta:   { label: 'Resuelta',   bg: '#d1fae5', color: '#065f46', emoji: '✅' },
  };

  const estancias = [...new Set(incidencias.map(i => i.estancia).filter(Boolean))].sort();

  const incidenciasFiltradas = incidencias.filter(i => {
    if (filtroEstado !== 'todos' && i.estado !== filtroEstado) return false;
    if (filtroEstancia && i.estancia !== filtroEstancia) return false;
    return true;
  });

  const contadores = {
    pendiente:  incidencias.filter(i => i.estado === 'pendiente').length,
    en_proceso: incidencias.filter(i => i.estado === 'en_proceso').length,
    resuelta:   incidencias.filter(i => i.estado === 'resuelta').length,
  };

  // ── Agrupación por tipo de avería ──
  const tiposPorId = {};
  for (const i of incidencias) tiposPorId[i.id] = tipoDeIncidencia(i);
  const tipoInc = (inc) => tiposPorId[inc.id] || tipoDeIncidencia(inc);

  const fechaMs = (i) => (i.created_at ? new Date(i.created_at).getTime() : 0);
  const activas = incidenciasFiltradas
    .filter(i => i.estado !== 'resuelta')
    .sort((a, b) => ((a.estado === 'en_proceso' ? 0 : 1) - (b.estado === 'en_proceso' ? 0 : 1)) || (fechaMs(a) - fechaMs(b)));
  const terminadas = incidenciasFiltradas
    .filter(i => i.estado === 'resuelta')
    .sort((a, b) => fechaMs(b) - fechaMs(a));
  const grupos = SECCIONES
    .map(tipo => ({ tipo, items: activas.filter(i => tipoInc(i).id === tipo.id) }))
    .filter(g => g.items.length > 0);
  const terminadasAbiertas = !!gruposAbiertos.__terminadas || (filtroEstado === 'resuelta' && grupos.length === 0);

  function alternarGrupo(id) {
    setGruposAbiertos(g => ({ ...g, [id]: !g[id] }));
  }

  function tarjeta(inc, mostrarTipo) {
        const est = ESTADOS[inc.estado] || ESTADOS.pendiente;
        return (
          <div key={inc.id} style={{ backgroundColor: 'white', borderRadius: 12, padding: 16, marginBottom: 10, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', borderLeft: `4px solid ${est.color || '#f59e0b'}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 15, color: azul }}>{inc.estancia}{mostrarTipo && <span style={{ fontWeight: 600, fontSize: 12, color: '#64748b' }}> · {tipoInc(inc).emoji} {tipoInc(inc).label}</span>}</div>
                <div style={{ fontSize: 12, color: '#888' }}>{inc.profesor_nombre} · {inc.created_at ? new Date(inc.created_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Sin fecha'}</div>
                {inc.ubicacion_exacta && <div style={{ fontSize: 12, color: '#666', marginTop: 2 }}>📍 {inc.ubicacion_exacta}</div>}
              </div>
              <span style={{ padding: '4px 12px', borderRadius: 20, backgroundColor: est.bg || '#fef3c7', color: est.color || '#92400e', fontWeight: 700, fontSize: 12 }}>{est.emoji} {est.label}</span>
            </div>

            <div style={{ fontSize: 14, color: '#444', marginBottom: 10, lineHeight: 1.5 }}>{inc.descripcion}</div>

            {/* La foto no se descarga hasta que se pide: cada una pesa
                alrededor de 1 MB y la lista entera son decenas de megas
                que cuentan en el tráfico de Supabase cada vez que se abre
                el panel. */}
            {inc.foto_url && (
              <div style={{ marginBottom: 10 }}>
                {fotosVisibles[inc.id] ? (
                  <a href={inc.foto_url} target="_blank" rel="noopener noreferrer">
                    <img src={inc.foto_url} alt="Foto incidencia" loading="lazy" style={{ maxHeight: 140, borderRadius: 8, border: '1px solid #e0e0e0', cursor: 'pointer' }} />
                  </a>
                ) : (
                  <button onClick={() => setFotosVisibles(v => ({ ...v, [inc.id]: true }))} style={{ padding: '6px 12px', borderRadius: 7, border: '1.5px solid #ddd', backgroundColor: '#f8fafc', color: azul, fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>📷 Ver foto</button>
                )}
              </div>
            )}

            {inc.comentario_secretario && (
              <div style={{ marginBottom: 10, padding: '7px 12px', backgroundColor: '#f0f4f0', borderRadius: 7, fontSize: 13, color: '#444' }}>
                💬 {inc.comentario_secretario}
              </div>
            )}

            {/* BOTONES */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {inc.estado !== 'resuelta' && (
                <select value={tipoInc(inc).id} onChange={e => cambiarSeccion(inc, e.target.value)} title="Cambiar de sección" style={{ padding: '6px 8px', borderRadius: 7, border: '1.5px solid #ddd', fontSize: 12.5, color: '#475569', backgroundColor: '#f8fafc', cursor: 'pointer' }}>
                  {SECCIONES.map(sec => <option key={sec.id} value={sec.id}>{sec.emoji} {sec.label}</option>)}
                </select>
              )}
              {inc.estado !== 'resuelta' && (
                <button onClick={() => setEditandoAviso(editandoAviso === inc.id ? null : inc.id)} style={{ padding: '7px 12px', borderRadius: 7, border: '1.5px solid #ddd', backgroundColor: '#f8fafc', color: azul, fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>✏️ Corregir</button>
              )}
              {inc.estado !== 'resuelta' && (
                <button onClick={() => cambiarEstado(inc.id, 'resuelta', inc.comentario_secretario || null)} disabled={procesando} style={{ padding: '7px 14px', borderRadius: 7, border: '1.5px solid #6ee7b7', backgroundColor: '#d1fae5', color: '#065f46', fontSize: 13, cursor: 'pointer', fontWeight: 700 }}>✅ Resuelta</button>
              )}
              {inc.estado === 'pendiente' && (
                <button onClick={() => { setAbierta(inc); setComentario(''); }} style={{ padding: '7px 14px', borderRadius: 7, border: '1.5px solid #93c5fd', backgroundColor: '#dbeafe', color: '#1e40af', fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>🔧 Poner en proceso</button>
              )}
              {inc.estado === 'en_proceso' && (
                <button onClick={() => { setAbierta(inc); setComentario(inc.comentario_secretario || ''); }} style={{ padding: '7px 14px', borderRadius: 7, border: '1.5px solid #ddd', backgroundColor: '#f8fafc', color: '#475569', fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>💬 Comentario</button>
              )}
              {inc.estado === 'resuelta' && (
                <button onClick={() => eliminar(inc.id)} style={{ padding: '7px 14px', borderRadius: 7, border: '1.5px solid #fca5a5', backgroundColor: '#fee2e2', color: '#991b1b', fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>🗑️ Eliminar</button>
              )}
            </div>
            {editandoAviso === inc.id && (
              <EditorAviso inc={inc} avisar={mostrarMensaje} onCerrar={() => setEditandoAviso(null)} onGuardado={aplicarCambio} />
            )}
          </div>
        );
  }

  return (
    <div>
      {mensaje && <div style={{ marginBottom: 12, padding: '10px 16px', borderRadius: 10, backgroundColor: mensaje.tipo === 'ok' ? '#d1fae5' : '#fee2e2', color: mensaje.tipo === 'ok' ? '#065f46' : '#991b1b', fontWeight: 600, fontSize: 14 }}>{mensaje.texto}</div>}

      {/* PESTAÑAS */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 16, borderBottom: '2px solid #e2e8f0' }}>
        {[['incidencias', '🔧 Incidencias'], ['profesional', '🧰 Parte para el profesional'], ['conserjes', '🖨️ Hoja para conserjes']].map(([id, txt]) => (
          <button key={id} onClick={() => setPestana(id)} style={{ padding: '10px 16px', border: 'none', borderBottom: `3px solid ${pestana === id ? azul : 'transparent'}`, marginBottom: -2, background: 'none', color: pestana === id ? azul : '#64748b', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>{txt}</button>
        ))}
      </div>

      {pestana === 'profesional' ? (
        <InformeProfesional key={seccionParte || 'sin'} seccionInicial={seccionParte} incidencias={incidencias} onActualizado={cargar} onCambio={aplicarCambio} avisar={mostrarMensaje} />
      ) : pestana === 'conserjes' ? (
        <InformeConserjes incidencias={incidencias} onActualizado={cargar} avisar={mostrarMensaje} />
      ) : (<>
      {/* CONTADORES */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 16 }}>
        {[['pendiente','⏳','#fef3c7','#92400e'], ['en_proceso','🔧','#dbeafe','#1e40af'], ['resuelta','✅','#d1fae5','#065f46']].map(([est, emoji, bg, color]) => (
          <div key={est} onClick={() => setFiltroEstado(filtroEstado === est ? 'todos' : est)} style={{ backgroundColor: bg, borderRadius: 10, padding: '12px 16px', cursor: 'pointer', border: `2px solid ${filtroEstado === est ? color : 'transparent'}`, textAlign: 'center' }}>
            <div style={{ fontSize: 22 }}>{emoji}</div>
            <div style={{ fontSize: 20, fontWeight: 800, color }}>{contadores[est]}</div>
            <div style={{ fontSize: 12, color, fontWeight: 600 }}>{ESTADOS[est].label}</div>
          </div>
        ))}
      </div>

      {/* FILTROS */}
      <div style={{ backgroundColor: 'white', borderRadius: 12, padding: 14, marginBottom: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.08)', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div style={{ flex: 1, minWidth: 140 }}>
          <label style={{ fontSize: 11, color: '#888', display: 'block', marginBottom: 4 }}>Estancia</label>
          <select value={filtroEstancia} onChange={e => setFiltroEstancia(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: 7, border: '1.5px solid #ddd', fontSize: 13 }}>
            <option value="">Todas las estancias</option>
            {estancias.map(e => <option key={e} value={e}>{e}</option>)}
          </select>
        </div>
        <button onClick={() => { setFiltroEstado('todos'); setFiltroEstancia(''); }} style={{ padding: '8px 14px', borderRadius: 7, border: '1.5px solid #ddd', backgroundColor: '#f5f5f5', color: '#555', fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>🔄 Borrar filtros</button>
        <button onClick={generarInforme} style={{ padding: '8px 14px', borderRadius: 7, border: '1.5px solid #6ee7b7', backgroundColor: '#d1fae5', color: '#065f46', fontSize: 13, cursor: 'pointer', fontWeight: 700 }}>📊 Informe CSV</button>
      </div>

      {/* LISTA AGRUPADA POR TIPO DE AVERÍA
          Las abiertas van por grupos plegables (persianas, cristales,
          puertas...) para poder abrir uno y arreglarlas todas de una
          vez. Dentro de cada grupo, primero las que están en proceso y
          luego las pendientes, por orden de llegada. Las terminadas van
          todas al final, en su propio bloque plegado. */}
      {cargando ? (
        <div style={{ textAlign: 'center', padding: 40, color: '#888' }}>Cargando...</div>
      ) : incidenciasFiltradas.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 40, color: '#888' }}><div style={{ fontSize: 36, marginBottom: 8 }}>🔧</div>No hay incidencias con esos filtros</div>
      ) : (
        <div>
          {grupos.length > 0 && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 8 }}>
              <button onClick={() => setGruposAbiertos(Object.fromEntries(grupos.map(g => [g.tipo.id, true])))} style={{ background: 'none', border: 'none', color: azul, fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>▾ Abrir todos</button>
              <button onClick={() => setGruposAbiertos({})} style={{ background: 'none', border: 'none', color: azul, fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>▸ Cerrar todos</button>
            </div>
          )}

          {grupos.map(g => {
            const abiertoG = !!gruposAbiertos[g.tipo.id];
            const nPend = g.items.filter(i => i.estado === 'pendiente').length;
            const nProc = g.items.filter(i => i.estado === 'en_proceso').length;
            return (
              <div key={g.tipo.id} style={{ marginBottom: 10 }}>
                <button onClick={() => alternarGrupo(g.tipo.id)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', borderRadius: 12, border: `1.5px solid ${abiertoG ? azul : '#e2e8f0'}`, backgroundColor: 'white', cursor: 'pointer', boxShadow: '0 1px 4px rgba(0,0,0,0.06)', textAlign: 'left' }}>
                  <span style={{ fontSize: 22 }}>{g.tipo.emoji}</span>
                  <span style={{ flex: 1, fontWeight: 700, fontSize: 15, color: azul }}>{g.tipo.label}</span>
                  {nPend > 0 && <span style={{ padding: '3px 10px', borderRadius: 20, backgroundColor: '#fef3c7', color: '#92400e', fontWeight: 700, fontSize: 12 }}>⏳ {nPend}</span>}
                  {nProc > 0 && <span style={{ padding: '3px 10px', borderRadius: 20, backgroundColor: '#dbeafe', color: '#1e40af', fontWeight: 700, fontSize: 12 }}>🔧 {nProc}</span>}
                  <span style={{ fontSize: 14, color: '#888', width: 14 }}>{abiertoG ? '▾' : '▸'}</span>
                </button>
                {abiertoG && (
                  <div style={{ padding: '10px 0 0 12px', borderLeft: '3px solid #e2e8f0', marginLeft: 14, marginTop: 6 }}>
                    <button onClick={() => { setSeccionParte(g.tipo.id); setPestana('profesional'); }} style={{ marginBottom: 10, padding: '7px 14px', borderRadius: 7, border: `1.5px solid ${azul}`, backgroundColor: '#eef2f7', color: azul, fontSize: 13, cursor: 'pointer', fontWeight: 700 }}>🧰 Parte de trabajo de {g.tipo.label.toLowerCase()}</button>
                    {g.items.map(inc => tarjeta(inc, false))}
                  </div>
                )}
              </div>
            );
          })}

          {/* Las resueltas no ocupan sitio: solo un enlace discreto al
              final por si hace falta consultarlas o borrarlas. */}
          {terminadas.length > 0 && (
            <div style={{ marginTop: grupos.length ? 18 : 0, textAlign: 'center' }}>
              <button onClick={() => alternarGrupo('__terminadas')} style={{ background: 'none', border: 'none', color: '#64748b', fontSize: 13, cursor: 'pointer', fontWeight: 600, textDecoration: 'underline' }}>
                {terminadasAbiertas ? 'Ocultar resueltas' : `Ver resueltas (${terminadas.length})`}
              </button>
              {terminadasAbiertas && (
                <div style={{ marginTop: 8, opacity: 0.8, textAlign: 'left' }}>
                  {terminadas.map(inc => tarjeta(inc, true))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      </>)}

      {/* MODAL GESTIÓN */}
      {abierta && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }} onClick={e => e.target === e.currentTarget && setAbierta(null)}>
          <div style={{ backgroundColor: 'white', borderRadius: 14, padding: 24, maxWidth: 480, width: '100%', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontWeight: 800, fontSize: 16, color: azul }}>🔧 Gestionar incidencia</div>
              <button onClick={() => setAbierta(null)} style={{ background: 'none', border: 'none', fontSize: 22, cursor: 'pointer', color: '#888' }}>✕</button>
            </div>
            <div style={{ fontSize: 14, color: '#555', marginBottom: 4 }}><strong>{abierta.estancia}</strong>{abierta.ubicacion_exacta ? ` · ${abierta.ubicacion_exacta}` : ''}</div>
            <div style={{ fontSize: 13, color: '#888', marginBottom: 16 }}>{abierta.descripcion}</div>
            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 13, fontWeight: 600, color: azul, display: 'block', marginBottom: 6 }}>💬 Comentario (opcional)</label>
              <textarea value={comentario} onChange={e => setComentario(e.target.value)} placeholder="Ej: Avisado el técnico, se revisará el martes..." rows={3} style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1.5px solid #ddd', fontSize: 13, boxSizing: 'border-box', resize: 'vertical' }} />
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {abierta.estado === 'pendiente' && (
                <button onClick={() => cambiarEstado(abierta.id, 'en_proceso')} disabled={procesando} style={{ flex: 1, padding: 11, borderRadius: 8, border: 'none', backgroundColor: '#dbeafe', color: '#1e40af', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>🔧 Poner en proceso</button>
              )}
              {abierta.estado === 'en_proceso' && (
                <button onClick={() => cambiarEstado(abierta.id, 'resuelta')} disabled={procesando} style={{ flex: 1, padding: 11, borderRadius: 8, border: 'none', backgroundColor: '#d1fae5', color: '#065f46', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>✅ Marcar como resuelta</button>
              )}
              <button onClick={() => setAbierta(null)} style={{ padding: '11px 18px', borderRadius: 8, border: '1.5px solid #ddd', backgroundColor: '#f5f5f5', color: '#555', fontWeight: 600, fontSize: 14, cursor: 'pointer' }}>Cancelar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function SeccionCompras({ compras, setCompras, cargando, setCargando, filtroEstado, setFiltroEstado, filtroDpto, setFiltroDpto, filtroProveedor, setFiltroProveedor, filtroDesde, setFiltroDesde, filtroHasta, setFiltroHasta, compraAbierta, setCompraAbierta, comentario, setComentario, procesando, setProcesando }) {
  const verde = '#1e6b2e';
  const azul = '#1e3a5f';
  const [mensaje, setMensaje] = useState(null);
  const [modalRegistro, setModalRegistro] = useState(false);
  const [registro, setRegistro] = useState({ proveedor: '', articulos: [{ nombre: '', cantidad: 1, precio: '', iva: '21' }] });
  const [enviandoRegistro, setEnviandoRegistro] = useState(false);

  useEffect(() => { cargar(); }, []);

  async function cargar() {
    setCargando(true);
    const { compras: data } = await fetch('/api/compras?todas=1').then(r => r.json());
    setCompras(data || []);
    setCargando(false);
  }

  async function cambiarEstado(id, estado) {
    setProcesando(true);
    const r = await fetch('/api/solicitudes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tabla: 'compras', accion: 'resolver', id, datos: { estado, comentario_secretario: comentario || null } }) });
    setProcesando(false);
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      mostrarMensaje(`❌ No se ha podido cambiar: ${j.error || r.status}`, 'error');
      return;
    }
    setCompraAbierta(null);
    setComentario('');
    mostrarMensaje(`✅ Solicitud marcada como "${estado}"`, 'ok');
    cargar();
  }

  async function registrarCompraDirecta() {
    const arts = registro.articulos.filter(a => a.nombre.trim());
    if (!arts.length) { mostrarMensaje('Añade al menos un artículo.', 'error'); return; }
    setEnviandoRegistro(true);
    const articulosConIva = arts.map(a => ({
      nombre: a.nombre.trim(),
      cantidad: Number(a.cantidad) || 1,
      precio: a.precio ? parseFloat(a.precio) : null,
      iva: ivaDe(a.iva),
    }));
    const total = articulosConIva.reduce((sum, a) => sum + (a.precio || 0) * a.cantidad * (1 + ivaDe(a.iva) / 100), 0);
    const nombreSecretario = typeof window !== 'undefined' ? (sessionStorage.getItem('profesor_nombre') || 'Secretaría') : 'Secretaría';
    const _rc = await fetch('/api/solicitudes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tabla: 'compras',
        accion: 'crear',
        datos: {
          profesor_nombre: nombreSecretario,
          departamento: 'Secretaría',
          tipo: 'ya_comprado',
          estado: 'aprobada',
          proveedor: registro.proveedor.trim() || null,
          articulos: articulosConIva,
          total_estimado: total > 0 ? total : null,
          comentario_secretario: 'Compra registrada directamente por secretaría',
        },
      }),
    });
    const error = _rc.ok ? null : await _rc.json();
    setEnviandoRegistro(false);
    if (error) { mostrarMensaje('Error: ' + error.message, 'error'); return; }
    mostrarMensaje('✅ Compra registrada correctamente', 'ok');
    setModalRegistro(false);
    setRegistro({ proveedor: '', articulos: [{ nombre: '', cantidad: 1, precio: '', iva: '21' }] });
    cargar();
  }

  function addArticuloRegistro() {
    setRegistro(r => ({ ...r, articulos: [...r.articulos, { nombre: '', cantidad: 1, precio: '', iva: '21' }] }));
  }

  function updateArticuloRegistro(i, campo, valor) {
    setRegistro(r => ({ ...r, articulos: r.articulos.map((a, idx) => idx === i ? { ...a, [campo]: valor } : a) }));
  }

  const totalRegistro = registro.articulos.reduce((sum, a) => {
    return sum + (parseFloat(a.precio) || 0) * (parseInt(a.cantidad) || 1) * (1 + ivaDe(a.iva) / 100);
  }, 0);

  function mostrarMensaje(texto, tipo) {
    setMensaje({ texto, tipo });
    setTimeout(() => setMensaje(null), 4000);
  }

  const ESTADOS = {
    todos:     { label: 'Todas',    bg: '#f5f5f5', color: '#555' },
    pendiente: { label: 'Pendiente', bg: '#fef3c7', color: '#92400e', emoji: '⏳' },
    aprobada:  { label: 'Aprobada',  bg: '#d1fae5', color: '#065f46', emoji: '✅' },
    rechazada: { label: 'Rechazada', bg: '#fee2e2', color: '#991b1b', emoji: '❌' },
    comprado:  { label: 'Comprado',  bg: '#dbeafe', color: '#1e40af', emoji: '📦' },
  };

  // Filtros aplicados
  const comprasFiltradas = compras.filter(c => {
    if (filtroEstado !== 'todos' && c.estado !== filtroEstado) return false;
    if (filtroDpto && !c.departamento?.toLowerCase().includes(filtroDpto.toLowerCase())) return false;
    if (filtroProveedor && !c.proveedor?.toLowerCase().includes(filtroProveedor.toLowerCase()) && !String(c.numero || '').includes(filtroProveedor)) return false;
    if (filtroDesde && c.created_at < filtroDesde) return false;
    if (filtroHasta && c.created_at.slice(0,10) > filtroHasta) return false;
    return true;
  });

  const totalFiltrado = comprasFiltradas.reduce((sum, c) => sum + (parseFloat(c.total_estimado) || 0), 0);

  return (
    <div>
      {mensaje && <div style={{ marginBottom: 12, padding: '10px 16px', borderRadius: 10, backgroundColor: mensaje.tipo === 'ok' ? '#d1fae5' : '#fee2e2', color: mensaje.tipo === 'ok' ? '#065f46' : '#991b1b', fontWeight: 600, fontSize: 14 }}>{mensaje.texto}</div>}

      {/* FILTROS */}
      <div style={{ backgroundColor: 'white', borderRadius: 12, padding: 16, marginBottom: 16, boxShadow: '0 1px 4px rgba(0,0,0,0.08)' }}>
        <div style={{ fontWeight: 700, fontSize: 13, color: azul, marginBottom: 12 }}>🔍 Filtros de búsqueda</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
          <div>
            <label style={{ fontSize: 11, color: '#888', display: 'block', marginBottom: 4 }}>Estado</label>
            <select value={filtroEstado} onChange={e => setFiltroEstado(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: 7, border: '1.5px solid #ddd', fontSize: 13 }}>
              {Object.entries(ESTADOS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 11, color: '#888', display: 'block', marginBottom: 4 }}>Departamento</label>
            <input value={filtroDpto} onChange={e => setFiltroDpto(e.target.value)} placeholder="Todos..." style={{ width: '100%', padding: '8px 10px', borderRadius: 7, border: '1.5px solid #ddd', fontSize: 13, boxSizing: 'border-box' }} />
          </div>
          <div>
            <label style={{ fontSize: 11, color: '#888', display: 'block', marginBottom: 4 }}>Proveedor o nº</label>
            <input value={filtroProveedor} onChange={e => setFiltroProveedor(e.target.value)} placeholder="Amazon, Leroy, nº..." style={{ width: '100%', padding: '8px 10px', borderRadius: 7, border: '1.5px solid #ddd', fontSize: 13, boxSizing: 'border-box' }} />
          </div>
          <div>
            <label style={{ fontSize: 11, color: '#888', display: 'block', marginBottom: 4 }}>Desde</label>
            <input type="date" value={filtroDesde} onChange={e => setFiltroDesde(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: 7, border: '1.5px solid #ddd', fontSize: 13, boxSizing: 'border-box' }} />
          </div>
          <div>
            <label style={{ fontSize: 11, color: '#888', display: 'block', marginBottom: 4 }}>Hasta</label>
            <input type="date" value={filtroHasta} onChange={e => setFiltroHasta(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: 7, border: '1.5px solid #ddd', fontSize: 13, boxSizing: 'border-box' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button onClick={() => { setFiltroEstado('todos'); setFiltroDpto(''); setFiltroProveedor(''); setFiltroDesde(''); setFiltroHasta(''); }} style={{ width: '100%', padding: '8px 10px', borderRadius: 7, border: '1.5px solid #ddd', backgroundColor: '#f5f5f5', color: '#555', fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>🔄 Borrar filtros</button>
          </div>
        </div>
        <div style={{ marginTop: 10, fontSize: 13, color: '#888', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span><strong style={{ color: azul }}>{comprasFiltradas.length}</strong> solicitudes · Total estimado: <strong style={{ color: verde }}>{totalFiltrado.toFixed(2)} €</strong></span>
          <button onClick={() => setModalRegistro(true)} style={{ padding: '8px 16px', borderRadius: 8, border: 'none', backgroundColor: verde, color: 'white', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>➕ Registrar compra</button>
        </div>
      </div>

      {/* LISTA */}
      {cargando ? (
        <div style={{ textAlign: 'center', padding: 40, color: '#888' }}>Cargando...</div>
      ) : comprasFiltradas.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 40, color: '#888' }}><div style={{ fontSize: 36, marginBottom: 8 }}>🛒</div>No hay solicitudes con esos filtros</div>
      ) : comprasFiltradas.map(c => {
        const est = ESTADOS[c.estado] || ESTADOS.pendiente;
        const arts = Array.isArray(c.articulos) ? c.articulos : [];
        return (
          <div key={c.id} style={{ backgroundColor: 'white', borderRadius: 12, padding: 16, marginBottom: 10, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', borderLeft: `4px solid ${est.color}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 15, color: azul }}>{c.numero && <span style={{ marginRight: 8 }}>Nº {c.numero}</span>}{c.profesor_nombre}</div>
                <div style={{ fontSize: 12, color: '#888' }}>{c.departamento} · {new Date(c.created_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                <div style={{ fontSize: 13, color: '#555', marginTop: 4 }}>
                  {c.tipo === 'ya_comprado' ? '🧾 Ya comprado' : '🛍️ Solicitud de pedido'}
                  {c.proveedor ? ` · ${c.proveedor}` : ''}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                <span style={{ padding: '4px 12px', borderRadius: 20, backgroundColor: est.bg, color: est.color, fontWeight: 700, fontSize: 12 }}>{est.emoji} {est.label}</span>
                {faltaFactura(c) && <span style={{ padding: '3px 10px', borderRadius: 20, backgroundColor: '#fff7ed', color: '#c2410c', fontWeight: 700, fontSize: 11 }}>⚠️ Sin factura</span>}
              </div>
            </div>

            <div style={{ marginTop: 10, borderTop: '1px solid #f0f0f0', paddingTop: 10 }}>
              {arts.map((a, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#555', marginBottom: 4 }}>
                  <span>• {a.nombre} × {a.cantidad}{a.descripcion ? ` — ${a.descripcion}` : ''}</span>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    {a.precio && (
                      <span style={{ color: '#888', fontSize: 12 }}>
                        {(a.precio * a.cantidad).toFixed(2)} € + IVA {ivaDe(a.iva)}% = <strong style={{ color: verde }}>{(a.precio * a.cantidad * (1 + ivaDe(a.iva) / 100)).toFixed(2)} €</strong>
                      </span>
                    )}
                    {a.enlace && <a href={a.enlace} target="_blank" rel="noopener noreferrer" style={{ color: '#1e40af', fontSize: 12, fontWeight: 600 }}>🔗 Ver</a>}
                    {a.archivo_url && <a href={a.archivo_url} target="_blank" rel="noopener noreferrer" style={{ color: '#7c3aed', fontSize: 12, fontWeight: 600 }}>📎 Doc</a>}
                  </div>
                </div>
              ))}
              {c.total_estimado > 0 && (
                <div style={{ marginTop: 8, padding: '8px 12px', backgroundColor: '#f8fdf8', borderRadius: 7, border: '1px solid #e0e0e0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#666' }}>
                    <span>Base imponible:</span>
                    <span>{arts.reduce((s, a) => s + (a.precio || 0) * a.cantidad, 0).toFixed(2)} €</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#666' }}>
                    <span>IVA:</span>
                    <span>{(parseFloat(c.total_estimado) - arts.reduce((s, a) => s + (a.precio || 0) * a.cantidad, 0)).toFixed(2)} €</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, color: azul, fontSize: 14, borderTop: '1px solid #ddd', marginTop: 4, paddingTop: 4 }}>
                    <span>Total (con IVA):</span>
                    <span>{parseFloat(c.total_estimado).toFixed(2)} €</span>
                  </div>
                </div>
              )}
              <AdjuntosCompra
                compra={c}
                puedeAdjuntar
                onCambio={(campo, url) => setCompras(prev => prev.map(x => x.id === c.id ? { ...x, [campo]: url } : x))}
              />
            </div>

            {c.comentario_secretario && (
              <div style={{ marginTop: 8, padding: '7px 12px', backgroundColor: '#f0f4f0', borderRadius: 7, fontSize: 12, color: '#444' }}>💬 {c.comentario_secretario}</div>
            )}

            {/* BOTONES DE ACCIÓN */}
            {c.estado === 'pendiente' && (
              <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button onClick={() => { setCompraAbierta(c); setComentario(''); }} style={{ padding: '7px 14px', borderRadius: 7, border: '1.5px solid #ddd', backgroundColor: '#f5f5f5', color: '#333', fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>📝 Gestionar</button>
              </div>
            )}
            {c.estado === 'aprobada' && (
              <div style={{ marginTop: 12 }}>
                <button onClick={() => cambiarEstado(c.id, 'comprado')} style={{ padding: '7px 14px', borderRadius: 7, border: '1.5px solid #93c5fd', backgroundColor: '#dbeafe', color: '#1e40af', fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>📦 Marcar como comprado</button>
              </div>
            )}
            {c.estado === 'comprado' && (
              <div style={{ marginTop: 12 }}>
                <button onClick={async () => {
                  if (!confirm('¿Eliminar esta solicitud? Esta acción no se puede deshacer.')) return;
                  await fetch('/api/solicitudes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tabla: 'compras', accion: 'borrar', id: c.id }) });
                  mostrarMensaje('🗑️ Solicitud eliminada correctamente', 'ok');
                  cargar();
                }} style={{ padding: '7px 14px', borderRadius: 7, border: '1.5px solid #fca5a5', backgroundColor: '#fee2e2', color: '#991b1b', fontSize: 13, cursor: 'pointer', fontWeight: 600 }}>
                  🗑️ Eliminar (factura contabilizada)
                </button>
              </div>
            )}
          </div>
        );
      })}

      {/* MODAL GESTIÓN */}
      {compraAbierta && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }} onClick={e => e.target === e.currentTarget && setCompraAbierta(null)}>
          <div style={{ backgroundColor: 'white', borderRadius: 14, padding: 24, maxWidth: 500, width: '100%', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontWeight: 800, fontSize: 16, color: azul }}>🛒 Gestionar solicitud</div>
              <button onClick={() => setCompraAbierta(null)} style={{ background: 'none', border: 'none', fontSize: 22, cursor: 'pointer', color: '#888' }}>✕</button>
            </div>
            <div style={{ fontSize: 14, color: '#555', marginBottom: 4 }}><strong>{compraAbierta.profesor_nombre}</strong> · {compraAbierta.departamento}</div>
            <div style={{ fontSize: 13, color: '#888', marginBottom: 16 }}>{compraAbierta.tipo === 'ya_comprado' ? '🧾 Ya comprado' : '🛍️ Solicitud de pedido'}{compraAbierta.proveedor ? ` · ${compraAbierta.proveedor}` : ''}</div>
            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 13, fontWeight: 600, color: azul, display: 'block', marginBottom: 6 }}>💬 Comentario (opcional)</label>
              <textarea value={comentario} onChange={e => setComentario(e.target.value)} placeholder="Motivo de aprobación o rechazo..." rows={3} style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1.5px solid #ddd', fontSize: 13, boxSizing: 'border-box', resize: 'vertical' }} />
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button onClick={() => cambiarEstado(compraAbierta.id, 'aprobada')} disabled={procesando} style={{ flex: 1, padding: '11px', borderRadius: 8, border: 'none', backgroundColor: '#d1fae5', color: '#065f46', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>✅ Aprobar</button>
              <button onClick={() => cambiarEstado(compraAbierta.id, 'rechazada')} disabled={procesando} style={{ flex: 1, padding: '11px', borderRadius: 8, border: 'none', backgroundColor: '#fee2e2', color: '#991b1b', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>❌ Rechazar</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL REGISTRO DIRECTO SECRETARÍA */}
      {modalRegistro && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }} onClick={e => e.target === e.currentTarget && setModalRegistro(false)}>
          <div style={{ backgroundColor: 'white', borderRadius: 14, padding: 24, maxWidth: 520, width: '100%', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontWeight: 800, fontSize: 16, color: azul }}>➕ Registrar compra (Secretaría)</div>
              <button onClick={() => setModalRegistro(false)} style={{ background: 'none', border: 'none', fontSize: 22, cursor: 'pointer', color: '#888' }}>✕</button>
            </div>
            <div style={{ fontSize: 12, color: '#888', marginBottom: 16, padding: '8px 12px', backgroundColor: '#f0f4f0', borderRadius: 8 }}>
              Esta compra quedará registrada directamente como <strong>Aprobada</strong> sin pasar por pendiente.
            </div>

            {/* Proveedor */}
            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 13, fontWeight: 600, color: azul, display: 'block', marginBottom: 5 }}>🏪 Proveedor</label>
              <input value={registro.proveedor} onChange={e => setRegistro(r => ({ ...r, proveedor: e.target.value }))} placeholder="Amazon, Leroy Merlín..." style={{ width: '100%', padding: '9px 12px', borderRadius: 7, border: '1.5px solid #ddd', fontSize: 13, boxSizing: 'border-box' }} />
            </div>

            {/* Artículos */}
            <label style={{ fontSize: 13, fontWeight: 600, color: azul, display: 'block', marginBottom: 8 }}>📦 Artículos *</label>
            {registro.articulos.map((a, i) => (
              <div key={i} style={{ backgroundColor: '#f8fdf8', borderRadius: 8, padding: 12, marginBottom: 8, border: '1.5px solid #e0e0e0', position: 'relative' }}>
                <input value={a.nombre} onChange={e => updateArticuloRegistro(i, 'nombre', e.target.value)} placeholder="Nombre del artículo *" style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1.5px solid #ddd', fontSize: 13, marginBottom: 6, boxSizing: 'border-box' }} />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
                  <div>
                    <label style={{ fontSize: 10, color: '#888', display: 'block', marginBottom: 2 }}>Cantidad</label>
                    <input type="number" min="1" value={a.cantidad} onChange={e => updateArticuloRegistro(i, 'cantidad', e.target.value)} style={{ width: '100%', padding: '7px 8px', borderRadius: 6, border: '1.5px solid #ddd', fontSize: 13, boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: 10, color: '#888', display: 'block', marginBottom: 2 }}>Precio s/IVA (€)</label>
                    <input type="number" min="0" step="0.01" value={a.precio} onChange={e => updateArticuloRegistro(i, 'precio', e.target.value)} placeholder="0.00" style={{ width: '100%', padding: '7px 8px', borderRadius: 6, border: '1.5px solid #ddd', fontSize: 13, boxSizing: 'border-box' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: 10, color: '#888', display: 'block', marginBottom: 2 }}>IVA (%)</label>
                    <select value={a.iva} onChange={e => updateArticuloRegistro(i, 'iva', e.target.value)} style={{ width: '100%', padding: '7px 8px', borderRadius: 6, border: '1.5px solid #ddd', fontSize: 13, boxSizing: 'border-box' }}>
                      <option value="0">0%</option>
                      <option value="4">4%</option>
                      <option value="10">10%</option>
                      <option value="21">21%</option>
                    </select>
                  </div>
                </div>
                {registro.articulos.length > 1 && (
                  <button onClick={() => setRegistro(r => ({ ...r, articulos: r.articulos.filter((_, idx) => idx !== i) }))} style={{ position: 'absolute', top: 8, right: 8, background: 'none', border: 'none', color: '#ccc', fontSize: 16, cursor: 'pointer' }}>✕</button>
                )}
              </div>
            ))}
            <button onClick={addArticuloRegistro} style={{ width: '100%', padding: 9, borderRadius: 7, border: `2px dashed ${verde}`, backgroundColor: 'white', color: verde, fontWeight: 700, fontSize: 13, cursor: 'pointer', marginBottom: 14 }}>＋ Añadir artículo</button>

            {totalRegistro > 0 && (
              <div style={{ backgroundColor: '#f0fdf4', borderRadius: 8, padding: '10px 14px', marginBottom: 14, display: 'flex', justifyContent: 'space-between', fontWeight: 700, color: verde, fontSize: 14 }}>
                <span>Total con IVA:</span><span>{totalRegistro.toFixed(2)} €</span>
              </div>
            )}

            <button onClick={registrarCompraDirecta} disabled={enviandoRegistro} style={{ width: '100%', padding: 13, borderRadius: 9, border: 'none', backgroundColor: verde, color: 'white', fontWeight: 800, fontSize: 15, cursor: enviandoRegistro ? 'not-allowed' : 'pointer', opacity: enviandoRegistro ? 0.7 : 1 }}>
              {enviandoRegistro ? '⏳ Registrando...' : '✅ Registrar compra'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Modal({ children, onClose, titulo }) {
  return (
    <div style={{
      position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      zIndex: 1000, padding: 16
    }} onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={{
        backgroundColor: 'white', borderRadius: 14, padding: 28,
        maxWidth: 680, width: '100%', maxHeight: '90vh', overflowY: 'auto',
        boxShadow: '0 20px 60px rgba(0,0,0,0.3)'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h2 style={{ margin: 0, fontSize: 20, color: '#1e6b2e' }}>{titulo}</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 22, cursor: 'pointer', color: '#888' }}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function FilaInfo({ label, valor }) {
  return (
    <div style={{ display: 'flex', gap: 12, padding: '8px 0', borderBottom: '1px solid #f0f0f0' }}>
      <span style={{ width: 160, fontWeight: 600, color: '#555', fontSize: 14, flexShrink: 0 }}>{label}</span>
      <span style={{ fontSize: 14, color: '#222' }}>{valor}</span>
    </div>
  );
}

function btnEstilo(bg, color, border) {
  return {
    padding: '7px 14px', borderRadius: 7, border: `1.5px solid ${border}`,
    backgroundColor: bg, color, cursor: 'pointer', fontWeight: 600, fontSize: 13
  };
}


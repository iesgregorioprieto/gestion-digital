'use client';

/**
 * EDITAR UNA ACTIVIDAD COMPLEMENTARIA DESDE JEFATURA
 *
 * Petición de Delia: corregir una actividad ya propuesta (fecha, horas,
 * grupos, acompañantes, lugar…) sin tener que borrarla y pedir al
 * profesor que la vuelva a enviar.
 *
 * Lo usa el equipo directivo, que puede cambiarlo TODO también con la
 * actividad ya autorizada: alumnado alumno a alumno, horas, responsable,
 * acompañantes… (Luis Javier, 8 dic. 2026). Con `deProfesor` lo usa el
 * propio profesor que la propuso, solo mientras está pendiente.
 * El servidor (/api/centro, acción «actualizar») comprueba ambas cosas.
 *
 * Si está autorizada, al guardar el servidor rehace solas las ausencias
 * de quienes van y, con ellas, las guardias.
 *
 * Alumnado que no va: sigue su horario normal; si el profesor que le
 * toca se va a la actividad, lo cubre la guardia (criterio de Delia).
 * Ya no se elige «profesor que se queda con ellos».
 */

import { useState, useEffect } from 'react';
import { confirmarHoras } from '@/lib/horasActividad';
import { consulta } from '@/lib/consulta';

const VERDE = '#1e6b2e';
const AZUL  = '#1e3a5f';
const ROJO  = '#991b1b';

const input = {
  width: '100%', padding: '10px 12px', borderRadius: 8, border: '1.5px solid #ddd',
  fontSize: 14, boxSizing: 'border-box', fontFamily: 'inherit', backgroundColor: 'white',
};

function Campo({ label, children }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: AZUL, marginBottom: 5 }}>{label}</label>
      {children}
    </div>
  );
}

function Chip({ activo, onClick, children }) {
  return (
    <button type="button" onClick={onClick} style={{
      padding: '5px 11px', borderRadius: 20, fontSize: 12.5, fontWeight: 600, cursor: 'pointer',
      border: `1.5px solid ${activo ? AZUL : '#d1d5db'}`,
      backgroundColor: activo ? AZUL : 'white', color: activo ? 'white' : '#444',
    }}>{children}</button>
  );
}

const hhmm = t => (t ? String(t).slice(0, 5) : '');
const HORAS = [
  { id: '1', label: '1ª · 8:30' }, { id: '2', label: '2ª · 9:25' }, { id: '3', label: '3ª · 10:20' },
  { id: '4', label: '4ª · 11:45' }, { id: '5', label: '5ª · 12:40' }, { id: '6', label: '6ª · 13:35' },
];
// Para una salida solo cuenta la autorización de actividades fuera del
// centro. «auth_salidas» es salir en el recreo (16-17 años) y no pinta
// nada aquí: por mirarla salían casi todos como «sin autorización».
const sinAutorizacion = al => al?.auth_actividades === false;
const nombreAlumno = al => `${al.apellidos || ''}${al.apellidos ? ', ' : ''}${al.nombre || ''}`;
const nombreProf = p => `${p.apellidos || ''}, ${p.nombre || ''}`.trim();

export default function EditarActividad({ actividad, onCerrar, onGuardada, deProfesor = false }) {
  const a = actividad;
  const [form, setForm] = useState({
    titulo: a.titulo || '',
    en_pga: a.en_pga === true,
    fecha_inicio: a.fecha_inicio || '',
    fecha_fin: a.fecha_fin || a.fecha_inicio || '',
    hora_salida: hhmm(a.hora_salida),
    hora_regreso: hhmm(a.hora_regreso),
    lugar: a.lugar || '',
    transporte: a.transporte || '',
    financiacion: a.financiacion || '',
    coste_alumno: a.coste_alumno ?? '',
    relacion_curricular: a.relacion_curricular || '',
    descripcion: a.descripcion || '',
    grupos: Array.isArray(a.grupos) ? a.grupos : [],
    acompanantes: Array.isArray(a.acompanantes) ? a.acompanantes : [],
    horas: Array.isArray(a.horas) ? a.horas.map(String) : [],
    profesor_id: a.profesor_id || '',
  });
  const [alumnosPorGrupo, setAlumnosPorGrupo] = useState({});  // grupo -> lista
  const [asistentes, setAsistentes] = useState({});            // grupo -> [ids]
  const [abiertos, setAbiertos] = useState({});                // grupo -> lista desplegada
  const [grupos, setGrupos] = useState([]);
  const [profesores, setProfesores] = useState([]);
  const [buscaProf, setBuscaProf] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const alternar = (k, v) => setForm(f => ({
    ...f, [k]: f[k].includes(v) ? f[k].filter(x => x !== v) : [...f[k], v],
  }));

  useEffect(() => {
    (async () => {
      const [{ data: gs }, { data: profs }] = await Promise.all([
        consulta('grupos').select('codigo').order('codigo'),
        consulta('profesores').select('id, nombre, apellidos').eq('estado', 'activo').order('apellidos'),
      ]);
      // Los grupos que ya tenía la actividad se conservan aunque no estén
      // en la tabla (curso anterior, código antiguo…), para no perderlos.
      const codigos = (gs || []).map(g => g.codigo).filter(Boolean);
      setGrupos([...new Set([...codigos, ...form.grupos])].sort());
      setProfesores(profs || []);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Alumnado de cada grupo marcado. Lo ya guardado se respeta; un grupo
  // nuevo va entero salvo quien no tiene autorización para actividades.
  useEffect(() => {
    const faltan = form.grupos.filter(g => !alumnosPorGrupo[g]);
    if (faltan.length === 0) return;
    let cancelado = false;
    (async () => {
      const listas = {}, marcados = {};
      const previos = a.alumnos_asistentes && typeof a.alumnos_asistentes === 'object' ? a.alumnos_asistentes : {};
      for (const g of faltan) {
        let lista = [];
        try {
          const r = await fetch(`/api/alumnos?grupo=${encodeURIComponent(g)}`);
          lista = (await r.json()).alumnos || [];
        } catch (e) { lista = []; }
        listas[g] = lista;
        const prev = previos[g];
        marcados[g] = prev === 'todos' ? lista.map(x => x.id)
          : Array.isArray(prev) ? prev
          : lista.filter(x => !sinAutorizacion(x)).map(x => x.id);
      }
      if (cancelado) return;
      setAlumnosPorGrupo(p => ({ ...p, ...listas }));
      setAsistentes(p => ({ ...marcados, ...p }));
    })();
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.grupos]);

  const vaEntero = g => {
    const lista = alumnosPorGrupo[g] || [];
    return lista.length > 0 && lista.every(x => (asistentes[g] || []).includes(x.id));
  };
  const alternarAlumno = (g, id) => setAsistentes(p => {
    const act = p[g] || [];
    return { ...p, [g]: act.includes(id) ? act.filter(x => x !== id) : [...act, id] };
  });

  async function guardar() {
    setError('');
    if (!form.titulo.trim())  return setError('Falta el título.');
    if (!form.fecha_inicio)   return setError('Falta la fecha.');
    if (form.fecha_fin && form.fecha_fin < form.fecha_inicio) return setError('La fecha de vuelta es anterior a la de salida.');
    if (form.grupos.length === 0) return setError('Selecciona al menos un grupo.');
    if (!deProfesor && !form.profesor_id) return setError('Falta el profesor/a responsable.');

    // Alumnado que asiste, grupo por grupo. Si el grupo no tiene alumnos
    // cargados se conserva lo que hubiera (o va entero si es nuevo).
    const previos = a.alumnos_asistentes && typeof a.alumnos_asistentes === 'object' ? a.alumnos_asistentes : {};
    const alumnos_asistentes = Object.fromEntries(form.grupos.map(g => {
      const lista = alumnosPorGrupo[g] || [];
      if (lista.length === 0) return [g, previos[g] !== undefined ? previos[g] : 'todos'];
      return [g, vaEntero(g) ? 'todos' : (asistentes[g] || [])];
    }));
    if (Object.values(alumnos_asistentes).every(v => Array.isArray(v) && v.length === 0)) {
      return setError('No hay ningún alumno marcado que asista.');
    }
    const quedaAlumnado = Object.values(alumnos_asistentes).some(v => v !== 'todos');
    const responsable = profesores.find(p => p.id === form.profesor_id);

    const datos = {
      titulo: form.titulo.trim(),
      en_pga: form.en_pga === true,
      fecha_inicio: form.fecha_inicio,
      fecha_fin: form.fecha_fin || form.fecha_inicio,
      hora_salida: form.hora_salida || null,
      hora_regreso: form.hora_regreso || null,
      lugar: form.lugar.trim() || null,
      transporte: form.transporte.trim() || null,
      financiacion: form.financiacion || null,
      coste_alumno: form.coste_alumno === '' || form.coste_alumno === null ? null : parseFloat(form.coste_alumno),
      relacion_curricular: form.relacion_curricular.trim() || null,
      descripcion: form.descripcion.trim(),
      grupos: form.grupos,
      acompanantes: form.acompanantes,
      horas: confirmarHoras(form.horas, form.hora_salida, form.hora_regreso),
      alumnos_asistentes,
      necesita_guardia: quedaAlumnado,
      profesor_guardia: null,
      ...(!deProfesor && form.profesor_id !== a.profesor_id && responsable ? {
        profesor_id: responsable.id,
        profesor_nombre: `${responsable.nombre || ''} ${responsable.apellidos || ''}`.trim(),
      } : {}),
    };

    setGuardando(true);
    const r = await fetch('/api/centro', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tabla: 'actividades', accion: 'actualizar', id: a.id, datos }),
    });
    setGuardando(false);
    if (!r.ok) {
      const e = await r.json().catch(() => ({}));
      return setError('No se ha podido guardar: ' + (e.error || 'error'));
    }

    const cambiaronHoras =
      datos.fecha_inicio !== a.fecha_inicio ||
      datos.fecha_fin !== (a.fecha_fin || a.fecha_inicio) ||
      hhmm(datos.hora_salida) !== hhmm(a.hora_salida) ||
      hhmm(datos.hora_regreso) !== hhmm(a.hora_regreso) ||
      JSON.stringify([...datos.horas].sort()) !== JSON.stringify([...(a.horas || []).map(String)].sort()) ||
      (datos.profesor_id && datos.profesor_id !== a.profesor_id) ||
      JSON.stringify([...datos.acompanantes].sort()) !== JSON.stringify([...(a.acompanantes || [])].sort());

    onGuardada({ ...a, ...datos }, cambiaronHoras);
  }

  const profsFiltrados = buscaProf.trim().length >= 2
    ? profesores.filter(p => nombreProf(p).toLowerCase().includes(buscaProf.trim().toLowerCase()))
    : [];
  const nombreDe = id => {
    const p = profesores.find(x => x.id === id);
    return p ? nombreProf(p) : '…';
  };
  const quedaAlumnado = form.grupos.some(g => (alumnosPorGrupo[g] || []).length > 0 && !vaEntero(g));

  return (
    <div onClick={onCerrar} style={{
      position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.45)', zIndex: 1000,
      display: 'flex', alignItems: 'flex-start', justifyContent: 'center', overflowY: 'auto', padding: '24px 12px',
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        backgroundColor: 'white', borderRadius: 14, width: '100%', maxWidth: 640, padding: 20,
        boxShadow: '0 10px 40px rgba(0,0,0,0.25)',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <div style={{ fontSize: 17, fontWeight: 800, color: AZUL }}>✏️ Editar actividad</div>
          <button onClick={onCerrar} style={{ border: 'none', background: 'none', fontSize: 22, cursor: 'pointer', color: '#888' }}>×</button>
        </div>
        <div style={{ fontSize: 12.5, color: '#666', marginBottom: 14 }}>
          {deProfesor
            ? 'Puedes corregirla mientras siga pendiente. Una vez autorizada, los cambios se piden a jefatura.'
            : <>Propuesta por <strong>{a.profesor_nombre || '—'}</strong>
              {a.estado === 'aprobada' && ' · Ya autorizada: al guardar se ajustan solas las ausencias y guardias de quienes van.'}</>}
        </div>

        <Campo label="Título *">
          <input value={form.titulo} onChange={e => set('titulo', e.target.value)} style={input} />
        </Campo>

        {!deProfesor && (
          <Campo label="Profesor/a responsable *">
            <select value={form.profesor_id} onChange={e => set('profesor_id', e.target.value)} style={input}>
              {form.profesor_id && !profesores.some(p => p.id === form.profesor_id) && (
                <option value={form.profesor_id}>{a.profesor_nombre || '…'}</option>
              )}
              {profesores.map(p => <option key={p.id} value={p.id}>{nombreProf(p)}</option>)}
            </select>
          </Campo>
        )}

        <Campo label="¿Figura en la PGA?">
          <div style={{ display: 'flex', gap: 8 }}>
            <Chip activo={form.en_pga} onClick={() => set('en_pga', true)}>✅ Sí</Chip>
            <Chip activo={!form.en_pga} onClick={() => set('en_pga', false)}>⚠️ No</Chip>
          </div>
        </Campo>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 10 }}>
          <Campo label="Fecha *">
            <input type="date" value={form.fecha_inicio} onChange={e => set('fecha_inicio', e.target.value)} style={input} />
          </Campo>
          <Campo label="Fecha de vuelta">
            <input type="date" value={form.fecha_fin} onChange={e => set('fecha_fin', e.target.value)} style={input} />
          </Campo>
          <Campo label="Hora de salida">
            <input type="time" value={form.hora_salida} onChange={e => set('hora_salida', e.target.value)} style={input} />
          </Campo>
          <Campo label="Hora de regreso">
            <input type="time" value={form.hora_regreso} onChange={e => set('hora_regreso', e.target.value)} style={input} />
          </Campo>
        </div>

        <Campo label="Horas que ocupa">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {HORAS.map(h => <Chip key={h.id} activo={form.horas.includes(h.id)} onClick={() => alternar('horas', h.id)}>{h.label}</Chip>)}
          </div>
          <div style={{ fontSize: 11.5, color: '#777', marginTop: 5 }}>
            Si marcas horas, mandan ellas; si no, cuentan la salida y el regreso. De esto dependen las guardias.
          </div>
        </Campo>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 10 }}>
          <Campo label="Lugar">
            <input value={form.lugar} onChange={e => set('lugar', e.target.value)} style={input} />
          </Campo>
          <Campo label="Transporte">
            <input value={form.transporte} onChange={e => set('transporte', e.target.value)} style={input} />
          </Campo>
          <Campo label="¿Quién la financia?">
            <select value={form.financiacion} onChange={e => set('financiacion', e.target.value)} style={input}>
              <option value="">— Sin indicar —</option>
              <option value="gratuita">Gratuita</option>
              <option value="alumnado">La paga el alumnado</option>
              <option value="centro">La paga el centro</option>
              <option value="mixta">Mixta: alumnado y centro</option>
            </select>
          </Campo>
          <Campo label="Coste por alumno (€)">
            <input type="number" step="0.01" min="0" value={form.coste_alumno}
              onChange={e => set('coste_alumno', e.target.value)} style={input} />
          </Campo>
        </div>

        <Campo label="Grupos *">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 170, overflowY: 'auto', padding: 2 }}>
            {grupos.map(g => (
              <Chip key={g} activo={form.grupos.includes(g)} onClick={() => alternar('grupos', g)}>{g}</Chip>
            ))}
          </div>
        </Campo>

        {form.grupos.length > 0 && (
          <Campo label="Alumnado que asiste">
            {form.grupos.map(g => {
              const lista = alumnosPorGrupo[g];
              const van = asistentes[g] || [];
              const entero = vaEntero(g);
              return (
                <div key={g} style={{ marginBottom: 8, border: `1.5px solid ${entero ? '#bbf7d0' : '#fde68a'}`, borderRadius: 9, overflow: 'hidden' }}>
                  <div style={{ padding: '7px 11px', backgroundColor: entero ? '#f0fdf4' : '#fffbeb', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 13 }}>{g}</strong>
                    <span style={{ fontSize: 12, fontWeight: 700, color: entero ? '#166534' : '#92400e' }}>
                      {!lista ? 'Cargando…' : lista.length === 0 ? 'sin alumnos cargados' : entero ? `✅ va entero (${lista.length})` : `⚠️ van ${van.length} de ${lista.length}`}
                    </span>
                    {lista?.length > 0 && (
                      <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                        <button type="button" onClick={() => setAsistentes(p => ({ ...p, [g]: entero ? [] : lista.map(x => x.id) }))}
                          style={{ padding: '3px 9px', borderRadius: 20, border: '1.5px solid #cbd5e1', background: 'white', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>
                          {entero ? 'Quitar todos' : 'Marcar todos'}
                        </button>
                        <button type="button" onClick={() => setAbiertos(p => ({ ...p, [g]: !p[g] }))}
                          style={{ padding: '3px 9px', borderRadius: 20, border: '1.5px solid #cbd5e1', background: 'white', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>
                          {abiertos[g] ? '▲ Ocultar' : '▼ Elegir alumnos'}
                        </button>
                      </span>
                    )}
                  </div>
                  {abiertos[g] && lista?.length > 0 && (
                    <div style={{ maxHeight: 200, overflowY: 'auto' }}>
                      {lista.map(al => {
                        const marcado = van.includes(al.id);
                        const sinAuth = sinAutorizacion(al);
                        return (
                          <label key={al.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 11px', borderTop: '1px solid #f1f5f9', fontSize: 13, cursor: 'pointer', backgroundColor: marcado && sinAuth ? '#fef2f2' : 'white' }}>
                            <input type="checkbox" checked={marcado} onChange={() => alternarAlumno(g, al.id)} />
                            <span style={{ color: marcado ? '#111' : '#94a3b8' }}>{nombreAlumno(al)}</span>
                            {sinAuth && (
                              <span style={{ marginLeft: 'auto', fontSize: 10.5, fontWeight: 800, color: ROJO, backgroundColor: '#fee2e2', padding: '2px 8px', borderRadius: 20 }}>
                                SIN AUTORIZACIÓN
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </Campo>
        )}

        <Campo label="Profesorado acompañante">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 7 }}>
            {form.acompanantes.length === 0 && <span style={{ fontSize: 12.5, color: '#999' }}>Nadie</span>}
            {form.acompanantes.map(id => (
              <Chip key={id} activo onClick={() => alternar('acompanantes', id)}>{nombreDe(id)} ✕</Chip>
            ))}
          </div>
          <input value={buscaProf} onChange={e => setBuscaProf(e.target.value)}
            placeholder="Escribe 2 letras para añadir a alguien…" style={input} />
          {profsFiltrados.length > 0 && (
            <div style={{ border: '1px solid #e5e7eb', borderRadius: 8, marginTop: 4, maxHeight: 160, overflowY: 'auto' }}>
              {profsFiltrados.filter(p => !form.acompanantes.includes(p.id)).slice(0, 12).map(p => (
                <div key={p.id} onClick={() => { alternar('acompanantes', p.id); setBuscaProf(''); }}
                  style={{ padding: '8px 11px', fontSize: 13, cursor: 'pointer', borderBottom: '1px solid #f1f5f9' }}>
                  {nombreProf(p)}
                </div>
              ))}
            </div>
          )}
        </Campo>

        {quedaAlumnado && (
          <div style={{ marginBottom: 12, padding: '9px 12px', borderRadius: 8, backgroundColor: '#fffbeb', border: '1.5px solid #fcd34d', color: '#78350f', fontSize: 12.5, lineHeight: 1.5 }}>
            No va el grupo entero: quien se queda sigue su horario normal. Si el profesor que le toca va a la actividad, esa hora la cubre la guardia.
          </div>
        )}

        <Campo label="Relación con el currículo">
          <textarea value={form.relacion_curricular} onChange={e => set('relacion_curricular', e.target.value)}
            rows={2} style={{ ...input, resize: 'vertical' }} />
        </Campo>
        <Campo label="Descripción">
          <textarea value={form.descripcion} onChange={e => set('descripcion', e.target.value)}
            rows={3} style={{ ...input, resize: 'vertical' }} />
        </Campo>

        {error && (
          <div style={{ padding: '9px 12px', borderRadius: 8, backgroundColor: '#fef2f2', border: '1.5px solid #fecaca', color: ROJO, fontSize: 13, fontWeight: 600, marginBottom: 10 }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 6 }}>
          <button onClick={onCerrar} style={{ padding: '9px 16px', borderRadius: 9, border: '1.5px solid #ddd', backgroundColor: 'white', color: '#555', fontWeight: 700, fontSize: 13.5, cursor: 'pointer' }}>
            Cancelar
          </button>
          <button onClick={guardar} disabled={guardando} style={{ padding: '9px 18px', borderRadius: 9, border: 'none', backgroundColor: VERDE, color: 'white', fontWeight: 700, fontSize: 13.5, cursor: 'pointer' }}>
            {guardando ? 'Guardando…' : '💾 Guardar cambios'}
          </button>
        </div>
      </div>
    </div>
  );
}

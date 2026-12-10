'use client';
import { useState, useEffect } from 'react';
import { reducirImagen } from '@/lib/reducirImagen';
import { hoyLocal } from '@/lib/fechas';
import { REGIMENES, ASISTENCIAS, BAJAS, MAX_FOTOS } from '@/lib/accidentes';

/**
 * NOTIFICAR UN ACCIDENTE O INCIDENTE (profesorado) — petición #269
 *
 * Los datos que pide María Luz (PRL) para pasarlos a ACÉRCATE:
 * nombre y DNI, antigüedad en el centro, departamento, hora y lugar,
 * descripción con fotos y si ha ido a urgencias de la Mutua o de la
 * Seguridad Social. Departamento, antigüedad y régimen salen de la ficha.
 */

const AZUL = '#1e3a5f';
const ROJO = '#b91c1c';

const campo = {
  width:'100%', boxSizing:'border-box', fontSize:15, padding:'10px 12px',
  border:'1px solid #cbd5e1', borderRadius:8, backgroundColor:'white', fontFamily:'inherit',
};

function Etiqueta({ children, nota }) {
  return (
    <div style={{ fontSize:13.5, fontWeight:800, color:'#334155', margin:'0 0 6px' }}>
      {children}{nota && <span style={{ fontWeight:500, color:'#64748b' }}> · {nota}</span>}
    </div>
  );
}

function Opcion({ activo, onClick, children, color = AZUL }) {
  return (
    <button type="button" onClick={onClick}
            style={{ textAlign:'left', padding:'10px 12px', borderRadius:10, cursor:'pointer', fontSize:14.5, lineHeight:1.35,
                     border:`2px solid ${activo ? color : '#e2e8f0'}`, backgroundColor: activo ? '#f8fafc' : 'white',
                     color:'#0f172a', fontWeight: activo ? 700 : 500 }}>
      {children}
    </button>
  );
}

function aDataUrl(archivo) {
  return new Promise((ok, mal) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = mal;
    r.readAsDataURL(archivo);
  });
}

function horaAhora() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// `inicial`: lo ya contestado en la guía paso a paso { clase, grave, quien, regimen }
export default function Formulario({ miFicha, onCreado, inicial }) {
  const empiezaOtro = inicial?.quien === 'otro';
  const [quien, setQuien] = useState(empiezaOtro ? 'otro' : 'yo');   // 'yo' | 'otro'
  const [profesores, setProfesores] = useState(null);
  const [otroId, setOtroId] = useState('');
  const [ficha, setFicha] = useState(empiezaOtro ? null : miFicha);
  const [d, setD] = useState(() => ({
    clase: inicial?.clase === 'incidente' ? 'incidente' : 'accidente', grave: !!inicial?.grave,
    regimen: empiezaOtro ? (['muface', 'solimat'].includes(inicial?.regimen) ? inicial.regimen : '') : (miFicha?.regimen || ''),
    nombre: empiezaOtro ? '' : (miFicha?.nombre || ''), dni: '',
    departamento: empiezaOtro ? '' : (miFicha?.departamento || ''),
    antiguedad_centro: empiezaOtro ? '' : (miFicha?.antiguedad_centro ?? ''),
    telefono: empiezaOtro ? '' : (miFicha?.telefono || ''),
    fecha: hoyLocal(), hora: horaAhora(), lugar: '', descripcion: '',
    asistencia: '', centro_asistencia: '', baja: 'no_se',
  }));
  const [fotos, setFotos] = useState([]);                  // [{ nombre, url }]
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [hecho, setHecho] = useState(null);

  const pon = (k, v) => setD(x => ({ ...x, [k]: v }));

  // Rellenar en nombre de un compañero: lista y datos de su ficha
  useEffect(() => {
    if (quien !== 'otro' || profesores) return;
    fetch('/api/accidentes?vista=profesores').then(r => r.json()).then(j => setProfesores(j.profesores || [])).catch(() => setProfesores([]));
  }, [quien, profesores]);

  function elegirQuien(q) {
    setQuien(q);
    if (q === 'yo') {
      setOtroId(''); setFicha(miFicha);
      setD(x => ({ ...x, regimen: miFicha?.regimen || '', nombre: miFicha?.nombre || '', departamento: miFicha?.departamento || '',
                   antiguedad_centro: miFicha?.antiguedad_centro ?? '', telefono: miFicha?.telefono || '', dni: '' }));
    } else {
      setFicha(null);
      setD(x => ({ ...x, regimen: '', nombre: '', departamento: '', antiguedad_centro: '', telefono: '', dni: '' }));
    }
  }

  async function elegirOtro(id) {
    setOtroId(id);
    if (!id) return;
    const r = await fetch(`/api/accidentes?vista=ficha&id=${id}`);
    const j = await r.json();
    if (j.ficha) {
      setFicha(j.ficha);
      setD(x => ({ ...x, nombre: j.ficha.nombre, departamento: j.ficha.departamento, antiguedad_centro: j.ficha.antiguedad_centro ?? '',
                   regimen: j.ficha.regimen || x.regimen || '', telefono: '' }));
    }
  }

  async function anadirFotos(e) {
    const archivos = [...(e.target.files || [])].slice(0, MAX_FOTOS - fotos.length);
    e.target.value = '';
    for (const a of archivos) {
      if (!a.type.startsWith('image/')) continue;
      const peq = await reducirImagen(a);
      const url = await aDataUrl(peq);
      setFotos(f => f.length < MAX_FOTOS ? [...f, { nombre: a.name, url }] : f);
    }
  }

  async function enviar() {
    setError('');
    if (quien === 'otro' && !otroId) { setError('Elige al compañero accidentado'); return; }
    setEnviando(true);
    try {
      const r = await fetch('/api/accidentes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accion: 'crear',
          datos: { ...d, profesor_id: quien === 'otro' ? otroId : '' },
          fotos: fotos.map(f => f.url),
        }),
      });
      const j = await r.json();
      if (!r.ok || !j.ok) { setError(j.error || 'No se ha podido enviar'); return; }
      setHecho(j.parte);
      onCreado && onCreado(j.parte);
    } catch (e) {
      setError('Sin conexión. Inténtalo de nuevo.');
    } finally {
      setEnviando(false);
    }
  }

  if (hecho) {
    return (
      <div style={{ backgroundColor:'#f0fdf4', border:'2px solid #86efac', borderRadius:12, padding:18, display:'grid', gap:10 }}>
        <div style={{ fontSize:20, fontWeight:900, color:'#166534' }}>✅ Parte enviado a PRL</div>
        <p style={{ margin:0, fontSize:15, lineHeight:1.45 }}>
          María Luz ya tiene el aviso y lo pasará a ACÉRCATE. Lo tienes en «Mis partes».
        </p>
        {hecho.clase === 'accidente' && hecho.regimen === 'solimat' && (
          <p style={{ margin:0, fontSize:15, lineHeight:1.45 }}>
            <strong>Solimat:</strong> si aún no ha ido al médico, que vaya al centro de Solimat con el volante de asistencia
            firmado y sellado (pídelo en Secretaría o al equipo directivo). Si es urgente, que vaya sin volante.
          </p>
        )}
        {hecho.clase === 'accidente' && hecho.regimen === 'muface' && (
          <p style={{ margin:0, fontSize:15, lineHeight:1.45 }}>
            <strong>MUFACE:</strong> que vaya a su entidad de MUFACE (nunca a Solimat) y guarde el informe de urgencias.
          </p>
        )}
        <button onClick={() => { setHecho(null); setFotos([]); setD(x => ({ ...x, lugar: '', descripcion: '', dni: '', asistencia: '', centro_asistencia: '', baja: 'no_se', grave: false })); }}
                style={{ justifySelf:'start', background:'none', border:'none', color:AZUL, fontWeight:700, cursor:'pointer', padding:0 }}>
          Rellenar otro parte
        </button>
      </div>
    );
  }

  const esAccidente = d.clase === 'accidente';

  return (
    <div style={{ display:'grid', gap:16 }}>
      <div style={{ backgroundColor:'#fef2f2', border:'1px solid #fca5a5', borderRadius:10, padding:'10px 14px', fontSize:14.5, color:'#7f1d1d', lineHeight:1.4 }}>
        Si es grave, <strong>primero llama al 112</strong>. Esto se puede rellenar después.
      </div>

      <section style={{ display:'grid', gap:8 }}>
        <Etiqueta>¿Qué ha pasado?</Etiqueta>
        <div style={{ display:'grid', gap:8, gridTemplateColumns:'repeat(auto-fit, minmax(220px, 1fr))' }}>
          <Opcion activo={d.clase === 'accidente'} onClick={() => pon('clase', 'accidente')} color={ROJO}>
            🤕 <strong>Accidente</strong><br /><span style={{ color:'#64748b', fontWeight:500 }}>Hay lesión, aunque sea leve</span>
          </Opcion>
          <Opcion activo={d.clase === 'incidente'} onClick={() => pon('clase', 'incidente')}>
            ⚠️ <strong>Incidente</strong><br /><span style={{ color:'#64748b', fontWeight:500 }}>Un susto sin lesión que pudo acabar mal</span>
          </Opcion>
        </div>
        {esAccidente && (
          <label style={{ display:'flex', gap:8, alignItems:'flex-start', fontSize:14.5, cursor:'pointer', marginTop:4 }}>
            <input type="checkbox" checked={d.grave} onChange={e => pon('grave', e.target.checked)} style={{ marginTop:3 }} />
            <span>Es <strong>grave</strong>, muy grave o ha afectado a más de 4 personas <span style={{ color:'#64748b' }}>(PRL tiene que comunicarlo de inmediato)</span></span>
          </label>
        )}
      </section>

      <section style={{ display:'grid', gap:8 }}>
        <Etiqueta>¿Quién se ha accidentado?</Etiqueta>
        <div style={{ display:'grid', gap:8, gridTemplateColumns:'repeat(auto-fit, minmax(220px, 1fr))' }}>
          <Opcion activo={quien === 'yo'} onClick={() => elegirQuien('yo')}>🙋 Yo</Opcion>
          <Opcion activo={quien === 'otro'} onClick={() => elegirQuien('otro')}>👥 Un compañero (lo relleno en su nombre)</Opcion>
        </div>
        {quien === 'otro' && (
          <select value={otroId} onChange={e => elegirOtro(e.target.value)} style={campo} aria-label="Compañero accidentado">
            <option value="">{profesores ? 'Elige al compañero…' : 'Cargando…'}</option>
            {(profesores || []).map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        )}
      </section>

      {(quien === 'yo' || otroId) && (
        <section style={{ display:'grid', gap:12, backgroundColor:'white', border:'1px solid #e2e8f0', borderRadius:12, padding:14 }}>
          <div style={{ display:'grid', gap:12, gridTemplateColumns:'repeat(auto-fit, minmax(220px, 1fr))' }}>
            <div>
              <Etiqueta>Nombre y apellidos</Etiqueta>
              <input value={d.nombre} readOnly style={{ ...campo, backgroundColor:'#f8fafc' }} />
            </div>
            <div>
              <Etiqueta nota="solo se guarda en este parte">DNI / NIE</Etiqueta>
              <input value={d.dni} onChange={e => pon('dni', e.target.value.toUpperCase())} placeholder="12345678Z"
                     autoComplete="off" style={{ ...campo, textTransform:'uppercase', fontFamily:'ui-monospace, monospace' }} />
            </div>
            <div>
              <Etiqueta>Departamento</Etiqueta>
              <input value={d.departamento} onChange={e => pon('departamento', e.target.value)} style={campo} />
            </div>
            <div>
              <Etiqueta nota="años">Antigüedad en el centro</Etiqueta>
              <input type="number" min="0" max="60" value={d.antiguedad_centro} onChange={e => pon('antiguedad_centro', e.target.value)} style={campo} />
            </div>
            {quien === 'yo' && (
              <div>
                <Etiqueta nota="por si PRL tiene que llamarte">Teléfono</Etiqueta>
                <input value={d.telefono} onChange={e => pon('telefono', e.target.value)} inputMode="tel" style={campo} />
              </div>
            )}
          </div>
          <div>
            <Etiqueta nota={ficha?.regimen ? 'según la ficha; cámbialo si no es correcto' : 'no consta en la ficha'}>Situación</Etiqueta>
            <div style={{ display:'grid', gap:8, gridTemplateColumns:'repeat(auto-fit, minmax(240px, 1fr))' }}>
              {Object.entries(REGIMENES).map(([k, r]) => (
                <Opcion key={k} activo={d.regimen === k} onClick={() => pon('regimen', k)}>{r.largo}</Opcion>
              ))}
            </div>
          </div>
        </section>
      )}

      <section style={{ display:'grid', gap:12, backgroundColor:'white', border:'1px solid #e2e8f0', borderRadius:12, padding:14 }}>
        <div style={{ display:'grid', gap:12, gridTemplateColumns:'repeat(auto-fit, minmax(160px, 1fr))' }}>
          <div>
            <Etiqueta>Fecha</Etiqueta>
            <input type="date" value={d.fecha} max={hoyLocal()} onChange={e => pon('fecha', e.target.value)} style={campo} />
          </div>
          <div>
            <Etiqueta>Hora</Etiqueta>
            <input type="time" value={d.hora} onChange={e => pon('hora', e.target.value)} style={campo} />
          </div>
        </div>
        <div>
          <Etiqueta nota="aula, taller, pasillo… o «in itinere» si fue de camino">Lugar</Etiqueta>
          <input value={d.lugar} onChange={e => pon('lugar', e.target.value)} placeholder="Ej.: Taller de carrocería B004" style={campo} />
        </div>
        <div>
          <Etiqueta>Breve descripción</Etiqueta>
          <textarea value={d.descripcion} onChange={e => pon('descripcion', e.target.value)} rows={4}
                    placeholder="Qué estaba haciendo y qué pasó" style={{ ...campo, resize:'vertical' }} />
        </div>
        <div>
          <Etiqueta nota={`hasta ${MAX_FOTOS}, del lugar o de lo que lo causó`}>Fotos</Etiqueta>
          <div style={{ display:'flex', gap:8, flexWrap:'wrap', alignItems:'center' }}>
            {fotos.map((f, i) => (
              <div key={i} style={{ position:'relative' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.url} alt={`Foto ${i + 1}`} style={{ width:84, height:84, objectFit:'cover', borderRadius:8, border:'1px solid #cbd5e1' }} />
                <button type="button" onClick={() => setFotos(x => x.filter((_, j) => j !== i))} aria-label="Quitar foto"
                        style={{ position:'absolute', top:-6, right:-6, width:24, height:24, borderRadius:'50%', border:'none',
                                 backgroundColor:ROJO, color:'white', fontWeight:900, cursor:'pointer' }}>×</button>
              </div>
            ))}
            {fotos.length < MAX_FOTOS && (
              <label style={{ display:'grid', placeItems:'center', width:84, height:84, borderRadius:8, border:'2px dashed #cbd5e1',
                              color:'#64748b', cursor:'pointer', fontSize:13, textAlign:'center' }}>
                📷<br />Añadir
                <input type="file" accept="image/*" multiple onChange={anadirFotos} style={{ display:'none' }} />
              </label>
            )}
          </div>
        </div>
      </section>

      {esAccidente && (
        <section style={{ display:'grid', gap:12, backgroundColor:'white', border:'1px solid #e2e8f0', borderRadius:12, padding:14 }}>
          <div>
            <Etiqueta>¿Ha ido al médico?</Etiqueta>
            <div style={{ display:'grid', gap:8 }}>
              {Object.entries(ASISTENCIAS)
                .filter(([k]) => !(d.regimen === 'muface' && k === 'mutua') && !(d.regimen === 'solimat' && k === 'muface'))
                .map(([k, a]) => (
                  <Opcion key={k} activo={d.asistencia === k} onClick={() => pon('asistencia', k)}>{a.label}</Opcion>
                ))}
            </div>
          </div>
          {d.asistencia && d.asistencia !== 'ninguna' && (
            <div>
              <Etiqueta nota="opcional">¿En qué centro?</Etiqueta>
              <input value={d.centro_asistencia} onChange={e => pon('centro_asistencia', e.target.value)}
                     placeholder="Ej.: Hospital de Valdepeñas" style={campo} />
            </div>
          )}
          <div>
            <Etiqueta>¿Hay baja?</Etiqueta>
            <div style={{ display:'grid', gap:8, gridTemplateColumns:'repeat(auto-fit, minmax(150px, 1fr))' }}>
              {Object.entries(BAJAS).map(([k, l]) => (
                <Opcion key={k} activo={d.baja === k} onClick={() => pon('baja', k)}>{l}</Opcion>
              ))}
            </div>
          </div>
        </section>
      )}

      {error && (
        <div role="alert" style={{ backgroundColor:'#fef2f2', border:'1px solid #fca5a5', color:'#991b1b', borderRadius:8, padding:'10px 12px', fontWeight:600 }}>
          {error}
        </div>
      )}

      <button onClick={enviar} disabled={enviando}
              style={{ padding:'14px 18px', borderRadius:10, border:'none', backgroundColor: enviando ? '#94a3b8' : ROJO,
                       color:'white', fontSize:16, fontWeight:800, cursor: enviando ? 'default' : 'pointer' }}>
        {enviando ? 'Enviando…' : 'Enviar parte a PRL'}
      </button>
    </div>
  );
}

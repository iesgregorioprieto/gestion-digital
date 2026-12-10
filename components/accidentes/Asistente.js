'use client';
import { useState } from 'react';
import { CENTRO, SOLIMAT_CERCANO } from './datos';
import { URL_VOLANTE_DUAL, URL_PROTOCOLO_DUAL, estiloDescarga } from './DocumentosDual';

/**
 * GUÍA PASO A PASO ANTE UN ACCIDENTE — idea de Luis Javier (10 dic. 2026)
 *
 * Dos preguntas (¿quién? y ¿cómo está?) y salen solo los pasos de ese
 * caso, con botones que hacen la acción: llamar, cómo llegar, rellenar
 * el parte con lo ya contestado. Se abre desde el cartel informativo.
 */

const AZUL = '#1e3a5f';
const ROJO = '#b91c1c';

const MAPS_SOLIMAT = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(SOLIMAT_CERCANO.direccion.replace(' · ', ', '))}`;

const QUIENES = {
  muface:   { icono: '👩‍🏫', titulo: 'Profesor funcionario de carrera o en prácticas', sub: 'MUFACE', color: '#4338ca', bg: '#eef2ff' },
  solimat:  { icono: '🧑‍🏫', titulo: 'Profesor interino o personal laboral', sub: 'Solimat', color: '#0f766e', bg: '#f0fdfa' },
  dual:     { icono: '🧑‍🔧', titulo: 'Alumno en formación dual o prácticas en empresa', sub: 'Solimat, siempre', color: '#1d4ed8', bg: '#eff6ff' },
  contrato: { icono: '📝', titulo: 'Alumno con contrato de formación', sub: 'Mutua de su empresa', color: '#57534e', bg: '#fafaf9' },
};

const ESTADOS = {
  grave:     { icono: '🚑', titulo: 'Grave', sub: 'Inconsciente, grave o en shock', color: '#b91c1c', bg: '#fef2f2' },
  medico:    { icono: '🏥', titulo: 'Necesita médico', sub: 'Consciente, pero necesita asistencia', color: '#c2410c', bg: '#fff7ed' },
  leve:      { icono: '🩹', titulo: 'Leve', sub: 'Consciente, con el botiquín basta', color: '#15803d', bg: '#f0fdf4' },
  incidente: { icono: '⚠️', titulo: 'Sin lesión', sub: 'Ha sido un susto que pudo acabar mal', color: '#475569', bg: '#f8fafc' },
};

// ── Botones de acción ───────────────────────────────────────────────
const estiloBoton = (color, relleno) => ({
  display:'inline-flex', alignItems:'center', gap:6, padding:'10px 14px', borderRadius:10, fontWeight:800, fontSize:15,
  textDecoration:'none', cursor:'pointer', border:`2px solid ${color}`,
  backgroundColor: relleno ? color : 'white', color: relleno ? 'white' : color,
});
const Llamar = ({ tel, children, color = ROJO, relleno = true }) =>
  <a href={`tel:${tel}`} style={estiloBoton(color, relleno)}>📞 {children}</a>;
const Mapa = () =>
  <a href={MAPS_SOLIMAT} target="_blank" rel="noopener noreferrer" style={estiloBoton(AZUL, false)}>📍 Cómo llegar</a>;

/**
 * Los pasos de cada caso. Cada paso: { t: título, d: detalle, acciones: [jsx] }
 * `parte` es la acción de abrir el formulario con lo ya contestado.
 */
function pasosDe(quien, estado, parte) {
  const esProfesor = quien === 'muface' || quien === 'solimat';
  const botonParte = (texto = 'Rellenar el parte para PRL') =>
    <button key="parte" onClick={parte} style={estiloBoton(ROJO, true)}>📝 {texto}</button>;
  const P = [];

  // Sin lesión: solo comunicarlo
  if (estado === 'incidente') {
    if (esProfesor) {
      P.push({ t: 'Comunícalo a PRL', d: 'Los incidentes también se comunican, para evitar que la próxima vez haya lesión. Plazo: 72 horas.', acciones: [botonParte('Rellenar el parte de incidente')] });
    } else {
      P.push({ t: 'Avisa al tutor del centro', d: 'Que lo sepa, por si hay que revisar algo en la empresa.' });
    }
    return P;
  }

  // Grave: lo primero el 112, sea quien sea
  if (estado === 'grave') {
    P.push({ t: 'Llama al 112 ahora', d: `Di el lugar: ${CENTRO.nombre}, ${CENTRO.direccion}. Si es en una empresa, su dirección.`, acciones: [<Llamar key="112" tel="112">Llamar al 112</Llamar>] });
    P.push({ t: 'Explica lo ocurrido y sigue sus indicaciones', d: 'No hace falta volante. Se puede ir a las urgencias del SESCAM (Hospital de Valdepeñas, en la misma avenida que el instituto).' });
    P.push({ t: 'Avisa al equipo directivo', d: quien === 'dual' || quien === 'contrato' ? 'Y la empresa, al tutor del centro.' : 'Que alguien acompañe al accidentado.' });
    if (esProfesor) P.push({ t: 'Comunícalo a PRL en cuanto puedas', d: 'Al ser grave, María Luz tiene que comunicarlo de inmediato. Lo puede rellenar un compañero.', acciones: [botonParte()] });
    if (quien === 'dual') P.push({ t: 'El tutor avisa a Secretaría', d: 'Para tramitar el parte Delt@, aunque haya ido sin volante.' });
    return P;
  }

  // Leve o necesita médico
  if (quien === 'muface') {
    if (estado === 'leve') {
      P.push({ t: 'Cúralo con el botiquín', d: 'Y avisa a tu superior o al equipo directivo.' });
    } else {
      P.push({ t: 'Ve a tu entidad de MUFACE', d: 'Al centro de urgencias de tu aseguradora o del sistema público, el que elegiste. Lleva tu tarjeta de MUFACE.' });
      P.push({ t: 'Nunca a Solimat', d: 'A los funcionarios de carrera y en prácticas no les atiende la mutua.', aviso: true });
      P.push({ t: 'Guarda el informe de urgencias', d: 'Hará falta para tramitarlo como accidente en acto de servicio.' });
    }
    P.push({ t: 'Comunícalo a PRL', d: 'Plazo: 72 horas.', acciones: [botonParte()] });
    return P;
  }

  if (quien === 'solimat') {
    if (estado === 'leve') {
      P.push({ t: 'Cúralo con el botiquín', d: 'Y avisa a tu superior o al equipo directivo.' });
    } else {
      P.push({ t: 'Pide el volante de asistencia', d: 'En Secretaría o a alguien del equipo directivo: va firmado y sellado. Si es urgente, ve sin volante y se arregla después.' });
      P.push({
        t: `Ve a Solimat: ${SOLIMAT_CERCANO.nombre}`,
        d: `${SOLIMAT_CERCANO.direccion} · ${SOLIMAT_CERCANO.horario}. Fuera de ese horario, llama al 900 111 072 y te dicen adónde ir.`,
        acciones: [<Mapa key="mapa" />, <Llamar key="cli" tel={SOLIMAT_CERCANO.tel.replace(/\s/g, '')} color={AZUL} relleno={false}>{SOLIMAT_CERCANO.tel}</Llamar>,
                   <Llamar key="900" tel="900111072" color={AZUL} relleno={false}>900 111 072</Llamar>],
      });
    }
    P.push({ t: 'Comunícalo a PRL', d: 'Plazo: 72 horas.', acciones: [botonParte()] });
    return P;
  }

  if (quien === 'dual') {
    P.push({ t: 'La empresa avisa enseguida al tutor del centro', d: 'El centro es quien le tiene dado de alta en la Seguridad Social.' });
    if (estado === 'leve') {
      P.push({ t: 'Botiquín de la empresa', d: 'Aunque no vaya al médico, el tutor tiene que comunicarlo.' });
    } else {
      P.push({ t: 'Va siempre a Solimat, con el volante del centro', d: 'El volante, firmado y sellado, se pide en Secretaría. Si es urgente, que vaya sin él. Para saber el centro de Solimat más cercano a la empresa: 900 111 072.',
               acciones: [<a key="vol" href={URL_VOLANTE_DUAL} style={estiloDescarga}>📄 Volante</a>,
                          <Llamar key="900" tel="900111072" color={AZUL} relleno={false}>900 111 072</Llamar>,
                          <Llamar key="ext" tel="+34925727272" color={AZUL} relleno={false}>Desde el extranjero</Llamar>] });
    }
    P.push({ t: 'El tutor avisa a Secretaría', d: 'Para tramitar el parte Delt@ (o la relación mensual si no hay baja). Sin él, Solimat no cubre los gastos.',
             acciones: [<a key="prot" href={URL_PROTOCOLO_DUAL} style={estiloDescarga}>📘 Protocolo de Solimat</a>] });
    return P;
  }

  // contrato
  P.push({ t: 'Le atiende la mutua de su empresa', d: 'Tiene contrato: el centro no da volante ni tramita el parte.' });
  P.push({ t: 'Avisa al tutor del centro', d: 'Para que esté al tanto.' });
  return P;
}

function Opcion({ op, onClick }) {
  return (
    <button onClick={onClick}
            style={{ display:'flex', alignItems:'center', gap:12, textAlign:'left', width:'100%', padding:'14px 16px', borderRadius:14,
                     border:`2px solid ${op.color}`, borderLeftWidth:8, backgroundColor:op.bg, cursor:'pointer' }}>
      <span style={{ fontSize:32 }} aria-hidden="true">{op.icono}</span>
      <span style={{ minWidth:0 }}>
        <span style={{ display:'block', fontSize:17, fontWeight:900, color:'#0f172a', lineHeight:1.25 }}>{op.titulo}</span>
        <span style={{ display:'block', fontSize:14, color:op.color, fontWeight:700, marginTop:2 }}>{op.sub}</span>
      </span>
    </button>
  );
}

function Respuesta({ etiqueta, op, onCambiar }) {
  return (
    <button onClick={onCambiar}
            style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'6px 12px', borderRadius:999, cursor:'pointer',
                     border:`1.5px solid ${op.color}`, backgroundColor:op.bg, fontSize:13.5, color:'#0f172a' }}>
      <span style={{ color:'#64748b' }}>{etiqueta}</span> <strong>{op.icono} {op.titulo}</strong> <span style={{ color:'#64748b' }}>✎</span>
    </button>
  );
}

export default function Asistente({ miFicha, onNotificar, onVerTodo }) {
  const [quien, setQuien] = useState(null);     // clave de QUIENES
  const [soyYo, setSoyYo] = useState(false);
  const [estado, setEstado] = useState(null);   // clave de ESTADOS

  const miRegimen = miFicha?.regimen;           // 'muface' | 'solimat' | null

  function elegirQuien(q, yo = false) { setQuien(q); setSoyYo(yo); }
  function reiniciar() { setQuien(null); setSoyYo(false); setEstado(null); }

  function abrirParte() {
    onNotificar && onNotificar({
      clase: estado === 'incidente' ? 'incidente' : 'accidente',
      grave: estado === 'grave',
      quien: soyYo ? 'yo' : 'otro',
      regimen: quien,
    });
  }

  const paso = !quien ? 1 : !estado ? 2 : 3;
  const pasos = paso === 3 ? pasosDe(quien, estado, abrirParte) : [];

  return (
    <div style={{ display:'grid', gap:16 }}>
      <a href="tel:112" style={{ textDecoration:'none', display:'flex', alignItems:'center', gap:14, backgroundColor:ROJO,
                                 color:'white', borderRadius:12, padding:'10px 16px' }}>
        <span style={{ fontSize:30, fontWeight:900, letterSpacing:1 }}>112</span>
        <span style={{ fontSize:14.5, lineHeight:1.35 }}><strong>Urgencia vital:</strong> llama sin esperar. Lo demás, después.</span>
      </a>

      {paso > 1 && (
        <div style={{ display:'flex', gap:8, flexWrap:'wrap', alignItems:'center' }}>
          <Respuesta etiqueta={soyYo ? 'Soy' : 'Quién:'} op={QUIENES[quien]} onCambiar={() => { setQuien(null); setEstado(null); }} />
          {estado && <Respuesta etiqueta="Cómo:" op={ESTADOS[estado]} onCambiar={() => setEstado(null)} />}
        </div>
      )}

      {paso === 1 && (
        <section style={{ display:'grid', gap:10 }}>
          <h2 style={{ fontSize:20, color:AZUL, margin:0 }}>¿Quién se ha accidentado?</h2>
          {miRegimen && (
            <button onClick={() => elegirQuien(miRegimen, true)}
                    style={{ display:'flex', alignItems:'center', gap:12, textAlign:'left', width:'100%', padding:'14px 16px', borderRadius:14,
                             border:`2px solid ${AZUL}`, borderLeftWidth:8, backgroundColor:'white', cursor:'pointer' }}>
              <span style={{ fontSize:32 }} aria-hidden="true">🙋</span>
              <span>
                <span style={{ display:'block', fontSize:17, fontWeight:900, color:'#0f172a' }}>Yo</span>
                <span style={{ display:'block', fontSize:14, color:AZUL, fontWeight:700, marginTop:2 }}>
                  Según tu ficha: {miRegimen === 'muface' ? 'MUFACE' : 'Solimat'}
                </span>
              </span>
            </button>
          )}
          {Object.entries(QUIENES).map(([k, op]) => (
            <Opcion key={k} op={op} onClick={() => elegirQuien(k)} />
          ))}
          <p style={{ margin:0, fontSize:13.5, color:'#64748b' }}>
            ¿Dudas entre carrera e interino? Los funcionarios de carrera y en prácticas son de MUFACE; los interinos, de Solimat.
          </p>
        </section>
      )}

      {paso === 2 && (
        <section style={{ display:'grid', gap:10 }}>
          <h2 style={{ fontSize:20, color:AZUL, margin:0 }}>¿Cómo está?</h2>
          {Object.entries(ESTADOS).map(([k, op]) => (
            <Opcion key={k} op={op} onClick={() => setEstado(k)} />
          ))}
        </section>
      )}

      {paso === 3 && (
        <section style={{ display:'grid', gap:10 }}>
          <h2 style={{ fontSize:20, color:AZUL, margin:0 }}>Qué hacer ahora</h2>
          <ol style={{ listStyle:'none', margin:0, padding:0, display:'grid', gap:10 }}>
            {pasos.map((p, i) => (
              <li key={i} style={{ display:'grid', gridTemplateColumns:'36px 1fr', gap:12, backgroundColor:'white', borderRadius:12, padding:'12px 14px',
                                   border:`1.5px solid ${p.aviso ? '#fca5a5' : '#e2e8f0'}` }}>
                <span style={{ display:'grid', placeItems:'center', width:32, height:32, borderRadius:'50%', fontWeight:900, fontSize:16,
                               backgroundColor: p.aviso ? ROJO : AZUL, color:'white' }}>{p.aviso ? '!' : i + 1}</span>
                <div style={{ display:'grid', gap:6, minWidth:0 }}>
                  <div style={{ fontSize:16.5, fontWeight:900, color: p.aviso ? ROJO : '#0f172a', lineHeight:1.3 }}>{p.t}</div>
                  {p.d && <div style={{ fontSize:14.5, color:'#334155', lineHeight:1.45 }}>{p.d}</div>}
                  {p.acciones && <div style={{ display:'flex', gap:8, flexWrap:'wrap', marginTop:2 }}>{p.acciones}</div>}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      <div style={{ display:'flex', gap:10, flexWrap:'wrap', justifyContent:'space-between', alignItems:'center' }}>
        {paso > 1
          ? <button onClick={reiniciar} style={{ background:'none', border:'none', color:AZUL, fontWeight:800, fontSize:14.5, cursor:'pointer', padding:0 }}>↺ Empezar de nuevo</button>
          : <span />}
        <button onClick={onVerTodo}
                style={{ backgroundColor:'white', border:'1px solid #cbd5e1', color:AZUL, fontWeight:700, fontSize:14,
                         padding:'8px 14px', borderRadius:8, cursor:'pointer' }}>
          📋 Volver al cartel
        </button>
      </div>
    </div>
  );
}

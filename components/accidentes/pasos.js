'use client';
import { CENTRO, SOLIMAT_CERCANO } from './datos';

/**
 * PASOS DE CADA CASO EN EL CARTEL INTERACTIVO — idea de Luis Javier (10 dic. 2026)
 *
 * Al tocar en el cartel un cuadro de «¿Cómo está?» y otro de «¿Quién?»
 * salen solo los pasos de esa combinación, con botones que hacen la
 * acción: llamar, cómo llegar, rellenar el parte con lo ya elegido.
 */

const AZUL = '#1e3a5f';
const ROJO = '#b91c1c';

const MAPS_SOLIMAT = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(SOLIMAT_CERCANO.direccion.replace(' · ', ', '))}`;

export const QUIENES = {
  muface:   { icono: '👩‍🏫', titulo: 'Profesor funcionario de carrera o en prácticas', sub: 'MUFACE', color: '#4338ca', bg: '#eef2ff' },
  solimat:  { icono: '🧑‍🏫', titulo: 'Profesor interino o personal laboral', sub: 'Solimat', color: '#0f766e', bg: '#f0fdfa' },
  dual:     { icono: '🧑‍🔧', titulo: 'Alumno en formación dual o prácticas en empresa', sub: 'Solimat, siempre', color: '#1d4ed8', bg: '#eff6ff' },
  contrato: { icono: '📝', titulo: 'Alumno con contrato de formación', sub: 'Mutua de su empresa', color: '#57534e', bg: '#fafaf9' },
};

export const ESTADOS = {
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
export function pasosDe(quien, estado, parte) {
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
               acciones: [<Llamar key="900" tel="900111072" color={AZUL} relleno={false}>900 111 072</Llamar>,
                          <Llamar key="ext" tel="+34925727272" color={AZUL} relleno={false}>Desde el extranjero</Llamar>] });
    }
    P.push({ t: 'El tutor avisa a Secretaría', d: 'Para tramitar el parte Delt@ (o la relación mensual si no hay baja). Sin él, Solimat no cubre los gastos.' });
    return P;
  }

  // contrato
  P.push({ t: 'Le atiende la mutua de su empresa', d: 'Tiene contrato: el centro no da volante ni tramita el parte.' });
  P.push({ t: 'Avisa al tutor del centro', d: 'Para que esté al tanto.' });
  return P;
}


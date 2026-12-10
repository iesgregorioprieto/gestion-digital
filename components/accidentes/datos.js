/**
 * Datos de la guía y el cartel de accidentes (teléfonos, centros, casos).
 * Se cambian aquí sin tocar las pantallas.
 */

export const CENTRO = {
  nombre: 'IES Gregorio Prieto',
  direccion: 'Avda. de los Estudiantes, s/n · Valdepeñas',
};

export const TELEFONOS = [
  { num: '112', tel: '112', txt: 'Emergencias', nota: 'Inconsciente, grave o en shock' },
  { num: '900 111 072', tel: '900111072', txt: 'Solimat 24 h (gratuito)', nota: 'Dónde ir, traslado urgente, dudas médicas' },
  { num: '+34 925 72 72 72', tel: '+34925727272', txt: 'Solimat desde el extranjero', nota: 'Alumnado de prácticas fuera de España' },
  { num: '926 271 131', tel: '926271131', txt: 'Solimat Ciudad Real', nota: 'C/ Alfonso Eanes, 3 · Ciudad Real' },
];

// Centro concertado de Solimat más cercano, según el listado del centro.
// Pendiente de confirmar por PRL con la red asistencial actual de Solimat.
export const SOLIMAT_CERCANO = {
  nombre: 'Clínica Capio Valdepeñas',
  direccion: 'C/ Esperanza, 3 · Valdepeñas',
  tel: '926 34 77 97',
  horario: 'L-V de 8:00 a 15:00 y de 17:00 a 20:00',
};
export const RED_SOLIMAT = 'https://www.solimat.com/red-centros.html';

export const SEMAFORO = [
  {
    color: '#15803d', bg: '#f0fdf4', borde: '#86efac', icono: '🩹',
    id: 'leve', titulo: 'Leve',
    sub: 'Consciente · no necesita médico',
    pasos: ['Cúralo con el botiquín.', 'Avisa a tu superior o al equipo directivo.'],
  },
  {
    color: '#c2410c', bg: '#fff7ed', borde: '#fdba74', icono: '🏥',
    id: 'medico', titulo: 'Necesita médico',
    sub: 'Consciente · necesita asistencia',
    pasos: ['Mira abajo adónde va según quién sea.', 'Si es de Solimat y dudas adónde ir: 900 111 072.'],
  },
  {
    color: '#b91c1c', bg: '#fef2f2', borde: '#fca5a5', icono: '🚑',
    id: 'grave', titulo: 'Grave',
    sub: 'Inconsciente · grave · en shock',
    pasos: ['Llama al 112.', 'Di el lugar: ' + CENTRO.nombre + ', ' + CENTRO.direccion + '.', 'Explica lo ocurrido y sigue sus indicaciones.', 'No hace falta volante.'],
  },
];

export const CASOS = [
  {
    id: 'muface',
    color: '#4338ca', bg: '#eef2ff', borde: '#a5b4fc', icono: '👩‍🏫',
    quien: 'Profesor funcionario de carrera o en prácticas',
    regimen: 'MUFACE',
    donde: 'Al centro de su entidad de MUFACE (su aseguradora o el sistema público, el que eligiera).',
    nunca: 'Nunca a Solimat.',
    lleva: 'Su tarjeta de MUFACE. Que le den el informe de urgencias y lo guarde.',
    avisa: 'A María Luz (PRL), con los datos del accidente.',
  },
  {
    id: 'solimat',
    color: '#0f766e', bg: '#f0fdfa', borde: '#5eead4', icono: '🧑‍🏫',
    quien: 'Profesor interino o personal laboral',
    regimen: 'Solimat',
    donde: 'Al centro de Solimat más cercano.',
    lleva: 'El volante de asistencia firmado y sellado (Secretaría o equipo directivo). Si es urgente, que vaya sin volante: se arregla después.',
    avisa: 'A María Luz (PRL), con los datos del accidente.',
  },
  {
    id: 'dual',
    color: '#1d4ed8', bg: '#eff6ff', borde: '#93c5fd', icono: '🧑‍🔧',
    quien: 'Alumno en formación dual o prácticas en empresa',
    regimen: 'Solimat, siempre',
    donde: 'Al centro de Solimat más cercano a la empresa.',
    lleva: 'El volante de asistencia del centro, firmado y sellado.',
    avisa: 'La empresa avisa enseguida al tutor del centro, y el tutor a Secretaría para tramitar el parte Delt@.',
  },
  {
    id: 'contrato',
    color: '#57534e', bg: '#fafaf9', borde: '#d6d3d1', icono: '📝',
    quien: 'Alumno con contrato de formación (régimen intensivo)',
    regimen: 'Mutua de su empresa',
    donde: 'Le atiende la mutua de la empresa que le ha contratado.',
    lleva: 'El centro no da volante.',
    avisa: 'Al tutor del centro, para que esté al tanto.',
  },
];


/**
 * ASIGNACIÓN DE GUARDIAS — motor único
 *
 * Toda la lógica que decide quién cubre a quién, sin React, para que
 * el servidor pueda preasignar por su cuenta y las pantallas se limiten
 * a mostrar lo que hay.
 *
 * REGLA ACORDADA (septiembre 2026, sustituye a la de agosto):
 *
 *   1. Primero, los que están de guardia en el sector del ausente.
 *      Quién sale lo decide la rotación (fichadas ÷ guardias semanales);
 *      entre los que salen, el del mismo departamento va a su grupo
 *      (20/10/2026, #219).
 *
 *   2. Al agotarse el propio sector:
 *        · falta alguien de FP  → le apoya OTRA FAMILIA PROFESIONAL, no
 *          GENERAL (corrección de José María, 27/09/2026). GENERAL solo
 *          entra si ya no queda nadie libre en ninguna familia de FP
 *          (ver GENERAL_ULTIMO_RECURSO_FP).
 *        · falta alguien de GENERAL → le apoya FP.
 *
 *   3. La rotación fuera del propio sector se lleva POR DEPARTAMENTO y
 *      proporcional a su tamaño, para que no bajen siempre los mismos.
 *      Un departamento de 3 profesores con 2 apoyos (0,67 por cabeza)
 *      va después de uno de 9 con 4 (0,44 por cabeza).
 *
 *   4. Un profesor por grupo. Nunca se juntan grupos.
 *
 *   5. Si no hay nadie, el hueco se devuelve igual con cubre = null,
 *      para que quede visible en rojo. Nunca se oculta.
 *
 * Solo cuentan para la rotación las guardias FICHADAS.
 *
 * ROTACIÓN POR FRANJA (decidido por Luis Javier, 22/10/2026)
 *
 *   A una hora concreta solo compiten los que están de guardia en esa
 *   franja (día + hora). Lo justo es que roten ENTRE ELLOS: sale quien
 *   menos veces haya salido en esa franja. Se llega en transición
 *   paulatina para no dar un vuelco al reparto:
 *
 *     · Hasta el 25/10: como antes, fichadas ÷ guardias semanales.
 *     · Del 26/10 al 22/12: mezcla. Cada lunes pesa un 10 % más lo de la
 *       franja (10 %, 20 % … 90 %) y un 10 % menos la media.
 *     · Desde el 11/01/2027, vuelta de Navidad: franja pura.
 *     · Una franja que ya está igualada (entre el que más y el que menos
 *       ha salido en ella hay 1 o menos) pasa a franja pura sin esperar.
 *
 *   A igualdad, desempata la media del curso (fichadas ÷ semanales).
 *
 * El recreo NO pasa por aquí: es vigilancia de zona, no sustituye a
 * nadie y se genera directamente del cuadrante.
 */

import { esHoraExtra } from '@/lib/horasExtra';
import { adjuntosDe } from '@/lib/adjuntos';
import { departamentoASector, esSectorFP, esSectorRecreo, normSector, sinTildes } from '@/lib/sectores';
import { esGrupoCiclo, tieneAlumnos, separarGrupoAula, claveGrupo } from '@/lib/grupos';

// ─────────────────────────────────────────────────────────────
// Franjas horarias — ÚNICA fuente de verdad del centro.
// Cualquier pantalla que necesite horas las importa de aquí.
// ─────────────────────────────────────────────────────────────

/**
 * ¿Puede GENERAL cubrir a FP cuando ya no queda nadie libre en NINGUNA
 * familia de FP? true = sí, antes que dejar el grupo sin nadie (en rojo).
 * false = nunca: el hueco queda en rojo para que jefatura decida.
 */
export const GENERAL_ULTIMO_RECURSO_FP = true;

/**
 * TRANSICIÓN A LA ROTACIÓN POR FRANJA
 *
 * Cuánto pesa lo que cada uno lleva en la franja frente a su media del
 * curso, según la fecha del reparto: 0 = solo la media (regla anterior),
 * 1 = solo la franja. Sube un 10 % cada lunes desde el 26/10/2026 y es
 * franja pura desde la vuelta de Navidad (11/01/2027).
 */
export const TRANSICION_FRANJA = { inicio: '2026-10-26', pura: '2027-01-11' };

export function pesoFranja(fecha) {
  if (!fecha || fecha < TRANSICION_FRANJA.inicio) return 0;
  if (fecha >= TRANSICION_FRANJA.pura) return 1;
  const dias = Math.round(
    (new Date(fecha + 'T12:00:00') - new Date(TRANSICION_FRANJA.inicio + 'T12:00:00')) / 86400000);
  return Math.min(0.9, (Math.floor(dias / 7) + 1) / 10);
}

/** Clave del contador de una persona en una franja: "id|martes|3". */
export const claveFranja = (id, dia, hora) => `${id}|${dia}|${normHora(hora)}`;

/**
 * GUARDIAS HECHAS FUERA DE SUS FRANJAS (decidido por Luis Javier, 26/11/2026)
 *
 * Quien cubre a una hora que no es de guardia suya en el cuadrante (lo
 * saca jefatura a mano, o su horario cambió después) ha hecho una guardia
 * de más. Apuntada a esa franja no le servía de nada: allí no compite con
 * nadie. Ahora se reparte a partes iguales entre SUS franjas, para que le
 * toque salir un poco menos en todas. Caso real: #258, David Rodríguez.
 *
 *   porFranja  { claveFranja → fichadas }  — se modifica en el sitio
 *   franjasDe  Map(id → Set('martes|3', …))  franjas del cuadrante, sin recreo
 *
 * Quien no tiene franjas en el cuadrante se queda como estaba.
 * Devuelve { id → nº de guardias de fuera repartidas }.
 */
export function repartirFueraDeFranja(porFranja, franjasDe) {
  const fuera = {};
  for (const [k, n] of Object.entries(porFranja || {})) {
    const i = k.indexOf('|');
    const id = k.slice(0, i);
    const suyas = franjasDe.get(id);
    if (!suyas || suyas.size === 0 || suyas.has(k.slice(i + 1))) continue;
    fuera[id] = (fuera[id] || 0) + n;
    delete porFranja[k];
  }
  for (const [id, n] of Object.entries(fuera)) {
    const suyas = franjasDe.get(id);
    const parte = n / suyas.size;
    for (const f of suyas) porFranja[`${id}|${f}`] = (porFranja[`${id}|${f}`] || 0) + parte;
  }
  return fuera;
}

/** Franjas (día|hora) de cada profesor identificado en el cuadrante, sin recreo. */
export function franjasDelCuadrante(cuadrante, idDe = p => p.id) {
  const franjasDe = new Map();
  for (const [sector, dias] of Object.entries(cuadrante || {})) {
    if (esSectorRecreo(sector)) continue;
    for (const [dia, horas] of Object.entries(dias || {})) {
      for (const [hora, gente] of Object.entries(horas || {})) {
        for (const p of gente || []) {
          const id = idDe(p);
          if (!id) continue;
          const clave = String(id);
          if (!franjasDe.has(clave)) franjasDe.set(clave, new Set());
          franjasDe.get(clave).add(`${dia}|${normHora(hora)}`);
        }
      }
    }
  }
  return franjasDe;
}

export const FRANJAS = [
  { id: '1',      label: '1ª',     inicio: '08:30', fin: '09:25' },
  { id: '2',      label: '2ª',     inicio: '09:25', fin: '10:20' },
  { id: '3',      label: '3ª',     inicio: '10:20', fin: '11:15' },
  { id: 'recreo', label: 'Recreo', inicio: '11:15', fin: '11:45' },
  { id: '4',      label: '4ª',     inicio: '11:45', fin: '12:40' },
  { id: '5',      label: '5ª',     inicio: '12:40', fin: '13:35' },
  { id: '6',      label: '6ª',     inicio: '13:35', fin: '14:30' },
];

export const HORAS_GUARDIA = FRANJAS.map(f => f.id);

export function franja(horaId) {
  return FRANJAS.find(f => f.id === normHora(horaId)) || null;
}

export function rangoFranja(horaId) {
  const f = franja(horaId);
  return f ? `${f.inicio}–${f.fin}` : '';
}

/**
 * La fecha y la hora AHORA MISMO en el centro.
 *
 * El servidor va en UTC: a las 10:30 de la mañana en Valdepeñas creería
 * que son las 8:30 y no dejaría fichar a nadie. Todo lo que dependa del
 * reloj tiene que mirar la hora española, no la del servidor.
 */
export function ahoraEnCentro(ahora = new Date()) {
  const partes = new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(ahora).reduce((o, p) => (o[p.type] = p.value, o), {});

  return {
    fecha: `${partes.year}-${partes.month}-${partes.day}`,
    minutos: Number(partes.hour) * 60 + Number(partes.minute),
  };
}

/**
 * ¿Estamos dentro de la franja? Es lo que abre y cierra el check.
 *
 * Se puede fichar únicamente durante la hora de la guardia: ni antes de
 * que empiece ni después de que acabe.
 */
export function dentroDeFranja(horaId, fecha, ahora = new Date()) {
  const f = franja(horaId);
  if (!f || !fecha) return false;

  const centro = ahoraEnCentro(ahora);
  if (centro.fecha !== fecha) return false;

  const aMin = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  // El inicio es inclusivo y el fin exclusivo para que dos horas
  // consecutivas no estén activas a la vez (a las 9:25 no puede
  // ser 1ª y 2ª al mismo tiempo).
  return centro.minutos >= aMin(f.inicio) && centro.minutos < aMin(f.fin);
}

/**
 * ¿SE PUEDE FICHAR AHORA ESA GUARDIA? — una sola regla para pantalla y servidor
 *
 *   · Desde que empieza la franja hasta 15 minutos después de que acabe
 *     (quien viene de otra aula o ficha al salir no se queda fuera).
 *   · Si la guardia se CREÓ con la franja ya empezada (una ausencia
 *     registrada tarde), hay al menos 30 minutos desde que se creó.
 *     Caso real: una guardia creada a las 9:17 para la 1ª (acaba a las 9:25)
 *     dejaba 8 minutos para verla, ir al aula y fichar.
 *   · Nunca antes de que empiece la franja, y solo el mismo día.
 *
 * creadaEn: el created_at de la guardia (opcional).
 */
export const MARGEN_FICHAJE_MIN = 15;
export const MARGEN_CREADA_TARDE_MIN = 30;

function cierreFichaje(horaId, fecha, creadaEn) {
  const f = franja(horaId);
  if (!f || !fecha) return null;
  const aMin = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const inicio = aMin(f.inicio);
  let cierre = aMin(f.fin) + MARGEN_FICHAJE_MIN;
  if (creadaEn) {
    const c = ahoraEnCentro(new Date(creadaEn));
    if (c.fecha === fecha && c.minutos > inicio) cierre = Math.max(cierre, c.minutos + MARGEN_CREADA_TARDE_MIN);
  }
  return { inicio, cierre };
}

export function fichajeAbierto(horaId, fecha, creadaEn = null, ahora = new Date()) {
  const v = cierreFichaje(horaId, fecha, creadaEn);
  if (!v) return false;
  const centro = ahoraEnCentro(ahora);
  if (centro.fecha !== fecha) return false;
  return centro.minutos >= v.inicio && centro.minutos < v.cierre;
}

/** Horas entre las que se puede fichar, como texto: { desde: '10:20', hasta: '11:30' } */
export function ventanaFichaje(horaId, fecha, creadaEn = null) {
  const v = cierreFichaje(horaId, fecha, creadaEn);
  if (!v) return null;
  const hhmm = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
  return { desde: hhmm(v.inicio), hasta: hhmm(v.cierre) };
}

/** ¿Ya no se puede fichar? (y si nadie fichó, consta como «No realizada») */
export function fichajeCerrado(horaId, fecha, creadaEn = null, ahora = new Date()) {
  const v = cierreFichaje(horaId, fecha, creadaEn);
  if (!v) return false;
  const centro = ahoraEnCentro(ahora);
  if (fecha < centro.fecha) return true;
  if (fecha > centro.fecha) return false;
  return centro.minutos >= v.cierre;
}

/**
 * ¿Ha empezado ya esa franja? (días pasados: sí; hoy: si ya es la hora de
 * inicio; días futuros: no). Es lo que permite a jefatura fichar una
 * guardia: nunca una que todavía no ha ocurrido.
 */
export function franjaEmpezada(horaId, fecha, ahora = new Date()) {
  const f = franja(horaId);
  if (!f || !fecha) return false;
  const centro = ahoraEnCentro(ahora);
  if (fecha < centro.fecha) return true;
  if (fecha > centro.fecha) return false;
  return centro.minutos >= Number(f.inicio.slice(0, 2)) * 60 + Number(f.inicio.slice(3, 5));
}

/**
 * ¿Está el grupo fuera, por esta actividad, a esa hora?
 *
 * Una actividad no ocupa siempre la mañana entera. Se miraba solo la
 * fecha, y un taller de 2ª y 4ª dejaba al grupo «fuera» el día completo:
 * a 5ª los alumnos estaban en el aula y no se mandó a nadie (Patricia
 * Rodríguez Maroto, FPPE-2JAR, 27/10/2026, queja #230).
 *
 *   · Si la actividad marca horas, solo esas.
 *   · Si no, y tiene salida o regreso, las franjas que se solapan con ese
 *     intervalo.
 *   · Si no dice nada, el día entero, como antes.
 */
export function actividadOcupaHora(act, horaId) {
  const id = (h => {
    const s = String(h ?? '').toLowerCase().trim();
    if (s.includes('recreo')) return 'recreo';
    return s.match(/^(\d)/)?.[1] || '';
  })(horaId);
  if (!act || !id) return true;

  const horas = (Array.isArray(act.horas) ? act.horas : [])
    .map(h => {
      const s = String(h ?? '').toLowerCase().trim();
      if (s.includes('recreo')) return 'recreo';
      return s.match(/^(\d)/)?.[1] || '';
    })
    .filter(Boolean);
  if (horas.length) return horas.includes(id);

  const aMin = t => {
    const m = String(t || '').match(/^(\d{1,2}):(\d{2})/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const sale = aMin(act.hora_salida);
  const vuelve = aMin(act.hora_regreso);
  if (sale === null && vuelve === null) return true;

  const f = franja(id);
  if (!f) return true;
  const ini = aMin(f.inicio);
  const fin = aMin(f.fin);
  return (sale === null || sale < fin) && (vuelve === null || vuelve > ini);
}

// ─────────────────────────────────────────────────────────────
// Horas y días
// ─────────────────────────────────────────────────────────────

export function normHora(h) {
  return (h || '').toString().replace(/[aª]$/, '').toLowerCase().trim();
}

export function horaCoincide(horaGuardada, horaId) {
  if (!horaGuardada) return false;
  const s = horaGuardada.toString().toLowerCase().trim();
  const m = s.match(/^(\d)/);
  if (m) return m[1] === horaId;
  if (s.includes('recreo') && horaId === 'recreo') return true;
  return false;
}

export function diaSemanaEs(fecha) {
  const dias = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
  return dias[new Date(fecha + 'T12:00:00').getDay()];
}

// ─────────────────────────────────────────────────────────────
// Nombres: el horario guarda DOS formatos en la misma columna
//   tipo 'clase'   → "Abaldea García Pliego, Manuel José"
//   tipo 'guardia' → "Aba. GP, MJ"
// El motor tiene que reconocer los dos.
// ─────────────────────────────────────────────────────────────

export function normClave(s) {
  return sinTildes(s).toLowerCase().replace(/\s+/g, '');
}

export function claveCompleta(apellidos, nombre) {
  return normClave(`${apellidos || ''},${nombre || ''}`);
}

export function claveAbreviada(apellidos, nombre) {
  const partes = (apellidos || '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '';
  const raiz = partes[0].slice(0, 3);
  const resto = partes.slice(1).map(p => p[0]).join('');
  const ap = resto ? `${raiz}. ${resto}` : `${raiz}.`;
  const nom = (nombre || '').trim().split(/\s+/).filter(Boolean).map(p => p[0]).join('');
  return normClave(`${ap}, ${nom}`);
}

/**
 * Clave laxa: tres letras del primer apellido + TRES letras del nombre.
 *
 * Antes usaba solo la primera inicial del nombre ("gar|a"), lo que era
 * ambiguo para cualquier par como García Cámara/Alfonso y García
 * Casarrubios/Arturo: los dos producían "gar|a" y el motor no podía
 * distinguirlos.
 *
 * Con tres letras ("gar|alf" vs "gar|art") el margen de colisión se
 * reduce drásticamente. No es perfecto, pero los casos reales que se
 * han visto hasta ahora se resuelven.
 *
 * Si dos personas siguen colisionando, la equivalencia confirmada a mano
 * tiene prioridad absoluta y resuelve el caso sin que haya nada que
 * adivinar.
 */
export function claveLaxa(apellidos, nombre) {
  const raiz = (apellidos || '').trim().split(/\s+/)[0] || '';
  const nom  = (nombre || '').trim().split(/\s+/).filter(Boolean).map(p => p[0]).join('');
  const nom3 = (nombre || '').trim().split(/\s+/).filter(Boolean)[0]?.slice(0, 3) || nom;
  if (!raiz || !nom) return '';
  return normClave(`${raiz.slice(0, 3)}|${nom3}`);
}

// La misma clave, pero a partir de una abreviatura del cuadrante.
// "Gar. M, JL" → raiz="gar", nombre="jl" (dos iniciales: se quedan así,
// porque la abreviatura no da más).
// "Gar. M, Alf." → raiz="gar", nombre="alf" (tres letras cuando el
// cuadrante trae el nombre abreviado con punto).
export function claveLaxaDeAbreviatura(abrev) {
  const [ap, nom] = (abrev || '').split(',');
  if (!ap || !nom) return '';
  const raiz    = ap.trim().replace(/\..*$/, '').trim();
  const nomLimp = nom.replace(/\./g, '').trim();
  // Si el cuadrante trae el nombre como iniciales sueltas ("JL", "AF"),
  // las usamos tal cual. Si trae un fragmento más largo ("Alf", "Art"),
  // lo cortamos a tres letras para que case con claveLaxa().
  const nom3    = nomLimp.length <= 2 ? nomLimp : nomLimp.slice(0, 3);
  return normClave(`${raiz.slice(0, 3)}|${nom3}`);
}

/**
 * Tercera red: compatibilidad de iniciales.
 *
 * Ni Delphos ni las fichas escriben los nombres igual, y ninguno de los
 * dos es coherente consigo mismo. Delphos abrevia "Jiménez Jiménez, Eva
 * María" como "Jim. J, E" y la ficha daría "EM". La ficha de "Aguilar
 * Casado, Victoria" no trae el "María" que el cuadrante sí escribe
 * ("Agu. C, MV"). Los apellidos con guion los cuenta Delphos como dos
 * ("Cor. SM, A") y la ficha como uno.
 *
 * Por eso ya no se fabrica una abreviatura exigiendo que case letra por
 * letra: se comprueba que las iniciales de un lado quepan dentro de las
 * del otro. Si encaja exactamente una persona, es esa. Si encajan dos, no
 * se asigna a nadie.
 *
 * El apellido nunca se inventa: si el cuadrante dice que hay un segundo
 * apellido y la ficha no lo tiene, no hay emparejamiento. Eso se arregla
 * completando la ficha, no adivinando.
 */
const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'd']);

function esSubsecuencia(corta, larga) {
  let i = 0;
  for (const c of larga) if (c === corta[i]) i++;
  return i === corta.length;
}

function inicialesCompatibles(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return esSubsecuencia(a, b) || esSubsecuencia(b, a);
}

// En el nombre sí se admite que un lado calle: "Eva María" y "Eva" son
// la misma persona. En el apellido no.
function nombreCompatible(a, b) {
  if (!a || !b) return true;
  return inicialesCompatibles(a, b);
}

/**
 * ¿Esto es una abreviatura del cuadrante ("Gar. M, JL") o un nombre
 * completo ("Abaldea García Pliego, Manuel José")? La red solo vale para
 * abreviaturas: con un nombre completo compararía cosas que no son
 * iniciales.
 */
export function pareceAbreviatura(texto) {
  const t = (texto || '').trim();
  if (!t.includes('.') && !t.includes(',')) return false;
  const primero = t.split(/[.,]/)[0].trim();
  return primero.length > 0 && primero.length <= 4;
}

/**
 * "Gar. M, JL" → { raiz:'gar', apIniciales:'m', nomIniciales:'jl' }
 * Tolera los renglones que Delphos escribe torcidos, con la coma y el
 * punto cambiados de sitio: "Cre, V. P", "Pad, B. EV".
 */
export function trozosDeAbreviatura(abrev) {
  const trozos = (abrev || '').split(/[.,]/).map(t => t.trim()).filter(Boolean);
  if (trozos.length === 0) return null;
  return {
    raiz: normClave(trozos[0]).slice(0, 3),
    apIniciales: normClave(trozos[1] || ''),
    nomIniciales: normClave(trozos[2] || ''),
  };
}

/**
 * Todas las formas en que Delphos podría abreviar a esta persona.
 */
export function variantesDeFicha(p) {
  const apellidos = (p.apellidos || '').replace(/\s*-\s*/g, '-').replace(/\s+/g, ' ').trim();
  const trozos = apellidos.split(' ').filter(Boolean);
  const resto = trozos.slice(1);
  const unaLetra = normClave(resto.map(t => t[0]).join(''));
  const porGuion = normClave(resto.map(t => t.split('-').map(x => x[0]).join('')).join(''));
  // Si el guion está en el PRIMER apellido, Delphos se lleva la segunda
  // mitad al grupo siguiente: "Díaz-Parreño Torres" → "Dia. PT".
  const mitad = trozos[0]?.includes('-')
    ? normClave(trozos[0].split('-')[1]?.[0] || '')
    : '';

  const nombre = (p.nombre || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const todas = normClave(nombre.map(t => t[0]).join(''));
  const sinParticulas = normClave(
    nombre.filter(t => !PARTICULAS.has(normClave(t))).map(t => t[0]).join('')
  );

  return {
    p,
    raiz: normClave(trozos[0] || '').slice(0, 3),
    apVariantes: [...new Set([unaLetra, porGuion, mitad + unaLetra, mitad + porGuion])].filter(Boolean),
    nomVariantes: [...new Set([todas, sinParticulas])].filter(Boolean),
  };
}

function casaConVariantes(t, v, apellidoComodin = false) {
  if (v.raiz !== t.raiz) return false;
  const apOk = (apellidoComodin && v.apVariantes.length === 0)
    ? true
    : v.apVariantes.some(a => inicialesCompatibles(t.apIniciales, a));
  if (!apOk) return false;
  return v.nomVariantes.some(n => nombreCompatible(t.nomIniciales, n));
}

/**
 * ¿PUEDE esta abreviatura del cuadrante ser esta persona?
 *
 * Esto NO sirve para asignar: sirve para PREGUNTAR. Como quien decide es
 * el propio profesor, aquí se puede ser más generoso que en el motor y
 * admitir que la ficha se haya quedado sin segundo apellido — que es
 * justo el caso que el motor no puede resolver solo ("Checa, Javier" en
 * la ficha, "Che. G, J" en el cuadrante).
 *
 * Nunca se asigna nada por esta vía sin que la persona lo confirme.
 */
export function puedeSerLaMisma(nombrePdf, profesor) {
  if (!profesor || !pareceAbreviatura(nombrePdf)) return false;
  const t = trozosDeAbreviatura(nombrePdf);
  if (!t || !t.raiz) return false;
  return casaConVariantes(t, variantesDeFicha(profesor), true);
}

/**
 * Índice de profesores por sus dos claves.
 * Si dos personas comparten abreviatura ("Gar. M, JL" puede ser García
 * Moreno o García Muñoz), la clave queda ambigua y NO se asigna a nadie:
 * mejor un hueco en rojo que un profesor en un aula que no le toca.
 */
/**
 * Nombre completo «tolerante»: Peñalara escribe «Martínez Lara, María del
 * Rocío» y la ficha dice «María Rocío»; o «Rodríguez-Rabadán» frente a
 * «Rodríguez Rabadán». Se quitan tildes, guiones y partículas, y quedan
 * los apellidos y los nombres de pila como listas de palabras.
 */
const PARTICULAS_NOMBRE = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'i']);
function palabras(t) {
  return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-zñ\s-]/g, ' ').split(/[\s-]+/).filter(w => w && !PARTICULAS_NOMBRE.has(w));
}
function partesNombre(completo) {
  const [ap, ...resto] = String(completo || '').split(',');
  return { ap: palabras(ap), nom: palabras(resto.join(' ')) };
}

export function indiceProfesores(profesores, equivalencias = []) {
  const estrictas = {};
  const apunta = (mapa, clave, p) => {
    if (!clave) return;
    const lista = mapa[clave] = mapa[clave] || [];
    if (!lista.some(x => x.id === p.id)) lista.push(p);
  };
  (profesores || []).forEach(p => {
    apunta(estrictas, claveCompleta(p.apellidos, p.nombre), p);
    apunta(estrictas, claveAbreviada(p.apellidos, p.nombre), p);
  });

  // Equivalencias confirmadas a mano desde Personal. El horario de
  // Delphos y la ficha del profesor no siempre coinciden ("García
  // López-Tello, Pilar" en el horario, "María del Pilar" en su ficha), y
  // cuando no casan ese profesor no existe para el motor. Aquí no se
  // deduce nada: alguien lo confirmó, y eso manda por encima de
  // cualquier parecido.
  const confirmadas = {};
  (equivalencias || []).forEach(e => {
    const p = (profesores || []).find(x => x.id === e.profesor_id);
    if (p && e.nombre_horario) confirmadas[normClave(e.nombre_horario)] = p;
  });

  return {
    estrictas,
    confirmadas,
    variantes: (profesores || []).map(variantesDeFicha),
    completos: (profesores || []).map(p => ({ p, ...partesNombre(`${p.apellidos}, ${p.nombre}`) })),
  };
}

export function buscaProfesor(indice, nombrePdf) {
  const { estrictas = {}, confirmadas = {}, variantes = [] } = indice || {};

  // Lo confirmado a mano manda siempre: no se discute ni se compara.
  const aMano = confirmadas[normClave(nombrePdf)];
  if (aMano) return aMano;

  const exacta = estrictas[normClave(nombrePdf)] || [];
  if (exacta.length === 1) return exacta[0];
  if (exacta.length > 1) return null;   // ambigua: mejor nadie que quien no es

  // Red de seguridad por compatibilidad de iniciales. Sustituye a la
  // clave laxa anterior, que sobre los datos reales del centro no
  // resolvía ni un solo caso: construía la clave del profesorado con las
  // tres primeras letras del nombre ("gar|jos") y la del cuadrante con
  // las iniciales ("gar|jl"), y nunca podían coincidir.
  if (!pareceAbreviatura(nombrePdf)) {
    // Nombre completo que no casa letra por letra: apellidos enteros
    // iguales y el primer nombre de pila igual. Solo si hay UNA persona así.
    const { ap, nom } = partesNombre(nombrePdf);
    if (!ap.length || !nom.length) return null;
    const mismos = (a, b) => a.length === b.length && a.every((w, i) => w === b[i]);
    const mismosApellidos = (indice?.completos || []).filter(c => mismos(c.ap, ap));
    const conNombre = mismosApellidos.filter(c => c.nom[0] === nom[0]);
    if (conNombre.length === 1) return conNombre[0].p;
    // «María Esther» en el horario, «Esther» en la ficha: si con esos DOS
    // apellidos solo hay una persona en el centro, es ella.
    if (conNombre.length === 0 && ap.length >= 2 && mismosApellidos.length === 1) return mismosApellidos[0].p;
    return null;
  }

  const t = trozosDeAbreviatura(nombrePdf);
  if (!t || !t.raiz) return null;

  // Para asignar automáticamente hacen falta las dos partes: iniciales de
  // apellido E iniciales de nombre. Con una sola ("San. E") no se sabe
  // siquiera cuál de las dos es, y se acaba dando por buena a la persona
  // equivocada. Esos casos los resuelve el propio profesor desde el
  // aviso "¿Eres tú?", que sí puede preguntar.
  if (!t.apIniciales || !t.nomIniciales) return null;

  const compatibles = variantes.filter(v => casaConVariantes(t, v));

  return compatibles.length === 1 ? compatibles[0].p : null;
}

export function clavesAmbiguas(indice) {
  return Object.entries((indice || {}).estrictas || {})
    .filter(([, lista]) => lista.length > 1)
    .map(([clave, lista]) => ({ clave, personas: lista.map(p => `${p.apellidos}, ${p.nombre}`) }));
}

export function nombreDe(p) {
  return p ? `${p.apellidos}, ${p.nombre}` : '';
}

// ─────────────────────────────────────────────────────────────
// Preparación de datos
// ─────────────────────────────────────────────────────────────

export function sectorDe(profesor) {
  if (!profesor) return 'GENERAL';
  let sector = departamentoASector(profesor.departamento);
  if (sector === 'GENERAL' && profesor.especialidad
      && !['ESO/BACHILLERATO', 'GENERAL'].includes(profesor.especialidad)) {
    sector = profesor.especialidad;
  }
  return sector;
}

/**
 * Cuántos profesores tiene cada sector. Es el divisor de la rotación
 * proporcional: sin esto, a FOL (3 personas) le tocaría lo mismo que a
 * TMV (9) y sus profesores harían el triple de guardias cada uno.
 */
export function tamanoSectores(profesores) {
  const tam = {};
  /**
   * Solo cuenta a quien está trabajando ahora (incidencia #248): el
   * titular de baja no cuenta, porque ya cuenta su sustituto (antes E.E.
   * salía con 17 siendo 16), y las fichas de «Plaza vacante» tampoco.
   */
  (profesores || []).filter(p => !p.en_baja && !esFichaVacante(p)).forEach(p => {
    const s = normSector(sectorDe(p));
    tam[s] = (tam[s] || 0) + 1;
  });
  return tam;
}

/**
 * Cuadrante de guardias: sector → día → hora → [profesor resuelto].
 * Los nombres que no casen con ninguna ficha se devuelven aparte para
 * poder avisar en vez de perderlos en silencio.
 */
export const esPlazaVacante = n => /^int\s*\d+\b/i.test(String(n || '').trim());
export const esFichaVacante = p => p?.tipo_contrato === 'Plaza vacante' || p?.apellidos === 'Plaza vacante';

export function construirCuadrante(horarios, profesores, equivalencias = []) {
  const indice = indiceProfesores(profesores, equivalencias);
  const vacantes = new Set();
  const porSector = {};
  const sinResolver = new Set();

  (horarios || []).filter(h => h.tipo === 'guardia').forEach(g => {
    const sector = g.grupo?.trim() || g.materia?.trim() || 'Sin clasificar';
    const hora = normHora(g.hora_id);
    const dia = (g.dia || '').toLowerCase();
    const prof = buscaProfesor(indice, g.profesor_nombre_pdf);

    /**
     * El que no sabemos quién es SIGUE ESTANDO DE GUARDIA.
     *
     * Que su nombre abreviado no case con ninguna ficha es un problema
     * nuestro, no del reparto: el cuadrante dice que esa persona está de
     * guardia en ese departamento a esa hora. Antes se descartaba, su
     * departamento parecía tener una persona menos y bajaba alguien de
     * otro sitio sin hacer falta.
     *
     * Entra como candidato de su propio departamento, pero el último de
     * los suyos: si hay alguien identificado, va primero, porque a ese sí
     * se le puede avisar. Y cuando se le asigna una guardia, queda a su
     * nombre del cuadrante, sin dueño, hasta que alguien la reclame desde
     * la aplicación y se identifique de paso.
     */
    /**
     * PLAZA VACANTE («Int1 Hos», «Int2 Hos»): Peñalara pone así las plazas
     * de interinos aún sin nombrar. No son personas: si entraran como
     * «sin identificar», el motor les daría guardias y el grupo parecería
     * cubierto sin que nadie fuera. Solo cuentan cuando alguien confirma
     * en Personal → Equivalencias quién ocupa la plaza.
     */
    if (!prof && esPlazaVacante(g.profesor_nombre_pdf)) { vacantes.add(g.profesor_nombre_pdf); return; }
    // Ficha de plaza vacante (creada en Personal para registrarle la baja):
    // tampoco cubre guardias, tenga la baja registrada o no.
    if (prof && esFichaVacante(prof)) { vacantes.add(g.profesor_nombre_pdf); return; }

    const ficha = prof || {
      id: null,
      nombre: g.profesor_nombre_pdf,
      departamento: '',
      sinIdentificar: true,
    };
    if (!prof) sinResolver.add(g.profesor_nombre_pdf);

    const clave = prof ? prof.id : `sin:${normClave(g.profesor_nombre_pdf)}`;

    porSector[sector] = porSector[sector] || {};
    porSector[sector][dia] = porSector[sector][dia] || {};
    porSector[sector][dia][hora] = porSector[sector][dia][hora] || [];
    if (!porSector[sector][dia][hora].some(p => (p.id || p.clave) === clave)) {
      porSector[sector][dia][hora].push({
        id: ficha.id,
        clave,
        nombre: prof ? nombreDe(prof) : g.profesor_nombre_pdf,
        nombrePdf: g.profesor_nombre_pdf,
        sinIdentificar: !prof,
        departamento: ficha.departamento || '',
        sectorCuadrante: sector,
        zona: g.aula?.trim() || '',
      });
    }
  });

  return { porSector, sinResolver: [...sinResolver], vacantes: [...vacantes] };
}

/**
 * Quién está en clase a cada hora, para no sacar a nadie de su aula.
 */
export function ocupadosEnClase(horarios, profesores, dia, hora, equivalencias = []) {
  const indice = indiceProfesores(profesores, equivalencias);
  const ids = new Set();
  (horarios || [])
    .filter(h => h.tipo === 'clase'
      && (h.dia || '').toLowerCase() === dia
      && normHora(h.hora_id) === hora)
    .forEach(h => {
      const p = buscaProfesor(indice, h.profesor_nombre_pdf);
      if (p) ids.add(p.id);
    });
  return ids;
}

/**
 * Convierte en huecos lo que hay que cubrir ese día.
 *
 * Tres orígenes, y para el motor son lo mismo:
 *   - 'ausencia'  → alguien falta
 *   - 'dld'       → día de libre disposición aprobado
 *   - 'direccion' → guardia imprevista creada por jefatura (el profesor
 *                   está en el centro, pero no puede atender su grupo)
 *
 * Dos formas de declarar las horas, y las dos acaban igual:
 *
 *   POR HORAS — ausencias de un día. El profesor marca qué horas falta
 *   y deja la tarea de cada una. Se usa tal cual.
 *
 *   POR MÓDULO — ausencias de varios días y bajas. No tiene sentido
 *   pedir hora por hora de cada día, así que el profesor deja una tarea
 *   por módulo o grupo. Las horas se sacan de SU HORARIO de ese día y a
 *   cada clase se le engancha la tarea del módulo que le corresponde.
 *   Una baja registrada sin horas funciona igual, solo que sin tareas.
 *
 * Solo se crean huecos de las horas en las que el profesor tenía CLASE,
 * porque solo ahí hay un grupo de alumnos esperando.
 *
 * Si a esa hora le tocaba GUARDIA, no hay nada que cubrir: el centro
 * tiene ese rato un guardia menos para las ausencias que haya, y ya
 * está. Eso se resuelve solo, porque al ausente se le saca de la lista
 * de candidatos. Lo mismo vale para el recreo.
 */
// Una hora de guardia (o de recreo) del que falta no genera hueco:
// no hay grupo al que atender.
// Tampoco una hora LIBRE: el DLD guarda todas las horas del día, también
// las que no tiene nada, y sin esto cada hora libre salía como un hueco sin
// grupo que alguien tenía que cubrir.
function esHoraDeGuardia(h) {
  // Solo una hora de CLASE tiene alumnos esperando. Guardia, complementaria
  // (reuniones, atención a familias...), libre o recreo no se cubren. Las
  // horas sin tipo (tareas por módulo de ausencias antiguas) se dejan pasar.
  const tipo = (h?.tipo || '').toLowerCase();
  if (tipo && !tipo.includes('clase')) return true;
  return esSectorRecreo(h?.grupo);
}

/**
 * Horas que Peñalara pone como clase pero sin alumnos delante: «LFPDU»
 * (la parte de dual, el alumnado está en la empresa) y «OTRA» (hora sin
 * asignar) y «EAPP» (atención a padres: hora de tutoría, sin alumnos).
 * No generan guardia (Luis Javier, oct. 2026). Se mira el
 * grupo y la materia, porque según el horario el código va en uno u otro.
 */
const SIN_ALUMNOS = new Set([
  'lfpdu', 'otra', 'eapp',
  // Horas de cargo y coordinación que Peñalara pone como clase (Luis
  // Javier, oct. 2026: «son horas complementarias sin alumnos»).
  'chle', 'ltfct', 'ldnl', 'ljd', 'cofp', 'le', 'copre', 'lcae', 'lcftd', 'lcfp',
]);   // eapp: atención a padres
export function esHoraSinAlumnos(h) {
  const limpio = t => normClave(t || '').replace(/[^a-z0-9]/g, '');
  if (SIN_ALUMNOS.has(limpio(h?.grupo)) || SIN_ALUMNOS.has(limpio(h?.materia))) return true;
  // Sin aula entre paréntesis y sin grupo reconocible: complementaria.
  // (Así no hay que ir añadiendo cada código nuevo de Peñalara a la lista.)
  const texto = `${h?.grupo || ''} ${h?.materia || ''}`.trim();
  return !!texto && !tieneAlumnos(texto);
}

/**
 * DESDOBLES: DOS PROFESORES CON EL MISMO GRUPO EN LA MISMA AULA
 *
 * Petición recibida el 03/12/2026 (Diego Gómez-Albert, GM-2EVA, aula
 * B005, jueves 2ª): falta el profesor del desdoble pero el docente
 * principal está en el aula con los alumnos. El grupo no se queda solo,
 * así que no hay guardia que poner.
 *
 * Criterio: a esa hora, en el horario, otro profesor tiene clase con el
 * MISMO GRUPO y en la MISMA AULA, y ese profesor no falta a esa hora.
 * Si el grupo está partido en dos aulas, la mitad del ausente sí se queda
 * sola y se cubre como siempre. Si no se sabe el aula, también se cubre
 * (ante la duda, nunca dejar un grupo solo).
 *
 * Si faltan los dos del desdoble, se cubre uno solo: un guardia por
 * grupo y aula.
 */
function aulaDe(fila) {
  return String(fila?.aula || separarGrupoAula(fila?.grupo || '').aula || '').toUpperCase().trim();
}
function clavesGrupos(fila) {
  const { grupo } = separarGrupoAula(fila?.grupo || '');
  return new Set((grupo || '').split(',').map(g => claveGrupo(g.trim())).filter(Boolean));
}

/**
 * Busca, para una hora de clase de un ausente, al compañero de desdoble.
 * Devuelve { id, nombre, presente } o null si esa clase no es desdoble.
 *   ausentesIds → ids que no están en el centro a esa hora
 */
export function companeroDeDesdoble({ profesorId, ficha = null, hora, fila = null, dia, horarios, indice, ausentesIds = new Set() }) {
  if (!horarios || !dia) return null;
  const h = normHora(hora);
  const aEsaHora = horarios.filter(x =>
    x.tipo === 'clase'
    && (x.dia || '').toLowerCase() === dia
    && normHora(x.hora_id) === h
    && !esHoraSinAlumnos(x));

  // Sus clases a esa hora: la que trae la ausencia y, si no dice aula,
  // la de su horario.
  // Sus filas: por su id o, si el nombre del horario no casa con ninguna
  // ficha, porque podría ser él (nunca se toma a sí mismo por compañero).
  const esEl = x => {
    const p = buscaProfesor(indice, x.profesor_nombre_pdf);
    return p ? p.id === profesorId : !!(ficha && puedeSerLaMisma(x.profesor_nombre_pdf, ficha));
  };
  const mias = aEsaHora.filter(esEl);
  const referencias = [];
  if (fila && aulaDe(fila) && clavesGrupos(fila).size) referencias.push(fila);
  else if (fila && clavesGrupos(fila).size) {
    const g = clavesGrupos(fila);
    referencias.push(...mias.filter(m => [...clavesGrupos(m)].some(k => g.has(k))));
  } else referencias.push(...mias);
  if (referencias.length === 0) return null;

  let ausente = null;
  for (const ref of referencias) {
    const aula = aulaDe(ref);
    const grupos = clavesGrupos(ref);
    if (!aula || grupos.size === 0) continue;
    for (const x of aEsaHora) {
      if (aulaDe(x) !== aula) continue;
      if (![...clavesGrupos(x)].some(k => grupos.has(k))) continue;
      if (esPlazaVacante(x.profesor_nombre_pdf)) continue;
      if (esEl(x)) continue;
      const p = buscaProfesor(indice, x.profesor_nombre_pdf);
      if (p && esFichaVacante(p)) continue;
      const otro = { id: p?.id || null, nombre: p ? nombreDe(p) : x.profesor_nombre_pdf, presente: !(p && ausentesIds.has(p.id)) };
      if (otro.presente) return otro;
      ausente = ausente || otro;
    }
  }
  return ausente;
}

/**
 * Quita de los huecos las horas de desdoble que no hay que cubrir.
 * Devuelve los huecos (mismas filas, con 'horas' filtradas) y deja en
 * cada uno 'desdobles' con lo quitado, por si se quiere enseñar.
 */
export function quitarDesdobles(huecos, { horarios, profesores, dia, equivalencias = [] } = {}) {
  if (!horarios || !dia) return huecos;
  const indice = indiceProfesores(profesores, equivalencias);
  const ausentesA = hh => new Set((huecos || [])
    .filter(x => x.diaCompleto
      || (x.horasAusente || []).some(a => horaCoincide(a, hh))
      || (x.horas || []).some(a => horaCoincide(a.hora, hh)))
    .map(x => x.profesorId));
  const cache = {};
  const yaCubre = [];   // { hora, profesorId } de desdobles con los dos fuera

  return (huecos || []).map(hueco => {
    const quitadas = [];
    const horas = (hueco.horas || []).filter(hc => {
      const hh = normHora(hc.hora);
      const aus = cache[hh] || (cache[hh] = ausentesA(hh));
      const otro = companeroDeDesdoble({
        profesorId: hueco.profesorId, ficha: (profesores || []).find(p => p.id === hueco.profesorId),
        hora: hh, fila: hc, dia, horarios, indice, ausentesIds: aus,
      });
      if (!otro) return true;
      if (otro.presente) {
        quitadas.push({ hora: hh, grupo: hc.grupo || '', companero: otro.nombre });
        return false;
      }
      // Faltan los dos: si al compañero ya se le cubre esta hora, sobra.
      if (otro.id && yaCubre.some(y => y.hora === hh && y.profesorId === otro.id)) {
        quitadas.push({ hora: hh, grupo: hc.grupo || '', companero: otro.nombre, faltanLosDos: true });
        return false;
      }
      yaCubre.push({ hora: hh, profesorId: hueco.profesorId });
      return true;
    });
    return quitadas.length ? { ...hueco, horas, desdobles: quitadas } : hueco;
  });
}

/**
 * GUARDIAS DE BIBLIOTECA (16/12/2026)
 *
 * La biblioteca no es una clase: en el horario personal viene como hora
 * complementaria («GUARDIA BIBLIOTECA»), sin grupo ni aula, y por eso la
 * falta de su encargado no generaba nada. Ahora sí: la cubre, de entre
 * TODOS los que están de guardia a esa hora (GENERAL y FP), quien menos
 * guardias lleve en esa franja.
 *
 *   · Primero se cubren los grupos. La biblioteca se queda con quien
 *     sobre: nunca deja una clase sin profesor.
 *   · Si a esa hora hay otro encargado de biblioteca que no falta, no se
 *     cubre; si faltan todos, va una sola persona.
 *   · La del recreo no entra aquí: es vigilancia de zona.
 *
 * Las horas salen del horario y no de lo que marcó el profesor, porque
 * los formularios no distinguen la biblioteca de una reunión.
 */
export const SECTOR_BIBLIOTECA = 'BIBLIOTECA';
export const esBiblioteca = sector => normSector(sector) === SECTOR_BIBLIOTECA;

export function esHoraBiblioteca(fila) {
  const hora = normHora(fila?.hora_id);
  if (!/^[1-6]$/.test(hora)) return false;              // ni recreo ni tarde
  if ((fila?.tipo || '').toLowerCase() === 'clase') return false;   // una clase dada allí ya se cubre como clase
  if (esSectorRecreo(fila?.grupo)) return false;
  return /\bBIBLIO/.test(sinTildes(`${fila?.grupo || ''} ${fila?.materia || ''}`).toUpperCase());
}

/** Añade a cada hueco 'biblioteca': las horas de biblioteca que hay que cubrirle. */
export function anadirBiblioteca(huecos, { horarios, profesores, dia, equivalencias = [] } = {}) {
  if (!horarios || !dia) return huecos;
  const filas = horarios.filter(x => (x.dia || '').toLowerCase() === dia && esHoraBiblioteca(x));
  if (filas.length === 0) return huecos;

  const indice = indiceProfesores(profesores, equivalencias);
  const falta = (id, h) => (huecos || []).some(x => x.profesorId === id
    && (x.diaCompleto || (x.horasAusente || []).some(a => horaCoincide(a, h))));

  const encargados = {};   // hora → [id o null]
  filas.filter(x => !esPlazaVacante(x.profesor_nombre_pdf)).forEach(x => {
    const h = normHora(x.hora_id);
    (encargados[h] = encargados[h] || []).push(buscaProfesor(indice, x.profesor_nombre_pdf)?.id || null);
  });

  const deQuien = {};      // id → horas
  Object.entries(encargados).forEach(([h, ids]) => {
    if (ids.some(id => !id || !falta(id, h))) return;   // queda alguien en la biblioteca
    (deQuien[ids[0]] = deQuien[ids[0]] || []).push(h);
  });

  const puestos = new Set();   // por si alguien tiene dos registros el mismo día
  return (huecos || []).map(x => {
    if (!deQuien[x.profesorId] || puestos.has(x.profesorId)) return x;
    puestos.add(x.profesorId);
    return { ...x, biblioteca: deQuien[x.profesorId] };
  });
}

export function prepararHuecos(faltas, profesores, opciones = {}) {
  const { horarios = null, dia = null, equivalencias = [] } = opciones;
  const indice = indiceProfesores(profesores, equivalencias);
  const salida = [];

  for (const falta of faltas || []) {
    const prof = (profesores || []).find(p => p.id === falta.profesor_id);
    if (!prof) continue;

    const declaradas = (falta.horas || []).filter(h => !esHoraDeGuardia(h));
    // Horas concretas que marcó, sean del tipo que sean. Si solo marcó una
    // reunión o una guardia, sigue siendo una falta por horas: no hay nada
    // que cubrir, pero NO es un día entero.
    // (también las de 7ª y tarde: quien solo falta por la tarde NO falta el
    // día entero; si no, se cubrirían sus clases de la mañana estando aquí)
    const marcadas = (falta.horas || []).filter(h => esHoraReal(h.hora) || esHoraExtra(h.hora));
    const porHoras = declaradas.filter(h => esHoraReal(h.hora));

    // Si lo que hay son horas de verdad, mandan ellas. Si no (bloques por
    // módulo de una ausencia larga, o una baja sin horas), se saca del horario.
    const horasClase = marcadas.length > 0
      ? porHoras
      : expandirDesdeHorario({ profesor: prof, horarios, dia, indice, bloques: declaradas });

    /**
     * 6ª HORA EN GRADO MEDIO Y SUPERIOR: NO SE CUBRE.
     *
     * A última hora, si el grupo es de Grado Medio o Superior, los alumnos
     * se van a casa: son mayores de edad o tienen la autorización de sus
     * familias. GRADO BÁSICO (y el GBE de Agraria) SÍ se cubre, como ESO y
     * Bachillerato (José María, oct. 2026); el de guardia anota incidencias. No queda nadie en el aula, así que
     * no se manda a ningún guardia. Los de GENERAL solo acuden a las
     * guardias de GENERAL (ESO y Bachillerato).
     *
     * Lo que manda es el GRUPO, no el departamento de quien falta:
     *   · uno de Inglés que da a un GS a 6ª → no se cubre (antes sí).
     *   · uno de FP que da a un grupo de ESO a 6ª → sí se cubre (antes no).
     * Solo si no se sabe el grupo se decide por el departamento.
     *
     * Sigue constando que el profesor no está a 6ª (horasAusente).
     */
    const esFP = esSectorFP(sectorDe(prof));
    const horas = horasClase.filter(h => !esHoraSinAlumnos(h)).filter(h =>
      !(horaCoincide(h.hora, '6') && seVanASextaHora(h, { prof, horarios, dia, indice, esFP })));

    /**
     * ¿ESTÁ EN EL CENTRO EL RESTO DEL DÍA?
     *
     * Son dos cosas distintas y hay que guardarlas por separado:
     *
     *   'horas'        → las horas de CLASE que hay que cubrir. Solo esas
     *                    generan hueco; las de guardia no se sustituyen.
     *   'horasAusente' → las horas en que la persona NO ESTÁ. Incluye
     *                    también sus horas de guardia, porque quien no
     *                    viene tampoco puede cubrir a nadie.
     *
     * Una baja o una ausencia larga no declara horas concretas: esa
     * persona falta el día entero, y no puede aparecer como candidata a
     * guardia a ninguna hora.
     */
    // Un DLD es siempre el día entero, aunque en sus horas guardadas falte
    // alguna (le pasó a uno cuya guardia de 3ª no quedó apuntada y el motor
    // le puso a cubrir a esa hora estando de DLD).
    const esDld = (falta.origen || falta.tipo_falta) === 'dld';
    const diaCompleto = esDld || marcadas.length === 0;
    const horasAusente = diaCompleto
      ? null
      : (falta.horas || []).map(h => normHora(h.hora)).filter(Boolean);

    salida.push({
      profesorId: falta.profesor_id,
      profesor: nombreDe(prof),
      departamento: prof.departamento || '',
      sector: sectorDe(prof),
      origen: falta.origen || falta.tipo_falta || 'ausencia',
      motivoDireccion: falta.motivo || '',
      registroId: falta.id || null,
      horas,
      diaCompleto,
      horasAusente,
    });
  }
  return salida;
}

/**
 * ¿Se van a casa los alumnos de esta hora de 6ª? Sí si el grupo es de un
 * ciclo formativo. Si la hora no dice el grupo, se busca en el horario de
 * ese profesor; si tampoco, se decide por su departamento.
 */
function seVanASextaHora(h, { prof, horarios, dia, indice, esFP }) {
  let grupo = h.grupo;
  if (!grupo && horarios && dia) {
    const fila = horarios.find(x =>
      x.tipo === 'clase'
      && (x.dia || '').toLowerCase() === dia
      && horaCoincide(x.hora_id, '6')
      && buscaProfesor(indice, x.profesor_nombre_pdf)?.id === prof.id);
    grupo = fila?.grupo || '';
  }
  const ciclo = esGrupoCiclo(grupo);
  return ciclo === null ? esFP : ciclo;
}

// ¿"3ª", "5", "recreo"… son horas de verdad? "Ausencia larga" no lo es.
function esHoraReal(hora) {
  return HORAS_GUARDIA.some(id => horaCoincide(hora, id));
}

/**
 * Saca las horas de clase del profesor ese día de su horario oficial y
 * les engancha la tarea del módulo correspondiente.
 *
 * El emparejamiento va de lo más preciso a lo más laxo: primero grupo y
 * materia, luego solo el grupo, y si solo dejó un bloque de tarea, ese
 * vale para todo. Así una tarea puesta como "2º CAR" llega igual aunque
 * en el horario la materia se llame de otra forma.
 */
function expandirDesdeHorario({ profesor, horarios, dia, indice, bloques }) {
  if (!horarios || !dia) return [];

  const mias = horarios.filter(h =>
    h.tipo === 'clase'
    && (h.dia || '').toLowerCase() === dia
    && buscaProfesor(indice, h.profesor_nombre_pdf)?.id === profesor.id);

  const norm = t => normClave(t || '');
  const unico = bloques.length === 1 ? bloques[0] : null;

  return mias.map(h => {
    const tarea =
      bloques.find(b => norm(b.grupo) === norm(h.grupo) && norm(b.materia) === norm(h.materia))
      || bloques.find(b => norm(b.grupo) === norm(h.grupo))
      || unico
      || {};

    return {
      hora: normHora(h.hora_id),
      tipo: 'clase',
      grupo: h.grupo || '',
      materia: h.materia || '',
      instrucciones: tarea.instrucciones || null,
      archivo_url: tarea.archivo_url || null,
      archivo_nombre: tarea.archivo_nombre || null,
      archivos: Array.isArray(tarea.archivos) ? tarea.archivos : null,
    };
  });
}

// ─────────────────────────────────────────────────────────────
// El reparto
// ─────────────────────────────────────────────────────────────

/**
 * Calcula las asignaciones de una hora concreta.
 *
 * Devuelve [{ hueco, hora, grupo, aula, materia, instrucciones,
 *             cubre, escalon, motivo }].
 * `cubre` es null cuando no hay nadie: el hueco se devuelve igual.
 */
export function asignacionesDeHora({
  hora,
  dia,
  huecos,                    // salida de prepararHuecos
  cuadrante,                 // .porSector de construirCuadrante
  horarios,
  profesores,
  apoyosPorProfesor = {},    // id → guardias FICHADAS
  apoyosFueraPorSector = {}, // sector → guardias FICHADAS cubriendo fuera
  apoyosPorFranja = null,    // claveFranja(id, dia, hora) → FICHADAS en esa franja
  peso = 0,                  // pesoFranja(fecha): 0 = solo la media, 1 = solo la franja
  yaCubiertos = [],          // [{ profesorAusenteId, hora }] intocables
  ocupadosIds = null,
  equivalencias = [],        // confirmadas a mano en Personal
}) {
  const h = normHora(hora);
  const enClase = ocupadosIds || ocupadosEnClase(horarios, profesores, dia, h);
  const tam = tamanoSectores(profesores);
  const indice = indiceProfesores(profesores, equivalencias);

  /**
   * Ausente A ESTA HORA, no en todo el día.
   *
   * Un compañero que falta a 1ª por el médico está en el centro a 4ª, y
   * si a 4ª le toca guardia, cuenta como cualquier otro. Antes se le
   * quitaba de la lista de candidatos la jornada entera: su sector
   * parecía tener una persona menos a todas las horas y se acababa
   * bajando gente de otro departamento sin necesidad.
   */
  /**
   * QUIÉN NO ESTÁ EN EL CENTRO A ESTA HORA.
   *
   * No es lo mismo "hay que cubrirle esta hora" que "no ha venido". Quien
   * está de baja, o falta el día entero, no puede cubrir a nadie a
   * NINGUNA hora, aunque a esa hora le tocara guardia y por tanto no
   * genere ningún hueco que cubrir.
   *
   * Y al revés: quien falta a 1ª por el médico está en el centro a 4ª, y
   * si a 4ª le toca guardia, la hace como cualquier otro.
   */
  const ausentesIds = new Set(
    huecos
      .filter(x => x.diaCompleto
        || (x.horasAusente || []).some(hh => horaCoincide(hh, h))
        || (x.horas || []).some(hh => horaCoincide(hh.hora, h)))
      .map(x => x.profesorId)
  );
  const ocupadosAhora = new Set();   // se va llenando conforme asignamos

  // Los que ya tienen una guardia puesta a mano por dirección no se tocan.
  yaCubiertos.forEach(c => {
    if (normHora(c.hora) === h && c.profesorId) ocupadosAhora.add(c.profesorId);
  });

  const cubiertoYa = hueco => yaCubiertos.some(c =>
    normHora(c.hora) === h && c.profesorAusenteId === hueco.profesorId);

  // Candidatos: todo el que esté de guardia esa hora, salvo recreo.
  const candidatos = [];
  Object.entries(cuadrante || {}).forEach(([sector, porDia]) => {
    if (esSectorRecreo(sector)) return;
    (porDia?.[dia]?.[h] || []).forEach(p => {
      candidatos.push({ ...p, sector: normSector(sector) });
    });
  });

  // Los sin identificar no tienen id, así que se les sigue la pista por
  // su clave del cuadrante: hay que poder saber que ya se les ha dado
  // una guardia esta hora.
  const suClave = c => c.id || c.clave;

  /**
   * CARGA DE CADA PROFESOR, EN PROPORCIÓN A SUS GUARDIAS.
   *
   * No basta con contar las guardias fichadas: quien tiene 3 guardias a
   * la semana acumula fichadas en sus otras horas, y en la franja que
   * comparte con alguien que solo tiene 1, siempre parece que lleva más.
   * Así, el de 1 guardia semanal cubría todas las semanas. Caso real: #219,
   * martes a 4ª, 4 de 4 semanas (20/10/2026).
   *
   * Se compara fichadas ÷ guardias semanales en el cuadrante (sin recreo).
   */
  const guardiasSemana = {};
  Object.entries(cuadrante || {}).forEach(([sector, porDia]) => {
    if (esSectorRecreo(sector)) return;
    Object.values(porDia || {}).forEach(porHora =>
      Object.values(porHora || {}).forEach(lista =>
        (lista || []).forEach(p => {
          const k = suClave(p);
          if (k) guardiasSemana[k] = (guardiasSemana[k] || 0) + 1;
        })));
  });
  const media = c => (apoyosPorProfesor[c.id] || 0) / Math.max(1, guardiasSemana[suClave(c)] || 1);

  /**
   * ROTACIÓN POR FRANJA (22/10/2026)
   *
   * Lo que cuenta es cuántas veces ha salido cada uno EN ESTA FRANJA, que
   * es con quien de verdad comparte el turno. Durante la transición se
   * mezcla con la media, con el peso que marque la fecha. Una franja que
   * ya está igualada en su sector (1 o menos de diferencia entre sus
   * guardias identificados) va a franja pura sin esperar.
   */
  const enFranja = c => (apoyosPorFranja && c.id) ? (apoyosPorFranja[claveFranja(c.id, dia, h)] || 0) : 0;
  const igualada = {};
  if (apoyosPorFranja && peso > 0) {
    const porSector = {};
    candidatos.forEach(c => { if (c.id) (porSector[c.sector] ||= []).push(enFranja(c)); });
    Object.entries(porSector).forEach(([s, v]) => {
      igualada[s] = v.length >= 2 && Math.max(...v) - Math.min(...v) <= 1;
    });
  }
  const pesoDe = c => (!apoyosPorFranja ? 0 : (igualada[c.sector] ? 1 : peso));
  const carga = c => {
    const p = pesoDe(c);
    return p * enFranja(c) + (1 - p) * media(c);
  };
  // Para ordenar: primero la carga; a igualdad, la media del curso.
  const porCarga = (a, b) => (carga(a) - carga(b)) || (media(a) - media(b));

  const cargaSector = sector => {
    const s = normSector(sector);
    const n = tam[s] || 1;
    return (apoyosFueraPorSector[s] || 0) / n;
  };

  const elegir = (hueco, opciones = {}) => {
    const sectorHueco = normSector(hueco.sector);

    const libres = candidatos.filter(c =>
      suClave(c) !== hueco.profesorId
      && !ausentesIds.has(c.id)
      && !ocupadosAhora.has(suClave(c))
      && !enClase.has(c.id));

    if (libres.length === 0) return null;

    // Escalón 0: el propio sector del ausente. Si la rotación ya ha
    // decidido quiénes salen en este sector a esta hora, solo esos.
    const propios = libres.filter(c => c.sector === sectorHueco
      && (!opciones.permitidos || opciones.permitidos.has(suClave(c))));

    // Primera vuelta del sector: solo los de SU MISMO DEPARTAMENTO (el de
    // Inglés a Inglés, el de Matemáticas a Matemáticas). Entre varios, el
    // que menos guardias lleve.
    if (opciones.soloMismoDepto) {
      const delDepto = propios.filter(c => !c.sinIdentificar && mismoDepto(c, hueco));
      if (delDepto.length === 0) return null;
      delDepto.sort(porCarga);
      return { elegido: delDepto[0], escalon: 0, motivo: 'mismo departamento' };
    }

    if (propios.length > 0) {
      // Dentro del sector: primero el del mismo departamento, luego el que
      // menos guardias lleve. Si empatan en las dos cosas, se respeta el
      // orden del cuadrante (el ordenado de JavaScript es estable), sin
      // meter el apellido de por medio.
      // Dentro del sector, el sin identificar va el último de los suyos:
      // si hay alguien con nombre, va antes, porque a ese sí se le puede
      // avisar. Pero por delante de cualquiera de otro departamento.
      propios.sort((a, b) =>
        ((a.sinIdentificar ? 1 : 0) - (b.sinIdentificar ? 1 : 0))
        || (mismoDepto(b, hueco) - mismoDepto(a, hueco))
        || porCarga(a, b));
      return { elegido: propios[0], escalon: 0, motivo: 'mismo sector' };
    }

    // En la primera pasada solo se mira el propio sector: si no hay
    // nadie, este hueco se deja para la segunda vuelta.
    if (opciones.soloPropioSector) return null;

    // Escalón 1:
    //   falta uno de FP      → otra familia profesional (FP de otro sector)
    //   falta uno de GENERAL → FP
    // Dentro del escalón manda la rotación proporcional por departamento.
    // (Como el propio sector ya está agotado, todo FP libre que quede es
    // de otra familia.)
    const huecoEsFP = esSectorFP(sectorHueco);
    const delOtroLado = c => esSectorFP(c.sector);

    // Rotación pura: primero el departamento que menos ha bajado a cubrir
    // fuera (en proporción a su tamaño), y dentro de él quien menos
    // guardias lleve. A igualdad total, el orden del cuadrante.
    // Dentro del departamento elegido, el sin identificar va el último,
    // igual que en su propio sector: no tiene contador (siempre 0) y,
    // si no, salía SIEMPRE él a cubrir fuera, sin que se le pueda avisar.
    const porRotacion = lista => [...lista].sort((a, b) =>
      (cargaSector(a.sector) - cargaSector(b.sector))
      || ((a.sinIdentificar ? 1 : 0) - (b.sinIdentificar ? 1 : 0))
      || porCarga(a, b));

    const otroLado = libres.filter(delOtroLado);
    if (otroLado.length > 0) {
      return {
        elegido: porRotacion(otroLado)[0],
        escalon: 1,
        motivo: huecoEsFP ? 'otra familia profesional por rotación' : 'FP por rotación',
      };
    }

    // Escalón 2: no queda nadie en ninguna familia de FP. Para un hueco de
    // FP, GENERAL entra solo como último recurso, si así está acordado.
    if (huecoEsFP && !GENERAL_ULTIMO_RECURSO_FP) return null;
    return {
      elegido: porRotacion(libres)[0],
      escalon: 2,
      motivo: huecoEsFP ? 'GENERAL como último recurso' : 'otro departamento por rotación',
    };
  };

  const esAgraria = dep => normSector(dep).includes('AGRAR');

  const mismoDepto = (cand, hueco) =>
    hueco.departamento && normSector(cand.departamento) === normSector(hueco.departamento) ? 1 : 0;

  // Orden de atención: primero el propio sector (más fácil de casar),
  // después por nombre, para que el resultado sea siempre el mismo.
  // No se impone ningún orden entre las ausencias. Antes se ordenaban por
  // apellido, y eso no es ninguna regla del centro: era un criterio que no
  // pintaba nada y que además provocaba que, según qué apellidos faltaran
  // ese día, unas ausencias se llevaran los candidatos antes que otras.
  // Con las dos pasadas de más abajo el orden ya no decide nada: primero
  // cobra cada sector con los suyos, y solo lo que sobra se reparte.
  const pendientes = huecos
    .filter(x => x.horas.some(hh => horaCoincide(hh.hora, h)))
    .filter(x => !cubiertoYa(x));

  const salida = [];

  /**
   * CADA SECTOR RESUELVE LO SUYO, POR SEPARADO.
   *
   * Un sector de guardia es un grupo independiente: los generales cubren
   * a los generales, los de TMV a los de TMV, los de Hostelería a los de
   * Hostelería. Cada grupo se resuelve por su cuenta con los profesores
   * de guardia que tiene, sean uno, dos o tres.
   *
   * Solo cuando un sector se queda corto -- tiene más ausencias que
   * profesores de guardia -- pide ayuda fuera, y entonces se aplica el
   * escalón siguiente (el otro lado primero; otro sector de FP solo si
   * tampoco queda nadie allí).
   *
   * Esto NO es "una primera vuelta y una segunda": es que ningún sector
   * puede llevarse a un profesor de otro mientras ese otro lo necesite
   * para los suyos. Antes se atendían las ausencias de una en una y la
   * primera que llegaba se llevaba lo que hubiera, así que una ausencia
   * de FP podía dejar sin generales a una ausencia de GENERAL.
   */
  const asignado = new Map();

  // Las ausencias, agrupadas por el sector al que pertenecen.
  const porSectorHueco = new Map();
  for (const hueco of pendientes) {
    const sec = normSector(hueco.sector);
    if (!porSectorHueco.has(sec)) porSectorHueco.set(sec, []);
    porSectorHueco.get(sec).push(hueco);
  }

  // Cada grupo, con los suyos.
  //
  // Dentro del sector, PRIMERO se emparejan las ausencias que tienen de
  // guardia a alguien de su mismo departamento, y solo después se reparte
  // el resto. Antes se atendían de una en una: si faltaban uno de
  // Matemáticas y uno de Inglés y de guardia estaban uno de Inglés y uno
  // de Historia, la de Matemáticas (sin nadie de lo suyo) podía llevarse
  // al de Inglés por ser el que menos llevaba, y a Inglés le tocaba el de
  // Historia. Queja del profesorado de GENERAL, 15/10/2026.
  const asignarEnSector = (hueco, opciones) => {
    if (asignado.has(hueco)) return;
    const r = elegir(hueco, opciones);
    if (r) {
      ocupadosAhora.add(r.elegido.id || r.elegido.clave);
      asignado.set(hueco, r);
    }
  };
  /**
   * QUIÉN SALE LO DECIDE LA ROTACIÓN; A QUÉ GRUPO, LA AFINIDAD
   * (decisión de Luis Javier, 20/10/2026, a raíz del #219).
   *
   * Si en el sector hay N ausencias a esta hora, salen los N que menos
   * carga lleven (en proporción a sus guardias semanales). Solo entre esos
   * N se empareja al del mismo departamento con su grupo. Así la afinidad
   * ya no hace que salga siempre el mismo cuando falta uno de su
   * departamento: si falta uno solo, va quien toque por rotación.
   */
  const cupoDelSector = (sec, n) => {
    const libres = candidatos.filter(c =>
      c.sector === sec
      && !ausentesIds.has(c.id)
      && !ocupadosAhora.has(suClave(c))
      && !enClase.has(c.id));
    libres.sort((a, b) =>
      ((a.sinIdentificar ? 1 : 0) - (b.sinIdentificar ? 1 : 0))
      || porCarga(a, b));
    return new Set(libres.slice(0, n).map(suClave));
  };
  /**
   * AGRARIA CUBRE A AGRARIA (petición #224, decisión de Luis Javier,
   * 10/11/2026). Agraria va en GENERAL, pero es especial: si falta uno de
   * Agraria y hay alguien de Agraria de guardia libre, va él SIEMPRE, le
   * toque o no por rotación. Es la única excepción a la regla del #219;
   * el resto de GENERAL sigue igual. La guardia le cuenta como cualquier
   * otra. Entre varios de Agraria, el que menos carga lleve.
   */
  for (const [, delSector] of porSectorHueco) {
    for (const hueco of delSector) {
      if (asignado.has(hueco) || !esAgraria(hueco.departamento)) continue;
      const deAgraria = candidatos.filter(c =>
        !c.sinIdentificar
        && esAgraria(c.departamento)
        && suClave(c) !== hueco.profesorId
        && !ausentesIds.has(c.id)
        && !ocupadosAhora.has(suClave(c))
        && !enClase.has(c.id));
      if (deAgraria.length === 0) continue;
      deAgraria.sort(porCarga);
      ocupadosAhora.add(suClave(deAgraria[0]));
      asignado.set(hueco, { elegido: deAgraria[0], escalon: 0, motivo: 'Agraria cubre a Agraria' });
    }
  }

  for (const [sec, delSectorTodo] of porSectorHueco) {
    // Lo ya cubierto por Agraria no cuenta para el cupo de la rotación.
    const delSector = delSectorTodo.filter(hh => !asignado.has(hh));
    const permitidos = cupoDelSector(sec, delSector.length);
    for (const hueco of delSector) {
      asignarEnSector(hueco, { soloPropioSector: true, soloMismoDepto: true, permitidos });
    }
    for (const hueco of delSector) {
      asignarEnSector(hueco, { soloPropioSector: true, permitidos });
    }
  }

  // Lo que ha quedado sin cubrir en su propio sector: ahora sí se pide fuera.
  for (const hueco of pendientes) {
    if (asignado.has(hueco)) continue;
    const r = elegir(hueco);
    if (r) {
      ocupadosAhora.add(r.elegido.id || r.elegido.clave);
      asignado.set(hueco, r);
    }
  }

  for (const hueco of pendientes) {
    const detalle = hueco.horas.find(hh => horaCoincide(hh.hora, h)) || {};
    const clase = (horarios || []).find(x =>
      x.tipo === 'clase'
      && (x.dia || '').toLowerCase() === dia
      && normHora(x.hora_id) === h
      && buscaProfesor(indice, x.profesor_nombre_pdf)?.id === hueco.profesorId) || {};

    const r = asignado.get(hueco) || null;

    // El horario trae materia, código, grupo y aula en un solo texto
    // («PIMS-3095983GS-1SEA(1 A036 ELE)»). Al profesor de guardia se le
    // da limpio: grupo «GS-1SEA», aula «A036».
    const partes = separarGrupoAula(detalle.grupo || clase.grupo || '');

    salida.push({
      hueco,
      hora: h,
      grupo: partes.grupo,
      aula: clase.aula || detalle.aula || partes.aula || '',
      materia: clase.materia || partes.materia || '',
      instrucciones: detalle.instrucciones || hueco.motivoDireccion || '',
      // Archivos de la tarea (fichas, exámenes) para quien cubre
      archivos: adjuntosDe(detalle),
      cubre: r ? {
        profesorId: r.elegido.id,                    // null si no sabemos quién es
        nombre: r.elegido.nombre,
        nombrePdf: r.elegido.nombrePdf || r.elegido.nombre,
        sinIdentificar: !!r.elegido.sinIdentificar,
        sector: r.elegido.sector,
        departamento: r.elegido.departamento,
      } : null,
      escalon: r ? r.escalon : null,
      motivo: r ? r.motivo : 'sin cubrir: nadie disponible',
    });
  }

  // BIBLIOTECA: al final, con quien quede libre cuando todos los grupos
  // tienen ya a alguien. Sale quien menos lleve en esta franja, sea del
  // sector que sea; a igualdad, la media del curso.
  for (const hueco of huecos) {
    if (!(hueco.biblioteca || []).includes(h) || cubiertoYa(hueco)) continue;
    const libres = candidatos
      .filter(c => suClave(c) !== hueco.profesorId
        && !ausentesIds.has(c.id)
        && !ocupadosAhora.has(suClave(c))
        && !enClase.has(c.id))
      .sort((a, b) =>
        ((a.sinIdentificar ? 1 : 0) - (b.sinIdentificar ? 1 : 0))
        || (enFranja(a) - enFranja(b))
        || (media(a) - media(b)));
    const c = libres[0] || null;
    if (c) ocupadosAhora.add(suClave(c));
    salida.push({
      hueco,
      hora: h,
      biblioteca: true,
      grupo: 'Biblioteca',
      aula: '',
      materia: '',
      instrucciones: '',
      archivos: [],
      cubre: c ? {
        profesorId: c.id,
        nombre: c.nombre,
        nombrePdf: c.nombrePdf || c.nombre,
        sinIdentificar: !!c.sinIdentificar,
        sector: c.sector,
        departamento: c.departamento,
      } : null,
      escalon: c ? 0 : null,
      motivo: c ? 'biblioteca: el que menos lleva en la franja' : 'sin cubrir: nadie disponible',
    });
  }

  return salida;
}

/**
 * Fichajes de recreo: salen del cuadrante tal cual, haya o no ausencias.
 * No sustituyen a nadie y no entran en la rotación.
 */
export function fichajesDeRecreo({ cuadrante, dia, profesoresAusentes = [] }) {
  const fuera = new Set(profesoresAusentes);
  const salida = [];
  Object.entries(cuadrante || {}).forEach(([sector, porDia]) => {
    if (!esSectorRecreo(sector)) return;
    (porDia?.[dia]?.['recreo'] || []).forEach(p => {
      if (fuera.has(p.id)) return;
      salida.push({
        profesorId: p.id,
        nombre: p.nombre,
        zona: p.zona || sector,
        hora: 'recreo',
        tipo: 'recreo',
      });
    });
  });
  return salida;
}

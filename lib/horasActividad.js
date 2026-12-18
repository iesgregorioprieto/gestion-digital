/**
 * HORAS DE UNA ACTIVIDAD: AVISAR DE LOS HUECOS
 *
 * En «Horas que ocupa» hay quien marca solo la primera y la última, como
 * si fuera «de 1ª a 6ª». La app lo lee como 1ª y 6ª sueltas: a los
 * profesores que van no se les cubrían las clases de en medio (visita a
 * Madrid del 21/12/2026: Esther López, sin 3ª ni 4ª). Un taller de 2ª y
 * 4ª también existe (queja #230), así que no se corrige solo: se pregunta.
 */
import { franja } from '@/lib/asignacionGuardias';

const LECTIVAS = ['1', '2', '3', '4', '5', '6'];
const aMin = t => {
  const m = String(t || '').match(/^(\d{1,2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Horas que seguramente faltan: las de en medio y las de entre la salida y el regreso. */
export function horasQueFaltan(horas, salida, regreso) {
  const marcadas = (horas || []).map(String).filter(h => LECTIVAS.includes(h)).sort();
  if (!marcadas.length) return [];
  const sale = aMin(salida), vuelve = aMin(regreso);
  return LECTIVAS.filter(h => {
    if (marcadas.includes(h)) return false;
    if (h > marcadas[0] && h < marcadas[marcadas.length - 1]) return true;
    const f = franja(h);
    return sale !== null && vuelve !== null && !!f && sale < aMin(f.fin) && vuelve > aMin(f.inicio);
  });
}

/** Pregunta y devuelve las horas que hay que guardar. Solo en el navegador. */
export function confirmarHoras(horas, salida, regreso) {
  const faltan = horasQueFaltan(horas, salida, regreso);
  if (!faltan.length) return horas;
  const t = l => l.map(h => `${h}ª`).join(', ');
  const todas = [...new Set([...horas.map(String), ...faltan])].sort();
  return confirm(
    `Has marcado solo ${t([...horas].map(String).sort())}.\n\n` +
    `¿La actividad ocupa también ${t(faltan)}?\n\n` +
    `Aceptar: se guardan ${t(todas)}.\n` +
    `Cancelar: solo las que has marcado; en las demás, los profesores que van dan su clase.`
  ) ? todas : horas;
}

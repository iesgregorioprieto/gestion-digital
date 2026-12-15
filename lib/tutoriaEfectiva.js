/**
 * TUTORÍA EFECTIVA (en el servidor)
 *
 * El grupo del que alguien es tutor/a a efectos de autorizaciones y seguro:
 *   · el suyo, si tiene «Soy tutor/a» y grupo;
 *   · o, si está SUSTITUYENDO a un titular que sigue de baja y ese titular
 *     es tutor, el del titular. Antes el sustituto no heredaba la tutoría y
 *     nadie podía marcar ese grupo (p. ej. GM-2EVA, con 34 alumnos, a cero).
 */
export async function tutoriaEfectiva(cliente, profesorId) {
  const { data } = await cliente.from('profesores')
    .select('id, rol, grupo_tutoria, titular_id').eq('id', profesorId);
  const p = (data || [])[0];
  if (!p) return null;
  const esTutor = Array.isArray(p.rol) && p.rol.includes('tutor');
  if (esTutor && p.grupo_tutoria) return { grupo: p.grupo_tutoria, heredadaDe: null };

  // Se sube por la cadena: si sustituye a un sustituto que está de baja, la
  // tutoría es la del titular de origen (#274).
  const vistos = new Set([p.id]);
  let siguiente = p.titular_id;
  while (siguiente && !vistos.has(siguiente)) {
    vistos.add(siguiente);
    const { data: t } = await cliente.from('profesores')
      .select('nombre, apellidos, rol, grupo_tutoria, en_baja, titular_id').eq('id', siguiente);
    const tit = (t || [])[0];
    if (!tit?.en_baja) break;
    if (tit.grupo_tutoria) {
      return { grupo: tit.grupo_tutoria, heredadaDe: `${tit.apellidos}, ${tit.nombre}` };
    }
    siguiente = tit.titular_id;
  }
  return null;
}

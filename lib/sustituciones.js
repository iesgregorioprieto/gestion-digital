/**
 * CADENAS DE SUSTITUCIÓN (incidencia #274)
 *
 * Un sustituto también puede ponerse de baja, y entonces viene otro a
 * sustituirle a él: titular A ← sustituto B (de baja) ← sustituto C.
 * Cada ficha solo apunta a la de al lado (titular_id); aquí se recorre la
 * cadena entera. Todo lleva tope de vueltas por si unas fichas mal
 * enlazadas se apuntaran en círculo.
 *
 * Se usa en el navegador y en el servidor: sin dependencias.
 */

/** Los titulares por encima de alguien, del más cercano al más lejano: C → [B, A]. */
export function titularesPorEncima(profesores, id) {
  const porId = new Map((profesores || []).map(p => [p.id, p]));
  const vistos = new Set([id]);
  const lista = [];
  let t = porId.get(porId.get(id)?.titular_id);
  while (t && !vistos.has(t.id)) {
    vistos.add(t.id);
    lista.push(t);
    t = porId.get(t.titular_id);
  }
  return lista;
}

/** Los sustitutos por debajo de alguien, del más cercano al más lejano: A → [B, C]. */
export function sustitutosPorDebajo(profesores, id) {
  const vistos = new Set([id]);
  const lista = [];
  let capa = [id];
  while (capa.length) {
    const siguiente = (profesores || []).filter(p => capa.includes(p.titular_id) && !vistos.has(p.id));
    siguiente.forEach(p => { vistos.add(p.id); lista.push(p); });
    capa = siguiente.map(p => p.id);
  }
  return lista;
}

/**
 * Quién da de verdad las clases, siguiendo el relevo hasta el final.
 * relevo: Map(id del titular → id de su sustituto). Sin relevo, null.
 */
export function relevoFinal(relevo, id) {
  const vistos = new Set([id]);
  let actual = id;
  while (relevo.has(actual) && !vistos.has(relevo.get(actual))) {
    actual = relevo.get(actual);
    vistos.add(actual);
  }
  return actual === id ? null : actual;
}

/**
 * Los pares [titular, sustituto] con los titulares de origen primero. El
 * contador de guardias se hereda de uno a otro: si C heredara de B antes
 * de que B hubiera heredado de A, C se quedaría sin lo de A.
 */
export function relevosEnOrden(relevo) {
  const haciaArriba = new Map([...relevo].map(([t, s]) => [s, t]));
  const altura = id => {
    const vistos = new Set();
    let n = 0;
    for (let t = id; haciaArriba.has(t) && !vistos.has(t); t = haciaArriba.get(t)) { vistos.add(t); n++; }
    return n;
  };
  return [...relevo].sort((a, b) => altura(a[0]) - altura(b[0]));
}

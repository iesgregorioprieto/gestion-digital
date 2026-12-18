/**
 * PARTE DE TRABAJO EN PDF RELLENABLE
 *
 * Petición de Alfonso (mantenimiento de electricidad, 18/12/2026): el
 * mismo parte que se imprime, pero en un PDF que se rellena en el móvil
 * o el ordenador: casillas que se marcan con un toque y un hueco para
 * escribir observaciones en cada actuación. No necesita entrar en la
 * app; lo guarda y lo devuelve a secretaría.
 *
 * Cada campo lleva el id de la incidencia en el nombre (hecho__<id>,
 * nopudo__<id>, material__<id>, obs__<id>), para poder saber a qué aviso
 * corresponde lo que venga relleno.
 *
 * Se genera en el navegador: las fotos se reducen antes de meterlas para
 * que el archivo se pueda mandar por correo.
 */

const AZUL = [30, 58, 95];
const ANCHO = 210, ALTO = 297, M = 11;
const UTIL = ANCHO - 2 * M;
const FOTO = 34;          // lado máximo de la foto, en mm
const ALTO_OBS = 13;      // hueco de observaciones de cada actuación

/** La letra del PDF no tiene emojis ni símbolos raros: se quitan. */
function limpio(t) {
  return String(t ?? '')
    .normalize('NFC')
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...').replace(/\u20AC/g, 'euros')
    .replace(/[^\n\x20-\x7E\u00A1-\u00FF]/g, ' ')
    .replace(/[ \t]+/g, ' ').trim();
}

function rgb(hex) {
  const n = parseInt(String(hex || '#cbd5e1').slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Descarga una foto y la reduce. Devuelve { datos, w, h } o null. */
async function cargarFoto(url) {
  for (const u of [url, `/api/documento?url=${encodeURIComponent(url)}`]) {
    try {
      const r = await fetch(u);
      if (!r.ok) continue;
      const img = await createImageBitmap(await r.blob());
      const k = Math.min(1, 700 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k));
      c.height = Math.max(1, Math.round(img.height * k));
      const ctx = c.getContext('2d');
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return { datos: c.toDataURL('image/jpeg', 0.72), w: c.width, h: c.height };
    } catch { /* se prueba el otro camino; si tampoco, va sin foto */ }
  }
  return null;
}

async function cargarFotos(acts) {
  const fotos = {};
  const cola = acts.filter(a => a.inc.foto_url);
  async function trabajador() {
    for (let a = cola.shift(); a; a = cola.shift()) fotos[a.inc.id] = await cargarFoto(a.inc.foto_url);
  }
  await Promise.all([1, 2, 3, 4].map(trabajador));
  return fotos;
}

const PT = 72 / 25.4;   // de mm a puntos

async function ponerCampos(bytes, campos) {
  const { PDFDocument, PDFString, PDFName, StandardFonts, rgb: color } = await import('pdf-lib');
  const pdf = await PDFDocument.load(bytes);
  const helv = await pdf.embedFont(StandardFonts.Helvetica);
  const form = pdf.getForm();
  const paginas = pdf.getPages();
  for (const c of campos) {
    const pag = paginas[c.pag - 1];
    const caja = { x: c.x * PT, y: pag.getHeight() - (c.y + c.h) * PT, width: c.w * PT, height: c.h * PT, font: helv };
    let f;
    if (c.tipo === 'casilla') {
      f = form.createCheckBox(c.nombre);
      f.addToPage(pag, { ...caja, borderWidth: 1.2, borderColor: color(0.07, 0.07, 0.07), backgroundColor: color(1, 1, 1), textColor: color(0.02, 0.45, 0.25) });
    } else {
      f = form.createTextField(c.nombre);
      if (c.multilinea) f.enableMultiline();
      if (c.valor) f.setText(limpio(c.valor));
      f.addToPage(pag, { ...caja, borderWidth: 0.6, borderColor: color(0.59, 0.65, 0.73), backgroundColor: color(0.945, 0.965, 0.988), textColor: color(0, 0, 0) });
      f.setFontSize(10);
    }
    if (c.ayuda) f.acroField.dict.set(PDFName.of('TU'), PDFString.of(limpio(c.ayuda)));
  }
  form.updateFieldAppearances(helv);
  return pdf.save();
}

/**
 * partes: [{ sec, acts }] — acts como las devuelve actuacionesDe().
 * op: { fotos, empresa, fechaVisita, indicaciones }
 * Devuelve los bytes del PDF.
 *
 * El dibujo lo hace jsPDF, como en el resto de informes; las casillas y
 * los cuadros de texto los pone después pdf-lib, porque los de jsPDF
 * salen marcados de fábrica y algunos lectores de móvil no los pintan.
 */
export async function crearParteRellenable(partes, op = {}) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const fotos = op.fotos ? await cargarFotos(partes.flatMap(p => p.acts)) : {};
  const campos = [];
  let y = M;

  function letra(tam, negrita, color = [17, 17, 17]) {
    doc.setFont('helvetica', negrita ? 'bold' : 'normal');
    doc.setFontSize(tam);
    doc.setTextColor(...color);
  }
  const lineas = (t, ancho) => doc.splitTextToSize(limpio(t), ancho);

  function campoTexto(nombre, x, yy, w, h, { valor = '', multilinea = false, ayuda = '' } = {}) {
    campos.push({ tipo: 'texto', nombre, x, y: yy, w, h, valor, multilinea, ayuda, pag: doc.getNumberOfPages() });
  }

  function casilla(nombre, texto, x, yy) {
    campos.push({ tipo: 'casilla', nombre, x, y: yy, w: 6, h: 6, ayuda: texto, pag: doc.getNumberOfPages() });
    letra(10, true);
    doc.text(texto, x + 7.5, yy + 4.5);
  }

  partes.forEach(({ sec, acts }, nParte) => {
    const pref = `${sec.id}`;
    if (nParte) doc.addPage();
    y = M;

    // ── Cabecera ──
    letra(8, false, [90, 90, 90]);
    doc.text('IES GREGORIO PRIETO · VALDEPEÑAS · MANTENIMIENTO', M, y + 3);
    letra(17, true, AZUL);
    doc.text(limpio(`${sec.label} · Parte de trabajo`), M, y + 10.5);
    const nEst = new Set(acts.map(a => a.inc.estancia)).size;
    const hoy = new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
    letra(9.5, false, [70, 70, 70]);
    doc.text(limpio(`Emitido el ${hoy} · ${acts.length} actuaci${acts.length === 1 ? 'ón' : 'ones'} en ${nEst} estancia${nEst === 1 ? '' : 's'}`), M, y + 16);
    doc.setDrawColor(...AZUL); doc.setLineWidth(0.8);
    doc.line(M, y + 18.5, ANCHO - M, y + 18.5);
    y += 24;

    letra(8, false, [90, 90, 90]);
    doc.text('Profesional', M, y);
    doc.text('Fecha de la visita', M + 130, y);
    campoTexto(`profesional__${pref}`, M, y + 1.2, 125, 7.5, { valor: op.empresa, ayuda: 'Nombre del profesional' });
    campoTexto(`fecha__${pref}`, M + 130, y + 1.2, UTIL - 130, 7.5, {
      valor: op.fechaVisita ? new Date(`${op.fechaVisita}T12:00`).toLocaleDateString('es-ES') : '', ayuda: 'Fecha de la visita',
    });
    y += 14;

    letra(9, false, [50, 50, 50]);
    const instr = lineas('Este PDF se rellena en el móvil o en el ordenador: toque la casilla de cada actuación y escriba en el recuadro azul lo que vea oportuno. Al terminar, guarde el archivo y devuélvalo a Secretaría.'
      + (op.indicaciones ? `\nIndicaciones del centro: ${op.indicaciones}` : ''), UTIL);
    for (const l of instr) {
      if (y > ALTO - M - 6) { doc.addPage(); y = M + 4; }
      doc.text(l, M, y); y += 4.2;
    }
    y += 2;

    // ── Actuaciones ──
    let bloque = null;
    for (const { inc, lugar, n } of acts) {
      const foto = fotos[inc.id];
      const anchoTxt = UTIL - 12 - (foto ? FOTO + 4 : 0);
      letra(11, true);
      const tSitio = lineas(`${inc.estancia || 'Sin estancia'}${inc.ubicacion_exacta ? ` · ${inc.ubicacion_exacta}` : ''}`, anchoTxt);
      letra(10, false);
      const tDesc = lineas(inc.descripcion || '-', anchoTxt);
      letra(9, false);
      const tNota = inc.comentario_secretario ? lineas(`Nota del centro: ${inc.comentario_secretario}`, anchoTxt) : [];
      const fecha = inc.created_at ? new Date(inc.created_at).toLocaleDateString('es-ES') : '';
      const tMeta = `Aviso: ${fecha || 'sin fecha'}${inc.estado === 'en_proceso' ? ' · en proceso' : ''}${inc.foto_url && op.fotos && !foto ? ' · tiene un adjunto en la app' : ''}`;

      let fw = 0, fh = 0;
      if (foto) { const k = FOTO / Math.max(foto.w, foto.h); fw = foto.w * k; fh = foto.h * k; }
      const altoTxt = tSitio.length * 4.8 + tDesc.length * 4.4 + tNota.length * 4 + 5;
      const alto = 3 + Math.max(altoTxt, fh + 1) + 8.5 + 4 + ALTO_OBS + 3;

      const nuevoBloque = lugar.clave !== bloque;
      if (y + alto + (nuevoBloque ? 9 : 0) > ALTO - M - 5 && y > M + 1) { doc.addPage(); y = M; }
      if (nuevoBloque || y === M) {
        doc.setFillColor(241, 245, 249); doc.rect(M, y, UTIL, 7, 'F');
        doc.setFillColor(...rgb(lugar.color)); doc.rect(M, y, 2.5, 7, 'F');
        letra(10, true, AZUL);
        doc.text(limpio(`${lugar.titulo}${nuevoBloque ? '' : ' (sigue)'}`), M + 5, y + 4.8);
        y += 8.5;
        bloque = lugar.clave;
      }

      doc.setDrawColor(190, 198, 208); doc.setLineWidth(0.25);
      doc.roundedRect(M, y, UTIL, alto, 1.5, 1.5, 'S');
      letra(13, true, AZUL);
      doc.text(String(n), M + 5.5, y + 7.2, { align: 'center' });

      let ty = y + 7;
      const tx = M + 11;
      letra(11, true); for (const l of tSitio) { doc.text(l, tx, ty); ty += 4.8; }
      letra(10, false); for (const l of tDesc) { doc.text(l, tx, ty); ty += 4.4; }
      letra(9, false, [80, 80, 80]); for (const l of tNota) { doc.text(l, tx, ty); ty += 4; }
      letra(7.5, false, [120, 120, 120]); doc.text(limpio(tMeta), tx, ty);
      if (foto) doc.addImage(foto.datos, 'JPEG', ANCHO - M - 2 - fw, y + 3, fw, fh);

      let cy = y + 3 + Math.max(altoTxt, fh + 1);
      casilla(`hecho__${inc.id}`, 'Hecho', tx, cy + 1);
      casilla(`nopudo__${inc.id}`, 'No se pudo', tx + 38, cy + 1);
      casilla(`material__${inc.id}`, 'Falta material', tx + 84, cy + 1);
      cy += 8.5;
      letra(8, false, [90, 90, 90]);
      doc.text('Observaciones', tx, cy + 3);
      campoTexto(`obs__${inc.id}`, tx, cy + 4, UTIL - 14, ALTO_OBS, { multilinea: true, ayuda: `Observaciones de la ${n}` });
      y += alto + 2.5;
    }

    // ── Cierre ──
    if (y + 34 > ALTO - M - 5) { doc.addPage(); y = M; }
    letra(10, true, AZUL);
    doc.text('Observaciones generales', M, y + 5);
    campoTexto(`obs_generales__${pref}`, M, y + 7, UTIL, 26, { multilinea: true, ayuda: 'Observaciones generales' });
  });

  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    letra(7.5, false, [120, 120, 120]);
    doc.text(`Página ${p} de ${total}`, ANCHO - M, ALTO - 6, { align: 'right' });
  }
  return ponerCampos(doc.output('arraybuffer'), campos);
}

export function nombreParte(partes) {
  const que = partes.length === 1 ? partes[0].sec.id : 'todas';
  const d = new Date();
  const f = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  return `parte_${que}_${f}.pdf`;
}

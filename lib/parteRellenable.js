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
const PIE = ALTO - M;     // hasta dónde se puede escribir
const FOTO = 22.5;        // lado máximo de la foto, en mm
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
      const k = Math.min(1, 1200 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k));
      c.height = Math.max(1, Math.round(img.height * k));
      const ctx = c.getContext('2d');
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return { datos: c.toDataURL('image/jpeg', 0.75), w: c.width, h: c.height };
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

/** Los emojis no están en la letra del PDF: se meten como dibujo. */
function dibujoEmoji(emoji) {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const ctx = c.getContext('2d');
    ctx.font = '76px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji, 48, 52);
    return c.toDataURL('image/png');
  } catch { return null; }
}

/** Agrupa las actuaciones (ya ordenadas) por edificio y planta. */
function porBloques(acts) {
  const bloques = [];
  for (const a of acts) {
    let b = bloques[bloques.length - 1];
    if (!b || b.clave !== a.lugar.clave) { b = { ...a.lugar, items: [] }; bloques.push(b); }
    b.items.push(a);
  }
  return bloques;
}

/**
 * Mismo diseño que el parte impreso (components/InformeProfesional.js):
 * datos, instrucciones, recorrido, checklist con foto y cierre. Si se
 * cambia uno, hay que cambiar el otro.
 *
 * partes: [{ sec, acts }] — acts como las devuelve actuacionesDe().
 * op: { fotos, empresa, fechaVisita, indicaciones }
 * Devuelve { bytes, sinFoto }: el PDF y cuántas fotos no se han podido meter.
 *
 * El dibujo lo hace jsPDF, como en el resto de informes; las casillas y
 * los cuadros de texto los pone después pdf-lib, porque los de jsPDF
 * salen marcados de fábrica y algunos lectores de móvil no los pintan.
 */
export async function crearParteRellenable(partes, op = {}) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const todas = partes.flatMap(p => p.acts);
  const fotos = op.fotos ? await cargarFotos(todas) : {};
  const campos = [];
  const ampliables = [];   // miniaturas que llevan a su foto en grande
  const chincheta = dibujoEmoji('📍');
  let y = M;

  const pag = () => doc.getNumberOfPages();
  function letra(tam, negrita, color = [17, 17, 17], cursiva = false) {
    doc.setFont('helvetica', negrita ? 'bold' : (cursiva ? 'italic' : 'normal'));
    doc.setFontSize(tam);
    doc.setTextColor(...color);
  }
  const lineas = (t, ancho) => doc.splitTextToSize(limpio(t), ancho);
  function escribir(ls, x, yy, salto, opciones) {
    ls.forEach((l, i) => doc.text(l, x, yy + i * salto, opciones));
    return yy + ls.length * salto;
  }
  function celda(x, yy, w, h, fondo) {
    doc.setDrawColor(153, 153, 153);
    doc.setLineWidth(0.25);
    if (fondo) { doc.setFillColor(...fondo); doc.rect(x, yy, w, h, 'FD'); } else doc.rect(x, yy, w, h, 'S');
  }
  function texto(nombre, x, yy, w, h, { valor = '', multilinea = false, ayuda = '' } = {}) {
    campos.push({ tipo: 'texto', nombre, x, y: yy, w, h, valor, multilinea, ayuda, pag: pag() });
  }
  function casilla(nombre, ayuda, x, yy, lado = 4.6) {
    campos.push({ tipo: 'casilla', nombre, x, y: yy, w: lado, h: lado, ayuda, pag: pag() });
  }
  /** Fila de títulos de una tabla. cols: [{ t, w, c }] */
  function cabeceraTabla(cols) {
    let x = M;
    for (const c of cols) {
      celda(x, y, c.w, 6.5, [232, 238, 245]);
      letra(9, true);
      doc.text(c.t, c.c ? x + c.w / 2 : x + 1.6, y + 4.4, c.c ? { align: 'center' } : undefined);
      x += c.w;
    }
    y += 6.5;
  }
  function titulo(t) {
    letra(11.5, true, AZUL);
    doc.text(t, M, y + 4);
    y += 6;
  }
  function saltar() { doc.addPage(); y = M; }

  partes.forEach(({ sec, acts }, nParte) => {
    const pref = sec.id;
    const bloques = porBloques(acts);
    if (nParte) saltar();

    // ── Cabecera ──
    letra(8.5, false, [85, 85, 85]);
    doc.text('IES GREGORIO PRIETO · VALDEPEÑAS · MANTENIMIENTO', M, y + 3);
    const emoji = dibujoEmoji(sec.emoji);
    if (emoji) doc.addImage(emoji, 'PNG', M, y + 4.6, 7, 7);
    letra(17, true, AZUL);
    doc.text(limpio(`${sec.label} · Parte de trabajo`), M + (emoji ? 8.5 : 0), y + 10.3);
    const nEst = new Set(acts.map(a => a.inc.estancia)).size;
    const hoy = new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
    letra(9.5, false, [68, 68, 68]);
    doc.text(limpio(`Emitido el ${hoy} · ${acts.length} actuaci${acts.length === 1 ? 'ón' : 'ones'} en ${nEst} estancia${nEst === 1 ? '' : 's'}`), M, y + 15.5);
    doc.setDrawColor(...AZUL); doc.setLineWidth(0.8);
    doc.line(M, y + 17.5, ANCHO - M, y + 17.5);
    y += 20;

    // ── Datos ──
    const wF = UTIL * 0.26, wE = UTIL - 2 * wF;
    const et = (t, x) => { letra(7.5, false, [102, 102, 102]); doc.text(t, x + 1.6, y + 3.2); };
    celda(M, y, wE, 11.5); celda(M + wE, y, wF, 11.5); celda(M + wE + wF, y, wF, 11.5);
    et('EMPRESA / PROFESIONAL', M); et('FECHA DE LA VISITA', M + wE); et('CONTACTO EN EL CENTRO', M + wE + wF);
    texto(`profesional__${pref}`, M + 1.2, y + 4.2, wE - 2.4, 6.4, { valor: op.empresa, ayuda: 'Empresa o profesional' });
    texto(`fecha__${pref}`, M + wE + 1.2, y + 4.2, wF - 2.4, 6.4, {
      valor: op.fechaVisita ? new Date(`${op.fechaVisita}T12:00`).toLocaleDateString('es-ES') : '', ayuda: 'Fecha de la visita',
    });
    letra(10, false); doc.text('Secretaría y Conserjería', M + wE + wF + 1.6, y + 8.6);
    y += 13.5;

    // ── Instrucciones ──
    letra(9, false, [51, 51, 51]);
    const ls = lineas('Cómo usar esta hoja: siga el recorrido por edificios y plantas. Al terminar cada actuación marque Hecho; si no ha podido hacerla, marque No se pudo o Falta material y explique el motivo en Observaciones. Se rellena en el móvil o en el ordenador: toque las casillas, escriba en los recuadros azules y toque una foto para verla en grande. Al acabar, guarde el archivo y devuélvalo a Secretaría.'
      + (op.indicaciones ? `\nIndicaciones del centro: ${op.indicaciones}` : ''), UTIL - 5);
    doc.setDrawColor(226, 232, 240); doc.setFillColor(248, 250, 252); doc.setLineWidth(0.25);
    doc.roundedRect(M, y, UTIL, ls.length * 4 + 3.5, 1, 1, 'FD');
    escribir(ls, M + 2.5, y + 4.6, 4);
    y += ls.length * 4 + 7;

    // ── 1 · Recorrido ──
    const colsR = [{ t: 'Edificio y planta', w: 78 }, { t: 'Estancias', w: UTIL - 78 - 64 }, { t: 'Cuántas', w: 18, c: 1 }, { t: 'Nº en la lista', w: 28, c: 1 }, { t: 'Visto', w: 18, c: 1 }];
    titulo('1 · Recorrido');
    cabeceraTabla(colsR);
    bloques.forEach((b, nB) => {
      const cuenta = {};
      for (const a of b.items) cuenta[a.inc.estancia || '-'] = (cuenta[a.inc.estancia || '-'] || 0) + 1;
      letra(9.5, false);
      const t1 = lineas(b.titulo, colsR[0].w - 8);
      const t2 = lineas(Object.entries(cuenta).map(([e, n]) => `${e}${n > 1 ? ` ×${n}` : ''}`).join(' · '), colsR[1].w - 3.2);
      const h = Math.max(t1.length, t2.length) * 4.1 + 3;
      if (y + h > PIE) { saltar(); cabeceraTabla(colsR); }
      let x = M;
      for (const c of colsR) { celda(x, y, c.w, h); x += c.w; }
      doc.setFillColor(...rgb(b.color)); doc.setDrawColor(102, 102, 102);
      doc.roundedRect(M + 1.6, y + 2, 2.7, 2.7, 0.4, 0.4, 'FD');
      letra(9.5, false);
      escribir(t1, M + 6, y + 4.4, 4.1);
      escribir(t2, M + colsR[0].w + 1.6, y + 4.4, 4.1);
      const nums = b.items.map(a => a.n);
      x = M + colsR[0].w + colsR[1].w;
      doc.text(String(b.items.length), x + 9, y + 4.4, { align: 'center' });
      doc.text(nums.length > 1 ? `${nums[0]}-${nums[nums.length - 1]}` : `${nums[0]}`, x + 18 + 14, y + 4.4, { align: 'center' });
      casilla(`visto__${pref}__${nB}`, 'Visto', x + 46 + 6.9, y + h / 2 - 2.1, 4.2);
      y += h;
    });
    y += 3;

    // ── 2 · Checklist ──
    const wN = 8, wS = UTIL * 0.21, wFt = op.fotos ? 25 : 0, wC = 31;
    const wQ = UTIL - wN - wS - wFt - wC;
    const colsL = [{ t: 'Nº', w: wN, c: 1 }, { t: 'Dónde', w: wS }, { t: 'Qué hay que hacer', w: wQ }, ...(op.fotos ? [{ t: 'Foto', w: wFt, c: 1 }] : []), { t: 'Resultado', w: wC }];
    if (y + 60 > PIE) saltar();
    titulo('2 · Checklist de actuaciones');
    cabeceraTabla(colsL);

    const filaBloque = (b) => {
      celda(M, y, UTIL, 7, [241, 245, 249]);
      doc.setFillColor(...rgb(b.color)); doc.rect(M, y, 2.1, 7, 'F');
      if (chincheta) doc.addImage(chincheta, 'PNG', M + 3.4, y + 1.2, 4.6, 4.6);
      letra(10, true, AZUL);
      doc.text(limpio(b.titulo), M + (chincheta ? 8.8 : 4), y + 4.8);
      y += 7;
    };

    for (const b of bloques) {
      b.items.forEach(({ inc, n }, nItem) => {
        const foto = fotos[inc.id];
        letra(10, true);  const tEst = lineas(inc.estancia || '-', wS - 3.2);
        letra(9, false);  const tUbi = inc.ubicacion_exacta ? lineas(inc.ubicacion_exacta, wS - 3.2) : [];
        const fecha = inc.created_at ? new Date(inc.created_at).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '';
        letra(7.5, false); const tMeta = lineas(`Aviso: ${fecha}${inc.estado === 'en_proceso' ? ' · en proceso' : ''}`, wS - 3.2);
        letra(10, false); const tDesc = lineas(inc.descripcion || '-', wQ - 3.2);
        letra(8.5, false, undefined, true); const tNota = inc.comentario_secretario ? lineas(`Nota del centro: ${inc.comentario_secretario}`, wQ - 3.2) : [];

        const hSitio = 2 + tEst.length * 4.3 + tUbi.length * 3.9 + tMeta.length * 3.3 + 2;
        const hTxt = 1.5 + tDesc.length * 4.3 + (tNota.length ? tNota.length * 3.8 + 0.5 : 0);
        let fw = 0, fh = 0;
        if (foto) { const k = FOTO / Math.max(foto.w, foto.h); fw = foto.w * k; fh = foto.h * k; }
        const h = Math.max(hSitio, hTxt + 4.5 + ALTO_OBS + 1.5, fh + 2.6, 23);

        if (y + h + (nItem ? 0 : 7) > PIE) { saltar(); cabeceraTabla(colsL); filaBloque(b); } else if (!nItem) filaBloque(b);

        let x = M;
        for (const c of colsL) { celda(x, y, c.w, h); x += c.w; }
        letra(11, true);
        doc.text(String(n), M + wN / 2, y + 5.2, { align: 'center' });

        x = M + wN;
        let ty = y + 5;
        letra(10, true); ty = escribir(tEst, x + 1.6, ty, 4.3);
        letra(9, false); ty = escribir(tUbi, x + 1.6, ty, 3.9);
        letra(7.5, false, [119, 119, 119]); escribir(tMeta, x + 1.6, ty + 0.2, 3.3);

        x += wS;
        letra(10, false); ty = escribir(tDesc, x + 1.6, y + 5, 4.3);
        letra(8.5, false, [68, 68, 68], true); escribir(tNota, x + 1.6, ty + 0.3, 3.8);
        letra(8, false, [136, 136, 136]);
        doc.text('Observaciones:', x + 1.6, y + hTxt + 3.6);
        texto(`obs__${inc.id}`, x + 1.2, y + hTxt + 4.5, wQ - 2.4, h - hTxt - 5.7, { multilinea: true, ayuda: `Observaciones de la ${n}` });

        x += wQ;
        if (op.fotos) {
          if (foto) {
            const fx = x + (wFt - fw) / 2;
            doc.addImage(foto.datos, 'JPEG', fx, y + 1.3, fw, fh);
            ampliables.push({ inc, n, foto, pag: pag(), x: fx, y: y + 1.3, w: fw, h: fh, yFila: y });
          } else {
            letra(7.5, false, [150, 150, 150]);
            doc.text(inc.foto_url ? ['adjunto', 'en la app'] : 'sin foto', x + wFt / 2, y + 5, { align: 'center' });
          }
          x += wFt;
        }
        [['hecho', 'Hecho'], ['nopudo', 'No se pudo'], ['material', 'Falta material']].forEach(([id, t], i) => {
          casilla(`${id}__${inc.id}`, t, x + 1.5, y + 1.8 + i * 6.8);
          letra(9, false);
          doc.text(t, x + 7.4, y + 5.2 + i * 6.8);
        });
        y += h;
      });
    }

    // ── Cierre ──
    y += 4;
    if (y + 62 > PIE) saltar();
    letra(10.5, true);
    doc.text('Realizadas:', M, y + 4.6);
    texto(`realizadas__${pref}`, M + 23, y, 14, 6.4, { ayuda: 'Cuántas se han hecho' });
    doc.text(`de ${acts.length}  ·  Pendientes:`, M + 39, y + 4.6);
    texto(`pendientes__${pref}`, M + 41 + doc.getTextWidth(`de ${acts.length}  ·  Pendientes:`), y, 14, 6.4, { ayuda: 'Cuántas quedan' });
    y += 9.5;
    celda(M, y, UTIL, 23);
    letra(9, false, [85, 85, 85]);
    doc.text('Observaciones generales:', M + 1.6, y + 4);
    texto(`obs_generales__${pref}`, M + 1.2, y + 5.2, UTIL - 2.4, 16.6, { multilinea: true, ayuda: 'Observaciones generales' });
    y += 42;
    const wFir = (UTIL - 8) / 2;
    doc.setDrawColor(17, 17, 17); doc.setLineWidth(0.25);
    doc.line(M, y, M + wFir, y); doc.line(M + wFir + 8, y, ANCHO - M, y);
    texto(`firma_profesional__${pref}`, M, y - 8, wFir, 7.6, { ayuda: 'Nombre del profesional y fecha' });
    texto(`firma_centro__${pref}`, M + wFir + 8, y - 8, wFir, 7.6, { ayuda: 'Recibido por el centro y fecha' });
    letra(9, false, [68, 68, 68]);
    doc.text('Profesional / empresa · firma, nombre y fecha', M, y + 4.5);
    doc.text('Recibido por el centro · firma y fecha', M + wFir + 8, y + 4.5);
  });

  // ── Fotos en grande ──
  // Una por hoja, al final. La miniatura lleva aquí y desde aquí se
  // vuelve a su avería (tocando el botón o la propia foto).
  const ultimaDelParte = pag();
  for (const a of ampliables) {
    doc.addPage();
    const hoja = pag();
    doc.setFillColor(...AZUL);
    doc.roundedRect(M, M, 58, 9, 1.5, 1.5, 'F');
    letra(11, true, [255, 255, 255]);
    doc.text(`Volver a la avería ${a.n}`, M + 29, M + 6, { align: 'center' });
    letra(12, true, AZUL);
    const t1 = lineas(`${a.n} · ${a.inc.estancia || ''}${a.inc.ubicacion_exacta ? ` · ${a.inc.ubicacion_exacta}` : ''}`, UTIL);
    let yy = escribir(t1, M, M + 16, 5);
    letra(10, false);
    yy = escribir(lineas(a.inc.descripcion, UTIL).slice(0, 8), M, yy, 4.4);
    const k = Math.min(UTIL / a.foto.w, (PIE - yy - 1) / a.foto.h);
    const w = a.foto.w * k, h = a.foto.h * k, x = M + (UTIL - w) / 2;
    doc.addImage(a.foto.datos, 'JPEG', x, yy, w, h);
    const vuelta = { pageNumber: a.pag, magFactor: 'XYZ', top: a.yFila, left: 0, zoom: 0 };
    doc.link(M, M, 58, 9, vuelta);
    doc.link(x, yy, w, h, vuelta);
    doc.setPage(a.pag);
    doc.link(a.x, a.y, a.w, a.h, { pageNumber: hoja, magFactor: 'Fit' });
    doc.setPage(hoja);
  }
  for (let p = ultimaDelParte + 1; p <= pag(); p++) {
    doc.setPage(p);
    letra(7.5, false, [150, 150, 150]);
    doc.text('Foto ampliada', ANCHO - M, ALTO - 5, { align: 'right' });
  }

  return {
    bytes: await ponerCampos(doc.output('arraybuffer'), campos),
    sinFoto: op.fotos ? todas.filter(a => a.inc.foto_url && !fotos[a.inc.id]).length : 0,
  };
}

export function nombreParte(partes) {
  const que = partes.length === 1 ? partes[0].sec.id : 'todas';
  const d = new Date();
  const f = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  return `parte_${que}_${f}.pdf`;
}

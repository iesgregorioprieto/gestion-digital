/**
 * INFORME DE UN PROYECTO ERASMUS EN PDF
 *
 * Petición de Alfonso (18/12/2026): lo mismo que «Descargar en Excel»,
 * en PDF. Lleva todos los movimientos por orden de fecha, con el saldo
 * después de cada uno, aunque en pantalla haya un filtro puesto.
 */
import { queda, euros, fechaES, textoDatos, conSaldo } from '@/lib/presupuestos';

const COLOR = [17, 94, 89], ROJO = [153, 27, 27], VERDE = [22, 101, 52], GRIS = [100, 116, 139];
const ANCHO = 210, ALTO = 297, M = 12;

/** La letra del PDF no tiene emojis ni el signo menos tipográfico */
const limpio = t => String(t ?? '').normalize('NFC')
  .replace(/[\u2212\u2013\u2014]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\u2026/g, '...')
  .replace(/[^\n\x20-\x7E\u00A1-\u00FF\u20AC]/g, ' ').replace(/[ \t]+/g, ' ').trim();
const dinero = n => limpio(euros(n));

export async function crearInformeErasmus(p) {
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const letra = (tam, estilo, color) => { doc.setFont('helvetica', estilo); doc.setFontSize(tam); doc.setTextColor(...color); };
  const util = ANCHO - 2 * M;

  letra(8.5, 'normal', GRIS);
  doc.text('IES GREGORIO PRIETO · VALDEPEÑAS · PROYECTOS ERASMUS', M, 15);
  letra(15, 'bold', COLOR);
  const nombre = doc.splitTextToSize(limpio(p.nombre), util);
  doc.text(nombre, M, 22);
  let y = 22 + (nombre.length - 1) * 6.2 + 5;
  letra(9.5, 'normal', GRIS);
  const datos = doc.splitTextToSize(limpio(`Grupo ${p.id} de GECE${p.nota ? ` · ${p.nota}` : ''}\n${textoDatos(p)}`), util);
  doc.text(datos, M, y);
  y += datos.length * 4.3 + 1;

  const q = queda(p), w = (util - 8) / 3;
  [['Ingresado', p.ingresado, [31, 41, 55]], ['Gastado', p.gastado, [31, 41, 55]], ['Disponible', q, q < 0 ? ROJO : VERDE]].forEach(([t, v, c], i) => {
    const x = M + i * (w + 4);
    doc.setFillColor(240, 253, 250); doc.setDrawColor(153, 246, 228);
    doc.roundedRect(x, y, w, 16, 2, 2, 'FD');
    letra(9, 'normal', GRIS); doc.text(t, x + 4, y + 5.5);
    letra(14, 'bold', c); doc.text(dinero(v), x + 4, y + 12.5);
  });
  y += 21;
  if (q < 0) {
    letra(9, 'normal', ROJO);
    doc.text('Es normal que salga en negativo mientras falta por llegar un libramiento.', M, y);
    y += 4;
  }

  const movs = conSaldo(p);
  autoTable(doc, {
    startY: y, margin: { left: M, right: M, top: 14, bottom: 16 },
    head: [['Fecha', 'Apunte', 'Concepto', 'Ingreso', 'Gasto', 'Saldo']],
    body: movs.length
      ? movs.map(m => [fechaES(m.fecha), m.apunte || '', limpio(m.concepto) || 'Sin concepto',
        Number(m.ingreso) ? dinero(m.ingreso) : '', Number(m.gasto) ? dinero(m.gasto) : '', dinero(m.saldo)])
      : [[{ content: 'Todavía no hay movimientos.', colSpan: 6 }]],
    foot: movs.length ? [['', '', 'Total', dinero(p.ingresado), dinero(p.gastado), dinero(q)]] : undefined,
    showFoot: 'lastPage', rowPageBreak: 'avoid', theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 1.6, overflow: 'linebreak', textColor: [31, 41, 55], lineColor: [203, 213, 225], lineWidth: 0.15 },
    headStyles: { fillColor: COLOR, textColor: 255 },
    footStyles: { fillColor: [204, 251, 241], textColor: COLOR },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: { 0: { cellWidth: 20 }, 1: { cellWidth: 15, halign: 'right' }, 3: { cellWidth: 26, halign: 'right' }, 4: { cellWidth: 26, halign: 'right' }, 5: { cellWidth: 27, halign: 'right' } },
    didParseCell: d => {
      if (d.section !== 'body' && [1, 3, 4, 5].includes(d.column.index)) d.cell.styles.halign = 'right';
      if (d.section === 'body' && d.column.index === 5 && movs[d.row.index]?.saldo < 0) d.cell.styles.textColor = ROJO;
    },
  });

  const hoy = new Date().toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' });
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    letra(8, 'normal', GRIS);
    doc.text(`Informe sacado de APrieto el ${hoy}`, M, ALTO - 8);
    doc.text(`Página ${i} de ${total}`, ANCHO - M, ALTO - 8, { align: 'right' });
  }
  return doc;
}

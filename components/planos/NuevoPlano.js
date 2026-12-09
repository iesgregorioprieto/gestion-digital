'use client';
/**
 * SUBIR UN PLANO NUEVO (sugerencia #263 de José María, dic. 2026)
 *
 * Se elige un PDF o una imagen. El PDF se pasa a imagen en el propio
 * navegador (primera página) con pdf.js, y todo se reduce a JPEG de como
 * mucho 2.600 píxeles, que se lee bien al ampliar y ocupa 1-2 MB.
 * Se sube al almacén privado planos-fotos y se registra en planos_subidos.
 */
import { useState } from 'react';

const LADO_MAX = 2600;
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168';

async function lienzoDesdePdf(archivo) {
  const pdfjs = await import(/* webpackIgnore: true */ `${PDFJS}/pdf.min.mjs`);
  pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS}/pdf.worker.min.mjs`;
  const pdf = await pdfjs.getDocument({ data: await archivo.arrayBuffer() }).promise;
  const pagina = await pdf.getPage(1);
  const v1 = pagina.getViewport({ scale: 1 });
  const escala = LADO_MAX / Math.max(v1.width, v1.height);
  const vista = pagina.getViewport({ scale: escala });
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(vista.width); lienzo.height = Math.round(vista.height);
  const ctx = lienzo.getContext('2d');
  ctx.fillStyle = 'white'; ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  await pagina.render({ canvasContext: ctx, viewport: vista }).promise;
  return lienzo;
}

async function lienzoDesdeImagen(archivo) {
  const bmp = await createImageBitmap(archivo);
  const k = Math.min(1, LADO_MAX / Math.max(bmp.width, bmp.height));
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(bmp.width * k); lienzo.height = Math.round(bmp.height * k);
  const ctx = lienzo.getContext('2d');
  ctx.fillStyle = 'white'; ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  ctx.drawImage(bmp, 0, 0, lienzo.width, lienzo.height);
  return lienzo;
}

export default function NuevoPlano({ onCreado, onCerrar }) {
  const [titulo, setTitulo] = useState('');
  const [corto, setCorto] = useState('');
  const [imagen, setImagen] = useState(null);   // { blob, url, ancho, alto }
  const [estado, setEstado] = useState('');
  const [error, setError] = useState('');

  const elegir = async archivo => {
    setError(''); setImagen(null);
    const esPdf = archivo.type === 'application/pdf' || /\.pdf$/i.test(archivo.name);
    if (!esPdf && !archivo.type.startsWith('image/')) { setError('Tiene que ser un PDF o una imagen (JPG, PNG…).'); return; }
    setEstado(esPdf ? 'Convirtiendo el PDF en imagen…' : 'Preparando la imagen…');
    try {
      const lienzo = esPdf ? await lienzoDesdePdf(archivo) : await lienzoDesdeImagen(archivo);
      const blob = await new Promise(r => lienzo.toBlob(r, 'image/jpeg', 0.85));
      setImagen({ blob, url: URL.createObjectURL(blob), ancho: lienzo.width, alto: lienzo.height });
      if (!titulo) setTitulo(archivo.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 120));
    } catch (e) {
      setError('No se pudo leer el archivo. Si es un PDF, prueba a sacar una captura del plano y subirla como imagen.');
    }
    setEstado('');
  };

  const guardar = async () => {
    if (!titulo.trim()) { setError('Pon un nombre al plano.'); return; }
    if (!imagen) { setError('Elige el PDF o la imagen del plano.'); return; }
    setError(''); setEstado('Subiendo el plano…');
    try {
      const fd = new FormData();
      fd.append('archivo', new File([imagen.blob], 'plano.jpg', { type: 'image/jpeg' }));
      fd.append('bucket', 'planos-fotos');
      fd.append('carpeta', 'planos');
      const r1 = await fetch('/api/documento', { method: 'POST', body: fd });
      const d1 = await r1.json().catch(() => ({}));
      if (!r1.ok || !d1.url) throw new Error(d1.error || 'No se pudo subir la imagen');
      const r2 = await fetch('/api/planos', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'crear_plano', titulo, corto, url: d1.url, ancho: imagen.ancho, alto: imagen.alto }),
      });
      const d2 = await r2.json().catch(() => ({}));
      if (!r2.ok) throw new Error(d2.error || 'No se pudo guardar el plano');
      onCreado(d2.plano);
    } catch (e) { setError(e.message); setEstado(''); }
  };

  return (
    <Ventana titulo="🗺️ Añadir un plano" onCerrar={onCerrar}>
      <label style={etiqueta}>Nombre del plano *</label>
      <input value={titulo} onChange={e => setTitulo(e.target.value)} placeholder="Edificio H · planta baja" style={campo} />
      <label style={etiqueta}>Texto corto de la pestaña</label>
      <input value={corto} onChange={e => setCorto(e.target.value)} placeholder="H · baja" maxLength={40} style={campo} />

      <label style={etiqueta}>PDF o imagen del plano *</label>
      <input type="file" accept="application/pdf,image/*" onChange={e => e.target.files?.[0] && elegir(e.target.files[0])}
        style={{ marginBottom: 12, fontSize: 13 }} />
      <div style={{ fontSize: 12, color: '#6b7280', marginTop: -6, marginBottom: 12 }}>
        De un PDF se usa la primera página. Un DWG hay que pasarlo antes a PDF.
      </div>

      {imagen && (
        <img src={imagen.url} alt="Vista previa" style={{ width: '100%', maxHeight: 260, objectFit: 'contain', border: '1px solid #e5e7eb', borderRadius: 8, marginBottom: 12 }} />
      )}
      {estado && <div style={{ fontSize: 13, color: '#1e3a8a', marginBottom: 10 }}>⏳ {estado}</div>}
      {error && <div style={{ fontSize: 13, color: '#b91c1c', marginBottom: 10 }}>{error}</div>}

      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={guardar} disabled={!!estado} style={{ ...boton, flex: 1, backgroundColor: '#1a3a6b', color: 'white', borderColor: '#1a3a6b', opacity: estado ? 0.6 : 1 }}>💾 Guardar plano</button>
        <button onClick={onCerrar} style={boton}>Cancelar</button>
      </div>
    </Ventana>
  );
}

export function Ventana({ titulo, onCerrar, children, ancho = 460 }) {
  return (
    <div onClick={onCerrar} style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15,23,42,0.55)', zIndex: 100,
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12 }}>
      <div onClick={e => e.stopPropagation()} style={{ backgroundColor: 'white', borderRadius: 14, width: '100%', maxWidth: ancho,
        maxHeight: '94vh', overflow: 'auto', padding: 18, boxShadow: '0 20px 50px rgba(0,0,0,0.3)' }}>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ flex: 1, fontSize: 16, fontWeight: 800, color: '#1a3a6b' }}>{titulo}</div>
          <button onClick={onCerrar} aria-label="Cerrar" style={{ border: 'none', background: 'none', fontSize: 20, color: '#9ca3af', cursor: 'pointer' }}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const etiqueta = { display: 'block', fontSize: 12, fontWeight: 700, color: '#374151', marginBottom: 4 };
export const campo = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1.5px solid #d1d5db', fontSize: 14, marginBottom: 12, fontFamily: 'inherit' };
export const boton = { padding: '8px 14px', borderRadius: 10, border: '1.5px solid #d1d5db', backgroundColor: 'white', color: '#374151', fontSize: 13.5, fontWeight: 700, cursor: 'pointer' };

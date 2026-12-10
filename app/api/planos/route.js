import { createClient } from '@supabase/supabase-js';
import { verificarSesion, puedePlanos, COOKIE } from '@/lib/sesion';
import { claveServidor } from '@/lib/claveServidor';
import { planoPorId, TIPOS_PUNTO } from '@/lib/planos';
import PB from '@/lib/planos/PB';
import A1 from '@/lib/planos/A1';
import A2 from '@/lib/planos/A2';
import C1 from '@/lib/planos/C1';
import DEG from '@/lib/planos/DEG';
import F0 from '@/lib/planos/F0';
import F1 from '@/lib/planos/F1';

/**
 * PLANOS DEL CENTRO — solo equipo directivo
 *
 * GET ?svg=<plano>  → el dibujo del plano · todo el profesorado
 * GET               → puntos, planos subidos y tipos nuevos · solo equipo directivo
 * POST { accion }   → crear · editar · mover · borrar (puntos)
 *                     marcas_foto (marcas sobre una foto, p. ej. cada magnetotérmico)
 *                     crear_plano · borrar_plano · crear_tipo · borrar_tipo
 *                     (sugerencia #263 de José María)
 *
 * Dónde se corta la luz o el agua del centro no es información para
 * cualquiera: los puntos y todo lo que se escribe exigen sesión de
 * dirección, secretaría o jefatura. El dibujo solo, cualquier profesor.
 */

export const dynamic = 'force-dynamic';

const DIBUJOS = { PB, A1, A2, C1, DEG, F0, F1 };

function supa() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    claveServidor(),
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

async function sesionDe(request) {
  const secreto = process.env.SESSION_SECRET;
  if (!secreto) return null;
  const cookies = request.headers.get('cookie') || '';
  const m = cookies.match(new RegExp(`${COOKIE}=([^;]+)`));
  if (!m) return null;
  return verificarSesion(m[1], secreto);
}

async function directivo(request) {
  const sesion = await sesionDe(request);
  if (!sesion) return { error: Response.json({ error: 'sin_sesion' }, { status: 401 }) };
  // Equipo directivo y responsable de PRL (sugerencia #271)
  if (!puedePlanos(sesion)) return { error: Response.json({ error: 'sin_permisos' }, { status: 403 }) };
  return { sesion };
}

const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const coord = v => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, Math.round(n * 10000) / 10000)) : null;
};
const fecha = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

// Marcas sobre una foto (cada magnetotérmico de un cuadro…), como mucho 60.
function marcasValidas(lista) {
  if (!Array.isArray(lista)) return [];
  return lista.slice(0, 60)
    .map(m => ({ x: coord(m?.x), y: coord(m?.y), texto: texto(m?.texto, 200) }))
    .filter(m => m.x !== null && m.y !== null && m.texto);
}

// Solo fotos del almacén de planos, como mucho 6, con sus marcas.
function fotosValidas(lista) {
  if (!Array.isArray(lista)) return [];
  return lista
    .filter(f => f && typeof f.url === 'string' && f.url.includes('/planos-fotos/'))
    .slice(0, 6)
    .map(f => {
      const marcas = marcasValidas(f.marcas);
      return { url: f.url.slice(0, 500), nombre: texto(f.nombre, 120) || 'Foto', ...(marcas.length ? { marcas } : {}) };
    });
}

const rutaEnAlmacen = url => {
  const r = String(url || '').split('/planos-fotos/')[1];
  return r ? decodeURIComponent(r.split('?')[0]) : null;
};
const esUuid = v => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
const noExisteTabla = (e, tabla) => new RegExp(tabla).test(e?.message || '') && /(does not exist|no existe|not find)/i.test(e?.message || '');

async function tipoValido(db, id) {
  if (TIPOS_PUNTO.some(t => t.id === id)) return true;
  if (typeof id !== 'string' || !id.startsWith('x_')) return false;
  const { data } = await db.from('plano_tipos').select('id').eq('id', id);
  return !!data?.length;
}
async function planoValido(db, id) {
  if (planoPorId(id)) return true;
  if (!esUuid(id)) return false;
  const { data } = await db.from('planos_subidos').select('id').eq('id', id);
  return !!data?.length;
}

export async function GET(request) {
  const url = new URL(request.url);
  const svg = url.searchParams.get('svg');

  // El DIBUJO de la planta lo ve todo el profesorado (para encontrar el
  // aula de una guardia, decisión de Luis Javier del 03/12/2026). Los
  // PUNTOS marcados (cuadros, llaves…) siguen siendo solo de dirección.
  if (svg) {
    if (!(await sesionDe(request))) return Response.json({ error: 'sin_sesion' }, { status: 401 });
    const dibujo = DIBUJOS[svg];
    if (!dibujo) {
      // Plano subido desde la app: la imagen está en el almacén privado.
      if (!esUuid(svg)) return Response.json({ error: 'Plano no encontrado' }, { status: 404 });
      const db = supa();
      const { data: filas } = await db.from('planos_subidos').select('url').eq('id', svg);
      const ruta = rutaEnAlmacen(filas?.[0]?.url);
      if (!ruta) return Response.json({ error: 'Plano no encontrado' }, { status: 404 });
      const { data: archivo, error: e } = await db.storage.from('planos-fotos').download(ruta);
      if (e || !archivo) return Response.json({ error: 'No se pudo abrir el plano' }, { status: 500 });
      return new Response(await archivo.arrayBuffer(), {
        headers: { 'Content-Type': archivo.type || 'image/jpeg', 'Cache-Control': 'private, max-age=3600' },
      });
    }
    return new Response(dibujo, {
      headers: {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        // Privado: que no lo guarde ningún intermediario; el navegador sí, un rato.
        'Cache-Control': 'private, max-age=3600',
      },
    });
  }

  const { error } = await directivo(request);
  if (error) return error;

  const { data, error: e } = await supa()
    .from('plano_puntos')
    .select('id, plano, tipo, nombre, controla, observaciones, x, y, fotos, revisado, actualizado_en')
    .order('nombre');
  if (e) {
    if (noExisteTabla(e, 'plano_puntos')) return Response.json({ puntos: [], falta_tabla: true });
    return Response.json({ error: e.message }, { status: 500 });
  }
  // Planos subidos y tipos nuevos (si aún no existen las tablas, avisa).
  const db = supa();
  const [rp, rt] = await Promise.all([
    db.from('planos_subidos').select('id, titulo, corto, ancho, alto, creado_en').order('creado_en'),
    db.from('plano_tipos').select('id, label, emoji, color').order('creado_en'),
  ]);
  const falta_ampliacion = noExisteTabla(rp.error, 'planos_subidos') || noExisteTabla(rt.error, 'plano_tipos');
  return Response.json({
    puntos: data || [],
    planos: rp.data || [],
    tipos: rt.data || [],
    falta_ampliacion,
  });
}

export async function POST(request) {
  const { sesion, error } = await directivo(request);
  if (error) return error;

  let b;
  try { b = await request.json(); } catch { return Response.json({ error: 'Datos no válidos' }, { status: 400 }); }
  const db = supa();
  const ahora = new Date().toISOString();

  if (b.accion === 'crear' || b.accion === 'editar') {
    const fila = {
      tipo: (await tipoValido(db, b.tipo)) ? b.tipo : 'otro',
      nombre: texto(b.nombre, 120),
      controla: texto(b.controla, 500) || null,
      observaciones: texto(b.observaciones, 1000) || null,
      fotos: fotosValidas(b.fotos),
      revisado: fecha(b.revisado),
      actualizado_por: sesion.id,
      actualizado_en: ahora,
    };
    if (!fila.nombre) return Response.json({ error: 'Pon un nombre al punto (p. ej. «Cuadro B-2»)' }, { status: 400 });

    if (b.accion === 'crear') {
      if (!(await planoValido(db, b.plano))) return Response.json({ error: 'Plano no válido' }, { status: 400 });
      const x = coord(b.x), y = coord(b.y);
      if (x === null || y === null) return Response.json({ error: 'Falta la posición en el plano' }, { status: 400 });
      const { data, error: e } = await db.from('plano_puntos')
        .insert({ ...fila, plano: b.plano, x, y, creado_por: sesion.id })
        .select('id, plano, tipo, nombre, controla, observaciones, x, y, fotos, revisado, actualizado_en');
      if (e) return Response.json({ error: e.message }, { status: 500 });
      return Response.json({ punto: data[0] });
    }

    const { data, error: e } = await db.from('plano_puntos').update(fila).eq('id', b.id)
      .select('id, plano, tipo, nombre, controla, observaciones, x, y, fotos, revisado, actualizado_en');
    if (e) return Response.json({ error: e.message }, { status: 500 });
    if (!data?.length) return Response.json({ error: 'Ese punto ya no existe' }, { status: 404 });
    return Response.json({ punto: data[0] });
  }

  if (b.accion === 'mover') {
    const x = coord(b.x), y = coord(b.y);
    if (x === null || y === null) return Response.json({ error: 'Posición no válida' }, { status: 400 });
    const { data, error: e } = await db.from('plano_puntos')
      .update({ x, y, actualizado_por: sesion.id, actualizado_en: ahora }).eq('id', b.id)
      .select('id, plano, tipo, nombre, controla, observaciones, x, y, fotos, revisado, actualizado_en');
    if (e) return Response.json({ error: e.message }, { status: 500 });
    if (!data?.length) return Response.json({ error: 'Ese punto ya no existe' }, { status: 404 });
    return Response.json({ punto: data[0] });
  }

  if (b.accion === 'borrar') {
    // Primero se leen sus fotos para borrarlas también del almacén.
    const { data: filas } = await db.from('plano_puntos').select('fotos').eq('id', b.id);
    const { error: e } = await db.from('plano_puntos').delete().eq('id', b.id);
    if (e) return Response.json({ error: e.message }, { status: 500 });
    const rutas = (filas?.[0]?.fotos || [])
      .map(f => (f.url || '').split('/planos-fotos/')[1])
      .filter(Boolean).map(r => decodeURIComponent(r.split('?')[0]));
    if (rutas.length) await db.storage.from('planos-fotos').remove(rutas);
    return Response.json({ ok: true });
  }

  // ─── Marcas sobre una foto (p. ej. a qué alimenta cada magnetotérmico) ───
  if (b.accion === 'marcas_foto') {
    const { data: filas, error: e0 } = await db.from('plano_puntos').select('fotos').eq('id', b.id);
    if (e0) return Response.json({ error: e0.message }, { status: 500 });
    if (!filas?.length) return Response.json({ error: 'Ese punto ya no existe' }, { status: 404 });
    const fotos = filas[0].fotos || [];
    const i = fotos.findIndex(f => f.url === b.url);
    if (i < 0) return Response.json({ error: 'Esa foto ya no está en el punto' }, { status: 404 });
    const marcas = marcasValidas(b.marcas);
    fotos[i] = { ...fotos[i], marcas };
    if (!marcas.length) delete fotos[i].marcas;
    const { data, error: e } = await db.from('plano_puntos')
      .update({ fotos, actualizado_por: sesion.id, actualizado_en: ahora }).eq('id', b.id)
      .select('id, plano, tipo, nombre, controla, observaciones, x, y, fotos, revisado, actualizado_en');
    if (e) return Response.json({ error: e.message }, { status: 500 });
    return Response.json({ punto: data[0] });
  }

  // ─── Planos nuevos subidos desde la app ───
  if (b.accion === 'crear_plano') {
    const titulo = texto(b.titulo, 120), corto = texto(b.corto, 40) || titulo.slice(0, 40);
    const ancho = Math.round(Number(b.ancho)), alto = Math.round(Number(b.alto));
    if (!titulo) return Response.json({ error: 'Pon un nombre al plano (p. ej. «Edificio H · planta baja»)' }, { status: 400 });
    if (!rutaEnAlmacen(b.url)) return Response.json({ error: 'Falta la imagen del plano' }, { status: 400 });
    if (!(ancho > 0 && alto > 0)) return Response.json({ error: 'Tamaño de imagen no válido' }, { status: 400 });
    const { data, error: e } = await db.from('planos_subidos')
      .insert({ titulo, corto, url: b.url.slice(0, 500), ancho, alto, creado_por: sesion.id })
      .select('id, titulo, corto, ancho, alto, creado_en');
    if (e) return Response.json({ error: e.message }, { status: 500 });
    return Response.json({ plano: data[0] });
  }

  if (b.accion === 'borrar_plano') {
    if (!esUuid(b.id)) return Response.json({ error: 'Los planos del centro no se pueden borrar' }, { status: 400 });
    // Nunca se pierden puntos sin querer: primero hay que quitarlos.
    const { count } = await db.from('plano_puntos').select('id', { count: 'exact', head: true }).eq('plano', b.id);
    if (count) return Response.json({ error: `Este plano tiene ${count} punto${count > 1 ? 's' : ''}: bórralos antes de quitar el plano` }, { status: 409 });
    const { data: filas } = await db.from('planos_subidos').select('url').eq('id', b.id);
    const { error: e } = await db.from('planos_subidos').delete().eq('id', b.id);
    if (e) return Response.json({ error: e.message }, { status: 500 });
    const ruta = rutaEnAlmacen(filas?.[0]?.url);
    if (ruta) await db.storage.from('planos-fotos').remove([ruta]);
    return Response.json({ ok: true });
  }

  // ─── Tipos de componente nuevos ───
  if (b.accion === 'crear_tipo') {
    const label = texto(b.label, 60);
    const emoji = texto(b.emoji, 16) || '📍';
    const color = /^#[0-9a-fA-F]{6}$/.test(b.color || '') ? b.color : '#6b7280';
    if (!label) return Response.json({ error: 'Pon un nombre al tipo (p. ej. «Detector de humo»)' }, { status: 400 });
    const base = 'x_' + label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
    if (TIPOS_PUNTO.some(t => t.label.toLowerCase() === label.toLowerCase())) {
      return Response.json({ error: 'Ese tipo ya existe' }, { status: 409 });
    }
    const { data, error: e } = await db.from('plano_tipos')
      .insert({ id: base, label, emoji, color, creado_por: sesion.id })
      .select('id, label, emoji, color');
    if (e) {
      if (/duplicate|unique/i.test(e.message)) return Response.json({ error: 'Ese tipo ya existe' }, { status: 409 });
      return Response.json({ error: e.message }, { status: 500 });
    }
    return Response.json({ tipo: data[0] });
  }

  if (b.accion === 'borrar_tipo') {
    if (typeof b.id !== 'string' || !b.id.startsWith('x_')) {
      return Response.json({ error: 'Los tipos de serie no se pueden borrar' }, { status: 400 });
    }
    const { count } = await db.from('plano_puntos').select('id', { count: 'exact', head: true }).eq('tipo', b.id);
    if (count) return Response.json({ error: `Hay ${count} punto${count > 1 ? 's' : ''} de este tipo: cámbialos o bórralos antes` }, { status: 409 });
    const { error: e } = await db.from('plano_tipos').delete().eq('id', b.id);
    if (e) return Response.json({ error: e.message }, { status: 500 });
    return Response.json({ ok: true });
  }

  return Response.json({ error: 'Acción no reconocida' }, { status: 400 });
}

import { createClient } from '@supabase/supabase-js';
import { verificarSesion, esDirectivo, COOKIE } from '@/lib/sesion';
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
 * GET ?svg=<plano>  → el dibujo del plano (image/svg+xml) · todo el profesorado
 * GET               → todos los puntos marcados · solo equipo directivo
 * POST { accion }   → crear · editar · mover · borrar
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
  if (!esDirectivo(sesion)) return { error: Response.json({ error: 'sin_permisos' }, { status: 403 }) };
  return { sesion };
}

const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const coord = v => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, Math.round(n * 10000) / 10000)) : null;
};
const fecha = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

// Solo fotos del almacén de planos, como mucho 6.
function fotosValidas(lista) {
  if (!Array.isArray(lista)) return [];
  return lista
    .filter(f => f && typeof f.url === 'string' && f.url.includes('/planos-fotos/'))
    .slice(0, 6)
    .map(f => ({ url: f.url.slice(0, 500), nombre: texto(f.nombre, 120) || 'Foto' }));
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
    if (!dibujo) return Response.json({ error: 'Plano no encontrado' }, { status: 404 });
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
    if (/plano_puntos/.test(e.message || '') && /(does not exist|no existe|not find)/i.test(e.message || '')) {
      return Response.json({ puntos: [], falta_tabla: true });
    }
    return Response.json({ error: e.message }, { status: 500 });
  }
  return Response.json({ puntos: data || [] });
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
      tipo: TIPOS_PUNTO.some(t => t.id === b.tipo) ? b.tipo : 'otro',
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
      if (!planoPorId(b.plano)) return Response.json({ error: 'Plano no válido' }, { status: 400 });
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

  return Response.json({ error: 'Acción no reconocida' }, { status: 400 });
}

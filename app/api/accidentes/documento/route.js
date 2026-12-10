import { createClient } from '@supabase/supabase-js';
import { verificarSesion, esDirectivo, esResponsablePRL, COOKIE } from '@/lib/sesion';
import { claveServidor } from '@/lib/claveServidor';
import { ACCIDENTES_ABIERTO } from '@/lib/accidentes';

export const dynamic = 'force-dynamic';

/**
 * DOCUMENTOS DE ACCIDENTES PARA LOS TUTORES DE DUAL
 *
 *   ?d=volante    → volante de asistencia a Solimat del alumnado en dual,
 *                   firmado y sellado, para imprimirlo y dejarlo en la empresa
 *   ?d=protocolo  → protocolo Solimat–JCCM de alumnado en prácticas formativas
 *
 * NUNCA en el repositorio (es público) ni en /public: el volante lleva la
 * firma y el sello del centro y el protocolo es confidencial de Solimat.
 * Están en el almacén PRIVADO «accidentes-docs» de Supabase y se sirven
 * solo con sesión (y, en pruebas, solo a PRL y equipo directivo).
 */

const BUCKET = 'accidentes-docs';
const DOCUMENTOS = {
  volante: {
    archivo: 'volante-asistencia-solimat-dual.pdf',
    nombre: 'Volante asistencia Solimat - alumnado dual - IES Gregorio Prieto.pdf',
  },
  protocolo: {
    archivo: 'protocolo-solimat-alumnado-practicas-2026-2027.pdf',
    nombre: 'Protocolo Solimat-JCCM alumnado en practicas formativas 2026-2027.pdf',
  },
};

async function sesionDe(request) {
  const secreto = process.env.SESSION_SECRET;
  if (!secreto) return null;
  const m = (request.headers.get('cookie') || '').match(new RegExp(`${COOKIE}=([^;]+)`));
  if (!m) return null;
  return verificarSesion(m[1], secreto);
}

export async function GET(request) {
  const sesion = await sesionDe(request);
  if (!sesion?.id) return Response.json({ error: 'sin_sesion' }, { status: 401 });
  if (!ACCIDENTES_ABIERTO && !(esDirectivo(sesion) || esResponsablePRL(sesion))) {
    return Response.json({ error: 'El módulo está en pruebas' }, { status: 403 });
  }
  const doc = DOCUMENTOS[new URL(request.url).searchParams.get('d')];
  if (!doc) return Response.json({ error: 'Documento desconocido' }, { status: 404 });

  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, claveServidor(),
                          { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.storage.from(BUCKET).download(doc.archivo);
  if (error || !data) {
    console.error('[accidentes/documento]', error?.message);
    return Response.json({ error: `Falta subir «${doc.archivo}» al almacén ${BUCKET} de Supabase` }, { status: 500 });
  }
  return new Response(await data.arrayBuffer(), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(doc.nombre)}`,
      'Cache-Control': 'private, no-store',
    },
  });
}

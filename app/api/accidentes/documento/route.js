import { readFile } from 'fs/promises';
import path from 'path';
import { verificarSesion, esDirectivo, esResponsablePRL, COOKIE } from '@/lib/sesion';
import { ACCIDENTES_ABIERTO } from '@/lib/accidentes';

export const dynamic = 'force-dynamic';

/**
 * DOCUMENTOS DE ACCIDENTES PARA LOS TUTORES DE DUAL
 *
 *   ?d=volante    → volante de asistencia a Solimat del alumnado en dual,
 *                   firmado y sellado, para imprimirlo y dejarlo en la empresa
 *   ?d=protocolo  → protocolo Solimat–JCCM de alumnado en prácticas formativas
 *
 * No están en /public: el volante lleva la firma y el sello del centro y el
 * protocolo es de uso interno de Solimat. Solo se sirven con sesión (y,
 * mientras el módulo esté en pruebas, solo a PRL y equipo directivo).
 * Los archivos están en privado/accidentes (ver outputFileTracingIncludes
 * en next.config.mjs).
 */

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

  try {
    const bytes = await readFile(path.join(process.cwd(), 'privado', 'accidentes', doc.archivo));
    return new Response(bytes, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(doc.nombre)}`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (e) {
    console.error('[accidentes/documento]', e?.message);
    return Response.json({ error: 'No se encuentra el documento' }, { status: 500 });
  }
}

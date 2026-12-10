import { NextResponse } from 'next/server';
import { verificarSesion, esDirectivo, puedePlanos, COOKIE } from '@/lib/sesion';
import { ACCIDENTES_ABIERTO } from '@/lib/accidentes';

/**
 * PORTERO DEL SERVIDOR
 *
 * Se ejecuta antes de servir cualquier página protegida. Comprueba la
 * cookie firmada, que el navegador no puede falsificar.
 *
 * Hasta ahora el control estaba solo en el navegador: bastaba con editar
 * sessionStorage para entrar en el panel del director. Esto lo impide.
 */

// Rutas que solo puede ver el equipo directivo
const SOLO_DIRECTIVOS = [
  '/gestion',
  '/jefe-estudios',
];

// Rutas que ve el equipo directivo y la responsable de PRL
// Accidentes: mientras esté en pruebas (lib/accidentes.js) solo entran
// el equipo directivo y la responsable de PRL. Abierto, lo ve el claustro.
const DIRECTIVOS_Y_PRL = ACCIDENTES_ABIERTO ? [] : ['/accidentes'];

export async function middleware(request) {
  const { pathname } = request.nextUrl;

  const coincide = r => pathname === r || pathname.startsWith(r + '/');
  const esPrl = DIRECTIVOS_Y_PRL.some(coincide);
  const protegida = esPrl || SOLO_DIRECTIVOS.some(coincide);
  if (!protegida) return NextResponse.next();

  const secreto = process.env.SESSION_SECRET;

  // Sin secreto configurado NO se puede comprobar la sesión, así que no
  // se deja pasar a nadie. Antes se dejaba pasar para no dejar al centro
  // fuera por un despiste, pero eso abría el panel de dirección a
  // cualquiera en cuanto faltase la variable (despliegue nuevo, preview,
  // variable mal copiada...). Es preferible un portal caído y visible
  // que un portal abierto y silencioso.
  if (!secreto) {
    console.error('SESSION_SECRET no configurado — acceso a gestión bloqueado');
    const destino = new URL('/login', request.url);
    destino.searchParams.set('motivo', 'config');
    return NextResponse.redirect(destino);
  }

  const token = request.cookies.get(COOKIE)?.value;
  const sesion = await verificarSesion(token, secreto);

  // Planos: también la responsable de PRL (sugerencia #271)
  const esPlanos = pathname === '/gestion/planos' || pathname.startsWith('/gestion/planos/');
  const permitido = (esPlanos || esPrl) ? puedePlanos(sesion) : esDirectivo(sesion);

  if (!permitido) {
    const destino = new URL('/login', request.url);
    destino.searchParams.set('motivo', 'permisos');
    return NextResponse.redirect(destino);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/gestion/:path*',
    '/director/:path*',
    '/jefe-estudios/:path*',
    '/accidentes/:path*',
  ],
};

import { Resend } from 'resend';
import { createClient } from '@supabase/supabase-js';
import { verificarSesion, esDirectivo, COOKIE } from '@/lib/sesion';
import { claveServidor } from '@/lib/claveServidor';

/**
 * ENVÍO DE CORREOS DEL PORTAL
 *
 * Antes esta dirección era un buzón abierto: cualquiera desde fuera podía
 * pedirle al servidor que mandase un correo, a quien quisiera, con la
 * dirección del centro como remitente. El caso más peligroso era el correo
 * de "restablecer contraseña", porque el enlace del botón lo ponía quien
 * llamaba: se podía suplantar al instituto para robar contraseñas.
 *
 * Ahora cada tipo de correo tiene su propia puerta:
 *
 *   GESTION  → solo con sesión de director, secretario o jefe de estudios
 *   INTERNO  → solo desde el propio servidor, con una clave que el
 *              navegador nunca ve
 *   REGISTRO → sin sesión (quien se registra aún no la tiene), pero el
 *              servidor comprueba en la base de datos que ese correo
 *              acaba de registrarse de verdad, y usa el nombre de la BD
 *
 * Se ha eliminado el GET de pruebas, que enviaba correos a cualquier
 * dirección sin ninguna comprobación.
 */

const FROM = 'secretario@iesgregorioprieto.com';
const REPLY_TO = 'llcc12@educastillalamancha.es';
const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || 'https://app.iesgregorioprieto.com';

// Resend se crea dentro de la petición, nunca a nivel de módulo.
// Si falta la clave se avisa aquí y con nombre y apellidos: sin esta
// comprobación, el fallo aparecía más tarde y con un mensaje de la
// librería que no mencionaba la variable. El síntoma era "los correos
// no llegan" sin ninguna pista de por qué.
function getResend() {
  const clave = process.env.RESEND_API_KEY;
  if (!clave) {
    console.error('RESEND_API_KEY no configurada — no se envía ningún correo. Revisa las variables de entorno en Vercel.');
    throw new Error('resend_sin_configurar');
  }
  return new Resend(clave);
}

// ── Clasificación de los tipos de correo ────────────────────────────
const GESTION = ['activacion_cuenta', 'dld_aprobada', 'dld_rechazada', 'guardia_asignada'];
const INTERNO = ['recuperar_password', 'justificacion_pendiente', 'nueva_solicitud_secretario', 'sugerencias_del_dia', 'formacion_solicitada', 'formacion_jefe_pendiente', 'formacion_resuelta_jefe', 'formacion_denegada_profesor', 'formacion_auto_escalada', 'actividad_sin_pga', 'fc_jefe', 'fc_director', 'fc_resuelta', 'fc_cambio', 'fc_anulada', 'cs_jefe', 'cs_director', 'cs_resuelta', 'cs_cambio', 'cs_anulada', 'cs_secretaria'];
const REGISTRO = ['registro_pendiente'];

// ── Utilidades ──────────────────────────────────────────────────────

/**
 * Aviso de coincidencia con eventos del calendario (incidencia #237).
 * Recibe los textos ya preparados («Evaluación 1ª ESO — 12/12/2026 · 16:00»).
 */
function bloqueCoincidencias(lista) {
  if (!Array.isArray(lista) || lista.length === 0) return '';
  return `<div style="background:#fff7ed;border-left:4px solid #ea580c;border-radius:8px;padding:14px;margin:16px 0">
    <div style="font-weight:bold;color:#9a3412;margin-bottom:6px">⚠️ Coincide con ${lista.length === 1 ? 'un evento' : lista.length + ' eventos'} del calendario</div>
    <div style="line-height:1.6">${lista.slice(0, 10).map(t => e(t)).join('<br>')}</div>
  </div>`;
}

/** Escapa el texto para que nadie pueda colar HTML dentro del correo */
function e(valor) {
  if (valor === null || valor === undefined) return '';
  return String(valor)
    .slice(0, 300)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function emailValido(v) {
  return typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) && v.length < 200;
}

function noAutorizado(motivo) {
  console.warn('enviar-email rechazado:', motivo);
  return Response.json({ error: 'No autorizado' }, { status: 401 });
}

// ────────────────────────────────────────────────────────────────────

export async function POST(request) {
  try {
    const secreto = process.env.SESSION_SECRET;

    // Sin clave configurada no se puede comprobar nada: mejor no enviar
    // que dejar la puerta abierta.
    if (!secreto) {
      console.error('Falta SESSION_SECRET: no se envía ningún correo');
      return Response.json({ error: 'Portal mal configurado' }, { status: 503 });
    }

    // Si la petición viene de otra web, se rechaza.
    // Las llamadas del propio servidor no traen esta cabecera.
    const origen = request.headers.get('origin');
    if (origen) {
      try {
        const propio = request.headers.get('host') || new URL(request.url).host;
        if (new URL(origen).host !== propio) {
          return noAutorizado('origen externo: ' + origen);
        }
      } catch (_) {
        return noAutorizado('origen ilegible');
      }
    }

    const { tipo, datos } = await request.json();
    if (!tipo || !datos || typeof datos !== 'object') {
      return Response.json({ error: 'Petición incompleta' }, { status: 400 });
    }

    let destinatario = datos.email;

    // ── PUERTA 1: correos de gestión (requieren sesión de directivo) ──
    if (GESTION.includes(tipo)) {
      const cookies = request.headers.get('cookie') || '';
      const m = cookies.match(new RegExp(`${COOKIE}=([^;]+)`));
      const sesion = m ? await verificarSesion(m[1], secreto) : null;
      if (!esDirectivo(sesion)) return noAutorizado('sin sesión de directivo para ' + tipo);
    }

    // ── PUERTA 2: correos internos (solo desde el propio servidor) ────
    else if (INTERNO.includes(tipo)) {
      if (request.headers.get('x-clave-interna') !== secreto) {
        return noAutorizado('sin clave interna para ' + tipo);
      }
      // El enlace de recuperación solo puede apuntar al propio portal
      if (tipo === 'recuperar_password') {
        if (typeof datos.enlace !== 'string' || !datos.enlace.startsWith(BASE_URL)) {
          return noAutorizado('enlace de recuperación fuera del portal');
        }
      }
    }

    // ── PUERTA 3: registro (sin sesión, pero comprobado en la BD) ─────
    else if (REGISTRO.includes(tipo)) {
      if (!emailValido(datos.email)) {
        return Response.json({ error: 'Correo no válido' }, { status: 400 });
      }
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        claveServidor()
      );
      const { data: filas } = await supabase
        .from('profesores')
        .select('nombre, email, estado, solicitud_acceso')
        .ilike('email', datos.email.trim().toLowerCase());

      const prof = (filas || [])[0];
      if (!prof || prof.estado !== 'pendiente' || !prof.solicitud_acceso) {
        return noAutorizado('registro_pendiente sin solicitud real');
      }
      // El nombre y el destinatario salen de la base de datos, no del navegador
      destinatario = prof.email;
      datos.nombre = prof.nombre;
    }

    else {
      return Response.json({ error: 'Tipo de email desconocido' }, { status: 400 });
    }

    if (!emailValido(destinatario)) {
      return Response.json({ error: 'Correo no válido' }, { status: 400 });
    }

    // ── Construcción del mensaje ─────────────────────────────────────
    let subject, html;

    if (tipo === 'activacion_cuenta') {
      const enlaceActivar = `${BASE_URL}/activar?t=${encodeURIComponent(datos.token || '')}`;
      subject = '✅ Tu acceso al Portal del IES Gregorio Prieto ha sido activado';
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#1e3a5f;padding:20px;text-align:center">
            <h1 style="color:white;margin:0">IES Gregorio Prieto</h1>
            <p style="color:#adc8e8;margin:5px 0">Portal de Gestión</p>
          </div>
          <div style="padding:30px;background:#f9f9f9">
            <h2 style="color:#1e3a5f">Hola${datos.nombre ? ', ' + e(datos.nombre) + ' ' + e(datos.apellidos || '') : ''}</h2>
            <p>Tu solicitud de acceso al portal ha sido <strong style="color:green">aprobada</strong>.</p>
            <p>Para terminar, activa tu cuenta desde este enlace:</p>
            <div style="text-align:center;margin:26px 0">
              <a href="${enlaceActivar}"
                 style="background:#1e6b2e;color:white;padding:14px 34px;border-radius:6px;text-decoration:none;font-size:16px;font-weight:bold;display:inline-block">
                Activar mi cuenta
              </a>
            </div>
            <p style="color:#666;font-size:13px;line-height:1.6">
              Si el botón no funciona, copia esta dirección en tu navegador:<br>
              <span style="color:#1e3a5f;word-break:break-all">${enlaceActivar}</span>
            </p>
            <p style="color:#555;font-size:14px">
              Después podrás entrar con <strong>${e(datos.email)}</strong> y la contraseña que creaste.
              Solo hay que activarla una vez.
            </p>
            ${datos.rol_gestion ? `<p>Permisos asignados: <strong>${e(datos.rol_gestion)}</strong></p>` : ''}
            <p style="color:#666;font-size:13px">Si tienes algún problema para acceder, contacta con la secretaría del centro.</p>
          </div>
          <div style="background:#e8eef4;padding:15px;text-align:center;font-size:12px;color:#666">
            IES Gregorio Prieto · Valdepeñas · Ciudad Real
          </div>
        </div>`;

    } else if (tipo === 'actividad_sin_pga') {
      subject = datos.enPga
        ? `🏒 Nueva actividad complementaria — ${e(datos.titulo)}`
        : `⚠️ Actividad fuera de la PGA — ${e(datos.titulo)}`;
      if (datos.coincidencias?.length) subject += ' · ⚠️ coincide con el calendario';
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#1e3a5f;padding:20px;text-align:center">
            <h1 style="color:white;margin:0">IES Gregorio Prieto</h1>
            <p style="color:#adc8e8;margin:5px 0">Portal de Gestión</p>
          </div>
          <div style="padding:30px;background:#f9f9f9">
            ${datos.enPga ? `
              <h2 style="color:#1e6b2e">Nueva actividad complementaria</h2>
              <p>
                <strong>${e(datos.profesor)}</strong> ha propuesto una actividad
                <strong>aprobada en la Programación General Anual</strong>.
                Queda pendiente de revisión en el portal.
              </p>` : `
              <h2 style="color:#b45309">Actividad no aprobada en la PGA</h2>
              <p>
                <strong>${e(datos.profesor)}</strong> ha propuesto una actividad que
                <strong>no figura en la Programación General Anual</strong>, por lo que
                necesita autorización expresa de dirección.
              </p>`}
            <table style="width:100%;border-collapse:collapse;margin:20px 0">
              <tr style="background:#e8eef4">
                <td style="padding:10px;font-weight:bold;width:40%">Actividad</td>
                <td style="padding:10px">${e(datos.titulo)}</td>
              </tr>
              <tr>
                <td style="padding:10px;font-weight:bold">Fechas</td>
                <td style="padding:10px">${e(datos.fechas)}</td>
              </tr>
              <tr style="background:#e8eef4">
                <td style="padding:10px;font-weight:bold">Grupos</td>
                <td style="padding:10px">${e(datos.grupos)}</td>
              </tr>
              ${Array.isArray(datos.participantes) && datos.participantes.length ? `
              <tr>
                <td style="padding:10px;font-weight:bold;vertical-align:top">Profesorado participante (${datos.participantes.length})</td>
                <td style="padding:10px;line-height:1.6">${datos.participantes.slice(0, 80).map(n => e(n)).join('<br>')}</td>
              </tr>` : ''}
              <tr>
                <td style="padding:10px;font-weight:bold">Lugar</td>
                <td style="padding:10px">${e(datos.lugar)}</td>
              </tr>
              <tr style="background:#e8eef4">
                <td style="padding:10px;font-weight:bold">Relación con el currículo</td>
                <td style="padding:10px">${e(datos.curriculo)}</td>
              </tr>
            </table>
            ${bloqueCoincidencias(datos.coincidencias)}
            <div style="text-align:center;margin:30px 0">
              <a href="${BASE_URL}/gestion/actividades"
                 style="background:${datos.enPga ? '#1e6b2e' : '#b45309'};color:white;padding:12px 30px;border-radius:6px;text-decoration:none;font-size:16px">
                Revisar la propuesta
              </a>
            </div>
          </div>
          <div style="background:#e8eef4;padding:15px;text-align:center;font-size:12px;color:#666">
            IES Gregorio Prieto · Valdepeñas · Ciudad Real
          </div>
        </div>`;

    } else if (tipo === 'formacion_jefe_pendiente') {
      subject = `🎓 Permiso de formación pendiente de tu aprobación — ${e(datos.nombre)}`;
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#b45309;padding:20px;text-align:center">
            <h1 style="color:white;margin:0">APrieto</h1>
            <p style="color:#fde68a;margin:5px 0">IES Gregorio Prieto</p>
          </div>
          <div style="padding:28px;background:#f9f9f9">
            <h2 style="color:#b45309;margin:0 0 12px">Permiso de formación pendiente</h2>
            <p><strong>${e(datos.nombre)}</strong>, de tu departamento (<strong>${e(datos.departamento)}</strong>), ha solicitado un permiso de formación.</p>
            <table style="width:100%;border-collapse:collapse;margin:18px 0">
              <tr style="background:#fef3c7"><td style="padding:10px;font-weight:bold;width:40%">Fecha de inicio</td><td style="padding:10px">${e(datos.fecha)}</td></tr>
              ${datos.fecha_fin ? `<tr><td style="padding:10px;font-weight:bold">Fecha de fin</td><td style="padding:10px">${e(datos.fecha_fin)}</td></tr>` : ''}
              ${datos.dias ? `<tr style="background:#fef3c7"><td style="padding:10px;font-weight:bold">Duración</td><td style="padding:10px"><strong>${e(datos.dias)}</strong></td></tr>` : ''}
              <tr><td style="padding:10px;font-weight:bold">Curso</td><td style="padding:10px">${e(datos.curso)}</td></tr>
              <tr style="background:#fef3c7"><td style="padding:10px;font-weight:bold">Organiza</td><td style="padding:10px">${e(datos.entidad)}</td></tr>
              <tr><td style="padding:10px;font-weight:bold">Lugar</td><td style="padding:10px">${e(datos.lugar)}</td></tr>
            </table>
            <p style="font-size:14px;color:#78350f;font-weight:bold">Tienes 3 días laborables para aprobar o denegar esta solicitud. Si no contestas, pasará al director automáticamente.</p>
            <div style="text-align:center;margin:24px 0">
              <a href="${BASE_URL}/gestion/ausencias" style="background:#b45309;color:white;padding:14px 35px;border-radius:6px;text-decoration:none;font-size:16px;font-weight:bold">Resolver en el portal</a>
            </div>
          </div>
        </div>`;

    } else if (tipo === 'formacion_resuelta_jefe') {
      const aprobada = datos.decision_jefe === 'aprobada';
      subject = `🎓 Formación ${aprobada ? 'aprobada' : 'denegada'} por jefe de dpto. — ${e(datos.nombre)}`;
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:${aprobada ? '#166534' : '#991b1b'};padding:20px;text-align:center">
            <h1 style="color:white;margin:0">APrieto</h1>
            <p style="color:${aprobada ? '#bbf7d0' : '#fecaca'};margin:5px 0">IES Gregorio Prieto</p>
          </div>
          <div style="padding:28px;background:#f9f9f9">
            <h2 style="color:${aprobada ? '#166534' : '#991b1b'};margin:0 0 12px">${aprobada ? '✅ Aprobada' : '❌ Denegada'} por el jefe de departamento</h2>
            <p><strong>${e(datos.nombre_jefe)}</strong>, jefe de <strong>${e(datos.departamento)}</strong>, ha <strong>${aprobada ? 'aprobado' : 'denegado'}</strong> el permiso de formación de <strong>${e(datos.nombre)}</strong>.</p>
            <div style="background:${aprobada ? '#f0fdf4' : '#fef2f2'};border-left:4px solid ${aprobada ? '#16a34a' : '#dc2626'};border-radius:8px;padding:14px;margin:16px 0">
              <div style="font-weight:bold;margin-bottom:6px">Justificación:</div>
              <div>${e(datos.motivo_jefe)}</div>
            </div>
            <table style="width:100%;border-collapse:collapse;margin:16px 0">
              <tr style="background:#eef2f7"><td style="padding:10px;font-weight:bold;width:40%">Profesor</td><td style="padding:10px">${e(datos.nombre)}</td></tr>
              <tr><td style="padding:10px;font-weight:bold">Fecha</td><td style="padding:10px">${e(datos.fecha)}${datos.fecha_fin ? ' — ' + e(datos.fecha_fin) : ''}</td></tr>
              <tr style="background:#eef2f7"><td style="padding:10px;font-weight:bold">Curso</td><td style="padding:10px">${e(datos.curso)}</td></tr>
            </table>
            <div style="text-align:center;margin:24px 0">
              <a href="${BASE_URL}/gestion/ausencias" style="background:#1e3a5f;color:white;padding:14px 35px;border-radius:6px;text-decoration:none;font-size:16px;font-weight:bold">Ver en el portal</a>
            </div>
          </div>
        </div>`;

    } else if (tipo === 'formacion_denegada_profesor') {
      subject = `❌ Tu permiso de formación ha sido denegado`;
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#991b1b;padding:20px;text-align:center">
            <h1 style="color:white;margin:0">APrieto</h1>
            <p style="color:#fecaca;margin:5px 0">IES Gregorio Prieto</p>
          </div>
          <div style="padding:28px;background:#f9f9f9">
            <h2 style="color:#991b1b;margin:0 0 12px">Permiso de formación denegado</h2>
            <p>Tu jefe de departamento, <strong>${e(datos.jefe_nombre)}</strong>, ha denegado tu solicitud de permiso de formación para el curso <strong>${e(datos.curso)}</strong> del <strong>${e(datos.fecha)}</strong>${datos.fecha_fin ? ` al ${e(datos.fecha_fin)}` : ''}.</p>
            <div style="background:#fef2f2;border-left:4px solid #dc2626;border-radius:8px;padding:14px;margin:16px 0">
              <div style="font-weight:bold;margin-bottom:6px">Motivo:</div>
              <div>${e(datos.motivo)}</div>
            </div>
            <p style="font-size:13px;color:#666">Si no estás de acuerdo con esta decisión, habla directamente con la dirección del centro.</p>
          </div>
        </div>`;

    } else if (tipo === 'formacion_auto_escalada') {
      subject = `⏰ Formación sin respuesta del jefe de dpto. — ${e(datos.nombre)}`;
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#b45309;padding:20px;text-align:center">
            <h1 style="color:white;margin:0">APrieto</h1>
            <p style="color:#fde68a;margin:5px 0">IES Gregorio Prieto</p>
          </div>
          <div style="padding:28px;background:#f9f9f9">
            <h2 style="color:#b45309;margin:0 0 12px">Sin respuesta del jefe de departamento</h2>
            <p>Han pasado 3 días laborables y el jefe de <strong>${e(datos.departamento)}</strong> no ha resuelto el permiso de formación de <strong>${e(datos.nombre)}</strong>.</p>
            <table style="width:100%;border-collapse:collapse;margin:16px 0">
              <tr style="background:#fef3c7"><td style="padding:10px;font-weight:bold;width:40%">Fecha</td><td style="padding:10px">${e(datos.fecha)}${datos.fecha_fin ? ' — ' + e(datos.fecha_fin) : ''}</td></tr>
              <tr><td style="padding:10px;font-weight:bold">Curso</td><td style="padding:10px">${e(datos.curso)}</td></tr>
            </table>
            <p style="font-size:14px;color:#78350f;font-weight:bold">La solicitud queda ahora bajo tu decisión directa.</p>
            <div style="text-align:center;margin:24px 0">
              <a href="${BASE_URL}/gestion/ausencias" style="background:#b45309;color:white;padding:14px 35px;border-radius:6px;text-decoration:none;font-size:16px;font-weight:bold">Ver en el portal</a>
            </div>
          </div>
        </div>`;

    } else if (tipo === 'formacion_solicitada') {
      subject = `🎓 Permiso de formación solicitado — ${e(datos.nombre)}`;
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#1e3a5f;padding:20px;text-align:center">
            <h1 style="color:white;margin:0">IES Gregorio Prieto</h1>
            <p style="color:#adc8e8;margin:5px 0">Portal de Gestión</p>
          </div>
          <div style="padding:30px;background:#f9f9f9">
            <h2 style="color:#1e3a5f">Permiso de formación</h2>
            <p><strong>${e(datos.nombre)}</strong> ha comunicado un permiso de formación.</p>
            <table style="width:100%;border-collapse:collapse;margin:20px 0">
              <tr style="background:#e8eef4">
                <td style="padding:10px;font-weight:bold;width:40%">Fecha de inicio</td>
                <td style="padding:10px">${e(datos.fecha)}</td>
              </tr>
              ${datos.fecha_fin ? `<tr>
                <td style="padding:10px;font-weight:bold">Fecha de fin</td>
                <td style="padding:10px">${e(datos.fecha_fin)}</td>
              </tr>` : ''}
              ${datos.dias ? `<tr style="background:#e8eef4">
                <td style="padding:10px;font-weight:bold">Duración</td>
                <td style="padding:10px"><strong>${e(datos.dias)}</strong></td>
              </tr>` : ''}
              <tr>
                <td style="padding:10px;font-weight:bold">Curso</td>
                <td style="padding:10px">${e(datos.curso)}</td>
              </tr>
              <tr style="background:#e8eef4">
                <td style="padding:10px;font-weight:bold">Organiza</td>
                <td style="padding:10px">${e(datos.entidad)}</td>
              </tr>
              <tr>
                <td style="padding:10px;font-weight:bold">Lugar</td>
                <td style="padding:10px">${e(datos.lugar)}</td>
              </tr>
              <tr style="background:#e8eef4">
                <td style="padding:10px;font-weight:bold">Horario</td>
                <td style="padding:10px">${e(datos.horario)}</td>
              </tr>
              <tr>
                <td style="padding:10px;font-weight:bold">Horas del curso</td>
                <td style="padding:10px">${e(datos.horas)}</td>
              </tr>
            </table>
            <p style="font-size:13px;color:#666">
              Recuerda que el profesorado debe solicitarlo además por la vía oficial de Delphos.
            </p>
            <div style="text-align:center;margin:30px 0">
              <a href="${BASE_URL}/gestion/ausencias"
                 style="background:#1e3a5f;color:white;padding:12px 30px;border-radius:6px;text-decoration:none;font-size:16px">
                Ver en el portal
              </a>
            </div>
          </div>
          <div style="background:#e8eef4;padding:15px;text-align:center;font-size:12px;color:#666">
            IES Gregorio Prieto · Valdepeñas · Ciudad Real
          </div>
        </div>`;

    } else if (tipo === 'dld_aprobada') {
      subject = `✅ DLD aprobado — ${datos.fecha_solicitada}`;
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#1e3a5f;padding:20px;text-align:center">
            <h1 style="color:white;margin:0">IES Gregorio Prieto</h1>
            <p style="color:#adc8e8;margin:5px 0">Portal de Gestión</p>
          </div>
          <div style="padding:30px;background:#f9f9f9">
            <h2 style="color:#1e3a5f">Hola, ${e(datos.nombre)}</h2>
            <p>Tu solicitud de DLD ha sido <strong style="color:green">aprobada</strong>.</p>
            <table style="width:100%;border-collapse:collapse;margin:20px 0">
              <tr style="background:#e8eef4">
                <td style="padding:10px;font-weight:bold">Fecha</td>
                <td style="padding:10px">${e(datos.fecha_solicitada)}</td>
              </tr>
              <tr>
                <td style="padding:10px;font-weight:bold">Tipo</td>
                <td style="padding:10px">${e(datos.tipo_dld || 'DLD')}</td>
              </tr>
            </table>
            <div style="background:#fffbeb;border:1px solid #fcd34d;border-radius:8px;padding:14px 16px;color:#78350f;line-height:1.5">
              <strong>Importante:</strong> tu día libre ya figura en <strong>Mis ausencias</strong>.
              Entra y rellena o revisa las tareas para tus grupos: son las que verán
              los compañeros que te cubran en la guardia.
            </div>
            <div style="text-align:center;margin:30px 0">
              <a href="${BASE_URL}/ausencias"
                 style="background:#1e3a5f;color:white;padding:12px 30px;border-radius:6px;text-decoration:none;font-size:16px">
                Ir a mis ausencias
              </a>
            </div>
          </div>
          <div style="background:#e8eef4;padding:15px;text-align:center;font-size:12px;color:#666">
            IES Gregorio Prieto · Valdepeñas · Ciudad Real
          </div>
        </div>`;

    } else if (tipo === 'dld_rechazada') {
      subject = `❌ DLD denegado — ${datos.fecha_solicitada}`;
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#1e3a5f;padding:20px;text-align:center">
            <h1 style="color:white;margin:0">IES Gregorio Prieto</h1>
            <p style="color:#adc8e8;margin:5px 0">Portal de Gestión</p>
          </div>
          <div style="padding:30px;background:#f9f9f9">
            <h2 style="color:#1e3a5f">Hola, ${e(datos.nombre)}</h2>
            <p>Tu solicitud de DLD ha sido <strong style="color:#c0392b">denegada</strong>.</p>
            <table style="width:100%;border-collapse:collapse;margin:20px 0">
              <tr style="background:#e8eef4">
                <td style="padding:10px;font-weight:bold">Fecha solicitada</td>
                <td style="padding:10px">${e(datos.fecha_solicitada)}</td>
              </tr>
              ${datos.motivo_rechazo ? `<tr>
                <td style="padding:10px;font-weight:bold">Motivo</td>
                <td style="padding:10px">${e(datos.motivo_rechazo)}</td>
              </tr>` : ''}
            </table>
            <p style="color:#666;font-size:13px">Si tienes dudas, contacta con la jefatura de estudios.</p>
            <div style="text-align:center;margin:30px 0">
              <a href="${BASE_URL}/dld"
                 style="background:#1e3a5f;color:white;padding:12px 30px;border-radius:6px;text-decoration:none;font-size:16px">
                Ver mis solicitudes
              </a>
            </div>
          </div>
          <div style="background:#e8eef4;padding:15px;text-align:center;font-size:12px;color:#666">
            IES Gregorio Prieto · Valdepeñas · Ciudad Real
          </div>
        </div>`;

    } else if (tipo === 'guardia_asignada') {
      subject = `📋 Guardia asignada — ${datos.fecha} ${datos.hora}`;
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#1e3a5f;padding:20px;text-align:center">
            <h1 style="color:white;margin:0">IES Gregorio Prieto</h1>
            <p style="color:#adc8e8;margin:5px 0">Portal de Gestión</p>
          </div>
          <div style="padding:30px;background:#f9f9f9">
            <h2 style="color:#1e3a5f">Hola, ${e(datos.nombre)}</h2>
            <p>Se te ha asignado una <strong>guardia de apoyo</strong>:</p>
            <table style="width:100%;border-collapse:collapse;margin:20px 0">
              <tr style="background:#e8eef4">
                <td style="padding:10px;font-weight:bold">Fecha</td>
                <td style="padding:10px">${e(datos.fecha)}</td>
              </tr>
              <tr>
                <td style="padding:10px;font-weight:bold">Hora</td>
                <td style="padding:10px">${e(datos.hora)}</td>
              </tr>
              ${datos.grupo ? `<tr style="background:#e8eef4">
                <td style="padding:10px;font-weight:bold">Grupo a cubrir</td>
                <td style="padding:10px">${e(datos.grupo)}</td>
              </tr>` : ''}
              ${datos.aula ? `<tr>
                <td style="padding:10px;font-weight:bold">Aula</td>
                <td style="padding:10px">${e(datos.aula)}</td>
              </tr>` : ''}
            </table>
            <div style="text-align:center;margin:30px 0">
              <a href="${BASE_URL}/guardias"
                 style="background:#1e3a5f;color:white;padding:12px 30px;border-radius:6px;text-decoration:none;font-size:16px">
                Ver mis guardias
              </a>
            </div>
          </div>
          <div style="background:#e8eef4;padding:15px;text-align:center;font-size:12px;color:#666">
            IES Gregorio Prieto · Valdepeñas · Ciudad Real
          </div>
        </div>`;

    } else if (tipo === 'justificacion_pendiente') {
      subject = `⚠️ Recuerda justificar tu ausencia — plazo próximo a vencer`;
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#1e3a5f;padding:20px;text-align:center">
            <h1 style="color:white;margin:0">IES Gregorio Prieto</h1>
            <p style="color:#adc8e8;margin:5px 0">Portal de Gestión</p>
          </div>
          <div style="padding:30px;background:#f9f9f9">
            <h2 style="color:#1e3a5f">Hola, ${e(datos.nombre)}</h2>
            <p>⚠️ Tienes una ausencia pendiente de justificar. El <strong>plazo vence en menos de 24 horas</strong>.</p>
            <table style="width:100%;border-collapse:collapse;margin:20px 0">
              <tr style="background:#fff3cd">
                <td style="padding:10px;font-weight:bold">Fecha ausencia</td>
                <td style="padding:10px">${e(datos.fecha_inicio)}</td>
              </tr>
              <tr>
                <td style="padding:10px;font-weight:bold">Motivo declarado</td>
                <td style="padding:10px">${e(datos.motivo || '—')}</td>
              </tr>
            </table>
            <p style="color:#856404;background:#fff3cd;padding:10px;border-radius:6px">
              Recuerda que dispones de 3 días hábiles para adjuntar el justificante.
            </p>
            <div style="text-align:center;margin:30px 0">
              <a href="${BASE_URL}/ausencias"
                 style="background:#e67e22;color:white;padding:12px 30px;border-radius:6px;text-decoration:none;font-size:16px">
                Justificar ahora
              </a>
            </div>
          </div>
          <div style="background:#e8eef4;padding:15px;text-align:center;font-size:12px;color:#666">
            IES Gregorio Prieto · Valdepeñas · Ciudad Real
          </div>
        </div>`;

    } else if (tipo === 'registro_pendiente') {
      subject = '📝 Registro recibido — APrieto';
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#1e3a5f;padding:20px;text-align:center">
            <h1 style="color:white;margin:0">APrieto</h1>
            <p style="color:#adc8e8;margin:5px 0">IES Gregorio Prieto</p>
          </div>
          <div style="padding:30px;background:#f9f9f9">
            <h2 style="color:#1e3a5f">Hola, ${e(datos.nombre)}</h2>
            <p>Tu registro en el portal se ha completado correctamente.</p>
            <p>Tu cuenta está <strong style="color:#d97706">pendiente de autorización</strong> por la secretaría del centro.</p>
            <p>Recibirás un correo de confirmación cuando tu acceso haya sido activado.</p>
            <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:14px;margin:20px 0">
              <p style="margin:0;color:#92400e;font-size:14px">⏳ No es necesario que hagas nada más. Te avisaremos por email cuando puedas acceder.</p>
            </div>
          </div>
          <div style="background:#e8eef4;padding:15px;text-align:center;font-size:12px;color:#666">
            IES Gregorio Prieto · Valdepeñas · Ciudad Real
          </div>
        </div>`;

    } else if (tipo === 'recuperar_password') {
      subject = '🔑 Restablecer contraseña — APrieto';
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#1e3a5f;padding:20px;text-align:center">
            <h1 style="color:white;margin:0">APrieto</h1>
            <p style="color:#adc8e8;margin:5px 0">IES Gregorio Prieto</p>
          </div>
          <div style="padding:30px;background:#f9f9f9">
            <h2 style="color:#1e3a5f">Hola, ${e(datos.nombre)}</h2>
            <p>Has solicitado restablecer tu contraseña del portal.</p>
            <p>Pulsa el botón para elegir una nueva contraseña:</p>
            <div style="text-align:center;margin:30px 0">
              <a href="${e(datos.enlace)}"
                 style="background:#1e3a5f;color:white;padding:14px 35px;border-radius:6px;text-decoration:none;font-size:16px;font-weight:bold">
                Restablecer contraseña
              </a>
            </div>
            <p style="color:#666;font-size:13px">Este enlace caduca en <strong>30 minutos</strong>. Si no has solicitado esto, ignora este correo.</p>
          </div>
          <div style="background:#e8eef4;padding:15px;text-align:center;font-size:12px;color:#666">
            IES Gregorio Prieto · Valdepeñas · Ciudad Real
          </div>
        </div>`;

    } else if (tipo === 'baja_medica') {
      subject = `\uD83C\uDFE5 Baja médica comunicada — ${datos.nombre}`;
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#1e3a5f;padding:20px;text-align:center">
            <h1 style="color:white;margin:0">APrieto</h1>
            <p style="color:#adc8e8;margin:5px 0">IES Gregorio Prieto</p>
          </div>
          <div style="padding:28px;background:#f9f9f9">
            <h2 style="color:#1e3a5f;margin:0 0 6px">Baja médica comunicada</h2>
            <p style="color:#666;font-size:13px;margin:0 0 18px">
              Un profesor ha registrado una licencia por enfermedad en el portal.
              Estos son los datos administrativos que ha aportado.
            </p>
            <table style="width:100%;border-collapse:collapse;margin:0 0 18px">
              <tr style="background:#eef2f7">
                <td style="padding:10px;font-weight:bold;width:42%">Profesor</td>
                <td style="padding:10px">${e(datos.nombre)}</td>
              </tr>
              ${datos.departamento ? `<tr>
                <td style="padding:10px;font-weight:bold">Departamento</td>
                <td style="padding:10px">${e(datos.departamento)}</td>
              </tr>` : ''}
              ${datos.contrato ? `<tr style="background:#eef2f7">
                <td style="padding:10px;font-weight:bold">Tipo de contrato</td>
                <td style="padding:10px">${e(datos.contrato)}</td>
              </tr>` : ''}
              <tr>
                <td style="padding:10px;font-weight:bold">Inicio de la baja</td>
                <td style="padding:10px">${e(datos.inicio_baja || datos.fecha_ausencia)}</td>
              </tr>
              <tr style="background:#eef2f7">
                <td style="padding:10px;font-weight:bold">Duración probable</td>
                <td style="padding:10px">${e(datos.duracion || 'No indicada')}</td>
              </tr>
              <tr>
                <td style="padding:10px;font-weight:bold">¿Recomienda sustitución?</td>
                <td style="padding:10px"><strong>${e(datos.sustitucion || 'No indicado')}</strong></td>
              </tr>
              ${datos.observaciones ? `<tr style="background:#eef2f7">
                <td style="padding:10px;font-weight:bold">Observaciones</td>
                <td style="padding:10px">${e(datos.observaciones)}</td>
              </tr>` : ''}
            </table>

            <div style="background:#fffbeb;border-left:4px solid #f59e0b;border-radius:8px;padding:13px 15px;font-size:13px;color:#78350f;line-height:1.6">
              El portal <strong>no envía nada a Inspección Médica</strong>. La comunicación
              a <em>inspeccionmedica.cr@jccm.es</em>, <em>bajasmedicas@jccm.es</em> y al correo
              oficial del centro la hacéis vosotros desde vuestro correo, con el parte oficial
              si procede.
            </div>

            <div style="text-align:center;margin:26px 0">
              <a href="${BASE_URL}/gestion/ausencias"
                 style="background:#1e3a5f;color:white;padding:14px 35px;border-radius:6px;text-decoration:none;font-size:16px;font-weight:bold">
                Ver en el portal
              </a>
            </div>
          </div>
          <div style="background:#eef2f7;padding:15px;text-align:center;font-size:12px;color:#666">
            IES Gregorio Prieto · Valdepeñas · Ciudad Real
          </div>
        </div>`;

    } else if (tipo === 'dld_solicitada') {
      subject = `\uD83D\uDCC4 Nueva solicitud de día de libre disposición — ${datos.profesor}`;
      if (datos.coincidencias?.length) subject = '⚠️ ' + subject + ' · coincide con el calendario';
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#1e6b2e;padding:20px;text-align:center">
            <h1 style="color:white;margin:0">APrieto</h1>
            <p style="color:#a7f3d0;margin:5px 0">IES Gregorio Prieto</p>
          </div>
          <div style="padding:30px;background:#f9f9f9">
            <h2 style="color:#1e6b2e;margin:0 0 16px">Nueva solicitud de día de libre disposición</h2>
            <table style="width:100%;border-collapse:collapse;margin:0 0 20px">
              <tr style="background:#e8f5e9">
                <td style="padding:10px;font-weight:bold">Profesor</td>
                <td style="padding:10px">${e(datos.profesor)}</td>
              </tr>
              <tr>
                <td style="padding:10px;font-weight:bold">Fecha solicitada</td>
                <td style="padding:10px">${e(datos.fecha)}</td>
              </tr>
              <tr style="background:#e8f5e9">
                <td style="padding:10px;font-weight:bold">Tipo</td>
                <td style="padding:10px">${e(datos.tipo_dld || '—')}</td>
              </tr>
              ${datos.departamento ? `<tr>
                <td style="padding:10px;font-weight:bold">Departamento</td>
                <td style="padding:10px">${e(datos.departamento)}</td>
              </tr>` : ''}
            </table>
            ${bloqueCoincidencias(datos.coincidencias)}
            <div style="text-align:center;margin:26px 0">
              <a href="${BASE_URL}/gestion/dld"
                 style="background:#1e6b2e;color:white;padding:14px 35px;border-radius:6px;text-decoration:none;font-size:16px;font-weight:bold">
                Resolver la solicitud
              </a>
            </div>
          </div>
          <div style="background:#e8f5e9;padding:15px;text-align:center;font-size:12px;color:#666">
            IES Gregorio Prieto · Valdepeñas · Ciudad Real
          </div>
        </div>`;

    } else if (tipo === 'dld_sin_resolver') {
      const lista = Array.isArray(datos.solicitudes) ? datos.solicitudes : [];
      subject = `\u23F0 ${lista.length} solicitud${lista.length === 1 ? '' : 'es'} de libre disposición sin resolver`;
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#b45309;padding:20px;text-align:center">
            <h1 style="color:white;margin:0">APrieto</h1>
            <p style="color:#fde68a;margin:5px 0">IES Gregorio Prieto</p>
          </div>
          <div style="padding:26px;background:#f9f9f9">
            <h2 style="color:#b45309;margin:0 0 6px">Solicitudes pendientes de resolver</h2>
            <p style="color:#666;font-size:13.5px;margin:0 0 18px">
              Quedan menos de 3 días para la fecha solicitada y siguen sin resolución.
            </p>
            ${lista.map(x => `
              <div style="background:white;border-left:4px solid #b45309;border-radius:8px;padding:14px;margin-bottom:10px">
                <div style="font-weight:bold;color:#1e3a5f;font-size:15px">${e(x.profesor)}</div>
                <div style="color:#555;font-size:13.5px;margin-top:4px">
                  Para el <strong>${e(x.fecha)}</strong>${x.dias_restantes !== undefined
                    ? ` · ${x.dias_restantes === 0 ? 'es mañana o antes' : `faltan ${e(String(x.dias_restantes))} días`}` : ''}
                </div>
                ${x.tipo_dld ? `<div style="color:#777;font-size:12.5px;margin-top:3px">${e(x.tipo_dld)}</div>` : ''}
              </div>`).join('')}
            <div style="text-align:center;margin:26px 0">
              <a href="${BASE_URL}/gestion/dld"
                 style="background:#b45309;color:white;padding:14px 35px;border-radius:6px;text-decoration:none;font-size:16px;font-weight:bold">
                Resolverlas ahora
              </a>
            </div>
          </div>
          <div style="background:#fef3c7;padding:15px;text-align:center;font-size:12px;color:#666">
            IES Gregorio Prieto · Valdepeñas · Ciudad Real
          </div>
        </div>`;

    } else if (tipo === 'sugerencias_del_dia') {
      const lista = Array.isArray(datos.sugerencias) ? datos.sugerencias : [];
      subject = `💬 ${lista.length} sugerencia${lista.length === 1 ? '' : 's'} sobre los módulos en prueba`;
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#1e3a5f;padding:20px;text-align:center">
            <h1 style="color:white;margin:0">APrieto</h1>
            <p style="color:#adc8e8;margin:5px 0">IES Gregorio Prieto</p>
          </div>
          <div style="padding:26px;background:#f9f9f9">
            <h2 style="color:#1e3a5f;margin:0 0 6px">Sugerencias de mejora</h2>
            <p style="color:#666;font-size:13px;margin:0 0 18px">
              Recogidas hoy en los módulos que están en periodo de prueba.
            </p>
            ${lista.map(s => `
              <div style="background:white;border-left:4px solid #f59e0b;border-radius:8px;padding:14px;margin-bottom:10px">
                <div style="font-size:12px;color:#92400e;font-weight:bold;margin-bottom:6px">
                  ${e(s.modulo)} — ${e(s.valoracion)}
                </div>
                <div style="font-size:14px;color:#333;line-height:1.6">${e(s.sugerencia)}</div>
                <div style="font-size:11px;color:#999;margin-top:8px">
                  ${s.quien ? '✉️ ' + e(s.quien) + ' acepta que se le pregunte' : 'Enviada sin identificar'}
                </div>
              </div>`).join('')}
            <div style="text-align:center;margin:24px 0 6px">
              <a href="${BASE_URL}/gestion/valoraciones"
                 style="background:#1e3a5f;color:white;padding:12px 28px;border-radius:6px;text-decoration:none;font-size:15px;font-weight:bold">
                Ver todas las valoraciones
              </a>
            </div>
          </div>
          <div style="background:#e8eef4;padding:15px;text-align:center;font-size:12px;color:#666">
            IES Gregorio Prieto · Valdepeñas · Ciudad Real
          </div>
        </div>`;

    } else if (tipo === 'nueva_solicitud_secretario') {
      subject = `📨 Nueva solicitud de acceso — ${datos.nombre}`;
      html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:#1e6b2e;padding:20px;text-align:center">
            <h1 style="color:white;margin:0">APrieto</h1>
            <p style="color:#a7f3d0;margin:5px 0">IES Gregorio Prieto</p>
          </div>
          <div style="padding:30px;background:#f9f9f9">
            <h2 style="color:#1e6b2e">Nueva solicitud de acceso</h2>
            <p>Un profesor ha completado su registro y espera tu aprobación:</p>
            <table style="width:100%;border-collapse:collapse;margin:20px 0">
              <tr style="background:#e8f5e9">
                <td style="padding:10px;font-weight:bold">Nombre</td>
                <td style="padding:10px">${e(datos.nombre)}</td>
              </tr>
              <tr>
                <td style="padding:10px;font-weight:bold">Email</td>
                <td style="padding:10px">${e(datos.email)}</td>
              </tr>
              <tr style="background:#e8f5e9">
                <td style="padding:10px;font-weight:bold">Departamento</td>
                <td style="padding:10px">${e(datos.departamento || '—')}</td>
              </tr>
            </table>
            <div style="text-align:center;margin:30px 0">
              <a href="${BASE_URL}/gestion/personal"
                 style="background:#1e6b2e;color:white;padding:14px 35px;border-radius:6px;text-decoration:none;font-size:16px;font-weight:bold">
                Revisar solicitud
              </a>
            </div>
          </div>
          <div style="background:#e8f5e9;padding:15px;text-align:center;font-size:12px;color:#666">
            IES Gregorio Prieto · Valdepeñas · Ciudad Real
          </div>
        </div>`;

    // ── Módulo de Formación (solicitudes_formacion) ──────────────────
    } else if (tipo === 'fc_jefe' || tipo === 'fc_director' || tipo === 'fc_resuelta' || tipo === 'fc_cambio' || tipo === 'fc_anulada') {
      const filasFc = [
        ['Curso o jornada', datos.titulo],
        ['Organiza', datos.entidad],
        ['Modalidad', datos.modalidad],
        ['Lugar', datos.lugar],
        ['Fecha', `${e(datos.fecha)}${datos.fecha_fin ? ' — ' + e(datos.fecha_fin) : ''}`, true],
        ['Horario', datos.horario],
        ['Departamento', datos.departamento],
      ].filter(([, v]) => v).map(([k, v, crudo], i) =>
        `<tr style="background:${i % 2 ? '#fff' : '#eef2f7'}"><td style="padding:10px;font-weight:bold;width:38%">${k}</td><td style="padding:10px">${crudo ? v : e(v)}</td></tr>`
      ).join('');
      const tabla = `<table style="width:100%;border-collapse:collapse;margin:16px 0">${filasFc}</table>`;
      const boton = (texto, ruta, color) => `<div style="text-align:center;margin:24px 0"><a href="${BASE_URL}${ruta}" style="background:${color};color:white;padding:14px 35px;border-radius:6px;text-decoration:none;font-size:16px;font-weight:bold">${texto}</a></div>`;
      const caja = (titulo, texto, ok) => texto ? `<div style="background:${ok ? '#f0fdf4' : '#fef2f2'};border-left:4px solid ${ok ? '#16a34a' : '#dc2626'};border-radius:8px;padding:14px;margin:16px 0"><div style="font-weight:bold;margin-bottom:6px">${titulo}</div><div>${e(texto)}</div></div>` : '';
      let color = '#1e3a5f', cuerpo = '';

      if (tipo === 'fc_jefe') {
        color = '#b45309';
        subject = `🎓 Formación pendiente de tu aprobación — ${e(datos.nombre)}`;
        cuerpo = `<h2 style="color:${color};margin:0 0 12px">Solicitud de formación</h2>
          <p><strong>${e(datos.nombre)}</strong>, de tu departamento, pide autorización para esta formación.</p>${tabla}
          <p style="font-size:14px;color:#78350f;font-weight:bold">Tienes hasta el ${e(datos.limite)} para aprobarla o denegarla. Si no contestas, pasará sola al director.</p>
          ${boton('Resolver en APrieto', '/formacion?vista=jefe', color)}`;
      } else if (tipo === 'fc_director') {
        const dj = datos.decision_jefe;
        color = dj === 'denegada' ? '#991b1b' : '#1e3a5f';
        subject = dj === 'denegada'
          ? `🎓 Formación denegada por el jefe de dpto. — ${e(datos.nombre)}`
          : `🎓 Formación pendiente de tu autorización — ${e(datos.nombre)}`;
        if (datos.coincidencias?.length) subject = '⚠️ ' + subject + ' · coincide con el calendario';
        const intro = dj === 'aprobada'
          ? `<p><strong>${e(datos.nombre_jefe)}</strong>, jefe de departamento, ha <strong>aprobado</strong> la formación de <strong>${e(datos.nombre)}</strong>. Queda pendiente de tu autorización.</p>`
          : dj === 'denegada'
          ? `<p><strong>${e(datos.nombre_jefe)}</strong>, jefe de departamento, ha <strong>denegado</strong> la formación de <strong>${e(datos.nombre)}</strong>. Te llega para que lo sepas; si lo consideras, puedes autorizarla igualmente.</p>`
          : dj === 'escalada'
          ? `<p>El jefe de departamento no ha contestado en 3 días laborables. La formación de <strong>${e(datos.nombre)}</strong> queda pendiente de tu autorización.</p>`
          : `<p><strong>${e(datos.nombre)}</strong> pide autorización para esta formación.${datos.nota ? ' ' + e(datos.nota) : ''}</p>`;
        cuerpo = `<h2 style="color:${color};margin:0 0 12px">Solicitud de formación</h2>${intro}
          ${caja('Justificación del jefe de departamento:', datos.motivo_jefe, dj === 'aprobada')}${tabla}
          ${bloqueCoincidencias(datos.coincidencias)}
          ${boton(dj === 'denegada' ? 'Ver en APrieto' : 'Autorizar o denegar', '/formacion?vista=direccion', color)}`;
      } else if (tipo === 'fc_anulada') {
        color = '#4b5563';
        subject = `🎓 Formación anulada por el profesor — ${e(datos.nombre)}`;
        cuerpo = `<h2 style="color:${color};margin:0 0 12px">Formación anulada</h2>
          <p><strong>${e(datos.nombre)}</strong> ha anulado su solicitud de formación${datos.estado_antes === 'autorizada' ? ', que ya estaba <strong>concedida</strong>' : ', que estaba pendiente de tu autorización'}. No tienes que hacer nada.</p>
          ${caja('Motivo:', datos.motivo, false)}${tabla}`;
      } else if (tipo === 'fc_cambio') {
        const NOMBRE_EST = { pendiente_jefe: 'pendiente del jefe de departamento', pendiente_director: 'pendiente de dirección', autorizada: 'concedida', denegada_jefe: 'denegada por el jefe de departamento', denegada_director: 'denegada por dirección', retirada: 'anulada' };
        color = '#5b21b6';
        subject = `🎓 Cambio en tu solicitud de formación: ${NOMBRE_EST[datos.estado_ahora] || datos.estado_ahora}`;
        cuerpo = `<h2 style="color:${color};margin:0 0 12px">Cambio en tu solicitud de formación</h2>
          <p>La dirección del centro ha cambiado el estado de tu solicitud de <strong>${e(NOMBRE_EST[datos.estado_antes] || datos.estado_antes)}</strong> a <strong>${e(NOMBRE_EST[datos.estado_ahora] || datos.estado_ahora)}</strong>.</p>
          ${caja('Motivo:', datos.motivo, false)}${tabla}
          ${datos.estado_antes === 'autorizada' ? '<p style="font-size:14px;color:#991b1b;font-weight:bold">Si ya habías registrado la ausencia o pedido el permiso en Delphos, habla con la dirección.</p>' : ''}
          ${boton('Ver en APrieto', '/formacion', color)}`;
      } else {
        const ok = datos.resultado === 'autorizada';
        color = ok ? '#166534' : '#991b1b';
        subject = ok ? '✅ Formación concedida: registra la ausencia y solicítala en Delphos' : '❌ Tu solicitud de formación ha sido denegada';
        cuerpo = ok
          ? `<h2 style="color:${color};margin:0 0 12px">Formación concedida</h2>
             <p>La dirección del centro ha <strong>concedido</strong> tu formación.</p>${tabla}
             ${caja('Observaciones de la dirección:', datos.motivo, true)}
             <div style="background:#fffbeb;border:2px solid #f59e0b;border-radius:8px;padding:16px;margin:18px 0">
               <div style="font-weight:bold;font-size:15px;color:#78350f;margin-bottom:10px">Ahora tienes que hacer dos cosas:</div>
               <div style="margin-bottom:8px"><strong>1. Registrar la ausencia en APrieto</strong>, como cualquier otra, para que se cubran tus clases y dejes las tareas a tus grupos. Con el botón de abajo el formulario sale ya rellenado.</div>
               <div><strong>2. Solicitar el permiso en Delphos.</strong> La autorización del centro no sustituye la solicitud oficial: tienes que pedirlo también por Delphos.</div>
             </div>
             ${boton('1. Registrar la ausencia', `/ausencias?formacion=${encodeURIComponent(datos.id_solicitud || '')}`, color)}`
          : `<h2 style="color:${color};margin:0 0 12px">Formación denegada</h2>
             <p>${e(datos.quien)} ha denegado tu solicitud.</p>${caja('Motivo:', datos.motivo, false)}${tabla}
             <p style="font-size:13px;color:#666">Si no estás de acuerdo, habla directamente con la dirección del centro.</p>`;
      }

      html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:${color};padding:20px;text-align:center">
            <h1 style="color:white;margin:0">APrieto</h1>
            <p style="color:#e5e7eb;margin:5px 0">IES Gregorio Prieto</p>
          </div>
          <div style="padding:28px;background:#f9f9f9">${cuerpo}</div>
        </div>`;

    // ── Comisiones de servicio (comisiones_servicio) ─────────────────
    } else if (['cs_jefe', 'cs_director', 'cs_resuelta', 'cs_cambio', 'cs_anulada', 'cs_secretaria'].includes(tipo)) {
      const filasCs = [
        ['Motivo', datos.motivo_desplazamiento],
        ['Ámbito', datos.ambito],
        ['Destino', datos.destino],
        ['Fecha', `${e(datos.fecha)}${datos.fecha_fin ? ' — ' + e(datos.fecha_fin) : ''}`, true],
        ['Horario', datos.horario],
        ['Medio de transporte', datos.transporte],
        ['Importe estimado en dietas y gastos', datos.importe],
        ['Departamento', datos.departamento],
      ].filter(([, v]) => v).map(([k, v, crudo], i) =>
        `<tr style="background:${i % 2 ? '#fff' : '#ecfeff'}"><td style="padding:10px;font-weight:bold;width:38%">${k}</td><td style="padding:10px">${crudo ? v : e(v)}</td></tr>`
      ).join('');
      const tabla = `<table style="width:100%;border-collapse:collapse;margin:16px 0">${filasCs}</table>`;
      const boton = (texto, ruta, color) => `<div style="text-align:center;margin:24px 0"><a href="${BASE_URL}${ruta}" style="background:${color};color:white;padding:14px 35px;border-radius:6px;text-decoration:none;font-size:16px;font-weight:bold">${texto}</a></div>`;
      const caja = (titulo, texto, ok) => texto ? `<div style="background:${ok ? '#f0fdf4' : '#fef2f2'};border-left:4px solid ${ok ? '#16a34a' : '#dc2626'};border-radius:8px;padding:14px;margin:16px 0"><div style="font-weight:bold;margin-bottom:6px">${titulo}</div><div>${e(texto)}</div></div>` : '';
      let color = '#0e7490', cuerpo = '';

      if (tipo === 'cs_jefe') {
        color = '#b45309';
        subject = `🚐 Comisión de servicio pendiente de tu aprobación — ${e(datos.nombre)}`;
        cuerpo = `<h2 style="color:${color};margin:0 0 12px">Solicitud de comisión de servicio</h2>
          <p><strong>${e(datos.nombre)}</strong>, de tu departamento, pide una comisión de servicio.</p>${tabla}
          <p style="font-size:14px;color:#78350f;font-weight:bold">Tienes hasta el ${e(datos.limite)} para aprobarla o denegarla. Si no contestas, pasará sola al director.</p>
          ${boton('Resolver en APrieto', '/comisiones?vista=jefe', color)}`;
      } else if (tipo === 'cs_director') {
        const dj = datos.decision_jefe;
        color = dj === 'denegada' ? '#991b1b' : '#0e7490';
        subject = dj === 'denegada'
          ? `🚐 Comisión de servicio denegada por el jefe de dpto. — ${e(datos.nombre)}`
          : `🚐 Comisión de servicio pendiente de tu autorización — ${e(datos.nombre)}`;
        if (datos.coincidencias?.length) subject = '⚠️ ' + subject + ' · coincide con el calendario';
        const intro = dj === 'aprobada'
          ? `<p><strong>${e(datos.nombre_jefe)}</strong>, jefe de departamento, ha <strong>aprobado</strong> la comisión de servicio de <strong>${e(datos.nombre)}</strong>. Queda pendiente de tu autorización.</p>`
          : dj === 'denegada'
          ? `<p><strong>${e(datos.nombre_jefe)}</strong>, jefe de departamento, ha <strong>denegado</strong> la comisión de servicio de <strong>${e(datos.nombre)}</strong>. Te llega para que lo sepas; si lo consideras, puedes autorizarla igualmente.</p>`
          : dj === 'escalada'
          ? `<p>El jefe de departamento no ha contestado en 3 días laborables. La comisión de servicio de <strong>${e(datos.nombre)}</strong> queda pendiente de tu autorización.</p>`
          : `<p><strong>${e(datos.nombre)}</strong> pide una comisión de servicio.${datos.nota ? ' ' + e(datos.nota) : ''}</p>`;
        cuerpo = `<h2 style="color:${color};margin:0 0 12px">Solicitud de comisión de servicio</h2>${intro}
          ${caja('Justificación del jefe de departamento:', datos.motivo_jefe, dj === 'aprobada')}${tabla}
          ${bloqueCoincidencias(datos.coincidencias)}
          ${boton(dj === 'denegada' ? 'Ver en APrieto' : 'Autorizar o denegar', '/comisiones?vista=direccion', color)}`;
      } else if (tipo === 'cs_anulada') {
        color = '#4b5563';
        subject = `🚐 Comisión de servicio anulada por el profesor — ${e(datos.nombre)}`;
        cuerpo = `<h2 style="color:${color};margin:0 0 12px">Comisión de servicio anulada</h2>
          <p><strong>${e(datos.nombre)}</strong> ha anulado su comisión de servicio${datos.estado_antes === 'autorizada' ? ', que ya estaba <strong>autorizada</strong>' : ', que estaba pendiente de autorizar'}. No hay que hacer nada.</p>
          ${caja('Motivo:', datos.motivo, false)}${tabla}`;
      } else if (tipo === 'cs_cambio') {
        const NOMBRE_EST = { pendiente_jefe: 'pendiente del jefe de departamento', pendiente_director: 'pendiente de dirección', autorizada: 'autorizada', denegada_jefe: 'denegada por el jefe de departamento', denegada_director: 'denegada por dirección', retirada: 'anulada' };
        color = '#0e7490';
        subject = datos.para_secretaria
          ? `🚐 Comisión de servicio de ${e(datos.nombre)}: ya no está autorizada`
          : `🚐 Cambio en tu comisión de servicio: ${NOMBRE_EST[datos.estado_ahora] || datos.estado_ahora}`;
        cuerpo = `<h2 style="color:${color};margin:0 0 12px">Cambio en una comisión de servicio</h2>
          <p>La dirección del centro ha cambiado el estado ${datos.para_secretaria ? `de la comisión de <strong>${e(datos.nombre)}</strong>` : 'de tu solicitud'} de <strong>${e(NOMBRE_EST[datos.estado_antes] || datos.estado_antes)}</strong> a <strong>${e(NOMBRE_EST[datos.estado_ahora] || datos.estado_ahora)}</strong>.</p>
          ${caja('Motivo:', datos.motivo, false)}${tabla}
          ${!datos.para_secretaria && datos.estado_antes === 'autorizada' ? '<p style="font-size:14px;color:#991b1b;font-weight:bold">Si ya habías registrado la ausencia, revísala o habla con la dirección.</p>' : ''}
          ${boton('Ver en APrieto', datos.para_secretaria ? '/gestion/comisiones' : '/comisiones', color)}`;
      } else if (tipo === 'cs_secretaria') {
        color = '#0e7490';
        subject = `🚐 Comisión de servicio autorizada — ${e(datos.nombre)}${datos.importe ? ' · ' + e(datos.importe) : ''}`;
        cuerpo = `<h2 style="color:${color};margin:0 0 12px">Comisión de servicio autorizada</h2>
          <p>La dirección ha autorizado la comisión de servicio de <strong>${e(datos.nombre)}</strong>. Te llega para la gestión de las indemnizaciones por dietas y gastos de viaje.</p>${tabla}
          ${datos.importe ? '' : '<p style="font-size:14px;color:#78350f">No ha indicado importe estimado.</p>'}
          ${boton('Ver el registro', '/gestion/comisiones', color)}`;
      } else {
        const ok = datos.resultado === 'autorizada';
        color = ok ? '#166534' : '#991b1b';
        const auto = ok && datos.ausencia_auto;   // #268: la ausencia ya se creó sola
        subject = !ok ? '❌ Tu comisión de servicio ha sido denegada'
          : auto ? '✅ Comisión de servicio autorizada: deja las tareas a tus grupos'
          : '✅ Comisión de servicio autorizada: registra la ausencia';
        cuerpo = ok
          ? `<h2 style="color:${color};margin:0 0 12px">Comisión de servicio autorizada</h2>
             <p>La dirección del centro ha <strong>autorizado</strong> tu comisión de servicio.</p>${tabla}
             ${caja('Observaciones de la dirección:', datos.motivo, true)}
             <div style="background:#fffbeb;border:2px solid #f59e0b;border-radius:8px;padding:16px;margin:18px 0">
               <div style="font-weight:bold;font-size:15px;color:#78350f;margin-bottom:10px">Ahora tienes que hacer dos cosas:</div>
               ${auto
                 ? '<div style="margin-bottom:8px"><strong>1. Dejar las tareas a tus grupos.</strong> Tu ausencia ya está registrada sola en APrieto y las guardias de tus clases se cubren solas: solo tienes que entrar en Mis ausencias y escribir las tareas.</div>'
                 : '<div style="margin-bottom:8px"><strong>1. Registrar la ausencia en APrieto</strong>, para que se cubran tus clases y dejes las tareas a tus grupos. Con el botón de abajo el formulario sale ya rellenado.</div>'}
               <div><strong>2. Descargar el impreso</strong> con la autorización desde el módulo de Comisiones de servicio, para firmarlo y entregarlo en Secretaría.</div>
             </div>
             ${auto
               ? boton('1. Dejar las tareas', '/ausencias', color)
               : boton('1. Registrar la ausencia', `/ausencias?comision=${encodeURIComponent(datos.id_solicitud || '')}`, color)}
             ${boton('2. Ver el impreso', `/comisiones/impreso?id=${encodeURIComponent(datos.id_solicitud || '')}`, '#0e7490')}`
          : `<h2 style="color:${color};margin:0 0 12px">Comisión de servicio denegada</h2>
             <p>${e(datos.quien)} ha denegado tu solicitud.</p>${caja('Motivo:', datos.motivo, false)}${tabla}
             <p style="font-size:13px;color:#666">Si no estás de acuerdo, habla directamente con la dirección del centro.</p>`;
      }

      html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
          <div style="background:${color};padding:20px;text-align:center">
            <h1 style="color:white;margin:0">APrieto</h1>
            <p style="color:#e5e7eb;margin:5px 0">IES Gregorio Prieto</p>
          </div>
          <div style="padding:28px;background:#f9f9f9">${cuerpo}</div>
        </div>`;

    } else {
      return Response.json({ error: 'Tipo de email desconocido' }, { status: 400 });
    }

    const { data, error } = await getResend().emails.send({
      from: FROM,
      reply_to: REPLY_TO,
      to: [destinatario],
      subject,
      html,
    });

    if (error) {
      console.error('Error Resend:', error);
      return Response.json({ error }, { status: 500 });
    }

    return Response.json({ ok: true, id: data.id });
  } catch (err) {
    console.error('Error en enviar-email:', err);
    return Response.json({ error: err.message }, { status: 500 });
  }
}

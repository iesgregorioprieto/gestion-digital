import { createClient } from '@supabase/supabase-js';
import { grupoTutoriaValido, MENSAJE_TUTORIA } from '@/lib/gruposDelCurso';
import { claveServidor } from '@/lib/claveServidor';
import { cifrarPassword } from '@/lib/password';
import { buscarDuplicado } from '@/lib/duplicadosProfesor';

/**
 * ALTA DE PROFESORADO
 *
 * Antes el alta la hacía el navegador: pedía el hash al servidor, se lo
 * quedaba, y él mismo escribía la fila en la tabla `profesores`. Eso
 * obligaba a dejarle permiso de INSERT y UPDATE sobre esa tabla, y con
 * la clave pública a la vista en el código de la página, cualquiera
 * podía cambiar la contraseña de cualquier persona del claustro.
 *
 * Ahora la fila la escribe el servidor. El navegador solo manda el
 * formulario; ni ve el hash ni toca la base de datos.
 */

const DOMINIO = '@educastillalamancha.es';

function supa() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    claveServidor(),
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

function texto(v, max = 120) {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

export async function POST(request) {
  try {
    const cuerpo = await request.json();
    const email = texto(cuerpo.email, 150).toLowerCase();
    const nombre = texto(cuerpo.nombre);
    const apellidos = texto(cuerpo.apellidos);
    const departamento = texto(cuerpo.departamento);
    const esTutor = !!cuerpo.esTutor;
    const grupoTutoria = texto(cuerpo.grupoTutoria, 20).toUpperCase();
    const password = typeof cuerpo.password === 'string' ? cuerpo.password : '';

    // ── Validaciones (las mismas que muestra el formulario) ──
    if (!nombre || !apellidos || !departamento) {
      return Response.json({ error: 'datos_incompletos' }, { status: 400 });
    }
    if (!email.endsWith(DOMINIO)) {
      return Response.json({ error: 'dominio_no_permitido' }, { status: 400 });
    }
    if (password.length < 6) {
      return Response.json({ error: 'password_corta' }, { status: 400 });
    }
    if (esTutor && !grupoTutoria) {
      return Response.json({ error: 'falta_grupo' }, { status: 400 });
    }

    // ── ¿Existe ya esa persona? ──
    const { data: filas, error: errBusca } = await supa()
      .from('profesores')
      .select('id, password_hash, solicitud_acceso, estado, provisional')
      .ilike('email', email);

    if (errBusca) return Response.json({ error: errBusca.message }, { status: 500 });

    let prof = (filas || [])[0];
    // Si se le encuentra por otra vía (nombre), su ficha se queda y se le
    // corrige el correo al bueno, el que acaba de escribir.
    let corregirEmail = false;

    /**
     * ¿YA TIENE FICHA CON OTRO CORREO?
     *
     * Dirección pudo darle de alta rápida antes (con un correo personal o
     * mal escrito). Si se crea otra ficha, quedan dos con el mismo nombre y
     * el cuadrante de guardias deja de reconocerle (Javier Merino, oct.
     * 2026). Así que se completa la que ya había en vez de crear otra.
     */
    if (!prof) {
      const dup = await buscarDuplicado(supa(), { nombre, apellidos, email });
      if (dup && dup.provisional) {
        prof = dup;
        corregirEmail = true;
      } else if (dup) {
        const [u, d] = (dup.email || '').split('@');
        const oculto = u ? `${u.slice(0, 2)}***@${d || ''}` : 'otro correo';
        return Response.json({
          error: `Ya hay una cuenta a nombre de ${dup.nombre} ${dup.apellidos} con el correo ${oculto}. `
            + `Entra con ese correo, o avisa a Secretaría si no eres tú.`,
        }, { status: 409 });
      }
    }

    // Ya tiene contraseña: que entre por el login, no por aquí.
    // Excepción: si es una cuenta provisional creada por dirección, se
    // permite completar el registro (poner la contraseña real y los datos
    // completos). El estado provisional se quita al actualizar.
    if (prof?.password_hash?.length > 0 && !prof?.provisional) {
      return Response.json({ estado: 'ya_registrado' });
    }
    // Ya pidió el acceso y está esperando aprobación
    if (prof?.solicitud_acceso && prof?.estado === 'pendiente') {
      return Response.json({ estado: 'pendiente_aprobacion' });
    }

    // Tutoría: solo un grupo que exista este curso (se elige del desplegable)
    let tutoria = null;
    if (esTutor) {
      const v = await grupoTutoriaValido(supa(), grupoTutoria);
      if (!v.ok || !v.grupo) return Response.json({ error: MENSAJE_TUTORIA }, { status: 400 });
      tutoria = v.grupo;
    }

    const datos = {
      nombre,
      apellidos,
      departamento,
      rol: esTutor ? ['profesor', 'tutor'] : ['profesor'],
      grupo_tutoria: tutoria,
      password_hash: await cifrarPassword(password),
      solicitud_acceso: true,
      estado: 'pendiente',
      provisional: false,   // ya no es provisional: se registró él mismo
    };

    // El estado y el cargo los decide siempre el servidor: aunque el
    // formulario mandase rol_gestion o estado 'activo', se ignoran.
    const escritura = prof
      ? await supa().from('profesores').update(corregirEmail ? { ...datos, email } : datos).eq('id', prof.id)
      : await supa().from('profesores').insert({ ...datos, email });

    if (escritura.error) {
      return Response.json({ error: escritura.error.message }, { status: 500 });
    }

    // Si completa la ficha provisional de un sustituto, el horario que se
    // le traspasó iba con el nombre del alta rápida («…, Antonio»). Se pone
    // el que acaba de escribir («…, Antonio Luis») para que todo case.
    if (prof && corregirEmail) {
      await supa().from('horarios_profesores')
        .update({ profesor_nombre_pdf: `${apellidos}, ${nombre}` })
        .eq('profesor_id', prof.id)
        .not('titular_original_id', 'is', null);
    }

    return Response.json({ estado: 'registrado', nombre });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}

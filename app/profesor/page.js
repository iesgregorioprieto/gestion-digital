'use client';
export const dynamic = 'force-dynamic';

import { useState, useEffect } from 'react';
import BannerHoy from '@/components/BannerHoy';
import { hoyLocal } from '@/lib/fechas';
import { consulta } from '@/lib/consulta';
import AvisoNotificaciones from '@/components/AvisoNotificaciones';
import { quitarSwViejos } from '@/lib/swAvisos';
import AvisoCuadrante from '@/components/AvisoCuadrante';
import TareasPendientes from '@/components/TareasPendientes';
import Buscador from '@/components/Buscador';
import { INVENTARIO_ABIERTO } from '@/lib/inventario';
import { PRESUPUESTOS_ABIERTO, presupuestosAbiertoPara } from '@/lib/presupuestos';
import { ACCIDENTES_ABIERTO, gestionaAccidentes } from '@/lib/accidentes';
import ValoracionModulo from '@/components/ValoracionModulo';

export default function PanelProfesor() {
  const [nombre, setNombre] = useState('');
  const [roles, setRoles] = useState(['profesor']);
  const [rolGestion, setRolGestion] = useState('');
  // Tutoría heredada: si sustituye a un tutor de baja, gestiona su grupo
  const [tutoriaHeredada, setTutoriaHeredada] = useState(false);
  useEffect(() => {
    fetch('/api/profesores?mi_ficha=1').then(r => r.ok ? r.json() : null)
      .then(d => setTutoriaHeredada(!!d?.tutoria_efectiva?.heredadaDe)).catch(() => {});
  }, []);
  const [apoyosPendientes, setApoyosPendientes] = useState([]);
  const [profId, setProfId] = useState('');




  // Las votaciones no están en uso. Aquí había una consulta cada pocos
  // segundos, en la portada de cada profesor, a algo que no existe:
  // gastaba del límite de peticiones de Vercel de todo el centro.

  useEffect(() => {
    const id = sessionStorage.getItem('profesor_id');
    const nombreGuardado = sessionStorage.getItem('profesor_nombre');
    const rolGestionGuardado = sessionStorage.getItem('profesor_rol_gestion');
    const rolesGuardados = sessionStorage.getItem('profesor_roles');

    if (!id) {
      window.location.href = '/login';
      return;
    }

    setProfId(id);
    setNombre(nombreGuardado || '');
    setRolGestion(rolGestionGuardado || '');
    setRoles(rolesGuardados ? JSON.parse(rolesGuardados) : ['profesor']);

    cargarApoyosPendientes(id);
    refrescarRoles();
  }, []);

  // Los roles guardados son los del momento de entrar. Si secretaría le
  // ha marcado después como jefe de departamento (o le ha quitado algo),
  // aquí se ponen al día sin tener que cerrar sesión.
  async function refrescarRoles() {
    try {
      const r = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'refrescar' }),
      });
      if (!r.ok) return;
      const d = await r.json();
      if (!d?.ok) return;
      const rolesNuevos = Array.isArray(d.roles) ? d.roles : ['profesor'];
      sessionStorage.setItem('profesor_roles', JSON.stringify(rolesNuevos));
      sessionStorage.setItem('profesor_rol_gestion', d.rol_gestion || '');
      setRoles(rolesNuevos);
      setRolGestion(d.rol_gestion || '');
    } catch (e) {
      // Sin conexión: se queda con lo que había.
    }
  }
  
  async function cargarApoyosPendientes(id) {
    // Solo las de HOY. El reparto se rehace cada vez que falta alguien,
    // así que enseñar otros días es enseñar algo que va a cambiar, y mezclar
    // fechas en el mismo aviso confunde: un viernes salía la guardia del
    // lunes junto a la de hoy y parecía que tenía dos el mismo día
    // (23/10/2026, decisión de Luis Javier). Lo de otros días se consulta
    // en «Mis guardias».
    const hoy = hoyLocal();
    const { data } = await consulta('apoyos_asignados')
      .select('*')
      .eq('profesor_id', id)
      .eq('estado', 'pendiente')
      .eq('fecha', hoy)
      .order('fecha', { ascending: true })
      .order('hora', { ascending: true });
    setApoyosPendientes((data || []).slice(0, 8));
  }
  

  function cerrarSesion() {
    sessionStorage.clear();
    window.location.href = '/login';
  }

  const [actualizando, setActualizando] = useState(false);
  // Votación en marcha, para avisar en grande. Fuera de los claustros
  // esto está vacío y no se enseña nada.
  const [votacionAbierta] = useState(null);

  async function forzarActualizacion() {
    setActualizando(true);
    try {
      // 1. Guardar sesión antes de limpiar
      const claves = ['profesor_id', 'profesor_nombre', 'profesor_email', 'profesor_rol_gestion', 'profesor_roles', 'guardias_origen'];
      const backup = {};
      claves.forEach(k => { backup[k] = sessionStorage.getItem(k); });

      // 2. Desregistrar los Service Workers viejos y esperar a que terminen.
      //    El de los avisos se queda: quitarlo borraría la suscripción y el
      //    profesor dejaría de recibir notificaciones sin enterarse.
      if ('serviceWorker' in navigator) await quitarSwViejos();

      // 3. Borrar TODAS las caches del navegador
      if ('caches' in window) {
        const nombres = await caches.keys();
        await Promise.all(nombres.map(n => caches.delete(n)));
      }

      // 4. Limpiar storages
      try { localStorage.clear(); } catch(e) {
        console.warn('No se pudo limpiar el almacenamiento local:', e);
      }
      sessionStorage.clear();

      // 5. Restaurar la sesión del usuario
      claves.forEach(k => { if (backup[k]) sessionStorage.setItem(k, backup[k]); });

      // 6. Esperar un momento para que se completen las operaciones async
      await new Promise(r => setTimeout(r, 400));

      // 7. Recarga dura: reemplaza la URL con cache-buster Y fuerza bypass de caché HTTP
      const base = window.location.origin + window.location.pathname;
      const nueva = base + '?v=' + Date.now();
      // location.replace evita que quede en el historial
      window.location.replace(nueva);
    } catch (e) {
      console.error('Error actualizando:', e);
      // Fallback: recarga forzada clásica
      window.location.href = window.location.pathname + '?v=' + Date.now();
    }
  }

  const verde = '#1e6b2e';

  const MODULOS = [
    {
      id: 'guardias',
      emoji: '🛡️',
      titulo: 'Guardias',
      descripcion: 'Consulta las guardias y ausencias del día',
      href: '/guardias',
      disponible: true,
      roles: ['todos'],
      color: '#0f766e', bg: '#f0fdfa', border: '#5eead4',
    },
    {
      id: 'ausencias',
      emoji: '🏥',
      titulo: 'Notifica una Ausencia',
      descripcion: 'Notifica tu ausencia e indica las tareas para tus grupos',
      href: '/ausencias',
      disponible: true,
      roles: ['todos'],
      color: '#b91c1c', bg: '#fef2f2', border: '#fca5a5',
    },
    {
      id: 'reservas',
      emoji: '🏫',
      titulo: 'Aulas Diversificadas y Materiales',
      descripcion: 'Reserva aulas, salones, carros de Chromebooks y tablets o material de robótica',
      href: '/reservas',
      disponible: true,
      // Abierto a todo el claustro y en tercer lugar (Luis Javier, 9 dic. 2026)
      roles: ['todos'],
      color: '#1d4ed8', bg: '#eff6ff', border: '#93c5fd',
    },
    {
      id: 'dld',
      emoji: '📄',
      titulo: 'Días Libre Disposición',
      descripcion: 'Solicita tus días de libre disposición',
      href: '/dld',
      disponible: true,
      roles: ['todos'],
      color: '#4338ca', bg: '#eef2ff', border: '#a5b4fc',
    },
    {
      id: 'autorizaciones',
      emoji: '📋',
      titulo: 'Autorizaciones',
      descripcion: 'Consulta autorizaciones y restricciones del alumnado',
      href: '/autorizaciones',
      disponible: true,
      roles: ['todos'],
      color: '#b45309', bg: '#fffbeb', border: '#fcd34d',
    },
    {
      id: 'actividades',
      emoji: '🎒',
      titulo: 'Actividades Complementarias',
      descripcion: 'Propón y consulta las salidas y actividades del centro',
      href: '/actividades',
      disponible: true,
      roles: ['todos'],
      color: '#15803d', bg: '#f0fdf4', border: '#86efac',
    },
    {
      id: 'formacion',
      emoji: '🎓',
      titulo: 'Formación',
      descripcion: 'Pide autorización para cursos y jornadas de formación',
      href: '/formacion',
      disponible: true,
      roles: ['todos'],
      color: '#a21caf', bg: '#fdf4ff', border: '#f0abfc',
    },
    {
      id: 'comisiones',
      emoji: '🚐',
      titulo: 'Comisiones de servicio',
      descripcion: 'Pide la comisión para el seguimiento de la FCT y visitas a empresas',
      href: '/comisiones',
      disponible: true,
      // En prueba: de momento solo la ve el equipo directivo. Para abrirla
      // a todo el claustro, cambiar a ['todos'].
      roles: ['director', 'secretario', 'jefe_estudios'],
      color: '#0e7490', bg: '#ecfeff', border: '#67e8f9',
    },
    {
      id: 'salidas',
      emoji: '🚪',
      titulo: 'Salidas del centro',
      descripcion: 'Marca cuándo sales un rato (compras de taller, visita a empresa…) y cuándo vuelves',
      href: '/salidas',
      disponible: true,
      // Abierto a todo el claustro (Luis Javier, 9 dic. 2026)
      roles: ['todos'],
      color: '#0369a1', bg: '#f0f9ff', border: '#7dd3fc',
    },
    {
      // Para todo el claustro (qué hacer y notificar); dentro, gestión e
      // informes para PRL y equipo directivo. En pruebas mientras
      // ACCIDENTES_ABIERTO sea false: solo PRL y equipo directivo.
      id: 'accidentes',
      emoji: '🚑',
      titulo: 'Accidentes de trabajo',
      descripcion: 'Qué hacer ante un accidente de un profesor o de un alumno en dual',
      href: '/accidentes',
      disponible: true,
      roles: ['todos'],
      oculto: !(ACCIDENTES_ABIERTO || gestionaAccidentes(roles, rolGestion)),
      color: '#b91c1c', bg: '#fef2f2', border: '#fca5a5',
    },
    {
      id: 'eventos',
      emoji: '🗓️',
      titulo: 'Calendario',
      descripcion: 'Evaluaciones, reuniones y charlas, y el calendario oficial del curso',
      href: '/eventos',
      disponible: true,
      roles: ['todos'],
      color: '#c2410c', bg: '#fff7ed', border: '#fdba74',
    },
    {
      id: 'mantenimiento',
      emoji: '🔧',
      titulo: 'Incidencias de mantenimiento',
      descripcion: 'Notifica desperfectos o averías del centro',
      href: '/mantenimiento',
      disponible: true,
      roles: ['todos'],
      color: '#4d7c0f', bg: '#f7fee7', border: '#bef264',
    },
    {
      id: 'limpieza',
      emoji: '🧹',
      titulo: 'Incidencia de limpieza',
      descripcion: 'Escanea el QR de la dependencia y reporta el problema al equipo de limpieza',
      href: '/limpieza',
      disponible: true,
      roles: ['todos'],
      color: '#be185d', bg: '#fdf2f8', border: '#f9a8d4',
    },
    {
      id: 'compras',
      emoji: '🛒',
      titulo: 'Solicitud de Compras',
      descripcion: 'Solicita material o registra compras para tu departamento',
      href: '/compras',
      disponible: true,
      roles: ['todos'],
      soloJefeDepartamento: true,
      color: '#57534e', bg: '#fafaf9', border: '#d6d3d1',
    },
    {
      id: 'inventario',
      emoji: '📦',
      titulo: 'Inventario',
      descripcion: 'Revisa el material de tu departamento este curso y da de alta lo nuevo',
      href: '/inventario',
      disponible: true,
      roles: ['todos'],
      soloJefeDepartamento: true,
      oculto: !INVENTARIO_ABIERTO,   // en pruebas hasta la reunión del equipo directivo
      color: '#7c2d12', bg: '#fff7ed', border: '#fdba74',
    },
    {
      // Jefes de departamento (su presupuesto), coordinadores de Erasmus
      // (los proyectos) y equipo directivo. Al resto no le sale.
      id: 'presupuestos',
      emoji: '💶',
      titulo: 'Presupuestos y Erasmus',
      descripcion: 'Consulta lo que queda del presupuesto de tu departamento o de los proyectos Erasmus',
      href: '/presupuestos',
      disponible: true,
      roles: ['jefe_departamento', 'coordinador_erasmus', 'director', 'secretario', 'jefe_estudios'],
      oculto: !PRESUPUESTOS_ABIERTO && !presupuestosAbiertoPara(roles),   // en pruebas: solo quien tiene el permiso
      color: '#115e59', bg: '#f0fdfa', border: '#5eead4',
    },
    {
      // Responsable de Prevención de Riesgos Laborales (sugerencia #271).
      // El director ya tiene Planos en Gestión: aquí solo lo ve ella.
      id: 'planos-prl',
      emoji: '🗺️',
      titulo: 'Planos del centro',
      descripcion: 'Cuadros eléctricos, llaves de paso, extintores… marcados en el plano con foto',
      href: '/gestion/planos',
      disponible: true,
      roles: ['responsable_prl'],
      oculto: !roles.includes('responsable_prl'),
      color: '#4338ca', bg: '#eef2ff', border: '#c7d2fe',
    },
    {
      id: 'tutorias',
      emoji: '🤝',
      titulo: 'Tutorías',
      descripcion: 'Gestión de tu grupo de tutoría',
      href: '/tutorias',
      disponible: false,
      roles: ['tutor'],
      color: '#475569', bg: '#f8fafc', border: '#cbd5e1',
    },
    {
      id: 'votaciones',
      emoji: '🗳️',
      titulo: 'Votaciones',
      descripcion: 'Vota en las cuestiones que plantea el claustro',
      href: '/votaciones',
      // Solo cuando hay algo que votar: el resto del curso no pinta nada
      disponible: !!votacionAbierta,
      oculto: !votacionAbierta,
      roles: ['todos'],
      color: '#7e22ce', bg: '#faf5ff', border: '#d8b4fe',
    },
    {
      id: 'horarios_companeros',
      emoji: '🕐',
      titulo: 'Horarios del centro',
      descripcion: 'Consulta tu horario y el de cualquier compañero/a',
      href: '/horario',
      disponible: true,
      roles: ['todos'],
      color: '#a16207', bg: '#fefce8', border: '#fde047',
    },
    {
      id: 'incidencias',
      emoji: '🐞',
      titulo: 'Incidencias y sugerencias de la app',
      descripcion: 'Cuéntanos qué no funciona o qué echas de menos en la aplicación',
      href: '/incidencias',
      disponible: true,
      roles: ['todos'],
      color: '#be123c', bg: '#fff1f2', border: '#fda4af',
    },
  ];

  const PANELES_DIRECTIVOS = [
    { rol: 'secretario', emoji: '⚙️', titulo: 'Panel de Gestión', href: '/gestion' },
    { rol: 'director', emoji: '⚙️', titulo: 'Panel de Gestión', href: '/gestion' },
    { rol: 'jefe_estudios', emoji: '⚙️', titulo: 'Panel de Gestión', href: '/gestion' },
  ];

  const panelDirectivo = PANELES_DIRECTIVOS.find(p => p.rol === rolGestion);

  // Tutores también tienen acceso a gestión de autorizaciones
  const esTutor = roles.includes('tutor') || tutoriaHeredada;
  const panelTutor = esTutor && !panelDirectivo
    ? { emoji: '📋', titulo: 'Mis Autorizaciones', href: '/autorizaciones' }
    : null;

  const esDirector = rolGestion === 'director';

  const modulosVisibles = MODULOS.filter(m =>
    !m.oculto &&
    (esDirector || m.roles.includes('todos') || m.roles.some(r => roles.includes(r)) || m.roles.includes(rolGestion))
  );

  function tieneAcceso(m) {
    if (esDirector) return true;
    if (m.soloJefeDepartamento) {
      return roles.includes('jefe_departamento') || ['secretario', 'director', 'jefe_estudios'].includes(rolGestion);
    }
    if (!m.restringido) return true;
    return m.restringido.some(r => roles.includes(r) || r === rolGestion);
  }

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f0f4f0', fontFamily: 'system-ui, sans-serif' }}>

      {/* HEADER */}
      <div style={{ backgroundColor: verde, color: 'white', padding: '16px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 700 }}>🏫 IES Gregorio Prieto</div>
          <div style={{ fontSize: 13, opacity: 0.8 }}>Hola, {nombre}</div>
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          {(panelDirectivo || panelTutor) && (
            <a href={(panelDirectivo || panelTutor).href} style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '7px 14px', borderRadius: 8,
              border: '1.5px solid rgba(255,255,255,0.5)',
              backgroundColor: 'rgba(255,255,255,0.15)',
              color: 'white', textDecoration: 'none',
              fontSize: 13, fontWeight: 600
            }}>
              🔐 {(panelDirectivo || panelTutor).titulo}
            </a>
          )}
          <button onClick={forzarActualizacion} disabled={actualizando} style={{
            padding: '7px 12px', borderRadius: 8,
            border: '1.5px solid rgba(255,255,255,0.4)',
            backgroundColor: actualizando ? 'rgba(255,255,255,0.25)' : 'transparent',
            color: 'white',
            cursor: actualizando ? 'wait' : 'pointer', fontSize: 13,
            minWidth: 40,
          }} title="Borra la caché y descarga la última versión">
            {actualizando ? '⏳' : '🔄'}
          </button>
          <a href="/mis-datos" style={{
            padding: '7px 12px', borderRadius: 8,
            border: '1.5px solid rgba(255,255,255,0.4)',
            backgroundColor: 'transparent', color: 'white',
            cursor: 'pointer', fontSize: 13, textDecoration: 'none',
            display: 'inline-flex', alignItems: 'center',
          }} title="Editar mis datos y cambiar la contraseña">⚙️</a>
          <button onClick={cerrarSesion} style={{
            padding: '7px 14px', borderRadius: 8,
            border: '1.5px solid rgba(255,255,255,0.4)',
            backgroundColor: 'transparent', color: 'white',
            cursor: 'pointer', fontSize: 13
          }}>🚪 Salir</button>
        </div>
      </div>

      <div style={{ maxWidth: 700, margin: '0 auto', padding: '28px 16px' }}>

        {/* ¿ERES TÚ? Identificación en el cuadrante de guardias.
            Solo lo ve quien aparece en el cuadrante con un nombre que no
            casa con su ficha; al resto no le sale nada. */}
        {/* Lo que te toca hoy: guardias, recreo, reuniones */}
        <BannerHoy />

        <AvisoCuadrante />

        {/* AVISO PARA ACTIVAR NOTIFICACIONES */}
        {profId && <AvisoNotificaciones profesorId={profId} />}

        {/* Cómo va el portal en su conjunto. Solo aparece a quien ya lo
            ha usado lo suficiente como para tener opinión formada. */}
        <ValoracionModulo modulo="general" />

        {/* BANNER DE APOYOS PENDIENTES - LLAMATIVO */}
        {apoyosPendientes.length > 0 && (
          <div style={{ 
            backgroundColor: '#fef3c7', 
            border: '3px solid #f59e0b',
            borderRadius: 14, 
            padding: 20, 
            marginBottom: 20, 
            boxShadow: '0 2px 10px rgba(245, 158, 11, 0.18)'
          }}>
            <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:12 }}>
              <span style={{ fontSize:26 }}>🛡️</span>
              <div style={{ flex:1 }}>
                <div style={{ fontSize:16, fontWeight:800, color:'#78350f' }}>
                  {apoyosPendientes.length === 1 ? 'TIENES UNA GUARDIA ASIGNADA' : `TIENES ${apoyosPendientes.length} GUARDIAS ASIGNADAS`}
                </div>
                <div style={{ fontSize:12, color:'#92400e' }}>
                  Puede cambiar durante el día si falta alguien más. Se ficha en
                  «Mis guardias», durante la hora de la guardia
                </div>
              </div>
            </div>
            {apoyosPendientes.map(ap => (
              <div key={ap.id} style={{ 
                backgroundColor:'white', 
                borderRadius:10, 
                padding:14, 
                marginBottom:8,
                border:'1.5px solid #fbbf24'
              }}>
                <div style={{ display:'flex', gap:8, alignItems:'center', marginBottom:8 }}>
                  <span style={{ 
                    backgroundColor:'#f59e0b', color:'white', 
                    padding:'2px 10px', borderRadius:20, fontSize:11, fontWeight:800
                  }}>
                    📅 {ap.fecha === hoyLocal()
                      ? 'HOY'
                      : new Date(ap.fecha+'T12:00:00').toLocaleDateString('es-ES', {weekday:'long', day:'numeric', month:'long'})}
                  </span>
                  {ap.fecha !== hoyLocal() && (
                    <span style={{
                      backgroundColor:'white', color:'#92400e', border:'1.5px solid #fbbf24',
                      padding:'2px 10px', borderRadius:20, fontSize:11, fontWeight:700
                    }}>
                      provisional
                    </span>
                  )}
                  <span style={{ 
                    backgroundColor:'#78350f', color:'white', 
                    padding:'2px 10px', borderRadius:20, fontSize:11, fontWeight:800
                  }}>
                    ⏰ {ap.hora}ª hora
                  </span>
                </div>
                <div style={{ fontSize:14, color:'#78350f', marginBottom:6 }}>
                  <strong>👥 Grupo:</strong> {ap.grupo || '—'}
                </div>
                {ap.materia && (
                  <div style={{ fontSize:13, color:'#92400e', marginBottom:4 }}>
                    <strong>📚 Materia:</strong> {ap.materia}
                  </div>
                )}
                {ap.aula && (
                  <div style={{ fontSize:13, color:'#92400e', marginBottom:4 }}>
                    <strong>📍 Aula:</strong> {ap.aula}
                  </div>
                )}
                {ap.tarea && (
                  <div style={{ 
                    marginTop:8, padding:10, backgroundColor:'#fffbeb', 
                    borderRadius:8, fontSize:12, color:'#78350f',
                    border:'1px solid #fde68a'
                  }}>
                    <strong>📝 Tarea para los alumnos:</strong><br/>{ap.tarea}
                  </div>
                )}
                {/* Aquí NO se ficha. El check vive en «Mis guardias» y
                    solo se abre durante la franja de esa guardia: dar una
                    guardia por hecha tres días antes no significa nada. */}
                <a href="/guardias" style={{
                  display:'block', marginTop:12, padding:'9px 20px', width:'100%',
                  backgroundColor:'white', color:'#78350f', textAlign:'center',
                  border:'1.5px solid #fbbf24', borderRadius:10,
                  textDecoration:'none', fontSize:13, fontWeight:700, boxSizing:'border-box',
                }}>
                  Ver en Mis guardias
                </a>
              </div>
            ))}
          </div>
        )}

        {/* VOTACIÓN EN MARCHA — lo primero y sin competencia */}
        {votacionAbierta && (
          <a href="/votaciones" style={{ textDecoration: 'none', display: 'block' }}>
            <div style={{
              background: 'linear-gradient(135deg, #7e22ce, #a855f7)',
              color: 'white', borderRadius: 16, padding: '26px 24px', marginBottom: 18,
              boxShadow: '0 6px 20px rgba(126,34,206,0.35)', textAlign: 'center',
            }}>
              <div style={{ fontSize: 42, marginBottom: 6 }}>🗳️</div>
              <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: 1, opacity: 0.9, marginBottom: 8 }}>
                VOTACIÓN EN MARCHA
              </div>
              <div style={{ fontSize: 20, fontWeight: 800, lineHeight: 1.35, marginBottom: 16 }}>
                {votacionAbierta.pregunta}
              </div>
              <div style={{
                display: 'inline-block', padding: '13px 34px', borderRadius: 10,
                backgroundColor: 'white', color: '#7e22ce', fontWeight: 800, fontSize: 16,
              }}>
                Votar ahora →
              </div>
              <div style={{ fontSize: 12, opacity: 0.85, marginTop: 12 }}>
                Tu voto es secreto
              </div>
            </div>
          </a>
        )}

        {/* BIENVENIDA */}
        <div style={{
          backgroundColor: 'white', borderRadius: 12, padding: '12px 16px',
          marginBottom: 16, boxShadow: '0 1px 6px rgba(0,0,0,0.06)',
          borderLeft: `4px solid ${verde}`,
          display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
        }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: verde, flex: 1, minWidth: 140 }}>
            👋 Hola, {nombre.split(' ')[0]}
          </div>
          {['director', 'jefe_estudios', 'secretario'].includes(rolGestion) && (
            <div style={{ fontSize: 11.5, backgroundColor: '#e8f5e9', color: verde, padding: '3px 10px', borderRadius: 20, fontWeight: 700, whiteSpace: 'nowrap' }}>
              {rolGestion === 'director' ? '👔 Director/a' :
               rolGestion === 'jefe_estudios' ? '📋 Jefe/a de Estudios' : '📁 Secretario/a'}
            </div>
          )}
          {roles.includes('jefe_departamento') && (
            <div style={{ fontSize: 11.5, backgroundColor: '#e8f5e9', color: verde, padding: '3px 10px', borderRadius: 20, fontWeight: 700, whiteSpace: 'nowrap' }}>
              📂 Jefe/a de Departamento
            </div>
          )}
        </div>

        {/* BUSCADOR (petición de José María, 03/12/2026) */}
        <Buscador color={verde} seccion="Módulos" />

        {/* BARRA MI HORARIO */}
        <div style={{
          backgroundColor: 'white', borderRadius: 12, padding: '12px 16px',
          marginBottom: 16, boxShadow: '0 1px 6px rgba(0,0,0,0.06)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          border: '1.5px solid #ccfbf1',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 20 }}>🕐</span>
            <span style={{ fontWeight: 700, fontSize: 14, color: '#0f766e' }}>Mi Horario</span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <a href="/horario?vista=hoy" style={{
              padding: '7px 14px', borderRadius: 8,
              backgroundColor: '#f0fdfa', border: '1.5px solid #5eead4',
              color: '#0f766e', textDecoration: 'none',
              fontSize: 12, fontWeight: 700,
            }}>
              📅 Hoy
            </a>
            <a href="/horario" style={{
              padding: '7px 14px', borderRadius: 8,
              backgroundColor: '#0f766e', border: '1.5px solid #0f766e',
              color: 'white', textDecoration: 'none',
              fontSize: 12, fontWeight: 700,
            }}>
              📋 Semana
            </a>
          </div>
        </div>

        {/* TAREAS PENDIENTES según el perfil (petición de José María).
            La hoja de servicios va aquí dentro: antes era un aviso aparte. */}
        <TareasPendientes />

        {/* MÓDULOS */}
        <div style={{ fontSize: 13, fontWeight: 700, color: '#888', marginBottom: 12, textTransform: 'uppercase', letterSpacing: 1 }}>
          Módulos disponibles
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 14 }}>
          {modulosVisibles.map(m => {
            const acceso = tieneAcceso(m);
            const colorActivo = m.color || verde;
            const bgActivo = m.bg || '#f0fdf4';
            const borderActivo = m.border || '#a7f3d0';
            return (
            <div
              key={m.id}
              onClick={() => m.disponible && acceso && (window.location.href = m.href)}
              style={{
                backgroundColor: m.disponible && acceso ? bgActivo : '#fafafa',
                borderRadius: 14, padding: 20,
                boxShadow: m.disponible && acceso ? `0 3px 12px ${borderActivo}60` : '0 1px 4px rgba(0,0,0,0.06)',
                cursor: m.disponible && acceso ? 'pointer' : 'default',
                opacity: m.disponible ? 1 : 0.55,
                border: `2px solid ${m.disponible && acceso ? borderActivo : '#e5e7eb'}`,
                transition: 'all 0.15s',
                position: 'relative',
              }}
            >
              <div style={{
                width: 52, height: 52, borderRadius: 14,
                backgroundColor: m.disponible && acceso ? `${borderActivo}50` : '#f0f0f0',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 26, marginBottom: 12,
              }}>{m.emoji}</div>
              <div style={{ fontWeight: 800, fontSize: 15, color: m.disponible && acceso ? colorActivo : '#aaa', marginBottom: 4 }}>
                {m.titulo}
              </div>
              <div style={{ fontSize: 12, color: m.disponible && acceso ? `${colorActivo}99` : '#ccc', lineHeight: 1.4 }}>
                {m.id === 'autorizaciones' && esTutor ? 'Consulta autorizaciones y gestiona las de tu tutoría' : m.descripcion}
              </div>
              {!m.disponible && (
                <div style={{
                  position: 'absolute', top: 12, right: 12,
                  fontSize: 11, backgroundColor: '#f0f0f0', color: '#999',
                  padding: '2px 8px', borderRadius: 10, fontWeight: 600
                }}>Próximo</div>
              )}
              {m.disponible && !tieneAcceso(m) && (
                <div style={{ position: 'absolute', top: 12, right: 12, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                  <span style={{ fontSize: 16 }}>🔒</span>
                  <span style={{ fontSize: 10, backgroundColor: '#f3f4f6', color: '#999', padding: '2px 7px', borderRadius: 8, fontWeight: 600, whiteSpace: 'nowrap' }}>
                    {m.soloJefeDepartamento ? 'Solo Jefes Dpto.' : 'Sin acceso'}
                  </span>
                </div>
              )}
              {m.disponible && acceso && (
                <div style={{ marginTop: 12, fontSize: 12, color: colorActivo, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                  Acceder →
                  {m.id === 'autorizaciones' && esTutor && (
                    <span style={{ fontSize: 10, backgroundColor: `${borderActivo}60`, color: colorActivo, padding: '2px 8px', borderRadius: 10, fontWeight: 700 }}>Tutor</span>
                  )}
                </div>
              )}
            </div>
            );
          })}
        </div>


      </div>
    </div>
  );
}
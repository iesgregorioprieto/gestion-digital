/**
 * PRESUPUESTOS Y ERASMUS — datos comunes a las pantallas y a la API
 *
 * El secretario apunta en GECE, el Cuadro de Mandos genera un archivo y se
 * sube en Gestión → Presupuestos y Erasmus. Cada jefe de departamento ve
 * solo lo suyo y los coordinadores de Erasmus, los proyectos. En APrieto
 * no se apunta, edita ni borra ningún gasto: GECE es la única fuente.
 *
 * ── INTERRUPTOR ─────────────────────────────────────────────────────
 * Mientras PRESUPUESTOS_ABIERTO sea false, el módulo está EN PRUEBAS:
 *   · Entran el equipo directivo y los jefes de departamento o
 *     coordinadores de Erasmus que tengan marcada en su ficha la casilla
 *     «Prueba de Presupuestos» (lo comprueba el servidor).
 *   · A los demás no les aparece en el panel ni en el buscador.
 * Para abrirlo a todos los jefes y coordinadores, basta con poner true aquí.
 */
import { DEPARTAMENTOS, DEPARTAMENTOS_FP, SECTOR_EE } from '@/lib/sectores';
import { ROL_ERASMUS, ROL_PRUEBA_PRESUPUESTOS } from '@/lib/sesion';

export const PRESUPUESTOS_ABIERTO = false;

/** ¿Puede entrar por ser jefe/a o coordinador/a? (el equipo directivo entra siempre) */
export function presupuestosAbiertoPara(roles) {
  const r = Array.isArray(roles) ? roles : [];
  return (r.includes('jefe_departamento') || r.includes(ROL_ERASMUS))
    && (PRESUPUESTOS_ABIERTO || r.includes(ROL_PRUEBA_PRESUPUESTOS));
}

/** Grupo de GECE → departamento del portal. Se puede cambiar al subir el archivo. */
const POR_GRUPO = {
  1: 'Administración', 2: 'Informática', 3: 'TMV', 4: SECTOR_EE, 5: 'Industrias Alimentarias',
  6: 'Comercio', 7: 'Matemáticas', 8: 'Física y Química', 9: 'Dibujo/Plástica',
  10: 'Ciencias Naturales/Biología', 11: 'Lengua y Literatura', 12: 'Geografía e Historia',
  13: 'Inglés', 14: 'Francés', 15: 'Clásicas', 16: 'Tecnología', 17: 'Orientación',
  18: 'Filosofía', 19: 'Educación Física', 21: 'Música', 22: 'FOL', 30: 'Hostelería',
  45: SECTOR_EE, 46: SECTOR_EE,
};

const limpia = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();

/** Departamento del portal que corresponde a esa línea, o '' si no se sabe */
export function departamentoDe(clave, nombre) {
  return POR_GRUPO[clave] || DEPARTAMENTOS.find(d => limpia(d) === limpia(nombre)) || '';
}

/** 'fp' | 'secundaria' | '' (línea sin departamento asignado) */
export function etapaDe(departamento) {
  if (!departamento) return '';
  return DEPARTAMENTOS_FP.includes(departamento) || departamento === 'ACT Agrarias' ? 'fp' : 'secundaria';
}

/**
 * Año de un proyecto Erasmus. GECE no lo da aparte: se toma del nombre
 * («2024-1-ES01…», «Erasmus 24-25»), si no de la nota y, si tampoco, de su
 * primer movimiento. null = no se sabe.
 */
export function anioProyecto(p) {
  for (const t of [p.nombre, p.nota]) {
    const largo = String(t || '').match(/(?<!\d)20[1-4]\d(?!\d)/);
    if (largo) return Number(largo[0]);
    const corto = String(t || '').match(/(?<!\d)([1-4]\d)\s?[-/]\s?([1-4]\d)(?![\d]|[-/]\d)/);
    if (corto && Number(corto[2]) > Number(corto[1]) && Number(corto[2]) - Number(corto[1]) <= 3) return 2000 + Number(corto[1]);
  }
  const primero = (p.movimientos || []).map(m => m.fecha).filter(Boolean).sort()[0];
  return primero ? Number(primero.slice(0, 4)) : null;
}

/** Proyectos (con su 'anio') agrupados por año, el más reciente primero */
export function porAnios(proyectos) {
  const grupos = new Map();
  for (const p of proyectos) grupos.set(p.anio || 0, [...(grupos.get(p.anio || 0) || []), p]);
  return [...grupos].sort((a, b) => b[0] - a[0])
    .map(([anio, lista]) => ({ anio, titulo: anio ? String(anio) : 'Sin año', lista }));
}

export const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
/** Lo que queda. Los proyectos no llevan presupuesto: ingresos − gastos */
export const queda = f => r2(Number(f.presupuesto || 0) + Number(f.ingresado) - Number(f.gastado));

export const euros = n => {
  const v = r2(n), [e, d] = Math.abs(v).toFixed(2).split('.');
  return `${v < 0 ? '−' : ''}${e.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${d} €`;
};
export const fechaES = f => f ? String(f).slice(0, 10).split('-').reverse().join('/') : '';

/** «Datos de GECE del 15/12/2026, con gastos hasta el 30/11/2026» */
export const textoDatos = f => f?.exportado
  ? `Datos de GECE del ${fechaES(f.exportado)}${f.datos_hasta ? `, con gastos hasta el ${fechaES(f.datos_hasta)}` : ''}` : '';

/** Movimientos por orden de fecha, cada uno con lo que quedaba después */
export function conSaldo(f) {
  let saldo = r2(f.presupuesto);
  return [...(f.movimientos || [])]
    .sort((x, y) => x.fecha.localeCompare(y.fecha) || (x.apunte || 0) - (y.apunte || 0))
    .map(m => { saldo = r2(saldo + Number(m.ingreso) - Number(m.gasto)); return { ...m, saldo }; });
}

/** Fecha que existe de verdad (el 31/02 no vale) */
const fechaBien = f => typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f)
  && !Number.isNaN(Date.parse(`${f}T00:00:00Z`)) && new Date(`${f}T00:00:00Z`).toISOString().slice(0, 10) === f;
const importe = v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e7;

/**
 * Comprueba el archivo del Cuadro de Mandos y lo devuelve limpio, con los
 * totales calculados aquí. Lanza un error con un mensaje claro si no vale.
 * Lo usan la pantalla (para la vista previa) y el servidor (antes de guardar).
 *
 * En lo que devuelve, departamentos o proyectos = null significa «no viene:
 * no se toca lo que haya guardado». Una lista vacía cuenta como que no viene.
 */
export function leerArchivo(a) {
  const mal = m => { throw Object.assign(new Error(m), { status: 400 }); };
  if (!a || typeof a !== 'object' || a.tipo !== 'presupuestos-aprieto') {
    mal('Este archivo no es el de presupuestos. Descárgalo en el Cuadro de Mandos: «Archivo para APrieto».');
  }
  if (a.version !== 2) mal('El archivo es de otra versión del Cuadro de Mandos.');
  if (!Number.isInteger(a.anio) || a.anio < 2020 || a.anio > 2100) mal('El año del archivo no es correcto.');
  if (!fechaBien(a.exportado)) mal('Falta la fecha de la exportación de GECE o no es correcta.');
  if (a.hasta && !fechaBien(a.hasta)) mal('La fecha del último gasto no es correcta.');
  if (!Array.isArray(a.departamentos) || (a.proyectos !== null && !Array.isArray(a.proyectos))) {
    mal('El archivo está incompleto o dañado. Vuelve a descargarlo en el Cuadro de Mandos.');
  }
  if (a.departamentos.length > 60 || (a.proyectos || []).length > 200) mal('El archivo trae demasiados departamentos o proyectos.');

  function leerLista(lista, que, anio) {
    const vistas = new Set();
    return lista.map(d => {
      const clave = String(d?.clave ?? '').trim(), nombre = String(d?.nombre ?? '').trim().slice(0, 200);
      if (!/^[a-z0-9]{1,12}$/i.test(clave) || !nombre) mal(`Hay un ${que} sin nombre o sin clave en el archivo.`);
      if (vistas.has(clave)) mal(`El ${que} «${nombre}» está repetido.`);
      vistas.add(clave);
      if (!Array.isArray(d.movimientos) || d.movimientos.length > 5000) mal(`Los movimientos de «${nombre}» no son correctos.`);
      const movimientos = d.movimientos.map(m => {
        if (!fechaBien(m?.fecha) || !importe(m.ingreso ?? 0) || !importe(m.gasto ?? 0)) mal(`Hay un movimiento incorrecto en «${nombre}».`);
        if (anio && !m.fecha.startsWith(`${anio}-`)) mal(`«${nombre}» trae movimientos que no son de ${anio}.`);
        return { fecha: m.fecha, apunte: Number(m.apunte) || null, concepto: String(m.concepto || '').trim().slice(0, 300), ingreso: r2(m.ingreso), gasto: r2(m.gasto) };
      });
      return {
        clave, nombre, movimientos,
        ingresado: r2(movimientos.reduce((s, m) => s + m.ingreso, 0)),
        gastado: r2(movimientos.reduce((s, m) => s + m.gasto, 0)),
      };
    });
  }

  const departamentos = leerLista(a.departamentos, 'departamento', a.anio).map((d, i) => {
    const p = a.departamentos[i].presupuesto;
    if (!importe(p) || p < 0) mal(`El presupuesto de «${d.nombre}» no es correcto.`);
    return { ...d, presupuesto: r2(p) };
  });
  const proyectos = leerLista(a.proyectos || [], 'proyecto').map((p, i) => ({ ...p, nota: String(a.proyectos[i].nota || '').trim().slice(0, 500) }));
  if (!departamentos.length && !proyectos.length) mal('El archivo no trae ni departamentos ni proyectos.');

  return {
    anio: a.anio, exportado: a.exportado, hasta: a.hasta || null,
    // Solo se da por bueno que NO lleva nombres si el archivo lo dice claramente
    conNombres: proyectos.length > 0 && a.conceptosCompletos !== false,
    departamentos: departamentos.length ? departamentos : null,
    proyectos: proyectos.length ? proyectos : null,
  };
}

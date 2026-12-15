-- ════════════════════════════════════════════════════════════════════
-- PRESUPUESTOS Y ERASMUS · tablas y guardado
--
--   presupuestos_dptos  · una fila por año y línea de departamento
--   erasmus_proyectos   · una fila por proyecto (grupo de GECE)
--
-- Los datos salen del archivo del Cuadro de Mandos (apuntes de GECE).
-- Cada carga sustituye a la anterior: los departamentos, solo los de ese
-- año; los proyectos, todos.
--
-- Igual que el resto del portal: sin permisos para la clave pública.
-- Todo se lee y escribe desde el servidor (clave de servicio).
--
-- Se ejecuta UNA VEZ en Supabase → SQL Editor → Run. Si se ejecuta dos
-- veces no pasa nada: no borra ni cambia lo que ya haya guardado.
-- ════════════════════════════════════════════════════════════════════

-- 1) Departamentos
CREATE TABLE IF NOT EXISTS presupuestos_dptos (
  id            text PRIMARY KEY,               -- '2026-3' (año-clave), sirve para la copia de seguridad
  anio          smallint NOT NULL CHECK (anio BETWEEN 2020 AND 2100),
  clave         text     NOT NULL,              -- grupo de GECE: '3' = Automoción… ('x1', 'x2' si se creó a mano)
  nombre        text     NOT NULL,              -- nombre en el Cuadro de Mandos
  departamento  text,                           -- valor de DEPARTAMENTOS (lib/sectores.js); NULL = no lo ve ningún jefe
  presupuesto   numeric(12,2) NOT NULL DEFAULT 0,
  ingresado     numeric(12,2) NOT NULL DEFAULT 0,
  gastado       numeric(12,2) NOT NULL DEFAULT 0,
  movimientos   jsonb    NOT NULL DEFAULT '[]'::jsonb,   -- [{fecha, apunte, concepto, ingreso, gasto}]
  datos_hasta   date,                           -- fecha del último gasto apuntado
  exportado     date     NOT NULL,              -- fecha de la exportación de GECE
  subido_por    uuid,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (anio, clave)
);
CREATE INDEX IF NOT EXISTS presupuestos_dptos_dep_idx ON presupuestos_dptos (departamento, anio);

-- 2) Proyectos Erasmus
CREATE TABLE IF NOT EXISTS erasmus_proyectos (
  id            text PRIMARY KEY,               -- la clave: grupo de GECE
  nombre        text     NOT NULL,
  nota          text     NOT NULL DEFAULT '',
  ingresado     numeric(12,2) NOT NULL DEFAULT 0,
  gastado       numeric(12,2) NOT NULL DEFAULT 0,
  movimientos   jsonb    NOT NULL DEFAULT '[]'::jsonb,   -- de todos los años del proyecto
  datos_hasta   date,
  exportado     date     NOT NULL,
  subido_por    uuid,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- 3) Cerradas a la clave pública
ALTER TABLE presupuestos_dptos ENABLE ROW LEVEL SECURITY;
ALTER TABLE erasmus_proyectos  ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON presupuestos_dptos, erasmus_proyectos FROM anon, authenticated;
GRANT  ALL ON presupuestos_dptos, erasmus_proyectos TO service_role;

-- 4) Guardar una carga: todo o nada. Si algo falla a mitad, se queda lo
--    que había. NULL (o una lista vacía) = esa parte no se toca.
CREATE OR REPLACE FUNCTION presupuestos_guardar(p_anio int, p_dptos jsonb, p_proyectos jsonb)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF jsonb_typeof(p_dptos) = 'array' AND p_dptos <> '[]'::jsonb THEN
    DELETE FROM presupuestos_dptos WHERE anio = p_anio;
    INSERT INTO presupuestos_dptos (id, anio, clave, nombre, departamento, presupuesto, ingresado, gastado, movimientos, datos_hasta, exportado, subido_por)
    SELECT p_anio || '-' || f.clave, p_anio, f.clave, f.nombre, f.departamento, f.presupuesto, f.ingresado, f.gastado, f.movimientos, f.datos_hasta, f.exportado, f.subido_por
    FROM jsonb_populate_recordset(NULL::presupuestos_dptos, p_dptos) f;
  END IF;

  IF jsonb_typeof(p_proyectos) = 'array' AND p_proyectos <> '[]'::jsonb THEN
    DELETE FROM erasmus_proyectos WHERE id <> '';
    INSERT INTO erasmus_proyectos (id, nombre, nota, ingresado, gastado, movimientos, datos_hasta, exportado, subido_por)
    SELECT f.id, f.nombre, f.nota, f.ingresado, f.gastado, f.movimientos, f.datos_hasta, f.exportado, f.subido_por
    FROM jsonb_populate_recordset(NULL::erasmus_proyectos, p_proyectos) f;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION presupuestos_guardar(int, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION presupuestos_guardar(int, jsonb, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';

-- Comprobación: deben salir las dos tablas
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public' AND table_name IN ('presupuestos_dptos', 'erasmus_proyectos')
ORDER BY table_name;

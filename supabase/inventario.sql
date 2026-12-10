-- ════════════════════════════════════════════════════════════════════
-- INVENTARIO DEL CENTRO · tablas
--
-- Dos tablas:
--   · inventario_bienes      → cada bien de cada inventario (Libro de Inventario)
--   · inventario_revisiones  → la revisión anual: una fila por bien y curso
--
-- La revisión de cada curso se guarda aparte, así que el historial queda
-- solo: al empezar un curso nuevo no hay que borrar nada.
--
-- Igual que el resto del portal: sin permisos para la clave pública.
-- Todo se lee y escribe desde el servidor (clave de servicio).
--
-- Se ejecuta UNA VEZ en Supabase → SQL Editor → Run.
-- Después, las 4 partes de inventario_02_datos (en orden).
-- ════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS inventario_bienes (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  inventario     text     NOT NULL,             -- 'Mantenimiento de Vehículos', 'Aula ATECA'…
  departamento   text,                          -- valor de DEPARTAMENTOS (lib/sectores.js); NULL = lo gestiona Secretaría
  hoja           smallint NOT NULL CHECK (hoja BETWEEN 1 AND 8),
                 -- 1 Bibliografía · 2 Equipos informáticos y sonido · 3 Mobiliario
                 -- 4 Maquinaria y equipos · 5 Material diverso · 6 Productos elaborados
                 -- 7 Otros · 8 Material de laboratorio
  orden          integer  NOT NULL,             -- Nº de orden dentro de su inventario y hoja
  denominacion   text     NOT NULL,
  dependencia    text,                          -- aula, taller, almacén…
  cantidad       numeric  NOT NULL DEFAULT 1 CHECK (cantidad >= 0),
  fecha_alta     date,
  anio_alta      smallint,                      -- cuando el inventario antiguo solo tenía el año
  fecha_baja     date,
  motivo_baja    text,
  cantidad_baja  numeric  CHECK (cantidad_baja IS NULL OR cantidad_baja >= 0),
  quedan         numeric  GENERATED ALWAYS AS (cantidad - COALESCE(cantidad_baja, 0)) STORED,
  observaciones  text,
  creado_por     uuid,                          -- profesor que dio el alta desde el portal (NULL = importado)
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS inventario_bienes_dep_idx ON inventario_bienes (departamento);
CREATE INDEX IF NOT EXISTS inventario_bienes_inv_idx ON inventario_bienes (inventario, hoja, orden);

CREATE TABLE IF NOT EXISTS inventario_revisiones (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  bien_id          bigint NOT NULL REFERENCES inventario_bienes (id) ON DELETE CASCADE,
  curso            text   NOT NULL,             -- mismo formato que config_centro.curso
  estado           text   NOT NULL CHECK (estado IN ('correcto', 'averiado', 'baja', 'no_esta', 'traspasado')),
  destino          text,                        -- solo si estado = 'traspasado': adónde ha ido
  profesor_id      uuid,
  profesor_nombre  text,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bien_id, curso),
  CHECK (estado <> 'traspasado' OR COALESCE(btrim(destino), '') <> '')
);

CREATE INDEX IF NOT EXISTS inventario_revisiones_curso_idx ON inventario_revisiones (curso);

-- Sin permisos para la clave pública (como el resto del portal)
REVOKE ALL ON inventario_bienes, inventario_revisiones FROM anon, authenticated;

-- Comprobación: deben salir las dos tablas
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public' AND table_name LIKE 'inventario_%'
ORDER BY table_name;

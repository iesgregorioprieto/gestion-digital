-- ════════════════════════════════════════════════════════════════════
-- INVENTARIO · revisiones por año natural (como la contabilidad)
--
-- Cada año hay UNA revisión abierta («2026»). Jefes de departamento y
-- responsables de aulas marcan sobre ella todo el año. En diciembre,
-- Secretaría la cierra desde Gestión:
--   · se guarda una foto de todo el inventario con su revisión
--     (inventario_archivo), para el informe a la Delegación;
--   · la revisión queda cerrada (nadie la puede tocar);
--   · se abre sola la del año siguiente («2027»).
-- El inventario (altas, bajas, traspasos) no se para nunca.
--
-- Se ejecuta UNA VEZ en Supabase → SQL Editor → Run,
-- después de inventario_01_tablas.sql y los datos.
-- ════════════════════════════════════════════════════════════════════

-- 1) Las revisiones: una abierta como mucho
CREATE TABLE IF NOT EXISTS inventario_campanas (
  id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre              text NOT NULL UNIQUE,          -- '2026', '2027'…
  abierta             boolean NOT NULL DEFAULT true,
  abierta_at          timestamptz NOT NULL DEFAULT now(),
  cerrada_at          timestamptz,
  cerrada_por         uuid,
  cerrada_por_nombre  text
);
CREATE UNIQUE INDEX IF NOT EXISTS inventario_campanas_una_abierta
  ON inventario_campanas (abierta) WHERE abierta;

-- 2) La foto de cada cierre: cada bien tal como estaba, con su revisión
CREATE TABLE IF NOT EXISTS inventario_archivo (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  campana        text NOT NULL,
  bien_id        bigint,
  inventario     text NOT NULL,
  departamento   text,
  hoja           smallint,
  orden          integer,
  denominacion   text,
  dependencia    text,
  cantidad       numeric,
  fecha_alta     date,
  anio_alta      smallint,
  fecha_baja     date,
  motivo_baja    text,
  cantidad_baja  numeric,
  quedan         numeric,
  observaciones  text,
  estado         text,          -- revisión de ese año (NULL = sin revisar)
  destino        text,
  revisado_por   text
);
CREATE INDEX IF NOT EXISTS inventario_archivo_campana_idx ON inventario_archivo (campana, inventario, hoja, orden);

-- 3) Cerrar una revisión: todo o nada
CREATE OR REPLACE FUNCTION inventario_cerrar(p_nombre text, p_profesor uuid, p_profesor_nombre text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id bigint;
  v_siguiente text;
BEGIN
  SELECT id INTO v_id FROM inventario_campanas
  WHERE nombre = p_nombre AND abierta
  FOR UPDATE;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'La revisión % no está abierta', p_nombre;
  END IF;

  INSERT INTO inventario_archivo (campana, bien_id, inventario, departamento, hoja, orden, denominacion,
    dependencia, cantidad, fecha_alta, anio_alta, fecha_baja, motivo_baja, cantidad_baja, quedan,
    observaciones, estado, destino, revisado_por)
  SELECT p_nombre, b.id, b.inventario, b.departamento, b.hoja, b.orden, b.denominacion,
    b.dependencia, b.cantidad, b.fecha_alta, b.anio_alta, b.fecha_baja, b.motivo_baja, b.cantidad_baja, b.quedan,
    b.observaciones, r.estado, r.destino, r.profesor_nombre
  FROM inventario_bienes b
  LEFT JOIN inventario_revisiones r ON r.bien_id = b.id AND r.curso = p_nombre;

  UPDATE inventario_campanas
  SET abierta = false, cerrada_at = now(), cerrada_por = p_profesor, cerrada_por_nombre = p_profesor_nombre
  WHERE id = v_id;

  v_siguiente := CASE WHEN p_nombre ~ '^\d{4}$' THEN (p_nombre::int + 1)::text
                      ELSE extract(year FROM now())::int::text END;
  INSERT INTO inventario_campanas (nombre, abierta) VALUES (v_siguiente, true);

  RETURN v_siguiente;
END;
$$;

-- Sin permisos para la clave pública (como el resto del portal)
REVOKE ALL ON inventario_campanas, inventario_archivo FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION inventario_cerrar(text, uuid, text) FROM PUBLIC, anon, authenticated;

-- 4) Abrir la primera revisión: la de este año
INSERT INTO inventario_campanas (nombre, abierta) VALUES ('2026', true)
ON CONFLICT (nombre) DO NOTHING;

-- Las marcas hechas en pruebas con el nombre del curso pasan a la revisión 2026
UPDATE inventario_revisiones SET curso = '2026' WHERE curso <> '2026'
  AND NOT EXISTS (SELECT 1 FROM inventario_campanas c WHERE c.nombre = inventario_revisiones.curso);

-- Comprobación: debe salir «2026 · abierta»
SELECT nombre, CASE WHEN abierta THEN 'abierta' ELSE 'cerrada' END AS estado FROM inventario_campanas ORDER BY nombre;

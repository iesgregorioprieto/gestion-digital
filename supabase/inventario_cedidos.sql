-- ════════════════════════════════════════════════════════════════════
-- INVENTARIO · bienes cedidos (no son propiedad del centro)
--
-- Ej.: hornos de Cocina cedidos por una empresa. Se inventarían y se
-- revisan cada año igual que los demás, pero:
--   · van marcados «🤝 Cedido por …»;
--   · no van en el Libro de Inventario del centro, sino en un anexo aparte;
--   · cuando se devuelven, constan como «Devuelto al cedente», no como baja
--     por deterioro.
--
-- Se ejecuta UNA VEZ en Supabase → SQL Editor → Run, después de
-- inventario_revisiones_anuales.sql. Se puede repetir sin problema.
-- ════════════════════════════════════════════════════════════════════

-- 1) Bienes: propiedad y datos de la cesión
ALTER TABLE inventario_bienes
  ADD COLUMN IF NOT EXISTS propiedad     text NOT NULL DEFAULT 'propio',
  ADD COLUMN IF NOT EXISTS cedente       text,
  ADD COLUMN IF NOT EXISTS cesion_desde  date,
  ADD COLUMN IF NOT EXISTS cesion_hasta  date;

DO $$ BEGIN
  ALTER TABLE inventario_bienes ADD CONSTRAINT inventario_bienes_propiedad_chk
    CHECK (propiedad IN ('propio', 'cedido'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE inventario_bienes ADD CONSTRAINT inventario_bienes_cedente_chk
    CHECK (propiedad = 'propio' OR coalesce(trim(cedente), '') <> '');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2) Las revisiones archivadas guardan también la propiedad
ALTER TABLE inventario_archivo
  ADD COLUMN IF NOT EXISTS propiedad     text,
  ADD COLUMN IF NOT EXISTS cedente       text,
  ADD COLUMN IF NOT EXISTS cesion_desde  date,
  ADD COLUMN IF NOT EXISTS cesion_hasta  date;

-- 3) El cierre copia también esos datos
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
    observaciones, estado, destino, revisado_por, propiedad, cedente, cesion_desde, cesion_hasta)
  SELECT p_nombre, b.id, b.inventario, b.departamento, b.hoja, b.orden, b.denominacion,
    b.dependencia, b.cantidad, b.fecha_alta, b.anio_alta, b.fecha_baja, b.motivo_baja, b.cantidad_baja, b.quedan,
    b.observaciones, r.estado, r.destino, r.profesor_nombre, b.propiedad, b.cedente, b.cesion_desde, b.cesion_hasta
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

REVOKE EXECUTE ON FUNCTION inventario_cerrar(text, uuid, text) FROM PUBLIC, anon, authenticated;

-- Comprobación: todos los bienes cargados salen como «propio»
SELECT propiedad, count(*) FROM inventario_bienes GROUP BY propiedad;

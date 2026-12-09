-- ════════════════════════════════════════════════════════════════════
-- PLANOS: ampliación (sugerencia #263 de José María y silbatos, dic. 2026)
--  · planos_subidos: planos que el equipo directivo sube desde la app
--  · plano_tipos:    tipos de componente nuevos creados desde la app
--  · Los puntos que se marcaron como «Otro» son silbatos de emergencia
--    (Luis Javier, 09/12/2026): pasan al tipo nuevo «silbato».
-- Las marcas sobre las fotos (p. ej. cada magnetotérmico de un cuadro)
-- van dentro de la columna fotos de plano_puntos: no necesitan tabla.
-- Se ejecuta UNA VEZ en Supabase → SQL Editor → Run.
-- ════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS planos_subidos (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo      text NOT NULL,                 -- «Edificio H · planta baja»
  corto       text NOT NULL,                 -- texto de la pestaña: «H · baja»
  url         text NOT NULL,                 -- imagen en el almacén privado planos-fotos
  ancho       integer NOT NULL CHECK (ancho > 0),
  alto        integer NOT NULL CHECK (alto > 0),
  creado_por  uuid,
  creado_en   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS plano_tipos (
  id          text PRIMARY KEY,              -- 'x_detector_humo' (siempre empieza por x_)
  label       text NOT NULL,                 -- «Detector de humo»
  emoji       text NOT NULL,
  color       text NOT NULL,                 -- '#0ea5e9'
  creado_por  uuid,
  creado_en   timestamptz NOT NULL DEFAULT now()
);

-- ─── PERMISOS: el navegador no ve nada; todo pasa por /api/planos ───
ALTER TABLE planos_subidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE plano_tipos    ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON planos_subidos, plano_tipos FROM anon, authenticated;
GRANT  ALL ON planos_subidos, plano_tipos TO service_role;

-- ─── Los «Otro» de ahora son silbatos ───
UPDATE plano_puntos SET tipo = 'silbato' WHERE tipo = 'otro';

-- ─── COMPROBACIÓN: las dos tablas (0 filas) y los silbatos con su plano ───
SELECT 'planos_subidos' AS tabla, count(*) FROM planos_subidos
UNION ALL SELECT 'plano_tipos', count(*) FROM plano_tipos
UNION ALL SELECT 'silbatos', count(*) FROM plano_puntos WHERE tipo = 'silbato'
UNION ALL SELECT 'otros (deben ser 0)', count(*) FROM plano_puntos WHERE tipo = 'otro';

-- ════════════════════════════════════════════════════════════════════
-- PLANOS DEL CENTRO (petición de José María, dic. 2026)
-- Puntos marcados sobre los planos: cuadros eléctricos, llaves de paso,
-- extintores… Solo los ve el equipo directivo; todo pasa por /api/planos.
-- Los planos (dibujos) van en el código; aquí solo los puntos.
-- Se ejecuta UNA VEZ en Supabase → SQL Editor → Run.
-- ════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS plano_puntos (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plano           text NOT NULL,                 -- 'emplazamiento', luego cada edificio y planta
  tipo            text NOT NULL,                 -- cuadro_electrico, llave_agua… (lib/planos.js)
  nombre          text NOT NULL,                 -- «Cuadro B-2»
  controla        text,                          -- «Aulas B101 a B110 y taller»
  observaciones   text,
  x               numeric NOT NULL CHECK (x >= 0 AND x <= 1),   -- posición en el plano, de 0 a 1
  y               numeric NOT NULL CHECK (y >= 0 AND y <= 1),
  fotos           jsonb NOT NULL DEFAULT '[]',   -- [{ url, nombre }]
  revisado        date,                          -- última revisión
  creado_por      uuid,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  actualizado_por uuid,
  actualizado_en  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS plano_puntos_plano ON plano_puntos (plano);

-- ─── PERMISOS: el navegador no ve nada; todo pasa por /api/planos ───
ALTER TABLE plano_puntos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON plano_puntos FROM anon, authenticated;
GRANT  ALL ON plano_puntos TO service_role;

-- ─── FOTOS: almacén PRIVADO (se abren con enlace de 60 segundos) ───
INSERT INTO storage.buckets (id, name, public)
VALUES ('planos-fotos', 'planos-fotos', false)
ON CONFLICT (id) DO NOTHING;

-- ─── COMPROBACIÓN: debe salir la tabla con 0 filas y el almacén privado ───
SELECT 'plano_puntos' AS tabla, count(*) AS filas FROM plano_puntos;
SELECT id, public FROM storage.buckets WHERE id = 'planos-fotos';

-- ════════════════════════════════════════════════════════════════════
-- AVISOS CON IMÁGENES
-- Los avisos de /gestion/comunicaciones pueden llevar hasta 6 imágenes
-- (capturas, carteles). Se guardan las direcciones en 'imagenes'.
-- Se ejecuta UNA VEZ en Supabase → SQL Editor → Run.
-- ════════════════════════════════════════════════════════════════════
ALTER TABLE comunicaciones ADD COLUMN IF NOT EXISTS imagenes jsonb;

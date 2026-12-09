-- ════════════════════════════════════════════════════════════════════
-- SALIDAS CORTAS DEL CENTRO (sugerencia #265 de Alberto Trujillo)
--
-- El profesor que sale un rato durante la jornada (compras para el
-- taller, visita a empresa / FP Dual, otras) lo marca al salir y al
-- volver. Lo ven su jefe de departamento y el equipo directivo.
--
-- No es una ausencia: no genera guardias ni va a la Delegación. Si la
-- salida coincide con una hora de clase o de guardia, la app no la deja
-- registrar aquí y le lleva a Ausencias.
--
-- Se ejecuta UNA VEZ en Supabase → SQL Editor → Run.
-- ════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS salidas_centro (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at            timestamptz NOT NULL DEFAULT now(),
  curso_academico       text,

  profesor_id           uuid NOT NULL,
  departamento          text,

  tipo                  text NOT NULL
                        CHECK (tipo IN ('aprovisionamiento', 'empresa_dual', 'varias')),
  fecha                 date NOT NULL,
  hora_salida           time NOT NULL,
  duracion_min          integer NOT NULL CHECK (duracion_min BETWEEN 5 AND 480),
  hora_vuelta_prevista  time,
  hora_vuelta_real      time,
  observaciones         text,

  estado                text NOT NULL DEFAULT 'fuera'
                        CHECK (estado IN ('fuera', 'vuelto', 'anulada'))
);

CREATE INDEX IF NOT EXISTS salidas_centro_profesor_idx ON salidas_centro (profesor_id);
CREATE INDEX IF NOT EXISTS salidas_centro_fecha_idx    ON salidas_centro (fecha);
CREATE INDEX IF NOT EXISTS salidas_centro_dpto_idx     ON salidas_centro (departamento);

-- Cerrada al navegador: todo pasa por /api/salidas
ALTER TABLE salidas_centro ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON salidas_centro FROM PUBLIC, anon, authenticated;
GRANT  ALL ON salidas_centro TO service_role;

-- ── Ampliación (9 dic. 2026, a petición de Alberto Trujillo) ──
-- Se puede salir en hora de clase si se queda un profesor acompañante
-- con el grupo. Se guarda quién y en qué horas.
ALTER TABLE salidas_centro ADD COLUMN IF NOT EXISTS acompanante_id uuid;
ALTER TABLE salidas_centro ADD COLUMN IF NOT EXISTS horas_clase    jsonb;

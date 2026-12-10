-- ════════════════════════════════════════════════════════════════════
-- ACCIDENTES DE TRABAJO (petición #269 de María Luz Navas, PRL)
--
-- Partes de accidente o incidente. Pieza 2: profesorado. El profesor (o
-- un compañero en su nombre) rellena los datos que pide PRL y María Luz
-- los pasa a ACÉRCATE. La tabla ya admite también al alumnado en
-- formación dual (tipo 'alumno'), que será la pieza 3.
--
-- Son datos personales y de salud: tabla cerrada al navegador (todo pasa
-- por /api/accidentes) y fotos en un almacén privado.
--
-- Se ejecuta UNA VEZ en Supabase → SQL Editor → Run.
-- ════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS accidentes (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at         timestamptz NOT NULL DEFAULT now(),
  curso_academico    text,
  creado_por         uuid NOT NULL,              -- quien rellena el parte

  tipo               text NOT NULL DEFAULT 'profesor'
                     CHECK (tipo IN ('profesor', 'alumno')),
  clase              text NOT NULL DEFAULT 'accidente'
                     CHECK (clase IN ('accidente', 'incidente')),
  grave              boolean NOT NULL DEFAULT false,  -- grave, muy grave, mortal o >4 afectados

  -- Persona accidentada
  profesor_id        uuid,                       -- si es profesor
  regimen            text CHECK (regimen IN ('muface', 'solimat')),
  nombre             text NOT NULL,
  dni                text,
  departamento       text,
  antiguedad_centro  integer,
  telefono           text,

  -- Qué pasó
  fecha              date NOT NULL,
  hora               time NOT NULL,
  lugar              text NOT NULL,
  descripcion        text NOT NULL,

  -- Asistencia
  asistencia         text NOT NULL DEFAULT 'ninguna'
                     CHECK (asistencia IN ('ninguna', 'mutua', 'muface', 'seguridad_social', 'emergencias')),
  centro_asistencia  text,
  baja               text NOT NULL DEFAULT 'no_se'
                     CHECK (baja IN ('si', 'no', 'no_se')),

  fotos              jsonb NOT NULL DEFAULT '[]'::jsonb,  -- rutas en el almacén accidentes-fotos
  detalles           jsonb NOT NULL DEFAULT '{}'::jsonb,  -- datos del Delt@ del alumnado (pieza 3)

  -- Gestión (PRL / equipo directivo)
  estado             text NOT NULL DEFAULT 'comunicado'
                     CHECK (estado IN ('comunicado', 'registrado', 'cerrado', 'anulado')),
  registrado_at      timestamptz,                -- cuándo se pasó a ACÉRCATE (o Delt@)
  notas_gestion      text,
  gestionado_por     uuid,
  gestionado_at      timestamptz
);

CREATE INDEX IF NOT EXISTS accidentes_fecha_idx    ON accidentes (fecha);
CREATE INDEX IF NOT EXISTS accidentes_estado_idx   ON accidentes (estado);
CREATE INDEX IF NOT EXISTS accidentes_creador_idx  ON accidentes (creado_por);
CREATE INDEX IF NOT EXISTS accidentes_profesor_idx ON accidentes (profesor_id);

-- Cerrada al navegador: todo pasa por /api/accidentes
ALTER TABLE accidentes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON accidentes FROM PUBLIC, anon, authenticated;
GRANT  ALL ON accidentes TO service_role;

-- Almacén PRIVADO para las fotos (solo se sirven con enlaces temporales
-- desde /api/accidentes, a PRL, equipo directivo y quien hizo el parte)
INSERT INTO storage.buckets (id, name, public)
VALUES ('accidentes-fotos', 'accidentes-fotos', false)
ON CONFLICT (id) DO UPDATE SET public = false;

-- Comprobación: debe salir una fila con public = false
SELECT id, public FROM storage.buckets WHERE id = 'accidentes-fotos';

-- ── Ampliación (10 dic. 2026): documentos para tutores de dual ──
-- Volante firmado y sellado y protocolo de Solimat. Almacén PRIVADO: el
-- repositorio es público y estos archivos no pueden ir en él. Después de
-- ejecutar esto, subir a mano los dos PDF a Storage → accidentes-docs con
-- estos nombres exactos:
--   volante-asistencia-solimat-dual.pdf
--   protocolo-solimat-alumnado-practicas-2026-2027.pdf
INSERT INTO storage.buckets (id, name, public)
VALUES ('accidentes-docs', 'accidentes-docs', false)
ON CONFLICT (id) DO UPDATE SET public = false;

SELECT id, public FROM storage.buckets WHERE id = 'accidentes-docs';

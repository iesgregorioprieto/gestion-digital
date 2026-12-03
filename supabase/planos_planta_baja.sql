-- ════════════════════════════════════════════════════════════════════
-- PLANOS: planta baja de A, B y C (PDF «Planos aulas», dic. 2026)
-- Extintores, cuadros eléctricos y salidas de emergencia sacados del plano.
-- Se puede repetir sin duplicar. Supabase → SQL Editor → Run.
-- ════════════════════════════════════════════════════════════════════
DELETE FROM plano_puntos WHERE plano IN ('emplazamiento', 'A0');

INSERT INTO plano_puntos (plano, tipo, nombre, observaciones, x, y)
SELECT * FROM (VALUES
  ('PB', 'cuadro_electrico', 'Cuadro eléctrico junto a A017', 'Del plano de evacuación. Revisar y completar.', 0.1817, 0.5896),
  ('PB', 'cuadro_electrico', 'Cuadro eléctrico junto a A030', 'Del plano de evacuación. Revisar y completar.', 0.4742, 0.4483),
  ('PB', 'cuadro_electrico', 'Cuadro eléctrico junto a A050', 'Del plano de evacuación. Revisar y completar.', 0.6052, 0.7106),
  ('PB', 'cuadro_electrico', 'Cuadro eléctrico junto a B007', 'Del plano de evacuación. Revisar y completar.', 0.7693, 0.3403),
  ('PB', 'cuadro_electrico', 'Cuadro eléctrico junto a B010', 'Del plano de evacuación. Revisar y completar.', 0.6311, 0.2911),
  ('PB', 'cuadro_electrico', 'Cuadro eléctrico junto a C013', 'Del plano de evacuación. Revisar y completar.', 0.3502, 0.9325),
  ('PB', 'extintor', 'Extintor junto a A001', 'Del plano de evacuación. Revisar y completar.', 0.5387, 0.6663),
  ('PB', 'extintor', 'Extintor junto a A006', 'Del plano de evacuación. Revisar y completar.', 0.4055, 0.6674),
  ('PB', 'extintor', 'Extintor junto a A012', 'Del plano de evacuación. Revisar y completar.', 0.283, 0.6684),
  ('PB', 'extintor', 'Extintor junto a A014', 'Del plano de evacuación. Revisar y completar.', 0.1772, 0.6335),
  ('PB', 'extintor', 'Extintor junto a A033', 'Del plano de evacuación. Revisar y completar.', 0.5055, 0.3977),
  ('PB', 'extintor', 'Extintor junto a A041', 'Del plano de evacuación. Revisar y completar.', 0.3475, 0.3977),
  ('PB', 'extintor', 'Extintor junto a A042', 'Del plano de evacuación. Revisar y completar.', 0.4216, 0.314),
  ('PB', 'extintor', 'Extintor junto a B005', 'Del plano de evacuación. Revisar y completar.', 0.8972, 0.3184),
  ('PB', 'extintor', 'Extintor junto a B006', 'Del plano de evacuación. Revisar y completar.', 0.8464, 0.3188),
  ('PB', 'extintor', 'Extintor junto a B008', 'Del plano de evacuación. Revisar y completar.', 0.7242, 0.2769),
  ('PB', 'extintor', 'Extintor junto a B008', 'Del plano de evacuación. Revisar y completar.', 0.7693, 0.354),
  ('PB', 'extintor', 'Extintor junto a B008', 'Del plano de evacuación. Revisar y completar.', 0.7524, 0.3845),
  ('PB', 'extintor', 'Extintor junto a B012', 'Del plano de evacuación. Revisar y completar.', 0.5437, 0.2901),
  ('PB', 'extintor', 'Extintor junto a C006', 'Del plano de evacuación. Revisar y completar.', 0.3895, 0.8439),
  ('PB', 'extintor', 'Extintor junto a C015', 'Del plano de evacuación. Revisar y completar.', 0.4128, 0.9381),
  ('PB', 'salida', 'Salida de emergencia junto a A002', 'Del plano de evacuación. Revisar y completar.', 0.5007, 0.6767),
  ('PB', 'salida', 'Salida de emergencia junto a A002', 'Del plano de evacuación. Revisar y completar.', 0.4785, 0.6871),
  ('PB', 'salida', 'Salida de emergencia junto a A004', 'Del plano de evacuación. Revisar y completar.', 0.4525, 0.6659),
  ('PB', 'salida', 'Salida de emergencia junto a A004', 'Del plano de evacuación. Revisar y completar.', 0.4252, 0.6873),
  ('PB', 'salida', 'Salida de emergencia junto a A007', 'Del plano de evacuación. Revisar y completar.', 0.4284, 0.6546),
  ('PB', 'salida', 'Salida de emergencia junto a A008', 'Del plano de evacuación. Revisar y completar.', 0.3767, 0.6877),
  ('PB', 'salida', 'Salida de emergencia junto a A009', 'Del plano de evacuación. Revisar y completar.', 0.3542, 0.6553),
  ('PB', 'salida', 'Salida de emergencia junto a A010', 'Del plano de evacuación. Revisar y completar.', 0.3122, 0.6668),
  ('PB', 'salida', 'Salida de emergencia junto a A010', 'Del plano de evacuación. Revisar y completar.', 0.33, 0.6879),
  ('PB', 'salida', 'Salida de emergencia junto a A012', 'Del plano de evacuación. Revisar y completar.', 0.274, 0.6455),
  ('PB', 'salida', 'Salida de emergencia junto a A013', 'Del plano de evacuación. Revisar y completar.', 0.2947, 0.6319),
  ('PB', 'salida', 'Salida de emergencia junto a A014', 'Del plano de evacuación. Revisar y completar.', 0.1873, 0.6462),
  ('PB', 'salida', 'Salida de emergencia junto a A015', 'Del plano de evacuación. Revisar y completar.', 0.208, 0.6146),
  ('PB', 'salida', 'Salida de emergencia junto a A016', 'Del plano de evacuación. Revisar y completar.', 0.1629, 0.6432),
  ('PB', 'salida', 'Salida de emergencia junto a A017', 'Del plano de evacuación. Revisar y completar.', 0.1632, 0.6146),
  ('PB', 'salida', 'Salida de emergencia junto a A030', 'Del plano de evacuación. Revisar y completar.', 0.4983, 0.41),
  ('PB', 'salida', 'Salida de emergencia junto a A031', 'Del plano de evacuación. Revisar y completar.', 0.5383, 0.3851),
  ('PB', 'salida', 'Salida de emergencia junto a A032', 'Del plano de evacuación. Revisar y completar.', 0.3987, 0.4212),
  ('PB', 'salida', 'Salida de emergencia junto a A033', 'Del plano de evacuación. Revisar y completar.', 0.4984, 0.3851),
  ('PB', 'salida', 'Salida de emergencia junto a A034', 'Del plano de evacuación. Revisar y completar.', 0.3386, 0.4108),
  ('PB', 'salida', 'Salida de emergencia junto a A035', 'Del plano de evacuación. Revisar y completar.', 0.4733, 0.3853),
  ('PB', 'salida', 'Salida de emergencia junto a A036', 'Del plano de evacuación. Revisar y completar.', 0.306, 0.4275),
  ('PB', 'salida', 'Salida de emergencia junto a A037', 'Del plano de evacuación. Revisar y completar.', 0.4283, 0.3851),
  ('PB', 'salida', 'Salida de emergencia junto a A037', 'Del plano de evacuación. Revisar y completar.', 0.4391, 0.397),
  ('PB', 'salida', 'Salida de emergencia junto a A039', 'Del plano de evacuación. Revisar y completar.', 0.3881, 0.3855),
  ('PB', 'salida', 'Salida de emergencia junto a A041', 'Del plano de evacuación. Revisar y completar.', 0.3463, 0.3861),
  ('PB', 'salida', 'Salida de emergencia junto a A042', 'Del plano de evacuación. Revisar y completar.', 0.4338, 0.3015),
  ('PB', 'salida', 'Salida de emergencia junto a A043', 'Del plano de evacuación. Revisar y completar.', 0.2798, 0.3964),
  ('PB', 'salida', 'Salida de emergencia junto a A044', 'Del plano de evacuación. Revisar y completar.', 0.3729, 0.3013),
  ('PB', 'salida', 'Salida de emergencia junto a A050', 'Del plano de evacuación. Revisar y completar.', 0.6172, 0.6784),
  ('PB', 'salida', 'Salida de emergencia junto a A051', 'Del plano de evacuación. Revisar y completar.', 0.5833, 0.6663),
  ('PB', 'salida', 'Salida de emergencia junto a A052', 'Del plano de evacuación. Revisar y completar.', 0.5517, 0.6138),
  ('PB', 'salida', 'Salida de emergencia junto a B005', 'Del plano de evacuación. Revisar y completar.', 0.8889, 0.307),
  ('PB', 'salida', 'Salida de emergencia junto a B006', 'Del plano de evacuación. Revisar y completar.', 0.8317, 0.3068),
  ('PB', 'salida', 'Salida de emergencia junto a B007', 'Del plano de evacuación. Revisar y completar.', 0.7488, 0.2767),
  ('PB', 'salida', 'Salida de emergencia junto a B009', 'Del plano de evacuación. Revisar y completar.', 0.5765, 0.2779),
  ('PB', 'salida', 'Salida de emergencia junto a B010', 'Del plano de evacuación. Revisar y completar.', 0.6661, 0.3331),
  ('PB', 'salida', 'Salida de emergencia junto a B012', 'Del plano de evacuación. Revisar y completar.', 0.5424, 0.271),
  ('PB', 'salida', 'Salida de emergencia junto a C006', 'Del plano de evacuación. Revisar y completar.', 0.3854, 0.8315),
  ('PB', 'salida', 'Salida de emergencia junto a C012', 'Del plano de evacuación. Revisar y completar.', 0.4193, 0.8443),
  ('PB', 'salida', 'Salida de emergencia junto a C013', 'Del plano de evacuación. Revisar y completar.', 0.371, 0.9752)
) AS v(plano, tipo, nombre, observaciones, x, y)
WHERE NOT EXISTS (SELECT 1 FROM plano_puntos WHERE plano = 'PB');

-- ─── COMPROBACIÓN: PB → 15 extintores, 6 cuadros, 41 salidas ───
SELECT plano, tipo, count(*) FROM plano_puntos GROUP BY plano, tipo ORDER BY plano, tipo;

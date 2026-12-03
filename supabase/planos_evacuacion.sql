-- ════════════════════════════════════════════════════════════════════
-- PLANOS: puntos tomados de los planos de evacuación (dic. 2026)
-- Extintores, cuadros eléctricos, mangueras y aulas coordinadoras de las
-- plantas 1ª y 2ª del edificio A, en la posición exacta del plano.
-- 1) Borra los puntos de prueba del plano viejo de 2007 (ya no existe).
-- 2) Carga los puntos. Se puede ejecutar una sola vez: si se repite,
--    no duplica (comprueba que la planta no tenga ya puntos de evacuación).
-- Se ejecuta en Supabase → SQL Editor → Run.
-- ════════════════════════════════════════════════════════════════════
DELETE FROM plano_puntos WHERE plano = 'emplazamiento';

INSERT INTO plano_puntos (plano, tipo, nombre, observaciones, x, y)
SELECT * FROM (VALUES
  ('A1', 'bie', 'Manguera (BIE) junto a A109', 'Del plano de evacuación. Revisar y completar.', 0.643, 0.7402),
  ('A1', 'coordinadora', 'Aula coordinadora junto a A107', 'Del plano de evacuación. Revisar y completar.', 0.7518, 0.7245),
  ('A1', 'coordinadora', 'Aula coordinadora junto a A117', 'Del plano de evacuación. Revisar y completar.', 0.4098, 0.7245),
  ('A1', 'coordinadora', 'Aula coordinadora junto a A123', 'Del plano de evacuación. Revisar y completar.', 0.3239, 0.6513),
  ('A1', 'coordinadora', 'Aula coordinadora junto a A126', 'Del plano de evacuación. Revisar y completar.', 0.1712, 0.694),
  ('A1', 'coordinadora', 'Aula coordinadora junto a A130', 'Del plano de evacuación. Revisar y completar.', 0.4072, 0.2786),
  ('A1', 'coordinadora', 'Aula coordinadora junto a A132', 'Del plano de evacuación. Revisar y completar.', 0.4269, 0.4768),
  ('A1', 'coordinadora', 'Aula coordinadora junto a A140', 'Del plano de evacuación. Revisar y completar.', 0.7354, 0.2907),
  ('A1', 'coordinadora', 'Aula coordinadora junto a A142', 'Del plano de evacuación. Revisar y completar.', 0.7193, 0.1637),
  ('A1', 'cuadro_electrico', 'Cuadro eléctrico junto a A105', 'Del plano de evacuación. Revisar y completar.', 0.785, 0.7445),
  ('A1', 'cuadro_electrico', 'Cuadro eléctrico junto a A120', 'Del plano de evacuación. Revisar y completar.', 0.3495, 0.6912),
  ('A1', 'cuadro_electrico', 'Cuadro eléctrico junto a A121', 'Del plano de evacuación. Revisar y completar.', 0.4062, 0.5602),
  ('A1', 'cuadro_electrico', 'Cuadro eléctrico junto a A142', 'Del plano de evacuación. Revisar y completar.', 0.6952, 0.1025),
  ('A1', 'extintor', 'Extintor junto a A104', 'Del plano de evacuación. Revisar y completar.', 0.7858, 0.7714),
  ('A1', 'extintor', 'Extintor junto a A109', 'Del plano de evacuación. Revisar y completar.', 0.6922, 0.7405),
  ('A1', 'extintor', 'Extintor junto a A113', 'Del plano de evacuación. Revisar y completar.', 0.5404, 0.7405),
  ('A1', 'extintor', 'Extintor junto a A122', 'Del plano de evacuación. Revisar y completar.', 0.2544, 0.6661),
  ('A1', 'extintor', 'Extintor junto a A131', 'Del plano de evacuación. Revisar y completar.', 0.41, 0.2959),
  ('A1', 'extintor', 'Extintor junto a A132', 'Del plano de evacuación. Revisar y completar.', 0.3702, 0.5215),
  ('A1', 'extintor', 'Extintor junto a A140', 'Del plano de evacuación. Revisar y completar.', 0.7131, 0.2959),
  ('A1', 'extintor', 'Extintor junto a A142', 'Del plano de evacuación. Revisar y completar.', 0.7234, 0.1355),
  ('A2', 'bie', 'Manguera (BIE) junto a A203', 'Del plano de evacuación. Revisar y completar.', 0.6894, 0.6534),
  ('A2', 'coordinadora', 'Aula coordinadora junto a A201', 'Del plano de evacuación. Revisar y completar.', 0.7503, 0.6328),
  ('A2', 'coordinadora', 'Aula coordinadora junto a A206', 'Del plano de evacuación. Revisar y completar.', 0.4575, 0.6918),
  ('A2', 'coordinadora', 'Aula coordinadora junto a A223', 'Del plano de evacuación. Revisar y completar.', 0.298, 0.5645),
  ('A2', 'coordinadora', 'Aula coordinadora junto a A224', 'Del plano de evacuación. Revisar y completar.', 0.1774, 0.6017),
  ('A2', 'cuadro_electrico', 'Cuadro eléctrico junto a A200', 'Del plano de evacuación. Revisar y completar.', 0.8018, 0.6592),
  ('A2', 'cuadro_electrico', 'Cuadro eléctrico junto a A220', 'Del plano de evacuación. Revisar y completar.', 0.3782, 0.6731),
  ('A2', 'extintor', 'Extintor junto a A200', 'Del plano de evacuación. Revisar y completar.', 0.8132, 0.6443),
  ('A2', 'extintor', 'Extintor junto a A200', 'Del plano de evacuación. Revisar y completar.', 0.891, 0.6443),
  ('A2', 'extintor', 'Extintor junto a A200', 'Del plano de evacuación. Revisar y completar.', 0.7973, 0.7399),
  ('A2', 'extintor', 'Extintor junto a A200', 'Del plano de evacuación. Revisar y completar.', 0.8132, 0.8555),
  ('A2', 'extintor', 'Extintor junto a A200', 'Del plano de evacuación. Revisar y completar.', 0.891, 0.8555),
  ('A2', 'extintor', 'Extintor junto a A203', 'Del plano de evacuación. Revisar y completar.', 0.7178, 0.6534),
  ('A2', 'extintor', 'Extintor junto a A220', 'Del plano de evacuación. Revisar y completar.', 0.3903, 0.6728),
  ('A2', 'extintor', 'Extintor junto a A222', 'Del plano de evacuación. Revisar y completar.', 0.2664, 0.5881)
) AS v(plano, tipo, nombre, observaciones, x, y)
WHERE NOT EXISTS (
  SELECT 1 FROM plano_puntos WHERE observaciones = 'Del plano de evacuación. Revisar y completar.'
);

-- ─── COMPROBACIÓN: planta 1ª 21 puntos, planta 2ª 15 ───
SELECT plano, tipo, count(*) FROM plano_puntos GROUP BY plano, tipo ORDER BY plano, tipo;

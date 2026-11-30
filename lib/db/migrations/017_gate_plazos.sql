CREATE TABLE gate_plazos (
  gate_code TEXT PRIMARY KEY CHECK (gate_code IN ('G0', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7')),
  dias_habiles INTEGER NOT NULL CHECK (dias_habiles BETWEEN 1 AND 20),
  updated_by TEXT,
  updated_at TEXT
);

CREATE TABLE dias_inhabiles (
  fecha TEXT PRIMARY KEY,
  motivo TEXT,
  updated_by TEXT,
  updated_at TEXT
);

INSERT INTO gate_plazos (gate_code, dias_habiles, updated_by, updated_at)
VALUES
  ('G0', 1, NULL, NULL),
  ('G1', 5, NULL, NULL),
  ('G2', 2, NULL, NULL),
  ('G3', 2, NULL, NULL),
  ('G4', 6, NULL, NULL),
  ('G5', 2, NULL, NULL),
  ('G6', 2, NULL, NULL),
  ('G7', 2, NULL, NULL);

WITH RECURSIVE dias(fecha) AS (
  VALUES('2026-01-01')
  UNION ALL
  SELECT date(fecha, '+1 day') FROM dias WHERE fecha < '2027-12-31'
),
festivos(fecha, motivo) AS (
  SELECT fecha,
    CASE
      WHEN substr(fecha, 6) = '01-01' THEN 'Descanso obligatorio'
      WHEN substr(fecha, 6) = '05-01' THEN 'Descanso obligatorio'
      WHEN substr(fecha, 6) = '09-16' THEN 'Descanso obligatorio'
      WHEN substr(fecha, 6) = '12-25' THEN 'Descanso obligatorio'
      WHEN substr(fecha, 6, 3) = '02-' AND cast(substr(fecha, 9, 2) AS INTEGER) <= 7
           AND strftime('%w', fecha) = '1' THEN 'Descanso obligatorio'
      WHEN substr(fecha, 6, 3) = '03-' AND cast(substr(fecha, 9, 2) AS INTEGER) BETWEEN 15 AND 21
           AND strftime('%w', fecha) = '1' THEN 'Descanso obligatorio'
      WHEN substr(fecha, 6, 3) = '11-' AND cast(substr(fecha, 9, 2) AS INTEGER) BETWEEN 15 AND 21
           AND strftime('%w', fecha) = '1' THEN 'Descanso obligatorio'
      ELSE NULL
    END
  FROM dias
)
INSERT OR IGNORE INTO dias_inhabiles (fecha, motivo, updated_by, updated_at)
SELECT fecha, motivo, NULL, NULL FROM festivos WHERE motivo IS NOT NULL;

ALTER TABLE gates ADD COLUMN inicio_at TEXT;
ALTER TABLE gates ADD COLUMN plazo_dias_habiles INTEGER;

UPDATE gates
SET inicio_at = CASE
  WHEN gate_code = 'G0' THEN (
    SELECT created_at FROM expedientes WHERE expedientes.id = gates.expediente_id
  )
  WHEN reopened_at IS NOT NULL THEN reopened_at
  ELSE (
    SELECT closed_at FROM gates AS anterior
    WHERE anterior.expediente_id = gates.expediente_id
      AND anterior.gate_code = 'G' || CAST(CAST(substr(gates.gate_code, 2) AS INTEGER) - 1 AS TEXT)
  )
END,
plazo_dias_habiles = CASE
  WHEN status = 'abierto' THEN (
    SELECT dias_habiles FROM gate_plazos WHERE gate_plazos.gate_code = gates.gate_code
  )
  ELSE NULL
END;

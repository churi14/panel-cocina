-- ════════════════════════════════════════════════════════════
-- Costos fijos del mes (Admin → Costos → Planilla)
-- Correr una vez en Supabase SQL Editor.
-- tipo: 'servicio' (luz, gas, alquiler…), 'sueldo' (un sueldo por renglón) o 'unidades' (unidades vendidas al mes, una sola fila).
-- ════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS costos_fijos (
  id          text PRIMARY KEY,
  tipo        text NOT NULL CHECK (tipo IN ('servicio', 'sueldo', 'unidades')),
  nombre      text NOT NULL DEFAULT '',
  monto       numeric NOT NULL DEFAULT 0,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE costos_fijos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "costos_fijos_all" ON costos_fijos;
CREATE POLICY "costos_fijos_all" ON costos_fijos
  FOR ALL USING (true) WITH CHECK (true);

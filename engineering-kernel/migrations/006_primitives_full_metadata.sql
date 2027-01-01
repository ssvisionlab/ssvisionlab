-- SSVISIONLAB Full Metadata for Level-0 Primitives (100% DB-Driven /api/catalog)
-- Extends public.component_definitions so primitives carry the same rich metadata
-- as official ICs (part_number, description, schematic_meta, physical_meta, limits_meta,
-- sort_order, is_active). Idempotent and safe to run repeatedly.

ALTER TABLE public.component_definitions
    ADD COLUMN IF NOT EXISTS part_number    TEXT    NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS description    TEXT    NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS schematic_meta JSONB   NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS physical_meta  JSONB   NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS limits_meta    JSONB   NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS sort_order     INTEGER NOT NULL DEFAULT 100,
    ADD COLUMN IF NOT EXISTS is_active      BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_component_definitions_active_sort
    ON public.component_definitions (is_active, sort_order, display_name);

-- Backfill rich metadata for all Level-0 primitives (idempotent).
INSERT INTO public.component_definitions (
    id, display_name, category, behavior_key, ports_json, default_params, param_schema,
    part_number, description, schematic_meta, physical_meta, limits_meta, sort_order, is_active, updated_at
)
VALUES
(
    'resistor', 'Resistor', 'passive', 'resistor',
    '[{"name":"1","direction":"inout","side":"left","order":0},{"name":"2","direction":"inout","side":"right","order":0}]'::jsonb,
    '{"resistance":1000,"powerRatingW":0.25}'::jsonb,
    '{"resistance":{"type":"number","min":0.001,"max":1000000000,"unit":"Ω"},"powerRatingW":{"type":"number","min":0.01,"max":1000,"unit":"W"}}'::jsonb,
    '', 'Axial linear resistor obeying Ohm''s Law (V = I·R).',
    '{"shape":"symbol"}'::jsonb, '{"package":"AXIAL-0.4","pinCount":2}'::jsonb, '{"maxPowerMw":250,"maxVoltageV":250}'::jsonb, 10, true, NOW()
),
(
    'potentiometer', 'Potentiometer', 'passive', 'potentiometer',
    '[{"name":"1","direction":"inout","side":"left","order":0},{"name":"W","direction":"inout","side":"top","order":0},{"name":"2","direction":"inout","side":"right","order":0}]'::jsonb,
    '{"resistance":10000,"wiper":0.5,"powerRatingW":0.25}'::jsonb,
    '{"resistance":{"type":"number","min":1,"max":10000000,"unit":"Ω"},"wiper":{"type":"number","min":0,"max":1},"powerRatingW":{"type":"number","min":0.01,"max":100,"unit":"W"}}'::jsonb,
    '', '3-terminal variable resistor divider with adjustable wiper (0..1).',
    '{"shape":"symbol"}'::jsonb, '{"package":"TRIM-3","pinCount":3}'::jsonb, '{"maxPowerMw":250,"maxVoltageV":200}'::jsonb, 12, true, NOW()
),
(
    'capacitor', 'Capacitor', 'passive', 'capacitor',
    '[{"name":"1","direction":"inout","side":"left","order":0},{"name":"2","direction":"inout","side":"right","order":0}]'::jsonb,
    '{"capacitance":1e-7,"esr":0.05}'::jsonb,
    '{"capacitance":{"type":"number","min":1e-15,"max":10,"unit":"F"},"esr":{"type":"number","min":0,"max":1000,"unit":"Ω"}}'::jsonb,
    '', 'Linear capacitor with optional parasitic ESR.',
    '{"shape":"symbol"}'::jsonb, '{"package":"RADIAL-0.2","pinCount":2}'::jsonb, '{"maxVoltageV":50}'::jsonb, 20, true, NOW()
),
(
    'inductor', 'Inductor', 'passive', 'inductor',
    '[{"name":"1","direction":"inout","side":"left","order":0},{"name":"2","direction":"inout","side":"right","order":0}]'::jsonb,
    '{"inductance":0.001,"dcResistance":0.2}'::jsonb,
    '{"inductance":{"type":"number","min":1e-12,"max":100,"unit":"H"},"dcResistance":{"type":"number","min":0,"max":10000,"unit":"Ω"}}'::jsonb,
    '', 'Linear inductor with optional DC winding resistance (DCR).',
    '{"shape":"symbol"}'::jsonb, '{"package":"AXIAL-0.4","pinCount":2}'::jsonb, '{"maxCurrentMa":1000}'::jsonb, 22, true, NOW()
),
(
    'fuse', 'Fuse', 'passive', 'fuse',
    '[{"name":"1","direction":"inout","side":"left","order":0},{"name":"2","direction":"inout","side":"right","order":0}]'::jsonb,
    '{"rating":1.0}'::jsonb,
    '{"rating":{"type":"number","min":0.001,"max":1000,"unit":"A"}}'::jsonb,
    '', 'Overcurrent protection fuse that opens when |I| > rating.',
    '{"shape":"symbol"}'::jsonb, '{"package":"AXIAL-0.4","pinCount":2}'::jsonb, '{"maxCurrentMa":1000}'::jsonb, 24, true, NOW()
),
(
    'diode', 'Diode', 'semiconductor', 'diode',
    '[{"name":"A","direction":"inout","side":"left","order":0},{"name":"K","direction":"inout","side":"right","order":0}]'::jsonb,
    '{"vf":0.7,"rOn":10.0,"powerRatingW":0.5}'::jsonb,
    '{"vf":{"type":"number","min":0.05,"max":5,"unit":"V"},"rOn":{"type":"number","min":0.01,"max":1000,"unit":"Ω"}}'::jsonb,
    '1N4148', 'Small-signal silicon switching diode (Vf ≈ 0.7V).',
    '{"shape":"symbol"}'::jsonb, '{"package":"DO-35","pinCount":2}'::jsonb, '{"maxCurrentMa":300,"maxVoltageV":100,"maxPowerMw":500}'::jsonb, 30, true, NOW()
),
(
    'zener_diode', 'Zener Diode', 'semiconductor', 'zener_diode',
    '[{"name":"A","direction":"inout","side":"left","order":0},{"name":"K","direction":"inout","side":"right","order":0}]'::jsonb,
    '{"vf":0.7,"vz":5.1,"rOn":10.0,"powerRatingW":0.5}'::jsonb,
    '{"vf":{"type":"number","min":0.05,"max":5,"unit":"V"},"vz":{"type":"number","min":1,"max":200,"unit":"V"},"rOn":{"type":"number","min":0.01,"max":1000,"unit":"Ω"}}'::jsonb,
    '1N4733A', 'Voltage-clamping Zener diode (default Vz = 5.1V).',
    '{"shape":"symbol"}'::jsonb, '{"package":"DO-41","pinCount":2}'::jsonb, '{"maxPowerMw":500}'::jsonb, 32, true, NOW()
),
(
    'led', 'LED', 'semiconductor', 'led',
    '[{"name":"A","direction":"inout","side":"left","order":0},{"name":"K","direction":"inout","side":"right","order":0}]'::jsonb,
    '{"vf":2.0,"rOn":15.0,"powerRatingW":0.1}'::jsonb,
    '{"vf":{"type":"number","min":1.2,"max":4.5,"unit":"V"},"rOn":{"type":"number","min":0.1,"max":1000,"unit":"Ω"}}'::jsonb,
    '', 'Light-emitting diode (use a current-limiting resistor; max ~25mA).',
    '{"shape":"symbol"}'::jsonb, '{"package":"T-1 3/4 (5mm)","pinCount":2}'::jsonb, '{"maxCurrentMa":25,"maxPowerMw":100}'::jsonb, 34, true, NOW()
),
(
    'bjt_npn', 'BJT NPN', 'semiconductor', 'bjt_npn',
    '[{"name":"B","direction":"in","side":"left","order":0},{"name":"C","direction":"inout","side":"top","order":0},{"name":"E","direction":"inout","side":"bottom","order":0}]'::jsonb,
    '{"beta":100,"vbe":0.7,"vceSat":0.2,"active":true}'::jsonb,
    '{"beta":{"type":"number","min":10,"max":1000},"vbe":{"type":"number","min":0.4,"max":1.2,"unit":"V"},"active":{"type":"boolean"}}'::jsonb,
    '2N2222', 'General-purpose NPN bipolar junction transistor.',
    '{"shape":"symbol"}'::jsonb, '{"package":"TO-92","pinCount":3}'::jsonb, '{"maxCurrentMa":600,"maxVoltageV":40,"maxPowerMw":625}'::jsonb, 40, true, NOW()
),
(
    'bjt_pnp', 'BJT PNP', 'semiconductor', 'bjt_pnp',
    '[{"name":"B","direction":"in","side":"left","order":0},{"name":"E","direction":"inout","side":"top","order":0},{"name":"C","direction":"inout","side":"bottom","order":0}]'::jsonb,
    '{"beta":100,"vbe":0.7,"vceSat":0.2,"active":true}'::jsonb,
    '{"beta":{"type":"number","min":10,"max":1000},"vbe":{"type":"number","min":0.4,"max":1.2,"unit":"V"},"active":{"type":"boolean"}}'::jsonb,
    '2N2907', 'General-purpose PNP bipolar junction transistor.',
    '{"shape":"symbol"}'::jsonb, '{"package":"TO-92","pinCount":3}'::jsonb, '{"maxCurrentMa":600,"maxVoltageV":60,"maxPowerMw":625}'::jsonb, 42, true, NOW()
),
(
    'mosfet_n', 'NMOS Transistor', 'semiconductor', 'mosfet_n',
    '[{"name":"G","direction":"in","side":"left","order":0},{"name":"D","direction":"inout","side":"top","order":0},{"name":"S","direction":"inout","side":"bottom","order":0}]'::jsonb,
    '{"vth":1.5,"rdsOn":50.0,"active":false}'::jsonb,
    '{"vth":{"type":"number","min":0.2,"max":10,"unit":"V"},"rdsOn":{"type":"number","min":0.001,"max":10000,"unit":"Ω"},"active":{"type":"boolean"}}'::jsonb,
    '2N7000', 'N-channel enhancement-mode MOSFET.',
    '{"shape":"symbol"}'::jsonb, '{"package":"TO-92","pinCount":3}'::jsonb, '{"maxCurrentMa":200,"maxVoltageV":60,"maxPowerMw":400}'::jsonb, 44, true, NOW()
),
(
    'mosfet_p', 'PMOS Transistor', 'semiconductor', 'mosfet_p',
    '[{"name":"G","direction":"in","side":"left","order":0},{"name":"S","direction":"inout","side":"top","order":0},{"name":"D","direction":"inout","side":"bottom","order":0}]'::jsonb,
    '{"vth":-1.5,"rdsOn":50.0,"active":false}'::jsonb,
    '{"vth":{"type":"number","min":-10,"max":-0.2,"unit":"V"},"rdsOn":{"type":"number","min":0.001,"max":10000,"unit":"Ω"},"active":{"type":"boolean"}}'::jsonb,
    'BS250', 'P-channel enhancement-mode MOSFET.',
    '{"shape":"symbol"}'::jsonb, '{"package":"TO-92","pinCount":3}'::jsonb, '{"maxCurrentMa":250,"maxVoltageV":45,"maxPowerMw":830}'::jsonb, 46, true, NOW()
),
(
    'spst_switch', 'SPST Switch', 'switch', 'spst_switch',
    '[{"name":"1","direction":"inout","side":"left","order":0},{"name":"2","direction":"inout","side":"right","order":0}]'::jsonb,
    '{"closed":false}'::jsonb,
    '{"closed":{"type":"boolean"}}'::jsonb,
    '', 'Single-pole single-throw toggle switch.',
    '{"shape":"symbol"}'::jsonb, '{"package":"TH-2","pinCount":2}'::jsonb, '{"maxCurrentMa":1000,"maxVoltageV":30}'::jsonb, 50, true, NOW()
),
(
    'dc_voltage', 'DC Voltage Source', 'source', 'dc_voltage',
    '[{"name":"POS","direction":"out","side":"top","order":0},{"name":"NEG","direction":"out","side":"bottom","order":0}]'::jsonb,
    '{"voltage":5.0,"internalResistance":0.1}'::jsonb,
    '{"voltage":{"type":"number","min":-1000,"max":1000,"unit":"V"},"internalResistance":{"type":"number","min":0,"max":10000,"unit":"Ω"}}'::jsonb,
    '', 'Ideal or real-world DC voltage source with optional internal resistance.',
    '{"shape":"symbol"}'::jsonb, '{"package":"SOURCE","pinCount":2}'::jsonb, '{"maxVoltageV":1000}'::jsonb, 60, true, NOW()
),
(
    'dc_current', 'DC Current Source', 'source', 'dc_current',
    '[{"name":"POS","direction":"out","side":"top","order":0},{"name":"NEG","direction":"out","side":"bottom","order":0}]'::jsonb,
    '{"current":0.01}'::jsonb,
    '{"current":{"type":"number","min":-100,"max":100,"unit":"A"}}'::jsonb,
    '', 'Constant DC current source.',
    '{"shape":"symbol"}'::jsonb, '{"package":"SOURCE","pinCount":2}'::jsonb, '{"maxCurrentMa":10000}'::jsonb, 62, true, NOW()
),
(
    'function_generator', 'Function Generator', 'source', 'function_generator',
    '[{"name":"POS","direction":"out","side":"top","order":0},{"name":"NEG","direction":"out","side":"bottom","order":0}]'::jsonb,
    '{"waveform":"sine","amplitude":5.0,"freq_hz":1000.0,"dc_offset":0.0,"phase_deg":0.0,"duty_cycle":0.5}'::jsonb,
    '{"amplitude":{"type":"number","min":0,"max":1000,"unit":"V"},"freq_hz":{"type":"number","min":0.001,"max":10000000,"unit":"Hz"}}'::jsonb,
    '', 'Multi-waveform signal generator (sine, square, triangle, sawtooth, pulse).',
    '{"shape":"symbol"}'::jsonb, '{"package":"INSTRUMENT","pinCount":2}'::jsonb, '{"maxVoltageV":1000}'::jsonb, 64, true, NOW()
),
(
    'digital_clock', 'Digital Clock', 'source', 'digital_clock',
    '[{"name":"OUT","direction":"out","side":"right","order":0},{"name":"GND","direction":"inout","side":"bottom","order":0}]'::jsonb,
    '{"freq_hz":1000.0,"duty_cycle":0.5,"v_high":5.0,"v_low":0.0}'::jsonb,
    '{"freq_hz":{"type":"number","min":0.001,"max":10000000,"unit":"Hz"},"duty_cycle":{"type":"number","min":0.01,"max":0.99}}'::jsonb,
    '', 'Square-wave digital clock / crystal oscillator source.',
    '{"shape":"symbol"}'::jsonb, '{"package":"XO-4","pinCount":2}'::jsonb, '{"maxVoltageV":18}'::jsonb, 66, true, NOW()
),
(
    'ground', 'Ground (GND)', 'source', 'ground',
    '[{"name":"1","direction":"inout","side":"top","order":0}]'::jsonb,
    '{}'::jsonb,
    '{}'::jsonb,
    '', 'Zero-volt reference node (node "0").',
    '{"shape":"symbol"}'::jsonb, '{"package":"REF","pinCount":1}'::jsonb, '{}'::jsonb, 70, true, NOW()
)
ON CONFLICT (id) DO UPDATE SET
    display_name   = EXCLUDED.display_name,
    category       = EXCLUDED.category,
    behavior_key   = EXCLUDED.behavior_key,
    ports_json     = EXCLUDED.ports_json,
    default_params = EXCLUDED.default_params,
    param_schema   = EXCLUDED.param_schema,
    part_number    = EXCLUDED.part_number,
    description    = EXCLUDED.description,
    schematic_meta = EXCLUDED.schematic_meta,
    physical_meta  = EXCLUDED.physical_meta,
    limits_meta    = EXCLUDED.limits_meta,
    sort_order     = EXCLUDED.sort_order,
    is_active      = EXCLUDED.is_active,
    updated_at     = NOW();

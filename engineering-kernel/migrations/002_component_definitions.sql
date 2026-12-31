-- SSVISIONLAB Component Definitions (Template-vs-Instance Level 0 Primitives)
-- NEVER store executable code in this table; behavior_key maps strictly to a
-- whitelisted Python primitive class in solver/registry.py.

CREATE TABLE IF NOT EXISTS component_definitions (
    id             TEXT PRIMARY KEY,
    display_name   TEXT NOT NULL,
    category       TEXT NOT NULL,
    behavior_key   TEXT NOT NULL,
    ports_json     JSONB NOT NULL,
    default_params JSONB NOT NULL DEFAULT '{}'::jsonb,
    param_schema   JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_component_definitions_category ON component_definitions (category);
CREATE INDEX IF NOT EXISTS idx_component_definitions_behavior_key ON component_definitions (behavior_key);

ALTER TABLE component_definitions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON component_definitions FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON component_definitions FROM authenticated;
    END IF;
END
$$;

-- Seed all 18 Level 0 atomic primitives (idempotent upsert).
INSERT INTO component_definitions (id, display_name, category, behavior_key, ports_json, default_params, param_schema, updated_at)
VALUES
(
    'resistor', 'Resistor', 'passive', 'resistor',
    '[{"name":"1","direction":"inout","side":"left","order":0},{"name":"2","direction":"inout","side":"right","order":0}]'::jsonb,
    '{"resistance":1000,"powerRatingW":0.25}'::jsonb,
    '{"resistance":{"type":"number","min":0.001,"max":1000000000,"unit":"Ω"},"powerRatingW":{"type":"number","min":0.01,"max":1000,"unit":"W"}}'::jsonb,
    NOW()
),
(
    'potentiometer', 'Potentiometer', 'passive', 'potentiometer',
    '[{"name":"1","direction":"inout","side":"left","order":0},{"name":"W","direction":"inout","side":"top","order":0},{"name":"2","direction":"inout","side":"right","order":0}]'::jsonb,
    '{"resistance":10000,"wiper":0.5,"powerRatingW":0.25}'::jsonb,
    '{"resistance":{"type":"number","min":1,"max":10000000,"unit":"Ω"},"wiper":{"type":"number","min":0,"max":1,"unit":""},"powerRatingW":{"type":"number","min":0.01,"max":100,"unit":"W"}}'::jsonb,
    NOW()
),
(
    'capacitor', 'Capacitor', 'passive', 'capacitor',
    '[{"name":"1","direction":"inout","side":"left","order":0},{"name":"2","direction":"inout","side":"right","order":0}]'::jsonb,
    '{"capacitance":1e-7,"esr":0.05}'::jsonb,
    '{"capacitance":{"type":"number","min":1e-15,"max":10,"unit":"F"},"esr":{"type":"number","min":0,"max":1000,"unit":"Ω"}}'::jsonb,
    NOW()
),
(
    'inductor', 'Inductor', 'passive', 'inductor',
    '[{"name":"1","direction":"inout","side":"left","order":0},{"name":"2","direction":"inout","side":"right","order":0}]'::jsonb,
    '{"inductance":0.001,"dcResistance":0.2}'::jsonb,
    '{"inductance":{"type":"number","min":1e-12,"max":100,"unit":"H"},"dcResistance":{"type":"number","min":0,"max":10000,"unit":"Ω"}}'::jsonb,
    NOW()
),
(
    'fuse', 'Fuse', 'passive', 'fuse',
    '[{"name":"1","direction":"inout","side":"left","order":0},{"name":"2","direction":"inout","side":"right","order":0}]'::jsonb,
    '{"rating":1.0}'::jsonb,
    '{"rating":{"type":"number","min":0.001,"max":1000,"unit":"A"}}'::jsonb,
    NOW()
),
(
    'diode', 'Diode', 'semiconductor', 'diode',
    '[{"name":"A","direction":"inout","side":"left","order":0},{"name":"K","direction":"inout","side":"right","order":0}]'::jsonb,
    '{"vf":0.7,"rOn":10.0,"powerRatingW":0.5}'::jsonb,
    '{"vf":{"type":"number","min":0.05,"max":5,"unit":"V"},"rOn":{"type":"number","min":0.01,"max":1000,"unit":"Ω"},"powerRatingW":{"type":"number","min":0.01,"max":100,"unit":"W"}}'::jsonb,
    NOW()
),
(
    'zener_diode', 'Zener Diode', 'semiconductor', 'zener_diode',
    '[{"name":"A","direction":"inout","side":"left","order":0},{"name":"K","direction":"inout","side":"right","order":0}]'::jsonb,
    '{"vf":0.7,"vz":5.1,"rOn":10.0,"powerRatingW":0.5}'::jsonb,
    '{"vf":{"type":"number","min":0.05,"max":5,"unit":"V"},"vz":{"type":"number","min":1,"max":200,"unit":"V"},"rOn":{"type":"number","min":0.01,"max":1000,"unit":"Ω"}}'::jsonb,
    NOW()
),
(
    'led', 'LED', 'semiconductor', 'led',
    '[{"name":"A","direction":"inout","side":"left","order":0},{"name":"K","direction":"inout","side":"right","order":0}]'::jsonb,
    '{"vf":2.0,"rOn":15.0,"powerRatingW":0.1}'::jsonb,
    '{"vf":{"type":"number","min":1.2,"max":4.5,"unit":"V"},"rOn":{"type":"number","min":0.1,"max":1000,"unit":"Ω"}}'::jsonb,
    NOW()
),
(
    'bjt_npn', 'BJT NPN', 'semiconductor', 'bjt_npn',
    '[{"name":"B","direction":"in","side":"left","order":0},{"name":"C","direction":"inout","side":"top","order":0},{"name":"E","direction":"inout","side":"bottom","order":0}]'::jsonb,
    '{"beta":100,"vbe":0.7,"vceSat":0.2,"active":true}'::jsonb,
    '{"beta":{"type":"number","min":10,"max":1000,"unit":""},"vbe":{"type":"number","min":0.4,"max":1.2,"unit":"V"},"vceSat":{"type":"number","min":0.05,"max":1.0,"unit":"V"},"active":{"type":"boolean"}}'::jsonb,
    NOW()
),
(
    'bjt_pnp', 'BJT PNP', 'semiconductor', 'bjt_pnp',
    '[{"name":"B","direction":"in","side":"left","order":0},{"name":"E","direction":"inout","side":"top","order":0},{"name":"C","direction":"inout","side":"bottom","order":0}]'::jsonb,
    '{"beta":100,"vbe":0.7,"vceSat":0.2,"active":true}'::jsonb,
    '{"beta":{"type":"number","min":10,"max":1000,"unit":""},"vbe":{"type":"number","min":0.4,"max":1.2,"unit":"V"},"vceSat":{"type":"number","min":0.05,"max":1.0,"unit":"V"},"active":{"type":"boolean"}}'::jsonb,
    NOW()
),
(
    'mosfet_n', 'NMOS Transistor', 'semiconductor', 'mosfet_n',
    '[{"name":"G","direction":"in","side":"left","order":0},{"name":"D","direction":"inout","side":"top","order":0},{"name":"S","direction":"inout","side":"bottom","order":0}]'::jsonb,
    '{"vth":1.5,"rdsOn":50.0,"active":false}'::jsonb,
    '{"vth":{"type":"number","min":0.2,"max":10,"unit":"V"},"rdsOn":{"type":"number","min":0.001,"max":10000,"unit":"Ω"},"active":{"type":"boolean"}}'::jsonb,
    NOW()
),
(
    'mosfet_p', 'PMOS Transistor', 'semiconductor', 'mosfet_p',
    '[{"name":"G","direction":"in","side":"left","order":0},{"name":"S","direction":"inout","side":"top","order":0},{"name":"D","direction":"inout","side":"bottom","order":0}]'::jsonb,
    '{"vth":-1.5,"rdsOn":50.0,"active":false}'::jsonb,
    '{"vth":{"type":"number","min":-10,"max":-0.2,"unit":"V"},"rdsOn":{"type":"number","min":0.001,"max":10000,"unit":"Ω"},"active":{"type":"boolean"}}'::jsonb,
    NOW()
),
(
    'spst_switch', 'SPST Switch', 'switch', 'spst_switch',
    '[{"name":"1","direction":"inout","side":"left","order":0},{"name":"2","direction":"inout","side":"right","order":0}]'::jsonb,
    '{"closed":false}'::jsonb,
    '{"closed":{"type":"boolean"}}'::jsonb,
    NOW()
),
(
    'dc_voltage', 'DC Voltage Source', 'source', 'dc_voltage',
    '[{"name":"POS","direction":"out","side":"top","order":0},{"name":"NEG","direction":"out","side":"bottom","order":0}]'::jsonb,
    '{"voltage":5.0,"internalResistance":0.1}'::jsonb,
    '{"voltage":{"type":"number","min":-1000,"max":1000,"unit":"V"},"internalResistance":{"type":"number","min":0,"max":10000,"unit":"Ω"}}'::jsonb,
    NOW()
),
(
    'dc_current', 'DC Current Source', 'source', 'dc_current',
    '[{"name":"POS","direction":"out","side":"top","order":0},{"name":"NEG","direction":"out","side":"bottom","order":0}]'::jsonb,
    '{"current":0.01}'::jsonb,
    '{"current":{"type":"number","min":-100,"max":100,"unit":"A"}}'::jsonb,
    NOW()
),
(
    'function_generator', 'Function Generator', 'source', 'function_generator',
    '[{"name":"POS","direction":"out","side":"top","order":0},{"name":"NEG","direction":"out","side":"bottom","order":0}]'::jsonb,
    '{"waveform":"sine","amplitude":5.0,"freq_hz":1000,"dc_offset":0.0,"phase_deg":0.0,"duty_cycle":0.5}'::jsonb,
    '{"waveform":{"type":"string"},"amplitude":{"type":"number","min":0,"max":1000,"unit":"V"},"freq_hz":{"type":"number","min":0.001,"max":100000000,"unit":"Hz"},"dc_offset":{"type":"number","min":-1000,"max":1000,"unit":"V"},"phase_deg":{"type":"number","min":-360,"max":360,"unit":"°"},"duty_cycle":{"type":"number","min":0.01,"max":0.99,"unit":""}}'::jsonb,
    NOW()
),
(
    'digital_clock', 'Digital Clock', 'source', 'digital_clock',
    '[{"name":"OUT","direction":"out","side":"right","order":0},{"name":"GND","direction":"inout","side":"bottom","order":0}]'::jsonb,
    '{"freq_hz":1000,"duty_cycle":0.5,"v_high":5.0,"v_low":0.0}'::jsonb,
    '{"freq_hz":{"type":"number","min":0.001,"max":100000000,"unit":"Hz"},"duty_cycle":{"type":"number","min":0.01,"max":0.99,"unit":""},"v_high":{"type":"number","min":-50,"max":50,"unit":"V"},"v_low":{"type":"number","min":-50,"max":50,"unit":"V"}}'::jsonb,
    NOW()
),
(
    'ground', 'Ground', 'power', 'ground',
    '[{"name":"GND","direction":"inout","side":"top","order":0}]'::jsonb,
    '{}'::jsonb,
    '{}'::jsonb,
    NOW()
)
ON CONFLICT (id) DO UPDATE SET
    display_name   = EXCLUDED.display_name,
    category       = EXCLUDED.category,
    behavior_key   = EXCLUDED.behavior_key,
    ports_json     = EXCLUDED.ports_json,
    default_params = EXCLUDED.default_params,
    param_schema   = EXCLUDED.param_schema,
    updated_at     = NOW();

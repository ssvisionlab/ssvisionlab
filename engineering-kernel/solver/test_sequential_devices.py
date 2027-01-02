import unittest

from engine.nonlinear import solve_mna
from engine.transient import solve_transient
from parser import expand_primitives, parse_project_json


class SequentialDeviceTests(unittest.TestCase):
    def test_logic_toggle_drives_each_state_and_supplies_implicit_ground(self):
        for logic_state, expected_voltage in ((0, 0.0), (1, 5.0)):
            parsed, _ = parse_project_json({
                "components": [{
                    "id": "U1",
                    "definitionId": "logic_toggle",
                    "properties": {"logicState": logic_state},
                    "pins": [{"id": "OUT", "name": "OUT"}],
                }],
                "wires": [],
            })
            expanded = expand_primitives(parsed)[0]
            self.assertEqual(expanded[0]["n2"], "0")
            self.assertEqual(expanded[0]["value"], expected_voltage)
            result = solve_mna(expanded)
            self.assertTrue(result["valid"], result)
            self.assertAlmostEqual(result["nodeVoltages"]["N001"], expected_voltage, places=6)

    def test_project_parser_maps_both_74hc74_flip_flops_and_ne555(self):
        flip_flop_pins = [
            "CLR_n", "D", "CLK", "PRE_n", "Q", "Q_n", "GND",
            "Q2_n", "Q2", "PRE2_n", "CLK2", "D2", "CLR2_n", "VCC",
        ]
        parsed, warnings = parse_project_json({
            "components": [{
                "id": "U1",
                "definitionId": "ic_74hc74_dff",
                "pins": [{"id": pin, "name": pin} for pin in flip_flop_pins],
            }],
            "wires": [],
        })
        flip_flops = [component for component in parsed if component["type"] == "d_flipflop_model"]
        self.assertEqual(len(flip_flops), 2)
        self.assertFalse(any("Skipped" in warning for warning in warnings))

        timer_pins = ["GND", "TRIG", "OUT", "RST_n", "CV", "THRS", "DISCH", "VCC"]
        parsed, warnings = parse_project_json({
            "components": [{
                "id": "T1",
                "definitionId": "ne555",
                "pins": [{"id": pin, "name": pin} for pin in timer_pins],
            }],
            "wires": [],
        })
        timer = next(component for component in parsed if component["type"] == "ne555_model")
        self.assertIsNone(timer["control"])
        self.assertTrue(any("NE555 model" in warning for warning in warnings))

    def test_74hc74_captures_d_on_rising_clock_and_async_clear_dominates(self):
        components = [
            {"id": "VCC", "type": "V", "n1": "VCC", "n2": "0", "value": 5.0},
            {"id": "VD", "type": "V", "n1": "D", "n2": "0", "value": 5.0},
            {"id": "CLK", "type": "V", "n1": "CLK_NODE", "n2": "0", "value": 0.0},
            {"id": "VPRE", "type": "V", "n1": "PRE_N", "n2": "0", "value": 5.0},
            {"id": "VCLR", "type": "V", "n1": "CLR_N", "n2": "0", "value": 5.0},
            {
                "id": "U1_DFF1", "type": "d_flipflop_model",
                "d": "D", "clk": "CLK_NODE", "preset_n": "PRE_N", "clear_n": "CLR_N",
                "q": "Q", "qbar": "Q_N", "vcc_node": "VCC", "gnd_node": "0",
                "n1": "D", "n2": "CLK_NODE",
            },
            {"id": "RQ", "type": "R", "n1": "Q", "n2": "0", "value": 10000.0},
            {"id": "RQN", "type": "R", "n1": "Q_N", "n2": "0", "value": 10000.0},
        ]
        transient = solve_transient(
            components,
            {"CLK": {"kind": "digital_clock", "freq_hz": 250.0, "phase_deg": 180.0}},
            duration_sec=0.004,
            sample_count=5,
            probes=[{"id": "Q", "nodeId": "Q"}, {"id": "Q_N", "nodeId": "Q_N"}],
        )
        self.assertEqual(transient["failedSteps"], [])
        q_samples = transient["channels"]["Q"]["voltages"]
        self.assertLess(q_samples[0], 0.1)
        self.assertLess(q_samples[1], 0.1)
        self.assertGreater(q_samples[2], 4.5)
        self.assertGreater(q_samples[3], 4.5)
        self.assertGreater(q_samples[4], 4.5)

        components[4]["value"] = 0.0
        cleared = solve_mna(components, initial_states={"U1_DFF1": {"q": 1, "clock": 1}})
        self.assertTrue(cleared["valid"], cleared)
        self.assertLess(cleared["nodeVoltages"]["Q"], 0.1)
        self.assertGreater(cleared["nodeVoltages"]["Q_N"], 4.5)

        components[4]["value"] = 5.0
        components[3]["value"] = 0.0
        preset = solve_mna(components, initial_states={"U1_DFF1": {"q": 0, "clock": 1}})
        self.assertTrue(preset["valid"], preset)
        self.assertGreater(preset["nodeVoltages"]["Q"], 4.5)
        self.assertLess(preset["nodeVoltages"]["Q_N"], 0.1)

    def test_ne555_astable_rc_network_oscillates_and_drives_discharge_pin(self):
        components = [
            {"id": "VCC", "type": "V", "n1": "VCC", "n2": "0", "value": 5.0},
            {"id": "RESET", "type": "V", "n1": "RESET", "n2": "0", "value": 5.0},
            {"id": "R1", "type": "R", "n1": "VCC", "n2": "DISCH", "value": 1000.0},
            {"id": "R2", "type": "R", "n1": "DISCH", "n2": "CAP", "value": 10000.0},
            {"id": "C1", "type": "C", "n1": "CAP", "n2": "0", "value": 1e-6},
            {
                "id": "T1", "type": "ne555_model", "trigger": "CAP", "threshold": "CAP",
                "out": "OUT", "reset": "RESET", "discharge": "DISCH",
                "vcc_node": "VCC", "gnd_node": "0", "n1": "CAP", "n2": "CAP",
            },
            {"id": "ROUT", "type": "R", "n1": "OUT", "n2": "0", "value": 10000.0},
        ]
        transient = solve_transient(
            components,
            {},
            duration_sec=0.1,
            sample_count=1001,
            probes=[
                {"id": "OUT", "nodeId": "OUT"},
                {"id": "CAP", "nodeId": "CAP"},
                {"id": "DISCH", "nodeId": "DISCH"},
            ],
        )
        self.assertEqual(transient["failedSteps"], [])
        output = transient["channels"]["OUT"]["voltages"]
        self.assertGreater(max(output), 3.5)
        self.assertLess(min(output), 0.2)
        transitions = sum(a != b for a, b in zip(
            (value > 2.0 for value in output),
            (value > 2.0 for value in output[1:]),
        ))
        self.assertGreaterEqual(transitions, 6)
        self.assertGreater(max(transient["channels"]["CAP"]["voltages"]), 3.0)
        self.assertLess(min(transient["channels"]["CAP"]["voltages"]), 2.0)
        discharge = transient["channels"]["DISCH"]["voltages"]
        self.assertGreater(max(discharge), 3.0)
        self.assertLess(min(discharge), 1.0)

    def test_project_parser_ne555_5v_astable_maps_live_probe_nodes(self):
        def component(component_id, definition_id, pin_names, properties=None):
            return {
                "id": component_id,
                "definitionId": definition_id,
                "pins": [{"id": name, "name": name} for name in pin_names],
                "properties": properties or {},
            }

        def wire(wire_id, from_id, from_pin, to_id, to_pin):
            return {
                "id": wire_id,
                "from": from_id,
                "fromPin": from_pin,
                "to": to_id,
                "toPin": to_pin,
            }

        project = {
            "components": [
                component("V1", "dc_voltage", ["POS", "NEG"], {"voltage": 5.0}),
                component("RA", "resistor", ["1", "2"], {"resistance": 2800.0}),
                component("RB", "resistor", ["1", "2"], {"resistance": 5700.0}),
                component("C1", "capacitor", ["1", "2"], {"capacitance": 100e-9}),
                component("U1", "ne555", [
                    "GND", "TRIG", "OUT", "RST_n", "CV", "THRS", "DISCH", "VCC",
                ]),
                component("GND", "ground", ["GND"]),
            ],
            "wires": [
                wire("w1", "V1", "POS", "U1", "VCC"),
                wire("w2", "V1", "POS", "U1", "RST_n"),
                wire("w3", "V1", "POS", "RA", "1"),
                wire("w4", "RA", "2", "U1", "DISCH"),
                wire("w5", "RA", "2", "RB", "1"),
                wire("w6", "RB", "2", "C1", "1"),
                wire("w7", "C1", "1", "U1", "TRIG"),
                wire("w8", "C1", "1", "U1", "THRS"),
                wire("w9", "C1", "2", "GND", "GND"),
                wire("w10", "U1", "GND", "GND", "GND"),
                wire("w11", "V1", "NEG", "GND", "GND"),
            ],
        }
        aliases = {}
        parsed, warnings = parse_project_json(project, node_aliases=aliases)
        expanded, sources, _, _, _ = expand_primitives(parsed)
        self.assertTrue(any(component["type"] == "ne555_model" for component in expanded))
        self.assertFalse(any("requires TRIG" in warning for warning in warnings))

        transient = solve_transient(
            expanded,
            sources,
            duration_sec=0.02,
            sample_count=401,
            probes=[
                {"id": "OUT", "nodeId": aliases["U1.OUT"]},
                {"id": "CAP", "nodeId": aliases["C1.1"]},
            ],
        )
        self.assertEqual(transient["failedSteps"], [])
        output = transient["channels"]["OUT"]["voltages"]
        capacitor = transient["channels"]["CAP"]["voltages"]
        self.assertGreater(max(output), 3.5)
        self.assertLess(min(output), 0.2)
        self.assertGreater(max(capacitor), 3.0)
        self.assertLess(min(capacitor), 2.2)
        transitions = sum(
            (first > 2.0) != (second > 2.0)
            for first, second in zip(output, output[1:])
        )
        estimated_frequency = transitions / (2 * 0.02)
        self.assertGreaterEqual(transitions, 30)
        self.assertAlmostEqual(estimated_frequency, 1000.0, delta=150.0)

    def test_9v_ne555_astable_dc_setup_and_transient_solve(self):
        components = [
            {"id": "VCC", "type": "V", "n1": "VCC", "n2": "0", "value": 9.0},
            {"id": "RESET", "type": "V", "n1": "RESET", "n2": "0", "value": 9.0},
            {"id": "R1", "type": "R", "n1": "VCC", "n2": "DISCH", "value": 10000.0},
            {"id": "R2", "type": "R", "n1": "DISCH", "n2": "CAP", "value": 10000.0},
            {"id": "C1", "type": "C", "n1": "CAP", "n2": "0", "value": 100e-9},
            {
                "id": "T1", "type": "ne555_model", "trigger": "CAP", "threshold": "CAP",
                "out": "OUT", "reset": "RESET", "discharge": "DISCH",
                "vcc_node": "VCC", "gnd_node": "0", "n1": "CAP", "n2": "CAP",
            },
            {"id": "ROUT", "type": "R", "n1": "OUT", "n2": "0", "value": 10000.0},
        ]

        operating_point = solve_mna(components)
        self.assertTrue(operating_point["valid"], operating_point)

        transient = solve_transient(
            components,
            {},
            duration_sec=0.02,
            sample_count=1001,
            probes=[{"id": "OUT", "nodeId": "OUT"}, {"id": "CAP", "nodeId": "CAP"}],
        )
        self.assertEqual(transient["failedSteps"], [])
        self.assertGreater(max(transient["channels"]["OUT"]["voltages"]), 7.0)
        self.assertLess(min(transient["channels"]["OUT"]["voltages"]), 0.2)
        self.assertAlmostEqual(transient["channels"]["OUT"]["metrics"]["freqHz"], 480.0, delta=40.0)

    def test_unimplemented_sequential_ic_still_warns_explicitly(self):
        _, warnings = parse_project_json({
            "components": [{"id": "U1", "definitionId": "sn74hc160", "pins": []}],
            "wires": [],
        })
        self.assertTrue(any("does not have a validated transient model" in warning for warning in warnings))


if __name__ == "__main__":
    unittest.main()

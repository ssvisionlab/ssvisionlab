import math
import unittest
from unittest.mock import patch

from engine import nonlinear as nonlinear_engine
from engine import transient as transient_engine
from engine.mna import _solve_linear_mna
from engine.nonlinear import solve_mna
from parser import expand_primitives, flatten_subcircuits, parse_canonical_netlist, parse_project_json


class StatefulTestDevice:
    supports_ac = False

    @staticmethod
    def initial_state(component):
        return 0

    @staticmethod
    def equivalents(component, iter_state, committed_state, node_voltages, ctx):
        return [{
            "id": f"{component['id']}__V",
            "type": "V",
            "n1": component["out"],
            "n2": "0",
            "value": float(iter_state),
        }]

    @staticmethod
    def update_state(component, iter_state, committed_state, node_voltages, branches, ctx):
        return committed_state + int(round(ctx.dt * 10.0))

    @staticmethod
    def commit_step(component, iter_state, committed_state, node_voltages, branches, ctx):
        return iter_state


class DeviceCoverageTests(unittest.TestCase):
    def test_linear_dc_divider_wire_and_source_resistance(self):
        components, warnings = parse_canonical_netlist({
            "components": [
                {"id": "VS", "type": "V", "n1": "SRC", "n2": "0", "value": 10.0, "realWorld": {"r_int": 1.0}},
                {"id": "R_TOP", "type": "R", "n1": "VIN", "n2": "OUT", "value": 1000.0},
                {"id": "R_BOTTOM", "type": "R", "n1": "OUT", "n2": "0", "value": 1000.0},
            ],
            "wires": [{"id": "AWG22_10M", "n1": "SRC", "n2": "VIN", "resistance_ohm": 0.535}],
        }, include_real_world=True)
        self.assertEqual(warnings, [])
        result = _solve_linear_mna(components)
        self.assertTrue(result["valid"], result)
        expected_current = 10.0 / (1.0 + 0.535 + 2000.0)
        self.assertAlmostEqual(result["nodeVoltages"]["OUT"], expected_current * 1000.0, places=5)
        self.assertAlmostEqual(abs(result["branches"]["VS_RINT"]["i"]), expected_current, places=6)
        self.assertAlmostEqual(result["branches"]["W_AWG22_10M"]["v_drop"], expected_current * 0.535, places=6)

    def test_linear_ac_rc_rlc_and_capacitor_esr(self):
        frequency = 1000.0
        omega = 2.0 * math.pi * frequency
        rc = _solve_linear_mna([
            {"id": "VS", "type": "V", "n1": "IN", "n2": "0", "value": 1.0},
            {"id": "R", "type": "R", "n1": "IN", "n2": "OUT", "value": 1000.0},
            {"id": "C", "type": "C", "n1": "OUT", "n2": "0", "value": 1e-6},
        ], freq_hz=frequency)
        self.assertTrue(rc["valid"], rc)
        rc_voltage = rc["nodeVoltages"]["OUT"]
        rc_expected_mag = 1.0 / math.sqrt(1.0 + (omega * 1e-3) ** 2)
        rc_expected_phase = -math.degrees(math.atan(omega * 1e-3))
        self.assertAlmostEqual(rc_voltage["mag"], rc_expected_mag, delta=1e-5)
        self.assertAlmostEqual(rc_voltage["deg"], rc_expected_phase, delta=0.01)

        rlc_components, warnings = parse_canonical_netlist({
            "components": [
                {"id": "VS", "type": "V", "n1": "IN", "n2": "0", "value": 1.0},
                {"id": "R", "type": "R", "n1": "IN", "n2": "L_NODE", "value": 100.0},
                {"id": "L", "type": "L", "n1": "L_NODE", "n2": "C_NODE", "value": 10e-3},
                {"id": "C", "type": "C", "n1": "C_NODE", "n2": "0", "value": 1e-6, "realWorld": {"esr": 10.0}},
            ],
        }, include_real_world=True)
        self.assertEqual(warnings, [])
        self.assertIn("C_ESR", [component["id"] for component in rlc_components])
        rlc = _solve_linear_mna(rlc_components, freq_hz=frequency)
        self.assertTrue(rlc["valid"], rlc)
        impedance = complex(100.0 + 10.0, omega * 10e-3 - 1.0 / (omega * 1e-6))
        source_current = rlc["branches"]["VS"]["current_n1_to_n2"]
        self.assertAlmostEqual(source_current["mag"], 1.0 / abs(impedance), delta=1e-5)
        expected_phase = 180.0 - math.degrees(math.atan2(impedance.imag, impedance.real))
        phase_error = (source_current["deg"] - expected_phase + 180.0) % 360.0 - 180.0
        self.assertAlmostEqual(phase_error, 0.0, delta=0.02)

    def test_semiconductor_forward_reverse_and_transient_led_stability(self):
        components, sources, _, _, _ = expand_primitives([
            {"id": "V", "type": "V", "n1": "VIN", "n2": "0", "value": 5.0},
            {"id": "R", "type": "R", "n1": "VIN", "n2": "A", "value": 1000.0},
            {"id": "LED", "type": "led", "n1": "A", "n2": "K", "vf": 2.0},
            {"id": "D", "type": "diode", "n1": "K", "n2": "0", "vf": 0.7},
        ])
        forward = solve_mna(components)
        self.assertTrue(forward["valid"], forward)
        self.assertGreater(forward["branches"]["LED"]["i"], 0.001)
        reverse_components, _, _, _, _ = expand_primitives([
            {"id": "V", "type": "V", "n1": "0", "n2": "A", "value": 5.0},
            {"id": "D", "type": "diode", "n1": "A", "n2": "0", "vf": 0.7},
        ])
        reverse = solve_mna(reverse_components)
        self.assertTrue(reverse["valid"], reverse)
        self.assertLess(abs(reverse["branches"]["D"]["i"]), 1e-8)

        transient = transient_engine.solve_transient(
            components,
            sources,
            duration_sec=0.01,
            sample_count=25,
            probes=[{"id": "K", "nodeId": "K"}],
        )
        self.assertEqual(transient["failedSteps"], [])
        self.assertTrue(all(0.6 < value < 0.8 for value in transient["channels"]["K"]["voltages"]))

    def test_bjt_cutoff_active_saturation_and_mosfet_off_on(self):
        def bjt_at(base_voltage):
            return solve_mna([
                {"id": "VCC", "type": "V", "n1": "VCC", "n2": "0", "value": 5.0},
                {"id": "VB", "type": "V", "n1": "VB", "n2": "0", "value": base_voltage},
                {"id": "RB", "type": "R", "n1": "VB", "n2": "B", "value": 10000.0},
                {"id": "RC", "type": "R", "n1": "VCC", "n2": "C", "value": 1000.0},
                {"id": "Q", "type": "bjt_npn_model", "base": "B", "collector": "C", "emitter": "0", "n1": "B", "n2": "C"},
            ])

        cutoff = bjt_at(0.0)
        active = bjt_at(0.75)
        saturation = bjt_at(5.0)
        self.assertTrue(cutoff["valid"] and active["valid"] and saturation["valid"])
        self.assertGreater(cutoff["nodeVoltages"]["C"], 4.9)
        self.assertGreater(active["nodeVoltages"]["C"], 0.2)
        self.assertLess(active["nodeVoltages"]["C"], 4.8)
        self.assertLess(saturation["nodeVoltages"]["C"], 0.3)

        fet = [
            {"id": "VDD", "type": "V", "n1": "VDD", "n2": "0", "value": 5.0},
            {"id": "VG", "type": "V", "n1": "G", "n2": "0", "value": 0.0},
            {"id": "RD", "type": "R", "n1": "VDD", "n2": "D", "value": 1000.0},
            {"id": "M", "type": "mosfet_n_model", "gate": "G", "drain": "D", "source": "0", "n1": "G", "n2": "D"},
        ]
        off = solve_mna(fet)
        fet[1]["value"] = 5.0
        on = solve_mna(fet)
        self.assertGreater(off["nodeVoltages"]["D"], 4.9)
        self.assertLess(on["nodeVoltages"]["D"], 0.01)

    def test_opamp_inverting_gain_rail_clip_and_comparator_hysteresis(self):
        opamp = [
            {"id": "VP", "type": "V", "n1": "VP", "n2": "0", "value": 12.0},
            {"id": "VN", "type": "V", "n1": "0", "n2": "VN", "value": 12.0},
            {"id": "VIN", "type": "V", "n1": "VIN", "n2": "0", "value": 1.0},
            {"id": "RIN", "type": "R", "n1": "VIN", "n2": "NEG", "value": 10000.0},
            {"id": "RF", "type": "R", "n1": "OUT", "n2": "NEG", "value": 100000.0},
            {"id": "U", "type": "opamp_model", "in_pos": "0", "in_neg": "NEG", "out": "OUT", "vcc_node": "VP", "vee_node": "VN"},
        ]
        linear = solve_mna(opamp)
        self.assertTrue(linear["valid"], linear)
        self.assertAlmostEqual(linear["nodeVoltages"]["OUT"], -10.0, delta=0.5)
        opamp[2]["value"] = 5.0
        clipped = solve_mna(opamp)
        self.assertLess(clipped["nodeVoltages"]["OUT"], -10.0)
        self.assertGreater(clipped["nodeVoltages"]["OUT"], -12.0)

        single_supply = solve_mna([
            {"id": "VP", "type": "V", "n1": "VP", "n2": "0", "value": 5.0},
            {"id": "VIN", "type": "V", "n1": "VIN", "n2": "0", "value": 2.5},
            {
                "id": "U", "type": "opamp_model", "in_pos": "VIN",
                "in_neg": "OUT", "out": "OUT", "vcc_node": "VP",
                "vee_node": "0", "properties": {"outputHeadroom": 0.2},
            },
            {"id": "RL", "type": "R", "n1": "OUT", "n2": "0", "value": 10000.0},
        ])
        self.assertTrue(single_supply["valid"], single_supply)
        self.assertAlmostEqual(single_supply["nodeVoltages"]["OUT"], 2.5, delta=0.1)

        comparator = [
            {"id": "VP", "type": "V", "n1": "VP", "n2": "0", "value": 5.0},
            {"id": "INP", "type": "V", "n1": "INP", "n2": "0", "value": 0.05},
            {"id": "U", "type": "comparator_model", "in_pos": "INP", "in_neg": "0", "out": "OUT", "vcc_node": "VP", "properties": {"hysteresis": 0.2}},
            {"id": "RL", "type": "R", "n1": "OUT", "n2": "0", "value": 10000.0},
        ]
        high = solve_mna(comparator, initial_states={"U": {"output": 5.0, "mode": "high"}})
        low = solve_mna(comparator, initial_states={"U": {"output": 0.0, "mode": "low"}})
        self.assertGreater(high["nodeVoltages"]["OUT"], 4.5)
        self.assertLess(low["nodeVoltages"]["OUT"], 0.1)

    def test_project_parser_maps_builtin_op_amp_to_behavioral_mna(self):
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
                component("V1", "dc_voltage", ["POS", "NEG"], {"voltage": 2.0}),
                component("V2", "dc_voltage", ["POS", "NEG"], {"voltage": 4.0}),
                component("VP", "dc_voltage", ["POS", "NEG"], {"voltage": 12.0}),
                component("VN", "dc_voltage", ["POS", "NEG"], {"voltage": -12.0}),
                component("R1", "resistor", ["1", "2"], {"resistance": 1000.0}),
                component("R2", "resistor", ["1", "2"], {"resistance": 1000.0}),
                component("RF", "resistor", ["1", "2"], {"resistance": 1000.0}),
                component("U1", "op_amp", ["IN+", "IN-", "OUT", "V+", "V-"]),
                component("GND", "ground", ["GND"]),
            ],
            "wires": [
                wire("w1", "V1", "POS", "R1", "1"),
                wire("w2", "R1", "2", "U1", "IN-"),
                wire("w3", "V2", "POS", "R2", "1"),
                wire("w4", "R2", "2", "U1", "IN-"),
                wire("w5", "RF", "1", "U1", "OUT"),
                wire("w6", "RF", "2", "U1", "IN-"),
                wire("w7", "U1", "IN+", "GND", "GND"),
                wire("w8", "VP", "POS", "U1", "V+"),
                wire("w9", "VP", "NEG", "GND", "GND"),
                wire("w10", "VN", "POS", "U1", "V-"),
                wire("w11", "VN", "NEG", "GND", "GND"),
                wire("w12", "V1", "NEG", "GND", "GND"),
                wire("w13", "V2", "NEG", "GND", "GND"),
            ],
        }
        aliases = {}
        parsed, warnings = parse_project_json(project, node_aliases=aliases)
        self.assertTrue(any(component["type"] == "opamp_model" for component in parsed))
        self.assertFalse(any("Skipped 'op_amp'" in warning for warning in warnings))

        result = solve_mna(parsed)
        self.assertTrue(result["valid"], result)
        self.assertAlmostEqual(result["nodeVoltages"][aliases["U1.OUT"]], -6.0, delta=0.1)
        self.assertAlmostEqual(result["nodeVoltages"][aliases["U1.IN-"]], 0.0, delta=0.1)

    def test_logic_gate_expansion_and_sn74hc08_package_mapping(self):
        expanded, *_ = expand_primitives([{
            "id": "G", "type": "and", "inputs": ["A", "B"], "out": "Y",
            "properties": {"gate": "nand"},
        }])
        self.assertEqual(expanded[0]["type"], "logic_gate_model")
        self.assertEqual(expanded[0]["gate"], "NAND")
        for gate, inputs, expected_high in (
            ("AND", [5.0, 5.0], True),
            ("NAND", [5.0, 5.0], False),
            ("NOT", [0.0], True),
        ):
            components = [
                {"id": f"VIN{i}", "type": "V", "n1": f"I{i}", "n2": "0", "value": value}
                for i, value in enumerate(inputs)
            ]
            components.extend([
                {"id": "VCC", "type": "V", "n1": "VCC", "n2": "0", "value": 5.0},
                {
                    "id": "GATE", "type": "logic_gate_model", "gate": gate,
                    "inputs": [f"I{i}" for i in range(len(inputs))], "out": "Y",
                    "vcc_node": "VCC",
                },
                {"id": "LOAD", "type": "R", "n1": "Y", "n2": "0", "value": 10000.0},
            ])
            result = solve_mna(components)
            self.assertTrue(result["valid"], result)
            if expected_high:
                self.assertGreater(result["nodeVoltages"]["Y"], 4.5)
            else:
                self.assertLess(result["nodeVoltages"]["Y"], 0.1)

        pins = [{"id": pin, "name": pin} for pin in (
            "1A", "1B", "1Y", "2A", "2B", "2Y", "3A", "3B", "3Y",
            "4A", "4B", "4Y", "GND", "VCC",
        )]
        parsed, warnings = parse_project_json({
            "components": [{"id": "U1", "definitionId": "sn74hc08", "pins": pins}],
            "wires": [],
        })
        self.assertEqual(sum(component["type"] == "logic_gate_model" for component in parsed), 4)
        self.assertTrue(any("SN74HC08" in warning for warning in warnings))

    def test_time_step_state_commits_only_after_convergence(self):
        real_get_model = nonlinear_engine.get_device_model
        real_solve = nonlinear_engine.solve_mna
        observed_states = []
        call_count = 0

        def get_model(model_type):
            return StatefulTestDevice if model_type == "test_stateful" else real_get_model(model_type)

        def solve_with_failed_middle_step(components, *args, **kwargs):
            nonlocal call_count
            call_count += 1
            observed_states.append(dict(kwargs.get("initial_states") or {}))
            if call_count == 2:
                return {"valid": False, "error": "test non-convergence"}
            return real_solve(components, *args, **kwargs)

        with patch.object(nonlinear_engine, "get_device_model", side_effect=get_model), patch.object(
            transient_engine, "solve_mna", side_effect=solve_with_failed_middle_step
        ):
            result = transient_engine.solve_transient(
                [
                    {"id": "U", "type": "test_stateful", "out": "OUT"},
                    {"id": "RL", "type": "R", "n1": "OUT", "n2": "0", "value": 1000.0},
                ],
                {},
                duration_sec=0.2,
                sample_count=3,
                probes=[{"id": "OUT", "nodeId": "OUT"}],
            )
        self.assertEqual(observed_states, [{}, {"U": 1}, {"U": 1}])
        self.assertEqual(result["channels"]["OUT"]["voltages"], [1.0, 1.0, 2.0])
        self.assertEqual(len(result["failedSteps"]), 1)

    def test_transformer_coupled_branches_in_ac_and_transient(self):
        flattened, _, error = flatten_subcircuits([{
            "id": "X1",
            "type": "custom_ic",
            "portBindings": {"PRI": "VIN"},
            "internal": {
                "components": [{
                    "id": "T", "type": "transformer_model",
                    "branches": [
                        {"id": "PRI", "n1": "PRI", "n2": "0"},
                        {"id": "SEC", "n1": "SEC", "n2": "0"},
                    ],
                }],
            },
        }])
        self.assertIsNone(error)
        self.assertEqual(flattened[0]["branches"][0]["n1"], "VIN")
        self.assertEqual(flattened[0]["branches"][1]["n1"], "X1__SEC")
        self.assertEqual(flattened[0]["branches"][0]["id"], "X1__PRI")

        parsed, _ = parse_project_json({
            "components": [{
                "id": "T", "definitionId": "transformer",
                "pins": [
                    {"id": "PRI1", "name": "PRI1"},
                    {"id": "PRI2", "name": "PRI2"},
                    {"id": "SEC1", "name": "SEC1"},
                    {"id": "SEC2", "name": "SEC2"},
                ],
            }],
            "wires": [],
        })
        self.assertEqual(parsed[0]["type"], "transformer_model")

        branches = [
            {"id": "T__PRI", "n1": "PRI", "n2": "0"},
            {"id": "T__SEC", "n1": "SEC", "n2": "0"},
        ]
        transformer = {
            "id": "T", "type": "transformer_model", "branches": branches,
            "properties": {
                "primaryInductance": 4000.0, "secondaryInductance": 1000.0,
                "coupling": 1.0,
            },
        }
        circuit = [
            {"id": "VS", "type": "V", "n1": "PRI", "n2": "0", "value": 10.0},
            transformer,
            {"id": "RL", "type": "R", "n1": "SEC", "n2": "0", "value": 100.0},
        ]
        ac = solve_mna(circuit, freq_hz=1000.0)
        self.assertTrue(ac["valid"], ac)
        self.assertAlmostEqual(ac["nodeVoltages"]["SEC"]["mag"], 5.0, delta=0.01)
        self.assertAlmostEqual(
            ac["branches"]["T__SEC"]["i"]["mag"] / ac["branches"]["T__PRI"]["i"]["mag"],
            2.0,
            delta=0.02,
        )
        self.assertLess(ac["kcl_max_residual_a"], 1e-6)
        self.assertIn("T__PRI", ac["branches"])
        self.assertIn("T__SEC", ac["branches"])

        transient = transient_engine.solve_transient(
            [
                {"id": "VS", "type": "V", "n1": "PRI", "n2": "0", "value": 0.0},
                transformer,
                {"id": "RL", "type": "R", "n1": "SEC", "n2": "0", "value": 100.0},
            ],
            {"VS": {"waveform": "sine", "amplitude": 10.0, "freq_hz": 10.0}},
            duration_sec=0.1,
            sample_count=101,
            probes=[
                {"id": "PRI", "nodeId": "PRI", "branchId": "T__PRI"},
                {"id": "SEC", "nodeId": "SEC", "branchId": "T__SEC"},
            ],
        )
        self.assertEqual(transient["failedSteps"], [])
        primary_peak = transient["channels"]["PRI"]["voltages"][25]
        secondary_peak = transient["channels"]["SEC"]["voltages"][25]
        self.assertAlmostEqual(secondary_peak / primary_peak, 0.5, delta=0.03)
        self.assertAlmostEqual(
            abs(transient["channels"]["SEC"]["currents"][25])
            / abs(transient["channels"]["PRI"]["currents"][25]),
            2.0,
            delta=0.05,
        )
        self.assertLess(transient["kcl_max_residual_a"], 1e-6)

    def test_unknown_sequential_ic_emits_explicit_warning(self):
        _, warnings = parse_project_json({
            "components": [{"id": "U1", "definitionId": "sn74hc160", "pins": []}],
            "wires": [],
        })
        self.assertTrue(any("does not have a validated transient model" in warning for warning in warnings))


if __name__ == "__main__":
    unittest.main()

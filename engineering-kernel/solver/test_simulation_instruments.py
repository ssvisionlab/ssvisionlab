import importlib.util
import json
import subprocess
import unittest
from pathlib import Path
from unittest.mock import patch

from engine import transient as transient_engine


SOLVER_PATH = Path(__file__).with_name("solve_circuit_cli.py")
SOLVER_SPEC = importlib.util.spec_from_file_location("solve_circuit_cli", SOLVER_PATH)
SOLVER = importlib.util.module_from_spec(SOLVER_SPEC)
SOLVER_SPEC.loader.exec_module(SOLVER)


def run_solver(payload):
    result = subprocess.run(
        ["python3", str(SOLVER_PATH)],
        input=json.dumps(payload),
        text=True,
        capture_output=True,
        check=True,
    )
    return json.loads(result.stdout)


class SimulationInstrumentTests(unittest.TestCase):
    def test_behavioral_registry_only_resolves_allowlisted_models(self):
        from registry import get_device_model

        self.assertEqual(get_device_model("diode_model").__name__, "DiodeDevice")
        self.assertIsNone(get_device_model("not_a_device_model"))

    def test_logic_gate_expands_without_missing_properties_error(self):
        expanded, _, _, _, _ = SOLVER.expand_primitives([{
            "id": "G1",
            "type": "and",
            "inputs": ["A", "B"],
            "out": "Y",
            "properties": {"gate": "nand"},
        }])

        self.assertEqual(len(expanded), 1)
        self.assertEqual(expanded[0]["type"], "logic_gate_model")
        self.assertEqual(expanded[0]["gate"], "NAND")
        self.assertEqual(expanded[0]["inputs"], ["A", "B"])

    def test_behavioral_device_terminals_do_not_create_false_floating_warnings(self):
        components = [
            {
                "id": "U1", "type": "opamp_model",
                "n1": "IP", "n2": "IN", "in_pos": "IP", "in_neg": "IN",
                "out": "OA", "vcc_node": "VP", "vee_node": "VN",
            },
            {
                "id": "Q1", "type": "bjt_npn_model",
                "n1": "QB", "n2": "QC", "base": "QB", "collector": "QC", "emitter": "QE",
            },
            {
                "id": "M1", "type": "mosfet_n_model",
                "n1": "MG", "n2": "MD", "gate": "MG", "drain": "MD", "source": "MS",
            },
        ]
        terminal_nodes = ["IP", "IN", "OA", "VP", "VN", "QB", "QC", "QE", "MG", "MD", "MS"]
        components.extend(
            {"id": f"R_{node}", "type": "R", "n1": node, "n2": "0", "value": 1000}
            for node in terminal_nodes
        )

        diagnostics = SOLVER.compute_diagnostics(components, {"valid": False})
        floating_nodes = [item for item in diagnostics if item["code"] == "floating_node"]
        self.assertEqual(floating_nodes, [])

    def test_led_and_diode_transient_converges_without_zero_voltage_dropouts(self):
        components, waveform_sources, _, _, _ = SOLVER.expand_primitives([
            {"id": "V1", "type": "V", "n1": "VIN", "n2": "0", "value": 5.0},
            {"id": "R1", "type": "R", "n1": "VIN", "n2": "LED_A", "value": 1000.0},
            {"id": "LED1", "type": "led", "n1": "LED_A", "n2": "MID", "vf": 2.0},
            {"id": "D1", "type": "diode", "n1": "MID", "n2": "0", "vf": 0.7},
        ])

        transient = SOLVER.solve_transient(
            components,
            waveform_sources,
            duration_sec=0.01,
            sample_count=100,
            probes=[{"id": "mid", "nodeId": "MID"}],
        )

        self.assertEqual(transient["failedSteps"], [])
        self.assertEqual(transient["warnings"], [])
        samples = transient["channels"]["mid"]["voltages"]
        self.assertTrue(all(0.6 < value < 0.8 for value in samples), samples)

    def test_diode_and_zener_states_follow_branch_current_at_switching_boundary(self):
        voltages = {"A": 0.6, "K": 0.0}
        forward_diode = {"id": "D1", "type": "diode_model", "n1": "A", "n2": "K"}
        self.assertEqual(
            SOLVER._updated_behavioral_state(
                forward_diode, "forward", voltages, {"D1": {"i": 1e-3}}
            ),
            "forward",
        )
        self.assertEqual(
            SOLVER._updated_behavioral_state(
                forward_diode, "forward", voltages, {"D1": {"i": -1e-3}}
            ),
            "off",
        )

        zener = {"id": "Z1", "type": "zener_model", "n1": "A", "n2": "K"}
        self.assertEqual(
            SOLVER._updated_behavioral_state(
                zener, "zener", voltages, {"Z1": {"i": 1e-3}}
            ),
            "zener",
        )
        self.assertEqual(
            SOLVER._updated_behavioral_state(
                zener, "zener", voltages, {"Z1": {"i": -1e-3}}
            ),
            "off",
        )

    def test_failed_transient_step_holds_last_sample_and_reports_warning(self):
        responses = [
            {"valid": True, "nodeVoltages": {"N": 1.0}, "branches": {}, "behavioralStates": {}},
            {"valid": False, "error": "NONLINEAR_NOT_CONVERGED: test failure"},
            {"valid": True, "nodeVoltages": {"N": 2.0}, "branches": {}, "behavioralStates": {}},
        ]
        with patch.object(transient_engine, "solve_mna", side_effect=responses):
            transient = SOLVER.solve_transient(
                [{"id": "R1", "type": "R", "n1": "N", "n2": "0", "value": 1000}],
                {},
                duration_sec=0.002,
                sample_count=3,
                probes=[{"id": "ch1", "nodeId": "N"}],
            )

        self.assertEqual(transient["channels"]["ch1"]["voltages"], [1.0, 1.0, 2.0])
        self.assertEqual(len(transient["failedSteps"]), 1)
        self.assertEqual(len(transient["warnings"]), 1)
        self.assertIn("NONLINEAR_NOT_CONVERGED", transient["warnings"][0])

    def test_function_generator_probe_and_ac_voltmeter_use_solver_samples(self):
        response = run_solver({
            "analysis": {
                "mode": "transient",
                "durationSec": 0.003,
                "sampleCount": 120,
                "probes": [{"id": "cro_CH1", "nodeId": "fg.OUT"}],
            },
            "include_real_world": True,
            "project": {
                "components": [
                    {
                        "id": "fg",
                        "definitionId": "function_generator",
                        "properties": {
                            "waveform": "sine",
                            "freq_hz": 1000,
                            "amplitude": 5,
                            "dc_offset": 2,
                            "phase_deg": 0,
                        },
                        "pins": [
                            {"id": "POS", "name": "POS"},
                            {"id": "NEG", "name": "NEG"},
                            {"id": "OUT", "name": "OUT"},
                            {"id": "GND", "name": "GND"},
                        ],
                    },
                    {
                        "id": "r",
                        "definitionId": "resistor",
                        "properties": {"resistance": "1k"},
                        "pins": [{"id": "1", "name": "1"}, {"id": "2", "name": "2"}],
                    },
                    {"id": "g", "definitionId": "ground", "pins": [{"id": "GND", "name": "GND"}]},
                ],
                "wires": [
                    {"id": "w1", "from": "fg", "fromPin": "OUT", "to": "r", "toPin": "1"},
                    {"id": "w2", "from": "r", "fromPin": "2", "to": "g", "toPin": "GND"},
                    {"id": "w3", "from": "fg", "fromPin": "GND", "to": "g", "toPin": "GND"},
                ],
            },
            "dmm": {"mode": "v_ac", "posNodeId": "fg.OUT", "negNodeId": "g.GND"},
        })

        samples = response["transient"]["channels"]["cro_CH1"]["voltages"]
        self.assertTrue(response["valid"])
        self.assertGreater(max(samples) - min(samples), 9.5)
        self.assertAlmostEqual(response["dmmResult"]["value"], 5 / (2 ** 0.5), delta=0.15)
        self.assertEqual(response["nodeAliases"]["fg.OUT"], "X1.OUT")

    def test_function_generator_pos_neg_pins_drive_rc_transient_probes(self):
        response = run_solver({
            "analysis": {
                "mode": "transient",
                "durationSec": 0.003,
                "sampleCount": 160,
                "probes": [
                    {"id": "cro_CH1", "nodeId": "fg.POS"},
                    {"id": "cro_CH2", "nodeId": "c1.1"},
                ],
            },
            "include_real_world": True,
            "project": {
                "components": [
                    {
                        "id": "fg",
                        "definitionId": "function_generator",
                        "properties": {
                            "waveform": "sine",
                            "freq_hz": 1000,
                            "amplitude": 2.5,
                            "dc_offset": 0,
                        },
                        "pins": [
                            {"id": "POS", "name": "POS"},
                            {"id": "NEG", "name": "NEG"},
                        ],
                    },
                    {
                        "id": "r1",
                        "definitionId": "resistor",
                        "properties": {"resistance": "1k"},
                        "pins": [{"id": "1", "name": "1"}, {"id": "2", "name": "2"}],
                    },
                    {
                        "id": "c1",
                        "definitionId": "capacitor",
                        "properties": {"capacitance": "100nF"},
                        "pins": [{"id": "1", "name": "1"}, {"id": "2", "name": "2"}],
                    },
                    {"id": "gnd", "definitionId": "ground", "pins": [{"id": "GND", "name": "GND"}]},
                ],
                "wires": [
                    {"id": "w1", "from": "fg", "fromPin": "POS", "to": "r1", "toPin": "1"},
                    {"id": "w2", "from": "r1", "fromPin": "2", "to": "c1", "toPin": "1"},
                    {"id": "w3", "from": "c1", "fromPin": "2", "to": "gnd", "toPin": "GND"},
                    {"id": "w4", "from": "fg", "fromPin": "NEG", "to": "gnd", "toPin": "GND"},
                ],
            },
        })

        self.assertTrue(response["valid"], response.get("error"))
        source_samples = response["transient"]["channels"]["cro_CH1"]["voltages"]
        capacitor_samples = response["transient"]["channels"]["cro_CH2"]["voltages"]
        self.assertGreater(max(source_samples) - min(source_samples), 4.8)
        self.assertGreater(max(capacitor_samples) - min(capacitor_samples), 3.8)
        current_samples = response["transient"]["branchCurrents"]
        self.assertTrue(current_samples)
        self.assertGreater(
            max(abs(current) for samples in current_samples.values() for current in samples),
            0.001,
        )

    def test_open_switch_wins_over_stale_closed_state_and_current_requires_series_meter(self):
        payload = {
            "analysis": {"mode": "transient", "durationSec": 0.001, "sampleCount": 64, "probes": []},
            "include_real_world": True,
            "project": {
                "components": [
                    {
                        "id": "bat",
                        "definitionId": "battery",
                        "properties": {"voltage": 9, "internalResistance": 0.2},
                        "pins": [{"id": "+", "name": "+"}, {"id": "-", "name": "-"}],
                    },
                    {"id": "g", "definitionId": "ground", "pins": [{"id": "GND", "name": "GND"}]},
                    {
                        "id": "sw",
                        "definitionId": "spst_switch",
                        "properties": {"closed": False, "state": "closed"},
                        "pins": [{"id": "1", "name": "1"}, {"id": "2", "name": "2"}],
                    },
                    {
                        "id": "r",
                        "definitionId": "resistor",
                        "properties": {"resistance": 330},
                        "pins": [{"id": "1", "name": "1"}, {"id": "2", "name": "2"}],
                    },
                    {
                        "id": "led",
                        "definitionId": "led",
                        "properties": {"forwardVoltage": 2, "conducting": True},
                        "pins": [{"id": "A", "name": "A"}, {"id": "K", "name": "K"}],
                    },
                ],
                "wires": [
                    {"id": "w1", "from": "bat", "fromPin": "+", "to": "sw", "toPin": "1"},
                    {"id": "w2", "from": "sw", "fromPin": "2", "to": "r", "toPin": "1"},
                    {"id": "w3", "from": "r", "fromPin": "2", "to": "led", "toPin": "A"},
                    {"id": "w4", "from": "led", "fromPin": "K", "to": "bat", "toPin": "-"},
                    {"id": "w5", "from": "bat", "fromPin": "-", "to": "g", "toPin": "GND"},
                ],
            },
            "dmm": {"mode": "i_dc"},
        }
        response = run_solver(payload)

        self.assertTrue(response["valid"])
        self.assertAlmostEqual(response["branches"]["led"]["i"], 0, delta=1e-8)
        self.assertIsNone(response["dmmResult"]["value"])
        self.assertEqual(response["dmmResult"]["display"], "SERIES REQUIRED")

        payload["project"]["components"][2]["properties"] = {"closed": True, "state": "open"}
        closed_response = run_solver(payload)
        self.assertGreater(abs(closed_response["branches"]["led"]["i"]), 1e-4)

    def test_dmm_current_mode_inserts_series_sense_on_selected_wire(self):
        payload = {
            "analysis": {"mode": "transient", "durationSec": 0.001, "sampleCount": 8, "probes": []},
            "include_real_world": True,
            "real_world_config": {
                "enable_tolerance": False,
                "enable_thermal_drift": False,
                "enable_noise": False,
            },
            "project": {
                "components": [
                    {
                        "id": "bat",
                        "definitionId": "battery",
                        "properties": {"voltage": 10, "internalResistance": 0.2},
                        "pins": [{"id": "+", "name": "+"}, {"id": "-", "name": "-"}],
                    },
                    {"id": "g", "definitionId": "ground", "pins": [{"id": "GND", "name": "GND"}]},
                    {
                        "id": "r",
                        "definitionId": "resistor",
                        "properties": {"resistance": 1000},
                        "pins": [{"id": "1", "name": "1"}, {"id": "2", "name": "2"}],
                    },
                ],
                "wires": [
                    {"id": "w-source", "from": "bat", "fromPin": "+", "to": "r", "toPin": "1"},
                    {"id": "w-meter", "from": "r", "fromPin": "2", "to": "g", "toPin": "GND"},
                    {"id": "w-ground", "from": "bat", "fromPin": "-", "to": "g", "toPin": "GND"},
                ],
            },
            "dmm": {"mode": "i_dc", "wireId": "w-meter"},
        }

        response = run_solver(payload)

        self.assertTrue(response["valid"])
        self.assertAlmostEqual(response["dmmResult"]["value"], 10 / 1000.2, delta=2e-4)
        self.assertEqual(response["dmmResult"]["unit"], "A")
        payload["dmm"]["current_range"] = "10A"
        ten_amp_response = run_solver(payload)
        self.assertGreater(ten_amp_response["dmmResult"]["value"], response["dmmResult"]["value"])

    def test_dmm_ac_current_mode_reports_rms_current_through_selected_wire(self):
        response = run_solver({
            "analysis": {"mode": "transient", "durationSec": 0.003, "sampleCount": 240, "probes": []},
            "include_real_world": True,
            "project": {
                "components": [
                    {
                        "id": "fg",
                        "definitionId": "function_generator",
                        "properties": {
                            "waveform": "sine",
                            "freq_hz": 1000,
                            "amplitude": 5,
                            "dc_offset": 0,
                        },
                        "pins": [{"id": "OUT", "name": "OUT"}, {"id": "GND", "name": "GND"}],
                    },
                    {
                        "id": "r",
                        "definitionId": "resistor",
                        "properties": {"resistance": 1000},
                        "pins": [{"id": "1", "name": "1"}, {"id": "2", "name": "2"}],
                    },
                    {"id": "g", "definitionId": "ground", "pins": [{"id": "GND", "name": "GND"}]},
                ],
                "wires": [
                    {"id": "w-source", "from": "fg", "fromPin": "OUT", "to": "r", "toPin": "1"},
                    {"id": "w-meter", "from": "r", "fromPin": "2", "to": "g", "toPin": "GND"},
                    {"id": "w-ground", "from": "fg", "fromPin": "GND", "to": "g", "toPin": "GND"},
                ],
            },
            "dmm": {"mode": "i_ac", "wireId": "w-meter"},
        })

        self.assertTrue(response["valid"])
        self.assertAlmostEqual(response["dmmResult"]["value"], 5 / (2 ** 0.5 * 1000), delta=1.5e-4)

    def test_dmm_current_mode_rejects_unknown_wire_instead_of_sampling_other_branch(self):
        response = run_solver({
            "analysis": {"mode": "mna"},
            "project": {
                "components": [
                    {"id": "v", "definitionId": "vcc", "properties": {"voltage": 5}, "pins": [{"id": "VCC", "name": "VCC"}]},
                ],
                "wires": [],
            },
            "dmm": {"mode": "i_dc", "wireId": "missing-wire"},
        })

        self.assertEqual(response["dmmResult"]["value"], None)
        self.assertEqual(response["dmmResult"]["display"], "WIRE NOT FOUND")
        self.assertTrue(any("was not found" in warning for warning in response["warnings"]))


if __name__ == "__main__":
    unittest.main()

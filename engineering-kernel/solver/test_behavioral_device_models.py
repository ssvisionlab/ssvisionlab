import json
import subprocess
import sys
import unittest
from pathlib import Path


SOLVER = Path(__file__).with_name("solve_circuit_cli.py")


def run_solver(payload):
    result = subprocess.run(
        [sys.executable, str(SOLVER)],
        input=json.dumps(payload),
        text=True,
        capture_output=True,
        timeout=10,
        check=True,
    )
    return json.loads(result.stdout)


def solve_netlist(components):
    return run_solver({"analysis": "mna", "netlist": {"components": components}})


class BehavioralDeviceModelTests(unittest.TestCase):
    def test_linear_regulator_regulates_with_dropout_quiescent_current_and_current_limit(self):
        components = [
            {"id": "VIN", "type": "V", "n1": "IN", "n2": "0", "value": 12.0},
            {
                "id": "U1", "type": "lm7805_model", "in_node": "IN",
                "gnd_node": "0", "out": "OUT", "n1": "IN", "n2": "OUT",
            },
            {"id": "RL", "type": "R", "n1": "OUT", "n2": "0", "value": 1000.0},
        ]
        regulated = solve_netlist(components)
        self.assertTrue(regulated["valid"], regulated)
        self.assertAlmostEqual(regulated["nodeVoltages"]["OUT"], 5.0, delta=0.01)
        self.assertAlmostEqual(regulated["branches"]["U1__IQ"]["i"], 0.005, delta=1e-6)
        self.assertTrue(regulated["behavioralModelsConverged"])

        components[0]["value"] = 6.0
        dropout = solve_netlist(components)
        self.assertTrue(dropout["valid"], dropout)
        self.assertAlmostEqual(dropout["nodeVoltages"]["OUT"], 4.0, delta=0.02)

        components[0]["value"] = 12.0
        components[2]["value"] = 1.0
        limited = solve_netlist(components)
        self.assertTrue(limited["valid"], limited)
        self.assertLessEqual(limited["branches"]["U1__ROUT"]["i"], 1.50001)
        self.assertGreater(limited["branches"]["U1__ROUT"]["i"], 1.49)

    def test_lm317_uses_adjustment_ratio_and_regulator_fault_modes(self):
        base = [
            {"id": "VIN", "type": "V", "n1": "IN", "n2": "0", "value": 12.0},
            {
                "id": "U1", "type": "lm317_model", "in_node": "IN",
                "gnd_node": "0", "out": "OUT", "n1": "IN", "n2": "OUT",
                "properties": {"r1": 240.0, "r2": 720.0},
            },
            {"id": "RL", "type": "R", "n1": "OUT", "n2": "0", "value": 1000.0},
        ]
        adjusted = solve_netlist(base)
        self.assertTrue(adjusted["valid"], adjusted)
        self.assertAlmostEqual(adjusted["nodeVoltages"]["OUT"], 5.036, delta=0.02)

        expected = {
            "open": 0.0,
            "short": 12.0,
            "no_regulation": 12.0,
            "missing_ground": 0.0,
            "stuck_low": 0.0,
        }
        for fault, voltage in expected.items():
            with self.subTest(fault=fault):
                components = [dict(component) for component in base]
                components[1]["type"] = "lm7805_model"
                components[1]["properties"] = {"fault": fault}
                result = solve_netlist(components)
                self.assertTrue(result["valid"], result)
                self.assertAlmostEqual(result["nodeVoltages"]["OUT"], voltage, delta=0.1)

    def test_project_catalog_regulator_is_routed_to_behavioral_model_without_skip_warning(self):
        response = run_solver({
            "analysis": "mna",
            "project": {
                "components": [
                    {"id": "VIN", "definitionId": "dc_voltage", "properties": {"voltage": 12}, "pins": [{"name": "+"}, {"name": "-"}]},
                    {"id": "U1", "definitionId": "lm7805", "pins": [{"name": "IN"}, {"name": "GND"}, {"name": "OUT"}]},
                    {"id": "RL", "definitionId": "resistor", "properties": {"resistance": 1000}, "pins": [{"name": "1"}, {"name": "2"}]},
                    {"id": "GND", "definitionId": "ground", "pins": [{"name": "GND"}]},
                ],
                "wires": [
                    {"id": "w1", "from": "VIN", "fromPin": "+", "to": "U1", "toPin": "IN"},
                    {"id": "w2", "from": "VIN", "fromPin": "-", "to": "GND", "toPin": "GND"},
                    {"id": "w3", "from": "U1", "fromPin": "GND", "to": "GND", "toPin": "GND"},
                    {"id": "w4", "from": "U1", "fromPin": "OUT", "to": "RL", "toPin": "1"},
                    {"id": "w5", "from": "RL", "fromPin": "2", "to": "GND", "toPin": "GND"},
                ],
            },
        })
        self.assertTrue(response["valid"], response)
        self.assertAlmostEqual(response["nodeVoltages"][response["nodeAliases"]["U1.OUT"]], 5.0, delta=0.02)
        self.assertFalse(any("Skipped 'lm7805'" in warning for warning in response.get("warnings", [])))

        project = {
            "components": [
                {"id": "VIN", "definitionId": "dc_voltage", "properties": {"voltage": 12}, "pins": [{"name": "+"}, {"name": "-"}]},
                {"id": "U1", "definitionId": "lm7805", "properties": {"fault": "stuck_low"}, "pins": [{"name": "IN"}, {"name": "GND"}, {"name": "OUT"}]},
                {"id": "RL", "definitionId": "resistor", "properties": {"resistance": 1000}, "pins": [{"name": "1"}, {"name": "2"}]},
                {"id": "GND", "definitionId": "ground", "pins": [{"name": "GND"}]},
            ],
            "wires": [
                {"id": "w1", "from": "VIN", "fromPin": "+", "to": "U1", "toPin": "IN"},
                {"id": "w2", "from": "VIN", "fromPin": "-", "to": "GND", "toPin": "GND"},
                {"id": "w3", "from": "U1", "fromPin": "GND", "to": "GND", "toPin": "GND"},
                {"id": "w4", "from": "U1", "fromPin": "OUT", "to": "RL", "toPin": "1"},
                {"id": "w5", "from": "RL", "fromPin": "2", "to": "GND", "toPin": "GND"},
            ],
        }
        faulted = run_solver({"analysis": "mna", "project": project})
        self.assertTrue(faulted["valid"], faulted)
        self.assertAlmostEqual(faulted["nodeVoltages"][faulted["nodeAliases"]["U1.OUT"]], 0.0, delta=0.01)

    def test_opamp_clips_to_supply_and_loaded_output_droops(self):
        response = solve_netlist([
            {"id": "VP", "type": "V", "n1": "VP", "n2": "0", "value": 5.0},
            {"id": "VN", "type": "V", "n1": "0", "n2": "VN", "value": 5.0},
            {"id": "VIN", "type": "V", "n1": "VIN", "n2": "0", "value": 1.0},
            {
                "id": "U1", "type": "opamp", "n1": "VIN", "n2": "0",
                "in_pos": "VIN", "in_neg": "0", "out": "OUT",
                "vcc_node": "VP", "vee_node": "VN",
                "properties": {"gain": 100000, "outputResistance": 50},
            },
            {"id": "RL", "type": "R", "n1": "OUT", "n2": "0", "value": 1000.0},
        ])
        self.assertTrue(response["valid"], response)
        self.assertAlmostEqual(response["nodeVoltages"]["OUT"], 3.3333, delta=0.03)
        self.assertTrue(response["behavioralModelsConverged"])

    def test_comparator_changes_state_with_input_polarity(self):
        components = [
            {"id": "VP", "type": "V", "n1": "VP", "n2": "0", "value": 5.0},
            {"id": "VIN", "type": "V", "n1": "VIN", "n2": "0", "value": 1.0},
            {
                "id": "U1", "type": "comparator", "n1": "VIN", "n2": "0",
                "in_pos": "VIN", "in_neg": "0", "out": "OUT",
                "vcc_node": "VP", "vee_node": "0",
            },
            {"id": "RLOAD", "type": "R", "n1": "OUT", "n2": "0", "value": 10000.0},
        ]
        high = solve_netlist(components)
        self.assertTrue(high["valid"], high)
        self.assertGreater(high["nodeVoltages"]["OUT"], 4.5)

        components[1]["value"] = -1.0
        low = solve_netlist(components)
        self.assertTrue(low["valid"], low)
        self.assertLess(low["nodeVoltages"]["OUT"], 0.1)

    def test_bjt_base_bias_controls_collector_and_mosfet_gate_controls_channel(self):
        bjt = solve_netlist([
            {"id": "VCC", "type": "V", "n1": "VCC", "n2": "0", "value": 5.0},
            {"id": "VB", "type": "V", "n1": "VB", "n2": "0", "value": 5.0},
            {"id": "RB", "type": "R", "n1": "VB", "n2": "B", "value": 10000.0},
            {"id": "RC", "type": "R", "n1": "VCC", "n2": "C", "value": 1000.0},
            {
                "id": "Q1", "type": "bjt_npn", "n1": "B", "n2": "C",
                "base": "B", "collector": "C", "emitter": "0",
                "properties": {"beta": 100},
            },
        ])
        self.assertTrue(bjt["valid"], bjt)
        self.assertAlmostEqual(bjt["nodeVoltages"]["C"], 0.2, delta=0.02)

        fet_components = [
            {"id": "VDD", "type": "V", "n1": "VDD", "n2": "0", "value": 5.0},
            {"id": "VG", "type": "V", "n1": "G", "n2": "0", "value": 5.0},
            {"id": "RD", "type": "R", "n1": "VDD", "n2": "D", "value": 1000.0},
            {
                "id": "M1", "type": "mosfet_n", "n1": "G", "n2": "D",
                "gate": "G", "drain": "D", "source": "0",
                "properties": {"threshold": 2.0, "rdsOn": 0.1},
            },
        ]
        on = solve_netlist(fet_components)
        self.assertTrue(on["valid"], on)
        self.assertLess(on["nodeVoltages"]["D"], 0.01)

        fet_components[1]["value"] = 0.0
        off = solve_netlist(fet_components)
        self.assertTrue(off["valid"], off)
        self.assertGreater(off["nodeVoltages"]["D"], 4.9)

    def test_relay_contacts_follow_coil_current(self):
        components = [
            {"id": "VCC", "type": "V", "n1": "VCC", "n2": "0", "value": 5.0},
            {"id": "COIL", "type": "V", "n1": "COIL", "n2": "0", "value": 5.0},
            {
                "id": "K1", "type": "relay", "n1": "COIL", "n2": "0",
                "com": "VCC", "no": "OUT", "properties": {
                    "coilResistance": 250, "pickupCurrent": 0.01,
                },
            },
            {"id": "RL", "type": "R", "n1": "OUT", "n2": "0", "value": 1000.0},
        ]
        energized = solve_netlist(components)
        self.assertTrue(energized["valid"], energized)
        self.assertGreater(energized["nodeVoltages"]["OUT"], 4.9)

        components[1]["value"] = 0.0
        released = solve_netlist(components)
        self.assertTrue(released["valid"], released)
        self.assertLess(released["nodeVoltages"]["OUT"], 1e-8)

    def test_diode_is_off_in_reverse_bias_and_conducts_forward(self):
        components = [
            {"id": "V1", "type": "V", "n1": "0", "n2": "A", "value": 5.0},
            {"id": "D1", "type": "diode", "n1": "A", "n2": "K", "vf": 0.7},
            {"id": "RL", "type": "R", "n1": "K", "n2": "0", "value": 1000.0},
        ]
        reverse = solve_netlist(components)
        self.assertTrue(reverse["valid"], reverse)
        self.assertLess(abs(reverse["branches"]["D1"]["i"]), 1e-8)

        components[0]["n1"], components[0]["n2"] = "A", "0"
        forward = solve_netlist(components)
        self.assertTrue(forward["valid"], forward)
        self.assertAlmostEqual(forward["branches"]["D1__D_VF"]["v_drop"], 0.7, delta=1e-4)
        self.assertGreater(forward["branches"]["D1"]["i"], 0.004)

    def test_dmm_diode_mode_uses_test_current_and_reports_reverse_as_ol(self):
        components = [
            {"id": "D1", "type": "diode", "n1": "A", "n2": "0", "vf": 0.7},
        ]
        forward = run_solver({
            "analysis": "mna",
            "netlist": {"components": components},
            "dmm": {"mode": "diode", "posNodeId": "A", "negNodeId": "0"},
        })
        self.assertAlmostEqual(forward["dmmResult"]["value"], 0.702, delta=0.01)

        reverse = run_solver({
            "analysis": "mna",
            "netlist": {"components": components},
            "dmm": {"mode": "diode", "posNodeId": "0", "negNodeId": "A"},
        })
        self.assertEqual(reverse["dmmResult"]["display"], "OL")

    def test_ac_current_meter_uses_transient_branch_rms(self):
        response = run_solver({
            "analysis": {
                "mode": "mna",
                "durationSec": 0.02,
                "sampleCount": 401,
            },
            "netlist": {
                "components": [
                    {
                        "id": "FG1", "type": "function_generator", "n1": "N1", "n2": "0",
                        "waveform": "sine", "amplitude": 1.0, "freq_hz": 50.0,
                    },
                    {"id": "R1", "type": "resistor", "n1": "N1", "n2": "0", "value": 100.0},
                ],
            },
            "dmm": {"mode": "i_ac", "branchId": "R1"},
        })
        self.assertTrue(response["valid"], response)
        self.assertAlmostEqual(response["dmmResult"]["value"], 0.00707, delta=0.0002)

    def test_project_logic_ic_maps_dip_gate_and_requires_power(self):
        pins = [
            {"id": label, "name": label}
            for label in ("1A", "1B", "1Y", "2A", "2B", "2Y", "3A", "3B", "3Y", "4A", "4B", "4Y", "GND", "VCC")
        ]
        components = [
            {"id": "gnd", "definitionId": "ground", "pins": [{"id": "GND", "name": "GND"}]},
            {"id": "vcc", "definitionId": "dc_voltage", "properties": {"voltage": 5}, "pins": [{"id": "+", "name": "+"}, {"id": "-", "name": "-"}]},
            {"id": "a", "definitionId": "dc_voltage", "properties": {"voltage": 5}, "pins": [{"id": "+", "name": "+"}, {"id": "-", "name": "-"}]},
            {"id": "b", "definitionId": "dc_voltage", "properties": {"voltage": 5}, "pins": [{"id": "+", "name": "+"}, {"id": "-", "name": "-"}]},
            {"id": "u1", "definitionId": "sn74hc00", "pins": pins},
            {"id": "load", "definitionId": "resistor", "properties": {"resistance": 10000}, "pins": [{"id": "1", "name": "1"}, {"id": "2", "name": "2"}]},
        ]
        wires = [
            {"id": "g1", "from": "vcc", "fromPin": "-", "to": "gnd", "toPin": "GND"},
            {"id": "g2", "from": "a", "fromPin": "-", "to": "gnd", "toPin": "GND"},
            {"id": "g3", "from": "b", "fromPin": "-", "to": "gnd", "toPin": "GND"},
            {"id": "g4", "from": "u1", "fromPin": "GND", "to": "gnd", "toPin": "GND"},
            {"id": "p1", "from": "vcc", "fromPin": "+", "to": "u1", "toPin": "VCC"},
            {"id": "p2", "from": "a", "fromPin": "+", "to": "u1", "toPin": "1A"},
            {"id": "p3", "from": "b", "fromPin": "+", "to": "u1", "toPin": "1B"},
            {"id": "p4", "from": "u1", "fromPin": "1Y", "to": "load", "toPin": "1"},
            {"id": "p5", "from": "load", "fromPin": "2", "to": "gnd", "toPin": "GND"},
        ]
        response = run_solver({
            "analysis": "mna",
            "project": {"components": components, "wires": wires},
        })
        self.assertTrue(response["valid"], response)
        self.assertTrue(any("combinational gate-level behavior is implemented" in warning for warning in response["warnings"]))
        output_node = response["nodeAliases"]["u1.1Y"]
        self.assertLess(response["nodeVoltages"][output_node], 0.1)


if __name__ == "__main__":
    unittest.main()

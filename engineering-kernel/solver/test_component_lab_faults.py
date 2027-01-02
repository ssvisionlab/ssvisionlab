import json
import subprocess
import sys
import unittest
from pathlib import Path

from parser import parse_project_json


SOLVER = Path(__file__).with_name("solve_circuit_cli.py")


def run_solver(payload):
    result = subprocess.run(
        [sys.executable, str(SOLVER)],
        input=json.dumps(payload),
        text=True,
        capture_output=True,
        timeout=10,
        check=False,
    )
    if result.returncode:
        raise AssertionError(result.stderr)
    return json.loads(result.stdout)


def run_dmm(components, mode, pos, neg):
    with_reference = [
        *components,
        {"id": "DMM_REF", "type": "R", "n1": neg, "n2": "0", "value": 1e12},
    ]
    return run_solver({
        "analysis": "mna",
        "netlist": {"components": with_reference},
        "dmm": {"mode": mode, "posNodeId": pos, "negNodeId": neg},
    })["dmmResult"]


class ComponentLabFaultTests(unittest.TestCase):
    def test_grounded_lab_psu_fixture_resolves_probes_and_meter_readings(self):
        project = {
            "components": [
                {"id": "DUT", "definitionId": "resistor", "properties": {"resistance": 1000}, "pins": [{"name": "1"}, {"name": "2"}]},
                {"id": "GND", "definitionId": "ground", "properties": {}, "pins": [{"name": "GND"}]},
                {"id": "PSU", "definitionId": "dc_voltage", "properties": {"voltage": 5}, "pins": [{"name": "POS"}, {"name": "NEG"}]},
                {"id": "R_LIMIT", "definitionId": "resistor", "properties": {"resistance": 100}, "pins": [{"name": "1"}, {"name": "2"}]},
            ],
            "wires": [
                {"id": "LAB_W_PSU_LIMIT", "from": "PSU", "fromPin": "POS", "to": "R_LIMIT", "toPin": "1"},
                {"id": "LAB_W_LIMIT_DUT", "from": "R_LIMIT", "fromPin": "2", "to": "DUT", "toPin": "1"},
                {"id": "LAB_W_DUT_RETURN", "from": "DUT", "fromPin": "2", "to": "GND", "toPin": "GND"},
                {"id": "LAB_W_PSU_GND", "from": "PSU", "fromPin": "NEG", "to": "GND", "toPin": "GND"},
            ],
        }

        def measure(mode):
            return run_solver({
                "analysis": {
                    "mode": "transient",
                    "durationSec": 0.01,
                    "sampleCount": 101,
                    "probes": [
                        {"id": "cro_CH1", "nodeId": "DUT.1"},
                        {"id": "cro_CH2", "nodeId": "DUT.2"},
                    ],
                },
                "include_real_world": True,
                "real_world_config": {
                    "enable_tolerance": False,
                    "enable_thermal_drift": False,
                    "enable_noise": False,
                },
                "project": project,
                "dmm": {
                    "mode": mode,
                    "posNodeId": "DUT.1",
                    "negNodeId": "DUT.2",
                    "wireId": "LAB_W_LIMIT_DUT",
                },
            })

        voltage = measure("v_dc")
        current = measure("i_dc")
        self.assertTrue(voltage["valid"], voltage)
        self.assertAlmostEqual(voltage["dmmResult"]["value"], 5 * 1000 / 1100, delta=0.01)
        self.assertAlmostEqual(current["dmmResult"]["value"], 5 / 1100, delta=0.00002)
        self.assertEqual(voltage["warnings"], [])
        self.assertEqual(voltage["diagnostics"], [])
        self.assertIn("DUT.1", voltage["nodeAliases"])
        self.assertIn("DUT.2", voltage["nodeAliases"])
        self.assertEqual(set(voltage["transient"]["channels"]), {"cro_CH1", "cro_CH2", "__dmm_pos", "__dmm_neg"})

    def test_lab_short_and_led_current_reach_psu_source_branch(self):
        def solve(definition_id, properties, pins, connections, voltage):
            components = [
                {"id": "DUT", "definitionId": definition_id, "properties": properties, "pins": [{"name": pin} for pin in pins]},
                {"id": "PSU", "definitionId": "dc_voltage", "properties": {"voltage": voltage}, "pins": [{"name": "POS"}, {"name": "NEG"}]},
                {"id": "GND", "definitionId": "ground", "properties": {}, "pins": [{"name": "GND"}]},
            ]
            wires = [
                {"id": "LAB_W_PSU_DUT", "from": "PSU", "fromPin": "POS", "to": "DUT", "toPin": connections[0]},
                {"id": "LAB_W_DUT_RETURN", "from": "DUT", "fromPin": connections[1], "to": "GND", "toPin": "GND"},
                {"id": "LAB_W_PSU_GND", "from": "PSU", "fromPin": "NEG", "to": "GND", "toPin": "GND"},
            ]
            return run_solver({
                "analysis": {"mode": "transient", "durationSec": 0.01, "sampleCount": 101, "probes": []},
                "project": {"components": components, "wires": wires},
            })

        shorted = solve(
            "resistor", {"resistance": 1000, "fault": "short"}, ["1", "2"], ["1", "2"], 5,
        )
        self.assertTrue(shorted["valid"], shorted)
        self.assertGreater(abs(shorted["branches"]["PSU"]["i"]), 1.0)
        self.assertGreater(abs(shorted["branches"]["DUT"]["i"]), 1.0)

        led = solve(
            "led", {"forwardVoltage": 2.0, "rOn": 15}, ["A", "K"], ["A", "K"], 5,
        )
        self.assertTrue(led["valid"], led)
        self.assertGreater(abs(led["branches"]["PSU"]["i"]), 0.001)
        self.assertGreater(abs(led["branches"]["DUT"]["i"]), 0.001)

    def test_custom_ic_lab_socket_resolves_declared_port_bindings(self):
        project = {
            "components": [
                {
                    "id": "DUT",
                    "type": "custom_ic",
                    "definitionId": "custom_ic",
                    "icId": "lab_resistor_ic",
                    "portBindings": {"A": "DUT.A", "B": "DUT.B"},
                    "internal": {
                        "components": [
                            {"id": "PORT_A", "definitionId": "port", "properties": {"name": "A"}, "pins": [{"name": "1"}]},
                            {"id": "R1", "definitionId": "resistor", "properties": {"resistance": 1000}, "pins": [{"name": "1"}, {"name": "2"}]},
                            {"id": "PORT_B", "definitionId": "port", "properties": {"name": "B"}, "pins": [{"name": "1"}]},
                        ],
                        "wires": [
                            {"id": "WI1", "from": "PORT_A", "fromPin": "1", "to": "R1", "toPin": "1"},
                            {"id": "WI2", "from": "R1", "fromPin": "2", "to": "PORT_B", "toPin": "1"},
                        ],
                    },
                    "pins": [{"name": "A"}, {"name": "B"}],
                },
                {"id": "PSU", "definitionId": "dc_voltage", "properties": {"voltage": 5}, "pins": [{"name": "POS"}, {"name": "NEG"}]},
                {"id": "GND", "definitionId": "ground", "properties": {}, "pins": [{"name": "GND"}]},
            ],
            "wires": [
                {"id": "WP", "from": "PSU", "fromPin": "POS", "to": "DUT", "toPin": "A"},
                {"id": "WG", "from": "DUT", "fromPin": "B", "to": "GND", "toPin": "GND"},
                {"id": "WN", "from": "PSU", "fromPin": "NEG", "to": "GND", "toPin": "GND"},
            ],
        }
        result = run_solver({
            "analysis": {
                "mode": "transient",
                "durationSec": 0.01,
                "sampleCount": 101,
                "probes": [{"id": "cro_CH1", "nodeId": "DUT.A"}],
            },
            "project": project,
            "dmm": {"mode": "v_dc", "posNodeId": "DUT.A", "negNodeId": "DUT.B"},
        })

        self.assertTrue(result["valid"], result)
        self.assertAlmostEqual(result["dmmResult"]["value"], 5.0, delta=0.01)
        self.assertIn("DUT.A", result["nodeAliases"])
        self.assertIn("DUT.B", result["nodeAliases"])
        self.assertTrue(any(branch_id.endswith("R1") for branch_id in result["branches"]))
        self.assertFalse(any("could not be resolved" in warning for warning in result["warnings"]))

    def test_function_generator_ac_meter_reports_rms_from_five_vpp_sine(self):
        result = run_solver({
            "analysis": {
                "mode": "transient",
                "durationSec": 0.01,
                "sampleCount": 1001,
                "probes": [],
            },
            "project": {
                "components": [
                    {
                        "id": "FG",
                        "definitionId": "function_generator",
                        "properties": {
                            "waveform": "sine",
                            "frequency": 1,
                            "frequencyUnit": "kHz",
                            "freq_hz": 1000,
                            "amplitude": 2.5,
                            "dc_offset": 0,
                            "duty_cycle": 0.5,
                        },
                        "pins": [{"name": "OUT"}, {"name": "GND"}],
                    },
                    {"id": "GND", "definitionId": "ground", "pins": [{"name": "GND"}]},
                ],
                "wires": [{"id": "WG", "from": "FG", "fromPin": "GND", "to": "GND", "toPin": "GND"}],
            },
            "dmm": {"mode": "v_ac", "posNodeId": "FG.OUT", "negNodeId": "FG.GND"},
        })

        self.assertAlmostEqual(result["dmmResult"]["value"], 2.5 / (2 ** 0.5), delta=0.01)
        self.assertEqual(result["dmmResult"]["unit"], "Vrms")
        self.assertEqual(result["warnings"], [])

    def test_function_generator_mna_stamps_configured_ac_phasor_not_time_zero(self):
        project = {
            "components": [
                {
                    "id": "FG",
                    "definitionId": "function_generator",
                    "properties": {
                        "waveform": "sine",
                        "frequency": 1,
                        "frequencyUnit": "kHz",
                        "freq_hz": 1000,
                        "amplitude": 2.5,
                        "dc_offset": 0,
                        "duty_cycle": 0.5,
                    },
                    "pins": [{"name": "OUT"}, {"name": "GND"}],
                },
                {"id": "GND", "definitionId": "ground", "pins": [{"name": "GND"}]},
            ],
            "wires": [{"id": "WG", "from": "FG", "fromPin": "GND", "to": "GND", "toPin": "GND"}],
        }
        result = run_solver({"analysis": "mna", "freq_hz": 1000, "project": project})

        self.assertTrue(result["valid"], result)
        output_node = result["nodeAliases"]["FG.OUT"]
        self.assertAlmostEqual(result["nodeVoltages"][output_node]["mag"], 2.5, places=4)
        self.assertEqual(result["warnings"], [])

    def test_wire_material_and_fault_resistance(self):
        project = {
            "components": [
                {"id": "R1", "definitionId": "resistor", "properties": {"resistance": 1000}, "pins": [{"name": "1"}, {"name": "2"}]},
                {"id": "R2", "definitionId": "resistor", "properties": {"resistance": 1000}, "pins": [{"name": "1"}, {"name": "2"}]},
            ],
            "wires": [
                {"id": "W1", "from": "R1", "fromPin": "1", "to": "R2", "toPin": "1", "awg": 22, "lengthMeters": 1, "material": "copper"},
            ],
        }
        copper, _ = parse_project_json(project, include_real_world=True)
        wire_copper = next(c for c in copper if c["id"] == "W_W1")["value"]
        project["wires"][0]["material"] = "nichrome"
        nichrome, _ = parse_project_json(project, include_real_world=True)
        wire_nichrome = next(c for c in nichrome if c["id"] == "W_W1")["value"]
        self.assertGreater(wire_nichrome, wire_copper * 50)

        project["wires"][0]["properties"] = {"fault": "corroded"}
        corroded, _ = parse_project_json(project, include_real_world=True)
        self.assertGreaterEqual(next(c for c in corroded if c["id"] == "W_W1")["value"], 25)
        project["wires"][0]["properties"] = {"fault": "open"}
        opened, _ = parse_project_json(project, include_real_world=True)
        self.assertEqual(next(c for c in opened if c["id"] == "W_W1")["value"], 1e12)

    def test_diode_meter_distinguishes_healthy_short_and_open(self):
        base = {"id": "D1", "type": "diode", "n1": "A", "n2": "K", "vf": 0.7}
        healthy = run_dmm([base], "diode", "A", "K")
        self.assertAlmostEqual(healthy["value"], 0.702, delta=0.01)
        shorted = run_dmm([{**base, "properties": {"fault": "short"}}], "diode", "A", "K")
        self.assertEqual(shorted["value"], 0.0)
        opened = run_dmm([{**base, "properties": {"fault": "open"}}], "diode", "A", "K")
        self.assertEqual(opened["display"], "OL")

    def test_bjt_meter_distinguishes_be_and_ce_faults(self):
        def transistor(fault=None):
            return {
                "id": "Q1", "type": "bjt_npn", "base": "B", "collector": "C", "emitter": "E",
                "n1": "B", "n2": "C", "properties": {"fault": fault} if fault else {},
            }

        healthy_be = run_dmm([transistor()], "diode", "B", "E")
        self.assertAlmostEqual(healthy_be["value"], 0.65)
        short_be = run_dmm([transistor("be_short")], "resistance", "B", "E")
        self.assertAlmostEqual(short_be["value"], 0.05, places=2)
        short_ce = run_dmm([transistor("ce_short")], "continuity", "C", "E")
        self.assertTrue(short_ce["continuityBeep"])
        open_be = run_dmm([transistor("be_open")], "resistance", "B", "E")
        self.assertEqual(open_be["display"], "OL")

    def test_leaky_capacitor_and_ds_short_mosfet_are_stamped(self):
        result = run_solver({
            "analysis": "mna",
            "netlist": {"components": [
                {"id": "C1", "type": "capacitor", "n1": "A", "n2": "0", "value": 1e-6, "properties": {"fault": "leaky", "esr": 0.2}},
                {"id": "M1", "type": "mosfet_n", "gate": "G", "drain": "D", "source": "0", "n1": "G", "n2": "D", "properties": {"fault": "ds_short"}},
            ]},
        })
        self.assertTrue(result["valid"], result)
        self.assertIn("C1__LEAK", result["branches"])
        self.assertAlmostEqual(result["branches"]["M1"]["v_drop"], 0.0, places=3)

    def test_stuck_low_logic_fault_overrides_inputs(self):
        result = run_solver({
            "analysis": "mna",
            "netlist": {"components": [
                {"id": "VCC", "type": "V", "n1": "VCC", "n2": "0", "value": 5},
                {"id": "A", "type": "V", "n1": "A", "n2": "0", "value": 5},
                {"id": "G1", "type": "and", "inputs": ["A", "A"], "out": "Y", "vcc_node": "VCC", "gnd_node": "0", "properties": {"fault": "stuck_low"}},
                {"id": "RL", "type": "R", "n1": "Y", "n2": "0", "value": 1000},
            ]},
        })
        self.assertTrue(result["valid"], result)
        self.assertAlmostEqual(result["nodeVoltages"]["Y"], 0.0, places=2)


if __name__ == "__main__":
    unittest.main()

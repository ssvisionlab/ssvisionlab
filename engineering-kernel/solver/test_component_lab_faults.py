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

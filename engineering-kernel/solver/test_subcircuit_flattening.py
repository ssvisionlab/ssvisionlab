import json
import subprocess
import sys
import unittest
from pathlib import Path

SOLVER = Path(__file__).with_name("solve_circuit_cli.py")


def run_solver(payload):
    proc = subprocess.run(
        [sys.executable, str(SOLVER)],
        input=json.dumps(payload),
        text=True,
        capture_output=True,
        timeout=5,
        check=True,
    )
    return json.loads(proc.stdout)


class TestSubcircuitFlattening(unittest.TestCase):
    def test_flattens_divider_subcircuit_and_emits_signed_i(self):
        payload = {
            "analysis": "mna",
            "freq_hz": 0.0,
            "netlist": {
                "components": [
                    {"id": "V1", "type": "V", "n1": "VIN", "n2": "0", "value": 10.0},
                    {
                        "id": "U1",
                        "type": "custom_ic",
                        "icId": "div-1",
                        "portBindings": {"IN": "VIN", "OUT": "VMID", "GND": "0"},
                        "internal": {
                            "components": [
                                {"id": "R1", "type": "R", "n1": "IN", "n2": "OUT", "value": 1000.0},
                                {"id": "R2", "type": "R", "n1": "OUT", "n2": "GND", "value": 1000.0},
                            ]
                        },
                    },
                ]
            },
        }
        out = run_solver(payload)
        self.assertTrue(out["valid"], out)
        self.assertAlmostEqual(out["nodeVoltages"]["VMID"], 5.0, places=4)
        self.assertIn("U1__R1", out["branches"])
        self.assertAlmostEqual(out["branches"]["U1__R1"]["i"], 0.005, places=6)
        self.assertAlmostEqual(out["branches"]["V1"]["i"], -0.005, places=6)
        self.assertEqual(out["freq_hz"], 0.0)
        self.assertTrue(len(out["steps"]) > 0)

    def test_cycle_detection(self):
        payload = {
            "analysis": "mna",
            "freq_hz": 0.0,
            "netlist": {
                "components": [
                    {"id": "V1", "type": "V", "n1": "N1", "n2": "0", "value": 5.0},
                    {
                        "id": "U1",
                        "type": "custom_ic",
                        "icId": "ic_loop",
                        "portBindings": {"A": "N1", "B": "0"},
                        "internal": {
                            "components": [
                                {
                                    "id": "U2",
                                    "type": "custom_ic",
                                    "icId": "ic_loop",
                                    "portBindings": {"A": "A", "B": "B"},
                                    "internal": {"components": []},
                                }
                            ]
                        },
                    },
                ]
            },
        }
        out = run_solver(payload)
        self.assertFalse(out["valid"])
        self.assertIn("SUBCIRCUIT_CYCLE", out["error"])

    def test_max_depth_10_exceeded(self):
        inner = {"components": [{"id": "R1", "type": "R", "n1": "A", "n2": "B", "value": 100.0}]}
        for d in range(11):
            inner = {
                "components": [
                    {
                        "id": f"U{d}",
                        "type": "custom_ic",
                        "icId": f"ic_{d}",
                        "portBindings": {"A": "A", "B": "B"},
                        "internal": inner,
                    }
                ]
            }
        payload = {
            "analysis": "mna",
            "freq_hz": 0.0,
            "netlist": {
                "components": [
                    {"id": "V1", "type": "V", "n1": "N1", "n2": "0", "value": 5.0},
                    {
                        "id": "TOP",
                        "type": "custom_ic",
                        "icId": "ic_top",
                        "portBindings": {"A": "N1", "B": "0"},
                        "internal": inner,
                    },
                ]
            },
        }
        out = run_solver(payload)
        self.assertFalse(out["valid"])
        self.assertIn("SUBCIRCUIT_MAX_DEPTH", out["error"])


if __name__ == "__main__":
    unittest.main()

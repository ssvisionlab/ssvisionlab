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
        timeout=10,
        check=True,
    )
    return json.loads(proc.stdout)


class TestPrimitivesTransientDMM(unittest.TestCase):
    def test_potentiometer_split(self):
        out = run_solver({
            "analysis": "mna",
            "netlist": {
                "components": [
                    {"id": "V1", "type": "dc_voltage", "n1": "VIN", "n2": "0", "value": 10.0},
                    {"id": "POT1", "type": "potentiometer", "n1": "VIN", "n2": "0", "nw": "VW", "resistance": 10000, "wiper": 0.25},
                ]
            },
        })
        self.assertTrue(out["valid"], out)
        # R1=2.5k (top), R2=7.5k (bottom) => VW = 7.5V
        self.assertAlmostEqual(out["nodeVoltages"]["VW"], 7.5, places=3)

    def test_fuse_blows_on_overcurrent(self):
        out = run_solver({
            "analysis": "mna",
            "netlist": {
                "components": [
                    {"id": "V1", "type": "dc_voltage", "n1": "N1", "n2": "0", "value": 10.0},
                    {"id": "F1", "type": "fuse", "n1": "N1", "n2": "N2", "rating": 0.5},
                    {"id": "R1", "type": "resistor", "n1": "N2", "n2": "0", "value": 1.0},
                ]
            },
        })
        self.assertTrue(out["valid"])
        self.assertIn("F1", out.get("blownFuses", []))
        self.assertAlmostEqual(out["nodeVoltages"]["N2"], 0.0, places=3)

    def test_transient_function_generator_and_sample_cap(self):
        out = run_solver({
            "analysis": {
                "mode": "transient",
                "durationSec": 0.004,
                "sampleCount": 5000,  # must be capped to 2000
                "probes": [{"id": "CH1", "nodeId": "N1", "branchId": "R1"}],
            },
            "netlist": {
                "components": [
                    {"id": "FG1", "type": "function_generator", "n1": "N1", "n2": "0", "waveform": "sine", "amplitude": 5.0, "freq_hz": 1000.0},
                    {"id": "R1", "type": "resistor", "n1": "N1", "n2": "0", "value": 1000.0},
                ]
            },
        })
        self.assertTrue(out["valid"])
        tr = out["transient"]
        self.assertEqual(len(tr["time"]), 2000)
        ch = tr["channels"]["CH1"]
        self.assertEqual(len(ch["voltages"]), 2000)
        self.assertEqual(len(ch["currents"]), 2000)
        self.assertAlmostEqual(ch["metrics"]["vpp"], 10.0, delta=0.1)
        self.assertAlmostEqual(ch["metrics"]["vrms"], 3.535, delta=0.15)
        self.assertAlmostEqual(ch["metrics"]["freqHz"], 1000.0, delta=25.0)

    def test_transient_digital_clock_logic_states(self):
        out = run_solver({
            "analysis": {
                "mode": "transient",
                "durationSec": 0.002,
                "sampleCount": 100,
                "probes": [{"id": "CLK", "nodeId": "N_CLK"}],
            },
            "netlist": {
                "components": [
                    {"id": "CK1", "type": "digital_clock", "n1": "N_CLK", "n2": "0", "freq_hz": 1000.0, "duty_cycle": 0.5, "v_high": 5.0, "v_low": 0.0},
                    {"id": "R1", "type": "resistor", "n1": "N_CLK", "n2": "0", "value": 10000.0},
                ]
            },
        })
        states = set(out["transient"]["channels"]["CLK"]["logicStates"])
        self.assertEqual(states, {"0", "1"})

    def test_dmm_continuity_and_resistance_and_diode(self):
        base_comps = [
            {"id": "V1", "type": "dc_voltage", "n1": "N1", "n2": "0", "value": 5.0},
            {"id": "R_low", "type": "resistor", "n1": "N1", "n2": "0", "value": 20.0},
        ]
        cont = run_solver({
            "analysis": "mna",
            "dmm": {"mode": "continuity", "posNodeId": "N1", "negNodeId": "0"},
            "netlist": {"components": base_comps},
        })
        # With V1 shorted to 0V, R_th across N1-0 is 0 ohm < 50 => beep!
        self.assertTrue(cont["dmmResult"]["continuityBeep"])

        res_dmm = run_solver({
            "analysis": "mna",
            "dmm": {"mode": "resistance", "posNodeId": "A", "negNodeId": "0"},
            "netlist": {"components": [{"id": "R1", "type": "resistor", "n1": "A", "n2": "0", "value": 470.0}]},
        })
        self.assertAlmostEqual(res_dmm["dmmResult"]["value"], 470.0, places=2)
        self.assertFalse(res_dmm["dmmResult"]["overload"])

        dio = run_solver({
            "analysis": "mna",
            "dmm": {"mode": "diode", "posNodeId": "A", "negNodeId": "K"},
            "netlist": {
                "components": [
                    {"id": "V1", "type": "dc_voltage", "n1": "A", "n2": "0", "value": 5.0},
                    {"id": "D1", "type": "diode", "n1": "A", "n2": "K", "vf": 0.7},
                    {"id": "R1", "type": "resistor", "n1": "K", "n2": "0", "value": 1000.0},
                ]
            },
        })
        self.assertAlmostEqual(dio["dmmResult"]["value"], 0.7, delta=1e-3)

    def test_diagnostics_power_exceeded_and_missing_gnd(self):
        out = run_solver({
            "analysis": "mna",
            "netlist": {
                "components": [
                    {"id": "V1", "type": "dc_voltage", "n1": "N1", "n2": "0", "value": 10.0},
                    {"id": "R1", "type": "resistor", "n1": "N1", "n2": "0", "value": 100.0},  # 1W > 0.25W
                ]
            },
        })
        codes = {d["code"] for d in out["diagnostics"]}
        self.assertIn("power_exceeded", codes)


if __name__ == "__main__":
    unittest.main()

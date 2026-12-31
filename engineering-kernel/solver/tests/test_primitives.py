"""Isolated unit tests for every Level 0 primitive module in solver/primitives/."""

import sys
import unittest
from pathlib import Path

SOLVER_DIR = Path(__file__).resolve().parent.parent
if str(SOLVER_DIR) not in sys.path:
    sys.path.insert(0, str(SOLVER_DIR))

from registry import PRIMITIVE_REGISTRY, get_primitive
from solve_circuit_cli import solve_mna


class TestIsolatedPrimitives(unittest.TestCase):
    def test_unknown_behavior_key_rejected(self):
        with self.assertRaises(ValueError) as ctx:
            get_primitive("malicious_exec")
        self.assertIn("UNKNOWN_BEHAVIOR_KEY", str(ctx.exception))

    def test_all_18_level0_keys_registered(self):
        expected = {
            "resistor", "potentiometer", "fuse", "capacitor", "inductor",
            "diode", "zener_diode", "led", "bjt_npn", "bjt_pnp",
            "mosfet_n", "mosfet_p", "spst_switch",
            "dc_voltage", "dc_current", "function_generator", "digital_clock", "ground",
        }
        self.assertTrue(expected.issubset(set(PRIMITIVE_REGISTRY.keys())))

    def test_resistor_ohms_law_and_power_diagnostic(self):
        v1 = get_primitive("dc_voltage").stamp_dc({"id": "V1", "n1": "N1", "n2": "0"}, {"voltage": 10.0})
        r1_prim = get_primitive("resistor")
        r1 = r1_prim.stamp_dc({"id": "R1", "n1": "N1", "n2": "0"}, {"resistance": 100.0, "powerRatingW": 0.25})
        out = solve_mna(v1 + r1, freq_hz=0.0)
        self.assertTrue(out["valid"])
        self.assertAlmostEqual(out["branches"]["R1"]["i"], 0.1, places=6)
        self.assertAlmostEqual(out["branches"]["R1"]["power_w"], 1.0, places=4)
        diags = r1_prim.diagnostics(
            {"id": "R1", "n1": "N1", "n2": "0"},
            {"powerRatingW": 0.25},
            {"power_w": out["branches"]["R1"]["power_w"]},
        )
        self.assertEqual(diags[0]["code"], "power_exceeded")

    def test_capacitor_rc_time_constant_step_response(self):
        # R = 1kΩ, C = 1µF => tau = 1ms. After 1*tau, Vc ≈ 0.632 * Vin = 3.16V (for 5V step).
        R, C, Vin = 1000.0, 1e-6, 5.0
        tau = R * C
        n_steps = 200
        dt = tau / n_steps
        v_prev = 0.0
        cap_prim = get_primitive("capacitor")
        r_prim = get_primitive("resistor")
        v_prim = get_primitive("dc_voltage")
        for i in range(n_steps):
            comps = (
                v_prim.stamp_dc({"id": "V1", "n1": "VIN", "n2": "0"}, {"voltage": Vin})
                + r_prim.stamp_dc({"id": "R1", "n1": "VIN", "n2": "VC"}, {"resistance": R})
                + cap_prim.stamp_transient({"id": "C1", "n1": "VC", "n2": "0"}, {"capacitance": C}, i * dt, dt, {"v_prev": v_prev})
            )
            out = solve_mna(comps, freq_hz=0.0)
            self.assertTrue(out["valid"])
            v_prev = out["nodeVoltages"]["VC"]
        self.assertAlmostEqual(v_prev, Vin * (1.0 - 2.718281828 ** -1), delta=0.05)

    def test_diode_vf_knee(self):
        comps = (
            get_primitive("dc_voltage").stamp_dc({"id": "V1", "n1": "N1", "n2": "0"}, {"voltage": 5.0})
            + get_primitive("diode").stamp_dc({"id": "D1", "n1": "N1", "n2": "N2"}, {"vf": 0.7, "rOn": 10.0, "conducting": True})
            + get_primitive("resistor").stamp_dc({"id": "R1", "n1": "N2", "n2": "0"}, {"resistance": 1000.0})
        )
        out = solve_mna(comps, freq_hz=0.0)
        self.assertTrue(out["valid"])
        # Drop across D1 is ~0.7 + 10*I ≈ 0.743V
        v_d = out["nodeVoltages"]["N1"] - out["nodeVoltages"]["N2"]
        self.assertAlmostEqual(v_d, 0.743, delta=0.02)

    def test_bjt_npn_active_bias(self):
        comps = (
            get_primitive("dc_voltage").stamp_dc({"id": "VCC", "n1": "VP", "n2": "0"}, {"voltage": 10.0})
            + get_primitive("dc_voltage").stamp_dc({"id": "VB", "n1": "B", "n2": "0"}, {"voltage": 2.0})
            + get_primitive("resistor").stamp_dc({"id": "RC", "n1": "VP", "n2": "C"}, {"resistance": 1000.0})
            + get_primitive("bjt_npn").stamp_dc({"id": "Q1", "base": "B", "collector": "C", "emitter": "0"}, {"beta": 100, "active": True})
        )
        out = solve_mna(comps, freq_hz=0.0)
        self.assertTrue(out["valid"])
        # R_ce = 25Ω in series with 1kΩ => V_C ≈ 10 * 25/1025 ≈ 0.244V
        self.assertAlmostEqual(out["nodeVoltages"]["C"], 0.244, delta=0.02)

    def test_cmos_inverter_from_pmos_and_nmos(self):
        # Input LOW (0V) => PMOS ON, NMOS OFF => Output HIGH (~5V)
        comps_lo = (
            get_primitive("dc_voltage").stamp_dc({"id": "VDD", "n1": "VP", "n2": "0"}, {"voltage": 5.0})
            + get_primitive("mosfet_p").stamp_dc({"id": "MP1", "gate": "A", "source": "VP", "drain": "Y"}, {"vgs": -5.0, "vth": -1.5, "rdsOn": 50.0})
            + get_primitive("mosfet_n").stamp_dc({"id": "MN1", "gate": "A", "source": "0", "drain": "Y"}, {"vgs": 0.0, "vth": 1.5, "rdsOn": 50.0})
        )
        out_lo = solve_mna(comps_lo, freq_hz=0.0)
        self.assertTrue(out_lo["valid"])
        self.assertGreater(out_lo["nodeVoltages"]["Y"], 4.95)

        # Input HIGH (5V) => PMOS OFF, NMOS ON => Output LOW (~0V)
        comps_hi = (
            get_primitive("dc_voltage").stamp_dc({"id": "VDD", "n1": "VP", "n2": "0"}, {"voltage": 5.0})
            + get_primitive("mosfet_p").stamp_dc({"id": "MP1", "gate": "A", "source": "VP", "drain": "Y"}, {"vgs": 0.0, "vth": -1.5, "rdsOn": 50.0})
            + get_primitive("mosfet_n").stamp_dc({"id": "MN1", "gate": "A", "source": "0", "drain": "Y"}, {"vgs": 5.0, "vth": 1.5, "rdsOn": 50.0})
        )
        out_hi = solve_mna(comps_hi, freq_hz=0.0)
        self.assertTrue(out_hi["valid"])
        self.assertLess(out_hi["nodeVoltages"]["Y"], 0.05)


if __name__ == "__main__":
    unittest.main()

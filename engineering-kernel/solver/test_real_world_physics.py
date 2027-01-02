import json
import math
import subprocess
import sys
import unittest
from pathlib import Path

from common import RealWorldConfig
from real_world import johnson_noise_current_rms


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


def divider_payload(include_real_world=False, **config):
    payload = {
        "analysis": "mna",
        "netlist": {
            "components": [
                {"id": "V1", "type": "V", "n1": "VIN", "n2": "0", "value": 10.0},
                {"id": "R1", "type": "R", "n1": "VIN", "n2": "OUT", "value": 1000.0},
                {"id": "R2", "type": "R", "n1": "OUT", "n2": "0", "value": 1000.0},
            ],
        },
    }
    if include_real_world:
        payload["include_real_world"] = True
    if config:
        payload["real_world_config"] = config
    return payload


class RealWorldPhysicsTests(unittest.TestCase):
    def test_config_defaults_are_ideal_and_noise_is_opt_in(self):
        default = RealWorldConfig.from_payload({})
        self.assertFalse(default.include_real_world)
        self.assertTrue(default.enable_noise)
        self.assertTrue(default.enable_tolerance)
        self.assertTrue(default.enable_thermal_drift)
        self.assertEqual(default.mains_freq_hz, 50.0)
        self.assertEqual(default.mains_hum_vrms, 0.015)
        self.assertEqual(default.bandwidth_hz, 1e6)
        self.assertIsNone(default.seed)
        self.assertEqual(default.capacitor_tolerance, 0.10)
        self.assertEqual(default.meter_burden_resistance_ohm, 1.0)
        self.assertEqual(default.dmm_ammeter_10a_burden_ohm, 0.05)
        self.assertEqual(default.mains_coupling_resistance_ohm, 10e6)
        self.assertTrue(RealWorldConfig.from_payload({"include_real_world": True}).enable_noise)

    def test_config_parses_camel_case_percentages_and_safe_invalid_values(self):
        config = RealWorldConfig.from_payload({
            "includeRealWorld": "true",
            "realWorldConfig": {
                "enableNoise": "false",
                "seed": "19",
                "resistorTolerance": 5,
                "ambientTempC": 32.5,
                "enableThermalDrift": True,
                "mainsFreqHz": 50,
                "mainsHumVrms": 0.002,
                "bandwidthHz": 10000,
                "enableInstrumentLoading": False,
                "noiseStdV": -1,
                "meterInputResistanceOhm": "bad",
            },
        })
        self.assertTrue(config.include_real_world)
        self.assertFalse(config.enable_noise)
        self.assertEqual(config.seed, 19)
        self.assertEqual(config.resistor_tolerance, 0.05)
        self.assertEqual(config.ambient_temp_c, 32.5)
        self.assertTrue(config.enable_thermal_drift)
        self.assertEqual(config.mains_freq_hz, 50)
        self.assertEqual(config.mains_hum_vrms, 0.002)
        self.assertEqual(config.bandwidth_hz, 10000)
        self.assertFalse(config.enable_instrument_loading)
        self.assertEqual(config.noise_std_v, 1e-6)
        self.assertEqual(config.meter_input_resistance_ohm, 10e6)

    def test_default_solver_behavior_remains_ideal_without_extra_real_world_fields(self):
        output = run_solver(divider_payload())
        self.assertTrue(output["valid"], output)
        self.assertAlmostEqual(output["nodeVoltages"]["OUT"], 5.0, places=6)
        self.assertNotIn("actualValues", output)
        self.assertNotIn("noiseMetrics", output)

    def test_component_tolerance_is_seeded_and_reports_actual_values(self):
        payload = divider_payload(True, seed=71, enable_noise=False, enable_tolerance=True)
        first = run_solver(payload)
        repeated = run_solver(payload)
        different_seed = run_solver(divider_payload(True, seed=72, enable_noise=False, enable_tolerance=True))

        self.assertEqual(first["actualValues"], repeated["actualValues"])
        self.assertEqual(first["nodeVoltages"], repeated["nodeVoltages"])
        self.assertNotEqual(first["actualValues"]["R1"]["actual"], different_seed["actualValues"]["R1"]["actual"])
        self.assertEqual(first["actualValues"]["R1"]["nominal"], 1000.0)
        self.assertLessEqual(abs(first["actualValues"]["R1"]["actual"] - 1000.0), 50.0)
        self.assertFalse(first["noiseMetrics"]["enabled"])

    def test_noise_is_seeded_and_disabled_noise_does_not_perturb_transient_samples(self):
        payload = divider_payload(
            True,
            seed=23,
            resistor_tolerance=0,
            voltage_tolerance=0,
            enable_noise=True,
            enable_instrument_loading=False,
            noise_std_v=0.01,
            mains_freq_hz=50,
            mains_hum_vrms=0.005,
        )
        payload["analysis"] = {
            "mode": "transient",
            "durationSec": 0.001,
            "sampleCount": 5,
            "probes": [{"id": "out", "nodeId": "OUT"}],
        }
        noisy = run_solver(payload)
        repeated = run_solver(payload)
        self.assertEqual(
            noisy["transient"]["channels"]["out"]["voltages"],
            repeated["transient"]["channels"]["out"]["voltages"],
        )
        self.assertEqual(noisy["noiseMetrics"], repeated["noiseMetrics"])
        self.assertTrue(noisy["noiseMetrics"]["enabled"])
        self.assertGreater(noisy["noiseMetrics"]["rmsNoiseV"]["out"], 0.0)
        self.assertIsNotNone(noisy["noiseMetrics"]["snrDb"]["out"])
        self.assertIn("R1", noisy["noiseMetrics"]["thermalTempC"])

        payload["real_world_config"]["enable_noise"] = False
        payload["real_world_config"]["enable_instrument_loading"] = False
        payload["netlist"]["components"][0]["realWorld"] = {"r_int": 0}
        quiet = run_solver(payload)
        self.assertEqual(quiet["transient"]["channels"]["out"]["voltages"], [5.0] * 5)
        self.assertFalse(quiet["noiseMetrics"]["enabled"])
        self.assertEqual(quiet["noiseMetrics"]["rmsNoiseV"]["out"], 0.0)
        self.assertIsNone(quiet["noiseMetrics"]["snrDb"]["out"])

    def test_voltage_dmm_has_configurable_high_impedance_loading(self):
        payload = {
            "analysis": "mna",
            "include_real_world": True,
            "real_world_config": {
                "enable_noise": False,
                "resistor_tolerance": 0,
                "voltage_tolerance": 0,
                "meter_input_resistance_ohm": 1e6,
            },
            "netlist": {
                "components": [
                    {"id": "V1", "type": "V", "n1": "VIN", "n2": "0", "value": 10.0},
                    {"id": "R1", "type": "R", "n1": "VIN", "n2": "OUT", "value": 1000.0},
                ],
            },
            "dmm": {"mode": "v_dc", "posNodeId": "OUT", "negNodeId": "0"},
        }
        output = run_solver(payload)
        expected = 10.0 * 1e6 / (1e6 + 1000.0)
        self.assertTrue(output["valid"], output)
        self.assertAlmostEqual(output["dmmResult"]["value"], expected, delta=2e-5)
        self.assertAlmostEqual(output["nodeVoltages"]["OUT"], expected, delta=2e-5)

    def test_10meg_divider_is_loaded_to_about_3v33_by_10meg_dmm(self):
        output = run_solver({
            "analysis": "mna",
            "include_real_world": True,
            "real_world_config": {
                "enable_tolerance": False,
                "enable_thermal_drift": False,
                "enable_noise": False,
            },
            "netlist": {
                "components": [
                    {"id": "V1", "type": "V", "n1": "VIN", "n2": "0", "value": 10.0},
                    {"id": "RT", "type": "R", "n1": "VIN", "n2": "OUT", "value": 10e6},
                    {"id": "RB", "type": "R", "n1": "OUT", "n2": "0", "value": 10e6},
                ],
            },
            "dmm": {"mode": "v_dc", "posNodeId": "OUT", "negNodeId": "0"},
        })
        self.assertTrue(output["valid"], output)
        self.assertAlmostEqual(output["dmmResult"]["value"], 10.0 / 3.0, delta=1e-5)

    def test_johnson_noise_has_sqrt_resistance_and_temperature_scaling(self):
        def voltage_noise_rms(resistance, temperature):
            return johnson_noise_current_rms(resistance, temperature, 100_000) * resistance

        self.assertAlmostEqual(
            voltage_noise_rms(2000, 25) / voltage_noise_rms(1000, 25),
            math.sqrt(2),
            places=10,
        )
        self.assertAlmostEqual(
            voltage_noise_rms(1000, 125) / voltage_noise_rms(1000, 25),
            math.sqrt((125 + 273.15) / (25 + 273.15)),
            places=10,
        )

    def test_transient_johnson_noise_is_filtered_by_rc_network(self):
        output = run_solver({
            "analysis": {
                "mode": "transient",
                "durationSec": 0.02,
                "sampleCount": 401,
                "probes": [{"id": "input", "nodeId": "IN"}, {"id": "output", "nodeId": "OUT"}],
            },
            "include_real_world": True,
            "real_world_config": {
                "seed": 17,
                "enable_tolerance": False,
                "enable_thermal_drift": False,
                "enable_noise": True,
                "enable_instrument_loading": True,
                "mains_hum_vrms": 0,
                "bandwidth_hz": 25000,
            },
            "netlist": {
                "components": [
                    {"id": "Rnoise", "type": "R", "n1": "IN", "n2": "0", "value": 1000},
                    {"id": "Rf", "type": "R", "n1": "IN", "n2": "OUT", "value": 10000},
                    {"id": "C1", "type": "C", "n1": "OUT", "n2": "0", "value": 1e-6},
                    {"id": "Rload", "type": "R", "n1": "OUT", "n2": "0", "value": 1e6},
                ],
            },
        })
        self.assertTrue(output["valid"], output.get("error"))
        metrics = output["noiseMetrics"]["rmsNoiseV"]
        self.assertGreater(metrics["input"], 0)
        self.assertLess(metrics["output"], metrics["input"] * 0.5)

    def test_material_self_heating_produces_copper_drift_more_than_nichrome(self):
        def run_material(material):
            return run_solver({
                "analysis": {
                    "mode": "transient",
                    "durationSec": 10,
                    "sampleCount": 51,
                    "probes": [{"id": "load", "nodeId": "N"}],
                },
                "include_real_world": True,
                "real_world_config": {
                    "enable_tolerance": False,
                    "enable_noise": False,
                    "enable_thermal_drift": True,
                    "enable_instrument_loading": False,
                    "thermal_resistance_c_per_w": 10,
                    "thermal_time_constant_s": 2,
                },
                "netlist": {
                    "components": [
                        {"id": "V1", "type": "V", "n1": "N", "n2": "0", "value": 10},
                        {"id": "R1", "type": "R", "n1": "N", "n2": "0", "value": 100, "material": material},
                    ],
                },
            })

        copper, nichrome = run_material("copper"), run_material("nichrome")
        self.assertGreater(copper["noiseMetrics"]["thermalTempC"]["R1"], 30)
        self.assertGreater(copper["actualValues"]["R1"]["actual"], nichrome["actualValues"]["R1"]["actual"])

    def test_opamp_slew_rate_limits_transient_output_step(self):
        output = run_solver({
            "analysis": {
                "mode": "transient",
                "durationSec": 0.04,
                "sampleCount": 401,
                "probes": [{"id": "out", "nodeId": "OUT"}],
            },
            "include_real_world": True,
            "real_world_config": {
                "enable_tolerance": False,
                "enable_thermal_drift": False,
                "enable_noise": False,
                "enable_instrument_loading": False,
            },
            "netlist": {
                "components": [
                    {"id": "VCC", "type": "V", "n1": "VP", "n2": "0", "value": 15},
                    {"id": "VEE", "type": "V", "n1": "VN", "n2": "0", "value": -15},
                    {"id": "FG", "type": "function_generator", "n1": "IN", "n2": "0", "waveform": "square", "amplitude": 1, "freq_hz": 25},
                    {
                        "id": "U1", "type": "opamp_model", "n1": "IN", "n2": "0",
                        "in_pos": "IN", "in_neg": "0", "out": "OUT", "vcc_node": "VP", "vee_node": "VN",
                        "properties": {"gain": 100000, "slewRateVPerSec": 1000, "inputOffsetVoltage": 0},
                    },
                    {"id": "RL", "type": "R", "n1": "OUT", "n2": "0", "value": 1e6},
                ],
            },
        })
        self.assertTrue(output["valid"], output.get("error"))
        samples = output["transient"]["channels"]["out"]["voltages"]
        self.assertGreater(max(samples), 10)
        self.assertLess(max(abs(samples[i] - samples[i - 1]) for i in range(1, len(samples))), 0.11)

    def test_floating_high_impedance_probe_picks_up_50hz_mains_hum(self):
        output = run_solver({
            "analysis": {
                "mode": "transient",
                "durationSec": 0.1,
                "sampleCount": 501,
                "probes": [{"id": "float", "nodeId": "FLOAT"}],
            },
            "include_real_world": True,
            "real_world_config": {
                "enable_tolerance": False,
                "enable_thermal_drift": False,
                "enable_noise": True,
                "enable_instrument_loading": False,
                "mains_freq_hz": 50,
                "mains_hum_vrms": 0.015,
                "bandwidth_hz": 1000,
            },
            "netlist": {
                "components": [{"id": "Rfloat", "type": "R", "n1": "FLOAT", "n2": "0", "value": 1e12}],
            },
        })
        self.assertTrue(output["valid"], output.get("error"))
        measured = output["transient"]["channels"]["float"]["metrics"]["vrms"]
        self.assertAlmostEqual(measured, 0.015, delta=0.002)

    def test_unconnected_probe_node_picks_up_mains_hum(self):
        output = run_solver({
            "analysis": {
                "mode": "transient",
                "durationSec": 0.1,
                "sampleCount": 501,
                "probes": [{"id": "scope", "nodeId": "UNCONNECTED"}],
            },
            "include_real_world": True,
            "real_world_config": {
                "enable_tolerance": False,
                "enable_thermal_drift": False,
                "enable_noise": True,
                "enable_instrument_loading": True,
                "mains_freq_hz": 50,
                "mains_hum_vrms": 0.015,
                "bandwidth_hz": 1000,
            },
            "netlist": {"components": []},
        })
        self.assertTrue(output["valid"], output.get("error"))
        measured = output["transient"]["channels"]["scope"]["metrics"]["vrms"]
        self.assertGreater(measured, 0.0005)

    def test_real_world_supply_ripple_reaches_quantized_scope_trace(self):
        output = run_solver({
            "analysis": {
                "mode": "transient",
                "durationSec": 0.1,
                "sampleCount": 501,
                "probes": [{"id": "scope", "nodeId": "OUT", "volts_per_div": 0.001}],
            },
            "include_real_world": True,
            "real_world_config": {
                "seed": 7,
                "enable_tolerance": False,
                "enable_thermal_drift": False,
                "enable_noise": True,
                "enable_instrument_loading": False,
                "mains_hum_vrms": 0,
                "mains_freq_hz": 50,
            },
            "netlist": {
                "components": [
                    {"id": "V1", "type": "V", "n1": "OUT", "n2": "0", "value": 5},
                    {"id": "R1", "type": "R", "n1": "OUT", "n2": "0", "value": 1000},
                ],
            },
        })
        self.assertTrue(output["valid"], output.get("error"))
        self.assertGreater(output["transient"]["channels"]["scope"]["metrics"]["vpp"], 0.0015)

    def test_scope_probe_loading_depends_on_attenuation(self):
        base = divider_payload(True, enable_noise=False, enable_tolerance=False)
        base["analysis"] = {
            "mode": "transient",
            "durationSec": 0.001,
            "sampleCount": 2,
            "probes": [{"id": "scope", "nodeId": "OUT", "probe_attenuation": "1x"}],
        }
        one_x = run_solver(base)
        base["analysis"]["probes"][0]["probe_attenuation"] = "10x"
        ten_x = run_solver(base)
        one_x_out = one_x["transient"]["channels"]["scope"]["voltages"][0]
        ten_x_out = ten_x["transient"]["channels"]["scope"]["voltages"][0]
        self.assertLess(one_x_out, ten_x_out)

    def test_thermal_drift_is_reflected_in_actual_values(self):
        payload = divider_payload(
            True,
            enable_noise=False,
            enable_tolerance=False,
            enable_thermal_drift=True,
            ambient_temp_c=125,
        )
        output = run_solver(payload)
        self.assertAlmostEqual(output["actualValues"]["R1"]["thermalDrift"], 0.01)
        self.assertGreater(output["actualValues"]["R1"]["actual"], 1010.0)
        self.assertLess(output["actualValues"]["R1"]["actual"], 1011.0)

    def test_project_actual_values_are_keyed_by_component_id(self):
        output = run_solver({
            "analysis": "mna",
            "include_real_world": True,
            "real_world_config": {
                "enable_tolerance": True,
                "enable_noise": False,
                "enable_instrument_loading": False,
            },
            "project": {
                "components": [
                    {
                        "id": "source-id",
                        "name": "bench-supply",
                        "definitionId": "dc_voltage",
                        "properties": {"voltage": 5},
                        "pins": [{"name": "POS"}, {"name": "NEG"}],
                    },
                    {
                        "id": "resistor-id",
                        "name": "load-label",
                        "definitionId": "resistor",
                        "properties": {"resistance": 1000, "tolerancePercent": 0},
                        "pins": [{"name": "1"}, {"name": "2"}],
                    },
                    {"id": "ground-id", "definitionId": "ground", "pins": [{"name": "GND"}]},
                ],
                "wires": [
                    {"id": "w1", "from": "source-id", "fromPin": "POS", "to": "resistor-id", "toPin": "1"},
                    {"id": "w2", "from": "resistor-id", "fromPin": "2", "to": "ground-id", "toPin": "GND"},
                    {"id": "w3", "from": "source-id", "fromPin": "NEG", "to": "ground-id", "toPin": "GND"},
                ],
            },
        })
        self.assertTrue(output["valid"], output)
        self.assertEqual(output["actualValues"]["resistor-id"]["nominal"], 1000.0)
        self.assertNotIn("load-label", output["actualValues"])


if __name__ == "__main__":
    unittest.main()

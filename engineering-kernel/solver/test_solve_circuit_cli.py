import copy
import importlib.util
import io
import json
import unittest
from pathlib import Path
from unittest.mock import patch


MODULE_PATH = Path(__file__).with_name("solve_circuit_cli.py")
SPEC = importlib.util.spec_from_file_location("solve_circuit_cli", MODULE_PATH)
SOLVER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(SOLVER)


def serialized_component(component_id, definition_id, name, pins, properties=None):
    return {
        "id": component_id,
        "definitionId": definition_id,
        "name": name,
        "transform": {
            "position": {"x": 0, "y": 0},
            "rotation": 0,
            "scale": {"x": 1, "y": 1},
        },
        "properties": properties or {},
        "metadata": {},
        "pins": [
            {"id": f"{component_id}_{pin_name}", "name": pin_name}
            for pin_name in pins
        ],
        "isSelected": False,
    }


def serialized_wire(wire_id, from_component, from_pin, to_component, to_pin):
    return {
        "id": wire_id,
        "from": from_component,
        "fromPin": from_pin,
        "to": to_component,
        "toPin": to_pin,
        "color": "#10b981",
        "startComponentId": from_component,
        "startPin": from_pin,
        "endComponentId": to_component,
        "endPin": to_pin,
        "segments": [],
        "style": "solid",
        "bendPoints": [],
    }


class ProjectSerializerSolverTests(unittest.TestCase):
    def setUp(self):
        self.project = {
            "version": "1.0.0",
            "timestamp": 1,
            "metadata": {
                "name": "Grounded resistor chain",
                "description": "Serialized schematic solver fixture",
                "version": "1.0.0",
                "timestamp": 1,
            },
            "camera": {"zoom": 1, "offset": {"x": 0, "y": 0}},
            "components": [
                serialized_component("V1", "dc_voltage", "V1", ["pos", "neg"], {"voltage": "5"}),
                serialized_component("R1", "resistor", "R1", ["1", "2"], {"resistance": "10k"}),
                serialized_component("R2", "resistor", "R2", ["1", "2"], {"resistance": "3.3k"}),
                serialized_component("R3", "resistor", "R3", ["1", "2"], {"resistance": "470"}),
                serialized_component("J1", "wire_junction", "Junction", ["1"]),
                serialized_component("J2", "wire_junction", "Junction", ["1"]),
                serialized_component("G1", "ground", "GND", ["1"]),
            ],
            "wires": [
                serialized_wire("w1", "V1", "pos", "R1", "1"),
                serialized_wire("w2", "R1", "2", "J1", "1"),
                serialized_wire("w3", "J1", "1", "R2", "1"),
                serialized_wire("w4", "R2", "2", "R3", "1"),
                serialized_wire("w5", "R3", "2", "J2", "1"),
                serialized_wire("w6", "J2", "1", "V1", "neg"),
                serialized_wire("w7", "J2", "1", "G1", "1"),
            ],
            "selection": {"selectedComponentIds": []},
        }

    def run_analysis(self, analysis, **options):
        payload = {"analysis": analysis, "project": self.project, **options}
        output = io.StringIO()
        with patch.object(SOLVER.sys, "stdin", io.StringIO(json.dumps(payload))):
            with patch.object(SOLVER.sys, "stdout", output):
                SOLVER.main()
        return json.loads(output.getvalue())

    def test_project_serializer_circuit_solves_all_analog_modes(self):
        mna = self.run_analysis("mna")
        diff = self.run_analysis("diff")
        thevenin = self.run_analysis("thevenin", port=["N001", "0"])
        superposition = self.run_analysis("superposition")

        self.assertTrue(mna["valid"], mna.get("error"))
        self.assertTrue(diff["valid"])
        self.assertTrue(diff["ideal"]["valid"], diff["ideal"].get("error"))
        self.assertTrue(diff["realWorld"]["valid"], diff["realWorld"].get("error"))
        self.assertTrue(thevenin["valid"], thevenin.get("error"))
        self.assertTrue(superposition["valid"], superposition.get("error"))
        self.assertTrue(all(result["valid"] for result in superposition["contributions"]))
        self.assertEqual(mna["warnings"], [])
        self.assertEqual(diff["warnings"], [])
        self.assertAlmostEqual(mna["nodeVoltages"]["0"], 0.0)
        self.assertAlmostEqual(thevenin["v_th"], 5.0)

    def test_ac_branch_power_uses_peak_phasor_average_power(self):
        project = {
            "components": [
                serialized_component("V1", "dc_voltage", "V1", ["pos", "neg"], {"voltage": "5"}),
                serialized_component("R1", "resistor", "R1", ["1", "2"], {"resistance": "1k"}),
                serialized_component("G1", "ground", "GND", ["1"]),
            ],
            "wires": [
                serialized_wire("w1", "V1", "pos", "R1", "1"),
                serialized_wire("w2", "R1", "2", "G1", "1"),
                serialized_wire("w3", "V1", "neg", "G1", "1"),
            ],
        }
        result = self.run_analysis("mna", project=project, freq_hz=1000)

        self.assertTrue(result["valid"], result.get("error"))
        self.assertAlmostEqual(result["branches"]["R1"]["power_w"], 0.0125, places=6)

    def test_thevenin_across_ideal_source_reports_undefined_norton_current(self):
        result = self.run_analysis("thevenin", port=["N001", "0"])

        self.assertTrue(result["valid"], result.get("error"))
        self.assertEqual(result["z_th"], 0.0)
        self.assertIsNone(result["i_norton"])
        self.assertIn("undefined", result["steps"][2])

    def test_logic_solver_generates_all_truth_table_rows_from_canvas_gate_graph(self):
        result = SOLVER.solve_logic(
            [{"id": "G1", "type": "AND", "in": ["A", "B"]}],
            {"A": 0, "B": 0},
            include_truth_table=True,
        )

        self.assertTrue(result["valid"])
        self.assertEqual(len(result["truth_table"]), 4)
        self.assertEqual(
            [row["outputs"]["G1"] for row in result["truth_table"]],
            [0, 0, 0, 1],
        )

    def test_ground_and_junction_detection_ignores_definition_and_pin_label_variants(self):
        variant_project = copy.deepcopy(self.project)
        for component in variant_project["components"]:
            if component["id"] == "J1":
                component["definitionId"] = "Custom_Junction_Block"
            elif component["id"] == "J2":
                component["definitionId"] = "Custom_JUNCTION_Block"
            elif component["id"] == "G1":
                component["definitionId"] = "analog_GND_reference"

        variant_project["wires"][1]["toPin"] = "contact_a"
        variant_project["wires"][2]["fromPin"] = "contact_b"
        variant_project["wires"][6]["toPin"] = ""
        variant_project["wires"].append(
            serialized_wire("w8", "G1", "pin1", "V1", "neg")
        )

        components, warnings = SOLVER.parse_project_json(variant_project)
        result = SOLVER.solve_mna(components)

        self.assertTrue(result["valid"], result.get("error"))
        self.assertEqual(warnings, [])
        self.assertAlmostEqual(result["nodeVoltages"]["0"], 0.0)

    def test_voltage_source_pin_aliases_resolve_from_wire_endpoints_without_pin_metadata(self):
        legacy_project = copy.deepcopy(self.project)
        for component in legacy_project["components"]:
            component.pop("pins", None)
        legacy_project["wires"][0]["fromPin"] = "V1_pos"
        legacy_project["wires"][5]["toPin"] = "V1_neg"

        components, _ = SOLVER.parse_project_json(legacy_project)
        result = SOLVER.solve_mna(components)

        self.assertTrue(result["valid"], result.get("error"))
        self.assertAlmostEqual(result["nodeVoltages"]["N001"], 5.0)


if __name__ == "__main__":
    unittest.main()

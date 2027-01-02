from common import _fault, _node_voltage, _props
from devices.base import node, prop_float


class RegulatorDevice:
    supports_ac = False

    @staticmethod
    def initial_state(component):
        return {"target_v": 0.0, "mode": "regulating"}

    @staticmethod
    def equivalents(component, iter_state, committed_state, node_voltages, ctx):
        cid = str(component.get("id", "regulator"))
        props = _props(component)
        fault = _fault(component)
        input_node = node(component, "in_node")
        ground_node = node(component, "gnd_node")
        output_node = node(component, "out")
        rout = max(0.01, prop_float(component, ("outputResistance", "output_resistance", "rout"), 0.05))
        quiescent = max(0.0, prop_float(component, ("quiescentCurrent", "quiescent_current", "iq"), 0.005))

        quiescent_branch = [{
            "id": f"{cid}__IQ",
            "type": "I",
            "n1": input_node,
            "n2": ground_node,
            "value": quiescent,
        }] if quiescent else []

        if props.get("broken") or fault in ("open", "dead", "broken"):
            return quiescent_branch + [{
                "id": f"{cid}__OPEN",
                "type": "R",
                "n1": output_node,
                "n2": ground_node,
                "value": 1e12,
            }]

        if fault in ("short", "no_regulation"):
            pass_resistance = 0.05 if fault == "short" else rout
            return quiescent_branch + [{
                "id": f"{cid}__PASS",
                "type": "R",
                "n1": input_node,
                "n2": output_node,
                "value": pass_resistance,
            }]

        if fault == "missing_ground":
            return [{
                "id": f"{cid}__UNGROUNDED",
                "type": "R",
                "n1": input_node,
                "n2": output_node,
                "value": 1e12,
            }]

        if fault == "stuck_low":
            return quiescent_branch + [{
                "id": f"{cid}__STUCK_LOW",
                "type": "V",
                "n1": output_node,
                "n2": ground_node,
                "value": 0.0,
            }]

        state = iter_state if isinstance(iter_state, dict) else {}
        target_v = float(state.get("target_v", 0.0))
        driver_node = f"{cid}__DRV"
        return quiescent_branch + [
            {
                "id": f"{cid}__VREG",
                "type": "V",
                "n1": driver_node,
                "n2": ground_node,
                "value": target_v,
            },
            {
                "id": f"{cid}__ROUT",
                "type": "R",
                "n1": driver_node,
                "n2": output_node,
                "value": rout,
            },
        ]

    @staticmethod
    def update_state(component, iter_state, committed_state, node_voltages, branches, ctx):
        cid = str(component.get("id", "regulator"))
        kind = str(component.get("type", "")).lower()
        props = _props(component)
        fault = _fault(component)
        input_node = node(component, "in_node")
        ground_node = node(component, "gnd_node")
        output_node = node(component, "out")
        input_v = _node_voltage(node_voltages, input_node)
        ground_v = _node_voltage(node_voltages, ground_node)
        output_v = _node_voltage(node_voltages, output_node)
        input_relative = input_v - ground_v

        if fault in ("short", "no_regulation", "missing_ground", "open", "dead", "broken", "stuck_low") or props.get("broken"):
            return {"target_v": 0.0, "mode": fault or "open"}

        fixed_output = prop_float(
            component,
            ("regulatorVoltage", "regulator_voltage", "vout", "outputVoltage", "output_voltage"),
            1.25 if kind == "lm317_model" else 5.0,
        )
        if kind == "lm317_model":
            vref = prop_float(component, ("vref", "referenceVoltage", "reference_voltage"), 1.25)
            r1 = max(1e-9, prop_float(component, ("r1", "adjustResistor1"), 240.0))
            r2 = max(0.0, prop_float(component, ("r2", "adjustResistor2"), 0.0))
            iadj = max(0.0, prop_float(component, ("adjustCurrent", "adjust_current", "iadj"), 50e-6))
            fixed_output = prop_float(
                component,
                ("regulatorVoltage", "regulator_voltage", "vout", "outputVoltage", "output_voltage"),
                vref * (1.0 + r2 / r1) + iadj * r2,
            )

        dropout_default = 3.0 if kind == "lm317_model" else 2.0
        dropout = max(0.0, prop_float(component, ("dropoutVoltage", "dropout_voltage", "dropout"), dropout_default))
        target_relative = min(fixed_output, input_relative - dropout)
        target_relative = max(0.0, target_relative)
        mode = "regulating" if input_relative >= fixed_output + dropout else "dropout"

        limit_a = max(0.001, prop_float(component, ("maxCurrentA", "max_current_a", "currentLimit"), 1.5))
        branch = branches.get(f"{cid}__ROUT", {})
        raw_current = branch.get("i", branch.get("current_n1_to_n2", 0.0))
        output_current = float(raw_current["mag"]) if isinstance(raw_current, dict) else float(raw_current)
        rout = max(0.01, prop_float(component, ("outputResistance", "output_resistance", "rout"), 0.05))
        previous_mode = (iter_state or {}).get("mode") if isinstance(iter_state, dict) else None
        if output_current > limit_a or (
            previous_mode == "current_limit" and output_current >= 0.9 * limit_a
        ):
            load_resistance = max(0.0, output_v - ground_v) / max(output_current, 1e-12)
            target_relative = max(0.0, limit_a * (load_resistance + rout))
            mode = "current_limit"

        return {"target_v": target_relative, "mode": mode}

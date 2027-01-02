from devices.base import _node_voltage, _props, prop_float
from common import _fault


def _powered(component, node_voltages):
    if _fault(component) == "missing_power":
        return False
    vcc = component.get("vcc_node")
    ground = component.get("gnd_node", "0")
    if not vcc:
        return False
    return _node_voltage(node_voltages, vcc) - _node_voltage(node_voltages, ground) >= 1.0


def _drive(component, suffix, output, target, ground, resistance):
    if not output:
        return []
    cid = str(component.get("id", "device"))
    driver = f"{cid}__{suffix}_DRV"
    return [
        {
            "id": f"{cid}__{suffix}_V",
            "type": "V",
            "n1": driver,
            "n2": ground,
            "value": target,
        },
        {
            "id": f"{cid}__{suffix}_ROUT",
            "type": "R",
            "n1": driver,
            "n2": output,
            "value": resistance,
        },
    ]


class SequentialDevice:
    supports_ac = False

    @staticmethod
    def initial_state(component):
        kind = str(component.get("type", "")).lower()
        props = _props(component)
        fault = _fault(component)
        if fault in ("open", "dead", "broken"):
            outputs = [component.get("q"), component.get("qbar"), component.get("out")]
            return [
                {"id": f"{cid}__FAULT_OFF_{idx}", "type": "R", "n1": output, "n2": ground, "value": 1e12}
                for idx, output in enumerate(outputs)
                if output
            ]
        if fault in ("stuck_high", "stuck_low"):
            outputs = [component.get("q"), component.get("qbar"), component.get("out")]
            high = _node_voltage(node_voltages, component.get("vcc_node", "0")) if fault == "stuck_high" else 0.0
            equivalents = []
            for idx, output in enumerate(outputs):
                if output:
                    equivalents.extend(_drive(component, f"FAULT_{idx}", output, high, ground, 0.05))
            return equivalents
        if kind == "d_flipflop_model":
            initial_q = 1 if props.get("powerUpQ", 0) else 0
            return {"q": initial_q, "clock": 0}
        return {"output": 1 if props.get("powerUpOutput", 0) else 0}

    @staticmethod
    def equivalents(component, iter_state, committed_state, node_voltages, ctx):
        kind = str(component.get("type", "")).lower()
        cid = str(component.get("id", "device"))
        props = _props(component)
        ground = str(component.get("gnd_node") or "0")
        powered = _powered(component, node_voltages)
        state = iter_state if isinstance(iter_state, dict) else {}
        resistance = max(0.1, prop_float(component, ("outputResistance", "rout"), 35.0))
        if kind == "d_flipflop_model":
            outputs = (("Q", component.get("q"), bool(state.get("q", 0))), (
                "QN", component.get("qbar"), not bool(state.get("q", 0))
            ))
            equivalents = []
            if not powered:
                for suffix, output, _ in outputs:
                    if output:
                        equivalents.append({
                            "id": f"{cid}__{suffix}_OFF",
                            "type": "R",
                            "n1": output,
                            "n2": ground,
                            "value": 1e12,
                        })
                return equivalents
            supply = max(0.0, _node_voltage(node_voltages, component["vcc_node"]) - _node_voltage(node_voltages, ground))
            high = max(0.0, supply - max(0.0, prop_float(component, ("outputHeadroom", "headroom"), 0.0)))
            for suffix, output, is_high in outputs:
                equivalents.extend(_drive(component, suffix, output, high if is_high else 0.0, ground, resistance))
            return equivalents

        output_is_high = bool(state.get("output", 0))
        if not powered:
            equivalents = []
            if component.get("out"):
                equivalents.append({
                    "id": f"{cid}__OUT_OFF", "type": "R",
                    "n1": component["out"], "n2": ground, "value": 1e12,
                })
            if component.get("discharge"):
                equivalents.append({
                    "id": f"{cid}__DISCH_OFF", "type": "R",
                    "n1": component["discharge"], "n2": ground, "value": 1e12,
                })
            return equivalents

        supply = max(0.0, _node_voltage(node_voltages, component["vcc_node"]) - _node_voltage(node_voltages, ground))
        high = max(0.0, supply - max(0.0, prop_float(component, ("outputHeadroom", "headroom"), 1.2)))
        equivalents = _drive(component, "OUT", component.get("out"), high if output_is_high else 0.0, ground, resistance)
        discharge_resistance = max(0.1, prop_float(component, ("dischargeOnResistance", "rDischargeOn"), 10.0))
        equivalents.append({
            "id": f"{cid}__DISCH",
            "type": "R",
            "n1": component.get("discharge") or ground,
            "n2": ground,
            "value": discharge_resistance if not output_is_high else 1e12,
        })
        return equivalents

    @staticmethod
    def update_state(component, iter_state, committed_state, node_voltages, branches, ctx):
        kind = str(component.get("type", "")).lower()
        props = _props(component)
        current = iter_state if isinstance(iter_state, dict) else {}
        committed = committed_state if isinstance(committed_state, dict) else {}
        if (
            kind == "ne555_model"
            and getattr(ctx, "mode", "dc") != "transient"
            and component.get("trigger") == component.get("threshold")
        ):
            return current
        if not _powered(component, node_voltages):
            return current
        ground = _node_voltage(node_voltages, component.get("gnd_node", "0"))
        supply = _node_voltage(node_voltages, component["vcc_node"]) - ground
        logic_threshold = ground + supply * 0.5

        if kind == "d_flipflop_model":
            q = bool(current.get("q", committed.get("q", 0)))
            clock = _node_voltage(node_voltages, component["clk"])
            prior_clock_high = bool(committed.get("clock", 0))
            clear_pin = component.get("clear_n")
            preset_pin = component.get("preset_n")
            low_threshold = ground + supply * 0.3
            clear_active = clear_pin is not None and _node_voltage(node_voltages, clear_pin) < low_threshold
            preset_active = preset_pin is not None and _node_voltage(node_voltages, preset_pin) < low_threshold
            if clear_active and not preset_active:
                q = False
            elif preset_active and not clear_active:
                q = True
            elif not clear_active and not preset_active and not prior_clock_high and clock > logic_threshold:
                q = _node_voltage(node_voltages, component["d"]) > logic_threshold
            return {"q": int(q), "clock": int(clock > logic_threshold)}

        output = bool(current.get("output", committed.get("output", 0)))
        reset_pin = component.get("reset")
        if reset_pin is not None and _node_voltage(node_voltages, reset_pin) < ground + supply * 0.3:
            return {"output": 0}
        control_pin = component.get("control")
        upper_threshold = (
            _node_voltage(node_voltages, control_pin) - ground
            if control_pin
            else (2.0 / 3.0) * supply
        )
        lower_threshold = 0.5 * upper_threshold
        threshold_voltage = _node_voltage(node_voltages, component["threshold"]) - ground
        trigger_voltage = _node_voltage(node_voltages, component["trigger"]) - ground
        if threshold_voltage >= upper_threshold:
            output = False
        elif trigger_voltage <= lower_threshold:
            output = True
        return {"output": int(output)}

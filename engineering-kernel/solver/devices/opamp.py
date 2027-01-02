from devices.base import (
    _node_voltage,
    _props,
    node,
    prop_float,
    source_with_output_resistance,
)
from common import _fault


class OpAmpDevice:
    @staticmethod
    def initial_state(component):
        if str(component.get("type", "")).lower() == "comparator_model":
            return {"output": 0.0, "mode": "low"}
        return "linear"

    @staticmethod
    def equivalents(component, iter_state, committed_state, node_voltages, ctx):
        state = iter_state
        cid = str(component.get("id", "device"))
        kind = str(component.get("type", "")).lower()
        props = _props(component)
        fault = _fault(component)
        output = node(component, "out")
        if props.get("broken") or fault in ("open", "dead", "broken", "missing_power") or state == "off" or (isinstance(state, dict) and state.get("mode") == "off"):
            return [{"id": f"{cid}__OFF", "type": "R", "n1": output, "n2": "0", "value": 1e12}]
        if fault in ("stuck_high", "stuck_low"):
            high_node = component.get("vcc_node")
            target = _node_voltage(node_voltages, high_node) if fault == "stuck_high" and high_node else (
                prop_float(component, ("v_max", "vMax", "v_high", "vHigh"), 5.0) if fault == "stuck_high" else 0.0
            )
            return source_with_output_resistance(cid, output, target, 0.05)
        rout = max(0.01, prop_float(component, ("outputResistance", "output_resistance", "rout"), 50.0))
        is_linear = state == "linear" or (isinstance(state, dict) and state.get("mode") == "linear")
        if kind == "opamp_model" and is_linear:
            equivalents = [
                {
                    "id": f"{cid}__GAIN",
                    "type": "E",
                    "n1": f"{cid}__DRV",
                    "n2": "0",
                    "nc1": node(component, "in_pos"),
                    "nc2": node(component, "in_neg"),
                    "gain": max(1.0, prop_float(component, ("gain", "openLoopGain"), 100000.0)),
                    "offset": prop_float(component, ("inputOffsetVoltage", "input_offset_voltage"), 0.0),
                    "value": 0.0,
                },
                {"id": f"{cid}__ROUT", "type": "R", "n1": f"{cid}__DRV", "n2": output, "value": rout},
            ]
            if props.get("_realWorldEnabled"):
                equivalents.append({
                    "id": f"{cid}__RIN",
                    "type": "R",
                    "n1": node(component, "in_pos"),
                    "n2": node(component, "in_neg"),
                    "value": max(1.0, prop_float(component, ("inputResistance", "input_resistance"), 2e6)),
                })
            return equivalents
        target = float(state["output"]) if isinstance(state, dict) else float(state)
        if kind == "comparator_model" and props.get("openCollector"):
            if target > 0.0:
                return [{"id": f"{cid}__HIGH_Z", "type": "R", "n1": output, "n2": "0", "value": 1e12}]
        return source_with_output_resistance(cid, output, target, rout)

    @staticmethod
    def update_state(component, iter_state, committed_state, node_voltages, branches, ctx):
        state = iter_state
        kind = str(component.get("type", "")).lower()
        props = _props(component)

        def value(keys, default):
            return prop_float(component, keys, default)

        if props.get("broken") or _fault(component) in ("open", "dead", "broken", "missing_power"):
            return "off"
        if kind == "opamp_model":
            pos = _node_voltage(node_voltages, node(component, "in_pos"))
            neg = _node_voltage(node_voltages, node(component, "in_neg"))
            supply_pos = component.get("vcc_node")
            supply_neg = component.get("vee_node")
            if supply_pos:
                headroom = max(0.0, value(("outputHeadroom", "headroom"), 1.5))
                rail_high = _node_voltage(node_voltages, supply_pos) - headroom
                rail_low = _node_voltage(node_voltages, supply_neg or "0") + headroom
                if rail_high - rail_low < 1.0:
                    return "off"
            else:
                rail_high = value(("v_max", "vMax", "vRail"), 15.0)
                rail_low = value(("v_min", "vMin"), -rail_high)
            offset = value(("inputOffsetVoltage", "input_offset_voltage"), 0.0) if props.get("_realWorldEnabled") else 0.0
            target = max(1.0, value(("gain", "openLoopGain"), 100000.0)) * (pos - neg + offset)
            if target >= rail_high:
                target, mode = rail_high, "high"
            elif target <= rail_low:
                target, mode = rail_low, "low"
            else:
                mode = "linear"
            if props.get("_realWorldEnabled") and ctx.mode == "transient" and ctx.dt > 0:
                slew_rate = value(("slewRateVPerSec", "slew_rate_v_per_sec"), 0.5e6)
                if "slewRateVPerUs" in props:
                    slew_rate = value(("slewRateVPerUs",), 0.5) * 1e6
                if slew_rate > 0:
                    previous = (
                        float(committed_state.get("output", 0.0))
                        if isinstance(committed_state, dict)
                        else 0.0
                    )
                    limit = slew_rate * ctx.dt
                    slewed = max(previous - limit, min(previous + limit, target))
                    if abs(slewed - target) > 1e-12:
                        return {"output": slewed, "mode": "slewing"}
            if mode == "high":
                return {"output": target, "mode": "high"}
            if mode == "low":
                return {"output": target, "mode": "low"}
            return "linear"

        supply_pos = component.get("vcc_node")
        supply_neg = component.get("vee_node")
        if supply_pos and _node_voltage(node_voltages, supply_pos) - _node_voltage(node_voltages, supply_neg or "0") < 1.0:
            return {"output": 0.0, "mode": "off"}
        pos = _node_voltage(node_voltages, node(component, "in_pos"))
        neg = _node_voltage(node_voltages, node(component, "in_neg"))
        delta = pos - neg - value(("threshold", "offsetVoltage"), 0.0)
        hysteresis = max(0.0, value(("hysteresis", "hysteresisV"), 0.0))
        is_high = state.get("mode") == "high" if isinstance(state, dict) else bool(state)
        if delta >= hysteresis / 2.0:
            is_high = True
        elif delta <= -hysteresis / 2.0:
            is_high = False
        high = _node_voltage(node_voltages, supply_pos) if supply_pos else value(("v_high", "vHigh", "v_max"), 5.0)
        low = value(("v_low", "vLow", "v_min"), 0.0)
        return {"output": high if is_high else low, "mode": "high" if is_high else "low"}

    @staticmethod
    def commit_step(component, iter_state, committed_state, node_voltages, branches, ctx):
        if str(component.get("type", "")).lower() != "opamp_model":
            return iter_state
        mode = iter_state.get("mode", "linear") if isinstance(iter_state, dict) else str(iter_state)
        return {
            "mode": mode,
            "output": _node_voltage(node_voltages, node(component, "out")),
        }

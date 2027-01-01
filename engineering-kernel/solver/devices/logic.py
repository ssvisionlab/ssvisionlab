from devices.base import (
    _node_voltage,
    _props,
    node,
    prop_float,
    source_with_output_resistance,
)
from common import _fault


class LogicDevice:
    @staticmethod
    def initial_state(component):
        return {"output": 0.0, "enabled": True}

    @staticmethod
    def equivalents(component, iter_state, committed_state, node_voltages, ctx):
        state = iter_state
        cid = str(component.get("id", "device"))
        props = _props(component)
        fault = _fault(component)
        output = node(component, "out")
        vcc = component.get("vcc_node")
        gnd = component.get("gnd_node")
        if props.get("broken") or fault in ("open", "dead", "broken", "missing_power"):
            return [{"id": f"{cid}__OFF", "type": "R", "n1": output, "n2": "0", "value": 1e12}]
        if fault in ("stuck_high", "stuck_low"):
            voltage = _node_voltage(node_voltages, vcc) if fault == "stuck_high" and vcc else (
                prop_float(component, ("v_high", "vHigh"), 5.0) if fault == "stuck_high" else 0.0
            )
            return source_with_output_resistance(cid, output, voltage, 0.05)
        output_value = float(state["output"]) if isinstance(state, dict) else float(state)
        if vcc and gnd and _node_voltage(node_voltages, vcc) - _node_voltage(node_voltages, gnd) < 1.0:
            return [{"id": f"{cid}__UNPOWERED", "type": "R", "n1": output, "n2": "0", "value": 1e12}]
        if props.get("triState") and state.get("enabled") is False:
            return [{"id": f"{cid}__HIGH_Z", "type": "R", "n1": output, "n2": "0", "value": 1e12}]
        if vcc:
            output_value = _node_voltage(node_voltages, vcc) if output_value > 0.0 else _node_voltage(node_voltages, gnd or "0")
        return source_with_output_resistance(
            cid,
            output,
            output_value,
            max(1.0, prop_float(component, ("outputResistance", "rout"), 25.0)),
        )

    @staticmethod
    def update_state(component, iter_state, committed_state, node_voltages, branches, ctx):
        state = iter_state
        props = _props(component)
        fault = _fault(component)
        if props.get("broken") or fault in ("open", "dead", "broken", "missing_power"):
            return "off"
        if fault in ("stuck_high", "stuck_low"):
            return {"output": prop_float(component, ("v_high", "vHigh"), 5.0) if fault == "stuck_high" else 0.0, "enabled": True}
        inputs = component.get("inputs") or []
        threshold = prop_float(component, ("logicThreshold", "vih"), 2.0)
        values = [_node_voltage(node_voltages, input_node) > threshold for input_node in inputs]
        gate = str(component.get("gate", "buffer")).upper()
        operations = {
            "AND": lambda: all(values),
            "NAND": lambda: not all(values),
            "OR": lambda: any(values),
            "NOR": lambda: not any(values),
            "XOR": lambda: sum(values) % 2 == 1,
            "XNOR": lambda: sum(values) % 2 == 0,
            "NOT": lambda: not values[0] if values else True,
            "BUFFER": lambda: values[0] if values else False,
            "TRI_STATE_BUFFER": lambda: values[0] if values else False,
        }
        enabled = True
        if component.get("enable_node"):
            enable_high = _node_voltage(node_voltages, component["enable_node"]) > threshold
            enabled = not enable_high if component.get("enableActiveLow") else enable_high
        high = prop_float(component, ("v_high", "vHigh"), 5.0)
        low = prop_float(component, ("v_low", "vLow"), 0.0)
        return {"output": high if operations.get(gate, operations["BUFFER"])() else low, "enabled": enabled}

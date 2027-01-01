from common import _fault
from devices.base import _node_voltage, _props, node, prop_float


class DiodeDevice:
    @staticmethod
    def initial_state(component):
        return "off"

    @staticmethod
    def equivalents(component, iter_state, committed_state, node_voltages, ctx):
        state = iter_state
        cid = str(component.get("id", "device"))
        kind = str(component.get("type", "")).lower()
        props = _props(component)
        fault = _fault(component)
        n1, n2 = node(component, "n1"), node(component, "n2")
        vf = max(0.05, prop_float(component, ("vf", "forwardVoltage", "v_f"), 2.0 if kind == "led_model" else 0.7))
        vz = max(0.1, prop_float(component, ("vz", "zenerVoltage", "v_z"), 5.1))
        rd = max(0.05, prop_float(component, ("rOn", "dynamicResistance", "r_on"), 15.0 if kind == "led_model" else 2.0))
        if props.get("broken") or fault in ("open", "dead", "broken"):
            return [{"id": cid, "type": "R", "n1": n1, "n2": n2, "value": 1e12}]
        if fault == "short":
            return [{"id": cid, "type": "R", "n1": n1, "n2": n2, "value": 0.05}]
        leak = [{"id": f"{cid}__LEAK", "type": "R", "n1": n1, "n2": n2, "value": 1000.0}] if fault == "leaky" else []
        if props.get("broken"):
            state = "off"
        if state == "forward":
            mid = f"{cid}__D_MID"
            return leak + [
                {"id": f"{cid}__D_VF", "type": "V", "n1": n1, "n2": mid, "value": vf},
                {"id": cid, "type": "R", "n1": mid, "n2": n2, "value": rd},
            ]
        if state == "zener":
            mid = f"{cid}__DZ_MID"
            return leak + [
                {"id": f"{cid}__DZ_VZ", "type": "V", "n1": n2, "n2": mid, "value": vz},
                {"id": cid, "type": "R", "n1": mid, "n2": n1, "value": rd},
            ]
        return leak + [{"id": cid, "type": "R", "n1": n1, "n2": n2, "value": 1e12}]

    @staticmethod
    def update_state(component, iter_state, committed_state, node_voltages, branches, ctx):
        state = iter_state
        cid = str(component.get("id", "device"))
        kind = str(component.get("type", "")).lower()
        props = _props(component)
        if props.get("broken") or _fault(component) in ("open", "dead", "broken"):
            return "off"
        branch = branches.get(cid, {})
        raw_current = branch.get("i", branch.get("current_n1_to_n2", 0.0))
        current = float(raw_current["mag"]) if isinstance(raw_current, dict) else float(raw_current)
        if state == "forward" and current >= -1e-9:
            return "forward"
        if kind == "zener_model" and state == "zener" and current >= -1e-9:
            return "zener"
        vd = _node_voltage(node_voltages, node(component, "n1")) - _node_voltage(node_voltages, node(component, "n2"))
        vf = max(0.05, prop_float(component, ("vf", "forwardVoltage", "v_f"), 2.0 if kind == "led_model" else 0.7))
        if vd >= vf:
            return "forward"
        if kind == "zener_model" and vd <= -max(0.1, prop_float(component, ("vz", "zenerVoltage", "v_z"), 5.1)):
            return "zener"
        return "off"

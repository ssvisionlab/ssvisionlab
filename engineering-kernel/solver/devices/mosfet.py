from devices.base import _props, node, prop_float


class MosfetDevice:
    @staticmethod
    def initial_state(component):
        return "off"

    @staticmethod
    def equivalents(component, iter_state, committed_state, node_voltages, ctx):
        state = iter_state
        cid = str(component.get("id", "device"))
        kind = str(component.get("type", "")).lower()
        props = _props(component)
        is_pmos = kind == "mosfet_p_model"
        gate, drain, source = node(component, "gate"), node(component, "drain"), node(component, "source")
        off_resistance = max(1e6, prop_float(component, ("offResistance", "rdsOff"), 1e12))
        on_resistance = max(0.01, prop_float(component, ("rdsOn", "rds_on", "onResistance"), 0.1))
        if props.get("broken"):
            on_resistance = off_resistance
        return [
            {"id": f"{cid}__GATE", "type": "R", "n1": gate, "n2": source, "value": 1e12},
            {"id": cid, "type": "R", "n1": drain, "n2": source, "value": on_resistance if state == "on" else off_resistance},
        ]

    @staticmethod
    def update_state(component, iter_state, committed_state, node_voltages, branches, ctx):
        state = iter_state
        kind = str(component.get("type", "")).lower()
        if _props(component).get("broken"):
            return "off"
        is_pmos = kind == "mosfet_p_model"
        gate, source = node(component, "gate"), node(component, "source")
        vgs = (
            node_voltages.get(source, 0.0) - node_voltages.get(gate, 0.0)
            if is_pmos
            else node_voltages.get(gate, 0.0) - node_voltages.get(source, 0.0)
        )
        props = _props(component)
        default_threshold = 2.0 if is_pmos else (-2.0 if props.get("depletionMode") else 2.0)
        threshold = prop_float(component, ("threshold", "vth", "vgsThreshold"), default_threshold)
        on = vgs >= abs(threshold) if is_pmos else vgs >= threshold
        return "on" if on else "off"

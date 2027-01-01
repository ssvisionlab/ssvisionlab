from common import _fault
from devices.base import _props, node, prop_float


class BjtDevice:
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
        is_pnp = kind == "bjt_pnp_model"
        base, collector, emitter = node(component, "base"), node(component, "collector"), node(component, "emitter")
        if props.get("broken") or fault in ("open", "dead", "broken"):
            return [
                {"id": f"{cid}__BE_OFF", "type": "R", "n1": base, "n2": emitter, "value": 1e12},
                {"id": f"{cid}__CE_OFF", "type": "R", "n1": collector, "n2": emitter, "value": 1e12},
                {"id": f"{cid}__BC_OFF", "type": "R", "n1": base, "n2": collector, "value": 1e12},
            ]
        if fault == "be_open":
            return [
                {"id": f"{cid}__BE_OFF", "type": "R", "n1": base, "n2": emitter, "value": 1e12},
                {"id": f"{cid}__CE_OFF", "type": "R", "n1": collector, "n2": emitter, "value": 1e12},
            ]
        if fault == "be_short":
            return [{"id": f"{cid}__BE_SHORT", "type": "R", "n1": base, "n2": emitter, "value": 0.05}]
        if fault == "bc_short":
            return [{"id": f"{cid}__BC_SHORT", "type": "R", "n1": base, "n2": collector, "value": 0.05}]
        if fault == "ce_short":
            return [{"id": f"{cid}__CE_SHORT", "type": "R", "n1": collector, "n2": emitter, "value": 0.05}]
        if state == "off":
            return [
                {"id": f"{cid}__BE_OFF", "type": "R", "n1": base, "n2": emitter, "value": 1e12},
                {"id": f"{cid}__CE_OFF", "type": "R", "n1": collector, "n2": emitter, "value": 1e12},
            ]
        vbe = max(0.2, prop_float(component, ("vbe", "vbeOn", "forwardVoltage"), 0.65))
        rbe = max(1.0, prop_float(component, ("baseDynamicResistance", "rbe"), 100.0))
        beta = max(1.0, prop_float(component, ("beta", "hfe"), 100.0))
        be_mid = f"{cid}__BE_MID"
        be_source = {
            "id": f"{cid}__BE_V",
            "type": "V",
            "n1": emitter if is_pnp else base,
            "n2": be_mid,
            "value": vbe,
        }
        be_resistor = {
            "id": f"{cid}__BE_R",
            "type": "R",
            "n1": be_mid,
            "n2": base if is_pnp else emitter,
            "value": rbe,
        }
        if state == "saturated":
            vcesat = max(0.05, prop_float(component, ("vceSat", "vce_sat"), 0.2))
            ce_mid = f"{cid}__CE_MID"
            ce_source = {
                "id": f"{cid}__CE_V",
                "type": "V",
                "n1": emitter if is_pnp else collector,
                "n2": ce_mid,
                "value": vcesat,
            }
            ce_resistor = {
                "id": f"{cid}__CE_R",
                "type": "R",
                "n1": ce_mid,
                "n2": collector if is_pnp else emitter,
                "value": max(0.05, prop_float(component, ("saturationResistance", "rceSat"), 0.1)),
            }
            return [be_source, be_resistor, ce_source, ce_resistor]
        gm = beta / rbe
        ctrl_pos, ctrl_neg = (emitter, base) if is_pnp else (base, emitter)
        current_pos, current_neg = (emitter, collector) if is_pnp else (collector, emitter)
        return [
            be_source,
            be_resistor,
            {
                "id": f"{cid}__IC_GM",
                "type": "G",
                "n1": current_pos,
                "n2": current_neg,
                "nc1": ctrl_pos,
                "nc2": ctrl_neg,
                "gm": gm,
                "value": gm,
            },
            {"id": f"{cid}__IC_OFFSET", "type": "I", "n1": current_pos, "n2": current_neg, "value": -gm * vbe},
            {"id": f"{cid}__EARLY", "type": "R", "n1": collector, "n2": emitter, "value": max(100.0, prop_float(component, ("outputResistance", "ro"), 1e6))},
        ]

    @staticmethod
    def update_state(component, iter_state, committed_state, node_voltages, branches, ctx):
        state = iter_state
        kind = str(component.get("type", "")).lower()
        if _props(component).get("broken") or _fault(component) in (
            "open", "dead", "broken", "be_open", "be_short", "bc_short", "ce_short",
        ):
            return "off"
        is_pnp = kind == "bjt_pnp_model"
        base, collector, emitter = node(component, "base"), node(component, "collector"), node(component, "emitter")
        vbe = (
            node_voltages.get(emitter, 0.0) - node_voltages.get(base, 0.0)
            if is_pnp
            else node_voltages.get(base, 0.0) - node_voltages.get(emitter, 0.0)
        )
        vce = (
            node_voltages.get(emitter, 0.0) - node_voltages.get(collector, 0.0)
            if is_pnp
            else node_voltages.get(collector, 0.0) - node_voltages.get(emitter, 0.0)
        )
        vbe_on = max(0.2, prop_float(component, ("vbe", "vbeOn", "forwardVoltage"), 0.65))
        was_conducting = state in ("active", "saturated")
        if vbe < vbe_on * (0.92 if was_conducting else 1.0):
            return "off"
        vce_sat = max(0.05, prop_float(component, ("vceSat", "vce_sat"), 0.2))
        sat_threshold = vce_sat * (1.1 if state == "saturated" else 1.0)
        return "saturated" if vce <= sat_threshold else "active"

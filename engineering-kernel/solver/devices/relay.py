from devices.base import _props, node, prop_float


class RelayDevice:
    @staticmethod
    def initial_state(component):
        return "released"

    @staticmethod
    def equivalents(component, iter_state, committed_state, node_voltages, ctx):
        state = iter_state
        cid = str(component.get("id", "device"))
        props = _props(component)
        coil1, coil2 = node(component, "n1"), node(component, "n2")
        coil_r = max(1.0, prop_float(component, ("coilResistance", "coil_resistance"), 400.0))
        parts = [{"id": f"{cid}__COIL", "type": "R", "n1": coil1, "n2": coil2, "value": coil_r}]
        contacts = component.get("contacts") or [{
            "com": component.get("com"),
            "no": component.get("no"),
            "nc": component.get("nc"),
        }]
        for index, contact in enumerate(contacts, start=1):
            com, no, nc = contact.get("com"), contact.get("no"), contact.get("nc")
            suffix = f"_{index}" if len(contacts) > 1 else ""
            if com is not None and no is not None:
                parts.append({
                    "id": f"{cid}__NO{suffix}",
                    "type": "R",
                    "n1": com,
                    "n2": no,
                    "value": 0.05 if state == "energized" else 1e12,
                })
            if com is not None and nc is not None:
                parts.append({
                    "id": f"{cid}__NC{suffix}",
                    "type": "R",
                    "n1": com,
                    "n2": nc,
                    "value": 1e12 if state == "energized" else 0.05,
                })
        return parts

    @staticmethod
    def update_state(component, iter_state, committed_state, node_voltages, branches, ctx):
        state = iter_state
        cid = str(component.get("id", "device"))
        props = _props(component)
        if props.get("broken"):
            return "off"
        explicitly_energized = props.get("energized")
        if isinstance(explicitly_energized, bool):
            return "energized" if explicitly_energized else "released"
        branch = branches.get(f"{cid}__COIL", {})
        current = branch.get("i", branch.get("current_n1_to_n2", 0.0))
        current = abs(float(current["mag"]) if isinstance(current, dict) else float(current))
        pickup = max(1e-5, prop_float(component, ("pickupCurrent", "pickupCurrentA"), 0.01))
        dropout = max(0.0, min(pickup, prop_float(component, ("dropoutCurrent", "dropoutCurrentA"), pickup * 0.7)))
        was_energized = state == "energized"
        return "energized" if current >= (dropout if was_energized else pickup) else "released"

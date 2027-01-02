import math

from common import (
    MAX_SUBCIRCUIT_DEPTH,
    _bool_val,
    _float_val,
    _fault,
    fault_resistance,
    _norm_node,
    _props,
    eval_waveform,
    parse_eng,
)


def wire_resistance(awg, length_m, material):
    awg = min(40.0, max(0.0, float(awg)))
    diameter_mm = 0.127 * (92.0 ** ((36.0 - awg) / 39.0))
    area_m2 = math.pi * (diameter_mm / 2000.0) ** 2
    resistivity = {
        "silver": 1.59e-8,
        "copper": 1.68e-8,
        "tinned_copper": 1.75e-8,
        "aluminum": 2.82e-8,
        "brass": 6.4e-8,
        "steel": 1.43e-7,
        "nichrome": 1.10e-6,
    }.get(str(material or "copper").strip().lower(), 1.68e-8)
    return max(0.005, resistivity * max(0.0, float(length_m)) / area_m2)


def flatten_subcircuits(components, depth=0, active_stack=None, prefix=""):
    """
    Recursively flatten custom_ic subcircuits into MNA components.

    Enforces cycle detection and MAX_SUBCIRCUIT_DEPTH. Returns
    (flat_components, warnings, error_str_or_none).
    """
    if active_stack is None:
        active_stack = set()
    if depth > MAX_SUBCIRCUIT_DEPTH:
        return [], [], f"SUBCIRCUIT_MAX_DEPTH: nesting depth exceeded {MAX_SUBCIRCUIT_DEPTH}"

    flat = []
    warnings = []
    for c in (components or []):
        ctype = str(c.get("type", "")).lower()
        def_id = str(c.get("definitionId", "")).lower()
        is_sub = (ctype == "custom_ic" or def_id == "custom_ic") and isinstance(c.get("internal"), dict)
        if not is_sub:
            item = dict(c)
            if prefix:
                if "branches" in item:
                    item["branches"] = [
                        dict(branch) if isinstance(branch, dict) else branch
                        for branch in item.get("branches") or []
                    ]
                item["id"] = f"{prefix}{item.get('id', 'X')}"
                if "n1" in item:
                    n1 = _norm_node(item["n1"])
                    item["n1"] = "0" if n1 == "0" else f"{prefix}{n1}"
                if "n2" in item:
                    n2 = _norm_node(item["n2"])
                    item["n2"] = "0" if n2 == "0" else f"{prefix}{n2}"
                for branch in item.get("branches") or []:
                    if not isinstance(branch, dict):
                        continue
                    branch["id"] = f"{prefix}{branch.get('id', '')}"
                    for key in ("n1", "n2"):
                        if key in branch:
                            node = _norm_node(branch[key])
                            branch[key] = "0" if node == "0" else f"{prefix}{node}"
            flat.append(item)
            continue

        inst_id = str(c.get("id", f"IC_{depth}")).strip() or f"IC_{depth}"
        ic_key = str(c.get("icId") or c.get("definitionId") or inst_id).strip()
        if ic_key in active_stack:
            return [], [], f"SUBCIRCUIT_CYCLE: cyclic dependency detected involving '{ic_key}'"
        if depth >= MAX_SUBCIRCUIT_DEPTH:
            return [], [], f"SUBCIRCUIT_MAX_DEPTH: nesting depth exceeded {MAX_SUBCIRCUIT_DEPTH}"

        internal = c.get("internal") or {}
        inner_comps = internal.get("components") or []
        port_map = {}
        # Accept portBindings / connections / pins mapping: portName -> outerNode
        for key in ("portBindings", "connections", "pinNodes", "portNodes"):
            raw_map = c.get(key)
            if isinstance(raw_map, dict):
                for p_name, outer_node in raw_map.items():
                    port_map[str(p_name).strip()] = _norm_node(outer_node)

        # If internal has wires/project format rather than flat {type, n1, n2, value}
        # or nested custom_ic entries, parse it using parse_project_json first.
        has_flat_or_sub = bool(inner_comps) and any(
            "n1" in x or isinstance(x.get("branches"), list)
            or str(x.get("type", "")).lower() == "custom_ic"
            or str(x.get("definitionId", "")).lower() == "custom_ic"
            for x in inner_comps
        )
        if inner_comps and not has_flat_or_sub:
            inner_aliases = {}
            parsed_inner, inner_warns = parse_project_json(
                internal,
                include_real_world=False,
                node_aliases=inner_aliases,
            )
            warnings.extend(
                warning for warning in inner_warns
                if not warning.startswith("Skipped 'port' ")
            )
            inner_list = parsed_inner
            for inner_port in inner_comps:
                if str(inner_port.get("definitionId", "")).lower() != "port":
                    continue
                label = str(_props(inner_port).get("name") or inner_port.get("name") or "").strip()
                if label not in port_map:
                    continue
                pin_names = [
                    str(pin.get("name") or pin.get("id") or "").strip()
                    for pin in inner_port.get("pins") or []
                ]
                pin_names.extend(
                    str(wire.get("fromPin") or "").strip()
                    for wire in internal.get("wires") or []
                    if wire.get("from") == inner_port.get("id")
                )
                pin_names.extend(
                    str(wire.get("toPin") or "").strip()
                    for wire in internal.get("wires") or []
                    if wire.get("to") == inner_port.get("id")
                )
                for pin_name in pin_names or ["1"]:
                    alias = inner_aliases.get(f"{inner_port.get('id')}.{pin_name}")
                    if alias:
                        port_map[alias] = port_map[label]
        else:
            inner_list = inner_comps

        sub_prefix = f"{prefix}{inst_id}__"
        next_stack = set(active_stack)
        next_stack.add(ic_key)

        remapped_inputs = []
        for ic_comp in inner_list:
            rc = dict(ic_comp)
            if "branches" in rc:
                rc["branches"] = [
                    dict(branch) if isinstance(branch, dict) else branch
                    for branch in rc.get("branches") or []
                ]
            if "n1" in rc:
                raw_n1 = _norm_node(rc["n1"])
                if raw_n1 in port_map:
                    rc["n1"] = port_map[raw_n1]
                elif raw_n1 == "0":
                    rc["n1"] = "0"
                else:
                    rc["n1"] = f"{sub_prefix}{raw_n1}"
            if "n2" in rc:
                raw_n2 = _norm_node(rc["n2"])
                if raw_n2 in port_map:
                    rc["n2"] = port_map[raw_n2]
                elif raw_n2 == "0":
                    rc["n2"] = "0"
                else:
                    rc["n2"] = f"{sub_prefix}{raw_n2}"
            for branch in rc.get("branches") or []:
                if not isinstance(branch, dict):
                    continue
                branch["id"] = f"{sub_prefix}{branch.get('id', '')}"
                for key in ("n1", "n2"):
                    if key not in branch:
                        continue
                    raw_node = _norm_node(branch[key])
                    if raw_node in port_map:
                        branch[key] = port_map[raw_node]
                    elif raw_node == "0":
                        branch[key] = "0"
                    else:
                        branch[key] = f"{sub_prefix}{raw_node}"
            if "id" in rc:
                rc["id"] = f"{sub_prefix}{rc['id']}"
            remapped_inputs.append(rc)

        nested_flat, nested_warns, err = flatten_subcircuits(
            remapped_inputs,
            depth=depth + 1,
            active_stack=next_stack,
            prefix="",
        )
        if err:
            return [], [], err
        flat.extend(nested_flat)
        warnings.extend(nested_warns)

    return flat, warnings, None


def parse_project_json(project_json, include_real_world=False, node_aliases=None, ammeter_wire_id=None):
    components = project_json.get("components", [])
    wires = project_json.get("wires", [])
    ammeter_wire = next(
        (wire for wire in wires if str(wire.get("id", "")) == str(ammeter_wire_id)),
        None,
    ) if ammeter_wire_id else None
    parent = {}

    def find(x):
        parent.setdefault(x, x)
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a, b):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    junction_ids = {
        c["id"] for c in components
        if c.get("id") and "junction" in str(c.get("definitionId", "")).lower()
    }
    ground_ids = {
        c["id"] for c in components
        if c.get("id")
        and any(token in str(c.get("definitionId", "")).lower() for token in ("ground", "gnd"))
    }

    prefix_map = {
        "resistor": "R", "resistor_analog": "R",
        "capacitor": "C", "capacitor_analog": "C",
        "inductor": "L", "inductor_analog": "L",
        "battery": "V", "dc_voltage": "V", "voltage_ref_analog": "V", "power_source": "V",
        "ac_voltage": "V", "dc_current": "I", "current_source": "I",
        "ac_current": "I", "ac_current_source": "I", "wire_junction": "J",
    }
    generic_names = {
        "resistor", "capacitor", "inductor", "dc voltage source",
        "ac voltage source", "battery", "dc current source", "ac current source",
        "wire junction", "wire_junction", "ground", "gnd",
    }
    short_labels = {}
    type_counts = {}
    used_labels = set()
    for c in components:
        raw_id = c["id"]
        did = str(c.get("definitionId", "")).lower()
        if raw_id in ground_ids:
            short_labels[raw_id] = "0"
            continue
        raw_name = str(c.get("name") or "").strip()
        if raw_name and raw_name.lower() not in generic_names and raw_name not in used_labels and len(raw_name) <= 12:
            short_labels[raw_id] = raw_name
            used_labels.add(raw_name)
        else:
            pfx = prefix_map.get(did, "J" if raw_id in junction_ids else "X")
            n = type_counts.get(pfx, 0) + 1
            while f"{pfx}{n}" in used_labels:
                n += 1
            type_counts[pfx] = n
            short_labels[raw_id] = f"{pfx}{n}"
            used_labels.add(f"{pfx}{n}")

    def pkey(cid, pin):
        lbl = short_labels.get(cid, cid)
        if cid in junction_ids:
            return lbl
        return f"{lbl}.{str(pin or '').strip().upper()}"

    def resolve_pin_name(component, candidates, fallback):
        candidate_tokens = {str(candidate).strip().upper() for candidate in candidates}
        component_id = component["id"]
        pins = component.get("pins") or []
        for candidate in candidates:
            candidate = str(candidate).strip().upper()
            for pin in pins:
                for value in (pin.get("name"), pin.get("id")):
                    token = str(value or "").strip().upper()
                    suffix = token.rsplit("_", 1)[-1]
                    if token == candidate or suffix == candidate:
                        name = str(pin.get("name") or pin.get("id") or "").strip()
                        if name.startswith(f"{component_id}_"):
                            name = name[len(component_id) + 1:]
                        if name:
                            return name
        for wire in wires:
            if wire.get("from") == component_id:
                name = str(wire.get("fromPin") or "").strip()
            elif wire.get("to") == component_id:
                name = str(wire.get("toPin") or "").strip()
            else:
                continue
            token = name.upper()
            if token in candidate_tokens or token.rsplit("_", 1)[-1] in candidate_tokens:
                return name
        return fallback

    # Collect all pins on every ground component (accepting any pin name)
    gnd_pins = set()
    for w in wires:
        for cid, pin in ((w["from"], w.get("fromPin")), (w["to"], w.get("toPin"))):
            if cid in ground_ids:
                pk = pkey(cid, pin)
                find(pk)
                gnd_pins.add(pk)

    # Also union all wire endpoints attached to the same wire_junction into one equipotential node
    junction_endpoints = {}
    for w in wires:
        for cid, pin in ((w["from"], w.get("fromPin")), (w["to"], w.get("toPin"))):
            if cid in junction_ids:
                raw_pk = f"{cid}_{str(pin or '').strip().upper()}"
                junction_endpoints.setdefault(cid, []).append(raw_pk)
    for cid, raw_pks in junction_endpoints.items():
        canon = f"junc_{cid}"
        find(canon)
        for rpk in raw_pks:
            union(canon, rpk)

    wire_resistors = []
    ammeter_source = None
    for w in wires:
        p1, p2 = pkey(w["from"], w["fromPin"]), pkey(w["to"], w["toPin"])
        is_ammeter_wire = ammeter_wire is not None and w is ammeter_wire
        if include_real_world:
            length_m = max(0.0, float(w.get("lengthMeters", 0.25)))
            awg = min(40.0, max(0.0, float(w.get("awg", 22.0))))
            wire_fault = _fault(w)
            normal_wire_r = wire_resistance(awg, length_m, w.get("material", "copper"))
            r_wire = (
                1e12 if _bool_val(w, "broken") or wire_fault in ("open", "broken")
                else max(25.0, normal_wire_r * 10.0) if wire_fault == "corroded"
                else normal_wire_r
            )
            wire_resistors.append({
                "id": f"W_{w['id']}", "type": "R",
                "n1": "0" if p1 in gnd_pins else p1,
                "n2": f"__DMM_SENSE_NODE__" if is_ammeter_wire else ("0" if p2 in gnd_pins else p2),
                "value": r_wire,
                "material": str(w.get("material", "copper")),
            })
            if is_ammeter_wire:
                ammeter_source = {
                    "id": "__DMM_SERIES_SENSE__",
                    "type": "V",
                    "n1": "__DMM_SENSE_NODE__",
                    "n2": "0" if p2 in gnd_pins else p2,
                    "value": 0.0,
                }
        else:
            if is_ammeter_wire:
                ammeter_source = {
                    "id": "__DMM_SERIES_SENSE__",
                    "type": "V",
                    "n1": "0" if p1 in gnd_pins else p1,
                    "n2": "0" if p2 in gnd_pins else p2,
                    "value": 0.0,
                }
            else:
                union(p1, p2)

    gnd_roots = {find(gp) for gp in gnd_pins}
    root_to_net, net_counter = {}, 1

    def get_net(cid, pin):
        nonlocal net_counter
        pk = pkey(cid, pin)
        if include_real_world:
            return "0" if pk in gnd_pins or find(pk) in gnd_roots else pk
        r = find(pk)
        if r in gnd_roots:
            return "0"
        if r not in root_to_net:
            root_to_net[r] = f"N{net_counter:03d}"
            net_counter += 1
        return root_to_net[r]

    def optional_pin_net(component, candidates):
        pin_name = resolve_pin_name(component, candidates, "")
        return get_net(component["id"], pin_name) if pin_name else None

    def connected_pin_net(component, candidates):
        pin_name = resolve_pin_name(component, candidates, "")
        if not pin_name:
            return None
        token = pin_name.upper()
        for wire in wires:
            if (
                (wire.get("from") == component["id"] and str(wire.get("fromPin") or "").upper() == token)
                or (wire.get("to") == component["id"] and str(wire.get("toPin") or "").upper() == token)
            ):
                return get_net(component["id"], pin_name)
        return None

    if node_aliases is not None:
        for component in components:
            component_id = component.get("id")
            for pin in component.get("pins") or []:
                for pin_name in (pin.get("name"), pin.get("id")):
                    if component_id and pin_name:
                        node_aliases[f"{component_id}.{pin_name}"] = get_net(component_id, pin_name)
        for wire in wires:
            for component_id, pin_name in (
                (wire.get("from"), wire.get("fromPin")),
                (wire.get("to"), wire.get("toPin")),
            ):
                if component_id and pin_name:
                    node_aliases[f"{component_id}.{pin_name}"] = get_net(component_id, pin_name)

    mna_comps, warnings = [], []
    if ammeter_wire_id and ammeter_wire is None:
        warnings.append(f"Ammeter wire '{ammeter_wire_id}' was not found in the project.")
    for c in components:
        did = str(c["definitionId"]).lower()
        props, cid = _props(c), c.get("name") or c["id"]
        fault = _fault(c)
        if c["id"] in ground_ids or c["id"] in junction_ids:
            continue
        elif did in ("wire", "test_wire", "wire_dut"):
            resistance = wire_resistance(
                _float_val(c, "awg", default=22.0),
                _float_val(c, "lengthMeters", "length_m", default=1.0),
                props.get("material", "copper"),
            )
            resistance = fault_resistance(fault, resistance)
            if fault == "corroded":
                resistance = max(25.0, resistance * 10.0)
            mna_comps.append({
                "id": cid,
                "type": "R",
                "n1": get_net(c["id"], resolve_pin_name(c, ("1", "A", "IN"), "1")),
                "n2": get_net(c["id"], resolve_pin_name(c, ("2", "B", "OUT"), "2")),
                "value": resistance,
                "properties": props,
            })
        elif did in ("resistor", "resistor_analog"):
            resistance = max(1e-3, parse_eng(props.get("resistance"), 1000.0))
            resistance = resistance * 1.25 if fault == "drifted" else resistance
            mna_comps.append({"id": cid, "type": "R", "n1": get_net(c["id"], "1"), "n2": get_net(c["id"], "2"), "value": fault_resistance(fault, resistance)})
        elif did in ("potentiometer", "potentiometer_analog"):
            p1 = resolve_pin_name(c, ("1", "P1", "A", "CCW"), "1")
            p2 = resolve_pin_name(c, ("2", "P2", "B", "CW"), "2")
            wiper = resolve_pin_name(c, ("W", "WIPER", "3"), "W")
            mna_comps.append({
                "id": cid,
                "type": "potentiometer",
                "n1": get_net(c["id"], p1),
                "n2": get_net(c["id"], p2),
                "nw": get_net(c["id"], wiper),
                "properties": props,
            })
        elif did in ("capacitor", "capacitor_analog"):
            cap = max(1e-15, parse_eng(props.get("capacitance"), 1e-6))
            esr = max(0.01, parse_eng(props.get("esr"), 0.2)) if include_real_world else 0.0
            n1, n2 = get_net(c["id"], "1"), get_net(c["id"], "2")
            if fault in ("open", "short"):
                mna_comps.append({"id": cid, "type": "R", "n1": n1, "n2": n2, "value": fault_resistance(fault, 1.0)})
            else:
                cap *= 1.25 if fault == "drifted" else 1.0
                if fault == "leaky":
                    mna_comps.append({"id": f"{cid}_LEAK", "type": "R", "n1": n1, "n2": n2, "value": 10000.0})
                    esr = max(0.01, esr * 10.0) if esr > 0 else 2.0
                if include_real_world and esr > 0:
                    mid = f"{c['id']}_ESR_MID"
                    mna_comps.append({"id": f"{cid}_ESR", "type": "R", "n1": n1, "n2": mid, "value": esr})
                    mna_comps.append({"id": cid, "type": "C", "n1": mid, "n2": n2, "value": cap})
                    if fault != "leaky":
                        leakage = max(1e6, parse_eng(props.get("leakageResistance"), 10e6))
                        mna_comps.append({"id": f"{cid}_LEAKAGE", "type": "R", "n1": mid, "n2": n2, "value": leakage})
                else:
                    mna_comps.append({"id": cid, "type": "C", "n1": n1, "n2": n2, "value": cap})
                    if include_real_world and fault != "leaky":
                        leakage = max(1e6, parse_eng(props.get("leakageResistance"), 10e6))
                        mna_comps.append({"id": f"{cid}_LEAKAGE", "type": "R", "n1": n1, "n2": n2, "value": leakage})
        elif did in ("inductor", "inductor_analog"):
            ind = max(1e-12, parse_eng(props.get("inductance"), 1e-3))
            dcr = max(0.05, parse_eng(props.get("dcResistance"), 0.5)) if include_real_world else 0.0
            n1, n2 = get_net(c["id"], "1"), get_net(c["id"], "2")
            if fault in ("open", "short"):
                mna_comps.append({"id": cid, "type": "R", "n1": n1, "n2": n2, "value": fault_resistance(fault, 1.0)})
            else:
                ind *= 1.25 if fault == "drifted" else 1.0
                if include_real_world and dcr > 0:
                    mid = f"{c['id']}_DCR_MID"
                    mna_comps.append({"id": f"{cid}_DCR", "type": "R", "n1": n1, "n2": mid, "value": dcr})
                    mna_comps.append({"id": cid, "type": "L", "n1": mid, "n2": n2, "value": ind})
                    parasitic_cap = max(0.0, parse_eng(props.get("parasiticCapacitance"), 10e-12))
                    if parasitic_cap > 0:
                        mna_comps.append({"id": f"{cid}_CPAR", "type": "C", "n1": n1, "n2": n2, "value": parasitic_cap})
                else:
                    mna_comps.append({"id": cid, "type": "L", "n1": n1, "n2": n2, "value": ind})
        elif did in ("battery", "dc_voltage", "voltage_ref_analog", "power_source"):
            v = parse_eng(props.get("voltage", props.get("v_ref")), 5.0)
            r_int = max(0.01, parse_eng(props.get("internalResistance"), 1.2 if did == "battery" else 0.1)) if include_real_world else 0.0
            p_pos_name = resolve_pin_name(c, ("V+", "POS", "POSITIVE", "+", "1"), "POS" if did == "battery" else "V+")
            p_neg_name = resolve_pin_name(c, ("V-", "NEG", "NEGATIVE", "-", "2"), "NEG" if did == "battery" else "V-")
            p_pos = get_net(c["id"], p_pos_name)
            p_neg = get_net(c["id"], p_neg_name)
            if include_real_world and r_int > 0:
                mid = f"{c['id']}_RINT_MID"
                mna_comps.append({
                    "id": cid,
                    "type": "V",
                    "n1": mid,
                    "n2": p_neg,
                    "value": v,
                    "real_world_ripple": True,
                })
                mna_comps.append({"id": f"{cid}_RINT", "type": "R", "n1": p_pos, "n2": mid, "value": r_int})
            else:
                mna_comps.append({"id": cid, "type": "V", "n1": p_pos, "n2": p_neg, "value": v})
        elif did in ("ac_voltage", "sine_generator", "square_generator", "triangle_generator", "pulse_generator", "function_generator_analog"):
            p_pos_name = resolve_pin_name(c, ("V+", "POS", "POSITIVE", "+", "1"), "V+")
            p_neg_name = resolve_pin_name(c, ("V-", "NEG", "NEGATIVE", "-", "2"), "V-")
            waveform = {
                "square_generator": "square",
                "triangle_generator": "triangle",
                "pulse_generator": "pulse",
            }.get(did, "sine")
            mna_comps.append({
                "id": cid,
                "type": "function_generator",
                "n1": get_net(c["id"], p_pos_name),
                "n2": get_net(c["id"], p_neg_name),
                "properties": {**props, "waveform": props.get("waveform", waveform)},
            })
        elif did in ("dc_current", "current_source", "ac_current", "ac_current_source"):
            is_ac = did in ("ac_current", "ac_current_source")
            val = parse_eng(props.get("current" if not is_ac else "amplitude"), 1e-3)
            pos_name = resolve_pin_name(c, ("I+", "POS", "POSITIVE", "+", "1"), "I+")
            neg_name = resolve_pin_name(c, ("I-", "NEG", "NEGATIVE", "-", "2"), "I-")
            mna_comps.append({"id": cid, "type": "I", "n1": get_net(c["id"], pos_name), "n2": get_net(c["id"], neg_name), "value": val})
        elif did in ("switch", "switch_spst", "spst_switch", "push_button"):
            p1 = resolve_pin_name(c, ("1", "A", "COM", "COMMON"), "1")
            p2 = resolve_pin_name(c, ("2", "B", "NO"), "2")
            mna_comps.append({
                "id": cid,
                "type": "spst_switch",
                "n1": get_net(c["id"], p1),
                "n2": get_net(c["id"], p2),
                "properties": props,
            })
        elif did == "spdt_switch":
            common = get_net(c["id"], resolve_pin_name(c, ("COM", "COMMON", "C"), "COM"))
            throw_a = get_net(c["id"], resolve_pin_name(c, ("A", "1", "NO"), "A"))
            throw_b = get_net(c["id"], resolve_pin_name(c, ("B", "2", "NC"), "B"))
            selected = str(props.get("activeThrow", c.get("activeThrow", "A"))).upper()
            a_closed = selected != "B"
            mna_comps.extend([
                {"id": f"{cid}_A", "type": "R", "n1": common, "n2": throw_a, "value": 0.02 if a_closed else 1e12},
                {"id": f"{cid}_B", "type": "R", "n1": common, "n2": throw_b, "value": 0.02 if not a_closed else 1e12},
            ])
        elif did in ("transformer", "transformer_2winding"):
            primary1 = optional_pin_net(c, ("PRI1", "P1", "PRIMARY1", "1"))
            primary2 = optional_pin_net(c, ("PRI2", "P2", "PRIMARY2", "2"))
            secondary1 = optional_pin_net(c, ("SEC1", "S1", "SECONDARY1", "3"))
            secondary2 = optional_pin_net(c, ("SEC2", "S2", "SECONDARY2", "4"))
            if not all((primary1, primary2, secondary1, secondary2)):
                warnings.append(f"Skipped '{did}' ({cid}): transformer requires four winding terminals.")
                continue
            warnings.append(f"Approximate transformer model for '{cid}': coupled inductive windings are modeled; core loss and saturation are omitted.")
            mna_comps.append({
                "id": str(c["id"]),
                "type": "transformer_model",
                "branches": [
                    {"id": f"{cid}__PRI", "n1": primary1, "n2": primary2, "type": "L"},
                    {"id": f"{cid}__SEC", "n1": secondary1, "n2": secondary2, "type": "L"},
                ],
                "properties": props,
                "value": 0.0,
            })
        elif did in ("led", "led_analog", "diode", "diode_analog", "schottky_diode_analog", "tunnel_diode_analog", "zener_diode", "zener", "zener_diode_analog"):
            anode = get_net(c["id"], resolve_pin_name(c, ("A", "ANODE", "+", "1"), "A"))
            cathode = get_net(c["id"], resolve_pin_name(c, ("K", "CATHODE", "-", "2"), "K"))
            diode_type = "led" if did in ("led", "led_analog") else "zener_diode" if did in ("zener_diode", "zener", "zener_diode_analog") else "diode"
            warnings.append(f"Approximate diode model for '{cid}': backend uses a fixed piecewise-linear forward drop.")
            mna_comps.append({
                "id": cid,
                "type": diode_type,
                "n1": anode,
                "n2": cathode,
                "properties": props,
            })
        elif did == "fuse":
            mna_comps.append({
                "id": cid,
                "type": "fuse",
                "n1": get_net(c["id"], resolve_pin_name(c, ("1", "A", "IN"), "1")),
                "n2": get_net(c["id"], resolve_pin_name(c, ("2", "B", "OUT"), "2")),
                "properties": props,
            })
        elif did in ("bjt_npn", "npn_transistor", "transistor_npn", "npn", "bjt_pnp", "pnp_transistor", "transistor_pnp", "pnp"):
            is_pnp = did in ("bjt_pnp", "pnp_transistor", "transistor_pnp", "pnp")
            model_type = "bjt_pnp_model" if is_pnp else "bjt_npn_model"
            base = optional_pin_net(c, ("B", "BASE", "1"))
            collector = optional_pin_net(c, ("C", "COLLECTOR", "2"))
            emitter = optional_pin_net(c, ("E", "EMITTER", "3"))
            if not all((base, collector, emitter)):
                warnings.append(f"Skipped '{did}' ({cid}): transistor model requires base, collector, and emitter terminals.")
                continue
            warnings.append(f"Approximate BJT model for '{cid}': piecewise-linear base junction and beta-controlled collector current; temperature and capacitances are omitted.")
            mna_comps.append({
                "id": str(c["id"]), "type": model_type, "base": base,
                "collector": collector, "emitter": emitter,
                "n1": base, "n2": collector, "properties": props, "value": 0.0,
            })
        elif did in ("mosfet_n", "mosfet_p", "n_mosfet_enh", "p_mosfet_enh", "n_mosfet_dep", "p_mosfet_dep"):
            is_pmos = did in ("mosfet_p", "p_mosfet_enh", "p_mosfet_dep")
            model_type = "mosfet_p_model" if is_pmos else "mosfet_n_model"
            gate = optional_pin_net(c, ("G", "GATE", "1"))
            drain = optional_pin_net(c, ("D", "DRAIN", "2"))
            source = optional_pin_net(c, ("S", "SOURCE", "3"))
            if not all((gate, drain, source)):
                warnings.append(f"Skipped '{did}' ({cid}): MOSFET model requires gate, drain, and source terminals.")
                continue
            if did.endswith("_dep"):
                props = {**props, "depletionMode": True}
            warnings.append(f"Approximate MOSFET model for '{cid}': threshold-controlled channel resistance; body-diode, charge, and switching-capacitance effects are omitted.")
            mna_comps.append({
                "id": str(c["id"]), "type": model_type, "gate": gate,
                "drain": drain, "source": source, "n1": gate, "n2": drain,
                "properties": props, "value": 0.0,
            })
        elif did in ("relay", "relay_spdt", "spdt_relay", "spst_relay", "dpdt_relay"):
            coil1 = optional_pin_net(c, ("COIL1", "COIL+", "A1", "K1", "1"))
            coil2 = optional_pin_net(c, ("COIL2", "COIL-", "A2", "K2", "2"))
            contacts = []
            for pole in ("", "2"):
                com = optional_pin_net(c, (f"COM{pole}", f"COMMON{pole}", "COM" if not pole else "COM2"))
                no = optional_pin_net(c, (f"NO{pole}", f"N/O{pole}", "NO" if not pole else "NO2"))
                nc = optional_pin_net(c, (f"NC{pole}", f"N/C{pole}", "NC" if not pole else "NC2"))
                if com and (no or nc):
                    contacts.append({"com": com, "no": no, "nc": nc})
            if not coil1 or not coil2:
                warnings.append(f"Skipped '{did}' ({cid}): relay coil terminals are missing.")
                continue
            if not contacts:
                warnings.append(f"Skipped '{did}' ({cid}): relay contact terminals are missing.")
                continue
            warnings.append(f"Approximate relay model for '{cid}': coil-current pickup/dropout is modeled, but coil inductance and mechanical switching delay are omitted.")
            mna_comps.append({
                "id": str(c["id"]), "type": "relay_model", "n1": coil1,
                "n2": coil2, "contacts": contacts, "properties": props, "value": 0.0,
            })
        elif did in (
            "sn74hc00", "74hc00", "sn74hc02", "74hc02", "sn74hc04", "74hc04",
            "sn74hc08", "74hc08", "sn74hc32", "74hc32", "sn74hc86", "74hc86",
        ):
            gate_groups = {
                "sn74hc00": ("NAND", [("1Y", ("1A", "1B")), ("2Y", ("2A", "2B")), ("3Y", ("3A", "3B")), ("4Y", ("4A", "4B"))]),
                "74hc00": ("NAND", [("1Y", ("1A", "1B")), ("2Y", ("2A", "2B")), ("3Y", ("3A", "3B")), ("4Y", ("4A", "4B"))]),
                "sn74hc02": ("NOR", [("1Y", ("1A", "1B")), ("2Y", ("2A", "2B")), ("3Y", ("3A", "3B")), ("4Y", ("4A", "4B"))]),
                "74hc02": ("NOR", [("1Y", ("1A", "1B")), ("2Y", ("2A", "2B")), ("3Y", ("3A", "3B")), ("4Y", ("4A", "4B"))]),
                "sn74hc04": ("NOT", [(f"{i}Y", (f"{i}A",)) for i in range(1, 7)]),
                "74hc04": ("NOT", [(f"{i}Y", (f"{i}A",)) for i in range(1, 7)]),
                "sn74hc08": ("AND", [("1Y", ("1A", "1B")), ("2Y", ("2A", "2B")), ("3Y", ("3A", "3B")), ("4Y", ("4A", "4B"))]),
                "74hc08": ("AND", [("1Y", ("1A", "1B")), ("2Y", ("2A", "2B")), ("3Y", ("3A", "3B")), ("4Y", ("4A", "4B"))]),
                "sn74hc32": ("OR", [("1Y", ("1A", "1B")), ("2Y", ("2A", "2B")), ("3Y", ("3A", "3B")), ("4Y", ("4A", "4B"))]),
                "74hc32": ("OR", [("1Y", ("1A", "1B")), ("2Y", ("2A", "2B")), ("3Y", ("3A", "3B")), ("4Y", ("4A", "4B"))]),
                "sn74hc86": ("XOR", [("1Y", ("1A", "1B")), ("2Y", ("2A", "2B")), ("3Y", ("3A", "3B")), ("4Y", ("4A", "4B"))]),
                "74hc86": ("XOR", [("1Y", ("1A", "1B")), ("2Y", ("2A", "2B")), ("3Y", ("3A", "3B")), ("4Y", ("4A", "4B"))]),
            }
            gate, groups = gate_groups[did]
            vcc = optional_pin_net(c, ("VCC", "VDD", "14"))
            gnd = optional_pin_net(c, ("GND", "VSS", "7"))
            for unit, (out_label, input_labels) in enumerate(groups, start=1):
                output = optional_pin_net(c, (out_label,))
                inputs = [optional_pin_net(c, (label,)) for label in input_labels]
                if not output or any(input_node is None for input_node in inputs):
                    warnings.append(f"Skipped gate {unit} in '{cid}': required DIP pin labels are missing.")
                    continue
                mna_comps.append({
                    "id": f"{c['id']}_G{unit}", "type": "logic_gate_model",
                    "gate": gate, "inputs": inputs, "out": output,
                    "vcc_node": vcc, "gnd_node": gnd,
                    "properties": props, "n1": inputs[0],
                    "n2": inputs[1] if len(inputs) > 1 else "0", "value": 0.0,
                })
            warnings.append(f"Approximate {did.upper()} model for '{cid}': combinational gate-level behavior is implemented; propagation delay, output drive variation, and switching current are omitted.")
        elif did in ("sn74hc74", "74hc74", "ic_74hc74_dff", "d_flip_flop", "d_flipflop"):
            vcc = optional_pin_net(c, ("VCC", "VDD", "14"))
            gnd = optional_pin_net(c, ("GND", "VSS", "7"))
            if vcc is None or gnd is None:
                warnings.append(f"Skipped '{did}' ({cid}): 74HC74 model requires VCC and GND terminals.")
                continue
            channels = (
                {
                    "suffix": "1",
                    "d": ("D", "D1", "DATA"),
                    "clk": ("CLK", "CLK1", "CP", "C"),
                    "preset_n": ("PRE_N", "PRE", "PRE1_N", "SET_N", "SET"),
                    "clear_n": ("CLR_N", "CLR", "CLR1_N", "RESET_N", "RST_N", "RST"),
                    "q": ("Q", "Q1", "OUT"),
                    "qbar": ("Q_N", "QN", "Q1_N", "Q_BAR", "~Q", "!Q"),
                },
                {
                    "suffix": "2",
                    "d": ("D2", "2D"),
                    "clk": ("CLK2", "2CLK", "CP2"),
                    "preset_n": ("PRE2_N", "PRE2", "SET2_N"),
                    "clear_n": ("CLR2_N", "CLR2", "RESET2_N", "RST2_N"),
                    "q": ("Q2", "2Q"),
                    "qbar": ("Q2_N", "Q2N", "2Q_N", "Q2_BAR"),
                },
            )
            for channel in channels:
                pins = {key: optional_pin_net(c, labels) for key, labels in channel.items() if key != "suffix"}
                if not pins["d"] or not pins["clk"] or not pins["q"]:
                    warnings.append(f"Skipped 74HC74 channel {channel['suffix']} in '{cid}': D, CLK, and Q pins are required.")
                    continue
                mna_comps.append({
                    "id": f"{cid}_DFF{channel['suffix']}",
                    "type": "d_flipflop_model",
                    **pins,
                    "vcc_node": vcc,
                    "gnd_node": gnd,
                    "properties": props,
                    "n1": pins["d"],
                    "n2": pins["clk"],
                    "value": 0.0,
                })
            warnings.append(f"Approximate {did.upper()} model for '{cid}': positive-edge D flip-flops with asynchronous preset/clear are modeled; propagation delay and metastability are omitted.")
        elif did in ("ne555", "lm555", "555_timer", "timer_555", "555"):
            trigger = optional_pin_net(c, ("TRIG", "TR", "TRIG_N", "TRIGGER", "2"))
            threshold = optional_pin_net(c, ("THRS", "THR", "THRESH", "THRESHOLD", "TH", "6"))
            output = optional_pin_net(c, ("OUT", "Q", "VOUT", "3"))
            reset = optional_pin_net(c, ("RST_N", "RST", "RESET_N", "RESET", "4"))
            discharge = optional_pin_net(c, ("DISCH", "DIS", "DISCHARGE", "7"))
            control = connected_pin_net(c, ("CV", "CONT", "CTRL", "CONTROL", "VCTRL", "5"))
            vcc = optional_pin_net(c, ("VCC", "VDD", "V+", "+V", "VS", "8"))
            gnd = optional_pin_net(c, ("GND", "VSS", "0V", "1"))
            if not all((trigger, threshold, output, reset, discharge, vcc, gnd)):
                warnings.append(f"Skipped '{did}' ({cid}): NE555 model requires TRIG, THRESH, OUT, RESET, DISCH, VCC, and GND terminals.")
                continue
            mna_comps.append({
                "id": str(c["id"]),
                "type": "ne555_model",
                "trigger": trigger,
                "threshold": threshold,
                "out": output,
                "reset": reset,
                "discharge": discharge,
                "control": control,
                "vcc_node": vcc,
                "gnd_node": gnd,
                "properties": props,
                "n1": trigger,
                "n2": threshold,
                "value": 0.0,
            })
            warnings.append(f"Approximate {did.upper()} model for '{cid}': threshold latch, reset, output, and discharge switch are modeled; propagation delay, bipolar output stages, and timer tolerances are omitted.")
        elif did in ("op_amp", "opamp", "opamp_analog", "lm741", "lm741_opamp", "lm358", "lm358_opamp", "instrumentation_amp_analog"):
            in_pos = optional_pin_net(c, ("POS_INPUT", "IN+", "NONINVERTING", "NON_INVERTING", "PLUS", "3"))
            in_neg = optional_pin_net(c, ("NEG_INPUT", "IN-", "INVERTING", "MINUS", "2"))
            out_labels = ("OUTPUT", "OUT", "Y", "6") if did in ("lm741", "lm741_opamp") else ("OUTPUT", "OUT", "Y", "1")
            output = optional_pin_net(c, out_labels)
            vcc = optional_pin_net(c, ("VCC", "V+", "VS+", "VP", "7"))
            vee = optional_pin_net(c, ("VEE", "V-", "VS-", "VN", "4"))
            if not in_pos or not in_neg or not output:
                warnings.append(f"Skipped '{did}' ({cid}): op-amp model requires non-inverting, inverting, and output terminals.")
                continue
            warnings.append(f"Approximate op-amp model for '{cid}': finite open-loop gain, output resistance, and supply clipping; bandwidth, slew rate, bias current, and device-specific limits are omitted.")
            mna_comps.append({
                "id": str(c["id"]), "type": "opamp_model", "in_pos": in_pos,
                "in_neg": in_neg, "out": output, "vcc_node": vcc,
                "vee_node": vee, "properties": props, "n1": in_pos,
                "n2": in_neg, "value": 0.0,
            })
        elif did in ("comparator", "comparator_analog", "lm393", "lm339"):
            in_pos = optional_pin_net(c, ("POS_INPUT", "IN+", "NONINVERTING", "PLUS", "3"))
            in_neg = optional_pin_net(c, ("NEG_INPUT", "IN-", "INVERTING", "MINUS", "2"))
            output = optional_pin_net(c, ("OUTPUT", "OUT", "Y", "1"))
            vcc = optional_pin_net(c, ("VCC", "V+", "VCC1", "8"))
            vee = optional_pin_net(c, ("VEE", "V-", "GND", "4"))
            if not in_pos or not in_neg or not output:
                warnings.append(f"Skipped '{did}' ({cid}): comparator model requires two inputs and an output.")
                continue
            comparator_props = {**props, "openCollector": props.get("openCollector", did in ("lm393", "lm339"))}
            warnings.append(f"Approximate comparator model for '{cid}': threshold/hysteresis and output loading are modeled; propagation delay and input common-mode limits are omitted.")
            mna_comps.append({
                "id": str(c["id"]), "type": "comparator_model",
                "in_pos": in_pos, "in_neg": in_neg, "out": output,
                "vcc_node": vcc, "vee_node": vee, "properties": comparator_props,
                "n1": in_pos, "n2": in_neg, "value": 0.0,
            })
        elif did in ("lm7805", "lm317"):
            input_node = optional_pin_net(c, ("IN", "INPUT", "VIN", "1"))
            ground_node = optional_pin_net(c, ("GND", "GROUND", "COM", "ADJ_GND", "2"))
            output_node = optional_pin_net(c, ("OUT", "OUTPUT", "VOUT", "3"))
            if not input_node or not ground_node or not output_node:
                warnings.append(f"Skipped '{did}' ({cid}): regulator model requires IN, GND/ADJ, and OUT terminals.")
                continue
            model_type = "lm317_model" if did == "lm317" else "lm7805_model"
            mna_comps.append({
                "id": str(c["id"]),
                "type": model_type,
                "in_node": input_node,
                "gnd_node": ground_node,
                "out": output_node,
                "n1": input_node,
                "n2": output_node,
                "properties": props,
                "value": 0.0,
            })
        elif did in ("and", "nand", "or", "nor", "xor", "xnor", "not", "buffer", "tri_state_buffer"):
            output = optional_pin_net(c, ("Y", "OUT", "OUTPUT", "Q"))
            excluded = {"VCC", "VDD", "VSS", "GND", "GROUND", "VEE", "OE", "EN", "ENABLE", "Y", "OUT", "OUTPUT", "Q"}
            inputs = []
            for pin in c.get("pins") or []:
                pin_name = str(pin.get("name") or pin.get("id") or "").strip()
                if pin_name.upper() and pin_name.upper() not in excluded:
                    inputs.append(get_net(c["id"], pin_name))
            if not output or not inputs:
                warnings.append(f"Skipped '{did}' ({cid}): logic gate needs at least one input and one output pin.")
                continue
            gate_props = {**props, "triState": did == "tri_state_buffer"}
            vcc = optional_pin_net(c, ("VCC", "VDD", "14", "16"))
            gnd = optional_pin_net(c, ("GND", "VSS", "VEE", "7", "8"))
            enable = optional_pin_net(c, ("OE", "EN", "ENABLE"))
            warnings.append(f"Approximate {did.upper()} model for '{cid}': static logic thresholds and finite output resistance are modeled; propagation delay, contention, and detailed CMOS current are omitted.")
            mna_comps.append({
                "id": str(c["id"]), "type": "logic_gate_model",
                "gate": did.upper(), "inputs": inputs, "out": output,
                "vcc_node": vcc, "gnd_node": gnd, "enable_node": enable,
                "enableActiveLow": bool(props.get("enableActiveLow", False)),
                "properties": gate_props, "n1": inputs[0],
                "n2": inputs[1] if len(inputs) > 1 else "0", "value": 0.0,
            })
        elif did.startswith(("sn74hc", "74hc", "cd4")):
            warnings.append(f"Skipped '{did}' ({cid}): this sequential or mixed-signal IC does not have a validated transient model. An internal subcircuit is required.")
        elif did in ("jfet_n", "jfet_p", "igbt"):
            warnings.append(f"Skipped '{did}' ({cid}): this device family does not have a validated backend transient model.")
        elif did in ("function_generator", "digital_clock", "logic_toggle"):
            out_pin = resolve_pin_name(c, ("OUT", "OUTPUT", "POS", "POSITIVE", "1", "+"), "OUT")
            gnd_pin = resolve_pin_name(c, ("GND", "GROUND", "COM", "NEG", "NEGATIVE", "2", "-"), "GND")
            mna_comps.append({
                "id": cid,
                "type": did,
                "n1": get_net(c["id"], out_pin),
                "n2": get_net(c["id"], gnd_pin),
                "properties": props,
            })
        elif did == "vcc":
            pin_name = (c.get("pins") or [{}])[0].get("name") or (c.get("pins") or [{}])[0].get("id") or "VCC"
            mna_comps.append({
                "id": cid,
                "type": "V",
                "n1": get_net(c["id"], pin_name),
                "n2": "0",
                "value": parse_eng(props.get("voltage"), 5.0),
            })
        elif did in ("ground", "gnd", "wire_junction", "cro_probe", "logic_analyzer_probe", "logic_probe", "multimeter_dmm"):
            continue
        else:
            warnings.append(f"Skipped '{did}' ({cid}) in linear MNA pass.")

    if ammeter_source:
        mna_comps.append(ammeter_source)
    mna_comps.extend(wire_resistors)
    return mna_comps, warnings


def parse_canonical_netlist(netlist, include_real_world=False):
    """Consume a frontend-resolved canonical SI netlist directly (no coordinate/junction guessing)."""
    components = netlist.get("components", [])
    wires = netlist.get("wires", [])
    mna_comps, warnings = [], []

    for c in components:
        ctype = str(c.get("type", "")).upper()
        cid = c.get("name") or c.get("id")
        raw_id = c.get("id") or cid
        n1 = str(c.get("n1", "0")).strip()
        n2 = str(c.get("n2", "0")).strip()
        val = float(c.get("value", 0.0))
        rw = c.get("realWorld") or {}
        phase_deg = float(c.get("phase_deg", 0.0))

        if ctype == "R":
            mna_comps.append({
                "id": cid, "type": "R", "n1": n1, "n2": n2,
                "value": max(1e-3, val), "properties": _props(c),
            })
        elif ctype == "C":
            cap = max(1e-15, val)
            esr = max(0.0, float(rw.get("esr", 0.2))) if include_real_world else 0.0
            leak = max(0.0, float(rw.get("leakage_resistance", 10e6))) if include_real_world else 0.0
            c1, c2 = n1, n2
            if include_real_world and esr > 0:
                mid = f"{raw_id}_ESR_MID"
                mna_comps.append({"id": f"{cid}_ESR", "type": "R", "n1": n1, "n2": mid, "value": esr})
                c1 = mid
            mna_comps.append({"id": cid, "type": "C", "n1": c1, "n2": c2, "value": cap})
            if include_real_world and leak > 0:
                mna_comps.append({"id": f"{cid}_LEAKAGE", "type": "R", "n1": c1, "n2": c2, "value": max(1e6, leak)})
        elif ctype == "L":
            ind = max(1e-12, val)
            dcr = max(0.0, float(rw.get("dcr", 0.0))) if include_real_world else 0.0
            cpar = max(0.0, float(rw.get("parasitic_capacitance", 10e-12))) if include_real_world else 0.0
            if include_real_world and dcr > 0:
                mid = f"{raw_id}_DCR_MID"
                mna_comps.append({"id": f"{cid}_DCR", "type": "R", "n1": n1, "n2": mid, "value": dcr})
                mna_comps.append({"id": cid, "type": "L", "n1": mid, "n2": n2, "value": ind})
            else:
                mna_comps.append({"id": cid, "type": "L", "n1": n1, "n2": n2, "value": ind})
            if include_real_world and cpar > 0:
                mna_comps.append({"id": f"{cid}_CPAR", "type": "C", "n1": n1, "n2": n2, "value": cpar})
        elif ctype == "V":
            r_int = max(0.0, float(rw.get("r_int", 0.0))) if include_real_world else 0.0
            if include_real_world and r_int > 0:
                mid = f"{raw_id}_RINT_MID"
                mna_comps.append({
                    "id": cid,
                    "type": "V",
                    "n1": mid,
                    "n2": n2,
                    "value": val,
                    "phase_deg": phase_deg,
                    "real_world_ripple": True,
                })
                mna_comps.append({"id": f"{cid}_RINT", "type": "R", "n1": n1, "n2": mid, "value": r_int})
            else:
                mna_comps.append({
                    "id": cid,
                    "type": "V",
                    "n1": n1,
                    "n2": n2,
                    "value": val,
                    "phase_deg": phase_deg,
                    **({"real_world_ripple": True} if include_real_world else {}),
                })
        elif ctype == "I":
            mna_comps.append({"id": cid, "type": "I", "n1": n1, "n2": n2, "value": val, "phase_deg": phase_deg})
        elif ctype in {
            "FUNCTION_GENERATOR", "DIGITAL_CLOCK", "LOGIC_TOGGLE",
            "DIODE_MODEL", "LED_MODEL", "ZENER_MODEL",
            "BJT_NPN_MODEL", "BJT_PNP_MODEL", "MOSFET_N_MODEL", "MOSFET_P_MODEL",
            "OPAMP_MODEL", "COMPARATOR_MODEL", "LOGIC_GATE_MODEL", "RELAY_MODEL",
            "D_FLIPFLOP_MODEL", "NE555_MODEL", "LM7805_MODEL", "LM317_MODEL",
            "TRANSFORMER_MODEL",
        }:
            mna_comps.append({
                **c,
                "id": cid,
                "type": ctype.lower(),
                "n1": n1,
                "n2": n2,
                "value": val,
            })
        else:
            warnings.append(f"Skipped unsupported canonical element '{ctype}' ({cid}).")

    if include_real_world:
        for w in wires:
            r_wire = max(0.0, float(w.get("resistance_ohm", 0.0)))
            n1 = str(w.get("n1", "0")).strip()
            n2 = str(w.get("n2", "0")).strip()
            if r_wire > 0 and n1 != n2:
                mna_comps.append({
                    "id": f"W_{w['id']}",
                    "type": "R",
                    "n1": n1,
                    "n2": n2,
                    "value": max(0.005, r_wire),
                    "material": str(w.get("material", "copper")),
                })

    return mna_comps, warnings


def expand_primitives(components, blown_fuses=None):
    """
    Expand rich single-component primitives (potentiometer, fuse, switches,
    relay, transformer, diodes, BJTs, MOSFETs, opamp, digital_clock,
    logic_toggle, function_generator) into MNA-ready elements.
    Returns (mna_components, waveform_sources, fuse_ratings, power_ratings, diode_specs).
    """
    blown = blown_fuses or set()
    mna_comps = []
    waveform_sources = {}
    fuse_ratings = {}
    power_ratings = {}
    diode_specs = {}

    for c in (components or []):
        cid = str(c.get("id", "")).strip()
        raw_type = str(c.get("type") or c.get("definitionId") or "").strip().lower()
        n1 = _norm_node(c.get("n1", "0"))
        n2 = _norm_node(c.get("n2", "0"))
        val = _float_val(c, "value", "resistance", "capacitance", "inductance", "voltage", "current", default=0.0)
        p_rating = _float_val(c, "powerRatingW", "power_rating_w", "maxPowerW", default=0.25)

        if raw_type in ("lm7805", "lm7805_model", "lm317", "lm317_model"):
            model_type = "lm317_model" if raw_type.startswith("lm317") else "lm7805_model"
            input_node = _norm_node(c.get("in_node", c.get("vin", n1)))
            ground_node = _norm_node(c.get("gnd_node", c.get("ground", "0")))
            output_node = _norm_node(c.get("out", c.get("vout", n2)))
            mna_comps.append({
                "id": cid,
                "type": model_type,
                "in_node": input_node,
                "gnd_node": ground_node,
                "out": output_node,
                "n1": input_node,
                "n2": output_node,
                "properties": _props(c),
                "value": 0.0,
            })
        elif raw_type in ("r", "resistor"):
            r = max(1e-6, val if val > 0 else 1000.0)
            fault = _fault(c)
            if fault == "drifted":
                r *= 1.25
            r = fault_resistance(fault, r)
            mna_comps.append({
                "id": cid, "type": "R", "n1": n1, "n2": n2, "value": r,
                "properties": _props(c), "material": c.get("material"),
                "tolerancePct": c.get("tolerancePct", c.get("tolerancePercent")),
                "tempco_ppm": c.get("tempco_ppm"),
            })
            power_ratings[cid] = p_rating
        elif raw_type == "potentiometer":
            total_r = max(1.0, _float_val(c, "resistance", "value", default=10000.0))
            wiper = min(1.0, max(0.0, _float_val(c, "wiper", "wiperPosition", "wiper_position", "position", default=0.5)))
            nw = _norm_node(c.get("nw") or c.get("wiperNode") or f"{cid}_W")
            r1 = max(1e-3, total_r * wiper)
            r2 = max(1e-3, total_r * (1.0 - wiper))
            mna_comps.append({"id": f"{cid}_R1", "type": "R", "n1": n1, "n2": nw, "value": r1})
            mna_comps.append({"id": f"{cid}_R2", "type": "R", "n1": nw, "n2": n2, "value": r2})
            power_ratings[f"{cid}_R1"] = p_rating
            power_ratings[f"{cid}_R2"] = p_rating
        elif raw_type in ("c", "capacitor"):
            cap = max(1e-15, val if val > 0 else 100e-9)
            fault = _fault(c)
            if fault in ("open", "short"):
                mna_comps.append({"id": cid, "type": "R", "n1": n1, "n2": n2, "value": fault_resistance(fault, 1.0)})
            else:
                cap *= 1.25 if fault == "drifted" else 1.0
                if fault == "leaky":
                    mna_comps.extend([
                        {"id": f"{cid}__LEAK", "type": "R", "n1": n1, "n2": n2, "value": 10000.0},
                        {"id": f"{cid}__ESR", "type": "R", "n1": n1, "n2": f"{cid}__ESR_MID", "value": max(0.02, _float_val(c, "esr", default=0.2) * 10.0)},
                        {"id": cid, "type": "C", "n1": f"{cid}__ESR_MID", "n2": n2, "value": cap},
                    ])
                else:
                    mna_comps.append({"id": cid, "type": "C", "n1": n1, "n2": n2, "value": cap})
                    if fault != "leaky":
                        leak_r = max(1e6, _float_val(c, "leakageResistance", default=100e6))
                        mna_comps.append({"id": f"{cid}__LEAKAGE", "type": "R", "n1": n1, "n2": n2, "value": leak_r})
        elif raw_type in ("l", "inductor"):
            ind = max(1e-12, val if val > 0 else 1e-3)
            fault = _fault(c)
            if fault in ("open", "short"):
                mna_comps.append({"id": cid, "type": "R", "n1": n1, "n2": n2, "value": fault_resistance(fault, 1.0)})
            else:
                ind *= 1.25 if fault == "drifted" else 1.0
                mna_comps.append({"id": cid, "type": "L", "n1": n1, "n2": n2, "value": ind})
                cpar = max(0.0, _float_val(c, "parasiticCapacitance", "parallelCapacitance", default=0.0))
                if cpar > 0:
                    mna_comps.append({"id": f"{cid}__CPAR", "type": "C", "n1": n1, "n2": n2, "value": cpar})
        elif raw_type == "transformer_model":
            mna_comps.append(dict(c))
        elif raw_type in ("transformer", "transformer_2winding"):
            primary = c.get("primary_nodes") or c.get("primaryNodes") or _props(c).get("primaryNodes") or []
            secondary = c.get("secondary_nodes") or c.get("secondaryNodes") or _props(c).get("secondaryNodes") or []
            if not isinstance(primary, (list, tuple)):
                primary = []
            if not isinstance(secondary, (list, tuple)):
                secondary = []
            primary1 = c.get("primary1", c.get("p1", primary[0] if len(primary) > 0 else n1))
            primary2 = c.get("primary2", c.get("p2", primary[1] if len(primary) > 1 else "0"))
            secondary1 = c.get("secondary1", c.get("s1", secondary[0] if len(secondary) > 0 else n2))
            secondary2 = c.get("secondary2", c.get("s2", secondary[1] if len(secondary) > 1 else "0"))
            mna_comps.append({
                "id": cid,
                "type": "transformer_model",
                "branches": [
                    {"id": f"{cid}__PRI", "n1": _norm_node(primary1), "n2": _norm_node(primary2), "type": "L"},
                    {"id": f"{cid}__SEC", "n1": _norm_node(secondary1), "n2": _norm_node(secondary2), "type": "L"},
                ],
                "properties": _props(c),
                "value": 0.0,
            })
        elif raw_type == "fuse":
            rating = max(1e-6, _float_val(c, "rating", "maxCurrent", "ratingA", "value", default=1.0))
            fuse_ratings[cid] = rating
            fault = _fault(c)
            r_fuse = 1e12 if cid in blown or fault in ("open", "blown", "dead") else 0.01 if fault == "short" else 0.05
            mna_comps.append({"id": cid, "type": "R", "n1": n1, "n2": n2, "value": r_fuse})
        elif raw_type in ("switch", "switch_spst", "spst_switch", "push_button"):
            closed = _bool_val(c, "closed", "state", default=False)
            mna_comps.append({
                "id": cid, "type": "R", "n1": n1, "n2": n2,
                "value": 0.01 if closed else 1e12,
                "real_world_switch": True,
                "switch_closed": closed,
                "switch_bounce_duration_s": _float_val(c, "bounceDurationSec", "bounce_duration_s", default=0.005),
                "properties": _props(c),
            })
        elif raw_type == "spdt_switch":
            props = c.get("properties") if isinstance(c.get("properties"), dict) else {}
            com = _norm_node(c.get("com", n1))
            no_n = _norm_node(c.get("no", n2))
            nc_n = _norm_node(c.get("nc", f"{cid}_NC"))
            pos = str(c.get("position", props.get("position", c.get("state", "nc")))).lower()
            is_no = pos in ("no", "1", "true", "on", "active")
            mna_comps.append({"id": f"{cid}_NO", "type": "R", "n1": com, "n2": no_n, "value": 0.01 if is_no else 1e12})
            mna_comps.append({"id": f"{cid}_NC", "type": "R", "n1": com, "n2": nc_n, "value": 1e12 if is_no else 0.01})
        elif raw_type in ("relay", "relay_spdt", "spdt_relay", "spst_relay"):
            mna_comps.append({
                "id": cid,
                "type": "relay_model",
                "n1": _norm_node(c.get("coil1", c.get("coil_pos", n1))),
                "n2": _norm_node(c.get("coil2", c.get("coil_neg", n2))),
                "com": c.get("com"),
                "no": c.get("no"),
                "nc": c.get("nc"),
                "properties": _props(c),
                "value": 0.0,
            })
        elif raw_type in ("diode", "led", "zener_diode"):
            vf_default = 2.0 if raw_type == "led" else 0.7
            vf = _float_val(c, "vf", "forwardVoltage", "v_f", default=vf_default)
            vz = _float_val(c, "vz", "zenerVoltage", "v_z", default=5.1)
            diode_specs[cid] = {"type": raw_type, "n1": n1, "n2": n2, "vf": vf, "vz": vz, "fault": _fault(c)}
            model_type = "led_model" if raw_type == "led" else "zener_model" if raw_type == "zener_diode" else "diode_model"
            mna_comps.append({
                "id": cid, "type": model_type, "n1": n1, "n2": n2,
                "vf": vf, "vz": vz, "properties": _props(c), "value": 0.0,
            })
            power_ratings[cid] = p_rating if p_rating > 0 else 0.5
        elif raw_type in ("diode_model", "led_model", "zener_model"):
            diode_type = "led" if raw_type == "led_model" else "zener_diode" if raw_type == "zener_model" else "diode"
            diode_specs[cid] = {
                "type": diode_type,
                "n1": n1,
                "n2": n2,
                "vf": _float_val(c, "vf", "forwardVoltage", "v_f", default=2.0 if diode_type == "led" else 0.7),
                "vz": _float_val(c, "vz", "zenerVoltage", "v_z", default=5.1),
                "fault": _fault(c),
            }
            mna_comps.append(dict(c))
            power_ratings[cid] = p_rating if p_rating > 0 else 0.5
        elif raw_type in ("bjt_npn", "bjt_pnp"):
            nb = _norm_node(c.get("base", c.get("b", n1)))
            nc = _norm_node(c.get("collector", c.get("c", n2)))
            ne = _norm_node(c.get("emitter", c.get("e", "0")))
            mna_comps.append({
                "id": cid,
                "type": f"{raw_type}_model",
                "base": nb,
                "collector": nc,
                "emitter": ne,
                "n1": nb,
                "n2": nc,
                "properties": _props(c),
                "value": 0.0,
            })
        elif raw_type in ("mosfet_n", "mosfet_p"):
            ng = _norm_node(c.get("gate", c.get("g", n1)))
            nd = _norm_node(c.get("drain", c.get("d", n2)))
            ns = _norm_node(c.get("source", c.get("s", "0")))
            mna_comps.append({
                "id": cid,
                "type": f"{raw_type}_model",
                "gate": ng,
                "drain": nd,
                "source": ns,
                "n1": ng,
                "n2": nd,
                "properties": _props(c),
                "value": 0.0,
            })
        elif raw_type in ("op_amp", "opamp", "opamp_analog", "lm741", "lm741_opamp", "lm358", "lm358_opamp", "comparator", "comparator_analog", "lm393", "lm339"):
            is_comparator = raw_type in ("comparator", "comparator_analog", "lm393", "lm339")
            model_type = "comparator_model" if is_comparator else "opamp_model"
            mna_comps.append({
                "id": cid,
                "type": model_type,
                "in_pos": _norm_node(c.get("in_pos", c.get("vp", n1))),
                "in_neg": _norm_node(c.get("in_neg", c.get("vn", n2))),
                "out": _norm_node(c.get("out", f"{cid}_OUT")),
                "vcc_node": _norm_node(c.get("vcc_node")) if c.get("vcc_node") else None,
                "vee_node": _norm_node(c.get("vee_node")) if c.get("vee_node") else None,
                "properties": _props(c),
                "n1": n1,
                "n2": n2,
                "value": 0.0,
            })
        elif raw_type in ("and", "nand", "or", "nor", "xor", "xnor", "not", "buffer", "tri_state_buffer", "logic_gate"):
            gate = str(c.get("gate", _props(c).get("gate", raw_type.removesuffix("_gate")))).upper()
            inputs = c.get("inputs") or []
            if not inputs:
                inputs = [_norm_node(c.get("a", n1)), _norm_node(c.get("b", n2))]
            mna_comps.append({
                "id": cid,
                "type": "logic_gate_model",
                "gate": gate,
                "inputs": [_norm_node(value) for value in inputs],
                "out": _norm_node(c.get("out", c.get("y", f"{cid}_OUT"))),
                "vcc_node": _norm_node(c.get("vcc_node")) if c.get("vcc_node") else None,
                "gnd_node": _norm_node(c.get("gnd_node")) if c.get("gnd_node") else None,
                "enable_node": c.get("enable_node"),
                "enableActiveLow": bool(c.get("enableActiveLow", False)),
                "properties": _props(c),
                "n1": n1,
                "n2": n2,
                "value": 0.0,
            })
        elif raw_type == "digital_clock":
            props = c.get("properties") if isinstance(c.get("properties"), dict) else {}
            spec = {
                "kind": "digital_clock",
                "freq_hz": _float_val(c, "freq_hz", "frequency", default=1000.0),
                "duty_cycle": _float_val(c, "duty_cycle", "dutyCycle", default=0.5),
                "v_high": _float_val(c, "v_high", "vHigh", default=5.0),
                "v_low": _float_val(c, "v_low", "vLow", default=0.0),
                "phase_deg": _float_val(c, "phase_deg", "phaseDeg", default=0.0),
            }
            waveform_sources[cid] = spec
            v0 = eval_waveform(spec, 0.0)
            mna_comps.append({"id": cid, "type": "V", "n1": n1, "n2": n2, "value": v0})
        elif raw_type == "logic_toggle":
            props = c.get("properties") if isinstance(c.get("properties"), dict) else {}
            spec = {
                "kind": "logic_toggle",
                "state": int(c.get("state", props.get("logicState", props.get("state", 0)))),
                "v_high": _float_val(c, "v_high", "vHigh", default=5.0),
                "v_low": _float_val(c, "v_low", "vLow", default=0.0),
            }
            waveform_sources[cid] = spec
            v0 = eval_waveform(spec, 0.0)
            mna_comps.append({
                "id": cid,
                "type": "V",
                "n1": n1,
                "n2": "0",
                "value": v0,
            })
        elif raw_type == "function_generator":
            props = c.get("properties") if isinstance(c.get("properties"), dict) else {}
            spec = {
                "kind": "function_generator",
                "waveform": str(c.get("waveform", props.get("waveform", "sine"))).lower(),
                "amplitude": _float_val(c, "amplitude", "amp", "value", default=5.0),
                "freq_hz": _float_val(c, "freq_hz", "frequency", default=1000.0),
                "dc_offset": _float_val(c, "dc_offset", "dcOffset", "offset", default=0.0),
                "phase_deg": _float_val(c, "phase_deg", "phaseDeg", default=0.0),
                "duty_cycle": _float_val(c, "duty_cycle", "dutyCycle", default=0.5),
            }
            waveform_sources[cid] = spec
            v0 = eval_waveform(spec, 0.0)
            mna_comps.append({"id": cid, "type": "V", "n1": n1, "n2": n2, "value": v0})
        elif raw_type in ("v", "dc_voltage", "ac_voltage", "battery"):
            v = _float_val(c, "voltage", "value", "amplitude", default=5.0)
            mna_comps.append({
                "id": cid,
                "type": "V",
                "n1": n1,
                "n2": n2,
                "value": v,
                "phase_deg": _float_val(c, "phase_deg", "phaseDeg", default=0.0),
                **({"real_world_ripple": True} if c.get("real_world_ripple") else {}),
            })
        elif raw_type in ("i", "dc_current", "ac_current"):
            cur = _float_val(c, "current", "value", "amplitude", default=0.01)
            mna_comps.append({"id": cid, "type": "I", "n1": n1, "n2": n2, "value": cur, "phase_deg": _float_val(c, "phase_deg", "phaseDeg", default=0.0)})
        elif raw_type in ("gnd", "ground", "wire_junction", "port"):
            continue
        else:
            # Pass through already-normalized MNA item
            if "n1" in c and "n2" in c and "type" in c:
                mna_comps.append(dict(c))

    return mna_comps, waveform_sources, fuse_ratings, power_ratings, diode_specs

import math

from common import _fault, _node_voltage, _norm_node, fmt_si
from devices.base import prop_float, terminal_nodes
from engine.nonlinear import solve_mna

_component_nodes = terminal_nodes

def compute_dmm(mna_comps, mna_out, dmm_cfg, diode_specs, freq_hz=0.0, transient=None):
    """Virtual Digital Multimeter calculation (v_dc, v_ac, i_dc, i_ac, resistance, diode, continuity)."""
    mode = str(dmm_cfg.get("mode", "v_dc")).lower()
    pos = _norm_node(dmm_cfg.get("posNodeId", "0"))
    neg = _norm_node(dmm_cfg.get("negNodeId", "0"))
    nv = mna_out.get("nodeVoltages", {}) if mna_out.get("valid") else {}
    br = mna_out.get("branches", {}) if mna_out.get("valid") else {}

    def node_v(nid):
        raw = nv.get(nid, 0.0)
        return float(raw["mag"]) if isinstance(raw, dict) else float(raw)

    if mode in ("v_dc", "v_ac"):
        pos_id = str(dmm_cfg.get("transientPosProbe", ""))
        neg_id = str(dmm_cfg.get("transientNegProbe", ""))
        channels = (transient or {}).get("channels", {})
        pos_samples = channels.get(pos_id, {}).get("voltages", [])
        neg_samples = channels.get(neg_id, {}).get("voltages", [])
        samples = [
            float(pos_samples[i]) - float(neg_samples[i])
            for i in range(min(len(pos_samples), len(neg_samples)))
        ]
        if samples:
            mean = sum(samples) / len(samples)
            val = mean if mode == "v_dc" else math.sqrt(sum((sample - mean) ** 2 for sample in samples) / len(samples))
        else:
            val = node_v(pos) - node_v(neg)
        return {
            "value": round(val, 6),
            "unit": "Vrms" if mode == "v_ac" else "V",
            "display": f"{abs(val):.6g} V~" if mode == "v_ac" else fmt_si(val, "V"),
            "continuityBeep": False,
            "overload": abs(val) > 1000.0,
        }

    if mode in ("i_dc", "i_ac"):
        bid = str(dmm_cfg.get("branchId", "")).strip()
        if not bid:
            return {
                "value": None,
                "unit": "A",
                "display": "SERIES REQUIRED",
                "continuityBeep": False,
                "overload": False,
            }
        if not mna_out.get("valid"):
            return {
                "value": None,
                "unit": "A",
                "display": "SOLVER ERROR",
                "continuityBeep": False,
                "overload": False,
            }
        if bid not in br:
            return {
                "value": None,
                "unit": "A",
                "display": "WIRE NOT FOUND",
                "continuityBeep": False,
                "overload": False,
            }
        channels = (transient or {}).get("channels", {})
        current_samples = channels.get("__dmm_i", {}).get("currents", [])
        if current_samples:
            mean = sum(float(sample) for sample in current_samples) / len(current_samples)
            if mode == "i_ac":
                val = math.sqrt(sum((float(sample) - mean) ** 2 for sample in current_samples) / len(current_samples))
            else:
                val = mean
            return {
                "value": round(val, 6),
                "unit": "A",
                "display": fmt_si(val, "A"),
                "continuityBeep": False,
                "overload": abs(val) > 10.0,
            }
        val = 0.0
        if bid and bid in br:
            raw = br[bid].get("i", br[bid].get("current_n1_to_n2", 0.0))
            val = float(raw["mag"]) if isinstance(raw, dict) else float(raw)
        return {
            "value": round(val, 6),
            "unit": "A",
            "display": fmt_si(val, "A"),
            "continuityBeep": False,
            "overload": abs(val) > 10.0,
        }

    if mode == "diode":
        for spec in (diode_specs or {}).values():
            pair_matches = {pos, neg} == {str(spec.get("n1")), str(spec.get("n2"))}
            if not pair_matches:
                continue
            fault = str(spec.get("fault", "none")).lower()
            if fault in ("open", "dead", "broken"):
                return {"value": None, "unit": "V", "display": "OL", "continuityBeep": False, "overload": True}
            if fault == "short":
                return {"value": 0.0, "unit": "V", "display": "0.000 V", "continuityBeep": False, "overload": False}
        for component in mna_comps:
            kind = str(component.get("type", "")).upper()
            if kind not in ("BJT_NPN_MODEL", "BJT_PNP_MODEL"):
                continue
            fault = _fault(component)
            base, collector, emitter = (str(component.get(key, "")) for key in ("base", "collector", "emitter"))
            is_pnp = kind == "BJT_PNP_MODEL"
            forward_pairs = ((emitter, base), (collector, base)) if is_pnp else ((base, emitter), (base, collector))
            ce_pair = {collector, emitter}
            pair = {pos, neg}
            shorted_pair = (
                {base, emitter} if fault == "be_short"
                else {base, collector} if fault == "bc_short"
                else ce_pair if fault == "ce_short"
                else pair if fault == "short"
                else set()
            )
            if pair and pair == shorted_pair:
                return {"value": 0.0, "unit": "V", "display": "0.000 V", "continuityBeep": False, "overload": False}
            if fault in ("open", "dead", "broken") or (fault == "be_open" and pair == {base, emitter}):
                return {"value": None, "unit": "V", "display": "OL", "continuityBeep": False, "overload": True}
            if (pos, neg) in forward_pairs and fault != "be_open":
                vf = prop_float(component, ("vbe", "vbeOn", "forwardVoltage"), 0.65)
                return {"value": round(vf, 4), "unit": "V", "display": f"{vf:.3f} V", "continuityBeep": False, "overload": False}
            if pair in ({base, emitter}, {base, collector}, ce_pair):
                return {"value": None, "unit": "V", "display": "OL", "continuityBeep": False, "overload": True}
        deact = []
        for c in mna_comps:
            t = c["type"].upper()
            if t == "V":
                deact.append({**c, "value": 0.0})
            elif t == "I":
                continue
            else:
                deact.append(c)
        test_current = max(1e-6, float(dmm_cfg.get("diodeTestCurrentA", 0.001)))
        deact.append({"id": "__DMM_DIODE_TEST", "type": "I", "n1": neg, "n2": pos, "value": test_current})
        test_result = solve_mna(deact, freq_hz=0.0)
        if not test_result.get("valid"):
            return {"value": None, "unit": "V", "display": "OL", "continuityBeep": False, "overload": True}
        test_nodes = test_result.get("nodeVoltages", {})
        value = _node_voltage(test_nodes, pos) - _node_voltage(test_nodes, neg)
        if value < 0.0 or value > float(dmm_cfg.get("diodeOverloadVoltageV", 5.0)):
            return {"value": None, "unit": "V", "display": "OL", "continuityBeep": False, "overload": True}
        return {
            "value": round(value, 4),
            "unit": "V",
            "display": f"{value:.3f} V",
            "continuityBeep": False,
            "overload": False,
        }

    # resistance / continuity: deactivate independent sources (short V, open I), inject 1A test source
    deact = []
    for c in mna_comps:
        t = c["type"].upper()
        if t == "V":
            deact.append({**c, "value": 0.0})
        elif t == "I":
            continue
        elif t in ("BJT_NPN_MODEL", "BJT_PNP_MODEL", "MOSFET_N_MODEL", "MOSFET_P_MODEL", "LOGIC_GATE_MODEL", "OPAMP_MODEL", "COMPARATOR_MODEL", "D_FLIPFLOP_MODEL", "NE555_MODEL"):
            fault = _fault(c)
            terminals = {str(c.get(key)) for key in ("base", "collector", "emitter", "gate", "drain", "source", "out", "q", "qbar") if c.get(key) is not None}
            if pos in terminals and neg in terminals:
                pair = {pos, neg}
                specific_short = (
                    fault == "be_short" and pair == {str(c.get("base")), str(c.get("emitter"))}
                    or fault == "bc_short" and pair == {str(c.get("base")), str(c.get("collector"))}
                    or fault == "ce_short" and pair == {str(c.get("collector")), str(c.get("emitter"))}
                    or fault == "ds_short" and pair == {str(c.get("drain")), str(c.get("source"))}
                    or fault == "gate_short" and pair == {str(c.get("gate")), str(c.get("source"))}
                )
                if fault == "short" or specific_short:
                    deact.append({"id": f"{c.get('id', 'DUT')}__DMM_FAULT", "type": "R", "n1": pos, "n2": neg, "value": 0.05})
                elif fault in ("open", "dead", "broken", "missing_power") or (
                    fault == "be_open" and pair == {str(c.get("base")), str(c.get("emitter"))}
                ):
                    deact.append({"id": f"{c.get('id', 'DUT')}__DMM_FAULT", "type": "R", "n1": pos, "n2": neg, "value": 1e12})
                else:
                    deact.append({"id": f"{c.get('id', 'DUT')}__DMM_OFF", "type": "R", "n1": pos, "n2": neg, "value": 1e12})
        else:
            deact.append(c)
    deact.append({"id": "__DMM_ITEST", "type": "I", "n1": neg, "n2": pos, "value": 1.0})
    r_res = solve_mna(deact, freq_hz=0.0)
    if not r_res.get("valid"):
        return {"value": 1e12, "unit": "Ω", "display": "OL", "continuityBeep": False, "overload": True}
    r_nv = r_res.get("nodeVoltages", {})
    r_val = abs(float(r_nv.get(pos, 0.0)) - float(r_nv.get(neg, 0.0)))
    overload = r_val >= 1e8
    beep = (mode == "continuity") and (r_val < 50.0)
    return {
        "value": round(r_val, 4),
        "unit": "Ω",
        "display": "OL" if overload else fmt_si(r_val, "Ω"),
        "continuityBeep": bool(beep),
        "overload": bool(overload),
    }


def compute_diagnostics(mna_comps, mna_out, fuse_ratings=None, power_ratings=None, diode_specs=None, raw_comps=None):
    """Return structured fault diagnostics: missing_ground, floating_node, short_circuit, overcurrent, power_exceeded."""
    fuse_ratings = fuse_ratings or {}
    power_ratings = power_ratings or {}
    diode_specs = diode_specs or {}
    diags = []

    nodes = set()
    degree = {}
    for c in mna_comps:
        component_nodes = _component_nodes(c)
        nodes.update(component_nodes)
        for node in component_nodes:
            degree[node] = degree.get(node, 0) + 1

    # Warn if an LM741 / opamp instance leaves V+ (Pin 7) or V- (Pin 4) floating.
    for rc in (raw_comps or []):
        rt = str(rc.get("type") or rc.get("definitionId") or "").lower()
        ic_ref = str(rc.get("icId") or rc.get("refSlug") or "").lower()
        if rt in ("opamp", "lm741", "lm741_opamp") or ic_ref in ("opamp", "lm741", "lm741_opamp"):
            pb = rc.get("portBindings") if isinstance(rc.get("portBindings"), dict) else {}
            vp = _norm_node(rc.get("v_pos", pb.get("V+", ""))) if (rc.get("v_pos") or pb.get("V+")) else ""
            vm = _norm_node(rc.get("v_neg", pb.get("V-", ""))) if (rc.get("v_neg") or pb.get("V-")) else ""
            cid = str(rc.get("id", "U_OPAMP"))
            if not vp or (vp != "0" and degree.get(vp, 0) < 2):
                diags.append({
                    "code": "floating_node",
                    "severity": "warning",
                    "componentId": cid,
                    "nodeId": vp or "V+",
                    "message": f"LM741 '{cid}' supply pin V+ (Pin 7) is floating or unconnected.",
                })
            if not vm or (vm != "0" and degree.get(vm, 0) < 2):
                diags.append({
                    "code": "floating_node",
                    "severity": "warning",
                    "componentId": cid,
                    "nodeId": vm or "V-",
                    "message": f"LM741 '{cid}' supply pin V- (Pin 4) is floating or unconnected.",
                })

    if "0" not in nodes:
        diags.append({
            "code": "missing_ground",
            "severity": "error",
            "message": "Circuit has no reference ground node ('0' or 'GND').",
        })

    for n, deg in sorted(degree.items()):
        if n != "0" and deg < 2:
            diags.append({
                "code": "floating_node",
                "severity": "warning",
                "nodeId": n,
                "message": f"Node '{n}' has only {deg} connection(s) and may be floating.",
            })

    if mna_out.get("valid"):
        branches = mna_out.get("branches", {})
        for bid, br in branches.items():
            raw_i = br.get("i", br.get("current_n1_to_n2", 0.0))
            i_mag = abs(float(raw_i["mag"]) if isinstance(raw_i, dict) else float(raw_i))
            p_w = abs(float(br.get("power_w", 0.0)))
            btype = br.get("type", "")

            if btype == "V" and i_mag > 100.0:
                diags.append({
                    "code": "short_circuit",
                    "severity": "error",
                    "componentId": bid,
                    "message": f"Voltage source '{bid}' is sourcing {fmt_si(i_mag, 'A')} (possible short circuit).",
                })
            if bid in diode_specs and diode_specs[bid].get("type") == "led" and i_mag > 0.025:
                diags.append({
                    "code": "overcurrent",
                    "severity": "error",
                    "componentId": bid,
                    "message": f"LED '{bid}' current {fmt_si(i_mag, 'A')} exceeds 25 mA safe limit (add a series resistor).",
                })
            elif bid in fuse_ratings and i_mag > fuse_ratings[bid]:
                diags.append({
                    "code": "overcurrent",
                    "severity": "error",
                    "componentId": bid,
                    "message": f"Fuse '{bid}' exceeded rating ({fmt_si(i_mag, 'A')} > {fmt_si(fuse_ratings[bid], 'A')}).",
                })
            elif btype in ("R", "L", "C") and i_mag > 1.0:
                diags.append({
                    "code": "overcurrent",
                    "severity": "warning",
                    "componentId": bid,
                    "message": f"Component '{bid}' current is high ({fmt_si(i_mag, 'A')}).",
                })
            p_limit = power_ratings.get(bid, 0.25)
            if btype == "R" and p_w > p_limit:
                diags.append({
                    "code": "power_exceeded",
                    "severity": "warning",
                    "componentId": bid,
                    "message": f"Resistor '{bid}' dissipates {fmt_si(p_w, 'W')}, exceeding {fmt_si(p_limit, 'W')} rating.",
                })

    return diags

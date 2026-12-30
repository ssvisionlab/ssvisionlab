#!/usr/bin/env python3
"""
SSVISIONLAB Universal Circuit Solver CLI (for engineering-kernel / Go exec.Command)
Reads JSON from stdin, writes exact JSON solution to stdout.

Supported input payload:
{
  "project": { ... ProjectSerializer.ts ProjectData JSON (components + wires) ... },
  "analysis": "mna" | "thevenin" | "superposition" | "diff" | "logic",
  "freq_hz": 0.0,                 // 0 for DC, >0 for true complex-matrix AC RLC MNA
  "port": ["N001", "0"],          // optional [port_a, port_b] for Thevenin/Norton/MPT
  "include_real_world": false,    // true stamps ESR, DCR, R_int, AWG22 wire R
  "gates": [...], "inputs": {...} // optional for analysis="logic"
}
"""
import cmath
import json
import math
import re
import sys
import numpy as np

UNIT_MULT = {
    "p": 1e-12, "n": 1e-9, "u": 1e-6, "µ": 1e-6, "m": 1e-3,
    "": 1.0, "k": 1e3, "K": 1e3, "M": 1e6, "G": 1e9,
}

def parse_eng(val, default=0.0):
    if val is None:
        return default
    if isinstance(val, (int, float)):
        return float(val)
    m = re.match(r"^([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s*([pnuµmkKMG]?)", str(val).strip())
    if not m:
        return default
    return float(m.group(1)) * UNIT_MULT.get(m.group(2), 1.0)

def solve_mna(components, freq_hz=0.0):
    def norm(n):
        s = str(n).strip()
        return "0" if s.upper() in ("0", "GND", "GROUND") else s

    comps, nodes_set, v_sources = [], set(), []
    for c in components:
        item = dict(c)
        item["n1"], item["n2"], item["type"] = norm(c["n1"]), norm(c["n2"]), c["type"].upper()
        comps.append(item)
        nodes_set.update([item["n1"], item["n2"]])
        if item["type"] == "V":
            v_sources.append(item)

    if "0" not in nodes_set:
        return {"valid": False, "error": "MISSING_GND: Circuit must include a ground node ('0' or 'GND')."}

    non_gnd = sorted(n for n in nodes_set if n != "0")
    idx = {n: i for i, n in enumerate(non_gnd)}
    N, M = len(non_gnd), len(v_sources)
    is_ac, w = freq_hz > 0.0, 2.0 * math.pi * freq_hz

    A = np.zeros((N + M, N + M), dtype=complex)
    z = np.zeros(N + M, dtype=complex)

    def stamp(n1, n2, y):
        if n1 != "0":
            A[idx[n1], idx[n1]] += y
            if n2 != "0":
                A[idx[n1], idx[n2]] -= y
        if n2 != "0":
            A[idx[n2], idx[n2]] += y
            if n1 != "0":
                A[idx[n2], idx[n1]] -= y

    for c in comps:
        t, n1, n2, val = c["type"], c["n1"], c["n2"], float(c["value"])
        if t == "R":
            if val <= 0:
                return {"valid": False, "error": f"Invalid resistance {val} on {c['id']}."}
            stamp(n1, n2, 1.0 / val)
        elif t == "L":
            stamp(n1, n2, 1.0 / (1j * w * val) if is_ac else 1.0 / 1e-6)
        elif t == "C":
            stamp(n1, n2, 1j * w * val if is_ac else 1e-12)
        elif t == "I":
            iv = cmath.rect(val, math.radians(c.get("phase_deg", 0.0)))
            if n1 != "0":
                z[idx[n1]] -= iv
            if n2 != "0":
                z[idx[n2]] += iv

    for k, vs in enumerate(v_sources):
        r = N + k
        if vs["n1"] != "0":
            A[idx[vs["n1"]], r] += 1.0
            A[r, idx[vs["n1"]]] += 1.0
        if vs["n2"] != "0":
            A[idx[vs["n2"]], r] -= 1.0
            A[r, idx[vs["n2"]]] -= 1.0
        z[r] = cmath.rect(float(vs["value"]), math.radians(vs.get("phase_deg", 0.0)))

    try:
        x = np.linalg.solve(A, z)
    except np.linalg.LinAlgError:
        return {"valid": False, "error": "SINGULAR_MATRIX: Check for floating nodes, voltage loops, or shorts."}

    nv = {"0": 0.0j, **{n: x[i] for n, i in idx.items()}}
    vmap = {vs["id"]: k for k, vs in enumerate(v_sources)}
    branches, kcl = {}, {n: 0.0j for n in non_gnd}

    def fmt(vc):
        if not is_ac:
            return round(float(vc.real), 6)
        return {"mag": round(abs(vc), 6), "deg": round(math.degrees(cmath.phase(vc)), 3)}

    def fmt_str(vc, unit=""):
        if not is_ac:
            val_r = round(float(vc.real), 6)
            return f"{val_r:g} {unit}".strip()
        mag = round(abs(vc), 6)
        deg = round(math.degrees(cmath.phase(vc)), 2)
        return f"{mag:g} ∠ {deg:g}° {unit}".strip()

    for c in comps:
        t, n1, n2, val = c["type"], c["n1"], c["n2"], float(c["value"])
        vd = nv[n1] - nv[n2]
        if t == "R":
            ib = vd / val
        elif t == "L":
            ib = vd / (1j * w * val) if is_ac else vd / 1e-6
        elif t == "C":
            ib = vd * (1j * w * val) if is_ac else vd * 1e-12
        elif t == "I":
            ib = cmath.rect(val, math.radians(c.get("phase_deg", 0.0)))
        else:
            ib = x[N + vmap[c["id"]]]

        if n1 in kcl:
            kcl[n1] += ib
        if n2 in kcl:
            kcl[n2] -= ib
        pr = (vd * ib.conjugate()).real if is_ac else (vd.real * ib.real)
        branches[c["id"]] = {"type": t, "v_drop": fmt(vd), "current_n1_to_n2": fmt(ib), "power_w": round(float(pr), 6)}

    node_voltages_out = {"0": 0.0 if not is_ac else {"mag": 0.0, "deg": 0.0}}
    for n, v in nv.items():
        if n != "0":
            node_voltages_out[n] = fmt(v)

    kcl_max = float(max((abs(v) for v in kcl.values()), default=0.0))

    steps = []
    if is_ac:
        steps.append(f"1. AC Phasor MNA at f = {freq_hz:g} Hz (ω = 2πf = {w:.3f} rad/s); node 0 = 0 V reference.")
        for c in comps:
            t, val = c["type"], float(c["value"])
            if t == "L":
                xl = w * val
                steps.append(f"2. Inductive reactance ({c['id']}): Z_L = jωL = j·{xl:.4g} Ω")
            elif t == "C":
                xc = 1.0 / max(1e-18, w * val)
                steps.append(f"2. Capacitive reactance ({c['id']}): Z_C = 1/(jωC) = -j·{xc:.4g} Ω")
    else:
        steps.append("1. DC Modified Nodal Analysis (MNA) applying KCL & KVL with reference node 0 = 0.0 V (f = 0.0 Hz).")

    nv_summary = ", ".join(f"V({n}) = {fmt_str(nv[n], 'V')}" for n in ["0", *non_gnd])
    steps.append(f"3. Solved node voltages: {nv_summary}")

    for c in comps:
        cid = c["id"]
        t = c["type"]
        br = branches[cid]
        if t == "R":
            steps.append(
                f"4. Ohm's Law ({cid}, {float(c['value']):g} Ω): "
                f"I = V/R = ({fmt_str(nv[c['n1']] - nv[c['n2']], 'V')}) / {float(c['value']):g} Ω = {fmt_str(nv[c['n1']] - nv[c['n2']] if False else (nv[c['n1']] - nv[c['n2']]) / float(c['value']), 'A')}, "
                f"P = {br['power_w']:g} W"
            )
        elif t in ("V", "I"):
            steps.append(
                f"4. Source ({cid}, {t}): V = {fmt_str(nv[c['n1']] - nv[c['n2']], 'V')}, "
                f"I = {br['current_n1_to_n2']} A, P = {br['power_w']:g} W"
            )

    steps.append(f"5. KCL verification across all non-reference nodes: max residual = {kcl_max:.2e} A.")

    return {
        "valid": True,
        "mode": "AC" if is_ac else "DC",
        "freq_hz": float(freq_hz) if is_ac else 0.0,
        "nodeVoltages": node_voltages_out,
        "branchCurrents": {k: v["current_n1_to_n2"] for k, v in branches.items()},
        "powers": {k: v["power_w"] for k, v in branches.items()},
        "branches": branches,
        "kcl_max_residual_a": kcl_max,
        "steps": steps,
    }

def solve_thevenin(components, port_a, port_b="0", freq_hz=0.0):
    oc = solve_mna(components, freq_hz)
    if not oc["valid"]:
        return oc

    def gc(e):
        return cmath.rect(e["mag"], math.radians(e["deg"])) if isinstance(e, dict) else complex(e, 0.0)

    vth = gc(oc["nodeVoltages"][str(port_a)]) - gc(oc["nodeVoltages"][str(port_b)])
    tc = [{**c, "value": 0.0} if c["type"].upper() in ("V", "I") else dict(c) for c in components]
    tc.append({"id": "_ITEST", "type": "I", "n1": str(port_b), "n2": str(port_a), "value": 1.0})
    tr = solve_mna(tc, freq_hz)
    if not tr["valid"]:
        return tr

    zth = gc(tr["nodeVoltages"][str(port_a)]) - gc(tr["nodeVoltages"][str(port_b)])
    in_sc = vth / zth if abs(zth) > 1e-12 else 0.0j
    p_max = (abs(vth) ** 2) / (4.0 * zth.real) if zth.real > 1e-12 else None

    def fmt(v):
        if freq_hz == 0.0:
            return round(float(v.real), 6)
        return {"real": round(v.real, 6), "imag": round(v.imag, 6), "mag": round(abs(v), 6), "deg": round(math.degrees(cmath.phase(v)), 3)}

    return {
        **oc,
        "valid": True,
        "port": [str(port_a), str(port_b)],
        "v_th": fmt(vth),
        "z_th": fmt(zth),
        "i_norton": fmt(in_sc),
        "z_load_mpt": fmt(zth.conjugate()) if freq_hz > 0 else round(float(zth.real), 6),
        "p_max_w": round(float(p_max), 6) if p_max is not None else None,
        "steps": [
            f"1. Open-circuit voltage across ({port_a}, {port_b}): V_th = {fmt(vth)}",
            f"2. Zero all independent sources, inject 1 A test source from {port_b} to {port_a}: Z_th = {fmt(zth)}",
            f"3. Norton equivalent current: I_N = V_th / Z_th = {fmt(in_sc)}",
            f"4. Maximum power transfer: P_max = {round(float(p_max), 6) if p_max is not None else 'N/A'} W",
        ],
    }

def solve_superposition(components, freq_hz=0.0):
    sources = [c for c in components if c["type"].upper() in ("V", "I")]
    contributions = []
    steps = [
        f"1. Superposition Theorem: analyze {len(sources)} independent source(s) one at a time (short other voltage sources, open other current sources)."
    ]
    for i, src in enumerate(sources, start=2):
        sub = [{**c, "value": c["value"] if c["id"] == src["id"] else 0.0} if c["type"].upper() in ("V", "I") else dict(c) for c in components]
        res = solve_mna(sub, freq_hz)
        nv = res.get("nodeVoltages", {})
        contributions.append({"active_source": src["id"], "nodeVoltages": nv, "valid": res["valid"]})
        summary = ", ".join(f"V({n})={v}" for n, v in sorted(nv.items()) if n != "0")
        steps.append(f"{i}. With only {src['id']} active: {summary or 'no non-ground nodes'}")
    total = solve_mna(components, freq_hz)
    if total.get("valid"):
        total_summary = ", ".join(f"V({n})={v}" for n, v in sorted(total.get("nodeVoltages", {}).items()) if n != "0")
        steps.append(f"{len(sources) + 2}. Sum of individual node voltage contributions: {total_summary} (KCL residual = {total.get('kcl_max_residual_a', 0.0):.2e} A).")
    return {
        "valid": total["valid"],
        "mode": total.get("mode", "DC" if freq_hz == 0.0 else "AC"),
        "freq_hz": float(freq_hz) if freq_hz > 0.0 else 0.0,
        "contributions": contributions,
        "total": total,
        "steps": steps,
    }

def solve_logic(gates, inputs):
    vals = {k: int(v) for k, v in inputs.items()}
    ops = {
        "AND": lambda x: int(all(x)), "OR": lambda x: int(any(x)),
        "NOT": lambda x: int(not x[0]), "NAND": lambda x: int(not all(x)),
        "NOR": lambda x: int(not any(x)), "XOR": lambda x: int(sum(x) % 2),
        "XNOR": lambda x: int((sum(x) + 1) % 2),
    }
    rem, steps = list(gates), []
    for _ in range(len(gates) + 1):
        if not rem:
            break
        progressed, nrem = False, []
        for g in rem:
            if all(i in vals for i in g["in"]):
                out = ops[g["type"].upper()]([vals[i] for i in g["in"]])
                vals[g["id"]] = out
                steps.append(f"{g['id']} = {g['type']}({', '.join(f'{k}={vals[k]}' for k in g['in'])}) = {out}")
                progressed = True
            else:
                nrem.append(g)
        rem = nrem
        if not progressed:
            return {"valid": False, "error": "Unresolved gate dependency or combinational loop."}
    return {"valid": True, "values": vals, "steps": steps}

def parse_project_json(project_json, include_real_world=False):
    components = project_json.get("components", [])
    wires = project_json.get("wires", [])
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

    def pkey(cid, pin):
        if cid in junction_ids:
            return f"junc_{cid}"
        return f"{cid}_{str(pin or '').strip().upper()}"

    def resolve_pin_name(component, candidates, fallback):
        candidate_tokens = {str(candidate).strip().upper() for candidate in candidates}
        component_id = component["id"]
        for pin in component.get("pins") or []:
            for value in (pin.get("name"), pin.get("id")):
                token = str(value or "").strip().upper()
                suffix = token.rsplit("_", 1)[-1]
                if token in candidate_tokens or suffix in candidate_tokens:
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
    for w in wires:
        p1, p2 = pkey(w["from"], w["fromPin"]), pkey(w["to"], w["toPin"])
        if include_real_world:
            length_m = float(w.get("lengthMeters", 0.25))
            r_wire = max(0.005, 0.0529 * length_m)
            wire_resistors.append({
                "id": f"W_{w['id']}", "type": "R",
                "n1": "0" if p1 in gnd_pins else p1,
                "n2": "0" if p2 in gnd_pins else p2,
                "value": r_wire,
            })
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

    mna_comps, warnings = [], []
    for c in components:
        did = str(c["definitionId"]).lower()
        props, cid = c.get("properties", {}), c.get("name") or c["id"]
        if c["id"] in ground_ids or c["id"] in junction_ids:
            continue
        elif did == "resistor":
            mna_comps.append({"id": cid, "type": "R", "n1": get_net(c["id"], "1"), "n2": get_net(c["id"], "2"), "value": max(1e-3, parse_eng(props.get("resistance"), 1000.0))})
        elif did == "capacitor":
            cap = max(1e-15, parse_eng(props.get("capacitance"), 1e-6))
            esr = max(0.01, parse_eng(props.get("esr"), 0.2)) if include_real_world else 0.0
            n1, n2 = get_net(c["id"], "1"), get_net(c["id"], "2")
            if include_real_world and esr > 0:
                mid = f"{c['id']}_ESR_MID"
                mna_comps.append({"id": f"{cid}_ESR", "type": "R", "n1": n1, "n2": mid, "value": esr})
                mna_comps.append({"id": cid, "type": "C", "n1": mid, "n2": n2, "value": cap})
            else:
                mna_comps.append({"id": cid, "type": "C", "n1": n1, "n2": n2, "value": cap})
        elif did == "inductor":
            ind = max(1e-12, parse_eng(props.get("inductance"), 1e-3))
            dcr = max(0.05, parse_eng(props.get("dcResistance"), 0.5)) if include_real_world else 0.0
            n1, n2 = get_net(c["id"], "1"), get_net(c["id"], "2")
            if include_real_world and dcr > 0:
                mid = f"{c['id']}_DCR_MID"
                mna_comps.append({"id": f"{cid}_DCR", "type": "R", "n1": n1, "n2": mid, "value": dcr})
                mna_comps.append({"id": cid, "type": "L", "n1": mid, "n2": n2, "value": ind})
            else:
                mna_comps.append({"id": cid, "type": "L", "n1": n1, "n2": n2, "value": ind})
        elif did in ("battery", "dc_voltage"):
            v = parse_eng(props.get("voltage"), 5.0)
            r_int = max(0.01, parse_eng(props.get("internalResistance"), 1.2 if did == "battery" else 0.1)) if include_real_world else 0.0
            p_pos_name = resolve_pin_name(c, ("V+", "POS", "POSITIVE", "+", "1"), "POS" if did == "battery" else "V+")
            p_neg_name = resolve_pin_name(c, ("V-", "NEG", "NEGATIVE", "-", "2"), "NEG" if did == "battery" else "V-")
            p_pos = get_net(c["id"], p_pos_name)
            p_neg = get_net(c["id"], p_neg_name)
            if include_real_world and r_int > 0:
                mid = f"{c['id']}_RINT_MID"
                mna_comps.append({"id": cid, "type": "V", "n1": mid, "n2": p_neg, "value": v})
                mna_comps.append({"id": f"{cid}_RINT", "type": "R", "n1": p_pos, "n2": mid, "value": r_int})
            else:
                mna_comps.append({"id": cid, "type": "V", "n1": p_pos, "n2": p_neg, "value": v})
        elif did == "ac_voltage":
            v = parse_eng(props.get("amplitude"), 5.0)
            p_pos_name = resolve_pin_name(c, ("V+", "POS", "POSITIVE", "+", "1"), "V+")
            p_neg_name = resolve_pin_name(c, ("V-", "NEG", "NEGATIVE", "-", "2"), "V-")
            p_pos, p_neg = get_net(c["id"], p_pos_name), get_net(c["id"], p_neg_name)
            if include_real_world:
                mid = f"{c['id']}_RINT_MID"
                mna_comps.append({"id": cid, "type": "V", "n1": mid, "n2": p_neg, "value": v})
                mna_comps.append({"id": f"{cid}_RINT", "type": "R", "n1": p_pos, "n2": mid, "value": 0.5})
            else:
                mna_comps.append({"id": cid, "type": "V", "n1": p_pos, "n2": p_neg, "value": v})
        elif did in ("dc_current", "ac_current"):
            val = parse_eng(props.get("current" if did == "dc_current" else "amplitude"), 1e-3)
            pos_name = resolve_pin_name(c, ("I+", "POS", "POSITIVE", "+", "1"), "I+")
            neg_name = resolve_pin_name(c, ("I-", "NEG", "NEGATIVE", "-", "2"), "I-")
            mna_comps.append({"id": cid, "type": "I", "n1": get_net(c["id"], pos_name), "n2": get_net(c["id"], neg_name), "value": val})
        else:
            warnings.append(f"Skipped '{did}' ({cid}) in linear MNA pass.")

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
            mna_comps.append({"id": cid, "type": "R", "n1": n1, "n2": n2, "value": max(1e-3, val)})
        elif ctype == "C":
            cap = max(1e-15, val)
            esr = max(0.0, float(rw.get("esr", 0.0))) if include_real_world else 0.0
            if include_real_world and esr > 0:
                mid = f"{raw_id}_ESR_MID"
                mna_comps.append({"id": f"{cid}_ESR", "type": "R", "n1": n1, "n2": mid, "value": esr})
                mna_comps.append({"id": cid, "type": "C", "n1": mid, "n2": n2, "value": cap})
            else:
                mna_comps.append({"id": cid, "type": "C", "n1": n1, "n2": n2, "value": cap})
        elif ctype == "L":
            ind = max(1e-12, val)
            dcr = max(0.0, float(rw.get("dcr", 0.0))) if include_real_world else 0.0
            if include_real_world and dcr > 0:
                mid = f"{raw_id}_DCR_MID"
                mna_comps.append({"id": f"{cid}_DCR", "type": "R", "n1": n1, "n2": mid, "value": dcr})
                mna_comps.append({"id": cid, "type": "L", "n1": mid, "n2": n2, "value": ind})
            else:
                mna_comps.append({"id": cid, "type": "L", "n1": n1, "n2": n2, "value": ind})
        elif ctype == "V":
            r_int = max(0.0, float(rw.get("r_int", 0.0))) if include_real_world else 0.0
            if include_real_world and r_int > 0:
                mid = f"{raw_id}_RINT_MID"
                mna_comps.append({"id": cid, "type": "V", "n1": mid, "n2": n2, "value": val, "phase_deg": phase_deg})
                mna_comps.append({"id": f"{cid}_RINT", "type": "R", "n1": n1, "n2": mid, "value": r_int})
            else:
                mna_comps.append({"id": cid, "type": "V", "n1": n1, "n2": n2, "value": val, "phase_deg": phase_deg})
        elif ctype == "I":
            mna_comps.append({"id": cid, "type": "I", "n1": n1, "n2": n2, "value": val, "phase_deg": phase_deg})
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
                })

    return mna_comps, warnings

def main():
    payload = json.loads(sys.stdin.read())
    analysis = payload.get("analysis", "mna").lower()
    freq_hz = float(payload.get("freq_hz", 0.0))

    if analysis == "logic":
        out = solve_logic(payload.get("gates", []), payload.get("inputs", {}))
        print(json.dumps(out))
        return

    netlist = payload.get("netlist")
    project = payload.get("project", {})

    def build_comps(include_real_world):
        if not include_real_world and netlist and isinstance(netlist, dict) and netlist.get("components"):
            return parse_canonical_netlist(netlist, include_real_world=False)
        if project and isinstance(project, dict) and project.get("components"):
            return parse_project_json(project, include_real_world=include_real_world)
        if netlist and isinstance(netlist, dict) and netlist.get("components"):
            return parse_canonical_netlist(netlist, include_real_world=include_real_world)
        return [], []

    if analysis == "diff":
        ideal_c, w_i = build_comps(include_real_world=False)
        real_c, w_r = build_comps(include_real_world=True)
        ideal_res = solve_mna(ideal_c, freq_hz)
        real_res = solve_mna(real_c, freq_hz)
        diff_steps = [
            f"1. Ideal Pass ({ideal_res.get('mode', 'DC')}, f = {0.0 if freq_hz == 0.0 else float(freq_hz):g} Hz): zero-ohm wires, zero R_int/ESR/DCR; KCL residual = {ideal_res.get('kcl_max_residual_a', 0.0):.2e} A.",
        ]
        if ideal_res.get("valid") and real_res.get("valid"):
            for bid, ib in ideal_res.get("branches", {}).items():
                rb = real_res.get("branches", {}).get(bid)
                if rb and ib.get("type") in ("R", "L", "C"):
                    diff_steps.append(
                        f"2. Branch {bid}: I_ideal = {ib['current_n1_to_n2']} A vs I_real = {rb['current_n1_to_n2']} A (P_ideal = {ib['power_w']:g} W, P_real = {rb['power_w']:g} W)."
                    )
            for bid, rb in real_res.get("branches", {}).items():
                if bid.endswith("_RINT") or bid.endswith("_ESR") or bid.endswith("_DCR") or bid.startswith("W_"):
                    diff_steps.append(
                        f"3. Parasitic loss ({bid}): V_drop = {rb['v_drop']} V, P_loss = {rb['power_w']:g} W."
                    )
            diff_steps.append(
                f"4. Real-World KCL verification: max residual = {real_res.get('kcl_max_residual_a', 0.0):.2e} A."
            )
        out = {
            "valid": bool(ideal_res.get("valid") and real_res.get("valid")),
            "mode": "AC" if freq_hz > 0.0 else "DC",
            "freq_hz": float(freq_hz) if freq_hz > 0.0 else 0.0,
            "ideal": ideal_res,
            "realWorld": real_res,
            "steps": diff_steps,
            "warnings": sorted(set(w_i + w_r)),
        }
    else:
        comps, warns = build_comps(include_real_world=bool(payload.get("include_real_world", False)))
        if analysis == "thevenin":
            pa, pb = payload.get("port", ["N001", "0"])
            out = solve_thevenin(comps, pa, pb, freq_hz)
        elif analysis == "superposition":
            out = solve_superposition(comps, freq_hz)
        else:
            out = solve_mna(comps, freq_hz)
        out["warnings"] = warns

    print(json.dumps(out))

if __name__ == "__main__":
    main()

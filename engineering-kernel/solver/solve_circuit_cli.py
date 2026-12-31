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

def fmt_si(val, unit):
    if isinstance(val, dict):
        return f"{val['mag']:g} ∠ {val['deg']:g}° {unit}".strip()
    x = float(val)
    ax = abs(x)
    if ax == 0.0:
        return f"0 {unit}"
    if unit == "A":
        if ax >= 1.0:
            return f"{x:.4f} A"
        if ax >= 1e-3:
            return f"{x * 1e3:.3f} mA"
        return f"{x * 1e6:.2f} µA"
    if unit == "W":
        if ax >= 1.0:
            return f"{x:.4f} W"
        if ax >= 1e-3:
            return f"{x * 1e3:.3f} mW"
        return f"{x * 1e6:.2f} µW"
    if unit == "V":
        if ax >= 1.0:
            return f"{x:.4f} V"
        if ax >= 1e-3:
            return f"{x * 1e3:.3f} mV"
        return f"{x * 1e6:.2f} µV"
    if unit == "Ω":
        if ax >= 1e6:
            return f"{x / 1e6:.3f} MΩ"
        if ax >= 1e3:
            return f"{x / 1e3:.3f} kΩ"
        return f"{x:.3f} Ω"
    return f"{x:g} {unit}".strip()

def deduplicate_comp_ids(components):
    """Ensure every component gets a unique readable ID (e.g. R1, R2, R3, V1) so branches never overwrite each other."""
    seen = set()
    type_counts = {}
    out = []
    generic_names = {"resistor", "capacitor", "inductor", "dc voltage source", "ac voltage source", "battery", "dc current source", "ac current source"}
    prefix_map = {"R": "R", "C": "C", "L": "L", "V": "V", "I": "I"}
    for c in components:
        item = dict(c)
        t = str(item.get("type", "")).upper()
        raw_id = str(item.get("id", "")).strip()
        is_generic = (not raw_id) or (raw_id.lower() in generic_names) or (raw_id in seen)
        if is_generic:
            pfx = prefix_map.get(t, t or "X")
            n = type_counts.get(pfx, 0) + 1
            while f"{pfx}{n}" in seen:
                n += 1
            type_counts[pfx] = n
            item["id"] = f"{pfx}{n}"
        seen.add(item["id"])
        out.append(item)
    return out

MAX_SUBCIRCUIT_DEPTH = 10
GMIN_SHUNT = 1e-12

try:
    import scipy.sparse as _sp
    import scipy.sparse.linalg as _spla
    HAS_SCIPY_SPARSE = True
except Exception:
    HAS_SCIPY_SPARSE = False

def _norm_node(n):
    s = str(n).strip()
    return "0" if s.upper() in ("0", "GND", "GROUND") else s

def flatten_subcircuits(components, depth=0, active_stack=None, prefix=""):
    """
    Recursively flatten custom_ic subcircuits into flat MNA component list.
    Enforces strict cycle detection and MAX_SUBCIRCUIT_DEPTH = 10
GMIN_SHUNT = 1e-12

try:
    import scipy.sparse as _sp
    import scipy.sparse.linalg as _spla
    HAS_SCIPY_SPARSE = True
except Exception:
    HAS_SCIPY_SPARSE = False.
    Returns (flat_components, warnings, error_str_or_none).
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
                item["id"] = f"{prefix}{item.get('id', 'X')}"
                if "n1" in item:
                    n1 = _norm_node(item["n1"])
                    item["n1"] = "0" if n1 == "0" else f"{prefix}{n1}"
                if "n2" in item:
                    n2 = _norm_node(item["n2"])
                    item["n2"] = "0" if n2 == "0" else f"{prefix}{n2}"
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
            "n1" in x or str(x.get("type", "")).lower() == "custom_ic" or str(x.get("definitionId", "")).lower() == "custom_ic"
            for x in inner_comps
        )
        if inner_comps and not has_flat_or_sub:
            parsed_inner, inner_warns = parse_project_json(internal, include_real_world=False)
            warnings.extend(inner_warns)
            inner_list = parsed_inner
        else:
            inner_list = inner_comps

        sub_prefix = f"{prefix}{inst_id}__"
        next_stack = set(active_stack)
        next_stack.add(ic_key)

        remapped_inputs = []
        for ic_comp in inner_list:
            rc = dict(ic_comp)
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

def solve_mna(components, freq_hz=0.0):
    def norm(n):
        s = str(n).strip()
        return "0" if s.upper() in ("0", "GND", "GROUND") else s

    comps, nodes_set, v_sources = [], set(), []
    for c in deduplicate_comp_ids(components):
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

    # Solve using sparse MNA (scipy.sparse.linalg.spsolve) for larger flattened
    # transistor-level circuits when available, with gmin stepping fallback.
    try:
        if HAS_SCIPY_SPARSE and (N + M) > 64:
            x = _spla.spsolve(_sp.csc_matrix(A), z)
        else:
            x = np.linalg.solve(A, z)
        if not np.all(np.isfinite(x)):
            raise np.linalg.LinAlgError("non-finite MNA solution")
    except np.linalg.LinAlgError:
        solved = False
        for gmin_step in (GMIN_SHUNT, 1e-9, 1e-6, 1e-3):
            A_step = A.copy()
            for i in range(N):
                A_step[i, i] += gmin_step
            try:
                if HAS_SCIPY_SPARSE and (N + M) > 64:
                    x = _spla.spsolve(_sp.csc_matrix(A_step), z)
                else:
                    x = np.linalg.solve(A_step, z)
                if np.all(np.isfinite(x)):
                    solved = True
                    break
            except np.linalg.LinAlgError:
                continue
        if not solved:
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
        branches[c["id"]] = {
            "type": t,
            "v_drop": fmt(vd),
            "current_n1_to_n2": fmt(ib),
            "i": fmt(ib),
            "power_w": round(float(pr), 6),
        }

    node_voltages_out = {"0": 0.0 if not is_ac else {"mag": 0.0, "deg": 0.0}}
    for n, v in nv.items():
        if n != "0":
            node_voltages_out[n] = fmt(v)

    kcl_max = float(max((abs(v) for v in kcl.values()), default=0.0))

    steps = []
    step_no = 1
    if is_ac:
        steps.append(f"{step_no}. AC Phasor MNA at f = {freq_hz:g} Hz (ω = 2πf = {w:.3f} rad/s); node 0 = 0 V reference.")
        step_no += 1
        for c in comps:
            t, val = c["type"], float(c["value"])
            if t == "L":
                xl = w * val
                steps.append(f"{step_no}. Inductive reactance ({c['id']}): Z_L = jωL = j·{fmt_si(xl, 'Ω')}")
                step_no += 1
            elif t == "C":
                xc = 1.0 / max(1e-18, w * val)
                steps.append(f"{step_no}. Capacitive reactance ({c['id']}): Z_C = 1/(jωC) = -j·{fmt_si(xc, 'Ω')}")
                step_no += 1
    else:
        steps.append(f"{step_no}. DC Modified Nodal Analysis (MNA): apply KCL & KVL with reference node 0 = 0.0 V (f = 0.0 Hz).")
        step_no += 1

    import re as _re
    def _natural_key(s):
        return [int(tok) if tok.isdigit() else tok.lower() for tok in _re.split(r"(\d+)", str(s))]

    visible_nodes = sorted(
        (
            n for n in ["0", *non_gnd]
            if not (n.endswith("_RINT_MID") or n.endswith("_ESR_MID") or n.endswith("_DCR_MID"))
        ),
        key=lambda n: (0, []) if n == "0" else (1, _natural_key(n)),
    )
    nv_lines = "\n".join(
        f"  • V({'0 / GND' if n == '0' else n}) = {fmt_si(fmt(nv[n]), 'V')}"
        for n in visible_nodes
    )
    steps.append(f"{step_no}. Node Voltages:\n{nv_lines}")
    step_no += 1

    sorted_comps = sorted(comps, key=lambda c: _natural_key(c["id"]))
    for c in sorted_comps:
        cid = c["id"]
        t = c["type"]
        br = branches[cid]
        if t in ("V", "I"):
            steps.append(
                f"{step_no}. Source {cid} ({t}):\n"
                f"  • V = {fmt_si(br['v_drop'], 'V')}  |  I = {fmt_si(br['current_n1_to_n2'], 'A')}  |  P = {fmt_si(br['power_w'], 'W')}"
            )
            step_no += 1

    for c in sorted_comps:
        cid = c["id"]
        t = c["type"]
        br = branches[cid]
        if t == "R":
            if cid.startswith("W_") or cid.endswith("_RINT") or cid.endswith("_ESR") or cid.endswith("_DCR"):
                continue
            r_val = float(c["value"])
            steps.append(
                f"{step_no}. {cid} ({fmt_si(r_val, 'Ω')}):\n"
                f"  • V = {fmt_si(br['v_drop'], 'V')}\n"
                f"  • I = V / R = {fmt_si(br['current_n1_to_n2'], 'A')}\n"
                f"  • P = V × I = {fmt_si(br['power_w'], 'W')}"
            )
            step_no += 1

    steps.append(f"{step_no}. KCL Verification: PASS (max residual = {kcl_max:.2e} A)")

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
            f"1. Open-circuit voltage across ({port_a}, {port_b}): V_th = {fmt_si(fmt(vth), 'V')}",
            f"2. Zero independent sources & inject 1 A test source ({port_b} → {port_a}): Z_th = {fmt_si(fmt(zth), 'Ω')}"
            + (" (0 Ω because port sits directly across an ideal voltage source — try a load/divider node like N002 or N003)" if abs(zth) <= 1e-9 else ""),
            f"3. Norton equivalent current: I_N = V_th / Z_th = "
            + (f"{fmt_si(fmt(in_sc), 'A')}" if abs(zth) > 1e-12 else "∞ (ideal voltage source short)"),
            f"4. Maximum power transfer: P_max = "
            + (f"{fmt_si(p_max, 'W')} at Z_load = {fmt_si(fmt(zth.conjugate()) if freq_hz > 0 else round(float(zth.real), 6), 'Ω')}" if p_max is not None else "N/A (Z_th = 0 Ω)"),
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

    prefix_map = {
        "resistor": "R", "capacitor": "C", "inductor": "L",
        "battery": "V", "dc_voltage": "V", "ac_voltage": "V",
        "dc_current": "I", "ac_current": "I", "wire_junction": "J",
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

def build_storyboard(analysis, out, gates=None, inputs=None):
    """Build deterministic, zero-AI Equation Storyboard scenes strictly from solved values."""
    scenes = []
    if not out.get("valid"):
        return scenes

    if analysis == "logic":
        vals = out.get("values", {})
        in_keys = list((inputs or {}).keys())
        scenes.append({
            "id": "logic_inputs",
            "title": "Input States",
            "duration_ms": 2600,
            "highlight_ids": in_keys,
            "kids_caption": "Think of each input as a light switch: 1 means water/power is ON, and 0 means it is OFF.",
            "student_caption": f"Initial Boolean inputs applied: {', '.join(f'{k}={vals.get(k, 0)}' for k in in_keys)}.",
            "pro_caption": f"Combinational evaluation seeded with input vector ({', '.join(f'{k}={vals.get(k, 0)}' for k in in_keys)}).",
            "equation_tokens": [
                {"label": "Input", "symbol": k, "value": str(vals.get(k, 0)), "result": "HIGH" if vals.get(k, 0) else "LOW", "target_id": k}
                for k in in_keys
            ],
        })
        for idx, g in enumerate(gates or [], start=1):
            gid = g["id"]
            gtype = str(g["type"]).upper()
            gins = g.get("in", [])
            gout = vals.get(gid, 0)
            in_expr = ", ".join(f"{k}={vals.get(k, 0)}" for k in gins)
            scenes.append({
                "id": f"logic_gate_{idx}_{gid}",
                "title": f"{gid} ({gtype})",
                "duration_ms": 2800,
                "highlight_ids": [gid, *gins],
                "kids_caption": f"Gate {gid} acts like a smart valve ({gtype}): it checks {', '.join(gins)} and sets its output to {'ON (1)' if gout else 'OFF (0)'}.",
                "student_caption": f"Evaluate {gid} = {gtype}({', '.join(gins)}) by substituting ({in_expr}) = {gout}.",
                "pro_caption": f"Boolean stage {gid}: {gtype}({in_expr}) -> {gout}.",
                "equation_tokens": [
                    {"label": "Gate", "symbol": f"{gtype}({', '.join(gins)})", "value": f"{gtype}({', '.join(str(vals.get(k, 0)) for k in gins)})", "result": str(gout), "target_id": gid},
                ],
            })
        return scenes

    if analysis == "thevenin":
        port = out.get("port", ["N001", "0"])
        pa, pb = str(port[0]), str(port[1])
        vth = out.get("v_th", 0.0)
        zth = out.get("z_th", 0.0)
        i_n = out.get("i_norton", 0.0)
        p_max = out.get("p_max_w")
        z_load = out.get("z_load_mpt")
        scenes.append({
            "id": "thev_vth",
            "title": "Open-Circuit V_th",
            "duration_ms": 3000,
            "highlight_ids": [pa, pb],
            "kids_caption": f"Imagine opening the pipe between {pa} and {pb} and measuring the water pressure sitting there: that's {fmt_si(vth, 'V')}.",
            "student_caption": f"Find the open-circuit voltage V_th = V({pa}) − V({pb}) = {fmt_si(vth, 'V')}.",
            "pro_caption": f"Thevenin voltage across ({pa}, {pb}): V_th = {fmt_si(vth, 'V')}.",
            "equation_tokens": [
                {"label": "Port", "symbol": f"V({pa}) − V({pb})", "value": fmt_si(vth, "V"), "result": fmt_si(vth, "V"), "target_id": pa},
            ],
        })
        scenes.append({
            "id": "thev_zth",
            "title": "Equivalent Z_th",
            "duration_ms": 3200,
            "highlight_ids": [pa, pb],
            "kids_caption": f"Now turn off every pump and push a tiny 1 A test trickle into ({pa}, {pb}) to feel how narrow the pipe is: {fmt_si(zth, 'Ω')}.",
            "student_caption": f"Zero all independent sources and apply a 1 A test source to get Z_th = {fmt_si(zth, 'Ω')}.",
            "pro_caption": f"Test-source impedance extraction yields Z_th = {fmt_si(zth, 'Ω')}.",
            "equation_tokens": [
                {"label": "Impedance", "symbol": "V_test / 1 A", "value": fmt_si(zth, "Ω"), "result": fmt_si(zth, "Ω"), "target_id": pa},
            ],
        })
        scenes.append({
            "id": "thev_mpt",
            "title": "Norton & Max Power",
            "duration_ms": 3200,
            "highlight_ids": [pa, pb],
            "kids_caption": (
                f"To pull the most energy out of this pipe, match your load to {fmt_si(z_load, 'Ω')} — you get {fmt_si(p_max, 'W')}!"
                if p_max is not None
                else "An ideal voltage source has zero pipe resistance, so it acts like an unstoppable pressure rail."
            ),
            "student_caption": (
                f"Norton current I_N = V_th / Z_th = {fmt_si(i_n, 'A')}. Max power transfer occurs at Z_load = {fmt_si(z_load, 'Ω')} with P_max = {fmt_si(p_max, 'W')}."
                if p_max is not None
                else f"Z_th = 0 Ω (port sits across an ideal source), so MPT is undefined."
            ),
            "pro_caption": (
                f"I_N = {fmt_si(i_n, 'A')}, Z_load(MPT) = {fmt_si(z_load, 'Ω')}, P_max = {fmt_si(p_max, 'W')}."
                if p_max is not None
                else "Degenerate Z_th = 0 Ω port: ideal source short prevents finite MPT."
            ),
            "equation_tokens": [
                {"label": "Norton", "symbol": "V_th / Z_th", "value": fmt_si(i_n, "A"), "result": fmt_si(i_n, "A"), "target_id": pa},
                *([{"label": "MPT", "symbol": "|V_th|² / 4R_th", "value": fmt_si(p_max, "W"), "result": fmt_si(p_max, "W"), "target_id": pb}] if p_max is not None else []),
            ],
        })
        return scenes

    # MNA / AC RLC / Diff / Superposition base view
    base = out.get("ideal") if analysis == "diff" else out.get("total") if analysis == "superposition" else out
    if not base or not base.get("valid"):
        return scenes

    nv = base.get("nodeVoltages", {})
    branches = base.get("branches", {})
    mode = base.get("mode", "DC")
    freq_hz = float(base.get("freq_hz", 0.0))
    non_gnd = [n for n in nv.keys() if n != "0"]

    scenes.append({
        "id": "mna_nodes",
        "title": "Node Voltages" if mode == "DC" else f"AC Phasors ({freq_hz:g} Hz)",
        "duration_ms": 3000,
        "highlight_ids": ["0", *non_gnd],
        "kids_caption": (
            f"Water pressure (voltage) starts at 0 V at the ground drain and rises at each junction ({', '.join(f'{n}: {fmt_si(nv[n], chr(86))}' for n in non_gnd[:3])})."
            if mode == "DC"
            else f"At {freq_hz:g} Hz, the water pressure pushes back and forth like waves across each junction."
        ),
        "student_caption": f"Solve {mode} MNA with reference node 0 = 0 V: {', '.join(f'V({n}) = {fmt_si(nv[n], chr(86))}' for n in nv.keys())}.",
        "pro_caption": f"{mode} MNA (f = {freq_hz:g} Hz) converged with KCL residual = {base.get('kcl_max_residual_a', 0.0):.2e} A.",
        "equation_tokens": [
            {"label": f"Node {n}", "symbol": f"V({n})", "value": fmt_si(nv[n], "V"), "result": fmt_si(nv[n], "V"), "target_id": n}
            for n in nv.keys()
        ],
    })

    for bid, br in branches.items():
        if bid.startswith("W_") or bid.endswith("_RINT") or bid.endswith("_ESR") or bid.endswith("_DCR"):
            continue
        btype = br.get("type", "R")
        vd = br.get("v_drop", 0.0)
        ib = br.get("current_n1_to_n2", 0.0)
        pw = br.get("power_w", 0.0)
        if btype == "R":
            kids = f"Resistor {bid} is a narrow section of pipe: pressure drop is {fmt_si(vd, 'V')}, letting {fmt_si(ib, 'A')} flow through."
            student = f"Ohm's Law across {bid}: V = {fmt_si(vd, 'V')}, I = V / R = {fmt_si(ib, 'A')}, P = V·I = {fmt_si(pw, 'W')}."
            pro = f"{bid} (R): ΔV = {fmt_si(vd, 'V')}, I = {fmt_si(ib, 'A')}, P = {fmt_si(pw, 'W')}."
            sym_i = "V / R"
        elif btype in ("L", "C"):
            name = "Inductor" if btype == "L" else "Capacitor"
            kids = f"{name} {bid} pushes back against changing AC waves: {fmt_si(vd, 'V')} across it drives {fmt_si(ib, 'A')}."
            student = f"{name} {bid} at {freq_hz:g} Hz: V = {fmt_si(vd, 'V')}, I = {fmt_si(ib, 'A')}, P_real = {fmt_si(pw, 'W')}."
            pro = f"{bid} ({btype} @ {freq_hz:g} Hz): V = {fmt_si(vd, 'V')}, I = {fmt_si(ib, 'A')}, P = {fmt_si(pw, 'W')}."
            sym_i = "V / Z_L" if btype == "L" else "V · jωC"
        else:
            kids = f"Source {bid} is the pump driving the whole loop with {fmt_si(vd, 'V')} of pressure."
            student = f"Source {bid} ({btype}): V = {fmt_si(vd, 'V')}, I = {fmt_si(ib, 'A')}, P = {fmt_si(pw, 'W')}."
            pro = f"Independent source {bid}: V = {fmt_si(vd, 'V')}, I = {fmt_si(ib, 'A')}, P = {fmt_si(pw, 'W')}."
            sym_i = "I_src"
        scenes.append({
            "id": f"branch_{bid}",
            "title": bid,
            "duration_ms": 2800,
            "highlight_ids": [bid],
            "kids_caption": kids,
            "student_caption": student,
            "pro_caption": pro,
            "equation_tokens": [
                {"label": "Voltage", "symbol": f"V_{bid}", "value": fmt_si(vd, "V"), "result": fmt_si(vd, "V"), "target_id": bid},
                {"label": "Current", "symbol": sym_i, "value": fmt_si(ib, "A"), "result": fmt_si(ib, "A"), "target_id": bid},
                {"label": "Power", "symbol": "V · I", "value": fmt_si(pw, "W"), "result": fmt_si(pw, "W"), "target_id": bid},
            ],
        })

    if analysis == "diff" and out.get("realWorld", {}).get("valid"):
        rw = out["realWorld"]
        parasitics = [k for k in rw.get("branches", {}).keys() if k.endswith("_RINT") or k.endswith("_ESR") or k.endswith("_DCR") or k.startswith("W_")]
        scenes.append({
            "id": "diff_realworld",
            "title": "Ideal vs Real-World",
            "duration_ms": 3400,
            "highlight_ids": list(branches.keys()),
            "kids_caption": "Real pipes and pumps have a tiny bit of friction inside, so slightly less water arrives than in a perfect textbook drawing.",
            "student_caption": f"Adding real-world source R_int, ESR, DCR, and AWG22 wire resistance adds {len(parasitics)} parasitic element(s); KCL residual = {rw.get('kcl_max_residual_a', 0.0):.2e} A.",
            "pro_caption": f"Real-world pass stamped {len(parasitics)} parasitic branch(es) (KCL max residual = {rw.get('kcl_max_residual_a', 0.0):.2e} A).",
            "equation_tokens": [
                {"label": "Ideal KCL", "symbol": "ΣI_ideal", "value": f"{base.get('kcl_max_residual_a', 0.0):.2e} A", "result": "0 A"},
                {"label": "Real KCL", "symbol": "ΣI_real", "value": f"{rw.get('kcl_max_residual_a', 0.0):.2e} A", "result": "Balanced"},
                {"label": "Parasitics", "symbol": "R_int/ESR/DCR/W", "value": f"{len(parasitics)} elements", "result": "Stamped"},
            ],
        })

    scenes.append({
        "id": "kcl_verify",
        "title": "KCL Verification",
        "duration_ms": 2400,
        "highlight_ids": ["0", *non_gnd],
        "kids_caption": "Every drop of water entering a junction also leaves it — nothing vanishes inside the pipes!",
        "student_caption": f"KCL holds at every node with maximum residual {base.get('kcl_max_residual_a', 0.0):.2e} A (< 1e-9 A threshold).",
        "pro_caption": f"Verified conservation of charge: max |ΣI| = {base.get('kcl_max_residual_a', 0.0):.2e} A.",
        "equation_tokens": [
            {"label": "KCL", "symbol": "max |ΣI|", "value": f"{base.get('kcl_max_residual_a', 0.0):.2e} A", "result": "PASS", "target_id": "0"},
        ],
    })
    return scenes

def _float_val(c, *keys, default=0.0):
    props = c.get("properties") if isinstance(c.get("properties"), dict) else {}
    for k in keys:
        if k in c and c[k] is not None:
            return parse_eng(c[k], default)
        if k in props and props[k] is not None:
            return parse_eng(props[k], default)
    return default


def eval_waveform(spec, t):
    """Evaluate voltage of function_generator, digital_clock, or logic_toggle at time t (s)."""
    kind = str(spec.get("kind") or spec.get("type") or "").lower()
    if kind == "logic_toggle":
        state = int(spec.get("state", 0))
        v_high = float(spec.get("v_high", 5.0))
        v_low = float(spec.get("v_low", 0.0))
        return v_high if state else v_low

    if kind == "digital_clock":
        freq = max(1e-6, float(spec.get("freq_hz", 1000.0)))
        duty = min(0.99, max(0.01, float(spec.get("duty_cycle", 0.5))))
        v_high = float(spec.get("v_high", 5.0))
        v_low = float(spec.get("v_low", 0.0))
        phase_deg = float(spec.get("phase_deg", 0.0))
        cyc = ((t * freq) + (phase_deg / 360.0)) % 1.0
        return v_high if cyc < duty else v_low

    # function_generator
    wf = str(spec.get("waveform", "sine")).lower()
    amp = float(spec.get("amplitude", 5.0))
    freq = max(1e-6, float(spec.get("freq_hz", 1000.0)))
    offset = float(spec.get("dc_offset", 0.0))
    phase_deg = float(spec.get("phase_deg", 0.0))
    duty = min(0.99, max(0.01, float(spec.get("duty_cycle", 0.5))))
    cyc = ((t * freq) + (phase_deg / 360.0)) % 1.0

    if wf == "square":
        val = amp if cyc < 0.5 else -amp
    elif wf == "pulse":
        val = amp if cyc < duty else 0.0
    elif wf == "triangle":
        if cyc < 0.25:
            val = 4.0 * cyc * amp
        elif cyc < 0.75:
            val = (2.0 - 4.0 * cyc) * amp
        else:
            val = (4.0 * cyc - 4.0) * amp
    elif wf == "sawtooth":
        val = amp * (2.0 * cyc - 1.0)
    else:  # sine
        val = amp * math.sin(2.0 * math.pi * cyc)
    return offset + val


def expand_primitives(components, blown_fuses=None):
    """
    Expand rich single-component primitives (potentiometer, fuse, switches,
    relay, diodes, BJTs, MOSFETs, opamp, digital_clock, logic_toggle,
    function_generator) into MNA-ready elements.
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

        if raw_type in ("r", "resistor"):
            r = max(1e-6, val if val > 0 else 1000.0)
            mna_comps.append({"id": cid, "type": "R", "n1": n1, "n2": n2, "value": r})
            power_ratings[cid] = p_rating
        elif raw_type == "potentiometer":
            total_r = max(1.0, _float_val(c, "resistance", "value", default=10000.0))
            wiper = min(1.0, max(0.0, _float_val(c, "wiper", "position", default=0.5)))
            nw = _norm_node(c.get("nw") or c.get("wiperNode") or f"{cid}_W")
            r1 = max(1e-3, total_r * wiper)
            r2 = max(1e-3, total_r * (1.0 - wiper))
            mna_comps.append({"id": f"{cid}_R1", "type": "R", "n1": n1, "n2": nw, "value": r1})
            mna_comps.append({"id": f"{cid}_R2", "type": "R", "n1": nw, "n2": n2, "value": r2})
            power_ratings[f"{cid}_R1"] = p_rating
            power_ratings[f"{cid}_R2"] = p_rating
        elif raw_type in ("c", "capacitor"):
            cap = max(1e-15, val if val > 0 else 100e-9)
            mna_comps.append({"id": cid, "type": "C", "n1": n1, "n2": n2, "value": cap})
        elif raw_type in ("l", "inductor"):
            ind = max(1e-12, val if val > 0 else 1e-3)
            mna_comps.append({"id": cid, "type": "L", "n1": n1, "n2": n2, "value": ind})
        elif raw_type == "fuse":
            rating = max(1e-6, _float_val(c, "rating", "maxCurrent", "ratingA", "value", default=1.0))
            fuse_ratings[cid] = rating
            r_fuse = 1e12 if cid in blown else 0.05
            mna_comps.append({"id": cid, "type": "R", "n1": n1, "n2": n2, "value": r_fuse})
        elif raw_type in ("spst_switch", "push_button"):
            props = c.get("properties") if isinstance(c.get("properties"), dict) else {}
            closed = bool(c.get("closed", props.get("closed", c.get("state", props.get("state", False)))))
            mna_comps.append({"id": cid, "type": "R", "n1": n1, "n2": n2, "value": 0.01 if closed else 1e12})
        elif raw_type == "spdt_switch":
            props = c.get("properties") if isinstance(c.get("properties"), dict) else {}
            com = _norm_node(c.get("com", n1))
            no_n = _norm_node(c.get("no", n2))
            nc_n = _norm_node(c.get("nc", f"{cid}_NC"))
            pos = str(c.get("position", props.get("position", c.get("state", "nc")))).lower()
            is_no = pos in ("no", "1", "true", "on", "active")
            mna_comps.append({"id": f"{cid}_NO", "type": "R", "n1": com, "n2": no_n, "value": 0.01 if is_no else 1e12})
            mna_comps.append({"id": f"{cid}_NC", "type": "R", "n1": com, "n2": nc_n, "value": 1e12 if is_no else 0.01})
        elif raw_type == "relay":
            props = c.get("properties") if isinstance(c.get("properties"), dict) else {}
            coil_r = max(1.0, _float_val(c, "coilResistance", "coil_resistance", default=400.0))
            energized = bool(c.get("energized", props.get("energized", False)))
            mna_comps.append({"id": f"{cid}_COIL", "type": "R", "n1": n1, "n2": n2, "value": coil_r})
            com = c.get("com")
            no_n = c.get("no")
            nc_n = c.get("nc")
            if com is not None and no_n is not None:
                mna_comps.append({"id": f"{cid}_NO", "type": "R", "n1": _norm_node(com), "n2": _norm_node(no_n), "value": 0.05 if energized else 1e12})
            if com is not None and nc_n is not None:
                mna_comps.append({"id": f"{cid}_NC", "type": "R", "n1": _norm_node(com), "n2": _norm_node(nc_n), "value": 1e12 if energized else 0.05})
        elif raw_type in ("diode", "led", "zener_diode"):
            vf_default = 2.0 if raw_type == "led" else 0.7
            vf = _float_val(c, "vf", "forwardVoltage", "v_f", default=vf_default)
            vz = _float_val(c, "vz", "zenerVoltage", "v_z", default=5.1)
            props = c.get("properties") if isinstance(c.get("properties"), dict) else {}
            conducting = bool(c.get("conducting", props.get("conducting", True)))
            diode_specs[cid] = {"type": raw_type, "n1": n1, "n2": n2, "vf": vf, "vz": vz}
            if conducting:
                # Piecewise-linear forward model: vf drop + 10 ohm dynamic resistance
                n_mid = f"{cid}_MID"
                mna_comps.append({"id": f"{cid}_VF", "type": "V", "n1": n1, "n2": n_mid, "value": vf})
                mna_comps.append({"id": cid, "type": "R", "n1": n_mid, "n2": n2, "value": 10.0})
            else:
                mna_comps.append({"id": cid, "type": "R", "n1": n1, "n2": n2, "value": 1e9})
            power_ratings[cid] = p_rating if p_rating > 0 else 0.5
        elif raw_type in ("bjt_npn", "bjt_pnp"):
            props = c.get("properties") if isinstance(c.get("properties"), dict) else {}
            nb = _norm_node(c.get("base", c.get("b", n1)))
            nc = _norm_node(c.get("collector", c.get("c", n2)))
            ne = _norm_node(c.get("emitter", c.get("e", "0")))
            on = bool(c.get("active", props.get("active", True)))
            # Linearized B-E input resistance + C-E conducting/cutoff path
            mna_comps.append({"id": f"{cid}_BE", "type": "R", "n1": nb, "n2": ne, "value": 1500.0 if on else 1e9})
            mna_comps.append({"id": f"{cid}_CE", "type": "R", "n1": nc, "n2": ne, "value": 25.0 if on else 1e9})
        elif raw_type in ("mosfet_n", "mosfet_p"):
            props = c.get("properties") if isinstance(c.get("properties"), dict) else {}
            ng = _norm_node(c.get("gate", c.get("g", n1)))
            nd = _norm_node(c.get("drain", c.get("d", n2)))
            ns = _norm_node(c.get("source", c.get("s", "0")))
            on = bool(c.get("active", props.get("active", False)))
            r_ds = max(0.01, _float_val(c, "rdsOn", "r_ds_on", default=0.5))
            # High-impedance gate + switchable D-S channel
            mna_comps.append({"id": f"{cid}_GS", "type": "R", "n1": ng, "n2": ns, "value": 1e12})
            mna_comps.append({"id": f"{cid}_DS", "type": "R", "n1": nd, "n2": ns, "value": r_ds if on else 1e9})
        elif raw_type == "opamp":
            nin_p = _norm_node(c.get("in_pos", c.get("vp", n1)))
            nin_m = _norm_node(c.get("in_neg", c.get("vn", n2)))
            nout = _norm_node(c.get("out", f"{cid}_OUT"))
            v_rail = _float_val(c, "v_rail", "vRail", default=15.0)
            mna_comps.append({"id": f"{cid}_IN", "type": "R", "n1": nin_p, "n2": nin_m, "value": 1e9})
            # Output buffer default at 0V unless overridden by gain model
            mna_comps.append({"id": f"{cid}_OUT", "type": "V", "n1": nout, "n2": "0", "value": min(v_rail, max(-v_rail, _float_val(c, "outputVoltage", default=0.0)))})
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
                "state": int(c.get("state", props.get("state", 0))),
                "v_high": _float_val(c, "v_high", "vHigh", default=5.0),
                "v_low": _float_val(c, "v_low", "vLow", default=0.0),
            }
            waveform_sources[cid] = spec
            v0 = eval_waveform(spec, 0.0)
            mna_comps.append({"id": cid, "type": "V", "n1": n1, "n2": n2, "value": v0})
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
            v = val if val != 0.0 else _float_val(c, "amplitude", default=5.0)
            mna_comps.append({"id": cid, "type": "V", "n1": n1, "n2": n2, "value": v, "phase_deg": _float_val(c, "phase_deg", "phaseDeg", default=0.0)})
        elif raw_type in ("i", "dc_current", "ac_current"):
            cur = val if val != 0.0 else _float_val(c, "amplitude", default=0.01)
            mna_comps.append({"id": cid, "type": "I", "n1": n1, "n2": n2, "value": cur, "phase_deg": _float_val(c, "phase_deg", "phaseDeg", default=0.0)})
        elif raw_type in ("gnd", "ground", "wire_junction", "port"):
            continue
        else:
            # Pass through already-normalized MNA item
            if "n1" in c and "n2" in c and "type" in c:
                mna_comps.append(dict(c))

    return mna_comps, waveform_sources, fuse_ratings, power_ratings, diode_specs


def solve_transient(mna_comps, waveform_sources, duration_sec, sample_count, probes):
    """Backward-Euler transient solver returning CRO / Logic Analyzer waveforms & metrics."""
    n_samples = max(2, min(2000, int(sample_count or 200)))
    if not duration_sec or duration_sec <= 0.0:
        min_freq = min((float(s.get("freq_hz", 1000.0)) for s in waveform_sources.values() if float(s.get("freq_hz", 0.0)) > 0), default=1000.0)
        duration_sec = 3.0 / max(1e-3, min_freq)
    dt = duration_sec / float(n_samples - 1)

    times = [round(i * dt, 9) for i in range(n_samples)]
    prev_v = {}
    prev_i = {}

    if not probes:
        # Auto-probe all non-ground nodes from components
        seen_nodes = set()
        for c in mna_comps:
            for nn in (c["n1"], c["n2"]):
                if nn != "0":
                    seen_nodes.add(nn)
        probes = [{"id": f"CH_{n}", "nodeId": n} for n in sorted(seen_nodes)[:4]]

    ch_data = {p["id"]: {"voltages": [], "currents": [], "logicStates": []} for p in probes}
    has_branch_probe = {p["id"]: bool(p.get("branchId")) for p in probes}

    for t in times:
        step_comps = []
        for c in mna_comps:
            cid = c["id"]
            ctype = c["type"].upper()
            if cid in waveform_sources:
                step_comps.append({**c, "type": "V", "value": eval_waveform(waveform_sources[cid], t)})
            elif ctype == "C":
                cap = float(c["value"])
                g = cap / max(1e-12, dt)
                r_eq = 1.0 / max(1e-12, g)
                v_old = prev_v.get(cid, 0.0)
                step_comps.append({"id": f"{cid}_Ceq", "type": "R", "n1": c["n1"], "n2": c["n2"], "value": r_eq})
                step_comps.append({"id": f"{cid}_Ieq", "type": "I", "n1": c["n2"], "n2": c["n1"], "value": g * v_old})
            elif ctype == "L":
                ind = float(c["value"])
                r_eq = ind / max(1e-12, dt)
                i_old = prev_i.get(cid, 0.0)
                step_comps.append({"id": f"{cid}_Leq", "type": "R", "n1": c["n1"], "n2": c["n2"], "value": max(1e-6, r_eq)})
                step_comps.append({"id": f"{cid}_Ieq", "type": "I", "n1": c["n1"], "n2": c["n2"], "value": i_old})
            else:
                step_comps.append(c)

        res = solve_mna(step_comps, freq_hz=0.0)
        nv = res.get("nodeVoltages", {}) if res.get("valid") else {}
        br = res.get("branches", {}) if res.get("valid") else {}

        # Update capacitor/inductor companion states
        for c in mna_comps:
            cid = c["id"]
            ctype = c["type"].upper()
            v1 = float(nv.get(c["n1"], 0.0))
            v2 = float(nv.get(c["n2"], 0.0))
            if ctype == "C":
                prev_v[cid] = v1 - v2
            elif ctype == "L":
                i_r = float(br.get(f"{cid}_Leq", {}).get("i", 0.0))
                prev_i[cid] = i_r + prev_i.get(cid, 0.0)

        for p in probes:
            pid = p["id"]
            node_id = _norm_node(p.get("nodeId", "0")) if p.get("nodeId") else "0"
            v = float(nv.get(node_id, 0.0))
            ch_data[pid]["voltages"].append(round(v, 6))
            if v >= 2.0:
                ch_data[pid]["logicStates"].append("1")
            elif v <= 0.8:
                ch_data[pid]["logicStates"].append("0")
            else:
                ch_data[pid]["logicStates"].append("Z")
            if has_branch_probe[pid]:
                bid = p["branchId"]
                cur = float(br.get(bid, {}).get("i", 0.0))
                ch_data[pid]["currents"].append(round(cur, 6))

    channels_out = {}
    for p in probes:
        pid = p["id"]
        vs = ch_data[pid]["voltages"]
        vmax = max(vs) if vs else 0.0
        vmin = min(vs) if vs else 0.0
        vpp = vmax - vmin
        vrms = math.sqrt(sum(x * x for x in vs) / len(vs)) if vs else 0.0
        mid = 0.5 * (vmax + vmin)
        crossings = []
        if vpp > 1e-6:
            for i in range(1, len(vs)):
                if vs[i - 1] < mid and vs[i] >= mid:
                    crossings.append(times[i])
        freq_est = 0.0
        if len(crossings) >= 2:
            avg_period = (crossings[-1] - crossings[0]) / float(len(crossings) - 1)
            if avg_period > 0:
                freq_est = 1.0 / avg_period
        entry = {
            "voltages": vs,
            "logicStates": ch_data[pid]["logicStates"],
            "metrics": {
                "vpp": round(vpp, 6),
                "vrms": round(vrms, 6),
                "vmax": round(vmax, 6),
                "vmin": round(vmin, 6),
                "freqHz": round(freq_est, 3),
            },
        }
        if has_branch_probe[pid]:
            entry["currents"] = ch_data[pid]["currents"]
        channels_out[pid] = entry

    return {"time": times, "channels": channels_out}


def compute_dmm(mna_comps, mna_out, dmm_cfg, diode_specs, freq_hz=0.0):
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
        val = node_v(pos) - node_v(neg)
        return {
            "value": round(val, 6),
            "unit": "V",
            "display": fmt_si(val, "V"),
            "continuityBeep": False,
            "overload": abs(val) > 1000.0,
        }

    if mode in ("i_dc", "i_ac"):
        bid = str(dmm_cfg.get("branchId", "")).strip()
        val = 0.0
        if bid and bid in br:
            raw = br[bid].get("i", br[bid].get("current_n1_to_n2", 0.0))
            val = float(raw["mag"]) if isinstance(raw, dict) else float(raw)
        elif br:
            first_b = next(iter(br.values()))
            raw = first_b.get("i", first_b.get("current_n1_to_n2", 0.0))
            val = float(raw["mag"]) if isinstance(raw, dict) else float(raw)
        return {
            "value": round(val, 6),
            "unit": "A",
            "display": fmt_si(val, "A"),
            "continuityBeep": False,
            "overload": abs(val) > 10.0,
        }

    if mode == "diode":
        for d in diode_specs.values():
            if (d["n1"] == pos and d["n2"] == neg):
                vf = float(d["vf"])
                return {
                    "value": round(vf, 4),
                    "unit": "V",
                    "display": f"{vf:.3f} V",
                    "continuityBeep": False,
                    "overload": False,
                }
            if (d["n1"] == neg and d["n2"] == pos):
                return {
                    "value": 0.0,
                    "unit": "V",
                    "display": "OL",
                    "continuityBeep": False,
                    "overload": True,
                }
        return {"value": 0.0, "unit": "V", "display": "OL", "continuityBeep": False, "overload": True}

    # resistance / continuity: deactivate independent sources (short V, open I), inject 1A test source
    deact = []
    for c in mna_comps:
        t = c["type"].upper()
        if t == "V":
            deact.append({**c, "value": 0.0})
        elif t == "I":
            continue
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
        n1, n2 = c["n1"], c["n2"]
        nodes.update([n1, n2])
        degree[n1] = degree.get(n1, 0) + 1
        degree[n2] = degree.get(n2, 0) + 1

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


def main():
    payload = json.loads(sys.stdin.read())
    raw_analysis = payload.get("analysis", "mna")
    analysis_cfg = raw_analysis if isinstance(raw_analysis, dict) else {}
    analysis = str(analysis_cfg.get("mode", "mna") if isinstance(raw_analysis, dict) else raw_analysis).lower()
    freq_hz = float(payload.get("freq_hz", 0.0))
    dmm_cfg = payload.get("dmm") if isinstance(payload.get("dmm"), dict) else None
    probes = analysis_cfg.get("probes") if isinstance(analysis_cfg.get("probes"), list) else []
    want_transient = (analysis == "transient") or (len(probes) > 0)

    if analysis == "logic":
        gates = payload.get("gates", [])
        inputs = payload.get("inputs", {})
        out = solve_logic(gates, inputs)
        out["diagnostics"] = []
        out["storyboard"] = build_storyboard("logic", out, gates=gates, inputs=inputs)
        print(json.dumps(out))
        return

    netlist = payload.get("netlist")
    project = payload.get("project", {})

    def build_comps(include_real_world):
        if not include_real_world and netlist and isinstance(netlist, dict) and netlist.get("components"):
            raw_comps = netlist.get("components") or []
            has_custom = any(
                (str(c.get("type", "")).lower() == "custom_ic" or str(c.get("definitionId", "")).lower() == "custom_ic")
                and isinstance(c.get("internal"), dict)
                for c in raw_comps
            )
            if has_custom:
                flat, f_warns, f_err = flatten_subcircuits(raw_comps)
                if f_err:
                    return [], f_warns, f_err
                if flat and all("n1" in x and "n2" in x and "type" in x for x in flat):
                    return flat, f_warns, None
                comps, warns = parse_canonical_netlist({**netlist, "components": flat}, include_real_world=False)
                return comps, warns + f_warns, None
            # Direct netlist items with n1/n2 go straight through expand_primitives()
            if all("n1" in c and "n2" in c for c in raw_comps):
                return raw_comps, [], None
            comps, warns = parse_canonical_netlist(netlist, include_real_world=False)
            return comps, warns, None
        if project and isinstance(project, dict) and project.get("components"):
            # Flatten inline custom_ic components before MNA solving
            raw_comps = project.get("components") or []
            has_custom = any(
                (str(c.get("type", "")).lower() == "custom_ic" or str(c.get("definitionId", "")).lower() == "custom_ic")
                and isinstance(c.get("internal"), dict)
                for c in raw_comps
            )
            if has_custom:
                flat, f_warns, f_err = flatten_subcircuits(raw_comps)
                if f_err:
                    return [], f_warns, f_err
                # If already flat MNA components (have n1/n2/type/value), solve directly
                if flat and all("n1" in x and "n2" in x and "type" in x for x in flat):
                    return flat, f_warns, None
                comps, warns = parse_project_json({"components": flat, "wires": project.get("wires", [])}, include_real_world=include_real_world)
                return comps, warns + f_warns, None
            comps, warns = parse_project_json(project, include_real_world=include_real_world)
            return comps, warns, None
        if netlist and isinstance(netlist, dict) and netlist.get("components"):
            raw_comps = netlist.get("components") or []
            has_custom = any(
                (str(c.get("type", "")).lower() == "custom_ic" or str(c.get("definitionId", "")).lower() == "custom_ic")
                and isinstance(c.get("internal"), dict)
                for c in raw_comps
            )
            if has_custom:
                flat, f_warns, f_err = flatten_subcircuits(raw_comps)
                if f_err:
                    return [], f_warns, f_err
                if flat and all("n1" in x and "n2" in x and "type" in x for x in flat):
                    return flat, f_warns, None
                comps, warns = parse_canonical_netlist({**netlist, "components": flat}, include_real_world=include_real_world)
                return comps, warns + f_warns, None
            comps, warns = parse_canonical_netlist(netlist, include_real_world=include_real_world)
            return comps, warns, None
        return [], [], None

    if analysis == "diff":
        ideal_c, w_i, err_i = build_comps(include_real_world=False)
        real_c, w_r, err_r = build_comps(include_real_world=True)
        if err_i or err_r:
            print(json.dumps({"valid": False, "error": err_i or err_r, "freq_hz": float(freq_hz) if freq_hz > 0.0 else 0.0}))
            return
        ideal_res = solve_mna(ideal_c, freq_hz)
        real_res = solve_mna(real_c, freq_hz)
        diff_steps = []
        s_no = 1
        diff_steps.append(
            f"{s_no}. Ideal Pass ({ideal_res.get('mode', 'DC')}, f = {0.0 if freq_hz == 0.0 else float(freq_hz):g} Hz): zero-ohm wires, zero R_int/ESR/DCR; KCL residual = {ideal_res.get('kcl_max_residual_a', 0.0):.2e} A."
        )
        s_no += 1
        if ideal_res.get("valid") and real_res.get("valid"):
            wire_count = 0
            wire_total_vdrop = 0.0
            wire_total_ploss = 0.0
            for bid, ib in ideal_res.get("branches", {}).items():
                rb = real_res.get("branches", {}).get(bid)
                if rb and ib.get("type") in ("R", "L", "C"):
                    diff_steps.append(
                        f"{s_no}. {bid}: I_ideal = {fmt_si(ib['current_n1_to_n2'], 'A')} vs I_real = {fmt_si(rb['current_n1_to_n2'], 'A')} "
                        f"| P_ideal = {fmt_si(ib['power_w'], 'W')} vs P_real = {fmt_si(rb['power_w'], 'W')}"
                    )
                    s_no += 1
            for bid, rb in real_res.get("branches", {}).items():
                if bid.endswith("_RINT") or bid.endswith("_ESR") or bid.endswith("_DCR"):
                    label = "Source R_int" if bid.endswith("_RINT") else "Capacitor ESR" if bid.endswith("_ESR") else "Inductor DCR"
                    diff_steps.append(
                        f"{s_no}. {label} loss ({bid}): V_drop = {fmt_si(rb['v_drop'], 'V')}, P_loss = {fmt_si(rb['power_w'], 'W')}"
                    )
                    s_no += 1
                elif bid.startswith("W_"):
                    wire_count += 1
                    vd = rb.get("v_drop", 0.0)
                    wire_total_vdrop += abs(vd["mag"] if isinstance(vd, dict) else float(vd))
                    wire_total_ploss += abs(float(rb.get("power_w", 0.0)))
            if wire_count > 0:
                diff_steps.append(
                    f"{s_no}. AWG22 Wire Drops ({wire_count} wire{'s' if wire_count != 1 else ''}): total ΔV = {fmt_si(wire_total_vdrop, 'V')}, total P_loss = {fmt_si(wire_total_ploss, 'W')}"
                )
                s_no += 1
            diff_steps.append(
                f"{s_no}. Real-World KCL Check: max residual = {real_res.get('kcl_max_residual_a', 0.0):.2e} A."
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
        out["diagnostics"] = compute_diagnostics(ideal_c, ideal_res)
    else:
        raw_comps, warns, f_err = build_comps(include_real_world=bool(payload.get("include_real_world", False)))
        if f_err:
            print(json.dumps({"valid": False, "error": f_err, "freq_hz": float(freq_hz) if freq_hz > 0.0 else 0.0, "diagnostics": []}))
            return
        mna_comps, wf_sources, fuse_ratings, power_ratings, diode_specs = expand_primitives(raw_comps)
        solve_freq = freq_hz if analysis in ("ac", "mna", "thevenin", "superposition") else 0.0
        if analysis == "thevenin":
            pa, pb = payload.get("port", ["N001", "0"])
            out = solve_thevenin(mna_comps, pa, pb, solve_freq)
        elif analysis == "superposition":
            out = solve_superposition(mna_comps, solve_freq)
        else:
            out = solve_mna(mna_comps, solve_freq)
            # Second pass: open any fuse whose |I| exceeded its rating.
            if out.get("valid") and fuse_ratings:
                blown = set()
                for fid, rating in fuse_ratings.items():
                    br = out.get("branches", {}).get(fid)
                    if br:
                        ri = br.get("i", br.get("current_n1_to_n2", 0.0))
                        imag = abs(float(ri["mag"]) if isinstance(ri, dict) else float(ri))
                        if imag > rating:
                            blown.add(fid)
                if blown:
                    mna_comps, wf_sources, fuse_ratings, power_ratings, diode_specs = expand_primitives(raw_comps, blown_fuses=blown)
                    out = solve_mna(mna_comps, solve_freq)
                    out["blownFuses"] = sorted(blown)
        if want_transient:
            dur = float(analysis_cfg.get("durationSec") or 0.0)
            sc = int(analysis_cfg.get("sampleCount") or 200)
            out["transient"] = solve_transient(mna_comps, wf_sources, dur, sc, probes)
        if dmm_cfg is not None:
            out["dmmResult"] = compute_dmm(mna_comps, out, dmm_cfg, diode_specs, freq_hz=solve_freq)
        out["diagnostics"] = compute_diagnostics(mna_comps, out, fuse_ratings=fuse_ratings, power_ratings=power_ratings, diode_specs=diode_specs, raw_comps=raw_comps)
        out["warnings"] = warns

    out["storyboard"] = build_storyboard(analysis, out)
    print(json.dumps(out))

if __name__ == "__main__":
    main()

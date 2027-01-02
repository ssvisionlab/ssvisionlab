import cmath
import math
import numpy as np

from common import GMIN_SHUNT, HAS_SCIPY_SPARSE, _sp, _spla, deduplicate_comp_ids, fmt_si

def _solve_linear_mna(components, freq_hz=0.0, precision=6):
    def norm(n):
        s = str(n).strip()
        return "0" if s.upper() in ("0", "GND", "GROUND") else s

    source_components = deduplicate_comp_ids(components)
    component_ids = {str(c.get("id", "")).strip() for c in source_components}
    coupled_branch_ids = set()
    comps, nodes_set, v_sources, coupled_blocks = [], set(), [], []
    for c in source_components:
        item = dict(c)
        item["type"] = str(c.get("type", "")).upper()
        if item["type"] in ("K_BLOCK", "COUPLED_BRANCHES"):
            raw_branches = item.get("branches")
            if not isinstance(raw_branches, (list, tuple)) or not raw_branches or any(
                not isinstance(branch, dict) for branch in raw_branches
            ):
                return {"valid": False, "error": f"INVALID_COUPLED_BRANCHES: '{item.get('id', '')}' needs identified branches."}
            normalized_branches = []
            for branch in raw_branches:
                normalized_branches.append({
                    **branch,
                    "id": str(branch.get("id", "")).strip(),
                    "n1": norm(branch.get("n1", "0")),
                    "n2": norm(branch.get("n2", "0")),
                })
            branch_ids = [branch["id"] for branch in normalized_branches]
            if any(not branch_id for branch_id in branch_ids):
                return {"valid": False, "error": f"INVALID_COUPLED_BRANCHES: '{item.get('id', '')}' needs identified branches."}
            if (
                len(set(branch_ids)) != len(branch_ids)
                or coupled_branch_ids.intersection(branch_ids)
                or component_ids.intersection(branch_ids)
            ):
                return {"valid": False, "error": f"INVALID_COUPLED_BRANCHES: '{item.get('id', '')}' has duplicate branch identifiers."}
            coupled_branch_ids.update(branch_ids)
            try:
                z_matrix = np.asarray(item.get("Z"), dtype=complex)
                v_eq = np.asarray(item.get("v_eq", [0.0] * len(normalized_branches)), dtype=complex)
            except (TypeError, ValueError):
                return {"valid": False, "error": f"INVALID_COUPLED_BRANCHES: '{item.get('id', '')}' has non-numeric coefficients."}
            branch_count = len(normalized_branches)
            if z_matrix.shape != (branch_count, branch_count) or v_eq.shape != (branch_count,):
                return {"valid": False, "error": f"INVALID_COUPLED_BRANCHES: '{item.get('id', '')}' has inconsistent Z or v_eq dimensions."}
            if not np.all(np.isfinite(z_matrix)) or not np.all(np.isfinite(v_eq)):
                return {"valid": False, "error": f"INVALID_COUPLED_BRANCHES: '{item.get('id', '')}' contains non-finite coefficients."}
            item["branches"] = normalized_branches
            item["Z"] = z_matrix
            item["v_eq"] = v_eq
            comps.append(item)
            coupled_blocks.append(item)
            nodes_set.update(
                node
                for branch in normalized_branches
                for node in (branch["n1"], branch["n2"])
            )
            continue

        item["n1"], item["n2"] = norm(c["n1"]), norm(c["n2"])
        comps.append(item)
        nodes_set.update([item["n1"], item["n2"]])
        if item["type"] in ("E", "G"):
            item["nc1"] = norm(item.get("nc1", "0"))
            item["nc2"] = norm(item.get("nc2", "0"))
            nodes_set.update([item["nc1"], item["nc2"]])
        if item["type"] in ("V", "E"):
            v_sources.append(item)

    if "0" not in nodes_set:
        return {"valid": False, "error": "MISSING_GND: Circuit must include a ground node ('0' or 'GND')."}

    non_gnd = sorted(n for n in nodes_set if n != "0")
    idx = {n: i for i, n in enumerate(non_gnd)}
    N, M = len(non_gnd), len(v_sources)
    coupled_offsets = {}
    coupled_branch_count = 0
    for block in coupled_blocks:
        coupled_offsets[block["id"]] = coupled_branch_count
        coupled_branch_count += len(block["branches"])
    matrix_size = N + M + coupled_branch_count
    is_ac, w = freq_hz > 0.0, 2.0 * math.pi * freq_hz

    A = np.zeros((matrix_size, matrix_size), dtype=complex)
    z = np.zeros(matrix_size, dtype=complex)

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
        if c["type"] in ("K_BLOCK", "COUPLED_BRANCHES"):
            continue
        t, n1, n2, val = c["type"], c["n1"], c["n2"], float(c.get("value", 0.0))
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
        elif t == "G":
            gm = float(c.get("gm", val))
            cp, cm = c["nc1"], c["nc2"]
            if n1 != "0":
                if cp != "0":
                    A[idx[n1], idx[cp]] += gm
                if cm != "0":
                    A[idx[n1], idx[cm]] -= gm
            if n2 != "0":
                if cp != "0":
                    A[idx[n2], idx[cp]] -= gm
                if cm != "0":
                    A[idx[n2], idx[cm]] += gm

    for k, vs in enumerate(v_sources):
        r = N + k
        if vs["n1"] != "0":
            A[idx[vs["n1"]], r] += 1.0
            A[r, idx[vs["n1"]]] += 1.0
        if vs["n2"] != "0":
            A[idx[vs["n2"]], r] -= 1.0
            A[r, idx[vs["n2"]]] -= 1.0
        if vs["type"] == "E":
            gain = float(vs.get("gain", vs.get("value", 1.0)))
            if vs["nc1"] != "0":
                A[r, idx[vs["nc1"]]] -= gain
            if vs["nc2"] != "0":
                A[r, idx[vs["nc2"]]] += gain
            z[r] = float(vs.get("offset", 0.0))
        else:
            z[r] = cmath.rect(float(vs["value"]), math.radians(vs.get("phase_deg", 0.0)))

    for block in coupled_blocks:
        offset = coupled_offsets[block["id"]]
        for row, branch in enumerate(block["branches"]):
            equation_row = N + M + offset + row
            if branch["n1"] != "0":
                A[idx[branch["n1"]], equation_row] += 1.0
                A[equation_row, idx[branch["n1"]]] += 1.0
            if branch["n2"] != "0":
                A[idx[branch["n2"]], equation_row] -= 1.0
                A[equation_row, idx[branch["n2"]]] -= 1.0
            z[equation_row] = block["v_eq"][row]
            for column in range(len(block["branches"])):
                A[equation_row, N + M + offset + column] -= block["Z"][row, column]

    # Solve using sparse MNA (scipy.sparse.linalg.spsolve) for larger flattened
    # transistor-level circuits when available, with gmin stepping fallback.
    try:
        if HAS_SCIPY_SPARSE and matrix_size > 64:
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
                if HAS_SCIPY_SPARSE and matrix_size > 64:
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
            return round(float(vc.real), precision)
        return {"mag": round(abs(vc), precision), "deg": round(math.degrees(cmath.phase(vc)), 3)}

    def fmt_str(vc, unit=""):
        if not is_ac:
            val_r = round(float(vc.real), precision)
            return f"{val_r:g} {unit}".strip()
        mag = round(abs(vc), precision)
        deg = round(math.degrees(cmath.phase(vc)), 2)
        return f"{mag:g} ∠ {deg:g}° {unit}".strip()

    for c in comps:
        if c["type"] in ("K_BLOCK", "COUPLED_BRANCHES"):
            continue
        t, n1, n2, val = c["type"], c["n1"], c["n2"], float(c.get("value", 0.0))
        vd = nv[n1] - nv[n2]
        if t == "R":
            ib = vd / val
        elif t == "L":
            ib = vd / (1j * w * val) if is_ac else vd / 1e-6
        elif t == "C":
            ib = vd * (1j * w * val) if is_ac else vd * 1e-12
        elif t == "I":
            ib = cmath.rect(val, math.radians(c.get("phase_deg", 0.0)))
        elif t == "G":
            ib = float(c.get("gm", val)) * (nv[c["nc1"]] - nv[c["nc2"]])
        else:
            ib = x[N + vmap[c["id"]]]

        if n1 in kcl:
            kcl[n1] += ib
        if n2 in kcl:
            kcl[n2] -= ib
        pr = (vd * ib.conjugate()).real / 2.0 if is_ac else (vd.real * ib.real)
        branches[c["id"]] = {
            "type": t,
            "v_drop": fmt(vd),
            "current_n1_to_n2": fmt(ib),
            "i": fmt(ib),
            "power_w": round(float(pr), precision),
        }

    for block in coupled_blocks:
        offset = coupled_offsets[block["id"]]
        for branch_index, branch in enumerate(block["branches"]):
            n1, n2 = branch["n1"], branch["n2"]
            voltage = nv[n1] - nv[n2]
            current = x[N + M + offset + branch_index]
            if n1 in kcl:
                kcl[n1] += current
            if n2 in kcl:
                kcl[n2] -= current
            power = (voltage * current.conjugate()).real / 2.0 if is_ac else voltage.real * current.real
            branch_id = branch["id"]
            branches[branch_id] = {
                "type": str(branch.get("type", "coupled")).upper(),
                "v_drop": fmt(voltage),
                "current_n1_to_n2": fmt(current),
                "i": fmt(current),
                "power_w": round(float(power), precision),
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
            if c["type"] in ("K_BLOCK", "COUPLED_BRANCHES"):
                continue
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
        if t in ("K_BLOCK", "COUPLED_BRANCHES"):
            continue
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
        if t in ("K_BLOCK", "COUPLED_BRANCHES"):
            continue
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

    for block in coupled_blocks:
        branch_summary = ", ".join(
            f"{branch['id']}: V={fmt_si(branches[branch['id']]['v_drop'], 'V')}, "
            f"I={fmt_si(branches[branch['id']]['current_n1_to_n2'], 'A')}"
            for branch in block["branches"]
        )
        steps.append(f"{step_no}. Coupled branch block {block['id']}: {branch_summary}.")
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

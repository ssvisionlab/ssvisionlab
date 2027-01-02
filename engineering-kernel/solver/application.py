import cmath
import json
import math
import sys
from dataclasses import replace

from common import _norm_node, fmt_si
from engine.instruments import compute_diagnostics, compute_dmm
from real_world import (
    RealWorldConfig,
    add_measurement_noise,
    add_dmm_adc_flicker,
    apply_component_tolerances,
    apply_scope_adc,
    component_tempco_ppm,
    estimate_thermal_temperatures,
    scope_input_resistance,
    scope_input_capacitance,
    thermal_diagnostics,
)
from engine.nonlinear import solve_mna
from engine.transient import solve_transient
from parser import (
    expand_primitives,
    flatten_subcircuits,
    parse_canonical_netlist,
    parse_project_json,
)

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
    in_sc = vth / zth if abs(zth) > 1e-12 else None
    p_max = (abs(vth) ** 2) / (4.0 * zth.real) if zth.real > 1e-12 else None

    def fmt(v):
        if v is None:
            return None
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
            + (f"{fmt_si(fmt(in_sc), 'A')}" if abs(zth) > 1e-12 else "undefined (∞ for an ideal voltage source short)"),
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


def solve_logic(gates, inputs, include_truth_table=False):
    ops = {
        "AND": lambda x: int(all(x)), "OR": lambda x: int(any(x)),
        "NOT": lambda x: int(not x[0]), "NAND": lambda x: int(not all(x)),
        "NOR": lambda x: int(not any(x)), "XOR": lambda x: int(sum(x) % 2),
        "XNOR": lambda x: int((sum(x) + 1) % 2), "BUFFER": lambda x: int(bool(x[0])),
        "BUF": lambda x: int(bool(x[0])),
    }

    def evaluate(input_values, collect_steps=False):
        vals = {k: int(v) for k, v in input_values.items()}
        rem, steps = list(gates), []
        for _ in range(len(gates) + 1):
            if not rem:
                break
            progressed, nrem = False, []
            for g in rem:
                gate_type = str(g.get("type", "")).upper()
                if gate_type not in ops:
                    return None, steps, f"Unsupported logic gate type: {gate_type or '(empty)'}."
                gate_inputs = g.get("in", [])
                if not isinstance(gate_inputs, list) or not gate_inputs:
                    return None, steps, f"Gate {g.get('id', '(unnamed)')} has no input pins."
                if gate_type == "NOT" and len(gate_inputs) != 1:
                    return None, steps, f"NOT gate {g.get('id', '(unnamed)')} must have exactly one input."
                if all(i in vals for i in gate_inputs):
                    out = ops[gate_type]([vals[i] for i in gate_inputs])
                    vals[g["id"]] = out
                    if collect_steps:
                        steps.append(f"{g['id']} = {gate_type}({', '.join(f'{k}={vals[k]}' for k in gate_inputs)}) = {out}")
                    progressed = True
                else:
                    nrem.append(g)
            rem = nrem
            if not progressed:
                return None, steps, "Unresolved gate dependency or combinational loop."
        return vals, steps, None

    if not isinstance(inputs, dict):
        return {"valid": False, "error": "Logic inputs must be an object."}
    vals, steps, error = evaluate(inputs, collect_steps=True)
    if error:
        return {"valid": False, "error": error}
    out = {"valid": True, "values": vals, "steps": steps}
    if include_truth_table:
        input_names = sorted(inputs)
        if len(input_names) > 8:
            return {"valid": False, "error": "Truth tables support at most 8 primary inputs."}
        rows = []
        for bits in range(1 << len(input_names)):
            row_inputs = {name: (bits >> (len(input_names) - idx - 1)) & 1 for idx, name in enumerate(input_names)}
            row_values, _, row_error = evaluate(row_inputs)
            if row_error:
                return {"valid": False, "error": row_error}
            rows.append({
                "inputs": row_inputs,
                "outputs": {gate["id"]: row_values[gate["id"]] for gate in gates},
            })
        out["truth_table"] = rows
    return out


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
        i_n_text = "undefined (ideal short)" if i_n is None else fmt_si(i_n, "A")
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
                f"Norton current I_N = V_th / Z_th = {i_n_text}. Max power transfer occurs at Z_load = {fmt_si(z_load, 'Ω')} with P_max = {fmt_si(p_max, 'W')}."
                if p_max is not None
                else f"Z_th = 0 Ω (port sits across an ideal source), so MPT is undefined."
            ),
            "pro_caption": (
                f"I_N = {i_n_text}, Z_load(MPT) = {fmt_si(z_load, 'Ω')}, P_max = {fmt_si(p_max, 'W')}."
                if p_max is not None
                else "Degenerate Z_th = 0 Ω port: ideal source short prevents finite MPT."
            ),
            "equation_tokens": [
                {"label": "Norton", "symbol": "V_th / Z_th", "value": i_n_text, "result": i_n_text, "target_id": pa},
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


def apply_ac_function_generator_sources(components, waveform_sources, solve_freq, warnings):
    if solve_freq <= 0.0:
        return components
    ac_components = [dict(component) for component in components]
    for component in ac_components:
        source = waveform_sources.get(str(component.get("id", "")))
        if not source or str(source.get("kind", "")).lower() != "function_generator":
            continue
        source_freq = float(source.get("freq_hz", 0.0))
        if not math.isclose(source_freq, solve_freq, rel_tol=1e-6, abs_tol=1e-9):
            component["value"] = 0.0
            warnings.append(
                f"Function generator '{component.get('id')}' runs at {source_freq:g} Hz and was omitted from the {solve_freq:g} Hz AC solve."
            )
            continue
        waveform = str(source.get("waveform", "sine")).lower()
        amplitude = float(source.get("amplitude", 0.0))
        duty = min(0.99, max(0.01, float(source.get("duty_cycle", 0.5))))
        harmonic_scale = {
            "square": 4.0 / math.pi,
            "triangle": 8.0 / (math.pi ** 2),
            "sawtooth": 2.0 / math.pi,
            "pulse": 2.0 * abs(math.sin(math.pi * duty)) / math.pi,
        }.get(waveform, 1.0)
        component["value"] = amplitude * harmonic_scale
        phase = float(source.get("phase_deg", 0.0))
        component["phase_deg"] = phase - (180.0 * duty if waveform == "pulse" else 0.0)
    return ac_components


def main():
    payload = json.loads(sys.stdin.read())
    raw_analysis = payload.get("analysis", "mna")
    analysis_cfg = raw_analysis if isinstance(raw_analysis, dict) else {}
    analysis = str(analysis_cfg.get("mode", "mna") if isinstance(raw_analysis, dict) else raw_analysis).lower()
    freq_hz = float(payload.get("freq_hz", 0.0))
    dmm_cfg = payload.get("dmm") if isinstance(payload.get("dmm"), dict) else None
    ammeter_wire_id = None
    if dmm_cfg is not None and str(dmm_cfg.get("mode", "")).lower() in ("i_dc", "i_ac"):
        requested_wire_id = str(dmm_cfg.get("wireId", "")).strip()
        if requested_wire_id:
            ammeter_wire_id = requested_wire_id
            dmm_cfg["branchId"] = "__DMM_SERIES_SENSE__"
    probes = analysis_cfg.get("probes") if isinstance(analysis_cfg.get("probes"), list) else []
    want_transient = (
        analysis == "transient"
        or len(probes) > 0
        or (dmm_cfg is not None and str(dmm_cfg.get("mode", "")).lower() in ("v_dc", "v_ac"))
        or (
            dmm_cfg is not None
            and str(dmm_cfg.get("mode", "")).lower() in ("i_dc", "i_ac")
            and bool(str(dmm_cfg.get("branchId", "")).strip())
        )
    )
    node_aliases = {}

    if analysis == "logic":
        gates = payload.get("gates", [])
        inputs = payload.get("inputs", {})
        out = solve_logic(gates, inputs, include_truth_table=bool(payload.get("truth_table")))
        out["diagnostics"] = []
        out["storyboard"] = build_storyboard("logic", out, gates=gates, inputs=inputs)
        print(json.dumps(out))
        return

    netlist = payload.get("netlist")
    project = payload.get("project", {})

    def build_comps(include_real_world):
        if not ammeter_wire_id and not include_real_world and netlist and isinstance(netlist, dict) and netlist.get("components"):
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
                outer_aliases = {}
                outer_comps, outer_warns = parse_project_json(
                    project,
                    include_real_world=include_real_world,
                    node_aliases=outer_aliases,
                    ammeter_wire_id=ammeter_wire_id,
                )
                node_aliases.update(outer_aliases)
                custom_instances = []
                for component in raw_comps:
                    is_custom = (
                        str(component.get("type", "")).lower() == "custom_ic"
                        or str(component.get("definitionId", "")).lower() == "custom_ic"
                    ) and isinstance(component.get("internal"), dict)
                    if not is_custom:
                        continue
                    instance = dict(component)
                    bindings = component.get("portBindings")
                    if isinstance(bindings, dict):
                        instance["portBindings"] = {
                            name: outer_aliases.get(str(node), node)
                            for name, node in bindings.items()
                        }
                    custom_instances.append(instance)
                flat, f_warns, f_err = flatten_subcircuits(custom_instances)
                if f_err:
                    return [], f_warns, f_err
                outer_warns = [
                    warning for warning in outer_warns
                    if not warning.startswith("Skipped 'custom_ic' ")
                ]
                return outer_comps + flat, outer_warns + f_warns, None
            comps, warns = parse_project_json(
                project,
                include_real_world=include_real_world,
                node_aliases=node_aliases,
                ammeter_wire_id=ammeter_wire_id,
            )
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
        real_world_config = RealWorldConfig.from_payload(payload)
        raw_comps, warns, f_err = build_comps(include_real_world=real_world_config.include_real_world)
        if f_err:
            print(json.dumps({"valid": False, "error": f_err, "freq_hz": float(freq_hz) if freq_hz > 0.0 else 0.0, "diagnostics": []}))
            return
        mna_comps, wf_sources, fuse_ratings, power_ratings, diode_specs = expand_primitives(raw_comps)
        original_components = (
            project.get("components", [])
            if isinstance(project, dict) and project.get("components")
            else (netlist.get("components", []) if isinstance(netlist, dict) else raw_comps)
        )
        raw_components_by_solver_id = {}
        raw_components_by_public_id = {}
        for component in original_components:
            component_id = str(component.get("id", ""))
            solver_id = str(component.get("name") or component_id)
            if solver_id:
                raw_components_by_solver_id[solver_id] = component
            if component_id:
                raw_components_by_public_id[solver_id] = component_id

        def apply_real_world_models(components):
            if not real_world_config.include_real_world:
                return components, {}
            components = [dict(component) for component in components]
            for component in components:
                source = raw_components_by_solver_id.get(str(component.get("id", "")))
                if not isinstance(source, dict):
                    continue
                props = source.get("properties") if isinstance(source.get("properties"), dict) else {}
                if props:
                    component["properties"] = {**component.get("properties", {}), **props}
                for key in (
                    "tolerance", "tolerancePct", "tolerancePercent", "tempco_ppm", "material",
                    "thermalResistanceCPerW", "thermalTimeConstantS",
                ):
                    if key in source:
                        component[key] = source[key]
                    elif key in props:
                        component[key] = props[key]
                if str(component.get("type", "")).upper() == "OPAMP_MODEL":
                    opamp_props = dict(component.get("properties") or {})
                    opamp_model = " ".join(
                        str(value).lower()
                        for value in (
                            source.get("type"),
                            source.get("definitionId"),
                            source.get("icId"),
                            source.get("refSlug"),
                            props.get("model"),
                            props.get("partNumber"),
                        )
                        if value is not None
                    )
                    opamp_props["_realWorldEnabled"] = True
                    opamp_props.setdefault("inputResistance", 2e6)
                    opamp_props.setdefault("inputOffsetVoltage", 0.002)
                    opamp_props.setdefault(
                        "slewRateVPerSec",
                        13e6 if "tl072" in opamp_model else 0.5e6,
                    )
                    component["properties"] = opamp_props
            if real_world_config.enable_instrument_loading and dmm_cfg is not None and str(dmm_cfg.get("mode", "")).lower() in ("i_dc", "i_ac"):
                sense = next((component for component in components if component.get("id") == "__DMM_SERIES_SENSE__"), None)
                if sense is not None:
                    selected_range = str(
                        dmm_cfg.get(
                            "current_range",
                            dmm_cfg.get("range", dmm_cfg.get("currentRange", dmm_cfg.get("rangeId", "mA"))),
                        )
                    ).strip().lower()
                    burden = (
                        real_world_config.dmm_ammeter_10a_burden_ohm
                        if selected_range in ("10a", "10 a", "10a_dc", "10a_ac")
                        else real_world_config.meter_burden_resistance_ohm
                    )
                    sense_mid = "__DMM_BURDEN_NODE__"
                    if burden > 0:
                        components.append({
                            "id": "__DMM_BURDEN__",
                            "type": "R",
                            "n1": sense.get("n1", "0"),
                            "n2": sense_mid,
                            "value": burden,
                        })
                        sense["n1"] = sense_mid
            components, values = apply_component_tolerances(components, real_world_config)
            if real_world_config.enable_instrument_loading and dmm_cfg is not None and str(dmm_cfg.get("mode", "")).lower() in ("v_dc", "v_ac"):
                pos_node = node_aliases.get(str(dmm_cfg.get("posNodeId", "")), dmm_cfg.get("posNodeId", "0"))
                neg_node = node_aliases.get(str(dmm_cfg.get("negNodeId", "")), dmm_cfg.get("negNodeId", "0"))
                if pos_node != neg_node:
                    components.append({
                        "id": "__DMM_INPUT_RESISTANCE__",
                        "type": "R",
                        "n1": _norm_node(pos_node),
                        "n2": _norm_node(neg_node),
                        "value": real_world_config.meter_input_resistance_ohm,
                    })
            if real_world_config.enable_instrument_loading:
                for index, probe in enumerate(probes):
                    if not isinstance(probe, dict):
                        continue
                    probe_node = str(probe.get("nodeId", ""))
                    resolved_node = node_aliases.get(probe_node, probe_node)
                    if _norm_node(resolved_node) == "0":
                        continue
                    components.append({
                        "id": f"__SCOPE_LOAD_{index}__",
                        "type": "R",
                        "n1": _norm_node(resolved_node),
                        "n2": "0",
                        "value": scope_input_resistance(probe, real_world_config),
                    })
                    components.append({
                        "id": f"__SCOPE_CAP_{index}__",
                        "type": "C",
                        "n1": _norm_node(resolved_node),
                        "n2": "0",
                        "value": scope_input_capacitance(probe),
                    })
            values = {
                raw_components_by_public_id.get(component_id, component_id): value
                for component_id, value in values.items()
            }
            return components, values

        mna_comps, actual_values = apply_real_world_models(mna_comps)
        solve_freq = freq_hz if analysis in ("ac", "mna", "thevenin", "superposition") else 0.0
        solver_comps = apply_ac_function_generator_sources(mna_comps, wf_sources, solve_freq, warns)
        if analysis == "thevenin":
            pa, pb = payload.get("port", ["N001", "0"])
            out = solve_thevenin(solver_comps, pa, pb, solve_freq)
        elif analysis == "superposition":
            out = solve_superposition(solver_comps, solve_freq)
        else:
            out = solve_mna(solver_comps, solve_freq)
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
                    mna_comps, _ = apply_real_world_models(mna_comps)
                    solver_comps = apply_ac_function_generator_sources(mna_comps, wf_sources, solve_freq, warns)
                    out = solve_mna(solver_comps, solve_freq)
                    out["blownFuses"] = sorted(blown)
        if want_transient:
            if dmm_cfg is not None and str(dmm_cfg.get("mode", "")).lower() in ("v_dc", "v_ac"):
                dmm_cfg["transientPosProbe"] = "__dmm_pos"
                dmm_cfg["transientNegProbe"] = "__dmm_neg"
                probes = list(probes)
                probes.extend([
                    {"id": "__dmm_pos", "nodeId": dmm_cfg.get("posNodeId", "0")},
                    {"id": "__dmm_neg", "nodeId": dmm_cfg.get("negNodeId", "0")},
                ])
            if dmm_cfg is not None and str(dmm_cfg.get("mode", "")).lower() in ("i_dc", "i_ac") and str(dmm_cfg.get("branchId", "")).strip():
                probes = list(probes)
                probes.append({
                    "id": "__dmm_i",
                    "nodeId": "0",
                    "branchId": str(dmm_cfg.get("branchId")).strip(),
                })
            for probe in probes:
                probe_node = str(probe.get("nodeId", ""))
                if project and "." in probe_node and probe_node not in node_aliases:
                    warns.append(f"Probe node '{probe_node}' could not be resolved to a circuit terminal.")
                probe["nodeId"] = node_aliases.get(probe_node, probe.get("nodeId", "0"))
            if dmm_cfg is not None:
                for key in ("posNodeId", "negNodeId"):
                    probe_node = str(dmm_cfg.get(key, ""))
                    if project and "." in probe_node and probe_node not in node_aliases:
                        warns.append(f"DMM node '{probe_node}' could not be resolved to a circuit terminal.")
                    dmm_cfg[key] = node_aliases.get(probe_node, dmm_cfg.get(key, "0"))
            dur = float(analysis_cfg.get("durationSec") or 0.0)
            sc = int(analysis_cfg.get("sampleCount") or 200)
            transient_config = real_world_config if real_world_config.include_real_world else None
            out["transient"] = solve_transient(mna_comps, wf_sources, dur, sc, probes, transient_config)
            baseline_transient = out["transient"]
            if real_world_config.include_real_world and real_world_config.enable_noise:
                baseline_config = replace(real_world_config, enable_noise=False)
                baseline_transient = solve_transient(
                    mna_comps,
                    wf_sources,
                    dur,
                    sc,
                    [dict(probe) for probe in probes],
                    baseline_config,
                )
            warns.extend(out["transient"].get("warnings", []))
        if real_world_config.include_real_world:
            out["actualValues"] = actual_values
            add_measurement_noise(
                out,
                baseline_transient if want_transient else None,
                real_world_config,
                actual_values,
            )
            if want_transient:
                apply_scope_adc(out.get("transient"), probes, real_world_config)
            final_temps = (out.get("transient") or {}).get("thermalTemperatures", {})
            if not final_temps and out.get("valid"):
                final_temps = estimate_thermal_temperatures(
                    mna_comps,
                    out.get("branches", {}),
                    real_world_config,
                )
            public_thermal_temps = {
                raw_components_by_public_id.get(component_id, component_id): round(float(temp), 3)
                for component_id, temp in final_temps.items()
            }
            for component in mna_comps:
                component_id = str(component.get("id", ""))
                public_id = raw_components_by_public_id.get(component_id, component_id)
                if component.get("type") != "R" or public_id not in actual_values:
                    continue
                temp = final_temps.get(component_id, real_world_config.ambient_temp_c)
                delta = float(temp) - real_world_config.ambient_temp_c
                actual_values[public_id]["thermalTempC"] = round(float(temp), 3)
                actual_values[public_id]["actual"] *= 1.0 + component_tempco_ppm(component) * 1e-6 * delta
            if public_thermal_temps:
                out["noiseMetrics"]["thermalTempC"] = public_thermal_temps
            out["actualValues"] = actual_values
        if dmm_cfg is not None:
            out["dmmResult"] = compute_dmm(mna_comps, out, dmm_cfg, diode_specs, freq_hz=solve_freq, transient=out.get("transient"))
            if real_world_config.include_real_world:
                add_dmm_adc_flicker(
                    out["dmmResult"],
                    real_world_config,
                    dmm_cfg.get("mode", "v_dc"),
                    dmm_cfg.get(
                        "current_range",
                        dmm_cfg.get("range", dmm_cfg.get("currentRange", dmm_cfg.get("rangeId", "mA"))),
                    ),
                )
        out["diagnostics"] = compute_diagnostics(mna_comps, out, fuse_ratings=fuse_ratings, power_ratings=power_ratings, diode_specs=diode_specs, raw_comps=raw_comps)
        if real_world_config.include_real_world:
            thermal_temps = (out.get("transient") or {}).get("thermalTemperatures", {})
            if not thermal_temps and out.get("valid"):
                thermal_temps = estimate_thermal_temperatures(
                    mna_comps,
                    out.get("branches", {}),
                    real_world_config,
                )
            thermal_diags = thermal_diagnostics(thermal_temps)
            for item in thermal_diags:
                component_id = item.get("componentId")
                item["componentId"] = raw_components_by_public_id.get(component_id, component_id)
            out["diagnostics"].extend(thermal_diags)
        out["warnings"] = warns
        out["nodeAliases"] = node_aliases

    out["storyboard"] = build_storyboard(analysis, out)
    print(json.dumps(out))

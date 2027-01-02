import math

from common import _norm_node, eval_waveform
from devices.base import StepContext, terminal_nodes
from engine.nonlinear import commit_device_states, solve_mna
from real_world import (
    apply_switch_bounce,
    apply_temperature_to_resistors,
    build_transient_noise_sources,
    update_thermal_temperatures,
)

def solve_transient(mna_comps, waveform_sources, duration_sec, sample_count, probes, real_world_config=None):
    """Backward-Euler transient solver returning CRO / Logic Analyzer waveforms & metrics."""
    n_samples = max(2, min(2000, int(sample_count or 200)))
    if not duration_sec or duration_sec <= 0.0:
        min_freq = min((float(s.get("freq_hz", 1000.0)) for s in waveform_sources.values() if float(s.get("freq_hz", 0.0)) > 0), default=1000.0)
        duration_sec = 3.0 / max(1e-3, min_freq)
    dt = duration_sec / float(n_samples - 1)

    times = [round(i * dt, 9) for i in range(n_samples)]
    prev_v = {}
    prev_i = {}
    behavioral_states = {}
    last_valid_node_voltages = {}
    failed_steps = []
    max_kcl_residual_a = 0.0
    branch_currents = {}
    temperatures = {
        str(component.get("id", "")): real_world_config.ambient_temp_c
        for component in mna_comps
        if str(component.get("type", "")).upper() == "R" and real_world_config
    }
    noise_rngs = {}
    previous_branches = {}

    if not probes:
        # Auto-probe all non-ground nodes from components
        seen_nodes = set()
        for c in mna_comps:
            for nn in terminal_nodes(c):
                if nn != "0":
                    seen_nodes.add(nn)
        probes = [{"id": f"CH_{n}", "nodeId": n} for n in sorted(seen_nodes)[:4]]

    ch_data = {p["id"]: {"voltages": [], "currents": [], "logicStates": []} for p in probes}
    has_branch_probe = {p["id"]: bool(p.get("branchId")) for p in probes}
    precision = 12 if real_world_config and real_world_config.include_real_world and real_world_config.enable_noise else 6

    for step_index, t in enumerate(times):
        step_comps = []
        for c in mna_comps:
            cid = c["id"]
            ctype = c["type"].upper()
            if cid in waveform_sources:
                step_comps.append({**c, "type": "V", "value": eval_waveform(waveform_sources[cid], t)})
            elif (
                c.get("real_world_ripple")
                and real_world_config
                and real_world_config.include_real_world
                and real_world_config.enable_noise
            ):
                ripple = 0.001 * math.sin(
                    2.0 * math.pi * 2.0 * real_world_config.mains_freq_hz * t
                )
                step_comps.append({**c, "value": float(c.get("value", 0.0)) + ripple})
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

        step_comps = apply_switch_bounce(step_comps, t, real_world_config)
        step_comps = apply_temperature_to_resistors(step_comps, temperatures, real_world_config)
        noise_components = apply_temperature_to_resistors(mna_comps, temperatures, real_world_config)
        step_comps.extend(build_transient_noise_sources(
            noise_components,
            real_world_config,
            t,
            dt,
            temperatures,
            noise_rngs,
            previous_branches,
            probes,
        ))

        context = StepContext(mode="transient", t=t, dt=dt, freq_hz=0.0)
        res = solve_mna(
            step_comps,
            freq_hz=0.0,
            initial_states=behavioral_states,
            context=context,
        )
        if res.get("valid"):
            nv = res.get("nodeVoltages", {})
            br = res.get("branches", {})
            max_kcl_residual_a = max(
                max_kcl_residual_a,
                float(res.get("kcl_max_residual_a", 0.0)),
            )
            behavioral_states = commit_device_states(
                mna_comps,
                res.get("behavioralStates", {}),
                behavioral_states,
                nv,
                br,
                context,
            )
            last_valid_node_voltages = nv
            previous_branches = br
            update_thermal_temperatures(
                mna_comps,
                br,
                temperatures,
                dt,
                real_world_config,
            )
        else:
            failed_steps.append({
                "index": step_index,
                "timeSec": t,
                "error": str(res.get("error", "Transient solve failed.")),
            })
            nv = last_valid_node_voltages
            br = {}

        branch_ids = set(branch_currents) | set(br)
        for branch_id in branch_ids:
            samples = branch_currents.setdefault(branch_id, [0.0] * step_index)
            samples.append(float(br.get(branch_id, {}).get("i", 0.0)))

        # Update capacitor/inductor companion states
        for c in mna_comps:
            cid = c["id"]
            ctype = c["type"].upper()
            if ctype == "C":
                v1 = float(nv.get(c["n1"], 0.0))
                v2 = float(nv.get(c["n2"], 0.0))
                prev_v[cid] = v1 - v2
            elif ctype == "L":
                i_r = float(br.get(f"{cid}_Leq", {}).get("i", 0.0))
                prev_i[cid] = i_r + prev_i.get(cid, 0.0)

        for p in probes:
            pid = p["id"]
            node_id = _norm_node(p.get("nodeId", "0")) if p.get("nodeId") else "0"
            v = float(nv.get(node_id, 0.0))
            ch_data[pid]["voltages"].append(round(v, precision))
            if v >= 2.0:
                ch_data[pid]["logicStates"].append("1")
            elif v <= 0.8:
                ch_data[pid]["logicStates"].append("0")
            else:
                ch_data[pid]["logicStates"].append("Z")
            if has_branch_probe[pid]:
                bid = p["branchId"]
                cur = float(br.get(bid, {}).get("i", 0.0))
                ch_data[pid]["currents"].append(round(cur, precision))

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

    warnings = []
    if failed_steps:
        first = failed_steps[0]
        warnings.append(
            f"Transient solve failed at {len(failed_steps)} of {n_samples} sample(s); "
            f"held the last converged sample when available. First failure at "
            f"{first['timeSec']:.9g}s: {first['error']}"
        )
    return {
        "time": times,
        "channels": channels_out,
        "branchCurrents": branch_currents,
        "failedSteps": failed_steps,
        "warnings": warnings,
        "kcl_max_residual_a": max_kcl_residual_a,
        "thermalTemperatures": temperatures,
    }

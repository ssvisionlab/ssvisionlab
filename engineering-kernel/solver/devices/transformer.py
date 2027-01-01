import math

import numpy as np

from devices.base import prop_float


class TransformerDevice:
    supports_ac = True

    @staticmethod
    def initial_state(component):
        branches = component.get("branches") or []
        return {"i_prev": {branch["id"]: 0.0 for branch in branches}}

    @staticmethod
    def equivalents(component, iter_state, committed_state, node_voltages, ctx):
        branches = component.get("branches") or []
        if len(branches) != 2:
            raise ValueError(f"Transformer '{component.get('id', '')}' requires exactly two winding branches.")
        lp = max(1e-12, prop_float(component, ("primaryInductance", "primary_inductance", "lp", "Lp"), 4.0))
        ls = max(1e-12, prop_float(component, ("secondaryInductance", "secondary_inductance", "ls", "Ls"), 1.0))
        coupling = min(1.0, max(-1.0, prop_float(component, ("coupling", "couplingCoefficient", "k"), 0.999)))
        mutual = coupling * math.sqrt(lp * ls)
        winding_rp = max(0.0, prop_float(component, ("primaryResistance", "primary_resistance", "rp"), 0.0))
        winding_rs = max(0.0, prop_float(component, ("secondaryResistance", "secondary_resistance", "rs"), 0.0))

        inductance = np.array([[lp, mutual], [mutual, ls]], dtype=complex)
        resistance = np.diag([winding_rp, winding_rs]).astype(complex)
        if ctx.mode == "ac":
            impedance = resistance + (2j * math.pi * ctx.freq_hz) * inductance
            rhs = np.zeros(2, dtype=complex)
        elif ctx.mode == "transient":
            dt = max(1e-15, ctx.dt)
            impedance = resistance + inductance / dt
            previous = committed_state.get("i_prev", {}) if isinstance(committed_state, dict) else {}
            prior_currents = np.array([float(previous.get(branch["id"], 0.0)) for branch in branches])
            rhs = -(inductance @ prior_currents) / dt
        else:
            impedance = resistance
            rhs = np.zeros(2, dtype=complex)

        return [{
            "id": component["id"],
            "type": "COUPLED_BRANCHES",
            "branches": branches,
            "Z": impedance,
            "v_eq": rhs,
        }]

    @staticmethod
    def update_state(component, iter_state, committed_state, node_voltages, branches, ctx):
        return iter_state

    @staticmethod
    def commit_step(component, iter_state, committed_state, node_voltages, branches, ctx):
        next_state = dict(iter_state) if isinstance(iter_state, dict) else {}
        previous = dict(next_state.get("i_prev", {}))
        for winding in component.get("branches") or []:
            branch_result = branches.get(winding["id"], {})
            raw_current = branch_result.get("i", branch_result.get("current_n1_to_n2", 0.0))
            previous[winding["id"]] = float(raw_current["mag"]) if isinstance(raw_current, dict) else float(raw_current)
        next_state["i_prev"] = previous
        return next_state

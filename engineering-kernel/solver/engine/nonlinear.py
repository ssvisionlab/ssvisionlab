from devices.base import StepContext, _node_voltage, commit_device_state
from engine.mna import _solve_linear_mna
from registry import get_device_model


def _behavioral_equivalents(component, state, node_voltages):
    model = get_device_model(component.get("type"))
    if model is None:
        return [component]
    ctx = StepContext("dc")
    return model.equivalents(component, state, state, node_voltages, ctx)


def _updated_behavioral_state(component, current_state, node_voltages, branches):
    model = get_device_model(component.get("type"))
    if model is None:
        return current_state
    ctx = StepContext("dc")
    return model.update_state(component, current_state, current_state, node_voltages, branches, ctx)


def solve_mna(components, freq_hz=0.0, initial_states=None, context=None):
    modeled = []
    for component in components:
        model = get_device_model(component.get("type"))
        if model is not None:
            modeled.append((component, model))
    if not modeled:
        precision = 12 if any(str(component.get("id", "")).startswith("__RW_") for component in components) else 6
        return _solve_linear_mna(components, freq_hz, precision=precision)
    context = context or StepContext(
        mode="ac" if freq_hz > 0.0 else "dc",
        freq_hz=float(freq_hz),
    )
    if freq_hz > 0.0 and any(not getattr(model, "supports_ac", False) for _, model in modeled):
        return {
            "valid": False,
            "error": "NONLINEAR_AC_UNSUPPORTED: Use transient analysis for circuits containing behavioral semiconductor or logic devices.",
        }

    initial_states = initial_states if isinstance(initial_states, dict) else {}
    committed_states = {
        component["id"]: initial_states.get(
            component["id"],
            model.initial_state(component),
        )
        for component, model in modeled
    }
    states = dict(committed_states)
    previous_voltages = {}
    for _ in range(40):
        linear_components = []
        for component in components:
            model = get_device_model(component.get("type"))
            if model is not None:
                linear_components.extend(
                    model.equivalents(
                        component,
                        states.get(component["id"]),
                        committed_states.get(component["id"]),
                        previous_voltages,
                        context,
                    )
                )
            else:
                linear_components.append(component)

        linear_freq_hz = freq_hz if context.mode == "ac" else 0.0
        precision = 12 if any(str(component.get("id", "")).startswith("__RW_") for component in linear_components) else 6
        result = _solve_linear_mna(linear_components, freq_hz=linear_freq_hz, precision=precision)
        if not result.get("valid"):
            return result
        node_voltages = result.get("nodeVoltages", {})
        next_states = {
            component["id"]: model.update_state(
                component,
                states.get(component["id"]),
                committed_states.get(component["id"]),
                node_voltages,
                result.get("branches", {}),
                context,
            )
            for component, model in modeled
        }
        delta = max(
            (
                abs(_node_voltage(node_voltages, key) - _node_voltage(previous_voltages, key))
                for key in set(node_voltages) | set(previous_voltages)
            ),
            default=0.0,
        )
        stable = all(next_states[key] == states.get(key) for key in next_states)
        if stable and delta < 1e-5:
            result["behavioralModelsConverged"] = True
            result["behavioralStates"] = next_states
            return result
        states = next_states
        previous_voltages = node_voltages

    return {
        "valid": False,
        "error": "NONLINEAR_NOT_CONVERGED: Behavioral device operating point did not settle. Check for an unstable feedback loop or conflicting ideal sources.",
    }


def commit_device_states(components, iter_states, committed_states, node_voltages, branches, context):
    next_committed = dict(committed_states or {})
    for component in components:
        model = get_device_model(component.get("type"))
        if model is None:
            continue
        component_id = component.get("id")
        next_committed[component_id] = commit_device_state(
            model,
            component,
            (iter_states or {}).get(component_id),
            (committed_states or {}).get(component_id, model.initial_state(component)),
            node_voltages,
            branches,
            context,
        )
    return next_committed

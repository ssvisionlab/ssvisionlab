import math
import re


UNIT_MULT = {
    "p": 1e-12, "n": 1e-9, "u": 1e-6, "µ": 1e-6, "m": 1e-3,
    "": 1.0, "k": 1e3, "K": 1e3, "M": 1e6, "G": 1e9,
}
MAX_SUBCIRCUIT_DEPTH = 10
GMIN_SHUNT = 1e-12

try:
    import scipy.sparse as _sp
    import scipy.sparse.linalg as _spla
    HAS_SCIPY_SPARSE = True
except Exception:
    HAS_SCIPY_SPARSE = False
    _sp = None
    _spla = None


def parse_eng(val, default=0.0):
    if val is None:
        return default
    if isinstance(val, (int, float)):
        return float(val)
    match = re.match(r"^([+-]?\d*\.?\d+(?:[eE][+-]?\d+)?)\s*([pnuµmkKMG]?)", str(val).strip())
    if not match:
        return default
    return float(match.group(1)) * UNIT_MULT.get(match.group(2), 1.0)


def fmt_si(val, unit):
    if isinstance(val, dict):
        return f"{val['mag']:g} ∠ {val['deg']:g}° {unit}".strip()
    value = float(val)
    absolute = abs(value)
    if absolute == 0.0:
        return f"0 {unit}"
    if unit == "A":
        if absolute >= 1.0:
            return f"{value:.4f} A"
        if absolute >= 1e-3:
            return f"{value * 1e3:.3f} mA"
        return f"{value * 1e6:.2f} µA"
    if unit == "W":
        if absolute >= 1.0:
            return f"{value:.4f} W"
        if absolute >= 1e-3:
            return f"{value * 1e3:.3f} mW"
        return f"{value * 1e6:.2f} µW"
    if unit == "V":
        if absolute >= 1.0:
            return f"{value:.4f} V"
        if absolute >= 1e-3:
            return f"{value * 1e3:.3f} mV"
        return f"{value * 1e6:.2f} µV"
    if unit == "Ω":
        if absolute >= 1e6:
            return f"{value / 1e6:.3f} MΩ"
        if absolute >= 1e3:
            return f"{value / 1e3:.3f} kΩ"
        return f"{value:.3f} Ω"
    return f"{value:g} {unit}".strip()


def deduplicate_comp_ids(components):
    seen = set()
    type_counts = {}
    out = []
    generic_names = {
        "resistor", "capacitor", "inductor", "dc voltage source",
        "ac voltage source", "battery", "dc current source", "ac current source",
    }
    prefix_map = {"R": "R", "C": "C", "L": "L", "V": "V", "I": "I"}
    for component in components:
        item = dict(component)
        kind = str(item.get("type", "")).upper()
        raw_id = str(item.get("id", "")).strip()
        is_generic = not raw_id or raw_id.lower() in generic_names or raw_id in seen
        if is_generic:
            prefix = prefix_map.get(kind, kind or "X")
            index = type_counts.get(prefix, 0) + 1
            while f"{prefix}{index}" in seen:
                index += 1
            type_counts[prefix] = index
            item["id"] = f"{prefix}{index}"
        seen.add(item["id"])
        out.append(item)
    return out


def _norm_node(value):
    text = str(value).strip()
    return "0" if text.upper() in ("0", "GND", "GROUND") else text


def _props(component):
    value = component.get("properties")
    return value if isinstance(value, dict) else {}


def _fault(component):
    value = _props(component).get("fault", component.get("fault", "none"))
    return str(value or "none").strip().lower().replace("-", "_").replace(" ", "_")


def fault_resistance(fault, healthy, short=0.01):
    if fault in ("open", "dead", "blown", "broken"):
        return 1e12
    if fault in ("short", "ds_short", "be_short", "bc_short", "ce_short", "gate_short"):
        return short
    return healthy


def _float_val(component, *keys, default=0.0):
    props = _props(component)
    for key in keys:
        if key in component and component[key] is not None:
            return parse_eng(component[key], default)
        if key in props and props[key] is not None:
            return parse_eng(props[key], default)
    return default


def _bool_val(component, *keys, default=False):
    props = _props(component)
    for key in keys:
        value = component.get(key, props.get(key))
        if isinstance(value, bool):
            return value
        if isinstance(value, (int, float)):
            return value != 0
        if isinstance(value, str):
            normalized = value.strip().lower()
            if normalized in ("true", "1", "on", "closed", "yes"):
                return True
            if normalized in ("false", "0", "off", "open", "no"):
                return False
    return default


def _node_voltage(node_voltages, node):
    value = node_voltages.get(str(node), 0.0)
    return float(value["mag"]) if isinstance(value, dict) else float(value)


def eval_waveform(spec, t):
    """Evaluate voltage of function_generator, digital_clock, or logic_toggle at time t."""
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
        cycle = ((t * freq) + (phase_deg / 360.0)) % 1.0
        return v_high if cycle < duty else v_low

    waveform = str(spec.get("waveform", "sine")).lower()
    amplitude = float(spec.get("amplitude", 5.0))
    frequency = max(1e-6, float(spec.get("freq_hz", 1000.0)))
    offset = float(spec.get("dc_offset", 0.0))
    phase_deg = float(spec.get("phase_deg", 0.0))
    duty = min(0.99, max(0.01, float(spec.get("duty_cycle", 0.5))))
    cycle = ((t * frequency) + (phase_deg / 360.0)) % 1.0

    if waveform == "square":
        value = amplitude if cycle < 0.5 else -amplitude
    elif waveform == "pulse":
        value = amplitude if cycle < duty else 0.0
    elif waveform == "triangle":
        if cycle < 0.25:
            value = 4.0 * cycle * amplitude
        elif cycle < 0.75:
            value = (2.0 - 4.0 * cycle) * amplitude
        else:
            value = (4.0 * cycle - 4.0) * amplitude
    elif waveform == "sawtooth":
        value = amplitude * (2.0 * cycle - 1.0)
    else:
        value = amplitude * math.sin(2.0 * math.pi * cycle)
    return offset + value


def __getattr__(name):
    if name == "RealWorldConfig":
        from real_world import RealWorldConfig

        return RealWorldConfig
    raise AttributeError(name)

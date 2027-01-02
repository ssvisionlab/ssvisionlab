"""Whitelisted behavior_key -> BasePrimitive registry for SSVISIONLAB."""

from importlib import import_module
from typing import Dict, Tuple

from primitives.base import BasePrimitive

PRIMITIVE_REGISTRY: Dict[str, Tuple[str, str]] = {
    "resistor": ("primitives.resistor", "ResistorPrimitive"),
    "potentiometer": ("primitives.resistor", "PotentiometerPrimitive"),
    "fuse": ("primitives.resistor", "FusePrimitive"),
    "capacitor": ("primitives.capacitor", "CapacitorPrimitive"),
    "inductor": ("primitives.inductor", "InductorPrimitive"),
    "diode": ("primitives.diode", "DiodePrimitive"),
    "zener_diode": ("primitives.diode", "ZenerDiodePrimitive"),
    "led": ("primitives.diode", "LEDPrimitive"),
    "bjt_npn": ("primitives.bjt", "BJTPrimitive"),
    "bjt_pnp": ("primitives.bjt", "BJTPNPPrimitive"),
    "mosfet_n": ("primitives.mosfet", "MOSFETPrimitive"),
    "mosfet_p": ("primitives.mosfet", "MOSFETPPrimitive"),
    "spst_switch": ("primitives.switch", "SwitchPrimitive"),
    "dc_voltage": ("primitives.sources", "DCVoltagePrimitive"),
    "dc_current": ("primitives.sources", "DCCurrentPrimitive"),
    "function_generator": ("primitives.sources", "FunctionGeneratorPrimitive"),
    "digital_clock": ("primitives.sources", "DigitalClockPrimitive"),
    "ground": ("primitives.sources", "GroundPrimitive"),
}
_PRIMITIVE_CLASSES = {}


def get_primitive(behavior_key: str) -> BasePrimitive:
    """Return an instance of the whitelisted BasePrimitive for behavior_key."""
    key = str(behavior_key or "").strip().lower()
    entry = PRIMITIVE_REGISTRY.get(key)
    if entry is None:
        raise ValueError(f"UNKNOWN_BEHAVIOR_KEY: '{behavior_key}' is not a registered Level 0 primitive")
    if entry not in _PRIMITIVE_CLASSES:
        module_path, class_name = entry
        _PRIMITIVE_CLASSES[entry] = getattr(import_module(module_path), class_name)
    cls = _PRIMITIVE_CLASSES[entry]
    return cls()


_DEVICE_MODEL_ALLOWLIST = {
    "diode_model": ("devices.diode", "DiodeDevice"),
    "led_model": ("devices.diode", "DiodeDevice"),
    "zener_model": ("devices.diode", "DiodeDevice"),
    "opamp_model": ("devices.opamp", "OpAmpDevice"),
    "comparator_model": ("devices.opamp", "OpAmpDevice"),
    "lm7805_model": ("devices.regulator", "RegulatorDevice"),
    "lm317_model": ("devices.regulator", "RegulatorDevice"),
    "bjt_npn_model": ("devices.bjt", "BjtDevice"),
    "bjt_pnp_model": ("devices.bjt", "BjtDevice"),
    "mosfet_n_model": ("devices.mosfet", "MosfetDevice"),
    "mosfet_p_model": ("devices.mosfet", "MosfetDevice"),
    "relay_model": ("devices.relay", "RelayDevice"),
    "logic_gate_model": ("devices.logic", "LogicDevice"),
    "transformer_model": ("devices.transformer", "TransformerDevice"),
    "d_flipflop_model": ("devices.flipflop", "SequentialDevice"),
    "ne555_model": ("devices.flipflop", "SequentialDevice"),
}
_DEVICE_MODELS = {}


def get_device_model(model_type: str):
    """Load an allowlisted nonlinear model family only when the circuit needs it."""
    entry = _DEVICE_MODEL_ALLOWLIST.get(str(model_type or "").lower())
    if entry is None:
        return None
    if entry not in _DEVICE_MODELS:
        module_path, class_name = entry
        _DEVICE_MODELS[entry] = getattr(import_module(module_path), class_name)
    return _DEVICE_MODELS[entry]


def is_behavioral_model(model_type: str) -> bool:
    return str(model_type or "").lower() in _DEVICE_MODEL_ALLOWLIST

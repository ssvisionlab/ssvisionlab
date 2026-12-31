"""Whitelisted behavior_key -> BasePrimitive registry for SSVISIONLAB."""

from typing import Dict, Type

from primitives.base import BasePrimitive
from primitives.bjt import BJTPNPPrimitive, BJTPrimitive
from primitives.capacitor import CapacitorPrimitive
from primitives.diode import DiodePrimitive, LEDPrimitive, ZenerDiodePrimitive
from primitives.inductor import InductorPrimitive
from primitives.mosfet import MOSFETPPrimitive, MOSFETPrimitive
from primitives.resistor import FusePrimitive, PotentiometerPrimitive, ResistorPrimitive
from primitives.sources import (
    DCCurrentPrimitive,
    DCVoltagePrimitive,
    DigitalClockPrimitive,
    FunctionGeneratorPrimitive,
    GroundPrimitive,
)
from primitives.switch import SwitchPrimitive

PRIMITIVE_REGISTRY: Dict[str, Type[BasePrimitive]] = {
    "resistor": ResistorPrimitive,
    "potentiometer": PotentiometerPrimitive,
    "fuse": FusePrimitive,
    "capacitor": CapacitorPrimitive,
    "inductor": InductorPrimitive,
    "diode": DiodePrimitive,
    "zener_diode": ZenerDiodePrimitive,
    "led": LEDPrimitive,
    "bjt_npn": BJTPrimitive,
    "bjt_pnp": BJTPNPPrimitive,
    "mosfet_n": MOSFETPrimitive,
    "mosfet_p": MOSFETPPrimitive,
    "spst_switch": SwitchPrimitive,
    "dc_voltage": DCVoltagePrimitive,
    "dc_current": DCCurrentPrimitive,
    "function_generator": FunctionGeneratorPrimitive,
    "digital_clock": DigitalClockPrimitive,
    "ground": GroundPrimitive,
}


def get_primitive(behavior_key: str) -> BasePrimitive:
    """Return an instance of the whitelisted BasePrimitive for behavior_key."""
    key = str(behavior_key or "").strip().lower()
    cls = PRIMITIVE_REGISTRY.get(key)
    if cls is None:
        raise ValueError(f"UNKNOWN_BEHAVIOR_KEY: '{behavior_key}' is not a registered Level 0 primitive")
    return cls()

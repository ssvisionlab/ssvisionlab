"""DC Voltage, DC Current, Function Generator, Digital Clock, and Ground Level 0 primitives."""

import math
from typing import Any, Dict, List
from .base import BasePrimitive


def _eval_waveform(params: Dict[str, Any], t: float, kind: str) -> float:
    freq = max(1e-6, float(params.get("freq_hz", 1000.0)))
    duty = min(0.99, max(0.01, float(params.get("duty_cycle", 0.5))))
    phase_deg = float(params.get("phase_deg", 0.0))
    cyc = ((t * freq) + (phase_deg / 360.0)) % 1.0

    if kind == "digital_clock":
        v_high = float(params.get("v_high", 5.0))
        v_low = float(params.get("v_low", 0.0))
        return v_high if cyc < duty else v_low

    wf = str(params.get("waveform", "sine")).lower()
    amp = float(params.get("amplitude", 5.0))
    offset = float(params.get("dc_offset", 0.0))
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
    else:
        val = amp * math.sin(2.0 * math.pi * cyc)
    return offset + val


class DCVoltagePrimitive(BasePrimitive):
    behavior_key = "dc_voltage"

    def stamp_dc(self, instance: Dict[str, Any], params: Dict[str, Any]) -> List[Dict[str, Any]]:
        v = float(params.get("voltage", 5.0))
        return [{"id": instance["id"], "type": "V", "n1": instance["n1"], "n2": instance["n2"], "value": v}]


class DCCurrentPrimitive(BasePrimitive):
    behavior_key = "dc_current"

    def stamp_dc(self, instance: Dict[str, Any], params: Dict[str, Any]) -> List[Dict[str, Any]]:
        cur = float(params.get("current", 0.01))
        return [{"id": instance["id"], "type": "I", "n1": instance["n1"], "n2": instance["n2"], "value": cur}]


class FunctionGeneratorPrimitive(BasePrimitive):
    behavior_key = "function_generator"

    def stamp_dc(self, instance: Dict[str, Any], params: Dict[str, Any]) -> List[Dict[str, Any]]:
        v0 = _eval_waveform(params, 0.0, "function_generator")
        return [{"id": instance["id"], "type": "V", "n1": instance["n1"], "n2": instance["n2"], "value": v0}]

    def stamp_transient(
        self,
        instance: Dict[str, Any],
        params: Dict[str, Any],
        t: float,
        dt: float,
        state: Dict[str, Any],
    ) -> List[Dict[str, Any]]:
        vt = _eval_waveform(params, t, "function_generator")
        return [{"id": instance["id"], "type": "V", "n1": instance["n1"], "n2": instance["n2"], "value": vt}]


class DigitalClockPrimitive(BasePrimitive):
    behavior_key = "digital_clock"

    def stamp_dc(self, instance: Dict[str, Any], params: Dict[str, Any]) -> List[Dict[str, Any]]:
        v0 = _eval_waveform(params, 0.0, "digital_clock")
        return [{"id": instance["id"], "type": "V", "n1": instance["n1"], "n2": instance["n2"], "value": v0}]

    def stamp_transient(
        self,
        instance: Dict[str, Any],
        params: Dict[str, Any],
        t: float,
        dt: float,
        state: Dict[str, Any],
    ) -> List[Dict[str, Any]]:
        vt = _eval_waveform(params, t, "digital_clock")
        return [{"id": instance["id"], "type": "V", "n1": instance["n1"], "n2": instance["n2"], "value": vt}]


class GroundPrimitive(BasePrimitive):
    behavior_key = "ground"

    def stamp_dc(self, instance: Dict[str, Any], params: Dict[str, Any]) -> List[Dict[str, Any]]:
        return []

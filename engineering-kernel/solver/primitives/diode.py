"""Diode, Zener Diode, and LED Level 0 piecewise-linear primitives."""

from typing import Any, Dict, List
from .base import BasePrimitive


class DiodePrimitive(BasePrimitive):
    behavior_key = "diode"
    default_vf = 0.7
    default_r_on = 10.0

    def stamp_dc(self, instance: Dict[str, Any], params: Dict[str, Any]) -> List[Dict[str, Any]]:
        cid = instance["id"]
        vf = float(params.get("vf", self.default_vf))
        r_on = max(0.01, float(params.get("rOn", self.default_r_on)))
        conducting = bool(params.get("conducting", True))
        if conducting:
            n_mid = f"{cid}_MID"
            return [
                {"id": f"{cid}_VF", "type": "V", "n1": instance["n1"], "n2": n_mid, "value": vf},
                {"id": cid, "type": "R", "n1": n_mid, "n2": instance["n2"], "value": r_on},
            ]
        return [{"id": cid, "type": "R", "n1": instance["n1"], "n2": instance["n2"], "value": 1e9}]


class ZenerDiodePrimitive(DiodePrimitive):
    behavior_key = "zener_diode"
    default_vf = 0.7


class LEDPrimitive(DiodePrimitive):
    behavior_key = "led"
    default_vf = 2.0
    default_r_on = 15.0

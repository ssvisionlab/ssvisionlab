"""NMOS and PMOS Level 0 MOSFET transistor primitives."""

from typing import Any, Dict, List
from .base import BasePrimitive


class MOSFETPrimitive(BasePrimitive):
    behavior_key = "mosfet_n"
    channel = "n"

    def stamp_dc(self, instance: Dict[str, Any], params: Dict[str, Any]) -> List[Dict[str, Any]]:
        cid = instance["id"]
        ng = instance.get("gate", instance.get("g", instance.get("n1", "0")))
        nd = instance.get("drain", instance.get("d", instance.get("n2", "0")))
        ns = instance.get("source", instance.get("s", "0"))
        v_gate = params.get("vgs")
        vth = float(params.get("vth", 1.5 if self.channel == "n" else -1.5))
        rds_on = max(0.01, float(params.get("rdsOn", 50.0)))

        if v_gate is not None:
            on = (float(v_gate) >= vth) if self.channel == "n" else (float(v_gate) <= vth)
        else:
            on = bool(params.get("active", False))

        return [
            {"id": f"{cid}_GS", "type": "R", "n1": ng, "n2": ns, "value": 1e12},
            {"id": f"{cid}_DS", "type": "R", "n1": nd, "n2": ns, "value": rds_on if on else 1e9},
        ]


class MOSFETPPrimitive(MOSFETPrimitive):
    behavior_key = "mosfet_p"
    channel = "p"

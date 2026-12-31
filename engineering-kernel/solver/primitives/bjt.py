"""BJT NPN and PNP Level 0 transistor primitives."""

from typing import Any, Dict, List
from .base import BasePrimitive


class BJTPrimitive(BasePrimitive):
    behavior_key = "bjt_npn"
    polarity = "npn"

    def stamp_dc(self, instance: Dict[str, Any], params: Dict[str, Any]) -> List[Dict[str, Any]]:
        cid = instance["id"]
        nb = instance.get("base", instance.get("b", instance.get("n1", "0")))
        nc = instance.get("collector", instance.get("c", instance.get("n2", "0")))
        ne = instance.get("emitter", instance.get("e", "0"))
        active = bool(params.get("active", True))
        vbe = float(params.get("vbe", 0.7))
        beta = max(1.0, float(params.get("beta", 100.0)))
        r_be = 1500.0 if active else 1e9
        r_ce = max(1.0, 2500.0 / beta) if active else 1e9
        return [
            {"id": f"{cid}_BE", "type": "R", "n1": nb, "n2": ne, "value": r_be, "vbe": vbe},
            {"id": f"{cid}_CE", "type": "R", "n1": nc, "n2": ne, "value": r_ce},
        ]


class BJTPNPPrimitive(BJTPrimitive):
    behavior_key = "bjt_pnp"
    polarity = "pnp"

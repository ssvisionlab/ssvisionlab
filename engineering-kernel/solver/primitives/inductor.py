"""Inductor Level 0 primitive with Backward-Euler transient companion model."""

from typing import Any, Dict, List
from .base import BasePrimitive


class InductorPrimitive(BasePrimitive):
    behavior_key = "inductor"

    def stamp_dc(self, instance: Dict[str, Any], params: Dict[str, Any]) -> List[Dict[str, Any]]:
        ind = max(1e-12, float(params.get("inductance", 1e-3)))
        return [{"id": instance["id"], "type": "L", "n1": instance["n1"], "n2": instance["n2"], "value": ind}]

    def stamp_transient(
        self,
        instance: Dict[str, Any],
        params: Dict[str, Any],
        t: float,
        dt: float,
        state: Dict[str, Any],
    ) -> List[Dict[str, Any]]:
        ind = max(1e-12, float(params.get("inductance", 1e-3)))
        r_eq = max(1e-6, ind / max(1e-12, dt))
        i_prev = float(state.get("i_prev", 0.0))
        cid = instance["id"]
        return [
            {"id": f"{cid}_Leq", "type": "R", "n1": instance["n1"], "n2": instance["n2"], "value": r_eq},
            {"id": f"{cid}_Ieq", "type": "I", "n1": instance["n1"], "n2": instance["n2"], "value": i_prev},
        ]

"""Capacitor Level 0 primitive with Backward-Euler transient companion model."""

from typing import Any, Dict, List
from .base import BasePrimitive


class CapacitorPrimitive(BasePrimitive):
    behavior_key = "capacitor"

    def stamp_dc(self, instance: Dict[str, Any], params: Dict[str, Any]) -> List[Dict[str, Any]]:
        cap = max(1e-15, float(params.get("capacitance", 100e-9)))
        return [{"id": instance["id"], "type": "C", "n1": instance["n1"], "n2": instance["n2"], "value": cap}]

    def stamp_transient(
        self,
        instance: Dict[str, Any],
        params: Dict[str, Any],
        t: float,
        dt: float,
        state: Dict[str, Any],
    ) -> List[Dict[str, Any]]:
        cap = max(1e-15, float(params.get("capacitance", 100e-9)))
        g = cap / max(1e-12, dt)
        r_eq = 1.0 / max(1e-12, g)
        v_prev = float(state.get("v_prev", 0.0))
        cid = instance["id"]
        return [
            {"id": f"{cid}_Ceq", "type": "R", "n1": instance["n1"], "n2": instance["n2"], "value": r_eq},
            {"id": f"{cid}_Ieq", "type": "I", "n1": instance["n2"], "n2": instance["n1"], "value": g * v_prev},
        ]

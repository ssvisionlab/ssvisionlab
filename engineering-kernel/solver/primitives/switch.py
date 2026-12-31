"""SPST Switch Level 0 primitive."""

from typing import Any, Dict, List
from .base import BasePrimitive


class SwitchPrimitive(BasePrimitive):
    behavior_key = "spst_switch"

    def stamp_dc(self, instance: Dict[str, Any], params: Dict[str, Any]) -> List[Dict[str, Any]]:
        closed = bool(params.get("closed", False))
        return [{"id": instance["id"], "type": "R", "n1": instance["n1"], "n2": instance["n2"], "value": 0.01 if closed else 1e12}]

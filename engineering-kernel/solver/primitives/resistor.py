"""Resistor, Potentiometer, and Fuse Level 0 primitives."""

from typing import Any, Dict, List
from .base import BasePrimitive


class ResistorPrimitive(BasePrimitive):
    behavior_key = "resistor"

    def stamp_dc(self, instance: Dict[str, Any], params: Dict[str, Any]) -> List[Dict[str, Any]]:
        r = max(1e-6, float(params.get("resistance", 1000.0)))
        return [{"id": instance["id"], "type": "R", "n1": instance["n1"], "n2": instance["n2"], "value": r}]

    def diagnostics(self, instance: Dict[str, Any], params: Dict[str, Any], metrics: Dict[str, Any]) -> List[Dict[str, Any]]:
        p_limit = float(params.get("powerRatingW", 0.25))
        p_w = abs(float(metrics.get("power_w", 0.0)))
        if p_w > p_limit:
            return [{
                "code": "power_exceeded",
                "severity": "warning",
                "componentId": instance["id"],
                "message": f"Resistor '{instance['id']}' dissipates {p_w:.4f} W (> {p_limit:.3f} W rating).",
            }]
        return []


class PotentiometerPrimitive(BasePrimitive):
    behavior_key = "potentiometer"

    def stamp_dc(self, instance: Dict[str, Any], params: Dict[str, Any]) -> List[Dict[str, Any]]:
        total_r = max(1.0, float(params.get("resistance", 10000.0)))
        wiper = min(1.0, max(0.0, float(params.get("wiper", 0.5))))
        cid = instance["id"]
        nw = instance.get("nw", f"{cid}_W")
        return [
            {"id": f"{cid}_R1", "type": "R", "n1": instance["n1"], "n2": nw, "value": max(1e-3, total_r * wiper)},
            {"id": f"{cid}_R2", "type": "R", "n1": nw, "n2": instance["n2"], "value": max(1e-3, total_r * (1.0 - wiper))},
        ]


class FusePrimitive(BasePrimitive):
    behavior_key = "fuse"

    def stamp_dc(self, instance: Dict[str, Any], params: Dict[str, Any]) -> List[Dict[str, Any]]:
        blown = bool(params.get("blown", False))
        return [{"id": instance["id"], "type": "R", "n1": instance["n1"], "n2": instance["n2"], "value": 1e12 if blown else 0.05}]

    def diagnostics(self, instance: Dict[str, Any], params: Dict[str, Any], metrics: Dict[str, Any]) -> List[Dict[str, Any]]:
        rating = float(params.get("rating", 1.0))
        i_mag = abs(float(metrics.get("current_a", 0.0)))
        if i_mag > rating:
            return [{
                "code": "overcurrent",
                "severity": "error",
                "componentId": instance["id"],
                "message": f"Fuse '{instance['id']}' exceeded rating ({i_mag:.4f} A > {rating:.4f} A).",
            }]
        return []

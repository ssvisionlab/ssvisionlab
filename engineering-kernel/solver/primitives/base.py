"""Abstract base class for every Level 0 physical primitive in SSVISIONLAB."""

from abc import ABC, abstractmethod
from typing import Any, Dict, List


class BasePrimitive(ABC):
    """Contract implemented by every atomic primitive file under solver/primitives/."""

    behavior_key: str = ""

    @abstractmethod
    def stamp_dc(self, instance: Dict[str, Any], params: Dict[str, Any]) -> List[Dict[str, Any]]:
        """Return MNA element dictionaries representing this instance at DC (or AC phasor)."""

    def stamp_transient(
        self,
        instance: Dict[str, Any],
        params: Dict[str, Any],
        t: float,
        dt: float,
        state: Dict[str, Any],
    ) -> List[Dict[str, Any]]:
        """Return Backward-Euler companion MNA elements at time t with step dt."""
        return self.stamp_dc(instance, params)

    def compute_metrics(
        self,
        instance: Dict[str, Any],
        params: Dict[str, Any],
        node_voltages: Dict[str, float],
        branch_currents: Dict[str, float],
    ) -> Dict[str, Any]:
        """Compute physical operating metrics (drop, current, power, state) for this instance."""
        n1 = str(instance.get("n1", "0"))
        n2 = str(instance.get("n2", "0"))
        v1 = float(node_voltages.get(n1, 0.0))
        v2 = float(node_voltages.get(n2, 0.0))
        cid = str(instance.get("id", ""))
        i_val = float(branch_currents.get(cid, 0.0))
        vd = v1 - v2
        return {"v_drop": round(vd, 6), "current_a": round(i_val, 9), "power_w": round(vd * i_val, 9)}

    def diagnostics(
        self,
        instance: Dict[str, Any],
        params: Dict[str, Any],
        metrics: Dict[str, Any],
    ) -> List[Dict[str, Any]]:
        """Return fault diagnostics for this instance (e.g. power_exceeded, overcurrent)."""
        return []

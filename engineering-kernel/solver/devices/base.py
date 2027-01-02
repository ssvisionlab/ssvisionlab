from dataclasses import dataclass
from typing import Any, Protocol

from common import _float_val, _node_voltage, _norm_node, _props


@dataclass(frozen=True)
class StepContext:
    mode: str
    t: float = 0.0
    dt: float = 0.0
    freq_hz: float = 0.0


class DeviceModel(Protocol):
    supports_ac: bool

    @staticmethod
    def initial_state(component: dict) -> Any: ...

    @staticmethod
    def equivalents(
        component: dict,
        iter_state: Any,
        committed_state: Any,
        node_voltages: dict,
        ctx: StepContext,
    ) -> list[dict]: ...

    @staticmethod
    def update_state(
        component: dict,
        iter_state: Any,
        committed_state: Any,
        node_voltages: dict,
        branches: dict,
        ctx: StepContext,
    ) -> Any: ...

    @staticmethod
    def commit_step(
        component: dict,
        iter_state: Any,
        committed_state: Any,
        node_voltages: dict,
        branches: dict,
        ctx: StepContext,
    ) -> Any: ...


def commit_device_state(model, component, iter_state, committed_state, node_voltages, branches, ctx):
    commit = getattr(model, "commit_step", None)
    if commit is None:
        return iter_state
    return commit(component, iter_state, committed_state, node_voltages, branches, ctx)

def terminal_nodes(component: dict) -> list[str]:
    node_keys = (
        "n1", "n2", "nw", "base", "collector", "emitter", "gate", "drain",
        "source", "in_pos", "in_neg", "out", "vcc_node", "vee_node",
        "gnd_node", "enable_node", "nc1", "nc2",
        "d", "clk", "preset_n", "clear_n", "q", "qbar",
        "trigger", "threshold", "reset", "control", "discharge",
        "in_node", "gnd_node", "adj_node",
    )
    nodes = []
    for key in node_keys:
        value = component.get(key)
        if value is not None and str(value).strip():
            nodes.append(_norm_node(value))
    for value in component.get("inputs") or []:
        if value is not None and str(value).strip():
            nodes.append(_norm_node(value))
    contacts = component.get("contacts") or []
    if isinstance(contacts, dict):
        contacts = [contacts]
    for contact in contacts:
        if isinstance(contact, dict):
            nodes.extend(
                _norm_node(contact[key])
                for key in ("com", "no", "nc")
                if contact.get(key) is not None and str(contact[key]).strip()
            )
    for branch in component.get("branches") or []:
        if isinstance(branch, dict):
            nodes.extend(
                _norm_node(branch[key])
                for key in ("n1", "n2")
                if branch.get(key) is not None and str(branch[key]).strip()
            )
    nodes.extend(
        _norm_node(component[key])
        for key in ("com", "no", "nc")
        if component.get(key) is not None and str(component[key]).strip()
    )
    return list(dict.fromkeys(nodes))


def prop_float(component: dict, keys: tuple[str, ...], default: float) -> float:
    return _float_val(component, *keys, default=default)


def node(component: dict, key: str, fallback: str = "0") -> str:
    return _norm_node(component.get(key, fallback))


def source_with_output_resistance(
    component_id: str,
    output_node: str,
    target_voltage: float,
    resistance: float,
) -> list[dict]:
    driver = f"{component_id}__DRV"
    return [
        {
            "id": f"{component_id}__V",
            "type": "V",
            "n1": driver,
            "n2": "0",
            "value": target_voltage,
        },
        {
            "id": f"{component_id}__ROUT",
            "type": "R",
            "n1": driver,
            "n2": output_node,
            "value": max(0.01, resistance),
        },
    ]

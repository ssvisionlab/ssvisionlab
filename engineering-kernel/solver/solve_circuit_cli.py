#!/usr/bin/env python3
"""SSVISIONLAB solver CLI compatibility entrypoint."""

import json
import sys
from pathlib import Path

_SOLVER_DIRECTORY = str(Path(__file__).resolve().parent)
if _SOLVER_DIRECTORY not in sys.path:
    sys.path.insert(0, _SOLVER_DIRECTORY)

from common import (
    GMIN_SHUNT,
    HAS_SCIPY_SPARSE,
    MAX_SUBCIRCUIT_DEPTH,
    UNIT_MULT,
    _bool_val,
    _float_val,
    _node_voltage,
    _norm_node,
    _props,
    deduplicate_comp_ids,
    eval_waveform,
    fmt_si,
    parse_eng,
)
from parser import (
    expand_primitives,
    flatten_subcircuits,
    parse_canonical_netlist,
    parse_project_json,
)
from engine.mna import _solve_linear_mna
from engine.nonlinear import (
    _behavioral_equivalents,
    _updated_behavioral_state,
    commit_device_states,
    solve_mna,
)
from engine.transient import solve_transient
from engine.instruments import _component_nodes, compute_diagnostics, compute_dmm
from devices.base import (
    StepContext,
    commit_device_state,
    source_with_output_resistance as _source_with_output_resistance,
    terminal_nodes,
)
from application import (
    build_storyboard,
    main,
    solve_logic,
    solve_superposition,
    solve_thevenin,
)


if __name__ == "__main__":
    main()

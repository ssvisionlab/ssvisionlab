# Editor Commands Subsystem

The **Commands Subsystem** implements a robust transactional Command Pattern supporting unlimited Undo/Redo operations and transaction logs.

## Core Abstractions

- **`Command` (Interface)**: Mandates `execute()`, `undo()`, and `redo()` methods for every layout modification transaction.
- **`CommandManager` (History Controller)**: Manages double-ended transaction stacks (`undoStack` vs `redoStack`) with adjustable maximum history size limits (defaults to 50 operations) to cap memory footprint.

## Directory Structure

```
src/editor/commands/
  ├── Command.ts       # Base Command class and standard command realizations
  └── index.ts         # Unified module exports
```

## Supported Transactions

1. **`PlaceComponentCommand`**: Handles placement of physical logic components.
2. **`DeleteComponentCommand`**: Restores deleted components and re-establishes their wire connection links if undone.
3. **`MoveComponentCommand`**: Translates coordinates of components and moves attached wire routing vertices.
4. **`DuplicateComponentCommand`**: Clones selected components with incremented identifiers.
5. **`AddWireCommand` & `DeleteWireCommand`**: Traces or severs active copper connections between terminal pins.

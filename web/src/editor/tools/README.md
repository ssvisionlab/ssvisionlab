# Editor Tools & State Machine Subsystem

The **Tools Subsystem** models mouse, keyboard, and drag gestures on the interactive canvas as a highly structured State Pattern.

## Directory Structure

```
src/editor/tools/
  ├── Tool.ts          # Abstract base tool class
  ├── SelectionTool.ts # Handles pointer-over, selection drag box, and moving entities
  ├── ToolManager.ts   # Tool state machine switcher
  └── index.ts         # Unified module exports
```

## State Machine Mechanics

All canvas event handlers (e.g., `onMouseDown`, `onMouseMove`, `onMouseUp`, `onKeyDown`) are delegated to the active tool by the central `ToolManager`.

1. **`Tool` (Abstract State)**: Captures abstract canvas coordinate offsets and manages default event filters.
2. **`SelectionTool` (Active State)**:
   - **Click Isolation**: Highlights hovered component pins or selects clicked components.
   - **Bounding Drag**: Triggers a multi-element selection box if clicked on empty canvas space.
   - **Entity Translation**: Dispatches `MoveComponentCommand` transactions upon drag release.
3. **`ToolManager` (Context Router)**: Seamlessly transitions the workspace active tool (e.g., moving from Pointer Select to Wire Router) and ensures previous tool states are fully cleaned up.

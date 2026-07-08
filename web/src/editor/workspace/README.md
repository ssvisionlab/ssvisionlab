# Editor Workspace Subsystem

The **Workspace Subsystem** manages the central interactive canvas session of SSVisionLab. It coordinates coordinate space transforms, visual grid rendering, multi-element selection boundaries, hardware keyboard shortcuts, and project serialization/deserialization.

## Directory Structure

```
src/editor/workspace/
  ├── Workspace.ts           # Root workspace controller singleton
  ├── Viewport.ts            # Pan, zoom, and transform matrix controller
  ├── Grid.ts                # Infinite dot/line grid rendering
  ├── Selection.ts           # Active component selection buffer and bounding boxes
  ├── ShortcutManager.ts     # Global hotkeys binding (e.g. Delete, Duplicate, Undo)
  ├── ProjectSerializer.ts   # JSON project import/export serializer
  └── index.ts               # Unified module exports
```

## Architecture

1. **Transform Matrix**: `Viewport` maintains a visual transform matrix supporting scale-independent rendering. Pan offsets and zoom levels are translated to standard CSS matrix styles or 2D canvas transform scales.
2. **Infinite Grid Rendering**: `Grid` draws an infinite background mesh on-the-fly. Rather than rendering millions of lines, it utilizes a static repeating pattern based on current viewport offsets.
3. **Serialization & Portability**: `ProjectSerializer` compiles the complete workspace (components, coordinates, current states, and wire traces) into a standardized JSON format. This format is fully portable, allowing workspace sessions to be saved, shared, or imported seamlessly across different browser contexts.

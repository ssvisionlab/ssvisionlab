# Architecture Audit: ssvisionlab/web

## 1. Executive Summary

- The currently active application entrypoint is `web/src/main.tsx` → `web/src/App.tsx` → `web/src/simulator/Simulator.tsx`.
- There is a second, likely alternate UI path under `web/src/app` + `web/src/ui` that is not referenced by the active entrypoint.
- The codebase contains duplicate/parallel implementations for core domain subsystems in these areas:
  - Workspace/session management
  - Component registry / component definition loading
  - SVG/renderer plumbing
  - Wire management
  - Application shell / UI wiring

## 2. Lifecycle Status Model

The following lifecycle labels are used for non-runtime assets and duplicate asset copies:

- ACTIVE_RUNTIME: the asset currently used by the active application runtime.
- AUTHORING_SOURCE: the canonical file-backed asset source for future edits.
- FALLBACK: a published or mirrored copy retained as a compatibility or distribution fallback.
- EXAMPLE_ONLY: an example/demo package asset that is not the canonical runtime asset.
- LEGACY: an older or secondary copy that remains for historical compatibility.
- GENERATED: a build-generated or derived asset.
- UNUSED: an asset with no current runtime or React references.

### Lifecycle assignments for duplicate and non-runtime assets

| Asset area | Lifecycle status | Notes |
| --- | --- | --- |
| [web/src/main.tsx](web/src/main.tsx), [web/src/App.tsx](web/src/App.tsx), [web/src/simulator/Simulator.tsx](web/src/simulator/Simulator.tsx), [web/src/core](web/src/core) | ACTIVE_RUNTIME | These are the active runtime entrypoints and core systems. |
| [web/component-library/passive](web/component-library/passive) | AUTHORING_SOURCE | Canonical authoring location for component SVGs and metadata. |
| [web/component-library/examples](web/component-library/examples) | EXAMPLE_ONLY | Example/demo packages only. |
| [web/public/component-library/passive](web/public/component-library/passive) | FALLBACK | Public mirror of the passive library for distribution. |
| [web/public/component-library/examples](web/public/component-library/examples) | EXAMPLE_ONLY | Published example package mirror. |
| [web/src/core/standards/library](web/src/core/standards/library) | LEGACY | Older standards copies retained as secondary assets. |
| [web/public/boards](web/public/boards) | FALLBACK | Publicly served board-image mirror for deployment compatibility. |
| [web/public/nucleo_board.svg](web/public/nucleo_board.svg), [web/public/esp32_board.svg](web/public/esp32_board.svg), [web/public/basys3_board.svg](web/public/basys3_board.svg), [web/public/icons.svg](web/public/icons.svg), [web/public/icons/icons.svg](web/public/icons/icons.svg) | UNUSED | No current runtime or React references found. |

### Assets marked as deprecated by policy

- [web/component-library/examples](web/component-library/examples) — EXAMPLE_ONLY
- [web/src/core/standards/library](web/src/core/standards/library) — LEGACY
- [web/public/component-library/passive](web/public/component-library/passive) — FALLBACK
- [web/public/boards](web/public/boards) — FALLBACK
- [web/public/nucleo_board.svg](web/public/nucleo_board.svg), [web/public/esp32_board.svg](web/public/esp32_board.svg), [web/public/basys3_board.svg](web/public/basys3_board.svg), [web/public/icons.svg](web/public/icons.svg), [web/public/icons/icons.svg](web/public/icons/icons.svg) — UNUSED

## 2. Active Application Path

### Confirmed active runtime path
- `web/src/main.tsx` imports `./App`
- `web/src/App.tsx` imports `./simulator`
- `web/src/simulator/Simulator.tsx` builds the live runtime

### Active runtime dependencies
- `web/src/simulator/Simulator.tsx` imports:
  - `../core/registry/ComponentRegistry`
  - `../core/component/ComponentManager`
  - `../core/render/ComponentRenderer`
  - `../core/workspace`
  - `../core/registry/ComponentDefinitionLoader`

This indicates the operational runtime is currently based on the `src/core` subsystem.

## 3. Folder Purpose Summary

### `web/src/core`
Purpose: shared foundational simulation and workspace core.
- `core/workspace`: canonical workspace/session state, camera/viewport, selection, render orchestration, command history.
- `core/component`: component management and lifecycle.
- `core/registry`: component registry and definition loading.
- `core/render`: SVG rendering, `ComponentRenderer`, `SVGRenderer`.
- `core/electrical/wire`: wiring model and `WireManager`.
- `core/services`: appears to contain a service-layer renderer and render context abstractions.

### `web/src/editor`
Purpose: editor UI glue, tool controllers, workspace interaction.
- `editor/workspace`: alternate workspace implementation with `SelectionManager`, `ShortcutManager`, pin selection semantics, and editor-specific event hooks.
- `editor/commands`: command objects for undo/redo.
- `editor/tools`: tools and input handling for the editor.
- `editor/controllers`: camera/controller integration.

### `web/src/electronics`
Purpose: electronics domain model, component definitions, simulation engine.
- `electronics/component`: component registry, manager, definitions, pin model, appearance processing.
- `electronics/electrical`: wiring, netlist, simulation connectivity.
- `electronics/simulation`: simulation engine and context.

### `web/src/simulator`
Purpose: active simulator UI shell used by `src/App.tsx`.
- Contains simulation-specific React shell components and uses `src/core` services.
- Appears to be the current production-facing application layer.

### `web/src/ui` + `web/src/app`
Purpose: alternate React UI shell.
- `web/src/ui/panels/Simulator.tsx` and `web/src/app/App.tsx` appear to implement a separate UI branch.
- This branch is not referenced by `src/main.tsx` and therefore appears inactive in the current runtime.

## 4. Duplicate/Overlapping Systems

### Workspaces
- `web/src/core/workspace/Workspace.ts`
- `web/src/editor/workspace/Workspace.ts`

Both implement a workspace abstraction, selection, component/wire lifecycle, and render orchestration. The editor workspace adds `SelectionManager`, editor-focused pin selection, and additional event semantics.

### Component Registry and Definitions
- `web/src/core/registry/ComponentRegistry.ts`
- `web/src/electronics/component/ComponentRegistry.ts`

- `web/src/core/registry/ComponentDefinitionLoader.ts`
- `web/src/electronics/component/ComponentDefinitionLoader.ts`

These classes duplicate purpose: registering categories/components and loading definitions. The active runtime uses `core/registry`, while `electronics/component` appears tied to the editor/ui branch.

### Rendering
- `web/src/core/render/ComponentRenderer.ts`
- `web/src/core/services/render/ComponentRenderer.ts`

- `web/src/core/render/SVGRenderer.ts`
- `web/src/core/services/render/SVGRenderer.ts`

Two renderer stacks exist: one in `core/render`, one in `core/services/render`. `editor/workspace/Workspace.ts` imports `core/services/render/ComponentRenderer`, while active runtime `core/workspace/Workspace.ts` imports `core/render/ComponentRenderer`.

### Wire Management
- `web/src/core/electrical/wire/WireManager.ts`
- `web/src/electronics/electrical/WireManager.ts`

Both represent wire registration and retrieval semantics.

### UI Shells
- `web/src/App.tsx` + `web/src/simulator`
- `web/src/app/App.tsx` + `web/src/ui`

Two React application shells coexist. The root `main.tsx` uses the first shell.

## 5. Active Dependency Map

### Root active imports
- `src/main.tsx`
  - `./App`
- `src/App.tsx`
  - `./simulator`
- `src/simulator/Simulator.tsx`
  - `../core/registry/ComponentRegistry`
  - `../core/component/ComponentManager`
  - `../core/render/ComponentRenderer`
  - `../core/workspace`
  - `../core/registry/ComponentDefinitionLoader`

### Inactive/alternate branch evidence
- `src/app/App.tsx` imports `../ui/panels/Simulator`
- `src/ui/panels/Simulator.tsx` imports:
  - `../../editor/workspace/Workspace`
  - `../../electronics/component/ComponentRegistry`
  - `../../core/services/render/ComponentRenderer`
  - `../../electronics/component/ComponentDefinitionLoader`
- No source file under `src` imports `src/app/App.tsx` or `src/ui/panels/Simulator.tsx`.

## 6. Cleanup Candidates

### Highest-confidence candidates
- `web/src/app/` — alternate shell not referenced by active app entrypoint.
- `web/src/ui/` — likely a standalone UI branch that is not wired into `src/main.tsx`.

### Parallel system candidates
- `web/src/editor/` and `web/src/electronics/`
  - These appear to belong together as an alternate editor/simulation branch.
  - They are not part of the active `src/simulator` runtime.
  - If they are not required for testing or an alternate mode, they are strong cleanup candidates.

### Core duplication candidates
- `web/src/core/render` vs `web/src/core/services/render`
- `web/src/core/registry` vs `web/src/electronics/component`
- `web/src/core/electrical/wire/WireManager.ts` vs `web/src/electronics/electrical/WireManager.ts`
- These should be consolidated if the active runtime is to be maintained cleanly.

## 7. Recommended Migration / Consolidation Plan

### Step 1: Confirm active path with a dependency analyzer
- Run a build-time dependency graph or `grep` from `web/src/main.tsx`.
- Confirm that `web/src/app` and `web/src/ui` are not imported indirectly via any current runtime path.
- Confirm test-only or staging uses before deleting code.

### Step 2: Identify the canonical runtime family
- Current evidence points to the canonical active runtime as:
  - `web/src/main.tsx`
  - `web/src/App.tsx`
  - `web/src/simulator/Simulator.tsx`
  - `web/src/core/*`
- Treat `web/src/editor` + `web/src/electronics` + `web/src/ui` as a separate parallel branch until further validation.

### Step 3: Preserve then extract archive/branch
- Before cleanup, archive the alternate branch or move it under `archive/` so `src/` only contains the canonical runtime.
- This avoids losing a potentially valuable alternate editor implementation.

### Step 4: Consolidate duplicate core systems
- Decide a single `Workspace` implementation.
  - If the current runtime is `core/workspace/Workspace.ts`, consolidate editor behavior around it.
- Decide a single component registry/loader.
  - Prefer `core/registry` if that is the active path.
- Decide a single renderer stack.
  - Pick one renderer implementation and unify import paths.
- Decide a single `WireManager`.
  - Merge the shared behavior into one file and re-export if needed.

### Step 5: Clean the application shell
- Remove or archive `web/src/app` and `web/src/ui` if unused.
- Keep `web/src/simulator` as the active React shell.

### Step 6: Validate after each consolidation step
- Rebuild `web` with `npm run build` or `pnpm` equivalent.
- Run any existing tests in `web/tests/`.
- Validate that `src/main.tsx` still compiles and the simulator loads.

## 8. Risk and Validation Notes

- Because this audit is based on source imports and App bootstrapping, the greatest risk is an incorrectly assumed dead branch.
- `web/src/editor` + `web/src/electronics` may still be used by developer tools, experimental modes, or separate app shells.
- Do not delete code until a full repository-wide import graph or repository search confirms zero references.

## 9. Suggested Next Steps

1. Run a full source search for `app/App.tsx` and `ui/panels/Simulator.tsx` references.
2. Generate a module dependency graph from `web/src/main.tsx` to isolate unused code.
3. Place candidate unused code under `docs/ARCHIVE_NOTES.md` or a feature branch before removal.
4. Consolidate one canonical implementation for:
   - workspace
   - registry/loader
   - renderer
   - wiring
5. Keep the audit document updated as the consolidation proceeds.

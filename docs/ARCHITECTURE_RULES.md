# SSVisionLab Architecture Rules

## Permanent Rules

1. The active runtime path is:
   - main.tsx
   - App.tsx
   - Simulator.tsx
   - src/core/*

2. No new duplicate managers may be created.

3. No new duplicate renderers may be created.

4. No new duplicate registries may be created.

5. No new duplicate component loaders may be created.

6. The runtime currently renders embedded SVGs from ComponentDefinitionLoader.ts.

7. component-library/passive/ is the canonical authoring location for component SVGs.

8. ComponentDefinitionLoader.ts is currently the runtime compatibility layer.

9. Future development must extend existing systems instead of creating parallel implementations.

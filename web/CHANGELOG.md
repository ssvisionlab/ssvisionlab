# Changelog

All notable changes to the SSVisionLab project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.1.0] - 2026-07-08
### Reorganized & Consolidated (Phase 8: Architecture Cleanup & Codebase Consolidation)
- **Registry Consolidation**: Eliminated duplicate `ComponentRegistry` implementation by deleting `/src/core/registry/ComponentRegistry.ts` and consolidating imports to `/src/electronics/component/ComponentRegistry.ts`.
- **Interface Extraction**: Introduced formal SOLID interfaces:
  - `IComponentRegistry` implemented by `ComponentRegistry`.
  - `IPropertyRegistry` implemented by `PropertyRegistry`.
  - `ISimulationRegistry` implemented by `SimulationRegistry`.
  - `IStandardsManager` implemented by `StandardsManager`.
- **Removed Dead & Obsolete Code**:
  - Deleted entire obsolete `/src/legacy/` folder (including `LogicAnalyzer.tsx`, `MemoryVisualizer.tsx`, `PassiveComponents.tsx`, and `SVGBoards.tsx`).
  - Deleted entire obsolete and redundant `/src/simulator/` directory.
  - Deleted duplicate utility classes: `GridEngine.ts`, `NetlistGraph.ts`, and `Scheduler.ts` under `/src/core/`.
  - Deleted legacy `/src/core/component/`, `/src/core/electrical/`, `/src/core/workspace/`, `/src/core/abstractions/`, `/src/core/assets/`, `/src/core/pin/`, `/src/core/render/` folders.
  - Deleted dead `/src/editor/controllers/` folder and `/src/editor/Tool.ts` and `/src/editor/ToolManager.ts` files.
- **Type Safety Improvements**: Resolved all compiler and bundler import errors, resulting in 100% clean builds and zero linter warnings.

## [0.3.1] - 2026-07-07
### Reorganized
- Cleaned up project root and centralized component-library packages.
- Created `/docs` directory and moved specifications, architecture docs, and developer standards there.
- Overhauled Vite asset-serving pipeline via custom dev server and build-time plugin.
- Eliminated `/public/component-library` redundancy to strictly keep public folder restricted to clean web assets.
- Cleaned up unused/legacy code from `/src`.

## [0.3.0] - Initial Release
- Core Abstraction Layer implementation.
- Standard passive component pack integration.
- Responsive schematic editor layout.

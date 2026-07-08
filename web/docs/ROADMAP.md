# SSVisionLab Engineering Roadmap

This document outlines the strategic milestones and features planned for future releases of the SSVisionLab electronics schematic and simulation studio.

---

## 🚀 Milestones Overview

```text
    v0.3.0 (Current)       v0.4.0 (Q3 2026)         v0.5.0 (Q4 2026)
  ====================   ====================   ====================
  * Core Abstraction     * Active PMIC Models   * Cloud Schematics
  * Component Cleanup    * Auto Router (Buses)  * Real-Time Collab
  * Modular Library      * SPICE Waveform Plot  * Export to KiCad / Eagle
```

---

## 🎯 Milestone Details

### 🟢 Milestone 1: v0.4.0 - Active Power and Routing Engine (Target: Q3 2026)
- **Power Subsystem Expansion (`/component-library/power/`)**:
  - Implement active Buck/Boost regulators, linear LDO dropouts, and multi-rail PMICs.
  - Integrate thermal boundary dissipation limits inside `simulation.json`.
- **Advanced Wire Schematic Router**:
  - Replace manual point-to-point drawing with automated A* pathfinding.
  - Implement bus bundling (combining parallel lines into custom UART/SPI color-coded traces).
- **Interactive Oscilloscope Plotter**:
  - Add standard voltage/current transient probes on wire nodes.
  - Build a multi-channel Recharts-powered signal waveform display panel.

### 🟡 Milestone 2: v0.5.0 - Collaborative Workspaces and Cloud Synchronization (Target: Q4 2026)
- **Firestore-Backed Collaborative Sheets**:
  - Enable persistent cloud schematic saves and multi-user active layouts.
  - Add real-time component moving cursors utilizing Firebase Realtime Database.
- **Unified CAD Exporters**:
  - Design direct export pipelines from SSVisionLab schematics to professional KiCad PCB layout files (`.kicad_sch`).
  - Generate formatted Bill-of-Materials (BOM) linked directly to manufacturer MPN databases.
- **Frictionless Custom Package Imports**:
  - Provide a browser drag-and-drop ZIP importer that automatically runs standard test-suites on incoming custom components before loading them into the active workspace.

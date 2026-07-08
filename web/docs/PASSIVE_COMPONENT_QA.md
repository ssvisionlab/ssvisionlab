# SSVisionLab Passive Component Standardization & QA Freeze
## PASSIVE_COMPONENT_QA.md

This document serves as the official QA standard, measurement ledger, and acceptance framework for the passive component library of SSVisionLab. It guarantees visual coherence, pixel-perfect alignment, and complete theme versatility across all supported passive devices.

---

## 1. Unified Geometric Standard & Coordinate Systems

All passive components in the SSVisionLab ecosystem must belong to a single, visually balanced family. This is achieved by adhering to a unified coordinate grid, symmetric bounding boxes, and standardised pin offsets.

### 1.1 Measurement Matrix

| Component Class | Component ID | Center Pin Span | Primary Bounding Box (viewBox) | Outline Dimensions (Width x Height) | Primary Stroke |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Resistor** | `resistor` | 40px (`-20` to `20`) | `viewBox="-25 -15 50 30"` | 21px x 9px | `2.0px` |
| **LED** | `led` | 40px (`-20` to `20`) | `viewBox="-25 -32 50 38"` | 20px x 19px | `2.0px` |
| **Capacitor** | `capacitor` | 40px (`-20` to `20`) | `viewBox="-25 -15 50 30"` | 16px x 16px | `2.0px` |
| **Diode** | `diode` | 40px (`-20` to `20`) | `viewBox="-25 -15 50 30"` | 12px x 12px (Triangle) | `2.0px` |
| **Zener Diode** | `zener_diode` | 40px (`-20` to `20`) | `viewBox="-25 -15 50 30"` | 12px x 12px (Triangle + Serifs) | `2.0px` |
| **Battery** | `battery` | 40px (`-20` to `20`) | `viewBox="-25 -15 50 30"` | 16px x 20px (Plates) | `2.0px` |
| **Ground** | `ground` | Single Pin (`0, 15`) | `viewBox="-20 -15 40 35"` | 24px x 10px (Bars) | `2.0px` |
| **Fuse** | `fuse` | 40px (`-20` to `20`) | `viewBox="-25 -15 50 30"` | 16px x 6px | `2.0px` |
| **Inductor** | `inductor` | 40px (`-20` to `20`) | `viewBox="-25 -15 50 30"` | 24px x 6px (Coils) | `2.0px` |
| **Potentiometer** | `potentiometer` | 40px / 20px (Wiper) | `viewBox="-25 -25 50 40"` | 21px x 9px (Body) | `2.0px` |
| **Push Button** | `push_button` | 40px (`-20` to `20`) | `viewBox="-25 -15 50 30"` | 20px x 10px (Plunger/Bars) | `2.0px` |
| **SPST Switch** | `switch_spst` | 40px (`-20` to `20`) | `viewBox="-25 -15 50 30"` | 18px x 8px (Contacts) | `2.3px` (Lever) |

---

## 2. Structural Layer Specifications

The SSVisionLab component rendering pipeline utilizes a strict **6-Layer Architecture** (Geometry, Appearance, Properties, Interaction, Simulation, Metadata).

### 2.1 Layer 1: Geometry (Static Vector Paths)
- **Grid Snapping**: Every lead line and coordinate endpoint must snap perfectly to an integer grid, avoiding anti-aliasing artifacts.
- **Center Alignment**: The coordinate origin `(0, 0)` must be placed exactly at the visual center of the component body.
- **ViewBox Bounds**: Standard components must use `viewBox="-25 -15 50 30"` (or proportional) with no extra trailing whitespace, ensuring clean selection outlines.

### 2.2 Layer 2: Appearance (Dynamic Colors & Theme Adaptability)
- **Colors**:
  - **Metal Leads**: Always `#94A3B8` (Slate-400), with a stroke-width of `2.3px`.
  - **Outlines (Symbol boundaries)**: Hex `#D5D9E2` for Dark Theme / `#1E293B` for Light Theme.
  - **Fills (Symbol internals)**: Hex `#0F1626` for Dark Theme / `#FFFFFF` for Light Theme.
  - **Pin Head Visual Indicators**: Filled with `#0F172A`, outlined with `#64748B` (`1.5px`), and transitioning to `#10B981` when connected.
- **Dynamic Processors**: High-fidelity appearance processors (`ResistorProcessor`, `LedProcessor`, `SwitchProcessor`) dynamically mutate SVG elements without altering base geometry, maintaining perfect pixel boundaries.

### 2.3 Layer 3: Properties & Layer 4: Interaction
- **Interactive Pins Overlay**: Registered dynamically on top of Layer 1. Displays:
  - Cyan hover glow (`rgba(6, 180, 212, 0.35)`) and micro-scaling transitions.
  - Amber selection glow (`rgba(245, 158, 11, 0.45)`) when active.
- **Tooltips**: Dynamic tooltip generation utilizing native SVG `<title>` nodes mirroring properties of `<Component>.<PinName>`.

---

## 3. Strict Quality Assurance Checklist

Before any passive component is certified for deployment, it must pass 100% of the following verification checks:

### 🟩 Geometric & Alignment Checks
- [ ] **Symmetric Origin**: The component's geometric centroid resides precisely at `(0, 0)`.
- [ ] **Grid-Aligned Leads**: Terminal lead lines extend perfectly straight from body boundaries to standard pin locations (`x = -20`, `x = 20`).
- [ ] **Exact Pin Alignment**: Physical hitboxes defined in `pins.json` or registration properties match the terminal indicator coordinates in the SVG.
- [ ] **Lead Continuity**: No gaps exist between lead lines (`#94A3B8`) and body outlines (`#D5D9E2`).

### 🎨 Visual & Theme Adaptability Checks
- [ ] **Visual Weights**: Standard line strokes of outlines are exactly `2.0px`. Leading wires are exactly `2.3px`. No elements look oversized or thin.
- [ ] **Theme Readability**: No hardcoded fill or stroke attributes conflict with light/dark canvas transitions. Contrast meets accessibility targets.
- [ ] **No Labels inside SVG**: All text labels (e.g. `R1`, `C2`, `10kΩ`) are fully absent from SVG files, being managed entirely by the React text renderer layer.

### ⚡ Interactive & Hitbox Checks
- [ ] **Tight Selection Box**: The bounding box group (`#selection-group` and `#hover-group`) does not contain excessive padding, tracking the exact viewBox boundaries.
- [ ] **Hitbox Invariance**: Hover and drag areas map cleanly to the component SVG profile with no offsets.
- [ ] **No Raw SVG Shadows**: Droplets and drop-shadows are fully handled by the extensible `AppearanceEngine` CSS drop-shadow filters (not static `<filter>` tags inside SVGs).

---

## 4. Known Issues, Resolutions, & Design Decisions

### 4.1 Resolution of Scaled Group Coordinates
**Issue**: Previously, several passives (Zener Diode, Inductor, Potentiometer, Push Button, Fuse, SPST Switch) were using small `viewBox="-12 -12 24 24"` files scaled with `<g transform="scale(0.5) translate(-32, -32)">`. This resulted in extremely thin lines, misaligned pins, and bloated selection/hover areas.
**Resolution**: Redesigned all 6 components to use native coordinates within a unified `viewBox="-25 -15 50 30"` (or proportional), standardising pin positions to `(-20, 0)` and `(20, 0)`.

### 4.2 Switch SPST Event Mapping
**Issue**: The `switch_spst` and `switch` definitions was previously mapping to different visual schemas.
**Resolution**: Registered both `'switch'` and `'switch_spst'` within the `ComponentAppearanceEngine` to map to `SwitchProcessor`, ensuring the open/closed lever animations (`class="switch-lever"`) trigger flawlessly across all toggleable nodes on the canvas.

### 4.3 Potentiometer Proportions
**Issue**: Potentiometer requires a third terminal (wiper). Using a flat `-15` to `15` viewBox would crop the top pin.
**Resolution**: Designed a custom proportional viewBox `viewBox="-25 -25 50 40"`, placing the third pin at `{ x: 0, y: -20 }`, keeping horizontal alignment at `{-20, 0}` and `{20, 0}`, thereby matching standard passive spacing while providing perfect bounds.

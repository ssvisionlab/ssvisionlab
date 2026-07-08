# Component Visual Design Standard
## Document ID: SSVL-STD-V1.0
## Category: EDA Component Aesthetics, Grid Alignment & Pin Integration

---

## 1. Design Philosophy

SSVisionLab is an interactive, educational Electronics Design Automation (EDA) platform designed to bridge the gap between abstract academic concepts and concrete schematic systems. The visual design system does not emulate traditional, cluttered CAD software like KiCad or Proteus. Instead, it defines a unique, modern, educational, and high-fidelity interface characterized by structural clarity, geometric consistency, and visual elegance.

*   **Educational First**: Visual elements must emphasize physical meaning. Polarity indicators, junction directions, and functional subdivisions must be legible at first glance.
*   **Engineering Accurate**: Schematic symbols must adhere closely to professional conventions (IEC 60617 / IEEE 315 standards) but with modernized layout spacing and rendering aesthetics.
*   **Modern Flat Design**: No heavy skeuomorphic textures, gradients, or complex bevels. The layout relies on clean outlines, premium flat surfaces, generous negative space, and elegant glowing accent highlights.
*   **Minimal Details**: Only essential operational features are illustrated. Noise-inducing minor lines, manufacturer stamps, or micro-textures are forbidden to prevent visual fatigue during complex circuit configurations.
*   **Unified Visual Appearance**: Every component belongs to the same aesthetic family. They share identical outline weights, corner radius standards, spacing systems, and pin proportions.
*   **Dual-Theme Adaptability**: Every symbol is engineered to render cleanly across both dark backgrounds (e.g., `#080c14` / `#0f1626` Cosmic theme) and light backgrounds without losing contrast or structural readability.

---

## 2. Visual Language

The illustration system adopts a premium "Schematic-Illustrative Hybrid" style, blending professional schematic notation with clean geometric vector art.

*   **Illustration Style**: Minimalist vector geometry. Elements are fully centered and aligned strictly to a default standard grid.
*   **Outline Style**: Consistent SVG stroke rendering with a uniform primary thickness of `2px`. Hand-drawn or tapered vectors are strictly prohibited.
*   **Corner Radii**: A universal corner radius of `2px` is applied to sharp rectangular outlines (e.g., resistors, fuses, switches) to soften technical lines and achieve a modern, approachable feel.
*   **Body Proportions**: Component symbols are mapped to standardized bounding rectangles. Passive two-terminal components (resistors, capacitors, diodes, fuses) maintain an core symbol length of `16px` to `24px` and a width of `8px` to `12px` to keep a balanced visual rhythm.
*   **Visual Simplicity**: All passive structures must be drawn with the minimum possible number of geometric primitives.
*   **Consistency Rules**:
    *   No custom, embedded text styles or arbitrary labels inside the symbol vectors.
    *   Leads (horizontal or vertical terminal lines extending to the pins) must align with the component’s major axis and measure exactly `8px` to `12px` to ensure standard wire anchor clearance.

---

## 3. SVG Standard

To ensure pixel-perfect rendering, crisp snapping, and cross-platform compatibility, all component SVGs must adhere to a strict set of structure and primitive guidelines.

*   **ViewBox Specifications**:
    *   Standard components must use a tight, symmetric viewBox: `viewBox="-12 -12 24 24"` or `viewBox="-20 -20 40 40"` with coordinate origin `(0, 0)` placed precisely at the geometric center.
    *   For multi-terminal, larger boards, a proportional viewBox (e.g., `viewBox="0 0 64 64"`) must be center-aligned.
*   **Recommended Coordinate System**: Center-relative (`0,0` represents the component's origin and pivot point).
*   **Grid Spacing**: 4-pixel base grid units. Major snap intersections are set at `8px` and `12px` coordinates.
*   **Stroke Width**: 
    *   Primary outline/symbol strokes: `2px`.
    *   Subtle detail or decorative accents: `1.5px` or `1px`.
*   **Line Joins**: `round` (e.g., `stroke-linejoin="round"`) to prevent sharp, jagged, or broken corners on rotated components.
*   **Line Caps**: `round` (e.g., `stroke-linecap="round"`) to ensure terminal leads terminate cleanly.
*   **Fill Rules**: Default to `none` for standard schematic lines. Filled shapes (such as diode hulls or LED indicator highlights) must use explicit, flat HEX colors with standard `fill-rule="nonzero"`.
*   **Layer Ordering**:
    1.  *Background shapes* (transparent click-capturing hitboxes).
    2.  *Secondary visual guides* (grid markings, sub-enclosures, polarity marks).
    3.  *Primary structural lines* (outlines, symbols, internal curves).
    4.  *Leads and Connection pins* (lead lines and terminal marker pins).
*   **Supported SVG Primitives**: `<path>`, `<rect>`, `<circle>`, `<polygon>`, `<line>`, `<g>`.
*   **Unsupported SVG Features**: `<foreignObject>`, `<filter>` (glow is handled dynamically via CSS/React filters to preserve performance), `feGaussianBlur` (forbidden inside component source files), external image resources (`<image>`), embed styles (`<style>`), or hardcoded javascript event hooks (`onclick`, etc.).

---

## 4. Component Scale

Component sizing is standardized to ensure neat schematic alignment, preventing visual imbalance where a single component dominates the workspace.

| Component Group | Max Dimensions (px) | Safe Drawing Area (px) | Pin-to-Pin Span (px) |
| :--- | :--- | :--- | :--- |
| **Standard Passives** (Resistors, Caps, Diodes, Fuses) | `40 x 16` | `32 x 12` | `24` |
| **Multi-Terminal** (Potentiometers, Switches) | `40 x 32` | `32 x 24` | `24` (Major axis) |
| **Source / Ground Modules** | `24 x 32` | `20 x 24` | `N/A` (Single Pin) |

*   **Padding**: A minimum of `4px` safe margin is maintained between the outer edge of the symbol and the boundaries of the SVG viewBox.
*   **Visual Balance**: Balanced weight distribution around the center point. Linear passives must have symmetrical lead lines extending outward.
*   **Center Alignment & Origin Placement**: The origin point `(0,0)` is always the central snapping, placement, and rotation pivot. The component's main body is divided symmetrically by this coordinate.

---

## 5. Pin Standard

Pins act as the interactive interfaces of the component library, supporting live wire connection, hover detection, and snapping.

*   **Pin Radius**: `3px` active boundary, with a visual terminal indicator circle of radius `1.5px`.
*   **Visual State Color Codes**:
    *   **Default Pin State**: `#94A3B8` (Slate-400 / subtle metal grey)
    *   **Hover Pin State**: `#06B6D4` (Cyan-500 / electrical focus glow)
    *   **Selected Pin State**: `#38BDF8` (Sky-400 / dynamic focus accent)
    *   **Connected Pin State**: `#10B981` (Emerald-500 / active terminal)
*   **Pin Spacing**: Symmetrical offset from the origin. Standard dual-terminal pins are positioned exactly at `(-12, 0)` and `(12, 0)` (giving a standard total span of `24px`).
*   **Lead Length**: Extension leads must reach from the active component body directly to the pin center, terminating exactly at the coordinate bounds (e.g. `x = -12` and `x = 12`).
*   **Terminal Alignment**: All pins must sit precisely on the major visual axes of the component. Horizontal passives align pins along `y = 0`. Vertical modules (like Ground) align along `x = 0`.

---

## 6. Color System

SSVisionLab components employ a high-contrast, modern palette engineered for extreme readability and aesthetic harmony.

```
 [Primary Outline]    [Primary Fill]       [Active State]      [Pin Connected]
    #D5D9E2             #0F1626             #06B6D4             #10B981
```

### Color Palette (Hexadecimal Values)

| Element / State | Dark Theme Value | Light Theme Value | Operational Meaning |
| :--- | :--- | :--- | :--- |
| **Primary Outline** | `#D5D9E2` | `#1E293B` | Main body outline, terminal leads, and symbol lines |
| **Primary Fill** | `#0F1626` | `#FFFFFF` | Core body surface area |
| **Secondary Fill** | `#172237` | `#F1F5F9` | Accents, passive interior regions, or shield outlines |
| **Metal Leads** | `#94A3B8` | `#64748B` | Terminal extension paths and non-active metal ports |
| **Selection Highlight** | `#38BDF8` | `#0284C7` | Active selection bounding box border and glow |
| **Hover Highlight** | `#06B6D4` | `#0891B2` | Component hover state halo and focal point enhancement |
| **Connection Ready** | `#10B981` | `#059669` | Valid snap targets or completed electrical path joints |
| **Simulation Active** | `#06B6D4` | `#0891B2` | Indicates continuous current or signal carrier states |
| **Error / Fault** | `#EF4444` | `#DC2626` | Overcurrent, short circuit, or incorrect polarity warning |
| **Warning / Limit** | `#F97316` | `#EA580C` | Borderline parameter stress, near-breakdown conditions |

*   **Theme Compatibility**: Colors are selected to ensure a contrast ratio of at least `4.5:1` against standard workspace backgrounds (Dark: `#080c14`, Light: `#F8FAFC`).

---

## 7. Typography

To maintain a clean schematic appearance, raw textual labels are managed outside the component SVGs.

*   **SVG Text Prohibition**: SVG components **must not** contain hardcoded `<text>` tags. Hardcoded text scales poorly, breaks during rotations, and hinders multi-language localization.
*   **External Label Injection**: Component labels (such as names like `R1` or values like `10kΩ`) are rendered dynamically by the React workspace layer using the standard system font (`font-sans` Inter) or technical code font (`font-mono` JetBrains Mono).
*   **Placement Rules**: React labels are systematically offset `16px` vertically above or below the component bounds, remaining parallel to the viewport coordinate system regardless of individual component rotations.

---

## 8. Shadows

*   **Standard SVG Shadows**: **Forbidden**. Static SVG `<filter>` dropshadows, blur paths, or embedded box-shadow CSS are strictly prohibited. They are computationally expensive to calculate on zoom/pan operations and scale poorly.
*   **Dynamic UI Shadows**: Allowed only as workspace-level CSS properties applied to active elements (e.g., using a subtle Tailwind `shadow-lg` or CSS `filter: drop-shadow(0px 0px 8px rgba(6, 182, 212, 0.35))` on hovered or selected elements).

---

## 9. Animation Rules

Interactive feedback must be subtle, fast, and supportive of functional exploration without distracting the user.

*   **Hover Transition**: Smooth scale and outline transition. Bounding boxes or glow layers fade in using an easing curve.
*   **Selection Feedback**: Selected components render a crisp dash-offset boundary animation.
*   **Simulation Glow**: During active simulation, current pathways or visual components (like LEDs) pulse softly using standard CSS keyframes.
*   **Allowed Transitions**: `all 150ms cubic-bezier(0.4, 0, 0.2, 1)`.
*   **Maximum Animation Complexity**: Only one animated parameter (e.g., opacity, stroke-dashoffset, or visual transform scale) may trigger simultaneously per component.

---

## 10. Individual Component Guidelines

### Battery (Voltage Source)
*   **Expected Appearance**: Alternating long thin lines and short thick bars.
*   **Visual Proportions**: Length ratio between long and short plates is `2.5 : 1`. Standard spacing between plates is `4px`.
*   **Unique Characteristics**: Clear `+` symbol placed near the longer plate.
*   **Things to Avoid**: Drawing a complex 3D battery casing with cylindrical terminals.

### Ground (GND Reference)
*   **Expected Appearance**: A central vertical lead terminating in a series of horizontal parallel bars of decreasing lengths.
*   **Visual Proportions**: 3 horizontal lines of lengths `16px`, `10px`, and `4px` spaced exactly `4px` apart.
*   **Unique Characteristics**: Point of lowest line represents the absolute bottom boundary. Single active terminal pin at the top.
*   **Things to Avoid**: Drawing diagonal shading lines or an enclosed triangular ground hull.

### Resistor
*   **Expected Appearance**: Standard rectangular box symbol (IEC compliant) or neat zig-zag (IEEE compliant).
*   **Visual Proportions**: Rectangular box size of `16px` length and `6px` width with `2px` rounded corners. Symmetrical lead lines extending `4px` to each terminal pin.
*   **Unique Characteristics**: Clean, balanced visual weight.
*   **Things to Avoid**: Colored band stripes on the body (values are displayed via external text). Avoid jagged zig-zags with more than 3 peaks.

### Capacitor (Non-Polarized)
*   **Expected Appearance**: Two parallel plates separated by a small dielectric gap.
*   **Visual Proportions**: Vertical plates of length `12px` and thickness `2px`, separated by a gap of `4px`.
*   **Unique Characteristics**: Leads touch the outer faces of the plates symmetrically.
*   **Things to Avoid**: For non-polarized, do not curve either plate. No `+` marks.

### Inductor
*   **Expected Appearance**: A series of adjacent semicircular coils (helix schematic representation).
*   **Visual Proportions**: 4 connected rounded loops, each loop having a diameter of `4px` and a height of `4px`.
*   **Unique Characteristics**: Semicircles must join smoothly with a clean vector path.
*   **Things to Avoid**: Solid filled circles or loops that cross over themselves.

### LED (Light-Emitting Diode)
*   **Expected Appearance**: Standard diode triangle and plate structure, accompanied by two small outgoing light/arrows.
*   **Visual Proportions**: Triangle base length `10px`, height `10px`. Offshoot arrows at `45-degree` angles pointing away from the anode side.
*   **Unique Characteristics**: Color-coded body glow during active simulation (e.g. Red, Green, Blue matching its configuration).
*   **Things to Avoid**: Drawing a standard circular LED bulb housing with dangling physical wire leads.

### Diode (Rectifier)
*   **Expected Appearance**: A filled or outlined triangle pointing towards a vertical blocking line.
*   **Visual Proportions**: Triangle dimensions of `10px x 10px`. Blocking line height of `12px`.
*   **Unique Characteristics**: Flat vertical blocking bar meets the horizontal exit lead line.
*   **Things to Avoid**: Hollow triangles or thick, asymmetrical blocking bars.

### Zener Diode
*   **Expected Appearance**: Standard diode symbol with a modified bent blocking bar resembling a "Z".
*   **Visual Proportions**: Triangle pointing to a blocking bar that has small backward/forward-facing serifs of `2px` at its ends.
*   **Unique Characteristics**: Clean, precise `90-degree` or `45-degree` serifs on the cathode bar.
*   **Things to Avoid**: Bending the bar into curves or drawing unrecognizable, complex hooks.

### Fuse
*   **Expected Appearance**: A standard rectangular box with a continuous lead wire passing through the center.
*   **Visual Proportions**: Box dimensions of `16px x 6px` with a horizontal straight line running completely through the box.
*   **Unique Characteristics**: Semicircular curves or thin straight line in the center showing the fuse filament.
*   **Things to Avoid**: A broken internal filament (unless shown in a blown/fault state).

### Potentiometer
*   **Expected Appearance**: Three-terminal device with a standard resistor body and a perpendicular arrow pointing to the center of the body.
*   **Visual Proportions**: Major resistor body of `16px x 6px`. Wiper arrow of length `8px` with a clean triangular pointer.
*   **Unique Characteristics**: Active pin connected to the tail of the wiper arrow at `(0, -12)`.
*   **Things to Avoid**: Slanted arrows that do not align precisely with the major grid axes.

### Push Button (Momentary Switch)
*   **Expected Appearance**: Two open terminal contacts with a suspended bridging bar and an actuator stem.
*   **Visual Proportions**: Flat contact terminals at `y = 0`. Bridging bar suspended `4px` above the contacts, measuring `14px` long.
*   **Unique Characteristics**: Center stem of length `4px` pointing towards the actuator cap.
*   **Things to Avoid**: Complex, shaded physical push buttons or circular housings.

### Switch (SPST Toggle)
*   **Expected Appearance**: Two open contacts, with one contact connected to a tilted, pivoting lever arm.
*   **Visual Proportions**: Symmetrical terminal pins. Lever arm drawn at a `30-degree` angle, showing the open circuit state.
*   **Unique Characteristics**: Arm clearly clears the target terminal contact when open.
*   **Things to Avoid**: Multi-pole complex mechanical levers.

---

## 11. Accessibility

*   **Color Contrast**: Every element meets or exceeds WCAG AA standards. Contrast ratios between lines, highlights, and backgrounds are strictly maintained.
*   **Color Blindness Considerations**: Information must not be conveyed by color alone. State changes (such as open vs. closed switches, active vs. inactive elements) must always have corresponding structural alterations (e.g., switch lever angle changes, path thickness increments, or dynamic symbols).
*   **Zoom Behavior**: Component SVG parameters must use vector percentages or relative coordinates to scale smoothly from `10%` to `400%` without loss of crisp outlines.
*   **High DPI (Retina) Compatibility**: Pixel-grid alignment prevents sub-pixel rendering blur on modern 4K and mobile display panels.

---

## 12. Future Compatibility

This visual design standard is engineered with forwards compatibility, allowing the platform to support richer rendering layers as the workspace evolves.

```
                  +--------------------------------+
                  |  Unified Component Definition  |
                  +--------------------------------+
                                   |
         +-------------------------+-------------------------+
         |                                                   |
         v                                                   v
+------------------+                               +------------------+
|  Schematic View  |                               |  Component View  |
|  - Classic Sym.  |                               |  - Real-world    |
|  - Clean Paths   |                               |  - Package-TH/SMD|
+------------------+                               +------------------+
```

*   **View Switching**: Without changing the simulation engine or component coordinates, the system can dynamically hot-swap the visual renderer.
*   **Schematic View**: Uses clean, classic, standardized schematic symbols (resistor box, parallel plate capacitor, etc.) adhering strictly to the visual coordinates defined in this system.
*   **Real-World Component View**: Instantiates real-world package illustrations (e.g. 1/4-Watt through-hole axial resistors, ceramic disc capacitors, SMD footprints) while mapping active pins to the exact coordinates specified in this standard, preventing schematic wiring breakages.

---

## 13. Quality Checklist

Every newly designed component must pass this validation checklist prior to inclusion in the SSVisionLab library:

*   [ ] **Correct Scale**: Bounding boxes and safe drawing areas comply with the dimension specifications of Section 4.
*   [ ] **Grid Alignment**: All visual structures, lines, and joints align with the 4-pixel grid.
*   [ ] **Origin Snapping**: The coordinate `(0, 0)` is positioned exactly at the center of the component body.
*   [ ] **Pin Alignment**: Pins sit precisely on the major axes and map to integer coordinates on the snap grid.
*   [ ] **Color System Compliance**: Component strokes and fills utilize only authorized colors from Section 6.
*   [ ] **Universal Stroke Weight**: Major structural outlines use a stroke of exactly `2px`.
*   [ ] **Aesthetic Integrity**: Visual appearance matches the clean, minimalist, flat design style of the platform.

---

## 14. Examples

Below are standard compliant SVG code structures illustrating proper coordinate mapping, stroke configurations, and lead terminations.

### Symmetrical Resistor SVG Example (`viewBox="-12 -12 24 24"`)
```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="-12 -12 24 24" width="24" height="24">
  <!-- Interactive bounding hitbox (Transparent) -->
  <rect x="-12" y="-12" width="24" height="24" fill="transparent" pointer-events="all" />

  <!-- Symmetrical Lead Lines and IEC Resistor Body -->
  <g stroke="#D5D9E2" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none">
    <!-- Left Lead Wire -> Resistor Edge -->
    <line x1="-12" y1="0" x2="-8" y2="0" />
    <!-- Right Lead Wire -> Resistor Edge -->
    <line x1="8" y1="0" x2="12" y2="0" />
    <!-- Rounded Resistor Box Body -->
    <rect x="-8" y="-3" width="16" height="6" rx="2" fill="#0F1626" />
  </g>
</svg>
```

### Polarized Pin Component SVG Example (`viewBox="-12 -12 24 24"`)
```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="-12 -12 24 24" width="24" height="24">
  <!-- Interactive bounding hitbox (Transparent) -->
  <rect x="-12" y="-12" width="24" height="24" fill="transparent" pointer-events="all" />

  <!-- Diode Schematic Symbol and Leads -->
  <g stroke="#D5D9E2" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none">
    <!-- Anode Lead (Left) -->
    <line x1="-12" y1="0" x2="-5" y2="0" />
    <!-- Cathode Lead (Right) -->
    <line x1="5" y1="0" x2="12" y2="0" />
    <!-- Diode Cathode Blocking Bar -->
    <line x1="5" y1="-5" x2="5" y2="5" />
    <!-- Diode Triangle Pointer (Anode -> Cathode direction) -->
    <polygon points="-5,-5 -5,5 5,0" fill="#0F1626" />
  </g>
</svg>
```

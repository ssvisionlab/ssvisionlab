# SSVisionLab CAD
## Golden Analog Design Language & Family Architecture (v1.0 Specification)

This document establishes the permanent, institutional-grade visual design standards and architectural guidelines for the **Analog & Mixed-Signal (AMS)** component family of the SSVisionLab CAD EDA package. 

These standards ensure that all future analog symbols follow a unified geometry, stroke hierarchy, terminal style, typographic placement, and structural responsiveness. Every future symbol in this family must be designed to compile with the **Automatic SVG Geometry Normalization Engine (ASGNE)** and the **Universal Representation Architecture (URA)**.

---

## 1. Overall Design Philosophy

Analog and mixed-signal components play a fundamentally different role in electrical schematics compared to Digital Logic, Passive, or Sequential families. They process continuous-time, voltage-current relationships and signal waves. Consequently, the design philosophy must reflect these physical operations while maintaining strict visual cohesion with the rest of the SSVisionLab library.

### Comparison Across Families
| Family | Visual Metaphor | Visual Elements | Cognitive Load Priority |
| :--- | :--- | :--- | :--- |
| **Passives** | Raw material components | High geometric abstraction, no outlines, direct contact leads | Spatial density & connection flow |
| **Digital Logic** | Unidirectional math | Standardized shapes (D-shapes, curves, bubbles) | Port functionality (inputs left, outputs right) |
| **Sequential** | Complex clock-driven states | Monolithic rectangular boundaries, internal control wedges | Pin layout density & pin naming |
| **Analog & Mixed-Signal** | Amplification, transduction, transduction/power conversion | **Triangles (Gain), Circles (Sources/Modulation), Coils/Solenoids (Magnetic conversion)** | Polarity, signal direction, and isolation |

### Visual Distinctiveness
* **Symmetry and Polarity**: Analog components often represent symmetrical or balanced circuit layouts (e.g., differential inputs). Polarity indicators (`+`, `-`) must be optically weighted so that they are instantly legible at zoom scales from **25% to 400%** without cluttering the component's center of gravity.
* **Signal Flow**: Standard signal flow runs left-to-right (inputs on the left, outputs on the right). Vertical power paths (supply rails at the top, references/ground at the bottom) must follow traditional EDA standards (e.g., KiCad, Altium, Cadence OrCAD) to optimize the readability of feedback loops.
* **Cohesion**: AMS components must use the same stroke weight ratios, terminal designs, and typographic styles as the frozen SSVisionLab families, ensuring that a mixed-signal board (containing resistors, gates, flip-flops, and op-amps) looks like it was drawn by a single, cohesive hand.

---

## 2. Golden Geometry

To ensure perfect alignment on the standard schematic grid, all future analog symbols must adhere to rigid geometric constraints. This section outlines the coordinate envelopes and bounding boxes for the primary analog structures.

The standard reference coordinate space is centered at `(0, 0)` in a standard view box, with connection pins terminated on standard grid boundaries.

```
                  +V (0, -15)
                      |
        IN+ (-15, -5) | \
         o------------|  \
                      |   \   OUT (15, 0)
                      |    >-----o
         o------------|   /
        IN- (-15, 5)  |  /
                      | /
                  -V (0, 15)
```

### A. Operational Amplifier & Comparator
* **Shape**: Horizontal isosceles triangle pointing to the right.
* **Vertices**: Left corners at `x = -10, y = -15` and `x = -10, y = 15`. Right-pointing apex at `x = 15, y = 0`.
* **Lead Insets**: 
  * Non-Inverting Input (`IN+`): Left side of the triangle at `y = -7.5`, leading horizontally from `x = -17` to `x = -10`.
  * Inverting Input (`IN-`): Left side of the triangle at `y = 7.5`, leading horizontally from `x = -17` to `x = -10`.
  * Output (`OUT`): Leading horizontally from apex `x = 15` to `x = 17`.
  * Supply Pins (`+V` / `-V`): Centered at `x = 0`, vertical lines leading from `y = -15` to `y = -7.5` and `y = 7.5` to `y = 15` respectively.
* **Distinction (Comparator)**: For comparators, the triangle size remains identical, but the internal region must leave sufficient visual room for a hysteresis symbol (Schmitt trigger icon) or an open-collector output symbol.

### B. Instrumentation Amplifier
* **Shape**: Symmetrical trapezoid representing differential-to-single-ended gain stages.
* **Boundary Box**: Left vertical boundary `x = -12`, right vertical boundary `x = 12`.
* **Height**: Extends from `y = -20` to `y = 20`.
* **Slope**: Left width `y = [-17.5, 17.5]`, right width `y = [-7.5, 7.5]`.
* **Pins**: 
  * Inputs (`IN+`, `IN-`): `x = -17` to `x = -12` at `y = -10` and `y = 10` respectively.
  * Gain pins (`RG+`, `RG-`): Vertical or horizontal leads depending on package layout standards.

### C. Voltage, Current, & Controlled Sources
* **Shape**: Perfect circle of radius `r = 10` centered at `(0, 0)`.
* **Controlled Sources**: Perfect rotated square (diamond shape) centered at `(0, 0)` with vertices at `(0, -10)`, `(10, 0)`, `(0, 10)`, and `(-10, 0)`.
* **Internal Symbols**:
  * **Independent DC**: `+` sign at the top half, `-` sign at the bottom half, or a solid battery bar representation.
  * **Independent AC (Sine wave)**: A single period of a sine wave starting at `x = -5, y = 0`, peak at `y = -3`, trough at `y = 3`, ending at `x = 5, y = 0`.
  * **Current Source**: Single-headed arrow running through the center from `y = 7` to `y = -7` (or vice-versa).
  * **Controlled Voltage/Current**: The diamond boundary must encompass the corresponding internal indicator (arrow or polarity) scaled down to 75% of standard source size to avoid boundary clipping.

### D. Transformers & Relays (Magnetic Conversion)
* **Shape**: Multi-coil coupling layout with clear physical isolation boundaries.
* **Transformer Coils**: Two parallel, vertically running sets of 3 or 4 semi-concentric loops facing away from each other.
  * Primary Coil Centers: `x = -6`. Loop radius `r = 3.5`.
  * Secondary Coil Centers: `x = 6`. Loop radius `r = 3.5`.
  * Isolation Core: Two thin vertical lines at `x = -1.5` and `x = 1.5`, running from `y = -12` to `y = 12`.
* **Relay Coils**: Standard rectangular box coil `15 x 6` or winding loops, magnetically coupled via a dashed line to a set of switch terminals (SPDT, DPDT) placed at least `15` units away to ensure isolation visual priority.

### E. Oscillators (Mixed-Signal Clocks)
* **Shape**: Square enclosure `20 x 20` representing modular integration.
* **Internal Dividing Line**: A diagonal splitting path from bottom-left to top-right, or a centered split.
* **Visual Representation**: Left-side analog waveform (sine waves, triangle wave) and right-side digital waveform (square wave output).

---

## 3. Stroke Hierarchy

Consistent stroke weight is the primary vector for establishing professional-grade hierarchy. Symbols that violate this look uneven, cluttered, or amateurish under modern high-resolution display scaling.

```
  ======================================================================
  STEREOTYPE / USAGE                      STROKE WEIGHT     STYLE/CAPS
  ======================================================================
  Primary Outlines & Envelopes            2.4 px            round-join
  (OP-AMP triangle, Source circle, etc.)

  Connection Leads & Terminal Lines       2.4 px            round-cap

  Secondary Internal Structures           1.8 px            round-join
  (Sine waves, arrows, Schmitt trigger)

  Terminal Pin Circles                    1.8 px            white-fill

  Internal Core / Reference Lines         1.2 px            dash-array / thin
  ======================================================================
```

* **Color Standard**: Every stroke in professional mode must use `stroke="currentColor"` and `fill="none"` (except terminal fills) to dynamically inherit the workspace's theme colors.

---

## 4. Terminal Standards

To ensure perfect integration with the existing Golden Symbol Library, all future analog terminals must reuse the standardized pin terminal system:

* **Outer Concentric Circle (Masking)**:
  * Radius `r = 3.0` px.
  * Stroke weight: `1.8` px (`stroke="currentColor"`).
  * Fill: `#ffffff` (essential to mask underlying wires and grid lines in the workspace environment).
* **Inner Concentric Circle (Contact Point)**:
  * Radius `r = 1.0` px.
  * Active rendering rules (such as connection indicators, hover highlight, and selection glow) are fully handled by the Workspace, meaning the static SVG must only declare clean, unadorned terminal geometry centered perfectly at the electrical coordinates specified in `pins.json`.

---

## 5. Typography

Analog schematics require extremely precise placement of labels, values, and polarity signs to avoid collisions during multi-pin connections.

```
                       RefDes (U1A)
                        +V (0, -15)
                            |
                     +   \  |
              IN+ ---     \ |
                           \|
                            |------ OUT
                           /|
              IN- ---     / |
                     -   /  |
                            |
                        -V (0, 15)
                       Value (LM741)
```

### A. Reference Designators and Values
* **Reference Name (RefDes)**: Place at the top of the component envelope, offset vertically by at least `12px` from the topmost geometry. Format: `U1A`, `G1`, `X1`.
* **Component Value**: Place at the bottom of the component envelope, offset vertically by `12px` from the bottom-most geometry. Format: `OPA2134`, `LM311`, `10MHz`.
* **Font Family**: Primary sans-serif font family defined in the workspace (`font-family="system-ui, sans-serif"`).

### B. Gain, Polarity, and Source Annotations
* **Op-Amp Input Polarities**:
  * Polarity signs (`+` and `-`) must be aligned vertically with their corresponding input pins.
  * Horizontal offset: `4px` inside the left edge of the triangle (`x = -6`).
  * Text style: `font-size="6"`, `font-weight="bold"`, `fill="currentColor"`, and centered text anchor (`text-anchor="middle"`).
* **Source Values**:
  * For power or current sources, values (e.g., `5V`, `12V`, `I_SRC`) must be dynamically placed to the side opposite to the connecting leads (typically left or right, depending on layout).

---

## 6. Educational Representation

SSVisionLab components must support both a sleek, professional, high-density schematic representation and an intuitive, explanatory educational mode.

| Metric | Professional Mode | Educational Mode |
| :--- | :--- | :--- |
| **Backdrop Fill** | `fill="none"` | `fill="#3b82f6" fill-opacity="0.08"` (Soft blue tint for analog) |
| **Outline Stroke** | `stroke="currentColor" stroke-width="2.4"` | `stroke="#1e3a8a" stroke-width="2.0"` (Deep blue accent) |
| **Internal Labels** | Minimal text | Explicit functional labels (e.g., "NON-INV", "INV", "OUT", "VCC+", "VEE-") in highly legible small sans-serif fonts |
| **Grid Boundary** | Hidden grid boundaries | Subtle visual bounds indicator |

### Rules for Educational Text:
* Text size must not exceed `3.5px` to prevent clipping or spilling.
* Keep text-anchors centered.
* Background opacity must remain below `0.1` to maintain contrast with the primary black or white grid background.

---

## 7. URA Compatibility

Every analog component must support the standard **Universal Representation Architecture (URA)** lifecycle stages:

1. **Professional View**: Minimalist industry-standard symbols following standard IEEE/IEC conventions.
2. **Educational View**: Augmented visual representations with helper labels and color-coded regions.
3. **Future PCB Footprint (2D Layout)**: The asset loader matches pin IDs (e.g., `1`, `2`, `3`, `V+`, `V-`) to corresponding mechanical landing pads (e.g., SOIC-8, SOT-23-5, TO-99) without modifying schematic connectivity.
4. **Future 3D Mechanical Model**: Bounding dimensions map directly to physical height, width, and depth models (STEP, glTF).
5. **Future SPICE Simulation**: Pins map to physical node numbers in SPICE netlists (e.g., `.subckt opamp IN+ IN- V+ V- OUT`). Electrical coordinate indexes in `pins.json` must align perfectly with standard SPICE pin-ordering sequences.

---

## 8. ASGNE Compatibility

The **Automatic SVG Geometry Normalization Engine (ASGNE)** acts as the compiler and validator for the component library. To prevent compile-time normalization failures, all future SVG files in the analog family must strictly adhere to the following principles:

* **Symmetrical Bounding**: The center of the component body's geometry must align perfectly with the origin `(0, 0)`.
* **Lead Inset Invariance**: Leads must extend from the body out to the bounding box boundaries in exactly equal, opposite lengths.
* **No Inline ViewBox Hardcoding**: Coordinate offsets must not rely on custom nested transform translations (`transform="translate(x, y)"`) inside outer group tags. Elements must be drawn directly using explicit Cartesian coordinates.
* **Precise Radius Scales**: Path commands for arcs and circles must use integer or highly accurate decimal numbers to prevent geometric rounding mismatches across browser engines.

---

## 9. Golden Review Checklist

Before any future analog symbol is merged into the SSVisionLab library, it must pass a 100% rigorous peer review satisfying this Golden Checklist. Any checklist item marked failed means the symbol is sent back to the draft stage.

```
  =============================================================================
  ✓ ID   CHECKLIST ITEM                  ACCEPTANCE CRITERIA
  =============================================================================
  [ ] 01  Symmetry & Balance             Body geometry is centered perfectly at (0,0)
                                         with no skew or unexpected visual drift.
                                         
  [ ] 02  Scale-Invariant Readability    The component outline, pins, and labels are
                                         perfectly recognizable at 25%, 50%, 100%,
                                         200%, and 400% zoom levels.
                                         
  [ ] 03  Pin Rhythm & Grid Spacing      Terminal pins land precisely on grid multi-
                                         ples of 10 or 20 units. No odd offsets.
                                         
  [ ] 04  Typography Alignment           RefDes, Values, and polarities do not
                                         collide with pins or active leads.
                                         
  [ ] 05  Terminal Consistency           Pins use standard 3px/1.8px concentric
                                         circles with #ffffff mask fill.
                                         
  [ ] 06  Stroke Hierarchy Alignment     Main body outlines are exactly 2.4 px,
                                         details are 1.8 px, and markers are 1.2 px.
                                         
  [ ] 07  ASGNE Dynamic Normalization    The SVG compiles under ASGNE without manual
                                         coordinate offsets or scale parameters.
                                         
  [ ] 08  URA Multi-state Compliance     The file structure exposes separate group
                                         folders for /representations/professional
                                         and /representations/educational.
                                         
  [ ] 09  Rotational & Mirror Safety     The component remains logically readable and
                                         isomorphic under 90, 180, 270 degree
                                         rotations and horizontal/vertical mirroring.
                                         
  [ ] 10  Snapping Accuracy              Pin terminal centers align exactly with
                                         connection wire snapping indicators.
  =============================================================================
```

---

## Future Expansion Strategy

The Analog & Mixed-Signal family will be rolled out in modular steps following this visual language:
1. **Sprint A2**: Operational Amplifiers & Comparators
2. **Sprint A3**: Multi-Terminal Regulators (LDOs, Buck-Boost controllers)
3. **Sprint A4**: Integrated Mixed-Signal Blocks (ADCs, DACs, Phase-Locked Loops)

Following this sequence guarantees that the SSVisionLab CAD suite delivers a cohesive, world-class design environment built for long-term production usage.

# SSVisionLab Design System v1.0
## Status: APPROVED & FROZEN

This document establishes the official **SSVisionLab Design System v1.0** specifications. It serves as the constitution and complete visual identity guidelines for all future schematic capture symbols, wires, labels, interactive states, and CAD workspace views.

---

## SECTION 1: Design Philosophy

An SSVisionLab schematic represents the intersection of pristine industrial design, academic rigor, and professional engineering clarity. It has its own modern, premium identity:

*   **Engineering-First**: Pure vector drafting without artificial skeuomorphism. It looks like a high-end vector CAD layout or blueprint.
*   **Minimalist & Readable**: No heavy black fills or thick line clutter. Components utilize balanced line-weights, clean labels, and elegant spacing.
*   **Academic Clarity**: Symbols align with modern technical illustration standards, feeling at home in an research paper, a hardware data sheet, or an educational textbook.
*   **Industrial Precision**: Designed with Swiss grid layout precision, ensuring perfectly snapped, readable nets even in high-complexity designs.

---

## SECTION 2: Visual Principles

*   **Consistency**: Identical stroke widths, colors, label offsets, and terminal shapes across all component families.
*   **Simplicity**: Stripping out all redundant decorative elements. Graphics are reduced to their absolute structural minimum.
*   **Readability**: High contrast levels, balanced font weights, and clear line-to-symbol ratios.
*   **Symmetry & Optical Balance**: Ensuring components are centered physically and balanced visually relative to their leads and bodies.
*   **Negative Space**: Giving symbols and labels ample "breathing room" to prevent information overlapping.
*   **Visual Hierarchy**: Thin lines for decoration/interior fills, medium lines for body structures, and thick lines for active interactive components.
*   **High DPI Optimization**: Clean rendering on Retina, OLED, and 4K displays.
*   **Low Zoom Clarity**: Symbol shapes must be distinguishable even when zoomed out to 25%.

---

## SECTION 3: Grid Philosophy

*   **Major Grid**: Defined on a **10-unit** coordinate grid. All component origins, lead ends, and wire routing must snap to the 10-unit grid.
*   **Minor Grid**: Defined on a **5-unit** coordinate grid. Sub-details, internal labels, and small visual elements snap to the 5-unit grid.
*   **Component Spacing**: A recommended minimum of **40 units** between adjacent component boundaries.
*   **Wire Spacing**: Parallel wires must maintain a spacing of at least **10 units** to prevent visual overlap.
*   **Rotation**: Strictly limited to orthogonal increments: **0°, 90°, 180°, and 270°**.
*   **Mirroring**: Horizontal and vertical flipping must occur relative to the component's optical origin `(0, 0)` to guarantee pin positions remain aligned on-grid.

---

## SECTION 4: Stroke System

Our vector stroke hierarchy is strictly standardized:

| Element Type | Stroke Width | Color | Style | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Body Outline** | `2.0` | Base Contrast (Slate-800) | Solid | Defines core structural symbol bounds |
| **Leads / Pins** | `2.3` | Mid Contrast (Slate-400) | Solid | Direct electrical terminal extensions |
| **Detail Elements** | `1.5` | Light Contrast (Slate-300) | Solid | Internal markings (e.g. arrows, polarity signs) |
| **Wire Segment** | `2.0` | Theme Wire (Emerald-500) | Solid | Standard schematic copper connections |
| **Hover Outline** | `1.0` | Gray Theme (#8A909A) | Dashed (`4 3`) | Renders in overlays layer during hover state |
| **Selection Outline** | `1.5` | Blue Theme (#38BDF8) | Solid | Renders around selected components |
| **Text Stroke** | `0.0` (Fill Only) | Dark Slate (#1E293B) | Solid | Text labels are rendered with standard fills |

---

## SECTION 5: Corner Radius System

Arbitrary rounded curves are strictly prohibited. The platform utilizes a deterministic corner radius scheme:

*   **Sharp Angles (0px)**: Used for functional electronic points (junctions, leads, pin endings, triangular diode arrows).
*   **Small Radius (2px)**: Used for small IC packages, gates, logic boxes, and minor sub-enclosures.
*   **Medium Radius (4px)**: Standard for primary component enclosures, resistor bodies, and interactive overlay boundaries (hover/selection boxes).
*   **Large Radius (8px+)**: Reserved for high-level module grouping boxes, block diagrams, and instruments.

---

## SECTION 6: Terminal System

Visual terminal circles (pin heads) are a crucial alignment cue in SSVisionLab:

*   **Size**: Fixed at a standard radius of **3.0 units** inside every `component.svg`.
*   **Stroke**: `1.5 units` width.
*   **Fill**: Same color as leads (`#94A3B8` or similar) with solid white background centers to preserve high contrast.
*   **Visibility**: Terminal circles are drawn directly into the SVG asset so they remain perfectly aligned with physical body leads.
*   **Connection**: Wire endpoints must terminate exactly concentric with the mathematical center `(cx, cy)` of the terminal circles.

---

## SECTION 7: Optical Balance

*   **Mathematical Center**: The geometric bounding box center of all SVG nodes.
*   **Visual Center**: The subjective point where a component's focal mass appears balanced.
*   **Optical Centering Directive**: Every component symbol must be centered visually relative to the `(0, 0)` coordinate.
    *   *Example*: For symmetric passives (resistors, capacitors), the physical center must be exactly `(0, 0)`.
    *   *Example*: For asymmetric devices (polarized caps, diodes, LEDs), the center must be adjusted slightly to offset visual weight, ensuring that rotational operations feel balanced and do not cause awkward layout shifts.

---

## SECTION 8: Whitespace Rules

Whitespace is an active design element:

*   **Minimum Padding**: No graphical mark may reside within **4.0 units** of the component's logical connection pins.
*   **Hover Outline Padding**: Fixed at **4.0 units** beyond the bounds of the component's visual artwork.
*   **Selection Outline Padding**: Fixed at **5.0 units** to provide clear hierarchical separation between hover states and selected states.
*   **Label Offsets**: All text labels (Reference Designators, values) must be offset by a minimum of **8.0 units** from the closest symbol line.

---

## SECTION 9: Component Families

Each component family shares a distinct, cohesive visual language:

*   **Passive**: Linear bodies, balanced terminals, medium-weight outlines (e.g. rectangular boxes for resistors, parallel lines for capacitors).
*   **Logic (Gates)**: Distinct geometric standard shapes (AND, OR, NOT, XOR) with thin, sharp terminal extensions.
*   **Sequential (Flip-Flops)**: Clean rectangular enclosures with standard interior functional lettering and triangle-clock indicators.
*   **Arithmetic**: Large square modules featuring mathematical operations inscribed clearly in mono-typography.
*   **Analog**: Soft-edged functional drawings, curved amplifier triangles, and clean transistor nodes.
*   **Power / Ground**: Descending stacked horizontal bars or outward arrows pointing to voltage levels.
*   **Sources**: Perfectly circular shapes enclosing standard wave indicators (sine, square, DC line).
*   **Instruments**: Compact square blocks containing digital displays or analog dials.
*   **MCU / FPGA**: Multi-pin block shapes with standard pin spacings, internal registers, and clear board markings.
*   **Memory**: Multi-byte layouts with logical data and address rails.
*   **Support**: Generic connectors, pin headers, test points, and jumper blocks.

---

## SECTION 10: Typography

*   **Primary Font**: `Inter`, UI-sans-serif. Used for user interfaces, control bars, and settings.
*   **Secondary Font**: `JetBrains Mono` or standard monospace. Used for code, values, pin labels, and reference designators.
*   **Default Sizing**:
    *   **Reference Designators (e.g., R1, C2)**: Size `12px` / `0.75rem`, Bold.
    *   **Values (e.g., 10k, 100nF)**: Size `10px` / `0.625rem`, Medium.
    *   **Pin Names / Numbers**: Size `8px` / `0.5rem`, Regular.
*   **Alignment**: Text blocks must be horizontally and vertically centered with text anchors to prevent shifting when values are updated.

---

## SECTION 11: Color System

The platform supports a high-contrast theme layout optimized for professional CAD work:

| State / Layer | Light Theme | Dark Theme |
| :--- | :--- | :--- |
| **Workspace Canvas** | Off-white (`#F8FAFC`) | Dark Charcoal (`#0F172A`) |
| **Grid Dots** | Light Blue-Gray (`#E2E8F0`) | Deep Slate (`#1E293B`) |
| **Symbol Fills** | Semi-transparent Cream | Dark Semi-transparent |
| **Wires (Default)** | Emerald Green (`#10B981`) | Emerald Green (`#10B981`) |
| **Wires (Selected)** | Amber Gold (`#FBBF24`) | Amber Gold (`#FBBF24`) |
| **Wires (Net Highlight)** | Cyan (`#38BDF8`) | Cyan (`#38BDF8`) |
| **Hover Outline** | Medium Gray (`#8A909A`) | Medium Gray (`#8A909A`) |
| **Selection Glow** | Sky Blue (`#38BDF8`) | Sky Blue (`#38BDF8`) |
| **Errors / Warnings** | Rose Red (`#F43F5E`) | Rose Red (`#F43F5E`) |

---

## SECTION 12: Animation Guidelines

All interaction animations are optimized for responsive feedback and must remain subtle to maintain a professional, low-distraction environment:

*   **Hover Transitions**: Soft opacity changes over a duration of `100ms` to `150ms`. No wild scaling.
*   **Selection Border**: Instant drawing (or minor fade of `120ms`) to give the editor a snappy, latency-free desktop experience.
*   **Snap Circle**: Smooth `animate-ping` effect with a duration of `1.5s` and an inner static snap ring to emphasize connection alignment.
*   **Simulation States**: Dynamic coloring (e.g., changing wire colors to represent active voltage or current flow) with subtle fade-ins over a duration of `200ms`.

---

## SECTION 13: Accessibility

*   **Contrast Ratios**: All text labels and interactive strokes must maintain a minimum contrast ratio of **4.5:1** against the canvas background.
*   **Scalability**: Visual elements, line widths, and fonts must remain crisp and readable across standard CAD zoom levels:
    *   **25%**: High-level block shapes and primary net routes must be clearly distinguishable.
    *   **50%**: Major symbols and main reference designators must be fully readable.
    *   **100%**: Native viewing size. All elements, values, and pin names must be perfectly clear.
    *   **200% - 400%**: Detail inspection. Text must render cleanly without pixelation.
*   **Color Blind Compatibility**: Net highlighting and state warnings must use distinct dash styles or thickness changes alongside color changes to ensure accessibility for color blind engineers.

---

## SECTION 14: Golden Symbol Rules

Every future component added to the SSVisionLab Symbol Library must strictly adhere to the following mandates:

1.  **Uniform Visual Language**: All symbols must feel like they were drawn by the same designer under the same drafting table.
2.  **Strict Optical Centering**: Mathematical or visual balance must center exactly at the local origin `(0, 0)`.
3.  **Strict Stroke Hierarchy**: Follow the exact line widths declared in Section 4.
4.  **Grid Consistency**: Terminals must align on a 10-unit grid, sub-details on a 5-unit grid. No fractions.
5.  **Standard Terminal Circle Size**: All terminal rings must have exactly `r="3"` visual markings concentric with logical coordinates.
6.  **Uncluttered Workspace**: No hardcoded text elements or active interactive states should be baked inside individual symbols.

---

## SECTION 15: Professional Quality Checklist

Each new component must pass this validation list before acceptance:

*   [ ] **Visual Balance**: Is the component visually balanced relative to its ports and body?
*   [ ] **Optical Centering**: Is the component's center of mass accurately positioned at the local origin?
*   [ ] **Grid Alignment**: Do all leads and terminals end precisely on the 10-unit coordinate grid?
*   [ ] **Rotation**: Does the component rotate cleanly without causing off-grid pin displacement?
*   [ ] **Mirroring**: Does horizontal/vertical mirroring flip the component without disconnecting its pins?
*   [ ] **Wire Attachment**: Do wires terminate perfectly concentric with terminal circle centers?
*   [ ] **Readability**: Are text labels, values, and designators positioned legibly without overlapping?
*   [ ] **Zoom Test**: Is the symbol clearly distinguishable at 25% zoom, and are labels legible at 50%?
*   [ ] **Family Consistency**: Does it follow the established stylistic norms of its respective family?
*   [ ] **SSVisionLab Identity**: Does it represent the clean, academic, premium design ethos of the platform?

---

## SECTION 16: Future Workflow

SSVisionLab follows a strict, non-bulk component introduction workflow:

```
  DESIGN        ──>       REVIEW        ──>       IMPROVE        ──>       FREEZE        ──>       RELEASE
(Draw symbol &         (Inspect grid,          (Fine-tune          (Lock metadata          (Add to main
define pins.json)      geometry & math)        visual balance)       and coordinates)         library)
```

No automated bulk generation of component libraries is allowed. Every symbol must undergo individual manual and automated verification to preserve the golden standards of **SSVisionLab v2.0**.

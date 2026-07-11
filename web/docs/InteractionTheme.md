# Centralized Interaction Theme System (v1.0)
## Status: FROZEN

This document specifies the architecture, purpose, and usage guidelines for the **SSVisionLab Centralized Interaction Theme System**. Under Sprint W6.4.1, all interaction-related visual styling has been decoupled from rendering logic and consolidated into a single file.

---

## 1. Purpose

To ensure that the visual appearance of the CAD editor can be updated, refined, or rebranded without editing core logic or mathematical calculations. By separating **"When something happens"** (Logic) from **"How it looks"** (Style), the codebase remains incredibly maintainable, scalable, and resistant to regression bugs.

---

## 2. Architecture & Separation of Concerns

The architecture relies on a strict distinction between **Interaction Logic** and **Interaction Theme**:

```
┌────────────────────────────────────────────────────────┐
│                   INTERACTION SYSTEM                   │
└────────────────────────────────────────────────────────┘
                            │
         ┌──────────────────┴──────────────────┐
         ▼                                     ▼
┌──────────────────┐                  ┌──────────────────┐
│ INTERACTION LOGIC│ ──[Request]───>  │INTERACTION THEME │
│  (How & When)    │                  │  (Visual Style)  │
├──────────────────┤                  ├──────────────────┤
│ - Hover state    │                  │ - Stroke colors  │
│ - Selections     │                  │ - Stroke widths  │
│ - Active Snaps   │                  │ - Opacities      │
│ - Drag actions   │                  │ - Dash patterns  │
│ - Wire routing   │                  │ - Corner radii   │
└──────────────────┘                  └──────────────────┘
```

### The Golden Rule
- **Interaction Logic** determines **WHEN** an interaction occurs (e.g. tracking mouse hover states, verifying if a connection is snapped, maintaining the list of selected nodes).
- **Interaction Theme** determines **HOW** that interaction is visualized (e.g. what stroke color, padding value, line width, or dash pattern to render). The logic never hardcodes styling properties.

---

## 3. How Themes Work

The theme is declared in `src/theme/InteractionTheme.ts`. It exports a strongly typed, immutable configuration object:

```typescript
export const InteractionTheme = {
  hover: {
    stroke: '#8A909A',
    strokeWidth: '1',
    strokeDasharray: '4,3',
    strokeOpacity: '0.75',
    rx: '4',
    padding: 4,
  },
  selection: {
    stroke: '#38BDF8',
    strokeWidth: '1.5',
    fill: 'rgba(56, 189, 248, 0.08)',
    rx: '4',
    padding: 5,
  },
  ...
};
```

Renderers (such as `WorkspaceView` and `SymbolSelectionStyle`) import this object directly. For instance:
- `SymbolSelectionStyle.getHoverRect` fetches padding and stroke parameters from `InteractionTheme.hover`.
- The wire renderer in `WorkspaceView` computes dynamic highlight overlays from `InteractionTheme.wireGlow`.

---

## 4. How to Customize Styles

To modify any visual interaction element, you only need to edit **`src/theme/InteractionTheme.ts`**. 

For example, to change the hover outline style from a subtle **Gray Dashed** border to an **Orange Solid** border with more spacing, update the `hover` properties in `src/theme/InteractionTheme.ts`:

```typescript
// Changing styles in InteractionTheme.ts
hover: {
  stroke: '#F97316',      // Gray -> Orange
  strokeWidth: '1.5',
  strokeDasharray: 'none', // Dashed -> Solid
  strokeOpacity: '1.0',
  rx: '4',
  padding: 8,             // Padding 4 -> 8
}
```

This single-point modification changes the styling across all schematic components without touching any workspace drawing logic.

---

## 5. Adding New Interaction Styles

If you need to introduce a new interactive visualization layer (e.g., simulation warnings, trace route tracks, or thermal heat map overlays):

1. **Extend the Type Definition**:
   Add a new interface and field in `InteractionThemeType` inside `src/theme/InteractionTheme.ts`:
   ```typescript
   export interface SimulationHighlightTheme {
     activeStroke: string;
     pulseSpeed: string;
   }
   ```
2. **Assign Values**:
   Declare your values within the `InteractionTheme` export block.
3. **Reference in Renderer**:
   Import `InteractionTheme` in your rendering module and apply the property variables directly onto your SVG nodes.

---

## 6. Version History

- **v1.0 (Current)**: Established the decoupled theme system covering hover boxes, selection bounds, snapping indicators, wire previews, wire selection glows, and selection rectangles. Locked as **FROZEN**.

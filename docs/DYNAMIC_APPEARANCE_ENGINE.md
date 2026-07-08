# Dynamic Appearance Engine

## Scope

This sprint implements the first complete dynamic appearance pipeline for the active simulator runtime.

## Supported components

- Resistor: updates color bands from the resistance property.
- LED: updates dome, collar, die, highlight, and glow from the color and power-state properties.
- Switch: updates the lever state from the closed property.

## Rendering flow

1. The properties inspector writes values through the component property model.
2. The component renderer re-renders the SVG for the affected component.
3. The appearance engine selects the registered processor for the component definition.
4. The processor mutates the existing SVG nodes in place without replacing the SVG.

## Notes

- The pipeline intentionally reuses the existing SVG renderer and appearance processors instead of introducing a second rendering system.
- Changes remain targeted to the edited component instance, which preserves performance and selection state.
- The current implementation is intentionally limited to the supported components above.

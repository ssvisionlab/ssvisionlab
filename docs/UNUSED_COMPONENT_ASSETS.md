# Unused Component Assets Audit

## Summary

A repository-wide scan found 53 SVG files under the requested areas.

- No SVG files were found under dist/.
- No SVG files were found under src/ aside from a small legacy library set under src/core/standards/library/.
- The current runtime does not directly import the component-library/passive/ SVGs.
- ComponentDefinitionLoader.ts is currently using embedded SVG markup rather than reading disk SVG files directly.
- The runtime does use a small set of public assets for the shell UI and the example package assets served from public/component-library/examples/.

## Lifecycle Status Summary

Each non-runtime asset in this audit has been assigned exactly one lifecycle status.

- ACTIVE_RUNTIME: [public/blue_pill.svg](../web/public/blue_pill.svg), [public/uno_board.svg](../web/public/uno_board.svg), [public/favicon.svg](../web/favicon.svg)
- AUTHORING_SOURCE: [component-library/passive](../web/component-library/passive)
- FALLBACK: [public/boards](../web/public/boards), [public/component-library/passive](../web/public/component-library/passive)
- EXAMPLE_ONLY: [component-library/examples](../web/component-library/examples), [public/component-library/examples](../web/public/component-library/examples)
- LEGACY: [src/core/standards/library](../web/src/core/standards/library)
- UNUSED: [public/nucleo_board.svg](../web/public/nucleo_board.svg), [public/esp32_board.svg](../web/public/esp32_board.svg), [public/basys3_board.svg](../web/public/basys3_board.svg), [public/icons.svg](../web/public/icons.svg), [public/icons/icons.svg](../web/public/icons/icons.svg)

## Runtime Assets

These are the SVGs that are currently reachable by the live app/runtime shell.

- [public/blue_pill.svg](../web/public/blue_pill.svg)
  - Imported by runtime? Yes, via App.tsx as /blue_pill.svg.
  - Referenced by ComponentDefinitionLoader.ts? No.
  - Referenced by any React component? Yes, App.tsx.
  - Only a build artifact? No.
  - Only an example/demo asset? No.
  - Completely unused? No.

- [public/uno_board.svg](../web/public/uno_board.svg)
  - Imported by runtime? Yes, via App.tsx as /uno_board.svg.
  - Referenced by ComponentDefinitionLoader.ts? No.
  - Referenced by any React component? Yes, App.tsx.
  - Only a build artifact? No.
  - Only an example/demo asset? No.
  - Completely unused? No.

- [public/favicon.svg](../web/favicon.svg)
  - Imported by runtime? Yes, via index.html.
  - Referenced by ComponentDefinitionLoader.ts? No.
  - Referenced by any React component? No.
  - Only a build artifact? No.
  - Only an example/demo asset? No.
  - Completely unused? No.

- [public/component-library/examples/resistor/schematic.svg](../web/public/component-library/examples/resistor/schematic.svg)
  - Imported by runtime? Indirectly, via the example package loading path used by workspace/components.
  - Referenced by ComponentDefinitionLoader.ts? No.
  - Referenced by any React component? Yes, indirectly through workspace/example asset loading.
  - Only a build artifact? No.
  - Only an example/demo asset? Yes.
  - Completely unused? No.

- [public/component-library/examples/resistor/icon.svg](../web/public/component-library/examples/resistor/icon.svg)
  - Imported by runtime? Indirectly, via the example package loader.
  - Referenced by ComponentDefinitionLoader.ts? No.
  - Referenced by any React component? Yes, indirectly.
  - Only a build artifact? No.
  - Only an example/demo asset? Yes.
  - Completely unused? No.

- [public/component-library/examples/led/component.svg](../web/public/component-library/examples/led/component.svg)
  - Imported by runtime? Indirectly, via the example package loader.
  - Referenced by ComponentDefinitionLoader.ts? No.
  - Referenced by any React component? Yes, indirectly.
  - Only a build artifact? No.
  - Only an example/demo asset? Yes.
  - Completely unused? No.

- [public/component-library/examples/led/icon.svg](../web/public/component-library/examples/led/icon.svg)
  - Imported by runtime? Indirectly, via the example package loader.
  - Referenced by ComponentDefinitionLoader.ts? No.
  - Referenced by any React component? Yes, indirectly.
  - Only a build artifact? No.
  - Only an example/demo asset? Yes.
  - Completely unused? No.

## Canonical Assets

These are the source-of-truth authoring assets for passive components.

- [component-library/passive/resistor/component.svg](../web/component-library/passive/resistor/component.svg)
- [component-library/passive/resistor/icon.svg](../web/component-library/passive/resistor/icon.svg)
- [component-library/passive/led/component.svg](../web/component-library/passive/led/component.svg)
- [component-library/passive/led/icon.svg](../web/component-library/passive/led/icon.svg)
- [component-library/passive/battery/component.svg](../web/component-library/passive/battery/component.svg)
- [component-library/passive/battery/icon.svg](../web/component-library/passive/battery/icon.svg)
- [component-library/passive/ground/component.svg](../web/component-library/passive/ground/component.svg)
- [component-library/passive/ground/icon.svg](../web/component-library/passive/ground/icon.svg)
- [component-library/passive/switch_spst/component.svg](../web/component-library/passive/switch_spst/component.svg)
- [component-library/passive/switch_spst/icon.svg](../web/component-library/passive/switch_spst/icon.svg)
- [component-library/passive/capacitor/component.svg](../web/component-library/passive/capacitor/component.svg)
- [component-library/passive/capacitor/icon.svg](../web/component-library/passive/capacitor/icon.svg)
- [component-library/passive/diode/component.svg](../web/component-library/passive/diode/component.svg)
- [component-library/passive/diode/icon.svg](../web/component-library/passive/diode/icon.svg)
- [component-library/passive/fuse/component.svg](../web/component-library/passive/fuse/component.svg)
- [component-library/passive/fuse/icon.svg](../web/component-library/passive/fuse/icon.svg)
- [component-library/passive/inductor/component.svg](../web/component-library/passive/inductor/component.svg)
- [component-library/passive/inductor/icon.svg](../web/component-library/passive/inductor/icon.svg)
- [component-library/passive/potentiometer/component.svg](../web/component-library/passive/potentiometer/component.svg)
- [component-library/passive/potentiometer/icon.svg](../web/component-library/passive/potentiometer/icon.svg)
- [component-library/passive/push_button/component.svg](../web/component-library/passive/push_button/component.svg)
- [component-library/passive/push_button/icon.svg](../web/component-library/passive/push_button/icon.svg)
- [component-library/passive/zener_diode/component.svg](../web/component-library/passive/zener_diode/component.svg)
- [component-library/passive/zener_diode/icon.svg](../web/component-library/passive/zener_diode/icon.svg)

For this group:
- Imported by runtime? No, not directly.
- Referenced by ComponentDefinitionLoader.ts? No.
- Referenced by any React component? No.
- Only a build artifact? No.
- Only an example/demo asset? No.
- Completely unused? No.

## Fallback Assets

These are public mirror copies that appear to exist as deployment or fallback assets.

- [public/boards/blue_pill.svg](../web/public/boards/blue_pill.svg)
- [public/boards/uno_board.svg](../web/public/boards/uno_board.svg)
- [public/boards/nucleo_board.svg](../web/public/boards/nucleo_board.svg)
- [public/boards/esp32_board.svg](../web/public/boards/esp32_board.svg)
- [public/boards/basys3_board.svg](../web/public/boards/basys3_board.svg)
- [public/component-library/passive/led/component.svg](../web/public/component-library/passive/led/component.svg)
- [public/component-library/passive/led/icon.svg](../web/public/component-library/passive/led/icon.svg)

For this group:
- Imported by runtime? No, not by the current main runtime path.
- Referenced by ComponentDefinitionLoader.ts? No.
- Referenced by any React component? No.
- Only a build artifact? No.
- Only an example/demo asset? No.
- Completely unused? Not necessarily, but they look like fallback/mirror copies rather than primary assets.

## Example Assets

These are the authored example/demo component graphics.

- [component-library/examples/led/component.svg](../web/component-library/examples/led/component.svg)
- [component-library/examples/led/icon.svg](../web/component-library/examples/led/icon.svg)
- [component-library/examples/resistor/icon.svg](../web/component-library/examples/resistor/icon.svg)
- [component-library/examples/resistor/schematic.svg](../web/component-library/examples/resistor/schematic.svg)

For this group:
- Imported by runtime? Indirectly, through the example package loading path.
- Referenced by ComponentDefinitionLoader.ts? No.
- Referenced by any React component? Yes, indirectly through workspace/example loading.
- Only a build artifact? No.
- Only an example/demo asset? Yes.
- Completely unused? No.

## Build Artifacts

- None. No SVG files were found under dist/.

## Unused Assets

These appear unused based on the current repository scan.

- [public/nucleo_board.svg](../web/public/nucleo_board.svg)
  - Why it appears unused: No runtime or React references were found, and a mirrored copy exists under public/boards/.
  - Confidence: High

- [public/esp32_board.svg](../web/public/esp32_board.svg)
  - Why it appears unused: No runtime or React references were found, and a mirrored copy exists under public/boards/.
  - Confidence: High

- [public/basys3_board.svg](../web/public/basys3_board.svg)
  - Why it appears unused: No runtime or React references were found, and a mirrored copy exists under public/boards/.
  - Confidence: High

- [public/icons.svg](../web/public/icons.svg)
  - Why it appears unused: No direct references were found in the app source; the only related matches were documentation or cache metadata.
  - Confidence: Medium

- [public/icons/icons.svg](../web/public/icons/icons.svg)
  - Why it appears unused: No runtime or React references were found in the active app source.
  - Confidence: Medium

- [src/core/standards/library/resistor/component.svg](../web/src/core/standards/library/resistor/component.svg)
- [src/core/standards/library/resistor/icon.svg](../web/src/core/standards/library/resistor/icon.svg)
- [src/core/standards/library/led/component.svg](../web/src/core/standards/library/led/component.svg)
- [src/core/standards/library/led/icon.svg](../web/src/core/standards/library/led/icon.svg)
- [src/core/standards/library/arduino_uno/component.svg](../web/src/core/standards/library/arduino_uno/component.svg)
- [src/core/standards/library/arduino_uno/icon.svg](../web/src/core/standards/library/arduino_uno/icon.svg)
  - Why they appear unused: No references were found from the active runtime path, and the current loader path is using embedded content rather than these on-disk SVG files.
  - Confidence: High

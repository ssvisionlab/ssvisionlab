# Component Asset Audit

## Scope and non-goals

This audit inventories the component SVG assets and related package files used by the simulator/editor stack without changing runtime behavior.

Non-goals:
- No renderer changes
- No asset moves or file deletions
- No runtime behavior changes
- No redesign of the component system

## Executive summary

The component system currently has three overlapping asset layers:

1. File-backed component packages under [web/component-library/passive](web/component-library/passive)
2. Example/demo packages under [web/component-library/examples](web/component-library/examples)
3. Inline SVG fallback strings inside [web/src/core/registry/ComponentDefinitionLoader.ts](web/src/core/registry/ComponentDefinitionLoader.ts) and [web/src/electronics/component/ComponentDefinitionLoader.ts](web/src/electronics/component/ComponentDefinitionLoader.ts)

The active runtime can render from either a loaded package asset or the loader fallback, so behavior is resilient but the source of truth is currently split.

## Lifecycle status inventory

The following lifecycle status is assigned to each non-runtime asset family so that duplicate assets have a single documented purpose.

| Asset path | Lifecycle status | Purpose |
| --- | --- | --- |
| [web/component-library/passive/resistor](web/component-library/passive/resistor) | AUTHORING_SOURCE | Canonical authored resistor SVGs and metadata. |
| [web/component-library/passive/led](web/component-library/passive/led) | AUTHORING_SOURCE | Canonical authored LED SVGs and metadata. |
| [web/component-library/passive/battery](web/component-library/passive/battery) | AUTHORING_SOURCE | Canonical authored battery SVGs and metadata. |
| [web/component-library/passive/ground](web/component-library/passive/ground) | AUTHORING_SOURCE | Canonical authored ground SVGs and metadata. |
| [web/component-library/passive/switch_spst](web/component-library/passive/switch_spst) | AUTHORING_SOURCE | Canonical authored switch SVGs and metadata. |
| [web/component-library/passive/capacitor](web/component-library/passive/capacitor) | AUTHORING_SOURCE | Canonical authored capacitor SVGs and metadata. |
| [web/component-library/passive/diode](web/component-library/passive/diode) | AUTHORING_SOURCE | Canonical authored diode SVGs and metadata. |
| [web/component-library/passive/zener_diode](web/component-library/passive/zener_diode) | AUTHORING_SOURCE | Canonical authored zener diode SVGs and metadata. |
| [web/component-library/passive/inductor](web/component-library/passive/inductor) | AUTHORING_SOURCE | Canonical authored inductor SVGs and metadata. |
| [web/component-library/passive/potentiometer](web/component-library/passive/potentiometer) | AUTHORING_SOURCE | Canonical authored potentiometer SVGs and metadata. |
| [web/component-library/passive/push_button](web/component-library/passive/push_button) | AUTHORING_SOURCE | Canonical authored push-button SVGs and metadata. |
| [web/component-library/passive/fuse](web/component-library/passive/fuse) | AUTHORING_SOURCE | Canonical authored fuse SVGs and metadata. |
| [web/component-library/examples/resistor](web/component-library/examples/resistor) | EXAMPLE_ONLY | Demo/example resistor package assets. |
| [web/component-library/examples/led](web/component-library/examples/led) | EXAMPLE_ONLY | Demo/example LED package assets. |
| [web/public/component-library/passive](web/public/component-library/passive) | FALLBACK | Published mirror copy of passive library assets. |
| [web/public/component-library/examples](web/public/component-library/examples) | EXAMPLE_ONLY | Published mirror copy of example assets. |
| [web/src/core/standards/library/resistor](web/src/core/standards/library/resistor) | LEGACY | Older standards-library copy of resistor assets. |
| [web/src/core/standards/library/led](web/src/core/standards/library/led) | LEGACY | Older standards-library copy of LED assets. |
| [web/src/core/standards/library/arduino_uno](web/src/core/standards/library/arduino_uno) | LEGACY | Older standards-library copy of Arduino Uno assets. |
| [web/public/boards](web/public/boards) | FALLBACK | Public deployment mirror for board SVGs. |
| [web/public/nucleo_board.svg](web/public/nucleo_board.svg) | UNUSED | No active runtime or React references found. |
| [web/public/esp32_board.svg](web/public/esp32_board.svg) | UNUSED | No active runtime or React references found. |
| [web/public/basys3_board.svg](web/public/basys3_board.svg) | UNUSED | No active runtime or React references found. |
| [web/public/icons.svg](web/public/icons.svg) | UNUSED | No active runtime or React references found. |
| [web/public/icons/icons.svg](web/public/icons/icons.svg) | UNUSED | No active runtime or React references found. |
| [web/public/blue_pill.svg](web/public/blue_pill.svg) and [web/public/uno_board.svg](web/public/uno_board.svg) | ACTIVE_RUNTIME | Currently referenced by the live app shell. |
| [web/public/favicon.svg](web/public/favicon.svg) | ACTIVE_RUNTIME | Referenced by the app entry HTML. |

### Deprecated asset set

The following asset families are now explicitly marked as deprecated by documentation policy and should be treated as non-canonical:

- [web/component-library/examples](web/component-library/examples) — EXAMPLE_ONLY
- [web/src/core/standards/library](web/src/core/standards/library) — LEGACY
- [web/public/component-library/passive](web/public/component-library/passive) — FALLBACK
- [web/public/boards](web/public/boards) — FALLBACK
- [web/public/nucleo_board.svg](web/public/nucleo_board.svg), [web/public/esp32_board.svg](web/public/esp32_board.svg), [web/public/basys3_board.svg](web/public/basys3_board.svg), [web/public/icons.svg](web/public/icons.svg), [web/public/icons/icons.svg](web/public/icons/icons.svg) — UNUSED

## Current architecture overview

### 1. Official file-backed assets

The strongest canonical asset pattern is the per-component folder under [web/component-library/passive](web/component-library/passive). Typical folders contain:
- [web/component-library/passive/resistor](web/component-library/passive/resistor) with component.svg, icon.svg, manifest.json, metadata.json, pins.json, properties.json, simulation.json
- [web/component-library/passive/led](web/component-library/passive/led) with component.svg, icon.svg, manifest.json, metadata.json, pins.json

These are the clearest candidates for a long-term source of truth because they are explicit files and already match the component-package model used by the asset loader.

### 2. Example/demo packages

The folders under [web/component-library/examples](web/component-library/examples) are package-shaped examples, not the primary library assets. They use a slightly different manifest shape and include files such as component.json, schematic.svg, documentation.md, and icon.svg.

Examples observed:
- [web/component-library/examples/resistor](web/component-library/examples/resistor)
- [web/component-library/examples/led](web/component-library/examples/led)

These appear to be preview/demo assets rather than the canonical component library source.

### 3. Inline fallback assets

The loader classes register default component definitions with embedded SVG strings. These are used as a fallback when a file-backed asset is unavailable.

Relevant code:
- [web/src/core/registry/ComponentDefinitionLoader.ts](web/src/core/registry/ComponentDefinitionLoader.ts)
- [web/src/electronics/component/ComponentDefinitionLoader.ts](web/src/electronics/component/ComponentDefinitionLoader.ts)

### 4. Runtime rendering path

The live rendering path uses either loaded package content or the definition fallback:
- [web/src/core/component/ComponentManager.ts](web/src/core/component/ComponentManager.ts) attempts to load a package from [web/component-library/examples](web/component-library/examples)
- [web/src/simulator/components/WorkspaceView.tsx](web/src/simulator/components/WorkspaceView.tsx) chooses package schematic content or the definition component SVG for ghost previews
- [web/src/core/render/SVGRenderer.ts](web/src/core/render/SVGRenderer.ts) uses package schematic content or the definition component SVG for the rendered component

## Component asset inventory

| Component | Official file-backed assets | Example/demo package | Loader fallback | Classification |
| --- | --- | --- | --- | --- |
| resistor | [web/component-library/passive/resistor](web/component-library/passive/resistor) | [web/component-library/examples/resistor](web/component-library/examples/resistor) | Yes | Official + example + fallback |
| led | [web/component-library/passive/led](web/component-library/passive/led) | [web/component-library/examples/led](web/component-library/examples/led) | Yes | Official + example + fallback |
| capacitor | [web/component-library/passive/capacitor](web/component-library/passive/capacitor) | No | Yes | Official + fallback |
| battery | [web/component-library/passive/battery](web/component-library/passive/battery) | No | Yes | Official + fallback |
| ground | [web/component-library/passive/ground](web/component-library/passive/ground) | No | Yes | Official + fallback |
| fuse | [web/component-library/passive/fuse](web/component-library/passive/fuse) | No | Yes | Official + fallback |
| switch_spst | [web/component-library/passive/switch_spst](web/component-library/passive/switch_spst) | No | Yes | Official + fallback |
| diode | [web/component-library/passive/diode](web/component-library/passive/diode) | No | Yes | Official + fallback |
| zener_diode | [web/component-library/passive/zener_diode](web/component-library/passive/zener_diode) | No | Yes | Official + fallback |
| inductor | [web/component-library/passive/inductor](web/component-library/passive/inductor) | No | Yes | Official + fallback |
| potentiometer | [web/component-library/passive/potentiometer](web/component-library/passive/potentiometer) | No | Yes | Official + fallback |
| push_button | [web/component-library/passive/push_button](web/component-library/passive/push_button) | No | Yes | Official + fallback |
| arduino_uno | No passive folder; only standards assets under [web/src/core/standards/library/arduino_uno](web/src/core/standards/library/arduino_uno) | No | Yes | Standards-only + fallback |

## Duplicate and secondary asset locations

| Location pair | Relationship | Current role |
| --- | --- | --- |
| [web/component-library/passive](web/component-library/passive) vs [web/src/core/standards/library](web/src/core/standards/library) | Duplicate/secondary asset copies | The standards directory contains additional copies for led, resistor, and arduino_uno; these are not the primary library layout |
| [web/component-library/passive](web/component-library/passive) vs [web/component-library/examples](web/component-library/examples) | Different package schema | The example packages are demo-oriented and should not be treated as the canonical source for the main library |
| [web/component-library](web/component-library) vs [web/public/component-library](web/public/component-library) | Published/static mirror | Useful for distribution, but not the preferred authoring location |

## What is already “official” versus what is only fallback

### Official
These are the clearest source files for long-term ownership:
- [web/component-library/passive](web/component-library/passive)
- The component-specific files inside each folder such as component.svg and icon.svg
- The metadata and manifest files that describe the component contract

### Fallback only
These should not be the long-term authoring location:
- Inline SVG strings in [web/src/core/registry/ComponentDefinitionLoader.ts](web/src/core/registry/ComponentDefinitionLoader.ts)
- Inline SVG strings in [web/src/electronics/component/ComponentDefinitionLoader.ts](web/src/electronics/component/ComponentDefinitionLoader.ts)

### Example-only
These are not the canonical library assets:
- [web/component-library/examples/resistor](web/component-library/examples/resistor)
- [web/component-library/examples/led](web/component-library/examples/led)

## Recommended permanent asset architecture

### Single source of truth proposal

Use [web/component-library/passive](web/component-library/passive) as the permanent asset home for all authored component visuals and metadata.

The canonical contract should be:
- component.svg: schematic view used for rendered component visuals
- icon.svg: library-card/icon preview
- manifest.json, metadata.json, pins.json, properties.json, simulation.json: non-visual component contract and behavior metadata
- README.md: human-readable documentation

### Policy for future work

1. Prefer file-backed assets from [web/component-library/passive](web/component-library/passive) over inline SVG strings.
2. Treat loader-defined SVG strings as fallback-only and keep them for compatibility.
3. Keep example packages under [web/component-library/examples](web/component-library/examples) as demo or preview assets, not as the main source of truth.
4. Treat [web/src/core/standards/library](web/src/core/standards/library) as a secondary or generated mirror, not a primary authoring location.
5. Treat [web/public/component-library](web/public/component-library) as a distribution copy, not an authoring source.

### Practical outcome

This audit does not require a runtime change. The recommendation is to preserve current behavior while formalizing the following policy:
- file-backed component assets are canonical
- embedded SVG strings are fallback only
- example packages are illustrative, not authoritative

That policy gives the repo a clear asset ownership model without changing what the app renders today.

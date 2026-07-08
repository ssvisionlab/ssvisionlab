# Central Property System

## Goal

The central property system is the single source of truth for editable component values in the core runtime. It replaces ad hoc property storage with a managed store that can be referenced by rendering, serialization, and future editor interactions.

## Core pieces

- PropertyManager: owns the runtime values, history, and change notifications.
- PropertyRegistry: associates a component instance with its property manager.
- PropertyEvents: emits property-level notifications.
- PropertyValidator: provides basic validation helpers.
- UnitConverter: supports simple unit parsing for property values.

## Integration points

- DeviceInstance exposes a proxy-backed properties object that still supports direct assignment.
- ComponentFactory hydrates the property manager during instance creation.
- SVGRenderer reads from the property manager for switch and LED visuals.
- ProjectSerializer now saves the managed property snapshot.

## Behavioral contract

- Direct property writes such as component.properties.on = true continue to work.
- Updates are routed through PropertyManager so the runtime can inspect and serialize them consistently.
- PropertyManager supports change history and snapshots for future undo/redo and editor tooling.

## Extension guidance

- Register schema metadata for new component families in the property manager or registry.
- Use PropertyValidator and UnitConverter when introducing typed component values.
- Continue to prefer the property manager for rendering and simulation state that should be observable.

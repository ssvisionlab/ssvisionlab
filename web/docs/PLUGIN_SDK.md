# SSVisionLab Plugin SDK Reference Guide

This SDK manual describes how to develop, load, and register custom components, plugins, and third-party extensions within the SSVisionLab electronics simulator.

---

## 1. Registry Listeners (Open-Closed Principle)

To allow external plugins to hook into the component loading lifecycle without modifying the core registry code, the `ComponentRegistry` class exposes a subscription hook following the Open-Closed Principle (SOLID).

### 1.1 `RegistryListener` Interface
Plugins register listeners to intercept category registration or component definitions:

```typescript
export interface RegistryListener {
  /**
   * Fired when a new component definition is registered.
   */
  onRegistered?(definition: ComponentDefinition): void;

  /**
   * Fired when a component definition is unregistered.
   */
  onUnregistered?(definitionId: string): void;

  /**
   * Fired when a component category is registered.
   */
  onCategoryRegistered?(category: ComponentCategory): void;

  /**
   * Fired when a component category is unregistered.
   */
  onCategoryUnregistered?(categoryId: string): void;
}
```

### 1.2 Subscribing to Events
You can attach a custom event observer to the registry:

```typescript
const unsubscribe = registry.addListener({
  onRegistered: (definition) => {
    console.log(`Plugin SDK: Loaded new component: ${definition.id}`);
  }
});

// To clean up the subscription:
unsubscribe();
```

---

## 2. Dynamic Simulation Interface (`simulation.js`)

Each external component can bundle its own transient simulation logic class inside a separate `simulation.js` file.

### 2.1 Engine Contract
The loaded JavaScript class must export a default class implementing the lifecycle contract required by our core numerical engine:

```javascript
/**
 * Custom transient simulation plugin for SSVisionLab.
 */
export default class CustomPluginModel {
  /**
   * Initializes the physical instance model.
   * @param {Object} properties User-configured property key-values (e.g. resistance).
   */
  constructor(properties) {
    this.properties = properties;
    this.voltage = 0;
  }

  /**
   * Executed at each time-step (dt) of the transient numerical solver.
   * @param {number} dt Time difference in seconds.
   * @param {Object} portStates Map containing voltages or logic levels of connected pins.
   * @returns {Object} Target outputs or currents to inject back into the nodal matrix.
   */
  step(dt, portStates) {
    const v1 = portStates['p1'] || 0;
    const v2 = portStates['p2'] || 0;
    this.voltage = Math.abs(v1 - v2);

    // Perform numerical math, state machines, or gate delays
    return {
      currentDraw: this.voltage / (this.properties.resistance || 1000)
    };
  }

  /**
   * Resets active internal integration capacitors or inductor flux lines.
   */
  reset() {
    this.voltage = 0;
  }
}
```

---

## 3. Creating and Registering Custom Components

To introduce a new component, compile your folder layout matching the **Component Package Specification** and invoke the registration loader:

```typescript
import { ComponentDefinitionLoader } from './electronics/component/ComponentDefinitionLoader';

const loader = new ComponentDefinitionLoader(registry);

// Register a custom external library
loader.registerComponentFolder('my_custom_chip', {
  manifest: {
    id: "my_custom_chip",
    name: "Custom Chip",
    version: "1.0.0",
    categoryId: "logic"
  },
  metadata: { ... },
  pins: [ ... ],
  simulation: { ... },
  iconSvg: "<svg>...</svg>",
  componentSvg: "<svg>...</svg>"
});
```

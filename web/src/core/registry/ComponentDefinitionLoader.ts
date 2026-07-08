import { ComponentDefinition, SimulationClassRef } from './ComponentDefinition';

/**
 * Interface representing the virtual or physical file contents of a component folder.
 */
export interface ComponentFolderFiles {
  manifest: {
    id: string;
    name: string;
    version: string;
    categoryId: string;
    tags: string[];
    description: string;
    [key: string]: any;
  };
  metadata: {
    electrical: Record<string, any>;
    physical?: Record<string, any>;
    [key: string]: any;
  };
  pins: Array<{
    id: string;
    name: string;
    type: string;
    position: { x: number; y: number };
    angle: number;
    electricalLimits?: Record<string, any>;
    [key: string]: any;
  }>;
  simulation: {
    modelType: string;
    modelName: string;
    parameters: Record<string, string>;
    equations?: string[];
    deltaCycleExecution: boolean;
    peripherals?: Record<string, any>;
    [key: string]: any;
  };
  packages: Array<{
    name: string;
    type: string;
    footprint: string;
    dimensions: { width: number; height: number; depth: number };
    pinMapping: Record<string, string>;
    [key: string]: any;
  }>;
  documentation: string;
  iconSvg: string;
  componentSvg: string;
}

/**
 * Fully unified, verified component definition object that satisfies the core requirements.
 */
export interface UnifiedComponentDefinition extends ComponentDefinition {
  readonly manifest: {
    readonly id: string;
    readonly name: string;
    readonly version: string;
    readonly categoryId: string;
    readonly tags: readonly string[];
    readonly description: string;
  };
  readonly pins: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly type: string;
    readonly position: { readonly x: number; readonly y: number };
    readonly angle: number;
    readonly electricalLimits?: Readonly<Record<string, any>>;
  }>;
  readonly simulation: {
    readonly modelType: string;
    readonly modelName: string;
    readonly parameters: Readonly<Record<string, string>>;
    readonly equations?: readonly string[];
    readonly deltaCycleExecution: boolean;
    readonly peripherals?: Readonly<Record<string, any>>;
  };
  readonly packages: ReadonlyArray<{
    readonly name: string;
    readonly type: string;
    readonly footprint: string;
    readonly dimensions: { readonly width: number; readonly height: number; readonly depth: number };
    readonly pinMapping: Readonly<Record<string, string>>;
  }>;
  readonly documentation: string;
  readonly iconSvg: string;
  readonly componentSvg: string;
}

// Fallback cycle-accurate / generic simulation execution class stub
class GenericSimulationEngineStub {
  constructor(public readonly component: any) {}
}

/**
 * ComponentDefinitionLoader parses, validates, and builds unified ComponentDefinition objects.
 * Guarantees zero duplicate data between UI, Renderer, and simulation engine.
 */
export class ComponentDefinitionLoader {
  private static instance: ComponentDefinitionLoader | null = null;
  private readonly virtualFolders = new Map<string, ComponentFolderFiles>();

  private constructor() {
    this.registerStandardDefaultLibraries();
  }

  public static getInstance(): ComponentDefinitionLoader {
    if (!ComponentDefinitionLoader.instance) {
      ComponentDefinitionLoader.instance = new ComponentDefinitionLoader();
    }
    return ComponentDefinitionLoader.instance;
  }

  /**
   * Registers a virtual folder structure representing a custom component.
   */
  public registerComponentFolder(pathOrId: string, files: ComponentFolderFiles): void {
    const key = pathOrId.toLowerCase().trim();
    this.validateFolderSchema(files);
    this.virtualFolders.set(key, files);
  }

  /**
   * Retrieves raw virtual component files for testing or debugging.
   */
  public getComponentFolderFiles(pathOrId: string): ComponentFolderFiles | undefined {
    return this.virtualFolders.get(pathOrId.toLowerCase().trim());
  }

  /**
   * Loads a component folder and compiles it into a unified, verified ComponentDefinition.
   */
  public loadFromFolder(pathOrId: string, customSimClass?: SimulationClassRef): UnifiedComponentDefinition {
    const key = pathOrId.toLowerCase().trim();
    const files = this.virtualFolders.get(key);

    if (!files) {
      throw new Error(`Component definition folder or ID "${pathOrId}" not found in loader directory.`);
    }

    // Double-verify schema health
    this.validateFolderSchema(files);

    const manifest = files.manifest;
    const metadata = files.metadata;
    const pins = files.pins;
    const simulation = files.simulation;
    const packages = files.packages;

    // Combine metadata settings to satisfy legacy component properties safely
    const flatMetadata: Record<string, any> = {};
    if (metadata.electrical) {
      for (const [propKey, propVal] of Object.entries(metadata.electrical)) {
        flatMetadata[propKey] = propVal;
      }
    }
    if (metadata.physical) {
      for (const [propKey, propVal] of Object.entries(metadata.physical)) {
        flatMetadata[propKey] = propVal;
      }
    }

    // Embedded SVGs are currently the runtime representation for rendered components.
    // They should not be manually edited unless the intent is to modify the runtime asset itself.
    // Future synchronization should generate these embedded SVGs from the canonical component-library assets.
    const unifiedDefinition: UnifiedComponentDefinition = {
      id: manifest.id,
      displayName: manifest.name,
      categoryId: manifest.categoryId,
      description: manifest.description,
      svgPath: `virtual-library://${manifest.id}/component.svg`,
      icon: manifest.id === 'led' ? 'Lightbulb' : (manifest.id === 'resistor' ? 'Activity' : 'Cpu'),
      simulationClass: customSimClass || GenericSimulationEngineStub,
      tags: [...manifest.tags],
      metadata: flatMetadata,
      manifest: {
        id: manifest.id,
        name: manifest.name,
        version: manifest.version,
        categoryId: manifest.categoryId,
        tags: [...manifest.tags],
        description: manifest.description
      },
      pins: pins.map(p => ({
        id: p.id,
        name: p.name,
        type: p.type,
        position: { x: p.position.x, y: p.position.y },
        angle: p.angle,
        electricalLimits: p.electricalLimits ? { ...p.electricalLimits } : undefined
      })),
      simulation: {
        modelType: simulation.modelType,
        modelName: simulation.modelName,
        parameters: { ...simulation.parameters },
        equations: simulation.equations ? [...simulation.equations] : undefined,
        deltaCycleExecution: simulation.deltaCycleExecution,
        peripherals: simulation.peripherals ? { ...simulation.peripherals } : undefined
      },
      packages: packages.map(pkg => ({
        name: pkg.name,
        type: pkg.type,
        footprint: pkg.footprint,
        dimensions: { width: pkg.dimensions.width, height: pkg.dimensions.height, depth: pkg.dimensions.depth },
        pinMapping: { ...pkg.pinMapping }
      })),
      documentation: files.documentation,
      iconSvg: files.iconSvg,
      componentSvg: files.componentSvg
    };

    return unifiedDefinition;
  }

  /**
   * Validates the schema structures for all files in a component folder.
   */
  private validateFolderSchema(files: ComponentFolderFiles): void {
    // 1. Manifest Validation
    if (!files.manifest) {
      throw new Error('Schema validation error: manifest.json is missing.');
    }
    const { id, name, version, categoryId } = files.manifest;
    if (!id || typeof id !== 'string') {
      throw new Error('Schema validation error: manifest.json must contain a string "id".');
    }
    if (!name || typeof name !== 'string') {
      throw new Error(`Schema validation error in "${id}": manifest.json must contain a string "name".`);
    }
    if (!version || typeof version !== 'string') {
      throw new Error(`Schema validation error in "${id}": manifest.json must contain a string "version".`);
    }
    if (!categoryId || typeof categoryId !== 'string') {
      throw new Error(`Schema validation error in "${id}": manifest.json must contain a string "categoryId".`);
    }

    // 2. Metadata Validation
    if (!files.metadata) {
      throw new Error(`Schema validation error in "${id}": metadata.json is missing.`);
    }
    if (!files.metadata.electrical || typeof files.metadata.electrical !== 'object') {
      throw new Error(`Schema validation error in "${id}": metadata.json must contain an "electrical" parameters object.`);
    }

    // 3. Pins Validation
    if (!files.pins || !Array.isArray(files.pins)) {
      throw new Error(`Schema validation error in "${id}": pins.json is missing or is not an array.`);
    }
    const pinIds = new Set<string>();
    for (const pin of files.pins) {
      if (!pin.id || typeof pin.id !== 'string') {
        throw new Error(`Schema validation error in "${id}": A pin entry is missing its string "id".`);
      }
      if (!pin.name || typeof pin.name !== 'string') {
        throw new Error(`Schema validation error in "${id}": Pin "${pin.id}" is missing its string "name".`);
      }
      if (typeof pin.position !== 'object' || typeof pin.position.x !== 'number' || typeof pin.position.y !== 'number') {
        throw new Error(`Schema validation error in "${id}": Pin "${pin.id}" must define a numeric coordinate "position".`);
      }
      pinIds.add(pin.id);
    }

    // 4. Packages Pin-Mapping Integrity Validation
    if (files.packages && Array.isArray(files.packages)) {
      for (const pkg of files.packages) {
        if (!pkg.name || typeof pkg.name !== 'string') {
          throw new Error(`Schema validation error in "${id}": Package entry is missing a string "name".`);
        }
        if (!pkg.pinMapping || typeof pkg.pinMapping !== 'object') {
          throw new Error(`Schema validation error in "${id}": Package "${pkg.name}" is missing a "pinMapping" dictionary.`);
        }
        // Ensure mapped pin IDs correspond to registered component pin IDs
        for (const logicalPinId of Object.keys(pkg.pinMapping)) {
          if (!pinIds.has(logicalPinId)) {
            throw new Error(`Schema validation error in "${id}": Package "${pkg.name}" references undeclared Pin ID "${logicalPinId}".`);
          }
        }
      }
    }

    // 5. SVGs validation
    if (!files.iconSvg || typeof files.iconSvg !== 'string') {
      throw new Error(`Schema validation error in "${id}": icon.svg contents must be a valid string markup.`);
    }
    if (!files.componentSvg || typeof files.componentSvg !== 'string') {
      throw new Error(`Schema validation error in "${id}": component.svg contents must be a valid string markup.`);
    }
  }

  /**
   * Sets up preloaded components for resistor, led, and arduino_uno folder simulation.
   */
  private registerStandardDefaultLibraries(): void {
    // 1. Resistor Virtual Library
    this.registerComponentFolder('resistor', {
      manifest: {
        id: "resistor",
        name: "Resistor",
        version: "1.0.0",
        categoryId: "passives",
        tags: ["resistor", "passive", "rc", "impedance"],
        description: "Standard axial carbon film resistor with configurable resistance E-series limits."
      },
      metadata: {
        electrical: {
          type: "resistor",
          resistance: {
            value: "10k",
            source: "E12",
            unit: "Ω"
          },
          tolerance: "5%",
          powerRating: "0.25W",
          temperatureCoefficient: "200ppm/K",
          maxVoltage: "250V"
        },
        physical: {
          package: "axial-0.25w",
          mounting: "THT"
        }
      },
      pins: [
        {
          id: "p1",
          name: "1",
          type: "passive",
          position: { x: -20, y: 0 },
          angle: 180,
          electricalLimits: {
            maxVoltage: "250V",
            maxCurrent: "1A"
          }
        },
        {
          id: "p2",
          name: "2",
          type: "passive",
          position: { x: 20, y: 0 },
          angle: 0,
          electricalLimits: {
            maxVoltage: "250V",
            maxCurrent: "1A"
          }
        }
      ],
      simulation: {
        modelType: "SPICE",
        modelName: "RES",
        parameters: {
          R: "resistance"
        },
        equations: [
          "I(p1, p2) = V(p1, p2) / R"
        ],
        deltaCycleExecution: true
      },
      packages: [
        {
          name: "0805",
          type: "SMD",
          footprint: "R0805",
          dimensions: { width: 2.0, height: 1.25, depth: 0.5 },
          pinMapping: {
            p1: "1",
            p2: "2"
          }
        },
        {
          name: "Axial-0.25W",
          type: "THT",
          footprint: "RES-AXIAL-0.4",
          dimensions: { width: 6.3, height: 2.5, depth: 2.5 },
          pinMapping: {
            p1: "1",
            p2: "2"
          }
        }
      ],
      documentation: `# Resistor Standard Component\n\nA resistor is a passive two-terminal electrical component that implements electrical resistance.\n`,
      iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><path d="M2 12h4l2-5 3 10 3-10 2 5h4" stroke="#1E293B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>`,
      componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-25 -15 50 30" fill="none"><rect x="-25" y="-15" width="50" height="30" fill="transparent" /><line x1="-20" y1="0" x2="-10.5" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><line x1="10.5" y1="0" x2="20" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><rect x="-10.5" y="-4.5" width="21" height="9" rx="2.5" fill="#F3E8D5" stroke="#1E293B" stroke-width="2" /><rect id="resistor-band-1" x="-7" y="-3.5" width="2" height="7" fill="#B45309" /><rect id="resistor-band-2" x="-3" y="-3.5" width="2" height="7" fill="#1E293B" /><rect id="resistor-band-3" x="1" y="-3.5" width="2" height="7" fill="#EF4444" /><rect id="resistor-band-4" x="5" y="-3.5" width="2" height="7" fill="#D97706" /><circle cx="-20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /><circle cx="20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /></svg>`
    });

    // 2. LED Virtual Library
    this.registerComponentFolder('led', {
      manifest: {
        id: "led",
        name: "LED Indicator",
        version: "1.0.0",
        categoryId: "passives",
        tags: ["led", "diode", "optoelectronics", "passive"],
        description: "Standard 5mm Light-Emitting Diode status indicator with configurable color spectrum."
      },
      metadata: {
        electrical: {
          type: "diode",
          color: {
            value: "#ef4444",
            source: "ledColors"
          },
          forwardVoltage: "2.0V",
          maxCurrent: "30mA",
          reverseVoltageLimit: "5V"
        },
        physical: {
          package: "5mm-radial",
          mounting: "THT"
        }
      },
      pins: [
        {
          id: "anode",
          name: "A",
          type: "input",
          position: { x: -20, y: 0 },
          angle: 180,
          electricalLimits: {
            maxVoltage: "5V",
            maxCurrent: "30mA"
          }
        },
        {
          id: "cathode",
          name: "K",
          type: "output",
          position: { x: 20, y: 0 },
          angle: 0,
          electricalLimits: {
            maxVoltage: "0V",
            maxCurrent: "30mA"
          }
        }
      ],
      simulation: {
        modelType: "DiodeEquation",
        modelName: "LED",
        parameters: {
          V_f: "forwardVoltage",
          I_max: "maxCurrent"
        },
        equations: [
          "I = I_s * (exp(V_ak / (n * V_t)) - 1)"
        ],
        deltaCycleExecution: true
      },
      packages: [
        {
          name: "0603",
          type: "SMD",
          footprint: "LED0603",
          dimensions: { width: 1.6, height: 0.8, depth: 0.6 },
          pinMapping: {
            anode: "1",
            cathode: "2"
          }
        },
        {
          name: "5mm-Radial",
          type: "THT",
          footprint: "LED-5MM",
          dimensions: { width: 5.0, height: 5.0, depth: 8.6 },
          pinMapping: {
            anode: "1",
            cathode: "2"
          }
        }
      ],
      documentation: `# LED Standard Component\n\nA light-emitting diode (LED) is a semiconductor light source.\n`,
      iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><path d="M8 12h8" stroke="#1E293B" stroke-width="2" stroke-linecap="round" /><path d="M10 9h4" stroke="#1E293B" stroke-width="2" stroke-linecap="round" /><path d="M11 6l2 6 2-6" stroke="#EF4444" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>`,
      componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-25 -32 50 38" fill="none"><rect x="-25" y="-32" width="50" height="38" fill="transparent" /><path d="M -20 0 L -10 0 L -10 -6 L -5 -11 L -5 -12.5" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" /><path d="M 20 0 L 10 0 L 10 -6 L 5 -11 L 5 -12.5" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" /><line x1="-5" y1="-12.5" x2="-5" y2="-22" stroke="#94A3B8" stroke-width="1.8" stroke-linecap="round" /><path d="M 5 -12.5 L 5 -19.5 L 2 -19.5 L 1.5 -24 L 7.5 -24 L 5 -19.5" stroke="#94A3B8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /><rect id="led-die" x="3.5" y="-25" width="2" height="1" fill="#EF4444" stroke="#1E293B" stroke-width="0.8" rx="0.3" /><path id="led-collar" d="M -11.5 -10 L 9.5 -10 L 9.5 -12.5 L -10 -12.5 C -10.8 -12.5 -11.5 -11.8 -11.5 -11 Z" fill="#EF4444" fill-opacity="0.45" stroke="#1E293B" stroke-width="2" stroke-linejoin="round" /><path id="led-dome" d="M -10 -12.5 L -10 -21 C -10 -26.5, -5 -31, 0 -31 C 5 -31, 9.5 -26.5, 9.5 -21 L 9.5 -12.5 Z" fill="#EF4444" fill-opacity="0.25" stroke="#1E293B" stroke-width="2" stroke-linejoin="round" /><path id="led-highlight" d="M -7 -20 C -7 -26, -4 -28, -1 -28" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.6" /><circle cx="-20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /><circle cx="20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /></svg>`
    });

    // 3. Arduino Uno Virtual Library
    this.registerComponentFolder('arduino_uno', {
      manifest: {
        id: "arduino_uno",
        name: "Arduino Uno R3",
        version: "1.0.0",
        categoryId: "mcus",
        tags: ["arduino", "mcu", "avr", "microcontroller", "board"],
        description: "Standard ATmega328P microcontroller board with analog/digital GPIO."
      },
      metadata: {
        electrical: {
          type: "microcontroller",
          processor: "ATmega328P",
          operatingVoltage: "5V",
          inputVoltageLimit: "6-20V",
          clockSpeed: {
            value: "16000000",
            source: "crystalFrequencies",
            unit: "Hz"
          },
          flashMemory: "32KB",
          sram: "2KB"
        },
        physical: {
          package: "DIP-28",
          formFactor: "Uno Board"
        }
      },
      pins: [
        { id: "pin_gnd", name: "GND", type: "ground", position: { x: -40, y: 30 }, angle: 180 },
        { id: "pin_5v", name: "5V", type: "power", position: { x: -40, y: 15 }, angle: 180 },
        { id: "pin_reset", name: "RESET", type: "input", position: { x: -40, y: 0 }, angle: 180 },
        { id: "pin_a0", name: "A0", type: "input", position: { x: -40, y: -15 }, angle: 180 },
        { id: "pin_a1", name: "A1", type: "input", position: { x: -40, y: -30 }, angle: 180 },
        { id: "pin_d0", name: "D0/RX", type: "input", position: { x: 40, y: 30 }, angle: 0 },
        { id: "pin_d1", name: "D1/TX", type: "output", position: { x: 40, y: 15 }, angle: 0 },
        { id: "pin_d2", name: "D2", type: "bidirectional", position: { x: 40, y: 0 }, angle: 0 },
        { id: "pin_d13", name: "D13", type: "bidirectional", position: { x: 40, y: -15 }, angle: 0 }
      ],
      simulation: {
        modelType: "FirmwareSimulation",
        modelName: "ATMEGA328P",
        parameters: {
          clockHz: "clockSpeed",
          voltage: "operatingVoltage"
        },
        peripherals: {
          timers: 3,
          adcChannels: 6,
          uartBaud: 115200
        },
        deltaCycleExecution: false
      },
      packages: [
        {
          name: "Uno-FormFactor",
          type: "Board",
          footprint: "ARDUINO_UNO_R3",
          dimensions: { width: 68.6, height: 53.4, depth: 15.0 },
          pinMapping: {
            pin_gnd: "GND",
            pin_5v: "5V",
            pin_reset: "RESET",
            pin_a0: "A0",
            pin_a1: "A1",
            pin_d0: "D0",
            pin_d1: "D1",
            pin_d2: "D2",
            pin_d13: "D13"
          }
        }
      ],
      documentation: `# Arduino Uno R3 Standard specification\n\nThe Arduino Uno is a microcontroller board based on the ATmega328P.\n`,
      iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2" /><circle cx="8" cy="10" r="2" /><circle cx="16" cy="14" r="2" /><line x1="6" y1="14" x2="10" y2="14" /><line x1="14" y1="10" x2="18" y2="10" /></svg>`,
      componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 160" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="10" y="10" width="100" height="140" rx="6" fill="#1e293b" stroke="#00d8f6" /><rect x="15" y="20" width="8" height="120" rx="2" fill="#0f1319" stroke="#475569" /><rect x="97" y="20" width="8" height="120" rx="2" fill="#0f1319" stroke="#475569" /><text x="60" y="85" fill="#00d8f6" font-family="monospace" font-size="10" text-anchor="middle">ARDUINO UNO</text></svg>`
    });

    // 4. Battery Virtual Library
    this.registerComponentFolder('battery', {
      manifest: {
        id: "battery",
        name: "Battery",
        version: "1.0.0",
        categoryId: "power",
        tags: ["battery", "voltage", "source", "power"],
        description: "DC voltage source."
      },
      metadata: {
        electrical: {
          type: "battery",
          voltage: {
            value: "9",
            source: "batteryVoltages"
          }
        },
        physical: {
          package: "dc-source",
          mounting: "THT"
        }
      },
      pins: [
        {
          id: "positive",
          name: "+",
          type: "power",
          position: { x: -20, y: 0 },
          angle: 180
        },
        {
          id: "negative",
          name: "-",
          type: "ground",
          position: { x: 20, y: 0 },
          angle: 0
        }
      ],
      simulation: {
        modelType: "DCSource",
        modelName: "VSRC",
        parameters: {
          V: "voltage"
        },
        deltaCycleExecution: true
      },
      packages: [
        {
          name: "Standard",
          type: "THT",
          footprint: "BATTERY-9V",
          dimensions: { width: 26.5, height: 17.5, depth: 48.5 },
          pinMapping: {
            positive: "1",
            negative: "2"
          }
        }
      ],
      documentation: `# Battery Specification\n\nDC voltage source.`,
      iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="16" height="10" rx="2"/><path d="M22 11v2"/></svg>`,
      componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M 10 20 L 40 20 M 60 20 L 90 20" stroke="#00d8f6" /><path d="M 40 5 L 40 35" stroke="#00d8f6" stroke-width="3" /><path d="M 60 12 L 60 28" stroke="#00d8f6" stroke-width="3" /><text x="25" y="15" fill="#00d8f6" font-size="12" font-family="monospace">+</text><text x="70" y="15" fill="#00d8f6" font-size="12" font-family="monospace">-</text><circle cx="10" cy="20" r="3" fill="#0f1319" stroke="#00d8f6" /><circle cx="90" cy="20" r="3" fill="#0f1319" stroke="#00d8f6" /></svg>`
    });

    // 5. Switch Virtual Library
    this.registerComponentFolder('switch', {
      manifest: {
        id: "switch",
        name: "Switch",
        version: "1.0.0",
        categoryId: "passives",
        tags: ["switch", "button", "input", "passive"],
        description: "SPST switch with toggleable closed/open state."
      },
      metadata: {
        electrical: {
          type: "switch",
          closed: false
        },
        physical: {
          package: "spst-toggle",
          mounting: "THT"
        }
      },
      pins: [
        {
          id: "p1",
          name: "1",
          type: "passive",
          position: { x: -20, y: 0 },
          angle: 180
        },
        {
          id: "p2",
          name: "2",
          type: "passive",
          position: { x: 20, y: 0 },
          angle: 0
        }
      ],
      simulation: {
        modelType: "Switch",
        modelName: "SW",
        parameters: {
          closed: "closed"
        },
        deltaCycleExecution: true
      },
      packages: [
        {
          name: "Standard",
          type: "THT",
          footprint: "SW-SPST",
          dimensions: { width: 6.0, height: 6.0, depth: 5.0 },
          pinMapping: {
            p1: "1",
            p2: "2"
          }
        }
      ],
      documentation: `# Switch Specification\n\nSPST switch with toggleable closed/open state.`,
      iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="12" r="2"/><circle cx="19" cy="12" r="2"/><path d="M7 12h10"/></svg>`,
      componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M 10 20 L 35 20 M 65 20 L 90 20" stroke="#00d8f6" /><circle cx="35" cy="20" r="3" fill="#0f1319" stroke="#00d8f6" /><circle cx="65" cy="20" r="3" fill="#0f1319" stroke="#00d8f6" /><path d="M 35 20 L 60 5" stroke="#00d8f6" stroke-width="2" class="switch-lever" /><circle cx="10" cy="20" r="3" fill="#0f1319" stroke="#00d8f6" /><circle cx="90" cy="20" r="3" fill="#0f1319" stroke="#00d8f6" /></svg>`
    });
  }
}

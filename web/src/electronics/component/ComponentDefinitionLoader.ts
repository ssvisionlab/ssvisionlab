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

    // Construct unified definition conforming directly to ComponentDefinition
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
      iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><rect x="0" y="0" width="64" height="64" fill="transparent" pointer-events="all" /><line x1="8" y1="32" x2="20" y2="32" stroke="#94A3B8" stroke-width="2.8" stroke-linecap="round" /><line x1="44" y1="32" x2="56" y2="32" stroke="#94A3B8" stroke-width="2.8" stroke-linecap="round" /><rect x="20" y="24.5" width="24" height="15" rx="4.5" fill="#F3E8D5" stroke="#1E293B" stroke-width="2.5" /><rect x="23.25" y="25.5" width="2.5" height="13" fill="#B45309" /><rect x="28.25" y="25.5" width="2.5" height="13" fill="#1E293B" /><rect x="33.25" y="25.5" width="2.5" height="13" fill="#EF4444" /><rect x="38.25" y="25.5" width="2.5" height="13" fill="#D97706" /><circle cx="8" cy="32" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.8" /><circle cx="56" cy="32" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.8" /></svg>`,
      componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-25 -15 50 30" width="50" height="30" fill="none"><rect x="-25" y="-15" width="50" height="30" fill="transparent" pointer-events="all" /><line x1="-20" y1="0" x2="-10.5" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><line x1="10.5" y1="0" x2="20" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><rect x="-10.5" y="-4.5" width="21" height="9" rx="2.5" fill="#F3E8D5" stroke="#1E293B" stroke-width="2" /><rect x="-7" y="-3.5" width="2" height="7" fill="#B45309" /><rect x="-3" y="-3.5" width="2" height="7" fill="#1E293B" /><rect x="1" y="-3.5" width="2" height="7" fill="#EF4444" /><rect x="5" y="-3.5" width="2" height="7" fill="#D97706" /><circle cx="-20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /><circle cx="20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /></svg>`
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
      iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" fill="none"><rect x="0" y="0" width="64" height="64" fill="transparent" pointer-events="all" /><path d="M 22 46 L 22 40 L 27 35 L 27 33.5" stroke="#94A3B8" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" fill="none" /><path d="M 42 46 L 42 40 L 37 35 L 37 33.5" stroke="#94A3B8" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" fill="none" /><line x1="27" y1="33.5" x2="27" y2="24" stroke="#94A3B8" stroke-width="2.2" stroke-linecap="round" /><path d="M 37 33.5 L 37 26.5 L 34 26.5 L 33.5 22 L 39.5 22 L 37 26.5" fill="none" stroke="#94A3B8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" /><rect x="35.5" y="21" width="2.4" height="1.2" fill="#EF4444" stroke="#1E293B" stroke-width="0.8" rx="0.3" /><path d="M 27 24 C 27 19, 34 19, 36.5 21" stroke="#E2E8F0" stroke-width="1.2" fill="none" stroke-linecap="round" opacity="0.8" /><path d="M 20.5 36 L 41.5 36 L 41.5 33.5 L 22 33.5 C 21.2 33.5 20.5 34.2 20.5 35 Z" fill="#EF4444" fill-opacity="0.45" stroke="#1E293B" stroke-width="2" stroke-linejoin="round" /><path d="M 22 33.5 L 22 25 C 22 19.5, 27 15, 32 15 C 37 15, 41.5 19.5, 41.5 25 L 41.5 33.5 Z" fill="#EF4444" fill-opacity="0.25" stroke="#1E293B" stroke-width="2" stroke-linejoin="round" /><path d="M 25 26 C 25 20, 28 18, 31 18" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.6" /><circle cx="22" cy="46" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.8" /><circle cx="42" cy="46" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.8" /></svg>`,
      componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-25 -32 50 38" width="50" height="38" fill="none"><rect x="-25" y="-32" width="50" height="38" fill="transparent" pointer-events="all" /><path d="M -20 0 L -10 0 L -10 -6 L -5 -11 L -5 -12.5" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" fill="none" /><path d="M 20 0 L 10 0 L 10 -6 L 5 -11 L 5 -12.5" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" fill="none" /><line x1="-5" y1="-12.5" x2="-5" y2="-22" stroke="#94A3B8" stroke-width="1.8" stroke-linecap="round" /><path d="M 5 -12.5 L 5 -19.5 L 2 -19.5 L 1.5 -24 L 7.5 -24 L 5 -19.5" fill="none" stroke="#94A3B8" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /><rect x="3.5" y="-25" width="2" height="1" fill="#EF4444" stroke="#1E293B" stroke-width="0.8" rx="0.3" /><path d="M -5 -22 C -5 -27, 2 -27, 4.5 -25" stroke="#E2E8F0" stroke-width="1.0" fill="none" stroke-linecap="round" opacity="0.8" /><path d="M -11.5 -10 L 9.5 -10 L 9.5 -12.5 L -10 -12.5 C -10.8 -12.5 -11.5 -11.8 -11.5 -11 Z" fill="#EF4444" fill-opacity="0.45" stroke="#1E293B" stroke-width="2" stroke-linejoin="round" /><path d="M -10 -12.5 L -10 -21 C -10 -26.5, -5 -31, 0 -31 C 5 -31, 9.5 -26.5, 9.5 -21 L 9.5 -12.5 Z" fill="#EF4444" fill-opacity="0.25" stroke="#1E293B" stroke-width="2" stroke-linejoin="round" /><path d="M -7 -20 C -7 -26, -4 -28, -1 -28" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.6" /><circle cx="-20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /><circle cx="20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /></svg>`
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
      iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><path d="M 8 32 L 28 32 M 36 32 L 56 32 M 28 20 L 28 44 M 36 24 L 36 40 M 18 24 L 22 24 M 20 22 L 20 26 M 42 24 L 46 24" stroke="#D5D9E2" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="8" cy="32" r="3" fill="#94A3B8" stroke="none" /><circle cx="56" cy="32" r="3" fill="#94A3B8" stroke="none" /></svg>`,
      componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-25 -15 50 30" width="50" height="30" fill="none"><rect x="-25" y="-15" width="50" height="30" fill="transparent" pointer-events="all" /><line x1="-20" y1="0" x2="-8" y2="0" stroke="#94A3B8" stroke-width="2" stroke-linecap="round" /><line x1="8" y1="0" x2="20" y2="0" stroke="#94A3B8" stroke-width="2" stroke-linecap="round" /><line x1="-8" y1="-10" x2="-8" y2="10" stroke="#D5D9E2" stroke-width="2" stroke-linecap="round" /><line x1="-3" y1="-6" x2="-3" y2="6" stroke="#D5D9E2" stroke-width="3" stroke-linecap="round" /><line x1="3" y1="-10" x2="3" y2="10" stroke="#D5D9E2" stroke-width="2" stroke-linecap="round" /><line x1="8" y1="-6" x2="8" y2="6" stroke="#D5D9E2" stroke-width="3" stroke-linecap="round" /><line x1="-3" y1="0" x2="3" y2="0" stroke="#D5D9E2" stroke-width="2" /><path d="M -15 -8 L -11 -8 M -13 -10 L -13 -6" stroke="#10B981" stroke-width="1.2" stroke-linecap="round" /><line x1="11" y1="-8" x2="15" y2="-8" stroke="#EF4444" stroke-width="1.2" stroke-linecap="round" /><circle cx="-20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /><circle cx="20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /></svg>`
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
      iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><path d="M 8 32 L 24 32 M 40 32 L 56 32 M 24 32 L 36 20" stroke="#D5D9E2" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="24" cy="32" r="1.5" fill="#D5D9E2" stroke="none" /><circle cx="40" cy="32" r="1.5" fill="#D5D9E2" stroke="none" /><circle cx="8" cy="32" r="3" fill="#94A3B8" stroke="none" /><circle cx="56" cy="32" r="3" fill="#94A3B8" stroke="none" /></svg>`,
      componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-25 -15 50 30" width="50" height="30" fill="none"><rect x="-25" y="-15" width="50" height="30" fill="transparent" pointer-events="all" /><line x1="-20" y1="0" x2="-10" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><line x1="10" y1="0" x2="20" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><circle cx="-10" cy="0" r="1.5" fill="#D5D9E2" stroke="none" /><circle cx="10" cy="0" r="1.5" fill="#D5D9E2" stroke="none" /><path d="M -10 0 L 8 -8" stroke="#D5D9E2" stroke-width="2.3" stroke-linecap="round" class="switch-lever" /><circle cx="-20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /><circle cx="20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /></svg>`
    });

    // 6. Ground Virtual Library
    this.registerComponentFolder('ground', {
      manifest: {
        id: "ground",
        name: "Ground",
        version: "1.0.0",
        categoryId: "power",
        tags: ["ground", "gnd", "reference", "power"],
        description: "Zero-volt reference point."
      },
      metadata: {
        electrical: {
          type: "ground",
          voltage: 0
        },
        physical: {
          package: "gnd-terminal",
          mounting: "THT"
        }
      },
      pins: [
        {
          id: "gnd",
          name: "GND",
          type: "ground",
          position: { x: 0, y: 15 },
          angle: 90
        }
      ],
      simulation: {
        modelType: "Ground",
        modelName: "GND",
        parameters: {},
        deltaCycleExecution: true
      },
      packages: [
        {
          name: "Standard",
          type: "THT",
          footprint: "GND-PIN",
          dimensions: { width: 5, height: 5, depth: 5 },
          pinMapping: {
            gnd: "1"
          }
        }
      ],
      documentation: `# Ground Specification\n\nZero-volt reference point.`,
      iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><path d="M 32 8 L 32 32 M 20 32 L 44 32 M 24 40 L 40 40 M 28 48 L 36 48" stroke="#D5D9E2" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="32" cy="8" r="3" fill="#94A3B8" stroke="none" /></svg>`,
      componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -15 40 35" width="40" height="35" fill="none"><rect x="-20" y="-15" width="40" height="35" fill="transparent" pointer-events="all" /><line x1="0" y1="15" x2="0" y2="-5" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><line x1="-12" y1="-5" x2="12" y2="-5" stroke="#D5D9E2" stroke-width="2" stroke-linecap="round" /><line x1="-7" y1="0" x2="7" y2="0" stroke="#D5D9E2" stroke-width="2" stroke-linecap="round" /><line x1="-2" y1="5" x2="2" y2="5" stroke="#D5D9E2" stroke-width="2" stroke-linecap="round" /><circle cx="0" cy="15" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /></svg>`
    });

    // 7. Capacitor Virtual Library
    this.registerComponentFolder('capacitor', {
      manifest: {
        id: "capacitor",
        name: "Capacitor",
        version: "1.0.0",
        categoryId: "passives",
        tags: ["capacitor", "passive", "rc", "filter"],
        description: "Standard non-polarized capacitor."
      },
      metadata: {
        electrical: {
          type: "capacitor",
          capacitance: "100nF",
          voltageRating: "50V"
        }
      },
      pins: [
        { id: "pin_1", name: "1", type: "passive", position: { x: -20, y: 0 }, angle: 180 },
        { id: "pin_2", name: "2", type: "passive", position: { x: 20, y: 0 }, angle: 0 }
      ],
      simulation: {
        modelType: "Capacitor",
        modelName: "CAP",
        parameters: { C: "capacitance" },
        deltaCycleExecution: true
      },
      packages: [
        {
          name: "Standard",
          type: "THT",
          footprint: "CAP-TH",
          dimensions: { width: 5, height: 5, depth: 5 },
          pinMapping: { pin_1: "1", pin_2: "2" }
        }
      ],
      documentation: `# Capacitor\n\nStandard non-polarized capacitor.`,
      iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" fill="none"><rect x="0" y="0" width="64" height="64" fill="transparent" pointer-events="all" /><line x1="8" y1="32" x2="20" y2="32" stroke="#94A3B8" stroke-width="2.8" stroke-linecap="round" /><line x1="44" y1="32" x2="56" y2="32" stroke="#94A3B8" stroke-width="2.8" stroke-linecap="round" /><circle cx="32" cy="32" r="12" fill="#E5A96A" stroke="#1E293B" stroke-width="2.5" /><path d="M 24 28 C 24 24, 28 24, 32 24" stroke="#FFFFFF" stroke-width="1.5" stroke-linecap="round" fill="none" opacity="0.6" /><line x1="28.5" y1="26" x2="28.5" y2="38" stroke="#1E293B" stroke-width="2" stroke-linecap="round" /><line x1="35.5" y1="26" x2="35.5" y2="38" stroke="#1E293B" stroke-width="2" stroke-linecap="round" /><circle cx="8" cy="32" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.8" /><circle cx="56" cy="32" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.8" /></svg>`,
      componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-25 -15 50 30" width="50" height="30" fill="none"><rect x="-25" y="-15" width="50" height="30" fill="transparent" pointer-events="all" /><line x1="-20" y1="0" x2="-8" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><line x1="8" y1="0" x2="20" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><circle cx="0" cy="0" r="8" fill="#E5A96A" stroke="#1E293B" stroke-width="2" /><path d="M -5 -3 C -5 -5, -3 -5, 0 -5" stroke="#FFFFFF" stroke-width="1.2" stroke-linecap="round" fill="none" opacity="0.6" /><line x1="-2.5" y1="-4" x2="-2.5" y2="4" stroke="#1E293B" stroke-width="1.8" stroke-linecap="round" /><line x1="2.5" y1="-4" x2="2.5" y2="4" stroke="#1E293B" stroke-width="1.8" stroke-linecap="round" /><circle cx="-20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /><circle cx="20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /></svg>`
    });

    // 8. Diode Virtual Library
    this.registerComponentFolder('diode', {
      manifest: {
        id: "diode",
        name: "Diode",
        version: "1.0.0",
        categoryId: "passives",
        tags: ["diode", "semiconductor", "rectifier", "passive"],
        description: "Polarized PN-junction rectifier diode."
      },
      metadata: {
        electrical: {
          type: "diode",
          forwardVoltage: "0.7V",
          maxReverseVoltage: "400V"
        }
      },
      pins: [
        { id: "pin_a", name: "A", type: "passive", position: { x: -20, y: 0 }, angle: 180 },
        { id: "pin_k", name: "K", type: "passive", position: { x: 20, y: 0 }, angle: 0 }
      ],
      simulation: {
        modelType: "Diode",
        modelName: "DIODE",
        parameters: { Vf: "forwardVoltage" },
        deltaCycleExecution: true
      },
      packages: [
        {
          name: "Standard",
          type: "THT",
          footprint: "DIODE-TH",
          dimensions: { width: 5, height: 2, depth: 2 },
          pinMapping: { pin_a: "1", pin_k: "2" }
        }
      ],
      documentation: `# Diode\n\nStandard PN-junction rectifier diode.`,
      iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" fill="none"><rect x="0" y="0" width="64" height="64" fill="transparent" pointer-events="all" /><line x1="8" y1="32" x2="20" y2="32" stroke="#94A3B8" stroke-width="2.8" stroke-linecap="round" /><line x1="44" y1="32" x2="56" y2="32" stroke="#94A3B8" stroke-width="2.8" stroke-linecap="round" /><rect x="20" y="24.5" width="24" height="15" rx="2.5" fill="#1E293B" stroke="#1E293B" stroke-width="1.5" /><rect x="37" y="25" width="3" height="14" fill="#CBD5E1" rx="0.5" /><path d="M 25 28 L 32 32 L 25 36 Z" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="1.2" stroke-linejoin="round" /><line x1="32" y1="28" x2="32" y2="36" stroke="#FFFFFF" stroke-width="1.2" stroke-linecap="round" /><circle cx="8" cy="32" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.8" /><circle cx="56" cy="32" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.8" /></svg>`,
      componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-25 -15 50 30" width="50" height="30" fill="none"><rect x="-25" y="-15" width="50" height="30" fill="transparent" pointer-events="all" /><line x1="-20" y1="0" x2="-6" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><line x1="6" y1="0" x2="20" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><polygon points="-6,-6 -6,6 6,0" fill="#0F1626" stroke="#D5D9E2" stroke-width="2" stroke-linejoin="round" /><line x1="6" y1="-6" x2="6" y2="6" stroke="#D5D9E2" stroke-width="2" stroke-linecap="round" /><circle cx="-20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /><circle cx="20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /></svg>`
    });

    // 9. Zener Diode Virtual Library
    this.registerComponentFolder('zener_diode', {
      manifest: {
        id: "zener_diode",
        name: "Zener Diode",
        version: "1.0.0",
        categoryId: "passives",
        tags: ["zener", "diode", "regulator", "passive"],
        description: "Zener voltage regulator diode."
      },
      metadata: {
        electrical: {
          type: "zener",
          zenerVoltage: "5.1V",
          powerDissipation: "0.5W"
        }
      },
      pins: [
        { id: "pin_a", name: "A", type: "passive", position: { x: -20, y: 0 }, angle: 180 },
        { id: "pin_k", name: "K", type: "passive", position: { x: 20, y: 0 }, angle: 0 }
      ],
      simulation: {
        modelType: "ZenerDiode",
        modelName: "ZENER",
        parameters: { Vz: "zenerVoltage" },
        deltaCycleExecution: true
      },
      packages: [
        {
          name: "Standard",
          type: "THT",
          footprint: "ZENER-TH",
          dimensions: { width: 4, height: 2, depth: 2 },
          pinMapping: { pin_a: "1", pin_k: "2" }
        }
      ],
      documentation: `# Zener Diode\n\nZener voltage regulator diode.`,
      iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><path d="M 8 32 L 24 32 M 40 32 L 56 32 M 44 24 L 40 24 L 40 40 L 36 40" stroke="#D5D9E2" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><polygon points="24,24 24,40 40,32" stroke="#D5D9E2" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="8" cy="32" r="3" fill="#94A3B8" stroke="none" /><circle cx="56" cy="32" r="3" fill="#94A3B8" stroke="none" /></svg>`,
      componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-25 -15 50 30" width="50" height="30" fill="none"><rect x="-25" y="-15" width="50" height="30" fill="transparent" pointer-events="all" /><line x1="-20" y1="0" x2="-6" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><line x1="6" y1="0" x2="20" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><polygon points="-6,-6 -6,6 6,0" fill="#0F1626" stroke="#D5D9E2" stroke-width="2" stroke-linejoin="round" /><path d="M 9 -6 L 6 -6 L 6 6 L 3 6" stroke="#D5D9E2" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /><circle cx="-20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /><circle cx="20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /></svg>`
    });

    // 10. Inductor Virtual Library
    this.registerComponentFolder('inductor', {
      manifest: {
        id: "inductor",
        name: "Inductor",
        version: "1.0.0",
        categoryId: "passives",
        tags: ["inductor", "passive", "coil", "filter"],
        description: "Standard wirewound magnetic core inductor."
      },
      metadata: {
        electrical: {
          type: "inductor",
          inductance: "10uH",
          maxCurrent: "1.5A"
        }
      },
      pins: [
        { id: "pin_1", name: "1", type: "passive", position: { x: -20, y: 0 }, angle: 180 },
        { id: "pin_2", name: "2", type: "passive", position: { x: 20, y: 0 }, angle: 0 }
      ],
      simulation: {
        modelType: "Inductor",
        modelName: "IND",
        parameters: { L: "inductance" },
        deltaCycleExecution: true
      },
      packages: [
        {
          name: "Standard",
          type: "THT",
          footprint: "IND-TH",
          dimensions: { width: 8, height: 4, depth: 4 },
          pinMapping: { pin_1: "1", pin_2: "2" }
        }
      ],
      documentation: `# Inductor\n\nStandard wirewound magnetic core inductor.`,
      iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><path d="M 8 32 C 12 24, 16 24, 20 32 C 24 24, 28 24, 32 32 C 36 24, 40 24, 44 32 C 48 24, 52 24, 56 32" stroke="#D5D9E2" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="8" cy="32" r="3" fill="#94A3B8" stroke="none" /><circle cx="56" cy="32" r="3" fill="#94A3B8" stroke="none" /></svg>`,
      componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-25 -15 50 30" width="50" height="30" fill="none"><rect x="-25" y="-15" width="50" height="30" fill="transparent" pointer-events="all" /><line x1="-20" y1="0" x2="-12" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><line x1="12" y1="0" x2="20" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><path d="M -12 0 A 3 3 0 0 1 -6 0 A 3 3 0 0 1 0 0 A 3 3 0 0 1 6 0 A 3 3 0 0 1 12 0" stroke="#D5D9E2" stroke-width="2" stroke-linecap="round" fill="none" /><circle cx="-20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /><circle cx="20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /></svg>`
    });

    // 11. Potentiometer Virtual Library
    this.registerComponentFolder('potentiometer', {
      manifest: {
        id: "potentiometer",
        name: "Potentiometer",
        version: "1.0.0",
        categoryId: "passives",
        tags: ["potentiometer", "resistor", "variable", "wiper", "passive"],
        description: "Three-terminal rotary variable resistor."
      },
      metadata: {
        electrical: {
          type: "potentiometer",
          resistance: "10k",
          wiperPosition: 0.5
        }
      },
      pins: [
        { id: "pin_1", name: "1", type: "passive", position: { x: -20, y: 0 }, angle: 180 },
        { id: "pin_2", name: "2", type: "passive", position: { x: 20, y: 0 }, angle: 0 },
        { id: "pin_w", name: "W", type: "passive", position: { x: 0, y: -20 }, angle: 270 }
      ],
      simulation: {
        modelType: "Potentiometer",
        modelName: "POT",
        parameters: { R: "resistance", wiper: "wiperPosition" },
        deltaCycleExecution: true
      },
      packages: [
        {
          name: "Standard",
          type: "THT",
          footprint: "POT-TH",
          dimensions: { width: 10, height: 10, depth: 10 },
          pinMapping: { pin_1: "1", pin_2: "2", pin_w: "3" }
        }
      ],
      documentation: `# Potentiometer\n\nThree-terminal rotary variable resistor.`,
      iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><path d="M 8 32 L 20 32 M 44 32 L 56 32 M 32 8 L 32 26" stroke="#D5D9E2" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><rect x="20" y="26" width="24" height="12" stroke="#D5D9E2" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M 28 22 L 32 26 L 36 22" stroke="#D5D9E2" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="8" cy="32" r="3" fill="#94A3B8" stroke="none" /><circle cx="56" cy="32" r="3" fill="#94A3B8" stroke="none" /><circle cx="32" cy="8" r="3" fill="#94A3B8" stroke="none" /></svg>`,
      componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-25 -25 50 40" width="50" height="40" fill="none"><rect x="-25" y="-25" width="50" height="40" fill="transparent" pointer-events="all" /><line x1="-20" y1="0" x2="-10.5" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><line x1="10.5" y1="0" x2="20" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><line x1="0" y1="-20" x2="0" y2="-12" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><rect x="-10.5" y="-4.5" width="21" height="9" rx="2" fill="#0F1626" stroke="#D5D9E2" stroke-width="2" /><line x1="0" y1="-12" x2="0" y2="-5.5" stroke="#D5D9E2" stroke-width="2" stroke-linecap="round" /><polygon points="-3,-9.5 0,-5.5 3,-9.5" fill="#D5D9E2" stroke="#D5D9E2" stroke-width="1" stroke-linejoin="round" /><circle cx="-20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /><circle cx="20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /><circle cx="0" cy="-20" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /></svg>`
    });

    // 12. Push Button Virtual Library
    this.registerComponentFolder('push_button', {
      manifest: {
        id: "push_button",
        name: "Push Button",
        version: "1.0.0",
        categoryId: "passives",
        tags: ["switch", "button", "input", "passive"],
        description: "Momentary tactile push button switch."
      },
      metadata: {
        electrical: {
          type: "push_button",
          closed: false
        }
      },
      pins: [
        { id: "pin_1", name: "1", type: "passive", position: { x: -20, y: 0 }, angle: 180 },
        { id: "pin_2", name: "2", type: "passive", position: { x: 20, y: 0 }, angle: 0 }
      ],
      simulation: {
        modelType: "PushButton",
        modelName: "BUTTON",
        parameters: { pressed: "closed" },
        deltaCycleExecution: true
      },
      packages: [
        {
          name: "Standard",
          type: "THT",
          footprint: "TACT-6MM",
          dimensions: { width: 6, height: 6, depth: 4 },
          pinMapping: { pin_1: "1", pin_2: "2" }
        }
      ],
      documentation: `# Push Button\n\nMomentary tactile push button switch.`,
      iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><path d="M 8 32 L 20 32 M 44 32 L 56 32 M 20 20 L 44 20 M 32 20 L 32 28" stroke="#D5D9E2" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><rect x="24" y="28" width="16" height="8" stroke="#D5D9E2" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="8" cy="32" r="3" fill="#94A3B8" stroke="none" /><circle cx="56" cy="32" r="3" fill="#94A3B8" stroke="none" /></svg>`,
      componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-25 -15 50 30" width="50" height="30" fill="none"><rect x="-25" y="-15" width="50" height="30" fill="transparent" pointer-events="all" /><line x1="-20" y1="0" x2="-8" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><line x1="8" y1="0" x2="20" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><circle cx="-8" cy="0" r="1.5" fill="#D5D9E2" stroke="none" /><circle cx="8" cy="0" r="1.5" fill="#D5D9E2" stroke="none" /><line x1="-10" y1="-4" x2="10" y2="-4" stroke="#D5D9E2" stroke-width="2" stroke-linecap="round" /><line x1="0" y1="-4" x2="0" y2="-10" stroke="#D5D9E2" stroke-width="2" stroke-linecap="round" /><line x1="-4" y1="-10" x2="4" y2="-10" stroke="#D5D9E2" stroke-width="2" stroke-linecap="round" /><circle cx="-20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /><circle cx="20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /></svg>`
    });

    // 13. Fuse Virtual Library
    this.registerComponentFolder('fuse', {
      manifest: {
        id: "fuse",
        name: "Fuse",
        version: "1.0.0",
        categoryId: "passives",
        tags: ["fuse", "protection", "passive"],
        description: "Overcurrent protection safety fuse."
      },
      metadata: {
        electrical: {
          type: "fuse",
          currentRating: "1A"
        }
      },
      pins: [
        { id: "pin_1", name: "1", type: "passive", position: { x: -20, y: 0 }, angle: 180 },
        { id: "pin_2", name: "2", type: "passive", position: { x: 20, y: 0 }, angle: 0 }
      ],
      simulation: {
        modelType: "Fuse",
        modelName: "FUSE",
        parameters: { limit: "currentRating" },
        deltaCycleExecution: true
      },
      packages: [
        {
          name: "Standard",
          type: "THT",
          footprint: "FUSE-TH",
          dimensions: { width: 10, height: 3, depth: 3 },
          pinMapping: { pin_1: "1", pin_2: "2" }
        }
      ],
      documentation: `# Fuse\n\nOvercurrent protection safety fuse.`,
      iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><path d="M 8 32 L 56 32" stroke="#D5D9E2" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><rect x="20" y="26" width="24" height="12" stroke="#D5D9E2" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="8" cy="32" r="3" fill="#94A3B8" stroke="none" /><circle cx="56" cy="32" r="3" fill="#94A3B8" stroke="none" /></svg>`,
      componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-25 -15 50 30" width="50" height="30" fill="none"><rect x="-25" y="-15" width="50" height="30" fill="transparent" pointer-events="all" /><line x1="-20" y1="0" x2="-8" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><line x1="8" y1="0" x2="20" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><rect x="-8" y="-3" width="16" height="6" rx="1.5" fill="#0F1626" stroke="#D5D9E2" stroke-width="2" /><path d="M -8 0 C -4 -2.5, -4 2.5, 0 0 C 4 -2.5, 4 2.5, 8 0" stroke="#D5D9E2" stroke-width="1.5" stroke-linecap="round" fill="none" /><circle cx="-20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /><circle cx="20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /></svg>`
    });

    // 14. Switch SPST Virtual Library
    this.registerComponentFolder('switch_spst', {
      manifest: {
        id: "switch_spst",
        name: "SPST Switch",
        version: "1.0.0",
        categoryId: "passives",
        tags: ["switch", "spst", "passive", "toggle"],
        description: "Standard single pole single throw toggle switch."
      },
      metadata: {
        electrical: {
          type: "switch_spst",
          closed: false
        }
      },
      pins: [
        { id: "pin_1", name: "1", type: "passive", position: { x: -20, y: 0 }, angle: 180 },
        { id: "pin_2", name: "2", type: "passive", position: { x: 20, y: 0 }, angle: 0 }
      ],
      simulation: {
        modelType: "SwitchSPST",
        modelName: "SW_SPST",
        parameters: { closed: "closed" },
        deltaCycleExecution: true
      },
      packages: [
        {
          name: "Standard",
          type: "THT",
          footprint: "SW-SPST-TH",
          dimensions: { width: 6, height: 6, depth: 5 },
          pinMapping: { pin_1: "1", pin_2: "2" }
        }
      ],
      documentation: `# SPST Switch\n\nStandard single pole single throw toggle switch.`,
      iconSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><path d="M 8 32 L 24 32 M 40 32 L 56 32 M 24 32 L 36 20" stroke="#D5D9E2" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="24" cy="32" r="1.5" fill="#D5D9E2" stroke="none" /><circle cx="40" cy="32" r="1.5" fill="#D5D9E2" stroke="none" /><circle cx="8" cy="32" r="3" fill="#94A3B8" stroke="none" /><circle cx="56" cy="32" r="3" fill="#94A3B8" stroke="none" /></svg>`,
      componentSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-25 -15 50 30" width="50" height="30" fill="none"><rect x="-25" y="-15" width="50" height="30" fill="transparent" pointer-events="all" /><line x1="-20" y1="0" x2="-10" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><line x1="10" y1="0" x2="20" y2="0" stroke="#94A3B8" stroke-width="2.3" stroke-linecap="round" /><circle cx="-10" cy="0" r="1.5" fill="#D5D9E2" stroke="none" /><circle cx="10" cy="0" r="1.5" fill="#D5D9E2" stroke="none" /><path d="M -10 0 L 8 -8" stroke="#D5D9E2" stroke-width="2.3" stroke-linecap="round" class="switch-lever" /><circle cx="-20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /><circle cx="20" cy="0" r="3.5" fill="#94A3B8" stroke="#1E293B" stroke-width="1.5" /></svg>`
    });
  }
}

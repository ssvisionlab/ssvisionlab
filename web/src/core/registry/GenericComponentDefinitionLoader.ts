import { SimulationClassRef } from './ComponentDefinition';
import { UnifiedComponentDefinition } from './ComponentDefinitionLoader';
import { SVGGeometryAnalyzer } from '../svg/SVGGeometryAnalyzer';
import { AsyncValueCache, fetchWithRetry, runWithConcurrency } from './loaderFetchUtils';
import {
  IcBlockLayout,
  buildStandardIcBlockLayout,
  humanizeComponentId,
  isMultiPinIcDefinition,
  renderStandardIcBlockSvg,
} from '../../editor/workspace/schematicTheme';

/**
 * Interface representing a validation error for a loaded component file.
 */
export interface ValidationError {
  file: string;
  message: string;
  path?: string;
  severity?: 'error' | 'warning' | 'info';
}

/**
 * Interface representing the validation report for a loaded component package.
 */
export interface ValidationReport {
  componentId: string;
  folderPath: string;
  isValid: boolean;
  errors: ValidationError[];
  category?: string;
  // Geometrical & visual audit fields
  geometryChecked?: boolean;
  pinAlignmentScore?: number; // 0 to 100
  circleCount?: number;
  pinCount?: number;
  viewBox?: string;
  boundingBox?: { width: number; height: number };
  visualScore?: number;
  renderScore?: number;
  overallHealth?: number; // 0 to 100
  svgOrigin?: { x: number; y: number };
  rotationCenter?: { x: number; y: number };
  visibleBounds?: { x: number; y: number; width: number; height: number };
  normalizedBounds?: { x: number; y: number; width: number; height: number };
}

// Fallback cycle-accurate / generic simulation execution class stub
class GenericSimulationEngineStub {
  constructor(public readonly component: any) {}
}

/**
 * GenericComponentDefinitionLoader dynamically loads, validates, and registers
 * component packages conforming to the new component-library specification.
 */
export class GenericComponentDefinitionLoader {
  private static instance: GenericComponentDefinitionLoader | null = null;
  private readonly validationReports = new Map<string, ValidationReport>();
  private readonly fileCache = new AsyncValueCache<any>();
  private readonly definitionCache = new AsyncValueCache<UnifiedComponentDefinition>();
  private readonly pendingById = new Map<string, Promise<UnifiedComponentDefinition | null>>();
  private loadAllPromise: Promise<UnifiedComponentDefinition[]> | null = null;

  private constructor() {}

  public static getInstance(): GenericComponentDefinitionLoader {
    if (!GenericComponentDefinitionLoader.instance) {
      GenericComponentDefinitionLoader.instance = new GenericComponentDefinitionLoader();
    }
    return GenericComponentDefinitionLoader.instance;
  }

  /**
   * Retrieves validation reports for all loaded components.
   */
  public getValidationReports(): ValidationReport[] {
    return Array.from(this.validationReports.values());
  }

  /**
   * Loads a component from a folder path and validates all required files.
   * Deduplicates concurrent loads and caches successful component packages.
   */
  public async loadFromFolder(
    folderPath: string,
    customSimClass?: SimulationClassRef
  ): Promise<UnifiedComponentDefinition> {
    const cleanPath = folderPath.trim();
    return this.definitionCache.getOrLoad(cleanPath, () =>
      this._loadFromFolderUncached(cleanPath, customSimClass)
    );
  }

  private async _loadFromFolderUncached(
    cleanPath: string,
    customSimClass?: SimulationClassRef
  ): Promise<UnifiedComponentDefinition> {
    const folderPath = cleanPath;
    
    // 1. Fetch all expected component files in parallel
    let manifest: any = null;
    let metadata: any = null;
    let pins: any = null;
    let properties: any = null;
    let simulation: any = null;
    let componentSvg = '';
    let iconSvg = '';

    const errors: ValidationError[] = [];

    // Helper to fetch file safely and record errors
    const fetchSafe = async (fileName: string, isJson: boolean): Promise<any> => {
      try {
        const data = await this.fetchFile(cleanPath, fileName, isJson);
        return data;
      } catch (err: any) {
        errors.push({
          file: fileName,
          message: err.message || 'Failed to load file.'
        });
        return null;
      }
    };

    // Fetch expected files with bounded concurrency to prevent 429 burst throttling.
    const fileSpecs: Array<{ fileName: string; isJson: boolean }> = [
      { fileName: 'manifest.json', isJson: true },
      { fileName: 'metadata.json', isJson: true },
      { fileName: 'pins.json', isJson: true },
      { fileName: 'properties.json', isJson: true },
      { fileName: 'simulation.json', isJson: true },
      { fileName: 'component.svg', isJson: false },
      { fileName: 'icon.svg', isJson: false },
    ];
    const [
      manifestData,
      metadataData,
      pinsData,
      propertiesData,
      simulationData,
      componentSvgText,
      iconSvgText,
    ] = await runWithConcurrency(fileSpecs, 2, (spec) => fetchSafe(spec.fileName, spec.isJson));

    manifest = manifestData;
    metadata = metadataData;
    pins = pinsData;
    properties = propertiesData;
    simulation = simulationData;
    componentSvg = componentSvgText || '';
    iconSvg = iconSvgText || '';

    // If we loaded files, perform detailed schema validation matching the JSON schemas
    const componentId = manifest?.id || cleanPath.split('/').pop() || 'unknown';

    if (manifest) {
      // Validate manifest structure
      const requiredManifest = ['id', 'version', 'category', 'tags'];
      for (const req of requiredManifest) {
        if (manifest[req] === undefined) {
          errors.push({ file: 'manifest.json', message: `Missing required field: "${req}"`, path: req, severity: 'error' });
        }
      }
    } else {
      errors.push({ file: 'manifest.json', message: 'manifest.json is missing or could not be loaded.', severity: 'error' });
    }

    if (metadata) {
      // Validate metadata structure
      if (metadata['Display Name'] === undefined) {
        errors.push({ file: 'metadata.json', message: 'Missing required field: "Display Name"', path: 'Display Name', severity: 'error' });
      }
      if (metadata['Category'] === undefined) {
        errors.push({ file: 'metadata.json', message: 'Missing required field: "Category"', path: 'Category', severity: 'error' });
      }
    } else {
      errors.push({ file: 'metadata.json', message: 'metadata.json is missing or could not be loaded.', severity: 'error' });
    }

    if (pins) {
      if (!Array.isArray(pins)) {
        errors.push({ file: 'pins.json', message: 'Pins configuration must be a JSON array.', severity: 'error' });
      } else {
        pins.forEach((pin: any, idx: number) => {
          const requiredPin = ['id', 'name', 'number', 'electrical type', 'direction', 'side', 'position'];
          for (const req of requiredPin) {
            if (pin[req] === undefined) {
              errors.push({
                file: 'pins.json',
                message: `Pin at index ${idx} is missing required field: "${req}"`,
                path: `[${idx}].${req}`,
                severity: 'error'
              });
            }
          }
          if (pin.position && (pin.position.x === undefined || pin.position.y === undefined)) {
            errors.push({
              file: 'pins.json',
              message: `Pin at index ${idx} "position" must have numeric x and y values.`,
              path: `[${idx}].position`,
              severity: 'error'
            });
          }
        });
      }
    } else {
      errors.push({ file: 'pins.json', message: 'pins.json is missing or could not be loaded.', severity: 'warning' });
    }

    if (properties && !Array.isArray(properties)) {
      errors.push({ file: 'properties.json', message: 'Properties configuration must be a JSON array.', severity: 'error' });
    }

    if (simulation) {
      if (simulation['Simulation Model'] === undefined) {
        errors.push({ file: 'simulation.json', message: 'Missing required field: "Simulation Model"', path: 'Simulation Model', severity: 'error' });
      }
    }

    if (!componentSvgText) {
      errors.push({ file: 'component.svg', message: 'Component schematic SVG is missing or empty.', severity: 'warning' });
    } else if (!componentSvg.trim().startsWith('<svg')) {
      errors.push({ file: 'component.svg', message: 'Component schematic SVG is not valid XML/SVG markup.', severity: 'error' });
    }

    if (!iconSvgText) {
      errors.push({ file: 'icon.svg', message: 'Component icon SVG is missing or empty.', severity: 'warning' });
    } else if (!iconSvg.trim().startsWith('<svg')) {
      errors.push({ file: 'icon.svg', message: 'Component icon SVG is not valid XML/SVG markup.', severity: 'error' });
    }

    // Geometrical & visual audit variables
    let geometryChecked = false;
    let pinAlignmentScore = 100;
    let circleCount = 0;
    let pinCount = 0;
    let viewBoxStr = '';
    let boundingBox = { width: 50, height: 50 };
    let visualScore = 100;
    let renderScore = 100;
    let overallHealth = 100;
    let svgOrigin = { x: 0, y: 0 };
    let rotationCenter = { x: 0, y: 0 };

    if (componentSvg && pins && Array.isArray(pins)) {
      geometryChecked = true;
      pinCount = pins.length;

      // 1. Parse viewBox / boundingBox / rotation center
      const svgTagMatch = componentSvg.match(/<svg([^>]+)>/i);
      let minX = 0, minY = 0, width = 50, height = 50;
      if (svgTagMatch) {
        const attrs = svgTagMatch[1];
        const viewBoxMatch = attrs.match(/viewBox\s*=\s*["']([^"']+)["']/i);
        if (viewBoxMatch) {
          viewBoxStr = viewBoxMatch[1].trim();
          const parts = viewBoxStr.split(/\s+/).map(parseFloat);
          if (parts.length === 4 && parts.every(p => !isNaN(p))) {
            minX = parts[0];
            minY = parts[1];
            width = parts[2];
            height = parts[3];
          }
        } else {
          const widthMatch = attrs.match(/width\s*=\s*["']([^"']+)["']/i);
          const heightMatch = attrs.match(/height\s*=\s*["']([^"']+)["']/i);
          if (widthMatch) width = parseFloat(widthMatch[1]) || 50;
          if (heightMatch) height = parseFloat(heightMatch[1]) || 50;
        }
      }

      boundingBox = { width, height };
      svgOrigin = { x: minX, y: minY };
      rotationCenter = { x: minX + width / 2, y: minY + height / 2 };

      // 2. Extract connection/terminal circles (r <= 4.0)
      const circles: { cx: number; cy: number; r: number }[] = [];
      const circleRegex = /<circle\s+([^>]+)>/gi;
      let match;
      while ((match = circleRegex.exec(componentSvg)) !== null) {
        const attrsStr = match[1];
        const attrs: Record<string, string> = {};
        const attrRegex = /(\w+)\s*=\s*["']([^"']+)["']/g;
        let attrMatch;
        while ((attrMatch = attrRegex.exec(attrsStr)) !== null) {
          attrs[attrMatch[1]] = attrMatch[2];
        }
        if (attrs.cx !== undefined && attrs.cy !== undefined) {
          const r = parseFloat(attrs.r || '0');
          if (r <= 4.0) {
            circles.push({
              cx: parseFloat(attrs.cx),
              cy: parseFloat(attrs.cy),
              r
            });
          }
        }
      }

      circleCount = circles.length;

      // 3. Verify alignment of each pin to the closest SVG circle
      let alignedPins = 0;
      const misalignedDetails: string[] = [];

      pins.forEach((pin: any, idx: number) => {
        if (pin.position && typeof pin.position.x === 'number' && typeof pin.position.y === 'number') {
          const px = pin.position.x;
          const py = pin.position.y;

          // Find closest circle
          let minDistance = Infinity;
          circles.forEach(c => {
            const dx = c.cx - px;
            const dy = c.cy - py;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < minDistance) {
              minDistance = dist;
            }
          });

          if (minDistance <= 0.1) {
            alignedPins++;
          } else {
            misalignedDetails.push(`${pin.name || `Pin ${idx}`} (dist: ${minDistance.toFixed(1)}px)`);
          }
        }
      });

      if (circleCount === 0) {
        pinAlignmentScore = 100;
      } else if (pinCount > 0) {
        pinAlignmentScore = Math.round((alignedPins / pinCount) * 100);
      } else {
        pinAlignmentScore = 0;
      }

      if (pinAlignmentScore < 100) {
        errors.push({
          file: 'pins.json',
          message: `Pin misalignment warning (Score: ${pinAlignmentScore}%): ${misalignedDetails.slice(0, 3).join(', ')}${misalignedDetails.length > 3 ? '...' : ''}`,
          severity: 'warning'
        });
      }

      // Check for rotation center and origin
      if (minX !== 0 || minY !== 0) {
        visualScore = 100;
      } else {
        visualScore = 90; // Top-left default origin
      }

      // Render score based on syntax/markup checks
      const hasPaths = componentSvg.includes('<path') || componentSvg.includes('<line') || componentSvg.includes('<rect');
      if (hasPaths) {
        renderScore = 100;
      } else {
        renderScore = 70;
        errors.push({
          file: 'component.svg',
          message: 'SVG does not contain standard vector elements (path, line, rect).',
          severity: 'warning'
        });
      }

      overallHealth = Math.round((pinAlignmentScore + visualScore + renderScore) / 3);
    }

    let visibleBounds: any = null;
    let normalizedBounds: any = null;
    try {
      const geometry = SVGGeometryAnalyzer.analyze(componentSvg);
      visibleBounds = geometry.visibleBounds;
      normalizedBounds = geometry.normalizedBounds;
    } catch (e) {
      console.warn(`ASGNE failed to analyze geometry for validation report on component ${componentId}:`, e);
    }

    // Save validation report
    const isValid = errors.every(e => e.severity !== 'error');
    const rawCategory = metadata?.['Category'] || manifest?.category || 'Passive';
    this.validationReports.set(componentId, {
      componentId,
      folderPath: cleanPath,
      isValid,
      errors,
      category: rawCategory,
      geometryChecked,
      pinAlignmentScore,
      circleCount,
      pinCount,
      viewBox: viewBoxStr,
      boundingBox,
      visualScore,
      renderScore,
      overallHealth,
      svgOrigin,
      rotationCenter,
      visibleBounds,
      normalizedBounds
    });

    if (!isValid) {
      const errorMsg = errors.map(e => `[${e.file}] ${e.message}`).join('; ');
      console.warn(`Graceful validation warning for component at "${folderPath}": ${errorMsg}`);
      // Throw if critical manifest is missing to avoid registry crash, otherwise log warning.
      // Missing SVGs or icons do NOT cause throwing/crashing.
      if (!manifest) {
        throw new Error(`Critical load error for component "${componentId}" at "${folderPath}": ${errorMsg}`);
      }
    }

    // 2. Map new specification format to UnifiedComponentDefinition
    const mappedDisplayName = metadata?.['Display Name'] || humanizeComponentId(manifest?.id || 'generic_component');
    const description = metadata?.['Description'] || 'A generic dynamically loaded component.';
    const tags = manifest?.tags || metadata?.Keywords || [];

    // Combine metadata settings to satisfy legacy component properties safely
    const flatMetadata: Record<string, any> = {
      electrical: {
        type: rawCategory.toLowerCase()
      },
      physical: {
        package: "axial-0.25w",
        mounting: "THT"
      }
    };

    // Populate electrical characteristics from properties if defined
    if (Array.isArray(properties)) {
      for (const prop of properties) {
        if (prop.id && prop.defaultValue !== undefined) {
          const cleanKey = prop.id.replace(/^prop_/, '');
          flatMetadata.electrical[cleanKey] = prop.defaultValue;
          flatMetadata.electrical[prop.id] = prop.defaultValue;
        }
      }
    }

    let effectiveComponentSvg = componentSvg;
    let effectivePins: any[] = Array.isArray(pins) ? pins : [];
    const useStandardIcLayout =
      effectivePins.length >= 3 &&
      isMultiPinIcDefinition(manifest.id, rawCategory, effectivePins.length, (manifest as any).renderType);
    let standardIcLayout: IcBlockLayout | null = null;

    if (useStandardIcLayout) {
      standardIcLayout = buildStandardIcBlockLayout(effectivePins);
      effectiveComponentSvg = renderStandardIcBlockSvg(standardIcLayout);
      effectivePins = standardIcLayout.pins.map((lp) => ({
        ...lp.pin,
        side: lp.side,
        position: { x: lp.leadStart.x, y: lp.leadStart.y },
      }));
    }

    const unifiedPins = Array.isArray(effectivePins) ? effectivePins.map((p: any) => {
      const type = p['electrical type'] || p.type || 'passive';
      const side = p.side || 'left';
      const angle = side === 'left' ? 180 : (side === 'top' ? 270 : (side === 'bottom' ? 90 : 0));
      return {
        id: p.id,
        name: p.name,
        type: type,
        position: { x: p.position?.x || 0, y: p.position?.y || 0 },
        angle: angle,
        electricalLimits: p.electricalLimits ? { ...p.electricalLimits } : undefined
      };
    }) : [];

    const unifiedPackages = [
      {
        name: "Standard",
        type: "THT",
        footprint: "AXIAL-0.4",
        dimensions: { width: 6.3, height: 2.5, depth: 2.5 },
        pinMapping: Array.isArray(pins) ? pins.reduce((acc: Record<string, string>, p: any) => {
          acc[p.id] = String(p.number || p.id);
          return acc;
        }, {}) : {}
      }
    ];

    const unifiedDefinition: UnifiedComponentDefinition = {
      id: manifest.id,
      displayName: mappedDisplayName,
      categoryId: rawCategory, // Dynamically mapped from manifest/metadata Category
      description: description,
      svgPath: `virtual-library://${manifest.id}/component.svg`,
      icon: manifest.id.includes('led') ? 'Lightbulb' : (manifest.id.includes('resistor') ? 'Activity' : 'Cpu'),
      simulationClass: customSimClass || GenericSimulationEngineStub,
      tags: [...tags],
      metadata: flatMetadata,
      manifest: {
        id: manifest.id,
        name: mappedDisplayName,
        version: manifest.version || '1.0.0',
        categoryId: rawCategory,
        tags: [...tags],
        description: description
      },
      pins: unifiedPins,
      simulation: {
        modelType: simulation?.['Simulation Model'] || 'SPICE',
        modelName: simulation?.['Simulation Model'] || 'RES',
        parameters: simulation?.parameters || { R: 'resistance' },
        equations: simulation?.equations ? [...simulation.equations] : undefined,
        deltaCycleExecution: simulation?.deltaCycleExecution !== undefined ? simulation.deltaCycleExecution : true,
        peripherals: simulation?.peripherals ? { ...simulation.peripherals } : undefined
      },
      packages: unifiedPackages,
      documentation: `# ${mappedDisplayName}\n\n${description}`,
      iconSvg: iconSvg,
      componentSvg: effectiveComponentSvg
    };

    // Analyze and normalize geometry dynamically on load (ASGNE)
    try {
      const geometry = SVGGeometryAnalyzer.analyze(effectiveComponentSvg);
      if (standardIcLayout) {
        (unifiedDefinition as any).visibleBounds = {
          x: standardIcLayout.leftEdge,
          y: standardIcLayout.topEdge,
          width: standardIcLayout.width,
          height: standardIcLayout.height,
        };
        (unifiedDefinition as any).normalizedBounds = {
          x: standardIcLayout.viewBoxMinX,
          y: standardIcLayout.viewBoxMinY,
          width: standardIcLayout.viewBoxWidth,
          height: standardIcLayout.viewBoxHeight,
        };
      } else {
        (unifiedDefinition as any).visibleBounds = geometry.visibleBounds;
        (unifiedDefinition as any).normalizedBounds = geometry.normalizedBounds;
      }
    } catch (e) {
      console.warn(`ASGNE failed to analyze geometry for component ${manifest.id}:`, e);
    }

    return unifiedDefinition;
  }

  /**
   * Helper utility to perform cached, retry-hardened HTTP fetch of files from /component-library
   */
  private async fetchFile(folderPath: string, fileName: string, isJson: boolean): Promise<any> {
    const base = folderPath.endsWith('/') ? folderPath : folderPath + '/';
    const url = `${base}${fileName}`;
    return this.fileCache.getOrLoad(url, async () => {
      const response = await fetchWithRetry(url, fetch, {
        maxRetries: 3,
        baseDelayMs: 250,
        maxDelayMs: 3000,
      });
      if (!response.ok) {
        throw new Error(`HTTP status ${response.status} ${response.statusText}`);
      }
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('text/html')) {
        throw new Error(`Expected static file but received HTML document.`);
      }
      const text = await response.text();
      const trimmed = text.trim();
      if (isJson) {
        if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<!doctype') || trimmed.startsWith('<html') || trimmed.startsWith('<HTML')) {
          throw new Error(`Received HTML document instead of JSON resource.`);
        }
        try {
          return JSON.parse(trimmed);
        } catch (err: any) {
          throw new Error(`Failed to parse JSON file "${fileName}": ${err.message}`);
        }
      }
      if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<!doctype') || trimmed.startsWith('<html') || trimmed.startsWith('<HTML')) {
        throw new Error(`Received HTML document instead of SVG/text resource.`);
      }
      return text;
    });
  }

  /**
   * Loads and parses component relative folder paths from /component-library/index.json.
   */
  private async loadIndexPaths(): Promise<string[]> {
    const paths: string[] = [];
    try {
      const data = await this.fetchFile('/component-library', 'index.json', true);
      if (Array.isArray(data)) {
        for (const item of data) {
          if (typeof item === 'string') {
            paths.push(item);
          } else if (item && typeof item === 'object' && typeof item.path === 'string') {
            paths.push(item.path);
          }
        }
      } else if (data && typeof data === 'object') {
        const components = data.components || data.library;
        if (Array.isArray(components)) {
          for (const item of components) {
            if (typeof item === 'string') {
              paths.push(item);
            } else if (item && typeof item === 'object' && typeof item.path === 'string') {
              paths.push(item.path);
            }
          }
        } else if (typeof data.path === 'string') {
          paths.push(data.path);
        }
      }
    } catch (err) {
      console.warn('Could not load library index.json. Empty library fallback.', err);
    }
    return paths;
  }

  /**
   * Registers a single component definition into the registry from a relative library path.
   */
  private async loadAndRegisterPath(
    registry: any,
    relativePath: string,
    customSimClass?: SimulationClassRef
  ): Promise<UnifiedComponentDefinition> {
    const folderUrl = `/component-library/${relativePath}`;
    const def = await this.loadFromFolder(folderUrl, customSimClass);

    // Map categoryId to registered ComponentCategory ID, or auto-register if missing
    const rawCategory = def.manifest.categoryId || 'Passive';
    const finalCategoryId = this.getOrRegisterCategory(registry, rawCategory);

    // Assign the final category ID
    (def as any).categoryId = finalCategoryId;
    (def.manifest as any).categoryId = finalCategoryId;

    // Register in registry (avoiding duplicate registration error)
    if (!registry.getComponent(def.id)) {
      registry.registerComponent(def);
    }
    return registry.getComponent(def.id) || def;
  }

  /**
   * Ensures a single component definition is loaded and registered on demand.
   * Prevents race conditions when loading saved projects before background library preload completes.
   */
  public async ensureComponentRegistered(
    registry: any,
    definitionId: string,
    customSimClass?: SimulationClassRef
  ): Promise<UnifiedComponentDefinition | null> {
    const cleanId = (definitionId || '').trim();
    if (!cleanId) return null;

    const existing = registry.getComponent(cleanId);
    if (existing) return existing;

    const pending = this.pendingById.get(cleanId.toLowerCase());
    if (pending) return pending;

    const task = (async (): Promise<UnifiedComponentDefinition | null> => {
      const normalizedId = cleanId.toLowerCase();
      const paths = await this.loadIndexPaths();

      // 1. Prefer exact folder basename match from index.json
      const indexMatch = paths.find((p) => {
        const cleaned = p.replace(/\/+$/, '');
        const base = cleaned.split('/').pop() || '';
        return base.toLowerCase() === normalizedId;
      });

      const candidatePaths: string[] = [];
      if (indexMatch) {
        candidatePaths.push(indexMatch);
      } else {
        // 2. Fallback to standard library category directories
        const fallbackDirs = [
          'sources',
          'passive',
          'logic',
          'transistors',
          'semiconductors',
          'mcu',
          'fpga',
          'sensors',
          'displays',
          'power',
          'instruments',
        ];
        for (const dir of fallbackDirs) {
          candidatePaths.push(`${dir}/${cleanId}`);
        }
      }

      for (const relativePath of candidatePaths) {
        try {
          const def = await this.loadAndRegisterPath(registry, relativePath, customSimClass);
          if (def && registry.getComponent(cleanId)) {
            return registry.getComponent(cleanId);
          }
          if (def) {
            return def;
          }
        } catch {
          // Try next candidate folder
        }
      }

      return registry.getComponent(cleanId) || null;
    })().finally(() => {
      this.pendingById.delete(cleanId.toLowerCase());
    });

    this.pendingById.set(cleanId.toLowerCase(), task);
    return task;
  }

  /**
   * Discovers and registers components listed in a library index.
   * Deduplicates concurrent invocations (e.g. React StrictMode double mounts).
   */
  public async loadAndRegisterAll(
    registry: any,
    customSimClass?: SimulationClassRef
  ): Promise<UnifiedComponentDefinition[]> {
    if (this.loadAllPromise) {
      return this.loadAllPromise;
    }

    this.loadAllPromise = (async () => {
      const loadedDefs: UnifiedComponentDefinition[] = [];
      const paths = await this.loadIndexPaths();

      await runWithConcurrency(paths, 2, async (relativePath) => {
        try {
          const alreadyRegisteredBefore = (relativePath.replace(/\/+$/, '').split('/').pop() || '');
          const existed = alreadyRegisteredBefore ? Boolean(registry.getComponent(alreadyRegisteredBefore)) : false;
          const def = await this.loadAndRegisterPath(registry, relativePath, customSimClass);
          if (!existed && def) {
            loadedDefs.push(def);
          }
        } catch (err) {
          console.error(`Failed to load generic component package "${relativePath}":`, err);
        }
      });

      return loadedDefs;
    })().finally(() => {
      this.loadAllPromise = null;
    });

    return this.loadAllPromise;
  }

  /**
   * Helper method to map raw category strings to registered IDs, or dynamically register them.
   */
  private getOrRegisterCategory(registry: any, rawCategory: string): string {
    if (!rawCategory) return 'passives';
    const trimmed = rawCategory.trim();
    const lower = trimmed.toLowerCase().replace(/[^a-z0-9]/g, '');
    
    // Standard plural mapping logic
    let mapped = lower;
    if (lower === 'passive') mapped = 'passives';
    else if (lower === 'mcu') mapped = 'mcus';
    else if (lower === 'fpga') mapped = 'fpgas';
    else if (lower === 'sensor') mapped = 'sensors';
    else if (lower === 'display') mapped = 'displays';
    else if (lower === 'source') mapped = 'sources';
    else if (lower === 'semiconductor') mapped = 'semiconductors';
    else if (lower === 'transistor') mapped = 'transistors';
    else if (lower === 'instrument') mapped = 'instruments';
    else if (lower === 'logic') mapped = 'logic';
    else if (lower === 'arithmetic') mapped = 'arithmetic';
    else if (lower === 'sequential') mapped = 'sequential';
    else if (lower === 'power') mapped = 'power';
    else if (lower === 'analogic' || lower === 'analogics' || lower === 'analogicss') mapped = 'analogICs';
    else if (lower === 'mixedsignal') mapped = 'mixedSignal';

    // Find in registry
    const allCategories = registry.getAllCategories();
    // 1. Exact ID match
    const exactMatch = allCategories.find((c: any) => c.id === mapped);
    if (exactMatch) return exactMatch.id;

    // 2. Case-insensitive alphanumeric ID match
    const normMatch = allCategories.find((c: any) => {
      const cIdNorm = c.id.toLowerCase().replace(/[^a-z0-9]/g, '');
      return cIdNorm === lower || 
             cIdNorm === mapped || 
             cIdNorm === (lower + 's') || 
             cIdNorm + 's' === lower || 
             cIdNorm === (mapped + 's') || 
             cIdNorm + 's' === mapped;
    });
    if (normMatch) return normMatch.id;

    // 3. Fallback: register category if not present
    const displayName = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
    try {
      registry.registerCategory({
        id: mapped,
        displayName: displayName
      });
    } catch (err) {
      console.warn(`Category "${mapped}" might have been registered concurrently:`, err);
    }
    
    return mapped;
  }
}

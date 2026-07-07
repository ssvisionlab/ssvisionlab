/**
 * Defines the electrical characteristics of a connection port.
 */
export type PinElectricalType = 
  | 'input' 
  | 'output' 
  | 'passive' 
  | 'power' 
  | 'ground' 
  | 'bidirectional';

/**
 * Represents the configuration properties of a physical terminal node.
 */
export interface PinDefinition {
  /**
   * Unique descriptor key for the pin (e.g. 'COM', 'Term1', 'PinA').
   */
  readonly id: string;

  /**
   * Electrical connection type (inputs, outputs, passive components).
   */
  readonly electricalType: PinElectricalType;

  /**
   * Horizontal relative point on the SVG schematic grid.
   */
  readonly x: number;

  /**
   * Vertical relative point on the SVG schematic grid.
   */
  readonly y: number;
}

/**
 * Version and dependency compatibility declarations.
 */
export interface CompatibilityInfo {
  /**
   * Targeted Component Package Specification version (e.g. '1.0.0').
   */
  readonly specVersion: string;

  /**
   * Semantic Versioning query expression of compatible host platforms (e.g. '>=1.2.0').
   */
  readonly hostVersion: string;

  /**
   * Host system plugins or package extensions required to run.
   */
  readonly requiredPlugins?: readonly string[];
}

/**
 * References to required files within the component package.
 */
export interface PackageAssets {
  /**
   * Relative path to the schematic drawing vector SVG.
   */
  readonly schematic: string;

  /**
   * Relative path to the toolbox icon vector SVG.
   */
  readonly icon: string;

  /**
   * Relative path to the component's markdown manual file.
   */
  readonly documentation: string;

  /**
   * Relative path to the JavaScript simulator logic module.
   */
  readonly simulation: string;
}

/**
 * Represents a dynamically loaded Component Package model.
 */
export interface ComponentPackage {
  readonly id: string;
  readonly version: string;
  readonly categoryId: string;
  readonly assets: PackageAssets;
  readonly pins: readonly PinDefinition[];
  readonly compatibility: CompatibilityInfo;
  readonly locales?: Readonly<Record<string, string>>;
  readonly tags?: readonly string[];
  readonly metadata?: Readonly<Record<string, any>>;

  /**
   * Text contents of the schematic vector graphic.
   */
  schematicSvgContent?: string;

  /**
   * Text contents of the sidebar icon vector graphic.
   */
  iconSvgContent?: string;

  /**
   * Markdown documentation contents.
   */
  documentationMarkdown?: string;

  /**
   * Key-value translation mapping for the active localized language.
   */
  localizedStrings?: Readonly<Record<string, string>>;
}

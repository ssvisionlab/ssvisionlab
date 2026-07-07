import { PinDefinition, CompatibilityInfo, PackageAssets } from './AssetTypes';

/**
 * Represents the structure of a component package manifest file (`manifest.json`).
 * Used for dynamic schema validation upon loading external packages.
 */
export interface AssetManifest {
  /**
   * Unique identifier of the component.
   */
  readonly id: string;

  /**
   * Semantic version string of the package.
   */
  readonly version: string;

  /**
   * ID of the category this component belongs to.
   */
  readonly categoryId: string;

  /**
   * Path configurations for assets.
   */
  readonly assets: PackageAssets;

  /**
   * Pin array definitions.
   */
  readonly pins: readonly PinDefinition[];

  /**
   * Version compatibility specifications.
   */
  readonly compatibility: CompatibilityInfo;

  /**
   * Resource bindings for translation dictionaries.
   */
  readonly locales?: Readonly<Record<string, string>>;

  /**
   * List of tags associated with the component.
   */
  readonly tags?: readonly string[];

  /**
   * Custom metadata attributes mapped to plugins.
   */
  readonly metadata?: Readonly<Record<string, any>>;
}

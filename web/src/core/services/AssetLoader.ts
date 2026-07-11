import { ComponentPackage } from './AssetTypes';
import { AssetManifest } from './AssetManifest';
import { SVGGeometryAnalyzer } from '../svg/SVGGeometryAnalyzer';

/**
 * Interface abstracting network or file reads.
 * Decouples the loader from specific URL or filesystem storage implementations.
 * Enables integration with future online package repositories or CDN servers.
 */
export interface AssetFetchProvider {
  /**
   * Reads a text file asynchronously.
   * 
   * @param path Location URL/path.
   * @returns Promise resolving to text file contents.
   */
  readTextFile(path: string): Promise<string>;

  /**
   * Reads and parses a JSON file asynchronously.
   * 
   * @param path Location URL/path.
   * @returns Promise resolving to parsed object configuration.
   */
  readJsonFile<T>(path: string): Promise<T>;
}

/**
 * Standard fetch provider using native web APIs.
 */
export class DefaultFetchProvider implements AssetFetchProvider {
  public async readTextFile(path: string): Promise<string> {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error(`Failed to load text asset: ${path} (status: ${response.status})`);
    }
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('text/html')) {
      throw new Error(`Expected text asset but received HTML document: ${path}`);
    }
    const text = await response.text();
    const trimmed = text.trim();
    if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<!doctype') || trimmed.startsWith('<html') || trimmed.startsWith('<HTML')) {
      throw new Error(`Received HTML document instead of text asset: ${path}`);
    }
    return text;
  }

  public async readJsonFile<T>(path: string): Promise<T> {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error(`Failed to load JSON asset: ${path} (status: ${response.status})`);
    }
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('text/html')) {
      throw new Error(`Expected JSON asset but received HTML document: ${path}`);
    }
    const text = await response.text();
    const trimmed = text.trim();
    if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<!doctype') || trimmed.startsWith('<html') || trimmed.startsWith('<HTML')) {
      throw new Error(`Received HTML document instead of JSON asset: ${path}`);
    }
    try {
      return JSON.parse(text) as T;
    } catch (err: any) {
      throw new Error(`Failed to parse JSON response for asset: ${path}. Error: ${err.message}`);
    }
  }
}

/**
 * Production-quality dynamic Asset Loader for component packages.
 * Caches loaded packages, prevents duplicate concurrent downloads, and supports localization.
 */
export class AssetLoader {
  private readonly cache = new Map<string, ComponentPackage>();
  private readonly pendingPromises = new Map<string, Promise<ComponentPackage>>();
  private readonly fetchProvider: AssetFetchProvider;

  /**
   * Creates an instance of AssetLoader.
   * 
   * @param fetchProvider Custom file retrieval provider (defaults to DefaultFetchProvider).
   */
  constructor(fetchProvider?: AssetFetchProvider) {
    this.fetchProvider = fetchProvider || new DefaultFetchProvider();
  }

  /**
   * Dynamically loads a component package from a base directory path or URI.
   * Caches results and deduplicates duplicate simultaneous loading calls.
   * 
   * @param basePath Base path or remote URL of the package folder.
   * @param locale Current active user locale (e.g. 'en', 'es').
   * @returns Dynamic component package with loaded asset contents.
   */
  public async loadPackage(basePath: string, locale: string = 'en'): Promise<ComponentPackage> {
    const normalizedBase = basePath.endsWith('/') ? basePath : `${basePath}/`;
    
    // Return from cache if already loaded
    const cached = this.cache.get(normalizedBase);
    if (cached) {
      return cached;
    }

    // Return pending promise if download is currently in progress
    const pending = this.pendingPromises.get(normalizedBase);
    if (pending) {
      return pending;
    }

    // Execute loading flow and track its promise
    const loadPromise = this.executeLoadingFlow(normalizedBase, locale);
    this.pendingPromises.set(normalizedBase, loadPromise);

    try {
      const pkg = await loadPromise;
      this.cache.set(normalizedBase, pkg);
      return pkg;
    } finally {
      this.pendingPromises.delete(normalizedBase);
    }
  }

  /**
   * Internal async sequence for downloading, validating, and parsing assets.
   */
  private async executeLoadingFlow(basePath: string, locale: string): Promise<ComponentPackage> {
    // 1. Fetch manifest (try component.json first, fallback to manifest.json)
    let manifest: AssetManifest;
    let manifestPath = `${basePath}component.json`;
    try {
      manifest = await this.fetchProvider.readJsonFile<AssetManifest>(manifestPath);
    } catch {
      manifestPath = `${basePath}manifest.json`;
      manifest = await this.fetchProvider.readJsonFile<AssetManifest>(manifestPath);
    }

    // 2. Validate manifest properties
    if (!manifest.id || !manifest.version || !manifest.categoryId || !manifest.assets) {
      throw new Error(`Invalid manifest structure. Missing ID, version, categoryId or assets in: ${manifestPath}`);
    }

    // 3. Validate semantic versioning structure
    const semverRegex = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\\.[0-9a-zA-Z-]+)*))?$/;
    if (!semverRegex.test(manifest.version)) {
      throw new Error(`Semantic Version validation failed for version "${manifest.version}" in: ${manifestPath}`);
    }

    // 4. Validate required assets definition
    const { assets } = manifest;
    if (!assets.schematic || !assets.icon || !assets.documentation || !assets.simulation) {
      throw new Error(`Missing required asset paths inside schematic, icon, documentation or simulation keys in: ${manifestPath}`);
    }

    // Path resolver helper
    const resolvePath = (relative: string): string => {
      if (relative.startsWith('http://') || relative.startsWith('https://') || relative.startsWith('/')) {
        return relative;
      }
      return `${basePath}${relative.replace(/^\.\//, '')}`;
    };

    // 5. Load assets concurrently using async APIs
    const [schematicText, iconText, docText, localizationDict] = await Promise.all([
      this.fetchProvider.readTextFile(resolvePath(assets.schematic)),
      this.fetchProvider.readTextFile(resolvePath(assets.icon)),
      this.fetchProvider.readTextFile(resolvePath(assets.documentation)),
      this.loadLocaleDictionary(manifest.locales, locale, resolvePath)
    ]);

    // Create loaded package model containing raw manifest values and loaded assets
    const componentPackage: ComponentPackage = {
      ...manifest,
      schematicSvgContent: schematicText,
      iconSvgContent: iconText,
      documentationMarkdown: docText,
      localizedStrings: localizationDict
    };

    // Analyze and normalize geometry dynamically on load (ASGNE)
    try {
      const geometry = SVGGeometryAnalyzer.analyze(schematicText);
      (componentPackage as any).visibleBounds = geometry.visibleBounds;
      (componentPackage as any).normalizedBounds = geometry.normalizedBounds;
    } catch (e) {
      console.warn(`ASGNE failed to analyze geometry for component ${manifest.id}:`, e);
    }

    return componentPackage;
  }

  /**
   * Helper loading localization files asynchronously.
   */
  private async loadLocaleDictionary(
    localesMap: Record<string, string> | undefined,
    targetLocale: string,
    resolvePath: (path: string) => string
  ): Promise<Record<string, string>> {
    if (!localesMap || Object.keys(localesMap).length === 0) {
      return {};
    }

    // Locate requested language translation, fallback to English, then fallback to first available locale
    let relativeLocalePath = localesMap[targetLocale];
    if (!relativeLocalePath) {
      relativeLocalePath = localesMap['en'] || Object.values(localesMap)[0];
    }

    if (!relativeLocalePath) {
      return {};
    }

    try {
      const fullPath = resolvePath(relativeLocalePath);
      return await this.fetchProvider.readJsonFile<Record<string, string>>(fullPath);
    } catch (error) {
      console.warn(`Could not load locale resources for language "${targetLocale}":`, error);
      return {};
    }
  }

  /**
   * Evicts all entries from cache memory.
   */
  public clearCache(): void {
    this.cache.clear();
  }
}

import E6 from './resistor/E6.json';
import E12 from './resistor/E12.json';
import E24 from './resistor/E24.json';
import E48 from './resistor/E48.json';
import E96 from './resistor/E96.json';
import ceramic from './capacitor/ceramic.json';
import electrolytic from './capacitor/electrolytic.json';
import batteryVoltages from './battery/voltages.json';
import ledColors from './led/colors.json';
import crystalFrequencies from './crystal/frequencies.json';
import standardInductors from './inductor/standard.json';

export interface StandardSeries {
  id: string;
  series: string;
  type: string;
  unit: string;
  values: any[];
  displayValues?: string[];
  tolerance?: string;
  description?: string;
  [key: string]: any;
}

export interface IStandardsManager {
  registerSeries(series: StandardSeries): void;
  getSeries(id: string): StandardSeries | undefined;
  getSeriesList(): StandardSeries[];
  getSeriesByType(type: string): StandardSeries[];
  getUnit(id: string): string;
  getValues(id: string): any[];
}

/**
 * StandardsManager manages, caches, and queries standard electronic components datasets.
 * It strictly decouples static electronic characteristics from UI and simulation modules.
 */
export class StandardsManager implements IStandardsManager {
  private static instance: StandardsManager | null = null;
  private readonly seriesMap = new Map<string, StandardSeries>();
  private readonly searchCache = new Map<string, any[]>();
  private readonly closestValueCache = new Map<string, any>();

  private constructor() {
    this.initializeStandards();
  }

  /**
   * Retrieves the singleton instance of StandardsManager.
   */
  public static getInstance(): StandardsManager {
    if (!StandardsManager.instance) {
      StandardsManager.instance = new StandardsManager();
    }
    return StandardsManager.instance;
  }

  /**
   * Registers a brand-new dynamic standard series.
   * Supports future-ready additions such as package types, custom tolerances, or temp ratings.
   */
  public registerSeries(series: StandardSeries): void {
    const canonicalId = series.id.toLowerCase();
    this.seriesMap.set(canonicalId, series);
    // Invalidate caches when new series are registered
    this.searchCache.clear();
    this.closestValueCache.clear();
  }

  /**
   * Retrieves a registered electronic standards series by ID (case-insensitive).
   */
  public getSeries(id: string): StandardSeries | undefined {
    return this.seriesMap.get(id.toLowerCase());
  }

  /**
   * Returns all available registered standard series.
   */
  public getSeriesList(): StandardSeries[] {
    return Array.from(this.seriesMap.values());
  }

  /**
   * Returns registered series filtered by device type (e.g., 'resistor', 'capacitor').
   */
  public getSeriesByType(type: string): StandardSeries[] {
    const canonicalType = type.toLowerCase();
    return this.getSeriesList().filter(s => s.type.toLowerCase() === canonicalType);
  }

  /**
   * Retrieves the physical SI unit for a given series.
   */
  public getUnit(id: string): string {
    const series = this.getSeries(id);
    return series ? series.unit : '';
  }

  /**
   * Retrieves all values in a series.
   */
  public getValues(id: string): any[] {
    const series = this.getSeries(id);
    return series ? series.values : [];
  }

  /**
   * Retrieves display-formatted labels for a series, fall-backing to standard values if missing.
   */
  public getDisplayValues(id: string): string[] {
    const series = this.getSeries(id);
    if (!series) return [];
    if (series.displayValues && series.displayValues.length === series.values.length) {
      return series.displayValues;
    }
    return series.values.map(val => `${val}${series.unit}`);
  }

  /**
   * Searches and filters standard values in a series by standard text query.
   */
  public searchValue(id: string, query: string): any[] {
    const canonicalId = id.toLowerCase();
    const term = query.trim().toLowerCase();
    const cacheKey = `${canonicalId}:${term}`;

    if (this.searchCache.has(cacheKey)) {
      return this.searchCache.get(cacheKey)!;
    }

    const series = this.getSeries(id);
    if (!series) return [];

    const matches: any[] = [];
    const values = series.values;
    const displays = this.getDisplayValues(id);

    for (let i = 0; i < values.length; i++) {
      const valStr = String(values[i]).toLowerCase();
      const dispStr = displays[i] ? displays[i].toLowerCase() : '';
      if (valStr.includes(term) || dispStr.includes(term)) {
        matches.push(values[i]);
      }
    }

    this.searchCache.set(cacheKey, matches);
    return matches;
  }

  /**
   * Calculates the mathematically closest standard value to a given target number.
   * Particularly powerful for matching decades (e.g. standard resistor values) and capacitors.
   */
  public getClosestValue(id: string, targetValue: number): number | undefined {
    if (isNaN(targetValue) || targetValue <= 0) return undefined;

    const canonicalId = id.toLowerCase();
    const cacheKey = `${canonicalId}:closest:${targetValue}`;
    if (this.closestValueCache.has(cacheKey)) {
      return this.closestValueCache.get(cacheKey);
    }

    const series = this.getSeries(id);
    if (!series || series.values.length === 0) return undefined;

    // Check if the series values are purely numbers
    const numericValues = series.values.filter(v => typeof v === 'number');
    if (numericValues.length === 0) return undefined;

    let closest = numericValues[0];
    let minDiff = Math.abs(numericValues[0] - targetValue);

    // If it's a decadic series (e.g. resistor E-series), we must scale both to same decade to find closest mantissa
    const isDecadic = series.type === 'resistor' || series.type === 'inductor' || series.type === 'capacitor';

    if (isDecadic) {
      // Find decade factor (power of 10)
      const targetDecade = Math.floor(Math.log10(targetValue));
      const targetMantissa = targetValue / Math.pow(10, targetDecade);

      let closestMantissa = numericValues[0];
      let minMantissaDiff = Infinity;

      // Find closest mantissa in the standard series (values are usually between 1.0 and 10.0 or normalized)
      for (const val of numericValues) {
        // Normalize val to have a mantissa (since some series might have values pre-scaled like 1e-6)
        const valDecade = Math.floor(Math.log10(val));
        const valMantissa = val / Math.pow(10, valDecade);

        const diff1 = Math.abs(valMantissa - targetMantissa);
        if (diff1 < minMantissaDiff) {
          minMantissaDiff = diff1;
          closestMantissa = valMantissa;
        }

        // Also check if nearest is on boundary (e.g. 10.0 vs 1.0 across decade shift)
        const diff2 = Math.abs((valMantissa * 10) - targetMantissa);
        if (diff2 < minMantissaDiff) {
          minMantissaDiff = diff2;
          closestMantissa = valMantissa * 10;
        }

        const diff3 = Math.abs((valMantissa / 10) - targetMantissa);
        if (diff3 < minMantissaDiff) {
          minMantissaDiff = diff3;
          closestMantissa = valMantissa / 10;
        }
      }

      // Reconstruct closest actual value in the correct target decade
      const finalValue = closestMantissa * Math.pow(10, targetDecade);
      this.closestValueCache.set(cacheKey, finalValue);
      return finalValue;
    } else {
      // Direct numeric distance lookup
      for (const val of numericValues) {
        const diff = Math.abs(val - targetValue);
        if (diff < minDiff) {
          minDiff = diff;
          closest = val;
        }
      }
      this.closestValueCache.set(cacheKey, closest);
      return closest;
    }
  }

  /**
   * Returns expanded decadic values or raw standard lists formatted as selection choices.
   * Caches results to prevent redundant string formats during heavy inspector updates.
   */
  public getExpandedDecadicValues(id: string): { value: string | number, label: string }[] {
    const canonicalId = id.toLowerCase();
    const cacheKey = `${canonicalId}:expanded`;
    if (this.searchCache.has(cacheKey)) {
      return this.searchCache.get(cacheKey)!;
    }

    const series = this.getSeries(id);
    if (!series) return [];

    let result: { value: string | number, label: string }[] = [];

    // Decadic resistance series expansion (E6, E12, E24, etc.)
    if (series.type === 'resistor') {
      const multipliers = [
        { mult: 1, suffix: 'Ω' },
        { mult: 10, suffix: 'Ω' },
        { mult: 100, suffix: 'Ω' },
        { mult: 1000, suffix: 'kΩ' },
        { mult: 10000, suffix: 'kΩ' },
        { mult: 100000, suffix: 'kΩ' },
        { mult: 1000000, suffix: 'MΩ' }
      ];

      for (const m of multipliers) {
        for (const base of series.values) {
          const baseValue = Number(base);
          const rawValue = Number((baseValue * m.mult).toPrecision(12));
          
          // Formats standard strings like "10k" or "4.7M"
          let valStr = '';
          if (m.mult === 1000) {
            valStr = `${baseValue}k`;
          } else if (m.mult === 10000) {
            valStr = `${Number((baseValue * 10).toPrecision(12))}k`;
          } else if (m.mult === 100000) {
            valStr = `${Number((baseValue * 100).toPrecision(12))}k`;
          } else if (m.mult === 1000000) {
            valStr = `${baseValue}M`;
          } else if (m.mult === 1) {
            valStr = `${baseValue}`;
          } else {
            valStr = `${rawValue}`;
          }

          result.push({
            value: valStr,
            label: `${valStr} ${m.suffix === 'Ω' ? 'Ω' : ''}`
          });
        }
      }
    } else {
      // Standard static lists like LEDs, Battery cell voltages, Crystals, or pre-scaled capacitors
      const displays = this.getDisplayValues(id);
      result = series.values.map((v, idx) => ({
        value: v,
        label: displays[idx] || String(v)
      }));
    }

    this.searchCache.set(cacheKey, result);
    return result;
  }

  /**
   * Initializes standard electronic values compiled in JSON.
   */
  private initializeStandards(): void {
    // Resistors
    this.registerSeries({ id: 'E6', ...E6 });
    this.registerSeries({ id: 'E12', ...E12 });
    this.registerSeries({ id: 'E24', ...E24 });
    this.registerSeries({ id: 'E48', ...E48 });
    this.registerSeries({ id: 'E96', ...E96 });

    // Capacitors
    this.registerSeries({ id: 'ceramic', ...ceramic });
    this.registerSeries({ id: 'electrolytic', ...electrolytic });

    // Batteries
    this.registerSeries({ id: 'batteryVoltages', ...batteryVoltages });

    // LEDs
    this.registerSeries({ id: 'ledColors', ...ledColors });

    // Crystals
    this.registerSeries({ id: 'crystalFrequencies', ...crystalFrequencies });

    // Inductors
    this.registerSeries({ id: 'standardInductors', ...standardInductors });
  }
}

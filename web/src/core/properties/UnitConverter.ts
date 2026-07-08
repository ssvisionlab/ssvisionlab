export class UnitConverter {
  public static toNumber(value: string | number): number {
    if (typeof value === 'number') {
      return value;
    }

    const normalized = value.trim().toLowerCase();
    if (normalized.endsWith('k')) {
      return Number.parseFloat(normalized.slice(0, -1)) * 1000;
    }
    if (normalized.endsWith('m')) {
      return Number.parseFloat(normalized.slice(0, -1)) * 1_000_000;
    }
    return Number.parseFloat(normalized);
  }
}

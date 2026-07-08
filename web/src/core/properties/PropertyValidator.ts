export class PropertyValidator {
  public static isBoolean(value: unknown): boolean {
    return typeof value === 'boolean';
  }

  public static isNumber(value: unknown): boolean {
    return typeof value === 'number' && Number.isFinite(value);
  }

  public static isString(value: unknown): boolean {
    return typeof value === 'string';
  }

  public static isObject(value: unknown): boolean {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  public static isArray(value: unknown): boolean {
    return Array.isArray(value);
  }
}

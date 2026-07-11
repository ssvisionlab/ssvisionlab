import type { ComponentProperties } from '../../electronics/component/ComponentProperties';

export interface PropertyChange<T = any> {
  key: string;
  value: T;
  previousValue: T;
  source: string;
  timestamp: number;
}

export interface PropertySchemaEntry {
  key: string;
  type: 'boolean' | 'number' | 'string' | 'object' | 'array' | 'unknown';
  defaultValue?: any;
  validate?: (value: any) => boolean;
}

export class PropertyManager {
  public readonly componentId: string;
  public readonly definitionId: string;
  private readonly values: Map<string, any> = new Map();
  private readonly history: PropertyChange[] = [];
  private readonly schema: Map<string, PropertySchemaEntry> = new Map();
  private readonly listeners: Array<(change: PropertyChange) => void> = [];

  constructor(componentId: string, definitionId: string) {
    this.componentId = componentId;
    this.definitionId = definitionId;
  }

  public registerSchema(entries: PropertySchemaEntry[]): void {
    entries.forEach(entry => this.schema.set(entry.key, entry));
  }

  public onChange(listener: (change: PropertyChange) => void): () => void {
    this.listeners.push(listener);
    return () => {
      const index = this.listeners.indexOf(listener);
      if (index >= 0) {
        this.listeners.splice(index, 1);
      }
    };
  }

  public set(key: string, value: any, source = 'runtime'): void {
    const previousValue = this.values.get(key);
    if (this.isValueEqual(previousValue, value)) {
      return;
    }

    const entry = this.schema.get(key);
    if (entry?.validate && !entry.validate(value)) {
      return;
    }

    this.values.set(key, value);
    const change: PropertyChange = {
      key,
      value,
      previousValue,
      source,
      timestamp: Date.now()
    };
    this.history.push(change);
    this.listeners.forEach(listener => listener(change));
  }

  public get(key: string): any {
    return this.values.get(key);
  }

  public has(key: string): boolean {
    return this.values.has(key);
  }

  public delete(key: string): void {
    if (!this.values.has(key)) {
      return;
    }

    const previousValue = this.values.get(key);
    this.values.delete(key);
    const change: PropertyChange = {
      key,
      value: undefined,
      previousValue,
      source: 'delete',
      timestamp: Date.now()
    };
    this.history.push(change);
    this.listeners.forEach(listener => listener(change));
  }

  public snapshot(): ComponentProperties {
    return Object.fromEntries(this.values.entries());
  }

  public getHistory(): PropertyChange[] {
    return [...this.history];
  }

  public hydrate(values: ComponentProperties): void {
    Object.entries(values).forEach(([key, value]) => this.set(key, value, 'hydrate'));
  }

  public clear(): void {
    this.values.clear();
    this.history.length = 0;
  }

  private isValueEqual(a: any, b: any): boolean {
    if (a === b) return true;
    if (Array.isArray(a) && Array.isArray(b)) {
      return a.length === b.length && a.every((item, index) => this.isValueEqual(item, b[index]));
    }
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      const aKeys = Object.keys(a);
      const bKeys = Object.keys(b);
      if (aKeys.length !== bKeys.length) return false;
      return aKeys.every(key => this.isValueEqual(a[key], b[key]));
    }
    return false;
  }
}

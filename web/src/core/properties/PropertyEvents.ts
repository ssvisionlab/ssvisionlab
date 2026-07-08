export type PropertyEventName = 'propertyChanged' | 'propertyBatchChanged';

export interface PropertyEventPayload {
  componentId: string;
  key: string;
  value: any;
  previousValue: any;
  source: string;
}

export class PropertyEvents {
  private readonly listeners = new Map<PropertyEventName, Array<(payload: any) => void>>();

  public on(event: PropertyEventName, listener: (payload: any) => void): void {
    const bucket = this.listeners.get(event) ?? [];
    bucket.push(listener);
    this.listeners.set(event, bucket);
  }

  public emit(event: PropertyEventName, payload: any): void {
    for (const listener of this.listeners.get(event) ?? []) {
      listener(payload);
    }
  }
}

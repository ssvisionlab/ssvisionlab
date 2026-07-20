import { KernelEvents, KernelEventName } from './KernelEvents';
import { webSocketService } from '../api/WebSocketService';
import { eventBus } from '../events/EventBus';

export class EngineeringSocket {
  private url: string = 'wss://ssvisionlab.onrender.com/ws';
  private events: KernelEvents;
  private connected: boolean = false;
  
  // EventBus unsubscribers
  private unsubscribers: Array<() => void> = [];

  constructor(events: KernelEvents, url?: string) {
    this.events = events;
    if (url) {
      this.url = url;
    } else {
      let defaultUrl = 'wss://ssvisionlab.onrender.com/ws';
      if (import.meta.env.VITE_WS_URL) {
        defaultUrl = import.meta.env.VITE_WS_URL;
      } else if (typeof window !== 'undefined' && window.location) {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        defaultUrl = `${protocol}//${window.location.host}/ws`;
      }
      this.url = defaultUrl;
    }
  }

  public setUrl(url: string): void {
    this.url = url;
  }

  public getUrl(): string {
    return this.url;
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public connect(): Promise<void> {
    return new Promise((resolve) => {
      // Connect event handlers to bridge EventBus -> KernelEvents
      this.unsubscribers.forEach(unsub => unsub());
      this.unsubscribers = [];

      this.unsubscribers.push(eventBus.on('ws:connected', () => {
        this.connected = true;
        this.events.emit('statusChange', { connected: true });
        resolve();
      }));

      this.unsubscribers.push(eventBus.on('ws:disconnected', () => {
        this.connected = false;
        this.events.emit('statusChange', { connected: false });
        resolve(); // resolve on failure/close so we don't block
      }));

      this.unsubscribers.push(eventBus.on('ws:message', (data: any) => {
        // Engineering Kernel WS contract: { version: string, type: string, payload: any }
        // Fallback to legacy { event, data } shape for older server builds
        const eventName = (data?.type ?? data?.event) as KernelEventName | undefined;
        const eventPayload = data?.payload ?? data?.data;
        if (eventName) {
          this.events.emit(eventName, eventPayload);
        }
      }));

      this.unsubscribers.push(eventBus.on('ws:error', () => {
        resolve(); // resolve on error so we don't block
      }));

      if (webSocketService.isConnected()) {
        this.connected = true;
        resolve();
      } else {
        // We do not override webSocketService URL here, but we assume it's configured
        // or we can initialize it here:
        webSocketService.connect();
      }
    });
  }

  public disconnect(): void {
    this.unsubscribers.forEach(unsub => unsub());
    this.unsubscribers = [];
    webSocketService.disconnect();
    this.connected = false;
    this.events.emit('statusChange', { connected: false });
  }

  public send(event: string, data: any): void {
    if (!this.connected || !webSocketService.isConnected()) {
      console.warn('Cannot send message: WebSocket not connected.');
      return;
    }
    webSocketService.send({ event, data });
  }
}

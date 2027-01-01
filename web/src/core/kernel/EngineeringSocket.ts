import { KernelEvents, KernelEventName } from './KernelEvents';
import { webSocketService } from '../api/WebSocketService';
import { eventBus } from '../events/EventBus';
import {
  readEnvWsUrl,
  readSafeStoredWsUrl,
  resolveBackendWebSocketUrl,
} from '../api/wsConfig';
import { sessionIdMap } from '../cloud/sessionIdMap';

export class EngineeringSocket {
  private url: string = '';
  private explicitUrl?: string;
  private projectId: string | null = null;
  private events: KernelEvents;
  private connected: boolean = false;

  // EventBus unsubscribers
  private unsubscribers: Array<() => void> = [];

  constructor(events: KernelEvents, url?: string) {
    this.events = events;
    this.explicitUrl = url?.trim() || undefined;
    this.url = resolveBackendWebSocketUrl({
      explicitUrl: this.explicitUrl,
      envUrl: readEnvWsUrl(),
      storedUrl: readSafeStoredWsUrl(),
      projectId: this.projectId,
    });
  }

  public setUrl(url: string): void {
    this.explicitUrl = url?.trim() || undefined;
    this.url = resolveBackendWebSocketUrl({
      explicitUrl: this.explicitUrl,
      envUrl: readEnvWsUrl(),
      storedUrl: readSafeStoredWsUrl(),
      projectId: this.projectId,
    });
    if (this.url) {
      webSocketService.setUrl(this.url);
    }
  }

  public setProjectId(backendProjectId: string | null): void {
    const changed = this.updateProjectId(backendProjectId);
    if (changed && this.projectId) {
      void this.connect(true);
    }
  }

  private updateProjectId(backendProjectId: string | null): boolean {
    if (backendProjectId) {
      sessionIdMap.assertNotDriveProjectId(backendProjectId, 'WebSocket ?projectId=');
    }
    const nextProjectId = backendProjectId?.trim() || null;
    if (nextProjectId === this.projectId) return false;
    webSocketService.disconnect();
    this.connected = false;
    this.events.emit('statusChange', { connected: false });
    this.projectId = nextProjectId;
    this.url = resolveBackendWebSocketUrl({
      explicitUrl: this.explicitUrl,
      envUrl: readEnvWsUrl(),
      storedUrl: readSafeStoredWsUrl(),
      projectId: this.projectId,
    });
    if (this.url) {
      webSocketService.setUrl(this.url);
    }
    return true;
  }

  public getProjectId(): string | null {
    return this.projectId;
  }

  public getUrl(): string {
    return this.url;
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public connect(_force: boolean = false, projectId?: string | null): Promise<void> {
    if (projectId !== undefined) {
      this.updateProjectId(projectId);
    }
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      if (!this.projectId) {
        this.connected = false;
        this.events.emit('statusChange', { connected: false });
        done();
        return;
      }

      if (this.projectId) {
        sessionIdMap.assertNotDriveProjectId(this.projectId, 'WebSocket connect');
      }

      const resolvedUrl = resolveBackendWebSocketUrl({
        explicitUrl: this.explicitUrl,
        envUrl: readEnvWsUrl(),
        storedUrl: readSafeStoredWsUrl(),
        projectId: this.projectId,
      });

      if (!resolvedUrl) {
        this.connected = false;
        this.events.emit('statusChange', { connected: false });
        done();
        return;
      }

      this.url = resolvedUrl;

      // Connect event handlers to bridge EventBus -> KernelEvents
      this.unsubscribers.forEach(unsub => unsub());
      this.unsubscribers = [];

      this.unsubscribers.push(eventBus.on('ws:connected', () => {
        this.connected = true;
        this.events.emit('statusChange', { connected: true });
        done();
      }));

      this.unsubscribers.push(eventBus.on('ws:disconnected', () => {
        this.connected = false;
        this.events.emit('statusChange', { connected: false });
        done(); // resolve on failure/close so we don't block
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
        this.connected = false;
        this.events.emit('statusChange', { connected: false });
        done(); // resolve on error so we don't block
      }));

      if (webSocketService.isConnected()) {
        this.connected = true;
        done();
      } else {
        webSocketService.setUrl(this.url);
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

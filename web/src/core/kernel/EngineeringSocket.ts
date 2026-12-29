import { KernelEvents, KernelEventName } from './KernelEvents';
import { webSocketService } from '../api/WebSocketService';
import { eventBus } from '../events/EventBus';
import {
  readEnvWsUrl,
  readSafeStoredWsUrl,
  resolveBackendWebSocketUrl,
  shouldAutoConnectWebSocket,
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
    if (backendProjectId) {
      sessionIdMap.assertNotDriveProjectId(backendProjectId, 'WebSocket ?projectId=');
    }
    this.projectId = backendProjectId?.trim() || null;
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

  public getProjectId(): string | null {
    return this.projectId;
  }

  public getUrl(): string {
    return this.url;
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public connect(force: boolean = false, projectId?: string | null): Promise<void> {
    if (projectId !== undefined) {
      this.setProjectId(projectId);
    }
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      const envUrl = readEnvWsUrl();
      const storedUrl = readSafeStoredWsUrl();

      // Skip unsolicited connection attempts when neither forced nor explicitly configured/scoped to a project.
      if (!force && !this.projectId && !shouldAutoConnectWebSocket({ explicitUrl: this.explicitUrl, envUrl, storedUrl })) {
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
        envUrl,
        storedUrl,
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

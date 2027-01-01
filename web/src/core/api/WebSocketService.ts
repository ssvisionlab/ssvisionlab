import { eventBus } from '../events/EventBus';
import { isDevProxyHost } from './apiConfig';
import { getFirebaseIdToken } from '../services/firebase';
import {
  DEFAULT_WS_URL,
  authenticatedWebSocketProtocols,
  getReconnectDelayMs,
  readEnvWsUrl,
  readSafeStoredWsUrl,
  resolveWebSocketUrl,
} from './wsConfig';

export interface WebSocketServiceOptions {
  url?: string;
  reconnectInterval?: number;
  maxReconnectAttempts?: number;
  maxReconnectDelay?: number;
}

/**
 * Centralized WebSocket Service.
 * Manages the connection lifecycle and dispatches incoming messages to the EventBus.
 */
class WebSocketService {
  private ws: WebSocket | null = null;
  private url: string;
  private reconnectInterval: number;
  private maxReconnectAttempts: number;
  private maxReconnectDelay: number;
  private reconnectAttempts: number = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private intentionallyClosed: boolean = false;
  private hasConnectedOnce: boolean = false;
  private hasLoggedOfflineWarning: boolean = false;
  private isConnecting: boolean = false;
  private connectionAttempt: number = 0;

  constructor(options: WebSocketServiceOptions = {}) {
    const loc = typeof window !== 'undefined' ? window.location : null;
    const resolved = resolveWebSocketUrl({
      explicitUrl: options.url,
      envUrl: readEnvWsUrl(),
      storedUrl: readSafeStoredWsUrl(),
      location: loc,
    });
    this.url = this.rewriteForDevProxy(resolved, loc);
    this.reconnectInterval = options.reconnectInterval || 3000;
    this.maxReconnectAttempts = options.maxReconnectAttempts || 10;
    this.maxReconnectDelay = options.maxReconnectDelay || 30000;
  }

  private rewriteForDevProxy(rawUrl: string, loc: Location | null): string {
    if (!rawUrl || !loc || !isDevProxyHost(loc.hostname)) {
      return rawUrl;
    }
    try {
      const parsed = new URL(rawUrl);
      const defaultParsed = new URL(DEFAULT_WS_URL);
      if (parsed.hostname === defaultParsed.hostname && parsed.pathname === defaultParsed.pathname) {
        const wsProtocol = loc.protocol === 'https:' ? 'wss:' : 'ws:';
        return `${wsProtocol}//${loc.host}${parsed.pathname}${parsed.search}`;
      }
    } catch {
      // Leave unparseable URLs untouched
    }
    return rawUrl;
  }

  public setUrl(url: string): void {
    const loc = typeof window !== 'undefined' ? window.location : null;
    const resolved = this.rewriteForDevProxy(
      resolveWebSocketUrl({
        explicitUrl: url,
        location: loc,
      }),
      loc
    );
    if (resolved !== this.url) {
      this.url = resolved;
      this.connectionAttempt++;
      this.isConnecting = false;
      this.hasLoggedOfflineWarning = false;
      this.hasConnectedOnce = false;
      this.reconnectAttempts = 0;
    }
  }

  public getUrl(): string {
    return this.url;
  }

  public connect(): void {
    if (typeof WebSocket === 'undefined' || !this.url) {
      return;
    }

    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    if (this.isConnecting) return;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.intentionallyClosed = false;
    this.isConnecting = true;
    const attempt = ++this.connectionAttempt;
    void this.connectWithFirebaseToken(attempt);
  }

  private async connectWithFirebaseToken(attempt: number): Promise<void> {
    let socket: WebSocket;
    try {
      const idToken = await getFirebaseIdToken();
      if (attempt !== this.connectionAttempt || this.intentionallyClosed) return;
      socket = new WebSocket(this.url, authenticatedWebSocketProtocols(idToken));
    } catch (err) {
      if (attempt !== this.connectionAttempt || this.intentionallyClosed) return;
      this.isConnecting = false;
      if (!this.hasLoggedOfflineWarning) {
        this.hasLoggedOfflineWarning = true;
        console.warn(`[WebSocketService] Unable to open ${this.url}; continuing in offline mode.`, err);
      }
      eventBus.emit('ws:error', err);
      return;
    }

    this.isConnecting = false;
    this.ws = socket;

    socket.onopen = () => {
      if (this.ws !== socket || this.intentionallyClosed) {
        socket.close(1000, 'Client disconnected');
        return;
      }
      console.log(`[WebSocketService] Connected to ${this.url}`);
      this.reconnectAttempts = 0;
      this.hasConnectedOnce = true;
      this.hasLoggedOfflineWarning = false;
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      eventBus.emit('ws:connected');
    };

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        eventBus.emit('ws:message', data);

        // Dispatch specific event type if available (e.g. data.type)
        if (data && data.type) {
          eventBus.emit(`ws:message:${data.type}`, data);
        }
      } catch {
        console.warn('[WebSocketService] Failed to parse message', event.data);
      }
    };

    socket.onclose = (event) => {
      if (this.ws === socket) {
        this.ws = null;
      }
      eventBus.emit('ws:disconnected', event);

      if (!this.intentionallyClosed && this.hasConnectedOnce) {
        this.scheduleReconnect();
      }
    };

    socket.onerror = (error) => {
      if (this.ws !== socket || this.intentionallyClosed) {
        return;
      }
      if (!this.hasLoggedOfflineWarning) {
        this.hasLoggedOfflineWarning = true;
        console.warn(`[WebSocketService] Backend WebSocket unavailable (${this.url}); falling back to REST/local mode.`);
      }
      eventBus.emit('ws:error', error);
    };
  }

  public disconnect(): void {
    this.intentionallyClosed = true;
    this.connectionAttempt++;
    this.isConnecting = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const socket = this.ws;
    this.ws = null;
    if (socket) {
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      if (socket.readyState === WebSocket.OPEN) {
        socket.close(1000, 'Client disconnected');
      } else if (socket.readyState === WebSocket.CONNECTING) {
        // Closing a CONNECTING WebSocket triggers a browser error warning; wait for open first.
        socket.onopen = () => {
          socket.close(1000, 'Client disconnected');
        };
      }
    }
  }

  public send(payload: any): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    } else {
      console.warn('[WebSocketService] Cannot send message, WebSocket is not open', payload);
    }
  }

  public isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  private scheduleReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.warn('[WebSocketService] Maximum reconnect attempts reached; staying in offline mode.');
      eventBus.emit('ws:max_reconnect_attempts_reached');
      return;
    }

    this.reconnectAttempts++;
    const delayMs = getReconnectDelayMs(
      this.reconnectAttempts,
      this.reconnectInterval,
      this.maxReconnectDelay
    );
    console.warn(`[WebSocketService] Attempting to reconnect (${this.reconnectAttempts}/${this.maxReconnectAttempts}) in ${delayMs}ms...`);

    this.reconnectTimer = setTimeout(() => {
      this.connect();
    }, delayMs);
  }
}

export const webSocketService = new WebSocketService();

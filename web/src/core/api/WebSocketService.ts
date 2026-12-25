import { eventBus } from '../events/EventBus';
import { getFirebaseIdToken } from '../services/firebase';

export interface WebSocketServiceOptions {
  url?: string;
  reconnectInterval?: number;
  maxReconnectAttempts?: number;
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
  private reconnectAttempts: number = 0;
  private reconnectTimer: any = null;
  private intentionallyClosed: boolean = false;
  private connecting: boolean = false;
  private connectionGeneration: number = 0;

  constructor(options: WebSocketServiceOptions = {}) {
    // Default to the Render backend, but allow override via environment variables
    const defaultUrl = import.meta.env.VITE_WS_URL || 'wss://ssvisionlab.onrender.com/ws';
    this.url = options.url || defaultUrl;
    this.reconnectInterval = options.reconnectInterval || 3000;
    this.maxReconnectAttempts = options.maxReconnectAttempts || 10;
  }

  public connect(): void {
    if (this.connecting || (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING))) {
      return;
    }

    this.intentionallyClosed = false;
    this.connecting = true;
    const generation = ++this.connectionGeneration;
    const targetUrl = this.url;
    void getFirebaseIdToken().then(token => {
      if (generation !== this.connectionGeneration || this.intentionallyClosed || targetUrl !== this.url) {
        return;
      }
      this.ws = new WebSocket(targetUrl, ['ek-auth', token]);
      this.connecting = false;
      this.attachHandlers();
    }).catch(error => {
      if (generation !== this.connectionGeneration) return;
      this.connecting = false;
      eventBus.emit('ws:error', error);
    });
  }

  private attachHandlers(): void {
    if (!this.ws) return;
    this.ws.onopen = () => {
      if (process.env.NODE_ENV !== 'production') {
        console.log(`[WebSocketService] Connected to ${this.url}`);
      }
      this.reconnectAttempts = 0;
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      eventBus.emit('ws:connected');
    };

    this.ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        eventBus.emit('ws:message', data);
        
        // Dispatch specific event type if available (e.g. data.type)
        if (data && data.type) {
          eventBus.emit(`ws:message:${data.type}`, data);
        }
      } catch (e) {
        console.warn('[WebSocketService] Failed to parse message', event.data);
      }
    };

    this.ws.onclose = (event) => {
      if (process.env.NODE_ENV !== 'production') {
        console.log(`[WebSocketService] Disconnected. Code: ${event.code}`);
      }
      eventBus.emit('ws:disconnected', event);
      this.ws = null;

      if (!this.intentionallyClosed) {
        this.scheduleReconnect();
      }
    };

    this.ws.onerror = (error) => {
      console.warn('[WebSocketService] Connection status update (WS optional fallback active):', error);
      eventBus.emit('ws:error', error);
    };
  }

  public setUrl(url: string): void {
    if (this.url === url) return;
    this.disconnect();
    this.url = url;
    this.connect();
  }

  public getUrl(): string {
    return this.url;
  }

  public disconnect(): void {
    this.intentionallyClosed = true;
    this.connectionGeneration++;
    this.connecting = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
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
      console.warn('[WebSocketService] Maximum reconnect attempts reached. Continuing with REST fallback.');
      eventBus.emit('ws:max_reconnect_attempts_reached');
      return;
    }

    this.reconnectAttempts++;
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[WebSocketService] Attempting to reconnect (${this.reconnectAttempts}/${this.maxReconnectAttempts}) in ${this.reconnectInterval}ms...`);
    }
    
    this.reconnectTimer = setTimeout(() => {
      this.connect();
    }, this.reconnectInterval);
  }
}

export const webSocketService = new WebSocketService();

import { eventBus } from '../events/EventBus';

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

  constructor(options: WebSocketServiceOptions = {}) {
    if (options.url) {
      this.url = options.url;
    } else {
      if (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
        this.url = 'ws://localhost:8080/ws';
      } else {
        this.url = 'wss://ssvisionlab.onrender.com/ws';
      }
    }
    this.reconnectInterval = options.reconnectInterval || 3000;
    this.maxReconnectAttempts = options.maxReconnectAttempts || 10;
  }

  public connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.intentionallyClosed = false;
    this.ws = new WebSocket(this.url);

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

  public disconnect(): void {
    this.intentionallyClosed = true;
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

import { KernelEvents, KernelEventName } from './KernelEvents';

export class EngineeringSocket {
  private socket: WebSocket | null = null;
  private url: string = 'wss://ssvisionlab.onrender.com/ws';
  private events: KernelEvents;
  private connected: boolean = false;
  private reconnectInterval: any = null;
  private reconnectAttempts: number = 0;
  private maxReconnectAttempts: number = 5;

  constructor(events: KernelEvents, url?: string) {
    this.events = events;
    if (url) {
      this.url = url;
    } else {
      if (typeof window !== 'undefined') {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        this.url = `${protocol}//${window.location.host}/ws`;
      } else {
        this.url = 'wss://ssvisionlab.onrender.com/ws';
      }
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
      if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
        resolve();
        return;
      }

      let finished = false;

      try {
        console.log(`Connecting to Engineering Kernel WebSocket at ${this.url}...`);
        this.socket = new WebSocket(this.url);

        this.socket.onopen = () => {
          console.log('Engineering Kernel WebSocket Connected.');
          this.connected = true;
          this.reconnectAttempts = 0;
          if (this.reconnectInterval) {
            clearInterval(this.reconnectInterval);
            this.reconnectInterval = null;
          }
          this.events.emit('statusChange', { connected: true });
          if (!finished) {
            finished = true;
            resolve();
          }
        };

        this.socket.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data);
            if (message.event) {
              this.events.emit(message.event as KernelEventName, message.data);
            }
          } catch (err) {
            console.warn('Failed to parse WebSocket message:', event.data, err);
          }
        };

        this.socket.onerror = (err) => {
          console.warn('Engineering Kernel WebSocket error (falling back to REST):', err);
          if (!finished) {
            finished = true;
            resolve(); // Resolve instead of reject so we don't block the rest of the application
          }
        };

        this.socket.onclose = () => {
          console.log('Engineering Kernel WebSocket closed.');
          this.connected = false;
          this.events.emit('statusChange', { connected: false });
          if (!finished) {
            finished = true;
            resolve(); // Resolve on close to let application start up cleanly without unhandled rejection
          }
          this.triggerReconnect();
        };
      } catch (err) {
        console.warn('Failed to create WebSocket (using REST fallback):', err);
        if (!finished) {
          finished = true;
          resolve(); // Resolve to allow REST API to operate
        }
      }
    });
  }

  public disconnect(): void {
    if (this.reconnectInterval) {
      clearInterval(this.reconnectInterval);
      this.reconnectInterval = null;
    }
    if (this.socket) {
      this.socket.onclose = null;
      this.socket.onerror = null;
      this.socket.onopen = null;
      this.socket.onmessage = null;
      this.socket.close();
      this.socket = null;
    }
    this.connected = false;
    this.events.emit('statusChange', { connected: false });
  }

  public send(event: string, data: any): void {
    if (!this.connected || !this.socket || this.socket.readyState !== WebSocket.OPEN) {
      console.warn('Cannot send message: WebSocket not connected.');
      return;
    }
    this.socket.send(JSON.stringify({ event, data }));
  }

  private triggerReconnect(): void {
    if (this.reconnectInterval) return;

    this.reconnectInterval = setInterval(() => {
      if (this.connected) {
        clearInterval(this.reconnectInterval);
        this.reconnectInterval = null;
        return;
      }

      if (this.reconnectAttempts >= this.maxReconnectAttempts) {
        console.warn('Max WebSocket reconnect attempts reached. Keeping offline state.');
        clearInterval(this.reconnectInterval);
        this.reconnectInterval = null;
        return;
      }

      this.reconnectAttempts++;
      console.log(`Reconnecting to WebSocket (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})...`);
      this.connect().catch(() => {
        // Suppress unhandled promise rejection warnings during reconnections
      });
    }, 5000);
  }
}

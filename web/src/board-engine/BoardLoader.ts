import { BoardDefinition, BoardMetadata, PinMapping, Peripheral, ComponentInteraction } from './types';
import { BoardRegistry } from './BoardRegistry';

export class BoardLoader {
  private static cache: Record<string, BoardDefinition> = {};

  /**
   * Loads a board definition synchronously from the static BoardRegistry (backwards compatibility).
   */
  public static loadBoard(boardId: string): BoardDefinition {
    const board = BoardRegistry.getBoard(boardId);
    if (board) {
      return board;
    }
    
    const all = BoardRegistry.getAllBoards();
    if (all.length > 0) {
      console.warn(`Board with ID "${boardId}" not found in BoardRegistry. Falling back to static registry.`);
      return all[0];
    }

    throw new Error('No boards registered in BoardRegistry.');
  }

  /**
   * Asynchronously loads a complete board package from the dynamic boards directory.
   */
  public static async loadBoardAsync(boardId: string): Promise<BoardDefinition> {
    if (this.cache[boardId]) {
      return this.cache[boardId];
    }

    try {
      // 1. Load manifest
      const manifest = await this.fetchJson(`/boards/${boardId}/manifest.json`);

      // 2. Load metadata
      const metadata: BoardMetadata = await this.fetchJson(`/boards/${boardId}/metadata.json`);

      // 3. Load pinmap
      const pinmap: PinMapping[] = await this.fetchJson(`/boards/${boardId}/pinmap.json`);

      // 4. Load peripherals
      const peripherals: Peripheral[] = await this.fetchJson(`/boards/${boardId}/peripherals.json`);

      // 5. Load master board SVG content
      const boardSvgText = await this.fetchText(manifest.boardSvg || `/boards/${boardId}/board.svg`);

      // 6. Load individual SVG layers
      const layers: Record<string, string> = {};
      const layerKeys = Object.keys(manifest.layers || {});
      
      await Promise.all(
        layerKeys.map(async (key) => {
          try {
            const layerUrl = manifest.layers[key];
            const svgText = await this.fetchText(layerUrl);
            // Extract everything inside <svg>...</svg>
            const match = svgText.match(/<svg[^>]*>([\s\S]*?)<\/svg>/i);
            layers[key] = match ? match[1] : svgText;
          } catch (err) {
            console.warn(`Failed to load layer "${key}" for board "${boardId}"`, err);
          }
        })
      );

      // Build interactions mapping
      const interaction: Record<string, ComponentInteraction> = {};
      peripherals.forEach((p) => {
        if (p.type === 'Switch') {
          const sw = p as any;
          interaction[p.id] = {
            behavior: 'toggle',
            cursor: 'pointer',
            hoverGlow: '#06b6d4',
            activePolarity: sw.activePolarity || 'high',
            keyboardShortcut: sw.keyboardShortcut
          };
        } else if (p.type === 'PushButton') {
          const btn = p as any;
          interaction[p.id] = {
            behavior: 'momentary',
            cursor: 'pointer',
            hoverGlow: '#38bdf8',
            activePolarity: btn.activePolarity || 'high',
            keyboardShortcut: btn.keyboardKey
          };
        } else {
          interaction[p.id] = {
            behavior: 'indicator',
            cursor: 'default'
          };
        }
      });

      const boardDef: BoardDefinition = {
        metadata,
        boardSvg: boardSvgText,
        width: manifest.width || 220,
        height: manifest.height || 180,
        peripherals,
        pinmap,
        interaction,
        layers,
        assets: {
          boardFront: manifest.boardSvg || `/boards/${boardId}/board.svg`,
          overlays: {
            switches: manifest.layers?.switches || '',
            leds: manifest.layers?.leds || '',
            buttons: manifest.layers?.buttons || '',
            sevensegment: manifest.layers?.displays || '',
            connectors: manifest.layers?.connectors || '',
            labels: manifest.layers?.silkscreen || ''
          }
        }
      };

      this.cache[boardId] = boardDef;
      return boardDef;
    } catch (error) {
      console.warn(`Dynamic BoardLoader note for "${boardId}". Falling back to static registry.`, error);
      // Failover to synchronous static loader
      return this.loadBoard(boardId);
    }
  }

  private static async fetchJson(url: string): Promise<any> {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`HTTP status ${res.status}`);
    }
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('text/html')) {
      throw new Error(`Expected JSON but received HTML document.`);
    }
    const text = await res.text();
    if (text.trim().startsWith('<!DOCTYPE') || text.trim().startsWith('<html')) {
      throw new Error(`Received HTML document instead of JSON.`);
    }
    return JSON.parse(text);
  }

  private static async fetchText(url: string): Promise<string> {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`HTTP status ${res.status}`);
    }
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('text/html')) {
      throw new Error(`Expected text/SVG but received HTML document.`);
    }
    const text = await res.text();
    if (text.trim().startsWith('<!DOCTYPE') || text.trim().startsWith('<html')) {
      throw new Error(`Received HTML document instead of text/SVG.`);
    }
    return text;
  }
}

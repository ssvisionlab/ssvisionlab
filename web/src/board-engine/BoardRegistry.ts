import { BoardDefinition } from './types';
import { Basys3Definition } from '../boards/basys3/BoardDefinition';
import { Ice40Up5kDefinition } from '../boards/ice40_up5k/BoardDefinition';

export class BoardRegistry {
  private static boards: Map<string, BoardDefinition> = new Map();

  static {
    // Auto-register standard profiles by default
    this.register(Basys3Definition);
    this.register(Ice40Up5kDefinition);
  }

  public static register(board: BoardDefinition): void {
    this.boards.set(board.metadata.id, board);
  }

  public static getBoard(id: string): BoardDefinition | undefined {
    return this.boards.get(id);
  }

  public static getAllBoards(): BoardDefinition[] {
    return Array.from(this.boards.values());
  }

  public static unregister(id: string): boolean {
    return this.boards.delete(id);
  }
}

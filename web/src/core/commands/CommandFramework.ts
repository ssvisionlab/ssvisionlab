export interface WorkbenchCommand {
  id: string;
  label: string;
  category?: string;
  description?: string;
  shortcut?: string; // e.g. 'ctrl+s', 'f5', 'ctrl+z'
  handler: (...args: any[]) => void | Promise<void>;
}

class CommandRegistryClass {
  private commands = new Map<string, WorkbenchCommand>();
  private keymaps = new Map<string, string>(); // shortcut -> commandId

  public register(command: WorkbenchCommand): () => void {
    if (this.commands.has(command.id)) {
      console.warn(`Command with ID ${command.id} is already registered. Overwriting.`);
    }
    this.commands.set(command.id, command);

    if (command.shortcut) {
      const normalized = this.normalizeShortcut(command.shortcut);
      this.keymaps.set(normalized, command.id);
    }

    return () => {
      this.commands.delete(command.id);
      if (command.shortcut) {
        const normalized = this.normalizeShortcut(command.shortcut);
        if (this.keymaps.get(normalized) === command.id) {
          this.keymaps.delete(normalized);
        }
      }
    };
  }

  public get(id: string): WorkbenchCommand | undefined {
    return this.commands.get(id);
  }

  public getAll(): WorkbenchCommand[] {
    return Array.from(this.commands.values());
  }

  public async execute(id: string, ...args: any[]): Promise<any> {
    const cmd = this.commands.get(id);
    if (!cmd) {
      console.error(`Command ${id} not found in registry.`);
      return;
    }
    try {
      return await cmd.handler(...args);
    } catch (err) {
      console.error(`Error executing command ${id}:`, err);
      throw err;
    }
  }

  public handleKeyDown(e: KeyboardEvent): boolean {
    const parts: string[] = [];
    if (e.ctrlKey || e.metaKey) parts.push('ctrl');
    if (e.shiftKey) parts.push('shift');
    if (e.altKey) parts.push('alt');
    
    const key = e.key.toLowerCase();
    if (key !== 'control' && key !== 'shift' && key !== 'alt' && key !== 'meta') {
      parts.push(key);
    }

    const shortcut = parts.join('+');
    const commandId = this.keymaps.get(shortcut);
    
    if (commandId) {
      e.preventDefault();
      this.execute(commandId);
      return true;
    }
    return false;
  }

  private normalizeShortcut(shortcut: string): string {
    return shortcut.toLowerCase().replace(/\s+/g, '');
  }

  public clear(): void {
    this.commands.clear();
    this.keymaps.clear();
  }
}

export const CommandRegistry = new CommandRegistryClass();

// Initialize global keydown listener
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    CommandRegistry.handleKeyDown(e);
  });
}

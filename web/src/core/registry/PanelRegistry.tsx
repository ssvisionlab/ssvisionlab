import React from 'react';

export interface PanelRegistration {
  id: string;
  title: string;
  location: 'left' | 'right' | 'bottom';
  icon?: string; // Lucide icon name or element identifier
  component: React.ComponentType<any>;
}

class PanelRegistryClass {
  private panels = new Map<string, PanelRegistration>();

  public register(panel: PanelRegistration): () => void {
    if (this.panels.has(panel.id)) {
      console.warn(`Panel with ID ${panel.id} is already registered. Overwriting.`);
    }
    this.panels.set(panel.id, panel);
    return () => {
      this.panels.delete(panel.id);
    };
  }

  public get(id: string): PanelRegistration | undefined {
    return this.panels.get(id);
  }

  public getByLocation(location: PanelRegistration['location']): PanelRegistration[] {
    return Array.from(this.panels.values()).filter(p => p.location === location);
  }

  public getAll(): PanelRegistration[] {
    return Array.from(this.panels.values());
  }

  public clear(): void {
    this.panels.clear();
  }
}

export const PanelRegistry = new PanelRegistryClass();

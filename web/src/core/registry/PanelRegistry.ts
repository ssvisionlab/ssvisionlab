import React from 'react';

export type PanelLocation = 'left' | 'right' | 'bottom';

export interface PanelDefinition {
  id: string;
  title: string;
  icon?: React.ReactNode;
  location: PanelLocation;
  component: React.ComponentType<any>;
}

class PanelRegistryClass {
  private panels = new Map<string, PanelDefinition>();

  register(panel: PanelDefinition) {
    this.panels.set(panel.id, panel);
  }

  getPanelsByLocation(location: PanelLocation): PanelDefinition[] {
    return Array.from(this.panels.values()).filter(p => p.location === location);
  }

  getPanel(id: string): PanelDefinition | undefined {
    return this.panels.get(id);
  }

  getAllPanels(): PanelDefinition[] {
    return Array.from(this.panels.values());
  }
}

export const PanelRegistry = new PanelRegistryClass();

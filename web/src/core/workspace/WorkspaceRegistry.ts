import React from 'react';
import { Workspace } from '../../editor/workspace/Workspace';
import { ComponentRegistry } from '../../electronics/component/ComponentRegistry';
import { AssetLoader } from '../services/AssetLoader';

export interface WorkspaceContextData {
  workspace: Workspace;
  registry: ComponentRegistry;
  assetLoader: AssetLoader;
  projectName: string;
  setProjectName: (name: string) => void;
  updateTrigger: number;
  triggerUpdate: () => void;
  isSimulating: boolean;
  setIsSimulating: (simulating: boolean) => void;
  selectedComponent: any;
  setSelectedComponent: (comp: any) => void;
}

export interface WorkspaceRegistration {
  id: string;
  name: string;
  icon: string; // Lucide icon name: 'LayoutGrid' | 'Activity' | 'Cpu'
  description: string;
  entryComponent: React.ComponentType<WorkspaceContextData>;
  commands?: string[];
  defaultLayout?: any;
  supportedProjectTypes?: string[];
}

class WorkspaceRegistryClass {
  private registries = new Map<string, WorkspaceRegistration>();

  register(registration: WorkspaceRegistration) {
    if (this.registries.has(registration.id)) {
      console.warn(`Workspace with ID ${registration.id} is already registered. Overwriting.`);
    }
    this.registries.set(registration.id, registration);
  }

  get(id: string): WorkspaceRegistration | undefined {
    return this.registries.get(id);
  }

  getAll(): WorkspaceRegistration[] {
    return Array.from(this.registries.values());
  }

  clear() {
    this.registries.clear();
  }
}

export const WorkspaceRegistry = new WorkspaceRegistryClass();

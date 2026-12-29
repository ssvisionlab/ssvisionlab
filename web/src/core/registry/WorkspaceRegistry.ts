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
  perspectives?: string[];
  defaultPerspective?: string;
  commands?: string[];
  defaultLayout?: unknown;
  supportedProjectTypes?: string[];
  /** When true, the workspace provides its own ActivityBar/Sidebar/BottomPanel chrome. */
  usesInternalShell?: boolean;
}

export class WorkspaceRegistryClass {
  private registries = new Map<string, WorkspaceRegistration>();

  register(registration: WorkspaceRegistration): void {
    if (this.registries.has(registration.id)) {
      console.warn(`Workspace with ID ${registration.id} is already registered. Overwriting.`);
    }
    this.registries.set(registration.id, registration);
  }

  get(id: string): WorkspaceRegistration | undefined {
    return this.registries.get(id);
  }

  has(id: string): boolean {
    return this.registries.has(id);
  }

  getAll(): WorkspaceRegistration[] {
    return Array.from(this.registries.values());
  }

  unregister(id: string): boolean {
    return this.registries.delete(id);
  }

  clear(): void {
    this.registries.clear();
  }
}

export const WorkspaceRegistry = new WorkspaceRegistryClass();

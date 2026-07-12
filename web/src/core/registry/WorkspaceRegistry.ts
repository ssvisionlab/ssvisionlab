import React from 'react';

export interface WorkspaceDefinition {
  id: string;
  name: string;
  icon?: React.ReactNode;
  component: React.ComponentType<any>;
  perspectives: string[]; // e.g. ['board', 'hdl', 'simulation']
  defaultPerspective: string;
}

class WorkspaceRegistryClass {
  private workspaces = new Map<string, WorkspaceDefinition>();

  register(workspace: WorkspaceDefinition) {
    this.workspaces.set(workspace.id, workspace);
  }

  getWorkspace(id: string): WorkspaceDefinition | undefined {
    return this.workspaces.get(id);
  }

  getAllWorkspaces(): WorkspaceDefinition[] {
    return Array.from(this.workspaces.values());
  }
}

export const WorkspaceRegistry = new WorkspaceRegistryClass();

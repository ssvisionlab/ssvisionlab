import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface EmbeddedProjectState {
  componentId: string;
  definitionId: string;
  name: string;
}

export interface WorkspaceNode {
  id: string;
  name: string;
  type: 'file' | 'directory';
  children?: WorkspaceNode[];
  content?: string;
}

interface ProjectState {
  activeProjectId: string | null;
  projectName: string;
  activeEmbeddedProject: EmbeddedProjectState | null;
  selectedComponent: any | null;
  workspaceTree: WorkspaceNode[];
  
  setActiveProjectId: (id: string | null) => void;
  setProjectName: (name: string) => void;
  setActiveEmbeddedProject: (proj: EmbeddedProjectState | null) => void;
  setSelectedComponent: (comp: any | null) => void;
  setWorkspaceTree: (tree: WorkspaceNode[]) => void;
}

export const useProjectStore = create<ProjectState>()(
  persist(
    (set) => ({
      activeProjectId: null,
      projectName: 'Untitled Project',
      activeEmbeddedProject: null,
      selectedComponent: null,
      workspaceTree: [],

      setActiveProjectId: (id) => set({ activeProjectId: id }),
      setProjectName: (name) => set({ projectName: name }),
      setActiveEmbeddedProject: (proj) => set({ activeEmbeddedProject: proj }),
      setSelectedComponent: (comp) => set({ selectedComponent: comp }),
      setWorkspaceTree: (tree) => set({ workspaceTree: tree }),
    }),
    {
      name: 'ssvisionlab_project_store',
      partialize: (state) => ({
        activeProjectId: state.activeProjectId,
        projectName: state.projectName,
        activeEmbeddedProject: state.activeEmbeddedProject,
        workspaceTree: state.workspaceTree,
      }),
    }
  )
);

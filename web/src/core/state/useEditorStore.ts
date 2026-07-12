import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface EditorTab {
  id: string;
  type: string; // e.g. 'schematic', 'fpga', 'code', 'logic'
  title: string;
  path?: string; // Optional file path if it represents a file
  isDirty?: boolean;
}

export interface EditorGroup {
  id: string;
  tabs: EditorTab[];
  activeTabId: string | null;
}

interface EditorState {
  groups: EditorGroup[];
  activeGroupId: string | null;
  
  openTab: (tab: EditorTab, groupId?: string) => void;
  closeTab: (tabId: string, groupId?: string) => void;
  setActiveTab: (tabId: string, groupId?: string) => void;
  setActiveGroup: (groupId: string) => void;
  setTabDirty: (tabId: string, isDirty: boolean) => void;
}

export const useEditorStore = create<EditorState>()(
  persist(
    (set, get) => ({
      groups: [{ id: 'main', tabs: [], activeTabId: null }],
      activeGroupId: 'main',

      openTab: (tab, groupId = get().activeGroupId || 'main') => {
        set((state) => {
          const newGroups = state.groups.map((group) => {
            if (group.id === groupId) {
              const exists = group.tabs.find((t) => t.id === tab.id);
              if (exists) {
                return { ...group, activeTabId: tab.id };
              }
              return {
                ...group,
                tabs: [...group.tabs, tab],
                activeTabId: tab.id,
              };
            }
            return group;
          });
          return { groups: newGroups, activeGroupId: groupId };
        });
      },

      closeTab: (tabId, groupId) => {
        set((state) => {
          const targetGroupId = groupId || state.activeGroupId;
          const newGroups = state.groups.map((group) => {
            if (group.id === targetGroupId) {
              const newTabs = group.tabs.filter((t) => t.id !== tabId);
              let newActive = group.activeTabId;
              if (newActive === tabId) {
                newActive = newTabs.length > 0 ? newTabs[newTabs.length - 1].id : null;
              }
              return { ...group, tabs: newTabs, activeTabId: newActive };
            }
            return group;
          });
          return { groups: newGroups };
        });
      },

      setActiveTab: (tabId, groupId) => {
        set((state) => {
          const targetGroupId = groupId || state.activeGroupId;
          const newGroups = state.groups.map((group) => {
            if (group.id === targetGroupId) {
              return { ...group, activeTabId: tabId };
            }
            return group;
          });
          return { groups: newGroups, activeGroupId: targetGroupId };
        });
      },

      setActiveGroup: (groupId) => set({ activeGroupId: groupId }),

      setTabDirty: (tabId, isDirty) => {
        set((state) => ({
          groups: state.groups.map(g => ({
            ...g,
            tabs: g.tabs.map(t => t.id === tabId ? { ...t, isDirty } : t)
          }))
        }));
      },
    }),
    {
      name: 'ssvisionlab_editor_state',
    }
  )
);

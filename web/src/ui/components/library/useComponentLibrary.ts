import { useState, useEffect } from 'react';
import { Workspace } from '../../../editor/workspace/Workspace';
import { ComponentDefinition } from '../../../electronics/component/ComponentDefinition';
import { ComponentCategory } from '../../../electronics/component/ComponentCategory';
import { useWorkspaceManager } from '../../../core/services/WorkspaceContext';

import { ComponentRegistry } from '../../../electronics/component/ComponentRegistry';

/**
 * Reusable hook managing the state of the Component Library Panel.
 * Accesses component registry definitions, handles search query filters,
 * tracks expandable categories, and updates workspace active tools.
 */
export const useComponentLibrary = (workspace: Workspace, registry: ComponentRegistry) => {
  const { activeWorkspace } = useWorkspaceManager();
  const [searchQuery, setSearchQuery] = useState('');
  const [categories, setCategories] = useState<ComponentCategory[]>([]);
  const [components, setComponents] = useState<ComponentDefinition[]>([]);
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({
    passives: false,
    passive: false,
  });
  const [currentTool, setCurrentTool] = useState<string | null>(null);

  // Favorites and recents persistent states with safe storage fallback
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const saved = typeof window !== 'undefined' ? localStorage.getItem('ssvisionlab_favorites') : null;
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [recents, setRecents] = useState<string[]>(() => {
    try {
      const saved = typeof window !== 'undefined' ? localStorage.getItem('ssvisionlab_recents') : null;
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const toggleFavorite = (id: string) => {
    setFavorites(prev => {
      const updated = prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id];
      try {
        if (typeof window !== 'undefined') {
          localStorage.setItem('ssvisionlab_favorites', JSON.stringify(updated));
        }
      } catch (e) {
        console.warn('Storage write blocked (likely running in a sandboxed iframe):', e);
      }
      return updated;
    });
  };

  const addRecent = (id: string) => {
    setRecents(prev => {
      const filtered = prev.filter(x => x !== id);
      const updated = [id, ...filtered].slice(0, 5); // Keep top 5 recents
      try {
        if (typeof window !== 'undefined') {
          localStorage.setItem('ssvisionlab_recents', JSON.stringify(updated));
        }
      } catch (e) {
        console.warn('Storage write blocked (likely running in a sandboxed iframe):', e);
      }
      return updated;
    });
  };

  // Sync categories and components from registry
  useEffect(() => {
    const updateLibrary = () => {
      setCategories(registry.getAllCategories());
      setComponents(registry.getAllComponents());
    };

    updateLibrary();

    // Subscribe to registry updates (SOLID listeners integration)
    const unsubscribe = registry.addListener({
      onRegistered: updateLibrary,
      onUnregistered: updateLibrary,
      onCategoryRegistered: updateLibrary,
      onCategoryUnregistered: updateLibrary
    });

    return () => {
      unsubscribe();
    };
  }, [registry]);

  // Sync workspace current tool state
  useEffect(() => {
    const handleToolChange = (e: any) => {
      setCurrentTool(e.details?.tool || null);
    };

    const unsubscribe = workspace.addEventListener('toolChange' as any, handleToolChange);

    // Initial check
    setCurrentTool((workspace as any).currentTool || null);

    return () => {
      unsubscribe();
    };
  }, [workspace]);

  const toggleCategory = (categoryId: string) => {
    setCollapsedCategories(prev => ({
      ...prev,
      [categoryId]: !prev[categoryId]
    }));
  };

  const selectTool = (definitionId: string | null) => {
    (workspace as any).currentTool = definitionId;
    setCurrentTool(definitionId);
    workspace.emit('toolChange' as any, { tool: definitionId });
    if (definitionId) {
      addRecent(definitionId);
    }
  };

  // Helper to determine component visibility by workspace rules
  const isComponentVisibleInWorkspace = (comp: ComponentDefinition) => {
    const categoryId = comp.categoryId;
    const definitionId = comp.id;

    // Passive components should always be loaded and visible in all workspaces
    if (categoryId === 'passives' || categoryId === 'passive') {
      return true;
    }

    if (activeWorkspace === 'schematic' || activeWorkspace === 'microcontroller') {
      // Schematic & Microcontroller show everything
      return true;
    }

    if (activeWorkspace === 'logic_simulation') {
      // Logic Simulation: logic gates, sequential, switches, buttons, LEDs, clock, logic IO.
      // Hide Analog, Oscilloscope, FPGA, MCUs.
      if (categoryId === 'logic' || categoryId === 'sequential' || categoryId === 'arithmetic') {
        return true;
      }
      
      // Specifically allow interactive basic inputs and outputs
      const allowedIds = [
        'led', 'push_button', 'spst_switch', 'spdt_switch', 'clock', 'seven_segment', '7seg', 
        'ground', 'battery', 'sources', 'dc_voltage', 'push-button', '7-segment'
      ];
      if (allowedIds.some(id => definitionId.includes(id))) {
        return true;
      }
      return false;
    }

    if (activeWorkspace === 'fpga_development') {
      // FPGA: FPGA boards, switches, buttons, LEDs, Seven Segment, clock, UART, GPIO.
      // Hide Analog, Measurement Instruments, Passive Components (resistor, capacitor, etc.).
      if (categoryId === 'fpga' || categoryId === 'support' || categoryId === 'comm' || categoryId === 'displays') {
        return true;
      }

      // Allow core FPGA IO interfaces
      const allowedIds = [
        'led', 'push_button', 'spst_switch', 'spdt_switch', 'clock', 'seven_segment', '7seg', 'uart', 'gpio'
      ];
      if (allowedIds.some(id => definitionId.includes(id))) {
        return true;
      }
      return false;
    }

    return true;
  };

  // Live filter query matching with workspace filtering
  const filteredComponents = components.filter(comp => {
    if (!isComponentVisibleInWorkspace(comp)) return false;

    const query = searchQuery.trim().toLowerCase();
    if (!query) return true;

    const matchName = comp.displayName.toLowerCase().includes(query);
    const matchDesc = comp.description.toLowerCase().includes(query);
    const matchTags = comp.tags.some(t => t.toLowerCase().includes(query));
    
    // Check metadata tags or keywords
    const matchKeywords = comp.metadata?.keywords 
      ? Array.isArray(comp.metadata.keywords) && comp.metadata.keywords.some((kw: string) => kw.toLowerCase().includes(query))
      : false;

    return matchName || matchDesc || matchTags || matchKeywords;
  });

  // Group components dynamically by category ID
  const groupedComponents = categories.reduce<Record<string, ComponentDefinition[]>>((acc, cat) => {
    const listForCategory = filteredComponents.filter(comp => comp.categoryId === cat.id);
    if (listForCategory.length > 0) {
      acc[cat.id] = listForCategory;
    }
    return acc;
  }, {});

  // Only show categories that are populated under the active workspace
  const visibleCategories = categories.filter(cat => {
    const list = groupedComponents[cat.id];
    return list && list.length > 0;
  });

  return {
    searchQuery,
    setSearchQuery,
    categories: visibleCategories,
    components, // return all components as well
    collapsedCategories,
    toggleCategory,
    groupedComponents,
    currentTool,
    selectTool,
    favorites,
    recents,
    toggleFavorite,
    addRecent
  };
};

import { useState, useEffect } from 'react';
import { Workspace } from '../../../editor/workspace/Workspace';
import { ComponentDefinition } from '../../../electronics/component/ComponentDefinition';
import { ComponentCategory } from '../../../electronics/component/ComponentCategory';

import { ComponentRegistry } from '../../../electronics/component/ComponentRegistry';

/**
 * Reusable hook managing the state of the Component Library Panel.
 * Accesses component registry definitions, handles search query filters,
 * tracks expandable categories, and updates workspace active tools.
 */
export const useComponentLibrary = (workspace: Workspace, registry: ComponentRegistry) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categories, setCategories] = useState<ComponentCategory[]>([]);
  const [components, setComponents] = useState<ComponentDefinition[]>([]);
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const [currentTool, setCurrentTool] = useState<string | null>(null);

  // Favorites and recents persistent states
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('ssvisionlab_favorites');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [recents, setRecents] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('ssvisionlab_recents');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const toggleFavorite = (id: string) => {
    setFavorites(prev => {
      const updated = prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id];
      localStorage.setItem('ssvisionlab_favorites', JSON.stringify(updated));
      return updated;
    });
  };

  const addRecent = (id: string) => {
    setRecents(prev => {
      const filtered = prev.filter(x => x !== id);
      const updated = [id, ...filtered].slice(0, 5); // Keep top 5 recents
      localStorage.setItem('ssvisionlab_recents', JSON.stringify(updated));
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

  // Live filter query matching
  const filteredComponents = components.filter(comp => {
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
    acc[cat.id] = filteredComponents.filter(comp => comp.categoryId === cat.id);
    return acc;
  }, {});

  return {
    searchQuery,
    setSearchQuery,
    categories,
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

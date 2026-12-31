import { useState, useEffect } from 'react';
import { Workspace } from '../../../editor/workspace/Workspace';
import { ComponentDefinition } from '../../../electronics/component/ComponentDefinition';
import { resolveGateKind } from '../../../editor/workspace/schematicTheme';
import { ComponentCategory } from '../../../electronics/component/ComponentCategory';
import { useWorkspaceManager } from '../../../core/services/WorkspaceContext';

import { ComponentRegistry } from '../../../electronics/component/ComponentRegistry';

export const PALETTE_SECTIONS: ReadonlyArray<ComponentCategory> = [
  { id: 'passives', displayName: 'Passives' },
  { id: 'semiconductors', displayName: 'Semiconductors' },
  { id: 'sources', displayName: 'Sources & Generators' },
  { id: 'inputs_outputs', displayName: 'Inputs & Outputs' },
  { id: 'instruments', displayName: 'Instruments & Probes' },
  { id: 'logic', displayName: 'Logic Gates' },
  { id: 'ics', displayName: 'ICs' },
];

export function resolvePaletteSectionId(comp: ComponentDefinition): string {
  const id = (comp.id || '').toLowerCase();
  const cat = (comp.categoryId || '').toLowerCase();

  // Pure single logic gates always stay in Logic Gates (separate from full multi-gate DIP ICs)
  const schematicShape = String((comp.metadata as any)?.schematic?.shape || (comp.metadata as any)?.renderType || '').toLowerCase();
  if (
    schematicShape === 'gate' ||
    resolveGateKind({
      id: comp.id,
      displayName: comp.displayName,
      schematic: (comp.metadata as any)?.schematic,
      metadata: comp.metadata as any,
    }) !== null
  ) {
    return 'logic';
  }

  // Dynamic catalog ICs (including full multi-gate 74xx/CD40xx DIP packages) always belong inside ICs
  if (
    comp.metadata?.catalogIc === true ||
    cat === 'sequential' ||
    cat === 'arithmetic' ||
    cat === 'memory' ||
    cat === 'analogics' ||
    cat === 'mixedsignal' ||
    cat === 'mixed_signal' ||
    cat === 'mcus' ||
    cat === 'fpgas' ||
    cat === 'custom_ics' ||
    cat === 'ic'
  ) {
    return 'ics';
  }

  // INSTRUMENTS & PROBES
  if (
    cat === 'instruments' ||
    id === 'cro_probe' ||
    id === 'multimeter_dmm' ||
    id === 'logic_analyzer_probe' ||
    id === 'logic_probe'
  ) {
    return 'instruments';
  }

  // INPUTS & OUTPUTS
  if (
    cat === 'inputs_outputs' ||
    cat === 'displays' ||
    id === 'logic_toggle' ||
    id === 'push_button' ||
    id === 'spst_switch' ||
    id === 'spdt_switch' ||
    id === 'seven_segment' ||
    id === 'logic_lamp' ||
    id === 'buzzer' ||
    id === 'port'
  ) {
    return 'inputs_outputs';
  }

  // SOURCES & GENERATORS
  if (
    cat === 'sources' ||
    cat === 'power' ||
    id === 'dc_voltage' ||
    id === 'dc_current' ||
    id === 'ac_voltage' ||
    id === 'ac_current' ||
    id === 'battery' ||
    id === 'function_generator' ||
    id === 'digital_clock' ||
    id === 'vcc' ||
    id === 'ground' ||
    id === 'gnd'
  ) {
    return 'sources';
  }

  // SEMICONDUCTORS
  if (
    cat === 'semiconductors' ||
    cat === 'transistors' ||
    id === 'diode' ||
    id === 'zener_diode' ||
    id === 'zener' ||
    id === 'led' ||
    id === 'op_amp' ||
    id.includes('mosfet') ||
    id.includes('jfet') ||
    id.includes('npn') ||
    id.includes('pnp') ||
    id.includes('bjt') ||
    id.includes('igbt') ||
    id.includes('scr') ||
    id.includes('triac') ||
    id.includes('diac') ||
    id.includes('photo') ||
    id.includes('opto')
  ) {
    return 'semiconductors';
  }

  // LOGIC GATES
  if (cat === 'logic' || cat === 'digital') {
    return 'logic';
  }

  // PASSIVES
  if (
    cat === 'passives' ||
    cat === 'passive' ||
    id === 'resistor' ||
    id === 'potentiometer' ||
    id.includes('capacitor') ||
    id === 'inductor' ||
    id === 'fuse'
  ) {
    return 'passives';
  }

  return 'ics';
}

/**
 * Reusable hook managing the state of the Component Library Panel.
 * Organizes the ALL tab into clean collapsible lab sections while keeping
 * dynamic catalog ICs strictly separated under `ICS`.
 */
export const useComponentLibrary = (workspace: Workspace, registry: ComponentRegistry) => {
  const { activeWorkspace } = useWorkspaceManager();
  const [searchQuery, setSearchQuery] = useState('');
  const [components, setComponents] = useState<ComponentDefinition[]>([]);
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({
    passives: false,
    semiconductors: false,
    sources: false,
    inputs_outputs: false,
    instruments: false,
    logic: true,
    ics: false,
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
      const updated = [id, ...filtered].slice(0, 5);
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

  // Sync components from registry (hide internal-only CMOS building blocks from the sidebar palette)
  useEffect(() => {
    const isHiddenInPalette = (c: ComponentDefinition) => {
      const id = String(c.id || '').trim().toLowerCase();
      if (id.startsWith('cmos_')) return true;
      return Boolean((c.metadata as any)?.hiddenInPalette);
    };
    const updateLibrary = () => {
      setComponents(registry.getAllComponents().filter((c) => !isHiddenInPalette(c)));
    };

    updateLibrary();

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
    const definitionId = (comp.id || '').toLowerCase();

    if (categoryId === 'passives' || categoryId === 'passive' || categoryId === 'instruments') {
      return true;
    }

    if (activeWorkspace === 'schematic' || activeWorkspace === 'microcontroller') {
      return true;
    }

    if (activeWorkspace === 'logic_simulation') {
      if (
        categoryId === 'logic' ||
        categoryId === 'digital' ||
        categoryId === 'sequential' ||
        categoryId === 'arithmetic' ||
        categoryId === 'memory' ||
        categoryId === 'ic' ||
        categoryId === 'custom_ics' ||
        categoryId === 'inputs_outputs' ||
        categoryId === 'support' ||
        (comp.metadata?.catalogIc === true && comp.tags?.includes('digital'))
      ) {
        return true;
      }

      const allowedIds = [
        'led', 'push_button', 'spst_switch', 'spdt_switch', 'clock', 'digital_clock', 'seven_segment', '7seg',
        'ground', 'battery', 'sources', 'dc_voltage', 'vcc', 'function_generator', 'logic_toggle', 'logic_lamp',
        'buzzer', 'port'
      ];
      if (allowedIds.some(id => definitionId.includes(id))) {
        return true;
      }
      return false;
    }

    if (activeWorkspace === 'fpga_development') {
      if (categoryId === 'fpga' || categoryId === 'support' || categoryId === 'comm' || categoryId === 'displays' || categoryId === 'inputs_outputs') {
        return true;
      }
      const allowedIds = [
        'led', 'push_button', 'spst_switch', 'spdt_switch', 'clock', 'digital_clock', 'seven_segment', '7seg', 'uart', 'gpio'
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
    const defIdLower = (comp.id || '').toLowerCase();
    if (defIdLower === 'wire_junction') return false;
    // Development boards (like Basys 3 FPGA Board) are not circuit ICs
    if (/\bbasys\s*3?\b|\bbasys3_fpga\b|\bfpga[\s_-]*board\b/i.test(`${defIdLower} ${comp.displayName || ''}`)) {
      return false;
    }
    if (!isComponentVisibleInWorkspace(comp)) return false;

    const query = searchQuery.trim().toLowerCase();
    if (!query) return true;

    const matchName = comp.displayName.toLowerCase().includes(query);
    const matchDesc = comp.description.toLowerCase().includes(query);
    const matchTags = comp.tags.some(t => t.toLowerCase().includes(query));
    const matchKeywords = comp.metadata?.keywords
      ? Array.isArray(comp.metadata.keywords) && comp.metadata.keywords.some((kw: string) => kw.toLowerCase().includes(query))
      : false;

    return matchName || matchDesc || matchTags || matchKeywords;
  });

  // Group components into the canonical collapsible sections
  const groupedComponents = PALETTE_SECTIONS.reduce<Record<string, ComponentDefinition[]>>((acc, sec) => {
    const list = filteredComponents.filter(comp => resolvePaletteSectionId(comp) === sec.id);
    if (list.length > 0) {
      acc[sec.id] = list;
    }
    return acc;
  }, {});

  const visibleCategories = PALETTE_SECTIONS.filter(sec => {
    const list = groupedComponents[sec.id];
    return list && list.length > 0;
  });

  return {
    searchQuery,
    setSearchQuery,
    categories: visibleCategories,
    components,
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

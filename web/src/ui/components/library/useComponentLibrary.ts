import { useState, useEffect } from 'react';
import { Workspace } from '../../../editor/workspace/Workspace';
import { ComponentDefinition } from '../../../electronics/component/ComponentDefinition';
import { ComponentCategory } from '../../../electronics/component/ComponentCategory';
import { useWorkspaceManager } from '../../../core/services/WorkspaceContext';
import { ComponentRegistry } from '../../../electronics/component/ComponentRegistry';

export interface PaletteSectionMeta extends ComponentCategory {
  readonly order: number;
}

const KNOWN_CATEGORY_META: Record<string, { id: string; displayName: string; order: number }> = {
  passive: { id: 'passives', displayName: 'Passives', order: 10 },
  passives: { id: 'passives', displayName: 'Passives', order: 10 },
  semiconductor: { id: 'semiconductors', displayName: 'Semiconductors', order: 20 },
  semiconductors: { id: 'semiconductors', displayName: 'Semiconductors', order: 20 },
  transistor: { id: 'semiconductors', displayName: 'Semiconductors', order: 20 },
  transistors: { id: 'semiconductors', displayName: 'Semiconductors', order: 20 },
  switch: { id: 'switches', displayName: 'Switches', order: 25 },
  switches: { id: 'switches', displayName: 'Switches', order: 25 },
  source: { id: 'sources', displayName: 'Sources', order: 30 },
  sources: { id: 'sources', displayName: 'Sources', order: 30 },
  inputs_outputs: { id: 'inputs_outputs', displayName: 'Inputs & Outputs', order: 35 },
  input_output: { id: 'inputs_outputs', displayName: 'Inputs & Outputs', order: 35 },
  logic_input: { id: 'logic_inputs', displayName: 'Logic Inputs', order: 34 },
  logic_inputs: { id: 'logic_inputs', displayName: 'Logic Inputs', order: 34 },
  logic_output: { id: 'logic_outputs', displayName: 'Logic Outputs', order: 36 },
  logic_outputs: { id: 'logic_outputs', displayName: 'Logic Outputs', order: 36 },
  display: { id: 'displays', displayName: 'Displays', order: 40 },
  displays: { id: 'displays', displayName: 'Displays', order: 40 },
  instrument: { id: 'instruments', displayName: 'Instruments', order: 45 },
  instruments: { id: 'instruments', displayName: 'Instruments', order: 45 },
  logic: { id: 'logic', displayName: 'Logic Gates', order: 50 },
  gates: { id: 'logic', displayName: 'Logic Gates', order: 50 },
  ic: { id: 'ics', displayName: 'ICs', order: 60 },
  ics: { id: 'ics', displayName: 'ICs', order: 60 },
  custom_ics: { id: 'ics', displayName: 'ICs', order: 60 },
};

function humanizeSectionLabel(raw: string): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return 'Other';
  return cleaned
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => (w.length <= 3 && w === w.toUpperCase() ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ');
}

function sectionFromCategoryToken(rawCategory: string): PaletteSectionMeta {
  const norm = String(rawCategory || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const known = KNOWN_CATEGORY_META[norm];
  if (known) return known;
  return {
    id: norm || 'other',
    displayName: humanizeSectionLabel(rawCategory),
    order: 48,
  };
}

/**
 * Resolves the sidebar section dynamically from DB metadata (`schematic.shape`,
 * `catalogSource`, `physical.package`, and `category`) with ZERO hardcoded component ID lists.
 */
export function resolvePaletteSection(comp: ComponentDefinition): PaletteSectionMeta {
  const meta = (comp.metadata || {}) as Record<string, any>;
  const shape = String(meta.schematic?.shape || meta.renderType || '').trim().toLowerCase();
  const physicalPkg = String(meta.physical?.package || '').trim();
  const catalogSource = String(meta.catalogSource || '').trim();
  const rawCategory = String(meta.catalogCategory || comp.categoryId || '').trim();
  const normCategory = rawCategory.toLowerCase().replace(/[\s-]+/g, '_');

  // 1. Single logic gates (schematic.shape === 'gate' with no physical package) -> Logic Gates
  if (shape === 'gate' && !physicalPkg) {
    return { id: 'logic', displayName: 'Logic Gates', order: 50 };
  }

  // 2. Primitives from GET /api/catalog group strictly by their DB category
  if (catalogSource === 'primitive') {
    return sectionFromCategoryToken(rawCategory || 'other');
  }

  // 3. Packaged components / official ICs / custom ICs -> ICs
  if (
    physicalPkg.length > 0 ||
    catalogSource === 'officialIC' ||
    meta.catalogIc === true ||
    meta.isCustomIc === true ||
    normCategory === 'custom_ics' ||
    normCategory === 'sequential' ||
    normCategory === 'arithmetic' ||
    normCategory === 'memory' ||
    normCategory === 'analogics' ||
    normCategory === 'analog_ics' ||
    normCategory === 'mixedsignal' ||
    normCategory === 'mixed_signal' ||
    normCategory === 'logic_ic' ||
    normCategory === 'mcus' ||
    normCategory === 'fpgas' ||
    normCategory === 'ic'
  ) {
    return { id: 'ics', displayName: 'ICs', order: 60 };
  }

  // 4. Generic fallback strictly by category token
  return sectionFromCategoryToken(rawCategory || 'other');
}

export function resolvePaletteSectionId(comp: ComponentDefinition): string {
  return resolvePaletteSection(comp).id;
}

/**
 * Returns true only for standard packaged official ICs that have both a non-empty
 * `partNumber` and a real physical package (present and NOT `"MODULE"`).
 * Excludes `internal_block`, `MODULE`, and user-created custom ICs (which live in `MY ICS`).
 */
export function isStandardCatalogIc(comp: ComponentDefinition): boolean {
  const meta = (comp.metadata || {}) as Record<string, any>;
  if (meta.isCustomIc === true) return false;
  const rawCategory = String(meta.catalogCategory || comp.categoryId || '').trim().toLowerCase();
  if (rawCategory === 'internal_block') return false;
  const pkg = String(meta.physical?.package || '').trim().toUpperCase();
  if (!pkg || pkg === 'MODULE') return false;
  const partNumber = String(
    meta.physical?.partNumber || meta.partNumber || meta.icPartNumber || ''
  ).trim();
  return partNumber.length > 0;
}

/**
 * Dynamically builds sorted palette sections from the active component list.
 */
export function buildPaletteSectionsFromComponents(
  comps: readonly ComponentDefinition[]
): {
  categories: ComponentCategory[];
  groupedComponents: Record<string, ComponentDefinition[]>;
} {
  const sectionMap = new Map<string, PaletteSectionMeta>();
  const groupedComponents: Record<string, ComponentDefinition[]> = {};

  for (const comp of comps) {
    const meta = (comp.metadata || {}) as Record<string, any>;
    const rawCategory = String(meta.catalogCategory || comp.categoryId || '').trim().toLowerCase();
    const pkg = String(meta.physical?.package || '').trim().toUpperCase();
    if (rawCategory === 'internal_block' || pkg === 'MODULE' || meta.isCustomIc === true) {
      continue;
    }

    const sec = resolvePaletteSection(comp);
    if (sec.id === 'ics' && !isStandardCatalogIc(comp)) {
      continue;
    }

    if (!sectionMap.has(sec.id)) {
      sectionMap.set(sec.id, sec);
    }
    if (!groupedComponents[sec.id]) {
      groupedComponents[sec.id] = [];
    }
    groupedComponents[sec.id].push(comp);
  }

  // Sort items inside each section by DB sortOrder ascending, then displayName
  for (const list of Object.values(groupedComponents)) {
    list.sort((a, b) => {
      const orderA = (a.metadata as any)?.sortOrder;
      const orderB = (b.metadata as any)?.sortOrder;
      const hasA = typeof orderA === 'number' && Number.isFinite(orderA);
      const hasB = typeof orderB === 'number' && Number.isFinite(orderB);
      if (hasA && hasB && orderA !== orderB) return orderA - orderB;
      if (hasA && !hasB) return -1;
      if (!hasA && hasB) return 1;
      return String(a.displayName || a.id).localeCompare(String(b.displayName || b.id));
    });
  }

  const categories = Array.from(sectionMap.values())
    .sort((a, b) => (a.order !== b.order ? a.order - b.order : a.displayName.localeCompare(b.displayName)))
    .map(({ id, displayName }) => ({ id, displayName }));

  return { categories, groupedComponents };
}

/**
 * Reusable hook managing the state of the Component Library Panel.
 * Sections, labels, and sort ordering are derived dynamically from GET /api/catalog metadata.
 */
export const useComponentLibrary = (workspace: Workspace, registry: ComponentRegistry) => {
  const { activeWorkspace } = useWorkspaceManager();
  const [searchQuery, setSearchQuery] = useState('');
  const [components, setComponents] = useState<ComponentDefinition[]>([]);
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const [currentTool, setCurrentTool] = useState<string | null>(null);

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
    setFavorites((prev) => {
      const updated = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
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
    setRecents((prev) => {
      const filtered = prev.filter((x) => x !== id);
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

  useEffect(() => {
    const updateLibrary = () => {
      setComponents(registry.getAllComponents());
    };

    updateLibrary();

    const unsubscribe = registry.addListener({
      onRegistered: updateLibrary,
      onUnregistered: updateLibrary,
      onCategoryRegistered: updateLibrary,
      onCategoryUnregistered: updateLibrary,
    });

    return () => {
      unsubscribe();
    };
  }, [registry]);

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
    setCollapsedCategories((prev) => ({
      ...prev,
      [categoryId]: !prev[categoryId],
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

  const isComponentVisibleInWorkspace = (comp: ComponentDefinition) => {
    const meta = (comp.metadata || {}) as Record<string, any>;
    if (activeWorkspace === 'schematic' || activeWorkspace === 'microcontroller') {
      return true;
    }

    const sectionId = resolvePaletteSectionId(comp);
    if (sectionId === 'passives' || sectionId === 'instruments' || sectionId === 'ics' || sectionId === 'logic') {
      return true;
    }

    const categoryId = String(meta.catalogCategory || comp.categoryId || '').toLowerCase();
    if (activeWorkspace === 'logic_simulation') {
      return (
        sectionId === 'sources' ||
        sectionId === 'switches' ||
        sectionId === 'displays' ||
        sectionId === 'inputs_outputs' ||
        meta.catalogSource === 'primitive' ||
        comp.tags.some((t) => ['digital', 'logic', 'source', 'switch', 'display'].includes(t.toLowerCase())) ||
        categoryId === 'digital' ||
        categoryId === 'logic'
      );
    }

    if (activeWorkspace === 'fpga_development') {
      return (
        categoryId === 'fpga' ||
        categoryId === 'comm' ||
        sectionId === 'displays' ||
        sectionId === 'inputs_outputs' ||
        sectionId === 'switches' ||
        sectionId === 'ics'
      );
    }

    return true;
  };

  // Filter out internal infrastructure nodes, internal_block/MODULE items, and user custom ICs (shown in MY ICS)
  const filteredComponents = components.filter((comp) => {
    const defIdLower = (comp.id || '').toLowerCase();
    if (defIdLower === 'wire_junction' || defIdLower === 'port') return false;
    const meta = (comp.metadata || {}) as Record<string, any>;
    const rawCategory = String(meta.catalogCategory || comp.categoryId || '').trim().toLowerCase();
    const pkg = String(meta.physical?.package || '').trim().toUpperCase();
    if (rawCategory === 'internal_block' || pkg === 'MODULE' || meta.isCustomIc === true) {
      return false;
    }
    if (resolvePaletteSectionId(comp) === 'ics' && !isStandardCatalogIc(comp)) {
      return false;
    }
    if (/\bbasys\s*3?\b|\bbasys3_fpga\b|\bfpga[\s_-]*board\b/i.test(`${defIdLower} ${comp.displayName || ''}`)) {
      return false;
    }
    if (!isComponentVisibleInWorkspace(comp)) return false;

    const query = searchQuery.trim().toLowerCase();
    if (!query) return true;

    const partNumber = String(
      (comp.metadata as any)?.icPartNumber ||
        (comp.metadata as any)?.partNumber ||
        (comp.metadata as any)?.physical?.partNumber ||
        ''
    ).toLowerCase();
    const slug = (comp.id || '').toLowerCase();
    const name = (comp.displayName || '').toLowerCase();
    const desc = (comp.description || '').toLowerCase();
    const catName = String((comp.metadata as any)?.catalogCategory || comp.categoryId || '').toLowerCase();

    const getStrippedAliases = (text: string): string[] => {
      const clean = String(text || '').toUpperCase();
      const aliases = new Set<string>();
      aliases.add(clean.toLowerCase());
      const stripped = clean.replace(/^(SN|CD|LM|NE|TLC|ULN|L2|MC|IC)+/i, '');
      aliases.add(stripped.toLowerCase());
      const strippedLogic = stripped.replace(/(HC|HCT|LS|ACT|F|ALS|S)/gi, '');
      aliases.add(strippedLogic.toLowerCase());
      const numbersOnly = clean.replace(/[^0-9]/g, '');
      if (numbersOnly.length >= 2) {
        aliases.add(numbersOnly);
      }
      return Array.from(aliases);
    };

    const textPool = [
      name,
      partNumber,
      slug,
      desc,
      catName,
      ...getStrippedAliases(partNumber),
      ...getStrippedAliases(slug),
      ...getStrippedAliases(name),
    ].join(' ');
    const queryAliases = getStrippedAliases(query);
    const matchQuery = textPool.includes(query) || queryAliases.some((qa) => qa.length >= 2 && textPool.includes(qa));

    const matchTags = comp.tags.some((t) => t.toLowerCase().includes(query));
    const matchKeywords = comp.metadata?.keywords
      ? Array.isArray(comp.metadata.keywords) &&
        comp.metadata.keywords.some((kw: string) => kw.toLowerCase().includes(query))
      : false;

    return matchQuery || matchTags || matchKeywords;
  });

  const { categories: visibleCategories, groupedComponents } =
    buildPaletteSectionsFromComponents(filteredComponents);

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
    addRecent,
  };
};

import React, { useEffect, useRef, useState } from 'react';
import { Workspace } from '../../../editor/workspace/Workspace';
import { useComponentLibrary } from './useComponentLibrary';
import { SearchBox } from './SearchBox';
import { CategorySection } from './CategorySection';
import { ComponentCard } from './ComponentCard';
import {
  Info,
  XCircle,
  Sparkles,
  ShieldCheck,
  Eye,
  GitFork,
  Trash2,
  Package,
  Globe,
  Lock,
  Star,
  Plus,
  Upload,
  Download,
  Share2,
  ShieldAlert,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import {
  getCatalogState,
  retryLoadCatalog,
  subscribeCatalogState,
  type CatalogState,
} from '../../../storage/catalogClient';
import { ComponentRegistry } from '../../../electronics/component/ComponentRegistry';
import {
  CustomIcDefinition,
  canForkCustomIc,
  canPeekCustomIc,
  customPortsToRawIcPins,
  isPortComponent,
  registerCustomIcInRegistry,
} from '../../../electronics/customIc/customIcSchema';
import {
  deleteLocalCustomIc,
  fetchCustomIcInternals,
  forkCustomIc,
  getCurrentAuthorId,
  getCurrentAuthorName,
  importCustomIcJson,
  listCustomIcs,
  publishExistingCustomIc,
  starCustomIc,
  subscribeCustomIcsChanged,
} from '../../../electronics/customIc/customIcService';
import { buildIcThumbnailSvg } from '../../../editor/workspace/schematicTheme';
import {
  CustomIcXRayModal,
  XRayStackFrame,
  formatXRayBreadcrumbLabel,
} from '../../dialogs/CustomIcXRayModal';

interface ComponentLibraryProps {
  readonly workspace: Workspace;
  readonly registry: ComponentRegistry;
  readonly onClose?: () => void;
  readonly side?: 'left' | 'right';
}

type LibraryTab = 'repository' | 'starred' | 'recent' | 'my_ics' | 'community';

export const ComponentLibrary: React.FC<ComponentLibraryProps> = ({ workspace, registry, side = 'left' }) => {
  const {
    searchQuery,
    setSearchQuery,
    categories,
    components,
    collapsedCategories,
    toggleCategory,
    groupedComponents,
    currentTool,
    selectTool,
    favorites,
    recents,
    toggleFavorite
  } = useComponentLibrary(workspace, registry);

  const [activeTab, setActiveTab] = useState<LibraryTab>('repository');
  const [communityFilter, setCommunityFilter] = useState<'public' | 'starred'>('public');
  const [customItems, setCustomItems] = useState<CustomIcDefinition[]>([]);
  const [customLoading, setCustomLoading] = useState(false);
  const [offlineNote, setOfflineNote] = useState<string | null>(null);
  const [forkingId, setForkingId] = useState<string | null>(null);
  const [peekingId, setPeekingId] = useState<string | null>(null);
  const [starringId, setStarringId] = useState<string | null>(null);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [publishMenuId, setPublishMenuId] = useState<string | null>(null);
  const [showCommunityShareDrawer, setShowCommunityShareDrawer] = useState(false);
  const [myPrivateIcsForShare, setMyPrivateIcsForShare] = useState<CustomIcDefinition[]>([]);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [peekFrame, setPeekFrame] = useState<XRayStackFrame | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [portCount, setPortCount] = useState(0);
  const [catalogState, setCatalogState] = useState<CatalogState>(() => getCatalogState());
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const importTargetVisRef = useRef<'private' | 'public_open'>('private');

  useEffect(() => {
    return subscribeCatalogState(setCatalogState);
  }, []);

  // Track how many Port primitives exist in the active workspace
  useEffect(() => {
    const syncPorts = () => {
      const comps = workspace.componentManager?.getAllComponents() || [];
      setPortCount(comps.filter(isPortComponent).length);
    };
    syncPorts();
    const unsubs = [
      workspace.addEventListener('componentAdded' as any, syncPorts),
      workspace.addEventListener('componentRemoved' as any, syncPorts),
      workspace.addEventListener('stateRestore' as any, syncPorts),
    ];
    return () => {
      unsubs.forEach((u) => typeof u === 'function' && u());
    };
  }, [workspace]);

  // Reload custom ICs when list changes anywhere in the app
  useEffect(() => {
    return subscribeCustomIcsChanged(() => setRefreshTick((t) => t + 1));
  }, []);

  // Fetch My ICs or Community ICs when those tabs are active
  useEffect(() => {
    if (activeTab !== 'my_ics' && activeTab !== 'community') return;
    let cancelled = false;
    setCustomLoading(true);
    setOfflineNote(null);
    const scope = activeTab === 'my_ics' ? 'mine' : communityFilter;
    listCustomIcs(scope, searchQuery)
      .then((res) => {
        if (cancelled) return;
        setCustomItems(res.items);
        setOfflineNote(res.offlineNote || null);
      })
      .catch(() => {
        if (cancelled) return;
        setCustomItems([]);
        setOfflineNote('Unable to load custom ICs right now.');
      })
      .finally(() => {
        if (!cancelled) setCustomLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, communityFilter, searchQuery, refreshTick]);

  // Check if there are any components matched
  const totalMatched = Object.values(groupedComponents).reduce((acc, list) => acc + list.length, 0);

  // Resolve Favorite and Recent definitions (excluding internal auto-created wire_junction)
  const favoriteDefs = components.filter(c => c.id !== 'wire_junction' && favorites.includes(c.id));
  const recentDefs = components.filter(c => c.id !== 'wire_junction' && recents.includes(c.id));

  const handlePlaceCustomIc = (ic: CustomIcDefinition) => {
    try {
      registerCustomIcInRegistry(registry, ic);
      selectTool(currentTool === ic.id ? null : ic.id);
    } catch {
      setActionMsg('Failed to register IC in workspace.');
    }
  };

  const handleDragStartCustomIc = (e: React.DragEvent<HTMLDivElement>, ic: CustomIcDefinition) => {
    try {
      registerCustomIcInRegistry(registry, ic);
      e.dataTransfer.setData('text/plain', ic.id);
      e.dataTransfer.effectAllowed = 'copy';
    } catch {
      // ignore drag errors
    }
  };

  const currentAuthorId = getCurrentAuthorId();
  const currentAuthorName = getCurrentAuthorName();

  const handleFork = async (ic: CustomIcDefinition) => {
    if (!canForkCustomIc(ic, currentAuthorId, currentAuthorName)) {
      setActionMsg('Protected Black-Box IC: locked ICs cannot be forked.');
      return;
    }
    setForkingId(ic.id);
    setActionMsg(null);
    try {
      const res = await forkCustomIc(ic, registry);
      setActionMsg(
        res.savedTo === 'backend'
          ? `Forked "${res.ic.displayName}" to My ICs.`
          : `Forked "${res.ic.displayName}" locally to My ICs.`
      );
      setActiveTab('my_ics');
    } catch (err: any) {
      setActionMsg(err?.message || 'Could not fork this custom IC.');
    } finally {
      setForkingId(null);
    }
  };

  const handleDeleteLocal = (ic: CustomIcDefinition) => {
    deleteLocalCustomIc(ic.id, registry);
    if (currentTool === ic.id) selectTool(null);
    setActionMsg(`Removed "${ic.displayName}".`);
  };

  const handleToggleStar = async (ic: CustomIcDefinition) => {
    if (starringId === ic.id) return;
    const prevStarred = Boolean(ic.isStarred);
    const prevCount = Number(ic.starsCount ?? 0);
    const nextStarred = !prevStarred;
    const nextCount = Math.max(0, prevCount + (nextStarred ? 1 : -1));

    setStarringId(ic.id);
    setCustomItems((prev) =>
      prev.map((item) =>
        item.id === ic.id ? { ...item, isStarred: nextStarred, starsCount: nextCount } : item
      )
    );

    try {
      const res = await starCustomIc(ic.id, nextStarred);
      setCustomItems((prev) =>
        prev.map((item) =>
          item.id === ic.id ? { ...item, isStarred: res.starred, starsCount: res.starsCount } : item
        )
      );
    } catch {
      setCustomItems((prev) =>
        prev.map((item) =>
          item.id === ic.id ? { ...item, isStarred: prevStarred, starsCount: prevCount } : item
        )
      );
      setActionMsg('Could not update star (community server unreachable).');
    } finally {
      setStarringId(null);
    }
  };

  const handlePeek = async (ic: CustomIcDefinition) => {
    if (!canPeekCustomIc(ic, currentAuthorId, currentAuthorName)) {
      setActionMsg('Protected Black-Box IC: internal schematic cannot be inspected.');
      return;
    }
    setPeekingId(ic.id);
    setActionMsg(null);
    try {
      const hydrated = ic.internal ? ic : await fetchCustomIcInternals(ic);
      setPeekFrame({
        instanceId: hydrated.id,
        label: formatXRayBreadcrumbLabel(hydrated.displayName || ic.displayName, undefined, hydrated.id),
        icDef: hydrated,
        metricPrefix: `${hydrated.id}__`,
      });
    } catch (err: any) {
      setActionMsg(err?.message || 'Internal schematic unavailable for this Custom IC.');
    } finally {
      setPeekingId(null);
    }
  };

  const handlePublishToCommunity = async (
    ic: CustomIcDefinition,
    visibility: 'public_open' | 'public_locked'
  ) => {
    setPublishingId(ic.id);
    setActionMsg(null);
    try {
      const res = await publishExistingCustomIc(ic, visibility, registry);
      setPublishMenuId(null);
      setShowCommunityShareDrawer(false);
      setActionMsg(
        res.savedTo === 'backend'
          ? `Published "${res.ic.displayName}" to Community (${visibility === 'public_locked' ? 'Locked' : 'Open'}).`
          : `Saved "${res.ic.displayName}" as ${visibility === 'public_locked' ? 'Locked' : 'Open'} locally (community server unreachable).`
      );
      setRefreshTick((t) => t + 1);
    } catch (err: any) {
      setActionMsg(err?.message || 'Could not publish this Custom IC.');
    } finally {
      setPublishingId(null);
    }
  };

  const handleTriggerImport = (vis: 'private' | 'public_open') => {
    importTargetVisRef.current = vis;
    importInputRef.current?.click();
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setActionMsg(null);
    try {
      const text = await file.text();
      const res = await importCustomIcJson(text, registry, importTargetVisRef.current);
      setActionMsg(
        res.imported.length === 1
          ? `Imported "${res.imported[0].displayName}" into ${importTargetVisRef.current === 'public_open' ? 'Community' : 'My ICs'}.`
          : `Imported ${res.imported.length} Custom ICs.`
      );
      setRefreshTick((t) => t + 1);
    } catch (err: any) {
      setActionMsg(err?.message || 'Failed to import Custom IC JSON.');
    }
  };

  const handleExportIc = async (ic: CustomIcDefinition) => {
    try {
      const hydrated = ic.internal ? ic : await fetchCustomIcInternals(ic).catch(() => ic);
      const blob = new Blob([JSON.stringify(hydrated, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${ic.displayName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'custom-ic'}.custom-ic.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setActionMsg(`Exported "${ic.displayName}" JSON.`);
    } catch {
      setActionMsg('Unable to export this IC (internal schematic is locked).');
    }
  };

  const handleOpenCommunityPublish = async () => {
    if (portCount > 0) {
      workspace.emit('openPackageAsIc' as any, { visibility: 'public_open' });
      return;
    }
    const nextOpen = !showCommunityShareDrawer;
    setShowCommunityShareDrawer(nextOpen);
    if (nextOpen) {
      try {
        const res = await listCustomIcs('mine', '');
        setMyPrivateIcsForShare(res.items.filter((i) => i.visibility === 'private'));
      } catch {
        setMyPrivateIcsForShare([]);
      }
    }
  };

  const renderCustomIcList = (isCommunity: boolean) => (
    <div className="flex flex-col gap-2">
      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => void handleImportFileChange(e)}
      />

      <div className="flex flex-wrap items-center justify-between gap-1.5 px-0.5">
        <span className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-slate-400">
          {isCommunity ? 'Community Library' : 'My Custom ICs'}
        </span>
        <div className="flex items-center gap-1">
          {!isCommunity ? (
            <>
              <button
                type="button"
                data-testid="add-port-btn"
                onClick={() => selectTool(currentTool === 'port' ? null : 'port')}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[9.5px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  currentTool === 'port'
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : 'bg-[#11192b] hover:bg-[#19253f] border-[#22304a] text-slate-200'
                }`}
                title="Place Port pin (IN / OUT / BIDIR) onto your schematic"
              >
                <Plus className="w-3 h-3 text-emerald-400" />
                Port
              </button>
              <button
                type="button"
                data-testid="package-ic-btn"
                onClick={() => workspace.emit('openPackageAsIc' as any, { visibility: 'private' })}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-300 text-[9.5px] font-semibold cursor-pointer transition-colors whitespace-nowrap"
                title={portCount > 0 ? 'Package current circuit ports as a reusable IC' : 'Create or package a Custom IC'}
              >
                <Package className="w-3 h-3" />
                New IC
              </button>
              <button
                type="button"
                data-testid="import-ic-btn"
                onClick={() => handleTriggerImport('private')}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#11192b] hover:bg-[#19253f] border border-[#22304a] text-slate-300 hover:text-white text-[9.5px] font-semibold cursor-pointer transition-colors whitespace-nowrap"
                title="Import Custom IC (.json)"
              >
                <Upload className="w-3 h-3" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                data-testid="publish-community-ic-btn"
                onClick={() => void handleOpenCommunityPublish()}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-300 text-[9.5px] font-semibold cursor-pointer transition-colors whitespace-nowrap"
                title="Publish a Custom IC to the Community Library"
              >
                <Globe className="w-3 h-3" />
                Publish IC
              </button>
              <button
                type="button"
                data-testid="import-community-ic-btn"
                onClick={() => handleTriggerImport('public_open')}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#11192b] hover:bg-[#19253f] border border-[#22304a] text-slate-300 hover:text-white text-[9.5px] font-semibold cursor-pointer transition-colors whitespace-nowrap"
                title="Import & Publish Custom IC (.json)"
              >
                <Upload className="w-3 h-3" />
              </button>
            </>
          )}
        </div>
      </div>

      {isCommunity && showCommunityShareDrawer && (
        <div className="rounded-lg border border-sky-400/30 bg-[#0b1324] p-2.5 flex flex-col gap-2">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-sky-300">
            <span>Share IC to Community</span>
            <button
              type="button"
              onClick={() => setShowCommunityShareDrawer(false)}
              className="text-slate-400 hover:text-white bg-transparent border-none cursor-pointer text-xs"
            >
              ×
            </button>
          </div>
          {myPrivateIcsForShare.length > 0 && (
            <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
              {myPrivateIcsForShare.map((priv) => (
                <div
                  key={priv.id}
                  className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded bg-[#070c17] border border-[#1a2640]"
                >
                  <span className="text-[10.5px] font-semibold text-slate-200 truncate">{priv.displayName}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={publishingId === priv.id}
                      onClick={() => void handlePublishToCommunity(priv, 'public_open')}
                      className="px-1.5 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-300 text-[9.5px] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      disabled={publishingId === priv.id}
                      onClick={() => void handlePublishToCommunity(priv, 'public_locked')}
                      className="px-1.5 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-300 text-[9.5px] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Locked
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => workspace.emit('openPackageAsIc' as any, { visibility: 'public_open' })}
              className="flex-1 h-7 px-2 rounded bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 text-[10px] font-semibold cursor-pointer whitespace-nowrap"
            >
              Package Canvas
            </button>
            <button
              type="button"
              onClick={() => {
                setShowCommunityShareDrawer(false);
                selectTool('port');
              }}
              className="flex-1 h-7 px-2 rounded bg-[#11192b] hover:bg-[#19253f] border border-[#22304a] text-slate-200 text-[10px] font-semibold cursor-pointer whitespace-nowrap"
            >
              + Place Port Pin
            </button>
          </div>
        </div>
      )}

      {isCommunity && (
        <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#060a13] border border-[#182235]">
          <button
            type="button"
            onClick={() => setCommunityFilter('public')}
            className={`h-6 rounded-md text-[10px] font-bold uppercase tracking-wider cursor-pointer border-none transition-colors whitespace-nowrap ${
              communityFilter === 'public'
                ? 'bg-[#162038] text-sky-300'
                : 'bg-transparent text-slate-400 hover:text-white'
            }`}
          >
            All Public
          </button>
          <button
            type="button"
            onClick={() => setCommunityFilter('starred')}
            className={`h-6 rounded-md text-[10px] font-bold uppercase tracking-wider cursor-pointer border-none transition-colors whitespace-nowrap inline-flex items-center justify-center gap-1 ${
              communityFilter === 'starred'
                ? 'bg-[#162038] text-amber-300'
                : 'bg-transparent text-slate-400 hover:text-white'
            }`}
          >
            <Star className="w-2.5 h-2.5" /> Starred
          </button>
        </div>
      )}

      {actionMsg && (
        <div className="px-2 py-1.5 rounded-md bg-sky-500/10 border border-sky-400/25 text-[10.5px] text-sky-200">
          {actionMsg}
        </div>
      )}

      {offlineNote && (
        <div className="px-2 py-1.5 rounded-md bg-amber-500/10 border border-amber-400/25 text-[10px] text-amber-200 leading-snug">
          {offlineNote}
        </div>
      )}

      {customLoading ? (
        <div className="py-6 text-center text-[11px] text-slate-500">Loading custom ICs...</div>
      ) : customItems.length === 0 ? (
        <div className="py-3.5 px-2.5 rounded-lg bg-[#0d1424]/70 border border-[#182235] text-[11px] text-slate-400 leading-relaxed flex flex-col gap-2.5">
          <span>
            {isCommunity
              ? communityFilter === 'starred'
                ? 'No starred community ICs yet. Click the star icon on any community chip to save it here.'
                : 'No published community ICs are available yet. Publish one of your ICs or package your current circuit.'
              : 'No custom ICs saved yet. Place Port pins on your schematic and package it into a reusable chip, or import a .json IC.'}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {!isCommunity ? (
              <>
                <button
                  type="button"
                  onClick={() => selectTool('port')}
                  className="flex-1 h-7 px-2 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                >
                  + Add Port Pin
                </button>
                <button
                  type="button"
                  onClick={() => workspace.emit('openPackageAsIc' as any, { visibility: 'private' })}
                  className="flex-1 h-7 px-2 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                >
                  Package IC
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void handleOpenCommunityPublish()}
                className="flex-1 h-7 px-2 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 text-[10px] font-semibold cursor-pointer whitespace-nowrap"
              >
                Publish IC to Community
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {customItems.map((ic) => {
            const thumbSvg = buildIcThumbnailSvg(customPortsToRawIcPins(ic.ports), ic.id, ic.displayName);
            const isSelected = currentTool === ic.id;
            const isLocked = ic.visibility === 'public_locked';
            const peekAllowed = canPeekCustomIc(ic, currentAuthorId, currentAuthorName);
            const forkAllowed = canForkCustomIc(ic, currentAuthorId, currentAuthorName);
            return (
              <div
                key={`${ic.id}-v${ic.version}`}
                draggable
                onDragStart={(e) => handleDragStartCustomIc(e, ic)}
                className={`rounded-lg border p-2 bg-[#0d1424] transition-colors flex flex-col gap-1.5 ${
                  isSelected
                    ? 'border-sky-400 bg-sky-500/10'
                    : 'border-[#1d2840] hover:border-slate-500/70'
                }`}
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => handlePlaceCustomIc(ic)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handlePlaceCustomIc(ic);
                    }
                  }}
                  className="flex items-center gap-2 cursor-pointer"
                  title="Click or drag onto canvas to place"
                >
                  <div
                    className="w-[74px] h-[42px] shrink-0 rounded bg-[#070c16] border border-[#182235] flex items-center justify-center text-slate-300 overflow-hidden [&>svg]:w-full [&>svg]:h-full"
                    dangerouslySetInnerHTML={{ __html: thumbSvg }}
                  />
                  <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="text-[11px] font-semibold text-slate-100 truncate">
                        {ic.displayName}
                      </span>
                      {ic.verified && (
                        <span title="Verified subcircuit" className="inline-flex shrink-0">
                          <ShieldCheck
                            className="w-3 h-3 text-emerald-400"
                            aria-label="Verified subcircuit"
                          />
                        </span>
                      )}
                      {isLocked && (
                        <span title="Protected Black-Box IC" className="inline-flex shrink-0">
                          <Lock
                            className="w-3 h-3 text-amber-400"
                            aria-label="Protected Black-Box IC"
                          />
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-[9.5px] text-slate-400 truncate">
                      <span className="truncate">{ic.author || 'Unknown'}</span>
                      <span>·</span>
                      <span className="font-mono shrink-0">{`${ic.ports.length}p`}</span>
                      {ic.visibility === 'public_open' ? (
                        <Globe className="w-2.5 h-2.5 text-emerald-400 shrink-0" aria-label="Public Open" />
                      ) : ic.visibility === 'public_locked' ? (
                        <span className="text-amber-300 font-semibold shrink-0">Locked</span>
                      ) : (
                        <Lock className="w-2.5 h-2.5 text-slate-500 shrink-0" aria-label="Private" />
                      )}
                    </div>
                  </div>
                  {isCommunity && (
                    <button
                      type="button"
                      disabled={starringId === ic.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleToggleStar(ic);
                      }}
                      title={ic.isStarred ? 'Unstar IC' : 'Star IC'}
                      aria-label={`Star ${ic.displayName}`}
                      className={`shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9.5px] font-mono cursor-pointer transition-colors ${
                        ic.isStarred
                          ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                          : 'bg-[#080d18] border-[#1f2c46] text-slate-400 hover:text-amber-300'
                      }`}
                    >
                      <Star className={`w-2.5 h-2.5 ${ic.isStarred ? 'fill-amber-300' : ''}`} />
                      <span>{ic.starsCount ?? 0}</span>
                    </button>
                  )}
                </div>

                {ic.description && (
                  <p className="text-[10px] text-slate-400 line-clamp-2 leading-snug m-0">
                    {ic.description}
                  </p>
                )}

                {isLocked && !peekAllowed && (
                  <div className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-400/25 text-[9.5px] text-amber-200 flex items-center gap-1">
                    <Lock className="w-2.5 h-2.5 shrink-0" />
                    <span>Protected Black-Box IC</span>
                  </div>
                )}

                <div className="flex items-center gap-1 pt-0.5 border-t border-[#182235]">
                  <button
                    type="button"
                    disabled={!peekAllowed || peekingId === ic.id}
                    onClick={() => void handlePeek(ic)}
                    title={peekAllowed ? 'Peek Inside (Read-Only Schematic)' : 'Protected Black-Box IC'}
                    className="flex-1 inline-flex items-center justify-center gap-1 h-6 rounded bg-[#131d31] hover:bg-[#1b2842] disabled:opacity-40 disabled:cursor-not-allowed text-slate-200 text-[9.5px] font-semibold border border-[#24324c] cursor-pointer transition-colors"
                  >
                    <Eye className="w-3 h-3 text-sky-400" />
                    {peekingId === ic.id ? 'Loading...' : 'Peek'}
                  </button>
                  {isCommunity ? (
                    <button
                      type="button"
                      disabled={!forkAllowed || forkingId === ic.id}
                      onClick={() => void handleFork(ic)}
                      title={forkAllowed ? 'Fork to My ICs' : 'Protected Black-Box IC'}
                      className="flex-1 inline-flex items-center justify-center gap-1 h-6 rounded bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-40 disabled:cursor-not-allowed text-sky-200 text-[9.5px] font-semibold border border-sky-400/30 cursor-pointer transition-colors"
                    >
                      <GitFork className="w-3 h-3" />
                      {forkingId === ic.id ? 'Forking...' : 'Fork'}
                    </button>
                  ) : (
                    <>
                      {ic.visibility === 'private' && (
                        <button
                          type="button"
                          onClick={() => setPublishMenuId((prev) => (prev === ic.id ? null : ic.id))}
                          title="Publish to Community Library"
                          className="flex-1 inline-flex items-center justify-center gap-1 h-6 rounded bg-emerald-500/12 hover:bg-emerald-500/22 text-emerald-300 text-[9.5px] font-semibold border border-emerald-400/30 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <Share2 className="w-3 h-3" />
                          Publish
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleExportIc(ic)}
                        title="Export Custom IC JSON"
                        aria-label={`Export ${ic.displayName}`}
                        className="w-7 inline-flex items-center justify-center h-6 rounded bg-transparent hover:bg-sky-500/15 text-slate-400 hover:text-sky-300 border border-transparent hover:border-sky-400/30 cursor-pointer transition-colors"
                      >
                        <Download className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteLocal(ic)}
                        title="Delete custom IC"
                        aria-label={`Delete ${ic.displayName}`}
                        className="w-7 inline-flex items-center justify-center h-6 rounded bg-transparent hover:bg-rose-500/15 text-slate-400 hover:text-rose-300 border border-transparent hover:border-rose-400/30 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </>
                  )}
                </div>

                {!isCommunity && publishMenuId === ic.id && (
                  <div className="flex items-center gap-1 pt-1 border-t border-[#182235]">
                    <button
                      type="button"
                      disabled={publishingId === ic.id}
                      onClick={() => void handlePublishToCommunity(ic, 'public_open')}
                      className="flex-1 h-6 px-1.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-200 text-[9.5px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Globe className="w-2.5 h-2.5" />
                      Share Open
                    </button>
                    <button
                      type="button"
                      disabled={publishingId === ic.id}
                      onClick={() => void handlePublishToCommunity(ic, 'public_locked')}
                      className="flex-1 h-6 px-1.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-200 text-[9.5px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <ShieldAlert className="w-2.5 h-2.5" />
                      Black-Box
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const showCustomTab = activeTab === 'my_ics' || activeTab === 'community';

  return (
    <div
      className={`flex flex-col h-full bg-[#090e1a] ${
        side === 'right' ? 'border-l' : 'border-r'
      } border-[#1d2840] select-none text-slate-100 font-sans`}
    >
      {/* Active Placement Tool Indicator */}
      {currentTool && (
        <div className="px-2.5 py-1.5 bg-[#0e1b2d] border-b border-[#182235] flex items-center justify-between text-[11px] text-cyan-300 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sparkles className="w-3.5 h-3.5 shrink-0 animate-pulse text-emerald-400" />
            <span className="truncate">
              Placing: <strong className="font-semibold text-white">{registry.getComponent(currentTool)?.displayName || currentTool}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => selectTool(null)}
            className="text-slate-400 hover:text-rose-400 p-0.5 rounded hover:bg-rose-500/10 transition-colors bg-transparent border-none cursor-pointer"
            title="Cancel Placement Tool"
          >
            <XCircle className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search & Compact 2-Row Segmented Filter */}
      <div className="p-2.5 border-b border-[#182235] flex flex-col gap-2 shrink-0 bg-[#080c17]">
        <SearchBox value={searchQuery} onChange={setSearchQuery} />
        <div className="flex flex-col gap-1">
          <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#060a13] border border-[#182235]">
            {(
              [
                { id: 'repository', label: 'All' },
                { id: 'starred', label: 'Starred' },
                { id: 'recent', label: 'Recent' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`h-6 rounded-md text-[10px] font-bold uppercase tracking-wider cursor-pointer border-none transition-colors ${
                  activeTab === tab.id
                    ? 'bg-[#162038] text-cyan-300'
                    : 'bg-transparent text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#060a13] border border-[#182235]">
            {(
              [
                { id: 'my_ics', label: 'My ICs' },
                { id: 'community', label: 'Community' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`h-6 rounded-md text-[10px] font-bold uppercase tracking-wider cursor-pointer border-none transition-colors ${
                  activeTab === tab.id
                    ? 'bg-[#162038] text-sky-300'
                    : 'bg-transparent text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Component Grid List */}
      <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-3 scrollbar-thin">
        {showCustomTab ? (
          renderCustomIcList(activeTab === 'community')
        ) : searchQuery.trim() === '' ? (
          <>
            {activeTab === 'starred' && (
              <div className="flex flex-col gap-1.5">
                <span className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-slate-400 px-1">
                  Starred Favorites
                </span>
                {favoriteDefs.length === 0 ? (
                  <div className="py-3 px-2 text-[11px] text-slate-500">
                    No starred components yet. Hover any component to star it.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5">
                    {favoriteDefs.map(comp => (
                      <ComponentCard
                        key={`fav-${comp.id}`}
                        definition={comp}
                        isSelected={currentTool === comp.id}
                        onSelect={() => selectTool(currentTool === comp.id ? null : comp.id)}
                        isFavorited={true}
                        onToggleFavorite={() => toggleFavorite(comp.id)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'recent' && (
              <div className="flex flex-col gap-1.5">
                <span className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-slate-400 px-1">
                  Recently Used
                </span>
                {recentDefs.length === 0 ? (
                  <div className="py-3 px-2 text-[11px] text-slate-500">
                    Recent components appear here after placement.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5">
                    {recentDefs.map(comp => (
                      <ComponentCard
                        key={`rec-${comp.id}`}
                        definition={comp}
                        isSelected={currentTool === comp.id}
                        onSelect={() => selectTool(currentTool === comp.id ? null : comp.id)}
                        isFavorited={favorites.includes(comp.id)}
                        onToggleFavorite={() => toggleFavorite(comp.id)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'repository' && (
              <>
                {totalMatched === 0 && catalogState.status === 'loading' && (
                  <div
                    className="flex flex-col gap-3"
                    data-testid="catalog-loading-section"
                    aria-busy="true"
                    aria-label="Loading component catalog"
                  >
                    {[0, 1, 2].map((sectionIdx) => (
                      <div key={sectionIdx} className="flex flex-col gap-1.5 animate-pulse">
                        <div className="h-3 w-20 rounded bg-[#162038] mx-1" />
                        <div className="grid grid-cols-2 gap-1.5">
                          {[0, 1, 2, 3].map((cardIdx) => (
                            <div
                              key={cardIdx}
                              className="h-16 rounded-lg border border-[#182235] bg-[#0d1424] p-2 flex flex-col items-center justify-center gap-2"
                            >
                              <div className="h-6 w-10 rounded bg-[#162038]" />
                              <div className="h-2 w-14 rounded bg-[#162038]" />
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {totalMatched === 0 && catalogState.status === 'offline' && (
                  <div
                    className="flex flex-col items-center justify-center text-center gap-3 rounded-lg border border-amber-500/30 bg-[#0d1424] p-4 my-1"
                    data-testid="catalog-offline-section"
                  >
                    <WifiOff className="w-6 h-6 text-amber-400 shrink-0" />
                    <div className="flex flex-col gap-1">
                      <span className="text-[11.5px] font-semibold text-amber-200">
                        Catalog Unavailable
                      </span>
                      <span className="text-[10.5px] text-slate-400 leading-relaxed">
                        {catalogState.lastError
                          ? `Could not reach the catalog server (${catalogState.lastError}).`
                          : 'Could not reach the catalog server. Check your connection and try again.'}
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid="catalog-retry-btn"
                      onClick={() => void retryLoadCatalog(registry)}
                      className="w-full h-8 px-3 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Retry
                    </button>
                  </div>
                )}

                {totalMatched === 0 && catalogState.status !== 'offline' && catalogState.status !== 'loading' && (
                  <div className="flex flex-col items-center justify-center p-6 text-center select-none">
                    <Info className="w-6 h-6 text-slate-600 mb-2" />
                    <span className="text-[11px] text-slate-500">
                      No components available.
                    </span>
                  </div>
                )}

                {totalMatched > 0 &&
                  categories.map(cat => (
                    <CategorySection
                      key={cat.id}
                      category={cat}
                      components={groupedComponents[cat.id] || []}
                      isCollapsed={collapsedCategories[cat.id] === true}
                      onToggle={() => toggleCategory(cat.id)}
                      currentTool={currentTool}
                      onSelectComponent={selectTool}
                      favorites={favorites}
                      onToggleFavorite={toggleFavorite}
                    />
                  ))}
              </>
            )}
          </>
        ) : (
          <div className="flex flex-col gap-3">
            {totalMatched === 0 ? (
              <div className="flex flex-col items-center justify-center p-6 text-center select-none">
                <Info className="w-6 h-6 text-slate-600 mb-2" />
                <span className="text-[11px] text-slate-500">
                  No components matched search query.
                </span>
              </div>
            ) : (
              categories.map(cat => (
                <CategorySection
                  key={cat.id}
                  category={cat}
                  components={groupedComponents[cat.id] || []}
                  isCollapsed={false}
                  onToggle={() => toggleCategory(cat.id)}
                  currentTool={currentTool}
                  onSelectComponent={selectTool}
                  favorites={favorites}
                  onToggleFavorite={toggleFavorite}
                />
              ))
            )}
          </div>
        )}
      </div>

      {peekFrame && (
        <CustomIcXRayModal
          rootFrame={peekFrame}
          registry={registry}
          simulationSummary={(workspace as any).simulationSummary}
          onClose={() => setPeekFrame(null)}
        />
      )}
    </div>
  );
};

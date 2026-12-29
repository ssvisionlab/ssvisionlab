import React, { useState } from 'react';
import { Workspace } from '../../../editor/workspace/Workspace';
import { useComponentLibrary } from './useComponentLibrary';
import { SearchBox } from './SearchBox';
import { CategorySection } from './CategorySection';
import { ComponentCard } from './ComponentCard';
import { Info, XCircle, Plus, X, Sparkles } from 'lucide-react';
import { ComponentRegistry } from '../../../electronics/component/ComponentRegistry';

interface ComponentLibraryProps {
  readonly workspace: Workspace;
  readonly registry: ComponentRegistry;
  readonly onClose?: () => void;
}

export const ComponentLibrary: React.FC<ComponentLibraryProps> = ({ workspace, registry, onClose }) => {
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

  const [activeTab, setActiveTab] = useState<'repository' | 'starred' | 'recent'>('repository');

  // Check if there are any components matched
  const totalMatched = Object.values(groupedComponents).reduce((acc, list) => acc + list.length, 0);

  // Resolve Favorite and Recent definitions
  const favoriteDefs = components.filter(c => favorites.includes(c.id));
  const recentDefs = components.filter(c => recents.includes(c.id));

  return (
    <div className="flex flex-col h-full bg-[#090e1a] border-r border-[#1d2840] select-none text-slate-100 font-sans">
      {/* Header matching FPGA / Digital Twin sidebar */}
      <div className="h-10 px-3 border-b border-[#182235] flex items-center justify-between gap-2 shrink-0 bg-[#0b111e]">
        <div className="flex items-center gap-1.5 min-w-0">
          <Plus className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-100 truncate">
            Components
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close parts library"
            className="w-9 h-9 md:w-7 md:h-7 rounded-lg hover:bg-[#19233a] text-slate-400 hover:text-white flex items-center justify-center bg-transparent border-none cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Active Placement Tool Indicator */}
      {currentTool && (
        <div className="px-2.5 py-1.5 bg-[#0e1b2d] border-b border-[#182235] flex items-center justify-between text-[11px] text-cyan-300 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sparkles className="w-3.5 h-3.5 shrink-0 animate-pulse text-emerald-400" />
            <span className="truncate">
              Placing: <strong className="font-semibold text-white">{currentTool.toUpperCase()}</strong>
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

      {/* Search & Segmented Filter */}
      <div className="p-2.5 border-b border-[#182235] flex flex-col gap-2 shrink-0 bg-[#080c17]">
        <SearchBox value={searchQuery} onChange={setSearchQuery} />
        {searchQuery.trim() === '' && (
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
                className={`h-7 md:h-6 rounded-md text-[10px] font-bold uppercase tracking-wider cursor-pointer border-none transition-colors ${
                  activeTab === tab.id
                    ? 'bg-[#162038] text-cyan-300'
                    : 'bg-transparent text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Component Grid List */}
      <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-3 scrollbar-thin">
        {searchQuery.trim() === '' ? (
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
              totalMatched === 0 ? (
                <div className="flex flex-col items-center justify-center p-6 text-center select-none">
                  <Info className="w-6 h-6 text-slate-600 mb-2" />
                  <span className="text-[11px] text-slate-500">
                    No components available.
                  </span>
                </div>
              ) : (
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
                ))
              )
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
    </div>
  );
};

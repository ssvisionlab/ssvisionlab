import React, { useState } from 'react';
import { Workspace } from '../../../editor/workspace/Workspace';
import { useComponentLibrary } from './useComponentLibrary';
import { SearchBox } from './SearchBox';
import { CategorySection } from './CategorySection';
import { ComponentCard } from './ComponentCard';
import { Info, XCircle, Star, History, Cpu, Sparkles } from 'lucide-react';
import { ComponentRegistry } from '../../../electronics/component/ComponentRegistry';

interface ComponentLibraryProps {
  readonly workspace: Workspace;
  readonly registry: ComponentRegistry;
}

export const ComponentLibrary: React.FC<ComponentLibraryProps> = ({ workspace, registry }) => {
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

  const [activeTab, setActiveTab] = useState<'starred' | 'recent' | 'repository'>('repository');

  // Check if there are any components matched
  const totalMatched = Object.values(groupedComponents).reduce((acc, list) => acc + list.length, 0);

  // Resolve Favorite and Recent definitions
  const favoriteDefs = components.filter(c => favorites.includes(c.id));
  const recentDefs = components.filter(c => recents.includes(c.id));

  return (
    <div className="flex flex-col h-full bg-[#0f172a] border-r border-[#1e293b] select-none text-slate-300 font-sans">
      
      {/* CAD-Style Header */}
      <div className="p-3 border-b border-[#1e293b] flex flex-col gap-1.5 shrink-0 bg-[#0b0f19]">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Cpu className="w-4 h-4 text-cyan-400" />
            <h3 className="text-[11px] font-bold text-slate-200 uppercase tracking-wider font-mono">
              Component Browser
            </h3>
          </div>
          <span className="text-[8.5px] font-mono text-cyan-500 bg-cyan-950/40 px-1.5 py-0.5 rounded border border-cyan-500/20 uppercase tracking-tight">
            CAD Lib
          </span>
        </div>
        <p className="text-[10px] text-slate-500 leading-normal">
          Search, star, or drag modules directly onto the active canvas
        </p>
      </div>

      {/* Active Placement Tool Indicator */}
      {currentTool && (
        <div className="px-3 py-2 bg-cyan-950/30 border-b border-cyan-800/30 flex items-center justify-between text-[11px] text-cyan-400 shrink-0">
          <div className="flex items-center space-x-2 min-w-0">
            <Sparkles className="w-3.5 h-3.5 shrink-0 animate-pulse text-cyan-400" />
            <span className="truncate">
              Placement Tool: <strong className="font-semibold text-slate-100">{currentTool.toUpperCase()}</strong>
            </span>
          </div>
          <button
            onClick={() => selectTool(null)}
            className="text-cyan-400 hover:text-rose-400 p-0.5 rounded hover:bg-rose-500/10 transition-colors"
            title="Cancel Placement Tool"
          >
            <XCircle className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search Input Box */}
      <div className="p-2.5 shrink-0 bg-[#0f172a] flex flex-col gap-2">
        <SearchBox value={searchQuery} onChange={setSearchQuery} />
      </div>

      {/* CAD Tab Bar / Button Group on the same line */}
      {searchQuery.trim() === '' && (
        <div className="px-2.5 pb-2 border-b border-[#1e293b]/50 shrink-0 bg-[#0f172a] flex items-center">
          <div className="grid grid-cols-3 gap-1 w-full bg-[#070a13] p-0.5 rounded border border-[#1e293b]/60">
            <button
              onClick={() => setActiveTab('starred')}
              className={`py-1 px-1.5 text-[10px] font-bold font-mono rounded flex items-center justify-center space-x-1 transition-all cursor-pointer border-none ${
                activeTab === 'starred'
                  ? 'bg-cyan-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-[#1e293b]/40 bg-transparent'
              }`}
              title="Starred Favorites"
            >
              <Star className={`w-3 h-3 ${activeTab === 'starred' ? 'fill-current text-white' : 'text-amber-500'}`} />
              <span>Starred</span>
            </button>
            
            <button
              onClick={() => setActiveTab('recent')}
              className={`py-1 px-1.5 text-[10px] font-bold font-mono rounded flex items-center justify-center space-x-1 transition-all cursor-pointer border-none ${
                activeTab === 'recent'
                  ? 'bg-cyan-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-[#1e293b]/40 bg-transparent'
              }`}
              title="Recently Used"
            >
              <History className={`w-3 h-3 ${activeTab === 'recent' ? 'text-white' : 'text-emerald-400'}`} />
              <span>Recent</span>
            </button>
            
            <button
              onClick={() => setActiveTab('repository')}
              className={`py-1 px-1.5 text-[10px] font-bold font-mono rounded flex items-center justify-center space-x-1 transition-all cursor-pointer border-none ${
                activeTab === 'repository'
                  ? 'bg-cyan-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-[#1e293b]/40 bg-transparent'
              }`}
              title="Module Repository"
            >
              <Cpu className={`w-3 h-3 ${activeTab === 'repository' ? 'text-white' : 'text-cyan-450'}`} />
              <span>Modules</span>
            </button>
          </div>
        </div>
      )}

      {/* Unified Tree View */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-3.5 scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent">
        
        {/* Only show categories when not searching, or show search results directly */}
        {searchQuery.trim() === '' ? (
          <>
            {/* FAVORITES TAB CONTENT */}
            {activeTab === 'starred' && (
              <div className="flex flex-col space-y-1">
                <div className="px-1.5 pb-1 text-[9px] font-bold uppercase tracking-widest text-slate-500 font-mono">
                  Starred Favorites
                </div>
                <div className="pl-2 flex flex-col space-y-0.5 border-l border-[#1e293b]/40">
                  {favoriteDefs.length === 0 ? (
                    <div className="py-2.5 px-2 text-[10px] text-slate-600 italic font-mono">
                      No starred components. Star components in the modules repository view for quick access.
                    </div>
                  ) : (
                    favoriteDefs.map(comp => (
                      <ComponentCard
                        key={`fav-${comp.id}`}
                        definition={comp}
                        isSelected={currentTool === comp.id}
                        onSelect={() => selectTool(currentTool === comp.id ? null : comp.id)}
                        isFavorited={true}
                        onToggleFavorite={() => toggleFavorite(comp.id)}
                      />
                    ))
                  )}
                </div>
              </div>
            )}

            {/* RECENTLY USED TAB CONTENT */}
            {activeTab === 'recent' && (
              <div className="flex flex-col space-y-1">
                <div className="px-1.5 pb-1 text-[9px] font-bold uppercase tracking-widest text-slate-500 font-mono">
                  Recently Used
                </div>
                <div className="pl-2 flex flex-col space-y-0.5 border-l border-[#1e293b]/40">
                  {recentDefs.length === 0 ? (
                    <div className="py-2.5 px-2 text-[10px] text-slate-600 italic font-mono">
                      Recent modules will appear here when placed.
                    </div>
                  ) : (
                    recentDefs.map(comp => (
                      <ComponentCard
                        key={`rec-${comp.id}`}
                        definition={comp}
                        isSelected={currentTool === comp.id}
                        onSelect={() => selectTool(currentTool === comp.id ? null : comp.id)}
                        isFavorited={favorites.includes(comp.id)}
                        onToggleFavorite={() => toggleFavorite(comp.id)}
                      />
                    ))
                  )}
                </div>
              </div>
            )}

            {/* REGISTRY CATEGORIES TAB CONTENT */}
            {activeTab === 'repository' && (
              <div className="space-y-2">
                <div className="px-1.5 text-[9px] font-bold uppercase tracking-widest text-slate-500 font-mono">
                  Module Repository
                </div>

                {totalMatched === 0 ? (
                  <div className="flex flex-col items-center justify-center p-6 text-center select-none">
                    <Info className="w-6 h-6 text-slate-600 mb-2" />
                    <span className="text-[11px] text-slate-500 font-sans">
                      No components matched search query.
                    </span>
                  </div>
                ) : (
                  categories.map(cat => (
                    <CategorySection
                      key={cat.id}
                      category={cat}
                      components={groupedComponents[cat.id] || []}
                      isCollapsed={collapsedCategories[cat.id] !== false}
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
          </>
        ) : (
          /* SEARCH RESULTS MODE (IGNores tab switching) */
          <div className="space-y-2">
            <div className="px-1.5 text-[9px] font-bold uppercase tracking-widest text-slate-500 font-mono">
              Search Results
            </div>

            {totalMatched === 0 ? (
              <div className="flex flex-col items-center justify-center p-6 text-center select-none">
                <Info className="w-6 h-6 text-slate-600 mb-2" />
                <span className="text-[11px] text-slate-500 font-sans">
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

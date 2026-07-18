import React, { useState, useMemo } from 'react';
import { 
  ChevronDown, 
  ChevronRight, 
  Folder, 
  Search, 
  Star,
  Activity
} from 'lucide-react';
import { useFPGAContextSafe } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { WaveformSignal } from './types';

interface ScopeNode {
  name: string;
  fullName: string;
  subScopes: Map<string, ScopeNode>;
  signals: WaveformSignal[];
}

export const WaveformExplorer: React.FC = () => {
  const context = useFPGAContextSafe();
  if (!context) return null;

  const { 
    waveformSignals: signals, 
    setWaveformSignals: setSignals,
    waveformDurationNs: durationNs
  } = context;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedScopePath, setSelectedScopePath] = useState<string>('');
  const [expandedScopes, setExpandedScopes] = useState<Set<string>>(new Set(['top']));
  const [favorites, setFavorites] = useState<Set<string>>(new Set());

  // Build the hierarchical VCD scope tree
  const scopeTree = useMemo(() => {
    const root: ScopeNode = { name: 'Root', fullName: 'top', subScopes: new Map(), signals: [] };
    signals.forEach(sig => {
      const parts = sig.hierarchy ? sig.hierarchy.split('.') : ['top'];
      let current = root;
      const pathParts: string[] = [];
      
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        pathParts.push(part);
        const fullName = pathParts.join('.');
        
        if (!current.subScopes.has(part)) {
          current.subScopes.set(part, {
            name: part,
            fullName,
            subScopes: new Map(),
            signals: []
          });
        }
        current = current.subScopes.get(part)!;
      }
      current.signals.push(sig);
    });
    return root;
  }, [signals]);

  // Toggle Signal Visibility Checkbox
  const toggleSignalVisibility = (sigName: string) => {
    setSignals(prev => prev.map(s => {
      if (s.name === sigName) {
        return { ...s, expanded: s.expanded === false ? true : false };
      }
      return s;
    }));
  };

  // Add all signals in a scope
  const addAllSignalsInScope = (scope: ScopeNode) => {
    const names = new Set(scope.signals.map(s => s.name));
    setSignals(prev => prev.map(s => {
      if (names.has(s.name) || s.hierarchy === scope.fullName) {
        return { ...s, expanded: true };
      }
      return s;
    }));
  };

  // Toggle Favorites
  const toggleFavorite = (name: string) => {
    setFavorites(prev => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  // Render Scope Hierarchy recursively
  const renderScopeNode = (node: ScopeNode, depth = 0) => {
    const isExpanded = expandedScopes.has(node.fullName);
    const hasChildren = node.subScopes.size > 0 || node.signals.length > 0;

    return (
      <div key={node.fullName} className="select-none">
        <div 
          className="flex items-center gap-1 py-1 px-2 hover:bg-slate-850/60 cursor-pointer rounded text-[11px] font-mono"
          style={{ paddingLeft: `${depth * 10 + 8}px` }}
          onClick={() => {
            setSelectedScopePath(node.fullName);
            setExpandedScopes(prev => {
              const next = new Set(prev);
              if (next.has(node.fullName)) next.delete(node.fullName);
              else next.add(node.fullName);
              return next;
            });
          }}
        >
          {hasChildren ? (
            isExpanded ? <ChevronDown size={11} className="text-slate-500" /> : <ChevronRight size={11} className="text-slate-500" />
          ) : (
            <span className="w-3" />
          )}
          <Folder size={11} className="text-amber-500/80" />
          <span className={selectedScopePath === node.fullName ? 'text-sky-400 font-bold' : 'text-slate-300'}>{node.name}</span>
          <button 
            onClick={(e) => {
              e.stopPropagation();
              addAllSignalsInScope(node);
            }}
            className="ml-auto opacity-0 hover:opacity-100 p-0.5 bg-slate-900 border border-slate-700 rounded text-[8px] text-slate-400 cursor-pointer"
          >
            + Add All
          </button>
        </div>

        {isExpanded && (
          <div className="space-y-0.5">
            {/* Sub-scopes */}
            {Array.from(node.subScopes.values()).map(sub => renderScopeNode(sub, depth + 1))}
            
            {/* Signals in this scope */}
            {node.signals.map((sig, idx) => {
              const isChecked = sig.expanded !== false;
              const isFav = favorites.has(sig.name);
              return (
                <div 
                  key={`${node.fullName}.sig.${sig.name}_${idx}`}
                  className="flex items-center justify-between py-0.5 hover:bg-slate-800/20 rounded text-[10px] font-mono group"
                  style={{ paddingLeft: `${(depth + 1) * 12 + 10}px`, paddingRight: '4px' }}
                >
                  <label className="flex items-center gap-1.5 cursor-pointer truncate flex-1 min-w-0">
                    <input 
                      type="checkbox" 
                      checked={isChecked}
                      onChange={() => toggleSignalVisibility(sig.name)}
                      className="rounded border-slate-700 bg-slate-950 accent-sky-500 cursor-pointer w-3 h-3 shrink-0"
                    />
                    <span className={`truncate text-[10px] ${isChecked ? 'text-slate-200' : 'text-slate-500'}`}>{sig.name}</span>
                  </label>
                  
                  <button 
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavorite(sig.name);
                    }}
                    className="p-0.5 bg-transparent border-none text-slate-500 hover:text-amber-400 cursor-pointer shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Star size={9} fill={isFav ? '#fbbf24' : 'none'} className={isFav ? 'text-amber-400' : 'text-slate-500'} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full bg-[#0b0f19] border-r border-slate-800 text-slate-300 w-full select-none">
      {/* Title block */}
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-800 bg-[#070b13] shrink-0">
        <div className="flex items-center gap-1.5">
          <Activity size={14} className="text-sky-400" />
          <span className="font-extrabold text-[10px] uppercase tracking-wider text-slate-200">Waveform Explorer</span>
        </div>
      </div>

      {/* Search block */}
      <div className="p-2 border-b border-slate-800/80 bg-[#030509]/30 flex items-center shrink-0">
        <Search size={11} className="text-slate-500 mr-1.5" />
        <input 
          type="text"
          placeholder="Search Signal Tree..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="bg-transparent border-none outline-none text-[10px] text-slate-300 w-full"
        />
      </div>

      {/* Scopes & Signals Tree container */}
      <div className="flex-1 overflow-y-auto p-2 scrollbar-thin">
        <div className="text-[9px] font-bold text-slate-500 uppercase tracking-widest px-2 mb-1">
          {searchQuery ? 'Search Results' : 'Module Scopes & Signals'}
        </div>
        
        {searchQuery ? (
          <div className="space-y-0.5">
            {signals
              .filter(s => s.name.toLowerCase().includes(searchQuery.toLowerCase()))
              .map((sig, idx) => {
                const isChecked = sig.expanded !== false;
                const isFav = favorites.has(sig.name);
                return (
                  <div 
                    key={`search.${sig.name}_${idx}`}
                    className="flex items-center justify-between py-1 px-2 hover:bg-slate-800/20 rounded text-[10px] font-mono group"
                  >
                    <label className="flex items-center gap-1.5 cursor-pointer truncate flex-1 min-w-0">
                      <input 
                        type="checkbox" 
                        checked={isChecked}
                        onChange={() => toggleSignalVisibility(sig.name)}
                        className="rounded border-slate-700 bg-slate-950 accent-sky-500 cursor-pointer w-3 h-3 shrink-0"
                      />
                      <span className={`truncate text-[10px] ${isChecked ? 'text-slate-200' : 'text-slate-500'}`}>
                        {sig.name} <span className="text-[8px] text-slate-500 font-sans">({sig.hierarchy})</span>
                      </span>
                    </label>
                    
                    <button 
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavorite(sig.name);
                      }}
                      className="p-0.5 bg-transparent border-none text-slate-500 hover:text-amber-400 cursor-pointer shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <Star size={9} fill={isFav ? '#fbbf24' : 'none'} className={isFav ? 'text-amber-400' : 'text-slate-500'} />
                    </button>
                  </div>
                );
              })
            }
            {signals.filter(s => s.name.toLowerCase().includes(searchQuery.toLowerCase())).length === 0 && (
              <div className="text-[10px] text-slate-500 italic p-2">No matching signals found.</div>
            )}
          </div>
        ) : (
          renderScopeNode(scopeTree)
        )}
      </div>
    </div>
  );
};

import React from 'react';
import { ChevronDown, ChevronRight, Folder, FolderOpen } from 'lucide-react';
import { ComponentCategory } from '../../../electronics/component/ComponentCategory';
import { ComponentDefinition } from '../../../electronics/component/ComponentDefinition';
import { ComponentCard } from './ComponentCard';

interface CategorySectionProps {
  readonly category: ComponentCategory;
  readonly components: ComponentDefinition[];
  readonly isCollapsed: boolean;
  readonly onToggle: () => void;
  readonly currentTool: string | null;
  readonly onSelectComponent: (id: string | null) => void;
  readonly favorites?: string[];
  readonly onToggleFavorite?: (id: string) => void;
}

export const CategorySection: React.FC<CategorySectionProps> = ({
  category,
  components,
  isCollapsed,
  onToggle,
  currentTool,
  onSelectComponent,
  favorites = [],
  onToggleFavorite
}) => {
  if (components.length === 0) return null;

  return (
    <div className="flex flex-col space-y-0.5">
      {/* Category Header */}
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between py-1 px-1.5 hover:bg-[#1e293b]/50 rounded text-left select-none text-[10px] font-bold text-slate-400 hover:text-slate-200 uppercase tracking-wider font-mono transition-colors border border-transparent focus:border-slate-700/50 outline-none"
      >
        <div className="flex items-center space-x-1.5 min-w-0">
          {isCollapsed ? (
            <Folder className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          ) : (
            <FolderOpen className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
          )}
          <span className="truncate">{category.displayName}</span>
        </div>
        <div className="flex items-center space-x-1.5 text-slate-500">
          <span className="text-[9px] font-normal lowercase font-mono">({components.length})</span>
          {isCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </div>
      </button>

      {/* List of Component Cards */}
      {!isCollapsed && (
        <div className="flex flex-col pl-2 mt-0.5 space-y-0.5 border-l border-[#1e293b]/40">
          {components.map(comp => (
            <ComponentCard
              key={comp.id}
              definition={comp}
              isSelected={currentTool === comp.id}
              onSelect={() => onSelectComponent(currentTool === comp.id ? null : comp.id)}
              isFavorited={favorites.includes(comp.id)}
              onToggleFavorite={onToggleFavorite ? () => onToggleFavorite(comp.id) : undefined}
            />
          ))}
        </div>
      )}
    </div>
  );
};

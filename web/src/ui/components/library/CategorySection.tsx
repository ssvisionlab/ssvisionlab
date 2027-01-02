import React from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { ComponentCategory } from '../../../electronics/component/ComponentCategory';
import { ComponentDefinition } from '../../../electronics/component/ComponentDefinition';
import { ComponentCard, type ComponentTestStatus } from './ComponentCard';

interface CategorySectionProps {
  readonly category: ComponentCategory;
  readonly components: ComponentDefinition[];
  readonly isCollapsed: boolean;
  readonly onToggle: () => void;
  readonly currentTool: string | null;
  readonly onSelectComponent: (id: string | null) => void;
  readonly favorites?: string[];
  readonly onToggleFavorite?: (id: string) => void;
  readonly statusById?: Readonly<Record<string, ComponentTestStatus>>;
}

export const CategorySection: React.FC<CategorySectionProps> = ({
  category,
  components,
  isCollapsed,
  onToggle,
  currentTool,
  onSelectComponent,
  favorites = [],
  onToggleFavorite,
  statusById,
}) => {
  if (components.length === 0) return null;

  return (
    <div className="flex flex-col gap-1.5">
      {/* Clean Uppercase Section Heading */}
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center justify-between px-1 py-0.5 text-left select-none text-[9.5px] font-bold text-slate-400 hover:text-slate-200 uppercase tracking-[0.08em] bg-transparent border-none cursor-pointer outline-none transition-colors"
      >
        <span className="truncate">{category.displayName}</span>
        {isCollapsed ? <ChevronRight className="w-3 h-3 text-slate-500 shrink-0" /> : <ChevronDown className="w-3 h-3 text-slate-500 shrink-0" />}
      </button>

      {/* 2-Column Compact Component Grid */}
      {!isCollapsed && (
        <div className="grid grid-cols-2 gap-1.5">
          {components.map(comp => (
            <ComponentCard
              key={comp.id}
              definition={comp}
              isSelected={currentTool === comp.id}
              onSelect={() => onSelectComponent(currentTool === comp.id ? null : comp.id)}
              isFavorited={favorites.includes(comp.id)}
              onToggleFavorite={onToggleFavorite ? () => onToggleFavorite(comp.id) : undefined}
              testStatus={statusById?.[comp.id]}
            />
          ))}
        </div>
      )}
    </div>
  );
};

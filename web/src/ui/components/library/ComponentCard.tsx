import React from 'react';
import * as Icons from 'lucide-react';
import { ComponentDefinition } from '../../../electronics/component/ComponentDefinition';

interface ComponentCardProps {
  readonly definition: ComponentDefinition;
  readonly isSelected: boolean;
  readonly onSelect: () => void;
  readonly isFavorited?: boolean;
  readonly onToggleFavorite?: () => void;
  readonly onDragStart?: (id: string) => void;
}

export const ComponentCard: React.FC<ComponentCardProps> = ({
  definition,
  isSelected,
  onSelect,
  isFavorited = false,
  onToggleFavorite,
  onDragStart
}) => {
  // Dynamically resolve icon from the lucide-react map, defaulting to Cpu
  const IconComponent = (Icons as any)[definition.icon] || Icons.Cpu;

  const iconSvg = (definition as any).iconSvg;
  const processedSvg = typeof iconSvg === 'string' && iconSvg.trim().startsWith('<svg')
    ? iconSvg
        .replace(/stroke="#000000"/g, 'stroke="currentColor"')
        .replace(/stroke="#000"/g, 'stroke="currentColor"')
        .replace(/fill="#000000"/g, 'fill="currentColor"')
        .replace(/fill="#000"/g, 'fill="currentColor"')
    : null;

  const handleDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData('text/plain', definition.id);
    e.dataTransfer.effectAllowed = 'copy';
    if (onDragStart) {
      onDragStart(definition.id);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect();
    }
  };

  return (
    <div
      onClick={onSelect}
      onKeyDown={handleKeyDown}
      tabIndex={0}
      draggable
      onDragStart={handleDragStart}
      className={`group flex items-center justify-between px-2.5 py-1.5 rounded cursor-grab active:cursor-grabbing select-none transition-all outline-none border border-transparent ${
        isSelected
          ? 'bg-cyan-950/40 border-cyan-500/30 text-cyan-400 shadow-sm'
          : 'hover:bg-[#1e293b]/40 text-slate-300 hover:text-slate-100 focus:bg-[#1e293b]/30 focus:border-slate-700/50'
      }`}
      title={`${definition.displayName} - ${definition.description} (Drag or Click)`}
    >
      <div className="flex items-center space-x-2 min-w-0 flex-1">
        {/* SVG/Icon Container */}
        <div className={`p-1 rounded shrink-0 transition-colors flex items-center justify-center ${
          isSelected ? 'bg-cyan-500/10 text-cyan-400' : 'bg-slate-800/60 text-slate-400 group-hover:text-slate-300'
        }`}>
          {processedSvg ? (
            <div 
              className="w-3.5 h-3.5 flex items-center justify-center [&_svg]:w-3.5 [&_svg]:h-3.5 [&_svg]:block"
              dangerouslySetInnerHTML={{ __html: processedSvg }}
            />
          ) : (
            <IconComponent className="w-3.5 h-3.5" />
          )}
        </div>

        {/* Display Name and Subtitle */}
        <div className="flex-1 min-w-0 flex flex-col">
          <span className="text-xs font-medium truncate leading-tight">
            {definition.displayName}
          </span>
          <span className="text-[9px] text-slate-500 font-mono truncate leading-none mt-0.5">
            {definition.id} • {definition.description}
          </span>
        </div>
      </div>

      {/* Far Right: Star button, shown on hover, or always shown if starred */}
      {onToggleFavorite && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite();
          }}
          className={`p-1 rounded hover:bg-slate-800 text-slate-500 hover:text-amber-400 transition-all ${
            isFavorited ? 'opacity-100 text-amber-500' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
          }`}
          title={isFavorited ? "Remove from Favorites" : "Add to Favorites"}
        >
          <Icons.Star className="w-3 h-3 fill-current" />
        </button>
      )}
    </div>
  );
};

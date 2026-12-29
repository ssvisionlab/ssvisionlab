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
  const IconComponent = (Icons as any)[definition.icon] || Icons.Cpu;

  // Prefer the full schematic symbol SVG so the preview looks just like the placed device
  const rawPreviewSvg = (definition as any).componentSvg || (definition as any).iconSvg;
  const processedSvg = typeof rawPreviewSvg === 'string' && rawPreviewSvg.trim().startsWith('<svg')
    ? rawPreviewSvg
        .replace(/stroke="#000000"/g, 'stroke="currentColor"')
        .replace(/stroke="#000"/g, 'stroke="currentColor"')
        .replace(/fill="#000000"/g, 'fill="currentColor"')
        .replace(/fill="#000"/g, 'fill="currentColor"')
        .replace(/\s(width|height)="[^"]*"/gi, '')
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
      className={`group relative flex flex-col items-center justify-center gap-1.5 px-2 py-2.5 min-h-[68px] rounded-lg cursor-grab active:cursor-grabbing select-none transition-colors outline-none border text-center ${
        isSelected
          ? 'bg-[#162038] border-cyan-400/60 text-cyan-200'
          : 'bg-[#0d1424] hover:bg-[#142038] border-[#1d2942] hover:border-emerald-400/50 text-slate-100 focus:border-cyan-500/50'
      }`}
      title={`${definition.displayName}${definition.description ? ` — ${definition.description}` : ''} (Click or Drag)`}
    >
      {/* Subtle Hover / Active Favorite Star */}
      {onToggleFavorite && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite();
          }}
          className={`absolute top-1.5 right-1.5 p-0.5 rounded text-slate-500 hover:text-amber-400 transition-opacity bg-transparent border-none cursor-pointer ${
            isFavorited ? 'opacity-100 text-amber-400' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
          }`}
          title={isFavorited ? 'Remove from Favorites' : 'Add to Favorites'}
          aria-label={isFavorited ? 'Remove from Favorites' : 'Add to Favorites'}
        >
          <Icons.Star className="w-2.5 h-2.5 fill-current" />
        </button>
      )}

      {/* Top Centered Symbol Icon */}
      <div
        className={`w-8 h-8 rounded-lg bg-[#090e1a] border flex items-center justify-center shrink-0 transition-colors ${
          isSelected
            ? 'border-cyan-400/50 text-cyan-300'
            : 'border-[#1b2740] group-hover:border-emerald-400/35 text-slate-200 group-hover:text-emerald-300'
        }`}
      >
        {processedSvg ? (
          <div
            className="w-5 h-5 flex items-center justify-center [&_svg]:max-w-full [&_svg]:max-h-full [&_svg]:w-auto [&_svg]:h-4 [&_svg]:block"
            dangerouslySetInnerHTML={{ __html: processedSvg }}
          />
        ) : (
          <IconComponent className="w-4 h-4" />
        )}
      </div>

      {/* Bottom Component Name */}
      <span className="w-full text-[10.5px] font-semibold leading-tight line-clamp-2 text-slate-100 group-hover:text-white">
        {definition.displayName}
      </span>
    </div>
  );
};

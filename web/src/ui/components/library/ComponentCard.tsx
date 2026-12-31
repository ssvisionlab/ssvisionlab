import React from 'react';
import * as Icons from 'lucide-react';
import { ComponentDefinition } from '../../../electronics/component/ComponentDefinition';
import {
  SCHEMATIC_THEME,
  buildGateThumbnailSvg,
  buildIcThumbnailSvg,
  humanizeComponentId,
  isMultiPinIcDefinition,
  isSingleLogicGateDefinition,
  normalizeSymbolSvgMarkup,
  resolveGateKind,
} from '../../../editor/workspace/schematicTheme';
import { resolveIcPartSpec } from '../../../electronics/electrical/realWorldModel';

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

  const rawDisplayName = (definition.displayName || '').trim();
  const isRawSnakeId = !rawDisplayName || /^[a-z0-9]+(?:_[a-z0-9]+)+$/i.test(rawDisplayName);
  const displayLabel = isRawSnakeId ? humanizeComponentId(definition.id) : rawDisplayName;

  const rawPins: any[] = Array.isArray((definition as any).pins) ? (definition as any).pins : [];
  const categoryId = String((definition as any).categoryId || (definition as any).manifest?.categoryId || '');
  const renderType = String((definition as any).metadata?.renderType || (definition as any).manifest?.renderType || '');
  const isDigitalIc = isMultiPinIcDefinition(definition.id, categoryId, rawPins.length, renderType);
  const gateKind = resolveGateKind({
    id: definition.id,
    displayName: displayLabel,
    schematic: (definition as any).metadata?.schematic,
    metadata: (definition as any).metadata,
  });
  const isPureSingleGate =
    Boolean(gateKind) ||
    isSingleLogicGateDefinition(
      definition.id,
      String((definition as any).metadata?.schematic?.shape || renderType || '')
    );
  const icSpec = isPureSingleGate
    ? null
    : resolveIcPartSpec(
        definition.id,
        (definition as any).metadata?.defaultParams || (definition as any).metadata
      );
  const explicitPartNumber =
    icSpec?.partNumber ||
    String((definition as any).metadata?.partNumber || (definition as any).manifest?.partNumber || '').trim() ||
    null;

  // Prefer the real IEEE gate symbol for single gates (including CMOS NAND/NOR/NOT
  // and XNOR, hiding VDD/VSS stubs), and a crisp IC package preview labeled with
  // the actual partNumber (never unreadable acronyms like LDOA/SQN/XG).
  const rawPreviewSvg = (definition as any).componentSvg || (definition as any).iconSvg;
  const previewPinCoords = rawPins.map((p: any) => ({
    x: p?.position?.x ?? p?.definition?.position?.x ?? p?.x ?? 0,
    y: p?.position?.y ?? p?.definition?.position?.y ?? p?.y ?? 0,
  }));
  const processedSvg = gateKind
    ? buildGateThumbnailSvg(gateKind)
    : isDigitalIc
      ? buildIcThumbnailSvg(rawPins, definition.id, displayLabel, explicitPartNumber)
      : typeof rawPreviewSvg === 'string' && rawPreviewSvg.trim().startsWith('<svg')
      ? (() => {
          let svg = normalizeSymbolSvgMarkup(rawPreviewSvg, {
            stripTerminalCircles: true,
            pinCoords: previewPinCoords,
          })
            .replace(/fill="#000000"/gi, 'fill="currentColor"')
            .replace(/fill="#000"/gi, 'fill="currentColor"')
            .replace(/\s(width|height)="[^"]*"/gi, '')
            .replace(
              /<(line|rect|path|circle|polyline|polygon)\b(?![^>]*vector-effect=)/gi,
              '<$1 vector-effect="non-scaling-stroke"'
            );
          if (!/preserveAspectRatio=/i.test(svg)) {
            svg = svg.replace(/<svg\b/i, '<svg preserveAspectRatio="xMidYMid meet"');
          }
          return svg;
        })()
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
      className={`group relative flex flex-col items-center justify-between gap-1.5 px-2 pt-2.5 pb-2 min-h-[82px] rounded-lg cursor-grab active:cursor-grabbing select-none transition-colors outline-none border text-center ${
        isSelected
          ? 'bg-[#162038] border-[#38BDF8]/70 text-cyan-200'
          : 'bg-[#0d1424] hover:bg-[#142038] border-[#1d2942] hover:border-[#38BDF8]/50 text-slate-100 focus:border-[#38BDF8]/60'
      }`}
      title={`${displayLabel}${icSpec ? ` (${icSpec.partNumber})` : ''}${definition.description ? ` — ${definition.description}` : ''} (Click or Drag)`}
    >
      {/* Standard IC Part Number Badge (7400, 7402, 7474, LM741, etc.) */}
      {icSpec && (
        <span className="absolute top-1.5 left-1.5 z-10 px-1 py-[1px] rounded bg-[#0a101d]/90 border border-[#24324c] font-mono text-[8.5px] font-semibold text-sky-300/90 leading-none pointer-events-none">
          {icSpec.partNumber}
        </span>
      )}

      {/* Subtle Hover / Active Favorite Star */}
      {onToggleFavorite && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite();
          }}
          className={`absolute top-1.5 right-1.5 z-10 p-0.5 rounded text-slate-500 hover:text-amber-400 transition-opacity bg-transparent border-none cursor-pointer ${
            isFavorited ? 'opacity-100 text-amber-400' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
          }`}
          title={isFavorited ? 'Remove from Favorites' : 'Add to Favorites'}
          aria-label={isFavorited ? 'Remove from Favorites' : 'Add to Favorites'}
        >
          <Icons.Star className="w-2.5 h-2.5 fill-current" />
        </button>
      )}

      {/* Full-width Unclipped Symbol Preview */}
      <div
        className="w-full flex-1 min-h-[40px] max-h-[46px] px-1.5 flex items-center justify-center shrink-0 transition-colors"
        style={{
          color: isSelected ? SCHEMATIC_THEME.colors.selectedSymbol : SCHEMATIC_THEME.colors.idleSymbol,
        }}
      >
        {processedSvg ? (
          <div
            className="w-full h-full flex items-center justify-center [&_svg]:w-full [&_svg]:h-full [&_svg]:max-w-[84px] [&_svg]:max-h-[40px] [&_svg]:block [&_svg]:overflow-visible"
            dangerouslySetInnerHTML={{ __html: processedSvg }}
          />
        ) : (
          <IconComponent className="w-7 h-7" />
        )}
      </div>

      {/* Bottom Component Name */}
      <span
        className="w-full text-[10.5px] font-semibold leading-tight truncate whitespace-nowrap overflow-hidden text-ellipsis text-slate-200 group-hover:text-white shrink-0"
        title={displayLabel}
      >
        {displayLabel}
      </span>
    </div>
  );
};

import React from 'react';
import * as Icons from 'lucide-react';
import { ComponentDefinition } from '../../../electronics/component/ComponentDefinition';
import {
  SCHEMATIC_THEME,
  buildIcThumbnailSvg,
  humanizeComponentId,
  isMultiPinIcDefinition,
  normalizeSymbolSvgMarkup,
} from '../../../editor/workspace/schematicTheme';

export const OFFICIAL_CATALOG_AUTHOR_ID = 'ssvisionlab-official';

export type CardPartBadge =
  | { readonly kind: 'official'; readonly label: string }
  | { readonly kind: 'local'; readonly label: string }
  | { readonly kind: 'community'; readonly label: string };

export type ComponentTestStatus = 'PASS' | 'WARN' | 'FAIL';

/**
 * Resolves the top-left badge for a component palette card.
 * - Blue official part-number badge appears ONLY on official standard ICs
 *   (`isOfficial === true`, `authorId === "ssvisionlab-official"`, or originating
 *   from `officialICs` with no non-official author) that have BOTH a non-empty
 *   exact DB `partNumber` AND a real `physical.package` other than `"MODULE"`.
 * - Local or user-published custom ICs NEVER get a blue IC-number badge; they
 *   receive a subtle neutral/amber provenance badge instead.
 */
export function resolveCardPartBadge(definition: ComponentDefinition): CardPartBadge | null {
  const meta = ((definition as any)?.metadata || {}) as Record<string, any>;
  const authorId = String(meta.authorId ?? meta.customIcAuthorId ?? '').trim();
  const authorName = String(meta.author ?? meta.customIcAuthor ?? '').trim();
  const isCustomIc = meta.isCustomIc === true;
  const hasNonOfficialAuthor = Boolean(authorId) && authorId !== OFFICIAL_CATALOG_AUTHOR_ID;

  if (isCustomIc || hasNonOfficialAuthor) {
    const vis = String(meta.customIcVisibility ?? meta.visibility ?? '').trim().toLowerCase();
    if (!authorId || vis === 'private') {
      return { kind: 'local', label: 'LOCAL' };
    }
    const label = authorName ? `@${authorName.slice(0, 10)}` : 'COMMUNITY';
    return { kind: 'community', label };
  }

  const isOfficialProvenance =
    meta.isOfficial !== false &&
    (meta.isOfficial === true ||
      authorId === OFFICIAL_CATALOG_AUTHOR_ID ||
      meta.catalogSource === 'officialIC');
  if (!isOfficialProvenance) {
    return null;
  }

  const pkg = String(meta.physical?.package ?? '').trim().toUpperCase();
  if (!pkg || pkg === 'MODULE') {
    return null;
  }

  const exactPartNumber = String(
    meta.physical?.partNumber ?? meta.partNumber ?? meta.icPartNumber ?? ''
  ).trim();
  if (!exactPartNumber) {
    return null;
  }

  return { kind: 'official', label: exactPartNumber };
}

interface ComponentCardProps {
  readonly definition: ComponentDefinition;
  readonly isSelected: boolean;
  readonly onSelect: () => void;
  readonly isFavorited?: boolean;
  readonly onToggleFavorite?: () => void;
  readonly onDragStart?: (id: string) => void;
  readonly testStatus?: ComponentTestStatus;
}

export const ComponentCard: React.FC<ComponentCardProps> = ({
  definition,
  isSelected,
  onSelect,
  isFavorited = false,
  onToggleFavorite,
  onDragStart,
  testStatus,
}) => {
  const IconComponent = (Icons as any)[definition.icon] || Icons.Cpu;

  const rawDisplayName = (definition.displayName || '').trim();
  const isRawSnakeId = !rawDisplayName || /^[a-z0-9]+(?:_[a-z0-9]+)+$/i.test(rawDisplayName);
  const displayLabel = isRawSnakeId ? humanizeComponentId(definition.id) : rawDisplayName;

  const rawPins: any[] = Array.isArray((definition as any).pins) ? (definition as any).pins : [];
  const categoryId = String((definition as any).categoryId || (definition as any).manifest?.categoryId || '');
  const renderType = String((definition as any).metadata?.renderType || (definition as any).manifest?.renderType || '');
  const catalogMeta = (definition as any).metadata || {};
  const isSevenSegment =
    String(catalogMeta.schematic?.shape || renderType).toLowerCase() === 'seven_segment' ||
    String(catalogMeta.physical?.package || '').toUpperCase() === 'DIP-10-7SEG';
  const isDigitalIc = isMultiPinIcDefinition(definition.id, categoryId, rawPins.length, renderType);
  const cardBadge = resolveCardPartBadge(definition);

  // Prefer the full schematic symbol SVG for analog/discrete/gates, and a crisp
  // un-distorted non-scaling-stroke IC package preview for tall multi-pin digital ICs.
  const rawPreviewSvg = isSevenSegment
    ? (definition as any).iconSvg || (definition as any).componentSvg
    : (definition as any).componentSvg || (definition as any).iconSvg;
  const previewPinCoords = rawPins.map((p: any) => ({
    x: p?.position?.x ?? p?.definition?.position?.x ?? p?.x ?? 0,
    y: p?.position?.y ?? p?.definition?.position?.y ?? p?.y ?? 0,
  }));
  const processedSvg = isDigitalIc && !isSevenSegment
    ? buildIcThumbnailSvg(rawPins, definition.id, displayLabel)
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
      title={`${displayLabel}${cardBadge?.kind === 'official' ? ` (${cardBadge.label})` : ''}${definition.description ? ` — ${definition.description}` : ''} (Click or Drag)`}
    >
      {/* Top-Left Badge: Blue exact DB partNumber ONLY for official standard ICs; distinct non-blue for local/community */}
      {cardBadge && (
        <span
          data-badge-kind={cardBadge.kind}
          className={
            cardBadge.kind === 'official'
              ? 'absolute top-1.5 left-1.5 z-10 px-1 py-[1px] rounded bg-[#0a101d]/90 border border-[#24324c] font-mono text-[8.5px] font-semibold text-sky-300/90 leading-none pointer-events-none'
              : cardBadge.kind === 'local'
                ? 'absolute top-1.5 left-1.5 z-10 px-1 py-[1px] rounded bg-slate-900/90 border border-slate-600/50 font-mono text-[7.5px] font-semibold tracking-wide text-slate-300/85 leading-none pointer-events-none'
                : 'absolute top-1.5 left-1.5 z-10 px-1 py-[1px] rounded bg-amber-950/75 border border-amber-500/35 font-mono text-[7.5px] font-semibold text-amber-300/90 leading-none pointer-events-none max-w-[68px] truncate'
          }
        >
          {cardBadge.label}
        </span>
      )}

      {testStatus && (
        <span
          data-testid={`lab-status-${definition.id}`}
          className={`absolute top-1.5 right-1.5 z-10 rounded border px-1 py-[1px] font-mono text-[7.5px] font-bold leading-none pointer-events-none ${
            testStatus === 'PASS'
              ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-300'
              : testStatus === 'FAIL'
                ? 'border-rose-500/40 bg-rose-950/90 text-rose-300'
                : 'border-amber-500/40 bg-amber-950/90 text-amber-300'
          }`}
          title={`Latest Run All result: ${testStatus}`}
        >
          {testStatus}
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
      <span className="w-full text-[10.5px] font-semibold leading-tight line-clamp-2 text-slate-200 group-hover:text-white shrink-0">
        {displayLabel}
      </span>
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  SlidersHorizontal,
  Lock,
  Loader2,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';
import { Component } from '../../electronics/component/Component';
import { ComponentRegistry } from '../../electronics/component/ComponentRegistry';
import { CustomIcXRayModal, formatXRayBreadcrumbLabel } from './CustomIcXRayModal';
import { humanizeComponentId } from '../../editor/workspace/schematicTheme';
import {
  CustomIcDefinition,
  canPeekCustomIc,
  isCustomIcComponent,
  normalizeCustomIcVisibility,
} from '../../electronics/customIc/customIcSchema';
import {
  fetchUnifiedIcInternals,
  getCurrentAuthorId,
  getCurrentAuthorName,
  isAtomicXRayPrimitiveType,
  isRawUuid,
} from '../../electronics/customIc/customIcService';
import { getCatalogIcExtras, isCatalogIcComponent } from '../../storage/catalogClient';
import { resolveCustomIcSnapshot } from '../../electronics/customIc/subcircuitFlattener';
import { resolveIcPartSpec, normalizeSingleLogicGateKey } from '../../electronics/electrical/realWorldModel';

export interface InternalStructureModalProps {
  readonly component: Component;
  readonly componentReference?: string;
  readonly registry: ComponentRegistry;
  readonly simulationSummary?: any;
  readonly initialDock?: 'popup' | 'right';
  readonly onClose: () => void;
  readonly onOpenSpecs?: () => void;
}

/**
 * Unified entry point for "Peek Inside" / double-click inspection on ANY component:
 * - Routes ALL inspectable ICs (official ICs like Op-Amp, 555 Timer, NAND, XOR,
 *   catalog ICs, and public_open/private custom ICs) through `fetchUnifiedIcInternals`
 *   into the hierarchical multi-level `CustomIcXRayModal` (depth up to 10).
 * - Strictly blocks `public_locked` / `inspectable === false` ICs with the lock modal.
 * - Shows clean loading or error/retry states without static placeholder diagrams.
 */
export const InternalStructureModal: React.FC<InternalStructureModalProps> = ({
  component,
  componentReference,
  registry,
  simulationSummary,
  onClose,
  onOpenSpecs,
}) => {
  const [fetchedSnapshot, setFetchedSnapshot] = useState<CustomIcDefinition | null>(null);
  const [isFetchingInternals, setIsFetchingInternals] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState<number>(0);

  const isCustom = isCustomIcComponent(component);
  const isCatalog = isCatalogIcComponent(component);
  const singleGateKey = normalizeSingleLogicGateKey(component.definitionId);
  const isAtomic = !isCustom && !isCatalog && !singleGateKey && isAtomicXRayPrimitiveType(component.definitionId);

  const icMeta = useMemo(() => {
    const meta = component.metadata || {};
    const snap = meta.customIcSnapshot;
    const ref = meta.customIcRef;
    const regDef = registry.getComponent(component.definitionId) as any;
    const regMeta = regDef?.metadata || {};
    const extras = getCatalogIcExtras(component.definitionId);
    const icPartSpec = resolveIcPartSpec(component.definitionId, component.properties);

    const defLower = String(component.definitionId || '').trim().toLowerCase();
    const partProp = String(component.properties?.icPartNumber || '').trim().toLowerCase();
    const isLm741Alias =
      defLower === 'op_amp' ||
      defLower === 'opamp' ||
      defLower === 'lm741' ||
      partProp === 'lm741';
    const isNe555Alias =
      ['ne555', 'ne555_timer', 'ne555_precision_timer', '555_timer', 'timer_555'].includes(defLower) ||
      String(component.properties?.icPartNumber || '').trim().toLowerCase() === 'ne555';
    const isSevenSegAlias =
      defLower === 'seven_segment' || defLower === '7seg' || defLower === 'sevensegment';
    const gateSlugMap: Record<string, string> = {
      nand: 'cmos_nand',
      nor: 'cmos_nor',
      not: 'cmos_not',
      and: 'and_gate',
      or: 'or_gate',
      xor: 'xor_gate',
      xnor: 'xnor_gate',
      buffer: 'buffer_gate',
      tri_state_buffer: 'tristate_buffer',
      tristate_buffer: 'tristate_buffer',
    };
    const canonicalFallbackIcId = singleGateKey
      ? gateSlugMap[singleGateKey] || `${singleGateKey}_gate`
      : isLm741Alias
        ? 'lm741'
        : isNe555Alias
          ? 'timer_555'
        : isSevenSegAlias
          ? String(component.properties?.commonMode || 'cathode').toLowerCase() === 'anode'
            ? 'seven_segment_ca'
            : 'seven_segment_cc'
          : component.definitionId;

    const icId =
      ref?.icId ||
      snap?.id ||
      meta.dbId ||
      regMeta.dbId ||
      meta.customIcId ||
      regMeta.customIcId ||
      extras?.dbId ||
      canonicalFallbackIcId;

    const inspectableFlag =
      meta.inspectable ?? regMeta.inspectable ?? extras?.inspectable ?? (singleGateKey ? true : undefined);

    const visibility = normalizeCustomIcVisibility(
      ref?.visibility ??
        snap?.visibility ??
        meta.customIcVisibility ??
        meta.visibility ??
        regMeta.customIcVisibility ??
        regMeta.visibility ??
        extras?.visibility ??
        (isCustom ? 'private' : 'public_open')
    );

    const candidateDisplayName =
      [
        ref?.displayName,
        snap?.displayName,
        meta.displayName,
        component.definition?.displayName,
        regDef?.displayName,
        regMeta.displayName,
        component.name,
        humanizeComponentId(component.definitionId),
      ]
        .map((v) => String(v || '').trim())
        .find((v) => v.length > 0 && !isRawUuid(v)) || 'IC';

    const source: 'catalog' | 'custom' = isCustom ? 'custom' : 'catalog';

    return {
      id: icId,
      fallbackId: component.definitionId,
      displayName: candidateDisplayName,
      partNumber: icPartSpec?.partNumber || String(component.properties?.icPartNumber || ''),
      source,
      visibility,
      inspectable: inspectableFlag,
      author:
        ref?.author ||
        snap?.author ||
        meta.customIcAuthor ||
        regMeta.customIcAuthor ||
        'SSVISIONLAB Official',
      authorId:
        ref?.authorId ||
        snap?.authorId ||
        meta.customIcAuthorId ||
        regMeta.customIcAuthorId,
    };
  }, [component, isCustom, registry]);

  const peekAllowed =
    icMeta.inspectable !== false &&
    canPeekCustomIc(icMeta, getCurrentAuthorId(), getCurrentAuthorName());

  const localCustomSnapshot = useMemo(() => {
    if (!isCustom || !peekAllowed) return null;
    const snap = resolveCustomIcSnapshot(component, (defId) => {
      const regDef = registry.getComponent(defId) as any;
      return regDef?.metadata?.customIcSnapshot || null;
    });
    return snap?.internal && Array.isArray(snap.internal.components) ? snap : null;
  }, [component, isCustom, peekAllowed, registry]);

  const handleRetry = useCallback(() => {
    setRetryTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (isAtomic || !peekAllowed || localCustomSnapshot || !icMeta.id) return;
    let cancelled = false;
    setIsFetchingInternals(true);
    setFetchError(null);
    fetchUnifiedIcInternals(
      {
        id: icMeta.id,
        fallbackId: icMeta.fallbackId,
        displayName: icMeta.displayName,
        source: icMeta.source,
        visibility: icMeta.visibility,
        inspectable: icMeta.inspectable,
        author: icMeta.author,
        authorId: icMeta.authorId,
      },
      { skipCache: retryTick > 0 }
    )
      .then((hydrated) => {
        if (!cancelled) {
          const cleanName =
            hydrated.displayName && !isRawUuid(hydrated.displayName)
              ? hydrated.displayName
              : icMeta.displayName;
          setFetchedSnapshot({
            ...hydrated,
            displayName: cleanName,
            author: hydrated.author || icMeta.author,
          });
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setFetchError(err?.message || `Internal schematic unavailable for "${icMeta.displayName}".`);
        }
      })
      .finally(() => {
        if (!cancelled) setIsFetchingInternals(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    isAtomic,
    peekAllowed,
    localCustomSnapshot,
    icMeta.id,
    icMeta.fallbackId,
    icMeta.displayName,
    icMeta.source,
    icMeta.visibility,
    icMeta.inspectable,
    icMeta.author,
    icMeta.authorId,
    retryTick,
  ]);

  const activeSnapshot = localCustomSnapshot || fetchedSnapshot;

  const renderInPortal = (node: React.ReactElement) => {
    if (typeof document !== 'undefined' && document.body) {
      return createPortal(node, document.body);
    }
    return node;
  };

  // Strictly block protected black-box ICs
  if (!peekAllowed) {
    return renderInPortal(
      <div
        className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
        onClick={onClose}
      >
        <div
          className="w-full max-w-md rounded-xl bg-[#0b1220] border border-amber-500/40 shadow-2xl p-5 flex flex-col gap-3 text-slate-100"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-amber-300 font-semibold text-sm">
              <Lock className="w-4 h-4" />
              <span>Protected Black-Box IC</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1 rounded text-slate-400 hover:text-white bg-transparent border-none cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed m-0">
            <strong>{icMeta.displayName}</strong> is published as a{' '}
            <span className="text-amber-300 font-semibold">Public Locked</span> component. You can wire and simulate it freely, while Peek Inside and Fork remain locked by the author.
          </p>
        </div>
      </div>
    );
  }

  // Open unified hierarchical X-Ray viewer whenever real internal schematic is loaded
  if (activeSnapshot) {
    const resolvedDisplayName = [
      activeSnapshot.displayName,
      icMeta.displayName,
      component.definition?.displayName,
      registry.getComponent(component.definitionId)?.displayName,
      component.name,
    ]
      .map((v) => String(v || '').trim())
      .find((v) => v.length > 0 && !isRawUuid(v));

    return (
      <CustomIcXRayModal
        rootFrame={{
          instanceId: component.id,
          label: formatXRayBreadcrumbLabel(
            resolvedDisplayName,
            componentReference || component.properties?.reference || component.properties?.designator,
            !isRawUuid(component.definitionId) ? component.definitionId : activeSnapshot.id
          ),
          icDef: activeSnapshot,
          metricPrefix: `${component.id}__`,
        }}
        registry={registry}
        simulationSummary={simulationSummary}
        onClose={onClose}
      />
    );
  }

  // Atomic primitive (e.g., resistor, capacitor, diode, transistor, probe) — no subcircuit internals
  if (isAtomic) {
    return renderInPortal(
      <div
        className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
        onClick={onClose}
      >
        <div
          className="w-full max-w-md rounded-xl bg-[#0b1220] border border-[#22304a] shadow-2xl p-5 flex flex-col gap-3 text-slate-100"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-100">{icMeta.displayName}</span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1 rounded text-slate-400 hover:text-white bg-transparent border-none cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed m-0">
            This is a primitive component with no nested subcircuit schematic. Use Specs to adjust its electrical parameters.
          </p>
          {onOpenSpecs && (
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onOpenSpecs}
                className="inline-flex items-center gap-1.5 px-3 h-8 rounded-md bg-[#131d31] hover:bg-[#1b2842] border border-[#24324c] text-xs font-semibold text-slate-100 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
                Edit Specs
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Loading state while fetching real internal schematic from backend
  if (isFetchingInternals) {
    return renderInPortal(
      <div
        className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
        onClick={onClose}
      >
        <div
          className="w-full max-w-sm rounded-xl bg-[#0b1220] border border-[#22304a] shadow-2xl p-5 flex items-center justify-between gap-3 text-slate-100"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-2.5 text-xs text-slate-200 min-w-0">
            <Loader2 className="w-4 h-4 text-[#38BDF8] animate-spin shrink-0" />
            <span className="truncate">Loading {icMeta.displayName} X-Ray schematic...</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded text-slate-400 hover:text-white bg-transparent border-none cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // Backend unavailable / no internals — clean error & Retry state (zero static placeholder box)
  const isLockedErr = Boolean(
    fetchError &&
      (fetchError.toLowerCase().includes('black-box') || fetchError.toLowerCase().includes('locked'))
  );

  return renderInPortal(
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-md rounded-xl bg-[#0b1220] border shadow-2xl p-5 flex flex-col gap-3 text-slate-100 ${
          isLockedErr ? 'border-amber-500/40' : 'border-[#22304a]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {isLockedErr ? (
              <Lock className="w-4 h-4 text-amber-300 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-300 shrink-0" />
            )}
            <span className="text-sm font-semibold text-slate-100 truncate">
              {icMeta.displayName}
              {icMeta.partNumber ? ` (${icMeta.partNumber})` : ''}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded text-slate-400 hover:text-white bg-transparent border-none cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-xs text-slate-300 leading-relaxed m-0">
          {fetchError || `Internal schematic unavailable for "${icMeta.displayName}".`}
        </p>
        <div className="flex items-center justify-end gap-2 pt-1">
          {onOpenSpecs && (
            <button
              type="button"
              onClick={onOpenSpecs}
              className="inline-flex items-center gap-1.5 px-3 h-8 rounded-md bg-[#131d31] hover:bg-[#1b2842] border border-[#24324c] text-xs font-semibold text-slate-200 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
              Specs
            </button>
          )}
          {!isLockedErr && (
            <button
              type="button"
              onClick={handleRetry}
              className="inline-flex items-center gap-1.5 px-3 h-8 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-xs font-semibold text-sky-200 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retry
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

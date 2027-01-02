import { useMemo, useState } from 'react';
import { Component } from '../electronics/component/Component';
import type { ComponentDefinition } from '../electronics/component/ComponentDefinition';
import type { DynamicSchematicResult } from '../electronics/catalog/catalogMetadata';
import {
  buildDynamicSchematic,
  normalizeCatalogPhysicalMeta,
  normalizeCatalogSchematicMeta,
} from '../electronics/catalog/catalogMetadata';
import { normalizeSymbolSvgMarkup } from '../editor/workspace/schematicTheme';
import { buildPhysicalComponentSvg } from '../core/services/render/physicalComponentSvg';
import type { SimulateResponsePayload } from '../core/api/simulateClient';
import type { LabDut, LabFault } from './labTestBenchBuilder';
import { buildLabWireAppearanceSvg, getLabVisualFamily, resolveLabLedState } from './labDutVisualModel';

interface LabDutAppearanceProps {
  dut: LabDut;
  properties: Record<string, unknown>;
  fault: LabFault;
  result: SimulateResponsePayload | null;
  branchCurrentMa: number | null;
}

interface LabRenderDefinition extends ComponentDefinition {
  componentSvg: string;
  iconSvg: string;
  pins: DynamicSchematicResult['pins'];
  visibleBounds: DynamicSchematicResult['visibleBounds'];
  normalizedBounds: DynamicSchematicResult['normalizedBounds'];
}

type AppearanceView = 'schematic' | 'physical';

function buildRenderModel(
  dut: LabDut,
  properties: Record<string, unknown>,
  fault: LabFault,
  result: SimulateResponsePayload | null,
  branchCurrentMa: number | null,
): { schematicSvg: string; physicalSvg: string } {
  const family = getLabVisualFamily(dut);
  if (family === 'wire') {
    return {
      schematicSvg: buildLabWireAppearanceSvg(properties, fault, 'schematic'),
      physicalSvg: buildLabWireAppearanceSvg(properties, fault, 'physical'),
    };
  }
  const inferredRenderType = family === 'ic' ? 'ic_box' : dut.id;
  const schematic = normalizeCatalogSchematicMeta({
    id: dut.id,
    displayName: dut.displayName,
    renderType: dut.renderType || inferredRenderType,
    ports: dut.ports,
    schematic: dut.schematic || (dut.isCustom ? { shape: 'ic_box' } : undefined),
  }) || normalizeCatalogSchematicMeta({
    id: dut.id,
    renderType: dut.renderType || inferredRenderType,
    ports: dut.ports,
  });
  if (!schematic) {
    throw new Error(`No schematic pin metadata is available for ${dut.displayName}.`);
  }

  const generated = buildDynamicSchematic(schematic, dut.displayName, dut.id);
  const physical = normalizeCatalogPhysicalMeta({ physical: dut.physical });
  const metric = result?.componentMetrics?.DUT && typeof result.componentMetrics.DUT === 'object'
    ? result.componentMetrics.DUT as Record<string, unknown>
    : {};
  const ledState = resolveLabLedState(result, fault, branchCurrentMa);
  const metricCurrentMa = Number(metric.currentMa ?? metric.current_ma);
  const currentMa = Number.isFinite(metricCurrentMa) ? Math.abs(metricCurrentMa) : ledState.currentMa;
  const simMetrics = {
    ...(currentMa !== null ? { currentMa } : {}),
    ...(typeof metric.brightness === 'number' ? { brightness: metric.brightness } : {}),
    on: ledState.on,
    broken: ledState.broken || Boolean(metric.broken || metric.blown),
    overheated: Boolean(metric.overheated),
  };
  const renderDefinition: LabRenderDefinition = {
    id: dut.id,
    displayName: dut.displayName,
    categoryId: dut.category,
    description: dut.description || '',
    svgPath: '',
    icon: 'Cpu',
    simulationClass: class {},
    tags: [],
    metadata: {
      renderType: dut.renderType || inferredRenderType || schematic.shape,
      schematic,
      physical,
      limits: dut.limits,
      ports: dut.ports,
    },
    componentSvg: generated.componentSvg,
    iconSvg: generated.iconSvg,
    pins: generated.pins,
    visibleBounds: generated.visibleBounds,
    normalizedBounds: generated.normalizedBounds,
  };
  const visualComponent = new Component(
    'DUT',
    renderDefinition,
    { position: { x: 0, y: 0 }, rotation: 0, scale: { x: 1, y: 1 } },
    {
      ...properties,
      fault,
      broken: simMetrics.broken,
      _sim: simMetrics,
    },
  );
  const physicalSvg = buildPhysicalComponentSvg(visualComponent, {
    simMetrics,
    simSummary: { componentMetrics: { DUT: metric } },
  });

  return {
    schematicSvg: normalizeSymbolSvgMarkup(generated.componentSvg),
    physicalSvg: physicalSvg ? normalizeSymbolSvgMarkup(physicalSvg) : normalizeSymbolSvgMarkup(generated.componentSvg),
  };
}

export function LabDutAppearance({ dut, properties, fault, result, branchCurrentMa }: LabDutAppearanceProps) {
  const [view, setView] = useState<AppearanceView>('physical');
  const visual = useMemo(() => {
    try {
      return { render: buildRenderModel(dut, properties, fault, result, branchCurrentMa), error: '' };
    } catch (error) {
      return { render: null, error: error instanceof Error ? error.message : String(error) };
    }
  }, [dut, properties, fault, result, branchCurrentMa]);

  const metric = result?.componentMetrics?.DUT && typeof result.componentMetrics.DUT === 'object'
    ? result.componentMetrics.DUT as Record<string, unknown>
    : {};
  const led = resolveLabLedState(result, fault, branchCurrentMa);
  const ledFamily = /led/i.test(`${dut.id} ${dut.category} ${dut.displayName}`);
  const hasSolvedData = result?.source === 'backend' || led.currentMa !== null;
  const statusLabel = fault !== 'none'
    ? `Fault · ${fault.replaceAll('_', ' ')}`
    : hasSolvedData
      ? ledFamily ? (led.on ? 'Powered · LED on' : led.broken ? 'LED broken / open' : 'Powered · LED off') : 'Solver result applied'
      : result?.source === 'local_preview' ? 'Preview only · not measured' : 'Ready · run test';
  const currentMa = Number(metric.currentMa ?? metric.current_ma ?? metric.i_ma);
  const currentLabel = led.currentMa !== null ? `${led.currentMa.toFixed(2)} mA` : Number.isFinite(currentMa) ? `${Math.abs(currentMa).toFixed(2)} mA` : 'Not measured';
  const displayedSvg = view === 'schematic' ? visual.render?.schematicSvg : visual.render?.physicalSvg;
  const propertySummary = Object.entries(properties)
    .filter(([key, value]) => key !== 'fault' && value !== null && typeof value !== 'object')
    .slice(0, 5)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join(' · ');

  return (
    <section className="rounded-xl border border-slate-800 bg-[#060a13] p-3" aria-label="DUT appearance preview">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="m-0 text-[10px] font-bold uppercase tracking-widest text-slate-400">Component Appearance</h3>
          <p className="m-0 mt-1 text-[10px] text-slate-500">{statusLabel} · Current: {currentLabel}</p>
        </div>
        <div role="group" aria-label="Component appearance view" className="flex rounded-md border border-slate-700 p-0.5">
          {(['schematic', 'physical'] as const).map((nextView) => (
            <button key={nextView} type="button" aria-pressed={view === nextView} onClick={() => setView(nextView)}
              className={`rounded px-2.5 py-1 text-[10px] capitalize ${view === nextView ? 'bg-cyan-900/60 text-cyan-100' : 'text-slate-400 hover:text-white'}`}>
              {nextView}
            </button>
          ))}
        </div>
      </div>
      {displayedSvg ? (
        <div
          role="img"
          aria-label={`${dut.displayName} ${view} view — ${statusLabel}`}
          className="flex h-40 items-center justify-center overflow-hidden rounded-lg bg-[#080e19] p-2 [&>svg]:max-h-full [&>svg]:max-w-full [&>svg]:h-full [&>svg]:w-full"
          dangerouslySetInnerHTML={{ __html: displayedSvg }}
        />
      ) : (
        <div role="status" className="flex h-40 items-center justify-center rounded-lg bg-[#080e19] px-4 text-center text-xs text-rose-300">
          {visual.error || 'The existing component renderer could not draw this DUT.'}
        </div>
      )}
      <p className="mb-0 mt-2 text-[10px] text-slate-500">
        Reuses the circuit workspace renderers for components; wire is shown as a conductor, with appearance tied to its properties. Solver state updates after Run Test.
      </p>
      {propertySummary && <p className="mb-0 mt-1 break-words font-mono text-[10px] text-slate-400">{propertySummary}</p>}
    </section>
  );
}

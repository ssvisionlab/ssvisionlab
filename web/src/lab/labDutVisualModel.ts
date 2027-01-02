import type { LabDut, LabFault } from './labTestBenchBuilder';
import type { SimulateResponsePayload } from '../core/api/simulateClient';

export interface LabLedState {
  on: boolean;
  broken: boolean;
  currentMa: number | null;
}

export function resolveLabPsuCurrentA(result: SimulateResponsePayload): number | null {
  const metricCurrent = (id: string): number => {
    const metric = result.componentMetrics?.[id];
    if (!metric || typeof metric !== 'object') return Number.NaN;
    const currentA = metric.currentA ?? metric.current_a ?? metric.i_a;
    const currentMa = metric.currentMa ?? metric.current_ma ?? metric.i_ma;
    if (typeof currentA === 'number') return currentA;
    return typeof currentMa === 'number' ? currentMa / 1000 : Number.NaN;
  };
  const sourceBranchCurrents = Object.entries(result.branchCurrents || {})
    .filter(([id]) => id === 'PSU' || id.startsWith('PSU_'))
    .map(([, current]) => current);
  const candidateCurrents = [
    ...sourceBranchCurrents,
    result.wireTelemetry.LAB_W_PSU_DUT?.currentA,
    result.wireTelemetry.LAB_W_PSU_LIMIT?.currentA,
    result.nodeTelemetry['PSU.POS']?.currentA,
    result.nodeTelemetry['PSU.NEG']?.currentA,
    ...Object.entries(result.nodeTelemetry)
      .filter(([node]) => node.startsWith('DUT.'))
      .map(([, telemetry]) => telemetry.currentA),
    result.dmm.mode === 'a' && result.dmm.value !== null
      ? result.dmm.unit.trim().toLowerCase() === 'ma'
        ? result.dmm.value / 1000
        : result.dmm.unit.trim().toLowerCase() === 'µa' || result.dmm.unit.trim().toLowerCase() === 'ua'
          ? result.dmm.value / 1e6
          : result.dmm.value
      : undefined,
    metricCurrent('PSU'),
    metricCurrent('DUT'),
  ].filter((value): value is number =>
    typeof value === 'number' && Number.isFinite(value),
  );
  return candidateCurrents.length > 0
    ? Math.max(...candidateCurrents.map(Math.abs))
    : null;
}

export function resolveLabDutOutputCurrentMa(
  result: SimulateResponsePayload,
  dut: LabDut,
): number | null {
  if (!/(?:lm)?(?:7805|317)\b/i.test(`${dut.id} ${dut.displayName}`)) return null;
  for (const branchId of ['DUT__ROUT', 'DUT__OPEN', 'DUT__PASS', 'DUT__STUCK_LOW', 'DUT__UNGROUNDED']) {
    const current = result.branchCurrents?.[branchId];
    if (typeof current === 'number' && Number.isFinite(current)) {
      return Math.abs(current) * 1000;
    }
  }
  return null;
}

export function buildLabWireAppearanceSvg(
  properties: Record<string, unknown>,
  fault: LabFault,
  view: 'schematic' | 'physical',
): string {
  const rawAwg = Number(properties.awg ?? 22);
  const awg = Number.isFinite(rawAwg) ? Math.min(36, Math.max(10, rawAwg)) : 22;
  const thickness = Math.max(3, 12 - (awg - 10) * 0.36);
  const requestedMaterial = String(properties.material ?? 'copper').toLowerCase();
  const conductorColor: Record<string, string> = {
    silver: '#E2E8F0',
    copper: '#C77B36',
    tinned_copper: '#CBD5E1',
    aluminum: '#AEB8C4',
    brass: '#C9A34E',
    steel: '#8E9AA8',
    nichrome: '#9A8170',
  };
  const material = Object.hasOwn(conductorColor, requestedMaterial) ? requestedMaterial : 'copper';
  const metal = conductorColor[material] || conductorColor.copper;
  const rawLength = Number(properties.lengthMeters ?? 1);
  const lengthMeters = Number.isFinite(rawLength) && rawLength > 0 ? rawLength : 1;
  const broken = fault === 'open';
  const corroded = fault === 'corroded';
  const parts = broken
    ? [[42, 144], [176, 278]]
    : [[42, 278]];
  const renderedWire = parts.map(([start, end]) =>
    view === 'schematic'
      ? `<line x1="${start}" y1="55" x2="${end}" y2="55" stroke="${broken ? '#CBD5E1' : metal}" stroke-width="4" stroke-linecap="round"/>`
      : `<line x1="${start}" y1="55" x2="${end}" y2="55" stroke="#334155" stroke-width="${thickness + 3}" stroke-linecap="round"/><line x1="${start}" y1="54" x2="${end}" y2="54" stroke="${metal}" stroke-width="${thickness}" stroke-linecap="round"/><line x1="${start}" y1="52.5" x2="${end}" y2="52.5" stroke="#FFFFFF" stroke-opacity=".35" stroke-width="1" stroke-linecap="round"/>`
  ).join('');
  const terminalColor = corroded ? '#8A6A3F' : metal;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 110" width="320" height="110" role="img">
    ${renderedWire}
    <circle cx="42" cy="55" r="5" fill="${terminalColor}" stroke="#E2E8F0" stroke-width="1.5"/>
    <circle cx="278" cy="55" r="5" fill="${terminalColor}" stroke="#E2E8F0" stroke-width="1.5"/>
    ${broken ? '<path d="M151 45l8 8-7 5 8 7" fill="none" stroke="#F87171" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' : ''}
    <text x="42" y="82" text-anchor="middle" fill="#94A3B8" font-size="9" font-family="ui-monospace, monospace">A</text>
    <text x="278" y="82" text-anchor="middle" fill="#94A3B8" font-size="9" font-family="ui-monospace, monospace">B</text>
    ${view === 'physical' ? `<text x="160" y="25" text-anchor="middle" fill="#CBD5E1" font-size="9" font-family="ui-monospace, monospace">${Math.round(awg)} AWG · ${material.replaceAll('_', ' ').toUpperCase()}</text><text x="160" y="101" text-anchor="middle" fill="#64748B" font-size="8" font-family="ui-monospace, monospace">${Number(lengthMeters.toFixed(3))} m</text>` : ''}
  </svg>`;
}

export function resolveLabLedState(
  result: SimulateResponsePayload | null,
  fault: LabFault,
  measuredCurrentMa?: number | null,
): LabLedState {
  const raw = result?.componentMetrics?.DUT;
  const metric = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const milliampValue = metric.currentMa ?? metric.current_ma ?? metric.i_ma;
  const ampValue = metric.currentA ?? metric.current_a ?? metric.i_a;
  const reportedCurrent = milliampValue !== undefined
    ? Number(milliampValue)
    : ampValue !== undefined ? Number(ampValue) * 1000 : Number.NaN;
  const dmmUnit = (result?.dmm.unit || '').trim().toLowerCase();
  const dmmCurrentMa = result?.dmm.mode === 'a' && result.dmm.value !== null
    ? Math.abs(result.dmm.value) * (dmmUnit === 'a' ? 1000 : dmmUnit === 'µa' || dmmUnit === 'ua' ? 0.001 : 1)
    : null;
  const wireCandidates = ['LAB_W_LIMIT_DUT', 'LAB_W_PSU_DUT', 'LAB_W_DUT_RETURN', 'LAB_W_DUT_GND'];
  const componentBranchCurrentMa = ['DUT', 'DUT__D_VF', 'DUT__DZ_VZ']
    .map((branchId) => result?.branchCurrents?.[branchId])
    .filter((current): current is number => typeof current === 'number' && Number.isFinite(current))
    .reduce<number | null>((maximum, current) => Math.max(maximum ?? 0, Math.abs(current) * 1000), null);
  let wireCurrentMa: number | null = null;
  if (result?.wireTelemetry) {
    for (const wireId of wireCandidates) {
      const wt = result.wireTelemetry[wireId] as { currentA?: number | null; currentMa?: number | null } | undefined;
      if (wt && typeof wt.currentMa === 'number' && Number.isFinite(wt.currentMa) && Math.abs(wt.currentMa) > 0) {
        wireCurrentMa = Math.abs(wt.currentMa);
        break;
      }
      if (wt && typeof wt.currentA === 'number' && Number.isFinite(wt.currentA) && Math.abs(wt.currentA) > 0) {
        wireCurrentMa = Math.abs(wt.currentA) * 1000;
        break;
      }
    }
  }
  const currentCandidates = [
    measuredCurrentMa,
    dmmCurrentMa,
    Number.isFinite(reportedCurrent) ? reportedCurrent : null,
    componentBranchCurrentMa,
    wireCurrentMa,
  ].filter((current): current is number => typeof current === 'number' && Number.isFinite(current));
  const currentMa = currentCandidates.length > 0
    ? Math.max(...currentCandidates.map(Math.abs))
    : null;
  const broken = fault === 'open' || fault === 'short' || Boolean(metric.broken || metric.blown || metric.shortCircuit);
  const on = !broken && (
    metric.on === true ||
    (typeof metric.brightness === 'number' && metric.brightness > 0) ||
    (currentMa !== null && currentMa >= 0.5)
  );
  return { on, broken, currentMa };
}

export function getLabVisualFamily(dut: LabDut): 'wire' | 'led' | 'resistor' | 'capacitor' | 'inductor' | 'transistor' | 'ic' | 'generic' {
  const id = `${dut.id} ${dut.category} ${dut.displayName}`.toLowerCase();
  if (/\bwire\b/.test(id)) return 'wire';
  if (/led/.test(id)) return 'led';
  if (/resistor|fuse/.test(id)) return 'resistor';
  if (/capacitor/.test(id)) return 'capacitor';
  if (/inductor/.test(id)) return 'inductor';
  if (/bjt|transistor|mosfet/.test(id)) return 'transistor';
  if (/ic|gate|logic|timer|opamp|comparator|custom/.test(id)) return 'ic';
  return 'generic';
}

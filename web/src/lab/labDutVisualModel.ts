import type { LabDut, LabFault } from './labTestBenchBuilder';
import type { SimulateResponsePayload } from '../core/api/simulateClient';

export interface LabLedState {
  on: boolean;
  broken: boolean;
  currentMa: number | null;
}

export function resolveLabLedState(
  result: SimulateResponsePayload | null,
  fault: LabFault,
): LabLedState {
  const raw = result?.componentMetrics?.DUT;
  const metric = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const milliampValue = metric.currentMa ?? metric.current_ma;
  const ampValue = metric.currentA ?? metric.current_a;
  const reportedCurrent = milliampValue !== undefined
    ? Number(milliampValue)
    : ampValue !== undefined ? Number(ampValue) * 1000 : Number.NaN;
  const measuredCurrentMa = result?.dmm.mode === 'a' && result.dmm.value !== null
    ? Math.abs(result.dmm.value) * (result.dmm.unit.toLowerCase() === 'a' ? 1000 : 1)
    : null;
  const currentMa = Number.isFinite(reportedCurrent)
    ? Math.abs(reportedCurrent)
    : measuredCurrentMa;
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

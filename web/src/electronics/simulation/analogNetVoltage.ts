import type { NodeProbeTelemetry } from '../../core/api/simulateClient';

interface AnalogNetDriver {
  componentId: string;
  pinName: string;
}

export function readAnalogNetVoltage(
  drivers: readonly AnalogNetDriver[],
  telemetry: Record<string, NodeProbeTelemetry> | null
): string {
  if (!telemetry) return '—';
  for (const driver of drivers) {
    const voltage = telemetry[`${driver.componentId}.${driver.pinName}`]?.voltageV;
    if (typeof voltage === 'number' && Number.isFinite(voltage)) {
      return `${voltage.toFixed(3)} V`;
    }
  }
  return '—';
}

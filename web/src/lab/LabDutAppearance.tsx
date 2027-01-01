import type { CSSProperties } from 'react';
import type { SimulateResponsePayload } from '../core/api/simulateClient';
import type { LabDut, LabFault } from './labTestBenchBuilder';
import { getLabVisualFamily, getWireVisualThickness, resolveLabLedState } from './labDutVisualModel';

interface LabDutAppearanceProps {
  dut: LabDut;
  properties: Record<string, unknown>;
  fault: LabFault;
  result: SimulateResponsePayload | null;
}

const MATERIAL_COLORS: Record<string, string> = {
  copper: '#d88743',
  silver: '#cbd5e1',
  tinned_copper: '#aeb8c6',
  aluminum: '#b7c3d0',
  brass: '#d6ad45',
  steel: '#8492a6',
  nichrome: '#db5b41',
};

export function LabDutAppearance({ dut, properties, fault, result }: LabDutAppearanceProps) {
  const family = getLabVisualFamily(dut);
  const metric = result?.componentMetrics?.DUT && typeof result.componentMetrics.DUT === 'object'
    ? result.componentMetrics.DUT as Record<string, unknown>
    : {};
  const broken = fault === 'open' || fault === 'short' || Boolean(metric.broken || metric.blown || metric.shortCircuit);
  const milliampValue = metric.currentMa ?? metric.current_ma;
  const ampValue = metric.currentA ?? metric.current_a;
  const currentMa = milliampValue !== undefined ? Number(milliampValue) : Number(ampValue) * 1000;
  const currentText = Number.isFinite(currentMa) ? `${Math.abs(currentMa).toFixed(2)} mA` : 'Not measured';
  const led = resolveLabLedState(result, fault);
  const material = String(properties.material || 'copper').toLowerCase();
  const wireColor = MATERIAL_COLORS[material] || MATERIAL_COLORS.copper;
  const wireWidth = getWireVisualThickness(properties.awg);
  const valueLabel = family === 'wire'
    ? `${String(properties.awg ?? 22)} AWG · ${String(properties.lengthMeters ?? 1)} m · ${material.replace('_', ' ')}`
    : family === 'resistor'
      ? `${String(properties.resistance ?? properties.resistanceOhm ?? '—')} Ω`
      : family === 'capacitor'
        ? `${String(properties.capacitance ?? '—')} F`
        : family === 'inductor'
          ? `${String(properties.inductance ?? '—')} H`
          : dut.category;
  const statusLabel = fault !== 'none'
    ? `FAULT · ${fault.replaceAll('_', ' ')}`
    : result?.source === 'backend'
      ? led.on ? 'POWERED · LED ON' : broken ? 'BROKEN / OPEN' : 'SOLVER RESULT'
      : result?.source === 'local_preview' ? 'PREVIEW · NOT MEASURED' : 'READY · RUN TEST';

  const wireStyle = { color: wireColor, filter: result?.source === 'backend' && !broken && Number.isFinite(currentMa) && currentMa > 100 ? 'drop-shadow(0 0 7px #fb923c)' : undefined } as CSSProperties;

  return (
    <section className="rounded-xl border border-slate-800 bg-[#060a13] p-3" aria-label="DUT appearance preview">
      <div className="mb-2 flex items-center justify-between gap-2 text-[9px] uppercase tracking-widest">
        <span className="font-bold text-slate-400">Live DUT Appearance</span>
        <span className={fault === 'none' ? 'text-cyan-300' : 'text-rose-300'}>{statusLabel}</span>
      </div>
      <svg viewBox="0 0 360 150" role="img" aria-label={`${dut.displayName}: ${statusLabel}`} className="h-36 w-full rounded-lg bg-[#080e19]">
        {family === 'wire' && (
          <g style={wireStyle}>
            {fault === 'open'
              ? <><path d={`M35 74 H${165 - wireWidth}`} stroke="currentColor" strokeWidth={wireWidth} strokeLinecap="round" /><path d={`M${195 + wireWidth} 74 H325`} stroke="currentColor" strokeWidth={wireWidth} strokeLinecap="round" /></>
              : <path d="M35 74 H325" stroke="currentColor" strokeWidth={wireWidth} strokeLinecap="round" />}
            {fault === 'corroded' && <><circle cx="180" cy="74" r="13" fill="#7f1d1d" stroke="#f87171" strokeWidth="2" /><path d="M174 68l12 12m0-12l-12 12" stroke="#fecaca" strokeWidth="2" /></>}
            <circle cx="35" cy="74" r="5" fill="#cbd5e1" /><circle cx="325" cy="74" r="5" fill="#cbd5e1" />
          </g>
        )}
        {family === 'led' && (
          <g>
            {led.on && <circle cx="180" cy="73" r="48" fill="#fb7185" opacity=".14" />}
            <path d="M112 73H152M208 73H248" stroke="#cbd5e1" strokeWidth="4" strokeLinecap="round" />
            <path d="M152 48L204 73L152 98Z" fill={led.broken ? '#334155' : led.on ? '#fb7185' : '#881337'} stroke={led.broken ? '#94a3b8' : '#fda4af'} strokeWidth="3" />
            <path d="M208 46V100" stroke="#e2e8f0" strokeWidth="4" />
            {led.on && <><path d="M187 40l18-18m-6 2l6-2-2 6M200 52l18-18m-6 2l6-2-2 6" fill="none" stroke="#fda4af" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></>}
            {led.broken && <path d="M164 54l12 13-7 8 15 13" fill="none" stroke="#fca5a5" strokeWidth="4" />}
          </g>
        )}
        {family === 'resistor' && (
          <g>
            <path d="M30 75H105M255 75H330" stroke="#cbd5e1" strokeWidth="4" />
            <rect x="105" y="46" width="150" height="58" rx="18" fill={broken ? '#475569' : '#c99862'} stroke="#f1d5b5" strokeWidth="2" />
            <path d="M138 47V103M165 47V103M192 47V103M219 47V103" stroke={broken ? '#64748b' : '#7c2d12'} strokeWidth="8" />
            {broken && <path d="M170 48l-8 22 17 9-9 24" fill="none" stroke="#fca5a5" strokeWidth="4" />}
          </g>
        )}
        {family === 'capacitor' && (
          <g>
            <path d="M35 75H165M195 75H325" stroke="#cbd5e1" strokeWidth="4" />
            <path d="M165 42V108M195 42V108" stroke={broken ? '#64748b' : '#67e8f9'} strokeWidth="7" strokeLinecap="round" />
            {fault === 'leaky' && <path d="M178 37c-9 12 9 15 0 27s9 15 0 27" fill="none" stroke="#fbbf24" strokeWidth="3" />}
          </g>
        )}
        {family === 'inductor' && (
          <g fill="none" stroke={broken ? '#64748b' : '#fbbf24'} strokeWidth="5">
            <path d="M30 75H100M260 75H330" stroke="#cbd5e1" />
            {[0, 1, 2, 3, 4].map((index) => <path key={index} d={`M${100 + index * 32} 75a16 25 0 1 1 32 0a16 25 0 1 1 32 0`} />)}
          </g>
        )}
        {(family === 'transistor' || family === 'generic') && (
          <g>
            <circle cx="180" cy="74" r="42" fill="#111827" stroke={fault === 'none' ? '#38bdf8' : '#fb7185'} strokeWidth="3" />
            <path d="M150 52V96M150 74H183M183 74L215 43M183 74L215 105" fill="none" stroke="#cbd5e1" strokeWidth="4" strokeLinecap="round" />
            {broken && <path d="M165 59l12 13-9 10 14 12" fill="none" stroke="#fca5a5" strokeWidth="4" />}
          </g>
        )}
        {family === 'ic' && (
          <g>
            <rect x="117" y="25" width="126" height="100" rx="8" fill="#111827" stroke={fault === 'none' ? '#38bdf8' : '#fb7185'} strokeWidth="3" />
            <path d="M171 25v10a9 9 0 0 0 18 0V25" fill="#080e19" stroke="#94a3b8" strokeWidth="2" />
            {Array.from({ length: Math.min(6, Math.ceil(dut.ports.length / 2)) }, (_, index) => {
              const y = 42 + index * 15;
              return <g key={index}><path d={`M117 ${y}H95M243 ${y}H265`} stroke="#cbd5e1" strokeWidth="3" /><circle cx="95" cy={y} r="3" fill="#67e8f9" /><circle cx="265" cy={y} r="3" fill="#34d399" /></g>;
            })}
            <text x="180" y="81" textAnchor="middle" fill="#e2e8f0" fontSize="11" fontFamily="monospace">{dut.displayName.slice(0, 18)}</text>
            {broken && <path d="M156 48l13 15-8 12 18 14" fill="none" stroke="#fca5a5" strokeWidth="3" />}
          </g>
        )}
        <text x="180" y="143" textAnchor="middle" fill="#94a3b8" fontSize="10" fontFamily="monospace">{valueLabel}</text>
      </svg>
      <div className="mt-2 flex flex-wrap justify-between gap-2 text-[10px] text-slate-400">
        <span>{family === 'wire' ? `Conductor diameter visualized from ${String(properties.awg ?? 22)} AWG` : dut.displayName}</span>
        <span>Current: {currentText}</span>
      </div>
    </section>
  );
}

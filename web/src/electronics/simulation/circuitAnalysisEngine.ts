import {
  buildIsolatedNets,
  solveRealWorldCircuit,
} from './RealWorldCircuitSolver';
import {
  CircuitLoopState,
  getRealWorldSpec,
} from '../electrical/realWorldSpecs';
import { buildComponentLabelMap } from '../../editor/workspace/schematicAnnotations';

export type TransientWaveformMode = 'step' | 'sine' | 'pulse';

export interface DcNodeOperatingMetric {
  componentId: string;
  ref: string;
  name: string;
  definitionId: string;
  voltageAcrossV: number;
  currentMa: number;
  powerMw: number;
  conducting: boolean;
  faultCode?: string;
}

export interface DcOperatingPointReport {
  loopState: CircuitLoopState;
  sourceVoltageV: number;
  totalCurrentMa: number;
  totalPowerMw: number;
  faultCount: number;
  statusLabel: string;
  components: DcNodeOperatingMetric[];
}

export interface DcSweepPoint {
  voltageV: number;
  currentMa: number;
  powerMw: number;
  activeFaults: number;
  loopState: CircuitLoopState;
}

export interface TransientPoint {
  timeMs: number;
  sourceV: number;
  responseV: number;
  loadCurrentMa: number;
  powerMw: number;
}

export interface AcSweepPoint {
  frequencyHz: number;
  magnitudeDb: number;
  gainLinear: number;
  phaseDeg: number;
  impedanceOhm: number;
}

export interface AcFrequencySweepResult {
  points: AcSweepPoint[];
  cutoffHz: number | null;
  resonantHz: number | null;
  topologyLabel: string;
}

function cloneComponentsForSweep(
  components: readonly any[],
  sourceOverrideV?: number
): any[] {
  let appliedToPrimary = false;
  return components.map((comp) => {
    const clonedProps = comp?.properties ? { ...comp.properties } : {};
    // Reset latched fault states so sweep explores each voltage cleanly
    delete clonedProps.broken;
    delete clonedProps.blown;
    delete clonedProps.overheated;
    delete clonedProps.shortCircuit;
    delete clonedProps.spark;
    delete clonedProps.faultCode;
    delete clonedProps.faultMessage;
    delete clonedProps._sim;

    if (typeof sourceOverrideV === 'number') {
      const fam = getRealWorldSpec(comp).family;
      if ((fam === 'source_dc' || fam === 'source_ac') && !appliedToPrimary) {
        appliedToPrimary = true;
        clonedProps.voltage = sourceOverrideV;
        clonedProps.emf = sourceOverrideV;
        clonedProps.amplitude = sourceOverrideV;
        clonedProps.value = `${sourceOverrideV}V`;
      }
    }

    return {
      ...comp,
      properties: clonedProps,
      pins: Array.isArray(comp.pins) ? comp.pins.map((p: any) => ({ ...p })) : [],
    };
  });
}

function cloneWiresClean(wires: readonly any[]): any[] {
  return wires.map((w) => ({
    ...w,
    broken: false,
    overheated: false,
    spark: false,
    faultCode: undefined,
    faultMessage: undefined,
  }));
}

/**
 * Computes DC operating point telemetry cleanly without altering live canvas state.
 */
export function computeDcOperatingPoint(
  components: readonly any[],
  wires: readonly any[],
  forceCloseSwitches = false
): DcOperatingPointReport {
  const safeComps = cloneComponentsForSweep(components);
  const safeWires = cloneWiresClean(wires);
  const labelMap = buildComponentLabelMap(safeComps as any);

  const summary = solveRealWorldCircuit(safeComps, safeWires, {
    mutateComponents: false,
    isRunning: true,
    forceCloseSwitches,
  });

  const rows: DcNodeOperatingMetric[] = safeComps.map((c) => {
    const m = summary.componentMetrics[c.id];
    const label = labelMap.get(c.id);
    return {
      componentId: c.id,
      ref: label?.reference ?? c.id,
      name: c.name || c.definitionId,
      definitionId: c.definitionId,
      voltageAcrossV: m?.voltageAcrossV ?? 0,
      currentMa: m?.currentMa ?? 0,
      powerMw: m?.powerMw ?? 0,
      conducting: m?.conducting ?? false,
      faultCode: m?.faultCode,
    };
  });

  return {
    loopState: summary.loopState,
    sourceVoltageV: summary.sourceVoltageV,
    totalCurrentMa: summary.totalCurrentMa,
    totalPowerMw: summary.totalPowerMw,
    faultCount: summary.faultCount,
    statusLabel: summary.statusLabel,
    components: rows,
  };
}

/**
 * Sweeps the primary voltage source from startV to endV and evaluates MNA response at each step.
 */
export function runDcSupplySweep(
  components: readonly any[],
  wires: readonly any[],
  startV = 0,
  endV = 12,
  steps = 25,
  forceCloseSwitches = false
): DcSweepPoint[] {
  const safeSteps = Math.max(2, Math.min(121, Math.round(steps)));
  const cleanWires = cloneWiresClean(wires);
  const points: DcSweepPoint[] = [];

  for (let i = 0; i < safeSteps; i++) {
    const ratio = safeSteps === 1 ? 0 : i / (safeSteps - 1);
    const v = startV + (endV - startV) * ratio;
    const sweptComps = cloneComponentsForSweep(components, v);
    const res = solveRealWorldCircuit(sweptComps, cleanWires, {
      mutateComponents: false,
      isRunning: true,
      forceCloseSwitches,
    });

    points.push({
      voltageV: Number(v.toFixed(3)),
      currentMa: Number(res.totalCurrentMa.toFixed(4)),
      powerMw: Number(res.totalPowerMw.toFixed(4)),
      activeFaults: res.faultCount,
      loopState: res.loopState,
    });
  }

  return points;
}

/**
 * Extracts effective R, C, L aggregates for reactive time-domain and Bode modeling.
 */
function extractRclSummary(components: readonly any[]) {
  let totalR = 0;
  let rCount = 0;
  let totalC = 0;
  let cCount = 0;
  let totalL = 0;
  let lCount = 0;
  let nominalSourceV = 0;
  let acFreqHz = 60;

  for (const c of components) {
    const spec = getRealWorldSpec(c);
    if (spec.family === 'source_dc') {
      nominalSourceV = Math.max(nominalSourceV, spec.nominalVoltageV ?? 5);
    } else if (spec.family === 'source_ac') {
      nominalSourceV = Math.max(nominalSourceV, spec.amplitudeV ?? 5);
      acFreqHz = Math.max(0.1, spec.frequencyHz ?? 60);
    } else if (spec.family === 'resistor' || spec.family === 'potentiometer') {
      totalR += Math.max(1e-3, spec.resistanceOhm ?? 1000);
      rCount++;
    } else if (spec.family === 'capacitor') {
      totalC += Math.max(1e-12, spec.capacitanceF ?? 1e-6);
      cCount++;
    } else if (spec.family === 'inductor') {
      totalL += Math.max(1e-9, spec.inductanceH ?? 1e-3);
      lCount++;
    }
  }

  return {
    rEq: rCount > 0 ? totalR : 1000,
    rCount,
    cEq: cCount > 0 ? totalC : 0,
    cCount,
    lEq: lCount > 0 ? totalL : 0,
    lCount,
    nominalSourceV: nominalSourceV > 0 ? nominalSourceV : 5,
    acFreqHz,
  };
}

/**
 * Generates time-domain transient simulation points over durationMs.
 * Captures source excitation, reactive RC/RL envelope dynamics, current, and power.
 */
export function runTransientSweep(
  components: readonly any[],
  wires: readonly any[],
  durationMs = 50,
  steps = 60,
  waveformMode: TransientWaveformMode = 'step',
  forceCloseSwitches = false
): TransientPoint[] {
  const safeSteps = Math.max(8, Math.min(240, Math.round(steps)));
  const safeDurationMs = Math.max(0.1, durationMs);
  const { rEq, cEq, lEq, nominalSourceV, acFreqHz } = extractRclSummary(components);
  const cleanWires = cloneWiresClean(wires);

  // Baseline steady-state MNA conductance (when excited at nominalSourceV)
  const baseComps = cloneComponentsForSweep(components, nominalSourceV);
  const baseSolve = solveRealWorldCircuit(baseComps, cleanWires, {
    mutateComponents: false,
    isRunning: true,
    forceCloseSwitches,
  });
  const steadyConductance =
    nominalSourceV > 0 && baseSolve.loopState !== 'OPEN'
      ? Math.max(0, (baseSolve.totalCurrentMa / 1000) / nominalSourceV)
      : 0;

  const tauRcSeconds = cEq > 0 ? Math.max(1e-6, rEq * cEq) : 0;
  const tauRlSeconds = lEq > 0 ? Math.max(1e-6, lEq / Math.max(1, rEq)) : 0;

  // Cycle rate when waveformMode === 'sine' or 'pulse': at least 2 full cycles in window
  const effectiveFreqHz = Math.max(acFreqHz, 2000 / safeDurationMs);
  const points: TransientPoint[] = [];

  let capStateV = 0;
  let indCurrentScale = 0;
  const dtSeconds = (safeDurationMs / 1000) / Math.max(1, safeSteps - 1);

  for (let i = 0; i < safeSteps; i++) {
    const tMs = safeSteps === 1 ? 0 : (i / (safeSteps - 1)) * safeDurationMs;
    const tSec = tMs / 1000;

    let srcV = nominalSourceV;
    if (waveformMode === 'step') {
      srcV = i === 0 ? 0 : nominalSourceV;
    } else if (waveformMode === 'sine') {
      srcV = nominalSourceV * Math.sin(2 * Math.PI * effectiveFreqHz * tSec);
    } else if (waveformMode === 'pulse') {
      const phase = (tSec * effectiveFreqHz) % 1;
      srcV = phase < 0.5 ? nominalSourceV : 0;
    }

    // Reactive integration (Euler / exponential relaxation)
    if (tauRcSeconds > 0) {
      const alpha = 1 - Math.exp(-dtSeconds / tauRcSeconds);
      capStateV += alpha * (srcV - capStateV);
    } else {
      capStateV = srcV;
    }

    if (tauRlSeconds > 0) {
      const alphaL = 1 - Math.exp(-dtSeconds / tauRlSeconds);
      const targetScale = nominalSourceV !== 0 ? srcV / nominalSourceV : 0;
      indCurrentScale += alphaL * (targetScale - indCurrentScale);
    }

    let responseV = cEq > 0 ? capStateV : srcV;
    if (baseSolve.loopState === 'OPEN') {
      responseV = 0;
    }

    let instCurrentMa = 0;
    if (baseSolve.loopState !== 'OPEN') {
      if (cEq > 0) {
        // Charging current through effective series path + DC load path
        const dv = srcV - capStateV;
        const capCurrentA = dv / Math.max(1, rEq);
        instCurrentMa = (capCurrentA + capStateV * steadyConductance) * 1000;
      } else if (lEq > 0) {
        instCurrentMa = indCurrentScale * baseSolve.totalCurrentMa;
      } else {
        const scale = nominalSourceV !== 0 ? srcV / nominalSourceV : 0;
        instCurrentMa = scale * baseSolve.totalCurrentMa;
      }
    }

    const powerMw = Math.abs(srcV * instCurrentMa);

    points.push({
      timeMs: Number(tMs.toFixed(3)),
      sourceV: Number(srcV.toFixed(3)),
      responseV: Number(responseV.toFixed(3)),
      loadCurrentMa: Number(instCurrentMa.toFixed(3)),
      powerMw: Number(powerMw.toFixed(3)),
    });
  }

  return points;
}

/**
 * Computes logarithmic AC Bode Magnitude (dB), Linear Gain, Phase (deg), and Impedance (Ω).
 */
export function runAcFrequencySweep(
  components: readonly any[],
  wires: readonly any[],
  startHz = 1,
  endHz = 1_000_000,
  pointsPerDecade = 8
): AcFrequencySweepResult {
  const fMin = Math.max(0.1, startHz);
  const fMax = Math.max(fMin * 10, endHz);
  const decades = Math.log10(fMax / fMin);
  const totalPoints = Math.max(10, Math.min(120, Math.round(decades * pointsPerDecade) + 1));

  const { rEq, cEq, lEq } = extractRclSummary(components);
  const hasC = cEq > 0;
  const hasL = lEq > 0;
  const hasWires = wires.length > 0;

  let topologyLabel = 'Resistive Flatband';
  let cutoffHz: number | null = null;
  let resonantHz: number | null = null;

  if (hasC && hasL) {
    topologyLabel = 'Series/Shunt RLC Resonant Network';
    resonantHz = 1 / (2 * Math.PI * Math.sqrt(lEq * cEq));
    cutoffHz = resonantHz;
  } else if (hasC) {
    topologyLabel = 'RC First-Order Low-Pass Response';
    cutoffHz = 1 / (2 * Math.PI * rEq * cEq);
  } else if (hasL) {
    topologyLabel = 'RL First-Order Low-Pass Response';
    cutoffHz = rEq / (2 * Math.PI * lEq);
  }

  const points: AcSweepPoint[] = [];

  for (let i = 0; i < totalPoints; i++) {
    const frac = totalPoints === 1 ? 0 : i / (totalPoints - 1);
    const freq = fMin * Math.pow(fMax / fMin, frac);
    const omega = 2 * Math.PI * freq;

    let realH = hasWires ? 1 : 0;
    let imagH = 0;
    let zMag = rEq;

    if (hasWires) {
      if (hasC && hasL) {
        // RLC damped second-order divider across capacitor: H(jw) = 1 / ((1 - w^2 LC) + j w R C)
        const reDen = 1 - omega * omega * lEq * cEq;
        const imDen = omega * rEq * cEq;
        const denSq = Math.max(1e-18, reDen * reDen + imDen * imDen);
        realH = reDen / denSq;
        imagH = -imDen / denSq;
        const xNet = omega * lEq - 1 / (omega * cEq);
        zMag = Math.hypot(rEq, xNet);
      } else if (hasC) {
        // RC low-pass: H(jw) = 1 / (1 + j w R C)
        const imDen = omega * rEq * cEq;
        const denSq = 1 + imDen * imDen;
        realH = 1 / denSq;
        imagH = -imDen / denSq;
        zMag = Math.hypot(rEq, 1 / (omega * cEq));
      } else if (hasL) {
        // RL low-pass across R: H(jw) = R / (R + j w L) = 1 / (1 + j w L/R)
        const imDen = (omega * lEq) / rEq;
        const denSq = 1 + imDen * imDen;
        realH = 1 / denSq;
        imagH = -imDen / denSq;
        zMag = Math.hypot(rEq, omega * lEq);
      }
    }

    const gain = Math.hypot(realH, imagH);
    const magDb = gain > 1e-9 ? 20 * Math.log10(gain) : -120;
    const phaseDeg = (Math.atan2(imagH, realH) * 180) / Math.PI;

    points.push({
      frequencyHz: Number(freq.toPrecision(4)),
      magnitudeDb: Number(magDb.toFixed(2)),
      gainLinear: Number(gain.toFixed(4)),
      phaseDeg: Number(phaseDeg.toFixed(1)),
      impedanceOhm: Number(zMag.toFixed(2)),
    });
  }

  return {
    points,
    cutoffHz: cutoffHz !== null && Number.isFinite(cutoffHz) ? Number(cutoffHz.toFixed(2)) : null,
    resonantHz: resonantHz !== null && Number.isFinite(resonantHz) ? Number(resonantHz.toFixed(2)) : null,
    topologyLabel,
  };
}

/**
 * Generates an open-source SPICE3 / ngspice compatible netlist (.cir).
 */
export function generateSpiceNetlist(
  components: readonly any[],
  wires: readonly any[],
  projectName = 'SSVisionLab_Circuit'
): string {
  const safeComps = Array.isArray(components) ? components : [];
  const safeWires = Array.isArray(wires) ? wires : [];
  const labelMap = buildComponentLabelMap(safeComps as any);
  const nets = buildIsolatedNets(safeComps, safeWires);

  // Assign SPICE node names: any net connected to a ground symbol gets '0'
  const groundIds = new Set(
    safeComps
      .filter((c) => getRealWorldSpec(c).family === 'ground')
      .map((c) => c.id)
  );

  const pinToNode = new Map<string, string>();
  let nodeCounter = 1;

  for (const net of nets) {
    const isGnd = net.pins.some((p) => groundIds.has(p.componentId));
    const nodeName = isGnd ? '0' : `N${String(nodeCounter++).padStart(3, '0')}`;
    for (const p of net.pins) {
      pinToNode.set(`${p.componentId}::${String(p.pinName).toUpperCase()}`, nodeName);
    }
  }

  const getPinNode = (comp: any, fallbackIndex: number): string => {
    const pin = Array.isArray(comp?.pins) ? comp.pins[fallbackIndex] : null;
    if (!pin) return `NC_${comp.id}_${fallbackIndex}`;
    const key = `${comp.id}::${String(pin.name || pin.id || '').toUpperCase()}`;
    return pinToNode.get(key) || `NC_${comp.id}_${fallbackIndex}`;
  };

  const lines: string[] = [
    `* SSVisionLab SPICE3 / ngspice Netlist — ${projectName}`,
    `* Generated: ${new Date().toISOString()}`,
    `* Compatible with free desktop tools: ngspice, KiCad, QUCS-S, LTspice`,
    '',
  ];

  let needsDiodeModel = false;
  let needsLedModel = false;
  let primarySourceRef: string | null = null;
  let primarySourceV = 5;

  for (const comp of safeComps) {
    const spec = getRealWorldSpec(comp);
    if (spec.family === 'ground' || (comp.definitionId || '').toLowerCase() === 'wire_junction') {
      continue;
    }

    const rawRef = (labelMap.get(comp.id)?.reference || comp.id).replace(/[^A-Za-z0-9_]/g, '');
    const n1 = getPinNode(comp, 0);
    const n2 = getPinNode(comp, 1);

    if (spec.family === 'source_dc') {
      const ref = rawRef.startsWith('V') ? rawRef : `V_${rawRef}`;
      const v = spec.nominalVoltageV ?? 5;
      if (!primarySourceRef) {
        primarySourceRef = ref;
        primarySourceV = v;
      }
      lines.push(`${ref} ${n1} ${n2} DC ${v}`);
    } else if (spec.family === 'source_ac') {
      const ref = rawRef.startsWith('V') ? rawRef : `V_${rawRef}`;
      const amp = spec.amplitudeV ?? 5;
      const freq = spec.frequencyHz ?? 60;
      if (!primarySourceRef) {
        primarySourceRef = ref;
        primarySourceV = amp;
      }
      lines.push(`${ref} ${n1} ${n2} SIN(0 ${amp} ${freq})`);
    } else if (spec.family === 'resistor' || spec.family === 'potentiometer') {
      const ref = rawRef.startsWith('R') ? rawRef : `R_${rawRef}`;
      const r = spec.resistanceOhm ?? 1000;
      lines.push(`${ref} ${n1} ${n2} ${r}`);
    } else if (spec.family === 'capacitor') {
      const ref = rawRef.startsWith('C') ? rawRef : `C_${rawRef}`;
      const c = spec.capacitanceF ?? 1e-6;
      lines.push(`${ref} ${n1} ${n2} ${c}`);
    } else if (spec.family === 'inductor') {
      const ref = rawRef.startsWith('L') ? rawRef : `L_${rawRef}`;
      const l = spec.inductanceH ?? 1e-3;
      lines.push(`${ref} ${n1} ${n2} ${l}`);
    } else if (spec.family === 'led') {
      needsLedModel = true;
      const ref = rawRef.startsWith('D') ? rawRef : `D_${rawRef}`;
      lines.push(`${ref} ${n1} ${n2} D_LED`);
    } else if (spec.family === 'diode' || spec.family === 'zener') {
      needsDiodeModel = true;
      const ref = rawRef.startsWith('D') ? rawRef : `D_${rawRef}`;
      lines.push(`${ref} ${n1} ${n2} D_STD`);
    } else if (spec.family === 'fuse' || spec.family === 'switch') {
      const ref = `R_${rawRef}`;
      const closed = spec.family === 'fuse' || Boolean(comp.properties?.closed ?? comp.properties?.pressed ?? true);
      lines.push(`${ref} ${n1} ${n2} ${closed ? (spec.contactResistanceOhm ?? 0.05) : 1e9}`);
    } else {
      lines.push(`* ${rawRef} (${comp.definitionId}) nodes: ${n1} ${n2}`);
    }
  }

  lines.push('');
  if (needsDiodeModel) {
    lines.push('.model D_STD D(IS=2.52e-9 N=1.752 RS=0.568 BV=75 IBV=1e-4)');
  }
  if (needsLedModel) {
    lines.push('.model D_LED D(IS=1e-18 N=2.1 RS=5.0 EG=2.1 BV=5)');
  }

  lines.push('');
  lines.push('* Standard Analysis Directives');
  lines.push('.op');
  if (primarySourceRef) {
    lines.push(`.dc ${primarySourceRef} 0 ${Math.max(5, primarySourceV * 1.5).toFixed(1)} 0.25`);
  }
  lines.push('.tran 0.5m 50m');
  lines.push('.ac dec 10 1 1Meg');
  lines.push('.end');

  return lines.join('\n');
}

export function buildAnalysisCsv(headers: string[], rows: Array<Array<string | number>>): string {
  const escape = (v: string | number) => {
    const s = String(v);
    return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
}

export function buildChartSvg(opts: {
  title: string;
  xLabel: string;
  yLabel: string;
  series: Array<{ name: string; color: string; points: Array<{ x: number; y: number }> }>;
}): string {
  const width = 820;
  const height = 420;
  const padL = 72;
  const padR = 28;
  const padT = 48;
  const padB = 56;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allPts = opts.series.flatMap((s) => s.points);
  const minX = allPts.length ? Math.min(...allPts.map((p) => p.x)) : 0;
  const maxX = allPts.length ? Math.max(...allPts.map((p) => p.x)) : 1;
  const minY = allPts.length ? Math.min(...allPts.map((p) => p.y)) : 0;
  const maxY = allPts.length ? Math.max(...allPts.map((p) => p.y)) : 1;
  const spanX = Math.max(1e-9, maxX - minX);
  const spanY = Math.max(1e-9, maxY - minY);

  const mapX = (x: number) => padL + ((x - minX) / spanX) * plotW;
  const mapY = (y: number) => padT + plotH - ((y - minY) / spanY) * plotH;

  const polylines = opts.series
    .map((s) => {
      const ptsAttr = s.points
        .map((p) => `${mapX(p.x).toFixed(1)},${mapY(p.y).toFixed(1)}`)
        .join(' ');
      return `<polyline fill="none" stroke="${s.color}" stroke-width="2.4" points="${ptsAttr}" />`;
    })
    .join('\n  ');

  const gridLines: string[] = [];
  for (let i = 0; i <= 4; i++) {
    const gy = padT + (plotH * i) / 4;
    const gx = padL + (plotW * i) / 4;
    const yVal = maxY - (spanY * i) / 4;
    const xVal = minX + (spanX * i) / 4;
    gridLines.push(`<line x1="${padL}" y1="${gy}" x2="${padL + plotW}" y2="${gy}" stroke="#1d2942" stroke-dasharray="4 4" />`);
    gridLines.push(`<text x="${padL - 8}" y="${gy + 4}" fill="#94a3b8" font-size="11" font-family="monospace" text-anchor="end">${yVal.toFixed(2)}</text>`);
    gridLines.push(`<line x1="${gx}" y1="${padT}" x2="${gx}" y2="${padT + plotH}" stroke="#152036" stroke-dasharray="4 4" />`);
    gridLines.push(`<text x="${gx}" y="${padT + plotH + 18}" fill="#94a3b8" font-size="11" font-family="monospace" text-anchor="middle">${xVal.toFixed(1)}</text>`);
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="#060a13" rx="12" />
  <text x="${padL}" y="28" fill="#f8fafc" font-size="15" font-weight="bold" font-family="sans-serif">${opts.title}</text>
  ${gridLines.join('\n  ')}
  <rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="none" stroke="#334155" stroke-width="1.2" />
  ${polylines}
  <text x="${padL + plotW / 2}" y="${height - 14}" fill="#cbd5e1" font-size="12" font-family="sans-serif" text-anchor="middle">${opts.xLabel}</text>
  <text x="18" y="${padT + plotH / 2}" fill="#cbd5e1" font-size="12" font-family="sans-serif" text-anchor="middle" transform="rotate(-90 18 ${padT + plotH / 2})">${opts.yLabel}</text>
</svg>`;
}

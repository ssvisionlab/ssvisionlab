import {
  verifyCircuitDesign,
  type CircuitVerificationResult,
} from './circuitVerification';
import type { ERCViolation } from './ERCViolation';
import {
  AMBIENT_TEMP_C,
  formatCurrent,
  formatResistance,
  getRealWorldSpec,
} from './realWorldSpecs';
import { solveRealWorldCircuit } from '../simulation/RealWorldCircuitSolver';
import { buildComponentLabelMap } from '../../editor/workspace/schematicAnnotations';

export type DrcSeverity = 'ERROR' | 'WARNING' | 'INFO';

export interface DrcViolation {
  id: string;
  ruleId: string;
  ruleName: string;
  category: 'ERC' | 'PHYSICAL' | 'THERMAL' | 'POWER' | 'WIRING';
  severity: DrcSeverity;
  description: string;
  componentId?: string;
  wireId?: string;
  pinName?: string;
  recommendation?: string;
}

export interface DrcReport {
  passed: boolean;
  errorCount: number;
  warningCount: number;
  passedChecks: string[];
  violations: DrcViolation[];
  ercSummary: CircuitVerificationResult;
  checkedAtIso: string;
  summaryText: string;
}

interface Box2D {
  id: string;
  ref: string;
  name: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function getComponentBoundingBox(comp: any, ref: string): Box2D | null {
  const pos = comp?.transform?.position;
  if (!pos || typeof pos.x !== 'number' || typeof pos.y !== 'number') {
    return null;
  }
  const w = Number(comp?.definition?.width ?? comp?.width ?? 64);
  const h = Number(comp?.definition?.height ?? comp?.height ?? 44);
  const halfW = Math.max(16, w * 0.5);
  const halfH = Math.max(16, h * 0.5);
  return {
    id: comp.id,
    ref,
    name: comp.name || comp.definitionId || comp.id,
    x1: pos.x - halfW,
    y1: pos.y - halfH,
    x2: pos.x + halfW,
    y2: pos.y + halfH,
  };
}

function mapErcToDrcViolation(v: ERCViolation): DrcViolation {
  const ruleLower = (v.ruleId || '').toLowerCase();
  const category: DrcViolation['category'] =
    ruleLower.includes('wire') ? 'WIRING' :
    ruleLower.includes('heat') || ruleLower.includes('op') ? 'THERMAL' :
    ruleLower.includes('ov') || ruleLower.includes('oc') || ruleLower.includes('power') ? 'POWER' :
    'ERC';

  return {
    id: v.id,
    ruleId: v.ruleId,
    ruleName: v.ruleName,
    category,
    severity: v.severity,
    description: v.description,
    componentId: v.componentId || undefined,
    pinName: v.pinName,
  };
}

/**
 * Runs a combined Design Rule Check (DRC) + Electrical Rule Check (ERC)
 * without mutating live canvas components or wires.
 */
export function runFullDrcAudit(
  components: readonly any[],
  wires: readonly any[]
): DrcReport {
  const safeComps = Array.isArray(components) ? components : [];
  const safeWires = Array.isArray(wires) ? wires : [];
  const labelMap = buildComponentLabelMap(safeComps as any);
  const ercSummary = verifyCircuitDesign(safeComps, safeWires);
  const violations: DrcViolation[] = ercSummary.violations.map(mapErcToDrcViolation);
  const passedChecks: string[] = [];

  let nextId = 1;
  const pushDrc = (item: Omit<DrcViolation, 'id'>) => {
    violations.push({
      id: `drc_${nextId++}`,
      ...item,
    });
  };

  const compIdSet = new Set(safeComps.map((c) => c.id));

  // 1. Dangling / malformed wires & self-loops
  let wireTopologyErrors = 0;
  for (const w of safeWires) {
    if (!compIdSet.has(w.from) || !compIdSet.has(w.to)) {
      wireTopologyErrors++;
      pushDrc({
        ruleId: 'DRC_DANGLING_WIRE',
        ruleName: 'Wire Endpoint Integrity',
        category: 'WIRING',
        severity: 'ERROR',
        wireId: w.id,
        description: `Wire "${w.id}" references a missing component endpoint (${w.from} -> ${w.to}).`,
        recommendation: 'Delete and re-route the disconnected wire.',
      });
    } else if (w.from === w.to && (w.fromPin || '') === (w.toPin || '')) {
      wireTopologyErrors++;
      pushDrc({
        ruleId: 'DRC_SELF_LOOP_WIRE',
        ruleName: 'Zero-Length Self Loop',
        category: 'WIRING',
        severity: 'ERROR',
        wireId: w.id,
        componentId: w.from,
        description: `Wire "${w.id}" loops back onto the exact same pin (${w.from}.${w.fromPin}).`,
        recommendation: 'Remove the self-loop wire.',
      });
    }
  }
  if (safeWires.length > 0 && wireTopologyErrors === 0) {
    passedChecks.push('Wire Endpoint & Self-Loop Integrity');
  }

  // 2. Physical clearance & component overlap check
  const boxes: Box2D[] = [];
  for (const comp of safeComps) {
    const defId = (comp?.definitionId || '').toLowerCase();
    if (defId === 'wire_junction') continue;
    const ref = labelMap.get(comp.id)?.reference ?? comp.id;
    const b = getComponentBoundingBox(comp, ref);
    if (b) boxes.push(b);
  }

  let overlapCount = 0;
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const overlapX = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
      const overlapY = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
      if (overlapX > 4 && overlapY > 4) {
        overlapCount++;
        pushDrc({
          ruleId: 'DRC_PART_OVERLAP',
          ruleName: 'Component Courtyard Overlap',
          category: 'PHYSICAL',
          severity: 'ERROR',
          componentId: a.id,
          description: `Physical overlap between ${a.ref} (${a.name}) and ${b.ref} (${b.name}).`,
          recommendation: 'Separate overlapping footprints so pins and silkscreen stay legible.',
        });
      }
    }
  }
  if (safeComps.length > 1 && overlapCount === 0) {
    passedChecks.push('Component Courtyard Clearance');
  }

  // 3. Placement grid alignment (10px schematic grid)
  let offGridCount = 0;
  for (const comp of safeComps) {
    const pos = comp?.transform?.position;
    if (!pos || typeof pos.x !== 'number' || typeof pos.y !== 'number') continue;
    const rx = Math.abs(Math.round(pos.x) % 10);
    const ry = Math.abs(Math.round(pos.y) % 10);
    if ((rx !== 0 && rx !== 10) || (ry !== 0 && ry !== 10)) {
      offGridCount++;
      const ref = labelMap.get(comp.id)?.reference ?? comp.id;
      pushDrc({
        ruleId: 'DRC_GRID_SNAP',
        ruleName: 'Schematic Grid Alignment',
        category: 'PHYSICAL',
        severity: 'WARNING',
        componentId: comp.id,
        description: `${ref} is placed off the 10px schematic grid (${Math.round(pos.x)}, ${Math.round(pos.y)}).`,
        recommendation: 'Enable Snap to Grid or nudge component onto a 10px increment.',
      });
    }
  }
  if (safeComps.length > 0 && offGridCount === 0) {
    passedChecks.push('10px Schematic Grid Alignment');
  }

  // 4. Power derating & wire ampacity thermal DRC using dry MNA solve
  if (safeComps.length > 0 && safeWires.length > 0) {
    const dry = solveRealWorldCircuit(safeComps, safeWires, {
      mutateComponents: false,
      isRunning: true,
      forceCloseSwitches: true,
    });

    let powerIssues = 0;
    for (const comp of safeComps) {
      const spec = getRealWorldSpec(comp);
      const metric = dry.componentMetrics[comp.id];
      if (!metric) continue;
      const ratedW = spec.powerRatingW ?? spec.powerDissipationW;
      if (typeof ratedW === 'number' && ratedW > 0) {
        const powerW = Math.abs(metric.powerMw) / 1000;
        const ratio = powerW / ratedW;
        const ref = labelMap.get(comp.id)?.reference ?? comp.id;
        if (ratio > 1.0) {
          powerIssues++;
          pushDrc({
            ruleId: 'DRC_POWER_OVERLOAD',
            ruleName: 'Component Power Rating Exceeded',
            category: 'POWER',
            severity: 'ERROR',
            componentId: comp.id,
            description: `${ref} dissipates ${(powerW * 1000).toFixed(1)} mW, exceeding ${(ratedW * 1000).toFixed(0)} mW rated limit (${(ratio * 100).toFixed(0)}%).`,
            recommendation: 'Increase component wattage rating or add current-limiting resistance.',
          });
        } else if (ratio >= 0.75) {
          powerIssues++;
          pushDrc({
            ruleId: 'DRC_POWER_DERATING',
            ruleName: 'Component Thermal Derating (<25% Margin)',
            category: 'THERMAL',
            severity: 'WARNING',
            componentId: comp.id,
            description: `${ref} operates at ${(ratio * 100).toFixed(0)}% of rated power (${(powerW * 1000).toFixed(1)} / ${(ratedW * 1000).toFixed(0)} mW).`,
            recommendation: 'Design for <=75% continuous power derating for thermal reliability.',
          });
        }
      }
    }
    if (powerIssues === 0) {
      passedChecks.push('Component Power & Thermal Derating');
    }

    let ampacityIssues = 0;
    for (const wf of Object.values(dry.wireFlows)) {
      const loadRatio = wf.loadRatio ?? 0;
      const tempC = wf.temperatureC ?? AMBIENT_TEMP_C;
      if (loadRatio > 1.0) {
        ampacityIssues++;
        pushDrc({
          ruleId: 'DRC_WIRE_AMPACITY_EXCEEDED',
          ruleName: 'Conductor Ampacity Exceeded',
          category: 'THERMAL',
          severity: 'ERROR',
          wireId: wf.wireId,
          description: `Wire ${wf.wireId} (${wf.awg ?? 22} AWG) carries ${formatCurrent(wf.currentMa / 1000)}, above safe ${formatCurrent(wf.ampacityA ?? 0)} ampacity (~${tempC.toFixed(0)}°C).`,
          recommendation: 'Step down to a thicker wire gauge (lower AWG number).',
        });
      } else if (loadRatio >= 0.75) {
        ampacityIssues++;
        pushDrc({
          ruleId: 'DRC_WIRE_TEMP_MARGIN',
          ruleName: 'Conductor Thermal Margin',
          category: 'THERMAL',
          severity: 'WARNING',
          wireId: wf.wireId,
          description: `Wire ${wf.wireId} (${wf.awg ?? 22} AWG, ${formatResistance(wf.resistanceOhm ?? 0)}) is at ${(loadRatio * 100).toFixed(0)}% ampacity (~${tempC.toFixed(0)}°C).`,
          recommendation: 'Consider thicker AWG wire to reduce I²R heating and voltage drop.',
        });
      }
    }
    if (ampacityIssues === 0) {
      passedChecks.push('Wire Ampacity & Thermal Limits');
    }
  }

  if (ercSummary.errorCount === 0 && safeComps.length > 0 && safeWires.length > 0) {
    passedChecks.unshift('ERC Topology, Loop Closure & Short-Circuit Audit');
  }

  const errorCount = violations.filter((v) => v.severity === 'ERROR').length;
  const warningCount = violations.filter((v) => v.severity === 'WARNING').length;
  const passed = errorCount === 0 && safeComps.length > 0 && safeWires.length > 0;

  let summaryText = 'Ready';
  if (safeComps.length === 0) {
    summaryText = 'Place components to run DRC & ERC checks.';
  } else if (safeWires.length === 0) {
    summaryText = 'Connect wires to evaluate circuit rules.';
  } else if (errorCount > 0) {
    summaryText = `${errorCount} ${errorCount === 1 ? 'error' : 'errors'} and ${warningCount} ${warningCount === 1 ? 'warning' : 'warnings'} found.`;
  } else if (warningCount > 0) {
    summaryText = `Passed with ${warningCount} ${warningCount === 1 ? 'warning' : 'warnings'}.`;
  } else {
    summaryText = `All ${passedChecks.length} DRC & ERC checks passed with 0 issues.`;
  }

  return {
    passed,
    errorCount,
    warningCount,
    passedChecks,
    violations,
    ercSummary,
    checkedAtIso: new Date().toISOString(),
    summaryText,
  };
}

export function formatDrcReportText(report: DrcReport, projectName: string): string {
  const lines: string[] = [
    `SSVisionLab DRC & ERC Audit Report`,
    `Project: ${projectName}`,
    `Generated: ${report.checkedAtIso}`,
    `Status: ${report.passed ? 'PASSED' : 'FAILED'} (${report.errorCount} errors, ${report.warningCount} warnings)`,
    `Summary: ${report.summaryText}`,
    '',
    '=== PASSED CHECKS ===',
    ...(report.passedChecks.length > 0 ? report.passedChecks.map((c) => `[PASS] ${c}`) : ['(none)']),
    '',
    '=== VIOLATIONS & WARNINGS ===',
  ];

  if (report.violations.length === 0) {
    lines.push('None detected.');
  } else {
    for (const v of report.violations) {
      lines.push(`[${v.severity}] (${v.category}/${v.ruleId}) ${v.ruleName}: ${v.description}`);
      if (v.recommendation) {
        lines.push(`    -> Recommendation: ${v.recommendation}`);
      }
    }
  }

  return lines.join('\n');
}

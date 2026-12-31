import { Point2D, Rect2D } from './schematicAnnotations';

export interface LayoutComponentInput {
  id: string;
  definitionId: string;
  box: Rect2D;
  position: Point2D;
}

export interface LayoutWireInput {
  id: string;
  from: string;
  to: string;
}

function classifySchematicStage(definitionId: string): number {
  const id = (definitionId || '').toLowerCase();
  if (id === 'wire_junction') return 2;
  if (id.includes('ground') || id === 'gnd') return 4;
  if (
    id.includes('battery') ||
    id.includes('dc_voltage') ||
    id.includes('ac_voltage') ||
    id.includes('vcc') ||
    id.includes('vdd') ||
    id.includes('power') ||
    id.includes('voltage_source') ||
    id.includes('current_source') ||
    id.includes('dc_current') ||
    id.includes('ac_current') ||
    id.includes('function_gen') ||
    id.includes('clock') ||
    id.includes('crystal') ||
    id.includes('oscillator')
  ) {
    return 0;
  }
  if (
    id.includes('switch') ||
    id.includes('push_button') ||
    id.includes('button') ||
    id.includes('potentiometer') ||
    id.includes('fuse') ||
    id.includes('spst') ||
    id.includes('spdt') ||
    id.includes('dpdt')
  ) {
    return 1;
  }
  if (
    id.includes('led') ||
    id.includes('lamp') ||
    id.includes('motor') ||
    id.includes('buzzer') ||
    id.includes('voltmeter') ||
    id.includes('ammeter') ||
    id.includes('oscilloscope') ||
    id.includes('probe') ||
    id.includes('relay')
  ) {
    return 3;
  }
  return 2;
}

function snapValue(v: number, snapSize: number): number {
  if (snapSize <= 0) return Math.round(v);
  return Math.round(v / snapSize) * snapSize;
}

/**
 * Arranges schematic components into clean left-to-right signal-flow columns
 * with generous clearance and barycenter Y-ordering to avoid overlaps and minimize wire crossings.
 */
export function computeSchematicAutoLayout(
  components: readonly LayoutComponentInput[],
  wires: readonly LayoutWireInput[],
  snapSize = 20,
  origin: Point2D = { x: 140, y: 120 }
): Record<string, Point2D> {
  if (components.length === 0) return {};

  const compMap = new Map(components.map((c) => [c.id, c]));
  const neighbors = new Map<string, Set<string>>();
  for (const c of components) {
    neighbors.set(c.id, new Set());
  }
  for (const w of wires) {
    if (compMap.has(w.from) && compMap.has(w.to) && w.from !== w.to) {
      neighbors.get(w.from)!.add(w.to);
      neighbors.get(w.to)!.add(w.from);
    }
  }

  // BFS topological hop depth from sources (or leftmost/lowest-stage roots when no explicit battery exists)
  const hopDepth = new Map<string, number>();
  const queue: string[] = [];
  for (const c of components) {
    if (classifySchematicStage(c.definitionId) === 0) {
      hopDepth.set(c.id, 0);
      queue.push(c.id);
    }
  }

  const runBfs = () => {
    while (queue.length > 0) {
      const curr = queue.shift()!;
      const depth = hopDepth.get(curr)!;
      for (const nextId of neighbors.get(curr) || []) {
        const nextComp = compMap.get(nextId)!;
        if (classifySchematicStage(nextComp.definitionId) === 4) continue;
        if (!hopDepth.has(nextId)) {
          hopDepth.set(nextId, depth + 1);
          queue.push(nextId);
        }
      }
    }
  };
  runBfs();

  // Seed remaining disconnected sub-circuits or MCU-centric graphs so they also flow left-to-right
  const remaining = [...components]
    .filter((c) => !hopDepth.has(c.id) && classifySchematicStage(c.definitionId) !== 4)
    .sort((a, b) => classifySchematicStage(a.definitionId) - classifySchematicStage(b.definitionId) || a.position.x - b.position.x);
  for (const seed of remaining) {
    if (hopDepth.has(seed.id)) continue;
    hopDepth.set(seed.id, 0);
    queue.push(seed.id);
    runBfs();
  }

  // Group into ordered columns preserving stage & topological flow
  const columnBuckets = new Map<number, LayoutComponentInput[]>();
  let maxSignalCol = 0;
  for (const c of components) {
    const baseStage = classifySchematicStage(c.definitionId);
    if (baseStage === 4) continue;
    const col = hopDepth.has(c.id) ? hopDepth.get(c.id)! : baseStage;
    maxSignalCol = Math.max(maxSignalCol, col);
    const list = columnBuckets.get(col) || [];
    list.push(c);
    columnBuckets.set(col, list);
  }

  for (const c of components) {
    if (classifySchematicStage(c.definitionId) !== 4) continue;
    const adj = Array.from(neighbors.get(c.id) || []);
    let gndCol = maxSignalCol + 1;
    if (adj.length > 0) {
      const adjCols = adj.map((nid) => {
        for (const [colKey, bucket] of columnBuckets.entries()) {
          if (bucket.some((x) => x.id === nid)) return colKey;
        }
        return maxSignalCol;
      });
      gndCol = Math.max(...adjCols) + 1;
    }
    const list = columnBuckets.get(gndCol) || [];
    list.push(c);
    columnBuckets.set(gndCol, list);
  }

  const orderedCols = Array.from(columnBuckets.keys()).sort((a, b) => a - b);

  // Initial sort within each column by existing Y so relative order stays intuitive
  for (const col of orderedCols) {
    columnBuckets.get(col)!.sort((a, b) => a.position.y - b.position.y || a.id.localeCompare(b.id));
  }

  // Assign preliminary row indices, then run 2 barycenter passes using neighbor row averages
  const rowIndex = new Map<string, number>();
  for (const col of orderedCols) {
    columnBuckets.get(col)!.forEach((c, idx) => rowIndex.set(c.id, idx));
  }

  for (let pass = 0; pass < 2; pass++) {
    for (const col of orderedCols) {
      const bucket = columnBuckets.get(col)!;
      bucket.sort((a, b) => {
        const avgRow = (id: string) => {
          const adj = Array.from(neighbors.get(id) || []);
          if (adj.length === 0) return rowIndex.get(id) ?? 0;
          const sum = adj.reduce((acc, nid) => acc + (rowIndex.get(nid) ?? 0), 0);
          return sum / adj.length;
        };
        const diff = avgRow(a.id) - avgRow(b.id);
        return Math.abs(diff) > 0.05 ? diff : a.id.localeCompare(b.id);
      });
      bucket.forEach((c, idx) => rowIndex.set(c.id, idx));
    }
  }

  // Compute common horizontal rail center-Y per row index across columns so horizontal chains align cleanly
  const rowMaxHeights = new Map<number, number>();
  for (const col of orderedCols) {
    columnBuckets.get(col)!.forEach((comp, idx) => {
      rowMaxHeights.set(idx, Math.max(rowMaxHeights.get(idx) ?? 60, comp.box.height));
    });
  }

  const rowCenterY = new Map<number, number>();
  const verticalGap = 80;
  let railCursorTop = snapValue(origin.y, snapSize);
  const maxRows = Math.max(0, ...Array.from(rowMaxHeights.keys()).map((k) => k + 1));
  for (let r = 0; r < maxRows; r++) {
    const h = rowMaxHeights.get(r) ?? 60;
    rowCenterY.set(r, railCursorTop + h / 2);
    railCursorTop = snapValue(railCursorTop + h + verticalGap, snapSize);
  }

  // Compute grid-aligned non-overlapping world positions centered on their row rails
  const result: Record<string, Point2D> = {};
  const horizontalGap = 100;
  let colCursorX = snapValue(origin.x, snapSize);

  for (const col of orderedCols) {
    const bucket = columnBuckets.get(col)!;
    const maxColWidth = Math.max(80, ...bucket.map((c) => c.box.width));
    let prevBottomY = -Infinity;

    bucket.forEach((comp, idx) => {
      const colCenterX = colCursorX + maxColWidth / 2;
      const desiredBoxX = colCenterX - comp.box.width / 2;
      const railY = rowCenterY.get(idx) ?? origin.y + idx * 140;
      const minBoxY = prevBottomY === -Infinity ? -Infinity : prevBottomY + verticalGap;
      const desiredBoxY = Math.max(railY - comp.box.height / 2, minBoxY);

      const deltaX = comp.position.x - comp.box.x;
      const deltaY = comp.position.y - comp.box.y;
      const targetPosX = snapValue(desiredBoxX + deltaX, snapSize);
      const targetPosY = snapValue(desiredBoxY + deltaY, snapSize);
      result[comp.id] = { x: targetPosX, y: targetPosY };

      const placedTopY = targetPosY - deltaY;
      prevBottomY = placedTopY + comp.box.height;
    });

    colCursorX = snapValue(colCursorX + maxColWidth + horizontalGap, snapSize);
  }

  return result;
}

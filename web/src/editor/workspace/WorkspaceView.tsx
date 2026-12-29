import React, { useEffect, useRef, useState, useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Workspace } from './Workspace';
import {
  PlaceComponentCommand,
  PlaceWireCommand,
  DeleteComponentCommand,
  DeleteWireCommand,
  UpdateWireCommand,
  UpdateWiresBatchCommand,
  AutoLayoutCommand,
  InsertJunctionOnWireCommand,
  type MoveItem,
  type WireRouteDelta,
} from '../commands/Command';
import { Component } from '../../electronics/component/Component';
import { ComponentRegistry } from '../../electronics/component/ComponentRegistry';
import { AssetLoader } from '../../core/services/AssetLoader';
import { CanvasToolDock } from '../../ui/workspaces/shared/CanvasToolDock';
import { computeFitCamera, zoomByPinch } from './cadCameraMath';
import { computeSchematicAutoLayout } from './schematicLayout';
import { QuickSpecModal } from './QuickSpecModal';
import {
  isSwitchDefinitionId,
  toggleSwitchComponent,
  type WireFlowTelemetry,
} from '../../electronics/electrical/realWorldSpecs';
import { CameraController } from './CameraController';
import { ToolManager } from '../tools/ToolManager';
import { SelectionTool } from '../tools/SelectionTool';
import { ToolContext } from '../tools/Tool';
import { Pin } from '../../electronics/component/Pin';
import { NetManager } from '../../electronics/electrical/NetManager';
import { getComponentSvgDimensions, getVisibleArtworkBounds, resolvePinWorldPosition } from '../../electronics/component/ComponentTransform';
import { SymbolSelectionStyle, SymbolPinStyle, SymbolMetrics } from '../../core/symbols';
import { InteractionTheme } from '../../theme/InteractionTheme';
import {
  buildComponentLabelMap,
  buildRoutedWirePath,
  buildSvgPathWithJumps,
  getRoutedWirePoints,
  projectPointToPolyline,
  routeWiresWithChannelSpacing,
  computeMovedSegmentBendPoints,
  computeMovedCornerBendPoints,
  splitWireBendPointsAtPoint,
  type Point2D,
  type Rect2D,
} from './schematicAnnotations';
import { Wire } from '../../types';

function isValidConnection(pinA: Pin, pinB: Pin, existingWires: any[]): { valid: boolean; reason?: string } {
  if (pinA.id === pinB.id && pinA.parentComponentId === pinB.parentComponentId) {
    return { valid: false, reason: 'Self-loop: A pin cannot connect to itself.' };
  }

  // Duplicate check
  const duplicate = existingWires.find(w => 
    (w.from === pinA.parentComponentId && w.fromPin === pinA.name && w.to === pinB.parentComponentId && w.toPin === pinB.name) ||
    (w.from === pinB.parentComponentId && w.fromPin === pinB.name && w.to === pinA.parentComponentId && w.toPin === pinA.name)
  );
  if (duplicate) {
    return { valid: false, reason: 'Duplicate: Wires are already connected between these pins.' };
  }

  // Polarity / Type compatibility
  // No output-to-output:
  if (pinA.direction === 'out' && pinB.direction === 'out') {
    return { valid: false, reason: 'Invalid Type: Cannot connect Output to Output.' };
  }

  return { valid: true };
}

const getComponentWorldBox = (comp: Component): Rect2D => {
  const artwork = getVisibleArtworkBounds(comp);
  const dims = getComponentSvgDimensions(comp);
  const lcx = dims.centerX - dims.minX;
  const lcy = dims.centerY - dims.minY;
  const tx = comp.transform.position.x + dims.minX;
  const ty = comp.transform.position.y + dims.minY;
  const rad = ((comp.transform.rotation || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const sx = comp.transform.scale?.x ?? 1;
  const sy = comp.transform.scale?.y ?? 1;

  const corners = [
    { x: artwork.x - dims.minX, y: artwork.y - dims.minY },
    { x: artwork.x + artwork.width - dims.minX, y: artwork.y - dims.minY },
    { x: artwork.x + artwork.width - dims.minX, y: artwork.y + artwork.height - dims.minY },
    { x: artwork.x - dims.minX, y: artwork.y + artwork.height - dims.minY },
  ].map((pt) => {
    const dx = (pt.x - lcx) * sx;
    const dy = (pt.y - lcy) * sy;
    return {
      x: tx + lcx + dx * cos - dy * sin,
      y: ty + lcy + dx * sin + dy * cos,
    };
  });

  const minX = Math.min(...corners.map((c) => c.x));
  const maxX = Math.max(...corners.map((c) => c.x));
  const minY = Math.min(...corners.map((c) => c.y));
  const maxY = Math.max(...corners.map((c) => c.y));

  return {
    x: minX,
    y: minY,
    width: Math.max(10, maxX - minX),
    height: Math.max(10, maxY - minY),
  };
};

const generateOrthogonalPath = (
  start: { x: number; y: number },
  end: { x: number; y: number },
  bendPoints: Array<{ x: number; y: number }> = [],
  obstacles: readonly Rect2D[] = []
): string => buildRoutedWirePath(start, end, bendPoints, obstacles, 14);

interface WorkspaceViewProps {
  readonly workspace: Workspace;
  readonly registry: ComponentRegistry;
  readonly assetLoader: AssetLoader;
  readonly onSelectComponent: (component: Component | null) => void;
  readonly onCursorMove: (x: number, y: number) => void;
  readonly updateTrigger: number;
  readonly onUpdate: () => void;
  readonly isSimulating?: boolean;
  readonly onToggleSimulation?: () => void;
  readonly onStepSimulation?: () => void;
  readonly onResetWorkspace?: () => void;
  readonly isBottomOpen?: boolean;
  readonly onToggleBottomSlide?: () => void;
  readonly isLeftOpen?: boolean;
  readonly onToggleLeftSlide?: () => void;
  readonly isRightOpen?: boolean;
  readonly onToggleRightSlide?: () => void;
  readonly panelPosition?: 'bottom' | 'right';
  readonly isPartsOpen?: boolean;
  readonly onTogglePartsDrawer?: () => void;
  readonly onOpenMobileInspector?: () => void;
  readonly isMobileInspectorOpen?: boolean;
  readonly extraToolbarControls?: React.ReactNode;
  readonly workspaceMode?: 'design' | 'simulation';
  readonly verificationStatus?: 'unverified' | 'verified' | 'failed';
  readonly onVerifyDesign?: () => void;
}

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({
  workspace,
  registry,
  assetLoader,
  onSelectComponent,
  onCursorMove,
  updateTrigger,
  onUpdate,
  isSimulating = false,
  onToggleSimulation: _onToggleSimulation,
  isLeftOpen = false,
  onToggleLeftSlide,
  isRightOpen = false,
  onToggleRightSlide,
  workspaceMode = 'design',
  verificationStatus: _verificationStatus = 'unverified',
  onVerifyDesign: _onVerifyDesign,
}) => {
  const isSimulationWorkspace = workspaceMode === 'simulation';
  const isEditingLocked = isSimulationWorkspace || isSimulating;
  const containerRef = useRef<SVGSVGElement>(null);
  const componentsLayerRef = useRef<SVGGElement>(null);

  // Camera controller (stable across renders)
  const cameraCtrl = useMemo(() => new CameraController(workspace), [workspace]);
  const [cameraState, setCameraState] = useState(cameraCtrl.getState());
  void cameraState; // Read by React to trigger re-renders on camera state changes

  // Stable refs for callbacks to prevent stale closures and extra tool activations
  const propsRef = useRef({ onSelectComponent, onUpdate });
  useEffect(() => {
    propsRef.current = { onSelectComponent, onUpdate };
  });

  // Tool system (stable across renders)
  const selectionTool = useMemo(() => new SelectionTool(), []);
  const toolManager = useMemo(() => {
    const tm = new ToolManager();
    return tm;
  }, []);

  // Placement & editing tool states (null | 'select' | 'wire' | 'junction' | componentDefId)
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [panModeActive, setPanModeActive] = useState(false);
  const [ghostSvgContent, setGhostSvgContent] = useState<string | null>(null);
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number } | null>(null);
  const [wireStartPin, setWireStartPin] = useState<Pin | null>(null);
  const [pendingBranchPoint, setPendingBranchPoint] = useState<Point2D | null>(null);
  const [wireError, setWireError] = useState<string | null>(null);
  const [hoveredWireId, setHoveredWireId] = useState<string | null>(null);
  const [quickSpecTarget, setQuickSpecTarget] = useState<{ type: 'component' | 'wire'; id: string } | null>(null);

  // Drag-wiring, wire editing, long-press/double-tap & mobile touch/pinch tracking refs
  const wireStartOriginRef = useRef<{ x: number; y: number } | null>(null);
  const wireAutoStartedFromSelectRef = useRef(false);
  const pendingBranchHitRef = useRef<{ wire: Wire; poly: Point2D[]; projPoint: Point2D; segIndex: number } | null>(null);
  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{
    startDist: number;
    startCamera: { panX: number; panY: number; zoom: number };
    startCenter: { x: number; y: number };
  } | null>(null);
  const touchPanningRef = useRef(false);
  const draggedStartPositionsRef = useRef<Map<string, Point2D> | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number; type: 'component' | 'wire'; id: string } | null>(null);
  const longPressFiredRef = useRef(false);
  const lastTapRef = useRef<{ time: number; type: 'component' | 'wire'; id: string } | null>(null);
  const lastSwitchToggleRef = useRef<{ id: string; time: number } | null>(null);
  const wireEditDragRef = useRef<{
    wireId: string;
    mode: 'corner' | 'segment';
    index: number;
    initialBendPoints: Point2D[];
    polySnapshot: Point2D[];
    startWorld: Point2D;
    hasMoved: boolean;
  } | null>(null);

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  };

  const openQuickSpec = (type: 'component' | 'wire', id: string) => {
    cancelLongPress();
    if (type === 'component') {
      const comp = workspace.componentManager.getComponent(id);
      if (!comp) return;
      // If a double-tap just toggled this switch on the 2nd tap, restore its prior state
      // so double-tap strictly inspects voltage & properties.
      if (
        isSimulationWorkspace &&
        isSwitchDefinitionId(comp.definitionId) &&
        lastSwitchToggleRef.current &&
        lastSwitchToggleRef.current.id === comp.id &&
        Date.now() - lastSwitchToggleRef.current.time < 420
      ) {
        toggleSwitchComponent(comp);
        lastSwitchToggleRef.current = null;
        workspace.emit('stateRestore', { reason: 'simulation' });
      }
      workspace.selectedWireId = null;
      workspace.selection.clear();
      workspace.selection.select(comp.id);
      onSelectComponent(comp);
    } else {
      const wire = workspace.wireManager.getWire(id);
      if (!wire) return;
      workspace.selection.clear();
      workspace.selectedWireId = wire.id;
      onSelectComponent(null);
    }
    setQuickSpecTarget({ type, id });
    onUpdate();
  };

  const startLongPress = (clientX: number, clientY: number, type: 'component' | 'wire', id: string) => {
    cancelLongPress();
    longPressFiredRef.current = false;
    longPressStartRef.current = { x: clientX, y: clientY, type, id };
    longPressTimerRef.current = setTimeout(() => {
      longPressFiredRef.current = true;
      wireEditDragRef.current = null;
      openQuickSpec(type, id);
    }, 480);
  };

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    };
  }, []);

  const setToolMode = (tool: string | null) => {
    if (isEditingLocked) return;
    setPanModeActive(false);
    const normalized = !tool || tool === 'select' ? null : tool;
    (workspace as any).currentTool = normalized;
    setActiveTool(normalized);
    workspace.emit('toolChange' as any, { tool: normalized });
    if (normalized !== 'wire') {
      if (wireStartPin) {
        setWireStartPin(null);
        wireStartOriginRef.current = null;
        workspace.emit('WireCancelled', { fromPin: wireStartPin });
      }
      if (pendingBranchHitRef.current) {
        pendingBranchHitRef.current = null;
        setPendingBranchPoint(null);
        wireStartOriginRef.current = null;
      }
    }
    onUpdate();
  };

  // Clear any active placement or wiring tools if entering Simulation workspace
  useEffect(() => {
    if (isSimulationWorkspace) {
      if ((workspace as any).currentTool) {
        (workspace as any).currentTool = null;
        setActiveTool(null);
        workspace.emit('toolChange' as any, { tool: null });
      }
      if (wireStartPin) {
        setWireStartPin(null);
        workspace.emit('WireCancelled', { fromPin: wireStartPin });
      }
      pendingBranchHitRef.current = null;
      setPendingBranchPoint(null);
      wireStartOriginRef.current = null;
      wireEditDragRef.current = null;
      workspace.selectedWireId = null;
    }
  }, [isSimulationWorkspace, wireStartPin, workspace]);

  // Cancel active wire preview only when switching into a placement or junction tool
  useEffect(() => {
    if (activeTool && activeTool !== 'wire' && activeTool !== 'select') {
      if (wireStartPin) {
        setWireStartPin(null);
        wireStartOriginRef.current = null;
        workspace.emit('WireCancelled', { fromPin: wireStartPin });
      }
      if (pendingBranchHitRef.current) {
        pendingBranchHitRef.current = null;
        setPendingBranchPoint(null);
        wireStartOriginRef.current = null;
      }
    }
  }, [activeTool, wireStartPin, workspace]);

  // Activate the SelectionTool as default once context helpers are ready
  useEffect(() => {
    const ctx = makeToolContext();
    toolManager.setActiveTool(selectionTool, ctx);
    return () => { toolManager.setActiveTool(null, ctx); };
  }, [workspace, toolManager, selectionTool]);

  // Register Escape interceptor with the Shortcut Manager
  useEffect(() => {
    const unsubscribe = workspace.shortcutManager.registerEscapeInterceptor(() => {
      // If we are actively drawing a wire or pending branch, cancel it first!
      if (wireStartPin || pendingBranchHitRef.current) {
        const prevPin = wireStartPin;
        setWireStartPin(null);
        pendingBranchHitRef.current = null;
        setPendingBranchPoint(null);
        wireStartOriginRef.current = null;
        if (prevPin) {
          workspace.emit('WireCancelled', { fromPin: prevPin });
        }
        onUpdate();
        return true; // Handled the Escape key
      }

      // Let the active tool cancel first (e.g. cancel drag / selection box)
      const ctx = makeToolContext();
      if (toolManager.cancel(ctx)) {
        return true; // Handled the Escape key
      }

      if (panModeActive) {
        setPanModeActive(false);
        return true;
      }

      if ((workspace as any).currentTool) {
        (workspace as any).currentTool = null;
        workspace.emit('toolChange' as any, { tool: null });
        onUpdate();
        return true; // Handled the Escape key
      }

      return false; // Let default Shortcut Manager handle Escape (clear selection)
    });

    return () => {
      unsubscribe();
    };
  }, [workspace, onUpdate, toolManager, wireStartPin, panModeActive]);

  // Keyboard 'H' shortcut to toggle Move / Pan Canvas mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'h' || e.key === 'H') {
        setPanModeActive(prev => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Keyboard events for spacebar panning – delegated to CameraController
  useEffect(() => {
    const cleanup = cameraCtrl.installKeyboardListeners();
    // Sync React state whenever a keydown/up/blur fires
    const poll = setInterval(() => {
      const next = cameraCtrl.getState();
      setCameraState(prev => {
        if (prev.isPanning !== next.isPanning || prev.isSpacePressed !== next.isSpacePressed) {
          return next;
        }
        return prev;
      });
    }, 50);
    return () => { cleanup(); clearInterval(poll); };
  }, [cameraCtrl]);

  // Sync active tool from workspace
  useEffect(() => {
    const handleToolChange = (e: any) => {
      setActiveTool(e.details?.tool || null);
    };

    const unsubscribe = workspace.addEventListener('toolChange' as any, handleToolChange);
    setActiveTool((workspace as any).currentTool || null);

    return () => {
      unsubscribe();
    };
  }, [workspace]);

  // Load ghost SVG preview when activeTool changes (skip built-in editing modes)
  useEffect(() => {
    if (!activeTool || activeTool === 'select' || activeTool === 'wire' || activeTool === 'junction') {
      setGhostSvgContent(null);
      return;
    }

    const definition = registry.getComponent(activeTool);
    if (!definition) {
      setGhostSvgContent(null);
      return;
    }

    const inlineSvg = (definition as any).componentSvg;
    if (typeof inlineSvg === 'string' && inlineSvg.trim().startsWith('<svg')) {
      setGhostSvgContent(inlineSvg);
      return;
    }

    // Fallback to assetLoader only when definition lacks an embedded schematic SVG
    const getCategoryFolder = (catId: string): string => {
      const id = (catId || 'passive').toLowerCase();
      if (id === 'passives' || id === 'passive') return 'passive';
      if (id === 'logic') return 'logic';
      if (id === 'mcus' || id === 'mcu') return 'mcu';
      if (id === 'fpgas' || id === 'fpga') return 'fpga';
      if (id === 'mixedsignal' || id === 'mixed_signal') return 'mixed_signal';
      if (id === 'analogics' || id === 'analog') return 'analog';
      return id;
    };
    const catFolder = getCategoryFolder(definition.categoryId);
    const basePath = `./component-library/${catFolder}/${activeTool}`;
    assetLoader.loadPackage(basePath)
      .then(pkg => {
        setGhostSvgContent(pkg.schematicSvgContent || null);
      })
      .catch(() => {
        setGhostSvgContent(null);
      });
  }, [activeTool, workspace, registry, assetLoader]);

  // Render trigger
  useEffect(() => {
    if (!containerRef.current || !componentsLayerRef.current) {
      return;
    }

    workspace.updateRender(containerRef.current, (layerName) => {
      if (layerName === 'components') {
        return componentsLayerRef.current;
      }
      return null;
    });
  }, [workspace, updateTrigger]);

  // Convert screen coordinates to coordinates relative to the SVG container
  const getRelativeCoords = (clientX: number, clientY: number) => {
    if (!containerRef.current) return { x: clientX, y: clientY };
    const rect = containerRef.current.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top
    };
  };

  // Track parent component root SVG elements or hitbox rects
  const getComponentFromElement = (element: Element | null): Component | null => {
    if (!element) return null;
    const allComponents = workspace.componentManager.getAllComponents();

    // Fast path: check component hitbox rect anywhere in ancestor chain
    let checkEl: Element | null = element;
    while (checkEl && checkEl.tagName?.toLowerCase() !== 'svg') {
      const hitId = checkEl.getAttribute?.('data-comp-hit');
      if (hitId) {
        return allComponents.find(c => c.id === hitId) || null;
      }
      checkEl = checkEl.parentElement;
    }

    if (!componentsLayerRef.current) return null;
    let curr: Element | null = element;
    while (curr && curr.parentNode !== componentsLayerRef.current) {
      curr = curr.parentElement;
    }
    if (!curr) return null;

    return allComponents.find(c => curr!.id.startsWith(c.id) || curr!.id.includes(c.id)) || null;
  };

  const getPinAbsolutePosition = (ws: Workspace, compId: string, pinName: string): { x: number, y: number } => {
    const comp = ws.componentManager.getComponent(compId);
    if (!comp) return { x: 0, y: 0 };
    return resolvePinWorldPosition(comp, { name: pinName });
  };

  // Magnetic nearest-pin finder in screen pixels
  const findNearestPin = (
    clientX: number,
    clientY: number,
    maxScreenDist: number,
    excludePin?: Pin | null
  ): { pin: Pin; dist: number } | null => {
    const coords = getRelativeCoords(clientX, clientY);
    let bestPin: Pin | null = null;
    let bestDist = maxScreenDist;

    for (const comp of workspace.componentManager.getAllComponents()) {
      for (const pin of comp.pins) {
        if (excludePin && pin.id === excludePin.id && pin.parentComponentId === excludePin.parentComponentId) {
          continue;
        }
        const worldPos = getPinAbsolutePosition(workspace, comp.id, pin.name);
        const screenX = worldPos.x * workspace.camera.zoom + workspace.camera.offset.x;
        const screenY = worldPos.y * workspace.camera.zoom + workspace.camera.offset.y;
        const dist = Math.hypot(screenX - coords.x, screenY - coords.y);
        if (dist <= bestDist) {
          bestDist = dist;
          bestPin = pin;
        }
      }
    }
    return bestPin ? { pin: bestPin, dist: bestDist } : null;
  };

  // World-space component lookup fallback for touch/hitbox accuracy
  const findComponentAtWorldPoint = (worldPt: Point2D, pad: number = 10): Component | null => {
    const allComps = workspace.componentManager.getAllComponents();
    let bestComp: Component | null = null;
    let bestDist = Infinity;

    for (let i = allComps.length - 1; i >= 0; i--) {
      const comp = allComps[i];
      if (comp.visibility === false) continue;
      const box = getComponentWorldBox(comp);
      const localPad = comp.definitionId === 'wire_junction' ? Math.max(8, pad) : pad;
      if (
        worldPt.x >= box.x - localPad &&
        worldPt.x <= box.x + box.width + localPad &&
        worldPt.y >= box.y - localPad &&
        worldPt.y <= box.y + box.height + localPad
      ) {
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        const d = Math.hypot(worldPt.x - cx, worldPt.y - cy);
        // Prefer compact wire_junctions when right over them, otherwise closest body
        const priorityDist = comp.definitionId === 'wire_junction' && d <= 14 ? d * 0.25 : d;
        if (priorityDist < bestDist) {
          bestDist = priorityDist;
          bestComp = comp;
        }
      }
    }
    return bestComp;
  };

  // Closest rendered wire projection in world coordinates
  const findWireAtWorldPoint = (
    worldPt: Point2D,
    maxWorldDist: number,
    predicate?: (wire: Wire) => boolean
  ): { wire: Wire; poly: Point2D[]; projPoint: Point2D; segIndex: number; distance: number } | null => {
    const wires = (workspace.wireManager && workspace.wireManager.getWires()) || [];
    if (wires.length === 0) return null;
    const componentBoxes = workspace.componentManager.getAllComponents().map(c => getComponentWorldBox(c));

    let best: { wire: Wire; poly: Point2D[]; projPoint: Point2D; segIndex: number; distance: number } | null = null;
    for (const w of wires) {
      if (predicate && !predicate(w)) continue;
      const start = getPinAbsolutePosition(workspace, w.from, w.fromPin);
      const end = getPinAbsolutePosition(workspace, w.to, w.toPin);
      const poly = getRoutedWirePoints(start, end, w.bendPoints || [], componentBoxes, 14);
      const proj = projectPointToPolyline(worldPt, poly);
      if (proj.distance <= maxWorldDist && (!best || proj.distance < best.distance)) {
        best = {
          wire: w,
          poly,
          projPoint: proj.point,
          segIndex: proj.segIndex,
          distance: proj.distance,
        };
      }
    }
    return best;
  };

  const completePinWire = (fromPin: Pin, toPin: Pin): boolean => {
    const validation = isValidConnection(fromPin, toPin, workspace.wireManager.getWires());
    if (!validation.valid) {
      console.warn(`Connection rejected: ${validation.reason}`);
      setWireError(validation.reason || null);
      setTimeout(() => setWireError(null), 4000);
      setWireStartPin(null);
      wireStartOriginRef.current = null;
      workspace.emit('WireCancelled', { fromPin });
      return false;
    }

    const newWire = {
      id: `wire_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      from: fromPin.parentComponentId,
      fromPin: fromPin.name,
      to: toPin.parentComponentId,
      toPin: toPin.name,
      color: '#10b981',
      startComponentId: fromPin.parentComponentId,
      startPin: fromPin.name,
      endComponentId: toPin.parentComponentId,
      endPin: toPin.name,
      segments: [],
      style: 'solid',
      bendPoints: []
    };
    const cmd = new PlaceWireCommand(workspace, newWire, () => {
      workspace.emit('stateRestore', { reason: 'simulation' });
    });
    workspace.commandManager.execute(cmd);
    setWireStartPin(null);
    wireStartOriginRef.current = null;
    wireAutoStartedFromSelectRef.current = false;
    workspace.clearPinSelection();
    return true;
  };

  const insertJunctionOnWire = async (
    wireHit: { wire: Wire; poly: Point2D[]; projPoint: Point2D; segIndex: number },
    branchPin?: Pin | null,
    selectCreated: boolean = true
  ) => {
    const snapped = workspace.grid.snapPosition(wireHit.projPoint.x, wireHit.projPoint.y);
    const a = wireHit.poly[wireHit.segIndex];
    const b = wireHit.poly[wireHit.segIndex + 1];
    const junctionPos = a && b
      ? projectPointToPolyline(snapped, [a, b]).point
      : wireHit.projPoint;

    const splitBends = splitWireBendPointsAtPoint(wireHit.poly, junctionPos, wireHit.segIndex);
    const junctionId = `wire_junction_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;

    const branchFrom = branchPin
      ? { componentId: branchPin.parentComponentId, pinName: branchPin.name, color: '#10b981' }
      : undefined;

    const cmd = new InsertJunctionOnWireCommand(
      workspace,
      junctionId,
      junctionPos,
      wireHit.wire,
      splitBends.before,
      splitBends.after,
      branchFrom,
      selectCreated ? onSelectComponent : undefined,
      onUpdate
    );

    await workspace.commandManager.execute(cmd);
    return workspace.componentManager.getComponent(junctionId) || null;
  };

  const autoConnectComponentPinsToWires = async (comp: Component) => {
    if (!comp || comp.definitionId === 'wire_junction') return;
    const usedWireIds = new Set<string>();
    const pinDropTolerance = 7;

    for (const pin of comp.pins) {
      const existingWires = workspace.wireManager.getWires();
      const alreadyWired = existingWires.some(
        (w) =>
          (w.from === comp.id && w.fromPin === pin.name) ||
          (w.to === comp.id && w.toPin === pin.name)
      );
      if (alreadyWired) continue;

      const pinWorld = resolvePinWorldPosition(comp, pin);

      const nearbyJunction = workspace.componentManager
        .getAllComponents()
        .find((other) => {
          if (other.id === comp.id || other.definitionId !== 'wire_junction') return false;
          const jPos = other.transform.position;
          return Math.hypot(jPos.x - pinWorld.x, jPos.y - pinWorld.y) <= pinDropTolerance;
        });

      if (nearbyJunction && nearbyJunction.pins[0]) {
        const dup = existingWires.some(
          (w) =>
            (w.from === comp.id && w.fromPin === pin.name && w.to === nearbyJunction.id) ||
            (w.to === comp.id && w.toPin === pin.name && w.from === nearbyJunction.id)
        );
        if (!dup) {
          completePinWire(pin, nearbyJunction.pins[0]);
          continue;
        }
      }

      // Auto-connect if this component pin lands directly on top of another component's pin
      let matchedPin: Pin | null = null;
      let matchedDist = pinDropTolerance;
      for (const other of workspace.componentManager.getAllComponents()) {
        if (other.id === comp.id || other.definitionId === 'wire_junction') continue;
        for (const otherPin of other.pins) {
          const otherPos = resolvePinWorldPosition(other, otherPin);
          const dist = Math.hypot(otherPos.x - pinWorld.x, otherPos.y - pinWorld.y);
          if (dist <= matchedDist) {
            const dup = existingWires.some(
              (w) =>
                (w.from === comp.id && w.fromPin === pin.name && w.to === other.id && w.toPin === otherPin.name) ||
                (w.to === comp.id && w.toPin === pin.name && w.from === other.id && w.fromPin === otherPin.name)
            );
            if (!dup) {
              matchedDist = dist;
              matchedPin = otherPin;
            }
          }
        }
      }
      if (matchedPin) {
        completePinWire(pin, matchedPin);
        continue;
      }

      const wireHit = findWireAtWorldPoint(
        pinWorld,
        pinDropTolerance,
        (w) => w.from !== comp.id && w.to !== comp.id && !usedWireIds.has(w.id)
      );

      if (wireHit) {
        usedWireIds.add(wireHit.wire.id);
        await insertJunctionOnWire(wireHit, pin, false);
      }
    }
  };

  const getPinFromElement = (element: Element): { componentId: string; pinName: string } | null => {
    const describeElement = (el: any) => {
      if (!el) return null;
      return {
        tagName: el.tagName,
        id: el.id,
        className: typeof el.className === 'string' ? el.className : el.className?.baseVal
      };
    };

    let targetPinId: string | null = null;
    let curr: Element | null = element;
    while (curr && curr.tagName.toLowerCase() !== 'svg') {
      if (curr.id && curr.id.startsWith('pin-')) {
        const pinName = curr.id.substring('pin-'.length);
        const comp = getComponentFromElement(curr);
        if (comp) {
          const res = { componentId: comp.id, pinName };
          console.debug('[DEBUG 2] getPinFromElement:', { element: describeElement(element), returnedValue: res });
          return res;
        }
      }
      const dataPinId = curr.getAttribute('data-pin-id');
      if (dataPinId) {
        targetPinId = dataPinId;
        break;
      }
      curr = curr.parentElement;
    }

    if (targetPinId) {
      for (const comp of workspace.componentManager.getAllComponents()) {
        const pin = comp.pins.find(p => p.id === targetPinId);
        if (pin) {
          const res = { componentId: comp.id, pinName: pin.name };
          console.debug('[DEBUG 2] getPinFromElement:', { element: describeElement(element), returnedValue: res });
          return res;
        }
      }
    }
    console.debug('[DEBUG 2] getPinFromElement:', { element: describeElement(element), returnedValue: null });
    return null;
  };

  // ToolContext factory – provides the tool with access to workspace helpers
  const makeToolContext = (): ToolContext => ({
    workspace,
    getRelativeCoords,
    getComponentFromElement,
    onSelectComponent: (comp) => propsRef.current.onSelectComponent(comp),
    onUpdate: () => propsRef.current.onUpdate(),
    capturePointer: (pointerId: number) => {
      try { containerRef.current?.setPointerCapture(pointerId); } catch { /* ignore */ }
    },
    releasePointer: (pointerId: number) => {
      try { containerRef.current?.releasePointerCapture(pointerId); } catch { /* ignore */ }
    },
  });

  const restoreWireEditDrag = () => {
    const drag = wireEditDragRef.current;
    if (!drag) return;
    const wire = workspace.wireManager.getWire(drag.wireId);
    if (wire) {
      wire.bendPoints = drag.initialBendPoints.map((point) => ({ ...point }));
    }
    wireEditDragRef.current = null;
  };

  const handleDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    cancelLongPress();
    const coords = getRelativeCoords(e.clientX, e.clientY);
    const worldPos = workspace.viewport.screenToWorld(coords.x, coords.y);
    const targetComp =
      getComponentFromElement(e.target as Element) ||
      findComponentAtWorldPoint(worldPos, 8 / Math.max(0.4, workspace.camera.zoom));

    if (targetComp) {
      e.stopPropagation();
      openQuickSpec('component', targetComp.id);
      return;
    }

    const wireHit = findWireAtWorldPoint(worldPos, 14 / Math.max(0.4, workspace.camera.zoom));
    if (wireHit) {
      e.stopPropagation();
      openQuickSpec('wire', wireHit.wire.id);
      return;
    }

    if (isSimulationWorkspace) return;
    const ctx = makeToolContext();
    toolManager.doubleClick(ctx, e);
  };

  // Native non-passive wheel listener for smooth cursor-centered CAD zooming
  useEffect(() => {
    const svgEl = containerRef.current;
    if (!svgEl) return;
    const onWheelNative = (e: WheelEvent) => {
      e.preventDefault();
      const rect = svgEl.getBoundingClientRect();
      cameraCtrl.handleWheelZoom(e.deltaY, e.clientX - rect.left, e.clientY - rect.top);
      setCameraState(cameraCtrl.getState());
      onUpdate();
    };
    svgEl.addEventListener('wheel', onWheelNative, { passive: false });
    return () => svgEl.removeEventListener('wheel', onWheelNative);
  }, [cameraCtrl, onUpdate]);

  // Pointer Down Interaction
  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!containerRef.current) return;

    // Multi-touch pinch-zoom initialization
    if (e.pointerType === 'touch') {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchesRef.current.size === 2) {
        const pts = Array.from(activeTouchesRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const center = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        pinchStateRef.current = {
          startDist: Math.max(1, dist),
          startCamera: {
            panX: workspace.camera.offset.x,
            panY: workspace.camera.offset.y,
            zoom: workspace.camera.zoom,
          },
          startCenter: getRelativeCoords(center.x, center.y),
        };
        const ctx = makeToolContext();
        toolManager.cancel(ctx);
        restoreWireEditDrag();
        cameraCtrl.endPan();
        touchPanningRef.current = false;
        setCameraState(cameraCtrl.getState());
        onUpdate();
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        return;
      }
    }

    const isPanTrigger = cameraCtrl.isPanTrigger(e.button) || (panModeActive && (e.button === 0 || e.pointerType === 'touch'));
    if (isPanTrigger) {
      cameraCtrl.startPan(e.clientX, e.clientY);
      setCameraState(cameraCtrl.getState());
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      onUpdate();
      return;
    }

    if (e.button !== 0) return;

    const coords = getRelativeCoords(e.clientX, e.clientY);
    const worldPos = workspace.viewport.screenToWorld(coords.x, coords.y);
    const isTouch = e.pointerType === 'touch';

    // Simulation workspace allows toggling switches, inspecting wires/parts, double-tap/long-press specs & panning
    if (isSimulationWorkspace) {
      const hitComp =
        getComponentFromElement(e.target as Element) ||
        findComponentAtWorldPoint(worldPos, (isTouch ? 14 : 8) / Math.max(0.4, workspace.camera.zoom));

      if (hitComp) {
        startLongPress(e.clientX, e.clientY, 'component', hitComp.id);
        if (isSwitchDefinitionId(hitComp.definitionId)) {
          toggleSwitchComponent(hitComp);
          lastSwitchToggleRef.current = { id: hitComp.id, time: Date.now() };
          workspace.emit('stateRestore', { reason: 'simulation' });
        }
        workspace.selection.clear();
        workspace.selectedWireId = null;
        workspace.selection.select(hitComp.id);
        onSelectComponent(hitComp);
        onUpdate();
        e.stopPropagation();
        return;
      }

      const simWireHit = findWireAtWorldPoint(worldPos, (isTouch ? 20 : 12) / Math.max(0.4, workspace.camera.zoom));
      if (simWireHit) {
        startLongPress(e.clientX, e.clientY, 'wire', simWireHit.wire.id);
        workspace.selection.clear();
        workspace.selectedWireId = simWireHit.wire.id;
        onSelectComponent(null);
        onUpdate();
        e.stopPropagation();
        return;
      }

      workspace.selection.clear();
      workspace.selectedWireId = null;
      onSelectComponent(null);
      touchPanningRef.current = true;
      cameraCtrl.startPan(e.clientX, e.clientY);
      setCameraState(cameraCtrl.getState());
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      onUpdate();
      return;
    }

    const currentTool = (workspace as any).currentTool || null;
    const isSelectMode = !currentTool || currentTool === 'select';
    const isWireMode = currentTool === 'wire' || wireStartPin !== null || pendingBranchHitRef.current !== null;
    const isJunctionMode = currentTool === 'junction';

    // Resolve element hits cleanly
    const targetComponentFromEl = getComponentFromElement(e.target as Element);
    const targetComponent =
      targetComponentFromEl ||
      (isTouch && isSelectMode ? findComponentAtWorldPoint(worldPos, 12 / Math.max(0.4, workspace.camera.zoom)) : null);

    const clickedPinInfo = getPinFromElement(e.target as Element);
    const directPin = clickedPinInfo
      ? workspace.componentManager
          .getComponent(clickedPinInfo.componentId)
          ?.pins.find(p => p.name === clickedPinInfo.pinName) || null
      : null;

    // 1. JUNCTION MODE: split any wire at tap point, or place standalone junction on empty grid
    if (isJunctionMode) {
      workspace.clearPinSelection();
      const wireHit = findWireAtWorldPoint(worldPos, (isTouch ? 24 : 14) / Math.max(0.4, workspace.camera.zoom));
      if (wireHit) {
        void insertJunctionOnWire(wireHit);
        e.stopPropagation();
        return;
      }
      const snapped = workspace.grid.snapPosition(worldPos.x, worldPos.y);
      const junctionId = `wire_junction_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const cmd = new PlaceComponentCommand(
        workspace,
        junctionId,
        'wire_junction',
        { position: { x: snapped.x, y: snapped.y }, rotation: 0, scale: { x: 1, y: 1 } },
        {},
        {},
        onSelectComponent,
        onUpdate
      );
      void workspace.commandManager.execute(cmd);
      e.stopPropagation();
      return;
    }

    // 2. WIRE MODE (explicit Wire tool OR continuing an active started wire):
    //    Only split a wire into a T-junction once a branch connects to a pin (never on initial wire tap/drag).
    if (isWireMode) {
      const snapRadius = isTouch ? 34 : 20;
      const nearPinMatch = findNearestPin(e.clientX, e.clientY, snapRadius, wireStartPin);
      const resolvedPin = directPin || nearPinMatch?.pin || null;

      if (resolvedPin) {
        if (pendingBranchHitRef.current) {
          const branchHit = pendingBranchHitRef.current;
          pendingBranchHitRef.current = null;
          setPendingBranchPoint(null);
          wireStartOriginRef.current = null;
          void insertJunctionOnWire(branchHit, resolvedPin).then(() => {
            workspace.clearPinSelection();
            onUpdate();
          });
        } else if (!wireStartPin) {
          workspace.selectPin(resolvedPin);
          setWireStartPin(resolvedPin);
          wireStartOriginRef.current = { x: e.clientX, y: e.clientY };
          workspace.emit('WireStarted', { fromPin: resolvedPin });
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        } else {
          completePinWire(wireStartPin, resolvedPin);
        }
        e.stopPropagation();
        onUpdate();
        return;
      }

      // Check wire tap for T-junction branching!
      const wireHit = findWireAtWorldPoint(worldPos, (isTouch ? 22 : 12) / Math.max(0.4, workspace.camera.zoom));
      if (wireHit) {
        if (wireStartPin) {
          void insertJunctionOnWire(wireHit, wireStartPin).then(() => {
            setWireStartPin(null);
            wireStartOriginRef.current = null;
            workspace.clearPinSelection();
            onUpdate();
          });
        } else if (!pendingBranchHitRef.current) {
          // Defer splitting until user drops/clicks on a valid destination pin
          pendingBranchHitRef.current = wireHit;
          setPendingBranchPoint(wireHit.projPoint);
          wireStartOriginRef.current = { x: e.clientX, y: e.clientY };
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
          onUpdate();
        }
        e.stopPropagation();
        return;
      }

      // Clicking/tapping empty space in Wire mode cancels active preview or pans on touch
      if (wireStartPin || pendingBranchHitRef.current) {
        const prevPin = wireStartPin;
        setWireStartPin(null);
        pendingBranchHitRef.current = null;
        setPendingBranchPoint(null);
        wireStartOriginRef.current = null;
        workspace.clearPinSelection();
        if (prevPin) {
          workspace.emit('WireCancelled', { fromPin: prevPin });
        }
        onUpdate();
        return;
      }

      if (isTouch) {
        touchPanningRef.current = true;
        cameraCtrl.startPan(e.clientX, e.clientY);
        setCameraState(cameraCtrl.getState());
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        onUpdate();
      }
      return;
    }

    // 3. SELECT / MOVE MODE (Default):
    //    Touching or clicking directly on a pin takes over as Wire right away so users can wire in 1 gesture.
    if (isSelectMode) {
      const nearPinMatch = findNearestPin(e.clientX, e.clientY, isTouch ? 20 : 12, wireStartPin);
      const candidatePin = directPin || nearPinMatch?.pin || null;
      if (candidatePin && candidatePin.parentComponentId) {
        const pinComp = workspace.componentManager.getComponent(candidatePin.parentComponentId);
        const pinWorld = getPinAbsolutePosition(workspace, candidatePin.parentComponentId, candidatePin.name);
        const bodyBox = pinComp ? getComponentWorldBox(pinComp) : null;
        const bodyCenter = bodyBox
          ? { x: bodyBox.x + bodyBox.width / 2, y: bodyBox.y + bodyBox.height / 2 }
          : pinWorld;
        const distToPin = Math.hypot(worldPos.x - pinWorld.x, worldPos.y - pinWorld.y);
        const distToCenter = Math.hypot(worldPos.x - bodyCenter.x, worldPos.y - bodyCenter.y);
        const shouldStartWire =
          Boolean(directPin) ||
          (pinComp?.definitionId !== 'wire_junction' && distToPin <= Math.max(10, distToCenter * 0.85));

        if (shouldStartWire) {
          workspace.selectPin(candidatePin);
          setWireStartPin(candidatePin);
          wireStartOriginRef.current = { x: e.clientX, y: e.clientY };
          wireAutoStartedFromSelectRef.current = true;
          workspace.emit('WireStarted', { fromPin: candidatePin });
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
          e.stopPropagation();
          onUpdate();
          return;
        }
      }

      workspace.clearPinSelection();

      // Priority 1: Select & move component (including wire_junction nodes!)
      if (targetComponent) {
        startLongPress(e.clientX, e.clientY, 'component', targetComponent.id);
        const startMap = new Map<string, Point2D>();
        for (const c of workspace.selection.selectedComponents) {
          startMap.set(c.id, { x: c.transform.position.x, y: c.transform.position.y });
        }
        startMap.set(targetComponent.id, {
          x: targetComponent.transform.position.x,
          y: targetComponent.transform.position.y,
        });
        draggedStartPositionsRef.current = startMap;

        // When touch hit a subtle pin circle overlap, forward hit cleanly by resolving through targetComponent
        const ctx: ToolContext = {
          ...makeToolContext(),
          getComponentFromElement: (el) => getComponentFromElement(el) || targetComponent,
        };
        toolManager.pointerDown(ctx, e);
        return;
      }

      // Priority 2: Select wire OR slide wire segment directly in a single drag gesture (never splits wire)
      const wireHit = findWireAtWorldPoint(worldPos, (isTouch ? 20 : 11) / Math.max(0.4, workspace.camera.zoom));
      if (wireHit) {
        startLongPress(e.clientX, e.clientY, 'wire', wireHit.wire.id);
        workspace.selectedWireId = wireHit.wire.id;
        workspace.selection.clear();
        onSelectComponent(null);

        wireEditDragRef.current = {
          wireId: wireHit.wire.id,
          mode: 'segment',
          index: wireHit.segIndex,
          initialBendPoints: (wireHit.wire.bendPoints || []).map(p => ({ ...p })),
          polySnapshot: wireHit.poly.map(p => ({ ...p })),
          startWorld: { ...worldPos },
          hasMoved: false,
        };
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        e.stopPropagation();
        onUpdate();
        return;
      }

      // Priority 3: Empty canvas -> Touch 1-finger pans smoothly; mouse drags selection box
      if (isTouch) {
        workspace.selection.clear();
        workspace.selectedWireId = null;
        onSelectComponent(null);
        touchPanningRef.current = true;
        cameraCtrl.startPan(e.clientX, e.clientY);
        setCameraState(cameraCtrl.getState());
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        onUpdate();
        return;
      }

      const ctx = makeToolContext();
      toolManager.pointerDown(ctx, e);
      return;
    }

    // 4. COMPONENT PLACEMENT TOOL (dropped/selected from component library)
    if (currentTool && !targetComponent) {
      const worldSnapped = workspace.grid.snapPosition(worldPos.x, worldPos.y);
      const componentId = `${currentTool}_${Date.now()}`;

      const cmd = new PlaceComponentCommand(
        workspace,
        componentId,
        currentTool,
        {
          position: { x: worldSnapped.x, y: worldSnapped.y },
          rotation: 0,
          scale: { x: 1.0, y: 1.0 }
        },
        undefined,
        undefined,
        onSelectComponent,
        onUpdate
      );

      workspace.commandManager.execute(cmd).then(() => {
        const placed = workspace.componentManager.getComponent(componentId);
        if (placed) {
          void autoConnectComponentPinsToWires(placed);
        }
        (workspace as any).currentTool = null;
        workspace.emit('toolChange' as any, { tool: null });
        onUpdate();
      }).catch(err => {
        console.error('Failed to place component from tool selection:', err);
      });
      return;
    }

    const ctx = makeToolContext();
    toolManager.pointerDown(ctx, e);
  };

  // Pointer Move Interaction
  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!containerRef.current) return;

    if (longPressStartRef.current) {
      const lpDist = Math.hypot(e.clientX - longPressStartRef.current.x, e.clientY - longPressStartRef.current.y);
      if (lpDist > 8) {
        cancelLongPress();
      }
    }

    // Handle active two-finger pinch zoom
    if (e.pointerType === 'touch' && activeTouchesRef.current.has(e.pointerId)) {
      cancelLongPress();
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchesRef.current.size === 2 && pinchStateRef.current) {
        const pts = Array.from(activeTouchesRef.current.values());
        const dist = Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const center = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        const relCenter = getRelativeCoords(center.x, center.y);
        const nextCamera = zoomByPinch(
          pinchStateRef.current.startCamera,
          pinchStateRef.current.startDist,
          dist,
          pinchStateRef.current.startCenter.x,
          pinchStateRef.current.startCenter.y,
          relCenter.x,
          relCenter.y
        );
        workspace.camera.setZoom(nextCamera.zoom);
        workspace.camera.offset.x = nextCamera.panX;
        workspace.camera.offset.y = nextCamera.panY;
        setCameraState(cameraCtrl.getState());
        onUpdate();
        return;
      }
    }

    const coords = getRelativeCoords(e.clientX, e.clientY);
    const worldPos = workspace.viewport.screenToWorld(coords.x, coords.y);
    const snapped = workspace.grid.snapPosition(worldPos.x, worldPos.y);
    onCursorMove(snapped.x, snapped.y);

    setPointerPos({ x: worldPos.x, y: worldPos.y });

    // Handle active wire bend-point / segment drag
    if (wireEditDragRef.current) {
      const drag = wireEditDragRef.current;
      const moveDist = Math.hypot(worldPos.x - drag.startWorld.x, worldPos.y - drag.startWorld.y);
      if (!drag.hasMoved && moveDist < 4) {
        return;
      }
      drag.hasMoved = true;
      const wire = workspace.wireManager.getWire(drag.wireId);
      if (wire) {
        const snapFn = (x: number, y: number) => workspace.grid.snapPosition(x, y);
        wire.bendPoints =
          drag.mode === 'corner'
            ? computeMovedCornerBendPoints(drag.polySnapshot, drag.index, worldPos, snapFn)
            : computeMovedSegmentBendPoints(drag.polySnapshot, drag.index, worldPos, snapFn);
        onUpdate();
      }
      return;
    }

    if (wireStartPin || pendingBranchHitRef.current) {
      const snapRadius = e.pointerType === 'touch' ? 34 : 22;
      const candidate = findNearestPin(e.clientX, e.clientY, snapRadius, wireStartPin)?.pin || null;
      if (candidate !== workspace.hoveredPin) {
        if (workspace.hoveredPin) workspace.hoverPin(workspace.hoveredPin, false);
        if (candidate) workspace.hoverPin(candidate, true);
      }
      if (wireStartPin) {
        workspace.emit('WirePreviewUpdated', {
          fromPin: wireStartPin,
          pointerPos: { x: worldPos.x, y: worldPos.y }
        });
      }
      onUpdate();
      return;
    }

    if (cameraCtrl.isPanning || touchPanningRef.current) {
      cameraCtrl.updatePan(e.clientX, e.clientY);
      setCameraState(cameraCtrl.getState());
      onUpdate();
      return;
    }

    const currentTool = (workspace as any).currentTool || null;
    // Highlight pins gently only on non-touch hover or when Wire mode is active
    if (!selectionTool.isInteracting && (!isSimulationWorkspace && (currentTool === 'wire' || e.pointerType !== 'touch'))) {
      const snapRadius = currentTool === 'wire' ? 20 : 10;
      const nearPin = findNearestPin(e.clientX, e.clientY, snapRadius, null)?.pin || null;
      if (nearPin !== workspace.hoveredPin) {
        if (workspace.hoveredPin) workspace.hoverPin(workspace.hoveredPin, false);
        if (nearPin) workspace.hoverPin(nearPin, true);
      }
    } else if (workspace.hoveredPin) {
      workspace.hoverPin(workspace.hoveredPin, false);
    }

    if (isSimulationWorkspace) {
      const hoveredComp = getComponentFromElement(e.target as Element);
      const nextHoveredId = hoveredComp ? hoveredComp.id : null;
      if (workspace.hoveredComponentId !== nextHoveredId) {
        workspace.hoveredComponentId = nextHoveredId;
        onUpdate();
      }
      return;
    }

    const ctx = makeToolContext();
    toolManager.pointerMove(ctx, e);
  };

  // Pointer Up Interaction
  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const lpSnapshot = longPressStartRef.current;
    const lpAlreadyFired = longPressFiredRef.current;
    cancelLongPress();
    longPressFiredRef.current = false;

    if (e.pointerType === 'touch') {
      activeTouchesRef.current.delete(e.pointerId);
      if (activeTouchesRef.current.size < 2) {
        pinchStateRef.current = null;
      }
      // Touch double-tap detection for wires & components (since touch browsers may suppress dblclick)
      if (!lpAlreadyFired && lpSnapshot && Math.hypot(e.clientX - lpSnapshot.x, e.clientY - lpSnapshot.y) <= 10) {
        const now = Date.now();
        const prev = lastTapRef.current;
        if (prev && prev.type === lpSnapshot.type && prev.id === lpSnapshot.id && now - prev.time < 340) {
          lastTapRef.current = null;
          wireEditDragRef.current = null;
          openQuickSpec(lpSnapshot.type, lpSnapshot.id);
          return;
        }
        lastTapRef.current = { time: now, type: lpSnapshot.type, id: lpSnapshot.id };
      }
    }

    if (lpAlreadyFired) {
      return;
    }

    // Commit wire bend/segment drag to Undo/Redo stack
    if (wireEditDragRef.current) {
      const drag = wireEditDragRef.current;
      wireEditDragRef.current = null;
      try { containerRef.current?.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      if (drag.hasMoved) {
        const wire = workspace.wireManager.getWire(drag.wireId);
        if (wire) {
          const cmd = new UpdateWireCommand(
            workspace,
            wire.id,
            { bendPoints: drag.initialBendPoints },
            { bendPoints: (wire.bendPoints || []).map(p => ({ ...p })) },
            onUpdate
          );
          void workspace.commandManager.execute(cmd);
        }
      }
      onUpdate();
      return;
    }

    // Drag-to-wire completion from pending wire branch onto a destination pin
    if (pendingBranchHitRef.current && wireStartOriginRef.current) {
      const dragDist = Math.hypot(
        e.clientX - wireStartOriginRef.current.x,
        e.clientY - wireStartOriginRef.current.y
      );
      if (dragDist > 12) {
        const snapRadius = e.pointerType === 'touch' ? 36 : 24;
        const dropPin =
          (() => {
            const pInfo = getPinFromElement(e.target as Element);
            if (pInfo) {
              const comp = workspace.componentManager.getComponent(pInfo.componentId);
              return comp?.pins.find(p => p.name === pInfo.pinName) || null;
            }
            return null;
          })() || findNearestPin(e.clientX, e.clientY, snapRadius, null)?.pin || null;

        const branchHit = pendingBranchHitRef.current;
        pendingBranchHitRef.current = null;
        setPendingBranchPoint(null);
        wireStartOriginRef.current = null;
        try { containerRef.current?.releasePointerCapture(e.pointerId); } catch { /* ignore */ }

        if (dropPin) {
          void insertJunctionOnWire(branchHit, dropPin).then(() => {
            workspace.clearPinSelection();
            onUpdate();
          });
        } else {
          onUpdate();
        }
        return;
      }
    }

    // Drag-to-wire completion on pointerUp if dragged from start pin onto another pin or existing wire
    if (wireStartPin && wireStartOriginRef.current) {
      const dragDist = Math.hypot(
        e.clientX - wireStartOriginRef.current.x,
        e.clientY - wireStartOriginRef.current.y
      );
      if (dragDist > 8) {
        const snapRadius = e.pointerType === 'touch' ? 40 : 26;
        const dropPin =
          (() => {
            const pInfo = getPinFromElement(e.target as Element);
            if (pInfo) {
              const comp = workspace.componentManager.getComponent(pInfo.componentId);
              return comp?.pins.find(p => p.name === pInfo.pinName) || null;
            }
            return null;
          })() || findNearestPin(e.clientX, e.clientY, snapRadius, wireStartPin)?.pin || null;

        if (dropPin && !(dropPin.id === wireStartPin.id && dropPin.parentComponentId === wireStartPin.parentComponentId)) {
          completePinWire(wireStartPin, dropPin);
          try { containerRef.current?.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
          onUpdate();
          return;
        }

        const coords = getRelativeCoords(e.clientX, e.clientY);
        const worldPos = workspace.viewport.screenToWorld(coords.x, coords.y);
        const wireHit = findWireAtWorldPoint(worldPos, (e.pointerType === 'touch' ? 24 : 14) / Math.max(0.4, workspace.camera.zoom));
        if (wireHit) {
          void insertJunctionOnWire(wireHit, wireStartPin).then(() => {
            setWireStartPin(null);
            wireStartOriginRef.current = null;
            wireAutoStartedFromSelectRef.current = false;
            workspace.clearPinSelection();
            onUpdate();
          });
          try { containerRef.current?.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
          return;
        }

        // If user dragged far from a pin in Select mode and missed all targets, cancel preview cleanly
        if (wireAutoStartedFromSelectRef.current && dragDist > 24) {
          const prevPin = wireStartPin;
          setWireStartPin(null);
          wireStartOriginRef.current = null;
          wireAutoStartedFromSelectRef.current = false;
          workspace.clearPinSelection();
          workspace.emit('WireCancelled', { fromPin: prevPin });
          try { containerRef.current?.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
          onUpdate();
          return;
        }
      }
    }

    if (!isSimulationWorkspace) {
      const ctx = makeToolContext();
      toolManager.pointerUp(ctx, e);
    } else {
      try { containerRef.current?.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    }

    const movedStarts = draggedStartPositionsRef.current;
    draggedStartPositionsRef.current = null;
    if (!isSimulationWorkspace && movedStarts && movedStarts.size > 0) {
      for (const [compId, startPt] of movedStarts.entries()) {
        const comp = workspace.componentManager.getComponent(compId);
        if (comp && Math.hypot(comp.transform.position.x - startPt.x, comp.transform.position.y - startPt.y) >= 2) {
          void autoConnectComponentPinsToWires(comp);
        }
      }
    }

    touchPanningRef.current = false;
    cameraCtrl.endPan();
    setCameraState(cameraCtrl.getState());
  };

  const handlePointerLeave = () => {
    cancelLongPress();
    setHoveredWireId(null);
    const hasActiveInteraction =
      selectionTool.isInteracting ||
      wireEditDragRef.current !== null ||
      wireStartOriginRef.current !== null ||
      cameraCtrl.isPanning ||
      touchPanningRef.current ||
      activeTouchesRef.current.size > 0;
    if (!hasActiveInteraction) {
      selectionTool.handlePointerLeave(makeToolContext());
      if (workspace.hoveredPin) {
        workspace.hoverPin(workspace.hoveredPin, false);
      }
    }
    setPointerPos(null);
    onUpdate();
  };

  const handlePointerCancel = (e: React.PointerEvent<SVGSVGElement>) => {
    cancelLongPress();
    longPressFiredRef.current = false;
    for (const pointerId of activeTouchesRef.current.keys()) {
      try { e.currentTarget.releasePointerCapture(pointerId); } catch { /* ignore */ }
    }
    activeTouchesRef.current.clear();
    pinchStateRef.current = null;

    const ctx = makeToolContext();
    toolManager.cancel(ctx);
    restoreWireEditDrag();
    draggedStartPositionsRef.current = null;
    if (workspace.hoveredPin) {
      workspace.hoverPin(workspace.hoveredPin, false);
    }

    const cancelledPin = wireStartPin;
    setWireStartPin(null);
    wireAutoStartedFromSelectRef.current = false;
    wireStartOriginRef.current = null;
    pendingBranchHitRef.current = null;
    setPendingBranchPoint(null);
    workspace.clearPinSelection();
    if (cancelledPin) {
      workspace.emit('WireCancelled', { fromPin: cancelledPin });
    }

    touchPanningRef.current = false;
    cameraCtrl.endPan();
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    selectionTool.handlePointerLeave(ctx);
    setCameraState(cameraCtrl.getState());
    setPointerPos(null);
    onUpdate();
  };

  // Drag over and drop handlers from library sidebar
  const handleDragOver = (e: React.DragEvent<SVGSVGElement>) => {
    e.preventDefault();
  };

  const handleDrop = async (e: React.DragEvent<SVGSVGElement>) => {
    e.preventDefault();
    if (isSimulationWorkspace || !containerRef.current) return;

    const rawId = e.dataTransfer.getData('text/plain');
    if (!rawId) return;

    const definitionId = rawId.trim();
    if (!definitionId) return;

    // Only allow dropping valid, registered component definitions
    const exists = workspace.componentManager.getRegistry().getComponent(definitionId);
    if (!exists) {
      console.debug(`Dropped text "${definitionId}" is not a registered component definition. Ignoring.`);
      return;
    }

    // Resolve coordinates to world space and grid snap
    const coords = getRelativeCoords(e.clientX, e.clientY);
    const worldPos = workspace.viewport.screenToWorld(coords.x, coords.y);
    const snapped = workspace.grid.snapPosition(worldPos.x, worldPos.y);

    const componentId = `${definitionId}_${Date.now()}`;

    const cmd = new PlaceComponentCommand(
      workspace,
      componentId,
      definitionId,
      {
        position: { x: snapped.x, y: snapped.y },
        rotation: 0,
        scale: { x: 1.0, y: 1.0 }
      },
      undefined,
      undefined,
      onSelectComponent,
      onUpdate
    );

    try {
      await workspace.commandManager.execute(cmd);
      const placed = workspace.componentManager.getComponent(componentId);
      if (placed) {
        await autoConnectComponentPinsToWires(placed);
      }
    } catch (err) {
      console.error('Failed to instantiate component on drop:', err);
    }
  };

  const handleZoomIn = () => {
    const bounds = containerRef.current?.getBoundingClientRect();
    if (bounds) {
      cameraCtrl.zoomInAt(bounds.width / 2, bounds.height / 2);
    } else {
      cameraCtrl.zoomIn();
    }
    setCameraState(cameraCtrl.getState());
    onUpdate();
  };

  const handleZoomOut = () => {
    const bounds = containerRef.current?.getBoundingClientRect();
    if (bounds) {
      cameraCtrl.zoomOutAt(bounds.width / 2, bounds.height / 2);
    } else {
      cameraCtrl.zoomOut();
    }
    setCameraState(cameraCtrl.getState());
    onUpdate();
  };

  const handleZoomFit = () => {
    const svgEl = containerRef.current;
    const comps = workspace.componentManager.getAllComponents();
    if (!svgEl || comps.length === 0) {
      cameraCtrl.fitView();
    } else {
      const rect = svgEl.getBoundingClientRect();
      let minX = Number.POSITIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      for (const comp of comps) {
        const box = getComponentWorldBox(comp);
        minX = Math.min(minX, box.x);
        minY = Math.min(minY, box.y);
        maxX = Math.max(maxX, box.x + box.width);
        maxY = Math.max(maxY, box.y + box.height);
      }
      const fit = computeFitCamera({ minX, minY, maxX, maxY }, rect.width, rect.height, 72, 1.0);
      workspace.camera.setZoom(fit.zoom);
      workspace.camera.offset.x = fit.panX;
      workspace.camera.offset.y = fit.panY;
      workspace.emit('cameraChange', { zoom: fit.zoom, offset: workspace.camera.offset } as any);
    }
    setCameraState(cameraCtrl.getState());
    onUpdate();
  };

  const handleAutoRouteAll = () => {
    if (isEditingLocked || !workspace.wireManager) return;
    const wires = workspace.wireManager.getWires();
    if (wires.length === 0) return;
    const components = workspace.componentManager.getAllComponents();
    const obstacles = components.map((c) => getComponentWorldBox(c));
    const inputs = wires.map((w) => ({
      id: w.id,
      start: getPinAbsolutePosition(workspace, w.from, w.fromPin),
      end: getPinAbsolutePosition(workspace, w.to, w.toPin),
    }));
    const routed = routeWiresWithChannelSpacing(inputs, obstacles, 16, 10);
    const deltas: WireRouteDelta[] = wires.map((w) => ({
      wireId: w.id,
      previousBendPoints: (w.bendPoints || []).map((p) => ({ ...p })),
      newBendPoints: routed[w.id] ?? [],
    }));
    const cmd = new UpdateWiresBatchCommand(workspace, deltas, onUpdate);
    void workspace.commandManager.execute(cmd);
  };

  const handleAutoLayoutAll = () => {
    if (isEditingLocked) return;
    const components = workspace.componentManager.getAllComponents();
    if (components.length === 0) return;
    const wires = workspace.wireManager ? workspace.wireManager.getWires() : [];
    const snapSize = workspace.grid.snapEnabled ? workspace.grid.snapSize : 20;

    const layoutInputs = components.map((c) => ({
      id: c.id,
      definitionId: c.definitionId,
      box: getComponentWorldBox(c),
      position: { x: c.transform.position.x, y: c.transform.position.y },
    }));
    const targetPositions = computeSchematicAutoLayout(
      layoutInputs,
      wires.map((w) => ({ id: w.id, from: w.from, to: w.to })),
      snapSize
    );

    const deltaMap = new Map<string, { dx: number; dy: number }>();
    const moveItems: MoveItem[] = [];
    for (const c of components) {
      const nextPos = targetPositions[c.id];
      if (!nextPos) continue;
      const startX = c.transform.position.x;
      const startY = c.transform.position.y;
      deltaMap.set(c.id, { dx: nextPos.x - startX, dy: nextPos.y - startY });
      moveItems.push({ id: c.id, startX, startY, endX: nextPos.x, endY: nextPos.y });
    }

    const shiftedObstacles = components.map((c) => {
      const box = getComponentWorldBox(c);
      const d = deltaMap.get(c.id) || { dx: 0, dy: 0 };
      return { x: box.x + d.dx, y: box.y + d.dy, width: box.width, height: box.height };
    });

    const wireInputs = wires.map((w) => {
      const s = getPinAbsolutePosition(workspace, w.from, w.fromPin);
      const e = getPinAbsolutePosition(workspace, w.to, w.toPin);
      const dStart = deltaMap.get(w.from) || { dx: 0, dy: 0 };
      const dEnd = deltaMap.get(w.to) || { dx: 0, dy: 0 };
      return {
        id: w.id,
        start: { x: s.x + dStart.dx, y: s.y + dStart.dy },
        end: { x: e.x + dEnd.dx, y: e.y + dEnd.dy },
      };
    });
    const routed = routeWiresWithChannelSpacing(wireInputs, shiftedObstacles, 16, 10);
    const wireDeltas: WireRouteDelta[] = wires.map((w) => ({
      wireId: w.id,
      previousBendPoints: (w.bendPoints || []).map((p) => ({ ...p })),
      newBendPoints: routed[w.id] ?? [],
    }));

    const cmd = new AutoLayoutCommand(workspace, moveItems, wireDeltas, onUpdate);
    void workspace.commandManager.execute(cmd);
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => handleZoomFit());
    }
  };

  const renderGhostPreview = () => {
    if (!activeTool || !ghostSvgContent || !pointerPos) {
      return null;
    }

    // Parse viewBox to find minX and minY to align visual (0,0) with placement coordinate
    let minX = 0;
    let minY = 0;
    const svgTagMatch = ghostSvgContent.match(/<svg([^>]+)>/i);
    if (svgTagMatch) {
      const attrs = svgTagMatch[1];
      const viewBoxMatch = attrs.match(/viewBox\s*=\s*["']([^"']+)["']/i);
      if (viewBoxMatch) {
        const parts = viewBoxMatch[1].trim().split(/\s+/).map(parseFloat);
        if (parts.length === 4 && parts.every(p => !isNaN(p))) {
          minX = parts[0];
          minY = parts[1];
        }
      }
    }

    // Convert world coordinates to world coordinate projection
    const tx = pointerPos.x + minX;
    const ty = pointerPos.y + minY;

    return (
      <>
        <style dangerouslySetInnerHTML={{ __html: `
          .ghost-preview #selection-group,
          .ghost-preview #hover-group {
            display: none !important;
          }
        `}} />
        <g
          className="ghost-preview"
          style={{ opacity: 0.5, pointerEvents: 'none' }}
          transform={`translate(${tx}, ${ty})`}
          dangerouslySetInnerHTML={{ __html: ghostSvgContent }}
        />
      </>
    );
  };

  return (
    <div className="w-full h-full relative overflow-hidden bg-[radial-gradient(ellipse_at_center,_#0d1526_0%,_#060a13_74%)]">
      {/* Drawing Canvas */}
      <svg
        ref={containerRef}
        className="w-full h-full select-none outline-none overflow-visible"
        style={{
          touchAction: 'none',
          cursor: panModeActive
            ? (cameraCtrl.isPanning ? 'grabbing' : 'grab')
            : (hoveredWireId && !activeTool && !wireStartPin && !cameraCtrl.isPanning && !cameraCtrl.isSpacePressed)
              ? 'pointer'
              : cameraCtrl.getCursor()
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onPointerCancel={handlePointerCancel}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onContextMenu={(e) => e.preventDefault()}
        onDoubleClick={handleDoubleClick}
      >
        <defs>
          <pattern
            id="grid-twin-dot-pattern"
            width={workspace.grid.snapSize}
            height={workspace.grid.snapSize}
            patternUnits="userSpaceOnUse"
          >
            <circle
              cx={workspace.grid.snapSize / 2}
              cy={workspace.grid.snapSize / 2}
              r={1.0}
              fill="#94a3b8"
              fillOpacity="0.18"
            />
          </pattern>
        </defs>

        <g id="camera-transform-viewport" transform={`translate(${workspace.camera.offset.x}, ${workspace.camera.offset.y}) scale(${workspace.camera.zoom})`}>
          {/* Clean Digital Twin Dot-Matrix Grid Layer */}
          {workspace.grid.visible && (
            <rect
              x="-50000"
              y="-50000"
              width="100000"
              height="100000"
              fill="url(#grid-twin-dot-pattern)"
              pointerEvents="none"
            />
          )}

        {/* Wires Layer (strictly BELOW components so wires never overlap device artwork) */}
        <g id="wires-layer">
          {(() => {
            const wires = (workspace.wireManager && workspace.wireManager.getWires()) || [];
            const components = workspace.componentManager.getAllComponents();
            const componentBoxes = components.map((c) => getComponentWorldBox(c));
            NetManager.getInstance().rebuild(components, wires);
            console.debug('[DEBUG 6] Renderer: number of wires rendered =', wires.length);

            const netManager = NetManager.getInstance();
            const highlightedNet = (() => {
              if (workspace.selectedWireId) {
                return netManager.getWireNet(workspace.selectedWireId);
              }
              if (workspace.selectedPins && workspace.selectedPins.length > 0) {
                const activePin = workspace.selectedPins[workspace.selectedPins.length - 1];
                const pinKey = `${activePin.parentComponentId}_${activePin.name.toUpperCase()}`;
                return netManager.getPinNet(pinKey);
              }
              return undefined;
            })();

            const simSummary = (workspace as any).simulationSummary;
            const wireFlows: Record<string, WireFlowTelemetry> = simSummary?.wireFlows || {};

            const routedEntries = wires.map(w => {
              const posA = getPinAbsolutePosition(workspace, w.from, w.fromPin);
              const posB = getPinAbsolutePosition(workspace, w.to, w.toPin);
              const poly = getRoutedWirePoints(
                { x: posA.x, y: posA.y },
                { x: posB.x, y: posB.y },
                w.bendPoints || [],
                componentBoxes,
                14
              );
              return { w, x1: posA.x, y1: posA.y, x2: posB.x, y2: posB.y, poly };
            });

            return routedEntries.map((entry, idx) => {
              const { w, x1, y1, x2, y2, poly } = entry;
              const otherPolys = routedEntries
                .filter((other, oIdx) => oIdx !== idx && other.w.id !== w.id)
                .map(other => other.poly);
              const pathD = buildSvgPathWithJumps(poly, otherPolys, 5.5);

              const isSelected = workspace.selectedWireId === w.id;
              const isNetHighlighted = !!(highlightedNet && Array.from(highlightedNet.connectedWires).some(nw => nw.id === w.id));

              const isHovered = hoveredWireId === w.id && !activeTool && !wireStartPin && !cameraCtrl.isPanning && !cameraCtrl.isSpacePressed;
              const isRouting = activeTool === 'wire' || wireStartPin !== null;
              const pointerEvents = isRouting ? 'none' : 'auto';

              const wf = wireFlows[w.id];
              const isBroken = !!(w.broken || wf?.broken);
              const isSpark = !!(w.spark || wf?.spark);
              const isOverheated = !!(w.overheated || wf?.overheated);
              const isShort = wf?.state === 'short';
              const isActiveFlow = isSimulating && !isBroken && !!wf && wf.currentMa >= 0.05;
              const dropV = wf?.voltageDropV ?? 0;
              const showDropBadge = isActiveFlow && dropV >= 0.15 && poly.length >= 2;

              const midIdx = Math.floor((poly.length - 1) / 2);
              const midPt = poly.length >= 2
                ? { x: (poly[midIdx].x + poly[midIdx + 1].x) / 2, y: (poly[midIdx].y + poly[midIdx + 1].y) / 2 }
                : { x: (x1 + x2) / 2, y: (y1 + y2) / 2 };

              const coreColor = isSelected
                ? InteractionTheme.coreWire.selectedColor
                : isBroken
                  ? '#475569'
                  : isShort
                    ? '#ef4444'
                    : isOverheated
                      ? '#f97316'
                      : isNetHighlighted
                        ? InteractionTheme.coreWire.netHighlightedColor
                        : (w.color || InteractionTheme.coreWire.defaultColor);

              const baseWidth = w.thickness || InteractionTheme.coreWire.defaultWidth;
              const flowDur = wf ? `${Math.max(0.22, Math.min(1.6, 1.2 / Math.max(0.5, Math.sqrt(wf.currentMa / 15)))).toFixed(2)}s` : '1.1s';

              return (
                <g
                  key={w.id}
                  className="wire-group cursor-pointer"
                  style={{ pointerEvents }}
                >
                  {/* Visual Glow Layer (Short / Overheat / Selected / Hovered / Net Highlighted) */}
                  {isShort || isSpark ? (
                    <path
                      d={pathD}
                      fill="none"
                      stroke={isSpark ? '#facc15' : '#ef4444'}
                      strokeWidth={baseWidth + 6}
                      strokeOpacity={0.55}
                      pointerEvents="none"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <animate attributeName="stroke-opacity" values="0.25;0.75;0.25" dur="0.45s" repeatCount="indefinite" />
                    </path>
                  ) : isOverheated ? (
                    <path
                      d={pathD}
                      fill="none"
                      stroke="#f97316"
                      strokeWidth={baseWidth + 5}
                      strokeOpacity={0.45}
                      pointerEvents="none"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : isSelected ? (
                    <path
                      d={pathD}
                      fill="none"
                      stroke={InteractionTheme.wireGlow.selectedStroke}
                      strokeWidth={baseWidth + InteractionTheme.wireGlow.selectedStrokeWidthDelta}
                      strokeOpacity={InteractionTheme.wireGlow.selectedOpacity}
                      pointerEvents="none"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : isNetHighlighted ? (
                    <path
                      d={pathD}
                      fill="none"
                      stroke={InteractionTheme.wireGlow.netStroke}
                      strokeWidth={baseWidth + InteractionTheme.wireGlow.netStrokeWidthDelta}
                      strokeOpacity={InteractionTheme.wireGlow.netOpacity}
                      pointerEvents="none"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : (
                    isHovered && (
                      <path
                        d={pathD}
                        fill="none"
                        stroke={w.color || InteractionTheme.wireGlow.hoverStroke}
                        strokeWidth={baseWidth + InteractionTheme.wireGlow.hoverStrokeWidthDelta}
                        strokeOpacity={InteractionTheme.wireGlow.hoverOpacity}
                        pointerEvents="none"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )
                  )}

                  {/* Core Visible Wire */}
                  <path
                    d={pathD}
                    fill="none"
                    stroke={coreColor}
                    strokeWidth={isSelected || isNetHighlighted ? baseWidth + InteractionTheme.coreWire.selectedWidthDelta : baseWidth}
                    strokeDasharray={isBroken ? '5 6' : undefined}
                    pointerEvents="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />

                  {/* Physics-Driven Animated Current Flow Overlay (only when real current >= 0.05mA!) */}
                  {isActiveFlow && (
                    <path
                      d={pathD}
                      fill="none"
                      stroke={isShort ? '#fef08a' : isOverheated ? '#fed7aa' : '#6ee7b7'}
                      strokeWidth={Math.max(1.5, baseWidth - 0.5)}
                      strokeDasharray="6 10"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeOpacity="0.88"
                      pointerEvents="none"
                    >
                      <animate
                        attributeName="stroke-dashoffset"
                        from="32"
                        to="0"
                        dur={flowDur}
                        repeatCount="indefinite"
                      />
                    </path>
                  )}

                  {/* Wire Voltage Drop / Fault / Spark Badge */}
                  {(isBroken || isSpark || isOverheated || showDropBadge) && (
                    <g transform={`translate(${midPt.x}, ${midPt.y})`} pointerEvents="none">
                      {isSpark && (
                        <polygon
                          points="0,-13 3,-4 12,-5 5,1 9,10 0,5 -9,10 -5,1 -12,-5 -3,-4"
                          fill="#facc15"
                          stroke="#ea580c"
                          strokeWidth="1.2"
                        >
                          <animate attributeName="opacity" values="0.6;1;0.4;1" dur="0.35s" repeatCount="indefinite" />
                        </polygon>
                      )}
                      <rect
                        x={-22}
                        y={-19}
                        width={44}
                        height={14}
                        rx={4}
                        fill={isBroken || isShort ? '#450a0a' : '#431407'}
                        stroke={isBroken || isShort ? '#ef4444' : '#f59e0b'}
                        strokeWidth={1}
                      />
                      <text
                        x={0}
                        y={-9}
                        textAnchor="middle"
                        fontSize="8.5"
                        fontWeight="700"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                        fill={isBroken || isShort ? '#fecaca' : '#fde68a'}
                      >
                        {isBroken
                          ? (wf?.faultCode || w.faultCode || 'OPEN')
                          : isOverheated
                            ? 'HEAT'
                            : `-${dropV.toFixed(1)}V`}
                      </text>
                    </g>
                  )}

                  {/* Professional Invisible Interaction Hit Path */}
                  <path
                    id={w.id}
                    d={pathD}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={16}
                    pointerEvents={isRouting ? 'none' : 'stroke'}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    onMouseEnter={() => {
                      if (!isRouting && !cameraCtrl.isPanning && !cameraCtrl.isSpacePressed) {
                        setHoveredWireId(w.id);
                      }
                    }}
                    onMouseLeave={() => {
                      setHoveredWireId(null);
                    }}
                  />
                </g>
              );
            });
          })()}
        </g>

        {/* Automatic Solder Dots where >= 2 wires meet at the same component pin */}
        <g id="junction-dots-layer" pointerEvents="none">
          {(() => {
            const wires = (workspace.wireManager && workspace.wireManager.getWires()) || [];
            const pinCounts = new Map<string, { compId: string; pinName: string; count: number }>();
            for (const w of wires) {
              const kA = `${w.from}::${w.fromPin}`;
              const kB = `${w.to}::${w.toPin}`;
              pinCounts.set(kA, { compId: w.from, pinName: w.fromPin, count: (pinCounts.get(kA)?.count || 0) + 1 });
              pinCounts.set(kB, { compId: w.to, pinName: w.toPin, count: (pinCounts.get(kB)?.count || 0) + 1 });
            }
            const dots: Array<{ key: string; x: number; y: number }> = [];
            for (const [k, entry] of pinCounts.entries()) {
              const comp = workspace.componentManager.getComponent(entry.compId);
              if (!comp) continue;
              if (comp.definitionId === 'wire_junction' || entry.count >= 2) {
                const pos = getPinAbsolutePosition(workspace, entry.compId, entry.pinName);
                dots.push({ key: k, x: pos.x, y: pos.y });
              }
            }
            return dots.map(d => (
              <circle
                key={d.key}
                cx={d.x}
                cy={d.y}
                r={4.2}
                fill="#10b981"
                stroke="#06281e"
                strokeWidth={1}
              />
            ));
          })()}
        </g>

        {/* Selected Wire Interactive Drag Handles (Corners + Segment Midpoints) — Design only */}
        {!isSimulationWorkspace && workspace.selectedWireId && !activeTool && !wireStartPin && (() => {
          const selectedWire = workspace.wireManager.getWire(workspace.selectedWireId);
          if (!selectedWire) return null;
          const components = workspace.componentManager.getAllComponents();
          const componentBoxes = components.map(c => getComponentWorldBox(c));
          const start = getPinAbsolutePosition(workspace, selectedWire.from, selectedWire.fromPin);
          const end = getPinAbsolutePosition(workspace, selectedWire.to, selectedWire.toPin);
          const poly = getRoutedWirePoints(start, end, selectedWire.bendPoints || [], componentBoxes, 14);
          if (poly.length < 2) return null;

          const startHandleDrag = (
            ev: React.PointerEvent<SVGGElement>,
            mode: 'corner' | 'segment',
            index: number
          ) => {
            if (ev.button !== 0) return;
            ev.stopPropagation();
            const coords = getRelativeCoords(ev.clientX, ev.clientY);
            const worldPos = workspace.viewport.screenToWorld(coords.x, coords.y);
            wireEditDragRef.current = {
              wireId: selectedWire.id,
              mode,
              index,
              initialBendPoints: (selectedWire.bendPoints || []).map(p => ({ ...p })),
              polySnapshot: poly.map(p => ({ ...p })),
              startWorld: { ...worldPos },
              hasMoved: false,
            };
            try { containerRef.current?.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
          };

          return (
            <g id="wire-handles-layer">
              {/* Segment midpoint handles (slide segments orthogonally) */}
              {poly.slice(0, -1).map((a, segIdx) => {
                const b = poly[segIdx + 1];
                const len = Math.hypot(b.x - a.x, b.y - a.y);
                if (len < 16) return null;
                const mx = (a.x + b.x) / 2;
                const my = (a.y + b.y) / 2;
                const isHorizontal = Math.abs(a.y - b.y) <= Math.abs(a.x - b.x);
                return (
                  <g
                    key={`seg-handle-${segIdx}`}
                    data-wire-handle="segment"
                    data-wire-id={selectedWire.id}
                    data-index={segIdx}
                    style={{ cursor: isHorizontal ? 'ns-resize' : 'ew-resize' }}
                    onPointerDown={(ev) => startHandleDrag(ev, 'segment', segIdx)}
                  >
                    <circle cx={mx} cy={my} r={16} fill="transparent" pointerEvents="all" />
                    <rect
                      x={mx - (isHorizontal ? 7 : 3.5)}
                      y={my - (isHorizontal ? 3.5 : 7)}
                      width={isHorizontal ? 14 : 7}
                      height={isHorizontal ? 7 : 14}
                      rx={3}
                      fill="#22d3ee"
                      stroke="#08101e"
                      strokeWidth={1.4}
                      pointerEvents="none"
                    />
                  </g>
                );
              })}

              {/* Bend-point corner handles (free XY corner drag) */}
              {poly.slice(1, -1).map((pt, idx) => {
                const vertexIdx = idx + 1;
                return (
                  <g
                    key={`corner-handle-${vertexIdx}`}
                    data-wire-handle="corner"
                    data-wire-id={selectedWire.id}
                    data-index={vertexIdx}
                    style={{ cursor: 'move' }}
                    onPointerDown={(ev) => startHandleDrag(ev, 'corner', vertexIdx)}
                  >
                    <circle cx={pt.x} cy={pt.y} r={16} fill="transparent" pointerEvents="all" />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={5}
                      fill="#f59e0b"
                      stroke="#08101e"
                      strokeWidth={1.6}
                      pointerEvents="none"
                    />
                  </g>
                );
              })}
            </g>
          );
        })()}

        {/* Components Layer (rendered ABOVE wires so device symbols stay crisp and unobstructed) */}
        <g ref={componentsLayerRef} id="components-layer" style={{ color: '#f1f5f9' }} />

        {/* Invisible Component Hitbox Layer (disabled during Wire/Junction modes so pins & wires stay clean) */}
        <g id="component-hitboxes-layer">
          {workspace.componentManager.getAllComponents().map(comp => {
            const artwork = getVisibleArtworkBounds(comp);
            const dimensions = getComponentSvgDimensions(comp);
            const lcx = dimensions.centerX - dimensions.minX;
            const lcy = dimensions.centerY - dimensions.minY;
            const tx = comp.transform.position.x + dimensions.minX;
            const ty = comp.transform.position.y + dimensions.minY;
            const rotation = comp.transform.rotation;
            const scaleX = comp.transform.scale?.x ?? 1;
            const scaleY = comp.transform.scale?.y ?? 1;
            const transformStr = `translate(${tx}, ${ty}) translate(${lcx}, ${lcy}) rotate(${rotation}) scale(${scaleX}, ${scaleY}) translate(${-lcx}, ${-lcy})`;
            const pad = comp.definitionId === 'wire_junction' ? 10 : 6;
            const hitDisabled = activeTool === 'wire' || activeTool === 'junction' || wireStartPin !== null;

            return (
              <rect
                key={`hitbox-${comp.id}`}
                data-comp-hit={comp.id}
                transform={transformStr}
                x={artwork.x - dimensions.minX - pad}
                y={artwork.y - dimensions.minY - pad}
                width={Math.max(24, artwork.width + pad * 2)}
                height={Math.max(24, artwork.height + pad * 2)}
                fill="transparent"
                pointerEvents={hitDisabled ? 'none' : 'all'}
                style={{ cursor: hitDisabled ? 'crosshair' : (isSimulating ? 'pointer' : 'grab') }}
              />
            );
          })}
        </g>

        {/* KiCad-style Dynamic Reference Designator & Value Labels */}
        {workspace.showComponentLabels !== false && (
          <g id="component-labels-layer" pointerEvents="none">
            {(() => {
              const components = workspace.componentManager.getAllComponents();
              const labelMap = buildComponentLabelMap(components);
              return components.map((comp) => {
                const labels = labelMap.get(comp.id);
                if (!labels) return null;
                const box = getComponentWorldBox(comp);
                const centerX = box.x + box.width / 2;
                const refY = box.y - 10;
                const valY = box.y + box.height + 17;

                return (
                  <g key={`label-${comp.id}`} className="select-none">
                    {labels.reference && (
                      <text
                        x={centerX}
                        y={refY}
                        textAnchor="middle"
                        fontSize="13"
                        fontWeight="700"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
                        fill="#38bdf8"
                        stroke="#060a13"
                        strokeWidth="3.5"
                        strokeLinejoin="round"
                        paintOrder="stroke"
                      >
                        {labels.reference}
                      </text>
                    )}
                    {labels.value && (
                      <text
                        x={centerX}
                        y={valY}
                        textAnchor="middle"
                        fontSize="11.5"
                        fontWeight="600"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
                        fill="#e2e8f0"
                        stroke="#060a13"
                        strokeWidth="3.5"
                        strokeLinejoin="round"
                        paintOrder="stroke"
                      >
                        {labels.value}
                      </text>
                    )}
                  </g>
                );
              });
            })()}
          </g>
        )}

        {/* Pins Layer */}
        <g id="pins-layer">
          {workspace.componentManager.getAllComponents().map(comp => {
            const highlightedNet = (() => {
              const netManager = NetManager.getInstance();
              if (workspace.selectedWireId) {
                return netManager.getWireNet(workspace.selectedWireId);
              }
              if (workspace.selectedPins && workspace.selectedPins.length > 0) {
                const activePin = workspace.selectedPins[workspace.selectedPins.length - 1];
                const pinKey = `${activePin.parentComponentId}_${activePin.name.toUpperCase()}`;
                return netManager.getPinNet(pinKey);
              }
              return undefined;
            })();

            return comp.pins.map(pin => {
              const pos = getPinAbsolutePosition(workspace, comp.id, pin.name);
              const x = pos.x;
              const y = pos.y;

              const pinKey = `${comp.id}_${pin.name.toUpperCase()}`;
              const isPinHighlighted = !!(highlightedNet && highlightedNet.connectedPins.has(pinKey));

              const style = SymbolPinStyle.getPinStyle({
                isSelected: pin.isSelected,
                isHovered: pin.isHovered,
                isConnected: pin.isConnected,
                isHighlighted: isPinHighlighted
              });

              const scaleVal = pin.isSelected || isPinHighlighted ? 1.15 : (pin.isHovered ? 1.1 : 1.0);
              const showGlow = pin.isSelected || pin.isHovered || isPinHighlighted;
              const showOverlay = pin.isSelected || pin.isHovered || pin.isConnected || isPinHighlighted;

              return (
                <g
                  key={pin.id}
                  className="interactive-pin-marker group"
                  data-pin-id={pin.id}
                  data-pin-title={`${comp.name}.${pin.name}`}
                  style={{ cursor: 'crosshair' }}
                >
                  
                  {/* Glow circle - rendered only as temporary hover/selection overlay using pure SVG attributes */}
                  {showGlow && (
                    <circle
                      cx={x}
                      cy={y}
                      r={style.glow.radius}
                      fill={style.glow.fillColor}
                      opacity={style.glow.opacity}
                    />
                  )}

                  {/* Active Highlight Overlay (rendered using pure SVG concentric transparent circles on state changes) */}
                  {showOverlay && (
                    <>
                      {/* Concentric Outer Highlight */}
                      <circle
                        cx={x}
                        cy={y}
                        r={style.head.radius}
                        fill="none"
                        stroke={style.head.strokeColor}
                        strokeWidth={style.head.strokeWidth}
                        opacity={style.head.opacity}
                      />
                      {/* Concentric Inner Highlight (keeps center fully transparent unless explicitly active-colored) */}
                      <circle
                        cx={x}
                        cy={y}
                        r={SymbolMetrics.PIN_INNER_CONTACT_RADIUS * scaleVal}
                        fill={pin.isConnected || pin.isSelected || pin.isHovered || isPinHighlighted ? style.head.fillColor : 'none'}
                        stroke={pin.isConnected || pin.isSelected || pin.isHovered || isPinHighlighted ? 'none' : style.head.strokeColor}
                        strokeWidth={0.8}
                        opacity={style.head.opacity}
                      />
                    </>
                  )}

                  {/* Pin target zone (always responsive to direct pin touch/click; expanded while routing) */}
                  <circle
                    className="pin-trigger"
                    cx={x}
                    cy={y}
                    r={activeTool === 'wire' || wireStartPin !== null ? 20 : 12}
                    fill="transparent"
                    pointerEvents={activeTool === 'junction' ? 'none' : 'all'}
                    onPointerEnter={() => {
                      workspace.hoverPin(pin, true);
                      onUpdate();
                    }}
                    onPointerLeave={() => {
                      workspace.hoverPin(pin, false);
                      onUpdate();
                    }}
                  />
                </g>
              );
            });
          })}
        </g>

        {/* Overlays Layer */}
        <g id="overlays-layer" pointerEvents="none">
          {workspace.componentManager.getAllComponents().map(comp => {
            const isSelected = comp.isSelected;
            const isHovered = workspace.hoveredComponentId === comp.id;

            if (!isSelected && !isHovered) return null;

            const artwork = getVisibleArtworkBounds(comp);
            const selAttrs = SymbolSelectionStyle.getSelectionRect(artwork);
            const hoverAttrs = SymbolSelectionStyle.getHoverRect(artwork);

            const dimensions = getComponentSvgDimensions(comp);
            const cx = dimensions.centerX;
            const cy = dimensions.centerY;
            const minX = dimensions.minX;
            const minY = dimensions.minY;

            const lcx = cx - minX;
            const lcy = cy - minY;

            const tx = comp.transform.position.x + minX;
            const ty = comp.transform.position.y + minY;
            const rotation = comp.transform.rotation;
            const scaleX = comp.transform.scale?.x ?? 1;
            const scaleY = comp.transform.scale?.y ?? 1;

            const transformStr = `translate(${tx}, ${ty}) translate(${lcx}, ${lcy}) rotate(${rotation}) scale(${scaleX}, ${scaleY}) translate(${-lcx}, ${-lcy})`;

            return (
              <g key={comp.id} transform={transformStr}>
                {isSelected && (
                  <rect
                    x={selAttrs.x - minX}
                    y={selAttrs.y - minY}
                    width={selAttrs.width}
                    height={selAttrs.height}
                    fill={selAttrs.fill}
                    stroke={selAttrs.stroke}
                    strokeWidth={selAttrs.strokeWidth}
                    rx={selAttrs.rx}
                  />
                )}
                {isHovered && (
                  <rect
                    x={hoverAttrs.x - minX}
                    y={hoverAttrs.y - minY}
                    width={hoverAttrs.width}
                    height={hoverAttrs.height}
                    fill={hoverAttrs.fill}
                    stroke={hoverAttrs.stroke}
                    strokeWidth={hoverAttrs.strokeWidth}
                    strokeDasharray={hoverAttrs.strokeDasharray}
                    strokeOpacity={hoverAttrs.strokeOpacity}
                    rx={hoverAttrs.rx}
                  />
                )}
              </g>
            );
          })}
        </g>

        {/* Real-World Fault / Spark / Burnout / Overheat SVG Overlays */}
        <g id="sim-fault-overlays-layer" pointerEvents="none">
          {workspace.componentManager.getAllComponents().map(comp => {
            const p = comp.properties || {};
            const sim = p._sim || (workspace as any).simulationSummary?.componentMetrics?.[comp.id];
            const isBroken = !!(p.broken || p.blown || sim?.broken || sim?.blown);
            const isSpark = !!(p.spark || sim?.spark);
            const isShort = !!(p.shortCircuit || sim?.shortCircuit);
            const isOverheated = !!(p.overheated || sim?.overheated);
            const faultCode = p.faultCode || sim?.faultCode;
            if (!isBroken && !isSpark && !isShort && !isOverheated && !faultCode) return null;

            const box = getComponentWorldBox(comp);
            const cx = box.x + box.width / 2;
            const cy = box.y + box.height / 2;
            const isCritical = isBroken || isShort || ['OC', 'OV', 'OP', 'REV', 'BLOWN', 'SHORT'].includes(String(faultCode || ''));

            return (
              <g key={`fault-${comp.id}`} className="select-none">
                {(isShort || isOverheated || isBroken) && (
                  <rect
                    x={box.x - 4}
                    y={box.y - 4}
                    width={box.width + 8}
                    height={box.height + 8}
                    rx={6}
                    fill={isCritical ? 'rgba(239,68,68,0.12)' : 'rgba(245,158,11,0.10)'}
                    stroke={isCritical ? '#ef4444' : '#f59e0b'}
                    strokeWidth={1.6}
                    strokeDasharray={isBroken ? '4 3' : undefined}
                  />
                )}
                {isSpark && (
                  <g transform={`translate(${box.x + box.width + 2}, ${box.y - 2})`}>
                    <polygon
                      points="0,-13 3,-4 12,-5 5,1 9,10 0,5 -9,10 -5,1 -12,-5 -3,-4"
                      fill="#facc15"
                      stroke="#ea580c"
                      strokeWidth="1.2"
                    >
                      <animate attributeName="opacity" values="0.5;1;0.35;1" dur="0.32s" repeatCount="indefinite" />
                    </polygon>
                  </g>
                )}
                {isBroken && (
                  <g stroke="#ef4444" strokeWidth="2.4" strokeLinecap="round" opacity="0.9">
                    <line x1={cx - 9} y1={cy - 9} x2={cx + 9} y2={cy + 9} />
                    <line x1={cx + 9} y1={cy - 9} x2={cx - 9} y2={cy + 9} />
                  </g>
                )}
                {faultCode && (
                  <g transform={`translate(${cx}, ${box.y + box.height + 28})`}>
                    <rect
                      x={-22}
                      y={-9}
                      width={44}
                      height={14}
                      rx={4}
                      fill={isCritical ? '#450a0a' : '#431407'}
                      stroke={isCritical ? '#ef4444' : '#f59e0b'}
                      strokeWidth={1}
                    />
                    <text
                      x={0}
                      y={1}
                      textAnchor="middle"
                      fontSize="8.5"
                      fontWeight="700"
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      fill={isCritical ? '#fecaca' : '#fde68a'}
                    >
                      {String(faultCode)}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </g>

        {/* Live ON / OFF & Selected Voltage Badges in Simulation */}
        {isSimulationWorkspace && (
          <g id="sim-state-badges-layer" pointerEvents="none">
            {workspace.componentManager.getAllComponents().map(comp => {
              const isSw = isSwitchDefinitionId(comp.definitionId);
              const isLed = comp.definitionId === 'led' || comp.definitionId === 'led_analog';
              const sim = comp.properties?._sim || (workspace as any).simulationSummary?.componentMetrics?.[comp.id];
              const isSelected = comp.isSelected;
              if (!isSw && !(isLed && isSimulating) && !(isSelected && sim)) return null;

              const box = getComponentWorldBox(comp);
              const cx = box.x + box.width / 2;
              const isOn = isSw
                ? (comp.properties?.closed === true || comp.properties?.state === 'closed' || comp.properties?.state === 'on')
                : !!(comp.properties?.on || sim?.on);
              const voltage = typeof sim?.voltageAcrossV === 'number' ? sim.voltageAcrossV : null;

              return (
                <g key={`state-${comp.id}`} className="select-none">
                  {(isSw || isLed) && (
                    <g transform={`translate(${cx}, ${box.y - 12})`}>
                      <rect
                        x={-16}
                        y={-8}
                        width={32}
                        height={14}
                        rx={7}
                        fill={isOn ? '#052e16' : '#0f172a'}
                        stroke={isOn ? '#22c55e' : '#475569'}
                        strokeWidth={1.1}
                      />
                      <text
                        x={0}
                        y={2}
                        textAnchor="middle"
                        fontSize="7.5"
                        fontWeight="800"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                        fill={isOn ? '#86efac' : '#94a3b8'}
                      >
                        {isOn ? 'ON' : 'OFF'}
                      </text>
                    </g>
                  )}
                  {isSelected && voltage !== null && (
                    <g transform={`translate(${cx}, ${box.y + box.height + 14})`}>
                      <rect
                        x={-22}
                        y={-7}
                        width={44}
                        height={13}
                        rx={4}
                        fill="#0b111e"
                        stroke="#38bdf8"
                        strokeWidth={0.9}
                      />
                      <text
                        x={0}
                        y={2}
                        textAnchor="middle"
                        fontSize="7.5"
                        fontWeight="700"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                        fill="#7dd3fc"
                      >
                        {voltage.toFixed(2)}V
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        )}

        {/* Snapping Visualization Layer */}
        {wireStartPin && workspace.hoveredPin && (() => {
          const pos = getPinAbsolutePosition(workspace, workspace.hoveredPin.parentComponentId, workspace.hoveredPin.name);
          const x = pos.x;
          const y = pos.y;
          return (
            <g id="snap-indicator-layer" pointerEvents="none">
              <circle
                cx={x}
                cy={y}
                r={InteractionTheme.snap.outerRadius}
                fill="none"
                stroke={InteractionTheme.snap.stroke}
                strokeWidth={InteractionTheme.snap.strokeWidth - 0.5}
                strokeOpacity={0.55}
              />
              <circle
                cx={x}
                cy={y}
                r={InteractionTheme.snap.innerRadius}
                fill="none"
                stroke={InteractionTheme.snap.stroke}
                strokeWidth={InteractionTheme.snap.strokeWidth}
              />
            </g>
          );
        })()}

        {/* Selected Pins Layer */}
        <g id="selected-pins-layer" pointerEvents="none">
          {workspace.selectedPins.map(pin => {
            const pos = getPinAbsolutePosition(workspace, pin.parentComponentId, pin.name);
            const x = pos.x;
            const y = pos.y;
            return (
              <circle
                key={pin.id}
                cx={x}
                cy={y}
                r={InteractionTheme.selectedPin.radius}
                fill="none"
                stroke={InteractionTheme.selectedPin.stroke}
                strokeWidth={InteractionTheme.selectedPin.strokeWidth}
                strokeDasharray={InteractionTheme.selectedPin.strokeDasharray}
                className="animate-spin"
                style={{ transformOrigin: `${x}px ${y}px`, animationDuration: InteractionTheme.selectedPin.animationDuration }}
              />
            );
          })}
        </g>
        {renderGhostPreview()}

        {/* Selection Box overlay – rendered from tool overlay data */}
        {(() => {
          const overlay = toolManager.getOverlay();
          if (!overlay || overlay.type !== 'selectionBox') return null;
          return (
            <rect
              x={overlay.worldX}
              y={overlay.worldY}
              width={overlay.worldWidth}
              height={overlay.worldHeight}
              fill={InteractionTheme.selectionBox.fill}
              stroke={InteractionTheme.selectionBox.stroke}
              strokeWidth={InteractionTheme.selectionBox.strokeWidth}
              strokeDasharray={InteractionTheme.selectionBox.strokeDasharray}
              rx={InteractionTheme.selectionBox.rx}
              pointerEvents="none"
            />
          );
        })()}

        {/* Wire Preview Layer (from start pin or pending wire branch) */}
        {(wireStartPin || pendingBranchPoint) && pointerPos && (
          <g id="wire-preview-layer" pointerEvents="none">
            {(() => {
              const posA = wireStartPin
                ? getPinAbsolutePosition(workspace, wireStartPin.parentComponentId, wireStartPin.name)
                : pendingBranchPoint!;
              const posB = workspace.hoveredPin
                ? getPinAbsolutePosition(workspace, workspace.hoveredPin.parentComponentId, workspace.hoveredPin.name)
                : pointerPos;
                
              const x1 = posA.x;
              const y1 = posA.y;
              const x2 = posB.x;
              const y2 = posB.y;

              const previewObstacles = workspace.componentManager
                .getAllComponents()
                .map((c) => getComponentWorldBox(c));

              const pathD = generateOrthogonalPath(
                { x: x1, y: y1 },
                { x: x2, y: y2 },
                [],
                previewObstacles
              );
              
              return (
                <>
                  {pendingBranchPoint && (
                    <circle cx={posA.x} cy={posA.y} r={4.5} fill="#10b981" stroke="#06281e" strokeWidth={1.2} />
                  )}
                  <path
                    d={pathD}
                    fill="none"
                    stroke={InteractionTheme.wirePreview.stroke}
                    strokeWidth={InteractionTheme.wirePreview.strokeWidth}
                    strokeDasharray={InteractionTheme.wirePreview.strokeDasharray}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </>
              );
            })()}
          </g>
        )}
        </g>
      </svg>

      {/* Floating HUD Wire Error Banner (Task 5 feedback) */}
      {wireError && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 bg-red-950/90 border border-red-500/50 text-red-200 px-4 py-2 rounded-md shadow-2xl font-sans text-xs flex items-center space-x-2 animate-bounce">
          <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
          <span>{wireError}</span>
        </div>
      )}

      {/* Floating Instant Pin Tooltip (offset cleanly beside pin so it never covers device or designator) */}
      {workspace.hoveredPin && (
        (() => {
          const pos = getPinAbsolutePosition(workspace, workspace.hoveredPin.parentComponentId, workspace.hoveredPin.name);
          const screenX = pos.x * workspace.camera.zoom + workspace.camera.offset.x;
          const screenY = pos.y * workspace.camera.zoom + workspace.camera.offset.y;

          const comp = workspace.componentManager.getComponent(workspace.hoveredPin.parentComponentId);
          const label = comp ? `${comp.name}.${workspace.hoveredPin.name}` : workspace.hoveredPin.name;

          return (
            <div
              className="absolute z-30 pointer-events-none bg-[#08101e]/95 border border-cyan-400/50 text-cyan-200 font-mono text-[11px] font-semibold px-2.5 py-1 rounded-lg shadow-[0_8px_24px_rgba(0,0,0,0.55)] whitespace-nowrap"
              style={{
                left: `${screenX + 16}px`,
                top: `${screenY - 12}px`,
                transform: 'translateY(-50%)',
              }}
            >
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                <span>{label}</span>
              </div>
            </div>
          );
        })()
      )}

      {/* Unified Floating Canvas Tool Dock (identical slot order across all views) */}
      {(() => {
        const selectedComps = workspace.selection.selectedComponents;
        const selectedWire = workspace.selectedWireId
          ? workspace.wireManager.getWire(workspace.selectedWireId)
          : null;

        const handleDeleteSelected = () => {
          if (selectedComps.length > 0) {
            const cmd = new DeleteComponentCommand(
              workspace,
              [...selectedComps],
              onSelectComponent,
              onUpdate
            );
            workspace.commandManager.execute(cmd);
          } else if (selectedWire) {
            const cmd = new DeleteWireCommand(workspace, selectedWire, () => {
              workspace.emit('stateRestore', { reason: 'simulation' });
            });
            workspace.commandManager.execute(cmd);
            workspace.selectedWireId = null;
            onUpdate();
          }
        };

        const isWireActive = activeTool === 'wire' || wireStartPin !== null || pendingBranchPoint !== null;
        const allWires = workspace.wireManager ? workspace.wireManager.getWires() : [];
        const allComps = workspace.componentManager.getAllComponents();
        return (
          <>
            {onToggleLeftSlide && (
              <button
                type="button"
                data-testid="canvas-left-edge-toggle"
                onClick={onToggleLeftSlide}
                aria-label={isLeftOpen ? 'Collapse left panel' : 'Open left panel'}
                aria-expanded={isLeftOpen}
                title={isLeftOpen ? 'Collapse left panel' : 'Open left panel'}
                className="absolute left-0 top-1/2 -translate-y-1/2 z-20 w-7 sm:w-6 min-h-[48px] rounded-r-xl bg-[#0a101d]/95 hover:bg-[#131d34] border border-l-0 border-[#24324c] text-slate-300 hover:text-white flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.55)] cursor-pointer transition-colors touch-manipulation"
              >
                {isLeftOpen ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
              </button>
            )}
            {onToggleRightSlide && (
              <button
                type="button"
                data-testid="canvas-right-edge-toggle"
                onClick={onToggleRightSlide}
                aria-label={isRightOpen ? 'Collapse inspector panel' : 'Open inspector panel'}
                aria-expanded={isRightOpen}
                title={isRightOpen ? 'Collapse inspector panel' : 'Open inspector panel'}
                className="absolute right-0 top-1/2 -translate-y-1/2 z-20 w-7 sm:w-6 min-h-[48px] rounded-l-xl bg-[#0a101d]/95 hover:bg-[#131d34] border border-r-0 border-[#24324c] text-slate-300 hover:text-white flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.55)] cursor-pointer transition-colors touch-manipulation"
              >
                {isRightOpen ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
              </button>
            )}
            <CanvasToolDock
              toolMode={activeTool === 'junction' ? 'junction' : isWireActive ? 'wire' : 'select'}
              panActive={panModeActive}
              onPanMode={() => {
                if (wireStartPin) {
                  setWireStartPin(null);
                  wireStartOriginRef.current = null;
                }
                setPanModeActive(prev => !prev);
              }}
              onSelectMode={() => setToolMode('select')}
              onWireMode={() => setToolMode('wire')}
              onJunctionMode={() => setToolMode('junction')}
              toolsLocked={isSimulationWorkspace}
              canUndo={workspace.commandManager.canUndo()}
              canRedo={workspace.commandManager.canRedo()}
              onUndo={() => { workspace.commandManager.undo(); onUpdate(); }}
              onRedo={() => { workspace.commandManager.redo(); onUpdate(); }}
              zoomPercent={Math.round(workspace.camera.zoom * 100)}
              onZoomIn={handleZoomIn}
              onZoomOut={handleZoomOut}
              onResetZoom={() => {
                cameraCtrl.resetZoom();
                setCameraState(cameraCtrl.getState());
                onUpdate();
              }}
              onFitView={handleZoomFit}
              gridVisible={workspace.grid.visible}
              onToggleGrid={() => {
                workspace.grid.setVisible(!workspace.grid.visible);
                onUpdate();
              }}
              onAutoRoute={handleAutoRouteAll}
              canAutoRoute={allWires.length > 0}
              onAutoLayout={handleAutoLayoutAll}
              canAutoLayout={allComps.length > 0}
              canDelete={selectedComps.length > 0 || Boolean(selectedWire)}
              onDelete={handleDeleteSelected}
              desktopRightClass={onToggleRightSlide ? 'right-8' : 'right-3'}
            />
          </>
        );
      })()}

      {quickSpecTarget && (
        <QuickSpecModal
          workspace={workspace}
          targetType={quickSpecTarget.type}
          targetId={quickSpecTarget.id}
          isSimulationWorkspace={isSimulationWorkspace}
          onClose={() => setQuickSpecTarget(null)}
          onUpdate={onUpdate}
          onDeleteComponent={(id) => {
            if (isSimulationWorkspace) return;
            const comp = workspace.componentManager.getComponent(id);
            if (!comp) return;
            const cmd = new DeleteComponentCommand(workspace, [comp], onSelectComponent, onUpdate);
            void workspace.commandManager.execute(cmd);
          }}
        />
      )}
    </div>
  );
};

import React, { useEffect, useRef, useState, useMemo } from 'react';
import { ChevronLeft, ChevronRight, Package } from 'lucide-react';
import { Workspace } from './Workspace';
import {
  PlaceComponentCommand,
  PlaceWireCommand,
  DeleteComponentCommand,
  DeleteWireCommand,
  UpdateWireCommand,
  UpdateWiresBatchCommand,
  UpdateComponentPropertiesCommand,
  AutoLayoutCommand,
  AutoJunctionWireCommand,
  InsertJunctionOnWireCommand,
  SpliceComponentOnWireCommand,
  RemoveAndBridgeCommand,
  type MoveItem,
  type PinJunctionSplitPlan,
  type WireRouteDelta,
} from '../commands/Command';
import { ContextMenu, type ContextMenuItem } from '../../ui/components/ContextMenu';
import { Component } from '../../electronics/component/Component';
import { ComponentRegistry } from '../../electronics/component/ComponentRegistry';
import { AssetLoader } from '../../core/services/AssetLoader';
import { CanvasToolDock } from '../../ui/workspaces/shared/CanvasToolDock';
import { computeFitCamera, zoomByPinch } from './cadCameraMath';
import { computeSchematicAutoLayout } from './schematicLayout';
import { QuickSpecModal } from './QuickSpecModal';
import { ProjectSerializer, type SerializedComponentData, type SerializedWireData } from './ProjectSerializer';
import { PackageAsIcModal } from '../../ui/dialogs/PackageAsIcModal';
import { RealWorldPhysicsPopover } from '../../ui/components/RealWorldPhysicsPopover';
import { CustomIcXRayModal, type XRayStackFrame } from '../../ui/dialogs/CustomIcXRayModal';
import { InternalStructureModal } from '../../ui/dialogs/InternalStructureModal';
import {
  LabSvgOverlays,
  LabProbeHud,
  tryCaptureDmmProbeClick,
  tryCaptureDmmWireClick,
} from './LabOverlayLayer';
import {
  assignCroProbeNode,
  getLabInstrumentsState,
  refreshLabSimulationLocal,
  runLabSimulationRequest,
  updateDmmState,
  useLabInstruments,
} from '../../ui/panels/labInstrumentsStore';
import { SimulationEngine } from '../../electronics/simulation/SimulationEngine';
import {
  extractPortsFromComponents,
  isCustomIcComponent,
  isPortComponent,
  normalizeCustomIcVisibility,
} from '../../electronics/customIc/customIcSchema';
import { isCatalogIcComponent } from '../../storage/catalogClient';
import {
  isInteractiveControlDefinitionId,
  isSwitchClosed,
  isSwitchDefinitionId,
  toggleInteractiveComponent,
  type WireFlowTelemetry,
} from '../../electronics/electrical/realWorldSpecs';
import {
  classifyPhysicalKind,
  normalizeSingleLogicGateKey,
  resolveIcPartSpec,
  usesPhysicalDipLayout,
  type WorkspaceViewMode,
} from '../../electronics/electrical/realWorldModel';
import {
  getComponentCatalogMeta,
  resolveComponentPinRole,
} from '../../electronics/catalog/catalogMetadata';
import { CameraController } from './CameraController';
import { ToolManager } from '../tools/ToolManager';
import { SelectionTool } from '../tools/SelectionTool';
import { ToolContext } from '../tools/Tool';
import { Pin } from '../../electronics/component/Pin';
import { NetManager } from '../../electronics/electrical/NetManager';
import {
  getComponentSvgDimensions,
  getVisibleArtworkBounds,
  resolvePinWorldPosition,
  syncWorkspacePinsForViewMode,
} from '../../electronics/component/ComponentTransform';
import { SymbolSelectionStyle } from '../../core/symbols';
import { InteractionTheme } from '../../theme/InteractionTheme';
import {
  SCHEMATIC_LABEL_HALO_STYLE,
  SCHEMATIC_THEME,
  classifyNetWireRole,
  getDigitalWireStyle,
  getIcTopHeaderY,
  getShortIcTitle,
  getSmartLabelPlacement,
  getVoltageHeatmapColor,
  getWireFlowAnimationStyle,
  getWireRoleColor,
  isIcOrGateTopLabelComponent,
  resolveComponentRenderScale,
  shouldRenderPinCircle,
  type WireEndpointInfo,
  type WireFlowMode,
  type WireViewMode,
} from './schematicTheme';
import {
  BRIDGE_HOP_RADIUS_PX,
  OBSTACLE_PADDING_PX,
  PIN_SNAP_RING_RADIUS_PX,
  WIRE_GRID_SIZE,
  WIRE_SPLICE_SNAP_PX,
  WIRE_VISUAL_STANDARD,
  buildComponentLabelMap,
  buildOrthogonalPreviewPoints,
  buildSvgPathWithJumps,
  canHealInlineComponent,
  computeAutoJunctionPosition,
  computeMovedCornerBendPoints,
  computeMovedSegmentBendPoints,
  computePinAlignmentGuides,
  findInlineWireSpliceCandidate,
  findMultiWireComponentPins,
  isInlineSpliceableTwoPin,
  layoutIcTopHeaders,
  projectPointToPolyline,
  routeSchematicWires,
  routeWiresWithChannelSpacing,
  snapPointToGrid,
  splitWireBendPointsAtPoint,
  type AlignmentGuideLine,
  type InlineWireSpliceCandidate,
  type PinKeepoutInfo,
  type Point2D,
  type Rect2D,
} from './wireRouter';
import { resolveHighlightedComponentIdSet } from '../../ui/panels/derivationStore';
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

const getComponentWorldBox = (
  comp: Component,
  mode: WorkspaceViewMode = 'schematic'
): Rect2D => {
  const artwork = getVisibleArtworkBounds(comp, mode);
  const dims = getComponentSvgDimensions(comp, mode);
  const lcx = dims.centerX - dims.minX;
  const lcy = dims.centerY - dims.minY;
  const tx = comp.transform.position.x + dims.minX;
  const ty = comp.transform.position.y + dims.minY;
  const rad = ((comp.transform.rotation || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const clampedScale = resolveComponentRenderScale(
    comp.definitionId,
    String((comp.definition as any)?.categoryId || ''),
    comp.pins?.length || 0,
    comp.transform.scale,
    (comp.metadata as any)?.renderType || (comp.definition as any)?.metadata?.renderType
  );
  const sx = clampedScale.x;
  const sy = clampedScale.y;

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

const getDefinitionPinInfo = (
  def: any
): { pinCount: number; pinNames: [string, string] } => {
  const rawPins = Array.isArray(def?.pins)
    ? def.pins
    : Array.isArray(def?.metadata?.pins)
      ? def.metadata.pins
      : Array.isArray(def?.metadata?.ports)
        ? def.metadata.ports
        : [];
  if (rawPins.length === 2) {
    return {
      pinCount: 2,
      pinNames: [
        String(rawPins[0]?.name || rawPins[0]?.id || '1'),
        String(rawPins[1]?.name || rawPins[1]?.id || '2'),
      ],
    };
  }
  return {
    pinCount: rawPins.length,
    pinNames: ['1', '2'],
  };
};

const generateOrthogonalPath = (
  start: { x: number; y: number },
  end: { x: number; y: number },
  bendPoints: Array<{ x: number; y: number }> = [],
  obstacles: readonly Rect2D[] = []
): string => {
  const pts = buildOrthogonalPreviewPoints(start, end, bendPoints, obstacles, {
    gridSize: WIRE_GRID_SIZE,
    obstaclePadding: OBSTACLE_PADDING_PX,
  });
  return buildSvgPathWithJumps(pts, [], 0);
};

const collectPinGeometryForRouting = (
  components: readonly Component[],
  deltaMap?: Map<string, { dx: number; dy: number }>,
  mode: WorkspaceViewMode = 'schematic'
): { avoidPins: Point2D[]; pinKeepouts: PinKeepoutInfo[]; headerKeepouts: Rect2D[] } => {
  const avoidPins: Point2D[] = [];
  const pinKeepouts: PinKeepoutInfo[] = [];
  const headerKeepouts: Rect2D[] = [];

  for (const c of components) {
    const d = deltaMap?.get(c.id);
    const dx = d?.dx || 0;
    const dy = d?.dy || 0;
    const rawBox = getComponentWorldBox(c, mode);
    const box: Rect2D = { x: rawBox.x + dx, y: rawBox.y + dy, width: rawBox.width, height: rawBox.height };
    let hasTopPin = false;

    for (const pin of c.pins || []) {
      const wp = resolvePinWorldPosition(c, pin, mode);
      const tip: Point2D = { x: wp.x + dx, y: wp.y + dy };
      avoidPins.push(tip);

      // Compute outward exit vector and body anchor for pins extending past the component body
      const distLeft = box.x - tip.x;
      const distRight = tip.x - (box.x + box.width);
      const distTop = box.y - tip.y;
      const distBottom = tip.y - (box.y + box.height);
      const maxOut = Math.max(distLeft, distRight, distTop, distBottom);

      if (maxOut >= 4) {
        if (distLeft === maxOut) {
          pinKeepouts.push({
            tip,
            anchor: { x: box.x, y: Math.max(box.y, Math.min(box.y + box.height, tip.y)) },
            outward: { x: -1, y: 0 },
          });
        } else if (distRight === maxOut) {
          pinKeepouts.push({
            tip,
            anchor: { x: box.x + box.width, y: Math.max(box.y, Math.min(box.y + box.height, tip.y)) },
            outward: { x: 1, y: 0 },
          });
        } else if (distTop === maxOut) {
          hasTopPin = true;
          pinKeepouts.push({
            tip,
            anchor: { x: Math.max(box.x, Math.min(box.x + box.width, tip.x)), y: box.y },
            outward: { x: 0, y: -1 },
          });
        } else {
          pinKeepouts.push({
            tip,
            anchor: { x: Math.max(box.x, Math.min(box.x + box.width, tip.x)), y: box.y + box.height },
            outward: { x: 0, y: 1 },
          });
        }
      } else {
        pinKeepouts.push({ tip });
      }
    }

    const catId = String((c.definition as any)?.categoryId || '');
    const cRenderType = (c.metadata as any)?.renderType || (c.definition as any)?.metadata?.renderType;
    if (!hasTopPin && isIcOrGateTopLabelComponent(c.definitionId, catId, c.pins?.length || 0, cRenderType)) {
      const headerY = getIcTopHeaderY(box.y, box.y);
      const keepTop = headerY - 12;
      headerKeepouts.push({
        x: box.x - 4,
        y: keepTop,
        width: box.width + 8,
        height: Math.max(16, box.y - keepTop),
      });
    }
  }

  return { avoidPins, pinKeepouts, headerKeepouts };
};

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
  const [placementRotation, setPlacementRotation] = useState<number>(0);
  const placementRotationRef = useRef<number>(0);
  placementRotationRef.current = placementRotation;
  const [wireDraftCorners, setWireDraftCorners] = useState<Point2D[]>([]);
  const wireDraftCornersRef = useRef<Point2D[]>([]);
  wireDraftCornersRef.current = wireDraftCorners;
  const [inlineSplicePreview, setInlineSplicePreview] = useState<InlineWireSpliceCandidate | null>(null);
  const inlineSplicePreviewRef = useRef<InlineWireSpliceCandidate | null>(null);
  inlineSplicePreviewRef.current = inlineSplicePreview;
  const [alignmentGuides, setAlignmentGuides] = useState<AlignmentGuideLine[]>([]);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    compId?: string;
    wireId?: string;
  } | null>(null);
  const [panModeActive, setPanModeActive] = useState(false);
  const [ghostSvgContent, setGhostSvgContent] = useState<string | null>(null);
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number } | null>(null);
  const [wireStartPin, setWireStartPin] = useState<Pin | null>(null);
  const [hoveredProbePinKey, setHoveredProbePinKey] = useState<string | null>(null);
  const labInstruments = useLabInstruments(workspace);
  const dmmPickTarget = labInstruments.dmm.pickTarget;
  const wireStartPinRef = useRef<Pin | null>(null);
  wireStartPinRef.current = wireStartPin;
  const lastNetRebuildSigRef = useRef<string>('');
  const [pendingBranchPoint, setPendingBranchPoint] = useState<Point2D | null>(null);
  const [wireError, setWireError] = useState<string | null>(null);
  const [hoveredWireId, setHoveredWireId] = useState<string | null>(null);
  const [quickSpecTarget, setQuickSpecTarget] = useState<{ type: 'component' | 'wire'; id: string } | null>(null);
  const [packageModalOpen, setPackageModalOpen] = useState(false);
  const [packageInitialVisibility, setPackageInitialVisibility] = useState<'private' | 'public_locked' | 'public_open'>('private');
  const [xRayRootFrame, setXRayRootFrame] = useState<XRayStackFrame | null>(null);
  const [internalTarget, setInternalTarget] = useState<{ componentId: string; dock: 'popup' | 'right' } | null>(null);
  const [junctionHoverPreview, setJunctionHoverPreview] = useState<{ wireId: string; point: Point2D } | null>(null);
  const [packageNotice, setPackageNotice] = useState<string | null>(null);
  const [flowMode, setFlowMode] = useState<WireFlowMode>('electrons');
  const [wireViewMode, setWireViewMode] = useState<WireViewMode>('role');
  const [viewMode, setViewMode] = useState<WorkspaceViewMode>(workspace.viewMode || 'schematic');

  useEffect(() => {
    const nextMode = workspace.viewMode || 'schematic';
    setViewMode((prev) => (prev === nextMode ? prev : nextMode));
  }, [workspace, updateTrigger]);

  const handleSetViewMode = (mode: WorkspaceViewMode) => {
    if (workspace.viewMode === mode && viewMode === mode) return;
    workspace.viewMode = mode;
    const components = workspace.componentManager.getAllComponents();
    const wires = workspace.wireManager ? workspace.wireManager.getWires() : [];
    syncWorkspacePinsForViewMode(components, wires, mode);
    NetManager.getInstance().rebuild(components, wires);
    lastNetRebuildSigRef.current = '';
    setViewMode(mode);
    onUpdate();
  };

  useEffect(() => {
    const unsubPkg = workspace.addEventListener('openPackageAsIc' as any, (e: any) => {
      if (!isSimulationWorkspace) {
        const vis = e?.details?.visibility;
        setPackageInitialVisibility(
          vis === 'public_open' || vis === 'public_locked' || vis === 'private' ? vis : 'private'
        );
        setPackageModalOpen(true);
      }
    });
    const unsubInternal = workspace.addEventListener('openInternalStructure' as any, (e: any) => {
      const compId = e?.details?.componentId;
      if (compId) {
        setInternalTarget({
          componentId: compId,
          dock: e?.details?.dock === 'right' ? 'right' : 'popup',
        });
      }
    });
    const unsubClipboard = workspace.addEventListener('clipboardAction' as any, (e: any) => {
      const action = e?.details?.action;
      const count = Number(e?.details?.count || 0);
      if (!action || count <= 0) return;
      const word = count === 1 ? 'part' : 'parts';
      const label = action === 'copy' ? 'Copied' : action === 'cut' ? 'Cut' : 'Pasted';
      setPackageNotice(`${label} ${count} ${word}`);
    });
    return () => {
      if (typeof unsubPkg === 'function') unsubPkg();
      if (typeof unsubInternal === 'function') unsubInternal();
      if (typeof unsubClipboard === 'function') unsubClipboard();
    };
  }, [workspace, isSimulationWorkspace]);

  useEffect(() => {
    if (!packageNotice) return;
    const t = setTimeout(() => setPackageNotice(null), 4000);
    return () => clearTimeout(t);
  }, [packageNotice]);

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

  const toggleCanvasInteractiveDevice = (comp: Component) => {
    toggleInteractiveComponent(comp);
    lastSwitchToggleRef.current = { id: comp.id, time: Date.now() };
    workspace.emit('DeviceStateChanged' as any, { componentId: comp.id });
    if (isSimulating || SimulationEngine.getInstance().state.runState === 'running') {
      const simEngine = SimulationEngine.getInstance();
      simEngine.setContext(workspace);
      simEngine.solve();
    }
    refreshLabSimulationLocal(workspace);
    workspace.emit('stateRestore', { reason: 'simulation' });
  };

  const openQuickSpec = (type: 'component' | 'wire', id: string) => {
    cancelLongPress();
    if (type === 'component') {
      const comp = workspace.componentManager.getComponent(id);
      if (!comp) return;
      // If a double-tap just toggled this switch on the 2nd tap, restore its prior state
      // so double-tap strictly inspects voltage & properties.
      if (
        (isSimulationWorkspace || isSimulating) &&
        isInteractiveControlDefinitionId(comp.definitionId) &&
        lastSwitchToggleRef.current &&
        lastSwitchToggleRef.current.id === comp.id &&
        Date.now() - lastSwitchToggleRef.current.time < 420
      ) {
        toggleCanvasInteractiveDevice(comp);
        lastSwitchToggleRef.current = null;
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
      if (wireStartPinRef.current) {
        const pin = wireStartPinRef.current;
        setWireStartPin(null);
        workspace.emit('WireCancelled', { fromPin: pin });
      }
      pendingBranchHitRef.current = null;
      setPendingBranchPoint(null);
      wireStartOriginRef.current = null;
      wireEditDragRef.current = null;
      workspace.selectedWireId = null;
    }
  }, [isSimulationWorkspace, workspace]);

  // Cancel active wire preview only when switching into a placement or junction tool
  useEffect(() => {
    if (activeTool && activeTool !== 'wire' && activeTool !== 'select') {
      if (wireStartPinRef.current) {
        const pin = wireStartPinRef.current;
        setWireStartPin(null);
        wireStartOriginRef.current = null;
        workspace.emit('WireCancelled', { fromPin: pin });
      }
      if (pendingBranchHitRef.current) {
        pendingBranchHitRef.current = null;
        setPendingBranchPoint(null);
        wireStartOriginRef.current = null;
      }
    }
  }, [activeTool, workspace]);

  // Activate the SelectionTool as default once context helpers are ready
  useEffect(() => {
    const ctx = makeToolContext();
    toolManager.setActiveTool(selectionTool, ctx);
    return () => { toolManager.setActiveTool(null, ctx); };
  }, [workspace, toolManager, selectionTool]);

  // Register Escape, R (rotate ghost), and Backspace (undo wire corner) interceptors
  useEffect(() => {
    const unsubEscape = workspace.shortcutManager.registerEscapeInterceptor(() => {
      if (contextMenu) {
        setContextMenu(null);
        return true;
      }

      // If DMM probe picking is active, cancel it first
      if (getLabInstrumentsState().dmm.pickTarget) {
        updateDmmState({ pickTarget: null });
        onUpdate();
        return true;
      }

      // If we are actively drawing a wire or pending branch, cancel it first!
      if (wireStartPinRef.current || pendingBranchHitRef.current) {
        const prevPin = wireStartPinRef.current;
        setWireStartPin(null);
        setWireDraftCorners([]);
        wireDraftCornersRef.current = [];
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
        setAlignmentGuides([]);
        setInlineSplicePreview(null);
        return true; // Handled the Escape key
      }

      if (panModeActive) {
        setPanModeActive(false);
        return true;
      }

      if ((workspace as any).currentTool) {
        (workspace as any).currentTool = null;
        setPlacementRotation(0);
        setInlineSplicePreview(null);
        workspace.emit('toolChange' as any, { tool: null });
        onUpdate();
        return true; // Handled the Escape key
      }

      return false; // Let default Shortcut Manager handle Escape (clear selection)
    });

    const unsubRotate = workspace.shortcutManager.registerRotateInterceptor(() => {
      const tool = (workspace as any).currentTool;
      if (
        tool &&
        tool !== 'select' &&
        tool !== 'wire' &&
        tool !== 'junction' &&
        workspace.selection.selectedComponents.length === 0
      ) {
        setPlacementRotation((prev) => (prev + 90) % 360);
        onUpdate();
        return true;
      }
      if (selectionTool.isInteracting) {
        const draggingIds = workspace.draggingComponentIds || [];
        if (draggingIds.length > 0) {
          const comps = draggingIds
            .map((id) => workspace.componentManager.getComponent(id))
            .filter((c): c is Component => Boolean(c));
          if (comps.length > 0) {
            const deltas = comps.map((c) => {
              const prevTransform = JSON.parse(JSON.stringify(c.transform));
              const nextRotation = ((prevTransform.rotation || 0) + 90) % 360;
              return {
                componentId: c.id,
                previousTransform: prevTransform,
                newTransform: { ...prevTransform, rotation: nextRotation },
              };
            });
            void workspace.commandManager.execute(
              new UpdateComponentPropertiesCommand(workspace, deltas, onUpdate)
            );
            return true;
          }
        }
      }
      const selectedComps = workspace.selection.selectedComponents;
      if (selectedComps.length > 0) {
        const deltas = selectedComps.map((comp) => {
          const previousTransform = JSON.parse(JSON.stringify(comp.transform));
          return {
            componentId: comp.id,
            previousTransform,
            newTransform: {
              ...previousTransform,
              rotation: ((previousTransform.rotation || 0) + 90) % 360,
            },
          };
        });
        void workspace.commandManager.execute(
          new UpdateComponentPropertiesCommand(workspace, deltas, onUpdate)
        ).catch((error) => console.error('Failed to rotate selected components:', error));
        return true;
      }
      return false;
    });

    const unsubBackspace = workspace.shortcutManager.registerBackspaceInterceptor(() => {
      if (wireStartPinRef.current && wireDraftCornersRef.current.length > 0) {
        const next = wireDraftCornersRef.current.slice(0, -1);
        wireDraftCornersRef.current = next;
        setWireDraftCorners(next);
        onUpdate();
        return true;
      }
      return false;
    });

    return () => {
      unsubEscape();
      unsubRotate();
      unsubBackspace();
    };
  }, [workspace, onUpdate, toolManager, selectionTool, panModeActive, contextMenu]);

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
    setPlacementRotation(0);
    setInlineSplicePreview(null);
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
  }, [workspace, updateTrigger, viewMode]);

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
    return resolvePinWorldPosition(comp, { name: pinName }, ws.viewMode || viewMode || 'schematic');
  };

  // Magnetic nearest-pin finder in screen pixels
  const findNearestPin = (
    clientX: number,
    clientY: number,
    maxScreenDist: number,
    excludePin?: Pin | null,
    skipNcInPhysical: boolean = false
  ): { pin: Pin; dist: number } | null => {
    const coords = getRelativeCoords(clientX, clientY);
    const activeViewMode: WorkspaceViewMode = workspace.viewMode || viewMode || 'schematic';
    let bestPin: Pin | null = null;
    let bestDist = maxScreenDist;

    for (const comp of workspace.componentManager.getAllComponents()) {
      for (const pin of comp.pins) {
        if (excludePin && pin.id === excludePin.id && pin.parentComponentId === excludePin.parentComponentId) {
          continue;
        }
        if (
          skipNcInPhysical &&
          activeViewMode === 'physical' &&
          resolveComponentPinRole(comp, pin.name || pin.id) === 'nc'
        ) {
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
      const box = getComponentWorldBox(comp, workspace.viewMode || viewMode || 'schematic');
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

  const computeCurrentRoutedWires = () => {
    const wires = (workspace.wireManager && workspace.wireManager.getWires()) || [];
    const components = workspace.componentManager.getAllComponents();
    const activeMode: WorkspaceViewMode = workspace.viewMode || viewMode || 'schematic';
    const componentBoxes = components.map(c => getComponentWorldBox(c, activeMode));
    const { avoidPins, pinKeepouts, headerKeepouts } = collectPinGeometryForRouting(components, undefined, activeMode);
    const netManager = NetManager.getInstance();
    const wireInputs = wires.map(w => ({
      id: w.id,
      netKey: netManager.getWireNet(w.id)?.id,
      fromKey: `${w.from}::${w.fromPin}`,
      toKey: `${w.to}::${w.toPin}`,
      start: getPinAbsolutePosition(workspace, w.from, w.fromPin),
      end: getPinAbsolutePosition(workspace, w.to, w.toPin),
      bendPoints: w.bendPoints || [],
    }));
    const junctionAnchors: Point2D[] = components
      .filter(c => (c.definitionId || '').toLowerCase() === 'wire_junction')
      .map(c => ({ x: c.transform.position.x, y: c.transform.position.y }));
    return routeSchematicWires(wireInputs, componentBoxes, {
      gridSize: WIRE_GRID_SIZE,
      obstaclePadding: OBSTACLE_PADDING_PX,
      laneSpacing: SCHEMATIC_THEME.grid.minParallelWireSpacingPx,
      jumpRadius: BRIDGE_HOP_RADIUS_PX,
      junctionAnchors,
      junctionTolerance: 2.5,
      avoidPins,
      pinKeepouts,
      headerKeepouts,
    });
  };

  // Closest rendered wire projection in world coordinates
  const findWireAtWorldPoint = (
    worldPt: Point2D,
    maxWorldDist: number,
    predicate?: (wire: Wire) => boolean
  ): { wire: Wire; poly: Point2D[]; projPoint: Point2D; segIndex: number; distance: number } | null => {
    const wires = (workspace.wireManager && workspace.wireManager.getWires()) || [];
    if (wires.length === 0) return null;
    const routed = computeCurrentRoutedWires();

    let best: { wire: Wire; poly: Point2D[]; projPoint: Point2D; segIndex: number; distance: number } | null = null;
    for (const w of wires) {
      if (predicate && !predicate(w)) continue;
      const poly = routed.polylines[w.id] || [];
      if (poly.length < 2) continue;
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

  const isJunctionCompId = (compId: string): boolean => {
    const c = workspace.componentManager.getComponent(compId);
    return (c?.definitionId || '').toLowerCase() === 'wire_junction';
  };

  const buildPinJunctionSplitPlan = (
    pin: Pin,
    otherPinWorld: Point2D,
    existingWires: Wire[],
    occupiedPositions: Point2D[],
    suffix: string
  ): PinJunctionSplitPlan | null => {
    const comp = workspace.componentManager.getComponent(pin.parentComponentId);
    if (!comp || (comp.definitionId || '').toLowerCase() === 'wire_junction') return null;

    const attached = existingWires.filter(
      (w) =>
        (w.from === pin.parentComponentId && w.fromPin === pin.name) ||
        (w.to === pin.parentComponentId && w.toPin === pin.name)
    );
    if (attached.length === 0) return null;

    const activeMode: WorkspaceViewMode = workspace.viewMode || viewMode || 'schematic';
    const pinWorld = resolvePinWorldPosition(comp, pin, activeMode);
    const box = getComponentWorldBox(comp, activeMode);
    const compCenter = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const pos = computeAutoJunctionPosition(
      pinWorld,
      compCenter,
      otherPinWorld,
      workspace.grid.snapSize || 20,
      occupiedPositions
    );
    occupiedPositions.push(pos);

    const stamp = `${Date.now()}_${suffix}_${Math.random().toString(36).slice(2, 5)}`;
    const junctionId = `wire_junction_${stamp}`;
    const stubWire: Wire = {
      id: `wire_stub_${stamp}`,
      from: pin.parentComponentId,
      fromPin: pin.name,
      to: junctionId,
      toPin: '1',
      startComponentId: pin.parentComponentId,
      startPin: pin.name,
      endComponentId: junctionId,
      endPin: '1',
      color: attached[0].color || SCHEMATIC_THEME.colors.idleWire,
      thickness: attached[0].thickness,
      style: 'solid',
      segments: [],
      bendPoints: [],
    };

    return {
      junctionId,
      position: pos,
      componentId: pin.parentComponentId,
      pinName: pin.name,
      existingWireIds: attached.map((w) => w.id),
      stubWire,
    };
  };

  const normalizeMultiWirePins = async () => {
    const wires = workspace.wireManager.getWires();
    const groups = findMultiWireComponentPins(wires, isJunctionCompId);
    if (groups.length === 0) return;

    const occupied: Point2D[] = workspace.componentManager
      .getAllComponents()
      .map((c) => ({ x: c.transform.position.x, y: c.transform.position.y }));

    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      const comp = workspace.componentManager.getComponent(g.componentId);
      const pin = comp?.pins.find((p) => p.name === g.pinName);
      if (!comp || !pin) continue;

      const currentWires = workspace.wireManager.getWires();
      const firstWire = currentWires.find((w) => g.wireIds.includes(w.id));
      if (!firstWire) continue;
      const otherCompId = firstWire.from === g.componentId && firstWire.fromPin === g.pinName ? firstWire.to : firstWire.from;
      const otherPinName = firstWire.from === g.componentId && firstWire.fromPin === g.pinName ? firstWire.toPin : firstWire.fromPin;
      const otherPos = getPinAbsolutePosition(workspace, otherCompId, otherPinName);

      const activeMode: WorkspaceViewMode = workspace.viewMode || viewMode || 'schematic';
      const pinWorld = resolvePinWorldPosition(comp, pin, activeMode);
      const box = getComponentWorldBox(comp, activeMode);
      const compCenter = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const pos = computeAutoJunctionPosition(
        pinWorld,
        compCenter,
        otherPos,
        workspace.grid.snapSize || 20,
        occupied
      );
      occupied.push(pos);

      const stamp = `${Date.now()}_norm_${i}_${Math.random().toString(36).slice(2, 5)}`;
      const junctionId = `wire_junction_${stamp}`;
      await workspace.componentManager.createComponent(
        junctionId,
        'wire_junction',
        { position: pos, rotation: 0, scale: { x: 1, y: 1 } },
        {},
        {}
      );

      for (const wid of g.wireIds) {
        const w = workspace.wireManager.getWire(wid);
        if (!w) continue;
        const next: Wire = {
          ...w,
          bendPoints: (w.bendPoints || []).map((p) => ({ ...p })),
        };
        if (next.from === g.componentId && next.fromPin === g.pinName) {
          next.from = junctionId;
          next.fromPin = '1';
          next.startComponentId = junctionId;
          next.startPin = '1';
        }
        if (next.to === g.componentId && next.toPin === g.pinName) {
          next.to = junctionId;
          next.toPin = '1';
          next.endComponentId = junctionId;
          next.endPin = '1';
        }
        workspace.wireManager.unregisterWire(wid);
        workspace.wireManager.registerWire(next);
      }

      workspace.wireManager.registerWire({
        id: `wire_stub_${stamp}`,
        from: g.componentId,
        fromPin: g.pinName,
        to: junctionId,
        toPin: '1',
        startComponentId: g.componentId,
        startPin: g.pinName,
        endComponentId: junctionId,
        endPin: '1',
        color: firstWire.color || SCHEMATIC_THEME.colors.idleWire,
        thickness: firstWire.thickness,
        style: 'solid',
        segments: [],
        bendPoints: [],
      });
    }

    workspace.emit('stateRestore', { reason: 'simulation' });
    onUpdate();
  };

  const normalizingLoadRef = useRef(false);
  useEffect(() => {
    const unsubscribe = workspace.addEventListener('stateRestore' as any, (e: any) => {
      if (e?.details?.reason !== 'load' || normalizingLoadRef.current) return;
      normalizingLoadRef.current = true;
      void normalizeMultiWirePins().finally(() => {
        normalizingLoadRef.current = false;
      });
    });
    return () => {
      unsubscribe();
    };
  }, [workspace]);

  const completePinWire = (fromPin: Pin, toPin: Pin): boolean => {
    const existingWires = workspace.wireManager.getWires();
    const validation = isValidConnection(fromPin, toPin, existingWires);
    if (!validation.valid) {
      console.warn(`Connection rejected: ${validation.reason}`);
      setWireError(validation.reason || null);
      setTimeout(() => setWireError(null), 4000);
      setWireStartPin(null);
      wireStartOriginRef.current = null;
      workspace.emit('WireCancelled', { fromPin });
      return false;
    }

    const fromWorld = getPinAbsolutePosition(workspace, fromPin.parentComponentId, fromPin.name);
    const toWorld = getPinAbsolutePosition(workspace, toPin.parentComponentId, toPin.name);
    const occupied: Point2D[] = workspace.componentManager
      .getAllComponents()
      .map((c) => ({ x: c.transform.position.x, y: c.transform.position.y }));

    const splits: PinJunctionSplitPlan[] = [];
    const fromSplit = buildPinJunctionSplitPlan(fromPin, toWorld, existingWires, occupied, 'a');
    if (fromSplit) splits.push(fromSplit);
    const toSplit = buildPinJunctionSplitPlan(toPin, fromWorld, existingWires, occupied, 'b');
    if (toSplit) splits.push(toSplit);

    const resolvedFromId = fromSplit ? fromSplit.junctionId : fromPin.parentComponentId;
    const resolvedFromPin = fromSplit ? '1' : fromPin.name;
    const resolvedToId = toSplit ? toSplit.junctionId : toPin.parentComponentId;
    const resolvedToPin = toSplit ? '1' : toPin.name;

    const newWire: Wire = {
      id: `wire_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      from: resolvedFromId,
      fromPin: resolvedFromPin,
      to: resolvedToId,
      toPin: resolvedToPin,
      color: SCHEMATIC_THEME.colors.idleWire,
      colorMode: 'auto',
      startComponentId: resolvedFromId,
      startPin: resolvedFromPin,
      endComponentId: resolvedToId,
      endPin: resolvedToPin,
      segments: [],
      style: 'solid',
      bendPoints: wireDraftCornersRef.current.map(p => ({ x: p.x, y: p.y })),
    };

    if (splits.length > 0) {
      const cmd = new AutoJunctionWireCommand(workspace, splits, newWire, () => {
        workspace.emit('stateRestore', { reason: 'simulation' });
        onUpdate();
      });
      void workspace.commandManager.execute(cmd);
    } else {
      const cmd = new PlaceWireCommand(workspace, newWire, () => {
        workspace.emit('stateRestore', { reason: 'simulation' });
      });
      workspace.commandManager.execute(cmd);
    }

    setWireStartPin(null);
    setWireDraftCorners([]);
    wireDraftCornersRef.current = [];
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

    // Keep strict 1-wire-per-component-pin invariant: if branchPin already has a wire,
    // split the wire into a junction first and then connect via completePinWire (which auto-junctions branchPin).
    const branchAlreadyWired = Boolean(
      branchPin &&
        !isJunctionCompId(branchPin.parentComponentId) &&
        workspace.wireManager.getWires().some(
          (w) =>
            (w.from === branchPin.parentComponentId && w.fromPin === branchPin.name) ||
            (w.to === branchPin.parentComponentId && w.toPin === branchPin.name)
        )
    );

    const branchFrom =
      branchPin && !branchAlreadyWired
        ? { componentId: branchPin.parentComponentId, pinName: branchPin.name, color: SCHEMATIC_THEME.colors.idleWire }
        : undefined;

    const cmd = new InsertJunctionOnWireCommand(
      workspace,
      junctionId,
      junctionPos,
      wireHit.wire,
      splitBends.before,
      splitBends.after,
      branchFrom,
      selectCreated && !branchAlreadyWired ? onSelectComponent : undefined,
      onUpdate
    );

    await workspace.commandManager.execute(cmd);
    const createdJunction = workspace.componentManager.getComponent(junctionId) || null;

    if (branchPin && branchAlreadyWired && createdJunction?.pins[0]) {
      completePinWire(branchPin, createdJunction.pins[0]);
    }
    return createdJunction;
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

      const activeMode: WorkspaceViewMode = workspace.viewMode || viewMode || 'schematic';
      const pinWorld = resolvePinWorldPosition(comp, pin, activeMode);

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
          const otherPos = resolvePinWorldPosition(other, otherPin, activeMode);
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
    let targetPinId: string | null = null;
    let curr: Element | null = element;
    while (curr && curr.tagName.toLowerCase() !== 'svg') {
      if (curr.id && curr.id.startsWith('pin-')) {
        const pinName = curr.id.substring('pin-'.length);
        const comp = getComponentFromElement(curr);
        if (comp) {
          return { componentId: comp.id, pinName };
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
          return { componentId: comp.id, pinName: pin.name };
        }
      }
    }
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
      if (targetComp.definitionId === 'wire_junction') {
        openQuickSpec('component', targetComp.id);
        return;
      }
      setInternalTarget({ componentId: targetComp.id, dock: 'popup' });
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

    // DMM Red (+) / Black (COM) probe placement takes priority in ALL modes (Sim, Select, Wire, Junction)
    // so SVG pointer capture or component/wire selection never swallows probe clicks.
    const activeDmmPick = getLabInstrumentsState().dmm.pickTarget;
    if (activeDmmPick) {
      if (activeDmmPick === 'current') {
        const wireHit = findWireAtWorldPoint(
          worldPos,
          (isTouch ? 24 : 14) / Math.max(0.4, workspace.camera.zoom)
        );
        const wireId = wireHit?.wire?.id;
        if (wireId && tryCaptureDmmWireClick(workspace, String(wireId))) {
          e.stopPropagation();
          e.preventDefault();
          onUpdate();
          return;
        }
        e.stopPropagation();
        return;
      }

      const clickedPinInfo = getPinFromElement(e.target as Element);
      const nearPinMatch = findNearestPin(
        e.clientX,
        e.clientY,
        isTouch ? 34 : 24,
        null,
        true
      );
      let resolvedCompId: string | null = clickedPinInfo?.componentId ?? nearPinMatch?.pin.parentComponentId ?? null;
      let resolvedPinName: string | null = clickedPinInfo?.pinName ?? nearPinMatch?.pin.name ?? null;

      if (resolvedCompId && resolvedPinName) {
        const comp = workspace.componentManager.getComponent(resolvedCompId);
        const activeViewMode: WorkspaceViewMode = workspace.viewMode || viewMode || 'schematic';
        if (
          comp &&
          activeViewMode === 'physical' &&
          resolveComponentPinRole(comp, resolvedPinName) === 'nc'
        ) {
          resolvedCompId = null;
          resolvedPinName = null;
        }
      }

      // Fallback: clicking a wire attaches the probe to the nearest endpoint pin on that wire
      if (!resolvedCompId || !resolvedPinName) {
        const wireHit = findWireAtWorldPoint(worldPos, (isTouch ? 24 : 14) / Math.max(0.4, workspace.camera.zoom));
        if (wireHit) {
          const w: any = wireHit.wire;
          const fromId = w.from || w.startComponentId;
          const fromPin = w.fromPin || w.startPinName || w.startPin;
          const toId = w.to || w.endComponentId;
          const toPin = w.toPin || w.endPinName || w.endPin;
          if (fromId && fromPin && toId && toPin) {
            const pA = getPinAbsolutePosition(workspace, fromId, fromPin);
            const pB = getPinAbsolutePosition(workspace, toId, toPin);
            const dA = Math.hypot(worldPos.x - pA.x, worldPos.y - pA.y);
            const dB = Math.hypot(worldPos.x - pB.x, worldPos.y - pB.y);
            if (dA <= dB) {
              resolvedCompId = fromId;
              resolvedPinName = fromPin;
            } else {
              resolvedCompId = toId;
              resolvedPinName = toPin;
            }
          } else if (fromId && fromPin) {
            resolvedCompId = fromId;
            resolvedPinName = fromPin;
          } else if (toId && toPin) {
            resolvedCompId = toId;
            resolvedPinName = toPin;
          }
        }
      }

      if (resolvedCompId && resolvedPinName) {
        if (tryCaptureDmmProbeClick(workspace, resolvedCompId, resolvedPinName)) {
          e.stopPropagation();
          e.preventDefault();
          onUpdate();
          return;
        }
        if (assignCroProbeNode(`${resolvedCompId}.${resolvedPinName}`, workspace)) {
          e.stopPropagation();
          e.preventDefault();
          void runLabSimulationRequest(workspace);
          onUpdate();
          return;
        }
      }

      // Allow dragging empty canvas to pan while keeping probe pick armed
      e.stopPropagation();
      return;
    }

    // Simulation workspace (or active simulation) allows toggling switches/controls, inspecting wires/parts, double-tap/long-press specs & panning
    if (isSimulationWorkspace || isSimulating) {
      const hitComp =
        getComponentFromElement(e.target as Element) ||
        findComponentAtWorldPoint(worldPos, (isTouch ? 14 : 8) / Math.max(0.4, workspace.camera.zoom));

      if (hitComp) {
        startLongPress(e.clientX, e.clientY, 'component', hitComp.id);
        if (isInteractiveControlDefinitionId(hitComp.definitionId)) {
          toggleCanvasInteractiveDevice(hitComp);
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

      // Clicking empty canvas while drawing a wire drops an orthogonal corner (Backspace undoes, Esc cancels).
      if (wireStartPin) {
        const snappedCorner = snapPointToGrid(worldPos, workspace.grid.snapSize || WIRE_GRID_SIZE);
        const lastPt = wireDraftCornersRef.current[wireDraftCornersRef.current.length - 1];
        if (!lastPt || Math.hypot(snappedCorner.x - lastPt.x, snappedCorner.y - lastPt.y) >= WIRE_GRID_SIZE * 0.5) {
          const next = [...wireDraftCornersRef.current, snappedCorner];
          wireDraftCornersRef.current = next;
          setWireDraftCorners(next);
          e.stopPropagation();
          onUpdate();
          return;
        }
      }

      if (pendingBranchHitRef.current) {
        pendingBranchHitRef.current = null;
        setPendingBranchPoint(null);
        setWireDraftCorners([]);
        wireDraftCornersRef.current = [];
        wireStartOriginRef.current = null;
        workspace.clearPinSelection();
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
    //    Touching or clicking directly on a non-junction pin takes over as Wire right away.
    //    Wire junctions ALWAYS remain directly selectable & draggable in Select mode!
    if (isSelectMode) {
      const targetIsJunction = targetComponent?.definitionId === 'wire_junction';
      const nearPinMatch = targetIsJunction
        ? null
        : findNearestPin(e.clientX, e.clientY, isTouch ? 20 : 12, wireStartPin);
      const candidatePin = targetIsJunction ? null : (directPin || nearPinMatch?.pin || null);
      if (candidatePin && candidatePin.parentComponentId) {
        const pinComp = workspace.componentManager.getComponent(candidatePin.parentComponentId);
        if (pinComp?.definitionId !== 'wire_junction') {
          const pinWorld = getPinAbsolutePosition(workspace, candidatePin.parentComponentId, candidatePin.name);
          const bodyBox = pinComp ? getComponentWorldBox(pinComp, workspace.viewMode || viewMode || 'schematic') : null;
          const bodyCenter = bodyBox
            ? { x: bodyBox.x + bodyBox.width / 2, y: bodyBox.y + bodyBox.height / 2 }
            : pinWorld;
          const distToPin = Math.hypot(worldPos.x - pinWorld.x, worldPos.y - pinWorld.y);
          const distToCenter = Math.hypot(worldPos.x - bodyCenter.x, worldPos.y - bodyCenter.y);
          const shouldStartWire =
            Boolean(directPin) ||
            distToPin <= Math.min(isTouch ? 14 : 9, Math.max(6, distToCenter * 0.5));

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
      const def = registry.getComponent(currentTool);
      const { pinCount, pinNames } = getDefinitionPinInfo(def);
      const resolvedPinCount = pinCount > 0 ? pinCount : 2;

      // Auto-splice inline when dropping a 2-terminal part onto a straight wire segment
      if (isInlineSpliceableTwoPin(currentTool, resolvedPinCount) && workspace.wireManager) {
        const routed = computeCurrentRoutedWires();
        const candidate = findInlineWireSpliceCandidate(
          worldPos,
          workspace.wireManager.getWires(),
          routed.polylines,
          {
            snapTolerance: WIRE_SPLICE_SNAP_PX,
            gridSize: workspace.grid.snapSize || WIRE_GRID_SIZE,
            pinNames,
          }
        );
        if (candidate) {
          const cmd = new SpliceComponentOnWireCommand(
            workspace,
            {
              originalWire: candidate.wire,
              componentId,
              definitionId: currentTool,
              isNewComponent: true,
              newTransform: {
                position: { x: candidate.snappedCenter.x, y: candidate.snappedCenter.y },
                rotation: candidate.orientation,
                scale: { x: 1.0, y: 1.0 },
              },
              wireAPinName: candidate.fromPinNameForWireA,
              wireBPinName: candidate.toPinNameForWireB,
              beforeBends: candidate.beforeBends,
              afterBends: candidate.afterBends,
            },
            onSelectComponent,
            onUpdate
          );
          void workspace.commandManager.execute(cmd).then(() => {
            setInlineSplicePreview(null);
            setPlacementRotation(0);
            (workspace as any).currentTool = null;
            workspace.emit('toolChange' as any, { tool: null });
            onUpdate();
          }).catch(err => {
            console.error('Failed to splice component inline:', err);
          });
          return;
        }
      }

      const cmd = new PlaceComponentCommand(
        workspace,
        componentId,
        currentTool,
        {
          position: { x: worldSnapped.x, y: worldSnapped.y },
          rotation: placementRotationRef.current,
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
        setInlineSplicePreview(null);
        setPlacementRotation(0);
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

    const needsPointerPreview =
      Boolean(ghostSvgContent && activeTool) ||
      wireStartPinRef.current !== null ||
      pendingBranchHitRef.current !== null;
    if (needsPointerPreview) {
      setPointerPos({ x: worldPos.x, y: worldPos.y });
    } else if (pointerPos !== null) {
      setPointerPos(null);
    }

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

    // Live T-junction hover preview whenever wiring or placing a junction over an existing wire
    const showJunctionSnapCheck =
      activeTool === 'wire' ||
      activeTool === 'junction' ||
      wireStartPin !== null ||
      pendingBranchHitRef.current !== null;
    if (showJunctionSnapCheck) {
      const candidatePin = findNearestPin(e.clientX, e.clientY, e.pointerType === 'touch' ? 34 : 22, wireStartPin)?.pin || null;
      if (!candidatePin) {
        const wHit = findWireAtWorldPoint(worldPos, (e.pointerType === 'touch' ? 22 : 14) / Math.max(0.4, workspace.camera.zoom));
        if (wHit) {
          setJunctionHoverPreview((prev) =>
            prev &&
            prev.wireId === wHit.wire.id &&
            Math.hypot(prev.point.x - wHit.projPoint.x, prev.point.y - wHit.projPoint.y) < 1
              ? prev
              : { wireId: wHit.wire.id, point: wHit.projPoint }
          );
        } else if (junctionHoverPreview) {
          setJunctionHoverPreview(null);
        }
      } else if (junctionHoverPreview) {
        setJunctionHoverPreview(null);
      }
    } else if (junctionHoverPreview) {
      setJunctionHoverPreview(null);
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

    // When placing a DMM probe, always snap/highlight the nearest pin in ALL modes (including Simulation & touch)
    if (getLabInstrumentsState().dmm.pickTarget) {
      const snapRadius = e.pointerType === 'touch' ? 34 : 24;
      const nearPin = findNearestPin(e.clientX, e.clientY, snapRadius, null, true)?.pin || null;
      if (nearPin !== workspace.hoveredPin) {
        if (workspace.hoveredPin) workspace.hoverPin(workspace.hoveredPin, false);
        if (nearPin) workspace.hoverPin(nearPin, true);
      }
      const nextKey = nearPin ? `${nearPin.parentComponentId}.${nearPin.name}` : null;
      setHoveredProbePinKey((prev) => (prev === nextKey ? prev : nextKey));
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

    if (isSimulationWorkspace || isSimulating) {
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

    // Live inline drop-on-wire splice preview for placement tool OR dragging an unconnected 2-pin component
    if (!isSimulationWorkspace && workspace.wireManager) {
      const activeMode: WorkspaceViewMode = workspace.viewMode || viewMode || 'schematic';
      const draggingIds = workspace.draggingComponentIds || [];
      const wires = workspace.wireManager.getWires();
      let nextSplice: InlineWireSpliceCandidate | null = null;
      let nextGuides: AlignmentGuideLine[] = [];

      if (draggingIds.length > 0) {
        const dragSet = new Set(draggingIds);
        const draggedPins: Point2D[] = [];
        const otherPins: Point2D[] = [];
        for (const c of workspace.componentManager.getAllComponents()) {
          for (const p of c.pins) {
            const wp = resolvePinWorldPosition(c, p, activeMode);
            if (dragSet.has(c.id)) draggedPins.push(wp);
            else otherPins.push(wp);
          }
        }
        nextGuides = computePinAlignmentGuides(draggedPins, otherPins, 4, 28);

        if (draggingIds.length === 1) {
          const movedComp = workspace.componentManager.getComponent(draggingIds[0]);
          const isUnconnected = movedComp
            ? !wires.some((w) => w.from === movedComp.id || w.to === movedComp.id)
            : false;
          if (
            movedComp &&
            isUnconnected &&
            isInlineSpliceableTwoPin(movedComp.definitionId, movedComp.pins.length)
          ) {
            const routed = computeCurrentRoutedWires();
            nextSplice = findInlineWireSpliceCandidate(
              movedComp.transform.position,
              wires,
              routed.polylines,
              {
                excludeComponentId: movedComp.id,
                snapTolerance: WIRE_SPLICE_SNAP_PX,
                gridSize: workspace.grid.snapSize || WIRE_GRID_SIZE,
                pinNames: [movedComp.pins[0].name, movedComp.pins[1].name],
              }
            );
          }
        }
      } else if (currentTool && currentTool !== 'select' && currentTool !== 'wire' && currentTool !== 'junction') {
        const def = registry.getComponent(currentTool);
        const { pinCount, pinNames } = getDefinitionPinInfo(def);
        const resolvedPinCount = pinCount > 0 ? pinCount : 2;
        if (isInlineSpliceableTwoPin(currentTool, resolvedPinCount)) {
          const routed = computeCurrentRoutedWires();
          nextSplice = findInlineWireSpliceCandidate(
            worldPos,
            wires,
            routed.polylines,
            {
              snapTolerance: WIRE_SPLICE_SNAP_PX,
              gridSize: workspace.grid.snapSize || WIRE_GRID_SIZE,
              pinNames,
            }
          );
        }
      }

      setInlineSplicePreview((prev) => {
        if (!prev && !nextSplice) return prev;
        if (
          prev &&
          nextSplice &&
          prev.wire.id === nextSplice.wire.id &&
          prev.orientation === nextSplice.orientation &&
          Math.abs(prev.snappedCenter.x - nextSplice.snappedCenter.x) < 1 &&
          Math.abs(prev.snappedCenter.y - nextSplice.snappedCenter.y) < 1
        ) {
          return prev;
        }
        return nextSplice;
      });
      setAlignmentGuides((prev) => {
        if (prev.length === 0 && nextGuides.length === 0) return prev;
        if (
          prev.length === nextGuides.length &&
          prev.every((g, i) => g.orientation === nextGuides[i].orientation && Math.abs(g.coord - nextGuides[i].coord) < 0.5)
        ) {
          return prev;
        }
        return nextGuides;
      });
    }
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
    setAlignmentGuides([]);
    const activeSplice = inlineSplicePreviewRef.current;
    setInlineSplicePreview(null);
    if (!isSimulationWorkspace && movedStarts && movedStarts.size > 0) {
      let splicedMovedCompId: string | null = null;
      if (movedStarts.size === 1 && activeSplice && workspace.wireManager) {
        const [[onlyId, startPt]] = Array.from(movedStarts.entries());
        const comp = workspace.componentManager.getComponent(onlyId);
        const wires = workspace.wireManager.getWires();
        const isUnconnected = comp ? !wires.some((w) => w.from === comp.id || w.to === comp.id) : false;
        if (
          comp &&
          isUnconnected &&
          Math.hypot(comp.transform.position.x - startPt.x, comp.transform.position.y - startPt.y) >= 4 &&
          isInlineSpliceableTwoPin(comp.definitionId, comp.pins.length)
        ) {
          splicedMovedCompId = comp.id;
          const spliceCmd = new SpliceComponentOnWireCommand(
            workspace,
            {
              originalWire: activeSplice.wire,
              componentId: comp.id,
              definitionId: comp.definitionId,
              isNewComponent: false,
              previousTransform: {
                position: { x: startPt.x, y: startPt.y },
                rotation: comp.transform.rotation || 0,
                scale: { ...(comp.transform.scale || { x: 1, y: 1 }) },
              },
              newTransform: {
                position: { x: activeSplice.snappedCenter.x, y: activeSplice.snappedCenter.y },
                rotation: activeSplice.orientation,
                scale: { ...(comp.transform.scale || { x: 1, y: 1 }) },
              },
              wireAPinName: activeSplice.fromPinNameForWireA,
              wireBPinName: activeSplice.toPinNameForWireB,
              beforeBends: activeSplice.beforeBends,
              afterBends: activeSplice.afterBends,
            },
            onSelectComponent,
            onUpdate
          );
          void workspace.commandManager.execute(spliceCmd);
        }
      }
      for (const [compId, startPt] of movedStarts.entries()) {
        if (compId === splicedMovedCompId) continue;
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

  // Drag over and drop handlers from library sidebar (with live inline drop-on-wire splice detection)
  const handleDragOver = (e: React.DragEvent<SVGSVGElement>) => {
    e.preventDefault();
    if (isSimulationWorkspace || !containerRef.current || !workspace.wireManager) return;
    const coords = getRelativeCoords(e.clientX, e.clientY);
    const worldPos = workspace.viewport.screenToWorld(coords.x, coords.y);
    const routed = computeCurrentRoutedWires();
    const candidate = findInlineWireSpliceCandidate(
      worldPos,
      workspace.wireManager.getWires(),
      routed.polylines,
      {
        snapTolerance: WIRE_SPLICE_SNAP_PX,
        gridSize: workspace.grid.snapSize || WIRE_GRID_SIZE,
      }
    );
    setInlineSplicePreview((prev) => {
      if (!prev && !candidate) return prev;
      if (
        prev &&
        candidate &&
        prev.wire.id === candidate.wire.id &&
        prev.orientation === candidate.orientation &&
        Math.abs(prev.snappedCenter.x - candidate.snappedCenter.x) < 1 &&
        Math.abs(prev.snappedCenter.y - candidate.snappedCenter.y) < 1
      ) {
        return prev;
      }
      return candidate;
    });
  };

  const handleDrop = async (e: React.DragEvent<SVGSVGElement>) => {
    e.preventDefault();
    setInlineSplicePreview(null);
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

    // Inline drop-on-wire auto-splice for 2-terminal components
    const { pinCount, pinNames } = getDefinitionPinInfo(exists);
    const resolvedPinCount = pinCount > 0 ? pinCount : 2;
    if (isInlineSpliceableTwoPin(definitionId, resolvedPinCount) && workspace.wireManager) {
      const routed = computeCurrentRoutedWires();
      const candidate = findInlineWireSpliceCandidate(
        worldPos,
        workspace.wireManager.getWires(),
        routed.polylines,
        {
          snapTolerance: WIRE_SPLICE_SNAP_PX,
          gridSize: workspace.grid.snapSize || WIRE_GRID_SIZE,
          pinNames,
        }
      );
      if (candidate) {
        const spliceCmd = new SpliceComponentOnWireCommand(
          workspace,
          {
            originalWire: candidate.wire,
            componentId,
            definitionId,
            isNewComponent: true,
            newTransform: {
              position: { x: candidate.snappedCenter.x, y: candidate.snappedCenter.y },
              rotation: candidate.orientation,
              scale: { x: 1.0, y: 1.0 },
            },
            wireAPinName: candidate.fromPinNameForWireA,
            wireBPinName: candidate.toPinNameForWireB,
            beforeBends: candidate.beforeBends,
            afterBends: candidate.afterBends,
          },
          onSelectComponent,
          onUpdate
        );
        try {
          await workspace.commandManager.execute(spliceCmd);
        } catch (err) {
          console.error('Failed to splice component on drop:', err);
        }
        return;
      }
    }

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
      const activeMode: WorkspaceViewMode = workspace.viewMode || viewMode || 'schematic';
      for (const comp of comps) {
        const box = getComponentWorldBox(comp, activeMode);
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
    const activeMode: WorkspaceViewMode = workspace.viewMode || viewMode || 'schematic';
    const obstacles = components.map((c) => getComponentWorldBox(c, activeMode));
    const { avoidPins, pinKeepouts, headerKeepouts } = collectPinGeometryForRouting(components, undefined, activeMode);
    const netManager = NetManager.getInstance();
    netManager.rebuild(components, wires);
    const inputs = wires.map((w) => ({
      id: w.id,
      netKey: netManager.getWireNet(w.id)?.id,
      fromKey: `${w.from}::${w.fromPin}`,
      toKey: `${w.to}::${w.toPin}`,
      start: getPinAbsolutePosition(workspace, w.from, w.fromPin),
      end: getPinAbsolutePosition(workspace, w.to, w.toPin),
    }));
    const routed = routeWiresWithChannelSpacing(
      inputs,
      obstacles,
      16,
      SCHEMATIC_THEME.grid.minParallelWireSpacingPx,
      avoidPins,
      pinKeepouts,
      headerKeepouts
    );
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

    const activeMode: WorkspaceViewMode = workspace.viewMode || viewMode || 'schematic';
    const layoutInputs = components.map((c) => ({
      id: c.id,
      definitionId: c.definitionId,
      box: getComponentWorldBox(c, activeMode),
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
      const box = getComponentWorldBox(c, activeMode);
      const d = deltaMap.get(c.id) || { dx: 0, dy: 0 };
      return { x: box.x + d.dx, y: box.y + d.dy, width: box.width, height: box.height };
    });

    const shiftedGeom = collectPinGeometryForRouting(components, deltaMap, activeMode);
    const netManager = NetManager.getInstance();
    netManager.rebuild(components, wires);
    const wireInputs = wires.map((w) => {
      const s = getPinAbsolutePosition(workspace, w.from, w.fromPin);
      const e = getPinAbsolutePosition(workspace, w.to, w.toPin);
      const dStart = deltaMap.get(w.from) || { dx: 0, dy: 0 };
      const dEnd = deltaMap.get(w.to) || { dx: 0, dy: 0 };
      return {
        id: w.id,
        netKey: netManager.getWireNet(w.id)?.id,
        fromKey: `${w.from}::${w.fromPin}`,
        toKey: `${w.to}::${w.toPin}`,
        start: { x: s.x + dStart.dx, y: s.y + dStart.dy },
        end: { x: e.x + dEnd.dx, y: e.y + dEnd.dy },
      };
    });
    const routed = routeWiresWithChannelSpacing(
      wireInputs,
      shiftedObstacles,
      16,
      SCHEMATIC_THEME.grid.minParallelWireSpacingPx,
      shiftedGeom.avoidPins,
      shiftedGeom.pinKeepouts,
      shiftedGeom.headerKeepouts
    );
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

    // Parse viewBox to find minX, minY, width, height to align visual (0,0) with placement coordinate
    let minX = 0;
    let minY = 0;
    let vbW = 0;
    let vbH = 0;
    const svgTagMatch = ghostSvgContent.match(/<svg([^>]+)>/i);
    if (svgTagMatch) {
      const attrs = svgTagMatch[1];
      const viewBoxMatch = attrs.match(/viewBox\s*=\s*["']([^"']+)["']/i);
      if (viewBoxMatch) {
        const parts = viewBoxMatch[1].trim().split(/\s+/).map(parseFloat);
        if (parts.length === 4 && parts.every(p => !isNaN(p))) {
          minX = parts[0];
          minY = parts[1];
          vbW = parts[2];
          vbH = parts[3];
        }
      }
    }

    const activePos = inlineSplicePreview ? inlineSplicePreview.snappedCenter : pointerPos;
    const activeRotation = inlineSplicePreview ? inlineSplicePreview.orientation : placementRotation;
    const lcx = vbW > 0 ? vbW / 2 : -minX;
    const lcy = vbH > 0 ? vbH / 2 : -minY;
    const tx = activePos.x + minX;
    const ty = activePos.y + minY;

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
          style={{ opacity: inlineSplicePreview ? 0.85 : 0.55, pointerEvents: 'none' }}
          transform={`translate(${tx}, ${ty}) translate(${lcx}, ${lcy}) rotate(${activeRotation}) translate(${-lcx}, ${-lcy})`}
          dangerouslySetInnerHTML={{ __html: ghostSvgContent }}
        />
      </>
    );
  };

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden bg-[radial-gradient(ellipse_at_center,_#0d1526_0%,_#060a13_74%)]">
      {/* Sleek Single-Line Top Bar (strictly above canvas — never overlaps R1/R2 or wires) */}
      {(() => {
        const showSimToolbar =
          isSimulating || isSimulationWorkspace || Boolean((workspace as any).showRealWorldOverlay);
        const showPackageBtn =
          !isSimulationWorkspace &&
          workspace.componentManager.getAllComponents().some(isPortComponent);
        const simSummary = (workspace as any).simulationSummary;
        const wireFlows: Record<string, WireFlowTelemetry> = simSummary?.wireFlows || {};
        const heatmapRange = (() => {
          let maxAbs = Math.abs(Number(simSummary?.sourceVoltageV) || 0);
          for (const wf of Object.values(wireFlows)) {
            if (typeof wf?.voltageV === 'number' && Number.isFinite(wf.voltageV)) {
              maxAbs = Math.max(maxAbs, Math.abs(wf.voltageV));
            }
          }
          const span = maxAbs > 0.01 ? Math.ceil(maxAbs * 10) / 10 : 5;
          return {
            minLabel: `-${span % 1 === 0 ? span.toFixed(0) : span.toFixed(1)}V`,
            maxLabel: `+${span % 1 === 0 ? span.toFixed(0) : span.toFixed(1)}V`,
          };
        })();

        return (
          <div className="shrink-0 h-10 px-2.5 bg-[#070c17]/95 border-b border-[#162135] flex items-center justify-between gap-2 overflow-x-auto scrollbar-none z-20">
            <div className="flex items-center gap-2 shrink-0">
              {showSimToolbar && (
                <div
                  className="flex items-center gap-1.5 shrink-0"
                  data-testid="sim-wire-toolbar"
                >
                  <div className="flex items-center gap-0.5 rounded-md bg-[#0b1220] border border-[#1f2d47] p-0.5 text-[10px] font-medium text-slate-300">
                    <span className="px-1.5 text-slate-500 uppercase tracking-wider font-semibold">Flow</span>
                    <button
                      type="button"
                      data-testid="flow-mode-electrons"
                      onClick={() => setFlowMode('electrons')}
                      className={`px-2 py-0.5 rounded cursor-pointer transition-colors whitespace-nowrap ${
                        flowMode === 'electrons'
                          ? 'bg-sky-500/20 text-sky-200 border border-sky-400/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                      title="Animate actual electron flow (negative to positive)"
                    >
                      e⁻
                    </button>
                    <button
                      type="button"
                      data-testid="flow-mode-conventional"
                      onClick={() => setFlowMode('conventional')}
                      className={`px-2 py-0.5 rounded cursor-pointer transition-colors whitespace-nowrap ${
                        flowMode === 'conventional'
                          ? 'bg-slate-600/35 text-white border border-slate-400/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                      title="Animate conventional current flow (positive to negative)"
                    >
                      I
                    </button>
                  </div>

                  <div className="flex items-center gap-0.5 rounded-md bg-[#0b1220] border border-[#1f2d47] p-0.5 text-[10px] font-medium text-slate-300">
                    <span className="px-1.5 text-slate-500 uppercase tracking-wider font-semibold">Wire</span>
                    <button
                      type="button"
                      data-testid="wire-view-role"
                      onClick={() => setWireViewMode('role')}
                      className={`px-2 py-0.5 rounded cursor-pointer transition-colors whitespace-nowrap ${
                        wireViewMode === 'role'
                          ? 'bg-emerald-500/18 text-emerald-200 border border-emerald-400/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                      title="Color wires by net role (VCC, GND, CLK, Digital, Analog)"
                    >
                      Roles
                    </button>
                    <button
                      type="button"
                      data-testid="wire-view-heatmap"
                      onClick={() => setWireViewMode('heatmap')}
                      className={`px-2 py-0.5 rounded cursor-pointer transition-colors whitespace-nowrap ${
                        wireViewMode === 'heatmap'
                          ? 'bg-rose-500/18 text-rose-200 border border-rose-400/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                      title="Color wires by live voltage (-V to +Vmax)"
                    >
                      Heatmap
                    </button>
                  </div>

                  {wireViewMode === 'heatmap' && (
                    <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#0b1220] border border-[#1f2d47] text-[10px] font-mono text-slate-300 tabular-nums shrink-0">
                      <span className="font-semibold" style={{ color: SCHEMATIC_THEME.colors.heatmapLow }}>
                        {heatmapRange.minLabel}
                      </span>
                      <div
                        className="w-16 h-1.5 rounded-full"
                        style={{
                          background: `linear-gradient(90deg, ${SCHEMATIC_THEME.colors.heatmapLow} 0%, ${SCHEMATIC_THEME.colors.heatmapZero} 50%, ${SCHEMATIC_THEME.colors.heatmapMidLow} 75%, ${SCHEMATIC_THEME.colors.heatmapHigh} 100%)`,
                        }}
                      />
                      <span className="font-semibold" style={{ color: SCHEMATIC_THEME.colors.heatmapHigh }}>
                        {heatmapRange.maxLabel}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {showPackageBtn && (
                <button
                  type="button"
                  data-testid="package-as-ic-btn"
                  onClick={() => setPackageModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#0b1220] hover:bg-[#132038] border border-sky-400/45 text-sky-300 hover:text-white text-[10.5px] font-semibold cursor-pointer transition-colors whitespace-nowrap"
                  title="Package this circuit and its Port pins into a reusable Custom IC"
                >
                  <Package className="w-3.5 h-3.5 text-sky-400" />
                  Package as IC
                </button>
              )}
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-2">
            <RealWorldPhysicsPopover />
            <div
              className="flex items-center gap-0.5 rounded-full bg-[#0b1220] border border-[#1f2d47] p-0.5 text-[10.5px] font-medium text-slate-300"
              role="group"
              aria-label="Canvas View Mode"
              data-testid="view-mode-toggle"
            >
              <button
                type="button"
                data-testid="view-mode-schematic"
                aria-pressed={viewMode === 'schematic'}
                onClick={() => handleSetViewMode('schematic')}
                className={`px-2.5 py-0.5 rounded-full cursor-pointer transition-colors whitespace-nowrap ${
                  viewMode === 'schematic'
                    ? 'bg-sky-500/20 text-sky-200 border border-sky-400/45'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
                title="Pure IEEE/IEC schematic symbols"
              >
                Schematic
              </button>
              <button
                type="button"
                data-testid="view-mode-physical"
                aria-pressed={viewMode === 'physical'}
                onClick={() => handleSetViewMode('physical')}
                className={`px-2.5 py-0.5 rounded-full cursor-pointer transition-colors whitespace-nowrap ${
                  viewMode === 'physical'
                    ? 'bg-amber-500/20 text-amber-200 border border-amber-400/45'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
                title="Real-world physical components & Physical Twin inspector"
              >
                Physical
              </button>
            </div>
            </div>
          </div>
        );
      })()}

      {/* Main Relative Canvas Stage */}
      <div className="flex-1 min-h-0 w-full relative overflow-hidden">
      {/* Drawing Canvas */}
      <svg
        ref={containerRef}
        className="w-full h-full block select-none outline-none overflow-visible"
        style={{
          touchAction: 'none',
          cursor: dmmPickTarget
            ? 'crosshair'
            : (isSimulationWorkspace || isSimulating)
              ? (() => {
                  const hId = workspace.hoveredComponentId;
                  const hComp = hId ? workspace.componentManager.getComponent(hId) : null;
                  if (hComp && isInteractiveControlDefinitionId(hComp.definitionId)) {
                    return 'pointer';
                  }
                  return cameraCtrl.isPanning ? 'grabbing' : 'grab';
                })()
              : panModeActive
                ? (cameraCtrl.isPanning ? 'grabbing' : 'grab')
                : (hoveredWireId && !activeTool && !wireStartPin && !cameraCtrl.isPanning && !cameraCtrl.isSpacePressed)
                  ? 'move'
                  : cameraCtrl.getCursor()
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onPointerCancel={handlePointerCancel}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onContextMenu={(e) => {
          e.preventDefault();
          if (isSimulationWorkspace) return;
          const coords = getRelativeCoords(e.clientX, e.clientY);
          const worldPos = workspace.viewport.screenToWorld(coords.x, coords.y);
          const hitComp =
            getComponentFromElement(e.target as Element) ||
            findComponentAtWorldPoint(worldPos, 10 / Math.max(0.4, workspace.camera.zoom));
          if (hitComp) {
            workspace.selectedWireId = null;
            workspace.selection.clear();
            workspace.selection.select(hitComp.id);
            onSelectComponent(hitComp);
            setContextMenu({ x: e.clientX, y: e.clientY, compId: hitComp.id });
            onUpdate();
            return;
          }
          const wireHit = findWireAtWorldPoint(worldPos, 12 / Math.max(0.4, workspace.camera.zoom));
          if (wireHit) {
            workspace.selection.clear();
            workspace.selectedWireId = wireHit.wire.id;
            onSelectComponent(null);
            setContextMenu({ x: e.clientX, y: e.clientY, wireId: wireHit.wire.id });
            onUpdate();
            return;
          }
          setContextMenu(null);
        }}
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
          <filter id="derivation-focus-blur" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
          <filter id="selection-glow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="6" result="blur" />
            <feColorMatrix
              type="matrix"
              values="
                0.22 0 0 0 0
                0 0.74 0 0 0
                0 0 0.97 0 0
                0 0 0 0.28 0"
              result="coloredBlur"
            />
            <feMerge>
              <feMergeNode in="coloredBlur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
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

        {/* Components Layer (rendered BELOW wires so wires remain unobstructed on top of device symbols) */}
        <g ref={componentsLayerRef} id="components-layer" style={{ color: SCHEMATIC_THEME.colors.idleSymbol }} />

        {/* Invisible Component Hitbox Layer (below wires so wires crossing over components remain clickable/draggable) */}
        <g id="component-hitboxes-layer">
          {workspace.componentManager.getAllComponents().map(comp => {
            const activeMode: WorkspaceViewMode = workspace.viewMode || viewMode || 'schematic';
            const artwork = getVisibleArtworkBounds(comp, activeMode);
            const dimensions = getComponentSvgDimensions(comp, activeMode);
            const lcx = dimensions.centerX - dimensions.minX;
            const lcy = dimensions.centerY - dimensions.minY;
            const tx = comp.transform.position.x + dimensions.minX;
            const ty = comp.transform.position.y + dimensions.minY;
            const rotation = comp.transform.rotation;
            const clampedScale = resolveComponentRenderScale(
              comp.definitionId,
              String((comp.definition as any)?.categoryId || ''),
              comp.pins?.length || 0,
              comp.transform.scale,
              (comp.metadata as any)?.renderType || (comp.definition as any)?.metadata?.renderType
            );
            const scaleX = clampedScale.x;
            const scaleY = clampedScale.y;
            const transformStr = `translate(${tx}, ${ty}) translate(${lcx}, ${lcy}) rotate(${rotation}) scale(${scaleX}, ${scaleY}) translate(${-lcx}, ${-lcy})`;
            const pad = comp.definitionId === 'wire_junction' ? 10 : 6;
            const hitDisabled = activeTool === 'wire' || activeTool === 'junction' || wireStartPin !== null;

            const isCompDragging = workspace.draggingComponentIds?.includes(comp.id);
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
                style={{ cursor: hitDisabled ? 'crosshair' : (isCompDragging ? 'grabbing' : (isSimulating ? 'pointer' : 'grab')) }}
              />
            );
          })}
        </g>

        {/* Single-Pass Unified CAD Wire Engine: Wires, Junction Dots & Drag Handles */}
        {(() => {
          const wires = (workspace.wireManager && workspace.wireManager.getWires()) || [];
          const components = workspace.componentManager.getAllComponents();
          const activeMode: WorkspaceViewMode = workspace.viewMode || viewMode || 'schematic';
          const componentBoxes = components.map((c) => getComponentWorldBox(c, activeMode));
          const netSig = `${components.map(c => c.id).join(',')}|${wires.map(w => `${w.id}:${w.from}.${w.fromPin}-${w.to}.${w.toPin}`).join(',')}`;
          if (lastNetRebuildSigRef.current !== netSig) {
            lastNetRebuildSigRef.current = netSig;
            NetManager.getInstance().rebuild(components, wires);
          }

          const netManager = NetManager.getInstance();
          const highlightedNet = (() => {
            if (workspace.selectedPins && workspace.selectedPins.length > 0) {
              const activePin = workspace.selectedPins[workspace.selectedPins.length - 1];
              const pinKey = `${activePin.parentComponentId}_${activePin.name.toUpperCase()}`;
              return netManager.getPinNet(pinKey);
            }
            return undefined;
          })();

          const simSummary = (workspace as any).simulationSummary;
          const wireFlows: Record<string, WireFlowTelemetry> = simSummary?.wireFlows || {};
          const simVisualsActive = isSimulating || isSimulationWorkspace || Boolean((workspace as any).showRealWorldOverlay);
          const showHeatmap = simVisualsActive && wireViewMode === 'heatmap' && Object.keys(wireFlows).length > 0;
          const globalAcFreqHz = Number(simSummary?.freqHz ?? simSummary?.freq_hz ?? 0);
          const maxSourceVoltage = (() => {
            let maxV = Math.abs(Number(simSummary?.sourceVoltageV) || 0);
            for (const wf of Object.values(wireFlows)) {
              if (typeof wf?.voltageV === 'number') {
                maxV = Math.max(maxV, Math.abs(wf.voltageV));
              }
            }
            return maxV > 0.01 ? maxV : 5;
          })();

          const compById = new Map(components.map(c => [c.id, c]));
          const resolveAutoWireColor = (w: Wire): string => {
            const wireNet = netManager.getWireNet(w.id);
            const endpoints: WireEndpointInfo[] = [];
            if (wireNet && wireNet.connectedPins.size > 0) {
              for (const pinKey of wireNet.connectedPins) {
                const node = netManager.getNode(pinKey);
                if (!node) continue;
                const c = compById.get(node.componentId);
                if (!c) continue;
                endpoints.push({
                  definitionId: c.definitionId,
                  categoryId: String((c.definition as any)?.categoryId || ''),
                  pinName: node.pinName,
                });
              }
            } else {
              const cA = compById.get(w.from || w.startComponentId);
              const cB = compById.get(w.to || w.endComponentId);
              if (cA) {
                endpoints.push({
                  definitionId: cA.definitionId,
                  categoryId: String((cA.definition as any)?.categoryId || ''),
                  pinName: w.fromPin || w.startPin,
                });
              }
              if (cB) {
                endpoints.push({
                  definitionId: cB.definitionId,
                  categoryId: String((cB.definition as any)?.categoryId || ''),
                  pinName: w.toPin || w.endPin,
                });
              }
            }
            return getWireRoleColor(classifyNetWireRole(endpoints));
          };

          const { avoidPins, pinKeepouts, headerKeepouts } = collectPinGeometryForRouting(components, undefined, activeMode);
          const rawWireInputs = wires.map(w => {
            const posA = getPinAbsolutePosition(workspace, w.from, w.fromPin);
            const posB = getPinAbsolutePosition(workspace, w.to, w.toPin);
            return {
              id: w.id,
              netKey: netManager.getWireNet(w.id)?.id,
              fromKey: `${w.from}::${w.fromPin}`,
              toKey: `${w.to}::${w.toPin}`,
              start: { x: posA.x, y: posA.y },
              end: { x: posB.x, y: posB.y },
              bendPoints: w.bendPoints || [],
            };
          });
          const wireJunctionAnchors: Point2D[] = components
            .filter(c => (c.definitionId || '').toLowerCase() === 'wire_junction')
            .map(c => ({ x: c.transform.position.x, y: c.transform.position.y }));

          const routed = routeSchematicWires(rawWireInputs, componentBoxes, {
            gridSize: WIRE_GRID_SIZE,
            obstaclePadding: OBSTACLE_PADDING_PX,
            laneSpacing: SCHEMATIC_THEME.grid.minParallelWireSpacingPx,
            jumpRadius: BRIDGE_HOP_RADIUS_PX,
            junctionAnchors: wireJunctionAnchors,
            junctionTolerance: 2.5,
            avoidPins,
            pinKeepouts,
            headerKeepouts,
          });

          const wireById = new Map(wires.map(w => [w.id, w]));
          const routedEntries = routed.orderedEntries.map((re) => {
            const w = wireById.get(re.id)!;
            const posA = getPinAbsolutePosition(workspace, w.from, w.fromPin);
            const posB = getPinAbsolutePosition(workspace, w.to, w.toPin);
            const roleColor = resolveAutoWireColor(w);
            const wf = wireFlows[w.id];
            const digitalStyle = simVisualsActive && wf?.digitalState ? getDigitalWireStyle(wf.digitalState) : null;
            const dotColor = showHeatmap && wf && typeof wf.voltageV === 'number'
              ? getVoltageHeatmapColor(wf.voltageV, maxSourceVoltage)
              : (simVisualsActive && digitalStyle)
                ? digitalStyle.color
                : (w.colorMode === 'manual' ? (w.color || roleColor) : roleColor);
            return {
              w,
              netKey: re.netKey,
              x1: posA.x,
              y1: posA.y,
              x2: posB.x,
              y2: posB.y,
              poly: re.poly,
              pathD: re.pathD,
              roleColor,
              dotColor,
            };
          });

          const rawHighlightedForWire: string[] = Array.isArray((workspace as any).highlightedComponentIds)
            ? (workspace as any).highlightedComponentIds
            : [];
          const highlightedIdSetForWire = resolveHighlightedComponentIdSet(workspace, rawHighlightedForWire);
          const hasDerivationFocus = rawHighlightedForWire.length > 0;
          const isRouting = activeTool === 'wire' || wireStartPin !== null;

          const pickDotColor = (pt: Point2D): string => {
            for (const entry of routedEntries) {
              for (let i = 0; i < entry.poly.length - 1; i++) {
                const a = entry.poly[i];
                const b = entry.poly[i + 1];
                const minX = Math.min(a.x, b.x) - 2;
                const maxX = Math.max(a.x, b.x) + 2;
                const minY = Math.min(a.y, b.y) - 2;
                const maxY = Math.max(a.y, b.y) + 2;
                if (pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY) {
                  const dx = b.x - a.x;
                  const dy = b.y - a.y;
                  const len = Math.hypot(dx, dy);
                  if (len < 0.01) continue;
                  const dist = Math.abs(dy * pt.x - dx * pt.y + b.x * a.y - b.y * a.x) / len;
                  if (dist <= 2.5) return entry.dotColor;
                }
              }
            }
            return WIRE_VISUAL_STANDARD.idleColor;
          };

          const selectedWire = !isSimulationWorkspace && workspace.selectedWireId && !activeTool && !wireStartPin
            ? wireById.get(workspace.selectedWireId) || null
            : null;
          const selectedWirePoly = selectedWire ? (routed.polylines[selectedWire.id] || []) : [];

          const startHandleDrag = (
            ev: React.PointerEvent<SVGGElement>,
            wire: Wire,
            poly: Point2D[],
            mode: 'corner' | 'segment',
            index: number
          ) => {
            if (ev.button !== 0) return;
            ev.stopPropagation();
            const coords = getRelativeCoords(ev.clientX, ev.clientY);
            const worldPos = workspace.viewport.screenToWorld(coords.x, coords.y);
            wireEditDragRef.current = {
              wireId: wire.id,
              mode,
              index,
              initialBendPoints: (wire.bendPoints || []).map(p => ({ ...p })),
              polySnapshot: poly.map(p => ({ ...p })),
              startWorld: { ...worldPos },
              hasMoved: false,
            };
            try { containerRef.current?.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
          };

          return (
            <>
              <g id="wires-layer">
                {routedEntries.map((entry) => {
                  const { w, x1, y1, x2, y2, poly, pathD, roleColor } = entry;
                  const isSelected = workspace.selectedWireId === w.id;
                  const isSpliceTarget = inlineSplicePreview?.wire.id === w.id;
                  const isNetHighlighted = !!(highlightedNet && Array.from(highlightedNet.connectedWires).some(nw => nw.id === w.id));
                  const isHovered = hoveredWireId === w.id && !activeTool && !wireStartPin && !cameraCtrl.isPanning && !cameraCtrl.isSpacePressed;
                  const pointerEvents = isRouting ? 'none' : 'auto';

                  const wf = wireFlows[w.id];
                  const isBroken = !!(w.broken || wf?.broken);
                  const isSpark = !!(w.spark || wf?.spark);
                  const isOverheated = !!(w.overheated || wf?.overheated);
                  const isShort = wf?.state === 'short';

                  const signedCurrentA =
                    typeof wf?.signedCurrentA === 'number'
                      ? wf.signedCurrentA
                      : typeof wf?.currentMa === 'number'
                        ? wf.currentMa / 1000
                        : 0;
                  const wireFreqHz = Number(wf?.freqHz ?? globalAcFreqHz ?? 0);
                  const flowStyle = getWireFlowAnimationStyle(signedCurrentA, flowMode, wireFreqHz);
                  const isActiveFlow = simVisualsActive && !isBroken && !!wf && flowStyle.moving;
                  const dropV = wf?.voltageDropV ?? 0;
                  const showDropBadge = isActiveFlow && dropV >= 0.15 && poly.length >= 2;

                  const midIdx = Math.floor((poly.length - 1) / 2);
                  const midPt = poly.length >= 2
                    ? { x: (poly[midIdx].x + poly[midIdx + 1].x) / 2, y: (poly[midIdx].y + poly[midIdx + 1].y) / 2 }
                    : { x: (x1 + x2) / 2, y: (y1 + y2) / 2 };

                  const designColor = w.colorMode === 'manual' ? (w.color || roleColor) : roleColor;
                  const digitalStyle = simVisualsActive && wf?.digitalState ? getDigitalWireStyle(wf.digitalState) : null;
                  const heatmapColor =
                    showHeatmap && wf && typeof wf.voltageV === 'number'
                      ? getVoltageHeatmapColor(wf.voltageV, maxSourceVoltage)
                      : null;

                  const isContentionPulse = Boolean(digitalStyle?.pulse || isShort);
                  const wireDashArray = isBroken
                    ? '5 6'
                    : (!showHeatmap && digitalStyle?.dashArray)
                      ? digitalStyle.dashArray
                      : undefined;

                  const isWireActiveInDerivation =
                    hasDerivationFocus &&
                    (highlightedIdSetForWire.has(w.from) ||
                      highlightedIdSetForWire.has(w.to) ||
                      rawHighlightedForWire.includes(w.from) ||
                      rawHighlightedForWire.includes(w.to));

                  const coreColor = showHeatmap && heatmapColor
                    ? heatmapColor
                    : (isSelected || isSpliceTarget)
                      ? WIRE_VISUAL_STANDARD.activeColor
                      : isBroken
                        ? '#475569'
                        : isShort || digitalStyle?.pulse
                          ? WIRE_VISUAL_STANDARD.faultColor
                          : isOverheated
                            ? WIRE_VISUAL_STANDARD.thermalColor
                            : isNetHighlighted || isHovered
                              ? WIRE_VISUAL_STANDARD.activeColor
                              : (simVisualsActive && digitalStyle ? digitalStyle.color : designColor);

                  const isEmphasized = isSelected || isHovered || isNetHighlighted || isSpliceTarget;
                  const baseWidth = w.thickness || WIRE_VISUAL_STANDARD.idleWidth;
                  const coreWidth = isEmphasized ? WIRE_VISUAL_STANDARD.activeWidth : baseWidth;
                  const coreOpacity = hasDerivationFocus && !isWireActiveInDerivation
                    ? SCHEMATIC_THEME.colors.dimmedOpacity
                    : (isEmphasized || heatmapColor || isShort || isOverheated || digitalStyle)
                      ? 1
                      : WIRE_VISUAL_STANDARD.idleOpacity;

                  return (
                    <g
                      key={w.id}
                      className="wire-group cursor-pointer"
                      style={{
                        pointerEvents,
                        filter: isEmphasized && !showHeatmap ? WIRE_VISUAL_STANDARD.activeGlowFilter : undefined,
                        transition: `opacity ${SCHEMATIC_THEME.box.transitionMs}ms ease-out`,
                      }}
                      opacity={hasDerivationFocus && !isWireActiveInDerivation ? SCHEMATIC_THEME.colors.dimmedOpacity : 1}
                    >
                      {showHeatmap && heatmapColor && isSelected && (
                        <path
                          d={pathD}
                          fill="none"
                          stroke="#e2e8f0"
                          strokeWidth={coreWidth + 3.5}
                          strokeOpacity={0.75}
                          pointerEvents="none"
                          strokeLinecap={WIRE_VISUAL_STANDARD.lineCap}
                          strokeLinejoin={WIRE_VISUAL_STANDARD.lineJoin}
                        />
                      )}
                      {(isShort || isSpark || digitalStyle?.pulse) && (
                        <path
                          d={pathD}
                          fill="none"
                          stroke={isSpark ? WIRE_VISUAL_STANDARD.thermalColor : WIRE_VISUAL_STANDARD.faultColor}
                          strokeWidth={baseWidth + 2}
                          strokeOpacity={0.22}
                          pointerEvents="none"
                          strokeLinecap={WIRE_VISUAL_STANDARD.lineCap}
                          strokeLinejoin={WIRE_VISUAL_STANDARD.lineJoin}
                        >
                          {isContentionPulse && (
                            <animate attributeName="stroke-opacity" values="0.12;0.34;0.12" dur="0.9s" repeatCount="indefinite" />
                          )}
                        </path>
                      )}
                      {!isShort && !isSpark && !digitalStyle?.pulse && isOverheated && (
                        <path
                          d={pathD}
                          fill="none"
                          stroke={WIRE_VISUAL_STANDARD.thermalColor}
                          strokeWidth={baseWidth + 2}
                          strokeOpacity={0.2}
                          pointerEvents="none"
                          strokeLinecap={WIRE_VISUAL_STANDARD.lineCap}
                          strokeLinejoin={WIRE_VISUAL_STANDARD.lineJoin}
                        />
                      )}

                      {/* Core Visible Wire */}
                      <path
                        d={pathD}
                        fill="none"
                        stroke={coreColor}
                        strokeWidth={coreWidth}
                        strokeOpacity={coreOpacity}
                        strokeDasharray={wireDashArray}
                        pointerEvents="none"
                        strokeLinecap={WIRE_VISUAL_STANDARD.lineCap}
                        strokeLinejoin={WIRE_VISUAL_STANDARD.lineJoin}
                        style={{ transition: `stroke ${SCHEMATIC_THEME.box.transitionMs}ms ease-out, stroke-width ${SCHEMATIC_THEME.box.transitionMs}ms ease-out` }}
                      >
                        {isContentionPulse && (
                          <animate attributeName="stroke-opacity" values="0.55;1;0.55" dur="0.9s" repeatCount="indefinite" />
                        )}
                      </path>

                      {/* Electron / Conventional Flow Markers */}
                      {isActiveFlow && Array.from({ length: flowStyle.dotCount }).map((_, dotIdx) => {
                        const phaseOffset = dotIdx / flowStyle.dotCount;
                        const acKeyPoints = flowStyle.isAc
                          ? `${Math.max(0.08, Math.min(0.86, 0.14 + phaseOffset * 0.52)).toFixed(2)};${Math.max(0.14, Math.min(0.92, 0.34 + phaseOffset * 0.52)).toFixed(2)};${Math.max(0.08, Math.min(0.86, 0.14 + phaseOffset * 0.52)).toFixed(2)}`
                          : undefined;
                        const keyPoints = flowStyle.isAc ? acKeyPoints : flowStyle.reverse ? '1;0' : '0;1';
                        const beginAttr = flowStyle.isAc ? '0s' : `${(phaseOffset * flowStyle.durationSec).toFixed(2)}s`;
                        const motionRotate = flowStyle.mode === 'conventional'
                          ? (flowStyle.reverse ? 'auto-reverse' : 'auto')
                          : undefined;

                        return flowStyle.mode === 'electrons' ? (
                          <circle
                            key={`dot-${w.id}-${dotIdx}-${flowMode}-${flowStyle.reverse ? 'r' : 'f'}-${flowStyle.isAc ? 'ac' : 'dc'}`}
                            r={flowStyle.radiusPx}
                            fill={flowStyle.color}
                            opacity={0.92}
                            pointerEvents="none"
                          >
                            <animateMotion
                              path={pathD}
                              dur={`${flowStyle.durationSec}s`}
                              begin={beginAttr}
                              keyPoints={keyPoints}
                              keyTimes={flowStyle.isAc ? '0;0.5;1' : '0;1'}
                              calcMode={flowStyle.isAc ? 'spline' : 'linear'}
                              keySplines={flowStyle.isAc ? '0.42 0 0.58 1;0.42 0 0.58 1' : undefined}
                              repeatCount="indefinite"
                            />
                          </circle>
                        ) : (
                          <path
                            key={`chev-${w.id}-${dotIdx}-${flowMode}-${flowStyle.reverse ? 'r' : 'f'}-${flowStyle.isAc ? 'ac' : 'dc'}`}
                            d="M -3.5 -2.6 L 2.5 0 L -3.5 2.6"
                            fill="none"
                            stroke={flowStyle.color}
                            strokeWidth={1.6}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            opacity={0.9}
                            pointerEvents="none"
                          >
                            <animateMotion
                              path={pathD}
                              dur={`${flowStyle.durationSec}s`}
                              begin={beginAttr}
                              keyPoints={keyPoints}
                              keyTimes={flowStyle.isAc ? '0;0.5;1' : '0;1'}
                              calcMode={flowStyle.isAc ? 'spline' : 'linear'}
                              keySplines={flowStyle.isAc ? '0.42 0 0.58 1;0.42 0 0.58 1' : undefined}
                              rotate={motionRotate}
                              repeatCount="indefinite"
                            />
                          </path>
                        );
                      })}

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
                            fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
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

                      {/* Invisible Interaction Hit Path */}
                      <path
                        id={w.id}
                        d={pathD}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={16}
                        pointerEvents={isRouting ? 'none' : 'stroke'}
                        strokeLinecap={WIRE_VISUAL_STANDARD.lineCap}
                        strokeLinejoin={WIRE_VISUAL_STANDARD.lineJoin}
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
                })}
              </g>

              {/* Inline Drop-on-Wire Split Preview */}
              {inlineSplicePreview && (
                <g id="inline-splice-preview" pointerEvents="none">
                  <line
                    x1={inlineSplicePreview.splitStart.x}
                    y1={inlineSplicePreview.splitStart.y}
                    x2={inlineSplicePreview.splitEnd.x}
                    y2={inlineSplicePreview.splitEnd.y}
                    stroke={SCHEMATIC_THEME.colors.canvasBg}
                    strokeWidth={7}
                    strokeLinecap="round"
                  />
                  <line
                    x1={inlineSplicePreview.splitStart.x}
                    y1={inlineSplicePreview.splitStart.y}
                    x2={inlineSplicePreview.splitEnd.x}
                    y2={inlineSplicePreview.splitEnd.y}
                    stroke={WIRE_VISUAL_STANDARD.activeColor}
                    strokeWidth={1.6}
                    strokeDasharray="4 3"
                    strokeLinecap="round"
                  />
                  <circle
                    cx={inlineSplicePreview.splitStart.x}
                    cy={inlineSplicePreview.splitStart.y}
                    r={4}
                    fill={WIRE_VISUAL_STANDARD.activeColor}
                    stroke={SCHEMATIC_THEME.colors.canvasBg}
                    strokeWidth={1.2}
                  />
                  <circle
                    cx={inlineSplicePreview.splitEnd.x}
                    cy={inlineSplicePreview.splitEnd.y}
                    r={4}
                    fill={WIRE_VISUAL_STANDARD.activeColor}
                    stroke={SCHEMATIC_THEME.colors.canvasBg}
                    strokeWidth={1.2}
                  />
                </g>
              )}

              {/* Smart Pin Alignment Guides (dashed cyan lines during drag) */}
              {alignmentGuides.length > 0 && (
                <g id="alignment-guides-layer" pointerEvents="none">
                  {alignmentGuides.map((g, idx) =>
                    g.orientation === 'H' ? (
                      <line
                        key={`align-h-${idx}`}
                        x1={g.from}
                        y1={g.coord}
                        x2={g.to}
                        y2={g.coord}
                        stroke="#38bdf8"
                        strokeWidth={1}
                        strokeDasharray="4 3"
                        opacity={0.75}
                      />
                    ) : (
                      <line
                        key={`align-v-${idx}`}
                        x1={g.coord}
                        y1={g.from}
                        x2={g.coord}
                        y2={g.to}
                        stroke="#38bdf8"
                        strokeWidth={1}
                        strokeDasharray="4 3"
                        opacity={0.75}
                      />
                    )
                  )}
                </g>
              )}

              {/* Automatic Solder Dots ONLY where 3+ same-net wire segments/directions meet */}
              <g id="junction-dots-layer" pointerEvents="none">
                {routed.junctionDots.map((d, idx) => (
                  <circle
                    key={`${d.x},${d.y},${idx}`}
                    cx={d.x}
                    cy={d.y}
                    r={WIRE_VISUAL_STANDARD.junctionRadius}
                    fill={pickDotColor(d)}
                    stroke={SCHEMATIC_THEME.colors.canvasBg}
                    strokeWidth={1}
                  />
                ))}
              </g>

              {/* Selected Wire Interactive Drag Handles (Segments + Corners) — Design only */}
              {selectedWire && selectedWirePoly.length >= 2 && (
                <g id="wire-handles-layer">
                  {selectedWirePoly.slice(0, -1).map((a, segIdx) => {
                    const b = selectedWirePoly[segIdx + 1];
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
                        onPointerDown={(ev) => startHandleDrag(ev, selectedWire, selectedWirePoly, 'segment', segIdx)}
                      >
                        <circle cx={mx} cy={my} r={16} fill="transparent" pointerEvents="all" />
                        <rect
                          x={mx - (isHorizontal ? 6 : 3)}
                          y={my - (isHorizontal ? 3 : 6)}
                          width={isHorizontal ? 12 : 6}
                          height={isHorizontal ? 6 : 12}
                          rx={2}
                          fill={WIRE_VISUAL_STANDARD.activeColor}
                          stroke={SCHEMATIC_THEME.colors.canvasBg}
                          strokeWidth={1.2}
                          pointerEvents="none"
                        />
                      </g>
                    );
                  })}

                  {selectedWirePoly.slice(1, -1).map((pt, idx) => {
                    const vertexIdx = idx + 1;
                    return (
                      <g
                        key={`corner-handle-${vertexIdx}`}
                        data-wire-handle="corner"
                        data-wire-id={selectedWire.id}
                        data-index={vertexIdx}
                        style={{ cursor: 'move' }}
                        onPointerDown={(ev) => startHandleDrag(ev, selectedWire, selectedWirePoly, 'corner', vertexIdx)}
                      >
                        <circle cx={pt.x} cy={pt.y} r={16} fill="transparent" pointerEvents="all" />
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={4}
                          fill={WIRE_VISUAL_STANDARD.activeColor}
                          stroke={SCHEMATIC_THEME.colors.canvasBg}
                          strokeWidth={1.2}
                          pointerEvents="none"
                        />
                      </g>
                    );
                  })}
                </g>
              )}
            </>
          );
        })()}

        {/* Clean EDA Reference Designator & Value Labels (orientation-aware, non-colliding) */}
        {workspace.showComponentLabels !== false && (
          <g id="component-labels-layer" pointerEvents="none">
            {(() => {
              const components = workspace.componentManager.getAllComponents();
              const labelMap = buildComponentLabelMap(components);
              const avgX =
                components.length > 0
                  ? components.reduce((acc, c) => acc + c.transform.position.x, 0) / components.length
                  : 0;
              const VERBOSE_NAMES = new Set([
                'dc voltage source',
                'ac voltage source',
                'dc current source',
                'ac current source',
                'voltage source',
                'current source',
                'battery',
                'resistor',
                'capacitor',
                'inductor',
                'diode',
                'led',
                'led indicator',
                'zener diode',
                'fuse',
                'ground',
                'port',
                'wire_junction',
                'wire junction',
              ]);
              const resolveEffectiveIcRenderType = (c: Component): string => {
                const rawRt = (c.metadata as any)?.renderType || (c.definition as any)?.metadata?.renderType;
                if (rawRt) return String(rawRt);
                if (isCustomIcComponent(c) || isCatalogIcComponent(c)) return 'ic_box';
                return '';
              };
              const resolveIcRawDisplayTitle = (c: Component, fallbackValue: string): string => {
                const m = (c.metadata || {}) as any;
                const def = (c.definition || {}) as any;
                return (
                  (typeof def.displayName === 'string' && def.displayName.trim()) ||
                  (typeof m.displayName === 'string' && m.displayName.trim()) ||
                  (typeof m.customIcRef?.displayName === 'string' && m.customIcRef.displayName.trim()) ||
                  (typeof m.customIcSnapshot?.displayName === 'string' && m.customIcSnapshot.displayName.trim()) ||
                  fallbackValue
                );
              };
              const icHeaderInputs = components.flatMap((c) => {
                const lbl = labelMap.get(c.id);
                const defLowerC = (c.definitionId || '').toLowerCase();
                if (!lbl || defLowerC === 'wire_junction' || defLowerC === 'ground' || defLowerC === 'gnd' || defLowerC === 'port') {
                  return [];
                }
                const catId = String((c.definition as any)?.categoryId || '');
                const pCount = c.pins?.length || 0;
                const cRenderType = resolveEffectiveIcRenderType(c);
                if (!isIcOrGateTopLabelComponent(c.definitionId, catId, pCount, cRenderType)) return [];
                const activeMode: WorkspaceViewMode = workspace.viewMode || viewMode || 'schematic';
                const cBox = getComponentWorldBox(c, activeMode);
                const cCleanVal =
                  lbl.value && !VERBOSE_NAMES.has(lbl.value.trim().toLowerCase()) ? lbl.value.trim() : '';
                const cShortTitle = getShortIcTitle(resolveIcRawDisplayTitle(c, cCleanVal), c.definitionId);
                const cTopMostPinY =
                  c.pins && c.pins.length > 0
                    ? Math.min(...c.pins.map((p) => resolvePinWorldPosition(c, p, activeMode).y))
                    : cBox.y;
                const cSpec = resolveIcPartSpec(c.definitionId, c.properties);
                const cIsSingleGate = Boolean(normalizeSingleLogicGateKey(c.definitionId));
                return [
                  {
                    id: c.id,
                    centerX: cBox.x + cBox.width / 2,
                    baseY: getIcTopHeaderY(cBox.y, cTopMostPinY),
                    reference: lbl.reference,
                    partNumber: cIsSingleGate ? undefined : cSpec?.partNumber,
                    shortTitle: cShortTitle,
                  },
                ];
              });
              const icHeaderLayoutMap = layoutIcTopHeaders(icHeaderInputs);

              return components.map((comp) => {
                const labels = labelMap.get(comp.id);
                if (!labels) return null;
                const defLower = (comp.definitionId || '').toLowerCase();
                if (defLower === 'wire_junction') return null;

                const isGround = defLower === 'ground' || defLower === 'gnd';
                const activeMode: WorkspaceViewMode = workspace.viewMode || viewMode || 'schematic';
                const box = getComponentWorldBox(comp, activeMode);
                const centerX = box.x + box.width / 2;
                const centerY = box.y + box.height / 2;
                const rot = ((Math.round(comp.transform?.rotation || 0) % 360) + 360) % 360;
                const categoryId = String((comp.definition as any)?.categoryId || '');
                const pinCount = comp.pins?.length || 0;
                const compRenderType = resolveEffectiveIcRenderType(comp);
                const isTopLabelIc = !isGround && defLower !== 'port' && isIcOrGateTopLabelComponent(comp.definitionId, categoryId, pinCount, compRenderType);
                const isVertical =
                  !isGround &&
                  !isTopLabelIc &&
                  (rot === 90 || rot === 270 || (box.height > box.width * 1.15 && pinCount === 2));

                // Never show verbose component names on the canvas
                const cleanValue =
                  labels.value && !VERBOSE_NAMES.has(labels.value.trim().toLowerCase())
                    ? labels.value.trim()
                    : '';

                const shortIcTitle = isTopLabelIc
                  ? getShortIcTitle(resolveIcRawDisplayTitle(comp, cleanValue), comp.definitionId)
                  : '';
                // Anchor top label >= 14px above BOTH outer selection/hover bounding box and any top-edge pin leads
                const topMostPinY =
                  isTopLabelIc && comp.pins && comp.pins.length > 0
                    ? Math.min(...comp.pins.map((p) => resolvePinWorldPosition(comp, p, activeMode).y))
                    : box.y;
                const headerLayout = icHeaderLayoutMap[comp.id];
                const icLabelY = headerLayout ? headerLayout.y : getIcTopHeaderY(box.y, topMostPinY);
                const isStackedHeader = Boolean(headerLayout?.stacked && shortIcTitle);

                const isSource =
                  defLower.includes('voltage') ||
                  defLower.includes('current') ||
                  defLower.includes('battery') ||
                  defLower.includes('source');
                const verticalSide: 'left' | 'right' =
                  isVertical && isSource ? 'left' : centerX <= avgX ? 'left' : 'right';
                const placement = getSmartLabelPlacement(isVertical ? 90 : 0, isGround, verticalSide);
                const labelVerticalOffset = defLower === 'digital_clock' && !isVertical ? 18 : 0;
                const referenceVerticalOffset = defLower === 'digital_clock' && !isVertical ? 0 : labelVerticalOffset;
                const rawHighlightedForLabel: string[] = Array.isArray((workspace as any).highlightedComponentIds)
                  ? (workspace as any).highlightedComponentIds
                  : [];
                const highlightedIdSetForLabel = resolveHighlightedComponentIdSet(workspace, rawHighlightedForLabel);
                const isLabelDimmed =
                  rawHighlightedForLabel.length > 0 &&
                  !highlightedIdSetForLabel.has(comp.id) &&
                  !rawHighlightedForLabel.includes(comp.id);

                return (
                  <g
                    key={`label-${comp.id}`}
                    className="select-none"
                    opacity={isLabelDimmed ? SCHEMATIC_THEME.colors.dimmedOpacity : 1}
                    style={{ transition: `opacity ${SCHEMATIC_THEME.box.transitionMs}ms ease-out` }}
                  >
                    {isGround ? (
                      <text
                        x={centerX + placement.designator.x}
                        y={centerY + placement.designator.y + referenceVerticalOffset}
                        textAnchor={placement.designator.textAnchor}
                        fontSize={SCHEMATIC_THEME.labels.designatorFontSizePx}
                        fontWeight={SCHEMATIC_THEME.labels.designatorFontWeight}
                        fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
                        fill={SCHEMATIC_THEME.labels.designatorColor}
                        style={SCHEMATIC_LABEL_HALO_STYLE}
                      >
                        GND
                      </text>
                    ) : isTopLabelIc ? (() => {
                      const icSpec = resolveIcPartSpec(comp.definitionId, comp.properties);
                      const isSingleGate = Boolean(normalizeSingleLogicGateKey(comp.definitionId));
                      const headerReference = labels.reference;
                      const headerPartNumber = isSingleGate ? undefined : icSpec?.partNumber;
                      const headerShortTitle = shortIcTitle;
                      const compMeta = (comp.metadata || {}) as any;
                      const defMeta = ((comp.definition as any)?.metadata || {}) as any;
                      const icVisibility = normalizeCustomIcVisibility(
                        compMeta.customIcVisibility ??
                          compMeta.customIcRef?.visibility ??
                          compMeta.customIcSnapshot?.visibility ??
                          defMeta.customIcVisibility ??
                          compMeta.visibility ??
                          'private'
                      );
                      const isLockedBadge = icVisibility === 'public_locked';
                      const fullHeaderStr = [headerReference, headerPartNumber, headerShortTitle]
                        .filter(Boolean)
                        .join(' · ');
                      const topStackedStr = [headerReference, headerPartNumber]
                        .filter(Boolean)
                        .join(' · ');
                      const activeHeaderLen = isStackedHeader && headerShortTitle ? topStackedStr.length : fullHeaderStr.length;
                      // 12px bold ui-monospace averages ~7.3–7.5px/char (half-width ~3.8px/char); add 8px clear gap
                      const lockBadgeX = centerX + activeHeaderLen * 3.85 + 8;
                      const lockBadgeY = (isStackedHeader && headerShortTitle ? icLabelY - 13 : icLabelY) - 8;

                      const lockBadgeNode = isLockedBadge ? (
                        <g transform={`translate(${lockBadgeX}, ${lockBadgeY})`}>
                          <title>Protected Black-Box IC</title>
                          <rect
                            x={0}
                            y={0}
                            width={12}
                            height={12}
                            rx={3}
                            fill="rgba(245, 158, 11, 0.14)"
                            stroke="#F59E0B"
                            strokeOpacity={0.55}
                            strokeWidth={0.9}
                          />
                          <path
                            d="M4.2 5.4V4.1a1.8 1.8 0 0 1 3.6 0v1.3"
                            fill="none"
                            stroke="#FBBF24"
                            strokeWidth={1.1}
                            strokeLinecap="round"
                          />
                          <rect
                            x={3.2}
                            y={5.4}
                            width={5.6}
                            height={4.2}
                            rx={1}
                            fill="none"
                            stroke="#FBBF24"
                            strokeWidth={1.1}
                          />
                        </g>
                      ) : null;

                      return isStackedHeader && headerShortTitle ? (
                        <g>
                          <text
                            x={centerX}
                            y={icLabelY - 13}
                            textAnchor="middle"
                            fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
                            style={SCHEMATIC_LABEL_HALO_STYLE}
                          >
                            <tspan
                              fontSize={SCHEMATIC_THEME.ic.headerFontSizePx}
                              fontWeight={SCHEMATIC_THEME.labels.designatorFontWeight}
                              fill={SCHEMATIC_THEME.labels.designatorColor}
                            >
                              {headerReference}
                            </tspan>
                            {headerPartNumber && (
                              <tspan
                                fontSize={SCHEMATIC_THEME.ic.headerFontSizePx}
                                fontWeight="700"
                                fill="#7DD3FC"
                              >
                                {` · ${headerPartNumber}`}
                              </tspan>
                            )}
                          </text>
                          <text
                            x={centerX}
                            y={icLabelY}
                            textAnchor="middle"
                            fontSize={SCHEMATIC_THEME.ic.headerFontSizePx}
                            fontWeight="600"
                            fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
                            fill={SCHEMATIC_THEME.labels.valueColor}
                            style={SCHEMATIC_LABEL_HALO_STYLE}
                          >
                            {headerShortTitle}
                          </text>
                          {lockBadgeNode}
                        </g>
                      ) : (
                        <g>
                          <text
                            x={centerX}
                            y={icLabelY}
                            textAnchor="middle"
                            fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
                            style={SCHEMATIC_LABEL_HALO_STYLE}
                          >
                            <tspan
                              fontSize={SCHEMATIC_THEME.ic.headerFontSizePx}
                              fontWeight={SCHEMATIC_THEME.labels.designatorFontWeight}
                              fill={SCHEMATIC_THEME.labels.designatorColor}
                            >
                              {headerReference}
                            </tspan>
                            {headerPartNumber && (
                              <tspan
                                fontSize={SCHEMATIC_THEME.ic.headerFontSizePx}
                                fontWeight="700"
                                fill="#7DD3FC"
                              >
                                {` · ${headerPartNumber}`}
                              </tspan>
                            )}
                            {headerShortTitle && (
                              <tspan
                                fontSize={SCHEMATIC_THEME.ic.headerFontSizePx}
                                fontWeight="600"
                                fill={SCHEMATIC_THEME.labels.valueColor}
                              >
                                {` · ${headerShortTitle}`}
                              </tspan>
                            )}
                          </text>
                          {lockBadgeNode}
                        </g>
                      );
                    })() : (() => {
                      const physicalKind =
                        activeMode === 'physical'
                          ? classifyPhysicalKind(
                              comp.definitionId || '',
                              categoryId,
                              pinCount,
                              getComponentCatalogMeta(comp).physical
                            )
                          : 'other';
                      const isPhysicalTransistor =
                        physicalKind === 'transistor_bjt' || physicalKind === 'transistor_fet';

                      if (isPhysicalTransistor) {
                        const pinYs =
                          comp.pins && comp.pins.length > 0
                            ? comp.pins.map((p) => resolvePinWorldPosition(comp, p, activeMode).y)
                            : [box.y];
                        const transistorHeaderY = Math.min(box.y, ...pinYs) - 18;
                        return (
                          <text
                            x={centerX}
                            y={transistorHeaderY}
                            textAnchor="middle"
                            fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
                            style={SCHEMATIC_LABEL_HALO_STYLE}
                          >
                            {labels.reference && (
                              <tspan
                                fontSize={SCHEMATIC_THEME.labels.designatorFontSizePx}
                                fontWeight={SCHEMATIC_THEME.labels.designatorFontWeight}
                                fill={SCHEMATIC_THEME.labels.designatorColor}
                              >
                                {labels.reference}
                              </tspan>
                            )}
                            {cleanValue && (
                              <tspan
                                fontSize={SCHEMATIC_THEME.labels.valueFontSizePx}
                                fontWeight="600"
                                fill={SCHEMATIC_THEME.labels.valueColor}
                              >
                                {labels.reference ? ` · ${cleanValue}` : cleanValue}
                              </tspan>
                            )}
                          </text>
                        );
                      }

                      return (
                        <>
                          {labels.reference && (
                            <text
                              x={centerX + placement.designator.x}
                              y={centerY + placement.designator.y}
                              textAnchor={placement.designator.textAnchor}
                              fontSize={SCHEMATIC_THEME.labels.designatorFontSizePx}
                              fontWeight={SCHEMATIC_THEME.labels.designatorFontWeight}
                              fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
                              fill={SCHEMATIC_THEME.labels.designatorColor}
                              style={SCHEMATIC_LABEL_HALO_STYLE}
                            >
                              {labels.reference}
                            </text>
                          )}
                          {cleanValue && (
                            <text
                              x={centerX + placement.value.x}
                              y={centerY + placement.value.y + labelVerticalOffset}
                              textAnchor={placement.value.textAnchor}
                              fontSize={SCHEMATIC_THEME.labels.valueFontSizePx}
                              fontWeight="600"
                              fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
                              fill={SCHEMATIC_THEME.labels.valueColor}
                              style={SCHEMATIC_LABEL_HALO_STYLE}
                            >
                              {cleanValue}
                            </text>
                          )}
                        </>
                      );
                    })()}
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

              const isWiringNow =
                activeTool === 'wire' ||
                activeTool === 'probe' ||
                Boolean((workspace as any).probeMode) ||
                Boolean(dmmPickTarget) ||
                wireStartPin !== null;
              const isParentHovered = workspace.hoveredComponentId === comp.id;
              const isPinFocused = pin.isSelected || pin.isHovered || isPinHighlighted;
              const showHalo = isPinFocused && (isWiringNow || pin.isHovered || pin.isSelected || isPinHighlighted);
              const showOverlay =
                isPinFocused ||
                shouldRenderPinCircle(pin.isConnected, isParentHovered || pin.isHovered, isWiringNow);
              const pinRadius = pin.isHovered
                ? SCHEMATIC_THEME.markers.pinHoverRadiusPx
                : SCHEMATIC_THEME.markers.pinCircleRadiusPx;
              const dmmPickAccent =
                dmmPickTarget === 'red' ? '#F87171' : dmmPickTarget === 'black' ? '#CBD5E1' : null;

              const activeViewMode: WorkspaceViewMode = workspace.viewMode || viewMode || 'schematic';
              const isDipCompInPhysical = activeViewMode === 'physical' && usesPhysicalDipLayout(comp);
              const metaPinRole = resolveComponentPinRole(comp, pin.name || pin.id);
              // NC pins have no terminal ring and are non-interactive in Physical mode.
              if (activeViewMode === 'physical' && metaPinRole === 'nc') {
                return null;
              }
              const pinUpperName = pin.name.trim().toUpperCase();
              const dipPowerStroke =
                metaPinRole === 'power'
                  ? '#F87171'
                  : metaPinRole === 'ground'
                    ? '#94A3B8'
                    : isDipCompInPhysical
                      ? ['VCC', 'VDD', 'V+', '+V', 'AVCC', 'DVCC'].includes(pinUpperName)
                        ? '#F87171'
                        : ['GND', 'VSS', 'V-', 'VEE', '0V', 'AGND', 'DGND'].includes(pinUpperName)
                          ? '#94A3B8'
                          : null
                      : null;

              return (
                <g
                  key={pin.id}
                  className="interactive-pin-marker group"
                  data-pin-id={pin.id}
                  data-pin-title={`${comp.name}.${pin.name}`}
                  style={{ cursor: 'crosshair' }}
                >
                  {/* Magnetic 8px snap ring on pin hover in Select/Wire mode */}
                  {showHalo && (
                    <circle
                      cx={x}
                      cy={y}
                      r={PIN_SNAP_RING_RADIUS_PX}
                      fill={dmmPickAccent || SCHEMATIC_THEME.colors.accent}
                      fillOpacity={dmmPickAccent ? 0.2 : 0.12}
                      stroke={dmmPickAccent || SCHEMATIC_THEME.colors.accent}
                      strokeWidth={1.25}
                      strokeOpacity={0.9}
                    />
                  )}

                  {/* Clean EDA Pin Circle: hidden when connected unless hovered/wiring/parent hovered */}
                  {showOverlay && (
                    <circle
                      cx={x}
                      cy={y}
                      r={pinRadius}
                      fill={pin.isSelected || isPinHighlighted ? SCHEMATIC_THEME.colors.accent : SCHEMATIC_THEME.colors.canvasBg}
                      stroke={
                        pin.isHovered && dmmPickAccent
                          ? dmmPickAccent
                          : isPinFocused
                            ? SCHEMATIC_THEME.colors.accent
                            : dipPowerStroke || '#94a3b8'
                      }
                      strokeWidth={SCHEMATIC_THEME.stroke.pinCircleWidthPx}
                      opacity={isParentHovered && pin.isConnected && !isPinFocused ? 0.65 : 0.95}
                      style={{ transition: `opacity ${SCHEMATIC_THEME.box.transitionMs}ms ease-out` }}
                    />
                  )}

                  {/* Pin target zone (wire_junction pins remain clickable during DMM probe placement) */}
                  <circle
                    className="pin-trigger"
                    cx={x}
                    cy={y}
                    r={
                      activeTool === 'wire' ||
                      activeTool === 'probe' ||
                      Boolean((workspace as any).probeMode) ||
                      Boolean(dmmPickTarget) ||
                      wireStartPin !== null
                        ? 20
                        : 12
                    }
                    fill="transparent"
                    pointerEvents={
                      !dmmPickTarget &&
                      (activeTool === 'junction' ||
                        (comp.definitionId === 'wire_junction' && !activeTool && !wireStartPin))
                        ? 'none'
                        : 'all'
                    }
                    onClick={(e) => {
                      if (tryCaptureDmmProbeClick(workspace, comp.id, pin.name)) {
                        e.stopPropagation();
                        onUpdate();
                        return;
                      }
                      if (assignCroProbeNode(`${comp.id}.${pin.name}`, workspace)) {
                        e.stopPropagation();
                        void runLabSimulationRequest(workspace);
                        onUpdate();
                      }
                    }}
                    onPointerEnter={() => {
                      workspace.hoverPin(pin, true);
                      setHoveredProbePinKey(`${comp.id}.${pin.name}`);
                      onUpdate();
                    }}
                    onPointerLeave={() => {
                      workspace.hoverPin(pin, false);
                      setHoveredProbePinKey((prev) => (prev === `${comp.id}.${pin.name}` ? null : prev));
                      onUpdate();
                    }}
                  />
                </g>
              );
            });
          })}
        </g>

        <LabSvgOverlays
          workspace={workspace}
          getPinPos={(cid, pName) => getPinAbsolutePosition(workspace, cid, pName)}
          onSelectComponent={onSelectComponent}
          onUpdate={onUpdate}
        />

        {/* Overlays Layer (Restrained EDA Hover, Selection, and Derivation Focus) */}
        <g id="overlays-layer" pointerEvents="none">
          {workspace.componentManager.getAllComponents().map(comp => {
            const isSelected = comp.isSelected;
            const isHovered = workspace.hoveredComponentId === comp.id;
            const isDragging = workspace.draggingComponentIds?.includes(comp.id);
            const rawHighlightedIds: string[] = Array.isArray((workspace as any).highlightedComponentIds)
              ? (workspace as any).highlightedComponentIds
              : [];
            const highlightedIdSet = resolveHighlightedComponentIdSet(workspace, rawHighlightedIds);
            const isStepHighlighted = highlightedIdSet.has(comp.id) || rawHighlightedIds.includes(comp.id);

            if (!isSelected && !isHovered && !isStepHighlighted) return null;

            const activeMode: WorkspaceViewMode = workspace.viewMode || viewMode || 'schematic';
            const artwork = getVisibleArtworkBounds(comp, activeMode);
            const selAttrs = SymbolSelectionStyle.getSelectionRect(artwork);
            const hoverAttrs = SymbolSelectionStyle.getHoverRect(artwork);

            const dimensions = getComponentSvgDimensions(comp, activeMode);
            const cx = dimensions.centerX;
            const cy = dimensions.centerY;
            const minX = dimensions.minX;
            const minY = dimensions.minY;

            const lcx = cx - minX;
            const lcy = cy - minY;

            const tx = comp.transform.position.x + minX;
            const ty = comp.transform.position.y + minY;
            const rotation = comp.transform.rotation;
            const clampedScale = resolveComponentRenderScale(
              comp.definitionId,
              String((comp.definition as any)?.categoryId || ''),
              comp.pins?.length || 0,
              comp.transform.scale,
              (comp.metadata as any)?.renderType || (comp.definition as any)?.metadata?.renderType
            );
            const scaleX = clampedScale.x;
            const scaleY = clampedScale.y;

            const transformStr = `translate(${tx}, ${ty}) translate(${lcx}, ${lcy}) rotate(${rotation}) scale(${scaleX}, ${scaleY}) translate(${-lcx}, ${-lcy})`;

            const sx = selAttrs.x - minX;
            const sy = selAttrs.y - minY;

            return (
              <g
                key={comp.id}
                transform={transformStr}
                style={{ transition: isDragging ? 'none' : `opacity ${SCHEMATIC_THEME.box.transitionMs}ms ease-out` }}
              >
                {isStepHighlighted && (
                  <g>
                    {/* Subtle 4px blurred #38BDF8 halo at 25% opacity */}
                    <rect
                      x={sx}
                      y={sy}
                      width={selAttrs.width}
                      height={selAttrs.height}
                      fill="none"
                      stroke={SCHEMATIC_THEME.colors.accent}
                      strokeWidth={3}
                      strokeOpacity={0.25}
                      rx={SCHEMATIC_THEME.box.selectedRadiusPx}
                      filter="url(#derivation-focus-blur)"
                    />
                    <rect
                      x={sx}
                      y={sy}
                      width={selAttrs.width}
                      height={selAttrs.height}
                      fill={SCHEMATIC_THEME.colors.activeHighlightFill}
                      stroke={SCHEMATIC_THEME.colors.accent}
                      strokeWidth={SCHEMATIC_THEME.box.selectedStrokeWidthPx}
                      rx={SCHEMATIC_THEME.box.selectedRadiusPx}
                    />
                  </g>
                )}
                {isSelected && (() => {
                  const margin = SCHEMATIC_THEME.box.selectedMarginPx;
                  const arm = SCHEMATIC_THEME.box.selectedTickLengthPx;
                  const x1 = artwork.x - minX - margin;
                  const y1 = artwork.y - minY - margin;
                  const x2 = artwork.x + artwork.width - minX + margin;
                  const y2 = artwork.y + artwork.height - minY + margin;
                  const bracketPath = [
                    `M ${x1} ${y1 + arm} L ${x1} ${y1} L ${x1 + arm} ${y1}`,
                    `M ${x2 - arm} ${y1} L ${x2} ${y1} L ${x2} ${y1 + arm}`,
                    `M ${x1} ${y2 - arm} L ${x1} ${y2} L ${x1 + arm} ${y2}`,
                    `M ${x2 - arm} ${y2} L ${x2} ${y2} L ${x2} ${y2 - arm}`,
                  ].join(' ');
                  return (
                    <path
                      d={bracketPath}
                      fill="none"
                      stroke={SCHEMATIC_THEME.box.selectedTickColor}
                      strokeWidth={SCHEMATIC_THEME.box.selectedTickStrokeWidthPx}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity={SCHEMATIC_THEME.box.selectedTickOpacity}
                      style={{
                        transition: isDragging
                          ? 'none'
                          : `opacity ${SCHEMATIC_THEME.box.transitionMs}ms ease-out`,
                      }}
                    />
                  );
                })()}
                {!isSelected && !isStepHighlighted && isHovered && (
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
                    style={{ transition: `all ${SCHEMATIC_THEME.box.transitionMs}ms ease-out` }}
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
            const sim = (workspace as any).simulationSummary?.componentMetrics?.[comp.id] || p._sim;
            const isBroken = !!(p.broken || p.blown || sim?.broken || sim?.blown);
            const isSpark = !!(p.spark || sim?.spark);
            const isShort = !!(p.shortCircuit || sim?.shortCircuit);
            const isOverheated = !!(p.overheated || sim?.overheated);
            const faultCode = p.faultCode || sim?.faultCode;
            if (!isBroken && !isSpark && !isShort && !isOverheated && !faultCode) return null;

            const box = getComponentWorldBox(comp, workspace.viewMode || viewMode || 'schematic');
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
                  <g transform={`translate(${cx}, ${box.y + box.height + 42})`}>
                    <text
                      x={0}
                      y={0}
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="700"
                      fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
                      fill={isCritical ? '#fca5a5' : '#fcd34d'}
                      style={SCHEMATIC_LABEL_HALO_STYLE}
                    >
                      {String(faultCode)}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </g>

        {/* Live ON/OFF, Non-Colliding Readouts & Thermal Power Warning Badges */}
        {(isSimulationWorkspace || Boolean((workspace as any).showRealWorldOverlay)) && (
          <g id="sim-state-badges-layer">
            {(() => {
              const allComps = workspace.componentManager.getAllComponents();
              const avgX =
                allComps.length > 0
                  ? allComps.reduce((acc, c) => acc + c.transform.position.x, 0) / allComps.length
                  : 0;
              return allComps.map(comp => {
                const defLower = (comp.definitionId || '').toLowerCase();
                // Never cover GND or wire_junction symbols with telemetry badges
                if (defLower === 'ground' || defLower === 'gnd' || defLower === 'wire_junction') {
                  return null;
                }
                const isSw = isSwitchDefinitionId(comp.definitionId);
                const isLogicToggle = defLower === 'logic_toggle';
                const isSpdt = defLower === 'spdt_switch';
                const isInteractiveCtrl = isSw || isLogicToggle || isSpdt;
                const isLed = defLower === 'led' || defLower === 'led_analog';
                const isResistor = defLower.includes('resistor');
                const sim = (workspace as any).simulationSummary?.componentMetrics?.[comp.id] || comp.properties?._sim;
                const isSelected = comp.isSelected;
                const showAllOverlay = Boolean((workspace as any).showRealWorldOverlay);

                const powerW = typeof sim?.powerMw === 'number' ? Math.abs(sim.powerMw) / 1000 : 0;
                const isThermalHot = Boolean(sim?.overheated) || (isResistor && powerW > SCHEMATIC_THEME.thermal.resistorLimitW);

                if (!isInteractiveCtrl && !(isLed && isSimulating) && !(isSelected && sim) && !(showAllOverlay && sim) && !isThermalHot) {
                  return null;
                }

                const box = getComponentWorldBox(comp, workspace.viewMode || viewMode || 'schematic');
                const cx = box.x + box.width / 2;
                const cy = box.y + box.height / 2;
                const rot = ((Math.round(comp.transform?.rotation || 0) % 360) + 360) % 360;
                const isVertical = rot === 90 || rot === 270 || (box.height > box.width * 1.15 && comp.pins?.length === 2);
                const isOn = isLogicToggle
                  ? Number(comp.properties?.logicState ?? 0) === 1
                  : isSpdt
                    ? String(comp.properties?.activeThrow || 'A').toUpperCase() === 'B'
                    : isSw
                      ? isSwitchClosed(comp)
                      : typeof sim?.on === 'boolean'
                        ? sim.on
                        : !!comp.properties?.on;
                const badgeLabel = isLogicToggle
                  ? (isOn ? '1 · HIGH' : '0 · LOW')
                  : isSpdt
                    ? (isOn ? 'POS B' : 'POS A')
                    : (isOn ? 'ON' : 'OFF');
                const voltage = typeof sim?.voltageAcrossV === 'number' ? sim.voltageAcrossV : null;
                const currentMa = typeof sim?.currentMa === 'number' ? Math.abs(sim.currentMa) : null;

                const isSourceComp =
                  defLower.includes('voltage') ||
                  defLower.includes('current') ||
                  defLower.includes('battery') ||
                  defLower.includes('source');
                // Place live readout AWAY from Designator & Value labels so nothing ever overlaps
                const readoutPos = isVertical
                  ? {
                      x: (isSourceComp || cx <= avgX) ? cx + 32 : cx - 32,
                      y: cy,
                      anchor: ((isSourceComp || cx <= avgX) ? 'start' : 'end') as 'start' | 'end' | 'middle',
                    }
                  : {
                      x: cx,
                      y: cy + 47,
                      anchor: 'middle' as const,
                    };

                const formattedCurrent =
                  currentMa !== null
                    ? currentMa >= 1
                      ? `${currentMa.toFixed(1)}mA`
                      : `${(currentMa * 1000).toFixed(0)}µA`
                    : '0A';

                const rawHighlightedForBadge: string[] = Array.isArray((workspace as any).highlightedComponentIds)
                  ? (workspace as any).highlightedComponentIds
                  : [];
                const highlightedIdSetForBadge = resolveHighlightedComponentIdSet(workspace, rawHighlightedForBadge);
                const hasDerivationFocus = rawHighlightedForBadge.length > 0;
                const isFocusedInStep =
                  hasDerivationFocus &&
                  (highlightedIdSetForBadge.has(comp.id) || rawHighlightedForBadge.includes(comp.id));
                const nodeVoltagesMap = (workspace as any).simulationSummary?.nodeVoltages as Record<string, any> | undefined;
                const netManagerForBadges = NetManager.getInstance();
                const compNodeVoltages = (() => {
                  if (!nodeVoltagesMap || (!isFocusedInStep && !showAllOverlay)) return [];
                  const seen = new Set<string>();
                  const entries: string[] = [];
                  for (const p of comp.pins || []) {
                    const net = netManagerForBadges.getPinNet(`${comp.id}_${p.name.toUpperCase()}`);
                    const candidates = [net?.id, net?.name, `${comp.name}.${p.name}`, p.name].filter(Boolean) as string[];
                    for (const key of candidates) {
                      const rawV = nodeVoltagesMap[key];
                      if (rawV !== undefined && !seen.has(key)) {
                        seen.add(key);
                        const numV = typeof rawV === 'number' ? rawV : rawV?.mag;
                        if (typeof numV === 'number' && Number.isFinite(numV)) {
                          entries.push(`${key}:${numV.toFixed(1)}V`);
                        }
                      }
                    }
                  }
                  return entries.slice(0, 2);
                })();
                const formattedPower =
                  typeof sim?.powerMw === 'number'
                    ? Math.abs(sim.powerMw) >= 1000
                      ? `${(Math.abs(sim.powerMw) / 1000).toFixed(2)}W`
                      : `${Math.abs(sim.powerMw).toFixed(1)}mW`
                    : null;

                return (
                  <g
                    key={`state-${comp.id}`}
                    className="select-none"
                    opacity={hasDerivationFocus && !isFocusedInStep ? SCHEMATIC_THEME.colors.dimmedOpacity : 1}
                    style={{ transition: `opacity ${SCHEMATIC_THEME.box.transitionMs}ms ease-out` }}
                  >
                    {/* Subtle amber hairline frame + vector flame icon when resistor power > 0.25W */}
                    {isThermalHot && (
                      <g>
                        <title>{SCHEMATIC_THEME.thermal.tooltipText}</title>
                        <rect
                          x={box.x - 3}
                          y={box.y - 3}
                          width={box.width + 6}
                          height={box.height + 6}
                          rx={5}
                          fill={SCHEMATIC_THEME.colors.thermalHotFill}
                          stroke={SCHEMATIC_THEME.colors.thermalHot}
                          strokeWidth={1.25}
                          pointerEvents="none"
                        >
                          <animate attributeName="stroke-opacity" values="0.5;0.95;0.5" dur="1.4s" repeatCount="indefinite" />
                        </rect>
                        <g transform={`translate(${box.x + box.width + 8}, ${box.y - 6})`} style={{ cursor: 'help' }}>
                          <title>{SCHEMATIC_THEME.thermal.tooltipText}</title>
                          <circle r={7} fill="#1a1405" stroke={SCHEMATIC_THEME.colors.thermalHot} strokeWidth={1.1} />
                          <path
                            d="M 0 -4 C 1.2 -2.2 2.8 -1 2.8 1.2 A 2.8 2.8 0 0 1 -2.8 1.2 C -2.8 -0.4 -1.8 -1.3 -1.2 -2.2 C -0.9 -1.2 -0.5 -1.1 -0.2 -1.6 C 0.1 -2.3 -0.2 -3.3 0 -4 Z"
                            fill={SCHEMATIC_THEME.colors.thermalHot}
                            pointerEvents="none"
                          />
                        </g>
                      </g>
                    )}

                    {(isInteractiveCtrl || isLed) && (
                      <g
                        transform={`translate(${cx}, ${box.y - 38})`}
                        pointerEvents={isInteractiveCtrl && (isSimulationWorkspace || isSimulating) ? 'all' : 'none'}
                        style={isInteractiveCtrl && (isSimulationWorkspace || isSimulating) ? { cursor: 'pointer' } : undefined}
                        onPointerDown={
                          isInteractiveCtrl && (isSimulationWorkspace || isSimulating)
                            ? (ev) => {
                                ev.stopPropagation();
                                toggleCanvasInteractiveDevice(comp);
                                workspace.selection.clear();
                                workspace.selectedWireId = null;
                                workspace.selection.select(comp.id);
                                onSelectComponent(comp);
                                onUpdate();
                              }
                            : undefined
                        }
                      >
                        {isInteractiveCtrl && (isSimulationWorkspace || isSimulating) && (
                          <rect x={-24} y={-11} width={48} height={16} rx={4} fill="transparent" />
                        )}
                        <text
                          x={0}
                          y={0}
                          textAnchor="middle"
                          fontSize="8.5"
                          fontWeight="700"
                          fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
                          fill={isOn ? (isSpdt ? '#fbbf24' : '#86efac') : '#94a3b8'}
                          style={SCHEMATIC_LABEL_HALO_STYLE}
                        >
                          {badgeLabel}
                        </text>
                      </g>
                    )}

                    {showAllOverlay && sim && voltage !== null && (
                      <text
                        x={readoutPos.x}
                        y={readoutPos.y}
                        textAnchor={readoutPos.anchor}
                        fontSize="9.5"
                        fontWeight="600"
                        fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
                        fill={isFocusedInStep ? '#38BDF8' : isThermalHot ? '#fdba74' : '#94a3b8'}
                        style={SCHEMATIC_LABEL_HALO_STYLE}
                        pointerEvents="none"
                      >
                        {isThermalHot
                          ? `${powerW.toFixed(2)}W HOT`
                          : isFocusedInStep && formattedPower
                            ? `${Math.abs(voltage).toFixed(2)}V · ${formattedCurrent} · ${formattedPower}`
                            : `${Math.abs(voltage).toFixed(2)}V · ${formattedCurrent}`}
                      </text>
                    )}

                    {isFocusedInStep && compNodeVoltages.length > 0 && (
                      <text
                        x={readoutPos.x}
                        y={readoutPos.y + 12}
                        textAnchor={readoutPos.anchor}
                        fontSize="8.5"
                        fontWeight="600"
                        fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
                        fill="#7DD3FC"
                        style={SCHEMATIC_LABEL_HALO_STYLE}
                        pointerEvents="none"
                      >
                        {compNodeVoltages.join(' · ')}
                      </text>
                    )}

                    {!showAllOverlay && isSelected && voltage !== null && (
                      <text
                        x={readoutPos.x}
                        y={readoutPos.y}
                        textAnchor={readoutPos.anchor}
                        fontSize="9.5"
                        fontWeight="600"
                        fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
                        fill="#7dd3fc"
                        style={SCHEMATIC_LABEL_HALO_STYLE}
                        pointerEvents="none"
                      >
                        {currentMa !== null
                          ? `${Math.abs(voltage).toFixed(2)}V · ${formattedCurrent}`
                          : `${Math.abs(voltage).toFixed(2)}V`}
                      </text>
                    )}
                  </g>
                );
              });
            })()}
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
                strokeWidth={1.15}
                strokeOpacity={0.5}
              />
              <circle
                cx={x}
                cy={y}
                r={InteractionTheme.snap.innerRadius}
                fill={InteractionTheme.snap.stroke}
                fillOpacity={0.22}
                stroke={InteractionTheme.snap.stroke}
                strokeWidth={InteractionTheme.snap.strokeWidth}
              />
            </g>
          );
        })()}

        {/* Selected Pins Layer (static precision CAD target ring) */}
        <g id="selected-pins-layer" pointerEvents="none">
          {workspace.selectedPins.map(pin => {
            const pos = getPinAbsolutePosition(workspace, pin.parentComponentId, pin.name);
            const x = pos.x;
            const y = pos.y;
            return (
              <g key={pin.id}>
                <circle
                  cx={x}
                  cy={y}
                  r={InteractionTheme.selectedPin.radius + 4}
                  fill={SCHEMATIC_THEME.colors.accent}
                  opacity={0.2}
                />
                <circle
                  cx={x}
                  cy={y}
                  r={InteractionTheme.selectedPin.radius}
                  fill="none"
                  stroke={InteractionTheme.selectedPin.stroke}
                  strokeWidth={InteractionTheme.selectedPin.strokeWidth}
                />
              </g>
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
              strokeDasharray={InteractionTheme.selectionBox.strokeDasharray || undefined}
              rx={InteractionTheme.selectionBox.rx}
              pointerEvents="none"
            />
          );
        })()}

        {/* Live T-Junction Snap Preview when hovering a wire in Wire/Junction mode */}
        {junctionHoverPreview && (
          <g id="junction-hover-preview" pointerEvents="none">
            <circle
              cx={junctionHoverPreview.point.x}
              cy={junctionHoverPreview.point.y}
              r={9}
              fill="rgba(56, 189, 248, 0.14)"
              stroke="#38BDF8"
              strokeWidth={1.5}
              strokeDasharray="3 2"
            />
            <circle
              cx={junctionHoverPreview.point.x}
              cy={junctionHoverPreview.point.y}
              r={4}
              fill="#34D399"
              stroke="#060A14"
              strokeWidth={1.2}
            />
            <g transform={`translate(${junctionHoverPreview.point.x}, ${junctionHoverPreview.point.y - 18})`}>
              <rect
                x={-31}
                y={-9}
                width={62}
                height={15}
                rx={4}
                fill="rgba(6, 10, 20, 0.92)"
                stroke="#38BDF8"
                strokeWidth={0.9}
              />
              <text
                x={0}
                y={-1}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={9}
                fontWeight={600}
                fontFamily="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
                fill="#7DD3FC"
              >
                T-Junction
              </text>
            </g>
          </g>
        )}

        {/* Wire Preview Layer (from start pin or pending wire branch) */}
        {(wireStartPin || pendingBranchPoint) && pointerPos && (
          <g id="wire-preview-layer" pointerEvents="none">
            {(() => {
              const posA = wireStartPin
                ? getPinAbsolutePosition(workspace, wireStartPin.parentComponentId, wireStartPin.name)
                : pendingBranchPoint!;
              const posB = workspace.hoveredPin
                ? getPinAbsolutePosition(workspace, workspace.hoveredPin.parentComponentId, workspace.hoveredPin.name)
                : junctionHoverPreview
                  ? junctionHoverPreview.point
                  : pointerPos;
                
              const x1 = posA.x;
              const y1 = posA.y;
              const x2 = posB.x;
              const y2 = posB.y;

              const previewObstacles = workspace.componentManager
                .getAllComponents()
                .map((c) => getComponentWorldBox(c, workspace.viewMode || viewMode || 'schematic'));

              const pathD = generateOrthogonalPath(
                { x: x1, y: y1 },
                { x: x2, y: y2 },
                wireDraftCorners,
                previewObstacles
              );
              
              return (
                <>
                  {pendingBranchPoint && (
                    <circle cx={posA.x} cy={posA.y} r={4.5} fill={WIRE_VISUAL_STANDARD.highColor} stroke="#06281e" strokeWidth={1.2} />
                  )}
                  <path
                    d={pathD}
                    fill="none"
                    stroke={WIRE_VISUAL_STANDARD.activeColor}
                    strokeWidth={InteractionTheme.wirePreview.strokeWidth}
                    strokeDasharray={InteractionTheme.wirePreview.strokeDasharray}
                    strokeLinecap={WIRE_VISUAL_STANDARD.lineCap}
                    strokeLinejoin={WIRE_VISUAL_STANDARD.lineJoin}
                  />
                  {wireDraftCorners.map((pt, idx) => (
                    <circle
                      key={`draft-corner-${idx}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={3.2}
                      fill={WIRE_VISUAL_STANDARD.activeColor}
                      stroke={SCHEMATIC_THEME.colors.canvasBg}
                      strokeWidth={1}
                    />
                  ))}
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
              className="absolute z-30 pointer-events-none bg-[#090f1d]/95 border border-slate-700/80 text-slate-200 font-mono text-[10.5px] font-medium px-2 py-0.5 rounded shadow-md whitespace-nowrap tabular-nums"
              style={{
                left: `${screenX + 14}px`,
                top: `${screenY - 12}px`,
                transform: 'translateY(-50%)',
              }}
            >
              {label}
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
                aria-label={isRightOpen ? 'Collapse right panel' : 'Open right panel'}
                aria-expanded={isRightOpen}
                title={isRightOpen ? 'Collapse right panel' : 'Open right panel'}
                className="absolute right-0 top-1/2 -translate-y-1/2 z-20 w-7 sm:w-6 min-h-[48px] rounded-l-xl bg-[#0a101d]/95 hover:bg-[#131d34] border border-r-0 border-[#24324c] text-slate-300 hover:text-white flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.55)] cursor-pointer transition-colors touch-manipulation"
              >
                {isRightOpen ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
              </button>
            )}
            <CanvasToolDock
              toolMode={isWireActive ? 'wire' : 'select'}
              panActive={panModeActive}
              autoPan={isSimulationWorkspace}
              onPanMode={() => {
                if (wireStartPin) {
                  setWireStartPin(null);
                  wireStartOriginRef.current = null;
                }
                setPanModeActive(prev => !prev);
              }}
              onSelectMode={() => setToolMode('select')}
              onWireMode={() => setToolMode('wire')}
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

      {packageNotice && (
        <div className="pointer-events-none absolute top-14 left-3 z-20 px-3 py-1.5 rounded-md bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 text-[11px] font-medium">
          {packageNotice}
        </div>
      )}

      {packageModalOpen && (() => {
        const allComps = workspace.componentManager.getAllComponents();
        const initialPorts = extractPortsFromComponents(allComps);
        let internalComponents: SerializedComponentData[] = [];
        let internalWires: SerializedWireData[] = [];
        try {
          const parsed = JSON.parse(ProjectSerializer.serialize(workspace));
          internalComponents = Array.isArray(parsed?.components) ? parsed.components : [];
          internalWires = Array.isArray(parsed?.wires) ? parsed.wires : [];
        } catch {
          internalComponents = [];
          internalWires = [];
        }
        return (
          <PackageAsIcModal
            initialPorts={initialPorts}
            initialVisibility={packageInitialVisibility}
            internalComponents={internalComponents}
            internalWires={internalWires}
            registry={registry}
            onPlacePorts={() => setToolMode('port')}
            onClose={() => setPackageModalOpen(false)}
            onCreated={(ic, savedTo) => {
              setPackageModalOpen(false);
              setPackageNotice(
                savedTo === 'backend'
                  ? `Packaged "${ic.displayName}" and saved to your library.`
                  : `Packaged "${ic.displayName}" locally (available in My ICs).`
              );
              onUpdate();
            }}
          />
        );
      })()}

      {internalTarget && (() => {
        const comp = workspace.componentManager.getComponent(internalTarget.componentId);
        if (!comp) return null;
        const refMap = buildComponentLabelMap(workspace.componentManager.getAllComponents());
        const compRef = refMap.get(comp.id)?.reference;
        return (
          <InternalStructureModal
            component={comp}
            componentReference={compRef}
            registry={registry}
            simulationSummary={(workspace as any).simulationSummary}
            initialDock={internalTarget.dock}
            onClose={() => setInternalTarget(null)}
            onOpenSpecs={() => {
              const id = comp.id;
              setInternalTarget(null);
              openQuickSpec('component', id);
            }}
          />
        );
      })()}

      {xRayRootFrame && (
        <CustomIcXRayModal
          rootFrame={xRayRootFrame}
          registry={registry}
          simulationSummary={(workspace as any).simulationSummary}
          onClose={() => setXRayRootFrame(null)}
        />
      )}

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
      <LabProbeHud workspace={workspace} hoveredPinKey={hoveredProbePinKey} />
      {contextMenu && (() => {
        const items: ContextMenuItem[] = [];
        if (contextMenu.compId) {
          const comp = workspace.componentManager.getComponent(contextMenu.compId);
          if (comp) {
            const healPlan = workspace.wireManager
              ? canHealInlineComponent(comp, workspace.wireManager.getWires())
              : null;
            items.push({
              id: 'rotate-cw',
              label: 'Rotate 90°',
              icon: 'RotateCw',
              shortcut: 'R',
              onClick: () => {
                const prevTransform = JSON.parse(JSON.stringify(comp.transform));
                void workspace.commandManager.execute(
                  new UpdateComponentPropertiesCommand(
                    workspace,
                    [{
                      componentId: comp.id,
                      previousTransform: prevTransform,
                      newTransform: {
                        ...prevTransform,
                        rotation: ((prevTransform.rotation || 0) + 90) % 360,
                      },
                    }],
                    onUpdate
                  )
                );
              },
            });
            items.push({
              id: 'specs',
              label: 'Inspect Properties',
              icon: 'SlidersHorizontal',
              onClick: () => openQuickSpec('component', comp.id),
            });
            if (healPlan) {
              items.push({ id: 'sep-heal', label: '', separator: true });
              items.push({
                id: 'remove-and-bridge',
                label: 'Remove & Bridge',
                icon: 'Unlink',
                shortcut: 'Shift+Del',
                onClick: () => {
                  const cmd = new RemoveAndBridgeCommand(workspace, healPlan, onSelectComponent, onUpdate);
                  void workspace.commandManager.execute(cmd);
                },
              });
            }
            items.push({ id: 'sep-del', label: '', separator: true });
            items.push({
              id: 'delete-comp',
              label: 'Delete',
              icon: 'Trash2',
              shortcut: 'Del',
              onClick: () => {
                const cmd = new DeleteComponentCommand(workspace, [comp], onSelectComponent, onUpdate);
                void workspace.commandManager.execute(cmd);
              },
            });
          }
        } else if (contextMenu.wireId && workspace.wireManager) {
          const wire = workspace.wireManager.getWire(contextMenu.wireId);
          if (wire) {
            items.push({
              id: 'wire-specs',
              label: 'Wire Properties',
              icon: 'SlidersHorizontal',
              onClick: () => openQuickSpec('wire', wire.id),
            });
            items.push({
              id: 'reset-bends',
              label: 'Auto-Route Wire',
              icon: 'Route',
              onClick: () => {
                const cmd = new UpdateWireCommand(
                  workspace,
                  wire.id,
                  { bendPoints: (wire.bendPoints || []).map(p => ({ ...p })) },
                  { bendPoints: [] },
                  onUpdate
                );
                void workspace.commandManager.execute(cmd);
              },
            });
            items.push({ id: 'sep-wdel', label: '', separator: true });
            items.push({
              id: 'delete-wire',
              label: 'Delete Wire',
              icon: 'Trash2',
              shortcut: 'Del',
              onClick: () => {
                const cmd = new DeleteWireCommand(workspace, wire, onUpdate);
                void workspace.commandManager.execute(cmd);
                workspace.selectedWireId = null;
              },
            });
          }
        }
        if (items.length === 0) return null;
        return (
          <ContextMenu
            x={contextMenu.x}
            y={contextMenu.y}
            items={items}
            onClose={() => setContextMenu(null)}
          />
        );
      })()}
      </div>
    </div>
  );
};

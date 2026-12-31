import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { useSimulationStore } from '../../../core/state/useSimulationStore';
import { useWindowMouseDrag } from '../../hooks/useWindowMouseDrag';
import {
  BOARD_PIN_MAPS,
  getBoardDimensions,
  renderDigitalTwinBoard,
  resolveBoardFamily,
} from '../../components/BoardSVGs';
import {
  BASYS3_PMOD_HEADERS,
  EXTERNAL_WIRE_COLORS,
  getExternalPinSpec,
} from '../../components/boardPinCatalog';
import { DEFAULT_DEVICES } from '../EmbeddedPlatform/constants';
import {
  Power,
  Lightbulb,
  X,
  Plus,
  CircleDot,
  ToggleRight,
  Gauge,
  Volume2,
  Crosshair,
  Zap,
  SlidersHorizontal,
  Cpu,
  Search,
  BatteryCharging,
  Fan,
  Compass,
  Thermometer,
  Waves,
  AlertTriangle,
  Network,
  Terminal,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Cable,
  Trash2,
  Hand,
  Move,
} from 'lucide-react';
import { CanvasToolDock } from '../../workspaces/shared/CanvasToolDock';
import {
  CAD_DEFAULT_ZOOM,
  computeFitCamera,
  screenToWorld,
  zoomAtPoint,
  zoomByPinch,
  zoomByWheelDelta,
  type CadCameraState,
  type WorldBounds,
} from '../../../editor/workspace/cadCameraMath';
import {
  computeMovedCornerBendPoints,
  computeMovedSegmentBendPoints,
  projectPointToPolyline,
  splitWireBendPointsAtPoint,
  type Point2D,
} from '../../../editor/workspace/schematicAnnotations';
import { EngineeringKernel } from '../../../core/kernel/EngineeringKernel';
import { FPGAToolchainAdapter } from '../../../core/tal/FPGAToolchainAdapter';
import { RTLParser } from '../../../core/tal/rtlParser';
import {
  TWIN_LED_HEX,
  TWIN_MODULE_CATEGORIES,
  TWIN_MODULE_TEMPLATES,
  computeDigitalTwinAutoLayout,
  computeExternalPinDrive,
  computeNextModulePlacement,
  computeOrthogonalWirePoints,
  formatTwinCapacitance,
  formatTwinResistance,
  getModuleBoxHalfSize,
  getModulePinCoords,
  getModulePinDefs,
  getTwinResistorBands,
  isSameEndpoint,
  normalizeWireEndpoints,
  orthogonalPointsToSvgPath,
  resolveCombinedPinVoltage,
  routeAllDigitalTwinWires,
  solveDigitalTwinCircuit,
  splitTwinExternalWireAtJunction,
  wireTouchesBoard,
  wireTouchesModule,
  type TwinExternalModule,
  type TwinExternalModuleType,
  type TwinExternalWire,
  type TwinLedColor,
  type WireEndpoint,
} from './digitalTwinExternalModules';
import {
  TWIN_BOARD_CATALOG,
  computeBenchBounds,
  createBoardInstance,
  createInitialBenchBoards,
  makePinStateKey,
  resolveCatalogEntry,
  sanitizeSvgId,
  type TwinBoardInstance,
} from './digitalTwinBoardBench';

const SEGMENTS_MAP: Record<string, number[]> = {
  '0': [1, 1, 1, 1, 1, 1, 0],
  '1': [0, 1, 1, 0, 0, 0, 0],
  '2': [1, 1, 0, 1, 1, 0, 1],
  '3': [1, 1, 1, 1, 0, 0, 1],
  '4': [0, 1, 1, 0, 0, 1, 1],
  '5': [1, 0, 1, 1, 0, 1, 1],
  '6': [1, 0, 1, 1, 1, 1, 1],
  '7': [1, 1, 1, 0, 0, 0, 0],
  '8': [1, 1, 1, 1, 1, 1, 1],
  '9': [1, 1, 1, 1, 0, 1, 1],
  'a': [1, 1, 1, 0, 1, 1, 1],
  'b': [0, 0, 1, 1, 1, 1, 1],
  'c': [1, 0, 0, 1, 1, 1, 0],
  'd': [0, 1, 1, 1, 1, 0, 1],
  'e': [1, 0, 0, 1, 1, 1, 1],
  'f': [1, 0, 0, 0, 1, 1, 1],
  ' ': [0, 0, 0, 0, 0, 0, 0],
};

const POWER_RAILS = new Set(['5V', '3V3', 'VBUS', 'VSYS', 'VCC', 'VDD', 'VDD2', 'IOREF', 'AREF', 'VBAT', 'VIN']);
const GND_PINS = new Set(['GND', 'GND2', 'GND3', 'GND4', 'GND5', 'GND6', 'GND7', 'VSS', 'VSS2', 'AGND']);
const FPGA_SW_BITS = Array.from({ length: 16 }, (_, i) => 15 - i);
const FPGA_BTNS = ['btnu', 'btnl', 'btnc', 'btnr', 'btnd'] as const;
const FPGA_ALL_BTNS_UPPER = ['BTNU', 'BTNL', 'BTNC', 'BTNR', 'BTND', 'PROGB'] as const;
const MCU_BTNS = ['USER', 'RST', 'BOOT'] as const;
const JA_IO_ORDER = ['JA1', 'JA2', 'JA3', 'JA4', 'JA7', 'JA8', 'JA9', 'JA10'] as const;

type TwinToolMode = 'select' | 'wire' | 'pan';
type PendingWireStart = { endpoint: WireEndpoint; x: number; y: number; label: string } | null;
type WireableTarget =
  | { kind: 'pin'; ep: WireEndpoint; x: number; y: number; dist: number }
  | {
      kind: 'wire';
      wire: TwinExternalWire;
      endpoints: { from: WireEndpoint; to: WireEndpoint };
      routePts: Point2D[];
      segIndex: number;
      x: number;
      y: number;
      dist: number;
    };

interface BenchSnapshot {
  boards: TwinBoardInstance[];
  modules: TwinExternalModule[];
  wires: TwinExternalWire[];
}

interface TelemetryEvent {
  id: string;
  time: string;
  text: string;
  tone: 'info' | 'success' | 'warn';
}

export interface DigitalTwinStudioProps {
  projectId: string;
  deviceId?: string;
  isProgrammed?: boolean;
  isMcuMode?: boolean;
  runTriggerCounter?: number;
  onSelectDevice?: (deviceId: string) => void;
}

function renderTemplateIcon(type: TwinExternalModuleType, size = 14) {
  switch (type) {
    case 'relay_spdt':
      return <Zap size={size} className="text-sky-400 shrink-0" />;
    case 'dc_motor':
      return <Fan size={size} className="text-cyan-400 shrink-0" />;
    case 'servo_motor':
      return <Compass size={size} className="text-indigo-400 shrink-0" />;
    case 'npn_switch':
      return <SlidersHorizontal size={size} className="text-amber-400 shrink-0" />;
    case 'dc_supply':
      return <BatteryCharging size={size} className="text-rose-400 shrink-0" />;
    case 'gnd_rail':
      return <ArrowDownGroundIcon size={size} />;
    case 'junction':
      return <CircleDot size={size} className="text-emerald-400 shrink-0" />;
    case 'led':
      return <CircleDot size={size} className="text-emerald-400 shrink-0" />;
    case 'lamp':
      return <Lightbulb size={size} className="text-amber-300 shrink-0" />;
    case 'push_button':
      return <ToggleRight size={size} className="text-sky-400 shrink-0" />;
    case 'slide_switch':
      return <SlidersHorizontal size={size} className="text-cyan-400 shrink-0" />;
    case 'potentiometer':
      return <Gauge size={size} className="text-amber-400 shrink-0" />;
    case 'ultrasonic':
      return <Waves size={size} className="text-teal-400 shrink-0" />;
    case 'dht11':
      return <Thermometer size={size} className="text-orange-400 shrink-0" />;
    case 'buzzer':
      return <Volume2 size={size} className="text-violet-400 shrink-0" />;
    case 'volt_probe':
      return <Crosshair size={size} className="text-rose-400 shrink-0" />;
    case 'resistor':
      return <Zap size={size} className="text-orange-400 shrink-0" />;
    case 'capacitor':
      return <BatteryCharging size={size} className="text-sky-300 shrink-0" />;
  }
}

const ArrowDownGroundIcon: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className="text-slate-300 shrink-0">
    <path d="M8 2V9M3 9H13M5 11.8H11M6.8 14.5H9.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

export const DigitalTwinStudio: React.FC<DigitalTwinStudioProps> = ({
  projectId,
  deviceId,
  isProgrammed = false,
  isMcuMode = false,
  runTriggerCounter = 0,
  onSelectDevice,
}) => {
  const { selectedSignal, setSelectedSignal, project } = useFPGAContext();
  const { inputs, setInputs, outputs, setOutputs } = useSimulationStore();

  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const initialSeedKey = `${projectId || ''}|${deviceId || ''}`;
  const prevSeedKeyRef = useRef(initialSeedKey);

  const [placedBoards, setPlacedBoards] = useState<TwinBoardInstance[]>(() =>
    createInitialBenchBoards(deviceId || projectId, false)
  );
  const [selectedBoardId, setSelectedBoardId] = useState<string | null>(() => {
    const initial = createInitialBenchBoards(deviceId || projectId, false);
    return initial[0]?.instanceId ?? null;
  });

  const [camera, setCameraState] = useState<CadCameraState>({ panX: 0, panY: 0, zoom: CAD_DEFAULT_ZOOM });
  const cameraRef = useRef<CadCameraState>(camera);
  const setCamera = useCallback((next: CadCameraState | ((prev: CadCameraState) => CadCameraState)) => {
    setCameraState((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      cameraRef.current = resolved;
      return resolved;
    });
  }, []);
  const hasInitialFitRef = useRef(false);
  const isPanning = useRef(false);
  const isSpacePressedRef = useRef(false);
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const panStartRef = useRef({ startClientX: 0, startClientY: 0, origPanX: 0, origPanY: 0 });
  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{
    startDist: number;
    startMidX: number;
    startMidY: number;
    startCamera: CadCameraState;
  } | null>(null);

  const [toolMode, setToolMode] = useState<TwinToolMode>('select');
  const showLabels = true;
  const [showGrid, setShowGrid] = useState(true);

  // Inner Slides: Left (Components & Boards), Right (Inspector/Pins/I/O), Bottom (Nets/Issues/Log)
  const [isLeftSlideOpen, setIsLeftSlideOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [leftSlideWidth, setLeftSlideWidth] = useState(296);
  const [isRightSlideOpen, setIsRightSlideOpen] = useState(false);
  const [rightSlideWidth, setRightSlideWidth] = useState(308);
  const [rightTab, setRightTab] = useState<'inspect' | 'pins' | 'boards' | 'board'>('inspect');
  const [isBottomSlideOpen, setIsBottomSlideOpen] = useState(false);
  const [bottomHeight, setBottomHeight] = useState(196);
  const [bottomTab, setBottomTab] = useState<'nets' | 'issues' | 'log'>('nets');
  const bottomResizeStartRef = useRef<{ pointerId: number; startY: number; height: number } | null>(null);
  const attachResizeListeners = useWindowMouseDrag();

  const [libraryFilter, setLibraryFilter] = useState<'all' | 'boards' | 'parts'>('all');
  const [librarySearch, setLibrarySearch] = useState('');

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [allLedsActive, setAllLedsActive] = useState(false);
  const [walkActive, setWalkActive] = useState(false);
  const [walkBit, setWalkBit] = useState(0);
  const [bridgeSwToJa, setBridgeSwToJa] = useState(true);
  const [activePmodId, setActivePmodId] = useState<'JA' | 'JB' | 'JC' | 'JXADC'>('JA');
  const [externalPinStates, setExternalPinStates] = useState<Record<string, number>>({});
  const [pinPwmDuty, setPinPwmDuty] = useState<Record<string, number>>({});
  const [mcuPinStates, setMcuPinStates] = useState<Record<string, number>>({});
  const [pressedBoardBtns, setPressedBoardBtns] = useState<Record<string, boolean>>({});
  const [blinkActive, setBlinkActive] = useState(false);
  const [blinkTick, setBlinkTick] = useState(0);

  // Multi-terminal modules & orthogonal wires
  const [modules, setModules] = useState<TwinExternalModule[]>([]);
  const [wires, setWires] = useState<TwinExternalWire[]>([]);
  const [selectedModuleId, setSelectedModuleId] = useState<string | null>(null);
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [pendingWireStart, setPendingWireStart] = useState<PendingWireStart>(null);
  const [cursorSvgPos, setCursorSvgPos] = useState<{ x: number; y: number } | null>(null);
  const [snappedWireTarget, setSnappedWireTarget] = useState<{ x: number; y: number } | null>(null);
  const wireAutoStartedFromSelectRef = useRef(false);
  const wireDropTargetPointerRef = useRef<number | null>(null);
  const [inspectOverlayOpen, setInspectOverlayOpen] = useState(false);
  const [telemetryLogs, setTelemetryLogs] = useState<TelemetryEvent[]>([]);

  // Undo / Redo Stacks
  const [undoStack, setUndoStack] = useState<BenchSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<BenchSnapshot[]>([]);

  const pushTelemetry = useCallback((text: string, tone: TelemetryEvent['tone'] = 'info') => {
    const time = new Date().toLocaleTimeString([], { hour12: false });
    setTelemetryLogs((prev) =>
      [...prev.slice(-149), { id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, time, text, tone }]
    );
  }, []);

  const pushHistorySnapshot = useCallback(
    (boardsSnap: TwinBoardInstance[], modulesSnap: TwinExternalModule[], wiresSnap: TwinExternalWire[]) => {
      setUndoStack((prev) => [
        ...prev.slice(-29),
        {
          boards: JSON.parse(JSON.stringify(boardsSnap)),
          modules: JSON.parse(JSON.stringify(modulesSnap)),
          wires: JSON.parse(JSON.stringify(wiresSnap)),
        },
      ]);
      setRedoStack([]);
    },
    []
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [
        ...r,
        {
          boards: JSON.parse(JSON.stringify(placedBoards)),
          modules: JSON.parse(JSON.stringify(modules)),
          wires: JSON.parse(JSON.stringify(wires)),
        },
      ]);
      setPlacedBoards(last.boards);
      setModules(last.modules);
      setWires(last.wires);
      return prev.slice(0, -1);
    });
  }, [placedBoards, modules, wires]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const nxt = prev[prev.length - 1];
      setUndoStack((u) => [
        ...u,
        {
          boards: JSON.parse(JSON.stringify(placedBoards)),
          modules: JSON.parse(JSON.stringify(modules)),
          wires: JSON.parse(JSON.stringify(wires)),
        },
      ]);
      setPlacedBoards(nxt.boards);
      setModules(nxt.modules);
      setWires(nxt.wires);
      return prev.slice(0, -1);
    });
  }, [placedBoards, modules, wires]);

  const draggingModuleRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    curX: number;
    curY: number;
    zoom: number;
    moved: boolean;
  } | null>(null);
  const draggingBoardRef = useRef<{
    instanceId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    curX: number;
    curY: number;
    zoom: number;
    moved: boolean;
  } | null>(null);
  const wireEditDragRef = useRef<{
    wireId: string;
    mode: 'segment' | 'corner';
    index: number;
    initialBendPoints: Point2D[];
    polySnapshot: Point2D[];
    startWorld: Point2D;
    hasMoved: boolean;
  } | null>(null);

  const toolchain = useRef(new FPGAToolchainAdapter());

  // Re-seed bench only when projectId/deviceId switches from root Home/Workspace selection
  useEffect(() => {
    const nextSeed = `${projectId || ''}|${deviceId || ''}`;
    if (prevSeedKeyRef.current !== nextSeed) {
      prevSeedKeyRef.current = nextSeed;
      const seeded = createInitialBenchBoards(deviceId || projectId, false);
      setPlacedBoards(seeded);
      setSelectedBoardId(seeded[0]?.instanceId ?? null);
      setModules([]);
      setWires([]);
      setUndoStack([]);
      setRedoStack([]);
      setSelectedModuleId(null);
      setSelectedWireId(null);
      setPendingWireStart(null);
      setSelectedSignal(null);
      setInspectOverlayOpen(false);
      hasInitialFitRef.current = false;
    }
  }, [projectId, deviceId, setSelectedSignal]);

  const activeBoard = useMemo(
    () => placedBoards.find((b) => b.instanceId === selectedBoardId) || placedBoards[0] || null,
    [placedBoards, selectedBoardId]
  );

  const activeBoardKey = activeBoard?.boardKey || deviceId || projectId || 'avr_atmega328p';
  const boardFamily = resolveBoardFamily(activeBoardKey);
  const isActiveBoardFpga = activeBoard ? resolveBoardFamily(activeBoard.boardKey) === 'fpga' : !isMcuMode;
  const hasAnyFpgaBoard = useMemo(
    () => placedBoards.some((b) => resolveBoardFamily(b.boardKey) === 'fpga'),
    [placedBoards]
  );
  const hasAnyMcuBoard = useMemo(
    () => placedBoards.some((b) => resolveBoardFamily(b.boardKey) !== 'fpga'),
    [placedBoards]
  );
  const powerOn = activeBoard ? activeBoard.powerOn : true;

  const fallbackDims = useMemo(() => getBoardDimensions(activeBoardKey), [activeBoardKey]);
  const benchBounds = useMemo(
    () => computeBenchBounds(placedBoards, modules, fallbackDims),
    [placedBoards, modules, fallbackDims]
  );

  // Helper to compute current world bounds strictly on demand (never drives live stage transform)
  const computeContentWorldBounds = useCallback(
    (boards: TwinBoardInstance[], mods: TwinExternalModule[]): WorldBounds | null => {
      if (boards.length === 0 && mods.length === 0) return null;
      let minX = Number.POSITIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;

      for (const b of boards) {
        const dims = getBoardDimensions(b.boardKey);
        minX = Math.min(minX, b.x);
        minY = Math.min(minY, b.y);
        maxX = Math.max(maxX, b.x + dims.width);
        maxY = Math.max(maxY, b.y + dims.height);
      }

      for (const m of mods) {
        const hs = getModuleBoxHalfSize(m.type);
        minX = Math.min(minX, m.x - hs.halfW - 20);
        minY = Math.min(minY, m.y - hs.halfH - 20);
        maxX = Math.max(maxX, m.x + hs.halfW + 20);
        maxY = Math.max(maxY, m.y + hs.halfH + 20);
      }

      return { minX, minY, maxX, maxY };
    },
    []
  );

  const fitViewToBench = useCallback(
    (boardsOverride?: TwinBoardInstance[], modsOverride?: TwinExternalModule[]) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const bounds = computeContentWorldBounds(boardsOverride ?? placedBoards, modsOverride ?? modules);
      setCamera(computeFitCamera(bounds, rect.width, rect.height, 64, 1.0));
    },
    [computeContentWorldBounds, placedBoards, modules, setCamera]
  );

  const handleZoomByStep = useCallback(
    (factor: number) => {
      const el = containerRef.current;
      const rect = el?.getBoundingClientRect();
      const anchorX = rect ? rect.width / 2 : 0;
      const anchorY = rect ? rect.height / 2 : 0;
      setCamera((prev) => zoomAtPoint(prev, prev.zoom * factor, anchorX, anchorY));
    },
    [setCamera]
  );

  const handleResetZoomToTrue100 = useCallback(() => {
    const el = containerRef.current;
    const rect = el?.getBoundingClientRect();
    const anchorX = rect ? rect.width / 2 : 0;
    const anchorY = rect ? rect.height / 2 : 0;
    setCamera((prev) => zoomAtPoint(prev, 1.0, anchorX, anchorY));
  }, [setCamera]);

  // Fit ONCE when the bench initially measures (never jumps when dragging or toggling side panels)
  useEffect(() => {
    if (hasInitialFitRef.current) return;
    const el = containerRef.current;
    if (!el) return;

    const tryInitialFit = () => {
      if (hasInitialFitRef.current) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const bounds = computeContentWorldBounds(placedBoards, modules);
      setCamera(computeFitCamera(bounds, rect.width, rect.height, 64, 1.0));
      hasInitialFitRef.current = true;
    };

    tryInitialFit();
    const ro = new ResizeObserver(tryInitialFit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [placedBoards, modules, computeContentWorldBounds, setCamera]);

  // Native non-passive wheel listener for smooth cursor-centered CAD zooming
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheelNative = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const anchorX = e.clientX - rect.left;
      const anchorY = e.clientY - rect.top;
      setCamera((prev) => zoomByWheelDelta(prev, e.deltaY, anchorX, anchorY));
    };
    el.addEventListener('wheel', onWheelNative, { passive: false });
    return () => el.removeEventListener('wheel', onWheelNative);
  }, [setCamera]);

  useEffect(() => {
    if (isActiveBoardFpga === false && rightTab === 'board') {
      setRightTab('inspect');
    }
  }, [isActiveBoardFpga, rightTab]);

  const getDeviceForBoard = useCallback((boardKey: string) => {
    const family = resolveBoardFamily(boardKey);
    const lower = boardKey.toLowerCase();
    return (
      DEFAULT_DEVICES.find((d) => d.id === boardKey) ||
      DEFAULT_DEVICES.find((d) => lower.includes(d.family.toLowerCase())) ||
      (family === 'avr' ? DEFAULT_DEVICES.find((d) => d.id === 'avr_atmega328p') : undefined) ||
      (family === 'stm32' ? DEFAULT_DEVICES.find((d) => d.id === 'stm32f4_discovery') : undefined) ||
      (family === 'nucleo' ? DEFAULT_DEVICES.find((d) => d.id === 'stm32f4_discovery') : undefined) ||
      (family === 'esp32' ? DEFAULT_DEVICES.find((d) => d.id === 'esp32_wroom') : undefined) ||
      (family === 'rp2040' ? DEFAULT_DEVICES.find((d) => d.id === 'rp2040_pico') : undefined) ||
      (family === '8051' ? DEFAULT_DEVICES.find((d) => d.id === 'intel_8051') : undefined) ||
      (family === 'pic' ? DEFAULT_DEVICES.find((d) => d.id === 'pic16f877a') : undefined) ||
      (family === 'msp430' ? DEFAULT_DEVICES.find((d) => d.id === 'msp430g2553') : undefined)
    );
  }, []);

  const activeDevice = useMemo(() => getDeviceForBoard(activeBoardKey), [activeBoardKey, getDeviceForBoard]);
  const logicHighV = activeDevice?.operatingVoltage === '5.0V' ? 5.0 : 3.3;

  const clientToBenchCoords = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const el = containerRef.current;
      if (!el) return { x: 0, y: 0 };
      const rect = el.getBoundingClientRect();
      return screenToWorld(clientX - rect.left, clientY - rect.top, cameraRef.current);
    },
    []
  );

  const getPinStageCoords = useCallback(
    (boardInstanceId: string, pinName: string): { x: number; y: number } => {
      const el = containerRef.current;
      const stageEl = stageRef.current;
      const hitEl = stageEl?.querySelector(`#${CSS.escape(boardInstanceId)}-pin-${CSS.escape(pinName)}`);
      if (el && hitEl) {
        const containerRect = el.getBoundingClientRect();
        const hitRect = hitEl.getBoundingClientRect();
        return screenToWorld(
          hitRect.left + hitRect.width / 2 - containerRect.left,
          hitRect.top + hitRect.height / 2 - containerRect.top,
          cameraRef.current
        );
      }
      const board = placedBoards.find((b) => b.instanceId === boardInstanceId);
      if (board) {
        const dims = getBoardDimensions(board.boardKey);
        return { x: board.x + dims.width / 2, y: board.y + 24 };
      }
      return { x: 0, y: 0 };
    },
    [placedBoards]
  );

  const getEndpointCoords = useCallback(
    (ep: WireEndpoint): { x: number; y: number } => {
      if (ep.kind === 'board_pin') {
        return getPinStageCoords(ep.boardId, ep.pinName);
      }
      const mod = modules.find((m) => m.id === ep.moduleId);
      if (!mod) return { x: 0, y: 0 };
      return getModulePinCoords(mod, ep.pinId);
    },
    [getPinStageCoords, modules]
  );

  const getEndpointLabel = useCallback(
    (ep: WireEndpoint): string => {
      if (ep.kind === 'board_pin') {
        const b = placedBoards.find((x) => x.instanceId === ep.boardId);
        return b && placedBoards.length > 1 ? `${b.label}.${ep.pinName}` : ep.pinName;
      }
      const m = modules.find((x) => x.id === ep.moduleId);
      return m ? `${m.label}.${ep.pinId}` : ep.pinId;
    },
    [placedBoards, modules]
  );

  const swWord = useMemo(() => {
    let val = 0;
    for (let i = 0; i < 16; i++) {
      const k = inputs[`sw[${i}]`] ?? inputs[`SW${i}`] ?? inputs[`sw${i}`] ?? 0;
      if (k === 1) val |= 1 << i;
    }
    return val;
  }, [inputs]);

  // Run trigger pulse & heartbeat
  useEffect(() => {
    if (runTriggerCounter > 0) {
      setPlacedBoards((prev) => prev.map((b) => ({ ...b, powerOn: true })));
      if (hasAnyMcuBoard) setBlinkActive(true);
      if (hasAnyFpgaBoard) setWalkActive((w) => !w);
      pushTelemetry('Board test / simulation pulse executed', 'success');
    }
  }, [runTriggerCounter, hasAnyMcuBoard, hasAnyFpgaBoard, pushTelemetry]);

  useEffect(() => {
    if (isProgrammed && hasAnyMcuBoard) {
      setBlinkActive(true);
    }
  }, [isProgrammed, hasAnyMcuBoard]);

  useEffect(() => {
    if (!blinkActive || !hasAnyMcuBoard) return;
    const timer = window.setInterval(() => setBlinkTick((t) => (t + 1) % 4), 520);
    return () => window.clearInterval(timer);
  }, [blinkActive, hasAnyMcuBoard]);

  useEffect(() => {
    if (!walkActive || !hasAnyFpgaBoard) return;
    const timer = window.setInterval(() => setWalkBit((b) => (b + 1) % 16), 140);
    return () => window.clearInterval(timer);
  }, [walkActive, hasAnyFpgaBoard]);

  const activeModule = useMemo(() => {
    if (!project || isMcuMode) return null;
    const topFile = Object.values(project.files).find((f) => f.path.endsWith('top.v') || f.name === 'top.v');
    if (!topFile) return null;
    try {
      const parsed = RTLParser.parse(topFile.content);
      return parsed ? parsed[0] : null;
    } catch {
      return null;
    }
  }, [project, isMcuMode]);

  const findSessionSignal = useCallback((pinName: string, signalsMap: Record<string, number>) => {
    const lowerPin = pinName.toLowerCase();
    const keys = Object.keys(signalsMap);
    const direct = keys.find((k) => k.toLowerCase() === lowerPin);
    if (direct) return direct;

    const match = lowerPin.match(/^([a-z]+)(\d+)$/);
    if (match) {
      const prefix = match[1];
      const index = match[2];
      const normalizedPrefix = prefix === 'ld' ? 'led' : prefix;
      return (
        keys.find((k) => {
          const lk = k.toLowerCase();
          return (
            lk === `${normalizedPrefix}[${index}]` ||
            lk === `${prefix}[${index}]` ||
            lk === `${normalizedPrefix}${index}` ||
            lk === `${prefix}${index}`
          );
        }) || null
      );
    }
    return null;
  }, []);

  const evaluateLocalOutputs = useCallback(
    (currInputs: Record<string, number>) => {
      const currOutputs: Record<string, number> = {};
      for (let i = 0; i < 16; i++) {
        currOutputs[`led[${i}]`] = currInputs[`sw[${i}]`] ?? 0;
      }
      if (!activeModule) return currOutputs;

      try {
        activeModule.gates.forEach((gate: any) => {
          const getVal = (sig: string) => {
            if (sig in currInputs) return currInputs[sig];
            if (sig in currOutputs) return currOutputs[sig];
            const match = sig.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\[(\d+)\]$/);
            if (match) {
              const key = Object.keys(currInputs).find((k) => k.toLowerCase() === `${match[1]}[${parseInt(match[2], 10)}]`);
              if (key) return currInputs[key];
            }
            return 0;
          };

          let result = 0;
          if (gate.type === 'BUF') result = getVal(gate.inputs[0]);
          else if (gate.type === 'NOT') result = getVal(gate.inputs[0]) === 1 ? 0 : 1;
          else if (gate.type === 'AND') result = gate.inputs.every((ip: string) => getVal(ip) === 1) ? 1 : 0;
          else if (gate.type === 'OR') result = gate.inputs.some((ip: string) => getVal(ip) === 1) ? 1 : 0;
          else if (gate.type === 'XOR') result = gate.inputs.reduce((acc: number, ip: string) => acc ^ getVal(ip), 0);

          const outSig = gate.output;
          const port = activeModule.ports.find((p: any) => p.name === outSig);
          if (port && port.size > 1) {
            for (let i = 0; i < port.size; i++) {
              const srcKey = gate.inputs[0];
              currOutputs[`${outSig}[${i}]`] = getVal(`${srcKey}[${i}]`) || getVal(`${srcKey}${i}`);
            }
          } else {
            currOutputs[outSig] = result;
          }
        });
      } catch (e) {
        console.warn('[DigitalTwin] local evaluator failed', e);
      }
      return currOutputs;
    },
    [activeModule]
  );

  // Backend session bootstrap with automatic local-first fallback for FPGA projects
  useEffect(() => {
    if (!project || isMcuMode) return;
    let active = true;
    let keepAliveInterval: ReturnType<typeof setInterval> | null = null;
    let currentSessionId: string | null = null;

    const startSession = async () => {
      try {
        const kernel = EngineeringKernel.getInstance();
        const serverId = await toolchain.current.ensureProject(project);
        if (serverId.startsWith('local_')) {
          throw new Error('offline');
        }
        await toolchain.current.syncFilesToBackend({ ...project, id: serverId });
        if (!active) return;

        const session = await kernel.api.createSession(serverId);
        if (!active) {
          await kernel.api.destroySession(session.sessionId);
          return;
        }

        setSessionId(session.sessionId);
        currentSessionId = session.sessionId;

        const mergedInputs = { ...session.inputs };
        for (let i = 0; i < 16; i++) {
          if (mergedInputs[`sw[${i}]`] === undefined) mergedInputs[`sw[${i}]`] = 0;
        }
        FPGA_BTNS.forEach((btn) => {
          if (mergedInputs[btn] === undefined) mergedInputs[btn] = 0;
        });

        setInputs(mergedInputs);
        setOutputs(session.outputs || {});

        keepAliveInterval = setInterval(async () => {
          if (!active || !currentSessionId) return;
          try {
            await kernel.api.keepAlive(currentSessionId);
          } catch (keepAliveErr: any) {
            const msg = String(keepAliveErr?.message ?? '').toLowerCase();
            if (keepAliveErr?.status === 404 || msg.includes('not found')) {
              if (keepAliveInterval) {
                clearInterval(keepAliveInterval);
                keepAliveInterval = null;
              }
              currentSessionId = null;
              setSessionId(null);
              toolchain.current.invalidateProjectMapping(project.id);
              if (active) {
                void startSession();
              }
            }
          }
        }, 10000);
      } catch {
        const defaultInputs: Record<string, number> = {};
        for (let i = 0; i < 16; i++) defaultInputs[`sw[${i}]`] = 0;
        FPGA_BTNS.forEach((btn) => {
          defaultInputs[btn] = 0;
        });
        if (activeModule) {
          activeModule.ports
            .filter((p) => p.direction === 'input')
            .forEach((p) => {
              if (p.size > 1) {
                for (let i = 0; i < p.size; i++) defaultInputs[`${p.name}[${i}]`] = 0;
              } else {
                defaultInputs[p.name] = 0;
              }
            });
        }
        setInputs(defaultInputs);
        setOutputs(evaluateLocalOutputs(defaultInputs));
      }
    };

    void startSession();
    return () => {
      active = false;
      if (keepAliveInterval) clearInterval(keepAliveInterval);
      if (currentSessionId) {
        const kernel = EngineeringKernel.getInstance();
        kernel.api.destroySession(currentSessionId).catch(() => {});
      }
    };
  }, [project, isMcuMode, setInputs, setOutputs, evaluateLocalOutputs, activeModule]);

  const commitFpgaInputs = useCallback(
    async (updatedInputs: Record<string, number>) => {
      setInputs(updatedInputs);
      if (sessionId) {
        try {
          const kernel = EngineeringKernel.getInstance();
          const response = await kernel.api.toggleInputs(sessionId, updatedInputs);
          setOutputs(response.outputs || {});
        } catch {
          setOutputs(evaluateLocalOutputs(updatedInputs));
        }
      } else {
        setOutputs(evaluateLocalOutputs(updatedInputs));
      }
    },
    [sessionId, setInputs, setOutputs, evaluateLocalOutputs]
  );

  const isPmodPin = (pinName: string) =>
    pinName.startsWith('JA') || pinName.startsWith('JB') || pinName.startsWith('JC') || pinName.startsWith('JXADC');

  const isMomentaryButtonPin = useCallback((pinName: string) => {
    const upper = pinName.toUpperCase();
    return (
      upper === 'BTNU' ||
      upper === 'BTNL' ||
      upper === 'BTNC' ||
      upper === 'BTNR' ||
      upper === 'BTND' ||
      upper === 'PROGB' ||
      upper === 'USER' ||
      upper === 'RST' ||
      upper === 'BOOT'
    );
  }, []);

  const getBoardContext = useCallback(
    (boardId?: string) => {
      const targetBoard =
        (boardId ? placedBoards.find((b) => b.instanceId === boardId) : activeBoard) ||
        placedBoards[0] ||
        null;
      const bKey = targetBoard?.boardKey || activeBoardKey;
      const bFamily = resolveBoardFamily(bKey);
      const bIsFpga = bFamily === 'fpga';
      const dev = getDeviceForBoard(bKey);
      const highV = dev?.operatingVoltage === '5.0V' ? 5.0 : 3.3;
      const bPower = targetBoard ? targetBoard.powerOn : true;
      return {
        boardId: targetBoard?.instanceId || 'b1',
        boardKey: bKey,
        boardFamily: bFamily,
        isFpga: bIsFpga,
        logicHighV: highV,
        powerOn: bPower,
      };
    },
    [placedBoards, activeBoard, activeBoardKey, getDeviceForBoard]
  );

  const getPinDigitalHigh = useCallback(
    (pinName: string, boardId?: string): boolean => {
      const ctx = getBoardContext(boardId);
      if (!ctx.powerOn && pinName !== 'PWR_SW') return false;
      if (pinName === 'PWR_SW') return ctx.powerOn;

      const spec = getExternalPinSpec(ctx.boardFamily, pinName, ctx.logicHighV);
      if (spec.kind === 'ground') return false;
      if (spec.kind === 'power') return true;

      const sKey = makePinStateKey(ctx.boardId, pinName);
      if (pinPwmDuty[sKey] !== undefined) return pinPwmDuty[sKey] > 0;

      if (!ctx.isFpga) {
        return mcuPinStates[sKey] === 1 || Boolean(pressedBoardBtns[sKey]);
      }

      if (pinName.startsWith('LD')) {
        const bit = Number(pinName.slice(2));
        if (walkActive) return bit === walkBit;
        if (allLedsActive) return true;
        const keyOut = findSessionSignal(pinName, outputs);
        return keyOut ? outputs[keyOut] === 1 : false;
      }
      if (isPmodPin(pinName)) {
        if (externalPinStates[sKey] !== undefined) {
          return externalPinStates[sKey] === 1;
        }
        if (bridgeSwToJa) {
          const jaIdx = JA_IO_ORDER.indexOf(pinName as (typeof JA_IO_ORDER)[number]);
          if (jaIdx >= 0) {
            if (walkActive) return walkBit % 8 === jaIdx;
            if (allLedsActive) return true;
            return (inputs[`sw[${jaIdx}]`] ?? 0) === 1;
          }
        }
        return false;
      }
      const keyIn = findSessionSignal(pinName, inputs);
      const keyOut = findSessionSignal(pinName, outputs);
      const val = keyIn ? inputs[keyIn] : keyOut ? outputs[keyOut] : 0;
      return val === 1;
    },
    [
      getBoardContext,
      pinPwmDuty,
      mcuPinStates,
      pressedBoardBtns,
      walkActive,
      walkBit,
      allLedsActive,
      outputs,
      inputs,
      externalPinStates,
      bridgeSwToJa,
      findSessionSignal,
    ]
  );

  const getPinVoltageInfo = useCallback(
    (pinName: string, boardId?: string): { high: boolean; volts: number; tag: string; pwm?: number } => {
      const ctx = getBoardContext(boardId);
      const spec = getExternalPinSpec(ctx.boardFamily, pinName, ctx.logicHighV);
      if (!ctx.powerOn && pinName !== 'PWR_SW') return { high: false, volts: 0, tag: 'OFF' };
      if (pinName === 'PWR_SW') return { high: ctx.powerOn, volts: ctx.powerOn ? 3.3 : 0, tag: ctx.powerOn ? 'ON' : 'OFF' };

      const sKey = makePinStateKey(ctx.boardId, pinName);
      const boardHigh = getPinDigitalHigh(pinName, ctx.boardId);
      const drive = computeExternalPinDrive(pinName, modules, wires, ctx.powerOn, ctx.boardId);
      return resolveCombinedPinVoltage(ctx.powerOn, spec, boardHigh, pinPwmDuty[sKey], drive);
    },
    [getBoardContext, getPinDigitalHigh, modules, wires, pinPwmDuty]
  );

  // Full multi-pin nodal solve (handles Relays, DC Supplies, Motors, Lamps, LEDs, Boards & real-world electrical faults)
  const solvedCircuit = useMemo(() => {
    return solveDigitalTwinCircuit(
      modules,
      wires,
      getPinVoltageInfo,
      (bId) => {
        const b = placedBoards.find((x) => x.instanceId === bId);
        return b ? b.powerOn : true;
      },
      activeBoard?.instanceId || placedBoards[0]?.instanceId || 'b1',
      {
        getBoardLogicVolts: (bId) => getBoardContext(bId).logicHighV,
      }
    );
  }, [modules, wires, getPinVoltageInfo, placedBoards, activeBoard, getBoardContext]);

  // Obstacle bounding boxes for clean Manhattan orthogonal routing
  const wireObstacles = useMemo(() => {
    const rects: Array<{ x: number; y: number; width: number; height: number }> = [];
    for (const b of placedBoards) {
      const d = getBoardDimensions(b.boardKey);
      rects.push({ x: b.x, y: b.y, width: d.width, height: d.height });
    }
    for (const m of modules) {
      if (m.type === 'junction') continue;
      const hs = getModuleBoxHalfSize(m.type);
      rects.push({ x: m.x - hs.halfW, y: m.y - hs.halfH, width: hs.halfW * 2, height: hs.halfH * 2 });
    }
    return rects;
  }, [placedBoards, modules]);

  const handleResetBoard = useCallback(async () => {
    setPressedBoardBtns({});
    setMcuPinStates({});
    setExternalPinStates({});
    setPinPwmDuty({});
    setAllLedsActive(false);
    setWalkActive(false);
    setBlinkActive(false);
    setBlinkTick(0);
    setModules((prev) => prev.map((m) => ({ ...m, pressed: false, on: m.type === 'dc_supply' ? m.on : false })));
    pushTelemetry('Reset all bench pins & switches', 'info');
    if (hasAnyFpgaBoard) {
      const clearedInputs: Record<string, number> = {};
      Object.keys(inputs).forEach((key) => {
        clearedInputs[key] = 0;
      });
      for (let i = 0; i < 16; i++) clearedInputs[`sw[${i}]`] = 0;
      FPGA_BTNS.forEach((b) => {
        clearedInputs[b] = 0;
      });
      await commitFpgaInputs(clearedInputs);
    }
  }, [hasAnyFpgaBoard, inputs, commitFpgaInputs, pushTelemetry]);

  const handleSetFpgaButton = useCallback(
    async (boardId: string, btnKey: string, pressed: boolean) => {
      const upper = btnKey.toUpperCase();
      const sKey = makePinStateKey(boardId, upper);
      setPressedBoardBtns((prev) => ({ ...prev, [sKey]: pressed }));
      const ctx = getBoardContext(boardId);
      if (!ctx.powerOn) return;
      if (pressed) setSelectedSignal(upper);
      const lower = btnKey.toLowerCase();
      const nextVal = pressed ? 1 : 0;
      if (upper === 'PROGB') {
        if (pressed) await handleResetBoard();
        return;
      }
      if ((inputs[lower] ?? 0) === nextVal) return;
      await commitFpgaInputs({ ...inputs, [lower]: nextVal });
    },
    [getBoardContext, inputs, commitFpgaInputs, setSelectedSignal, handleResetBoard]
  );

  const handleSetMcuButton = useCallback(
    (boardId: string, btnName: string, pressed: boolean) => {
      const upper = btnName.toUpperCase();
      const sKey = makePinStateKey(boardId, upper);
      setPressedBoardBtns((prev) => ({ ...prev, [sKey]: pressed }));
      const ctx = getBoardContext(boardId);
      if (!ctx.powerOn) return;
      if (pressed) setSelectedSignal(upper);
      if (upper === 'RST' && pressed) {
        setMcuPinStates((prev) => {
          const next = { ...prev };
          Object.keys(next).forEach((k) => {
            if (k.startsWith(`${boardId}::`)) delete next[k];
          });
          return next;
        });
        setPinPwmDuty((prev) => {
          const next = { ...prev };
          Object.keys(next).forEach((k) => {
            if (k.startsWith(`${boardId}::`)) delete next[k];
          });
          return next;
        });
        setBlinkTick(0);
        pushTelemetry(`Reset ${boardId}`, 'info');
        return;
      }
      setMcuPinStates((prev) => ({ ...prev, [sKey]: pressed ? 1 : 0 }));
    },
    [getBoardContext, setSelectedSignal, pushTelemetry]
  );

  const handlePressBoardButton = useCallback(
    (boardId: string, pinName: string, pressed: boolean) => {
      const ctx = getBoardContext(boardId);
      if (ctx.isFpga) {
        void handleSetFpgaButton(boardId, pinName, pressed);
      } else {
        handleSetMcuButton(boardId, pinName, pressed);
      }
    },
    [getBoardContext, handleSetMcuButton, handleSetFpgaButton]
  );

  // Release held momentary buttons on global pointerup
  useEffect(() => {
    const releaseAll = () => {
      setPressedBoardBtns((prev) => {
        const activeKeys = Object.keys(prev).filter((k) => prev[k]);
        if (activeKeys.length === 0) return prev;

        setMcuPinStates((ms) => {
          const next = { ...ms };
          activeKeys.forEach((fullKey) => {
            const [, pin] = fullKey.split('::');
            if (pin && pin !== 'RST') next[fullKey] = 0;
          });
          return next;
        });

        if (hasAnyFpgaBoard) {
          const nextInputs = { ...inputs };
          let dirty = false;
          activeKeys.forEach((fullKey) => {
            const [, pin] = fullKey.split('::');
            const lk = (pin || '').toLowerCase();
            if (lk && lk !== 'progb' && lk in nextInputs && nextInputs[lk] !== 0) {
              nextInputs[lk] = 0;
              dirty = true;
            }
          });
          if (dirty) void commitFpgaInputs(nextInputs);
        }
        return {};
      });

      setModules((prev) =>
        prev.some((m) => m.type === 'push_button' && m.pressed)
          ? prev.map((m) => (m.type === 'push_button' && m.pressed ? { ...m, pressed: false } : m))
          : prev
      );
    };

    window.addEventListener('pointerup', releaseAll);
    window.addEventListener('pointercancel', releaseAll);
    return () => {
      window.removeEventListener('pointerup', releaseAll);
      window.removeEventListener('pointercancel', releaseAll);
    };
  }, [hasAnyFpgaBoard, inputs, commitFpgaInputs]);

  const handleToggleBoardPower = useCallback(
    (boardId?: string) => {
      const targetId = boardId || activeBoard?.instanceId;
      if (!targetId) return;
      setPlacedBoards((prev) =>
        prev.map((b) => {
          if (b.instanceId !== targetId) return b;
          const next = !b.powerOn;
          pushTelemetry(`${b.label} power ${next ? 'ON' : 'OFF'}`, next ? 'success' : 'warn');
          return { ...b, powerOn: next };
        })
      );
    },
    [activeBoard?.instanceId, pushTelemetry]
  );

  const handleToggleInput = useCallback(
    async (pinName: string, explicitBoardId?: string) => {
      const ctx = getBoardContext(explicitBoardId);
      if (pinName === 'PWR_SW') {
        handleToggleBoardPower(ctx.boardId);
        return;
      }

      const spec = getExternalPinSpec(ctx.boardFamily, pinName, ctx.logicHighV);
      if (spec.kind === 'ground' || spec.kind === 'power') return;
      if (!ctx.powerOn) return;

      const sKey = makePinStateKey(ctx.boardId, pinName);

      if (!ctx.isFpga) {
        if (spec.kind === 'reset') {
          setMcuPinStates((prev) => {
            const next = { ...prev };
            Object.keys(next).forEach((k) => {
              if (k.startsWith(`${ctx.boardId}::`)) delete next[k];
            });
            return next;
          });
          setPinPwmDuty((prev) => {
            const next = { ...prev };
            Object.keys(next).forEach((k) => {
              if (k.startsWith(`${ctx.boardId}::`)) delete next[k];
            });
            return next;
          });
          setBlinkTick(0);
          return;
        }
        setPinPwmDuty((prev) => {
          if (prev[sKey] === undefined) return prev;
          const next = { ...prev };
          delete next[sKey];
          return next;
        });
        setMcuPinStates((prev) => {
          const nextVal = prev[sKey] === 1 ? 0 : 1;
          pushTelemetry(`${pinName} → ${nextVal === 1 ? `${ctx.logicHighV.toFixed(1)}V` : '0V'}`, nextVal === 1 ? 'success' : 'info');
          return { ...prev, [sKey]: nextVal };
        });
        return;
      }

      if (isPmodPin(pinName)) {
        const currentlyHigh = getPinDigitalHigh(pinName, ctx.boardId);
        setPinPwmDuty((prev) => {
          if (prev[sKey] === undefined) return prev;
          const next = { ...prev };
          delete next[sKey];
          return next;
        });
        setExternalPinStates((prev) => ({
          ...prev,
          [sKey]: currentlyHigh ? 0 : 1,
        }));
        pushTelemetry(`${pinName} → ${currentlyHigh ? 'LOW' : 'HIGH'}`, currentlyHigh ? 'info' : 'success');
        return;
      }

      const signalKey =
        findSessionSignal(pinName, inputs) ||
        (pinName.startsWith('SW') ? `sw[${pinName.slice(2)}]` : pinName.toLowerCase());
      const nextVal = inputs[signalKey] === 1 ? 0 : 1;
      const updatedInputs = { ...inputs, [signalKey]: nextVal };
      await commitFpgaInputs(updatedInputs);
    },
    [getBoardContext, handleToggleBoardPower, getPinDigitalHigh, findSessionSignal, inputs, commitFpgaInputs, pushTelemetry]
  );

  const handleApplySwitchPattern = useCallback(
    async (word: number) => {
      if (!powerOn) return;
      setWalkActive(false);
      setAllLedsActive(false);
      const next: Record<string, number> = { ...inputs };
      for (let i = 0; i < 16; i++) {
        next[`sw[${i}]`] = (word >> i) & 1;
      }
      await commitFpgaInputs(next);
    },
    [powerOn, inputs, commitFpgaInputs]
  );

  // Add Digital Twin board onto the unified canvas
  const handleAddDigitalTwinBoard = useCallback(
    (boardKey: string) => {
      pushHistorySnapshot(placedBoards, modules, wires);
      const created = createBoardInstance(boardKey, placedBoards);
      const nextBoards = [...placedBoards, created];
      setPlacedBoards(nextBoards);
      setSelectedBoardId(created.instanceId);
      setSelectedModuleId(null);
      setSelectedWireId(null);
      setSelectedSignal(null);
      if (placedBoards.length === 0) {
        fitViewToBench(nextBoards, modules);
      }
      const cat = resolveCatalogEntry(boardKey);
      if (cat.deviceId) onSelectDevice?.(cat.deviceId);
      pushTelemetry(`Added ${created.label}`, 'info');
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setIsLeftSlideOpen(false);
      }
    },
    [pushHistorySnapshot, placedBoards, modules, wires, fitViewToBench, onSelectDevice, setSelectedSignal, pushTelemetry]
  );

  // Add Real-World Hardware Module (Relay, Motor, Sensor, Supply, etc.)
  const handleAddExternalModule = useCallback(
    (type: TwinExternalModuleType, wireToPin?: string | null) => {
      pushHistorySnapshot(placedBoards, modules, wires);
      const template = TWIN_MODULE_TEMPLATES.find((t) => t.type === type)!;
      const targetBoardId = activeBoard?.instanceId;
      const pinToConnect =
        wireToPin !== undefined
          ? wireToPin
          : selectedSignal &&
              targetBoardId &&
              !selectedSignal.startsWith('SW') &&
              !selectedSignal.startsWith('LD') &&
              !isMomentaryButtonPin(selectedSignal) &&
              selectedSignal !== 'PWR_SW'
            ? selectedSignal
            : null;
      const preferredAnchor =
        pinToConnect && targetBoardId ? getPinAnchorPct(targetBoardId, pinToConnect) : null;
      const newModId = `mod_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const placementBox = activeBoard
        ? getBoardDimensions(activeBoard.boardKey)
        : { width: benchBounds.width, height: benchBounds.height };
      const originOffsetX = activeBoard ? activeBoard.x : benchBounds.minX;
      const originOffsetY = activeBoard ? activeBoard.y : benchBounds.minY;

      const countSame = modules.filter((m) => m.type === type).length + 1;
      const localMods = modules.map((m) => ({ ...m, x: m.x - originOffsetX, y: m.y - originOffsetY }));
      const extraBoardObstacles = placedBoards
        .filter((b) => !activeBoard || b.instanceId !== activeBoard.instanceId)
        .map((b) => {
          const d = getBoardDimensions(b.boardKey);
          return { x: b.x - originOffsetX, y: b.y - originOffsetY, width: d.width, height: d.height };
        });
      const pos = computeNextModulePlacement(localMods, placementBox, preferredAnchor, type, extraBoardObstacles);
      const created: TwinExternalModule = {
        id: newModId,
        type,
        label: `${template.defaultLabelPrefix}${countSame}`,
        x: Math.round(pos.x + originOffsetX),
        y: Math.round(pos.y + originOffsetY),
        pressed: false,
        on: type === 'dc_supply',
        potPercent: type === 'potentiometer' ? 50 : undefined,
        resistanceOhm: type === 'resistor' ? 220 : undefined,
        ledColor: type === 'led' ? 'green' : undefined,
        supplyVolts: type === 'dc_supply' ? 5 : undefined,
        coilVolts: type === 'relay_spdt' ? 5 : undefined,
        distanceCm: type === 'ultrasonic' ? 45 : undefined,
        tempC: type === 'dht11' ? 25 : undefined,
        capacitanceUf: type === 'capacitor' ? 100 : undefined,
      };
      setModules((prev) => [...prev, created]);

      if (pinToConnect && targetBoardId) {
        const firstPinId = getModulePinDefs(type)[0].id;
        setWires((prev) => [
          ...prev,
          {
            id: `wire_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            from: { kind: 'board_pin', boardId: targetBoardId, pinName: pinToConnect },
            to: { kind: 'module_pin', moduleId: newModId, pinId: firstPinId },
            boardId: targetBoardId,
            pinName: pinToConnect,
            moduleId: newModId,
            color: EXTERNAL_WIRE_COLORS[prev.length % EXTERNAL_WIRE_COLORS.length],
          },
        ]);
      }

      setSelectedModuleId(newModId);
      setSelectedWireId(null);
      pushTelemetry(`Added ${template.name} (${created.label})`, 'info');
      if (typeof window !== 'undefined' && window.innerWidth < 768) {
        setIsLeftSlideOpen(false);
      }
    },
    [
      pushHistorySnapshot,
      placedBoards,
      modules,
      wires,
      activeBoard,
      benchBounds,
      selectedSignal,
      isMomentaryButtonPin,
      pushTelemetry,
    ]
  );

  const getPinAnchorPct = useCallback(
    (boardInstanceId: string, pinName: string): { xPct: number; yPct: number } => {
      const board = placedBoards.find((b) => b.instanceId === boardInstanceId);
      const dims = board ? getBoardDimensions(board.boardKey) : fallbackDims;
      const pt = getPinStageCoords(boardInstanceId, pinName);
      const originX = board ? board.x : 0;
      const originY = board ? board.y : 0;
      return {
        xPct: ((pt.x - originX) / dims.width) * 100,
        yPct: ((pt.y - originY) / dims.height) * 100,
      };
    },
    [placedBoards, fallbackDims, getPinStageCoords]
  );

  const connectWireEndpoints = useCallback(
    (from: WireEndpoint, to: WireEndpoint) => {
      const clearAutoWireMode = () => {
        setPendingWireStart(null);
        setCursorSvgPos(null);
        setSnappedWireTarget(null);
        if (wireAutoStartedFromSelectRef.current) {
          wireAutoStartedFromSelectRef.current = false;
          setToolMode('select');
        }
      };

      if (isSameEndpoint(from, to)) {
        clearAutoWireMode();
        return;
      }
      const dup = wires.some((w) => {
        const norm = normalizeWireEndpoints(w, modules, activeBoard?.instanceId || 'b1');
        if (!norm) return false;
        return (
          (isSameEndpoint(norm.from, from) && isSameEndpoint(norm.to, to)) ||
          (isSameEndpoint(norm.from, to) && isSameEndpoint(norm.to, from))
        );
      });
      if (dup) {
        clearAutoWireMode();
        return;
      }

      pushHistorySnapshot(placedBoards, modules, wires);
      const boardEp = from.kind === 'board_pin' ? from : to.kind === 'board_pin' ? to : null;
      const modEp = from.kind === 'module_pin' ? from : to.kind === 'module_pin' ? to : null;
      const newWire: TwinExternalWire = {
        id: `wire_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        from,
        to,
        boardId: boardEp?.boardId,
        pinName: boardEp?.pinName,
        moduleId: modEp?.moduleId,
        color: EXTERNAL_WIRE_COLORS[wires.length % EXTERNAL_WIRE_COLORS.length],
      };
      setWires((prev) => [...prev, newWire]);
      setSelectedWireId(newWire.id);
      setSelectedModuleId(null);
      clearAutoWireMode();
      pushTelemetry(`Wired ${getEndpointLabel(from)} → ${getEndpointLabel(to)}`, 'success');
    },
    [wires, modules, activeBoard, pushHistorySnapshot, placedBoards, pushTelemetry, getEndpointLabel]
  );

  const findNearestWireableTarget = useCallback(
    (stagePt: { x: number; y: number }, maxDist: number, excludeEp?: WireEndpoint) => {
      let best: WireableTarget | null = null;
      for (const m of modules) {
        for (const pin of getModulePinDefs(m.type)) {
          const ep: WireEndpoint = { kind: 'module_pin', moduleId: m.id, pinId: pin.id };
          if (excludeEp && isSameEndpoint(ep, excludeEp)) continue;
          const px = m.x + pin.dx;
          const py = m.y + pin.dy;
          const d = Math.hypot(px - stagePt.x, py - stagePt.y);
          if (d <= maxDist && (!best || d < best.dist)) {
            best = { kind: 'pin', ep, x: px, y: py, dist: d };
          }
        }
      }
      const stageEl = stageRef.current;
      if (stageEl) {
        for (const board of placedBoards) {
          const ctx = getBoardContext(board.instanceId);
          const boardEl = stageEl.querySelector(`[data-twin-board-id="${CSS.escape(board.instanceId)}"]`);
          if (!boardEl) continue;
          const prefix = `${board.instanceId}-pin-`;
          boardEl.querySelectorAll('.twin-hitbox').forEach((hitEl) => {
            const pinName = hitEl.id.startsWith(prefix) ? hitEl.id.slice(prefix.length) : hitEl.id;
            const wireable = !ctx.isFpga
              ? !isMomentaryButtonPin(pinName) && pinName !== 'PWR_SW'
              : isPmodPin(pinName);
            if (!wireable) return;
            const ep: WireEndpoint = { kind: 'board_pin', boardId: board.instanceId, pinName };
            if (excludeEp && isSameEndpoint(ep, excludeEp)) return;
            const pt = getPinStageCoords(board.instanceId, pinName);
            const d = Math.hypot(pt.x - stagePt.x, pt.y - stagePt.y);
            if (d <= maxDist && (!best || d < best.dist)) {
              best = { kind: 'pin', ep, x: pt.x, y: pt.y, dist: d };
            }
          });
        }
      }
      for (const wire of wires) {
        const endpoints = normalizeWireEndpoints(wire, modules, activeBoard?.instanceId || 'b1');
        if (!endpoints) continue;
        if (
          excludeEp &&
          (isSameEndpoint(endpoints.from, excludeEp) || isSameEndpoint(endpoints.to, excludeEp))
        ) {
          continue;
        }
        const routePts = computeOrthogonalWirePoints(
          getEndpointCoords(endpoints.from),
          getEndpointCoords(endpoints.to),
          wireObstacles,
          wire.bendPoints
        );
        if (routePts.length < 2) continue;
        const projection = projectPointToPolyline(stagePt, routePts);
        if (projection.distance <= maxDist && (!best || projection.distance < best.dist)) {
          best = {
            kind: 'wire',
            wire,
            endpoints,
            routePts,
            segIndex: projection.segIndex,
            x: projection.point.x,
            y: projection.point.y,
            dist: projection.distance,
          };
        }
      }
      return best;
    },
    [
      modules,
      placedBoards,
      wires,
      activeBoard,
      wireObstacles,
      getBoardContext,
      isMomentaryButtonPin,
      getPinStageCoords,
      getEndpointCoords,
    ]
  );

  const connectWireToSegment = useCallback(
    (from: WireEndpoint, target: Extract<WireableTarget, { kind: 'wire' }>) => {
      const stamp = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      const junctionId = `junction_${stamp}`;
      const junctionLabel = `J${modules.filter((module) => module.type === 'junction').length + 1}`;
      const split = splitWireBendPointsAtPoint(
        target.routePts,
        { x: target.x, y: target.y },
        target.segIndex
      );
      const segments = splitTwinExternalWireAtJunction(
        target.wire,
        target.endpoints,
        junctionId,
        from,
        split.before,
        split.after,
        {
          first: `wire_${stamp}_a`,
          second: `wire_${stamp}_b`,
          branch: `wire_${stamp}_branch`,
        }
      );

      pushHistorySnapshot(placedBoards, modules, wires);
      setModules((prev) => [
        ...prev,
        { id: junctionId, type: 'junction', label: junctionLabel, x: target.x, y: target.y },
      ]);
      setWires((prev) => [
        ...prev.filter((wire) => wire.id !== target.wire.id),
        segments.first,
        segments.second,
        segments.branch,
      ]);
      setSelectedWireId(segments.branch.id);
      setSelectedModuleId(null);
      setPendingWireStart(null);
      setCursorSvgPos(null);
      setSnappedWireTarget(null);
      if (wireAutoStartedFromSelectRef.current) {
        wireAutoStartedFromSelectRef.current = false;
        setToolMode('select');
      }
      pushTelemetry(`Created junction ${junctionLabel} on wire and connected ${getEndpointLabel(from)}`, 'success');
    },
    [modules, placedBoards, wires, pushHistorySnapshot, pushTelemetry, getEndpointLabel]
  );

  const handleBlankCanvas = useCallback(() => {
    pushHistorySnapshot(placedBoards, modules, wires);
    setPlacedBoards([]);
    setModules([]);
    setWires([]);
    setSelectedBoardId(null);
    setSelectedModuleId(null);
    setSelectedWireId(null);
    setSelectedSignal(null);
    setInspectOverlayOpen(false);
    setPendingWireStart(null);
    setCursorSvgPos(null);
    setMcuPinStates({});
    setExternalPinStates({});
    setPinPwmDuty({});
    setPressedBoardBtns({});
    setAllLedsActive(false);
    setWalkActive(false);
    setBlinkActive(false);
    fitViewToBench([], []);
    pushTelemetry('Cleared bench to blank canvas', 'warn');
  }, [pushHistorySnapshot, placedBoards, modules, wires, setSelectedSignal, fitViewToBench, pushTelemetry]);

  const handleRemoveBoard = useCallback(
    (boardInstanceId: string) => {
      pushHistorySnapshot(placedBoards, modules, wires);
      const defaultId = placedBoards[0]?.instanceId;
      setWires((prev) => prev.filter((w) => !wireTouchesBoard(w, boardInstanceId, defaultId)));
      setPlacedBoards((prev) => {
        const next = prev.filter((b) => b.instanceId !== boardInstanceId);
        if (selectedBoardId === boardInstanceId) {
          setSelectedBoardId(next[0]?.instanceId ?? null);
          setSelectedSignal(null);
        }
        return next;
      });
    },
    [pushHistorySnapshot, placedBoards, modules, wires, selectedBoardId, setSelectedSignal]
  );

  const handleDeleteSelected = useCallback(() => {
    if (selectedWireId) {
      pushHistorySnapshot(placedBoards, modules, wires);
      setWires((prev) => prev.filter((w) => w.id !== selectedWireId));
      setSelectedWireId(null);
      setInspectOverlayOpen(false);
      return;
    }
    if (selectedModuleId) {
      pushHistorySnapshot(placedBoards, modules, wires);
      setWires((prev) => prev.filter((w) => !wireTouchesModule(w, selectedModuleId)));
      setModules((prev) => prev.filter((m) => m.id !== selectedModuleId));
      setSelectedModuleId(null);
      setInspectOverlayOpen(false);
      return;
    }
  }, [selectedWireId, selectedModuleId, pushHistorySnapshot, placedBoards, modules, wires]);

  const resolveBoardPinStageForLayout = useCallback(
    (boardId: string, pinName: string, boardOverride?: { x: number; y: number }) => {
      const basePt = getPinStageCoords(boardId, pinName);
      if (!boardOverride) return basePt;
      const currBoard = placedBoards.find((b) => b.instanceId === boardId);
      if (!currBoard) return basePt;
      return {
        x: basePt.x - currBoard.x + boardOverride.x,
        y: basePt.y - currBoard.y + boardOverride.y,
      };
    },
    [getPinStageCoords, placedBoards]
  );

  const handleAutoRouteAll = useCallback(() => {
    if (wires.length === 0) return;
    pushHistorySnapshot(placedBoards, modules, wires);
    const boardInputs = placedBoards.map((b) => {
      const d = getBoardDimensions(b.boardKey);
      return { instanceId: b.instanceId, boardKey: b.boardKey, x: b.x, y: b.y, width: d.width, height: d.height };
    });
    const routedWires = routeAllDigitalTwinWires(
      wires,
      modules,
      boardInputs,
      resolveBoardPinStageForLayout,
      activeBoard?.instanceId || placedBoards[0]?.instanceId || 'b1'
    );
    setWires(routedWires);
    pushTelemetry(`Auto-routed ${routedWires.length} wire(s) outside boards & parts`, 'success');
  }, [wires, pushHistorySnapshot, placedBoards, modules, resolveBoardPinStageForLayout, activeBoard, pushTelemetry]);

  const handleAutoLayoutAll = useCallback(() => {
    if (placedBoards.length === 0 && modules.length === 0) return;
    pushHistorySnapshot(placedBoards, modules, wires);
    const boardInputs = placedBoards.map((b) => {
      const d = getBoardDimensions(b.boardKey);
      return { instanceId: b.instanceId, boardKey: b.boardKey, x: b.x, y: b.y, width: d.width, height: d.height };
    });
    const layout = computeDigitalTwinAutoLayout(
      boardInputs,
      modules,
      wires,
      (bId, pinName) => getPinAnchorPct(bId, pinName),
      resolveBoardPinStageForLayout
    );
    const posMap = new Map(layout.boards.map((b) => [b.instanceId, b]));
    const nextBoards = placedBoards.map((b) => {
      const next = posMap.get(b.instanceId);
      return next ? { ...b, x: next.x, y: next.y } : b;
    });
    setPlacedBoards(nextBoards);
    setModules(layout.modules);
    setWires(layout.wires);
    fitViewToBench(nextBoards, layout.modules);
    pushTelemetry(`Auto-laid out ${nextBoards.length} board(s) & ${layout.modules.length} module(s)`, 'success');
  }, [
    placedBoards,
    modules,
    wires,
    pushHistorySnapshot,
    getPinAnchorPct,
    resolveBoardPinStageForLayout,
    fitViewToBench,
    pushTelemetry,
  ]);

  // Keyboard shortcuts (Esc, Del, W, Ctrl+Z / Ctrl+Y)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.key === 'Escape') {
        if (pendingWireStart) {
          setPendingWireStart(null);
          setCursorSvgPos(null);
          setSnappedWireTarget(null);
          if (wireAutoStartedFromSelectRef.current) {
            wireAutoStartedFromSelectRef.current = false;
            setToolMode('select');
          }
        } else {
          setToolMode('select');
          setInspectOverlayOpen(false);
          setSelectedModuleId(null);
          setSelectedWireId(null);
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedWireId || selectedModuleId) {
          e.preventDefault();
          handleDeleteSelected();
        }
      } else if (e.key === 'w' || e.key === 'W') {
        setToolMode((m) => (m === 'wire' ? 'select' : 'wire'));
        setPendingWireStart(null);
      } else if (e.key === 'h' || e.key === 'H') {
        setToolMode((m) => (m === 'pan' ? 'select' : 'pan'));
        setPendingWireStart(null);
        setCursorSvgPos(null);
        setSnappedWireTarget(null);
      } else if (
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
        (selectedModuleId || selectedBoardId)
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 20 : 5;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        pushHistorySnapshot(placedBoards, modules, wires);
        if (selectedModuleId) {
          setModules((prev) => prev.map((m) => (m.id === selectedModuleId ? { ...m, x: m.x + dx, y: m.y + dy } : m)));
          setWires((prev) => prev.map((w) => (wireTouchesModule(w, selectedModuleId) ? { ...w, bendPoints: [] } : w)));
        } else if (selectedBoardId) {
          const defId = placedBoards[0]?.instanceId;
          setPlacedBoards((prev) =>
            prev.map((b) => (b.instanceId === selectedBoardId ? { ...b, x: b.x + dx, y: b.y + dy } : b))
          );
          setWires((prev) =>
            prev.map((w) => (wireTouchesBoard(w, selectedBoardId, defId) ? { ...w, bendPoints: [] } : w))
          );
        }
      } else if (e.code === 'Space' && !isSpacePressedRef.current) {
        e.preventDefault();
        isSpacePressedRef.current = true;
        setIsSpacePressed(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        isSpacePressedRef.current = false;
        setIsSpacePressed(false);
      }
    };
    const onBlur = () => {
      isSpacePressedRef.current = false;
      setIsSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [pendingWireStart, selectedWireId, selectedModuleId, selectedBoardId, handleDeleteSelected, handleUndo, handleRedo, pushHistorySnapshot, placedBoards, modules, wires]);

  const openInspectorForSelection = useCallback(() => {
    setInspectOverlayOpen(true);
    setRightTab('inspect');
  }, []);

  const registerTouchPointer = (e: React.PointerEvent): boolean => {
    if (e.pointerType !== 'touch') return false;
    activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activeTouchesRef.current.size === 2 && containerRef.current) {
      const pts = Array.from(activeTouchesRef.current.values());
      const rect = containerRef.current.getBoundingClientRect();
      const startDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStateRef.current = {
        startDist: Math.max(1, startDist),
        startMidX: (pts[0].x + pts[1].x) / 2 - rect.left,
        startMidY: (pts[0].y + pts[1].y) / 2 - rect.top,
        startCamera: { ...cameraRef.current },
      };
      draggingBoardRef.current = null;
      draggingModuleRef.current = null;
      isPanning.current = false;
      try {
        containerRef.current.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      return true;
    }
    return false;
  };

  const handleBoardWrapperPointerDown = (e: React.PointerEvent, board: TwinBoardInstance) => {
    const targetEl = e.target as Element;

    if (registerTouchPointer(e)) {
      e.stopPropagation();
      return;
    }

    if (e.button === 1 || (e.button === 0 && (isSpacePressedRef.current || toolMode === 'pan'))) {
      e.stopPropagation();
      isPanning.current = true;
      panStartRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        origPanX: cameraRef.current.panX,
        origPanY: cameraRef.current.panY,
      };
      try {
        containerRef.current?.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      return;
    }

    if (e.button === 2) {
      if (pendingWireStart) {
        e.preventDefault();
        e.stopPropagation();
        setPendingWireStart(null);
        setCursorSvgPos(null);
      }
      return;
    }

    setSelectedBoardId(board.instanceId);
    setSelectedModuleId(null);
    setSelectedWireId(null);

    const cat = resolveCatalogEntry(board.boardKey);
    if (cat.deviceId) onSelectDevice?.(cat.deviceId);

    if (targetEl.classList?.contains('twin-hitbox')) {
      e.stopPropagation();
      const prefix = `${board.instanceId}-pin-`;
      const pinName = targetEl.id.startsWith(prefix) ? targetEl.id.slice(prefix.length) : targetEl.id;
      const ctx = getBoardContext(board.instanceId);
      const isWireableExternalPin = !ctx.isFpga
        ? !isMomentaryButtonPin(pinName) && pinName !== 'PWR_SW'
        : isPmodPin(pinName);

      if (isWireableExternalPin) {
        const pt = getPinStageCoords(board.instanceId, pinName);
        const ep: WireEndpoint = { kind: 'board_pin', boardId: board.instanceId, pinName };
        setSelectedSignal(pinName);
        if (pendingWireStart) {
          connectWireEndpoints(pendingWireStart.endpoint, ep);
        } else {
          if (toolMode !== 'wire') {
            wireAutoStartedFromSelectRef.current = true;
            setToolMode('wire');
          }
          setPendingWireStart({ endpoint: ep, x: pt.x, y: pt.y, label: getEndpointLabel(ep) });
          setCursorSvgPos(pt);
          setSnappedWireTarget(null);
          try {
            containerRef.current?.setPointerCapture(e.pointerId);
          } catch {
            // Ignore
          }
        }
        return;
      }

      if (toolMode === 'wire') {
        return;
      }

      if (isMomentaryButtonPin(pinName)) {
        handlePressBoardButton(board.instanceId, pinName, true);
        return;
      }

      setSelectedSignal(pinName);
      if (pinName === 'PWR_SW' || pinName.startsWith('SW') || isPmodPin(pinName) || !ctx.isFpga) {
        void handleToggleInput(pinName, board.instanceId);
      }
      return;
    }

    // Drag board using frozen screen-to-world delta (zero jumping or rubber-banding)
    if (toolMode === 'wire') return;
    if (e.button === 0 || e.pointerType === 'touch') {
      e.stopPropagation();
      draggingBoardRef.current = {
        instanceId: board.instanceId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: board.x,
        origY: board.y,
        curX: board.x,
        curY: board.y,
        zoom: cameraRef.current.zoom,
        moved: false,
      };
      try {
        containerRef.current?.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
  };

  const handleCanvasPointerDown = (e: React.PointerEvent) => {
    const targetEl = e.target as Element;

    // Two-finger touch pinch-to-zoom initialization
    if (registerTouchPointer(e)) {
      return;
    }

    if (e.button === 2) {
      if (pendingWireStart) {
        e.preventDefault();
        setPendingWireStart(null);
        setCursorSvgPos(null);
        setSnappedWireTarget(null);
        if (wireAutoStartedFromSelectRef.current) {
          wireAutoStartedFromSelectRef.current = false;
          setToolMode('select');
        }
      }
      return;
    }

    const forcePan = e.button === 1 || (e.button === 0 && (isSpacePressedRef.current || toolMode === 'pan'));
    if (forcePan || targetEl === containerRef.current || targetEl.classList?.contains('twin-stage-backdrop')) {
      if (!forcePan) {
        if (pendingWireStart) {
          setPendingWireStart(null);
          setCursorSvgPos(null);
          setSnappedWireTarget(null);
          if (wireAutoStartedFromSelectRef.current) {
            wireAutoStartedFromSelectRef.current = false;
            setToolMode('select');
          }
        } else {
          setSelectedModuleId(null);
          setSelectedWireId(null);
        }
      }
      if (e.button === 0 || e.button === 1 || e.pointerType === 'touch') {
        isPanning.current = true;
        panStartRef.current = {
          startClientX: e.clientX,
          startClientY: e.clientY,
          origPanX: cameraRef.current.panX,
          origPanY: cameraRef.current.panY,
        };
        try {
          containerRef.current?.setPointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
      }
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch' && activeTouchesRef.current.has(e.pointerId)) {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchesRef.current.size === 2 && pinchStateRef.current && containerRef.current) {
        const pts = Array.from(activeTouchesRef.current.values());
        const rect = containerRef.current.getBoundingClientRect();
        const curDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const curMidX = (pts[0].x + pts[1].x) / 2 - rect.left;
        const curMidY = (pts[0].y + pts[1].y) / 2 - rect.top;
        const p = pinchStateRef.current;
        setCamera(zoomByPinch(p.startCamera, p.startDist, curDist, p.startMidX, p.startMidY, curMidX, curMidY));
        return;
      }
    }

    if (pendingWireStart) {
      const stagePt = clientToBenchCoords(e.clientX, e.clientY);
      const near = findNearestWireableTarget(stagePt, e.pointerType === 'touch' ? 30 : 22, pendingWireStart.endpoint);
      setCursorSvgPos(near ? { x: near.x, y: near.y } : stagePt);
      setSnappedWireTarget(near ? { x: near.x, y: near.y } : null);
      return;
    }

    if (wireEditDragRef.current) {
      const wd = wireEditDragRef.current;
      const worldPt = clientToBenchCoords(e.clientX, e.clientY);
      if (!wd.hasMoved && Math.hypot(worldPt.x - wd.startWorld.x, worldPt.y - wd.startWorld.y) < 3) {
        return;
      }
      if (!wd.hasMoved) {
        pushHistorySnapshot(placedBoards, modules, wires);
        wd.hasMoved = true;
      }
      const nextBends =
        wd.mode === 'corner'
          ? computeMovedCornerBendPoints(wd.polySnapshot, wd.index, worldPt)
          : computeMovedSegmentBendPoints(wd.polySnapshot, wd.index, worldPt);
      setWires((prev) => prev.map((w) => (w.id === wd.wireId ? { ...w, bendPoints: nextBends } : w)));
      return;
    }

    if (draggingModuleRef.current) {
      const d = draggingModuleRef.current;
      const nx = Math.round(d.origX + (e.clientX - d.startClientX) / d.zoom);
      const ny = Math.round(d.origY + (e.clientY - d.startClientY) / d.zoom);
      d.curX = nx;
      d.curY = ny;
      if (!d.moved && Math.hypot(nx - d.origX, ny - d.origY) > 3) {
        pushHistorySnapshot(placedBoards, modules, wires);
        d.moved = true;
        setWires((prev) => prev.map((w) => (wireTouchesModule(w, d.id) ? { ...w, bendPoints: [] } : w)));
      }
      setModules((prev) => prev.map((m) => (m.id === d.id ? { ...m, x: nx, y: ny } : m)));
      return;
    }

    if (draggingBoardRef.current) {
      const d = draggingBoardRef.current;
      const nx = Math.round(d.origX + (e.clientX - d.startClientX) / d.zoom);
      const ny = Math.round(d.origY + (e.clientY - d.startClientY) / d.zoom);
      d.curX = nx;
      d.curY = ny;
      if (!d.moved && Math.hypot(nx - d.origX, ny - d.origY) > 3) {
        pushHistorySnapshot(placedBoards, modules, wires);
        d.moved = true;
        const defId = placedBoards[0]?.instanceId;
        setWires((prev) => prev.map((w) => (wireTouchesBoard(w, d.instanceId, defId) ? { ...w, bendPoints: [] } : w)));
      }
      setPlacedBoards((prev) =>
        prev.map((b) => (b.instanceId === d.instanceId ? { ...b, x: nx, y: ny } : b))
      );
      return;
    }

    if (!isPanning.current) return;
    const p = panStartRef.current;
    setCamera((prev) => ({
      ...prev,
      panX: p.origPanX + (e.clientX - p.startClientX),
      panY: p.origPanY + (e.clientY - p.startClientY),
    }));
  };

  const handleCanvasPointerUp = (e: React.PointerEvent) => {
    const wireTargetTap = wireDropTargetPointerRef.current === e.pointerId;
    if (wireTargetTap) wireDropTargetPointerRef.current = null;

    if (e.pointerType === 'touch') {
      activeTouchesRef.current.delete(e.pointerId);
      if (activeTouchesRef.current.size < 2) {
        pinchStateRef.current = null;
      }
    }

    if (e.type === 'pointercancel') {
      setPendingWireStart(null);
      setCursorSvgPos(null);
      setSnappedWireTarget(null);
      if (wireAutoStartedFromSelectRef.current) {
        wireAutoStartedFromSelectRef.current = false;
        setToolMode('select');
      }
    } else if (pendingWireStart) {
      const dropPt = clientToBenchCoords(e.clientX, e.clientY);
      const dragDist = Math.hypot(dropPt.x - pendingWireStart.x, dropPt.y - pendingWireStart.y);
      if (dragDist >= 8) {
        const near = findNearestWireableTarget(dropPt, e.pointerType === 'touch' ? 32 : 24, pendingWireStart.endpoint);
        if (near) {
          if (near.kind === 'pin') {
            connectWireEndpoints(pendingWireStart.endpoint, near.ep);
          } else {
            connectWireToSegment(pendingWireStart.endpoint, near);
          }
        } else if (wireAutoStartedFromSelectRef.current && dragDist > 26) {
          setPendingWireStart(null);
          setCursorSvgPos(null);
          setSnappedWireTarget(null);
          wireAutoStartedFromSelectRef.current = false;
          setToolMode('select');
        }
      } else if (wireTargetTap) {
        const near = findNearestWireableTarget(
          dropPt,
          e.pointerType === 'touch' ? 30 : 22,
          pendingWireStart.endpoint
        );
        if (near?.kind === 'pin') {
          connectWireEndpoints(pendingWireStart.endpoint, near.ep);
        } else if (near?.kind === 'wire') {
          connectWireToSegment(pendingWireStart.endpoint, near);
        }
      }
    }

    const movedMod = draggingModuleRef.current?.moved ? { ...draggingModuleRef.current } : null;
    const movedBrd = draggingBoardRef.current?.moved ? { ...draggingBoardRef.current } : null;
    const hadMovedItem = Boolean(movedMod || movedBrd);
    isPanning.current = false;
    draggingModuleRef.current = null;
    draggingBoardRef.current = null;
    wireEditDragRef.current = null;
    try {
      containerRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    if (hadMovedItem && wires.length > 0) {
      const latestModules = movedMod
        ? modules.map((m) => (m.id === movedMod.id ? { ...m, x: movedMod.curX, y: movedMod.curY } : m))
        : modules;
      const latestBoards = movedBrd
        ? placedBoards.map((b) =>
            b.instanceId === movedBrd.instanceId ? { ...b, x: movedBrd.curX, y: movedBrd.curY } : b
          )
        : placedBoards;
      const boardInputs = latestBoards.map((b) => {
        const d = getBoardDimensions(b.boardKey);
        return { instanceId: b.instanceId, boardKey: b.boardKey, x: b.x, y: b.y, width: d.width, height: d.height };
      });
      setWires((prev) =>
        routeAllDigitalTwinWires(
          prev,
          latestModules,
          boardInputs,
          resolveBoardPinStageForLayout,
          activeBoard?.instanceId || latestBoards[0]?.instanceId || 'b1'
        )
      );
    }
  };

  // Real-time SVG DOM synchronization across ALL placed Digital Twin boards
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;

    placedBoards.forEach((board) => {
      const boardContainer = stageEl.querySelector(`[data-twin-board-id="${CSS.escape(board.instanceId)}"]`);
      if (!boardContainer) return;

      const prefix = board.instanceId;
      const gid = sanitizeSvgId(prefix);
      const glowFilter = `url(#${gid}-glow)`;
      const bloomFilter = `url(#${gid}-led-bloom)`;
      const ctx = getBoardContext(board.instanceId);
      const isBoardSelected = selectedBoardId === board.instanceId;

      boardContainer.querySelectorAll('.twin-label').forEach((el) => {
        (el as SVGElement).style.display = showLabels ? 'block' : 'none';
        if (ctx.isFpga) {
          (el as SVGElement).style.fill = '';
          (el as SVGElement).style.filter = '';
        }
      });

      if (isBoardSelected && selectedSignal && showLabels) {
        const label = boardContainer.querySelector(`#${CSS.escape(prefix)}-label-${CSS.escape(selectedSignal)}`) as SVGElement | null;
        if (label) {
          label.style.fill = '#38bdf8';
          label.style.filter = 'drop-shadow(0 0 2.5px #0ea5e9)';
        }
      }

      const applyButtonVisual = (btnName: string, isPressed: boolean, defaultCap = '#52525b') => {
        const cap = boardContainer.querySelector(`#${CSS.escape(prefix)}-btn-cap-${btnName}`) as SVGElement | null;
        if (cap) {
          cap.style.transform = isPressed ? 'translateY(2.4px) scale(0.9)' : 'translateY(0px) scale(1)';
        }
        const handle = boardContainer.querySelector(`#${CSS.escape(prefix)}-btn-handle-${btnName}`) as SVGElement | null;
        if (handle) {
          if (!ctx.isFpga) {
            handle.style.filter = isPressed ? glowFilter : '';
          } else {
            handle.style.fill = isPressed ? '#38bdf8' : defaultCap;
            handle.style.filter = isPressed ? glowFilter : '';
          }
        }
      };

      if (!ctx.isFpga) {
        boardContainer.querySelectorAll('.twin-led').forEach((el) => {
          const svgEl = el as SVGElement;
          if (svgEl.classList.contains('twin-status-led')) return;
          const ledPrefix = `${prefix}-led-`;
          const pinName = el.id.startsWith(ledPrefix) ? el.id.slice(ledPrefix.length) : el.id;
          const info = getPinVoltageInfo(pinName, board.instanceId);
          if (!ctx.powerOn) {
            svgEl.style.fill = '#111827';
            svgEl.style.filter = '';
          } else if (GND_PINS.has(pinName)) {
            svgEl.style.fill = '#334155';
            svgEl.style.filter = '';
          } else if (POWER_RAILS.has(pinName)) {
            svgEl.style.fill = '#ef4444';
            svgEl.style.filter = glowFilter;
          } else if (info.high) {
            svgEl.style.fill = info.pwm !== undefined ? '#38bdf8' : '#22c55e';
            svgEl.style.filter = glowFilter;
          } else {
            svgEl.style.fill = '#1e293b';
            svgEl.style.filter = '';
          }
        });

        const s = (pin: string) => mcuPinStates[makePinStateKey(board.instanceId, pin)] === 1;
        const userPinTriggered =
          s('USER') ||
          s('D13') ||
          s('IO2') ||
          s('GP25') ||
          s('PC13') ||
          s('PD12') ||
          s('P1.0') ||
          s('RB0') ||
          Boolean(pressedBoardBtns[makePinStateKey(board.instanceId, 'USER')]) ||
          allLedsActive;

        const blinkOn = blinkActive && ctx.powerOn && blinkTick % 2 === 0;
        const statusMap: Record<string, boolean> = {
          PWR: ctx.powerOn,
          USER: ctx.powerOn && (userPinTriggered || blinkOn),
          TX: ctx.powerOn && blinkActive && blinkTick === 1,
          RX: ctx.powerOn && blinkActive && blinkTick === 3,
          LD3: ctx.powerOn && (allLedsActive || (blinkActive && blinkTick === 0)),
          LD5: ctx.powerOn && (allLedsActive || (blinkActive && blinkTick === 2)),
          LD6: ctx.powerOn && (allLedsActive || (blinkActive && blinkTick === 3)),
        };

        boardContainer.querySelectorAll('.twin-status-led').forEach((el) => {
          const svgEl = el as SVGElement;
          const ledPrefix = `${prefix}-led-`;
          const id = el.id.startsWith(ledPrefix) ? el.id.slice(ledPrefix.length) : el.id;
          const color = svgEl.getAttribute('data-color') || '#22c55e';
          const on = Boolean(statusMap[id]);
          svgEl.style.fill = on ? color : '#1e293b';
          svgEl.style.filter = on ? glowFilter : '';
        });

        MCU_BTNS.forEach((btnName) => {
          applyButtonVisual(btnName, Boolean(pressedBoardBtns[makePinStateKey(board.instanceId, btnName)]));
        });
        return;
      }

      // ─── FPGA Board (Basys 3 Artix-7) ───
      const pwrKnob = boardContainer.querySelector(`#${CSS.escape(prefix)}-pwr-switch-knob`) as SVGElement | null;
      if (pwrKnob) {
        pwrKnob.style.transform = ctx.powerOn ? 'translateX(0px)' : 'translateX(-19px)';
      }

      const pwrLed = boardContainer.querySelector(`#${CSS.escape(prefix)}-led-PWR`) as SVGElement | null;
      if (pwrLed) {
        pwrLed.style.fill = ctx.powerOn ? '#ef4444' : '#2a1215';
        pwrLed.style.filter = ctx.powerOn ? glowFilter : '';
      }

      const doneLed = boardContainer.querySelector(`#${CSS.escape(prefix)}-led-DONE`) as SVGElement | null;
      if (doneLed) {
        const doneLit = ctx.powerOn && (Boolean(sessionId) || walkActive || allLedsActive || swWord > 0 || isProgrammed);
        doneLed.style.fill = doneLit ? '#22c55e' : '#0b2214';
        doneLed.style.filter = doneLit ? glowFilter : '';
      }

      boardContainer.querySelectorAll('.twin-ext-pin').forEach((el) => {
        const svgEl = el as SVGElement;
        const extPrefix = `${prefix}-extpin-`;
        const pinName = el.id.startsWith(extPrefix) ? el.id.slice(extPrefix.length) : el.id;
        const kind = svgEl.getAttribute('data-kind');
        const info = getPinVoltageInfo(pinName, board.instanceId);
        if (!ctx.powerOn) {
          svgEl.style.fill = '#111827';
          svgEl.style.stroke = '#334155';
          svgEl.style.filter = '';
        } else if (kind === 'power') {
          svgEl.style.fill = '#ef4444';
          svgEl.style.stroke = '#fca5a5';
          svgEl.style.filter = glowFilter;
        } else if (kind === 'ground') {
          svgEl.style.fill = '#334155';
          svgEl.style.stroke = '#64748b';
          svgEl.style.filter = '';
        } else if (info.high) {
          svgEl.style.fill = info.pwm !== undefined ? '#38bdf8' : '#22c55e';
          svgEl.style.stroke = isBoardSelected && selectedSignal === pinName ? '#ffffff' : '#86efac';
          svgEl.style.filter = glowFilter;
        } else {
          svgEl.style.fill = '#1e293b';
          svgEl.style.stroke = isBoardSelected && selectedSignal === pinName ? '#38bdf8' : '#64748b';
          svgEl.style.filter = '';
        }
      });

      boardContainer.querySelectorAll('.twin-led').forEach((el) => {
        const ledPrefix = `${prefix}-led-`;
        const pinName = el.id.startsWith(ledPrefix) ? el.id.slice(ledPrefix.length) : el.id;
        const bit = Number(pinName.slice(2));
        const signalKey = findSessionSignal(pinName, outputs);
        const outActive = walkActive ? bit === walkBit : allLedsActive ? true : signalKey ? outputs[signalKey] === 1 : false;
        const isActive = ctx.powerOn && outActive;
        const led = el as SVGElement;
        led.style.fill = isActive ? '#4ade80' : '#13251a';
        led.style.filter = isActive ? bloomFilter : '';
      });

      boardContainer.querySelectorAll('.twin-switch').forEach((el) => {
        const swPrefix = `${prefix}-switch-`;
        const pinName = el.id.startsWith(swPrefix) ? el.id.slice(swPrefix.length) : el.id;
        const signalKey = findSessionSignal(pinName, inputs);
        const isActive = signalKey ? inputs[signalKey] === 1 : false;

        const handle = boardContainer.querySelector(`#${CSS.escape(prefix)}-switch-handle-${pinName}`) as SVGElement | null;
        if (handle) handle.style.transform = isActive ? 'translateY(-22px)' : 'translateY(0px)';
        const ind = boardContainer.querySelector(`#${CSS.escape(prefix)}-switch-ind-${pinName}`) as SVGElement | null;
        if (ind) ind.style.fill = isActive && ctx.powerOn ? '#22c55e' : isActive ? '#14532d' : '#0b1f14';
        const label = boardContainer.querySelector(`#${CSS.escape(prefix)}-label-${pinName}`) as SVGElement | null;
        if (label && !(isBoardSelected && selectedSignal === pinName)) {
          label.style.fill = isActive ? '#4ade80' : '#f1f5f9';
        }
      });

      FPGA_ALL_BTNS_UPPER.forEach((btnName) => {
        const signalKey = findSessionSignal(btnName, inputs);
        const isPressed =
          Boolean(pressedBoardBtns[makePinStateKey(board.instanceId, btnName)]) ||
          (signalKey ? inputs[signalKey] === 1 : false);
        applyButtonVisual(btnName, ctx.powerOn && isPressed, btnName === 'PROGB' ? '#334155' : '#52525b');
      });

      const displayVal = walkActive ? 1 << walkBit : allLedsActive ? 0xffff : swWord;
      const chars = [
        ((displayVal >> 12) & 0xf).toString(16),
        ((displayVal >> 8) & 0xf).toString(16),
        ((displayVal >> 4) & 0xf).toString(16),
        (displayVal & 0xf).toString(16),
      ];

      for (let d = 0; d < 4; d++) {
        const segConfig = SEGMENTS_MAP[chars[d]] || SEGMENTS_MAP[' '];
        ['a', 'b', 'c', 'd', 'e', 'f', 'g'].forEach((segName, idx) => {
          const segEl = boardContainer.querySelector(`#${CSS.escape(prefix)}-7seg-${d}-${segName}`) as SVGElement | null;
          if (segEl) {
            const isOn = ctx.powerOn && segConfig[idx] === 1;
            segEl.style.fill = isOn ? '#ff3b30' : '#261316';
            segEl.style.filter = isOn ? glowFilter : '';
          }
        });
      }
    });
  }, [
    placedBoards,
    selectedBoardId,
    getBoardContext,
    mcuPinStates,
    pressedBoardBtns,
    allLedsActive,
    walkActive,
    walkBit,
    blinkActive,
    blinkTick,
    inputs,
    outputs,
    swWord,
    selectedSignal,
    sessionId,
    isProgrammed,
    findSessionSignal,
    getPinVoltageInfo,
    showLabels,
  ]);

  const selectedPinSpec =
    activeBoard && selectedSignal ? getExternalPinSpec(boardFamily, selectedSignal, logicHighV) : null;
  const selectedPinInfo =
    activeBoard && selectedSignal ? getPinVoltageInfo(selectedSignal, activeBoard.instanceId) : null;
  const activePmod = BASYS3_PMOD_HEADERS.find((h) => h.id === activePmodId) || BASYS3_PMOD_HEADERS[0];

  const mcuPinList = useMemo(() => {
    const key =
      boardFamily === 'avr'
        ? 'uno'
        : boardFamily === '8051'
          ? 'mcs8051'
          : boardFamily === 'pic'
            ? 'pic16f877a'
            : boardFamily;
    return BOARD_PIN_MAPS[key] || [];
  }, [boardFamily]);

  const selectedModuleObj = modules.find((m) => m.id === selectedModuleId) || null;
  const selectedWireObj = wires.find((w) => w.id === selectedWireId) || null;
  const hexDisplay = `0x${swWord.toString(16).toUpperCase().padStart(4, '0')}`;
  const binGroups = [12, 8, 4, 0].map((shift) => ((swWord >> shift) & 0xf).toString(2).padStart(4, '0'));
  const isCanvasBlank = placedBoards.length === 0 && modules.length === 0;

  const filteredBoards = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    if (!q) return TWIN_BOARD_CATALOG;
    return TWIN_BOARD_CATALOG.filter(
      (b) => b.name.toLowerCase().includes(q) || b.shortName.toLowerCase().includes(q) || b.chip.toLowerCase().includes(q)
    );
  }, [librarySearch]);

  const filteredModules = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    if (!q) return TWIN_MODULE_TEMPLATES;
    return TWIN_MODULE_TEMPLATES.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.shortLabel.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q)
    );
  }, [librarySearch]);

  const startBottomResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    bottomResizeStartRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      height: bottomHeight,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // The pointer may already have been canceled by the browser.
    }
  };

  const moveBottomResize = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = bottomResizeStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    setBottomHeight(Math.max(130, Math.min(440, start.height - (e.clientY - start.startY))));
  };

  const endBottomResize = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = bottomResizeStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    bottomResizeStartRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // The pointer may already have been released.
    }
  };

  const startSideResize = (e: React.MouseEvent, side: 'left' | 'right') => {
    e.preventDefault();
    const startX = e.clientX;
    const currentWidth = side === 'left' ? leftSlideWidth : rightSlideWidth;
    const onMove = (moveEvent: MouseEvent) => {
      const direction = side === 'left' ? 1 : -1;
      const nextWidth = Math.max(220, Math.min(520, currentWidth + direction * (moveEvent.clientX - startX)));
      if (side === 'left') {
        setLeftSlideWidth(nextWidth);
      } else {
        setRightSlideWidth(nextWidth);
      }
    };
    attachResizeListeners(onMove);
  };

  // Component-specific Inspector Renderer (ONLY shows relevant settings for the selected module)
  const renderSelectedInspectorBody = () => {
    if (selectedWireObj) {
      const norm = normalizeWireEndpoints(selectedWireObj, modules, activeBoard?.instanceId || 'b1');
      const tel = solvedCircuit.wireTelemetry[selectedWireObj.id];
      return (
        <div className="flex flex-col gap-3">
          <div className="rounded-lg bg-[#0d1424] border border-[#1d2942] p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono font-bold text-cyan-300">
                {norm ? `${getEndpointLabel(norm.from)} → ${getEndpointLabel(norm.to)}` : 'Wire'}
              </span>
              <span className={`text-[11px] font-mono font-bold tabular-nums ${tel?.active ? 'text-emerald-400' : 'text-slate-400'}`}>
                {(tel?.volts ?? 0).toFixed(2)}V
              </span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              {EXTERNAL_WIRE_COLORS.map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() =>
                    setWires((prev) => prev.map((w) => (w.id === selectedWireObj.id ? { ...w, color: col } : w)))
                  }
                  aria-label={`Wire color ${col}`}
                  className={`w-6 h-6 rounded-md border cursor-pointer ${
                    selectedWireObj.color === col ? 'border-white scale-110' : 'border-slate-700'
                  }`}
                  style={{ backgroundColor: col }}
                />
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={handleDeleteSelected}
            className="h-9 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/45 text-rose-200 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Trash2 size={13} /> Delete Wire
          </button>
        </div>
      );
    }

    if (selectedModuleObj) {
      const reading = solvedCircuit.moduleReadings[selectedModuleObj.id];
      const pinDefs = getModulePinDefs(selectedModuleObj.type);
      const isSwitchable =
        selectedModuleObj.type === 'slide_switch' ||
        selectedModuleObj.type === 'dc_supply' ||
        selectedModuleObj.type === 'relay_spdt' ||
        selectedModuleObj.type === 'npn_switch' ||
        selectedModuleObj.type === 'buzzer';

      return (
        <div className="flex flex-col gap-3">
          <div className="rounded-lg bg-[#0d1424] border border-[#1d2942] p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {renderTemplateIcon(selectedModuleObj.type, 15)}
                <input
                  type="text"
                  aria-label="Module label"
                  value={selectedModuleObj.label}
                  onChange={(e) => {
                    const nextLabel = e.target.value;
                    setModules((prev) =>
                      prev.map((m) => (m.id === selectedModuleObj.id ? { ...m, label: nextLabel } : m))
                    );
                  }}
                  className="min-w-0 flex-1 bg-[#090f1d] border border-[#1b2740] focus:border-cyan-500/50 rounded px-2 py-0.5 text-[12px] font-mono font-bold text-white outline-none"
                />
              </div>
              <span
                className={`text-[10.5px] font-mono font-bold px-2 py-0.5 rounded border tabular-nums shrink-0 ${
                  reading?.overVoltage
                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                    : reading?.high
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#090f1d] border-slate-700 text-slate-400'
                }`}
              >
                {reading?.statusTag || 'OPEN'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5 pt-1 text-[10.5px] font-mono tabular-nums">
              <div className="rounded bg-[#090f1d] border border-[#182235] px-2 py-1">
                <div className="text-[9px] text-slate-500">VOLTS</div>
                <div className="text-sky-300 font-bold">{(reading?.volts ?? 0).toFixed(2)}V</div>
              </div>
              <div className="rounded bg-[#090f1d] border border-[#182235] px-2 py-1">
                <div className="text-[9px] text-slate-500">CURRENT</div>
                <div className="text-emerald-300 font-bold">{(reading?.currentMa ?? 0).toFixed(1)}mA</div>
              </div>
              <div className="rounded bg-[#090f1d] border border-[#182235] px-2 py-1">
                <div className="text-[9px] text-slate-500">POWER</div>
                <div className="text-amber-300 font-bold">{(reading?.powerMw ?? 0).toFixed(0)}mW</div>
              </div>
            </div>

            {/* Position X / Y (Move Numerically) */}
            <div className="grid grid-cols-2 gap-1.5 pt-0.5 text-[10.5px] font-mono tabular-nums">
              <label className="rounded bg-[#090f1d] border border-[#182235] px-2 py-1 flex items-center justify-between gap-1.5">
                <span className="text-[9px] text-slate-500">POS X</span>
                <input
                  type="number"
                  aria-label="Module X position"
                  value={Math.round(selectedModuleObj.x)}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (!Number.isFinite(val)) return;
                    setModules((prev) => prev.map((m) => (m.id === selectedModuleObj.id ? { ...m, x: Math.round(val) } : m)));
                    setWires((prev) => prev.map((w) => (wireTouchesModule(w, selectedModuleObj.id) ? { ...w, bendPoints: [] } : w)));
                  }}
                  className="w-14 bg-transparent text-right text-slate-100 font-bold outline-none"
                />
              </label>
              <label className="rounded bg-[#090f1d] border border-[#182235] px-2 py-1 flex items-center justify-between gap-1.5">
                <span className="text-[9px] text-slate-500">POS Y</span>
                <input
                  type="number"
                  aria-label="Module Y position"
                  value={Math.round(selectedModuleObj.y)}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (!Number.isFinite(val)) return;
                    setModules((prev) => prev.map((m) => (m.id === selectedModuleObj.id ? { ...m, y: Math.round(val) } : m)));
                    setWires((prev) => prev.map((w) => (wireTouchesModule(w, selectedModuleObj.id) ? { ...w, bendPoints: [] } : w)));
                  }}
                  className="w-14 bg-transparent text-right text-slate-100 font-bold outline-none"
                />
              </label>
            </div>

            {/* Pin Live Voltages */}
            <div className="grid grid-cols-2 gap-1 pt-1">
              {pinDefs.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    const pt = getModulePinCoords(selectedModuleObj, p.id);
                    const ep: WireEndpoint = { kind: 'module_pin', moduleId: selectedModuleObj.id, pinId: p.id };
                    setToolMode('wire');
                    setPendingWireStart({ endpoint: ep, x: pt.x, y: pt.y, label: `${selectedModuleObj.label}.${p.label}` });
                    setCursorSvgPos(pt);
                  }}
                  className="px-2 py-1 rounded bg-[#090f1d] hover:bg-[#131d34] border border-[#1b2740] flex items-center justify-between text-[10px] font-mono cursor-pointer tabular-nums"
                >
                  <span className="text-slate-300 font-bold">{p.label}</span>
                  <span className="text-sky-300">{(reading?.pinVoltages?.[p.id] ?? 0).toFixed(1)}V</span>
                </button>
              ))}
            </div>
          </div>

          {/* 1-Tap ON / OFF Actuator Switch */}
          {isSwitchable && (
            <button
              type="button"
              onClick={() => {
                setModules((prev) =>
                  prev.map((m) =>
                    m.id === selectedModuleObj.id
                      ? { ...m, on: m.type === 'dc_supply' ? m.on === false : !m.on }
                      : m
                  )
                );
              }}
              className={`h-9 rounded-lg border text-[11.5px] font-bold flex items-center justify-center gap-2 cursor-pointer ${
                (selectedModuleObj.type === 'dc_supply' ? selectedModuleObj.on !== false : selectedModuleObj.on)
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                  : 'bg-[#0d1424] border-slate-700 text-slate-300'
              }`}
            >
              <Power size={14} />
              <span>
                {selectedModuleObj.type === 'relay_spdt'
                  ? selectedModuleObj.on
                    ? 'Manual Coil: ON (COM→NO)'
                    : 'Manual Coil: AUTO/OFF'
                  : selectedModuleObj.type === 'npn_switch'
                    ? selectedModuleObj.on
                      ? 'Base Bias Override: ON'
                      : 'Base Bias: AUTO (PIN B)'
                    : selectedModuleObj.type === 'buzzer'
                      ? selectedModuleObj.on
                        ? 'Test Tone: ON'
                        : 'Test Tone: OFF (Signal Driven)'
                      : (selectedModuleObj.type === 'dc_supply' ? selectedModuleObj.on !== false : selectedModuleObj.on)
                        ? 'State: ON (Tap to Turn OFF)'
                        : 'State: OFF (Tap to Turn ON)'}
              </span>
            </button>
          )}

          {selectedModuleObj.type === 'push_button' && (
            <button
              type="button"
              onPointerDown={() =>
                setModules((prev) => prev.map((m) => (m.id === selectedModuleObj.id ? { ...m, pressed: true } : m)))
              }
              onPointerUp={() =>
                setModules((prev) => prev.map((m) => (m.id === selectedModuleObj.id ? { ...m, pressed: false } : m)))
              }
              onPointerLeave={() =>
                setModules((prev) => prev.map((m) => (m.id === selectedModuleObj.id && m.pressed ? { ...m, pressed: false } : m)))
              }
              onPointerCancel={() =>
                setModules((prev) => prev.map((m) => (m.id === selectedModuleObj.id && m.pressed ? { ...m, pressed: false } : m)))
              }
              className={`h-9 rounded-lg border text-[11.5px] font-bold cursor-pointer ${
                selectedModuleObj.pressed
                  ? 'bg-sky-500/25 border-sky-400 text-white'
                  : 'bg-[#0d1424] border-slate-700 text-slate-200'
              }`}
            >
              Hold to Press
            </button>
          )}

          {/* Type-Specific Settings ONLY */}
          {selectedModuleObj.type === 'dc_supply' && (
            <div className="grid grid-cols-4 gap-1.5">
              {[3.3, 5, 9, 12].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() =>
                    setModules((prev) => prev.map((m) => (m.id === selectedModuleObj.id ? { ...m, supplyVolts: v } : m)))
                  }
                  className={`h-8 rounded border text-[10.5px] font-mono font-bold cursor-pointer tabular-nums ${
                    (selectedModuleObj.supplyVolts ?? 5) === v
                      ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                      : 'bg-[#090f1d] border-slate-800 text-slate-400'
                  }`}
                >
                  {v}V
                </button>
              ))}
            </div>
          )}

          {selectedModuleObj.type === 'relay_spdt' && (
            <div className="grid grid-cols-3 gap-1.5">
              {[3.3, 5, 12].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() =>
                    setModules((prev) => prev.map((m) => (m.id === selectedModuleObj.id ? { ...m, coilVolts: v } : m)))
                  }
                  className={`h-8 rounded border text-[10.5px] font-mono font-bold cursor-pointer tabular-nums ${
                    (selectedModuleObj.coilVolts ?? 5) === v
                      ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                      : 'bg-[#090f1d] border-slate-800 text-slate-400'
                  }`}
                >
                  {v}V Coil
                </button>
              ))}
            </div>
          )}

          {(selectedModuleObj.type === 'dc_motor' || selectedModuleObj.type === 'lamp') && (
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between text-[10.5px] font-mono text-slate-400 tabular-nums">
                <span>{selectedModuleObj.type === 'dc_motor' ? 'Motor Rated V' : 'Lamp Rated V'}</span>
                <span className="text-sky-300 font-bold">
                  {selectedModuleObj.ratedVolts ?? 12}V
                  {selectedModuleObj.type === 'dc_motor' && reading?.high ? ` · ${reading.spinDirection || 'CW'}` : ''}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {(selectedModuleObj.type === 'dc_motor' ? [3.3, 5, 9, 12] : [3.3, 5, 12, 24]).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() =>
                      setModules((prev) => prev.map((m) => (m.id === selectedModuleObj.id ? { ...m, ratedVolts: v } : m)))
                    }
                    className={`h-7 rounded border text-[10px] font-mono font-bold cursor-pointer tabular-nums ${
                      (selectedModuleObj.ratedVolts ?? 12) === v
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                        : 'bg-[#090f1d] border-slate-800 text-slate-400'
                    }`}
                  >
                    {v}V
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedModuleObj.type === 'servo_motor' && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[10.5px] font-mono text-slate-400 tabular-nums">
                <span>Horn Angle</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-indigo-300 font-bold">{reading?.servoAngleDeg ?? 90}°</span>
                  {typeof selectedModuleObj.testAngleDeg === 'number' && (
                    <button
                      type="button"
                      onClick={() =>
                        setModules((prev) =>
                          prev.map((m) => (m.id === selectedModuleObj.id ? { ...m, testAngleDeg: null } : m))
                        )
                      }
                      className="px-1.5 py-0.5 rounded bg-[#090f1d] border border-slate-700 text-[9px] text-slate-300 hover:text-white cursor-pointer"
                    >
                      PWM Auto
                    </button>
                  )}
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={180}
                step={5}
                value={reading?.servoAngleDeg ?? 90}
                onChange={(e) => {
                  const deg = Number(e.target.value);
                  setModules((prev) =>
                    prev.map((m) => (m.id === selectedModuleObj.id ? { ...m, testAngleDeg: deg } : m))
                  );
                }}
                className="w-full accent-indigo-400 h-1.5 cursor-pointer"
              />
            </div>
          )}

          {selectedModuleObj.type === 'buzzer' && (
            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-[10.5px] font-mono text-slate-400 tabular-nums">
                <span>Tone Frequency</span>
                <span className="text-violet-300 font-bold">{selectedModuleObj.buzzerHz ?? 2400} Hz</span>
              </div>
              <input
                type="range"
                min={400}
                max={4000}
                step={100}
                value={selectedModuleObj.buzzerHz ?? 2400}
                onChange={(e) => {
                  const hz = Number(e.target.value);
                  setModules((prev) =>
                    prev.map((m) => (m.id === selectedModuleObj.id ? { ...m, buzzerHz: hz } : m))
                  );
                }}
                className="w-full accent-violet-400 h-1.5 cursor-pointer"
              />
            </div>
          )}

          {selectedModuleObj.type === 'led' && (
            <div className="grid grid-cols-4 gap-1.5">
              {(['green', 'red', 'amber', 'blue'] as TwinLedColor[]).map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() =>
                    setModules((prev) => prev.map((m) => (m.id === selectedModuleObj.id ? { ...m, ledColor: col } : m)))
                  }
                  className={`h-8 rounded border text-[10px] font-mono uppercase cursor-pointer ${
                    (selectedModuleObj.ledColor || 'green') === col
                      ? 'bg-slate-800 border-sky-400 text-white'
                      : 'bg-[#090f1d] border-slate-800 text-slate-400'
                  }`}
                >
                  {col}
                </button>
              ))}
            </div>
          )}

          {selectedModuleObj.type === 'potentiometer' && (
            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-[10.5px] font-mono text-slate-400 tabular-nums">
                <span>Wiper Position</span>
                <span className="text-amber-300 font-bold">{selectedModuleObj.potPercent ?? 50}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={selectedModuleObj.potPercent ?? 50}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setModules((prev) => prev.map((m) => (m.id === selectedModuleObj.id ? { ...m, potPercent: v } : m)));
                }}
                className="w-full accent-amber-400 h-1.5 cursor-pointer"
              />
            </div>
          )}

          {selectedModuleObj.type === 'ultrasonic' && (
            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-[10.5px] font-mono text-slate-400 tabular-nums">
                <span>Distance Target</span>
                <span className="text-teal-300 font-bold">{selectedModuleObj.distanceCm ?? 45} cm</span>
              </div>
              <input
                type="range"
                min={2}
                max={400}
                step={1}
                value={selectedModuleObj.distanceCm ?? 45}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setModules((prev) => prev.map((m) => (m.id === selectedModuleObj.id ? { ...m, distanceCm: v } : m)));
                }}
                className="w-full accent-teal-400 h-1.5 cursor-pointer"
              />
            </div>
          )}

          {selectedModuleObj.type === 'dht11' && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-[10.5px] font-mono text-slate-400 tabular-nums">
                  <span>Temperature</span>
                  <span className="text-orange-300 font-bold">{selectedModuleObj.tempC ?? 25} °C</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={60}
                  step={1}
                  value={selectedModuleObj.tempC ?? 25}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setModules((prev) => prev.map((m) => (m.id === selectedModuleObj.id ? { ...m, tempC: v } : m)));
                  }}
                  className="w-full accent-orange-400 h-1.5 cursor-pointer"
                />
              </div>
              <div className="flex flex-col gap-1">
                <div className="flex justify-between text-[10.5px] font-mono text-slate-400 tabular-nums">
                  <span>Humidity</span>
                  <span className="text-sky-300 font-bold">{selectedModuleObj.humidityPct ?? 52} %RH</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={95}
                  step={1}
                  value={selectedModuleObj.humidityPct ?? 52}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setModules((prev) => prev.map((m) => (m.id === selectedModuleObj.id ? { ...m, humidityPct: v } : m)));
                  }}
                  className="w-full accent-sky-400 h-1.5 cursor-pointer"
                />
              </div>
            </div>
          )}

          {selectedModuleObj.type === 'resistor' && (
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-4 gap-1.5">
                {[100, 220, 470, 1000, 2200, 4700, 10000].map((ohm) => (
                  <button
                    key={ohm}
                    type="button"
                    onClick={() =>
                      setModules((prev) => prev.map((m) => (m.id === selectedModuleObj.id ? { ...m, resistanceOhm: ohm } : m)))
                    }
                    className={`h-7 rounded border text-[9.5px] font-mono cursor-pointer tabular-nums ${
                      (selectedModuleObj.resistanceOhm ?? 220) === ohm
                        ? 'bg-slate-800 border-amber-400 text-amber-200'
                        : 'bg-[#090f1d] border-slate-800 text-slate-400'
                    }`}
                  >
                    {ohm >= 1000 ? `${ohm / 1000}kΩ` : `${ohm}Ω`}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <label className="text-[10px] font-mono text-slate-400 shrink-0">Custom (Ω)</label>
                <input
                  type="number"
                  min={1}
                  max={10000000}
                  value={selectedModuleObj.resistanceOhm ?? 220}
                  onChange={(e) => {
                    const val = Math.max(1, Number(e.target.value) || 220);
                    setModules((prev) =>
                      prev.map((m) => (m.id === selectedModuleObj.id ? { ...m, resistanceOhm: val } : m))
                    );
                  }}
                  className="flex-1 min-w-0 bg-[#090f1d] border border-slate-700 focus:border-amber-400 rounded px-2 py-1 text-[11px] font-mono text-slate-100 tabular-nums outline-none"
                />
                <span className="text-[10px] font-mono text-amber-300 font-bold tabular-nums shrink-0">
                  {formatTwinResistance(selectedModuleObj.resistanceOhm ?? 220)}
                </span>
              </div>
            </div>
          )}

          {selectedModuleObj.type === 'capacitor' && (
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-5 gap-1">
                {[0.1, 10, 100, 470, 1000].map((uf) => (
                  <button
                    key={uf}
                    type="button"
                    onClick={() =>
                      setModules((prev) => prev.map((m) => (m.id === selectedModuleObj.id ? { ...m, capacitanceUf: uf } : m)))
                    }
                    className={`h-7 rounded border text-[9.5px] font-mono cursor-pointer tabular-nums ${
                      (selectedModuleObj.capacitanceUf ?? 100) === uf
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                        : 'bg-[#090f1d] border-slate-800 text-slate-400'
                    }`}
                  >
                    {formatTwinCapacitance(uf)}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <label className="text-[10px] font-mono text-slate-400 shrink-0">Value (µF)</label>
                <input
                  type="number"
                  min={0.001}
                  step={0.1}
                  value={selectedModuleObj.capacitanceUf ?? 100}
                  onChange={(e) => {
                    const val = Math.max(0.001, Number(e.target.value) || 100);
                    setModules((prev) =>
                      prev.map((m) => (m.id === selectedModuleObj.id ? { ...m, capacitanceUf: val } : m))
                    );
                  }}
                  className="flex-1 min-w-0 bg-[#090f1d] border border-slate-700 focus:border-sky-400 rounded px-2 py-1 text-[11px] font-mono text-slate-100 tabular-nums outline-none"
                />
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleDeleteSelected}
            className="h-8 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/45 text-rose-200 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Trash2 size={13} /> Delete Component
          </button>
        </div>
      );
    }

    if (activeBoard && selectedSignal && selectedPinSpec && selectedPinInfo) {
      return (
        <div className="flex flex-col gap-3">
          <div className="rounded-lg bg-[#0d1424] border border-[#1d2942] p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Zap size={13} className={selectedPinInfo.high ? 'text-emerald-400 shrink-0' : 'text-slate-500 shrink-0'} />
                <span className="text-[12px] font-mono font-bold text-white truncate">
                  {placedBoards.length > 1 ? `${activeBoard.label} · ${selectedPinSpec.label}` : selectedPinSpec.label}
                </span>
              </div>
              <span className={`text-[11px] font-mono font-bold tabular-nums ${selectedPinInfo.high ? 'text-emerald-400' : 'text-slate-400'}`}>
                {selectedPinInfo.volts.toFixed(2)}V · {selectedPinInfo.tag}
              </span>
            </div>
            <div className="text-[10.5px] font-mono text-slate-400">
              {selectedPinSpec.capabilities.join(' · ')}
            </div>
            {selectedPinSpec.kind !== 'ground' && selectedPinSpec.kind !== 'power' && (
              <div className="flex items-center gap-1.5 pt-1">
                {isMomentaryButtonPin(selectedPinSpec.id) ? (
                  <button
                    type="button"
                    disabled={!powerOn}
                    onPointerDown={() => handlePressBoardButton(activeBoard.instanceId, selectedPinSpec.id, true)}
                    onPointerUp={() => handlePressBoardButton(activeBoard.instanceId, selectedPinSpec.id, false)}
                    className="flex-1 h-8 rounded border bg-[#0f172a] border-slate-700 text-slate-200 text-[10.5px] font-mono font-bold cursor-pointer"
                  >
                    Hold ({selectedPinSpec.id})
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!powerOn}
                    onClick={() => void handleToggleInput(selectedPinSpec.id, activeBoard.instanceId)}
                    className={`flex-1 h-8 rounded border text-[10.5px] font-mono font-bold cursor-pointer ${
                      selectedPinInfo.high
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                        : 'bg-[#0f172a] border-slate-700 text-slate-300'
                    }`}
                  >
                    {selectedPinInfo.high ? 'Tap → OFF (0V)' : `Tap → ON (${selectedPinSpec.railVolts.toFixed(1)}V)`}
                  </button>
                )}
                {(!isActiveBoardFpga || isPmodPin(selectedPinSpec.id)) && (
                  <button
                    type="button"
                    onClick={() => {
                      const pt = getPinStageCoords(activeBoard.instanceId, selectedPinSpec.id);
                      const ep: WireEndpoint = {
                        kind: 'board_pin',
                        boardId: activeBoard.instanceId,
                        pinName: selectedPinSpec.id,
                      };
                      setToolMode('wire');
                      setPendingWireStart({ endpoint: ep, x: pt.x, y: pt.y, label: getEndpointLabel(ep) });
                      setCursorSvgPos(pt);
                    }}
                    className="h-8 px-2.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/45 text-emerald-200 text-[10.5px] font-mono font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Cable size={12} /> Wire
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="rounded-lg bg-[#0b101d] border border-[#1a2338] p-4 text-center flex flex-col items-center gap-1.5 text-[11px] text-slate-400">
        <Crosshair size={18} className="text-slate-600" />
        <span>Tap or double-tap any board pin, component, or wire to inspect live voltage &amp; settings.</span>
      </div>
    );
  };

  return (
    <div className="w-full h-full bg-[#060a13] flex flex-col relative overflow-hidden text-slate-200 select-none">
      {/* Top Row: Left Inner Slide | Center Single-Window Canvas | Right Inner Slide */}
      <div className="flex-1 flex flex-row min-h-0 relative overflow-hidden">
        {/* LEFT INNER SLIDE: Boards & Real-World Hardware Library */}
        {isLeftSlideOpen && (
          <>
            <div
              className="md:hidden fixed inset-0 bg-slate-950/60 z-30"
              onClick={() => setIsLeftSlideOpen(false)}
              aria-hidden="true"
            />
            <aside
              data-testid="twin-left-slide"
              className="absolute md:relative inset-y-0 left-0 z-40 md:z-10 max-w-[88vw] h-full bg-[#090e1a] border-r border-[#1d2840] flex flex-col shrink-0 shadow-2xl md:shadow-none"
              style={{ width: leftSlideWidth }}
            >
              <div
                onMouseDown={(e) => startSideResize(e, 'left')}
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize components sidebar"
                className="hidden md:block absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-emerald-400/60 z-20"
              />
              <div className="h-10 px-3 border-b border-[#182235] flex items-center justify-between gap-2 shrink-0 bg-[#0b111e]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Plus size={14} className="text-emerald-400 shrink-0" />
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-100 truncate">
                    Components
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsLeftSlideOpen(false)}
                  aria-label="Close parts library"
                  className="w-9 h-9 md:w-7 md:h-7 rounded-lg hover:bg-[#19233a] text-slate-400 hover:text-white flex items-center justify-center bg-transparent border-none cursor-pointer shrink-0"
                >
                  <X size={14} />
                </button>
              </div>

              {/* Search & Filter */}
              <div className="p-2.5 border-b border-[#182235] flex flex-col gap-2 shrink-0 bg-[#080c17]">
                <div className="h-8 px-2.5 rounded-lg bg-[#0d1424] border border-[#1d2942] flex items-center gap-2">
                  <Search size={12} className="text-slate-500 shrink-0" />
                  <input
                    type="text"
                    placeholder="Search relay, board, motor..."
                    value={librarySearch}
                    onChange={(e) => setLibrarySearch(e.target.value)}
                    className="w-full bg-transparent border-none outline-none text-[11px] text-slate-100 placeholder:text-slate-500"
                  />
                </div>
                <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#060a13] border border-[#182235]">
                  {(['all', 'parts', 'boards'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setLibraryFilter(f)}
                      className={`h-7 md:h-6 rounded-md text-[10px] font-bold uppercase tracking-wider cursor-pointer border-none ${
                        libraryFilter === f ? 'bg-[#162038] text-cyan-300' : 'bg-transparent text-slate-400 hover:text-white'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-3 scrollbar-thin">
                {(libraryFilter === 'all' || libraryFilter === 'parts') &&
                  TWIN_MODULE_CATEGORIES.map((category) => {
                    const items = filteredModules.filter((m) => m.category === category);
                    if (items.length === 0) return null;
                    return (
                      <div key={category} className="flex flex-col gap-1.5">
                        <span className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-slate-400 px-1">
                          {category}
                        </span>
                        <div className="grid grid-cols-2 gap-1.5">
                          {items.map((tpl) => (
                            <button
                              key={tpl.type}
                              type="button"
                              onClick={() => handleAddExternalModule(tpl.type)}
                              title={tpl.description}
                              className="group px-2 py-2.5 rounded-lg bg-[#0d1424] hover:bg-[#142038] border border-[#1d2942] hover:border-emerald-400/50 flex flex-col items-center justify-center gap-1.5 text-center transition-colors cursor-pointer min-h-[68px]"
                            >
                              <span className="w-8 h-8 rounded-lg bg-[#090e1a] border border-[#1b2740] group-hover:border-emerald-400/35 flex items-center justify-center shrink-0">
                                {renderTemplateIcon(tpl.type, 16)}
                              </span>
                              <span className="w-full text-[10.5px] font-semibold text-slate-100 group-hover:text-white leading-tight line-clamp-2">
                                {tpl.name.replace('1-Ch ', '').replace('External ', '').replace('Indicator ', '')}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}

                {(libraryFilter === 'all' || libraryFilter === 'boards') && filteredBoards.length > 0 && (
                  <div className="flex flex-col gap-1.5 pt-1 border-t border-[#182235]">
                    <span className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-cyan-400 px-1">
                      Digital Twin Boards
                    </span>
                    <div className="grid grid-cols-1 gap-1.5">
                      {filteredBoards.map((entry) => (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => handleAddDigitalTwinBoard(entry.id)}
                          className="w-full px-2.5 py-2 rounded-lg bg-[#0d1424] hover:bg-[#152038] border border-[#1d2942] hover:border-cyan-400/50 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer min-h-[40px]"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: entry.accentHex }} />
                            <div className="flex flex-col min-w-0">
                              <span className="text-[11px] font-semibold text-white truncate">{entry.shortName}</span>
                              <span className="text-[9.5px] font-mono text-slate-400 truncate">
                                {entry.chip} · {entry.voltage}
                              </span>
                            </div>
                          </div>
                          <Plus size={13} className="text-cyan-300 shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </aside>
          </>
        )}

        {/* CENTER SINGLE-WINDOW CANVAS */}
        <div
          ref={containerRef}
          className={`flex-1 min-w-0 min-h-0 relative overflow-hidden touch-none twin-stage-backdrop bg-[radial-gradient(ellipse_at_center,_#0d1526_0%,_#060a13_74%)] ${
            isSpacePressed || toolMode === 'pan'
              ? 'cursor-grab active:cursor-grabbing'
              : toolMode === 'wire'
                ? 'cursor-crosshair'
                : 'cursor-grab active:cursor-grabbing'
          }`}
          style={
            showGrid
              ? {
                  backgroundImage:
                    'radial-gradient(circle, rgba(148,163,184,0.18) 1px, transparent 1px), radial-gradient(ellipse at center, #0d1526 0%, #060a13 74%)',
                  backgroundSize: `${20 * camera.zoom}px ${20 * camera.zoom}px, 100% 100%`,
                  backgroundPosition: `${camera.panX}px ${camera.panY}px, 0 0`,
                }
              : undefined
          }
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          onContextMenu={(e) => e.preventDefault()}
        >
          {/* Subtle mode guide hints */}
          {toolMode === 'wire' && (
            <div className="pointer-events-none absolute top-3 left-3 z-20 px-2.5 py-1.5 rounded-lg bg-[#0b111f]/95 border border-emerald-500/45 text-[11px] font-mono text-emerald-300 flex items-center gap-2">
              <Cable size={12} />
              <span>
                {pendingWireStart
                  ? `Wiring ${pendingWireStart.label} → Tap a terminal or wire segment (Esc cancel)`
                  : 'Wire Mode: Tap any board pin or part terminal'}
              </span>
            </div>
          )}
          {toolMode === 'pan' && (
            <div className="pointer-events-none absolute top-3 left-3 z-20 px-2.5 py-1.5 rounded-lg bg-[#0b111f]/95 border border-amber-500/45 text-[11px] font-mono text-amber-300 flex items-center gap-2">
              <Hand size={12} />
              <span>Move Canvas: Drag anywhere to pan (Esc for Select)</span>
            </div>
          )}
          {solvedCircuit.issues.length > 0 && (() => {
            const errCount = solvedCircuit.issues.filter((i) => i.severity === 'error').length;
            const warnCount = solvedCircuit.issues.length - errCount;
            return (
              <button
                type="button"
                data-testid="twin-safety-alert-pill"
                onClick={() => {
                  setBottomTab('issues');
                  setIsBottomSlideOpen(true);
                }}
                className={`absolute bottom-16 md:bottom-3 left-3 z-20 px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-bold flex items-center gap-1.5 cursor-pointer shadow-lg transition-colors ${
                  errCount > 0
                    ? 'bg-rose-950/95 hover:bg-rose-900 border-rose-500/60 text-rose-200'
                    : 'bg-amber-950/95 hover:bg-amber-900 border-amber-500/60 text-amber-200'
                }`}
              >
                <AlertTriangle size={13} className="shrink-0" />
                <span>
                  {errCount > 0 ? `${errCount} Fault${errCount > 1 ? 's' : ''}` : ''}
                  {errCount > 0 && warnCount > 0 ? ' · ' : ''}
                  {warnCount > 0 ? `${warnCount} Warning${warnCount > 1 ? 's' : ''}` : ''}
                </span>
              </button>
            );
          })()}

          {/* Blank Canvas Friendly Empty Bench */}
          {isCanvasBlank && (
            <div className="absolute inset-0 z-10 flex items-center justify-center p-6 pointer-events-none">
              <div className="pointer-events-auto max-w-md w-full rounded-2xl bg-[#0a101d]/95 border border-[#1d2942] p-5 flex flex-col items-center gap-4 text-center shadow-2xl">
                <div className="w-11 h-11 rounded-xl bg-amber-500/10 border border-amber-400/30 flex items-center justify-center">
                  <Cpu size={20} className="text-amber-300" />
                </div>
                <div className="flex flex-col gap-1">
                  <h3 className="text-[14px] font-bold text-white tracking-tight">Blank Circuit &amp; Twin Bench</h3>
                  <p className="text-[11.5px] text-slate-400">
                    Pick a Digital Twin board or hardware module from the left slide to build and wire circuits together.
                  </p>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 w-full">
                  {TWIN_BOARD_CATALOG.slice(0, 6).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => handleAddDigitalTwinBoard(b.id)}
                      className="h-9 px-2.5 rounded-lg bg-[#0f172a] hover:bg-[#16223b] border border-[#24324c] hover:border-cyan-400/50 text-[11px] font-mono font-bold text-slate-100 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Plus size={12} className="text-cyan-300 shrink-0" />
                      <span className="truncate">{b.shortName}</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setIsLeftSlideOpen(true)}
                  className="w-full h-10 md:h-9 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/45 text-emerald-200 text-[11.5px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus size={13} />
                  <span>Browse Relays, Motors &amp; Boards</span>
                </button>
              </div>
            </div>
          )}

          {/* Infinite World-Space CAD Stage (origin 0,0 — zero shifting bounds) */}
          <div
            ref={stageRef}
            className="absolute left-0 top-0 origin-top-left will-change-transform pointer-events-none"
            style={{
              transform: `translate3d(${camera.panX}px, ${camera.panY}px, 0) scale(${camera.zoom})`,
            }}
          >
            {/* Placed Digital Twin Boards */}
            {placedBoards.map((board) => {
              const dims = getBoardDimensions(board.boardKey);
              const isSelected = selectedBoardId === board.instanceId;
              return (
                <div
                  key={board.instanceId}
                  data-twin-board-id={board.instanceId}
                  data-twin-board-key={board.boardKey}
                  onPointerDown={(e) => handleBoardWrapperPointerDown(e, board)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    openInspectorForSelection();
                    setIsRightSlideOpen(true);
                  }}
                  style={{
                    position: 'absolute',
                    left: `${board.x}px`,
                    top: `${board.y}px`,
                    width: `${dims.width}px`,
                    height: `${dims.height}px`,
                  }}
                  className={`group pointer-events-auto rounded-2xl ${
                    toolMode === 'pan' || isSpacePressed
                      ? 'cursor-grab active:cursor-grabbing'
                      : toolMode === 'wire'
                        ? 'cursor-crosshair'
                        : 'cursor-grab active:cursor-grabbing'
                  } ${
                    isSelected && placedBoards.length > 1
                      ? 'ring-2 ring-cyan-400/55 ring-offset-4 ring-offset-transparent'
                      : ''
                  }`}
                >
                  {toolMode === 'select' && (
                    <div
                      title="Drag to move board"
                      className={`absolute -top-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[#0b1220]/95 border border-cyan-400/40 text-cyan-200 text-[9.5px] font-mono font-bold uppercase tracking-wider flex items-center gap-1 shadow-lg transition-opacity pointer-events-none ${
                        isSelected && placedBoards.length > 1 ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      <Move size={10} />
                      <span>Move</span>
                    </div>
                  )}
                  {renderDigitalTwinBoard(board.boardKey, board.instanceId)}
                </div>
              );
            })}

            {/* Orthogonal Wires & Multi-Terminal Real-World Hardware Modules SVG Layer (1:1 world units) */}
            <svg
              className="absolute left-0 top-0 pointer-events-none overflow-visible"
              width="1"
              height="1"
              viewBox="0 0 1 1"
            >
                <defs>
                  <filter id="dt-ext-glow" x="-80%" y="-80%" width="260%" height="260%">
                    <feGaussianBlur stdDeviation="4" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>

                {/* Logic-Style Orthogonal Manhattan Wires (Board Pin <-> Module Pin <-> Module Pin) */}
                {(() => {
                  const routedTwinWires = wires
                    .map((wire) => {
                      const norm = normalizeWireEndpoints(wire, modules, activeBoard?.instanceId || 'b1');
                      if (!norm) return null;
                      const ptA = getEndpointCoords(norm.from);
                      const ptB = getEndpointCoords(norm.to);
                      const routePts = computeOrthogonalWirePoints(ptA, ptB, wireObstacles, wire.bendPoints);
                      return { wire, norm, ptA, ptB, routePts };
                    })
                    .filter((item): item is NonNullable<typeof item> => item !== null);

                  return routedTwinWires.map((entry, idx) => {
                    const { wire, norm, ptA, ptB, routePts } = entry;
                    const otherPolys = routedTwinWires
                      .filter((other, oIdx) => oIdx !== idx && other.wire.id !== wire.id)
                      .map((other) => other.routePts);
                    const d = orthogonalPointsToSvgPath(routePts, otherPolys, 6);
                    const tel = solvedCircuit.wireTelemetry[wire.id];
                    const isHigh = Boolean(tel?.active);
                    const isSelected = selectedWireId === wire.id;

                  return (
                    <g
                      key={wire.id}
                      data-twin-wire-id={wire.id}
                      className={`pointer-events-auto ${toolMode === 'pan' ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}`}
                      onPointerDown={(e) => {
                        if (registerTouchPointer(e)) {
                          e.stopPropagation();
                          return;
                        }
                        if (toolMode === 'pan' || isSpacePressedRef.current || e.button === 1) {
                          return;
                        }
                        if (pendingWireStart) {
                          wireDropTargetPointerRef.current = e.pointerId;
                          e.stopPropagation();
                          return;
                        }
                        e.stopPropagation();
                        setSelectedWireId(wire.id);
                        setSelectedModuleId(null);
                        if (norm.from.kind === 'board_pin') {
                          setSelectedBoardId(norm.from.boardId);
                          setSelectedSignal(norm.from.pinName);
                        }
                        if (toolMode === 'select' && (e.button === 0 || e.pointerType === 'touch')) {
                          const worldPt = clientToBenchCoords(e.clientX, e.clientY);
                          const proj = projectPointToPolyline(worldPt, routePts);
                          wireEditDragRef.current = {
                            wireId: wire.id,
                            mode: 'segment',
                            index: proj.segIndex,
                            initialBendPoints: (wire.bendPoints || []).map((p) => ({ ...p })),
                            polySnapshot: routePts.map((p) => ({ ...p })),
                            startWorld: worldPt,
                            hasMoved: false,
                          };
                          try {
                            containerRef.current?.setPointerCapture(e.pointerId);
                          } catch {
                            // Ignore
                          }
                        }
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setSelectedWireId(wire.id);
                        openInspectorForSelection();
                        setIsRightSlideOpen(true);
                      }}
                    >
                      <path d={d} fill="none" stroke="transparent" strokeWidth={24} />
                      {tel?.fault && (
                        <path d={d} fill="none" stroke="#ef4444" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" opacity={0.5}>
                          <animate attributeName="opacity" values="0.25;0.7;0.25" dur="0.55s" repeatCount="indefinite" />
                        </path>
                      )}
                      {isSelected && (
                        <path d={d} fill="none" stroke="#38bdf8" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" opacity={0.45} />
                      )}
                      <path
                        d={d}
                        fill="none"
                        stroke={tel?.fault ? '#fb7185' : wire.color}
                        strokeWidth={tel?.fault ? 3.5 : isHigh ? 3.2 : 2.3}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity={tel?.fault || isHigh ? 1 : 0.72}
                      />
                      {isHigh && (
                        <path
                          d={d}
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth={1}
                          strokeDasharray="5 5"
                          opacity={0.6}
                        />
                      )}
                      <circle cx={ptA.x} cy={ptA.y} r="4.2" fill={wire.color} stroke="#060a13" strokeWidth="1.2" />
                      <circle cx={ptB.x} cy={ptB.y} r="4.2" fill={wire.color} stroke="#060a13" strokeWidth="1.2" />

                      {/* Interactive Wire Move Handles when selected in Select Mode */}
                      {isSelected && toolMode === 'select' && routePts.length >= 2 && (
                        <g className="pointer-events-auto">
                          {routePts.slice(0, -1).map((a, segIdx) => {
                            const b = routePts[segIdx + 1];
                            if (Math.hypot(b.x - a.x, b.y - a.y) < 18) return null;
                            const mx = (a.x + b.x) / 2;
                            const my = (a.y + b.y) / 2;
                            const isHorizontal = Math.abs(a.y - b.y) <= Math.abs(a.x - b.x);
                            return (
                              <g
                                key={`dt-seg-${segIdx}`}
                                style={{ cursor: isHorizontal ? 'ns-resize' : 'ew-resize' }}
                                onPointerDown={(ev) => {
                                  if (ev.button !== 0 && ev.pointerType !== 'touch') return;
                                  ev.stopPropagation();
                                  const worldPt = clientToBenchCoords(ev.clientX, ev.clientY);
                                  wireEditDragRef.current = {
                                    wireId: wire.id,
                                    mode: 'segment',
                                    index: segIdx,
                                    initialBendPoints: (wire.bendPoints || []).map((p) => ({ ...p })),
                                    polySnapshot: routePts.map((p) => ({ ...p })),
                                    startWorld: worldPt,
                                    hasMoved: false,
                                  };
                                  try {
                                    containerRef.current?.setPointerCapture(ev.pointerId);
                                  } catch {
                                    // Ignore
                                  }
                                }}
                              >
                                <circle cx={mx} cy={my} r={14} fill="transparent" />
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
                          {routePts.slice(1, -1).map((pt, cIdx) => {
                            const vertexIdx = cIdx + 1;
                            return (
                              <g
                                key={`dt-corner-${vertexIdx}`}
                                style={{ cursor: 'move' }}
                                onPointerDown={(ev) => {
                                  if (ev.button !== 0 && ev.pointerType !== 'touch') return;
                                  ev.stopPropagation();
                                  const worldPt = clientToBenchCoords(ev.clientX, ev.clientY);
                                  wireEditDragRef.current = {
                                    wireId: wire.id,
                                    mode: 'corner',
                                    index: vertexIdx,
                                    initialBendPoints: (wire.bendPoints || []).map((p) => ({ ...p })),
                                    polySnapshot: routePts.map((p) => ({ ...p })),
                                    startWorld: worldPt,
                                    hasMoved: false,
                                  };
                                  try {
                                    containerRef.current?.setPointerCapture(ev.pointerId);
                                  } catch {
                                    // Ignore
                                  }
                                }}
                              >
                                <circle cx={pt.x} cy={pt.y} r={14} fill="transparent" />
                                <circle
                                  cx={pt.x}
                                  cy={pt.y}
                                  r={5}
                                  fill="#f59e0b"
                                  stroke="#08101e"
                                  strokeWidth={1.5}
                                  pointerEvents="none"
                                />
                              </g>
                            );
                          })}
                        </g>
                      )}
                    </g>
                    );
                  });
                })()}

                {/* Orthogonal Rubber-Band Preview Wire + Magnetic Pin Snap Target */}
                {pendingWireStart && cursorSvgPos && (
                  <>
                    <path
                      d={orthogonalPointsToSvgPath(
                        computeOrthogonalWirePoints(pendingWireStart, cursorSvgPos, wireObstacles)
                      )}
                      fill="none"
                      stroke="#34d399"
                      strokeWidth={2.5}
                      strokeDasharray="6 4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {snappedWireTarget && (
                      <circle
                        cx={snappedWireTarget.x}
                        cy={snappedWireTarget.y}
                        r={10}
                        fill="rgba(52, 211, 153, 0.16)"
                        stroke="#34d399"
                        strokeWidth={2}
                      />
                    )}
                  </>
                )}

                {/* Multi-Terminal Hardware Modules */}
                {modules.map((mod) => {
                  const reading = solvedCircuit.moduleReadings[mod.id] || {
                    connectedPin: null,
                    connectedBoardId: null,
                    volts: 0,
                    currentMa: 0,
                    powerMw: 0,
                    high: false,
                    brightness: 0,
                    overVoltage: false,
                    statusTag: 'OPEN',
                  };
                  const pinDefs = getModulePinDefs(mod.type);
                  const hs = getModuleBoxHalfSize(mod.type);
                  const isSelected = selectedModuleId === mod.id;
                  const ledColors = TWIN_LED_HEX[mod.ledColor || 'green'];
                  const isSwitchable =
                    mod.type === 'slide_switch' || mod.type === 'dc_supply' || mod.type === 'relay_spdt';

                  return (
                    <g
                      key={mod.id}
                      transform={`translate(${mod.x}, ${mod.y})`}
                      className="pointer-events-auto cursor-grab active:cursor-grabbing"
                      onPointerDown={(e) => {
                        if (registerTouchPointer(e)) {
                          e.stopPropagation();
                          return;
                        }
                        if (e.button !== 0 && e.pointerType !== 'touch') return;
                        if (isSpacePressedRef.current || toolMode === 'pan') return;
                        if ((e.target as Element).closest?.('.twin-mod-interactive')) return;
                        e.stopPropagation();
                        setSelectedModuleId(mod.id);
                        setSelectedWireId(null);
                        draggingModuleRef.current = {
                          id: mod.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origX: mod.x,
                          origY: mod.y,
                          curX: mod.x,
                          curY: mod.y,
                          zoom: cameraRef.current.zoom,
                          moved: false,
                        };
                        try {
                          containerRef.current?.setPointerCapture(e.pointerId);
                        } catch {
                          // Ignore
                        }
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setSelectedModuleId(mod.id);
                        setSelectedWireId(null);
                        openInspectorForSelection();
                        setIsRightSlideOpen(true);
                      }}
                    >
                      {/* Wire Junction Special Compact Tie Node */}
                      {mod.type === 'junction' ? (
                        <g>
                          <circle
                            cx="0"
                            cy="0"
                            r="11"
                            fill="#0d1424"
                            stroke={isSelected ? '#38bdf8' : reading.high ? '#34d399' : '#475569'}
                            strokeWidth="2"
                          />
                          <circle cx="0" cy="0" r="4.5" fill={reading.high ? '#34d399' : '#94a3b8'} />
                        </g>
                      ) : (
                        <>
                          {/* PCB Module Body */}
                          <rect
                            x={-hs.halfW}
                            y={-hs.halfH}
                            width={hs.halfW * 2}
                            height={hs.halfH * 2}
                            rx="7"
                            fill="#0d1424"
                            stroke={isSelected ? '#38bdf8' : reading.overVoltage ? '#ef4444' : reading.high ? '#22c55e' : '#263550'}
                            strokeWidth={isSelected ? 2 : 1.4}
                          />

                          {/* Component Designator */}
                          <text
                            x="0"
                            y={-hs.halfH + 12}
                            fontSize="9"
                            fontFamily="monospace"
                            fontWeight="800"
                            fill="#e2e8f0"
                            textAnchor="middle"
                            pointerEvents="none"
                          >
                            {mod.label}
                          </text>
                        </>
                      )}

                      {/* SPDT RELAY MODULE (Animated Coil + Armature COM -> NC/NO + 1-Tap Override) */}
                      {mod.type === 'relay_spdt' && (
                        <g
                          className="twin-mod-interactive cursor-pointer"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setSelectedModuleId(mod.id);
                            setModules((prev) => prev.map((m) => (m.id === mod.id ? { ...m, on: !m.on } : m)));
                          }}
                        >
                          {/* Blue Electromagnetic Relay Housing */}
                          <rect
                            x="-28"
                            y="-20"
                            width="56"
                            height="38"
                            rx="4"
                            fill="#0c3a6e"
                            stroke={reading.energized ? '#38bdf8' : '#1e5a9e'}
                            strokeWidth="1.4"
                          />
                          {/* Trigger LED */}
                          <circle
                            cx="-18"
                            cy="-11"
                            r="3"
                            fill={reading.energized ? '#4ade80' : '#14532d'}
                            filter={reading.energized ? 'url(#dt-ext-glow)' : undefined}
                          />
                          {/* Internal Schematic Contact Armature (COM <-> NC/NO) */}
                          <circle cx="-12" cy="4" r="2.2" fill="#94a3b8" />
                          <circle cx="14" cy="-6" r="2.5" fill={reading.energized ? '#4ade80' : '#475569'} />
                          <circle cx="14" cy="11" r="2.5" fill={!reading.energized ? '#fbbf24' : '#475569'} />
                          <line
                            x1="-10"
                            y1="4"
                            x2="13"
                            y2={reading.energized ? -6 : 11}
                            stroke={reading.energized ? '#4ade80' : '#f59e0b'}
                            strokeWidth="2.4"
                            strokeLinecap="round"
                          />
                        </g>
                      )}

                      {/* DC MOTOR (Animated CW/CCW Spinning Blade) */}
                      {mod.type === 'dc_motor' && (
                        <g pointerEvents="none">
                          <circle
                            cx="0"
                            cy="2"
                            r="15.5"
                            fill="#0e1628"
                            stroke={reading.high ? '#38bdf8' : '#475569'}
                            strokeWidth="1.6"
                          />
                          <circle cx="0" cy="2" r="12" fill="none" stroke="#1e293b" strokeWidth="0.9" strokeDasharray="3 2" />
                          <g>
                            {reading.high && (
                              <animateTransform
                                attributeName="transform"
                                type="rotate"
                                from="0 0 2"
                                to={reading.spinDirection === 'CCW' ? '-360 0 2' : '360 0 2'}
                                dur="0.45s"
                                repeatCount="indefinite"
                              />
                            )}
                            <line x1="0" y1="-9" x2="0" y2="13" stroke={reading.high ? '#38bdf8' : '#64748b'} strokeWidth="2.5" strokeLinecap="round" />
                            <line x1="-11" y1="2" x2="11" y2="2" stroke={reading.high ? '#7dd3fc' : '#64748b'} strokeWidth="2.5" strokeLinecap="round" />
                          </g>
                          <circle cx="0" cy="2" r="3.5" fill="#e2e8f0" />
                        </g>
                      )}

                      {/* SERVO MOTOR (Rotating Horn + Degree Scale) */}
                      {mod.type === 'servo_motor' && (
                        <g pointerEvents="none">
                          <rect x="-19" y="-12" width="38" height="26" rx="3.5" fill="#162138" stroke="#475569" strokeWidth="1.2" />
                          <path d="M -3 -5 A 8 8 0 0 1 11 -5" fill="none" stroke="#475569" strokeWidth="1" strokeDasharray="1.8 2" />
                          <circle cx="4" cy="1" r="8" fill="#0b1120" stroke="#64748b" strokeWidth="1" />
                          <g transform={`rotate(${(reading.servoAngleDeg ?? 90) - 90}, 4, 1)`}>
                            <rect x="1" y="-14" width="6" height="17" rx="3" fill="#e2e8f0" />
                          </g>
                          <circle cx="4" cy="1" r="2.6" fill={reading.high ? '#818cf8' : '#38bdf8'} />
                        </g>
                      )}

                      {/* NPN TRANSISTOR */}
                      {mod.type === 'npn_switch' && (
                        <g pointerEvents="none">
                          <circle
                            cx="0"
                            cy="1"
                            r="13.5"
                            fill="#0f172a"
                            stroke={reading.high ? '#fbbf24' : '#475569'}
                            strokeWidth="1.4"
                            filter={reading.high ? 'url(#dt-ext-glow)' : undefined}
                          />
                          <line x1="-11" y1="1" x2="-5" y2="1" stroke={reading.high ? '#fbbf24' : '#94a3b8'} strokeWidth="1.6" />
                          <line x1="-5" y1="-5" x2="-5" y2="7" stroke="#e2e8f0" strokeWidth="2.2" />
                          <line x1="-5" y1="-2" x2="7" y2="-8" stroke="#e2e8f0" strokeWidth="1.8" />
                          <line x1="-5" y1="4" x2="7" y2="10" stroke="#e2e8f0" strokeWidth="1.8" />
                          <polygon points="7,10 1,9 4,5" fill={reading.high ? '#fbbf24' : '#e2e8f0'} />
                        </g>
                      )}

                      {/* DC POWER SUPPLY (1-Tap ON/OFF + Voltage Readout) */}
                      {mod.type === 'dc_supply' && (
                        <g
                          className="twin-mod-interactive cursor-pointer"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setSelectedModuleId(mod.id);
                            setModules((prev) => prev.map((m) => (m.id === mod.id ? { ...m, on: m.on === false } : m)));
                          }}
                        >
                          <rect
                            x="-26"
                            y="-13"
                            width="52"
                            height="26"
                            rx="4"
                            fill="#090d16"
                            stroke={mod.on !== false ? '#f43f5e' : '#475569'}
                            strokeWidth="1.3"
                          />
                          <text
                            x="0"
                            y="3"
                            fontSize="11"
                            fontFamily="monospace"
                            fontWeight="800"
                            fill={mod.on !== false ? '#fda4af' : '#64748b'}
                            textAnchor="middle"
                          >
                            {mod.on !== false ? `${mod.supplyVolts ?? 5}V` : 'OFF'}
                          </text>
                        </g>
                      )}

                      {/* GND RAIL */}
                      {mod.type === 'gnd_rail' && (
                        <g pointerEvents="none" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round">
                          <line x1="0" y1="-10" x2="0" y2="2" />
                          <line x1="-12" y1="2" x2="12" y2="2" />
                          <line x1="-7" y1="7" x2="7" y2="7" />
                          <line x1="-3" y1="12" x2="3" y2="12" />
                        </g>
                      )}

                      {/* LED */}
                      {mod.type === 'led' && (
                        <g pointerEvents="none">
                          <circle
                            cx="0"
                            cy="1"
                            r="12"
                            fill={reading.high ? ledColors.on : ledColors.off}
                            stroke={reading.overVoltage ? '#ef4444' : '#475569'}
                            strokeWidth="1.5"
                            opacity={reading.high ? Math.max(0.35, reading.brightness) : 1}
                            filter={reading.high ? 'url(#dt-ext-glow)' : undefined}
                          />
                          <circle cx="-3.5" cy="-2.5" r="2.8" fill="#ffffff" opacity={reading.high ? 0.55 : 0.15} />
                        </g>
                      )}

                      {/* INDICATOR LAMP */}
                      {mod.type === 'lamp' && (
                        <g pointerEvents="none">
                          {reading.high && (
                            <g stroke="#fde047" strokeWidth="1.2" opacity="0.7" strokeLinecap="round">
                              <line x1="0" y1="-15" x2="0" y2="-18" />
                              <line x1="11" y1="-10" x2="14" y2="-13" />
                              <line x1="-11" y1="-10" x2="-14" y2="-13" />
                              <line x1="16" y1="1" x2="19" y2="1" />
                              <line x1="-16" y1="1" x2="-19" y2="1" />
                            </g>
                          )}
                          <circle
                            cx="0"
                            cy="1"
                            r="13"
                            fill={reading.high ? '#facc15' : '#1e293b'}
                            stroke={reading.high ? '#fef08a' : '#475569'}
                            strokeWidth="1.5"
                            opacity={reading.high ? Math.max(0.45, reading.brightness) : 1}
                            filter={reading.high ? 'url(#dt-ext-glow)' : undefined}
                          />
                          <path d="M -5 4 L -2 -3 L 2 -3 L 5 4" fill="none" stroke={reading.high ? '#713f12' : '#64748b'} strokeWidth="1.5" />
                        </g>
                      )}

                      {/* PUSH BUTTON (Momentary Hold) */}
                      {mod.type === 'push_button' && (
                        <g
                          className="twin-mod-interactive cursor-pointer"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setSelectedModuleId(mod.id);
                            setModules((prev) => prev.map((m) => (m.id === mod.id ? { ...m, pressed: true } : m)));
                          }}
                          onPointerUp={(e) => {
                            e.stopPropagation();
                            setModules((prev) => prev.map((m) => (m.id === mod.id ? { ...m, pressed: false } : m)));
                          }}
                          onPointerCancel={() => {
                            setModules((prev) => prev.map((m) => (m.id === mod.id && m.pressed ? { ...m, pressed: false } : m)));
                          }}
                          onPointerLeave={() => {
                            setModules((prev) => prev.map((m) => (m.id === mod.id && m.pressed ? { ...m, pressed: false } : m)));
                          }}
                        >
                          <rect x="-13" y="-11" width="26" height="24" rx="4" fill="#cbd5e1" stroke="#475569" strokeWidth="1.2" />
                          <circle cx="0" cy="1" r="9.5" fill="#090d16" />
                          <g transform={mod.pressed ? 'translate(0, 2.2) scale(0.9)' : 'translate(0, 0) scale(1)'}>
                            <circle cx="0" cy="1" r="8" fill={mod.pressed ? '#38bdf8' : '#334155'} stroke="#0f172a" strokeWidth="1" />
                            <circle cx="-2" cy="-1" r="2" fill="#ffffff" opacity="0.28" />
                          </g>
                        </g>
                      )}

                      {/* SLIDE SWITCH (1-Tap ON/OFF) */}
                      {mod.type === 'slide_switch' && (
                        <g
                          className="twin-mod-interactive cursor-pointer"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setSelectedModuleId(mod.id);
                            setModules((prev) => prev.map((m) => (m.id === mod.id ? { ...m, on: !m.on } : m)));
                          }}
                        >
                          <rect x="-18" y="-7" width="36" height="16" rx="4" fill="#090d16" stroke={mod.on ? '#22c55e' : '#475569'} strokeWidth="1.3" />
                          <rect x={mod.on ? 2 : -15} y="-4.5" width="13" height="11" rx="2" fill={mod.on ? '#4ade80' : '#94a3b8'} />
                        </g>
                      )}

                      {/* POTENTIOMETER */}
                      {mod.type === 'potentiometer' && (
                        <g
                          className="twin-mod-interactive cursor-pointer"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setSelectedModuleId(mod.id);
                            setModules((prev) =>
                              prev.map((m) =>
                                m.id === mod.id ? { ...m, potPercent: ((m.potPercent ?? 50) + 25) % 125 } : m
                              )
                            );
                          }}
                        >
                          <circle cx="0" cy="1" r="12" fill="#1e293b" stroke="#64748b" strokeWidth="1.5" />
                          <line
                            x1="0"
                            y1="1"
                            x2="0"
                            y2="-9"
                            stroke="#fbbf24"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            transform={`rotate(${-135 + ((mod.potPercent ?? 50) / 100) * 270}, 0, 1)`}
                          />
                        </g>
                      )}

                      {/* ULTRASONIC HC-SR04 */}
                      {mod.type === 'ultrasonic' && (
                        <g pointerEvents="none">
                          <circle cx="-14" cy="1" r="9.5" fill="#162134" stroke="#2dd4bf" strokeWidth="1.3" />
                          <circle cx="-14" cy="1" r="5" fill="#0b1120" stroke="#14b8a6" strokeWidth="0.9" strokeDasharray="1.5 1.5" />
                          <circle cx="14" cy="1" r="9.5" fill="#162134" stroke="#2dd4bf" strokeWidth="1.3" />
                          <circle cx="14" cy="1" r="5" fill="#0b1120" stroke="#14b8a6" strokeWidth="0.9" strokeDasharray="1.5 1.5" />
                        </g>
                      )}

                      {/* DHT11 TEMP SENSOR */}
                      {mod.type === 'dht11' && (
                        <g pointerEvents="none">
                          <rect x="-15" y="-11" width="30" height="24" rx="3" fill="#0ea5e9" opacity="0.25" stroke="#38bdf8" strokeWidth="1.2" />
                          <text x="0" y="4" fontSize="9.5" fontFamily="monospace" fontWeight="800" fill="#7dd3fc" textAnchor="middle">
                            {mod.tempC ?? 25}°
                          </text>
                        </g>
                      )}

                      {/* BUZZER */}
                      {mod.type === 'buzzer' && (
                        <g pointerEvents="none">
                          {reading.high && (
                            <g fill="none" stroke="#c4b5fd" strokeWidth="1.2" opacity="0.75">
                              <path d="M 15 -5 A 10 10 0 0 1 15 7" />
                              <path d="M 19 -8 A 14 14 0 0 1 19 10" />
                            </g>
                          )}
                          <circle
                            cx="0"
                            cy="1"
                            r="12"
                            fill="#0f172a"
                            stroke={reading.high ? '#a78bfa' : '#475569'}
                            strokeWidth="1.5"
                            filter={reading.high ? 'url(#dt-ext-glow)' : undefined}
                          />
                          <circle cx="0" cy="1" r="4" fill={reading.high ? '#c4b5fd' : '#334155'} />
                        </g>
                      )}

                      {/* VOLTAGE PROBE */}
                      {mod.type === 'volt_probe' && (
                        <g pointerEvents="none">
                          <rect x="-24" y="-8" width="48" height="18" rx="3" fill="#060911" stroke={reading.high ? '#22c55e' : '#334155'} strokeWidth="1.1" />
                          <text
                            x="0"
                            y="4"
                            fontSize="9.5"
                            fontFamily="monospace"
                            fontWeight="800"
                            fill={reading.high ? '#4ade80' : '#94a3b8'}
                            textAnchor="middle"
                          >
                            {reading.volts.toFixed(1)}V
                          </text>
                        </g>
                      )}

                      {/* RESISTOR (Dynamic EIA Color Bands) */}
                      {mod.type === 'resistor' && (() => {
                        const bands = getTwinResistorBands(mod.resistanceOhm ?? 220);
                        return (
                          <g pointerEvents="none">
                            <line x1="-26" y1="1" x2="26" y2="1" stroke="#94a3b8" strokeWidth="2" />
                            <rect x="-17" y="-6" width="34" height="14" rx="4" fill="#d6b48c" stroke={reading.overVoltage ? '#ef4444' : '#78350f'} strokeWidth="1.2" />
                            <rect x="-10" y="-6" width="3" height="14" fill={bands.band1} />
                            <rect x="-3" y="-6" width="3" height="14" fill={bands.band2} />
                            <rect x="4" y="-6" width="3" height="14" fill={bands.band3} />
                            <rect x="10" y="-6" width="3" height="14" fill={bands.band4} />
                          </g>
                        );
                      })()}

                      {/* CAPACITOR */}
                      {mod.type === 'capacitor' && (
                        <g pointerEvents="none" stroke="#38bdf8" strokeWidth="2">
                          <line x1="-22" y1="1" x2="-4" y2="1" stroke="#94a3b8" />
                          <line x1="4" y1="1" x2="22" y2="1" stroke="#94a3b8" />
                          <line x1="-4" y1="-10" x2="-4" y2="12" />
                          <line x1="4" y1="-10" x2="4" y2="12" />
                          <text x="-11" y="-5" fontSize="8" fontFamily="monospace" fontWeight="800" fill="#38bdf8" stroke="none" textAnchor="middle">
                            +
                          </text>
                        </g>
                      )}

                      {/* ON / OFF & Status Readout */}
                      {mod.type !== 'junction' && (
                        <text
                          x="0"
                          y={hs.halfH - 6}
                          fontSize="8"
                          fontFamily="monospace"
                          fontWeight="800"
                          fill={reading.overVoltage ? '#f87171' : reading.high ? '#4ade80' : '#94a3b8'}
                          textAnchor="middle"
                          pointerEvents="none"
                        >
                          {isSwitchable ? `${mod.on || (mod.type === 'dc_supply' && mod.on !== false) ? 'ON' : 'OFF'} · ${reading.statusTag}` : reading.statusTag}
                        </text>
                      )}

                      {/* All Interactive Terminal Pins with Crisp Labels */}
                      {pinDefs.map((pin) => {
                        const ep: WireEndpoint = { kind: 'module_pin', moduleId: mod.id, pinId: pin.id };
                        const isPending = pendingWireStart ? isSameEndpoint(pendingWireStart.endpoint, ep) : false;
                        const vPin = reading.pinVoltages?.[pin.id] ?? 0;
                        const pinColor =
                          isPending
                            ? '#34d399'
                            : pin.role === 'power'
                              ? '#f87171'
                              : pin.role === 'ground'
                                ? '#64748b'
                                : vPin > 0.5
                                  ? '#4ade80'
                                  : '#fbbf24';
                        const labelAnchor = pin.dx < -10 ? 'start' : pin.dx > 10 ? 'end' : 'middle';
                        const labelX = pin.dx < -10 ? pin.dx + 8 : pin.dx > 10 ? pin.dx - 8 : pin.dx;
                        const labelY = mod.type === 'gnd_rail' ? pin.dy - 7 : pin.dy + 3;

                        return (
                          <g
                            key={pin.id}
                            className="twin-mod-interactive cursor-crosshair"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              const termX = mod.x + pin.dx;
                              const termY = mod.y + pin.dy;
                              if (pendingWireStart) {
                                connectWireEndpoints(pendingWireStart.endpoint, ep);
                              } else {
                                if (toolMode !== 'wire') {
                                  wireAutoStartedFromSelectRef.current = true;
                                  setToolMode('wire');
                                }
                                setPendingWireStart({
                                  endpoint: ep,
                                  x: termX,
                                  y: termY,
                                  label: `${mod.label}.${pin.label}`,
                                });
                                setCursorSvgPos({ x: termX, y: termY });
                                setSnappedWireTarget(null);
                                try {
                                  containerRef.current?.setPointerCapture(e.pointerId);
                                } catch {
                                  // Ignore
                                }
                              }
                            }}
                          >
                            <circle cx={pin.dx} cy={pin.dy} r="16" fill="transparent" />
                            <circle
                              cx={pin.dx}
                              cy={pin.dy}
                              r="4.6"
                              fill={isPending ? '#34d399' : '#090e1a'}
                              stroke={pinColor}
                              strokeWidth="1.8"
                            />
                            {showLabels && mod.type !== 'junction' && (
                              <text
                                x={labelX}
                                y={labelY}
                                fontSize="7.5"
                                fontFamily="monospace"
                                fontWeight="700"
                                fill="#cbd5e1"
                                textAnchor={labelAnchor}
                                pointerEvents="none"
                              >
                                {pin.label}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </g>
                  );
                })}
              </svg>
          </div>

          {/* Double-Tap Floating Voltage & Properties Inspector Card */}
          {inspectOverlayOpen && (selectedModuleObj || selectedWireObj || (activeBoard && selectedSignal)) && (
            <div className="hidden sm:flex absolute bottom-3 left-3 w-[270px] rounded-xl bg-[#0b101d]/95 border border-cyan-500/45 shadow-2xl z-20 p-3 flex-col gap-2">
              <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#182235]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                  Live Voltage &amp; Specs
                </span>
                <button
                  type="button"
                  onClick={() => setInspectOverlayOpen(false)}
                  aria-label="Close overlay inspector"
                  className="text-slate-400 hover:text-white bg-transparent border-none cursor-pointer p-0.5"
                >
                  <X size={13} />
                </button>
              </div>
              {renderSelectedInspectorBody()}
            </div>
          )}

          {/* Left Edge Slide Handle (> / <) for Adding Components & Bench Controls */}
          <button
            type="button"
            data-testid="twin-left-edge-toggle"
            onClick={() => setIsLeftSlideOpen((v) => !v)}
            aria-label={isLeftSlideOpen ? 'Collapse components panel' : 'Open components and bench controls'}
            aria-expanded={isLeftSlideOpen}
            title={isLeftSlideOpen ? 'Collapse components & bench controls' : 'Add components & bench controls'}
            className="absolute left-0 top-1/2 -translate-y-1/2 z-20 w-7 sm:w-6 min-h-[48px] rounded-r-xl bg-[#0a101d]/95 hover:bg-[#131d34] border border-l-0 border-[#24324c] text-slate-300 hover:text-white flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.55)] cursor-pointer transition-colors touch-manipulation"
          >
            {isLeftSlideOpen ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
          </button>

          {/* Right Edge Slide Handle (< / >) for Inspector, Pins & Bench */}
          <button
            type="button"
            data-testid="twin-right-edge-toggle"
            onClick={() => setIsRightSlideOpen((v) => !v)}
            aria-label={isRightSlideOpen ? 'Collapse inspector panel' : 'Open inspector panel'}
            aria-expanded={isRightSlideOpen}
            title={isRightSlideOpen ? 'Collapse inspector panel' : 'Open inspector panel'}
            className="absolute right-0 top-1/2 -translate-y-1/2 z-20 w-7 sm:w-6 min-h-[48px] rounded-l-xl bg-[#0a101d]/95 hover:bg-[#131d34] border border-r-0 border-[#24324c] text-slate-300 hover:text-white flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.55)] cursor-pointer transition-colors touch-manipulation"
          >
            {isRightSlideOpen ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>

          <CanvasToolDock
            toolMode={toolMode === 'wire' ? 'wire' : 'select'}
            panActive={toolMode === 'pan'}
            onPanMode={() => {
              setToolMode((m) => (m === 'pan' ? 'select' : 'pan'));
              setPendingWireStart(null);
              setCursorSvgPos(null);
              setSnappedWireTarget(null);
            }}
            onSelectMode={() => {
              setToolMode('select');
              setPendingWireStart(null);
              setCursorSvgPos(null);
              setSnappedWireTarget(null);
            }}
            onWireMode={() => {
              setToolMode((m) => (m === 'wire' ? 'select' : 'wire'));
              setPendingWireStart(null);
            }}
            canUndo={undoStack.length > 0}
            canRedo={redoStack.length > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
            zoomPercent={Math.round(camera.zoom * 100)}
            onZoomIn={() => handleZoomByStep(1.2)}
            onZoomOut={() => handleZoomByStep(1 / 1.2)}
            onResetZoom={handleResetZoomToTrue100}
            onFitView={() => fitViewToBench()}
            gridVisible={showGrid}
            onToggleGrid={() => setShowGrid((v) => !v)}
            onAutoRoute={handleAutoRouteAll}
            canAutoRoute={wires.length > 0}
            onAutoLayout={handleAutoLayoutAll}
            canAutoLayout={placedBoards.length > 0 || modules.length > 0}
            canDelete={Boolean(selectedModuleId || selectedWireId)}
            onDelete={handleDeleteSelected}
            desktopTestId="twin-floating-controls"
            mobileTestId="twin-mobile-controls"
            desktopRightClass="right-8"
          />
        </div>

        {/* RIGHT INNER SLIDE: Inspector, Pins, Active Bench, & FPGA I/O */}
        {isRightSlideOpen && (
          <>
            <div
              className="md:hidden fixed inset-0 bg-slate-950/60 z-30"
              onClick={() => setIsRightSlideOpen(false)}
              aria-hidden="true"
            />
            <aside
              data-testid="twin-side-slide"
              className="absolute md:relative inset-y-0 right-0 z-40 md:z-10 max-w-[90vw] h-full bg-[#090e1a] border-l border-[#1d2840] flex flex-col shrink-0 shadow-2xl md:shadow-none"
              style={{ width: rightSlideWidth }}
            >
              <div
                onMouseDown={(e) => startSideResize(e, 'right')}
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize inspector sidebar"
                className="hidden md:block absolute left-0 top-0 h-full w-1 cursor-col-resize hover:bg-sky-400/60 z-20"
              />
              {activeBoard && (
                <div className="h-10 px-3 border-b border-[#182235] flex items-center justify-between gap-2 shrink-0 bg-[#0b111e]">
                  <div className="flex items-center gap-2 min-w-0">
                    <Cpu size={14} className="text-sky-400 shrink-0" />
                    <span className="text-[11px] font-mono font-bold text-slate-100 truncate">
                      {activeBoard.label}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsRightSlideOpen(false)}
                    aria-label="Close right slide"
                    className="w-9 h-9 md:w-7 md:h-7 rounded-lg hover:bg-[#19233a] text-slate-400 hover:text-white flex items-center justify-center bg-transparent border-none cursor-pointer shrink-0"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              <div className="px-2.5 pt-2 pb-1.5 border-b border-[#182235] shrink-0">
                <div
                  className="grid gap-1 p-1 rounded-lg bg-[#060a13] border border-[#1d2840]"
                  style={{ gridTemplateColumns: isActiveBoardFpga && activeBoard ? 'repeat(4, 1fr)' : 'repeat(3, 1fr)' }}
                >
                  <button
                    type="button"
                    onClick={() => setRightTab('inspect')}
                    className={`py-1 rounded-md text-[10px] font-bold uppercase tracking-wider cursor-pointer border-none ${
                      rightTab === 'inspect' ? 'bg-[#162038] text-cyan-300' : 'bg-transparent text-slate-400 hover:text-white'
                    }`}
                  >
                    Specs
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab('pins')}
                    className={`py-1 rounded-md text-[10px] font-bold uppercase tracking-wider cursor-pointer border-none ${
                      rightTab === 'pins' ? 'bg-[#162038] text-sky-300' : 'bg-transparent text-slate-400 hover:text-white'
                    }`}
                  >
                    Pins
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab('boards')}
                    className={`py-1 rounded-md text-[10px] font-bold uppercase tracking-wider cursor-pointer border-none ${
                      rightTab === 'boards' ? 'bg-[#162038] text-emerald-300' : 'bg-transparent text-slate-400 hover:text-white'
                    }`}
                  >
                    Bench
                  </button>
                  {isActiveBoardFpga && activeBoard && (
                    <button
                      type="button"
                      onClick={() => setRightTab('board')}
                      className={`py-1 rounded-md text-[10px] font-bold uppercase tracking-wider cursor-pointer border-none ${
                        rightTab === 'board' ? 'bg-[#162038] text-indigo-300' : 'bg-transparent text-slate-400 hover:text-white'
                      }`}
                    >
                      I/O
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3 scrollbar-thin">
                {rightTab === 'inspect' && renderSelectedInspectorBody()}

                {rightTab === 'boards' && (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Active Boards ({placedBoards.length})
                      </span>
                      <button
                        type="button"
                        disabled={isCanvasBlank}
                        onClick={handleBlankCanvas}
                        className="h-6 px-2 rounded bg-[#0d1424] hover:bg-rose-950/60 border border-[#1d2942] text-[10px] font-mono font-bold text-slate-300 cursor-pointer disabled:opacity-35"
                      >
                        Clear All
                      </button>
                    </div>
                    {placedBoards.map((board) => {
                      const cat = resolveCatalogEntry(board.boardKey);
                      return (
                        <div
                          key={board.instanceId}
                          className={`rounded-lg border px-2.5 py-2 flex items-center justify-between gap-2 ${
                            selectedBoardId === board.instanceId ? 'bg-[#131d34] border-cyan-400/60' : 'bg-[#0d1424] border-[#1d2942]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedBoardId(board.instanceId)}
                            className="flex items-center gap-2 min-w-0 bg-transparent border-none p-0 text-left cursor-pointer flex-1"
                          >
                            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: cat.accentHex }} />
                            <div className="flex flex-col min-w-0">
                              <span className="text-[11px] font-mono font-bold text-white truncate">{board.label}</span>
                              <span className="text-[9.5px] font-mono text-slate-400 truncate">{cat.voltage}</span>
                            </div>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleToggleBoardPower(board.instanceId)}
                              className={`w-6 h-6 rounded border flex items-center justify-center cursor-pointer ${
                                board.powerOn ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300' : 'bg-[#0a101d] border-slate-700 text-slate-500'
                              }`}
                            >
                              <Power size={11} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveBoard(board.instanceId)}
                              aria-label={`Remove ${board.label}`}
                              className="w-6 h-6 rounded bg-transparent hover:bg-rose-950/60 border-none text-slate-500 hover:text-rose-400 flex items-center justify-center cursor-pointer"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {rightTab === 'pins' && activeBoard && (
                  isActiveBoardFpga ? (
                    <div className="flex flex-col gap-2.5">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1">
                          {BASYS3_PMOD_HEADERS.map((hdr) => (
                            <button
                              key={hdr.id}
                              type="button"
                              onClick={() => setActivePmodId(hdr.id)}
                              className={`h-7 px-2 rounded text-[10px] font-mono font-bold border cursor-pointer ${
                                activePmodId === hdr.id ? 'bg-sky-500/20 border-sky-400/60 text-sky-200' : 'bg-[#0d1322] border-slate-800 text-slate-400'
                              }`}
                            >
                              {hdr.label}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => setBridgeSwToJa((v) => !v)}
                          className={`h-7 px-2 rounded text-[10px] font-semibold border cursor-pointer ${
                            bridgeSwToJa ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300' : 'bg-[#0d1322] border-slate-700 text-slate-400'
                          }`}
                        >
                          SW→JA
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {activePmod.pins.map((pin) => {
                          const info = getPinVoltageInfo(pin.id, activeBoard.instanceId);
                          return (
                            <button
                              key={pin.id}
                              type="button"
                              onClick={() => {
                                setSelectedSignal(pin.id);
                                if (toolMode === 'wire') {
                                  const pt = getPinStageCoords(activeBoard.instanceId, pin.id);
                                  const ep: WireEndpoint = { kind: 'board_pin', boardId: activeBoard.instanceId, pinName: pin.id };
                                  if (pendingWireStart) connectWireEndpoints(pendingWireStart.endpoint, ep);
                                  else {
                                    setPendingWireStart({ endpoint: ep, x: pt.x, y: pt.y, label: getEndpointLabel(ep) });
                                    setCursorSvgPos(pt);
                                  }
                                } else if (pin.kind !== 'ground' && pin.kind !== 'power') {
                                  void handleToggleInput(pin.id, activeBoard.instanceId);
                                }
                              }}
                              className={`px-2 py-1.5 rounded-lg border flex items-center justify-between gap-1 text-left cursor-pointer font-mono tabular-nums ${
                                selectedSignal === pin.id
                                  ? 'bg-sky-500/15 border-sky-400/70 text-white'
                                  : info.high
                                    ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                                    : 'bg-[#0d1322] border-slate-800 text-slate-300'
                              }`}
                            >
                              <span className="text-[11px] font-bold truncate">{pin.id}</span>
                              <span className="text-[10px]">{info.volts.toFixed(1)}V</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5">
                      {mcuPinList.map((p) => {
                        const spec = getExternalPinSpec(boardFamily, p.name, logicHighV);
                        const info = getPinVoltageInfo(p.name, activeBoard.instanceId);
                        return (
                          <button
                            key={p.name}
                            type="button"
                            onClick={() => {
                              setSelectedSignal(p.name);
                              if (toolMode === 'wire') {
                                const pt = getPinStageCoords(activeBoard.instanceId, p.name);
                                const ep: WireEndpoint = { kind: 'board_pin', boardId: activeBoard.instanceId, pinName: p.name };
                                if (pendingWireStart) connectWireEndpoints(pendingWireStart.endpoint, ep);
                                else {
                                  setPendingWireStart({ endpoint: ep, x: pt.x, y: pt.y, label: getEndpointLabel(ep) });
                                  setCursorSvgPos(pt);
                                }
                              } else if (spec.kind !== 'ground' && spec.kind !== 'power') {
                                void handleToggleInput(p.name, activeBoard.instanceId);
                              }
                            }}
                            className={`px-2 py-1.5 rounded-lg border flex items-center justify-between gap-1 font-mono tabular-nums cursor-pointer ${
                              selectedSignal === p.name
                                ? 'bg-sky-500/20 border-sky-400 text-white'
                                : info.high
                                  ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                                  : 'bg-[#0d1322] border-slate-800 text-slate-300'
                            }`}
                          >
                            <span className="text-[11px] font-bold truncate">{p.name}</span>
                            <span className="text-[10px] text-slate-400">{info.volts.toFixed(1)}V</span>
                          </button>
                        );
                      })}
                    </div>
                  )
                )}

                {rightTab === 'board' && isActiveBoardFpga && activeBoard && (
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums bg-[#0d1322] border border-[#1d2942] rounded-lg px-2.5 py-2">
                      <span className="text-sky-300 font-bold text-[12px]">{hexDisplay}</span>
                      <span className="text-slate-400 text-[10px]">{binGroups.join(' ')}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        disabled={!powerOn}
                        onClick={() => {
                          setAllLedsActive(false);
                          setWalkActive((v) => !v);
                        }}
                        className={`h-7 rounded border text-[10px] font-semibold cursor-pointer ${
                          walkActive ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300' : 'bg-[#0d1322] border-slate-700 text-slate-300'
                        }`}
                      >
                        {walkActive ? 'Stop Walk' : 'Walk'}
                      </button>
                      <button
                        type="button"
                        disabled={!powerOn}
                        onClick={() => void handleApplySwitchPattern(0x0000)}
                        className="h-7 rounded bg-[#0d1322] border border-slate-700 text-[10px] font-mono text-slate-300 cursor-pointer"
                      >
                        Clear
                      </button>
                      <button
                        type="button"
                        disabled={!powerOn}
                        onClick={() => void handleApplySwitchPattern(0xffff)}
                        className="h-7 rounded bg-[#0d1322] border border-slate-700 text-[10px] font-mono text-slate-300 cursor-pointer"
                      >
                        All ON
                      </button>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {FPGA_SW_BITS.map((bit) => {
                        const isOn = (inputs[`sw[${bit}]`] ?? 0) === 1;
                        return (
                          <button
                            key={bit}
                            type="button"
                            disabled={!powerOn}
                            onClick={() => {
                              setSelectedSignal(`SW${bit}`);
                              void handleToggleInput(`SW${bit}`, activeBoard.instanceId);
                            }}
                            className={`h-10 rounded-md border flex flex-col items-center justify-center font-mono cursor-pointer ${
                              isOn ? 'bg-emerald-500/15 border-emerald-400/60 text-emerald-200' : 'bg-[#0d1322] border-slate-800 text-slate-400'
                            }`}
                          >
                            <span className="text-[9.5px] font-bold">SW{bit}</span>
                            <span className="text-[8.5px]">{isOn ? 'ON' : 'OFF'}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </aside>
          </>
        )}
      </div>

      {/* BOTTOM INNER SLIDE: Netlist / BOM, ERC Electrical Issues, Live Log */}
      {isBottomSlideOpen && (
        <div
          data-testid="twin-bottom-slide"
          className="bg-[#0b0f19] border-t border-[#1e293b] flex flex-col relative shrink-0 z-20"
          style={{ height: bottomHeight }}
        >
          <div
            onPointerDown={startBottomResize}
            onPointerMove={moveBottomResize}
            onPointerUp={endBottomResize}
            onPointerCancel={endBottomResize}
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize Digital Twin bottom panel"
            className="absolute top-0 left-0 w-full h-2 cursor-ns-resize touch-none hover:bg-amber-500/60 transition-colors z-30"
          />
          <div className="h-9 px-3 border-b border-[#182235] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setBottomTab('nets')}
                className={`h-9 px-2.5 text-[11px] font-semibold uppercase tracking-wider border-b-2 flex items-center gap-1.5 bg-transparent cursor-pointer whitespace-nowrap ${
                  bottomTab === 'nets' ? 'border-cyan-400 text-cyan-300' : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                <Network size={13} />
                <span>Nets ({wires.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setBottomTab('issues')}
                className={`h-9 px-2.5 text-[11px] font-semibold uppercase tracking-wider border-b-2 flex items-center gap-1.5 bg-transparent cursor-pointer whitespace-nowrap ${
                  bottomTab === 'issues' ? 'border-amber-400 text-amber-300' : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                <AlertTriangle size={13} />
                <span>Issues ({solvedCircuit.issues.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setBottomTab('log')}
                className={`h-9 px-2.5 text-[11px] font-semibold uppercase tracking-wider border-b-2 flex items-center gap-1.5 bg-transparent cursor-pointer whitespace-nowrap ${
                  bottomTab === 'log' ? 'border-emerald-400 text-emerald-300' : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                <Terminal size={13} />
                <span>Log ({telemetryLogs.length})</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setIsBottomSlideOpen(false)}
              aria-label="Minimize Bottom Slide"
              className="w-7 h-7 rounded hover:bg-[#19233a] text-slate-400 hover:text-white flex items-center justify-center bg-transparent border-none cursor-pointer"
            >
              <ChevronDown size={14} />
            </button>
          </div>

          <div className="flex-1 overflow-auto p-3 text-[11px] font-mono">
            {bottomTab === 'nets' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {modules.map((m) => {
                  const r = solvedCircuit.moduleReadings[m.id];
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setSelectedModuleId(m.id);
                        setRightTab('inspect');
                        setIsRightSlideOpen(true);
                      }}
                      className="rounded-lg bg-[#0d1424] hover:bg-[#131d34] border border-[#1d2942] px-2.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer tabular-nums"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {renderTemplateIcon(m.type, 13)}
                        <span className="text-white font-bold truncate">{m.label}</span>
                      </div>
                      <span className={r?.overVoltage ? 'text-rose-400 font-bold' : r?.high ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                        {(r?.volts ?? 0).toFixed(1)}V · {r?.statusTag || 'OPEN'}
                      </span>
                    </button>
                  );
                })}
                {wires.map((w) => {
                  const norm = normalizeWireEndpoints(w, modules, activeBoard?.instanceId || 'b1');
                  const tel = solvedCircuit.wireTelemetry[w.id];
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => {
                        setSelectedWireId(w.id);
                        setRightTab('inspect');
                        setIsRightSlideOpen(true);
                      }}
                      className="rounded-lg bg-[#0d1424] hover:bg-[#131d34] border border-[#1d2942] px-2.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer tabular-nums"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: w.color }} />
                        <span className="text-slate-200 truncate">
                          {norm ? `${getEndpointLabel(norm.from)} → ${getEndpointLabel(norm.to)}` : 'Wire'}
                        </span>
                      </div>
                      <span className={tel?.active ? 'text-emerald-400 font-bold' : 'text-slate-500'}>
                        {(tel?.volts ?? 0).toFixed(1)}V
                      </span>
                    </button>
                  );
                })}
                {modules.length === 0 && wires.length === 0 && (
                  <div className="col-span-full text-slate-500 text-center py-4">
                    Add parts from the left slide and connect wires between pins to inspect live nets.
                  </div>
                )}
              </div>
            )}

            {bottomTab === 'issues' && (
              solvedCircuit.issues.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center gap-1.5 text-emerald-400 py-4">
                  <CheckCircle2 size={18} />
                  <span className="font-sans font-semibold text-xs">0 Electrical Faults Detected</span>
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {solvedCircuit.issues.map((issue) => (
                    <button
                      key={issue.id}
                      type="button"
                      onClick={() => {
                        if (!issue.targetId) return;
                        if (modules.some((m) => m.id === issue.targetId)) {
                          setSelectedModuleId(issue.targetId);
                          setSelectedWireId(null);
                          openInspectorForSelection();
                          setIsRightSlideOpen(true);
                        } else if (placedBoards.some((b) => b.instanceId === issue.targetId)) {
                          setSelectedBoardId(issue.targetId);
                          setSelectedModuleId(null);
                          setSelectedWireId(null);
                          setRightTab('board');
                          setIsRightSlideOpen(true);
                        }
                      }}
                      className={`w-full text-left rounded-lg border px-3 py-2 flex items-center gap-2 transition-colors ${
                        issue.targetId ? 'cursor-pointer hover:brightness-110' : 'cursor-default'
                      } ${
                        issue.severity === 'error'
                          ? 'bg-rose-950/35 border-rose-500/45 text-rose-200'
                          : 'bg-amber-950/35 border-amber-500/45 text-amber-200'
                      }`}
                    >
                      <AlertTriangle size={14} className="shrink-0" />
                      <span className="font-bold shrink-0">[{issue.code}]</span>
                      <span className="font-sans">{issue.message}</span>
                    </button>
                  ))}
                </div>
              )
            )}

            {bottomTab === 'log' && (
              telemetryLogs.length === 0 ? (
                <div className="h-full flex items-center justify-center text-slate-500 py-4">
                  No bench events logged yet.
                </div>
              ) : (
                <div className="flex flex-col gap-1">
                  {telemetryLogs.map((ev) => (
                    <div key={ev.id} className="flex items-center gap-2 border-b border-[#182235]/60 pb-1">
                      <span className="text-slate-600 tabular-nums">{ev.time}</span>
                      <span
                        className={
                          ev.tone === 'success'
                            ? 'text-emerald-400'
                            : ev.tone === 'warn'
                              ? 'text-amber-300'
                              : 'text-slate-300'
                        }
                      >
                        {ev.text}
                      </span>
                    </div>
                  ))}
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default DigitalTwinStudio;

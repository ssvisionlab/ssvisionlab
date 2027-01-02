import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Cpu,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { apiClient } from '../core/api/ApiClient';
import { fetchSimulate, type DmmMode, type SimulateResponsePayload } from '../core/api/simulateClient';
import type { SolveCircuitResponse } from '../core/kernel/EngineeringAPI';
import {
  buildDynamicSchematic,
  normalizeCatalogPhysicalMeta,
  normalizeCatalogSchematicMeta,
} from '../electronics/catalog/catalogMetadata';
import type { ComponentCategory } from '../electronics/component/ComponentCategory';
import type { ComponentDefinition } from '../electronics/component/ComponentDefinition';
import { fetchCustomIcInternals } from '../electronics/customIc/customIcService';
import { CategorySection } from '../ui/components/library/CategorySection';
import { OFFICIAL_CATALOG_AUTHOR_ID } from '../ui/components/library/ComponentCard';
import { SearchBox } from '../ui/components/library/SearchBox';
import { buildLabWireAppearanceSvg, getLabVisualFamily, resolveLabLedState } from './labDutVisualModel';
import {
  buildLabDigitalSolveRequest,
  buildLabTestBenchRequest,
  classifyIcTesterSlot,
  getLabDutGroup,
  getLabFaultOptions,
  isLabDigitalDut,
  waitForLabRequest,
  type LabDut,
  type LabFault,
} from './labTestBenchBuilder';
import {
  LAB_DUT_GROUPS,
  WIRE_DUT,
  loadLabDutsShared,
  mapCustomIcToLabDut,
} from './labCatalogFallback';
import {
  DEFAULT_CRO_SETTINGS,
  DEFAULT_SIGGEN_SETTINGS,
  buildLocalIvCurve,
  buildLocalPreviewResponse,
  formatPartNumberBadge,
  getBottomDockMode,
  getDefaultInstrumentsForDut,
  isRateLimitError,
  type BenchInstrumentId,
  type CroSettings,
  type SignalGenSettings,
} from './labWorkbenchModel';
import { LabEsdStage, type ActiveProbeTarget } from './LabEsdStage';
import { BenchMultimeterFaceplate } from './LabInstrumentFaceplates';
import { HandheldIcTester } from './HandheldIcTester';
import { WanptekPsuFaceplate } from '../ui/panels/WanptekPsuFaceplate';
import {
  LabBottomDock,
  LabDiagnosticsDrawer,
  type LabTestVector,
  type LabTruthTableRow,
} from './LabBottomDock';
import { useContinuityBeeper } from './useContinuityBeeper';

interface ComponentLabWorkspaceProps {
  onExit: () => void;
}

type LabBatchStatus = 'PASS' | 'WARN' | 'FAIL';
type LeftDrawerTab = 'components' | 'properties';
type RightTesterTab = 'dmm' | 'psu' | 'ic_tester';

const TESTER_SERIES_RESISTANCE_OHM = 100;

const WIRE_MATERIALS = [
  'copper',
  'silver',
  'tinned_copper',
  'aluminum',
  'brass',
  'steel',
  'nichrome',
] as const;

class LabCatalogPlaceholderSimulation {}

function mapGroupToCategoryId(group: string): string {
  switch (group) {
    case 'Wires':
      return 'wires';
    case 'Passives':
      return 'passives';
    case 'Sources':
      return 'sources';
    case 'Semiconductors':
      return 'semiconductors';
    case 'Logic Gates':
      return 'logic_gates';
    case 'Standard ICs':
      return 'ics';
    case 'My / Custom ICs':
      return 'custom_ics';
    default:
      return 'misc';
  }
}

function buildDutPreviewDefinition(dut: LabDut): ComponentDefinition {
  const group = getLabDutGroup(dut);
  const categoryId = mapGroupToCategoryId(group);
  const family = getLabVisualFamily(dut);
  const partNumber = formatPartNumberBadge(dut);
  const normalizedPhysical = normalizeCatalogPhysicalMeta({ physical: dut.physical });
  const isOfficialStandardIc = group === 'Standard ICs' && !dut.isCustom && Boolean(partNumber);

  let componentSvg: string | null = null;
  let pins: Array<{ id: string; name: string; position: { x: number; y: number } }> = dut.ports.map(
    (port, idx) => ({
      id: port.id || port.name || `p${idx + 1}`,
      name: port.name || port.id || `P${idx + 1}`,
      position: { x: idx % 2 === 0 ? -24 : 24, y: Math.floor(idx / 2) * 16 - 16 },
    }),
  );

  try {
    if (family === 'wire') {
      componentSvg = buildLabWireAppearanceSvg(dut.defaultParams, 'none', 'schematic');
    } else {
      const inferredRenderType = family === 'ic' ? 'ic_box' : dut.id;
      const schematic =
        normalizeCatalogSchematicMeta({
          id: dut.id,
          displayName: dut.displayName,
          renderType: dut.renderType || inferredRenderType,
          ports: dut.ports,
          schematic: dut.schematic || (dut.isCustom ? { shape: 'ic_box' } : undefined),
        }) ||
        normalizeCatalogSchematicMeta({
          id: dut.id,
          renderType: dut.renderType || inferredRenderType,
          ports: dut.ports,
        });
      if (schematic) {
        const generated = buildDynamicSchematic(schematic, dut.displayName, dut.id);
        componentSvg = generated.componentSvg || generated.iconSvg || null;
        if (Array.isArray(generated.pins) && generated.pins.length > 0) {
          pins = generated.pins.map((pin) => ({
            id: pin.id,
            name: pin.name,
            position: { x: pin.position.x, y: pin.position.y },
          }));
        }
      }
    }
  } catch {
    componentSvg = null;
  }

  const def = {
    id: dut.id,
    displayName: dut.displayName,
    categoryId,
    description: dut.description || `${dut.displayName} (${group})`,
    svgPath: '',
    icon: family === 'ic' ? 'Cpu' : family === 'wire' ? 'Minus' : 'Zap',
    simulationClass: LabCatalogPlaceholderSimulation,
    tags: [group, dut.category, ...(partNumber ? [partNumber] : [])],
    pins,
    componentSvg,
    metadata: {
      renderType: dut.renderType || (family === 'ic' ? 'ic_box' : dut.id),
      isCustomIc: Boolean(dut.isCustom),
      customIcVisibility: dut.isCustom ? 'private' : undefined,
      isOfficial: isOfficialStandardIc,
      catalogSource: isOfficialStandardIc ? 'officialIC' : undefined,
      authorId: isOfficialStandardIc ? OFFICIAL_CATALOG_AUTHOR_ID : undefined,
      partNumber: isOfficialStandardIc ? partNumber : undefined,
      icPartNumber: isOfficialStandardIc ? partNumber : undefined,
      physical: normalizedPhysical || dut.physical,
      ports: dut.ports,
    },
  };

  return def as unknown as ComponentDefinition;
}

function propertyEntries(dut: LabDut): Array<[string, { type?: string; min?: number; max?: number; unit?: string }]> {
  if (dut.paramSchema && Object.keys(dut.paramSchema).length > 0) {
    return Object.entries(dut.paramSchema);
  }
  return Object.entries(dut.defaultParams)
    .filter(([k]) => k !== 'icPartNumber' && k !== 'partNumber')
    .map(([key, value]) => [
      key,
      { type: typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : 'string' },
    ]);
}

function formatPropertyLabel(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/^\w/, (ch) => ch.toUpperCase());
}

function getDmmCurrentMa(response: SimulateResponsePayload): number | null {
  if (response.dmm.value === null) return null;
  const value = Math.abs(response.dmm.value);
  const unit = response.dmm.unit.trim().toLowerCase();
  if (unit === 'a') return value * 1000;
  if (unit === 'ma') return value;
  if (unit === 'µa' || unit === 'ua') return value * 0.001;
  return null;
}

function createLinkedAbortController(parentSignal: AbortSignal, timeoutMs: number, timeoutReason: string) {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort(parentSignal.reason || 'Test run cancelled.');
  if (parentSignal.aborted) {
    onParentAbort();
  } else {
    parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }
  const timer = window.setTimeout(() => controller.abort(timeoutReason), timeoutMs);
  const cleanup = () => {
    window.clearTimeout(timer);
    parentSignal.removeEventListener('abort', onParentAbort);
  };
  return { controller, cleanup };
}

export function ComponentLabWorkspace(_props: ComponentLabWorkspaceProps) {
  // Catalog state
  const [duts, setDuts] = useState<LabDut[]>([WIRE_DUT]);
  const [selectedId, setSelectedId] = useState('wire');
  const [search, setSearch] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [catalogStatus, setCatalogStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [catalogWarning, setCatalogWarning] = useState('');

  // Left sidebar tabs matching SchematicWorkspace template (Components | Properties)
  const [leftTab, setLeftTab] = useState<LeftDrawerTab>('components');

  // DUT & Instrument leads — strictly unwired & powered OFF until the user connects them
  const [properties, setProperties] = useState<Record<string, unknown>>(WIRE_DUT.defaultParams);
  const [fault, setFault] = useState<LabFault>('none');
  const [dmmMode, setDmmMode] = useState<DmmMode>('vdc');
  const [redPin, setRedPin] = useState('');
  const [blackPin, setBlackPin] = useState('');
  const [psuVoltageV, setPsuVoltageV] = useState(5);
  const [psuCurrentLimitA, setPsuCurrentLimitA] = useState(1);
  const [psuOcpEnabled, setPsuOcpEnabled] = useState(true);
  const [psuOutputEnabled, setPsuOutputEnabled] = useState(false);
  const [psuPosPin, setPsuPosPin] = useState('');
  const [psuNegPin, setPsuNegPin] = useState('');
  const [psuGndPin, setPsuGndPin] = useState('');
  const [ch1Pin, setCh1Pin] = useState('');
  const [ch2Pin, setCh2Pin] = useState('');
  const [sigPin, setSigPin] = useState('');
  const [laPins, setLaPins] = useState<Record<number, string>>({});
  const [activeProbe, setActiveProbe] = useState<ActiveProbeTarget>(null);
  const [beepMuted, setBeepMuted] = useState(false);

  // Instrument selection & horizontal dock state
  const [activeInstruments, setActiveInstruments] = useState<BenchInstrumentId[]>(['dmm', 'cro', 'siggen']);
  const [sigGen, setSigGen] = useState<SignalGenSettings>({
    ...DEFAULT_SIGGEN_SETTINGS,
    enabled: false,
  });
  const [cro, setCro] = useState<CroSettings>(DEFAULT_CRO_SETTINGS);
  const [probeCompEnabled, setProbeCompEnabled] = useState(false);

  // Resizable bottom dock & right-rail tester tab (Multimeter | PSU | IC Checker)
  const [dockHeightPx, setDockHeightPx] = useState(292);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [rightTab, setRightTab] = useState<RightTesterTab>('dmm');
  const centerAreaRef = useRef<HTMLDivElement | null>(null);

  // Solver state
  const [autoSolvePaused, setAutoSolvePaused] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [result, setResult] = useState<SimulateResponsePayload | null>(null);
  const [branchCurrentMa, setBranchCurrentMa] = useState<number | null>(null);
  const [curve, setCurve] = useState<Array<{ volts: number; amps: number }>>([]);
  const [truthTable, setTruthTable] = useState<LabTruthTableRow[]>([]);
  const [digitalInputs, setDigitalInputs] = useState<Record<string, 0 | 1>>({});
  const [latestOutputs, setLatestOutputs] = useState<Record<string, 0 | 1 | 'Z'>>({});
  const [timingHistory, setTimingHistory] = useState<Array<Record<string, 0 | 1>>>([]);
  const [testVectors, setTestVectors] = useState<LabTestVector[]>([]);
  const [suiteStamp, setSuiteStamp] = useState<'PASS' | 'FAIL' | null>(null);
  const [batchResults] = useState<Record<string, LabBatchStatus>>({});
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);

  const activeRunRef = useRef<AbortController | null>(null);
  const activeRunTimeoutRef = useRef<number | null>(null);
  const autoSolveTimerRef = useRef<number | null>(null);

  const selectedDut = useMemo(
    () => duts.find((dut) => dut.id === selectedId) || WIRE_DUT,
    [duts, selectedId],
  );
  const filteredDuts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return duts.filter((dut) => {
      if (!query) return true;
      const part = formatPartNumberBadge(dut) || '';
      return `${dut.displayName} ${dut.id} ${dut.category} ${part}`.toLowerCase().includes(query);
    });
  }, [duts, search]);

  // Build reusable ComponentDefinition previews for the workspace CategorySection / ComponentCard
  const cardDefinitionsById = useMemo(() => {
    const map = new Map<string, ComponentDefinition>();
    for (const dut of duts) {
      map.set(dut.id, buildDutPreviewDefinition(dut));
    }
    return map;
  }, [duts]);

  const digitalDut = isLabDigitalDut(selectedDut);
  const inputPins = useMemo(
    () =>
      digitalDut
        ? selectedDut.ports.filter(
            (port) =>
              /^(in|input)/i.test(port.direction || '') &&
              !/^(vcc|vdd|v\+|gnd|vss|v-|0v)$/i.test(port.name),
          )
        : [],
    [digitalDut, selectedDut],
  );
  const outputPins = useMemo(
    () =>
      digitalDut
        ? selectedDut.ports.filter(
            (port) =>
              /^(out|output|bidir)/i.test(port.direction || '') &&
              !/^(vcc|vdd|v\+|gnd|vss|v-|0v)$/i.test(port.name),
          )
        : [],
    [digitalDut, selectedDut],
  );
  const faultOptions = useMemo(() => getLabFaultOptions(selectedDut), [selectedDut]);
  const dockMode = useMemo(() => getBottomDockMode(activeInstruments, selectedDut), [activeInstruments, selectedDut]);
  const catalogIcStats = useMemo(() => {
    const supported = duts.filter((d) => classifyIcTesterSlot(d) === 'supported');
    return {
      total: supported.length,
      samePinCount: supported.filter((d) => d.ports.length === selectedDut.ports.length).length,
    };
  }, [duts, selectedDut.ports.length]);
  const showDmmPanel = rightTab === 'dmm';
  const showCroLead = true;
  const effectiveDmmMode: Exclude<DmmMode, 'vac'> = dmmMode === 'vac' ? 'vdc' : dmmMode;
  // Wanptek PSU powers the DUT ONLY when its output switch is ON and both + and − leads are manually wired
  const isPsuWiredAndOn = Boolean(psuOutputEnabled && psuPosPin && psuNegPin);
  const effectiveBenchMode: 'dmm' | 'psu' =
    isPsuWiredAndOn &&
    effectiveDmmMode !== 'ohm' &&
    effectiveDmmMode !== 'continuity' &&
    effectiveDmmMode !== 'diode'
      ? 'psu'
      : 'dmm';

  // Expose transistor hFE (beta) to the reused MAS830L multimeter hFE dial stop
  const probedHfe = useMemo(() => {
    const idAndCat = `${selectedDut.id} ${selectedDut.category}`.toLowerCase();
    if (!/(bjt|npn|pnp|transistor|2n2222|bc547|bc557|2n3904|2n3906)/.test(idAndCat)) {
      return null;
    }
    const raw = Number(
      properties.beta ?? properties.hfe ?? properties.hFE ?? selectedDut.defaultParams.beta ?? selectedDut.defaultParams.hfe,
    );
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  }, [selectedDut, properties]);

  // Web Audio continuity beep (active only when continuity mode closes path & not muted)
  const continuityActive = Boolean(
    result?.dmm.continuityBeep && dmmMode === 'continuity' && showDmmPanel,
  );
  const { unlockAudio } = useContinuityBeeper(continuityActive, beepMuted);

  const cancelActiveRun = useCallback(() => {
    activeRunRef.current?.abort('Lab settings changed');
    activeRunRef.current = null;
    if (activeRunTimeoutRef.current !== null) {
      window.clearTimeout(activeRunTimeoutRef.current);
      activeRunTimeoutRef.current = null;
    }
    setBusy(false);
  }, []);

  useEffect(() => () => {
    activeRunRef.current?.abort('Lab closed');
    if (activeRunTimeoutRef.current !== null) window.clearTimeout(activeRunTimeoutRef.current);
    if (autoSolveTimerRef.current !== null) window.clearTimeout(autoSolveTimerRef.current);
  }, []);

  // Load catalog using shared cache & deduplicated promise (fixes HTTP 429 on mount)
  const loadCatalog = useCallback(async (forceRefresh = false) => {
    setCatalogStatus('loading');
    setCatalogWarning('');
    try {
      const loaded = await loadLabDutsShared({ forceRefresh });
      setDuts(loaded.duts);
      setCatalogStatus('ready');
      setCatalogWarning(loaded.warning);
      if (loaded.rateLimited) {
        setRateLimited(true);
        setAutoSolvePaused(true);
      }
    } catch (err) {
      setCatalogStatus('error');
      setCatalogWarning(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void loadCatalog(false);
  }, [loadCatalog]);

  // Reset per-DUT state — NEVER auto-connect probes, PSU, or SigGen on selection
  useEffect(() => {
    cancelActiveRun();
    setProperties(selectedDut.defaultParams);
    setFault('none');
    setActiveProbe(null);
    setRedPin('');
    setBlackPin('');
    setPsuPosPin('');
    setPsuNegPin('');
    setPsuGndPin('');
    setPsuOutputEnabled(false);
    setSigPin('');
    setCh1Pin('');
    setCh2Pin('');
    setLaPins({});
    setSigGen((prev) => ({ ...prev, enabled: false }));
    const defaults = getDefaultInstrumentsForDut(selectedDut);
    setActiveInstruments(defaults);
    setRightTab(classifyIcTesterSlot(selectedDut) === 'supported' ? 'ic_tester' : 'dmm');
    setResult(null);
    setBranchCurrentMa(null);
    setCurve([]);
    setTruthTable([]);
    setTimingHistory([]);
    setLatestOutputs({});
    setSuiteStamp(null);
    const isDig = isLabDigitalDut(selectedDut);
    const inList = isDig
      ? selectedDut.ports.filter((pin) => /^(in|input)/i.test(pin.direction || '') && !/^(vcc|vdd|v\+|gnd|vss|v-|0v)$/i.test(pin.name))
      : [];
    const outList = isDig
      ? selectedDut.ports.filter((pin) => /^(out|output|bidir)/i.test(pin.direction || '') && !/^(vcc|vdd|v\+|gnd|vss|v-|0v)$/i.test(pin.name))
      : [];
    setDigitalInputs(Object.fromEntries(inList.map((pin) => [pin.name, 0])));
    setTestVectors([
      {
        inputs: Object.fromEntries(inList.map((pin) => [pin.name, 0])),
        expected: Object.fromEntries(outList.map((pin) => [pin.name, 0])),
      },
    ]);
  }, [selectedDut, cancelActiveRun]);

  const startRun = () => {
    cancelActiveRun();
    const controller = new AbortController();
    activeRunRef.current = controller;
    activeRunTimeoutRef.current = window.setTimeout(
      () => controller.abort('Lab sweep timed out after 90 seconds.'),
      90000,
    );
    setBusy(true);
    return controller;
  };

  const finishRun = (controller: AbortController) => {
    if (activeRunRef.current !== controller) return;
    activeRunRef.current = null;
    if (activeRunTimeoutRef.current !== null) {
      window.clearTimeout(activeRunTimeoutRef.current);
      activeRunTimeoutRef.current = null;
    }
    setBusy(false);
  };

  const ensureDutInternals = async (dut: LabDut): Promise<LabDut> => {
    if (!dut.isCustom || dut.internal?.components?.length) return dut;
    const full = await fetchCustomIcInternals(dut.id);
    const mapped = mapCustomIcToLabDut(full);
    setDuts((previous) => previous.map((item) => (item.id === mapped.id ? mapped : item)));
    return mapped;
  };

  const applyLocalPreview = useCallback(() => {
    const hasDmmPair = Boolean(redPin && blackPin);
    const hasPsuPair = Boolean(psuOutputEnabled && psuPosPin && psuNegPin);
    if (!hasDmmPair && !hasPsuPair) {
      setResult(null);
      setBranchCurrentMa(null);
      return null;
    }
    const preview = buildLocalPreviewResponse(selectedDut, {
      properties,
      fault,
      mode: effectiveBenchMode,
      dmmMode: effectiveDmmMode,
      redPin: redPin || psuPosPin,
      blackPin: blackPin || psuNegPin,
      supplyVoltage: psuOutputEnabled ? psuVoltageV : 0,
      seriesResistance: 0,
      outputEnabled: hasPsuPair,
    });
    setResult(preview);
    setBranchCurrentMa(resolveLabLedState(preview, fault).currentMa);
    return preview;
  }, [
    selectedDut,
    properties,
    fault,
    effectiveBenchMode,
    effectiveDmmMode,
    redPin,
    blackPin,
    psuOutputEnabled,
    psuPosPin,
    psuNegPin,
    psuVoltageV,
  ]);

  const runSimulation = async (
    controller: AbortController,
    request: ReturnType<typeof buildLabTestBenchRequest>,
    timeoutMs = 10000,
  ) => {
    const linked = createLinkedAbortController(
      controller.signal,
      timeoutMs,
      `Solver request timed out after ${Math.round(timeoutMs / 1000)} seconds.`,
    );
    try {
      const response = await waitForLabRequest(
        fetchSimulate({}, request, linked.controller.signal),
        linked.controller.signal,
      );
      if (controller.signal.aborted) {
        throw new Error(String(controller.signal.reason || 'Test run cancelled.'));
      }
      return response;
    } finally {
      linked.cleanup();
    }
  };

  const runDigitalSolve = async (
    controller: AbortController,
    inputs: Record<string, 0 | 1>,
    dutOverride?: LabDut,
  ): Promise<Record<string, 0 | 1>> => {
    const targetDut = dutOverride || selectedDut;
    const request = buildLabDigitalSolveRequest(targetDut, inputs);
    const linked = createLinkedAbortController(
      controller.signal,
      10000,
      'Logic solver request timed out after 10 seconds.',
    );
    try {
      const response = await waitForLabRequest(
        apiClient.post<SolveCircuitResponse>('/api/solve-circuit', request.payload, undefined, {
          silent: true,
          signal: linked.controller.signal,
        }),
        linked.controller.signal,
      );
      if (controller.signal.aborted) {
        throw new Error(String(controller.signal.reason || 'Test run cancelled.'));
      }
      if (!response.valid || !response.values) {
        throw new Error(response.error || 'The logic evaluator did not return output values.');
      }
      return Object.fromEntries(
        Object.entries(request.outputNodes).map(([pin, node]) => {
          const value = response.values?.[node];
          if (value !== 0 && value !== 1) {
            throw new Error(`Logic evaluator did not return a binary value for "${pin}".`);
          }
          return [pin, fault === 'stuck_high' ? 1 : fault === 'stuck_low' ? 0 : value];
        }),
      ) as Record<string, 0 | 1>;
    } finally {
      linked.cleanup();
    }
  };

  const runSingle = useCallback(async (fromAutoSolve = false) => {
    if (fromAutoSolve && (autoSolvePaused || rateLimited)) {
      applyLocalPreview();
      return;
    }

    const controller = startRun();
    try {
      const activeDut = await ensureDutInternals(selectedDut);
      if (activeRunRef.current !== controller) return;

      const logicPinsPayload = Object.entries(laPins)
        .map(([k, pin]) => ({ channel: Number(k), pin }))
        .filter((entry) => Boolean(entry.pin));
      const hasSigConnection = Boolean(
        sigGen.enabled && (sigPin || ch1Pin === 'SIGGEN.OUT' || ch2Pin === 'SIGGEN.OUT' || logicPinsPayload.some((lp) => lp.pin === 'SIGGEN.OUT')),
      );

      if (isLabDigitalDut(activeDut) && inputPins.length > 0 && outputPins.length > 0) {
        const outputs = await runDigitalSolve(controller, digitalInputs, activeDut);
        if (activeRunRef.current !== controller) return;
        setLatestOutputs(outputs);
        if (!hasSigConnection && !probeCompEnabled) {
          setResult(null);
          setBranchCurrentMa(null);
        }
        const inputMap = Object.fromEntries(
          inputPins.map((pin) => [pin.name, (digitalInputs[pin.name] ? 1 : 0) as 0 | 1]),
        );
        setTimingHistory((prev) => [...prev.slice(-15), { ...inputMap, ...outputs }]);
        setStatus('Digital outputs solved by the Engineering Kernel.');
        return;
      }

      const hasDmmPair = Boolean(redPin && blackPin);
      const hasPsuPair = Boolean(psuOutputEnabled && psuPosPin && psuNegPin);
      if (!hasDmmPair && !hasPsuPair && !hasSigConnection && !probeCompEnabled) {
        setResult(null);
        setBranchCurrentMa(null);
        setStatus('Connect test leads or BNC patch cables to begin measuring.');
        return;
      }

      const scopeDurationSec = Math.max(
        1e-4,
        ((cro.timePerDivMs / 1000) * 10) / 0.75,
      );
      const isSigDrivingDut = Boolean(
        hasSigConnection && sigPin && sigPin !== 'SIGGEN.OUT' && activeDut.ports.some((p) => p.name === sigPin),
      );
      const request = buildLabTestBenchRequest(activeDut, {
        properties,
        fault,
        mode: effectiveBenchMode,
        dmmMode: effectiveDmmMode,
        redPin: redPin || psuPosPin || activeDut.ports[0]?.name || '',
        blackPin: blackPin || psuNegPin || activeDut.ports[1]?.name || activeDut.ports[0]?.name || '',
        psuPosPin,
        psuNegPin,
        supplyVoltage: psuOutputEnabled ? psuVoltageV : 0,
        seriesResistance: isSigDrivingDut ? 50 : 0,
        digitalInputs,
        timebase: { durationSec: scopeDurationSec, sampleCount: 280 },
        signalGenerator: hasSigConnection
          ? {
              enabled: sigGen.enabled,
              waveform: sigGen.waveform,
              frequencyHz: sigGen.frequencyHz,
              amplitudeVpp: sigGen.amplitudeVpp,
              offsetV: sigGen.offsetV,
              dutyCyclePct: sigGen.dutyCyclePct,
            }
          : undefined,
        probeComp: probeCompEnabled,
        sigPin,
        ch1Pin,
        ch2Pin,
        logicPins: logicPinsPayload,
      });
      const next = await runSimulation(controller, request);
      if (activeRunRef.current !== controller) return;

      setResult(next);
      const immediateCurrentMa =
        effectiveDmmMode === 'a'
          ? getDmmCurrentMa(next) ?? resolveLabLedState(next, fault).currentMa
          : resolveLabLedState(next, fault).currentMa;
      setBranchCurrentMa(immediateCurrentMa);
      setStatus(
        next.source === 'backend'
          ? 'Solved by the shared Engineering Kernel.'
          : 'Backend unavailable — showing local analytical preview.',
      );

      if (next.source === 'backend' && rateLimited) {
        setRateLimited(false);
      }
    } catch (error) {
      if (activeRunRef.current !== controller) return;
      if (isRateLimitError(error)) {
        setRateLimited(true);
        setAutoSolvePaused(true);
        applyLocalPreview();
        setStatus('Auto-solve paused (HTTP 429 rate limit). Showing local preview.');
      } else {
        applyLocalPreview();
        setStatus(error instanceof Error ? error.message : String(error));
      }
    } finally {
      finishRun(controller);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selectedDut,
    properties,
    fault,
    effectiveBenchMode,
    effectiveDmmMode,
    redPin,
    blackPin,
    psuPosPin,
    psuNegPin,
    psuOutputEnabled,
    psuVoltageV,
    digitalInputs,
    sigGen,
    cro.timePerDivMs,
    probeCompEnabled,
    ch1Pin,
    ch2Pin,
    sigPin,
    laPins,
    inputPins,
    outputPins,
    autoSolvePaused,
    rateLimited,
    applyLocalPreview,
  ]);

  // 250ms debounced auto-solve on any parameter, fault, dial mode, probe, or input change
  useEffect(() => {
    if (autoSolveTimerRef.current !== null) {
      window.clearTimeout(autoSolveTimerRef.current);
    }
    if (autoSolvePaused || rateLimited) {
      if (!digitalDut) {
        applyLocalPreview();
      }
      return;
    }
    autoSolveTimerRef.current = window.setTimeout(() => {
      void runSingle(true);
    }, 250);
    return () => {
      if (autoSolveTimerRef.current !== null) window.clearTimeout(autoSolveTimerRef.current);
    };
  }, [
    selectedDut.id,
    properties,
    fault,
    dmmMode,
    redPin,
    blackPin,
    psuPosPin,
    psuNegPin,
    psuOutputEnabled,
    psuVoltageV,
    digitalInputs,
    sigGen,
    cro.timePerDivMs,
    probeCompEnabled,
    ch1Pin,
    ch2Pin,
    sigPin,
    laPins,
    autoSolvePaused,
    rateLimited,
    digitalDut,
    applyLocalPreview,
    runSingle,
  ]);

  const runCurveTrace = async () => {
    if (rateLimited) {
      const localPts = buildLocalIvCurve(selectedDut, properties, fault, TESTER_SERIES_RESISTANCE_OHM);
      setCurve(localPts);
      setStatus('Rate-limited (429) — showing local preview I-V curve.');
      return;
    }
    const controller = startRun();
    const voltages: number[] = [];
    for (let voltage = 0; voltage <= 24; voltage += 2) voltages.push(voltage);
    setStatus(`Tracing I-V: 0/${voltages.length} points…`);
    setCurve([]);
    try {
      const points: Array<{ volts: number; amps: number }> = [];
      const batchSize = 4;
      for (let i = 0; i < voltages.length; i += batchSize) {
        if (controller.signal.aborted) break;
        const slice = voltages.slice(i, i + batchSize);
        const batchResults = await Promise.all(
          slice.map(async (voltage) => {
            const response = await runSimulation(
              controller,
              buildLabTestBenchRequest(selectedDut, {
                properties,
                fault,
                mode: 'psu',
                dmmMode: 'a',
                redPin,
                blackPin,
                supplyVoltage: voltage,
                seriesResistance: TESTER_SERIES_RESISTANCE_OHM,
              }),
              8000,
            );
            if (response.source !== 'backend') {
              throw new Error('HTTP 429 or backend unavailable during I-V sweep.');
            }
            const rawMa = getDmmCurrentMa(response) ?? resolveLabLedState(response, fault).currentMa;
            const amps = rawMa !== null ? rawMa / 1000 : Math.abs(response.dmm.value || 0);
            return { volts: voltage, amps };
          }),
        );
        if (activeRunRef.current !== controller) return;
        points.push(...batchResults);
        points.sort((a, b) => a.volts - b.volts);
        setCurve([...points]);
        setStatus(`Tracing I-V: ${points.length}/${voltages.length} points…`);
      }
      if (activeRunRef.current !== controller) return;
      setStatus(`${points.length}-point I-V sweep solved by the Engineering Kernel.`);
    } catch (error) {
      if (activeRunRef.current !== controller) return;
      if (isRateLimitError(error)) {
        setRateLimited(true);
        setAutoSolvePaused(true);
        setCurve(buildLocalIvCurve(selectedDut, properties, fault, TESTER_SERIES_RESISTANCE_OHM));
        setStatus('I-V sweep paused (429) — showing local preview curve.');
      } else {
        setStatus(error instanceof Error ? error.message : String(error));
      }
    } finally {
      finishRun(controller);
    }
  };

  const runTruthTable = async () => {
    if (!digitalDut || inputPins.length > 6 || inputPins.length === 0 || outputPins.length === 0) return;
    const controller = startRun();
    setTruthTable([]);
    setStatus(`Solving truth table (${2 ** inputPins.length} vectors)…`);
    try {
      const activeDut = await ensureDutInternals(selectedDut);
      if (activeRunRef.current !== controller) return;
      const baseStates = Object.fromEntries(inputPins.map((pin) => [pin.name, 0 as 0 | 1]));
      const baseRequest = buildLabDigitalSolveRequest(activeDut, baseStates);
      const linked = createLinkedAbortController(controller.signal, 12000, 'Truth table timed out.');
      let rows: LabTruthTableRow[] | null = null;
      try {
        const response = await waitForLabRequest(
          apiClient.post<SolveCircuitResponse>(
            '/api/solve-circuit',
            { ...baseRequest.payload, truth_table: true },
            undefined,
            { silent: true, signal: linked.controller.signal },
          ),
          linked.controller.signal,
        );
        if (response.valid && Array.isArray(response.truth_table) && response.truth_table.length > 0) {
          rows = response.truth_table.map((entry) => {
            const inputMap = Object.fromEntries(
              inputPins.map((pin) => {
                const key = baseRequest.inputNodes[pin.name] || pin.name;
                const val = entry.inputs?.[key] ?? entry.inputs?.[pin.name] ?? 0;
                return [pin.name, (val ? 1 : 0) as 0 | 1];
              }),
            );
            const outputMap = Object.fromEntries(
              Object.entries(baseRequest.outputNodes).map(([pin, node]) => {
                const rawVal = entry.outputs?.[node];
                const val = fault === 'stuck_high' ? 1 : fault === 'stuck_low' ? 0 : rawVal ? 1 : 0;
                return [pin, val as 0 | 1];
              }),
            );
            return {
              inputs: inputPins.map((pin) => `${pin.name}=${inputMap[pin.name]}`).join(' '),
              outputs: Object.entries(outputMap).map(([pin, value]) => `${pin}=${value}`).join(' '),
              inputMap,
              outputMap,
            };
          });
        }
      } catch (err) {
        if (isRateLimitError(err)) {
          setRateLimited(true);
          setAutoSolvePaused(true);
        }
      } finally {
        linked.cleanup();
      }
      if (!rows && !controller.signal.aborted) {
        const total = 2 ** inputPins.length;
        const vectors: Array<Record<string, 0 | 1>> = [];
        for (let v = 0; v < total; v += 1) {
          vectors.push(
            Object.fromEntries(
              inputPins.map((pin, idx) => [pin.name, ((v >> (inputPins.length - idx - 1)) & 1) as 0 | 1]),
            ),
          );
        }
        rows = [];
        for (let i = 0; i < vectors.length; i += 4) {
          if (controller.signal.aborted) break;
          const batch = vectors.slice(i, i + 4);
          const solved = await Promise.all(
            batch.map(async (states) => {
              const outputs = await runDigitalSolve(controller, states, activeDut);
              return {
                inputs: inputPins.map((pin) => `${pin.name}=${states[pin.name]}`).join(' '),
                outputs: Object.entries(outputs).map(([pin, value]) => `${pin}=${value}`).join(' '),
                inputMap: states,
                outputMap: outputs,
              };
            }),
          );
          if (activeRunRef.current !== controller) return;
          rows.push(...solved);
          setTruthTable([...rows]);
        }
      }
      if (activeRunRef.current !== controller || !rows) return;
      setTruthTable(rows);
      setSuiteStamp('PASS');
      setStatus(`${rows.length} truth-table vectors verified.`);
    } catch (error) {
      if (activeRunRef.current === controller) {
        if (isRateLimitError(error)) {
          setRateLimited(true);
          setAutoSolvePaused(true);
        }
        setStatus(error instanceof Error ? error.message : String(error));
      }
    } finally {
      finishRun(controller);
    }
  };

  const runTestSuite = async () => {
    if (!digitalDut || !inputPins.length || !outputPins.length || testVectors.length === 0) return;
    const controller = startRun();
    try {
      const activeDut = await ensureDutInternals(selectedDut);
      const evaluated: LabTestVector[] = [];
      for (const vector of testVectors) {
        const actual = await runDigitalSolve(controller, vector.inputs, activeDut);
        evaluated.push({ ...vector, actual });
      }
      if (activeRunRef.current !== controller) return;
      setTestVectors(evaluated);
      const passed = evaluated.filter((row) =>
        outputPins.every((pin) => row.expected[pin.name] === row.actual?.[pin.name]),
      ).length;
      setSuiteStamp(passed === evaluated.length ? 'PASS' : 'FAIL');
      setStatus(`${passed}/${evaluated.length} expected vectors passed.`);
    } catch (error) {
      if (activeRunRef.current === controller) {
        setSuiteStamp('FAIL');
        setStatus(error instanceof Error ? error.message : String(error));
      }
    } finally {
      finishRun(controller);
    }
  };

  const handlePinClick = (pinName: string) => {
    unlockAudio();
    if (activeProbe === 'red') {
      setRedPin(pinName);
      setActiveProbe(null);
    } else if (activeProbe === 'black') {
      setBlackPin(pinName);
      setActiveProbe(null);
    } else if (activeProbe === 'psu_pos') {
      setPsuPosPin(pinName);
      setActiveProbe(null);
    } else if (activeProbe === 'psu_gnd') {
      setPsuGndPin(pinName);
      setActiveProbe(null);
    } else if (activeProbe === 'psu_neg') {
      setPsuNegPin(pinName);
      setActiveProbe(null);
    } else if (activeProbe === 'ch1') {
      setCh1Pin(pinName);
      setActiveProbe(null);
    } else if (activeProbe === 'ch2') {
      setCh2Pin(pinName);
      setActiveProbe(null);
    } else if (activeProbe === 'sig') {
      setSigPin(pinName);
      setActiveProbe(null);
    } else if (activeProbe?.startsWith('la:')) {
      const chIdx = Number(activeProbe.slice(3)) || 0;
      setLaPins((prev) => ({ ...prev, [chIdx]: pinName }));
      setActiveProbe(null);
    }
  };

  const handleClearChannel = (target: Exclude<ActiveProbeTarget, null>) => {
    if (target === 'red') setRedPin('');
    else if (target === 'black') setBlackPin('');
    else if (target === 'psu_pos') setPsuPosPin('');
    else if (target === 'psu_gnd') setPsuGndPin('');
    else if (target === 'psu_neg') setPsuNegPin('');
    else if (target === 'ch1') setCh1Pin('');
    else if (target === 'ch2') setCh2Pin('');
    else if (target === 'sig') setSigPin('');
    else if (target.startsWith('la:')) {
      const chIdx = Number(target.slice(3)) || 0;
      setLaPins((prev) => {
        const next = { ...prev };
        delete next[chIdx];
        return next;
      });
    }
    if (activeProbe === target) setActiveProbe(null);
  };

  const handleStartDockResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = dockHeightPx;
    const areaH = centerAreaRef.current?.getBoundingClientRect().height ?? 720;
    const maxH = Math.max(220, areaH - 276); // Guarantee >=260px for ESD Bench + divider
    const onMove = (moveEvent: PointerEvent) => {
      const delta = startY - moveEvent.clientY;
      setDockCollapsed(false);
      setDockHeightPx(Math.round(Math.max(180, Math.min(maxH, startH + delta))));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const toggleGroup = (group: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [group]: !prev[group] }));
  };

  const toggleDigitalInput = (pinName: string) => {
    setDigitalInputs((prev) => ({ ...prev, [pinName]: prev[pinName] ? 0 : 1 }));
  };

  const handleSelectDut = (dutId: string | null) => {
    if (!dutId) return;
    setSelectedId(dutId);
  };

  const pinLogicStates: Record<string, 0 | 1 | 'Z'> = useMemo(
    () => ({ ...digitalInputs, ...latestOutputs }),
    [digitalInputs, latestOutputs],
  );
  const selectedPartBadge = formatPartNumberBadge(selectedDut);
  const selectedGroup = getLabDutGroup(selectedDut);
  const selectedBatchStatus = batchResults[selectedDut.id];

  return (
    <div className="h-[calc(100vh-52px)] max-h-[calc(100vh-52px)] min-h-0 flex flex-col overflow-hidden overflow-x-auto bg-[#060a12] text-slate-200 font-sans">
      {/* Direct 3-Column Minimal Workbench: Components & Properties | ESD Bench + Horizontal Instruments | Multimeter & IC Checker */}
      <div className="flex-1 min-h-0 min-w-[820px] md:min-w-0 overflow-hidden grid grid-cols-[224px_minmax(0,1fr)_272px] lg:grid-cols-[252px_minmax(0,1fr)_292px] xl:grid-cols-[260px_minmax(0,1fr)_300px]">
        {/* LEFT SIDEBAR: Exact Workspace Template (Components | Properties Tabs) */}
        <aside className="min-h-0 h-full overflow-hidden bg-[#090e1a] border-r border-[#1d2840] flex flex-col">
          <div className="px-2 pt-2 pb-1.5 border-b border-[#182235] bg-[#080c17] shrink-0">
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#060a13] border border-[#182235]">
              <button
                type="button"
                data-testid="lab-left-tab-components"
                onClick={() => setLeftTab('components')}
                className={`h-6 rounded-md text-[10px] font-bold uppercase tracking-wider cursor-pointer border-none transition-colors ${
                  leftTab === 'components'
                    ? 'bg-[#162038] text-cyan-300'
                    : 'bg-transparent text-slate-400 hover:text-white'
                }`}
              >
                Components
              </button>
              <button
                type="button"
                data-testid="lab-left-tab-properties"
                onClick={() => setLeftTab('properties')}
                className={`h-6 rounded-md text-[10px] font-bold uppercase tracking-wider cursor-pointer border-none transition-colors inline-flex items-center justify-center gap-1.5 ${
                  leftTab === 'properties'
                    ? 'bg-[#162038] text-sky-300'
                    : 'bg-transparent text-slate-400 hover:text-white'
                }`}
              >
                <span>Properties</span>
                {fault !== 'none' && (
                  <span
                    aria-label="Active fault injected"
                    title="Non-healthy fault is active"
                    className="w-1.5 h-1.5 rounded-full bg-rose-400 shadow-[0_0_6px_#fb7185]"
                  />
                )}
              </button>
            </div>
          </div>

          {/* Tab Body */}
          {leftTab === 'components' ? (
            <div className="flex-1 min-h-0 flex flex-col p-2.5 gap-2.5 overflow-hidden">
              {/* Reused Workspace SearchBox + Refresh */}
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="flex-1 min-w-0">
                  <SearchBox value={search} onChange={setSearch} />
                </div>
                <button
                  type="button"
                  title="Refresh catalog"
                  aria-label="Refresh catalog"
                  onClick={() => void loadCatalog(true)}
                  className="w-[34px] h-[34px] rounded-lg border border-[#1d2942] bg-[#0d1424] text-slate-400 hover:text-cyan-200 hover:border-[#38BDF8]/60 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                >
                  <RefreshCw size={13} className={catalogStatus === 'loading' ? 'animate-spin' : ''} />
                </button>
              </div>

              {catalogWarning && (
                <div className="shrink-0 rounded-lg border border-amber-500/35 bg-amber-950/30 px-2.5 py-1.5 text-[10px] font-mono text-amber-200">
                  {catalogWarning}
                </div>
              )}

              {/* Reused Workspace CategorySection + ComponentCard 2-Column Grid */}
              <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-0.5 custom-scrollbar">
                {LAB_DUT_GROUPS.map((group) => {
                  const groupDuts = filteredDuts.filter((dut) => getLabDutGroup(dut) === group);
                  if (groupDuts.length === 0) return null;
                  const category: ComponentCategory = {
                    id: mapGroupToCategoryId(group),
                    displayName: `${group} (${groupDuts.length})`,
                  };
                  const components = groupDuts
                    .map((dut) => cardDefinitionsById.get(dut.id))
                    .filter((def): def is ComponentDefinition => Boolean(def));
                  return (
                    <CategorySection
                      key={group}
                      category={category}
                      components={components}
                      isCollapsed={Boolean(collapsedGroups[group]) && !search.trim()}
                      onToggle={() => toggleGroup(group)}
                      currentTool={selectedId}
                      onSelectComponent={handleSelectDut}
                    />
                  );
                })}
                {catalogStatus === 'loading' && (
                  <div className="flex items-center gap-2 px-2 py-2 text-[10.5px] font-mono text-slate-500">
                    <Loader2 size={12} className="animate-spin" />
                    Loading component bin…
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Properties Tab — Matching RightSidebar.tsx Styling (Testing-Only, No Edit/Delete/Rotate) */
            <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2.5 custom-scrollbar">
              {/* DUT Identity Card */}
              <section className="rounded-lg border border-[#1e293b] bg-[#0b0f19]/60 p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-100 truncate">
                      {selectedDut.displayName}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                      <span>{selectedGroup}</span>
                      <span>·</span>
                      <span className="tabular-nums">{selectedDut.ports.length} pins</span>
                    </div>
                  </div>
                  <Cpu className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {selectedPartBadge && (
                    <span className="px-1.5 py-0.5 rounded bg-[#0a101d] border border-[#24324c] font-mono text-[9px] font-semibold text-sky-300">
                      {selectedPartBadge}
                    </span>
                  )}
                  {selectedBatchStatus && (
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono text-[9px] font-bold border ${
                        selectedBatchStatus === 'PASS'
                          ? 'bg-emerald-950/60 border-emerald-700/40 text-emerald-300'
                          : selectedBatchStatus === 'WARN'
                            ? 'bg-amber-950/60 border-amber-700/40 text-amber-300'
                            : 'bg-rose-950/60 border-rose-700/40 text-rose-300'
                      }`}
                    >
                      {selectedBatchStatus}
                    </span>
                  )}
                </div>
              </section>

              {/* Fault Injector Card */}
              <section className="rounded-lg border border-[#1e293b] bg-[#0b0f19]/60 p-3 space-y-2">
                <div className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-slate-400">
                  Fault Injector
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {faultOptions.map((option) => {
                    const active = fault === option.value;
                    const isHealthy = option.value === 'none';
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setFault(option.value)}
                        className={`px-2 py-1 rounded border text-[10px] font-mono font-semibold cursor-pointer transition-colors ${
                          active
                            ? isHealthy
                              ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                              : 'border-rose-400/70 bg-rose-500/25 text-rose-100'
                            : 'border-[#1e293b] bg-[#0f1319] text-slate-400 hover:text-slate-100 hover:border-slate-600'
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Physical Parameters Card (RightSidebar.tsx Field Style) */}
              <section className="rounded-lg border border-[#1e293b] bg-[#0b0f19]/60 p-3 space-y-2.5">
                <div className="text-[9.5px] font-bold uppercase tracking-[0.08em] text-slate-400">
                  Parameters
                </div>
                <div className="space-y-2.5">
                  {propertyEntries(selectedDut).map(([key, schema]) => {
                    const current = properties[key] ?? selectedDut.defaultParams[key] ?? '';
                    const lowerKey = key.toLowerCase();

                    if (lowerKey === 'material') {
                      return (
                        <div key={key} className="space-y-1.5">
                          <div className="text-[10px] font-medium text-slate-400">Material</div>
                          <div className="flex flex-wrap gap-1">
                            {WIRE_MATERIALS.map((mat) => (
                              <button
                                key={mat}
                                type="button"
                                aria-pressed={String(current) === mat}
                                onClick={() => setProperties((p) => ({ ...p, [key]: mat }))}
                                className={`px-2 py-1 rounded border text-[9.5px] font-mono capitalize cursor-pointer transition-colors ${
                                  String(current) === mat
                                    ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                                    : 'border-[#1e293b] bg-[#0f1319] text-slate-400 hover:text-slate-100'
                                }`}
                              >
                                {mat.replace('_', ' ')}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    }

                    if (lowerKey === 'awg') {
                      const num = Number(current || 22);
                      return (
                        <label key={key} className="block space-y-1">
                          <div className="flex justify-between text-[10px]">
                            <span className="text-slate-400">Gauge (AWG)</span>
                            <span className="font-mono text-cyan-300 tabular-nums">{num} AWG</span>
                          </div>
                          <input
                            type="range"
                            min={10}
                            max={36}
                            step={1}
                            value={num}
                            onChange={(e) => setProperties((p) => ({ ...p, [key]: Number(e.target.value) }))}
                            className="w-full h-1.5 accent-cyan-400 cursor-pointer"
                          />
                        </label>
                      );
                    }

                    if (lowerKey === 'lengthmeters') {
                      const num = Number(current || 1);
                      return (
                        <label key={key} className="block space-y-1">
                          <div className="flex justify-between text-[10px]">
                            <span className="text-slate-400">Length</span>
                            <span className="font-mono text-cyan-300 tabular-nums">{num.toFixed(2)} m</span>
                          </div>
                          <input
                            type="range"
                            min={0.05}
                            max={25}
                            step={0.05}
                            value={Math.min(25, Math.max(0.05, num))}
                            onChange={(e) => setProperties((p) => ({ ...p, [key]: Number(e.target.value) }))}
                            className="w-full h-1.5 accent-cyan-400 cursor-pointer"
                          />
                        </label>
                      );
                    }

                    if (
                      lowerKey === 'position' ||
                      lowerKey === 'wiperposition' ||
                      lowerKey === 'wiper_position' ||
                      lowerKey === 'wiper'
                    ) {
                      const rawWiper = Number(
                        properties.wiperPosition ??
                          properties.position ??
                          properties.wiper_position ??
                          properties.wiper ??
                          current ??
                          0.5,
                      );
                      const wiper = Number.isFinite(rawWiper)
                        ? Math.min(1, Math.max(0, rawWiper))
                        : 0.5;
                      const totalR = Number(properties.resistance ?? selectedDut.defaultParams.resistance ?? 10000);
                      const wiperR = Number.isFinite(totalR) ? totalR * wiper : 0;
                      return (
                        <label key={key} className="block space-y-1">
                          <div className="flex justify-between text-[10px]">
                            <span className="text-slate-400">Wiper Position</span>
                            <span className="font-mono text-amber-300 tabular-nums">
                              {Math.round(wiper * 100)}% ({wiperR >= 1000 ? `${(wiperR / 1000).toFixed(2)} kΩ` : `${Math.round(wiperR)} Ω`})
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.01}
                            value={wiper}
                            onChange={(e) => {
                              const next = Number(e.target.value);
                              setProperties((p) => ({
                                ...p,
                                position: next,
                                wiperPosition: next,
                                wiper_position: next,
                                wiper: next,
                              }));
                            }}
                            className="w-full h-1.5 accent-amber-400 cursor-pointer"
                          />
                        </label>
                      );
                    }

                    if (schema.type === 'boolean') {
                      return (
                        <label key={key} className="flex items-center justify-between text-[11px] text-slate-300">
                          <span>{formatPropertyLabel(key)}</span>
                          <input
                            type="checkbox"
                            checked={Boolean(current)}
                            onChange={(e) => setProperties((p) => ({ ...p, [key]: e.target.checked }))}
                            className="accent-cyan-400"
                          />
                        </label>
                      );
                    }

                    return (
                      <label key={key} className="block space-y-1">
                        <span className="text-[10px] font-medium text-slate-400">
                          {formatPropertyLabel(key)}
                        </span>
                        <div className="relative flex items-center">
                          <input
                            type={schema.type === 'number' || typeof current === 'number' ? 'number' : 'text'}
                            value={String(current)}
                            min={schema.min}
                            max={schema.max}
                            step="any"
                            onChange={(e) =>
                              setProperties((p) => ({
                                ...p,
                                [key]:
                                  schema.type === 'number' || typeof current === 'number'
                                    ? Number(e.target.value)
                                    : e.target.value,
                              }))
                            }
                            className={`w-full bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded pl-2.5 py-1.5 text-xs outline-none focus:border-cyan-500/50 font-mono tabular-nums ${
                              schema.unit ? 'pr-10' : 'pr-2.5'
                            }`}
                          />
                          {schema.unit && (
                            <span className="absolute right-2.5 text-[10px] font-mono text-slate-500 pointer-events-none">
                              {schema.unit}
                            </span>
                          )}
                        </div>
                      </label>
                    );
                  })}
                  {propertyEntries(selectedDut).length === 0 && (
                    <p className="m-0 text-[10.5px] text-slate-500 leading-relaxed">
                      Fixed catalog device — inject faults above or toggle digital inputs on the bench.
                    </p>
                  )}
                </div>
              </section>
            </div>
          )}
        </aside>

        {/* CENTER COLUMN: Free Open Test Canvas + Drag-to-Resize Divider + Horizontal Instruments Dock */}
        <main className="min-h-0 min-w-0 flex flex-col overflow-hidden bg-[#060a13]">
          <div ref={centerAreaRef} className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* Free Open Component Test Stage */}
            <div className="min-h-[240px] flex-1 flex flex-col">
              <LabEsdStage
                dut={selectedDut}
                properties={properties}
                fault={fault}
                result={result}
                branchCurrentMa={branchCurrentMa}
                outputEnabled={psuOutputEnabled}
                showDmmLeads={showDmmPanel}
                showCroLead={showCroLead}
                redPin={redPin}
                blackPin={blackPin}
                psuPosPin={psuPosPin}
                psuNegPin={psuNegPin}
                psuGndPin={psuGndPin}
                ch1Pin={ch1Pin}
                ch2Pin={ch2Pin}
                sigPin={sigPin}
                laPins={laPins}
                activeProbe={activeProbe}
                onPinClick={handlePinClick}
                onClearActiveProbe={() => setActiveProbe(null)}
                onArmProbe={(target) => {
                  unlockAudio();
                  setActiveProbe(target);
                }}
                onClearChannel={handleClearChannel}
                onUpdateProperties={(patch) => setProperties((p) => ({ ...p, ...patch }))}
                continuityBeep={continuityActive}
                pinLogicStates={pinLogicStates}
                onToggleDigitalInput={toggleDigitalInput}
                digitalInputNames={inputPins.map((p) => p.name)}
                busy={busy}
              />
            </div>

            {/* Horizontal Drag-to-Resize Divider */}
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize bottom instrument dock"
              onPointerDown={handleStartDockResize}
              className="flex shrink-0 h-2 cursor-row-resize items-center justify-center bg-[#060a13] border-t border-[#182235] group select-none"
            >
              <span className="w-12 h-[3px] rounded-full bg-[#1e2a3f] group-hover:bg-cyan-400/70 transition-colors" />
            </div>

            {/* Horizontal Instruments Dock: OWON Oscilloscope, Signal Generator, Logic Analyzer */}
            <div className="shrink-0 px-1.5 pb-1.5">
              <LabBottomDock
                dockMode={dockMode}
                heightPx={dockHeightPx}
                collapsed={dockCollapsed}
                onToggleCollapsed={() => setDockCollapsed((c) => !c)}
                dut={selectedDut}
                properties={properties}
                fault={fault}
                result={result}
                busy={busy}
                curve={curve}
                onRunCurveTrace={() => void runCurveTrace()}
                sigGen={sigGen}
                onChangeSigGen={setSigGen}
                sigPin={sigPin}
                ch1Pin={ch1Pin}
                ch2Pin={ch2Pin}
                onClickSigOutputBnc={(ch) => {
                  unlockAudio();
                  if (ch !== 'CH1') return;
                  // Symmetrical direct BNC-to-BNC patch wiring!
                  if (activeProbe === 'ch1') {
                    setCh1Pin('SIGGEN.OUT');
                    setActiveProbe(null);
                    setStatus('Patched Signal Generator CH1 directly to Oscilloscope CH1.');
                  } else if (activeProbe === 'ch2') {
                    setCh2Pin('SIGGEN.OUT');
                    setActiveProbe(null);
                    setStatus('Patched Signal Generator CH1 directly to Oscilloscope CH2.');
                  } else if (activeProbe?.startsWith('la:')) {
                    const chIdx = Number(activeProbe.slice(3)) || 0;
                    setLaPins((prev) => ({ ...prev, [chIdx]: 'SIGGEN.OUT' }));
                    setActiveProbe(null);
                    setStatus(`Patched Signal Generator CH1 directly to Logic Analyzer D${chIdx}.`);
                  } else {
                    setActiveProbe((cur) => (cur === 'sig' ? null : 'sig'));
                  }
                }}
                activePickSigOutput={activeProbe === 'sig' ? 'CH1' : null}
                sigCh1TargetLabel={
                  ch1Pin === 'SIGGEN.OUT' && ch2Pin === 'SIGGEN.OUT'
                    ? 'CRO 1/2'
                    : ch1Pin === 'SIGGEN.OUT'
                      ? '→ CH1'
                      : ch2Pin === 'SIGGEN.OUT'
                        ? '→ CH2'
                        : sigPin || 'OPEN'
                }
                cro={cro}
                onChangeCro={setCro}
                probeCompEnabled={probeCompEnabled}
                onToggleProbeComp={() => setProbeCompEnabled((v) => !v)}
                onRunCro={() => void runSingle(false)}
                onForceTriggerCro={() => void runSingle(false)}
                onClickCroBnc={(ch) => {
                  unlockAudio();
                  if (ch === 'CH1') {
                    if (activeProbe === 'sig') {
                      setCh1Pin('SIGGEN.OUT');
                      setActiveProbe(null);
                      setStatus('Patched Signal Generator CH1 directly to Oscilloscope CH1.');
                    } else {
                      setActiveProbe((cur) => (cur === 'ch1' ? null : 'ch1'));
                    }
                  } else if (ch === 'CH2') {
                    if (activeProbe === 'sig') {
                      setCh2Pin('SIGGEN.OUT');
                      setActiveProbe(null);
                      setStatus('Patched Signal Generator CH1 directly to Oscilloscope CH2.');
                    } else {
                      setActiveProbe((cur) => (cur === 'ch2' ? null : 'ch2'));
                    }
                  }
                }}
                activePickBnc={activeProbe === 'ch1' ? 'CH1' : activeProbe === 'ch2' ? 'CH2' : null}
                ch1Label={probeCompEnabled ? '1kHz CAL' : ch1Pin === 'SIGGEN.OUT' ? 'SIG OUT' : ch1Pin || 'OPEN'}
                ch2Label={ch2Pin === 'SIGGEN.OUT' ? 'SIG OUT' : ch2Pin || 'OPEN'}
                laPins={laPins}
                activePickLaChannel={activeProbe?.startsWith('la:') ? Number(activeProbe.slice(3)) : null}
                onClickLaChannel={(chIdx) => {
                  unlockAudio();
                  if (activeProbe === 'sig') {
                    setLaPins((prev) => ({ ...prev, [chIdx]: 'SIGGEN.OUT' }));
                    setActiveProbe(null);
                    setStatus(`Patched Signal Generator CH1 directly to Logic Analyzer D${chIdx}.`);
                    return;
                  }
                  const target = `la:${chIdx}` as const;
                  setActiveProbe((cur) => (cur === target ? null : target));
                }}
                inputPins={inputPins}
                outputPins={outputPins}
                digitalInputs={digitalInputs}
                onToggleDigitalInput={toggleDigitalInput}
                latestOutputs={latestOutputs}
                timingHistory={timingHistory}
                truthTable={truthTable}
                onRunTruthTable={() => void runTruthTable()}
                testVectors={testVectors}
                onAddTestVector={() =>
                  setTestVectors((rows) => [
                    ...rows,
                    {
                      inputs: Object.fromEntries(inputPins.map((pin) => [pin.name, 0])),
                      expected: Object.fromEntries(outputPins.map((pin) => [pin.name, 0])),
                    },
                  ])
                }
                onUpdateTestVector={(index, next) =>
                  setTestVectors((rows) => rows.map((row, idx) => (idx === index ? next : row)))
                }
                onRunTestSuite={() => void runTestSuite()}
                suiteStamp={suiteStamp}
              />
            </div>
          </div>
        </main>

        {/* RIGHT PANEL: Multimeter (MAS830L) | Wanptek DC PSU | Handheld IC Checker */}
        <aside className="min-h-0 border-l border-[#1d2840] bg-[#090e1a] p-2 flex flex-col gap-2 overflow-y-auto custom-scrollbar">
          {/* Clean 3-Tab Switch: Multimeter | PSU | IC Checker */}
          <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#060a13] border border-[#182235] shrink-0">
            <button
              type="button"
              onClick={() => setRightTab('dmm')}
              className={`h-6 rounded-md text-[9.5px] font-bold cursor-pointer border-none transition-colors truncate px-1 ${
                rightTab === 'dmm'
                  ? 'bg-[#162038] text-emerald-300'
                  : 'bg-transparent text-slate-400 hover:text-white'
              }`}
            >
              DMM
            </button>
            <button
              type="button"
              onClick={() => setRightTab('psu')}
              className={`h-6 rounded-md text-[9.5px] font-bold cursor-pointer border-none transition-colors truncate px-1 inline-flex items-center justify-center gap-1 ${
                rightTab === 'psu'
                  ? 'bg-[#162038] text-amber-300'
                  : 'bg-transparent text-slate-400 hover:text-white'
              }`}
            >
              <span>PSU</span>
              {psuOutputEnabled && (
                <span
                  aria-label="PSU output active"
                  className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_5px_#34d399]"
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => setRightTab('ic_tester')}
              className={`h-6 rounded-md text-[9.5px] font-bold cursor-pointer border-none transition-colors truncate px-1 ${
                rightTab === 'ic_tester'
                  ? 'bg-[#162038] text-cyan-300'
                  : 'bg-transparent text-slate-400 hover:text-white'
              }`}
            >
              IC Check
            </button>
          </div>

          {/* Active Right-Rail Tester */}
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-0.5">
            {rightTab === 'psu' ? (
              <WanptekPsuFaceplate
                voltageSetV={psuVoltageV}
                onChangeVoltageSetV={setPsuVoltageV}
                currentLimitA={psuCurrentLimitA}
                onChangeCurrentLimitA={setPsuCurrentLimitA}
                measuredCurrentA={
                  isPsuWiredAndOn && branchCurrentMa !== null ? Math.abs(branchCurrentMa) / 1000 : 0
                }
                outputEnabled={psuOutputEnabled}
                onToggleOutput={() => {
                  unlockAudio();
                  setPsuOutputEnabled((v) => !v);
                }}
                ocpEnabled={psuOcpEnabled}
                onToggleOcp={() => setPsuOcpEnabled((v) => !v)}
                posPin={psuPosPin}
                negPin={psuNegPin}
                gndPin={psuGndPin}
                activePickTerminal={
                  activeProbe === 'psu_pos' || activeProbe === 'psu_gnd' || activeProbe === 'psu_neg'
                    ? activeProbe
                    : null
                }
                onClickTerminal={(terminal) => {
                  unlockAudio();
                  setActiveProbe((cur) => (cur === terminal ? null : terminal));
                }}
              />
            ) : rightTab === 'ic_tester' ? (
              <HandheldIcTester
                dut={selectedDut}
                fault={fault}
                busy={busy}
                catalogIcCount={catalogIcStats.total}
                matchingPinCountIcs={catalogIcStats.samePinCount}
                inputPins={inputPins}
                outputPins={outputPins}
                digitalInputs={digitalInputs}
                latestOutputs={latestOutputs}
                truthTable={truthTable}
                testVectors={testVectors}
                suiteStamp={suiteStamp}
                supplyVoltage={psuOutputEnabled ? psuVoltageV : 5}
                onToggleDigitalInput={toggleDigitalInput}
                onRunTruthTable={() => void runTruthTable()}
                onRunTestSuite={() => void runTestSuite()}
                onRunSingle={() => void runSingle(false)}
              />
            ) : (
              <BenchMultimeterFaceplate
                dmmMode={dmmMode}
                onSelectDmmMode={(m) => {
                  unlockAudio();
                  setDmmMode(m);
                }}
                result={result}
                redPin={redPin}
                blackPin={blackPin}
                ch1Pin={ch1Pin}
                activeProbe={activeProbe}
                onArmProbe={(target) => {
                  unlockAudio();
                  setActiveProbe(target);
                }}
                beepMuted={beepMuted}
                onToggleBeepMuted={() => {
                  unlockAudio();
                  setBeepMuted((m) => !m);
                }}
                continuityBeep={continuityActive}
                showCroPick={showCroLead}
                probedHfe={probedHfe}
              />
            )}
          </div>
        </aside>
      </div>

      {/* Solver Diagnostics Slide-Over Drawer */}
      <LabDiagnosticsDrawer
        open={diagnosticsOpen}
        onClose={() => setDiagnosticsOpen(false)}
        result={result}
        statusText={status}
        rateLimited={rateLimited}
      />
    </div>
  );
}

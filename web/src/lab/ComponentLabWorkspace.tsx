import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, AlertTriangle, Loader2, Play, Search, ShieldCheck, Zap } from 'lucide-react';
import { apiClient } from '../core/api/ApiClient';
import { fetchSimulate, type DmmMode, type SimulateResponsePayload } from '../core/api/simulateClient';
import type { SolveCircuitResponse } from '../core/kernel/EngineeringAPI';
import { fetchCustomIcInternals, listCustomIcs } from '../electronics/customIc/customIcService';
import type { CustomIcDefinition } from '../electronics/customIc/customIcSchema';
import { LabDutAppearance } from './LabDutAppearance';
import { getLabVisualFamily } from './labDutVisualModel';
import {
  buildLabTestBenchRequest,
  buildLabDigitalSolveRequest,
  canTraceLabDut,
  filterDuplicateCustomLabDuts,
  getLabDutGroup,
  getLabFaultOptions,
  isLabDigitalDut,
  waitForLabRequest,
  type LabDut,
  type LabFault,
} from './labTestBenchBuilder';

interface ComponentLabWorkspaceProps {
  onExit: () => void;
}

interface CatalogPort {
  id?: string;
  name: string;
  direction?: string;
}

interface CatalogEntry {
  id: string;
  displayName: string;
  category: string;
  description?: string;
  renderType?: string;
  schematic?: Record<string, unknown>;
  physical?: Record<string, unknown>;
  limits?: Record<string, unknown>;
  ports?: CatalogPort[];
  partNumber?: string;
  defaultParams?: Record<string, unknown>;
  paramSchema?: LabDut['paramSchema'];
}

interface LabTestVector {
  inputs: Record<string, 0 | 1>;
  expected: Record<string, 0 | 1>;
  actual?: Record<string, 0 | 1>;
}

type LabBatchStatus = 'PASS' | 'WARN' | 'FAIL';

const WIRE_DUT: LabDut = {
  id: 'wire',
  displayName: 'Wire (AWG / Material)',
  category: 'wire',
  ports: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }],
  defaultParams: { material: 'copper', awg: 22, lengthMeters: 1 },
  paramSchema: {
    awg: { type: 'number', min: 10, max: 36 },
    lengthMeters: { type: 'number', min: 0.01, max: 100, unit: 'm' },
  },
};

const GROUPS = ['Wires', 'Passives', 'Sources', 'Semiconductors', 'Logic Gates', 'Standard ICs', 'My / Custom ICs'];

function mapCatalogItem(item: CatalogEntry): LabDut {
  const isThreeTerminalRegulator = /(?:lm)?(?:7805|317)\b/i.test(`${item.id} ${item.partNumber || ''}`);
  return {
    id: item.id,
    displayName: item.displayName,
    category: item.category || 'other',
    description: item.description,
    renderType: item.renderType,
    schematic: item.schematic,
    physical: item.physical,
    limits: item.limits,
    ports: (item.ports || []).map((port) => {
      const isGroundAlias = isThreeTerminalRegulator && /^(?:adj_)?gnd$/i.test(port.name);
      return {
        id: isGroundAlias ? 'GND' : port.id || port.name,
        name: isGroundAlias ? 'GND' : port.name,
        direction: port.direction,
      };
    }),
    defaultParams: item.defaultParams || {},
    paramSchema: item.paramSchema,
  };
}

function mapCustomIc(ic: CustomIcDefinition): LabDut {
  return {
    id: ic.id,
    displayName: ic.displayName,
    category: 'custom_ics',
    ports: (ic.ports || []).map((port) => ({
      id: port.id || port.name,
      name: port.name,
      direction: port.direction,
    })),
    defaultParams: {},
    isCustom: true,
    internal: ic.internal,
  };
}

function propertyEntries(dut: LabDut): Array<[string, { type?: string; min?: number; max?: number; unit?: string }]> {
  if (dut.paramSchema && Object.keys(dut.paramSchema).length > 0) {
    return Object.entries(dut.paramSchema);
  }
  return Object.entries(dut.defaultParams).map(([key, value]) => [
    key,
    { type: typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : 'string' },
  ]);
}

function getDmmCurrentMa(response: SimulateResponsePayload): number | null {
  if (response.dmm.value === null) return null;
  const value = Math.abs(response.dmm.value);
  const unit = response.dmm.unit.trim().toLowerCase();
  return unit === 'a' ? value * 1000 : unit === 'ma' ? value : null;
}

export function ComponentLabWorkspace({ onExit }: ComponentLabWorkspaceProps) {
  const [duts, setDuts] = useState<LabDut[]>([WIRE_DUT]);
  const [selectedId, setSelectedId] = useState('wire');
  const [search, setSearch] = useState('');
  const [catalogStatus, setCatalogStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [catalogError, setCatalogError] = useState('');
  const [properties, setProperties] = useState<Record<string, unknown>>(WIRE_DUT.defaultParams);
  const [fault, setFault] = useState<LabFault>('none');
  const [mode, setMode] = useState<'dmm' | 'psu'>('psu');
  const [dmmMode, setDmmMode] = useState<Exclude<DmmMode, 'vac'>>('vdc');
  const [redPin, setRedPin] = useState('A');
  const [blackPin, setBlackPin] = useState('B');
  const [supplyVoltage, setSupplyVoltage] = useState(5);
  const [seriesResistance, setSeriesResistance] = useState(100);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [result, setResult] = useState<SimulateResponsePayload | null>(null);
  const [branchCurrentMa, setBranchCurrentMa] = useState<number | null>(null);
  const [curve, setCurve] = useState<Array<{ volts: number; amps: number }>>([]);
  const [truthTable, setTruthTable] = useState<Array<{ inputs: string; outputs: string }>>([]);
  const [digitalInputs, setDigitalInputs] = useState<Record<string, 0 | 1>>({});
  const [testVectors, setTestVectors] = useState<LabTestVector[]>([]);
  const [batchResults, setBatchResults] = useState<Record<string, LabBatchStatus>>({});
  const activeRunRef = useRef<AbortController | null>(null);
  const activeRunTimeoutRef = useRef<number | null>(null);

  const selectedDut = useMemo(
    () => duts.find((dut) => dut.id === selectedId) || WIRE_DUT,
    [duts, selectedId],
  );
  const filteredDuts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return duts.filter((dut) => !query || `${dut.displayName} ${dut.id} ${dut.category}`.toLowerCase().includes(query));
  }, [duts, search]);
  const digitalDut = isLabDigitalDut(selectedDut);
  const inputPins = digitalDut
    ? selectedDut.ports.filter((port) => /^(in|input)/i.test(port.direction || '') && !/^(vcc|vdd|v\+|gnd|vss|v-|0v)$/i.test(port.name))
    : [];
  const outputPins = digitalDut
    ? selectedDut.ports.filter((port) => /^(out|output|bidir)/i.test(port.direction || '') && !/^(vcc|vdd|v\+|gnd|vss|v-|0v)$/i.test(port.name))
    : [];
  const faultOptions = getLabFaultOptions(selectedDut);

  useEffect(() => () => {
    activeRunRef.current?.abort('Lab closed');
    if (activeRunTimeoutRef.current !== null) window.clearTimeout(activeRunTimeoutRef.current);
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setCatalogStatus('loading');
      setCatalogError('');
      try {
        const [catalog, customResults] = await Promise.all([
          apiClient.get<{ primitives?: CatalogEntry[]; officialICs?: CatalogEntry[] }>('/api/catalog', undefined, { silent: true }),
          Promise.allSettled([listCustomIcs('mine'), listCustomIcs('public')]),
        ]);
        const standard = [...(catalog.primitives || []), ...(catalog.officialICs || [])].map(mapCatalogItem);
        const standardIds = new Set(standard.map((dut) => dut.id));
        const customByIdentity = new Map<string, CustomIcDefinition>();
        const loadedCustom = customResults.flatMap((result) => result.status === 'fulfilled' ? result.value.items : []);
        for (const ic of loadedCustom) {
          if (standardIds.has(ic.id)) continue;
          const identity = `${ic.displayName.trim().toLowerCase()}|${ic.ports.map((port) => `${port.name.trim().toLowerCase()}:${port.direction}`).sort().join(',')}|${JSON.stringify(ic.internal || {})}`;
          if (!customByIdentity.has(identity)) customByIdentity.set(identity, ic);
        }
        const custom = filterDuplicateCustomLabDuts([...customByIdentity.values()].map(mapCustomIc), standard);
        const nextDuts = [WIRE_DUT, ...standard, ...custom];
        if (!active) return;
        setDuts(nextDuts);
        setCatalogStatus('ready');
        const failedCustomSources = customResults.flatMap((result, index) =>
          result.status === 'rejected'
            ? [`${index === 0 ? 'Private' : 'Community'} custom ICs: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`]
            : [],
        );
        if (failedCustomSources.length > 0) {
          setCatalogError(`Standard catalog loaded. ${failedCustomSources.join('; ')}`);
        }
      } catch (error) {
        if (!active) return;
        setCatalogStatus('error');
        setCatalogError(error instanceof Error ? error.message : String(error));
      }
    };
    void load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    cancelActiveRun();
    setStatus('');
    setProperties(selectedDut.defaultParams);
    setFault('none');
    setRedPin(selectedDut.ports[0]?.name || '');
    setBlackPin(selectedDut.ports[1]?.name || selectedDut.ports[0]?.name || '');
    setResult(null);
    setBranchCurrentMa(null);
    setCurve([]);
    setTruthTable([]);
    setDigitalInputs(Object.fromEntries(
      selectedDut.ports
        .filter((pin) => isLabDigitalDut(selectedDut) && /^(in|input)/i.test(pin.direction || ''))
        .map((pin) => [pin.name, 0]),
    ));
    setTestVectors([{
      inputs: Object.fromEntries(selectedDut.ports.filter((pin) => isLabDigitalDut(selectedDut) && /^(in|input)/i.test(pin.direction || '')).map((pin) => [pin.name, 0])),
      expected: Object.fromEntries(selectedDut.ports.filter((pin) => isLabDigitalDut(selectedDut) && /^(out|output|bidir)/i.test(pin.direction || '')).map((pin) => [pin.name, 0])),
    }]);
  }, [selectedDut]);

  const invalidateResult = () => {
    cancelActiveRun();
    setResult(null);
    setBranchCurrentMa(null);
    setCurve([]);
    setTruthTable([]);
    setStatus('Settings changed. Run Test to refresh solver telemetry.');
  };

  const cancelActiveRun = () => {
    activeRunRef.current?.abort('Lab settings changed');
    activeRunRef.current = null;
    if (activeRunTimeoutRef.current !== null) {
      window.clearTimeout(activeRunTimeoutRef.current);
      activeRunTimeoutRef.current = null;
    }
    setBusy(false);
  };

  const updateProperty = (key: string, value: unknown) => {
    invalidateResult();
    setProperties((previous) => ({ ...previous, [key]: value }));
  };

  const getRequest = (
    overrides: Partial<{
      dmmMode: Exclude<DmmMode, 'vac'>;
      redPin: string;
      blackPin: string;
      supplyVoltage: number;
      digitalInputs: Record<string, 0 | 1>;
    }> = {},
  ) => buildLabTestBenchRequest(selectedDut, {
    properties,
    fault,
    mode,
    dmmMode: overrides.dmmMode || dmmMode,
    redPin: overrides.redPin || redPin,
    blackPin: overrides.blackPin || blackPin,
    supplyVoltage: overrides.supplyVoltage ?? supplyVoltage,
    seriesResistance: Math.max(0, seriesResistance),
    digitalInputs: overrides.digitalInputs || digitalInputs,
  });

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

  const runSimulation = async (
    controller: AbortController,
    request: ReturnType<typeof buildLabTestBenchRequest>,
  ) => {
    const requestTimeout = window.setTimeout(() => {
      controller.abort('Solver request timed out after 10 seconds.');
    }, 10000);
    try {
      const response = await waitForLabRequest(
        fetchSimulate({}, request, controller.signal),
        controller.signal,
      );
      if (controller.signal.aborted) {
        throw new Error(String(controller.signal.reason || 'Test run cancelled.'));
      }
      return response;
    } finally {
      window.clearTimeout(requestTimeout);
    }
  };

  const runDigitalSolve = async (
    controller: AbortController,
    inputs: Record<string, 0 | 1>,
  ): Promise<Record<string, 0 | 1>> => {
    const request = buildLabDigitalSolveRequest(selectedDut, inputs);
    const requestTimeout = window.setTimeout(() => {
      controller.abort('Logic solver request timed out after 10 seconds.');
    }, 10000);
    try {
      const response = await waitForLabRequest(
        apiClient.post<SolveCircuitResponse>('/api/solve-circuit', request.payload),
        controller.signal,
      );
      if (controller.signal.aborted) {
        throw new Error(String(controller.signal.reason || 'Test run cancelled.'));
      }
      if (!response.valid || !response.values) {
        throw new Error(response.error || 'The logic evaluator did not return output values.');
      }
      return Object.fromEntries(Object.entries(request.outputNodes).map(([pin, node]) => {
        const value = response.values?.[node];
        if (value !== 0 && value !== 1) {
          throw new Error(`The logic evaluator did not return a binary value for output "${pin}".`);
        }
        return [pin, fault === 'stuck_high' ? 1 : fault === 'stuck_low' ? 0 : value];
      }));
    } finally {
      window.clearTimeout(requestTimeout);
    }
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

  const runSingle = async () => {
    const controller = startRun();
    setStatus('');
    setCurve([]);
    try {
      if (digitalDut) {
        const outputs = await runDigitalSolve(controller, digitalInputs);
        if (activeRunRef.current !== controller) return;
        setResult(null);
        setBranchCurrentMa(null);
        setTruthTable([{
          inputs: inputPins.map((pin) => `${pin.name}=${digitalInputs[pin.name] || 0}`).join(' '),
          outputs: Object.entries(outputs).map(([pin, value]) => `${pin}=${value}`).join(' '),
        }]);
        setStatus('Digital outputs solved by the shared logic evaluator.');
        return;
      }
      const request = getRequest();
      const next = await runSimulation(controller, request);
      if (activeRunRef.current !== controller) return;
      setResult(next);
      setBranchCurrentMa(dmmMode === 'a' ? getDmmCurrentMa(next) : null);
      setStatus(next.source === 'backend'
        ? 'Solved by the shared Engineering Kernel.'
        : 'Backend unavailable; this is a local preview, not a solver measurement.');
      if (getLabVisualFamily(selectedDut) === 'led' && mode === 'psu' && dmmMode !== 'a' && next.source === 'backend') {
        try {
          const currentResponse = await runSimulation(controller, getRequest({ dmmMode: 'a' }));
          if (activeRunRef.current !== controller) return;
          if (currentResponse.source === 'backend') {
            setBranchCurrentMa(getDmmCurrentMa(currentResponse));
          } else {
            setStatus('LED voltage solved, but branch current was unavailable from the backend.');
          }
        } catch (error) {
          if (activeRunRef.current !== controller) return;
          setStatus(`LED voltage solved, but branch current measurement failed: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    } catch (error) {
      if (activeRunRef.current === controller) setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      finishRun(controller);
    }
  };

  const runCurveTrace = async () => {
    const controller = startRun();
    setStatus('');
    setCurve([]);
    try {
      const points: Array<{ volts: number; amps: number }> = [];
      for (let voltage = 0; voltage <= 24; voltage += 2) {
        const response = await runSimulation(controller, buildLabTestBenchRequest(selectedDut, {
          properties,
          fault,
          mode: 'psu',
          dmmMode: 'a',
          redPin,
          blackPin,
          supplyVoltage: voltage,
          seriesResistance: Math.max(0.1, seriesResistance),
        }));
        if (response.source !== 'backend') {
          throw new Error('Curve tracing requires the backend solver; no preview values were substituted.');
        }
        points.push({ volts: voltage, amps: Math.abs(response.dmm.value || 0) });
      }
      if (activeRunRef.current !== controller) return;
      setCurve(points);
      setStatus('13-point I-V sweep solved by the shared Engineering Kernel.');
    } catch (error) {
      if (activeRunRef.current === controller) setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      finishRun(controller);
    }
  };

  const runTruthTable = async () => {
    if (!digitalDut) return;
    if (inputPins.length > 6) return;
    if (inputPins.length === 0 || outputPins.length === 0) {
      setStatus('This DUT does not expose digital input and output directions in its catalog ports.');
      return;
    }
    const controller = startRun();
    setTruthTable([]);
    setStatus('');
    try {
      const rows: Array<{ inputs: string; outputs: string }> = [];
      for (let vector = 0; vector < 2 ** inputPins.length; vector += 1) {
        const states = Object.fromEntries(inputPins.map((pin, index) => [
          pin.name,
          ((vector >> (inputPins.length - index - 1)) & 1) as 0 | 1,
        ]));
        const outputs = await runDigitalSolve(controller, states);
        rows.push({
          inputs: inputPins.map((pin) => `${pin.name}=${states[pin.name]}`).join(' '),
          outputs: Object.entries(outputs).map(([pin, value]) => `${pin}=${value}`).join(' '),
        });
      }
      if (activeRunRef.current !== controller) return;
      setTruthTable(rows);
      setStatus(`${rows.length} observed vectors solved by the shared Engineering Kernel.`);
    } catch (error) {
      if (activeRunRef.current === controller) setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      finishRun(controller);
    }
  };

  const runTestSuite = async () => {
    if (!digitalDut) return;
    if (!inputPins.length || !outputPins.length || testVectors.length === 0) {
      setStatus('Add at least one test vector for a DUT with input and output pins.');
      return;
    }
    const controller = startRun();
    setStatus('');
    try {
      const evaluated: LabTestVector[] = [];
      for (const vector of testVectors) {
        const actual = await runDigitalSolve(controller, vector.inputs);
        evaluated.push({ ...vector, actual });
      }
      if (activeRunRef.current !== controller) return;
      setTestVectors(evaluated);
      const passed = evaluated.filter((row) => outputPins.every((pin) => row.expected[pin.name] === row.actual?.[pin.name])).length;
      setStatus(`${passed}/${evaluated.length} test vectors passed with the shared Engineering Kernel.`);
    } catch (error) {
      if (activeRunRef.current === controller) setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      finishRun(controller);
    }
  };

  const runAllDuts = async () => {
    const controller = startRun();
    const outcomes: Record<string, LabBatchStatus> = {};
    setBatchResults({});
    setStatus(`Running default smoke tests for ${duts.length} DUTs…`);
    try {
      for (const dut of duts) {
        if (controller.signal.aborted) break;
        try {
          if (isLabDigitalDut(dut)) {
            const inputs = Object.fromEntries(
              dut.ports
                .filter((pin) => /^(in|input)/i.test(pin.direction || ''))
                .map((pin) => [pin.name, 0 as const]),
            );
            const request = buildLabDigitalSolveRequest(dut, inputs);
            const response = await waitForLabRequest(
              apiClient.post<SolveCircuitResponse>('/api/solve-circuit', request.payload),
              controller.signal,
            );
            const hasBinaryOutputs = Object.values(request.outputNodes).every((node) =>
              response.values?.[node] === 0 || response.values?.[node] === 1
            );
            outcomes[dut.id] = response.valid && response.values && hasBinaryOutputs ? 'PASS' : 'FAIL';
          } else {
            const request = buildLabTestBenchRequest(dut, {
              properties: dut.defaultParams,
              fault: 'none',
              mode: 'psu',
              dmmMode: 'vdc',
              redPin: dut.ports[0]?.name || '',
              blackPin: dut.ports[1]?.name || dut.ports[0]?.name || '',
              supplyVoltage: 5,
              seriesResistance: 100,
            });
            const response = await runSimulation(controller, request);
            if (response.source !== 'backend') {
              outcomes[dut.id] = 'WARN';
            } else if (response.diagnostics.some((diagnostic) => diagnostic.severity === 'error')) {
              outcomes[dut.id] = 'FAIL';
            } else if (response.diagnostics.some((diagnostic) => diagnostic.severity === 'warning')) {
              outcomes[dut.id] = 'WARN';
            } else {
              outcomes[dut.id] = 'PASS';
            }
          }
        } catch (error) {
          if (controller.signal.aborted) break;
          const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
          outcomes[dut.id] = /not supported|needs exactly|does not expose|no .*pins/.test(message) ? 'WARN' : 'FAIL';
        }
        setBatchResults({ ...outcomes });
      }
      if (controller.signal.aborted) {
        for (const dut of duts) outcomes[dut.id] ||= 'WARN';
      }
      setBatchResults(outcomes);
      const counts = Object.values(outcomes).reduce(
        (total, outcome) => ({ ...total, [outcome]: total[outcome] + 1 }),
        { PASS: 0, WARN: 0, FAIL: 0 },
      );
      setStatus(`Run All complete: ${counts.PASS} PASS · ${counts.WARN} WARN · ${counts.FAIL} FAIL${controller.signal.aborted ? ' · stopped early' : ''}.`);
    } finally {
      finishRun(controller);
    }
  };

  const addTestVector = () => setTestVectors((rows) => [...rows, {
    inputs: Object.fromEntries(inputPins.map((pin) => [pin.name, 0])),
    expected: Object.fromEntries(outputPins.map((pin) => [pin.name, 0])),
  }]);

  const loadCustomInternals = async () => {
    if (!selectedDut.isCustom || selectedDut.internal) return;
    try {
      const full = await fetchCustomIcInternals(selectedDut.id);
      setDuts((previous) => previous.map((dut) => dut.id === full.id ? mapCustomIc(full) : dut));
    } catch (error) {
      setStatus(`Custom IC internals are unavailable: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const maxCurrent = Math.max(0.001, ...curve.map((point) => point.amps));
  const curvePath = curve.map((point, index) => {
    const x = 20 + (point.volts / 24) * 340;
    const y = 110 - (point.amps / maxCurrent) * 90;
    return `${index === 0 ? 'M' : 'L'} ${x} ${y}`;
  }).join(' ');

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#070b14] text-slate-200">
      <header className="h-14 shrink-0 border-b border-[#1e293b] px-4 sm:px-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Activity className="text-cyan-300 shrink-0" size={18} />
          <div className="min-w-0">
            <h1 className="m-0 text-sm font-bold text-white">Component Test Bench</h1>
            <p className="m-0 text-[10px] text-slate-500">DUT socket · shared Engineering Kernel solver</p>
          </div>
        </div>
        <button type="button" onClick={onExit} className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs">Exit Lab</button>
      </header>

      <div className="grid flex-1 min-h-0 grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] xl:grid-rows-1 xl:grid-cols-[270px_minmax(300px,1fr)_320px] overflow-hidden">
        <aside className="min-h-0 border-b xl:border-b-0 xl:border-r border-[#1e293b] p-3 flex flex-col gap-3">
          <label className="relative block">
            <Search size={14} className="absolute left-3 top-2.5 text-slate-500" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search components" className="w-full rounded-lg bg-[#0b1220] border border-[#26344d] pl-9 pr-3 py-2 text-xs outline-none focus:border-cyan-500" />
          </label>
          <div className="min-h-0 overflow-y-auto space-y-3">
            {GROUPS.map((group) => {
              const items = filteredDuts.filter((dut) => getLabDutGroup(dut) === group);
              return items.length > 0 ? (
                <section key={group}>
                  <h2 className="m-0 mb-1 px-2 text-[9px] uppercase tracking-widest text-slate-500">{group}</h2>
                  {items.map((dut) => (
                    <button key={dut.id} type="button" onClick={() => { cancelActiveRun(); setSelectedId(dut.id); }} className={`w-full px-2.5 py-2 rounded-md text-left text-xs truncate border ${selectedId === dut.id ? 'bg-cyan-950/50 border-cyan-700 text-cyan-100' : 'bg-transparent border-transparent hover:bg-slate-900 text-slate-300'}`}>
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate">{dut.displayName}</span>
                        {batchResults[dut.id] && (
                          <span className={`shrink-0 rounded px-1.5 py-0.5 text-[8px] font-bold ${
                            batchResults[dut.id] === 'PASS'
                              ? 'bg-emerald-950 text-emerald-300'
                              : batchResults[dut.id] === 'WARN'
                                ? 'bg-amber-950 text-amber-300'
                                : 'bg-rose-950 text-rose-300'
                          }`}>{batchResults[dut.id]}</span>
                        )}
                      </span>
                    </button>
                  ))}
                </section>
              ) : null;
            })}
          </div>
          {catalogStatus === 'loading' && <p className="m-0 text-[10px] text-slate-500 flex items-center gap-2"><Loader2 size={12} className="animate-spin" />Loading catalog…</p>}
          {catalogError && <p role="alert" className="m-0 text-[10px] text-rose-300">{catalogError}</p>}
          {catalogStatus === 'ready' && <p className="m-0 text-[10px] text-slate-500">{duts.length} catalog and custom DUTs loaded</p>}
        </aside>

        <main className="min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4">
          <section className={`rounded-xl border p-4 ${fault === 'none' ? 'border-emerald-500/30 bg-[#0b141a]' : 'border-rose-500/50 bg-rose-950/20'}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  {fault === 'none' ? <ShieldCheck size={16} className="text-emerald-300" /> : <AlertTriangle size={16} className="text-rose-300" />}
                  <h2 className="m-0 text-sm font-bold text-white">{selectedDut.displayName}</h2>
                </div>
                <p className="m-0 mt-1 text-[10px] text-slate-500">{selectedDut.category} · {selectedDut.ports.length} pins · {fault === 'none' ? 'Healthy DUT' : `Fault injected: ${fault}`}</p>
              </div>
              <select aria-label="Fault injector" value={fault} onChange={(event) => { invalidateResult(); setFault(event.target.value as LabFault); }} className="max-w-[220px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs">
                {faultOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </div>
          </section>

          <LabDutAppearance dut={selectedDut} properties={properties} fault={fault} result={result} branchCurrentMa={branchCurrentMa} />

          <section className="rounded-xl border border-[#1e293b] bg-[#0a101d] p-4">
            <h2 className="m-0 mb-3 text-[10px] font-bold uppercase tracking-widest text-slate-400">Physical Properties</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {propertyEntries(selectedDut).map(([key, schema]) => {
                const current = properties[key] ?? selectedDut.defaultParams[key] ?? '';
                const isMaterial = key.toLowerCase() === 'material';
                return (
                  <label key={key} className="flex flex-col gap-1 text-[10px] text-slate-400">
                    <span>{key}{schema.unit ? ` (${schema.unit})` : ''}</span>
                    {isMaterial ? (
                      <select value={String(current)} onChange={(event) => updateProperty(key, event.target.value)} className="rounded-md border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-white">
                        {['copper', 'silver', 'tinned_copper', 'aluminum', 'brass', 'steel', 'nichrome'].map((material) => <option key={material} value={material}>{material.replace('_', ' ')}</option>)}
                      </select>
                    ) : schema.type === 'boolean' ? (
                      <input type="checkbox" checked={Boolean(current)} onChange={(event) => updateProperty(key, event.target.checked)} className="self-start accent-cyan-400" />
                    ) : (
                      <input
                        type={schema.type === 'number' || typeof current === 'number' ? 'number' : 'text'}
                        value={String(current)}
                        min={schema.min}
                        max={schema.max}
                        step="any"
                        onChange={(event) => updateProperty(key, schema.type === 'number' || typeof current === 'number' ? Number(event.target.value) : event.target.value)}
                        className="rounded-md border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-white outline-none focus:border-cyan-500"
                      />
                    )}
                  </label>
                );
              })}
              {propertyEntries(selectedDut).length === 0 && <p className="m-0 text-xs text-slate-500">No adjustable catalog parameters are declared for this DUT.</p>}
            </div>
          </section>

          <section className="rounded-xl border border-[#1e293b] bg-[#0a101d] p-4">
            <h2 className="m-0 mb-3 text-[10px] font-bold uppercase tracking-widest text-slate-400">Bench Setup</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <label className="flex flex-col gap-1 text-[10px] text-slate-400">Bench
                <select value={mode} onChange={(event) => { invalidateResult(); setMode(event.target.value as 'dmm' | 'psu'); }} className="rounded-md border border-slate-700 bg-slate-950 p-2 text-xs text-white"><option value="dmm">DMM test</option><option value="psu">DC bench PSU</option></select>
              </label>
              <label className="flex flex-col gap-1 text-[10px] text-slate-400">DMM mode
                <select value={dmmMode} onChange={(event) => { invalidateResult(); setDmmMode(event.target.value as Exclude<DmmMode, 'vac'>); }} className="rounded-md border border-slate-700 bg-slate-950 p-2 text-xs text-white">
                  <option value="vdc">DC voltage</option><option value="a">DC current</option><option value="ohm">Resistance</option><option value="continuity">Continuity</option><option value="diode">Diode</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[10px] text-slate-400">Red probe
                <select value={redPin} onChange={(event) => { invalidateResult(); setRedPin(event.target.value); }} className="rounded-md border border-slate-700 bg-slate-950 p-2 text-xs text-white">{selectedDut.ports.map((pin) => <option key={pin.name} value={pin.name}>{pin.name}</option>)}</select>
              </label>
              <label className="flex flex-col gap-1 text-[10px] text-slate-400">Black probe
                <select value={blackPin} onChange={(event) => { invalidateResult(); setBlackPin(event.target.value); }} className="rounded-md border border-slate-700 bg-slate-950 p-2 text-xs text-white">{selectedDut.ports.map((pin) => <option key={pin.name} value={pin.name}>{pin.name}</option>)}</select>
              </label>
              {mode === 'psu' && <label className="flex flex-col gap-1 text-[10px] text-slate-400">PSU voltage (V)
                <input type="number" min="0" max="24" step="0.1" value={supplyVoltage} onChange={(event) => { invalidateResult(); setSupplyVoltage(Math.min(24, Math.max(0, Number(event.target.value)))); }} className="rounded-md border border-slate-700 bg-slate-950 p-2 text-xs text-white" />
              </label>
              }
              {mode === 'psu' && <label className="flex flex-col gap-1 text-[10px] text-slate-400">Series limit (Ω)
                <input type="number" min="0" step="any" value={seriesResistance} onChange={(event) => { invalidateResult(); setSeriesResistance(Math.max(0, Number(event.target.value))); }} className="rounded-md border border-slate-700 bg-slate-950 p-2 text-xs text-white" />
              </label>
              }
            </div>
            {inputPins.length > 0 && (
              <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/50 p-3">
                <h3 className="m-0 mb-2 text-[9px] font-bold uppercase tracking-widest text-slate-500">Input Drivers · Observe Mode</h3>
                <div className="flex flex-wrap gap-2">
                  {inputPins.map((pin) => (
                    <button key={pin.name} type="button" aria-pressed={digitalInputs[pin.name] === 1}
                      onClick={() => { invalidateResult(); setDigitalInputs((previous) => ({ ...previous, [pin.name]: previous[pin.name] ? 0 : 1 })); }}
                      className={`rounded-md border px-3 py-2 text-xs font-mono ${digitalInputs[pin.name] ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-200' : 'border-slate-700 bg-slate-900 text-slate-300'}`}>
                      {pin.name}: {digitalInputs[pin.name] || 0}
                    </button>
                  ))}
                </div>
                <p className="m-0 mt-2 text-[10px] text-slate-500">Run Test to observe the solver response for this input vector.</p>
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => void runSingle()} className="inline-flex items-center gap-2 rounded-lg bg-cyan-600 px-3 py-2 text-xs font-bold text-white hover:bg-cyan-500 disabled:opacity-50"><Play size={13} />{busy ? 'Solving…' : 'Run Test'}</button>
              <button type="button" disabled={busy || catalogStatus !== 'ready' || duts.length === 0} onClick={() => void runAllDuts()} className="inline-flex items-center gap-2 rounded-lg border border-emerald-700/60 bg-emerald-950/30 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-950/50 disabled:opacity-50"><Activity size={13} />Run All</button>
              {canTraceLabDut(selectedDut) && <button type="button" disabled={busy} onClick={() => void runCurveTrace()} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"><Zap size={13} />Trace I-V (13 points)</button>}
              {inputPins.length > 0 && inputPins.length <= 6 && outputPins.length > 0 && (
                <button type="button" disabled={busy} onClick={() => void runTruthTable()} className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50">Auto Truth Table ({2 ** inputPins.length} vectors)</button>
              )}
              {inputPins.length > 0 && outputPins.length > 0 && (
                <button type="button" disabled={busy} onClick={() => void runTestSuite()} className="rounded-lg border border-violet-700/60 bg-violet-950/30 px-3 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-950/50 disabled:opacity-50">Run Test Suite</button>
              )}
              {selectedDut.isCustom && !selectedDut.internal && <button type="button" onClick={() => void loadCustomInternals()} className="rounded-lg border border-amber-700/60 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">Load custom IC internals</button>}
            </div>
            {status && <p role="status" className="m-0 mt-3 text-[11px] text-slate-300">{status}</p>}
          </section>

          {inputPins.length > 0 && outputPins.length > 0 && (
            <section className="rounded-xl border border-[#1e293b] bg-[#0a101d] p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="m-0 text-[10px] font-bold uppercase tracking-widest text-slate-400">Test-Vector Verification</h2>
                <button type="button" onClick={addTestVector} className="rounded-md border border-slate-700 px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-800">Add vector</button>
              </div>
              <div className="space-y-2">
                {testVectors.map((row, rowIndex) => (
                  <div key={rowIndex} className="flex flex-wrap items-center gap-2 rounded-md border border-slate-800 p-2">
                    {inputPins.map((pin) => (
                      <label key={`in-${pin.name}`} className="flex items-center gap-1 text-[10px] text-slate-400">{pin.name}
                        <select aria-label={`Vector ${rowIndex + 1} input ${pin.name}`} value={row.inputs[pin.name] || 0}
                          onChange={(event) => setTestVectors((rows) => rows.map((item, index) => index === rowIndex ? { ...item, actual: undefined, inputs: { ...item.inputs, [pin.name]: Number(event.target.value) as 0 | 1 } } : item))}
                          className="rounded border border-slate-700 bg-slate-950 p-1 text-xs text-white"><option value={0}>0</option><option value={1}>1</option></select>
                      </label>
                    ))}
                    <span className="text-[10px] text-slate-600">→</span>
                    {outputPins.map((pin) => (
                      <label key={`out-${pin.name}`} className="flex items-center gap-1 text-[10px] text-slate-400">{pin.name}
                        <select aria-label={`Vector ${rowIndex + 1} expected ${pin.name}`} value={row.expected[pin.name] || 0}
                          onChange={(event) => setTestVectors((rows) => rows.map((item, index) => index === rowIndex ? { ...item, actual: undefined, expected: { ...item.expected, [pin.name]: Number(event.target.value) as 0 | 1 } } : item))}
                          className="rounded border border-slate-700 bg-slate-950 p-1 text-xs text-white"><option value={0}>0</option><option value={1}>1</option></select>
                      </label>
                    ))}
                    {row.actual && <span className={`ml-auto text-[10px] font-bold ${outputPins.every((pin) => row.expected[pin.name] === row.actual?.[pin.name]) ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {outputPins.every((pin) => row.expected[pin.name] === row.actual?.[pin.name]) ? 'PASS' : 'FAIL'}
                    </span>}
                  </div>
                ))}
              </div>
            </section>
          )}

          {truthTable.length > 0 && (
            <section className="rounded-xl border border-[#1e293b] bg-[#0a101d] p-4">
              <h2 className="m-0 mb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">Observed Truth Table</h2>
              <div className="grid grid-cols-2 gap-1 text-xs">{truthTable.map((row, index) => <div key={index} className="contents"><span className="text-slate-300">{row.inputs}</span><span className="font-mono text-cyan-200">{row.outputs}</span></div>)}</div>
            </section>
          )}
          {curve.length > 0 && (
            <section className="rounded-xl border border-[#1e293b] bg-[#0a101d] p-4">
              <h2 className="m-0 mb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">Solved I-V Curve</h2>
              <svg viewBox="0 0 380 130" role="img" aria-label="Solved current-voltage curve" className="w-full max-h-52">
                <path d="M20 110H360M20 15V110" stroke="#334155" fill="none" />
                <path d={curvePath} stroke="#22d3ee" strokeWidth="2" fill="none" />
              </svg>
              <p className="m-0 text-[10px] text-slate-500">Voltage 0–24 V · Current up to {maxCurrent.toPrecision(3)} A</p>
            </section>
          )}
        </main>

        <aside className="min-h-0 border-t xl:border-t-0 xl:border-l border-[#1e293b] p-4 overflow-y-auto space-y-3">
          <div className="rounded-xl border border-cyan-500/30 bg-[#0b1420] p-4">
            <div className="text-[9px] uppercase tracking-widest text-slate-500">Digital Multimeter</div>
            <div className="mt-2 text-2xl font-black text-white tabular-nums">{result?.dmm.display || '---'}</div>
            <div className="mt-1 text-[10px] text-slate-500">{result?.dmm.redNodeLabel || redPin} → {result?.dmm.blackNodeLabel || blackPin}</div>
            {result?.dmm.continuityBeep && <div className="mt-2 text-xs font-bold text-emerald-300">Continuity beep</div>}
            {result?.source === 'backend' && <div className="mt-3 text-[9px] text-emerald-400">BACKEND SOLVER</div>}
            {result?.source === 'local_preview' && <div className="mt-3 text-[9px] text-amber-300">LOCAL PREVIEW — NOT A MEASUREMENT</div>}
          </div>
          {result?.croTraces?.map((trace) => (
            <div key={trace.channel} className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-[10px]">
              <div className="flex justify-between"><span>{trace.channel} · {trace.label}</span><span>{trace.samples.length} samples</span></div>
            </div>
          ))}
          <div className="rounded-xl border border-[#1e293b] bg-[#0a101d] p-3">
            <h2 className="m-0 mb-2 text-[9px] font-bold uppercase tracking-widest text-slate-500">Solver Diagnostics</h2>
            {!result?.diagnostics.length ? <p className="m-0 text-[10px] text-slate-500">Run a test to view solver diagnostics.</p> : result.diagnostics.map((diagnostic) => (
              <div key={diagnostic.id} className={`mb-2 rounded-md border p-2 text-[10px] ${diagnostic.severity === 'error' ? 'border-rose-500/30 text-rose-200' : 'border-amber-500/20 text-amber-200'}`}>
                <b>{diagnostic.code}</b><div>{diagnostic.message}</div>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}

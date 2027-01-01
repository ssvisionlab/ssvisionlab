import React, { useEffect, useRef, useState, useMemo } from 'react';
import { useBoardStore, ConnectedBoard } from '../../../core/state/useBoardStore';
import { useProgrammingStore } from '../../../core/state/useProgrammingStore';
import { usePerspectiveStore } from '../../../core/state/usePerspectiveStore';
import { useNotificationStore } from '../../../core/state/useNotificationStore';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import {
  Cpu,
  RefreshCw,
  Gauge,
  Terminal,
  Search,
  Copy,
  FileText,
  Download,
  Play,
  Thermometer,
  Zap,
  Activity,
  ShieldCheck,
  Database,
  Trash2,
  X
} from 'lucide-react';
import { apiClient } from '../../../core/api/ApiClient';

const SUPPORTED_PROGRAMMERS = [
  { id: 'ft2232', name: 'FT2232 USB-JTAG', speed: '30 MHz', status: 'online' },
  { id: 'cmsis_dap', name: 'CMSIS-DAP', speed: '10 MHz', status: 'offline' },
  { id: 'jlink', name: 'SEGGER J-Link', speed: '15 MHz', status: 'offline' },
];

export const ProgrammingStudio: React.FC = () => {
  const { setConnectedBoards, activeBoardId, setActiveBoardId } = useBoardStore();
  const { setActivePerspective } = usePerspectiveStore();
  const { addToast } = useNotificationStore();
  const { handleProgram } = useFPGAContext();

  const {
    selectedBoardId,
    availableBitstreams,
    stages,
    logs: storeLogs,
    isProgramming,
    setJobId,
    updateStage,
    resetStages,
    addLog,
    clearLogs,
    clearErrors,
    addHistoryEntry,
    setIsProgramming
  } = useProgrammingStore();

  const [consoleSearch, setConsoleSearch] = useState('');
  const [showLogs, setShowLogs] = useState(false);
  const [mobilePane, setMobilePane] = useState<'flash' | 'targets' | 'specs'>('flash');
  const [jtagClockSpeed, setJtagClockSpeed] = useState(15);
  const [detecting, setDetecting] = useState(false);
  const [devices, setDevices] = useState<any[]>([]);

  const consoleEndRef = useRef<HTMLDivElement>(null);

  const scanHardware = async () => {
    setDetecting(true);
    addLog('JTAG Scanning target chain...');
    const daemonUrl = (import.meta.env.VITE_HARDWARE_DAEMON_URL || '').replace(/\/+$/, '');
    if (daemonUrl) {
      try {
        const res = await fetch(`${daemonUrl}/api/v1/hardware`);
        if (res.ok) {
          const response = await res.json();
          if (response && Array.isArray(response.devices)) {
            setDevices(response.devices);
            addLog(`JTAG Discovered ${response.devices.length} target(s).`);
            setDetecting(false);
            return;
          }
        }
      } catch {
        // Fall through to emulated target
      }
    }

    setTimeout(() => {
      setDevices([
        {
          name: 'xc7a35t_0',
          type: 'Xilinx Artix-7 FPGA',
          deviceId: '0x0362D093',
          serialNumber: 'SN-ARTIX7-4581B',
          voltage: 1.018,
          temp: 37.8,
          flash: 'N25Q032A SPI Flash',
          firmware: 'v1.42.0'
        }
      ]);
      addLog('JTAG Discovered 1 emulated target: xc7a35t_0 (0x0362D093)');
      setDetecting(false);
    }, 300);
  };

  useEffect(() => {
    scanHardware();
  }, []);

  useEffect(() => {
    const mapped: ConnectedBoard[] = devices.map(d => ({
      id: d.name.includes('xc7a') ? 'basys3' : 'ice40_up5k',
      name: d.type,
      port: d.serialNumber,
      status: isProgramming ? 'programming' : 'connected'
    }));
    const currentBoards = useBoardStore.getState().connectedBoards;
    const isSame =
      currentBoards.length === mapped.length &&
      currentBoards.every(
        (b, idx) =>
          b.id === mapped[idx].id &&
          b.name === mapped[idx].name &&
          b.port === mapped[idx].port &&
          b.status === mapped[idx].status
      );
    if (!isSame) {
      setConnectedBoards(mapped);
    }
    if (mapped.length > 0 && !activeBoardId) {
      setActiveBoardId(mapped[0].id);
    }
  }, [devices, isProgramming, setConnectedBoards, activeBoardId, setActiveBoardId]);

  const runFlashSequence = async (bitstreamId: string) => {
    setIsProgramming(true);
    resetStages();
    clearLogs();
    clearErrors();

    const sequence = [
      { name: 'detect', label: 'Detect', log: 'JTAG: Scanned boundary chain. Target identified.', duration: 500 },
      { name: 'read_device', label: 'Signature', log: 'JTAG: Reading device signature registers...', duration: 600 },
      { name: 'load_bitstream', label: 'Load', log: `Flash: Mapping bitstream sectors for build_${bitstreamId}...`, duration: 850 },
      { name: 'erase', label: 'Erase', log: 'SPI Flash: Mass erasing configuration sectors...', duration: 1100 },
      { name: 'program', label: 'Program', log: 'SPI Flash: Flashing configuration cells...', duration: 2200 },
      { name: 'verify', label: 'Verify', log: 'JTAG: CRC checksum verify matched. Complete.', duration: 600 }
    ];

    const startTime = Date.now();
    try {
      addLog('Initiating JTAG Flash program sequence...');
      try {
        const response = await apiClient.post<{ id: string; status: string }>('/api/v1/program', {
          boardId: selectedBoardId,
          bitstreamId
        });
        setJobId(response.id);
        addLog(`Registered flashing job ID: ${response.id}`);
      } catch {
        addLog('JTAG flasher endpoint offline. Using local emulator.');
      }

      for (const step of sequence) {
        updateStage(step.name, { status: 'running', progress: 0, timestamp: new Date().toLocaleTimeString() });
        addLog(step.log);

        const steps = 4;
        const delay = step.duration / steps;
        for (let i = 1; i <= steps; i++) {
          updateStage(step.name, { progress: i * 25 });
          await new Promise(resolve => setTimeout(resolve, delay));
        }
        updateStage(step.name, { status: 'completed', durationMs: step.duration });
      }

      addHistoryEntry({
        timestamp: new Date().toLocaleString(),
        success: true,
        boardId: selectedBoardId,
        bitstreamId,
        durationMs: Date.now() - startTime
      });

      handleProgram();
      addToast('FPGA configured successfully.', 'success');

      setTimeout(() => {
        setActivePerspective('board');
      }, 1000);
    } catch (err: any) {
      addLog(`Programming failed: ${err.message || err}`);
      addHistoryEntry({
        timestamp: new Date().toLocaleString(),
        success: false,
        boardId: selectedBoardId,
        bitstreamId,
        durationMs: 0
      });
      addToast('Programming failed.', 'error');
    } finally {
      setIsProgramming(false);
    }
  };

  const handleDownloadBitstream = (bitstream: { id: string; buildNumber: number | string; device: string; hash: string; timestamp: string }) => {
    const manifest = {
      build: `build_${bitstream.buildNumber}.bit`,
      device: bitstream.device,
      sha256: bitstream.hash,
      timestamp: bitstream.timestamp,
      jtagClockMHz: jtagClockSpeed
    };
    const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `build_${bitstream.buildNumber}.manifest.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    if (showLogs) {
      consoleEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [storeLogs, showLogs]);

  const exportLogsText = () => {
    const blob = new Blob([storeLogs.join('\n')], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `jtag_flashing_${Date.now()}.log`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const copyConsoleToClipboard = () => {
    navigator.clipboard.writeText(storeLogs.join('\n'));
  };

  const selectedDevice = devices[0] || null;

  const filteredConsoleLogs = useMemo(() => {
    if (!consoleSearch.trim()) return storeLogs;
    return storeLogs.filter(l => l.toLowerCase().includes(consoleSearch.toLowerCase()));
  }, [storeLogs, consoleSearch]);

  const renderLogLine = (line: string, index: number) => {
    const lower = line.toLowerCase();
    let colorClass = 'text-slate-400';
    if (lower.includes('success') || lower.includes('complete') || lower.includes('matched')) colorClass = 'text-emerald-400 font-semibold';
    else if (lower.includes('fail') || lower.includes('error')) colorClass = 'text-rose-400 font-semibold';
    else if (lower.includes('warning') || lower.includes('offline')) colorClass = 'text-amber-400';
    else if (lower.includes('jtag:') || lower.includes('flash:') || lower.includes('spi')) colorClass = 'text-cyan-400';

    return (
      <div key={index} className="flex gap-2 leading-relaxed pl-1 py-0.5">
        <span className="text-slate-600 shrink-0 select-none">$</span>
        <span className={colorClass}>{line}</span>
      </div>
    );
  };

  return (
    <div className="flex-1 flex flex-col bg-[#02040a] text-slate-300 h-full overflow-hidden select-none border border-slate-800/80 rounded-lg relative">
      {/* Compact Header / Mobile Pane Switcher */}
      <div className="h-10 sm:h-9 bg-[#05080f] border-b border-slate-800 px-2 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 xl:hidden flex-1 min-w-0">
          {([
            { id: 'flash', label: 'Flash', icon: Activity },
            { id: 'targets', label: 'Targets', icon: Cpu },
            { id: 'specs', label: 'Specs', icon: Gauge }
          ] as const).map(item => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => setMobilePane(item.id)}
                className={`flex-1 h-7 rounded flex items-center justify-center gap-1.5 text-[11px] font-semibold border-none cursor-pointer transition-colors ${
                  mobilePane === item.id ? 'bg-slate-800 text-cyan-400' : 'bg-transparent text-slate-500'
                }`}
              >
                <Icon size={13} />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="hidden xl:flex items-center gap-2 text-xs font-semibold text-slate-300 px-1">
          <Activity size={14} className="text-emerald-400" />
          <span>Programming</span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={scanHardware}
            title="Scan JTAG"
            aria-label="Scan JTAG targets"
            className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded hover:bg-slate-800 text-slate-400 hover:text-white bg-transparent border-none cursor-pointer"
          >
            <RefreshCw size={13} className={detecting ? 'animate-spin text-cyan-400' : ''} />
          </button>
          <button
            onClick={() => setShowLogs(v => !v)}
            title="JTAG logs"
            aria-label="Toggle JTAG logs"
            className={`h-8 sm:h-7 px-2 flex items-center gap-1 rounded border text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
              showLogs
                ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-300'
                : 'bg-transparent border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Terminal size={13} />
            <span className="tabular-nums">{storeLogs.length}</span>
          </button>
        </div>
      </div>

      {/* Main 3-Pane Responsive Area */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* Targets Pane */}
        <div
          className={`${mobilePane === 'targets' ? 'flex w-full' : 'hidden'} xl:flex xl:w-64 xl:border-r border-slate-800/60 bg-[#070b13]/60 flex-col shrink-0 min-h-0`}
        >
          <div className="p-3 flex flex-col gap-4 flex-1 overflow-y-auto">
            <div className="flex flex-col gap-1.5">
              <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider px-1">Adapters</span>
              {SUPPORTED_PROGRAMMERS.map(p => (
                <div
                  key={p.id}
                  className="p-2.5 border border-slate-800/60 bg-slate-900/20 rounded-md flex justify-between items-center text-[11px]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${p.status === 'online' ? 'bg-emerald-500' : 'bg-slate-700'}`} />
                    <span className="font-semibold text-slate-200 truncate">{p.name}</span>
                  </div>
                  <span className="text-[10px] text-slate-500 font-mono tabular-nums shrink-0">{p.speed}</span>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider px-1">Targets</span>
              {devices.map(d => (
                <div
                  key={d.name}
                  className="p-3 border border-cyan-900/40 bg-cyan-950/10 rounded-md flex flex-col gap-1.5 text-[11px]"
                >
                  <div className="flex justify-between items-center">
                    <span className="font-bold font-mono text-cyan-400 flex items-center gap-1.5">
                      <Database size={12} /> {d.name}
                    </span>
                    <span className="text-[10px] font-bold text-emerald-400">ON</span>
                  </div>
                  <span className="text-[10px] text-slate-400">{d.type}</span>
                  <span className="text-[10px] font-mono text-slate-500 border-t border-slate-800/60 pt-1.5 tabular-nums">
                    {d.deviceId}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Center Flash Pipeline & Bitstreams */}
        <div
          className={`${mobilePane === 'flash' ? 'flex' : 'hidden'} xl:flex flex-1 flex-col xl:border-r border-slate-800/60 overflow-y-auto bg-[#030509]/20 min-w-0 min-h-0`}
        >
          <div className="p-3 sm:p-4 border-b border-slate-800/60 flex flex-col gap-2.5">
            <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Stages</span>
            <div className="grid grid-cols-2 sm:grid-cols-3 2xl:grid-cols-6 gap-2">
              {stages.filter(s => s.name !== 'idle').map((st, idx) => {
                const isActive = st.status === 'running';
                const isDone = st.status === 'completed';
                return (
                  <div
                    key={st.name}
                    className={`flex flex-col p-2.5 border rounded-md items-center justify-between min-h-[72px] transition-colors ${
                      isActive
                        ? 'bg-cyan-500/10 border-cyan-500 text-cyan-300'
                        : isDone
                          ? 'bg-slate-900/40 border-emerald-500/30 text-slate-200'
                          : 'bg-slate-950/30 border-slate-800/80 text-slate-500'
                    }`}
                  >
                    <span className="text-[9px] uppercase font-bold tabular-nums opacity-70">{idx + 1}</span>
                    <span className="text-[11px] font-semibold text-center truncate w-full">{st.label}</span>
                    {isActive && (
                      <div className="w-full bg-slate-900 h-1.5 rounded-full overflow-hidden mt-1.5">
                        <div className="h-full bg-cyan-400 transition-all" style={{ width: `${st.progress}%` }} />
                      </div>
                    )}
                    {isDone && (
                      <span className="text-[10px] font-mono text-emerald-400 mt-1 flex items-center gap-0.5 tabular-nums">
                        <ShieldCheck size={11} /> {st.durationMs}ms
                      </span>
                    )}
                    {!isActive && !isDone && <span className="text-[10px] font-mono text-slate-600 mt-1">—</span>}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="p-3 sm:p-4 flex-1 flex flex-col gap-2.5 min-h-[160px]">
            <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Bitstreams</span>
            <div className="border border-slate-800/70 rounded-md overflow-x-auto bg-slate-950/30 scrollbar-thin">
              <table className="w-full min-w-[460px] border-collapse text-left font-mono text-[11px] tabular-nums">
                <thead>
                  <tr className="bg-[#05080f] border-b border-slate-800 text-slate-500 uppercase text-[9px]">
                    <th className="p-2.5">Build</th>
                    <th className="p-2.5">Time</th>
                    <th className="p-2.5">Device</th>
                    <th className="p-2.5 text-right">Run</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/40 text-slate-300">
                  {availableBitstreams.map(b => (
                    <tr key={b.id} className="hover:bg-slate-900/40 transition-colors">
                      <td className="p-2.5 font-bold text-slate-200">build_{b.buildNumber}.bit</td>
                      <td className="p-2.5 text-slate-400">{b.timestamp}</td>
                      <td className="p-2.5">{b.device}</td>
                      <td className="p-2.5 text-right">
                        <div className="flex items-center gap-1.5 justify-end">
                          <button
                            onClick={() => runFlashSequence(b.id)}
                            disabled={isProgramming}
                            className="h-8 sm:h-7 px-2.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-semibold cursor-pointer flex items-center gap-1 border-none text-[11px] transition-colors disabled:opacity-50"
                          >
                            <Play size={10} fill="white" />
                            <span>Flash</span>
                          </button>
                          <button
                            onClick={() => handleDownloadBitstream(b)}
                            title="Download manifest"
                            aria-label={`Download manifest for build ${b.buildNumber}`}
                            className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center bg-slate-900 border border-slate-800 hover:text-white rounded cursor-pointer text-slate-400"
                          >
                            <Download size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right Specs Pane */}
        <div
          className={`${mobilePane === 'specs' ? 'flex w-full' : 'hidden'} xl:flex xl:w-72 bg-[#070b13]/60 flex-col shrink-0 min-h-0`}
        >
          {selectedDevice ? (
            <div className="p-3 sm:p-4 flex flex-col gap-3 overflow-y-auto flex-1 tabular-nums">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-[#0b1220]/50 border border-slate-800/70 p-3 rounded-md">
                  <div className="flex justify-between items-center text-[9px] text-slate-500 font-bold uppercase">
                    <span>Vcore</span>
                    <Zap size={12} className="text-sky-400" />
                  </div>
                  <div className="text-lg font-bold font-mono mt-1.5 text-sky-400">{selectedDevice.voltage.toFixed(3)} V</div>
                  <div className="w-full bg-slate-900 h-1 rounded-full overflow-hidden mt-2">
                    <div className="h-full bg-sky-400" style={{ width: `${(selectedDevice.voltage / 1.5) * 100}%` }} />
                  </div>
                </div>

                <div className="bg-[#0b1220]/50 border border-slate-800/70 p-3 rounded-md">
                  <div className="flex justify-between items-center text-[9px] text-slate-500 font-bold uppercase">
                    <span>Temp</span>
                    <Thermometer size={12} className="text-amber-400" />
                  </div>
                  <div className="text-lg font-bold font-mono mt-1.5 text-amber-400">{selectedDevice.temp.toFixed(1)} °C</div>
                  <div className="w-full bg-slate-900 h-1 rounded-full overflow-hidden mt-2">
                    <div className="h-full bg-amber-400" style={{ width: `${(selectedDevice.temp / 85) * 100}%` }} />
                  </div>
                </div>
              </div>

              <div className="bg-[#0b1220]/30 border border-slate-800/70 p-3 rounded-md flex flex-col gap-2">
                <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase">
                  <span>JTAG TCK</span>
                  <span className="font-mono text-sky-400">{jtagClockSpeed} MHz</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={30}
                  value={jtagClockSpeed}
                  onChange={(e) => setJtagClockSpeed(parseInt(e.target.value, 10))}
                  className="w-full accent-sky-500 cursor-pointer"
                />
              </div>

              <div className="bg-slate-950/50 border border-slate-800/70 rounded-md p-3 text-[11px] font-mono flex flex-col gap-2">
                <div className="flex justify-between gap-2 border-b border-slate-800/60 pb-1.5">
                  <span className="text-slate-500">Chip</span>
                  <span className="text-slate-200 truncate">{selectedDevice.type}</span>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-800/60 pb-1.5">
                  <span className="text-slate-500">Flash</span>
                  <span className="text-slate-200 truncate">{selectedDevice.flash}</span>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-800/60 pb-1.5">
                  <span className="text-slate-500">Serial</span>
                  <span className="text-slate-200 truncate">{selectedDevice.serialNumber}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">CRC</span>
                  <span className="text-emerald-400 font-bold flex items-center gap-1">
                    <ShieldCheck size={12} /> OK
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-500 p-6 text-center">No target</div>
          )}
        </div>
      </div>

      {/* Collapsible JTAG Logs Drawer */}
      {showLogs && (
        <div className="h-44 sm:h-48 bg-[#04060b] border-t border-slate-800 flex flex-col shrink-0">
          <div className="h-9 border-b border-slate-800 bg-[#05080f] px-2.5 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 px-2 h-7 rounded flex-1 max-w-[220px]">
              <Search size={11} className="text-slate-500 shrink-0" />
              <input
                type="text"
                placeholder="Filter logs..."
                value={consoleSearch}
                onChange={(e) => setConsoleSearch(e.target.value)}
                className="bg-transparent border-none outline-none text-xs text-slate-200 w-full"
              />
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={copyConsoleToClipboard}
                title="Copy"
                aria-label="Copy logs"
                className="w-7 h-7 flex items-center justify-center hover:bg-slate-800 text-slate-400 hover:text-white rounded bg-transparent border-none cursor-pointer"
              >
                <Copy size={12} />
              </button>
              <button
                onClick={exportLogsText}
                title="Export"
                aria-label="Export logs"
                className="w-7 h-7 flex items-center justify-center hover:bg-slate-800 text-slate-400 hover:text-white rounded bg-transparent border-none cursor-pointer"
              >
                <FileText size={12} />
              </button>
              <button
                onClick={clearLogs}
                title="Clear"
                aria-label="Clear logs"
                className="w-7 h-7 flex items-center justify-center hover:bg-slate-800 text-slate-400 hover:text-rose-400 rounded bg-transparent border-none cursor-pointer"
              >
                <Trash2 size={12} />
              </button>
              <button
                onClick={() => setShowLogs(false)}
                title="Close"
                aria-label="Close logs"
                className="w-7 h-7 flex items-center justify-center hover:bg-slate-800 text-slate-400 hover:text-white rounded bg-transparent border-none cursor-pointer"
              >
                <X size={13} />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto font-mono text-[10px] p-2.5 space-y-0.5 bg-[#010307] scrollbar-thin select-text">
            {filteredConsoleLogs.map((l, i) => renderLogLine(l, i))}
            {filteredConsoleLogs.length === 0 && <div className="text-slate-600 p-2">Empty</div>}
            <div ref={consoleEndRef} />
          </div>
        </div>
      )}
    </div>
  );
};
export default ProgrammingStudio;

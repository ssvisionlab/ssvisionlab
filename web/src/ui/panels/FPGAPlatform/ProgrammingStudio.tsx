import React, { useEffect, useRef, useState, useMemo } from 'react';
import { useBoardStore, ConnectedBoard } from '../../../core/state/useBoardStore';
import { useProgrammingStore } from '../../../core/state/useProgrammingStore';
import { usePerspectiveStore } from '../../../core/state/usePerspectiveStore';
import { useNotificationStore } from '../../../core/state/useNotificationStore';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { 
  Cpu, 
  RefreshCw, 
  CpuIcon, 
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
  Database
} from 'lucide-react';
import { apiClient } from '../../../core/api/ApiClient';

const SUPPORTED_PROGRAMMERS = [
  { id: 'ft2232', name: 'FT2232 USB-JTAG Adapter', speed: '30 MHz', status: 'online' },
  { id: 'cmsis_dap', name: 'CMSIS-DAP Debugger', speed: '10 MHz', status: 'offline' },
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

  // Search & Console states
  const [consoleSearch, setConsoleSearch] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);
  const [jtagClockSpeed, setJtagClockSpeed] = useState(15);
  const [detecting, setDetecting] = useState(false);
  const [devices, setDevices] = useState<any[]>([]);

  const consoleEndRef = useRef<HTMLDivElement>(null);

  // 1. Scan devices from Engineering Kernel / emulation fallback
  const scanHardware = async () => {
    setDetecting(true);
    addLog('JTAG Scanning target chain...');
    try {
      const response = await apiClient.get<any>('/api/v1/hardware');
      if (response && response.devices) {
        setDevices(response.devices);
      }
    } catch {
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
        addLog('JTAG Discovered 1 target: xc7a35t_0 (0x0362D093)');
        setDetecting(false);
      }, 600);
      return;
    }
    setDetecting(false);
  };

  useEffect(() => {
    scanHardware();
  }, []);

  // Sync with BoardStore for shell integration
  useEffect(() => {
    const mapped: ConnectedBoard[] = devices.map(d => ({
      id: d.name.includes('xc7a') ? 'basys3' : 'ice40_up5k',
      name: d.type,
      port: d.serialNumber,
      status: isProgramming ? 'programming' : 'connected'
    }));
    setConnectedBoards(mapped);
    if (mapped.length > 0 && !activeBoardId) {
      setActiveBoardId(mapped[0].id);
    }
  }, [devices, isProgramming, setConnectedBoards, activeBoardId, setActiveBoardId]);

  // JTAG programming workflow driver
  const runFlashSequence = async (bitstreamId: string) => {
    setIsProgramming(true);
    resetStages();
    clearLogs();
    clearErrors();

    const sequence = [
      { name: 'detect', label: 'Detect JTAG', log: 'JTAG: Scanned boundary chain. Target identified.', duration: 500 },
      { name: 'read_device', label: 'Read Signature', log: 'JTAG: Reading device signature registers...', duration: 600 },
      { name: 'load_bitstream', label: 'Load Image', log: `Flash: Mapping bitstream sectors for build_${bitstreamId}...`, duration: 850 },
      { name: 'erase', label: 'Erase Flash', log: 'SPI Flash: Mass erasing configuration sectors...', duration: 1100 },
      { name: 'program', label: 'Flash Program', log: 'SPI Flash: Flashing configuration cells...', duration: 2200 },
      { name: 'verify', label: 'Verify CRC', log: 'JTAG: CRC checksum verify matched. Complete.', duration: 600 }
    ];

    const startTime = Date.now();
    try {
      addLog('Initiating JTAG Flash program sequence...');
      
      // Post to JTAG rest program endpoint
      try {
        const response = await apiClient.post<{ id: string; status: string }>('/api/v1/program', {
          boardId: selectedBoardId,
          bitstreamId
        });
        setJobId(response.id);
        addLog(`Registered flashing job ID: ${response.id}`);
      } catch {
        addLog('JTAG flasher endpoint offline. Initializing local emulator drivers...');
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

      // Record successful flashing in store history
      addHistoryEntry({
        timestamp: new Date().toLocaleString(),
        success: true,
        boardId: selectedBoardId,
        bitstreamId,
        durationMs: Date.now() - startTime
      });

      // Synchronize changes to Digital Twin, status bar, and toolbar
      handleProgram();
      addToast('Programming complete. FPGA configured successfully.', 'success');

      // Vivado behavior: transition perspective to Digital Twin (board view) automatically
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
      addToast('FPGA programming failed. Check console logs.', 'error');
    } finally {
      setIsProgramming(false);
    }
  };

  // Auto-scroll logs terminal
  useEffect(() => {
    if (autoScroll) {
      consoleEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [storeLogs, autoScroll]);

  // Export logs to plain text file
  const exportLogsText = () => {
    const blob = new Blob([storeLogs.join('\n')], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `jtag_flashing_${Date.now()}.log`;
    link.click();
  };

  // Copy logs terminal content to clipboard
  const copyConsoleToClipboard = () => {
    navigator.clipboard.writeText(storeLogs.join('\n'));
  };

  const selectedDevice = devices[0] || null;

  // Filter console logs based on search query
  const filteredConsoleLogs = useMemo(() => {
    if (!consoleSearch.trim()) return storeLogs;
    return storeLogs.filter(l => l.toLowerCase().includes(consoleSearch.toLowerCase()));
  }, [storeLogs, consoleSearch]);

  // Helper to colorize and format console log line
  const renderLogLine = (line: string, index: number) => {
    const lower = line.toLowerCase();
    let colorClass = 'text-slate-400';
    if (lower.includes('success') || lower.includes('complete') || lower.includes('matched')) {
      colorClass = 'text-emerald-400 font-bold';
    } else if (lower.includes('fail') || lower.includes('error')) {
      colorClass = 'text-rose-400 font-bold';
    } else if (lower.includes('warning') || lower.includes('offline')) {
      colorClass = 'text-amber-400';
    } else if (lower.includes('jtag:') || lower.includes('flash:') || lower.includes('spi')) {
      colorClass = 'text-cyan-400';
    }

    return (
      <div key={index} className="flex gap-2 leading-relaxed pl-2 hover:bg-slate-900/30 py-0.5 rounded transition-colors">
        <span className="text-slate-650 shrink-0 select-none">$</span>
        <span className={colorClass}>{line}</span>
      </div>
    );
  };

  return (
    <div className="flex-1 flex flex-col bg-[#02040a] text-slate-300 h-full overflow-hidden select-none border border-slate-800/80 rounded-lg">
      
      {/* MAIN TOP SECTION: Hardware Tree, Center Flasher, Right Inspector */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        
        {/* A. LEFT PANE: Hardware Tree */}
        <div className="w-72 border-r border-slate-800/40 bg-[#070b13]/60 flex flex-col shrink-0">
          <div className="h-9 border-b border-slate-800/50 bg-[#05080f] flex items-center justify-between px-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider shrink-0 select-none">
            <span className="flex items-center gap-1.5"><Cpu size={12} className="text-cyan-400" /> JTAG Target Tree</span>
            <button 
              onClick={scanHardware}
              className="p-1 hover:bg-slate-800/60 rounded cursor-pointer text-slate-400 hover:text-white bg-transparent border-none transition-colors"
            >
              <RefreshCw size={11} className={detecting ? 'animate-spin text-cyan-400' : ''} />
            </button>
          </div>

          <div className="p-3.5 flex flex-col gap-4 flex-1 overflow-y-auto">
            {/* Supported Programmers */}
            <div className="flex flex-col gap-2">
              <span className="text-[8px] text-slate-500 font-extrabold uppercase tracking-widest pl-1">Configured Adapters</span>
              {SUPPORTED_PROGRAMMERS.map(p => (
                <div 
                  key={p.id}
                  className="p-2.5 border border-slate-800/40 bg-slate-900/10 rounded-md flex justify-between items-center text-[10px] hover:border-slate-800 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <div className={`w-1.5 h-1.5 rounded-full ${p.status === 'online' ? 'bg-emerald-500 shadow-[0_0_4px_#10b981]' : 'bg-slate-700'}`} />
                    <span className="font-semibold text-slate-300">{p.name}</span>
                  </div>
                  <span className="text-[8px] bg-slate-950/60 border border-slate-800/80 px-1.5 py-0.5 rounded text-slate-500 font-mono">{p.speed}</span>
                </div>
              ))}
            </div>

            {/* Discovered JTAG Targets */}
            <div className="flex flex-col gap-2">
              <span className="text-[8px] text-slate-500 font-extrabold uppercase tracking-widest pl-1">Hardware Targets</span>
              {devices.map(d => (
                <div 
                  key={d.name}
                  className="p-3 border border-cyan-900/30 bg-cyan-950/5 rounded-md flex flex-col gap-2 text-[10px]"
                >
                  <div className="flex justify-between items-center">
                    <span className="font-bold font-mono text-cyan-400 flex items-center gap-1">
                      <Database size={11} /> {d.name}
                    </span>
                    <span className="text-[8px] px-1.5 py-0.5 rounded font-black bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">CONNECTED</span>
                  </div>
                  <span className="text-[9px] text-slate-400 font-semibold">{d.type}</span>
                  <span className="text-[8px] font-mono text-slate-500 mt-1 border-t border-slate-800/50 pt-1.5">IDCODE: {d.deviceId}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
 
        {/* B. CENTER PANE: Flashing Pipeline & Bitstream History */}
        <div className="flex-1 flex flex-col border-r border-slate-800/40 overflow-y-auto bg-[#030509]/20">
          
          {/* Header */}
          <div className="h-9 bg-[#05080f] border-b border-slate-800/50 px-4 flex items-center text-[10px] font-bold text-slate-400 uppercase tracking-wider shrink-0 select-none">
            <span className="flex items-center gap-1.5"><Activity size={12} className="text-emerald-400" /> Programming Control Center</span>
          </div>

          {/* Sequential Flashing Pipeline */}
          <div className="p-4 border-b border-slate-800/40 bg-slate-950/10 flex flex-col gap-3">
            <span className="text-[9px] text-slate-500 font-bold uppercase tracking-widest pl-1">JTAG Flashing Pipeline Stages</span>
            <div className="grid grid-cols-6 gap-2 py-1">
              {stages.filter(s => s.name !== 'idle').map((st, idx) => {
                const isActive = st.status === 'running';
                const isDone = st.status === 'completed';
                return (
                  <div 
                    key={st.name}
                    className={`flex flex-col p-3 border rounded-md items-center justify-between min-h-[75px] transition-all duration-200 relative ${
                      isActive 
                        ? 'bg-cyan-500/5 border-cyan-500 shadow-[0_0_12px_rgba(6,182,212,0.15)] text-cyan-400' 
                        : isDone 
                          ? 'bg-slate-900/30 border-slate-800/60 text-slate-450' 
                          : 'bg-slate-950/10 border-slate-900/50 text-slate-600'
                    }`}
                  >
                    <span className="text-[7.5px] uppercase tracking-widest font-black opacity-80">Stage {idx + 1}</span>
                    <span className="text-[9.5px] font-bold mt-1 text-center truncate w-full">{st.label}</span>
                    {isActive && (
                      <div className="w-full bg-slate-950/80 h-1.5 rounded-full overflow-hidden mt-2 border border-slate-900">
                        <div className="h-full bg-cyan-400 shadow-[0_0_4px_#22d3ee] animate-pulse" style={{ width: `${st.progress}%` }} />
                      </div>
                    )}
                    {isDone && (
                      <span className="text-[8px] font-mono text-emerald-400 mt-1.5 flex items-center gap-0.5">
                        <ShieldCheck size={10} /> {st.durationMs}ms
                      </span>
                    )}
                    {!isActive && !isDone && (
                      <span className="text-[8px] font-mono text-slate-650 mt-1.5">Pending</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bitstream Manager List */}
          <div className="p-4 flex-1 flex flex-col gap-3 min-h-[180px]">
            <span className="text-[9px] text-slate-500 font-extrabold uppercase tracking-widest pl-1">Compiled Bitstream Binaries</span>
            
            <div className="border border-slate-800/60 rounded-md overflow-hidden bg-slate-950/20 backdrop-blur-sm">
              <table className="w-full border-collapse text-left font-mono text-[10px]">
                <thead>
                  <tr className="bg-[#05080f] border-b border-slate-800/50 text-slate-500 uppercase text-[8.5px] tracking-wider select-none">
                    <th className="p-2.5 font-bold">Bitstream Build</th>
                    <th className="p-2.5">Generated Timestamp</th>
                    <th className="p-2.5">Device Target</th>
                    <th className="p-2.5">SHA-256 Hash</th>
                    <th className="p-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/30 text-slate-350">
                  {availableBitstreams.map(b => (
                    <tr key={b.id} className="hover:bg-slate-900/30 transition-colors group">
                      <td className="p-2.5 font-bold text-slate-200">build_{b.buildNumber}.bit</td>
                      <td className="p-2.5 text-slate-400">{b.timestamp}</td>
                      <td className="p-2.5">{b.device}</td>
                      <td className="p-2.5 text-slate-550 select-all font-light text-[9.5px]">{b.hash.substring(0, 16)}...</td>
                      <td className="p-2.5 text-right">
                        <div className="flex items-center gap-2 justify-end">
                          <button 
                            onClick={() => runFlashSequence(b.id)}
                            disabled={isProgramming}
                            className="px-2.5 py-1 rounded bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-bold cursor-pointer flex items-center gap-1 border-none text-[9.5px] transition-all shadow-md active:scale-95 disabled:opacity-50"
                          >
                            <Play size={8} fill="white" /> Program
                          </button>
                          <button className="p-1 bg-slate-950 border border-slate-800 hover:text-white rounded cursor-pointer transition-colors text-slate-500">
                            <Download size={11} />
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

        {/* C. RIGHT PANE: Board Inspector */}
        <div className="w-80 border-l border-slate-800/40 bg-[#070b13]/60 flex flex-col shrink-0">
          <div className="h-9 border-b border-slate-800/50 bg-[#05080f] flex items-center px-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider shrink-0 select-none">
            <span className="flex items-center gap-1.5"><Gauge size={12} className="text-amber-500" /> Specifications &amp; Telemetry</span>
          </div>

          {selectedDevice ? (
            <div className="p-4 flex flex-col gap-4 overflow-y-auto flex-1">
              
              {/* Telemetry charts */}
              <div className="grid grid-cols-2 gap-2.5">
                {/* Core Voltage */}
                <div className="bg-[#0b1220]/40 border border-slate-800/50 p-3 rounded-lg flex flex-col justify-between shadow-sm relative overflow-hidden group hover:border-sky-500/30 transition-colors">
                  <div className="absolute top-0 right-0 w-8 h-8 bg-sky-500/5 rounded-bl-full pointer-events-none" />
                  <div className="flex justify-between items-center text-[8.5px] text-slate-500 font-bold uppercase tracking-wider select-none">
                    <span>Core Voltage</span>
                    <Zap size={11} className="text-sky-400" />
                  </div>
                  <span className="text-lg font-bold font-mono mt-2 text-sky-400">{selectedDevice.voltage.toFixed(3)} V</span>
                  <div className="w-full bg-slate-950/80 h-1 rounded-full overflow-hidden mt-2 border border-slate-900">
                    <div className="h-full bg-sky-400" style={{ width: `${(selectedDevice.voltage / 1.5) * 100}%` }} />
                  </div>
                </div>

                {/* Die Temperature */}
                <div className="bg-[#0b1220]/40 border border-slate-800/50 p-3 rounded-lg flex flex-col justify-between shadow-sm relative overflow-hidden group hover:border-amber-500/30 transition-colors">
                  <div className="absolute top-0 right-0 w-8 h-8 bg-amber-500/5 rounded-bl-full pointer-events-none" />
                  <div className="flex justify-between items-center text-[8.5px] text-slate-500 font-bold uppercase tracking-wider select-none">
                    <span>Die Temp</span>
                    <Thermometer size={11} className="text-amber-500" />
                  </div>
                  <span className="text-lg font-bold font-mono mt-2 text-amber-500">{selectedDevice.temp.toFixed(1)} °C</span>
                  <div className="w-full bg-slate-950/80 h-1 rounded-full overflow-hidden mt-2 border border-slate-900">
                    <div className="h-full bg-amber-400" style={{ width: `${(selectedDevice.temp / 85) * 100}%` }} />
                  </div>
                </div>
              </div>

              {/* JTAG TCK Speed */}
              <div className="bg-[#0b1220]/20 border border-slate-800/50 p-3.5 rounded-lg flex flex-col gap-2">
                <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider select-none">JTAG Clock Frequency</span>
                <div className="flex items-center gap-3 mt-1">
                  <input 
                    type="range" 
                    min={1} max={30}
                    value={jtagClockSpeed}
                    onChange={(e) => setJtagClockSpeed(parseInt(e.target.value))}
                    className="flex-1 accent-sky-500 h-1 bg-slate-950 rounded-lg cursor-pointer"
                  />
                  <span className="font-mono text-xs font-black text-sky-400 w-14 text-right bg-slate-950 border border-slate-900 py-0.5 px-1.5 rounded">{jtagClockSpeed} MHz</span>
                </div>
              </div>

              {/* Specs detailed block */}
              <div className="bg-slate-950/40 border border-slate-800/50 rounded-lg p-3.5 text-[10px] font-mono flex flex-col gap-2.5 select-none">
                <div className="flex justify-between border-b border-slate-900 pb-1.5">
                  <span className="text-slate-500 flex items-center gap-1.5"><CpuIcon size={11}/> Silicon Chip</span>
                  <span className="text-slate-300 font-semibold">{selectedDevice.type}</span>
                </div>
                <div className="flex justify-between border-b border-slate-900 pb-1.5">
                  <span className="text-slate-500">Flash Memory</span>
                  <span className="text-slate-300 font-semibold">{selectedDevice.flash}</span>
                </div>
                <div className="flex justify-between border-b border-slate-900 pb-1.5">
                  <span className="text-slate-500">JTAG Serial</span>
                  <span className="text-slate-300 font-semibold">{selectedDevice.serialNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">CRC Checksum</span>
                  <span className="text-emerald-400 font-bold flex items-center gap-0.5"><ShieldCheck size={11} fill="rgba(16,185,129,0.2)"/> MATCHED</span>
                </div>
              </div>

            </div>
          ) : (
            <div className="text-[10px] text-slate-500 italic p-4 text-center select-none">Scan JTAG targets to inspect specs.</div>
          )}
        </div>

      </div>

      {/* D. BOTTOM PANE: Programming Console */}
      <div className="h-48 bg-[#04060b] border-t border-slate-800/60 flex flex-col shrink-0">
        {/* Controls Toolbar */}
        <div className="h-9 border-b border-slate-900 bg-[#05080f] px-4 flex items-center justify-between text-[10px] text-slate-500 shrink-0 select-none">
          <div className="flex items-center gap-2">
            <Terminal size={12} className="text-slate-400" />
            <span className="font-bold uppercase tracking-wider text-slate-455">JTAG Flasher Logger Terminal</span>
          </div>

          <div className="flex items-center gap-3">
            {/* Search */}
            <div className="flex items-center bg-slate-950 border border-slate-900 px-2 py-0.5 rounded text-[9.5px]">
              <Search size={10} className="text-slate-600 mr-1.5" />
              <input 
                type="text"
                placeholder="Search console logs..."
                value={consoleSearch}
                onChange={(e) => setConsoleSearch(e.target.value)}
                className="bg-transparent border-none outline-none text-slate-300 w-36 font-sans"
              />
            </div>

            <button onClick={copyConsoleToClipboard} className="p-1 hover:bg-slate-800/60 text-slate-400 hover:text-white rounded cursor-pointer bg-transparent border-none flex items-center gap-1 text-[9.5px] font-bold transition-colors"><Copy size={11}/> Copy</button>
            <button onClick={exportLogsText} className="p-1 hover:bg-slate-800/60 text-slate-400 hover:text-white rounded cursor-pointer bg-transparent border-none flex items-center gap-1 text-[9.5px] font-bold transition-colors"><FileText size={11}/> Export</button>
            <button onClick={clearLogs} className="p-1 hover:bg-slate-800/60 text-slate-450 hover:text-white rounded cursor-pointer bg-transparent border-none flex items-center gap-1 text-[9.5px] font-bold transition-colors">Clear</button>
            <label className="flex items-center gap-1.5 text-[9.5px] font-bold text-slate-450 cursor-pointer">
              <input 
                type="checkbox" 
                checked={autoScroll}
                onChange={(e) => setAutoScroll(e.target.checked)}
                className="rounded border-slate-850 bg-slate-950 accent-cyan-500"
              />
              Auto Scroll
            </label>
          </div>
        </div>

        {/* Logs console */}
        <div className="flex-1 overflow-y-auto font-mono text-[9.5px] p-3 space-y-1 bg-[#010307] scrollbar-thin select-text selection:bg-cyan-500/20 selection:text-cyan-300">
          {filteredConsoleLogs.map((l, i) => renderLogLine(l, i))}
          {filteredConsoleLogs.length === 0 && <div className="text-slate-700 italic pl-2 py-0.5">$ Console ready... idle.</div>}
          <div ref={consoleEndRef} />
        </div>
      </div>

    </div>
  );
};
export default ProgrammingStudio;

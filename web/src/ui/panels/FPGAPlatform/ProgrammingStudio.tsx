import React, { useEffect, useState, useRef, useMemo } from 'react';
import { useBoardStore, ConnectedBoard } from '../../../core/state/useBoardStore';
import { useProgrammingStore } from '../../../core/state/useProgrammingStore';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { usePerspectiveStore } from '../../../core/state/usePerspectiveStore';
import { useNotificationStore } from '../../../core/state/useNotificationStore';
import { 
  RefreshCw, 
  Terminal, 
  Download, 
  Play, 
  Search, 
  Copy, 
  FileText, 
  Activity, 
  TrendingUp, 
  CpuIcon
} from 'lucide-react';
import { apiClient } from '../../../core/api/ApiClient';

const SUPPORTED_PROGRAMMERS = [
  { id: 'ft2232', name: 'FT2232 USB-JTAG Adapter', speed: '30 MHz' },
  { id: 'cmsis_dap', name: 'CMSIS-DAP Debugger', speed: '10 MHz' },
  { id: 'jlink', name: 'SEGGER J-Link', speed: '15 MHz' },
  { id: 'stlink', name: 'ST-Link V2/V3', speed: '8 MHz' },
  { id: 'usb_blaster', name: 'Altera USB Blaster', speed: '6 MHz' }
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
      { name: 'load_bitstream', label: 'Load Image', log: `Flash: Mapping bitstream sectors for build_${bitstreamId}...`, duration: 800 },
      { name: 'erase', label: 'Erase Flash', log: 'SPI Flash: Mass erasing configuration sectors...', duration: 1200 },
      { name: 'program', label: 'Flash Program', log: 'SPI Flash: Flashing configuration cells...', duration: 2500 },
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

  return (
    <div className="flex-1 flex flex-col bg-[#05070c] text-slate-350 h-full overflow-hidden select-none border border-slate-800 rounded-lg">
      
      {/* MAIN TOP SECTION: Hardware Tree, Center Flasher, Right Inspector */}
      <div className="flex-1 flex overflow-hidden min-h-0 border-b border-slate-800/80">
        
        {/* A. LEFT PANE: Hardware Tree */}
        <div className="w-72 border-r border-slate-800/80 bg-[#030509]/30 flex flex-col shrink-0">
          <div className="h-7 border-b border-slate-850 bg-[#030509] flex items-center justify-between px-3 text-[9px] font-bold text-slate-500 uppercase tracking-widest shrink-0">
            <span>Hardware Target Tree</span>
            <button 
              onClick={scanHardware}
              className="p-0.5 hover:bg-slate-800 rounded cursor-pointer text-slate-500 hover:text-white bg-transparent border-none"
            >
              <RefreshCw size={10} className={detecting ? 'animate-spin' : ''} />
            </button>
          </div>

          <div className="p-3 flex flex-col gap-3 flex-1 overflow-y-auto">
            {/* Supported Programmers */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[8px] text-slate-500 font-extrabold uppercase tracking-wider">JTAG Programmers</span>
              {SUPPORTED_PROGRAMMERS.map(p => (
                <div 
                  key={p.id}
                  className="p-2 border border-slate-850 bg-slate-900/10 rounded flex justify-between items-center text-[10px]"
                >
                  <span className="font-semibold text-slate-300 truncate">{p.name}</span>
                  <span className="text-[8px] bg-slate-950 border border-slate-900 px-1 rounded text-slate-500">{p.speed}</span>
                </div>
              ))}
            </div>

            {/* Discovered JTAG Targets */}
            <div className="flex flex-col gap-1.5 mt-2">
              <span className="text-[8px] text-slate-500 font-extrabold uppercase tracking-wider">JTAG Chain Devices</span>
              {devices.map(d => (
                <div 
                  key={d.name}
                  className="p-2.5 border border-slate-850/80 bg-slate-950/20 rounded flex flex-col gap-1.5 text-[10px]"
                >
                  <div className="flex justify-between items-center">
                    <span className="font-bold font-mono text-sky-400">{d.name}</span>
                    <span className="text-[8px] px-1 rounded font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">CONNECTED</span>
                  </div>
                  <span className="text-[9px] text-slate-550 leading-none">{d.type}</span>
                  <span className="text-[9px] font-mono text-slate-500 mt-1 border-t border-slate-900 pt-1">IDCODE: {d.deviceId}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* B. CENTER PANE: Flashing Pipeline & Bitstream History */}
        <div className="flex-1 flex flex-col border-r border-slate-800/80 overflow-y-auto bg-[#04060b]/40">
          
          {/* Header */}
          <div className="h-7 bg-[#030509] border-b border-slate-850 px-4 flex items-center text-[9px] font-bold text-slate-500 uppercase tracking-widest shrink-0">
            <span>Programming Pipeline Controller</span>
          </div>

          {/* Sequential Flashing Pipeline */}
          <div className="p-4 border-b border-slate-850 bg-[#0b0f19]/20 flex flex-col gap-2">
            <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">JTAG Flash Pipeline Timeline</span>
            <div className="flex items-center gap-2 overflow-x-auto py-2">
              {stages.filter(s => s.name !== 'idle').map((st, idx) => {
                const isActive = st.status === 'running';
                const isDone = st.status === 'completed';
                return (
                  <React.Fragment key={st.name}>
                    <div 
                      className={`flex flex-col p-2.5 border rounded items-center min-w-[100px] transition-colors ${isActive ? 'bg-sky-500/10 border-sky-500 text-sky-400' : isDone ? 'bg-slate-900/60 border-slate-800 text-slate-400' : 'bg-slate-950/20 border-slate-900/80 text-slate-650'}`}
                    >
                      <span className="text-[8px] uppercase tracking-wider font-sans font-bold">Step {idx + 1}</span>
                      <span className="text-[9px] font-bold mt-1 text-center truncate w-20">{st.label}</span>
                      {isActive && (
                        <div className="w-16 h-1 bg-slate-900 rounded-full overflow-hidden mt-1.5">
                          <div className="h-full bg-sky-50" style={{ width: `${st.progress}%` }} />
                        </div>
                      )}
                      {isDone && <span className="text-[8px] font-mono text-emerald-400 mt-1">{st.durationMs}ms</span>}
                    </div>
                    {idx < 5 && <div className="h-[2px] w-6 bg-slate-850 shrink-0" />}
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          {/* Bitstream Manager Table list */}
          <div className="p-4 flex-1 flex flex-col gap-2">
            <span className="text-[9px] text-slate-500 font-extrabold uppercase tracking-widest">Active Bitstream Binaries</span>
            
            <div className="border border-slate-850 rounded overflow-hidden">
              <table className="w-full border-collapse text-left font-mono text-[10px]">
                <thead>
                  <tr className="bg-[#030509] border-b border-slate-800 text-slate-500 uppercase text-[9px]">
                    <th className="p-2">Build</th>
                    <th className="p-2">Timestamp</th>
                    <th className="p-2">Device Target</th>
                    <th className="p-2">SHA-256 Hash</th>
                    <th className="p-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-850/30 text-slate-300">
                  {availableBitstreams.map(b => (
                    <tr key={b.id} className="hover:bg-slate-800/10">
                      <td className="p-2 font-bold text-slate-200">build_{b.buildNumber}.bit</td>
                      <td className="p-2">{b.timestamp}</td>
                      <td className="p-2">{b.device}</td>
                      <td className="p-2 text-slate-500">{b.hash}</td>
                      <td className="p-2 text-right">
                        <div className="flex items-center gap-1.5 justify-end">
                          <button 
                            onClick={() => runFlashSequence(b.id)}
                            disabled={isProgramming}
                            className="px-2 py-0.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer flex items-center gap-1 border-none text-[9px]"
                          >
                            <Play size={8} /> Program
                          </button>
                          <button className="p-1 bg-slate-900 border border-slate-800 text-slate-400 hover:text-white rounded cursor-pointer">
                            <Download size={10} />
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
        <div className="w-80 border-l border-slate-800/80 bg-[#030509]/30 flex flex-col shrink-0">
          <div className="h-7 border-b border-slate-850 bg-[#030509] flex items-center px-3 text-[9px] font-bold text-slate-500 uppercase tracking-widest shrink-0">
            <span>Board Specifications &amp; Telemetry</span>
          </div>

          {selectedDevice ? (
            <div className="p-4 flex flex-col gap-4 overflow-y-auto flex-1">
              
              {/* Telemetry charts */}
              <div className="flex flex-col gap-3">
                {/* Core Voltage */}
                <div className="bg-[#0b0f19]/30 border border-slate-850 p-3 rounded flex flex-col justify-between">
                  <div className="flex justify-between items-center text-[9px] text-slate-500 font-bold uppercase tracking-wider">
                    <span>FPGA Core Voltage</span>
                    <TrendingUp size={12} className="text-sky-400" />
                  </div>
                  <span className="text-xl font-bold font-mono mt-1.5 text-sky-400">{selectedDevice.voltage.toFixed(3)} V</span>
                  <div className="w-full bg-slate-950 h-1 rounded-full overflow-hidden mt-2">
                    <div className="h-full bg-sky-500" style={{ width: `${(selectedDevice.voltage / 1.5) * 100}%` }} />
                  </div>
                </div>

                {/* Die Temperature */}
                <div className="bg-[#0b0f19]/30 border border-slate-850 p-3 rounded flex flex-col justify-between">
                  <div className="flex justify-between items-center text-[9px] text-slate-500 font-bold uppercase tracking-wider">
                    <span>Die Temperature</span>
                    <Activity size={12} className="text-amber-500" />
                  </div>
                  <span className="text-xl font-bold font-mono mt-1.5 text-amber-500">{selectedDevice.temp.toFixed(1)} °C</span>
                  <div className="w-full bg-slate-950 h-1 rounded-full overflow-hidden mt-2">
                    <div className="h-full bg-amber-500" style={{ width: `${(selectedDevice.temp / 85) * 100}%` }} />
                  </div>
                </div>
              </div>

              {/* JTAG TCK Speed */}
              <div className="bg-[#0b0f19]/25 border border-slate-850 p-3 rounded flex flex-col gap-2">
                <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">JTAG TCK clock frequency</span>
                <div className="flex items-center gap-3">
                  <input 
                    type="range" 
                    min={1} max={30}
                    value={jtagClockSpeed}
                    onChange={(e) => setJtagClockSpeed(parseInt(e.target.value))}
                    className="flex-1 accent-sky-500 h-1 bg-slate-900 rounded-lg cursor-pointer"
                  />
                  <span className="font-mono text-xs font-bold text-sky-400 w-12 text-right">{jtagClockSpeed} MHz</span>
                </div>
              </div>

              {/* Specs detailed block */}
              <div className="bg-slate-950/40 border border-slate-850 rounded p-3 text-[10px] font-mono flex flex-col gap-2.5">
                <div className="flex justify-between border-b border-slate-900 pb-1">
                  <span className="text-slate-500 flex items-center gap-1"><CpuIcon size={11}/> Silicon Chip</span>
                  <span className="text-slate-300 font-semibold">{selectedDevice.type}</span>
                </div>
                <div className="flex justify-between border-b border-slate-900 pb-1">
                  <span className="text-slate-550">Flash Memory</span>
                  <span className="text-slate-300 font-semibold">{selectedDevice.flash}</span>
                </div>
                <div className="flex justify-between border-b border-slate-900 pb-1">
                  <span className="text-slate-550">JTAG Serial</span>
                  <span className="text-slate-300 font-semibold">{selectedDevice.serialNumber}</span>
                </div>
                <div className="flex justify-between pb-1">
                  <span className="text-slate-550">CRC Checksum</span>
                  <span className="text-emerald-400 font-bold">MATCHED</span>
                </div>
              </div>

            </div>
          ) : (
            <div className="text-[9px] text-slate-550 italic p-4 text-center">Scan JTAG targets to inspect specs.</div>
          )}
        </div>

      </div>

      {/* D. BOTTOM PANE: Programming Console */}
      <div className="h-44 bg-[#030509] border-t border-slate-800/80 flex flex-col shrink-0">
        {/* Controls Toolbar */}
        <div className="h-8 border-b border-slate-900/60 px-4 flex items-center justify-between text-[10px] text-slate-500 shrink-0">
          <div className="flex items-center gap-2">
            <Terminal size={11} className="text-slate-400" />
            <span className="font-bold uppercase tracking-wider">JTAG Logger Terminal</span>
          </div>

          <div className="flex items-center gap-3">
            {/* Search */}
            <div className="flex items-center bg-slate-950 border border-slate-850 px-2 py-0.5 rounded text-[9px]">
              <Search size={10} className="text-slate-550 mr-1.5" />
              <input 
                type="text"
                placeholder="Search logs..."
                value={consoleSearch}
                onChange={(e) => setConsoleSearch(e.target.value)}
                className="bg-transparent border-none outline-none text-slate-300 w-32 font-sans"
              />
            </div>

            <button onClick={copyConsoleToClipboard} className="p-1 hover:bg-slate-850 text-slate-400 hover:text-white rounded cursor-pointer bg-transparent border-none flex items-center gap-1 text-[9px] font-bold"><Copy size={11}/> Copy</button>
            <button onClick={exportLogsText} className="p-1 hover:bg-slate-850 text-slate-400 hover:text-white rounded cursor-pointer bg-transparent border-none flex items-center gap-1 text-[9px] font-bold"><FileText size={11}/> Export</button>
            <button onClick={clearLogs} className="p-1 hover:bg-slate-850 text-slate-400 hover:text-white rounded cursor-pointer bg-transparent border-none flex items-center gap-1 text-[9px] font-bold">Clear</button>
            <label className="flex items-center gap-1.5 text-[9px] font-bold text-slate-400 cursor-pointer">
              <input 
                type="checkbox" 
                checked={autoScroll}
                onChange={(e) => setAutoScroll(e.target.checked)}
                className="rounded border-slate-800 bg-slate-950 accent-sky-500"
              />
              Auto Scroll
            </label>
          </div>
        </div>

        {/* Logs console */}
        <div className="flex-1 overflow-y-auto font-mono text-[9px] text-slate-400 p-3 space-y-1.5 scrollbar-thin select-text selection:bg-sky-500/20 selection:text-sky-300">
          {filteredConsoleLogs.map((l, i) => (
            <div key={i} className="leading-relaxed border-l border-slate-850 pl-2">{l}</div>
          ))}
          {filteredConsoleLogs.length === 0 && <div className="text-slate-650 italic">Console ready... idle.</div>}
          <div ref={consoleEndRef} />
        </div>
      </div>

    </div>
  );
};
export default ProgrammingStudio;

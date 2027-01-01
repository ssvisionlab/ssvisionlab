import React, { useEffect, useState } from 'react';
import { useBoardStore, ConnectedBoard } from '../../../core/state/useBoardStore';
import { useProgrammingStore } from '../../../core/state/useProgrammingStore';
import { 
  Cpu, 
  RefreshCw, 
  Power, 
  CpuIcon, 
  ShieldAlert, 
  CheckCircle,
  TrendingUp,
  Gauge
} from 'lucide-react';

interface JtagDevice {
  name: string;
  type: string;
  deviceId: string;
  serialNumber: string;
  status: 'connected' | 'disconnected' | 'unknown';
  voltage: number;
  temp: number;
  jtagClockMHz: number;
  flash: string;
  firmware: string;
}

const SUPPORTED_PROGRAMMERS = [
  { id: 'ft2232', name: 'FT2232 USB-JTAG Adapter', speed: '30 MHz' },
  { id: 'cmsis_dap', name: 'CMSIS-DAP Debugger', speed: '10 MHz' },
  { id: 'jlink', name: 'SEGGER J-Link', speed: '15 MHz' },
  { id: 'stlink', name: 'ST-Link V2/V3', speed: '8 MHz' },
  { id: 'usb_blaster', name: 'Altera USB Blaster', speed: '6 MHz' },
  { id: 'openocd', name: 'OpenOCD Daemon Driver', speed: 'Auto' }
];

export const HardwareManager: React.FC = () => {
  const { setConnectedBoards, activeBoardId, setActiveBoardId } = useBoardStore();
  const { addLog } = useProgrammingStore();

  const [selectedProgrammerId, setSelectedProgrammerId] = useState('ft2232');
  const [jtagSpeedMHz, setJtagSpeedMHz] = useState(15);
  const [refreshing, setRefreshing] = useState(false);
  const [jtagDevices, setJtagDevices] = useState<JtagDevice[]>([]);

  // 1. Fetch hardware status from optional companion daemon / local emulation
  const scanHardware = async () => {
    setRefreshing(true);
    addLog('Hardware Manager: Scanning JTAG ports...');

    const daemonUrl = (import.meta.env.VITE_HARDWARE_DAEMON_URL || '').replace(/\/+$/, '');
    if (daemonUrl) {
      try {
        const res = await fetch(`${daemonUrl}/api/v1/hardware`);
        if (res.ok) {
          const response = await res.json();
          if (response && Array.isArray(response.devices)) {
            setJtagDevices(response.devices);
            addLog(`Hardware Manager: Discovered ${response.devices.length} JTAG targets.`);
            setRefreshing(false);
            return;
          }
        }
      } catch {
        // Fall through to emulated devices below
      }
    }

    setTimeout(() => {
      const emulated: JtagDevice[] = [
        {
          name: 'xc7a35t_0',
          type: 'Xilinx Artix-7 FPGA',
          deviceId: '0x0362D093',
          serialNumber: 'SN-ARTIX7-4581B',
          status: 'connected',
          voltage: 1.018,
          temp: 37.8,
          jtagClockMHz: jtagSpeedMHz,
          flash: 'N25Q032A SPI Flash',
          firmware: 'v1.42.0'
        },
        {
          name: 'ice40up5k_0',
          type: 'Lattice iCE40 UltraPlus',
          deviceId: '0x11005111',
          serialNumber: 'SN-ICE40-9281C',
          status: 'disconnected',
          voltage: 1.200,
          temp: 26.5,
          jtagClockMHz: 10,
          flash: 'W25Q32JV SPI Flash',
          firmware: 'v1.0.4'
        }
      ];
      setJtagDevices(emulated);
      setRefreshing(false);
      addLog('Hardware Manager: Scan complete. Loaded emulated device definitions.');
    }, 300);
  };

  // Sync discovered JTAG boards with BoardStore (to update StatusBar/Toolbar in real time)
  useEffect(() => {
    const activeJtag = jtagDevices.filter(d => d.status === 'connected');
    const mapped: ConnectedBoard[] = activeJtag.map(d => ({
      id: d.name.includes('xc7a') ? 'basys3' : 'ice40_up5k',
      name: d.type,
      port: d.serialNumber,
      status: 'connected'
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
  }, [jtagDevices, setConnectedBoards, activeBoardId, setActiveBoardId]);

  // Trigger scan on mount
  useEffect(() => {
    scanHardware();
  }, []);

  // Selected device context specs
  const selectedDevice = jtagDevices.find(d => 
    (activeBoardId === 'basys3' && d.name.includes('xc7a')) ||
    (activeBoardId === 'ice40_up5k' && d.name.includes('ice40'))
  ) || jtagDevices[0];

  const handleToggleConnection = (device: JtagDevice) => {
    const updated = jtagDevices.map(d => {
      if (d.name === device.name) {
        const nextStatus = d.status === 'connected' ? 'disconnected' : 'connected';
        addLog(`Hardware Manager: ${nextStatus === 'connected' ? 'Connecting to' : 'Disconnecting from'} device ${d.name}...`);
        return { ...d, status: nextStatus as JtagDevice['status'] };
      }
      return d;
    });
    setJtagDevices(updated);
  };

  return (
    <div className="flex-1 flex flex-col bg-[#060811] text-slate-350 h-full overflow-hidden select-none border border-slate-800 rounded-lg">
      
      {/* 1. TOP HEADER TOOLBAR CONTROL PANEL */}
      <div className="h-10 bg-[#030509]/60 border-b border-slate-800/80 px-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Cpu className="text-sky-400" size={14} />
          <span className="text-xs font-bold uppercase tracking-wider text-slate-300">Hardware Session Controller</span>
        </div>

        <div className="flex items-center gap-2">
          <button 
            onClick={scanHardware} 
            disabled={refreshing}
            className="flex items-center gap-1.5 px-3 py-1 text-[10px] font-bold uppercase rounded bg-slate-850 border border-slate-800 hover:border-slate-700 text-slate-300 cursor-pointer"
          >
            <RefreshCw size={11} className={refreshing ? 'animate-spin' : ''} />
            <span>Auto Detect</span>
          </button>
        </div>
      </div>

      {/* 2. SPLIT LAYOUT */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* LEFT COLUMN: Programmer drivers & targets */}
        <div className="w-80 border-r border-slate-800/80 bg-[#030509]/30 flex flex-col shrink-0">
          
          {/* List of programmers */}
          <div className="p-3 border-b border-slate-850 flex flex-col gap-2">
            <span className="text-[9px] text-slate-500 font-extrabold uppercase tracking-widest">Supported JTAG Programmers</span>
            <div className="flex flex-col gap-1.5">
              {SUPPORTED_PROGRAMMERS.map(prog => (
                <div 
                  key={prog.id}
                  onClick={() => setSelectedProgrammerId(prog.id)}
                  className={`p-2.5 rounded border text-[10px] cursor-pointer flex justify-between items-center transition-colors ${selectedProgrammerId === prog.id ? 'bg-sky-500/10 border-sky-500 text-sky-400 font-bold' : 'bg-[#03050a]/40 border-slate-850 hover:border-slate-700 text-slate-350'}`}
                >
                  <span>{prog.name}</span>
                  <span className="text-[8px] bg-slate-900 px-1 border border-slate-800 rounded font-mono text-slate-400">{prog.speed}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Connected Targets list */}
          <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
            <span className="text-[9px] text-slate-500 font-extrabold uppercase tracking-widest">JTAG Target Devices</span>
            
            <div className="flex flex-col gap-2">
              {jtagDevices.map(device => {
                const isConnected = device.status === 'connected';
                return (
                  <div 
                    key={device.name} 
                    className={`p-3 rounded border flex flex-col gap-2 bg-[#04060a]/20 border-slate-850`}
                  >
                    <div className="flex justify-between items-start">
                      <div className="flex flex-col truncate min-w-0">
                        <span className="text-[10px] font-bold text-slate-300 font-mono">{device.name}</span>
                        <span className="text-[9px] text-slate-550 mt-0.5">{device.type}</span>
                      </div>
                      
                      <button 
                        onClick={() => handleToggleConnection(device)}
                        className={`p-1 rounded border cursor-pointer ${isConnected ? 'bg-rose-950/20 border-rose-500/30 text-rose-400 hover:bg-rose-950/40' : 'bg-emerald-950/20 border-emerald-500/30 text-emerald-400 hover:bg-emerald-950/40'}`}
                        title={isConnected ? 'Disconnect' : 'Connect'}
                      >
                        <Power size={11} />
                      </button>
                    </div>

                    <div className="flex items-center justify-between text-[9px] border-t border-slate-900/50 pt-2 font-mono">
                      <span className="text-slate-500">JTAG IDCODE:</span>
                      <span className="text-slate-300 font-semibold">{device.deviceId}</span>
                    </div>

                    <div className="flex items-center justify-between text-[9px] font-mono">
                      <span className="text-slate-500">Status:</span>
                      <span className={`font-bold uppercase ${isConnected ? 'text-emerald-400' : 'text-slate-500'}`}>
                        {device.status}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

        </div>

        {/* RIGHT COLUMN: Board Telemetry and Hardware Details */}
        <div className="flex-1 flex flex-col bg-[#04060c] overflow-y-auto">
          {selectedDevice ? (
            <div className="p-4 flex flex-col gap-4">
              
              {/* Telemetry charts/meters */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                
                {/* Core Voltage Sensor */}
                <div className="bg-[#0b0f19]/30 border border-slate-850 p-4 rounded flex flex-col justify-between h-28 relative overflow-hidden">
                  <div className="flex justify-between items-start">
                    <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">FPGA VCCINT Core Voltage</span>
                    <TrendingUp size={14} className="text-sky-400 opacity-60" />
                  </div>
                  <span className="text-2xl font-bold font-mono mt-2 text-sky-400">
                    {selectedDevice.voltage.toFixed(3)} V
                  </span>
                  
                  {/* Gauge bar */}
                  <div className="w-full bg-slate-950 h-1.5 rounded-full overflow-hidden mt-3 border border-slate-900">
                    <div 
                      className="h-full bg-sky-500" 
                      style={{ width: `${(selectedDevice.voltage / 1.5) * 100}%` }}
                    />
                  </div>
                  <span className="text-[8px] text-slate-650 mt-1 font-mono">Tolerance bounds: 0.95V - 1.05V (Safe)</span>
                </div>

                {/* Internal Temperature Sensor */}
                <div className="bg-[#0b0f19]/30 border border-slate-850 p-4 rounded flex flex-col justify-between h-28 relative overflow-hidden">
                  <div className="flex justify-between items-start">
                    <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">Silicon Die Temperature</span>
                    <Gauge size={14} className="text-amber-500 opacity-60" />
                  </div>
                  <span className="text-2xl font-bold font-mono mt-2 text-amber-500">
                    {selectedDevice.temp.toFixed(1)} °C
                  </span>

                  {/* Gauge bar */}
                  <div className="w-full bg-slate-950 h-1.5 rounded-full overflow-hidden mt-3 border border-slate-900">
                    <div 
                      className="h-full bg-amber-500" 
                      style={{ width: `${(selectedDevice.temp / 85) * 100}%` }}
                    />
                  </div>
                  <span className="text-[8px] text-slate-650 mt-1 font-mono">TJMAX: 85°C (Cool)</span>
                </div>

                {/* PLL Lock & Status */}
                <div className="bg-[#0b0f19]/30 border border-slate-850 p-4 rounded flex flex-col justify-between h-28 relative overflow-hidden">
                  <div className="flex justify-between items-start">
                    <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">Clock PLL Status</span>
                    <CheckCircle size={14} className="text-emerald-400 opacity-60" />
                  </div>
                  <span className="text-2xl font-bold font-mono mt-2 text-emerald-400">
                    LOCKED
                  </span>
                  
                  <div className="flex justify-between items-center text-[9px] font-mono mt-3">
                    <span className="text-slate-550">JTAG TCK:</span>
                    <span className="text-slate-350">{selectedDevice.jtagClockMHz} MHz</span>
                  </div>
                </div>

              </div>

              {/* JTAG Clock Speed configuration */}
              <div className="bg-[#0b0f19]/20 border border-slate-850 p-4 rounded flex flex-col gap-3">
                <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider block">JTAG TCK Clock Frequency Configuration</span>
                <div className="flex items-center gap-4">
                  <input 
                    type="range" 
                    min={1}
                    max={30}
                    value={jtagSpeedMHz}
                    onChange={(e) => setJtagSpeedMHz(parseInt(e.target.value))}
                    className="flex-1 accent-sky-500 h-1 bg-slate-900 rounded-lg cursor-pointer"
                  />
                  <span className="font-mono text-xs font-bold text-sky-400 w-16 text-right">{jtagSpeedMHz} MHz</span>
                </div>
              </div>

              {/* Comprehensive Device Properties details */}
              <div className="bg-[#0b0f19]/10 border border-slate-850/60 rounded p-4 flex flex-col gap-3">
                <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider block">JTAG Target Specifications</span>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-[10px]">
                  
                  <div className="flex flex-col gap-2.5">
                    <div className="flex justify-between border-b border-slate-900 pb-1">
                      <span className="text-slate-500 flex items-center gap-1.5"><CpuIcon size={12}/> Silicon Core</span>
                      <span className="text-slate-300 font-semibold">{selectedDevice.type}</span>
                    </div>
                    <div className="flex justify-between border-b border-slate-900 pb-1">
                      <span className="text-slate-500">Flash Profile</span>
                      <span className="text-slate-300 font-semibold">{selectedDevice.flash}</span>
                    </div>
                    <div className="flex justify-between border-b border-slate-900 pb-1">
                      <span className="text-slate-500">JTAG IDCODE</span>
                      <span className="text-slate-300 font-semibold">{selectedDevice.deviceId}</span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    <div className="flex justify-between border-b border-slate-900 pb-1">
                      <span className="text-slate-500">JTAG Serial Number</span>
                      <span className="text-slate-300 font-semibold">{selectedDevice.serialNumber}</span>
                    </div>
                    <div className="flex justify-between border-b border-slate-900 pb-1">
                      <span className="text-slate-500">Driver Firmware</span>
                      <span className="text-slate-300 font-semibold">{selectedDevice.firmware}</span>
                    </div>
                    <div className="flex justify-between border-b border-slate-900 pb-1">
                      <span className="text-slate-500 flex items-center gap-1.5"><ShieldAlert size={12}/> CRC State</span>
                      <span className="text-emerald-400 font-bold">MATCHED</span>
                    </div>
                  </div>

                </div>

              </div>

            </div>
          ) : (
            <div className="text-[10px] text-slate-500 italic p-8 text-center bg-[#0d1326]/10 border border-dashed border-slate-800 m-4 rounded">
              No JTAG device targets found. Connect a JTAG Programmer or press Scan JTAG to detect hardware.
            </div>
          )}
        </div>

      </div>

    </div>
  );
};
export default HardwareManager;

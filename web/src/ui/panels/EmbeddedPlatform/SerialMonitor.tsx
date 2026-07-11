import React, { useState, useEffect, useRef } from 'react';
import { 
  Play, 
  Square, 
  Trash2, 
  Download, 
  Clock, 
  Binary, 
  Send,
  Wifi,
  WifiOff
} from 'lucide-react';
import { EmbeddedConsoleLogEntry } from './types';

interface SerialMonitorProps {
  port: string;
  baudRate: number;
  isProgrammed: boolean;
  onAddLog: (log: EmbeddedConsoleLogEntry) => void;
  serialLogs: EmbeddedConsoleLogEntry[];
  onClearSerialLogs: () => void;
  onBaudChange?: (baud: number) => void;
  onPortChange?: (port: string) => void;
  supportedBaudRates?: number[];
}

export const SerialMonitor: React.FC<SerialMonitorProps> = ({
  port,
  baudRate,
  isProgrammed,
  onAddLog,
  serialLogs,
  onClearSerialLogs,
  onBaudChange,
  onPortChange,
  supportedBaudRates
}) => {
  const [isConnected, setIsConnected] = useState(false);
  const [hexMode, setHexMode] = useState(false);
  const [showTimestamps, setShowTimestamps] = useState(true);
  const autoScroll = true;
  const [serialInput, setSerialInput] = useState('');
  
  const consoleEndRef = useRef<HTMLDivElement>(null);

  // Simulated live serial feed when connected and programmed
  useEffect(() => {
    if (!isConnected) return;

    const interval = setInterval(() => {
      const time = () => new Date().toLocaleTimeString() + '.' + String(Date.now() % 1000).padStart(3, '0');
      
      if (isProgrammed) {
        const toggle = Math.random() > 0.5;
        const text = `[MCU] PIN_LED0 status: ${toggle ? "HIGH" : "LOW"}\r\n`;
        onAddLog({
          timestamp: time(),
          text,
          type: 'serial_in'
        });
      } else {
        onAddLog({
          timestamp: time(),
          text: `[DEBUG] Device serial quiet. Ready for command input...\r\n`,
          type: 'serial_in'
        });
      }
    }, 1500);

    return () => clearInterval(interval);
  }, [isConnected, isProgrammed, onAddLog]);

  // Scroll to bottom
  useEffect(() => {
    if (autoScroll && consoleEndRef.current) {
      consoleEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [serialLogs, autoScroll]);

  const handleSend = () => {
    if (!serialInput.trim()) return;
    const time = () => new Date().toLocaleTimeString() + '.' + String(Date.now() % 1000).padStart(3, '0');
    
    // Log output
    onAddLog({
      timestamp: time(),
      text: `${serialInput}\r\n`,
      type: 'serial_out'
    });

    // Device response simulation
    setTimeout(() => {
      onAddLog({
        timestamp: time(),
        text: `[MCU Echo] CMD Received: "${serialInput}" -> OK\r\n`,
        type: 'serial_in'
      });
    }, 300);

    setSerialInput('');
  };

  const handleDownloadLog = () => {
    const rawText = serialLogs.map(l => {
      const ts = showTimestamps ? `[${l.timestamp}] ` : '';
      const prefix = l.type === 'serial_out' ? 'TX -> ' : 'RX <- ';
      return `${ts}${prefix}${l.text}`;
    }).join('');

    const blob = new Blob([rawText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `serial_${port}_${baudRate}_log.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Helper to convert string to Hex bytes
  const toHex = (str: string) => {
    return Array.from(str)
      .map(char => char.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'))
      .join(' ');
  };

  return (
    <div className="flex flex-col h-full bg-[#020408] border border-slate-800 rounded-lg overflow-hidden flex-1" id="serial-monitor-widget">
      {/* Menu / Toolbar */}
      <div className="h-9 bg-[#04060b] border-b border-slate-800 flex items-center justify-between px-3 shrink-0 select-none">
        <div className="flex items-center gap-2.5 overflow-x-auto scrollbar-none max-w-[70%]">
          <div className="flex items-center gap-1 shrink-0">
            {isConnected ? (
              <Wifi size={13} className="text-emerald-400 animate-pulse" />
            ) : (
              <WifiOff size={13} className="text-slate-500" />
            )}
            <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">Serial Terminal ({port})</span>
          </div>

          <div className="h-3 w-[1px] bg-slate-800 shrink-0"></div>

          <button
            onClick={() => setIsConnected(!isConnected)}
            id="btn-serial-connect"
            className={`px-2.5 py-0.5 rounded text-[10px] font-extrabold uppercase border-none cursor-pointer flex items-center gap-1 transition-all shrink-0 ${isConnected ? 'bg-rose-600 hover:bg-rose-500 text-white' : 'bg-emerald-600 hover:bg-emerald-500 text-white'}`}
          >
            {isConnected ? (
              <>
                <Square size={10} /> Disconnect
              </>
            ) : (
              <>
                <Play size={10} /> Connect
              </>
            )}
          </button>

          <div className="h-3 w-[1px] bg-slate-800 shrink-0"></div>

          {/* Port Selector */}
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-[9px] text-slate-500 font-bold uppercase">Port:</span>
            <select
              value={port}
              onChange={(e) => onPortChange && onPortChange(e.target.value)}
              className="px-1 py-0.5 bg-slate-900 border border-slate-800 rounded text-[10px] text-slate-300 font-mono outline-none focus:border-amber-500 cursor-pointer"
              id="serial-port-selector"
            >
              {['/dev/ttyUSB0', '/dev/ttyUSB1', '/dev/ttyACM0', 'COM1', 'COM2', 'COM3', 'COM4'].map(p => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>

          {/* Baud Selector */}
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-[9px] text-slate-500 font-bold uppercase">Baud:</span>
            <select
              value={baudRate}
              onChange={(e) => onBaudChange && onBaudChange(Number(e.target.value))}
              className="px-1 py-0.5 bg-slate-900 border border-slate-800 rounded text-[10px] text-slate-300 font-mono outline-none focus:border-amber-500 cursor-pointer"
              id="serial-baud-selector"
            >
              {(supportedBaudRates || [9600, 19200, 38400, 57600, 115200]).map(b => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Display modes */}
        <div className="flex items-center gap-2 text-slate-500">
          <button
            onClick={() => setHexMode(!hexMode)}
            id="btn-serial-hexmode"
            className={`p-1 hover:bg-slate-800 rounded border-none bg-transparent cursor-pointer flex items-center gap-1 text-[10px] font-bold ${hexMode ? 'text-amber-400 bg-slate-800/80' : 'text-slate-400'}`}
            title="Toggle hex byte view"
          >
            <Binary size={11} /> {hexMode ? 'HEX' : 'ASCII'}
          </button>

          <button
            onClick={() => setShowTimestamps(!showTimestamps)}
            id="btn-serial-timestamps"
            className={`p-1 hover:bg-slate-800 rounded border-none bg-transparent cursor-pointer flex items-center gap-1 text-[10px] font-bold ${showTimestamps ? 'text-amber-400 bg-slate-800/80' : 'text-slate-400'}`}
            title="Toggle timestamps"
          >
            <Clock size={11} /> Timestamps
          </button>

          <div className="h-3.5 w-[1px] bg-slate-800"></div>

          <button
            onClick={handleDownloadLog}
            disabled={serialLogs.length === 0}
            id="btn-serial-download"
            className="p-1 hover:bg-slate-800 hover:text-white rounded disabled:opacity-20 border-none bg-transparent cursor-pointer"
            title="Save terminal log"
          >
            <Download size={12} />
          </button>

          <button
            onClick={onClearSerialLogs}
            disabled={serialLogs.length === 0}
            id="btn-serial-clear"
            className="p-1 hover:bg-slate-800 hover:text-rose-400 rounded disabled:opacity-20 border-none bg-transparent cursor-pointer"
            title="Clear terminal screen"
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      {/* Output Console Screen */}
      <div className="flex-1 overflow-y-auto p-3 font-mono text-[11px] bg-[#010204] text-slate-300 leading-relaxed scrollbar-thin flex flex-col gap-0.5 select-text">
        {serialLogs.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-600 italic select-none gap-1">
            <span>Terminal ready. Click "Connect" to receive serial telemetry.</span>
            {!isProgrammed && <span className="text-[10px] text-amber-500/60 font-semibold">Note: Compile and Flash a binary first for program stream outputs!</span>}
          </div>
        ) : (
          serialLogs.map((log, idx) => {
            const isTX = log.type === 'serial_out';
            const displayBytes = hexMode ? toHex(log.text) + ' ' : log.text;

            return (
              <div key={idx} className={`flex items-start gap-1 pb-0.5 border-b border-slate-900/40 font-mono ${isTX ? 'text-cyan-400' : 'text-emerald-400'}`}>
                {showTimestamps && (
                  <span className="text-[9px] text-slate-600 font-bold font-mono select-none mr-1">
                    [{log.timestamp}]
                  </span>
                )}
                <span className="text-slate-500 font-extrabold select-none mr-1.5 font-mono">
                  {isTX ? 'TX ->' : 'RX <-'}
                </span>
                <span className="whitespace-pre-wrap flex-1 select-text font-mono tracking-wide">
                  {displayBytes}
                </span>
              </div>
            );
          })
        )}
        <div ref={consoleEndRef} />
      </div>

      {/* Input bar */}
      <div className="h-10 bg-[#04060b] border-t border-slate-800 flex items-center px-2.5 gap-2 shrink-0">
        <input
          type="text"
          value={serialInput}
          onChange={(e) => setSerialInput(e.target.value)}
          placeholder={isConnected ? "Send message down UART serial line..." : "Connect to serial port to send data..."}
          disabled={!isConnected}
          id="serial-terminal-input"
          className="flex-1 px-3 py-1 bg-slate-900 border border-slate-800 rounded text-xs text-slate-100 placeholder-slate-600 outline-none focus:border-amber-500 disabled:opacity-40 font-mono"
          onKeyDown={(e) => { if (e.key === 'Enter') handleSend(); }}
        />
        <button
          onClick={handleSend}
          disabled={!isConnected || !serialInput.trim()}
          id="btn-serial-send"
          className="px-3 h-7 bg-amber-600 hover:bg-amber-500 disabled:bg-slate-800 disabled:text-slate-600 rounded text-xs font-bold text-white flex items-center gap-1 border-none cursor-pointer"
        >
          <Send size={11} /> Send
        </button>
      </div>
    </div>
  );
};

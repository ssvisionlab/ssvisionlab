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
  const [serialInput, setSerialInput] = useState('');

  const consoleEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isConnected) return;
    const interval = setInterval(() => {
      const time = () => new Date().toLocaleTimeString() + '.' + String(Date.now() % 1000).padStart(3, '0');
      if (isProgrammed) {
        const toggle = Math.random() > 0.5;
        onAddLog({
          timestamp: time(),
          text: `[MCU] PIN_LED0: ${toggle ? 'HIGH' : 'LOW'}\r\n`,
          type: 'serial_in'
        });
      } else {
        onAddLog({
          timestamp: time(),
          text: '[MCU] Ready...\r\n',
          type: 'serial_in'
        });
      }
    }, 1500);
    return () => clearInterval(interval);
  }, [isConnected, isProgrammed, onAddLog]);

  useEffect(() => {
    consoleEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [serialLogs]);

  const handleSend = () => {
    if (!serialInput.trim()) return;
    const msg = serialInput;
    const time = () => new Date().toLocaleTimeString() + '.' + String(Date.now() % 1000).padStart(3, '0');
    onAddLog({ timestamp: time(), text: `${msg}\r\n`, type: 'serial_out' });
    setTimeout(() => {
      onAddLog({ timestamp: time(), text: `[ECHO] ${msg}\r\n`, type: 'serial_in' });
    }, 300);
    setSerialInput('');
  };

  const handleDownloadLog = () => {
    const rawText = serialLogs.map(l => {
      const ts = showTimestamps ? `[${l.timestamp}] ` : '';
      const prefix = l.type === 'serial_out' ? 'TX ' : 'RX ';
      return `${ts}${prefix}${l.text}`;
    }).join('');
    const blob = new Blob([rawText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `serial_${port}_${baudRate}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const toHex = (str: string) =>
    Array.from(str).map(char => char.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')).join(' ');

  return (
    <div className="flex flex-col h-full bg-[#020408] border border-slate-800 rounded-lg overflow-hidden flex-1 min-h-0" id="serial-monitor-widget">
      {/* Clean Scrollable Icon-Driven Toolbar */}
      <div className="h-10 sm:h-9 bg-[#04060b] border-b border-slate-800 flex items-center gap-2 px-2.5 shrink-0 select-none overflow-x-auto scrollbar-none whitespace-nowrap">
        {isConnected ? (
          <Wifi size={14} className="text-emerald-400 shrink-0" />
        ) : (
          <WifiOff size={14} className="text-slate-500 shrink-0" />
        )}

        <button
          onClick={() => setIsConnected(!isConnected)}
          id="btn-serial-connect"
          aria-label={isConnected ? 'Disconnect serial' : 'Connect serial'}
          className={`h-7 px-2.5 rounded text-[11px] font-bold border-none cursor-pointer flex items-center gap-1.5 transition-colors shrink-0 ${
            isConnected ? 'bg-rose-600 hover:bg-rose-500 text-white' : 'bg-emerald-600 hover:bg-emerald-500 text-white'
          }`}
        >
          {isConnected ? <><Square size={11} /> Stop</> : <><Play size={11} /> Connect</>}
        </button>

        <select
          value={port}
          onChange={(e) => onPortChange?.(e.target.value)}
          className="h-7 px-1.5 bg-slate-900 border border-slate-800 rounded text-[11px] text-slate-200 font-mono outline-none focus:border-amber-500 cursor-pointer shrink-0"
          id="serial-port-selector"
          aria-label="Serial port"
        >
          {['/dev/ttyUSB0', '/dev/ttyUSB1', '/dev/ttyACM0', 'COM1', 'COM2', 'COM3', 'COM4'].map(p => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>

        <select
          value={baudRate}
          onChange={(e) => onBaudChange?.(Number(e.target.value))}
          className="h-7 px-1.5 bg-slate-900 border border-slate-800 rounded text-[11px] text-slate-200 font-mono outline-none focus:border-amber-500 cursor-pointer shrink-0 tabular-nums"
          id="serial-baud-selector"
          aria-label="Baud rate"
        >
          {(supportedBaudRates || [9600, 19200, 38400, 57600, 115200]).map(b => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>

        <div className="ml-auto flex items-center gap-1 shrink-0">
          <button
            onClick={() => setHexMode(!hexMode)}
            id="btn-serial-hexmode"
            title={hexMode ? 'HEX view' : 'ASCII view'}
            aria-label="Toggle hex mode"
            className={`h-7 px-2 hover:bg-slate-800 rounded border-none cursor-pointer flex items-center gap-1 text-[10px] font-bold ${
              hexMode ? 'text-amber-400 bg-slate-800/80' : 'text-slate-400 bg-transparent'
            }`}
          >
            <Binary size={13} />
            <span>{hexMode ? 'HEX' : 'TXT'}</span>
          </button>

          <button
            onClick={() => setShowTimestamps(!showTimestamps)}
            id="btn-serial-timestamps"
            title="Timestamps"
            aria-label="Toggle timestamps"
            className={`w-7 h-7 flex items-center justify-center hover:bg-slate-800 rounded border-none cursor-pointer ${
              showTimestamps ? 'text-amber-400 bg-slate-800/80' : 'text-slate-400 bg-transparent'
            }`}
          >
            <Clock size={13} />
          </button>

          <button
            onClick={handleDownloadLog}
            disabled={serialLogs.length === 0}
            id="btn-serial-download"
            title="Download log"
            aria-label="Download log"
            className="w-7 h-7 flex items-center justify-center hover:bg-slate-800 text-slate-400 hover:text-white rounded disabled:opacity-25 border-none bg-transparent cursor-pointer"
          >
            <Download size={13} />
          </button>

          <button
            onClick={onClearSerialLogs}
            disabled={serialLogs.length === 0}
            id="btn-serial-clear"
            title="Clear"
            aria-label="Clear serial log"
            className="w-7 h-7 flex items-center justify-center hover:bg-slate-800 text-slate-400 hover:text-rose-400 rounded disabled:opacity-25 border-none bg-transparent cursor-pointer"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {/* Output Screen */}
      <div className="flex-1 overflow-y-auto p-3 font-mono text-[11px] bg-[#010204] text-slate-300 leading-relaxed scrollbar-thin flex flex-col gap-0.5 select-text min-h-0 tabular-nums">
        {serialLogs.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-600 select-none gap-1">
            <WifiOff size={28} strokeWidth={1.25} className="text-slate-700" />
            <span className="text-xs text-slate-500">Tap Connect</span>
          </div>
        ) : (
          serialLogs.map((log, idx) => {
            const isTX = log.type === 'serial_out';
            const displayBytes = hexMode ? `${toHex(log.text)} ` : log.text;
            return (
              <div key={idx} className={`flex items-start gap-1.5 pb-0.5 border-b border-slate-900/40 ${isTX ? 'text-cyan-400' : 'text-emerald-400'}`}>
                {showTimestamps && (
                  <span className="text-[9px] text-slate-600 shrink-0 select-none">{log.timestamp}</span>
                )}
                <span className="text-slate-500 font-bold shrink-0 select-none">{isTX ? 'TX' : 'RX'}</span>
                <span className="whitespace-pre-wrap break-all flex-1">{displayBytes}</span>
              </div>
            );
          })
        )}
        <div ref={consoleEndRef} />
      </div>

      {/* Input Bar */}
      <div className="h-11 bg-[#04060b] border-t border-slate-800 flex items-center px-2.5 gap-2 shrink-0">
        <input
          type="text"
          value={serialInput}
          onChange={(e) => setSerialInput(e.target.value)}
          placeholder={isConnected ? 'UART command...' : 'Disconnected'}
          disabled={!isConnected}
          id="serial-terminal-input"
          className="flex-1 h-8 px-3 bg-slate-900 border border-slate-800 rounded text-xs text-slate-100 placeholder-slate-600 outline-none focus:border-amber-500 disabled:opacity-40 font-mono"
          onKeyDown={(e) => { if (e.key === 'Enter') handleSend(); }}
        />
        <button
          onClick={handleSend}
          disabled={!isConnected || !serialInput.trim()}
          id="btn-serial-send"
          aria-label="Send"
          className="h-8 px-3 bg-amber-600 hover:bg-amber-500 disabled:bg-slate-800 disabled:text-slate-600 rounded text-xs font-bold text-white flex items-center gap-1 border-none cursor-pointer shrink-0"
        >
          <Send size={13} />
          <span className="hidden sm:inline">Send</span>
        </button>
      </div>
    </div>
  );
};

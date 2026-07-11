import React, { useState, useEffect } from 'react';
import { 
  Usb, 
  Layers, 
  Plus, 
  Trash2, 
  RotateCw, 
  Zap,
  Info
} from 'lucide-react';
import { FPGABoard, FPGAProject, WaveformSignal } from './types';
import { BoardRenderer } from '../../../board-engine/BoardRenderer';

interface ProgrammingPanelProps {
  isProgramming: boolean;
  isProgrammed: boolean;
  onProgramBoard: (progressCallback: (p: number) => void) => void;
  logs: string[];
  workspace?: any;
  project?: FPGAProject;
  vcdSignals?: WaveformSignal[];
  onVcdUpdate?: (signals: WaveformSignal[]) => void;
}

const DEFAULT_BOARDS: FPGABoard[] = [
  {
    id: 'basys3',
    name: 'Xilinx Basys 3 Development Board',
    vendor: 'Digilent',
    fpgaFamily: 'Artix-7',
    fpgaPart: 'xc7a35tcpg236-1',
    clockPin: 'W5',
    clockFreqHz: 100000000,
    peripherals: [
      { id: 'sw0', name: 'Switch 0', type: 'input', physicalPin: 'V17', activeLevel: 'high' },
      { id: 'sw1', name: 'Switch 1', type: 'input', physicalPin: 'V16', activeLevel: 'high' },
      { id: 'sw2', name: 'Switch 2', type: 'input', physicalPin: 'W16', activeLevel: 'high' },
      { id: 'sw3', name: 'Switch 3', type: 'input', physicalPin: 'W17', activeLevel: 'high' },
      { id: 'led0', name: 'LED 0', type: 'output', physicalPin: 'U16', activeLevel: 'high' },
      { id: 'led1', name: 'LED 1', type: 'output', physicalPin: 'E19', activeLevel: 'high' },
      { id: 'led2', name: 'LED 2', type: 'output', physicalPin: 'U19', activeLevel: 'high' },
      { id: 'led3', name: 'LED 3', type: 'output', physicalPin: 'V19', activeLevel: 'high' }
    ]
  },
  {
    id: 'ice40_up5k',
    name: 'Lattice iCE40 UltraPlus Breakout',
    vendor: 'Lattice Semiconductor',
    fpgaFamily: 'iCE40',
    fpgaPart: 'iCE40UP5K-SG48',
    clockPin: '35',
    clockFreqHz: 12000000,
    peripherals: [
      { id: 'sw0', name: 'DIP Switch 1', type: 'input', physicalPin: '4', activeLevel: 'high' },
      { id: 'led0', name: 'RGB Blue LED', type: 'output', physicalPin: '39', activeLevel: 'low' }
    ]
  }
];

export const ProgrammingPanel: React.FC<ProgrammingPanelProps> = ({
  isProgramming,
  isProgrammed,
  onProgramBoard,
  logs: _logs,
  workspace,
  project,
  vcdSignals,
  onVcdUpdate
}) => {
  const [boards, setBoards] = useState<FPGABoard[]>(DEFAULT_BOARDS);
  const [selectedBoardId, setSelectedBoardId] = useState('basys3');
  const [usbConnected, setUsbConnected] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [flashProgress, setFlashProgress] = useState(0);



  const selectedBoard = boards.find(b => b.id === selectedBoardId) || boards[0];

  // Board detection
  const handleDetectHardware = () => {
    setDetecting(true);
    setTimeout(() => {
      setUsbConnected(true);
      setDetecting(false);
    }, 1000);
  };

  const handleProgram = () => {
    setFlashProgress(0);
    onProgramBoard((progress) => {
      setFlashProgress(progress);
    });
  };

  // Clock counter state for dynamic sequential register simulations
  const [count, setCount] = useState<number>(0);

  // Active clock simulation running at 1Hz (1000ms period) when board is programmed
  useEffect(() => {
    if (isProgrammed) {
      const interval = setInterval(() => {
        setCount(c => (c + 1) % 16);
      }, 1000);
      return () => clearInterval(interval);
    }
    setCount(c => c === 0 ? 0 : 0);
    return () => {};
  }, [isProgrammed]);



  // Add / Remove Boards logic
  const handleAddBoard = () => {
    const name = prompt('Enter custom board display name:');
    if (!name) return;
    const part = prompt('Enter FPGA chip part number (e.g., xc7a100tcsg324-1):', 'xc7a100tcsg324-1');
    if (!part) return;

    const newBoard: FPGABoard = {
      id: `custom_${Date.now()}`,
      name: name,
      vendor: 'Generic / User',
      fpgaFamily: 'Artix-7',
      fpgaPart: part,
      clockPin: 'E3',
      clockFreqHz: 100000000,
      peripherals: [
        { id: 'sw0', name: 'Switch 0', type: 'input', physicalPin: 'J15', activeLevel: 'high' },
        { id: 'led0', name: 'LED 0', type: 'output', physicalPin: 'H17', activeLevel: 'high' }
      ]
    };

    setBoards(prev => [...prev, newBoard]);
    setSelectedBoardId(newBoard.id);
  };

  const handleRemoveBoard = (id: string) => {
    if (id === 'basys3' || id === 'ice40_up5k') {
      if (workspace && typeof workspace.emit === 'function') {
        workspace.emit('showToast', {
          message: 'Default vendor profiles are frozen and cannot be deleted.',
          type: 'warning'
        });
      }
      return;
    }
    setBoards(prev => prev.filter(b => b.id !== id));
    setSelectedBoardId('basys3');
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#070a13] p-5 text-slate-300 h-full scrollbar-thin select-none">
      
      {/* Grid Layout: Left is Programmer, Right is Board Manager */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        
        {/* LEFT COLUMN: Programmer Drivers & Virtual Peripherals */}
        <div className="lg:col-span-8 flex flex-col gap-4">
          
          {/* Programmer module */}
          <div className="bg-[#04060a]/40 p-4 border border-slate-850 rounded-lg flex flex-col gap-3">
            <div className="flex justify-between items-center border-b border-slate-800 pb-2 mb-1">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Usb size={13} className="text-sky-400" />
                JTAG USB FT2232 Bitstream Programmer
              </h3>
              
              <div className="flex items-center gap-2">
                <button
                  onClick={handleDetectHardware}
                  disabled={detecting}
                  className="flex items-center gap-1 px-2.5 py-1 text-[10px] font-bold uppercase rounded bg-slate-800 hover:bg-slate-750 text-slate-300 border border-slate-700 cursor-pointer"
                >
                  <RotateCw size={11} className={detecting ? 'animate-spin' : ''} />
                  Detect JTAG
                </button>
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${usbConnected ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'}`}>
                  {usbConnected ? 'CONNECTED' : 'DISCONNECTED'}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-500 font-semibold">Active bitstream target</span>
                <span className="font-mono text-[10px] font-bold text-slate-300 bg-slate-950 px-2 py-0.5 border border-slate-900 rounded">
                  bitstream/top.bit
                </span>
              </div>

              {/* Action Trigger */}
              <div className="flex items-center gap-3">
                <button
                  onClick={handleProgram}
                  disabled={!usbConnected || isProgramming}
                  className={`flex-1 py-2 px-4 rounded font-extrabold text-xs uppercase tracking-wider transition-all cursor-pointer shadow-md flex items-center justify-center gap-1.5 border-none ${!usbConnected ? 'bg-slate-800 text-slate-500 cursor-not-allowed' : isProgramming ? 'bg-amber-600/20 text-amber-500 border border-amber-500/30 animate-pulse' : 'bg-sky-600 hover:bg-sky-500 text-white font-bold'}`}
                >
                  <Zap size={13} />
                  {isProgramming ? 'Flashing Bitstream...' : 'Program Artix-7 Chip'}
                </button>
              </div>

              {/* Progress bar */}
              {(isProgramming || flashProgress > 0) && (
                <div className="flex flex-col gap-1 mt-1">
                  <div className="flex justify-between text-[10px] font-mono text-slate-400 font-bold">
                    <span>Erasing flash &amp; loading bitstream sector...</span>
                    <span>{flashProgress}%</span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-900 rounded-full overflow-hidden border border-slate-800/60">
                    <div 
                      className="h-full bg-sky-500 rounded-full transition-all duration-300"
                      style={{ width: `${flashProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* VIRTUAL HARDWARE INTERACTIVE PANEL (Part 12) */}
          {project && (
            <BoardRenderer
              boardId={selectedBoardId}
              isProgrammed={isProgrammed}
              project={project}
              clockCount={count}
              vcdSignals={vcdSignals}
              onVcdUpdate={onVcdUpdate}
            />
          )}

        </div>

        {/* RIGHT COLUMN: Board Profile Manager (Part 11) */}
        <div className="lg:col-span-4 bg-[#04060a]/40 p-4 border border-slate-850 rounded-lg flex flex-col gap-4">
          <div className="flex justify-between items-center border-b border-slate-800 pb-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Layers size={13} className="text-purple-400" />
              FPGA Hardware Profiles
            </h3>

            <button
              onClick={handleAddBoard}
              className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded border border-slate-700 bg-transparent cursor-pointer"
              title="Add Custom Board profile"
            >
              <Plus size={12} />
            </button>
          </div>

          {/* List profiles */}
          <div className="flex flex-col gap-2 flex-1">
            {boards.map(b => {
              const isSelected = selectedBoardId === b.id;

              return (
                <div 
                  key={b.id}
                  onClick={() => setSelectedBoardId(b.id)}
                  className={`p-3 rounded-lg border cursor-pointer flex justify-between items-center transition-all ${isSelected ? 'bg-purple-950/25 border-purple-500' : 'bg-[#03050a]/40 border-slate-850 hover:border-slate-700'}`}
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-bold text-slate-200">{b.name}</span>
                    <span className="text-[10px] text-slate-500 font-mono font-bold">{b.vendor} • {b.fpgaPart}</span>
                  </div>

                  {b.id !== 'basys3' && b.id !== 'ice40_up5k' && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (confirm(`Delete board profile ${b.name}?`)) {
                          handleRemoveBoard(b.id);
                        }
                      }}
                      className="p-1 rounded hover:bg-slate-800 text-rose-400 bg-transparent border-none cursor-pointer"
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Selected Board Specs details */}
          <div className="bg-slate-950 p-3 rounded-lg border border-slate-900 text-xs">
            <span className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider">Selected Board Specs</span>
            
            <div className="space-y-1.5 mt-2 font-sans font-medium">
              <div className="flex justify-between border-b border-slate-900 pb-1">
                <span className="text-slate-500">Fabric Chip Architecture</span>
                <span className="font-mono text-slate-300 font-bold">{selectedBoard.fpgaFamily}</span>
              </div>
              <div className="flex justify-between border-b border-slate-900 pb-1">
                <span className="text-slate-500">Core Model Package</span>
                <span className="font-mono text-slate-300 font-bold">{selectedBoard.fpgaPart}</span>
              </div>
              <div className="flex justify-between border-b border-slate-900 pb-1">
                <span className="text-slate-500">Onboard System clock</span>
                <span className="font-mono text-slate-300 font-bold">{(selectedBoard.clockFreqHz / 1000000).toFixed(0)} MHz</span>
              </div>
              <div className="flex justify-between pb-1">
                <span className="text-slate-500">Standard Constraint File</span>
                <span className="font-mono text-purple-400 font-bold">{selectedBoard.id === 'basys3' ? 'basys3.xdc' : 'pins.pcf'}</span>
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* footer details info card */}
      <div className="mt-5 p-3.5 bg-sky-500/5 rounded-lg border border-sky-500/15 flex items-start gap-2.5">
        <Info size={15} className="text-sky-400 shrink-0 mt-0.5" />
        <div className="flex flex-col gap-1 text-xs">
          <span className="font-bold text-slate-200">About JTAG Board Programming</span>
          <span className="text-slate-400 leading-relaxed">
            The JTAG programmer compiles physical hardware bitstreams (<code className="text-purple-400 font-mono">bitstream/top.bit</code>) over JTAG cables. In offline mode, the programmer links directly with your PC's standard USB hardware bridge drivers. Once programmed, you can interact with the live virtual board switches and LEDs to test physical logic blocks without external boards connected.
          </span>
        </div>
      </div>
    </div>
  );
};

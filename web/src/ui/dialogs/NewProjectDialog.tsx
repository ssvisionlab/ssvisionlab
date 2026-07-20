import React, { useState } from 'react';
import { X, Cpu, FolderPlus, Layers } from 'lucide-react';
import { FPGAProject, HDLFile } from '../panels/FPGAPlatform/types';

const BOARD_OPTIONS = [
  { id: 'basys3',   name: 'Digilent Basys 3',   device: 'XC7A35T-1CPG236',  vendor: 'Xilinx', family: 'Artix-7' },
  { id: 'arty_a7', name: 'Digilent Arty A7-35T', device: 'XC7A35T-1CSG324', vendor: 'Xilinx', family: 'Artix-7' },
  { id: 'nexys4',  name: 'Digilent Nexys 4 DDR', device: 'XC7A100T-1CSG324', vendor: 'Xilinx', family: 'Artix-7' },
  { id: 'icebreaker', name: 'iCEBreaker (iCE40)', device: 'iCE40UP5K-SG48', vendor: 'Lattice', family: 'iCE40' },
  { id: 'ecp5',    name: 'Lattice ECP5 Evaluation', device: 'LFE5U-85F-6BG381', vendor: 'Lattice', family: 'ECP5' },
];

const DEFAULT_TOP_MODULE = `\`timescale 1ns / 1ps

module top (
    input  wire clk,
    input  wire [15:0] sw,
    output wire [15:0] led
);

  assign led = sw;

endmodule
`;

const DEFAULT_TESTBENCH = `\`timescale 1ns / 1ps

module top_tb;
  reg  clk = 0;
  reg  [15:0] sw = 0;
  wire [15:0] led;

  top uut (
    .clk (clk),
    .sw  (sw),
    .led (led)
  );

  always #5 clk = ~clk;  // 100 MHz

  initial begin
    $dumpfile("simulation.vcd");
    $dumpvars(0, top_tb);
    #10  sw = 16'hABCD;
    #100 sw = 16'h0000;
    #50  $finish;
  end
endmodule
`;

interface NewProjectDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (project: FPGAProject) => void;
}

export const NewProjectDialog: React.FC<NewProjectDialogProps> = ({ isOpen, onClose, onConfirm }) => {
  const [projectName, setProjectName] = useState('my_fpga_project');
  const [selectedBoard, setSelectedBoard] = useState(BOARD_OPTIONS[0].id);

  if (!isOpen) return null;

  const handleCreate = () => {
    const board = BOARD_OPTIONS.find(b => b.id === selectedBoard) ?? BOARD_OPTIONS[0];
    const id = `fpga_${Date.now()}`;

    const topFile: HDLFile = {
      name: 'top.v',
      path: 'hdl/top.v',
      content: DEFAULT_TOP_MODULE,
      language: 'verilog',
      isDirty: false,
    };
    const tbFile: HDLFile = {
      name: 'top_tb.v',
      path: 'testbench/top_tb.v',
      content: DEFAULT_TESTBENCH,
      language: 'verilog',
      isDirty: false,
      isTestbench: true,
    };

    const project: FPGAProject = {
      id,
      name: projectName.trim() || 'my_fpga_project',
      boardId: board.id,
      componentId: '',
      topModule: 'top',
      files: {
        [topFile.path]: topFile,
        [tbFile.path]: tbFile,
      },
      activeFilePath: topFile.path,
      openFilePaths: [topFile.path, tbFile.path],
      settings: {
        optimization: 'balanced',
        timescale: '1ns/1ps',
        maxDurationNs: 1000,
        frequencyHz: 100_000_000,
      },
    };

    onConfirm(project);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/70 backdrop-blur-sm">
      <div className="bg-[#0d1117] border border-[#30363d] rounded-xl shadow-2xl w-[520px] max-w-[95vw] overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#21262d]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center">
              <FolderPlus size={16} className="text-cyan-400" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">New FPGA Project</h2>
              <p className="text-[10px] text-slate-500 font-mono">SSVisionLab Engineering Workbench</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-500 hover:text-slate-300 transition-colors cursor-pointer rounded p-1 hover:bg-slate-800"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-5">

          {/* Project Name */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
              Project Name
            </label>
            <input
              type="text"
              value={projectName}
              onChange={e => setProjectName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleCreate()}
              className="w-full bg-[#010409] border border-[#30363d] rounded-md px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-cyan-500/60 transition-colors"
              placeholder="my_fpga_project"
              autoFocus
              spellCheck={false}
            />
          </div>

          {/* Board Selection */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
              <Cpu size={11} className="inline mr-1 mb-0.5" />
              Target Board
            </label>
            <div className="space-y-1.5">
              {BOARD_OPTIONS.map(board => (
                <button
                  key={board.id}
                  onClick={() => setSelectedBoard(board.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md border cursor-pointer transition-all text-left ${
                    selectedBoard === board.id
                      ? 'bg-cyan-500/10 border-cyan-500/40 text-white'
                      : 'bg-[#010409] border-[#21262d] text-slate-400 hover:border-slate-600 hover:text-slate-300'
                  }`}
                >
                  <Layers size={14} className={selectedBoard === board.id ? 'text-cyan-400' : 'text-slate-600'} />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold">{board.name}</div>
                    <div className="text-[10px] font-mono text-slate-500">{board.device} · {board.vendor} {board.family}</div>
                  </div>
                  {selectedBoard === board.id && (
                    <div className="w-2 h-2 rounded-full bg-cyan-400 shrink-0" />
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Default files note */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-md px-3 py-2 text-[10px] text-slate-500 font-mono">
            Creates: <span className="text-slate-300">hdl/top.v</span> and <span className="text-slate-300">testbench/top_tb.v</span> with starter templates.
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-[#21262d]">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-slate-400 hover:text-slate-200 border border-[#30363d] hover:border-slate-600 rounded-md transition-colors cursor-pointer bg-transparent"
          >
            Cancel
          </button>
          <button
            onClick={handleCreate}
            disabled={!projectName.trim()}
            className="px-5 py-1.5 text-xs font-bold text-white bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed rounded-md transition-colors cursor-pointer"
          >
            Create Project
          </button>
        </div>
      </div>
    </div>
  );
};

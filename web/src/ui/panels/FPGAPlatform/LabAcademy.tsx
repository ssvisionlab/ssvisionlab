import React, { useState } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { useNotificationStore } from '../../../core/state/useNotificationStore';
import { usePerspectiveStore } from '../../../core/state/usePerspectiveStore';
import { 
  GraduationCap, 
  HelpCircle, 
  Lightbulb, 
  CheckCircle, 
  XCircle, 
  BookOpen, 
  Zap, 
  ArrowRight, 
  Code2, 
  FileCode,
  Check,
  RotateCcw
} from 'lucide-react';

// Logic gate simulator types
type GateType = 'AND' | 'OR' | 'XOR' | 'NAND' | 'NOR' | 'NOT' | 'MUX';

export const LabAcademy: React.FC = () => {
  const { setProject, project } = useFPGAContext();
  const { addToast } = useNotificationStore();
  const { setActivePerspective, setActiveCanvasView } = usePerspectiveStore();

  const [activeTab, setActiveTab] = useState<'basics' | 'logic_lab' | 'verilog_guide' | 'challenges'>('basics');
  
  // Logic Lab states
  const [selectedGate, setSelectedGate] = useState<GateType>('AND');
  const [inputA, setInputA] = useState<boolean>(false);
  const [inputB, setInputB] = useState<boolean>(false);
  const [inputSel, setInputSel] = useState<boolean>(false); // MUX select

  // Challenge states
  const [activeChallenge, setActiveChallenge] = useState<number>(0);
  const [challengeAnswers, setChallengeAnswers] = useState<Record<string, string>>({});
  const [challengeStatus, setChallengeStatus] = useState<'idle' | 'success' | 'fail'>('idle');

  const gateOutput = (): boolean => {
    switch (selectedGate) {
      case 'AND': return inputA && inputB;
      case 'OR': return inputA || inputB;
      case 'XOR': return inputA !== inputB;
      case 'NAND': return !(inputA && inputB);
      case 'NOR': return !(inputA || inputB);
      case 'NOT': return !inputA;
      case 'MUX': return inputSel ? inputB : inputA;
      default: return false;
    }
  };

  // Pre-built HDL templates that users can directly load into the editor
  const HDL_TEMPLATES = [
    {
      name: 'Full Adder Module',
      description: 'Standard 1-bit full adder implementing carry-in and carry-out logic.',
      file: 'full_adder.v',
      code: `\`timescale 1ns / 1ps

module full_adder (
    input wire a,
    input wire b,
    input wire cin,
    output wire sum,
    output wire cout
);

    // Combinational Logic for Sum and Carry-Out
    assign sum = a ^ b ^ cin;
    assign cout = (a & b) | (b & cin) | (a & cin);

endmodule
`
    },
    {
      name: '4-Bit Binary Counter',
      description: 'Clock-synchronized upward register counter with asynchronous reset trigger.',
      file: 'counter_4bit.v',
      code: `\`timescale 1ns / 1ps

module counter_4bit (
    input wire clk,
    input wire rst,
    output reg [3:0] count
);

    // Sequential procedural block
    always @(posedge clk or posedge rst) begin
        if (rst) begin
            count <= 4'b0000;
        end else begin
            count <= count + 1'b1;
        end
    end

endmodule
`
    },
    {
      name: 'Traffic Light Controller FSM',
      description: 'Finite State Machine model managing traffic flow cycle sequences.',
      file: 'traffic_fsm.v',
      code: `\`timescale 1ns / 1ps

module traffic_fsm (
    input wire clk,
    input wire rst,
    output reg [2:0] lights // [Red, Yellow, Green]
);

    // State Encoding
    parameter S_RED    = 2'b00;
    parameter S_YELLOW = 2'b01;
    parameter S_GREEN  = 2'b10;

    reg [1:0] state, next_state;
    reg [3:0] timer;

    // State Transition Block
    always @(posedge clk or posedge rst) begin
        if (rst) begin
            state <= S_RED;
            timer <= 0;
        end else begin
            state <= next_state;
            if (state != next_state)
                timer <= 0;
            else
                timer <= timer + 1;
        end
    end

    // Next State & Output Combinational Logic
    always @(*) begin
        case (state)
            S_RED: begin
                lights = 3'b100; // Red On
                if (timer >= 4'd10) next_state = S_GREEN;
                else next_state = S_RED;
            end
            S_GREEN: begin
                lights = 3'b001; // Green On
                if (timer >= 4'd12) next_state = S_YELLOW;
                else next_state = S_GREEN;
            end
            S_YELLOW: begin
                lights = 3'b010; // Yellow On
                if (timer >= 4'd3) next_state = S_RED;
                else next_state = S_YELLOW;
            end
            default: begin
                lights = 3'b100;
                next_state = S_RED;
            end
        end
    end

endmodule
`
    }
  ];

  const handleInjectTemplate = (tpl: typeof HDL_TEMPLATES[0]) => {
    if (!project) {
      addToast('Please open or create a project first.', 'error');
      return;
    }
    const path = `hdl/${tpl.file}`;
    
    setProject(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        files: {
          ...prev.files,
          [path]: {
            name: tpl.file,
            path,
            content: tpl.code,
            language: 'verilog',
            isDirty: true,
            isTestbench: false
          }
        },
        openFilePaths: prev.openFilePaths.includes(path) ? prev.openFilePaths : [...prev.openFilePaths, path],
        activeFilePath: path
      };
    });

    addToast(`Template "${tpl.name}" loaded into HDL studio.`, 'success');
    setActivePerspective('hdl');
  };

  const CHALLENGES = [
    {
      id: 0,
      title: 'The AND Gate Truth Table',
      prompt: 'A digital AND gate outputs a HIGH signal (1) only when all of its inputs are active (1). Fill in the correct output values below:',
      inputs: [
        { a: '0', b: '0', ans: '0' },
        { a: '0', b: '1', ans: '0' },
        { a: '1', b: '1', ans: '1' }
      ]
    },
    {
      id: 1,
      title: 'The XOR Gate Behavior',
      prompt: 'The Exclusive-OR (XOR) gate detects inequalities. It outputs a 1 if and only if the inputs are different. Fill in the outputs:',
      inputs: [
        { a: '0', b: '0', ans: '0' },
        { a: '1', b: '0', ans: '1' },
        { a: '1', b: '1', ans: '0' }
      ]
    }
  ];

  const handleCheckChallenge = () => {
    const current = CHALLENGES[activeChallenge];
    let allCorrect = true;
    for (let i = 0; i < current.inputs.length; i++) {
      const key = `ch_${activeChallenge}_row_${i}`;
      if (challengeAnswers[key] !== current.inputs[i].ans) {
        allCorrect = false;
        break;
      }
    }

    if (allCorrect) {
      setChallengeStatus('success');
      addToast('Congratulations! Truth Table verified successfully.', 'success');
    } else {
      setChallengeStatus('fail');
      addToast('Check values. Remember to check logic operations.', 'error');
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-[#060813] text-slate-300 h-full overflow-hidden select-none border border-slate-800 rounded-lg">
      
      {/* Academy Navigation Header */}
      <div className="h-14 bg-[#030509]/80 border-b border-slate-800/80 px-6 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <GraduationCap className="text-cyan-400" size={20} />
          <div className="flex flex-col">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-200">SSVISIONLAB Interactive Academy</span>
            <span className="text-[9.5px] text-slate-500 font-mono">Learning digital electronics & hardware design by interaction</span>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center bg-[#010307] border border-slate-800/80 p-0.5 rounded-lg h-9">
          {[
            { id: 'basics', label: 'FPGA Fundamentals', icon: <BookOpen size={12} /> },
            { id: 'logic_lab', label: 'Interactive Gate Lab', icon: <Zap size={12} /> },
            { id: 'verilog_guide', label: 'Verilog Handbook & Templates', icon: <Code2 size={12} /> },
            { id: 'challenges', label: 'Truth-Table Quizzes', icon: <HelpCircle size={12} /> }
          ].map(t => (
            <button
              key={t.id}
              onClick={() => { setActiveTab(t.id as any); setChallengeStatus('idle'); }}
              className={`flex items-center gap-2 px-3.5 py-1.5 text-[10.5px] font-semibold tracking-wide rounded-md cursor-pointer transition-all border-none ${activeTab === t.id ? 'bg-cyan-500/10 text-cyan-400 font-extrabold shadow-sm' : 'text-slate-450 hover:text-slate-300 bg-transparent'}`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Inner Content */}
      <div className="flex-1 overflow-y-auto p-6">
        
        {/* TAB 1: FPGA FUNDAMENTALS */}
        {activeTab === 'basics' && (
          <div className="max-w-4xl mx-auto flex flex-col gap-6 animate-fade-in">
            <div className="p-6 bg-gradient-to-r from-cyan-950/20 to-indigo-950/20 border border-cyan-800/30 rounded-xl relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-cyan-500/5 rounded-bl-full pointer-events-none" />
              <div className="flex gap-4">
                <div className="p-3 bg-cyan-500/10 rounded-lg text-cyan-400 shrink-0 h-11 w-11 flex items-center justify-center">
                  <GraduationCap size={22} />
                </div>
                <div className="flex flex-col gap-2">
                  <h2 className="text-base font-bold text-slate-100 tracking-tight">Welcome to FPGA Virtual Twin Laboratory</h2>
                  <p className="text-xs text-slate-400 leading-relaxed max-w-2xl">
                    Unlike traditional CPUs that execute instructions step-by-step in software, an <strong>FPGA (Field Programmable Gate Array)</strong> configures actual physical logic hardware. When you compile Verilog HDL (Hardware Description Language), you are designing a digital schematic of logic gates, flip-flops, and wires compiled to run in parallel at high speeds!
                  </p>
                </div>
              </div>
            </div>

            {/* Grid of basic concepts */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              
              <div className="bg-[#080d19]/40 border border-slate-850 p-5 rounded-xl flex flex-col gap-3">
                <span className="text-[10px] uppercase font-black tracking-widest text-cyan-400">01 / Parallel Gates</span>
                <h3 className="text-xs font-bold text-slate-200">Gate-Level Hardware</h3>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Inside an FPGA are thousands of tiny Lookup Tables (LUTs) programmed to mimic logic gates (AND, OR, XOR). Because everything is mapped in hardware cells, all circuits evaluate simultaneously!
                </p>
              </div>

              <div className="bg-[#080d19]/40 border border-slate-850 p-5 rounded-xl flex flex-col gap-3">
                <span className="text-[10px] uppercase font-black tracking-widest text-indigo-400">02 / Pin Constraints</span>
                <h3 className="text-xs font-bold text-slate-200">Boundary Routing</h3>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  FPGAs connect internal logic nets to physical board peripheral package ports (switches, buttons, segments). We map Verilog port names to physical PCB pins using constraint config structures (XDC or PCF files).
                </p>
              </div>

              <div className="bg-[#080d19]/40 border border-slate-850 p-5 rounded-xl flex flex-col gap-3">
                <span className="text-[10px] uppercase font-black tracking-widest text-amber-400">03 / Waveform Timing</span>
                <h3 className="text-xs font-bold text-slate-200">Signals & Traces</h3>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  In hardware engineering, digital signals propagate over nanoseconds. We run simulator engines to generate VCD (Value Change Dump) traces and examine timing relationships inside waveform viewers.
                </p>
              </div>

            </div>

            {/* Guide to starting workflow */}
            <div className="bg-slate-950/40 border border-slate-850 p-6 rounded-xl flex flex-col gap-4">
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">How to use SSVISIONLAB in 3 Simple Steps</h3>
              
              <div className="flex flex-col md:flex-row gap-4 justify-between items-start">
                <div className="flex gap-3 flex-1">
                  <div className="w-6 h-6 rounded-full bg-cyan-950 border border-cyan-800 text-[10px] font-bold text-cyan-400 flex items-center justify-center shrink-0">1</div>
                  <div className="flex flex-col">
                    <span className="text-[11px] font-bold text-slate-300">Design HDL Module</span>
                    <span className="text-[10px] text-slate-500 mt-1">Navigate to HDL Code, select an input switch, and write a combinational assignment mapping switch states to LEDs.</span>
                  </div>
                </div>

                <div className="flex gap-3 flex-1">
                  <div className="w-6 h-6 rounded-full bg-cyan-950 border border-cyan-800 text-[10px] font-bold text-cyan-400 flex items-center justify-center shrink-0">2</div>
                  <div className="flex flex-col">
                    <span className="text-[11px] font-bold text-slate-300">Flash Virtual Twin</span>
                    <span className="text-[10px] text-slate-500 mt-1">Compile your logic and flash it inside the Virtual Flasher. It synchronizes your HDL circuit logic with the digital hardware model.</span>
                  </div>
                </div>

                <div className="flex gap-3 flex-1">
                  <div className="w-6 h-6 rounded-full bg-cyan-950 border border-cyan-800 text-[10px] font-bold text-cyan-400 flex items-center justify-center shrink-0">3</div>
                  <div className="flex flex-col">
                    <span className="text-[11px] font-bold text-slate-300">Play Sandbox</span>
                    <span className="text-[10px] text-slate-500 mt-1">Open Sandbox Twin. Click the physical board switches and observe the virtual LEDs light up according to your logic formulas in real-time!</span>
                  </div>
                </div>
              </div>
            </div>

          </div>
        )}

        {/* TAB 2: INTERACTIVE LOGIC GATE LAB */}
        {activeTab === 'logic_lab' && (
          <div className="max-w-4xl mx-auto flex flex-col lg:flex-row gap-6 animate-fade-in">
            
            {/* Gate selector & simulator */}
            <div className="flex-1 bg-[#080d19]/30 border border-slate-850 p-5 rounded-xl flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <h3 className="text-xs font-bold text-slate-200">Logic Gate Sandbox Simulator</h3>
                <span className="text-[10px] text-slate-500">Pick a gate logic, toggle inputs, and observe the simulated output result instantly</span>
              </div>

              {/* Gate List */}
              <div className="flex flex-wrap gap-1.5 p-1 bg-slate-950/80 border border-slate-900 rounded-lg">
                {(['AND', 'OR', 'XOR', 'NAND', 'NOR', 'NOT', 'MUX'] as GateType[]).map(gate => (
                  <button
                    key={gate}
                    onClick={() => { setSelectedGate(gate); }}
                    className={`px-3 py-1.5 text-[10.5px] font-mono font-bold rounded cursor-pointer transition-all border-none ${selectedGate === gate ? 'bg-cyan-500/15 text-cyan-400 border border-cyan-500/30' : 'text-slate-450 hover:text-slate-300 bg-transparent'}`}
                  >
                    {gate}
                  </button>
                ))}
              </div>

              {/* Simulation Canvas View */}
              <div className="bg-slate-950/60 rounded-xl p-6 border border-slate-900 flex flex-col items-center justify-center min-h-[180px] relative overflow-hidden">
                <div className="absolute top-2 left-3 text-[8.5px] font-mono text-slate-650 uppercase">Gate-level circuit logic</div>
                
                {/* Visual circuit components */}
                <div className="flex items-center gap-10">
                  
                  {/* Inputs */}
                  <div className="flex flex-col gap-4 font-mono text-[10.5px]">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-550 w-6">In A:</span>
                      <button 
                        onClick={() => setInputA(!inputA)}
                        className={`w-10 py-1 font-black rounded border cursor-pointer text-center text-[9.5px] transition-colors ${inputA ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300' : 'bg-slate-900 border-slate-800 text-slate-500'}`}
                      >
                        {inputA ? '1' : '0'}
                      </button>
                    </div>

                    {selectedGate !== 'NOT' && (
                      <div className="flex items-center gap-2">
                        <span className="text-slate-550 w-6">In B:</span>
                        <button 
                          onClick={() => setInputB(!inputB)}
                          className={`w-10 py-1 font-black rounded border cursor-pointer text-center text-[9.5px] transition-colors ${inputB ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300' : 'bg-slate-900 border-slate-800 text-slate-500'}`}
                        >
                          {inputB ? '1' : '0'}
                        </button>
                      </div>
                    )}

                    {selectedGate === 'MUX' && (
                      <div className="flex items-center gap-2 border-t border-slate-900 pt-2">
                        <span className="text-slate-550 w-6">Sel:</span>
                        <button 
                          onClick={() => setInputSel(!inputSel)}
                          className={`w-10 py-1 font-black rounded border cursor-pointer text-center text-[9.5px] transition-colors ${inputSel ? 'bg-amber-500/20 border-amber-400 text-amber-300' : 'bg-slate-900 border-slate-800 text-slate-500'}`}
                        >
                          {inputSel ? '1' : '0'}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Flow Arrows */}
                  <div className="flex flex-col gap-6 text-slate-700 font-bold select-none">
                    <ArrowRight size={14} className="animate-pulse text-cyan-500/60" />
                  </div>

                  {/* The Gate Symbol (Futuristic stylized box) */}
                  <div className="w-20 h-20 rounded-xl border-2 border-indigo-500 bg-[#0d1326] flex flex-col items-center justify-center relative shadow-[0_0_15px_rgba(99,102,241,0.15)] select-none">
                    <span className="text-sm font-black font-mono text-indigo-400">{selectedGate}</span>
                    <span className="text-[7.5px] text-slate-550 mt-1 uppercase tracking-widest">
                      {selectedGate === 'AND' && 'Y = A & B'}
                      {selectedGate === 'OR' && 'Y = A | B'}
                      {selectedGate === 'XOR' && 'Y = A ^ B'}
                      {selectedGate === 'NAND' && 'Y = ~(A & B)'}
                      {selectedGate === 'NOR' && 'Y = ~(A | B)'}
                      {selectedGate === 'NOT' && 'Y = ~A'}
                      {selectedGate === 'MUX' && 'Y = S?B:A'}
                    </span>
                  </div>

                  {/* Flow Arrow */}
                  <div className="flex flex-col gap-6 text-slate-700 font-bold select-none">
                    <ArrowRight size={14} className="animate-pulse text-emerald-500/60" />
                  </div>

                  {/* Output Node */}
                  <div className="flex flex-col items-center justify-center font-mono">
                    <span className="text-[8.5px] text-slate-550 uppercase font-bold tracking-wider">Output Y</span>
                    <div className={`w-14 h-14 rounded-full border-2 flex items-center justify-center text-base font-black mt-1.5 transition-all shadow-md ${gateOutput() ? 'bg-emerald-500/10 border-emerald-500 text-emerald-400 shadow-[0_0_12px_#10b981]' : 'bg-slate-900/50 border-slate-850 text-slate-500'}`}>
                      {gateOutput() ? '1' : '0'}
                    </div>
                  </div>

                </div>
              </div>

            </div>

            {/* Static gate descriptions / truth table */}
            <div className="w-80 bg-[#080d19]/20 border border-slate-850 p-5 rounded-xl flex flex-col gap-4 shrink-0">
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Gate Specifications</h3>
              
              <div className="flex flex-col gap-3 text-[11px] font-mono">
                <div className="flex justify-between border-b border-slate-900 pb-1.5">
                  <span className="text-slate-500">Operation:</span>
                  <span className="text-slate-300 font-bold">
                    {selectedGate === 'AND' && 'Logical Product'}
                    {selectedGate === 'OR' && 'Logical Sum'}
                    {selectedGate === 'XOR' && 'Difference Detect'}
                    {selectedGate === 'NAND' && 'Inverted Product'}
                    {selectedGate === 'NOR' && 'Inverted Sum'}
                    {selectedGate === 'NOT' && 'Bit Inverter'}
                    {selectedGate === 'MUX' && 'Data Multiplexer'}
                  </span>
                </div>

                <div className="flex justify-between border-b border-slate-900 pb-1.5">
                  <span className="text-slate-500">Verilog Syntax:</span>
                  <span className="text-sky-400 font-bold">
                    {selectedGate === 'AND' && 'assign Y = A & B;'}
                    {selectedGate === 'OR' && 'assign Y = A | B;'}
                    {selectedGate === 'XOR' && 'assign Y = A ^ B;'}
                    {selectedGate === 'NAND' && 'assign Y = ~(A & B);'}
                    {selectedGate === 'NOR' && 'assign Y = ~(A | B);'}
                    {selectedGate === 'NOT' && 'assign Y = ~A;'}
                    {selectedGate === 'MUX' && 'assign Y = Sel ? B : A;'}
                  </span>
                </div>
              </div>

              {/* Small schematic reference truth table */}
              <div className="flex-1 flex flex-col gap-1.5">
                <span className="text-[9px] text-slate-500 uppercase font-black">Truth Table Map</span>
                <div className="border border-slate-900 rounded bg-slate-950/40 overflow-hidden text-[9.5px] font-mono text-center">
                  <div className="grid grid-cols-3 bg-[#030509] text-slate-500 font-bold py-1.5 border-b border-slate-900 select-none">
                    <span>Input A</span>
                    <span>Input B</span>
                    <span>Output Y</span>
                  </div>
                  {[
                    { a: 0, b: 0 },
                    { a: 0, b: 1 },
                    { a: 1, b: 0 },
                    { a: 1, b: 1 }
                  ].map(row => {
                    const out = (): number => {
                      switch (selectedGate) {
                        case 'AND': return row.a && row.b;
                        case 'OR': return row.a || row.b;
                        case 'XOR': return row.a !== row.b ? 1 : 0;
                        case 'NAND': return !(row.a && row.b) ? 1 : 0;
                        case 'NOR': return !(row.a || row.b) ? 1 : 0;
                        case 'NOT': return !row.a ? 1 : 0;
                        case 'MUX': return inputSel ? row.b : row.a;
                        default: return 0;
                      }
                    };
                    return (
                      <div key={`${row.a}-${row.b}`} className="grid grid-cols-3 py-1 border-b border-slate-900/50 hover:bg-slate-900/20 text-slate-400">
                        <span>{row.a}</span>
                        <span>{selectedGate === 'NOT' ? '-' : row.b}</span>
                        <span className="text-slate-300 font-bold">{out()}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

          </div>
        )}

        {/* TAB 3: VERILOG HANDBOOK & TEMPLATES */}
        {activeTab === 'verilog_guide' && (
          <div className="max-w-4xl mx-auto flex flex-col md:flex-row gap-6 animate-fade-in">
            
            {/* Guide Handbook */}
            <div className="flex-1 flex flex-col gap-5">
              
              <div className="bg-[#080d19]/40 border border-slate-850 p-5 rounded-xl">
                <h3 className="text-xs font-bold text-slate-200 mb-2.5 flex items-center gap-1.5">
                  <BookOpen size={14} className="text-sky-400" /> Verilog Cheat Sheet
                </h3>
                
                <div className="space-y-4 text-[11px] text-slate-400 leading-relaxed font-sans">
                  <div>
                    <span className="font-mono text-sky-400 font-black block">1. Wires vs Registers</span>
                    <p className="mt-1">
                      Use <strong>wire</strong> for direct hardware traces (combinational logic connections, assign statements). Use <strong>reg</strong> for memory storage variables written inside procedural blocks like always.
                    </p>
                  </div>
                  
                  <div>
                    <span className="font-mono text-sky-400 font-black block">2. Continuous Assignment (assign)</span>
                    <p className="mt-1">
                      Continuous assignments model simple logic gate nets. They compute instantly. E.g., <code className="font-mono text-cyan-300 font-bold bg-slate-950 px-1 py-0.5 border border-slate-900 rounded">assign led[0] = sw[0] & sw[1];</code> models an AND gate connecting inputs directly to the LED.
                    </p>
                  </div>

                  <div>
                    <span className="font-mono text-sky-400 font-black block">3. Procedural Blocks (always)</span>
                    <p className="mt-1">
                      Triggered by sensitivity events (e.g. clock edges <code className="font-mono text-slate-300">posedge clk</code>). Used to describe register memory counters, shift registers, and sequential finite state machines.
                    </p>
                  </div>
                </div>
              </div>

              {/* Standards and Rules Checklist */}
              <div className="bg-slate-950/40 border border-slate-850 p-5 rounded-xl">
                <h3 className="text-xs font-bold text-slate-200 mb-2.5">Academic Standards Checklist</h3>
                <ul className="space-y-2 text-[10.5px] text-slate-400 list-disc list-inside font-sans">
                  <li>Keep module definitions clean and clear. Always name your design files after the module declaration name (e.g. <code className="font-mono text-slate-300">module top</code> goes in <code className="font-mono text-slate-300">top.v</code>).</li>
                  <li>Use non-blocking assignments (<code className="font-mono text-cyan-300">&lt;=</code>) for sequential logic registers to prevent hardware timing race conditions.</li>
                  <li>Always write testbenches with a clock stimulus toggler generator so you can inspect behavioral wave traces in the Waveform Viewer.</li>
                </ul>
              </div>

            </div>

            {/* Injected Code Templates List */}
            <div className="w-80 flex flex-col gap-3 shrink-0">
              <span className="text-[9px] text-slate-500 font-extrabold uppercase tracking-widest pl-1">Interactive Templates</span>
              
              <div className="flex flex-col gap-3">
                {HDL_TEMPLATES.map(tpl => (
                  <div 
                    key={tpl.name}
                    className="p-4 bg-[#080d19]/20 border border-slate-850 rounded-xl flex flex-col gap-2 hover:border-slate-700 transition-colors"
                  >
                    <div className="flex justify-between items-start">
                      <span className="text-[11px] font-bold text-slate-200 font-sans">{tpl.name}</span>
                      <FileCode size={13} className="text-indigo-400" />
                    </div>
                    <p className="text-[10px] text-slate-450 leading-relaxed font-sans">{tpl.description}</p>
                    
                    <button
                      onClick={() => handleInjectTemplate(tpl)}
                      className="mt-2 w-full py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 hover:shadow-[0_0_8px_rgba(6,182,212,0.3)] text-white text-[10px] font-bold uppercase tracking-wider cursor-pointer border-none flex items-center justify-center gap-1.5 transition-all"
                    >
                      <Code2 size={11} />
                      <span>Inject to Editor</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>

          </div>
        )}

        {/* TAB 4: TRUTH-TABLE QUIZZES */}
        {activeTab === 'challenges' && (
          <div className="max-w-xl mx-auto bg-[#080d19]/30 border border-slate-850 p-6 rounded-xl flex flex-col gap-5 animate-fade-in">
            <div className="flex justify-between items-center border-b border-slate-850 pb-3">
              <div className="flex flex-col">
                <span className="text-[8.5px] uppercase font-black tracking-widest text-indigo-400">Quiz Challenge {activeChallenge + 1} of {CHALLENGES.length}</span>
                <h3 className="text-xs font-bold text-slate-200 mt-1">{CHALLENGES[activeChallenge].title}</h3>
              </div>
              
              <div className="flex gap-1">
                {CHALLENGES.map((_, idx) => (
                  <button
                    key={idx}
                    onClick={() => { setActiveChallenge(idx); setChallengeAnswers({}); setChallengeStatus('idle'); }}
                    className={`w-6 h-6 rounded font-mono text-[10.5px] font-black cursor-pointer border flex items-center justify-center transition-colors ${activeChallenge === idx ? 'bg-indigo-500 border-indigo-400 text-white' : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-300'}`}
                  >
                    {idx + 1}
                  </button>
                ))}
              </div>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">{CHALLENGES[activeChallenge].prompt}</p>

            {/* Interactiv truth table form inputs */}
            <div className="border border-slate-900 rounded-lg overflow-hidden bg-slate-950/80">
              <div className="grid grid-cols-3 bg-[#030509] text-slate-550 font-bold font-mono py-2 text-[9.5px] text-center border-b border-slate-900 select-none">
                <span>Input A</span>
                <span>Input B</span>
                <span>Output Y (Fill in)</span>
              </div>

              {CHALLENGES[activeChallenge].inputs.map((row, idx) => {
                const answerKey = `ch_${activeChallenge}_row_${idx}`;
                return (
                  <div key={idx} className="grid grid-cols-3 py-2 border-b border-slate-900/50 text-slate-400 font-mono items-center text-center text-[10.5px]">
                    <span>{row.a}</span>
                    <span>{row.b}</span>
                    <div className="flex justify-center">
                      <input 
                        type="text" 
                        maxLength={1}
                        placeholder="?"
                        value={challengeAnswers[answerKey] || ''}
                        onChange={(e) => {
                          setChallengeAnswers(prev => ({
                            ...prev,
                            [answerKey]: e.target.value
                          }));
                          setChallengeStatus('idle');
                        }}
                        className="w-12 text-center bg-slate-900 border border-slate-800 focus:border-cyan-500 focus:outline-none rounded py-0.5 text-white font-extrabold"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Validation Feedback Status Block */}
            {challengeStatus === 'success' && (
              <div className="p-3.5 bg-emerald-950/20 border border-emerald-500/30 text-emerald-400 rounded-lg flex items-center gap-2.5 text-[11px] font-medium">
                <CheckCircle size={15} />
                <span>Perfect logic sequence! Your truth table parameters match standard behavioral specifications.</span>
              </div>
            )}

            {challengeStatus === 'fail' && (
              <div className="p-3.5 bg-rose-950/20 border border-rose-500/30 text-rose-400 rounded-lg flex items-center gap-2.5 text-[11px] font-medium">
                <XCircle size={15} />
                <span>Incorrect output trace. Review truth gate specifications and try again.</span>
              </div>
            )}

            {/* Submit / Reset Action Buttons */}
            <div className="flex justify-end gap-2.5 mt-2">
              <button 
                onClick={() => { setChallengeAnswers({}); setChallengeStatus('idle'); }}
                className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 text-[10.5px] font-extrabold uppercase rounded-lg border border-slate-800 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RotateCcw size={12} />
                Reset
              </button>
              
              <button 
                onClick={handleCheckChallenge}
                className="px-4 py-1.5 bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white text-[10.5px] font-bold uppercase rounded-lg border-none flex items-center gap-1.5 transition-all cursor-pointer hover:shadow-[0_0_10px_rgba(6,182,212,0.2)] active:scale-95"
              >
                <Check size={12} />
                Verify Answers
              </button>
            </div>

          </div>
        )}

      </div>

    </div>
  );
};
export default LabAcademy;

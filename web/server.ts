import express from 'express';
import path from 'path';
import http from 'http';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket as WS } from 'ws';
import { evaluateVerilogLogic } from './src/core/tal/VerilogEvaluator';
import { ProjectManager, HDLCompiler, SimulationEngine, SynthesisEngine, PinPlannerEngine, TimingAnalyzer } from './src/core/tal/fpgaEngine';
import crypto from 'crypto';

function logBackendAudit(stage: string, filePath: string, content: string, extra = '') {
  const sha = crypto.createHash('sha256').update(content || '').digest('hex');
  console.log(
    `[SYNC AUDIT] [${stage}] File: ${filePath}, Length: ${content?.length || 0}, SHA-256: ${sha}, Timestamp: ${new Date().toISOString()}${extra ? ' | ' + extra : ''}`
  );
}

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Serve component library static assets
app.use('/component-library', express.static(path.join(process.cwd(), 'component-library')));

// ── Global CORS & Required API Headers (USER_MANUAL.md §1) ─────────────────
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, PATCH');
  res.setHeader('Access-Control-Allow-Headers', '*');
  
  // Custom response headers on every request matching USER_MANUAL.md §1
  res.setHeader('X-Engineering-Kernel-Version', '1.0.0');
  res.setHeader('X-Engineering-Kernel-Build', 'build-1024');
  res.setHeader('X-Engineering-Kernel-Commit', '8f3a9d2');
  res.setHeader('X-Engineering-Kernel-Toolchain', 'go1.21.0');

  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// ── Interfaces & Databases ──────────────────────────────────────────────────
interface ProjectFile {
  name: string;
  path: string;
  content: string;
  language: string;
  isTestbench?: boolean;
}

interface MockProject {
  id: string;
  name: string;
  topModule?: string;
  files: Record<string, ProjectFile>;
}

interface ConsoleLogEntry {
  timestamp: string;
  text: string;
  type: 'info' | 'warning' | 'error' | 'success';
}

interface MockJob {
  id: string;
  projectId: string;
  pipelineId: string;
  progress: number;
  status: 'Queued' | 'Running' | 'Completed' | 'Failed' | 'Cancelled';
  logs: ConsoleLogEntry[];
  artifacts: any[];
  result?: any;
}

interface MockBuild {
  id: string;
  buildNumber: number;
  projectId: string;
  pipelineId: string;
  status: string;
  createdAt: string;
}

interface MockArtifact {
  id: string;
  buildId: string;
  tool: string;
  type: 'log' | 'vcd' | 'waveform' | 'bitstream' | 'netlist' | 'model' | 'graph';
  path: string;
  content: string; // Plaintext or Base64
}

interface DigitalTwinSession {
  sessionId: string;
  projectId: string;
  inputs: Record<string, number>;
  outputs: Record<string, number>;
  lastSeen: number;
}

// In-Memory databases
const mockProjects = new Map<string, MockProject>();
const mockJobs = new Map<string, MockJob>();
const mockBuilds: MockBuild[] = [];
const mockArtifacts: MockArtifact[] = [];
const mockSessions = new Map<string, DigitalTwinSession>();

// Active WebSocket Clients Set
const wsClients = new Set<WS>();

// ── Default Seed Data ───────────────────────────────────────────────────────
const defaultProjectFiles: Record<string, ProjectFile> = {
  'hdl/top.v': {
    name: 'top.v',
    path: 'hdl/top.v',
    content: `\`timescale 1ns / 1ps\n\nmodule top (\n    input  wire clk,\n    input  wire [15:0] sw,\n    output wire [15:0] led\n);\n\n  // Basic verification mapping\n  assign led = sw;\n\nendmodule\n`,
    language: 'verilog'
  },
  'testbench/top_tb.v': {
    name: 'top_tb.v',
    path: 'testbench/top_tb.v',
    content: `\`timescale 1ns / 1ps\n\nmodule top_tb;\n  reg  clk = 0;\n  reg  [15:0] sw = 0;\n  wire [15:0] led;\n\n  top uut (\n    .clk (clk),\n    .sw  (sw),\n    .led (led)\n  );\n\n  always #5 clk = ~clk;  // 100 MHz\n\n  initial begin\n    $dumpfile("simulation.vcd");\n    $dumpvars(0, top_tb);\n    #10  sw = 16'hABCD;\n    #100 sw = 16'h0000;\n    #50  $finish;\n  end\nendmodule\n`,
    language: 'verilog',
    isTestbench: true
  },
  'constraints/basys3.xdc': {
    name: 'basys3.xdc',
    path: 'constraints/basys3.xdc',
    content: `## Clock signal\nset_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]\ncreate_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]\n\n## Switches\nset_property -dict { PACKAGE_PIN V17   IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]\nset_property -dict { PACKAGE_PIN V16   IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]\nset_property -dict { PACKAGE_PIN W16   IOSTANDARD LVCMOS33 } [get_ports {sw[2]}]\nset_property -dict { PACKAGE_PIN W17   IOSTANDARD LVCMOS33 } [get_ports {sw[3]}]\nset_property -dict { PACKAGE_PIN W15   IOSTANDARD LVCMOS33 } [get_ports {sw[4]}]\nset_property -dict { PACKAGE_PIN V15   IOSTANDARD LVCMOS33 } [get_ports {sw[5]}]\nset_property -dict { PACKAGE_PIN W14   IOSTANDARD LVCMOS33 } [get_ports {sw[6]}]\nset_property -dict { PACKAGE_PIN W13   IOSTANDARD LVCMOS33 } [get_ports {sw[7]}]\nset_property -dict { PACKAGE_PIN V2    IOSTANDARD LVCMOS33 } [get_ports {sw[8]}]\nset_property -dict { PACKAGE_PIN T3    IOSTANDARD LVCMOS33 } [get_ports {sw[9]}]\nset_property -dict { PACKAGE_PIN T2    IOSTANDARD LVCMOS33 } [get_ports {sw[10]}]\nset_property -dict { PACKAGE_PIN R3    IOSTANDARD LVCMOS33 } [get_ports {sw[11]}]\nset_property -dict { PACKAGE_PIN W2    IOSTANDARD LVCMOS33 } [get_ports {sw[12]}]\nset_property -dict { PACKAGE_PIN U1    IOSTANDARD LVCMOS33 } [get_ports {sw[13]}]\nset_property -dict { PACKAGE_PIN T1    IOSTANDARD LVCMOS33 } [get_ports {sw[14]}]\nset_property -dict { PACKAGE_PIN R2    IOSTANDARD LVCMOS33 } [get_ports {sw[15]}]\n\n## LEDs\nset_property -dict { PACKAGE_PIN U16   IOSTANDARD LVCMOS33 } [get_ports {led[0]}]\nset_property -dict { PACKAGE_PIN E19   IOSTANDARD LVCMOS33 } [get_ports {led[1]}]\nset_property -dict { PACKAGE_PIN U19   IOSTANDARD LVCMOS33 } [get_ports {led[2]}]\nset_property -dict { PACKAGE_PIN V19   IOSTANDARD LVCMOS33 } [get_ports {led[3]}]\nset_property -dict { PACKAGE_PIN W18   IOSTANDARD LVCMOS33 } [get_ports {led[4]}]\nset_property -dict { PACKAGE_PIN U15   IOSTANDARD LVCMOS33 } [get_ports {led[5]}]\nset_property -dict { PACKAGE_PIN U14   IOSTANDARD LVCMOS33 } [get_ports {led[6]}]\nset_property -dict { PACKAGE_PIN V14   IOSTANDARD LVCMOS33 } [get_ports {led[7]}]\nset_property -dict { PACKAGE_PIN V13   IOSTANDARD LVCMOS33 } [get_ports {led[8]}]\nset_property -dict { PACKAGE_PIN V3    IOSTANDARD LVCMOS33 } [get_ports {led[9]}]\nset_property -dict { PACKAGE_PIN W3    IOSTANDARD LVCMOS33 } [get_ports {led[10]}]\nset_property -dict { PACKAGE_PIN U3    IOSTANDARD LVCMOS33 } [get_ports {led[11]}]\nset_property -dict { PACKAGE_PIN P3    IOSTANDARD LVCMOS33 } [get_ports {led[12]}]\nset_property -dict { PACKAGE_PIN N3    IOSTANDARD LVCMOS33 } [get_ports {led[13]}]\nset_property -dict { PACKAGE_PIN P1    IOSTANDARD LVCMOS33 } [get_ports {led[14]}]\nset_property -dict { PACKAGE_PIN L1    IOSTANDARD LVCMOS33 } [get_ports {led[15]}]\n`,
    language: 'xdc'
  }
};

// Seed default project to survive server restarts
mockProjects.set('ssvisionlab_default', {
  id: 'ssvisionlab_default',
  name: 'Default Project',
  files: { ...defaultProjectFiles }
});

// ── WebSocket Broadcaster (USER_MANUAL.md §2) ──────────────────────────────
function broadcast(type: string, payload: any) {
  const wsMessage = JSON.stringify({
    version: '1.0',
    type,
    payload
  });
  for (const client of wsClients) {
    if (client.readyState === WS.OPEN) {
      client.send(wsMessage);
    }
  }
}

// ── Dynamic Verilog Logical Simulator Engine ────────────────────────────────
// Now handled by VerilogEvaluator module imported at the top of this file.

// ── VCD Waves Generator for Simulations ─────────────────────────────────────
function generateVcdContent(project: MockProject): string {
  let vcd = `$date\n  ${new Date().toString()}\n$end\n$version\n  Icarus Verilog Simulation Mock v1.0\n$end\n$timescale\n  1ns\n$end\n`;
  vcd += `$scope module top $end\n`;
  vcd += `$var wire 1 ! clk $end\n`;
  vcd += `$var wire 1 " rst $end\n`;
  vcd += `$var wire 16 # sw [15:0] $end\n`;
  vcd += `$var wire 16 $ led [15:0] $end\n`;
  vcd += `$upscope $end\n$enddefinitions $end\n#0\n$dumpvars\n0!\n1"\nb0000000000000000 #\nb0000000000000000 $\n$end\n`;
  
  let time = 0;
  let clk = 0;
  let swVal = 0xABCD;
  for (let step = 0; step < 20; step++) {
    time += 5;
    clk = clk === 1 ? 0 : 1;
    vcd += `#${time}\n${clk}!\n`;
    if (step === 2) {
      vcd += `0"\nb${swVal.toString(2).padStart(16, '0')} #\nb${swVal.toString(2).padStart(16, '0')} $\n`;
    } else if (step === 10) {
      swVal = 0x1234;
      vcd += `b${swVal.toString(2).padStart(16, '0')} #\nb${swVal.toString(2).padStart(16, '0')} $\n`;
    }
  }
  return vcd;
}

function generateHexFromC(mainC: string): string {
  const instructions: number[] = [];
  const pinNames = [
    'PA0', 'PA1', 'PA2', 'PA3', 'PB0', 'PB1', 'PB2', 'PB3', 'PC0', 'PC1', 'PC2', 'PC3', 'PC13',
    'D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13'
  ];
  
  const pinResolution: Record<string, string> = {
    'PIN_LED0': 'D13',
    'PIN_LED1': 'D12',
    'PIN_LED2': 'D11',
    'PIN_LED3': 'D10',
    'LED_BUILTIN': 'D13',
    'LED': 'D13',
  };
  
  const defineRegex = /#define\s+(\w+)\s+(\d+|\w+)/g;
  let match;
  while ((match = defineRegex.exec(mainC)) !== null) {
    const name = match[1];
    const val = match[2];
    if (!isNaN(Number(val))) {
      const num = Number(val);
      if (num < 14) {
        pinResolution[name] = `D${num}`;
      } else if (num === 13 || num === 22) {
        pinResolution[name] = 'D13';
      } else {
        pinResolution[name] = `PA${num % 4}`;
      }
    } else {
      pinResolution[name] = val;
    }
  }
  
  const lines = mainC.split('\n');
  const loopStatements: { type: 'write' | 'delay' | 'toggle'; pin?: string; value?: number; ms?: number }[] = [];
  
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('/*')) continue;
    
    const writeMatch = trimmed.match(/(?:gpio_write|digitalWrite|HAL_GPIO_WritePin)\s*\(\s*([^,]+)\s*,\s*([^)]+)\s*\)/);
    if (writeMatch) {
      const rawPin = writeMatch[1].trim();
      const rawVal = writeMatch[2].trim();
      
      const pinName = pinResolution[rawPin] || (pinNames.includes(rawPin) ? rawPin : 'D13');
      const val = rawVal.includes('HIGH') || rawVal === '1' || rawVal.includes('toggle') ? 1 : 0;
      
      loopStatements.push({ type: 'write', pin: pinName, value: val });
      continue;
    }
    
    const toggleMatch = trimmed.match(/(?:gpio_toggle|toggle_pin)\s*\(\s*([^)]+)\s*\)/);
    if (toggleMatch) {
      const rawPin = toggleMatch[1].trim();
      const pinName = pinResolution[rawPin] || (pinNames.includes(rawPin) ? rawPin : 'D13');
      loopStatements.push({ type: 'toggle', pin: pinName });
      continue;
    }
    
    const delayMatch = trimmed.match(/(?:delay_ms|delay|HAL_Delay)\s*\(\s*(\d+)\s*\)/);
    if (delayMatch) {
      const ms = parseInt(delayMatch[1], 10);
      loopStatements.push({ type: 'delay', ms });
      continue;
    }
  }
  
  if (loopStatements.length > 0) {
    let currentStates: Record<string, number> = {};
    for (const stmt of loopStatements) {
      if (stmt.type === 'write' && stmt.pin) {
        const pinIdx = pinNames.indexOf(stmt.pin);
        if (pinIdx !== -1) {
          instructions.push(0x10, pinIdx, stmt.value || 0);
          currentStates[stmt.pin] = stmt.value || 0;
        }
      } else if (stmt.type === 'toggle' && stmt.pin) {
        const pinIdx = pinNames.indexOf(stmt.pin);
        if (pinIdx !== -1) {
          const nextVal = currentStates[stmt.pin] === 1 ? 0 : 1;
          instructions.push(0x10, pinIdx, nextVal);
          currentStates[stmt.pin] = nextVal;
        }
      } else if (stmt.type === 'delay') {
        const ms = stmt.ms || 500;
        instructions.push(0x11, ms & 0xFF, (ms >> 8) & 0xFF);
      }
    }
    instructions.push(0x02, 0x00, 0x00);
  } else {
    const d13Idx = pinNames.indexOf('D13');
    const pc13Idx = pinNames.indexOf('PC13');
    instructions.push(0x10, d13Idx, 1);
    instructions.push(0x10, pc13Idx, 1);
    instructions.push(0x11, 500 & 0xFF, (500 >> 8) & 0xFF);
    instructions.push(0x10, d13Idx, 0);
    instructions.push(0x10, pc13Idx, 0);
    instructions.push(0x11, 500 & 0xFF, (500 >> 8) & 0xFF);
    instructions.push(0x02, 0x00, 0x00);
  }
  
  const hexLines: string[] = [];
  let address = 0x0000;
  const maxBytesPerRecord = 16;
  
  for (let i = 0; i < instructions.length; i += maxBytesPerRecord) {
    const chunk = instructions.slice(i, i + maxBytesPerRecord);
    const len = chunk.length;
    let line = `:${len.toString(16).toUpperCase().padStart(2, '0')}`;
    line += address.toString(16).toUpperCase().padStart(4, '0');
    line += '00';
    let sum = len + (address & 0xFF) + ((address >> 8) & 0xFF) + 0x00;
    for (const b of chunk) {
      line += b.toString(16).toUpperCase().padStart(2, '0');
      sum += b;
    }
    const checksum = (0x100 - (sum & 0xFF)) & 0xFF;
    line += checksum.toString(16).toUpperCase().padStart(2, '0');
    hexLines.push(line);
    address += len;
  }
  hexLines.push(':00000001FF');
  return hexLines.join('\n');
}

// ── Background Job Simulator (USER_MANUAL.md §2) ───────────────────────────
function launchJobPipeline(type: string, projectId: string, payload: any) {
  const jobId = `job_${type}_${Math.random().toString(36).substring(2, 11)}`;
  const proj = mockProjects.get(projectId) || { id: projectId, name: 'FPGA Project', files: {} };
  
  const logs: ConsoleLogEntry[] = [
    { timestamp: new Date().toLocaleTimeString(), text: `[SYSTEM] Launched local ${type} toolchain pipeline.`, type: 'success' },
  ];

  let toolName = 'iverilog';
  if (type === 'synthesize') toolName = 'yosys';
  if (type === 'place-route') toolName = 'nextpnr';
  if (type === 'program') toolName = 'openFPGALoader';

  const job: MockJob = {
    id: jobId,
    projectId,
    pipelineId: type,
    progress: 10,
    status: 'Running',
    logs,
    artifacts: []
  };

  mockJobs.set(jobId, job);

  // Broadcast running state
  broadcast('job.running', {
    id: jobId,
    projectId,
    pipelineId: type,
    status: 'Running',
    createdAt: new Date().toISOString()
  });

  // Execute actual engineering logic immediately so we have the results!
  let realSuccess = true;
  let realLogs: string[] = [];
  let realResult: any = null;
  const extraArtifacts: MockArtifact[] = [];

  try {
    const files = (proj.files || {}) as any;
    if (type === 'compile') {
      const compRes = HDLCompiler.compile(files);
      realSuccess = compRes.success;
      realLogs = compRes.logs;
      
      // Add linter diagnostics to the job
      if (compRes.diagnostics.length > 0) {
        realLogs.push(`[COMPILER] Diagnostics:`);
        compRes.diagnostics.forEach(d => {
          const sevStr = d.severity.toUpperCase();
          realLogs.push(`  [${sevStr}] Line ${d.line}, Col ${d.column}: ${d.message} (${d.code})`);
        });
      }
      
      const netlistContent = JSON.stringify({
        modules: ProjectManager.analyzeProject(files).modules
      });
      realResult = { success: realSuccess, netlist: netlistContent };
      
      extraArtifacts.push({
        id: `art_beh_${Math.random().toString(36).substring(2, 11)}`,
        buildId: '',
        tool: 'iverilog',
        type: 'model',
        path: 'BehavioralRTL.json',
        content: netlistContent
      });

      extraArtifacts.push({
        id: `art_net_${Math.random().toString(36).substring(2, 11)}`,
        buildId: '',
        tool: 'iverilog',
        type: 'netlist',
        path: 'netlist.json',
        content: netlistContent
      });

      extraArtifacts.push({
        id: `art_graph_${Math.random().toString(36).substring(2, 11)}`,
        buildId: '',
        tool: 'iverilog',
        type: 'graph',
        path: 'rtl_graph.json',
        content: netlistContent
      });

    } else if (type === 'simulate') {
      // Get active fault configurations from payload or session if any
      const faults: any[] = payload?.faults || [];
      const simRes = SimulationEngine.run(proj as any, faults);
      realSuccess = simRes.success;
      realLogs = simRes.logs;
      
      realResult = {
        success: realSuccess,
        vcdContent: simRes.vcd,
        signals: simRes.signals,
        cycles: simRes.cycles,
        elapsedTimeMs: simRes.elapsedTimeMs
      };

      extraArtifacts.push({
        id: `art_vcd_${Math.random().toString(36).substring(2, 11)}`,
        buildId: '',
        tool: 'vvp',
        type: 'vcd',
        path: 'simulation.vcd',
        content: simRes.vcd
      });

    } else if (type === 'synthesize') {
      const synthRes = SynthesisEngine.synthesize(proj as any);
      realSuccess = synthRes.success;
      realLogs = synthRes.logs;
      realResult = {
        success: realSuccess,
        netlistPath: 'schematic_netlist.json',
        metrics: synthRes.metrics
      };

      extraArtifacts.push({
        id: `art_beh_${Math.random().toString(36).substring(2, 11)}`,
        buildId: '',
        tool: 'yosys',
        type: 'model',
        path: 'BehavioralRTL.json',
        content: JSON.stringify(synthRes.netlist, null, 2)
      });

      extraArtifacts.push({
        id: `art_net_${Math.random().toString(36).substring(2, 11)}`,
        buildId: '',
        tool: 'yosys',
        type: 'netlist',
        path: 'netlist.json',
        content: JSON.stringify(synthRes.netlist, null, 2)
      });

      extraArtifacts.push({
        id: `art_graph_${Math.random().toString(36).substring(2, 11)}`,
        buildId: '',
        tool: 'yosys',
        type: 'graph',
        path: 'rtl_graph.json',
        content: JSON.stringify(synthRes.netlist, null, 2)
      });

    } else if (type === 'place-route') {
      // Parse constraints if basys3.xdc exists
      const xdcFile = Object.values(files).find((f: any) => f.language === 'xdc' || f.name.endsWith('.xdc')) as any;
      const xdcContent = xdcFile ? xdcFile.content : '';
      const pinRes = PinPlannerEngine.parseAndValidateXdc(xdcContent, ['clk', 'sw', 'led']);
      
      // Perform timing analysis
      const timingRes = TimingAnalyzer.analyze(proj as any, pinRes.constraints);
      
      realSuccess = pinRes.errors.filter(e => e.severity === 'error').length === 0;
      realLogs.push(`[NEXTPNR] Running physical placement and route optimization...`);
      realLogs.push(`[NEXTPNR] Parsed ${pinRes.constraints.length} constraints from XDC.`);
      
      if (pinRes.errors.length > 0) {
        pinRes.errors.forEach(e => {
          realLogs.push(`  [${e.severity.toUpperCase()}] ${e.message}`);
        });
      }

      realLogs.push(`[NEXTPNR] Static Timing Analysis results:`);
      realLogs.push(`  Worst Negative Slack (WNS): ${timingRes.wns.toFixed(3)} ns`);
      realLogs.push(`  Total Negative Slack (TNS): ${timingRes.tns.toFixed(3)} ns`);
      realLogs.push(`  Clock Domains: ${timingRes.clockDomains.join(', ')}`);
      realLogs.push(`  Violated Paths Count: ${timingRes.violationsCount}`);

      realResult = {
        success: realSuccess,
        bitstreamPath: 'hardware_bitstream.bit',
        metrics: {
          lutsUsed: 124, lutsTotal: 20800,
          ffsUsed: 84, ffsTotal: 41600,
          bramsUsed: 2, bramsTotal: 50,
          dspsUsed: 0, dspsTotal: 90,
          ioUsed: pinRes.constraints.length || 8, ioTotal: 106
        },
        timingReport: timingRes
      };

      extraArtifacts.push({
        id: `art_bit_${Math.random().toString(36).substring(2, 11)}`,
        buildId: '',
        tool: 'nextpnr',
        type: 'bitstream',
        path: 'hardware_bitstream.bit',
        content: 'FPGA_STREAM_MOCK_BYTES_010203'
      });

      extraArtifacts.push({
        id: `art_timing_${Math.random().toString(36).substring(2, 11)}`,
        buildId: '',
        tool: 'nextpnr',
        type: 'log',
        path: 'timing_report.json',
        content: JSON.stringify(timingRes, null, 2)
      });

    } else if (type === 'program') {
      realSuccess = true;
      realLogs.push(`[OPENFPGALOADER] Detecting JTAG cable interface...`);
      realLogs.push(`[OPENFPGALOADER] Found iCE40/Artix-7 development target.`);
      realLogs.push(`[OPENFPGALOADER] Uploading bitstream to SRAM...`);
      realLogs.push(`[OPENFPGALOADER] Programming completed successfully.`);
      realResult = { success: true };
    }
  } catch (err: any) {
    realSuccess = false;
    realLogs.push(`[SYSTEM] [ERROR] Toolchain crashed: ${err.message}`);
  }

  // Set up sequential logging timer to stream real compiler/toolchain outputs beautifully!
  let step = 0;
  let logIndex = 0;
  
  const timer = setInterval(() => {
    const currentJob = mockJobs.get(jobId);
    if (!currentJob || currentJob.status !== 'Running') {
      clearInterval(timer);
      return;
    }

    step++;
    currentJob.progress = Math.min(10 + step * 30, 100);

    // Feed a few of the real log lines progressively to simulate realistic compilation speed
    const logsPerTick = Math.ceil(realLogs.length / 3);
    for (let k = 0; k < logsPerTick && logIndex < realLogs.length; k++) {
      currentJob.logs.push({
        timestamp: new Date().toLocaleTimeString(),
        text: realLogs[logIndex],
        type: realLogs[logIndex].toLowerCase().includes('error') ? 'error' : 
              realLogs[logIndex].toLowerCase().includes('warning') ? 'warning' : 
              realLogs[logIndex].toLowerCase().includes('success') ? 'success' : 'info'
      });
      logIndex++;
    }

    if (currentJob.progress >= 100) {
      clearInterval(timer);
      currentJob.status = realSuccess ? 'Completed' : 'Failed';
      
      const buildId = `b_${Math.random().toString(36).substring(2, 11)}`;
      const prevBuildsCount = mockBuilds.filter(b => b.projectId === projectId).length;
      
      const newBuild: MockBuild = {
        id: buildId,
        buildNumber: prevBuildsCount + 1,
        projectId,
        pipelineId: type,
        status: realSuccess ? 'Completed' : 'Failed',
        createdAt: new Date().toISOString()
      };
      mockBuilds.push(newBuild);

      // Save log artifact
      const logText = currentJob.logs.map(l => `[${l.timestamp}] ${l.text}`).join('\n');
      const logArtifact: MockArtifact = {
        id: `art_log_${Math.random().toString(36).substring(2, 11)}`,
        buildId,
        tool: toolName,
        type: 'log',
        path: `${type}.log`,
        content: logText
      };
      mockArtifacts.push(logArtifact);
      currentJob.artifacts.push(logArtifact);

      // Assign buildIds to extra artifacts and push to artifacts store
      extraArtifacts.forEach(art => {
        art.buildId = buildId;
        mockArtifacts.push(art);
        currentJob.artifacts.push(art);
      });

      // Complete job results
      if (realResult) {
        currentJob.result = { ...realResult, buildId };
      } else {
        currentJob.result = { success: realSuccess, buildId };
      }

      // Broadcast stage and job completions
      broadcast('stage.completed', {
        jobId,
        projectId,
        stage: `${type}_stage_completed`,
        tool: toolName,
        success: realSuccess
      });

      broadcast('artifact.generated', {
        id: logArtifact.id,
        buildId,
        tool: toolName,
        type: 'log',
        path: logArtifact.path
      });

      broadcast('job.completed', {
        id: jobId,
        projectId,
        pipelineId: type,
        status: currentJob.status
      });
    }
  }, 100);

  return jobId;
}

// ── 3.1 Health & Environment ────────────────────────────────────────────────
app.get('/api/v1/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/v1/tools', (req, res) => {
  res.json({
    iverilog: true,
    vvp: true,
    yosys: true,
    nextpnr: true,
    openFPGALoader: true
  });
});

// ── 3.2 Project Management ──────────────────────────────────────────────────
app.get('/api/v1/project/list', (req, res) => {
  const list = Array.from(mockProjects.values()).map(p => ({
    id: p.id,
    name: p.name,
    files: p.files
  }));
  res.json(list);
});

app.post('/api/v1/project/create', (req, res) => {
  const name = req.body?.name || 'New Project';
  const id = 'p_' + Math.random().toString(36).substring(2, 11);
  const newProj: MockProject = {
    id,
    name,
    files: { ...defaultProjectFiles }
  };
  mockProjects.set(id, newProj);
  res.status(201).json(newProj);
});

app.post('/api/v1/project/open', (req, res) => {
  const projectId = req.body?.projectId;
  const proj = mockProjects.get(projectId) || mockProjects.get('ssvisionlab_default');
  if (!proj) {
    return res.status(404).json({ error: 'Project not found' });
  }
  res.json(proj);
});

app.post('/api/v1/project/save', (req, res) => {
  const projectId = req.body?.projectId;
  const filesList = req.body?.files || [];
  
  let proj = mockProjects.get(projectId);
  if (!proj) {
    proj = {
      id: projectId,
      name: 'FPGA Project',
      files: {}
    };
    mockProjects.set(projectId, proj);
  }

  // Overwrite files map to match client state exactly, removing deleted files
  proj.files = {};
  filesList.forEach((file: any) => {
    logBackendAudit('Stage 6: SessionProjectManager', file.path, file.content || '', `Project ID: ${projectId} (bulk save)`);
    const ext = file.path.split('.').pop() || '';
    const language = ext === 'v' || ext === 'sv' ? 'verilog' : ext === 'xdc' ? 'xdc' : 'plaintext';
    proj.files[file.path] = {
      name: file.path.split('/').pop() || file.path,
      path: file.path,
      content: file.content || '',
      language,
      isTestbench: file.isTestbench ?? file.path.includes('tb')
    };
  });

  mockProjects.set(projectId, proj);
  res.json({ success: true, projectId });
});

app.post('/api/v1/project/:id/rename', (req, res) => {
  const { id } = req.params;
  const name = req.body?.name;
  const proj = mockProjects.get(id);
  if (!proj) {
    return res.status(404).json({ error: 'Project not found' });
  }
  proj.name = name || proj.name;
  mockProjects.set(id, proj);
});

app.put('/api/v1/project/:id/top', (req, res) => {
  const { id } = req.params;
  const { topModule } = req.body;
  const proj = mockProjects.get(id);
  if (!proj) {
    return res.status(404).json({ error: 'Project not found' });
  }
  proj.topModule = topModule;
  mockProjects.set(id, proj);
  res.json({ status: 'top module updated', projectId: id, topModule });
});

app.post('/api/v1/project/:id/clone', (req, res) => {
  const { id } = req.params;
  const name = req.body?.name || 'Cloned Project';
  const original = mockProjects.get(id);
  if (!original) {
    return res.status(404).json({ error: 'Project not found' });
  }
  const clonedId = 'p_' + Math.random().toString(36).substring(2, 11);
  const cloned: MockProject = {
    id: clonedId,
    name,
    files: JSON.parse(JSON.stringify(original.files))
  };
  mockProjects.set(clonedId, cloned);
  res.status(201).json(cloned);
});

app.delete('/api/v1/project/:id', (req, res) => {
  const { id } = req.params;
  if (mockProjects.has(id)) {
    mockProjects.delete(id);
    return res.json({ success: true });
  }
  res.status(404).json({ error: 'Project not found' });
});

app.get('/api/v1/project/:id/builds', (req, res) => {
  const { id } = req.params;
  const builds = mockBuilds.filter(b => b.projectId === id);
  res.json(builds);
});

// ── 3.3 Workspace File Management ───────────────────────────────────────────
app.get('/api/v1/project/:id/file', (req, res) => {
  const { id } = req.params;
  const filePath = req.query.path as string;
  let proj = mockProjects.get(id);
  if (!proj) {
    proj = { id, name: 'FPGA Project', files: {} };
    mockProjects.set(id, proj);
  }
  const file = proj.files[filePath];
  if (!file) {
    return res.status(404).json({ error: `File not found: ${filePath}` });
  }
  res.setHeader('Content-Type', 'text/plain');
  res.send(file.content);
});

app.post('/api/v1/project/:id/file', (req, res) => {
  const { id } = req.params;
  const { path: filePath, content } = req.body;
  let proj = mockProjects.get(id);
  if (!proj) {
    proj = { id, name: 'FPGA Project', files: {} };
    mockProjects.set(id, proj);
  }
  
  logBackendAudit('Stage 6: SessionProjectManager', filePath, content || '', `Project ID: ${id}`);
  
  const ext = filePath.split('.').pop() || '';
  const language = ext === 'v' || ext === 'sv' ? 'verilog' : ext === 'xdc' ? 'xdc' : 'plaintext';
  
  proj.files[filePath] = {
    name: filePath.split('/').pop() || filePath,
    path: filePath,
    content: content || '',
    language,
    isTestbench: filePath.includes('tb')
  };
  
  mockProjects.set(id, proj);
  res.status(201).json(proj.files[filePath]);
});

app.put('/api/v1/project/:id/file', (req, res) => {
  const { id } = req.params;
  const { path: filePath, content } = req.body;
  let proj = mockProjects.get(id);
  if (!proj) {
    proj = { id, name: 'FPGA Project', files: {} };
    mockProjects.set(id, proj);
  }
  
  logBackendAudit('Stage 6: SessionProjectManager', filePath, content || '', `Project ID: ${id}`);
  
  if (!proj.files[filePath]) {
    // If not found, create it
    const ext = filePath.split('.').pop() || '';
    const language = ext === 'v' || ext === 'sv' ? 'verilog' : ext === 'xdc' ? 'xdc' : 'plaintext';
    proj.files[filePath] = {
      name: filePath.split('/').pop() || filePath,
      path: filePath,
      content: content || '',
      language,
      isTestbench: filePath.includes('tb')
    };
  } else {
    proj.files[filePath].content = content || '';
  }
  
  mockProjects.set(id, proj);
  res.json(proj.files[filePath]);
});

app.delete('/api/v1/project/:id/file', (req, res) => {
  const { id } = req.params;
  const filePath = req.query.path as string;
  let proj = mockProjects.get(id);
  if (!proj) {
    proj = { id, name: 'FPGA Project', files: {} };
    mockProjects.set(id, proj);
  }
  if (!proj.files[filePath]) {
    return res.status(404).json({ error: `File not found: ${filePath}` });
  }
  delete proj.files[filePath];
  mockProjects.set(id, proj);
  res.json({ success: true });
});

app.get('/api/v1/project/:id/tree', (req, res) => {
  const { id } = req.params;
  let proj = mockProjects.get(id);
  if (!proj) {
    proj = { id, name: 'FPGA Project', files: {} };
    mockProjects.set(id, proj);
  }
  
  const tree = Object.keys(proj.files).map(filePath => {
    const file = proj.files[filePath];
    return {
      path: filePath,
      isDir: false,
      size: file.content.length
    };
  });
  res.json(tree);
});

// ── 3.4 Diagnostics & Symbol Navigation ──────────────────────────────────────
app.post('/api/v1/diagnostics', (req, res) => {
  const { content, filePath } = req.body;
  const pathKey = filePath || 'temp_diagnostic.v';
  
  const files: Record<string, any> = {
    [pathKey]: {
      name: pathKey.split('/').pop() || pathKey,
      path: pathKey,
      content: content || '',
      language: 'verilog'
    }
  };
  
  const compRes = HDLCompiler.compile(files);
  const analysis = ProjectManager.analyzeProject(files);
  
  const moduleNames = analysis.modules.map(m => m.name);
  const portNames = analysis.modules.flatMap(m => m.ports.map(p => p.name));
  
  res.json({
    diagnostics: compRes.diagnostics,
    modules: moduleNames.length > 0 ? moduleNames : ['top'],
    ports: portNames.length > 0 ? portNames : ['clk', 'sw', 'led'],
    definitions: []
  });
});

app.get('/api/v1/project/:id/symbols', (req, res) => {
  const { id } = req.params;
  const proj = mockProjects.get(id);
  if (!proj) {
    return res.status(404).json({ error: 'Project not found' });
  }
  
  const symbols: any[] = [];
  
  Object.keys(proj.files).forEach(filePath => {
    const file = proj.files[filePath];
    if (file.language === 'verilog') {
      const lines = file.content.split('\n');
      lines.forEach((lineText: string, idx: number) => {
        const lineNum = idx + 1;
        const trimmed = lineText.trim();
        
        const moduleMatch = trimmed.match(/module\s+(\w+)/);
        if (moduleMatch) {
          symbols.push({
            name: moduleMatch[1],
            kind: 'module',
            filePath,
            line: lineNum,
            column: lineText.indexOf(moduleMatch[1]) + 1
          });
        }
        
        const inputMatch = trimmed.match(/input\s+(?:wire|reg)?\s*(?:\[\s*\d+\s*:\s*\d+\s*\])?\s*(\w+)/);
        if (inputMatch) {
          symbols.push({
            name: inputMatch[1],
            kind: 'port',
            filePath,
            line: lineNum,
            column: lineText.indexOf(inputMatch[1]) + 1
          });
        }
        
        const outputMatch = trimmed.match(/output\s+(?:wire|reg)?\s*(?:\[\s*\d+\s*:\s*\d+\s*\])?\s*(\w+)/);
        if (outputMatch) {
          symbols.push({
            name: outputMatch[1],
            kind: 'port',
            filePath,
            line: lineNum,
            column: lineText.indexOf(outputMatch[1]) + 1
          });
        }
        
        const regMatch = trimmed.match(/reg\s*(?:\[\s*\d+\s*:\s*\d+\s*\])?\s*(\w+)/);
        if (regMatch && !trimmed.startsWith('output')) {
          symbols.push({
            name: regMatch[1],
            kind: 'register',
            filePath,
            line: lineNum,
            column: lineText.indexOf(regMatch[1]) + 1
          });
        }
        
        const wireMatch = trimmed.match(/wire\s*(?:\[\s*\d+\s*:\s*\d+\s*\])?\s*(\w+)/);
        if (wireMatch && !trimmed.startsWith('input') && !trimmed.startsWith('output')) {
          symbols.push({
            name: wireMatch[1],
            kind: 'wire',
            filePath,
            line: lineNum,
            column: lineText.indexOf(wireMatch[1]) + 1
          });
        }
      });
    }
  });
  
  res.json(symbols);
});

// ── 3.5 Build & Artifact Management ──────────────────────────────────────────
app.get('/api/v1/build/:id', (req, res) => {
  const { id } = req.params;
  const b = mockBuilds.find(build => build.id === id);
  if (!b) return res.status(404).json({ error: 'Build not found' });
  res.json(b);
});

app.get('/api/v1/build/:id/artifacts', (req, res) => {
  const { id } = req.params;
  const arts = mockArtifacts.filter(a => a.buildId === id);
  res.json(arts.map(a => ({
    id: a.id,
    buildId: a.buildId,
    tool: a.tool,
    type: a.type,
    path: a.path
  })));
});

app.get('/api/v1/artifact/:id/download', (req, res) => {
  const { id } = req.params;
  const art = mockArtifacts.find(a => a.id === id);
  if (!art) return res.status(404).json({ error: 'Artifact not found' });
  
  res.setHeader('Content-Disposition', `attachment; filename="${art.path}"`);
  res.setHeader('Content-Type', art.type === 'vcd' ? 'text/plain' : 'application/octet-stream');
  res.send(art.content);
});

app.get('/api/v1/waveform/:buildId', (req, res) => {
  const { buildId } = req.params;
  const art = mockArtifacts.find(a => a.buildId === buildId && a.type === 'vcd');
  if (!art) return res.status(404).json({ error: 'Waveform artifact not found for build' });
  res.json({ vcdContent: art.content });
});

// ── 3.6 Job Management ───────────────────────────────────────────────────────
app.get('/api/v1/job/:id', (req, res) => {
  const { id } = req.params;
  const job = mockJobs.get(id);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json(job);
});

app.post('/api/v1/job/:id/cancel', (req, res) => {
  const { id } = req.params;
  const job = mockJobs.get(id);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  job.status = 'Cancelled';
  mockJobs.set(id, job);
  
  broadcast('job.cancelled', {
    id,
    projectId: job.projectId,
    status: 'Cancelled'
  });
  
  res.json(job);
});

// ── 3.7 Digital Twin Session ────────────────────────────────────────────────
app.post('/api/v1/session/create', (req, res) => {
  const { projectId } = req.body;
  const sessionId = 'sess_' + Math.random().toString(36).substring(2, 11);
  const inputs: Record<string, number> = {};
  
  // Set default state for switches
  for (let i = 0; i < 16; i++) {
    inputs[`sw[${i}]`] = 0;
    inputs[`sw${i}`] = 0;
  }
  
  const outputs = evaluateVerilogLogic('', inputs);
  const sess: DigitalTwinSession = {
    sessionId,
    projectId: projectId || 'ssvisionlab_default',
    inputs,
    outputs,
    lastSeen: Date.now()
  };
  
  mockSessions.set(sessionId, sess);
  res.json(sess);
});

app.post('/api/v1/session/:id/keep-alive', (req, res) => {
  const { id } = req.params;
  const sess = mockSessions.get(id);
  if (sess) {
    sess.lastSeen = Date.now();
    mockSessions.set(id, sess);
  }
  res.json({ success: true });
});

app.post('/api/v1/session/:id/toggle-inputs', (req, res) => {
  const { id } = req.params;
  const newInputs = req.body?.inputs || {};
  const sess = mockSessions.get(id);
  if (!sess) return res.status(404).json({ error: 'Session not found' });
  
  // Detect positive clock edge
  const oldClk = sess.inputs['clk'] ?? 0;
  const newClk = newInputs['clk'] !== undefined ? newInputs['clk'] : oldClk;
  const isClkEdge = (newClk === 1 && oldClk === 0);

  // Merge inputs
  sess.inputs = { ...sess.inputs, ...newInputs };
  
  // Get Verilog Content for Logic Evaluation
  let proj = mockProjects.get(sess.projectId);
  if (!proj) {
    proj = mockProjects.get('ssvisionlab_default') || Array.from(mockProjects.values())[0];
    if (!proj) {
      proj = { id: sess.projectId, name: 'FPGA Project', files: {} };
      mockProjects.set(sess.projectId, proj);
    }
  }
  let verilog = '';
  if (proj) {
    const topFile = proj.files['hdl/top.v'] || proj.files['top.v'] || Object.values(proj.files).find(f => f.name === 'top.v' || f.path.endsWith('top.v'));
    if (topFile) {
      verilog = topFile.content;
    }
  }
  
  // Evaluate
  sess.outputs = evaluateVerilogLogic(verilog, sess.inputs, isClkEdge);
  mockSessions.set(id, sess);
  
  res.json({
    sessionId: id,
    inputs: sess.inputs,
    outputs: sess.outputs
  });
});

app.delete('/api/v1/session/:id', (req, res) => {
  const { id } = req.params;
  mockSessions.delete(id);
  res.json({ success: true });
});

// ── 3.8 Engineering Actions (Trigger Pipelines) ────────────────────────────
app.post('/api/v1/compile', (req, res) => {
  const { projectId } = req.body;
  const jobId = launchJobPipeline('compile', projectId || 'ssvisionlab_default', req.body);
  const job = mockJobs.get(jobId);
  res.status(202).json(job);
});

app.post('/api/v1/simulate', (req, res) => {
  const { projectId } = req.body;
  const jobId = launchJobPipeline('simulate', projectId || 'ssvisionlab_default', req.body);
  const job = mockJobs.get(jobId);
  res.status(202).json(job);
});

app.post('/api/v1/synthesize', (req, res) => {
  const { projectId } = req.body;
  const jobId = launchJobPipeline('synthesize', projectId || 'ssvisionlab_default', req.body);
  const job = mockJobs.get(jobId);
  res.status(202).json(job);
});

app.post('/api/v1/place-route', (req, res) => {
  const { projectId } = req.body;
  const jobId = launchJobPipeline('place-route', projectId || 'ssvisionlab_default', req.body);
  const job = mockJobs.get(jobId);
  res.status(202).json(job);
});

app.post('/api/v1/program', (req, res) => {
  const { projectId } = req.body;
  const jobId = launchJobPipeline('program', projectId || 'ssvisionlab_default', req.body);
  const job = mockJobs.get(jobId);
  res.status(202).json(job);
});

// ── Embedded legacy wrappers ───────────────────────────────────────────────
app.post('/api/compile-firmware', (req, res) => {
  const projectId = req.body?.project || 'ssvisionlab_default';
  const jobId = launchJobPipeline('compile', projectId, req.body);
  const job = mockJobs.get(jobId);
  res.json(job);
});

app.post('/api/flash-firmware', (req, res) => {
  const projectId = req.body?.project || 'ssvisionlab_default';
  const jobId = launchJobPipeline('program', projectId, req.body);
  const job = mockJobs.get(jobId);
  res.json(job);
});

// ── 3.9 Metrics & Extensibility ──────────────────────────────────────────────
app.get('/api/v1/metrics', (req, res) => {
  res.json({
    schedulerDepth: Array.from(mockJobs.values()).filter(j => j.status === 'Running' || j.status === 'Queued').length,
    activeWorkers: 1,
    activeSessions: mockSessions.size,
    memoryAllocMB: 48
  });
});

app.get('/api/v1/plugins/boards', (req, res) => {
  res.json([
    { id: 'ice40_up5k', name: 'iCE40 UltraPlus UP5K' },
    { id: 'arty_a7', name: 'Arty A7-100T' },
    { id: 'basys3', name: 'Basys 3 Artix-7' }
  ]);
});

app.get('/api/v1/plugins/toolchains', (req, res) => {
  res.json([
    { id: 'yosys_nextpnr', name: 'Yosys + nextpnr' },
    { id: 'icarus_verilog', name: 'Icarus Verilog' }
  ]);
});

app.get('/api/v1/plugins', (req, res) => {
  res.json({
    boards: [
      { id: 'ice40_up5k', name: 'iCE40 UltraPlus UP5K' },
      { id: 'arty_a7', name: 'Arty A7-100T' },
      { id: 'basys3', name: 'Basys 3 Artix-7' }
    ],
    toolchains: [
      { id: 'yosys_nextpnr', name: 'Yosys + nextpnr' },
      { id: 'icarus_verilog', name: 'Icarus Verilog' }
    ]
  });
});

// JTAG hardware target fallback
app.get('/api/v1/hardware', (req, res) => {
  res.json({
    devices: [
      {
        name: 'xc7a35t_0',
        type: 'Xilinx Artix-7 FPGA',
        deviceId: '0x0362D093',
        serialNumber: 'SN-ARTIX7-4581B',
        status: 'connected',
        voltage: 1.018,
        temp: 37.8,
        jtagClockMHz: 15,
        flash: 'N25Q032A SPI Flash',
        firmware: 'v1.42.0'
      }
    ]
  });
});

// ── Catch-All api fallback ──────────────────────────────────────────────────
app.all(['/api/*', '/api/v1/*'], (req, res) => {
  res.status(404).json({ error: `Endpoint not found: ${req.originalUrl}` });
});

// ── Start Server Function ───────────────────────────────────────────────────
async function startServer() {
  const server = http.createServer(app);

  // ── WebSocket Server setup ───────────────────────────────────────────────
  const wss = new WebSocketServer({ noServer: true });

  wss.on('connection', (wsReq) => {
    console.log('[WS] Client connected locally');
    wsClients.add(wsReq);
    
    // Broadcast status change
    wsReq.send(JSON.stringify({
      version: '1.0',
      type: 'statusChange',
      payload: { connected: true }
    }));

    wsReq.on('message', (message) => {
      try {
        const parsed = JSON.parse(message.toString());
        console.log('[WS Message Received]:', parsed);
        
        // Handle input toggles via WebSocket if sent that way
        if (parsed.type === 'toggle-inputs' || parsed.inputs) {
          const sessId = parsed.sessionId || 'mock_session';
          const swInputs = parsed.inputs || {};
          
          let verilog = '';
          const projectId = parsed.projectId || 'ssvisionlab_default';
          let proj = mockProjects.get(projectId);
          if (!proj) {
            proj = mockProjects.get('ssvisionlab_default') || Array.from(mockProjects.values())[0];
          }
          if (proj) {
            const topFile = proj.files['hdl/top.v'] || proj.files['top.v'] || Object.values(proj.files).find(f => f.name === 'top.v' || f.path.endsWith('top.v'));
            if (topFile) {
              verilog = topFile.content;
            }
          }
          
          const outputs = evaluateVerilogLogic(verilog, swInputs);
          
          wsReq.send(JSON.stringify({
            version: '1.0',
            type: 'session-update',
            payload: {
              sessionId: sessId,
              inputs: swInputs,
              outputs
            }
          }));
        }
      } catch (e) {
        // ignore malformed ws packages
      }
    });

    wsReq.on('close', () => {
      console.log('[WS] Client disconnected');
      wsClients.delete(wsReq);
    });
  });

  server.on('upgrade', (request, socket, head) => {
    try {
      const pathname = request.url ? request.url.split('?')[0] : '';
      if (pathname === '/ws') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      } else {
        // Fallback for non-ws upgrade requests if any
        socket.destroy();
      }
    } catch (err) {
      console.error('[WS Upgrade Error]:', err);
      socket.destroy();
    }
  });

  // ── Vite Dev Server mounting or static serving ────────────────────────────
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Server] Integrated Express + Vite running on http://localhost:${PORT}`);
  });
}

startServer();

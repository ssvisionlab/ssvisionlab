import type { FPGAProject, HDLFile } from '../../panels/FPGAPlatform/types';
import { makeUniqueProjectName } from '../../../core/utils/projectFileTransfer';

export type FlowStepStatus = 'ready' | 'pending' | 'standby' | 'running' | 'completed' | 'failed';

export type WorkbenchAuthStatus =
  | 'guest'
  | 'signing_in'
  | 'signed_in'
  | 'anonymous'
  | 'needs_reauth';

export function canAccessLocalProjects(status: WorkbenchAuthStatus): boolean {
  return status !== 'signing_in';
}

export interface FPGAProjectMeta {
  platform: string;
  part: string;
  familyLabel: string;
  topModule: string;
  simulator: string;
  synthesizer: string;
  pnr: string;
  updatedAt: string;
}

export interface FlowStepStates {
  editor: FlowStepStatus;
  simulation: FlowStepStatus;
  schematic: FlowStepStatus;
  program: FlowStepStatus;
  clockMarginText: string;
  clockMarginTone: 'neutral' | 'success' | 'warning' | 'error';
}

export interface DashboardMetrics {
  hdlModulesCount: number;
  xdcFilesCount: number;
  frequencyLabel: string;
  clockMarginText: string;
  clockMarginTone: 'neutral' | 'success' | 'warning' | 'error';
}

export interface FlowStepDescriptor {
  id: 'editor' | 'simulation' | 'schematic' | 'program';
  stepNumber: string;
  title: string;
  subtitle: string;
  status: FlowStepStatus;
  statusLabel: string;
  targetView: 'monaco' | 'waveform' | 'rtl_viewer' | 'hardware_manager';
  targetPerspective: 'hdl' | 'simulation' | 'timing' | 'programming';
}

export interface SavedFPGAProjectEntry {
  id: string;
  project: FPGAProject;
  meta: FPGAProjectMeta;
  savedAt: string;
}

export interface SerializedFPGAProjectBundle {
  schemaVersion: 1;
  exportedAt: string;
  project: FPGAProject;
  meta: FPGAProjectMeta;
}

export interface WorkbenchPreferences {
  autoSave: boolean;
  sidebarDefaultOpen: boolean;
}

export const SIMULATOR_OPTIONS = ['Icarus Verilog', 'Verilator', 'ModelSim'] as const;

export const STORAGE_KEYS = {
  projects: 'ssvisionlab.fpga.projects.v1',
  activeProjectId: 'ssvisionlab.fpga.activeId.v1',
  preferences: 'ssvisionlab.fpga.prefs.v1',
} as const;

export const DEFAULT_BASYS3_XDC = `## Digilent Basys 3 (Artix-7 XC7A35T-CPG236-1) Master Constraints
## Clock signal (100 MHz)
set_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]
create_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]

## Switches
set_property -dict { PACKAGE_PIN V17  IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]
set_property -dict { PACKAGE_PIN V16  IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]
set_property -dict { PACKAGE_PIN W16  IOSTANDARD LVCMOS33 } [get_ports {sw[2]}]
set_property -dict { PACKAGE_PIN W17  IOSTANDARD LVCMOS33 } [get_ports {sw[3]}]
set_property -dict { PACKAGE_PIN W15  IOSTANDARD LVCMOS33 } [get_ports {sw[4]}]
set_property -dict { PACKAGE_PIN V15  IOSTANDARD LVCMOS33 } [get_ports {sw[5]}]
set_property -dict { PACKAGE_PIN W14  IOSTANDARD LVCMOS33 } [get_ports {sw[6]}]
set_property -dict { PACKAGE_PIN W13  IOSTANDARD LVCMOS33 } [get_ports {sw[7]}]
set_property -dict { PACKAGE_PIN V2   IOSTANDARD LVCMOS33 } [get_ports {sw[8]}]
set_property -dict { PACKAGE_PIN T3   IOSTANDARD LVCMOS33 } [get_ports {sw[9]}]
set_property -dict { PACKAGE_PIN T2   IOSTANDARD LVCMOS33 } [get_ports {sw[10]}]
set_property -dict { PACKAGE_PIN R3   IOSTANDARD LVCMOS33 } [get_ports {sw[11]}]
set_property -dict { PACKAGE_PIN W2   IOSTANDARD LVCMOS33 } [get_ports {sw[12]}]
set_property -dict { PACKAGE_PIN U1   IOSTANDARD LVCMOS33 } [get_ports {sw[13]}]
set_property -dict { PACKAGE_PIN T1   IOSTANDARD LVCMOS33 } [get_ports {sw[14]}]
set_property -dict { PACKAGE_PIN R2   IOSTANDARD LVCMOS33 } [get_ports {sw[15]}]

## LEDs
set_property -dict { PACKAGE_PIN U16  IOSTANDARD LVCMOS33 } [get_ports {led[0]}]
set_property -dict { PACKAGE_PIN E19  IOSTANDARD LVCMOS33 } [get_ports {led[1]}]
set_property -dict { PACKAGE_PIN U19  IOSTANDARD LVCMOS33 } [get_ports {led[2]}]
set_property -dict { PACKAGE_PIN V19  IOSTANDARD LVCMOS33 } [get_ports {led[3]}]
set_property -dict { PACKAGE_PIN W18  IOSTANDARD LVCMOS33 } [get_ports {led[4]}]
set_property -dict { PACKAGE_PIN U15  IOSTANDARD LVCMOS33 } [get_ports {led[5]}]
set_property -dict { PACKAGE_PIN U14  IOSTANDARD LVCMOS33 } [get_ports {led[6]}]
set_property -dict { PACKAGE_PIN V14  IOSTANDARD LVCMOS33 } [get_ports {led[7]}]
set_property -dict { PACKAGE_PIN V13  IOSTANDARD LVCMOS33 } [get_ports {led[8]}]
set_property -dict { PACKAGE_PIN V3   IOSTANDARD LVCMOS33 } [get_ports {led[9]}]
set_property -dict { PACKAGE_PIN W3   IOSTANDARD LVCMOS33 } [get_ports {led[10]}]
set_property -dict { PACKAGE_PIN U3   IOSTANDARD LVCMOS33 } [get_ports {led[11]}]
set_property -dict { PACKAGE_PIN P3   IOSTANDARD LVCMOS33 } [get_ports {led[12]}]
set_property -dict { PACKAGE_PIN N3   IOSTANDARD LVCMOS33 } [get_ports {led[13]}]
set_property -dict { PACKAGE_PIN P1   IOSTANDARD LVCMOS33 } [get_ports {led[14]}]
set_property -dict { PACKAGE_PIN L1   IOSTANDARD LVCMOS33 } [get_ports {led[15]}]

## Buttons
set_property -dict { PACKAGE_PIN U18  IOSTANDARD LVCMOS33 } [get_ports btnC]
set_property -dict { PACKAGE_PIN T18  IOSTANDARD LVCMOS33 } [get_ports btnU]
set_property -dict { PACKAGE_PIN W19  IOSTANDARD LVCMOS33 } [get_ports btnL]
set_property -dict { PACKAGE_PIN T17  IOSTANDARD LVCMOS33 } [get_ports btnR]
set_property -dict { PACKAGE_PIN U17  IOSTANDARD LVCMOS33 } [get_ports btnD]
`;

export function makeDefaultProjectMeta(): FPGAProjectMeta {
  return {
    platform: 'Digilent Basys 3 (Active)',
    part: 'XC7A35T-CPG236-1',
    familyLabel: 'ARTIX-7 FPGA',
    topModule: 'top',
    simulator: 'Icarus Verilog',
    synthesizer: 'Yosys 0.38',
    pnr: 'nextpnr-xc7',
    updatedAt: new Date().toISOString(),
  };
}

export function makeInitialFlowStates(hasHdl: boolean = true): FlowStepStates {
  return {
    editor: hasHdl ? 'ready' : 'standby',
    simulation: 'pending',
    schematic: 'pending',
    program: 'standby',
    clockMarginText: 'N/A (Pending)',
    clockMarginTone: 'success',
  };
}

export type ProjectTemplateId = 'blank' | 'blinky' | 'counter';

export function makeTemplateProject(
  name: string = 'Untitled Project',
  template: ProjectTemplateId = 'blank',
  id: string = `fpga_${Date.now()}`
): { project: FPGAProject; meta: FPGAProjectMeta } {
  const topSourceByTemplate: Record<ProjectTemplateId, string> = {
    blank: `\`timescale 1ns / 1ps

module top (
    input  wire clk,
    input  wire [15:0] sw,
    output wire [15:0] led
);

  // Assign switches directly to LEDs
  assign led = sw;

endmodule
`,
    blinky: `\`timescale 1ns / 1ps

module top (
    input  wire clk,
    input  wire [15:0] sw,
    output wire [15:0] led
);

  reg [25:0] counter = 26'd0;

  always @(posedge clk) begin
    counter <= counter + 1'b1;
  end

  assign led[0]    = counter[25];
  assign led[15:1] = sw[15:1];

endmodule
`,
    counter: `\`timescale 1ns / 1ps

module top (
    input  wire clk,
    input  wire [15:0] sw,
    output reg  [15:0] led
);

  reg [23:0] div = 24'd0;

  always @(posedge clk) begin
    div <= div + 1'b1;
    if (sw[0])
      led <= 16'd0;
    else if (div == 24'd0)
      led <= led + 1'b1;
  end

endmodule
`,
  };

  const testbenchContent = `\`timescale 1ns / 1ps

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

  const files: Record<string, HDLFile> = {
    'hdl/top.v': {
      name: 'top.v',
      path: 'hdl/top.v',
      content: topSourceByTemplate[template],
      language: 'verilog',
      isDirty: false,
    },
    'hdl/top_tb.v': {
      name: 'top_tb.v',
      path: 'hdl/top_tb.v',
      content: testbenchContent,
      language: 'verilog',
      isDirty: false,
      isTestbench: true,
    },
    'constraints/basys3.xdc': {
      name: 'basys3.xdc',
      path: 'constraints/basys3.xdc',
      content: DEFAULT_BASYS3_XDC,
      language: 'xdc',
      isDirty: false,
    },
  };

  return {
    project: {
      id,
      name: name.trim() || 'Untitled Project',
      boardId: 'basys3',
      componentId: '',
      files,
      activeFilePath: 'hdl/top.v',
      openFilePaths: ['hdl/top.v', 'hdl/top_tb.v', 'constraints/basys3.xdc'],
      settings: {
        optimization: 'balanced',
        timescale: '1ns/1ps',
        maxDurationNs: 1000,
        frequencyHz: 100_000_000,
      },
    },
    meta: makeDefaultProjectMeta(),
  };
}

export function formatFrequencyMHz(frequencyHz: number): string {
  const safeHz = Number.isFinite(frequencyHz) && frequencyHz > 0 ? frequencyHz : 100_000_000;
  return `${(safeHz / 1_000_000).toFixed(2)} MHz`;
}

export function parseFrequencyInputToHz(raw: string): number | null {
  const cleaned = raw.replace(/mhz/i, '').trim();
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0.001 || parsed > 1000) {
    return null;
  }
  return Math.round(parsed * 1_000_000);
}

export function isHdlDesignFile(file: HDLFile): boolean {
  const lower = file.path.toLowerCase();
  const isSource = lower.endsWith('.v') || lower.endsWith('.sv') || lower.endsWith('.vhd') || lower.endsWith('.vhdl');
  if (!isSource) return false;
  if (file.isTestbench) return false;
  if (lower.endsWith('_tb.v') || lower.endsWith('_tb.sv')) return false;
  return true;
}

export function isConstraintFile(file: HDLFile): boolean {
  const lower = file.path.toLowerCase();
  return lower.endsWith('.xdc') || lower.endsWith('.pcf');
}

export function computeDashboardMetrics(
  project: FPGAProject | null,
  flowStates: FlowStepStates
): DashboardMetrics {
  const files = Object.values(project?.files ?? {});
  const hdlModulesCount = files.filter(isHdlDesignFile).length;
  const xdcFilesCount = files.filter(isConstraintFile).length;
  const frequencyHz = project?.settings?.frequencyHz ?? 100_000_000;

  return {
    hdlModulesCount,
    xdcFilesCount,
    frequencyLabel: formatFrequencyMHz(frequencyHz),
    clockMarginText: flowStates.clockMarginText,
    clockMarginTone: flowStates.clockMarginTone,
  };
}

function statusToLabel(status: FlowStepStatus): string {
  switch (status) {
    case 'ready':
      return 'READY';
    case 'pending':
      return 'PENDING';
    case 'standby':
      return 'STANDBY';
    case 'running':
      return 'RUNNING';
    case 'completed':
      return 'COMPLETED';
    case 'failed':
      return 'FAILED';
  }
}

export function deriveFlowSteps(
  project: FPGAProject | null,
  flowStates: FlowStepStates,
  meta: FPGAProjectMeta
): FlowStepDescriptor[] {
  const files = Object.values(project?.files ?? {});
  const hasHdl = files.some(isHdlDesignFile);
  const simShort = meta.simulator.replace(/\s+Verilog$/i, '').trim() || 'Icarus';
  const synthShort = meta.synthesizer.split(/\s+/)[0] || 'Yosys';

  const editorStatus: FlowStepStatus =
    flowStates.editor === 'running' || flowStates.editor === 'failed'
      ? flowStates.editor
      : hasHdl
      ? 'ready'
      : 'standby';

  return [
    {
      id: 'editor',
      stepNumber: '01',
      title: 'RTL Editor',
      subtitle: 'HDL source studio',
      status: editorStatus,
      statusLabel: statusToLabel(editorStatus),
      targetView: 'monaco',
      targetPerspective: 'hdl',
    },
    {
      id: 'simulation',
      stepNumber: '02',
      title: 'Simulation Waves',
      subtitle: `${simShort} simulator`,
      status: flowStates.simulation,
      statusLabel: statusToLabel(flowStates.simulation),
      targetView: 'waveform',
      targetPerspective: 'simulation',
    },
    {
      id: 'schematic',
      stepNumber: '03',
      title: 'RTL Schematic',
      subtitle: `${synthShort} logic viewer`,
      status: flowStates.schematic,
      statusLabel: statusToLabel(flowStates.schematic),
      targetView: 'rtl_viewer',
      targetPerspective: 'timing',
    },
    {
      id: 'program',
      stepNumber: '04',
      title: 'Flash & JTAG',
      subtitle: 'Bitstream config',
      status: flowStates.program,
      statusLabel: statusToLabel(flowStates.program),
      targetView: 'hardware_manager',
      targetPerspective: 'programming',
    },
  ];
}

export function serializeProjectBundle(
  project: FPGAProject,
  meta: FPGAProjectMeta
): string {
  const bundle: SerializedFPGAProjectBundle = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    project,
    meta,
  };
  return JSON.stringify(bundle, null, 2);
}

export function validateAndParseProjectBundle(
  rawJson: string
): { ok: true; project: FPGAProject; meta: FPGAProjectMeta } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Selected file is not valid JSON.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Project file must contain a JSON object.' };
  }

  const obj = parsed as Record<string, unknown>;
  // Support both wrapped bundle ({ schemaVersion, project, meta }) and bare FPGAProject JSON
  const rawProject = (
    obj.project && typeof obj.project === 'object' && !Array.isArray(obj.project)
      ? obj.project
      : obj
  ) as Record<string, unknown>;

  if (typeof rawProject.name !== 'string' || !rawProject.name.trim()) {
    return { ok: false, error: 'Project JSON is missing a valid project name.' };
  }

  if (!rawProject.files || typeof rawProject.files !== 'object' || Array.isArray(rawProject.files)) {
    return { ok: false, error: 'Project JSON is missing a valid files dictionary.' };
  }

  const sanitizedFiles: Record<string, HDLFile> = {};
  for (const [pathKey, rawFile] of Object.entries(rawProject.files as Record<string, unknown>)) {
    if (!rawFile || typeof rawFile !== 'object' || Array.isArray(rawFile)) {
      return { ok: false, error: `Invalid file entry at "${pathKey}".` };
    }
    const f = rawFile as Record<string, unknown>;
    if (typeof f.content !== 'string') {
      return { ok: false, error: `File "${pathKey}" is missing text content.` };
    }
    const cleanPath = (typeof f.path === 'string' && f.path.trim() ? f.path : pathKey).replace(/^\/+/, '');
    const fileName = typeof f.name === 'string' && f.name.trim() ? f.name : cleanPath.split('/').pop() || cleanPath;
    const ext = fileName.split('.').pop()?.toLowerCase() || 'v';
    const allowedLangs = new Set(['verilog', 'systemverilog', 'xdc', 'pcf', 'vcd', 'log', 'json']);
    const language = (typeof f.language === 'string' && allowedLangs.has(f.language)
      ? f.language
      : ext === 'sv'
      ? 'systemverilog'
      : ext === 'xdc'
      ? 'xdc'
      : ext === 'pcf'
      ? 'pcf'
      : ext === 'vcd'
      ? 'vcd'
      : ext === 'json'
      ? 'json'
      : ext === 'log'
      ? 'log'
      : 'verilog') as HDLFile['language'];

    sanitizedFiles[cleanPath] = {
      name: fileName,
      path: cleanPath,
      content: f.content,
      language,
      isTestbench: Boolean(f.isTestbench),
      isDirty: false,
    };
  }

  const filePaths = Object.keys(sanitizedFiles);
  if (filePaths.length === 0) {
    return { ok: false, error: 'Project JSON must contain at least one source or constraint file.' };
  }

  const rawSettings =
    rawProject.settings && typeof rawProject.settings === 'object'
      ? (rawProject.settings as Record<string, unknown>)
      : {};

  const rawFreq = Number(rawSettings.frequencyHz);
  const frequencyHz = Number.isFinite(rawFreq) && rawFreq >= 1_000 && rawFreq <= 1_000_000_000
    ? rawFreq
    : 100_000_000;

  const opt = rawSettings.optimization;
  const optimization: 'area' | 'speed' | 'balanced' =
    opt === 'area' || opt === 'speed' || opt === 'balanced' ? opt : 'balanced';

  const project: FPGAProject = {
    id:
      typeof rawProject.id === 'string' && rawProject.id.trim()
        ? rawProject.id.trim()
        : `fpga_${Date.now()}`,
    name: rawProject.name.trim(),
    boardId: typeof rawProject.boardId === 'string' && rawProject.boardId.trim() ? rawProject.boardId : 'basys3',
    componentId: typeof rawProject.componentId === 'string' ? rawProject.componentId : '',
    files: sanitizedFiles,
    activeFilePath:
      typeof rawProject.activeFilePath === 'string' && sanitizedFiles[rawProject.activeFilePath]
        ? rawProject.activeFilePath
        : filePaths[0],
    openFilePaths: Array.isArray(rawProject.openFilePaths)
      ? rawProject.openFilePaths.filter((p): p is string => typeof p === 'string' && Boolean(sanitizedFiles[p]))
      : filePaths.slice(0, 3),
    settings: {
      optimization,
      timescale: typeof rawSettings.timescale === 'string' ? rawSettings.timescale : '1ns/1ps',
      maxDurationNs:
        Number.isFinite(Number(rawSettings.maxDurationNs)) && Number(rawSettings.maxDurationNs) > 0
          ? Number(rawSettings.maxDurationNs)
          : 1000,
      frequencyHz,
    },
  };

  const defaultMeta = makeDefaultProjectMeta();
  const rawMeta =
    obj.meta && typeof obj.meta === 'object' && !Array.isArray(obj.meta)
      ? (obj.meta as Record<string, unknown>)
      : {};

  const meta: FPGAProjectMeta = {
    platform: typeof rawMeta.platform === 'string' && rawMeta.platform.trim() ? rawMeta.platform : defaultMeta.platform,
    part: typeof rawMeta.part === 'string' && rawMeta.part.trim() ? rawMeta.part : defaultMeta.part,
    familyLabel:
      typeof rawMeta.familyLabel === 'string' && rawMeta.familyLabel.trim()
        ? rawMeta.familyLabel
        : defaultMeta.familyLabel,
    topModule:
      typeof rawMeta.topModule === 'string' && rawMeta.topModule.trim() ? rawMeta.topModule.trim() : defaultMeta.topModule,
    simulator:
      typeof rawMeta.simulator === 'string' && rawMeta.simulator.trim() ? rawMeta.simulator : defaultMeta.simulator,
    synthesizer:
      typeof rawMeta.synthesizer === 'string' && rawMeta.synthesizer.trim()
        ? rawMeta.synthesizer
        : defaultMeta.synthesizer,
    pnr: typeof rawMeta.pnr === 'string' && rawMeta.pnr.trim() ? rawMeta.pnr : defaultMeta.pnr,
    updatedAt: new Date().toISOString(),
  };

  return { ok: true, project, meta };
}

export function upsertProjectRecord(
  list: SavedFPGAProjectEntry[],
  project: FPGAProject,
  meta: FPGAProjectMeta
): SavedFPGAProjectEntry[] {
  const savedAt = new Date().toISOString();
  const entry: SavedFPGAProjectEntry = {
    id: project.id,
    project,
    meta: { ...meta, updatedAt: savedAt },
    savedAt,
  };
  const existingIndex = list.findIndex((item) => item.id === project.id);
  if (existingIndex === -1) {
    return [entry, ...list];
  }
  const next = list.slice();
  next[existingIndex] = entry;
  return next;
}

export function duplicateProjectRecord(
  list: SavedFPGAProjectEntry[],
  sourceId: string,
  newId: string = `fpga_${Date.now()}`
): { list: SavedFPGAProjectEntry[]; created: SavedFPGAProjectEntry | null } {
  const source = list.find((item) => item.id === sourceId);
  if (!source) return { list, created: null };
  const now = new Date().toISOString();
  const clonedProject: FPGAProject = JSON.parse(JSON.stringify(source.project));
  clonedProject.id = newId;
  clonedProject.name = makeUniqueProjectName(
    `${source.project.name} (Copy)`,
    list.map((item) => item.project.name)
  );
  const created: SavedFPGAProjectEntry = {
    id: newId,
    project: clonedProject,
    meta: { ...source.meta, updatedAt: now },
    savedAt: now,
  };
  return { list: [created, ...list], created };
}

export function removeProjectRecord(
  list: SavedFPGAProjectEntry[],
  targetId: string
): SavedFPGAProjectEntry[] {
  return list.filter((item) => item.id !== targetId);
}

export function sanitizeDownloadFilename(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'fpga-project'}.ssvision.json`;
}

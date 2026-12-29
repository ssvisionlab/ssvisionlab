import { WorkspaceRegistry } from '../../core/registry/WorkspaceRegistry';
import { SchematicWorkspace } from './SchematicWorkspace';
import { LogicSimulationWorkspace } from './LogicSimulationWorkspace';
import { FPGAWorkbench } from './fpga/FPGAWorkbench';

// Self-Register all SSVisionLab engineering workspaces
WorkspaceRegistry.register({
  id: 'schematic',
  name: 'Schematic Design',
  icon: 'LayoutGrid',
  description: 'Professional analog and passive systems schematic workspace.',
  entryComponent: SchematicWorkspace,
  supportedProjectTypes: ['analog', 'mixed_signal']
});

WorkspaceRegistry.register({
  id: 'logic_simulation',
  name: 'Logic Simulation',
  icon: 'Activity',
  description: 'Gate-level combinational & sequential digital circuit logic analysis.',
  entryComponent: LogicSimulationWorkspace,
  supportedProjectTypes: ['digital', 'logic']
});

WorkspaceRegistry.register({
  id: 'fpga_development',
  name: 'FPGA Development',
  icon: 'Cpu',
  description: 'High-speed synthesis, Verilog compiling, and physical FPGA map board constraints.',
  entryComponent: FPGAWorkbench,
  perspectives: ['overview', 'board', 'hdl', 'simulation', 'timing', 'programming', 'debug'],
  defaultPerspective: 'overview',
  supportedProjectTypes: ['rtl', 'fpga'],
  usesInternalShell: true,
});

export { SchematicWorkspace, LogicSimulationWorkspace, FPGAWorkbench };

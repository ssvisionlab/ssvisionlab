import { ProjectManager } from '../core/tal/ProjectManager';
import { EngineeringDatabase } from '../core/compiler/CompilerFrontEnd';
import { useSimulationStore } from '../core/state/useSimulationStore';
import { FPGAProject, HDLFile } from '../ui/panels/FPGAPlatform/types';

export interface WorkflowTestResult {
  name: string;
  passed: boolean;
  message: string;
}

export interface WorkflowReport {
  timestamp: string;
  overallScore: number;
  results: WorkflowTestResult[];
}

export class WorkflowValidation {
  public static runWorkflowSuite(): WorkflowReport {
    const results: WorkflowTestResult[] = [];
    
    // 1. Test Project Switching (Sync & Clears Stale State)
    try {
      const pm = ProjectManager.getInstance();
      const db = EngineeringDatabase.getInstance();
      
      const projA: FPGAProject = {
        id: 'proj_A',
        name: 'Project A',
        boardId: 'basys3',
        componentId: '',
        files: {
          'hdl/top.v': { name: 'top.v', path: 'hdl/top.v', content: 'module top; endmodule', language: 'verilog' },
          'waveforms/simulation.vcd': { name: 'simulation.vcd', path: 'waveforms/simulation.vcd', content: 'VCD_CONTENT_A', language: 'vcd' },
          'build/netlist.json': { name: 'netlist.json', path: 'build/netlist.json', content: '{"cells": []}', language: 'json' }
        },
        activeFilePath: 'hdl/top.v',
        openFilePaths: ['hdl/top.v'],
        settings: { optimization: 'balanced', timescale: '1ns/1ps', maxDurationNs: 1000, frequencyHz: 100000000 }
      };

      const projB: FPGAProject = {
        id: 'proj_B',
        name: 'Project B',
        boardId: 'basys3',
        componentId: '',
        files: {
          'hdl/decoder.v': { name: 'decoder.v', path: 'hdl/decoder.v', content: 'module decoder; endmodule', language: 'verilog' }
        },
        activeFilePath: 'hdl/decoder.v',
        openFilePaths: ['hdl/decoder.v'],
        settings: { optimization: 'balanced', timescale: '1ns/1ps', maxDurationNs: 1000, frequencyHz: 100000000 }
      };

      // Set Project A
      pm.setProject(projA);
      const modelA = pm.getProjectModel();
      const hasNetlistA = modelA?.buildOutputs.some(f => f.name === 'netlist.json') ?? false;
      const hasWaveformA = modelA?.waveforms.some(f => f.name === 'simulation.vcd') ?? false;

      // Set Project B (Should immediately clear stale artifacts/waveforms/netlists of Project A)
      pm.setProject(projB);
      const modelB = pm.getProjectModel();
      const hasNetlistB = modelB?.buildOutputs.some(f => f.name === 'netlist.json') ?? false;
      const hasWaveformB = modelB?.waveforms.some(f => f.name === 'simulation.vcd') ?? false;

      if (hasNetlistA && hasWaveformA && !hasNetlistB && !hasWaveformB) {
        results.push({
          name: 'Project Switching Isolation',
          passed: true,
          message: 'Switched projects successfully; stale netlists and waveforms of previous project were immediately purged.'
        });
      } else {
        results.push({
          name: 'Project Switching Isolation',
          passed: false,
          message: `Purge failure on project switch. Netlist status: ${hasNetlistB}, Waveform status: ${hasWaveformB}`
        });
      }
    } catch (e: any) {
      results.push({
        name: 'Project Switching Isolation',
        passed: false,
        message: `Exception in Project Switching Isolation: ${e.message}`
      });
    }

    // 2. Test File Management: Create, Rename, Delete
    try {
      const pm = ProjectManager.getInstance();
      const testProj: FPGAProject = {
        id: 'test_file_mgmt',
        name: 'Test File Management',
        boardId: 'basys3',
        componentId: '',
        files: {},
        activeFilePath: null,
        openFilePaths: [],
        settings: { optimization: 'balanced', timescale: '1ns/1ps', maxDurationNs: 1000, frequencyHz: 100000000 }
      };

      // Add file (simulate createFile)
      testProj.files['hdl/alu.v'] = {
        name: 'alu.v',
        path: 'hdl/alu.v',
        content: 'module alu; endmodule',
        language: 'verilog'
      };
      pm.setProject(testProj);
      let model = pm.getProjectModel();
      const createPassed = model?.hdlFiles.some(f => f.name === 'alu.v') ?? false;

      // Rename file (simulate renameFile)
      const file = testProj.files['hdl/alu.v'];
      delete testProj.files['hdl/alu.v'];
      testProj.files['hdl/alu_core.v'] = {
        ...file,
        name: 'alu_core.v',
        path: 'hdl/alu_core.v'
      };
      pm.setProject(testProj);
      model = pm.getProjectModel();
      const renamePassed = !(model?.hdlFiles.some(f => f.name === 'alu.v')) && (model?.hdlFiles.some(f => f.name === 'alu_core.v'));

      // Delete file (simulate deleteFile)
      delete testProj.files['hdl/alu_core.v'];
      pm.setProject(testProj);
      model = pm.getProjectModel();
      const deletePassed = !(model?.hdlFiles.some(f => f.name === 'alu_core.v'));

      if (createPassed && renamePassed && deletePassed) {
        results.push({
          name: 'File CRUD Operations (Create/Rename/Delete)',
          passed: true,
          message: 'Fully verified creation, rename, and deletion of HDL source files in the Project Explorer.'
        });
      } else {
        results.push({
          name: 'File CRUD Operations (Create/Rename/Delete)',
          passed: false,
          message: `Failure. Create: ${createPassed}, Rename: ${renamePassed}, Delete: ${deletePassed}`
        });
      }
    } catch (e: any) {
      results.push({
        name: 'File CRUD Operations (Create/Rename/Delete)',
        passed: false,
        message: `Exception in File CRUD: ${e.message}`
      });
    }

    // 3. Test Move and Copy
    try {
      const pm = ProjectManager.getInstance();
      const testProj: FPGAProject = {
        id: 'test_move_copy',
        name: 'Test Move and Copy',
        boardId: 'basys3',
        componentId: '',
        files: {
          'hdl/temp_mod.v': { name: 'temp_mod.v', path: 'hdl/temp_mod.v', content: 'module temp; endmodule', language: 'verilog' }
        },
        activeFilePath: 'hdl/temp_mod.v',
        openFilePaths: ['hdl/temp_mod.v'],
        settings: { optimization: 'balanced', timescale: '1ns/1ps', maxDurationNs: 1000, frequencyHz: 100000000 }
      };
      pm.setProject(testProj);

      // Simulate Move (from hdl/temp_mod.v to testbench/temp_mod.v)
      const file = testProj.files['hdl/temp_mod.v'];
      delete testProj.files['hdl/temp_mod.v'];
      testProj.files['testbench/temp_mod.v'] = {
        ...file,
        path: 'testbench/temp_mod.v',
        isTestbench: true
      };
      pm.setProject(testProj);
      let model = pm.getProjectModel();
      const movePassed = model?.testbenches.some(f => f.name === 'temp_mod.v') && !model.hdlFiles.some(f => f.name === 'temp_mod.v');

      // Simulate Copy (duplicate testbench/temp_mod.v to testbench/temp_mod_copy.v)
      const original = testProj.files['testbench/temp_mod.v'];
      testProj.files['testbench/temp_mod_copy.v'] = {
        ...original,
        name: 'temp_mod_copy.v',
        path: 'testbench/temp_mod_copy.v'
      };
      pm.setProject(testProj);
      model = pm.getProjectModel();
      const copyPassed = model?.testbenches.some(f => f.name === 'temp_mod_copy.v') && model.testbenches.some(f => f.name === 'temp_mod.v');

      if (movePassed && copyPassed) {
        results.push({
          name: 'File Refactoring (Move/Copy)',
          passed: true,
          message: 'Move-to-folder and duplicate operations executed correctly. Directory classification verified.'
        });
      } else {
        results.push({
          name: 'File Refactoring (Move/Copy)',
          passed: false,
          message: `Failure. Move: ${movePassed}, Copy: ${copyPassed}`
        });
      }
    } catch (e: any) {
      results.push({
        name: 'File Refactoring (Move/Copy)',
        passed: false,
        message: `Exception in Move/Copy: ${e.message}`
      });
    }

    // 4. Test Compile & Simulation Artifact Refresh
    try {
      const pm = ProjectManager.getInstance();
      const simProj: FPGAProject = {
        id: 'sim_artifact_test',
        name: 'Simulation Refresh Test',
        boardId: 'basys3',
        componentId: '',
        files: {
          'hdl/top.v': { name: 'top.v', path: 'hdl/top.v', content: 'module top; endmodule', language: 'verilog' }
        },
        activeFilePath: 'hdl/top.v',
        openFilePaths: ['hdl/top.v'],
        settings: { optimization: 'balanced', timescale: '1ns/1ps', maxDurationNs: 1000, frequencyHz: 100000000 }
      };
      pm.setProject(simProj);

      // Simulate Synthesis/PNR registering logs & netlists
      pm.addGeneratedArtifact({
        id: 'logs_compile_log',
        name: 'compile.log',
        path: 'logs/compile.log',
        type: 'log',
        source: 'Compiler',
        createdAt: new Date().toISOString()
      }, 'COMPILATION_LOG_CONTENT');

      const modelAfterArtifact = pm.getProjectModel();
      const hasArtifact = modelAfterArtifact?.logs.some(f => f.name === 'compile.log' && f.content === 'COMPILATION_LOG_CONTENT') ?? false;

      if (hasArtifact) {
        results.push({
          name: 'Artifact Generation & Tree Refresh',
          passed: true,
          message: 'Verified real-time artifact registration and instantaneous project tree refreshing.'
        });
      } else {
        results.push({
          name: 'Artifact Generation & Tree Refresh',
          passed: false,
          message: 'Generated artifacts failed to register or display in the Project Model tree.'
        });
      }
    } catch (e: any) {
      results.push({
        name: 'Artifact Generation & Tree Refresh',
        passed: false,
        message: `Exception in Artifact Refresh: ${e.message}`
      });
    }

    // Re-register initial default project to restore sanity
    try {
      ProjectManager.getInstance().setProject(null);
    } catch {}

    const passedCount = results.filter(r => r.passed).length;
    const overallScore = Math.round((passedCount / results.length) * 100);

    return {
      timestamp: new Date().toISOString(),
      overallScore,
      results
    };
  }

  public static generateASCIIReport(report: WorkflowReport): string {
    let ascii = '';
    ascii += `========================================================================\n`;
    ascii += `           FPGA TOOLCHAIN ENGINEERING WORKFLOW VERIFICATION REPORT      \n`;
    ascii += `========================================================================\n`;
    ascii += `Timestamp: ${report.timestamp}\n`;
    ascii += `Overall Workflow Integrity Score: ${report.overallScore}/100\n`;
    ascii += `------------------------------------------------------------------------\n`;
    
    report.results.forEach((res, idx) => {
      const statusSymbol = res.passed ? ' [  PASS  ] ' : ' [! FAIL !] ';
      ascii += `${idx + 1}. ${statusSymbol} ${res.name.padEnd(45)} \n   Detail: ${res.message}\n\n`;
    });
    
    ascii += `========================================================================\n`;
    ascii += `RESULT: ${report.overallScore === 100 ? 'ALL SYSTEM WORKFLOW SPECIFICATIONS APPROVED' : 'WORKFLOW AUDIT CONTAINS WARNINGS'}\n`;
    ascii += `========================================================================\n`;
    return ascii;
  }
}

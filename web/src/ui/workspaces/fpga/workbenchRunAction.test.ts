import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isFpgaStudioRailActive, resolveActiveRunAction } from './workbenchRunAction';

describe('workbenchRunAction', () => {
  it('maps schematic to circuit verification and logic simulation to Start/Stop', () => {
    const schematicIdle = resolveActiveRunAction({
      activeWorkspace: 'schematic',
      activeCanvasView: 'schematic',
      isAutoFlowRunning: false,
      isJobRunning: false,
      isCircuitSimulating: false,
      isCircuitVerified: false,
    });
    assert.equal(schematicIdle.id, 'verify_circuit');
    assert.equal(schematicIdle.isStopAction, false);
    assert.equal(schematicIdle.shortLabel, 'Verify');

    const schematicVerified = resolveActiveRunAction({
      activeWorkspace: 'schematic',
      activeCanvasView: 'schematic',
      isAutoFlowRunning: false,
      isJobRunning: false,
      isCircuitSimulating: false,
      isCircuitVerified: true,
    });
    assert.equal(schematicVerified.id, 'verify_circuit');
    assert.equal(schematicVerified.shortLabel, 'Verified');

    const logicIdle = resolveActiveRunAction({
      activeWorkspace: 'logic_simulation',
      activeCanvasView: 'logic',
      isAutoFlowRunning: false,
      isJobRunning: false,
      isCircuitSimulating: false,
    });
    assert.equal(logicIdle.id, 'toggle_circuit_sim');
    assert.equal(logicIdle.shortLabel, 'Start');

    const logicRunning = resolveActiveRunAction({
      activeWorkspace: 'logic_simulation',
      activeCanvasView: 'logic',
      isAutoFlowRunning: false,
      isJobRunning: false,
      isCircuitSimulating: true,
    });
    assert.equal(logicRunning.id, 'toggle_circuit_sim');
    assert.equal(logicRunning.isStopAction, true);
    assert.equal(logicRunning.isRunning, true);
    assert.equal(logicRunning.shortLabel, 'Stop');
  });

  it('maps each FPGA studio view to its own Run action', () => {
    const base = {
      activeWorkspace: 'fpga_development' as const,
      isAutoFlowRunning: false,
      isJobRunning: false,
      isCircuitSimulating: false,
    };

    assert.equal(resolveActiveRunAction({ ...base, activeCanvasView: 'overview' }).id, 'auto_flow');
    assert.equal(resolveActiveRunAction({ ...base, activeCanvasView: 'monaco' }).id, 'compile');
    assert.equal(resolveActiveRunAction({ ...base, activeCanvasView: 'waveform' }).id, 'simulate');
    assert.equal(resolveActiveRunAction({ ...base, activeCanvasView: 'rtl_viewer' }).id, 'synthesize');
    assert.equal(resolveActiveRunAction({ ...base, activeCanvasView: 'digital_twin' }).id, 'simulate');
    assert.equal(resolveActiveRunAction({ ...base, activeCanvasView: 'board' }).id, 'simulate');
    assert.equal(resolveActiveRunAction({ ...base, activeCanvasView: 'pin_planner' }).id, 'place_and_route');
    assert.equal(resolveActiveRunAction({ ...base, activeCanvasView: 'timing_studio' }).id, 'place_and_route');
    assert.equal(resolveActiveRunAction({ ...base, activeCanvasView: 'floorplan_studio' }).id, 'place_and_route');
    assert.equal(resolveActiveRunAction({ ...base, activeCanvasView: 'hardware_manager' }).id, 'program');
  });

  it('marks FPGA actions busy and disabled while running', () => {
    const busy = resolveActiveRunAction({
      activeWorkspace: 'fpga_development',
      activeCanvasView: 'monaco',
      isAutoFlowRunning: false,
      isJobRunning: true,
      isCircuitSimulating: false,
    });
    assert.equal(busy.isRunning, true);
    assert.equal(busy.disabled, true);
    assert.equal(busy.title, 'Compiling RTL...');
  });

  it('matches active studio rail items only when fpga_development is active', () => {
    assert.equal(isFpgaStudioRailActive('overview', 'schematic', 'overview'), false);
    assert.equal(isFpgaStudioRailActive('overview', 'fpga_development', 'overview'), true);
    assert.equal(isFpgaStudioRailActive('digital_twin', 'fpga_development', 'board'), true);
    assert.equal(isFpgaStudioRailActive('timing_studio', 'fpga_development', 'floorplan_studio'), true);
    assert.equal(isFpgaStudioRailActive('monaco', 'fpga_development', 'waveform'), false);
  });

  it('maps microcontroller inner tabs to their matching run actions', () => {
    const base = {
      activeWorkspace: 'microcontroller' as const,
      isAutoFlowRunning: false,
      isJobRunning: false,
      isCircuitSimulating: false,
    };
    assert.equal(resolveActiveRunAction({ ...base, activeCanvasView: 'board' }).id, 'simulate');
    assert.equal(resolveActiveRunAction({ ...base, activeCanvasView: 'sim' }).id, 'toggle_circuit_sim');
    assert.equal(resolveActiveRunAction({ ...base, activeCanvasView: 'sim', isCircuitSimulating: true }).shortLabel, 'Stop');
    assert.equal(resolveActiveRunAction({ ...base, activeCanvasView: 'firmware' }).id, 'compile');
    assert.equal(resolveActiveRunAction({ ...base, activeCanvasView: 'serial' }).id, 'program');
    assert.equal(resolveActiveRunAction({ ...base, activeCanvasView: 'specs' }).id, 'compile');
  });
});

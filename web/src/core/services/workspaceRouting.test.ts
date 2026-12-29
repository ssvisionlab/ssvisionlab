import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getWorkspaceFamily,
  getWorkspaceFamilyLabel,
  isFpgaProjectId,
  resolveWorkspaceForProject,
} from './workspaceRouting';

describe('workspaceRouting', () => {
  it('routes FPGA boards and Verilog labs to fpga_development', () => {
    assert.equal(resolveWorkspaceForProject('basys3_fpga'), 'fpga_development');
    assert.equal(resolveWorkspaceForProject('custom_basys3'), 'fpga_development');
    assert.equal(resolveWorkspaceForProject('gate_basys3'), 'fpga_development');
    assert.equal(resolveWorkspaceForProject('counter_basys3'), 'fpga_development');
    assert.equal(resolveWorkspaceForProject('decoder_basys3'), 'fpga_development');
    assert.equal(isFpgaProjectId('basys3_fpga'), true);
    assert.equal(getWorkspaceFamily('fpga_development'), 'fpga');
    assert.equal(getWorkspaceFamilyLabel('fpga_development'), 'FPGA');
  });

  it('routes logic simulator labs and blank canvas to Circuit Simulation family', () => {
    assert.equal(resolveWorkspaceForProject('logic_sim_lab'), 'logic_simulation');
    assert.equal(resolveWorkspaceForProject('logic_lab'), 'logic_simulation');
    assert.equal(resolveWorkspaceForProject('custom_blank'), 'schematic');
    assert.equal(resolveWorkspaceForProject(null), 'schematic');
    assert.equal(resolveWorkspaceForProject(undefined), 'schematic');
    assert.equal(isFpgaProjectId('logic_sim_lab'), false);
    assert.equal(getWorkspaceFamily('schematic'), 'circuit');
    assert.equal(getWorkspaceFamily('logic_simulation'), 'circuit');
    assert.equal(getWorkspaceFamilyLabel('schematic'), 'Circuit Simulation');
    assert.equal(getWorkspaceFamilyLabel('logic_simulation'), 'Circuit Simulation');
  });

  it('routes MCU boards to microcontroller workspace', () => {
    assert.equal(resolveWorkspaceForProject('blinky_uno'), 'microcontroller');
    assert.equal(resolveWorkspaceForProject('blinky_f103'), 'microcontroller');
    assert.equal(resolveWorkspaceForProject('blinky_esp32'), 'microcontroller');
    assert.equal(resolveWorkspaceForProject('rp2040_pico'), 'microcontroller');
    assert.equal(isFpgaProjectId('blinky_uno'), false);
    assert.equal(getWorkspaceFamily('microcontroller'), 'microcontroller');
    assert.equal(getWorkspaceFamilyLabel('microcontroller'), 'Microcontroller');
  });
});

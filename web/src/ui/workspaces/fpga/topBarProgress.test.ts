import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTopBarActivity } from './topBarProgress';

describe('topBarProgress', () => {
  it('returns null when all workspaces are idle', () => {
    const res = resolveTopBarActivity({
      externalOperation: null,
      fpgaOperation: { status: 'idle', label: '', progress: 0 },
      fpgaJob: { status: 'idle', progress: 0, stage: 'idle', logs: [] },
    });
    assert.equal(res, null);
  });

  it('maps running FPGA synthesis job stage cleanly into external top-bar indicator', () => {
    const res = resolveTopBarActivity({
      fpgaJob: { status: 'running', progress: 65, stage: 'synthesizing', logs: [] },
    });
    assert.ok(res);
    assert.equal(res.status, 'running');
    assert.equal(res.label, 'Synthesizing Netlist');
    assert.equal(res.progress, 65);
    assert.equal(res.indeterminate, false);
    assert.equal(res.source, 'fpga_job');
  });

  it('prioritizes external file/Drive sync progress above background jobs', () => {
    const res = resolveTopBarActivity({
      externalOperation: {
        status: 'running',
        action: 'drive_save',
        label: 'Syncing to Google Drive',
        progress: 40,
      },
      mcuActivity: {
        status: 'running',
        label: 'Building ATmega328P',
        progress: 45,
        indeterminate: true,
        source: 'mcu',
      },
    });
    assert.ok(res);
    assert.equal(res.source, 'external');
    assert.equal(res.label, 'Syncing to Google Drive');
    assert.equal(res.progress, 40);
  });

  it('surfaces MCU and Circuit Analysis activity on external top bar', () => {
    const mcu = resolveTopBarActivity({
      mcuActivity: {
        status: 'running',
        label: 'Flashing Firmware (72%)',
        progress: 72,
        indeterminate: false,
        source: 'mcu',
      },
    });
    assert.equal(mcu?.source, 'mcu');
    assert.equal(mcu?.progress, 72);

    const drc = resolveTopBarActivity({
      circuitActivity: {
        status: 'success',
        label: 'DRC Audit Complete',
        progress: 100,
        source: 'circuit',
      },
    });
    assert.equal(drc?.source, 'circuit');
    assert.equal(drc?.status, 'success');
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessLocalProjects,
  computeDashboardMetrics,
  deriveFlowSteps,
  duplicateProjectRecord,
  formatFrequencyMHz,
  makeInitialFlowStates,
  makeTemplateProject,
  parseFrequencyInputToHz,
  removeProjectRecord,
  sanitizeDownloadFilename,
  serializeProjectBundle,
  upsertProjectRecord,
  validateAndParseProjectBundle,
} from './workbenchHelpers';

describe('workbenchHelpers local project access', () => {
  it('allows local project work in guest mode without interrupting sign-in', () => {
    assert.equal(canAccessLocalProjects('guest'), true);
    assert.equal(canAccessLocalProjects('anonymous'), true);
    assert.equal(canAccessLocalProjects('needs_reauth'), true);
    assert.equal(canAccessLocalProjects('signing_in'), false);
  });
});

describe('workbenchHelpers metrics & frequency', () => {
  it('computes 1 design module and 1 XDC constraint file for the default Basys 3 project', () => {
    const { project } = makeTemplateProject('Untitled Project', 'blank', 'fpga_test_1');
    const metrics = computeDashboardMetrics(project, makeInitialFlowStates(true));

    assert.equal(metrics.hdlModulesCount, 1);
    assert.equal(metrics.xdcFilesCount, 1);
    assert.equal(metrics.frequencyLabel, '100.00 MHz');
    assert.equal(metrics.clockMarginText, 'N/A (Pending)');
  });

  it('formats and validates MHz frequency inputs safely', () => {
    assert.equal(formatFrequencyMHz(100_000_000), '100.00 MHz');
    assert.equal(formatFrequencyMHz(50_500_000), '50.50 MHz');
    assert.equal(formatFrequencyMHz(0), '100.00 MHz');
    assert.equal(parseFrequencyInputToHz('125 MHz'), 125_000_000);
    assert.equal(parseFrequencyInputToHz('25.5'), 25_500_000);
    assert.equal(parseFrequencyInputToHz('-10'), null);
    assert.equal(parseFrequencyInputToHz('2000'), null);
    assert.equal(parseFrequencyInputToHz('abc'), null);
  });
});

describe('workbenchHelpers flow derivation', () => {
  it('reflects simulator selection and stage statuses dynamically', () => {
    const { project, meta } = makeTemplateProject('Blinky Lab', 'blinky', 'fpga_test_2');
    const flowStates = makeInitialFlowStates(true);
    flowStates.simulation = 'completed';
    flowStates.schematic = 'running';

    const steps = deriveFlowSteps(project, flowStates, {
      ...meta,
      simulator: 'Verilator',
    });

    assert.equal(steps.length, 4);
    assert.equal(steps[0].status, 'ready');
    assert.equal(steps[0].targetView, 'monaco');
    assert.equal(steps[1].subtitle, 'Verilator simulator');
    assert.equal(steps[1].statusLabel, 'COMPLETED');
    assert.equal(steps[2].statusLabel, 'RUNNING');
    assert.equal(steps[3].statusLabel, 'STANDBY');
  });
});

describe('workbenchHelpers import/export validation', () => {
  it('round-trips a serialized project bundle cleanly', () => {
    const { project, meta } = makeTemplateProject('Counter Demo', 'counter', 'fpga_test_3');
    const json = serializeProjectBundle(project, { ...meta, topModule: 'counter_top' });
    const result = validateAndParseProjectBundle(json);

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.project.name, 'Counter Demo');
      assert.equal(result.meta.topModule, 'counter_top');
      assert.equal(Object.keys(result.project.files).length, 3);
      assert.ok(result.project.files['constraints/basys3.xdc']);
    }
  });

  it('rejects malformed JSON and missing required fields', () => {
    const badJson = validateAndParseProjectBundle('{broken');
    assert.equal(badJson.ok, false);

    const missingFiles = validateAndParseProjectBundle(JSON.stringify({ name: 'No Files' }));
    assert.equal(missingFiles.ok, false);

    const emptyFiles = validateAndParseProjectBundle(JSON.stringify({ name: 'Empty', files: {} }));
    assert.equal(emptyFiles.ok, false);
  });

  it('sanitizes download filenames', () => {
    assert.equal(sanitizeDownloadFilename('Untitled Project!'), 'untitled-project.ssvision.json');
    assert.equal(sanitizeDownloadFilename('   '), 'fpga-project.ssvision.json');
  });
});

describe('workbenchHelpers projects hub CRUD', () => {
  it('upserts, duplicates, and removes saved projects cleanly', () => {
    const a = makeTemplateProject('Alpha', 'blank', 'fpga_a');
    let list = upsertProjectRecord([], a.project, a.meta);
    assert.equal(list.length, 1);

    // Updating same id replaces instead of duplicating
    list = upsertProjectRecord(list, { ...a.project, name: 'Alpha Rev 2' }, a.meta);
    assert.equal(list.length, 1);
    assert.equal(list[0].project.name, 'Alpha Rev 2');

    // Duplicate creates distinct entry
    const dup = duplicateProjectRecord(list, 'fpga_a', 'fpga_a_copy');
    assert.equal(dup.list.length, 2);
    assert.equal(dup.created?.project.name, 'Alpha Rev 2 (Copy)');

    // Remove deletes target only
    const afterRemove = removeProjectRecord(dup.list, 'fpga_a');
    assert.equal(afterRemove.length, 1);
    assert.equal(afterRemove[0].id, 'fpga_a_copy');
  });
});

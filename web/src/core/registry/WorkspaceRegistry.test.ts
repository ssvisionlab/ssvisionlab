import test from 'node:test';
import assert from 'node:assert/strict';
import { WorkspaceRegistryClass, type WorkspaceRegistration } from './WorkspaceRegistry';

const makeRegistration = (overrides: Partial<WorkspaceRegistration> = {}): WorkspaceRegistration => ({
  id: 'schematic',
  name: 'Schematic Design',
  icon: 'LayoutGrid',
  description: 'Schematic workspace',
  entryComponent: (() => null) as WorkspaceRegistration['entryComponent'],
  ...overrides,
});

test('WorkspaceRegistryClass registers, retrieves, lists, and unregisters workspaces', () => {
  const registry = new WorkspaceRegistryClass();
  const schematic = makeRegistration();
  const fpga = makeRegistration({
    id: 'fpga_development',
    name: 'FPGA Development',
    icon: 'Cpu',
    perspectives: ['board', 'hdl', 'simulation'],
    defaultPerspective: 'board',
    usesInternalShell: true,
  });

  registry.register(schematic);
  registry.register(fpga);

  assert.equal(registry.has('schematic'), true);
  assert.equal(registry.has('fpga_development'), true);
  assert.equal(registry.has('missing'), false);
  assert.equal(registry.get('fpga_development')?.defaultPerspective, 'board');
  assert.equal(registry.get('fpga_development')?.usesInternalShell, true);
  assert.equal(registry.getAll().length, 2);

  assert.equal(registry.unregister('schematic'), true);
  assert.equal(registry.unregister('schematic'), false);
  assert.equal(registry.getAll().length, 1);

  registry.clear();
  assert.equal(registry.getAll().length, 0);
});

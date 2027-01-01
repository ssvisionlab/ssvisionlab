import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  filterVisibleInspectorSchemas,
  getComponentPropertySchemas,
  isHiddenInspectorParamKey,
} from './ComponentPropertyMetadata';

describe('ComponentPropertyMetadata coverage', () => {
  it('provides property schemas for every component registered in component-library/index.json', () => {
    const indexPath = path.resolve(process.cwd(), 'component-library/index.json');
    const indexData = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    const entries: string[] = indexData.components || [];
    assert.ok(entries.length > 0);

    const missing: string[] = [];
    for (const relPath of entries) {
      const defId = relPath.split('/').pop()!;
      const schemas = getComponentPropertySchemas(defId);
      if (schemas.length === 0) {
        missing.push(defId);
      }
    }

    assert.deepEqual(missing, []);
  });

  it('exposes Appearance and Electrical schemas for resistors and switches', () => {
    const resistorSchemas = getComponentPropertySchemas('resistor');
    assert.ok(resistorSchemas.some((s) => s.key === 'resistance' && s.category === 'Electrical'));
    assert.ok(resistorSchemas.some((s) => s.key === 'color' && s.category === 'Appearance'));
    assert.ok(resistorSchemas.some((s) => s.key === 'opacity' && s.category === 'Appearance'));

    const switchSchemas = getComponentPropertySchemas('spst_switch');
    assert.ok(switchSchemas.some((s) => s.key === 'state'));
  });

  it('filters managed keys like icPartNumber and voltageRating from Inspector Params', () => {
    const gateSchemas = filterVisibleInspectorSchemas(getComponentPropertySchemas('and'), 'physical');
    assert.equal(gateSchemas.some((s) => s.key === 'icPartNumber'), false);
    assert.ok(gateSchemas.some((s) => s.key === 'propagationDelay'));

    assert.equal(isHiddenInspectorParamKey('icPartNumber', 'schematic'), true);
    assert.equal(isHiddenInspectorParamKey('icPartNumber', 'physical'), true);
    assert.equal(isHiddenInspectorParamKey('icGateUnit', 'schematic'), true);
    assert.equal(isHiddenInspectorParamKey('icGateUnit', 'physical'), true);
    assert.equal(isHiddenInspectorParamKey('voltageRating', 'physical'), true);

    const resPhysical = filterVisibleInspectorSchemas(getComponentPropertySchemas('resistor'), 'physical');
    const resSchematic = filterVisibleInspectorSchemas(getComponentPropertySchemas('resistor'), 'schematic');
    assert.equal(resPhysical.some((s) => s.key === 'powerRating'), false);
    assert.equal(resSchematic.some((s) => s.key === 'powerRating'), true);
  });

  it('hides internal catalog provenance from editable component parameters', () => {
    const schemas = filterVisibleInspectorSchemas([
      { key: 'isOfficial', displayName: 'Official', type: 'boolean', defaultValue: false, category: 'General', editable: true, target: 'PROPERTY' },
      { key: 'resistance', displayName: 'Resistance', type: 'resistance', defaultValue: 1000, category: 'Electrical', editable: true, target: 'PROPERTY' },
    ], 'schematic');
    assert.deepEqual(schemas.map((schema) => schema.key), ['resistance']);
    assert.equal(isHiddenInspectorParamKey('isOfficial'), true);
  });
});


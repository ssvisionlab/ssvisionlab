import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getComponentPropertySchemas } from './ComponentPropertyMetadata';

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
});

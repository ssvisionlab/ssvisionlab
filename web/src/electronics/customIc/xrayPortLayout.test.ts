import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveXRayPortEndpointLocal, resolveXRayPortSide } from './xrayPortLayout';

describe('X-Ray port orientation', () => {
  it('resolves vertical external ports to vertical wire endpoints', () => {
    const topPort = { properties: { side: 'top', direction: 'in' } };
    const bottomPort = { properties: { side: 'bottom', direction: 'inout' } };

    assert.equal(resolveXRayPortSide(topPort), 'top');
    assert.deepEqual(resolveXRayPortEndpointLocal(resolveXRayPortSide(topPort)), { x: 0, y: 40 });
    assert.equal(resolveXRayPortSide(bottomPort), 'bottom');
    assert.deepEqual(resolveXRayPortEndpointLocal(resolveXRayPortSide(bottomPort)), { x: 0, y: -40 });
  });

  it('preserves left and right port endpoints and infers output direction when needed', () => {
    assert.deepEqual(resolveXRayPortEndpointLocal(resolveXRayPortSide({ properties: { side: 'left' } })), { x: 40, y: 0 });
    assert.deepEqual(resolveXRayPortEndpointLocal(resolveXRayPortSide({ properties: { side: 'right' } })), { x: -40, y: 0 });
    assert.equal(resolveXRayPortSide({ properties: { direction: 'out' } }), 'right');
  });
});

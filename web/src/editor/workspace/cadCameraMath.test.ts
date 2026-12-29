import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAD_MAX_ZOOM,
  CAD_MIN_ZOOM,
  clampCadZoom,
  computeFitCamera,
  screenToWorld,
  worldToScreen,
  zoomAtPoint,
  zoomByPinch,
  zoomByWheelDelta,
} from './cadCameraMath';

describe('cadCameraMath', () => {
  it('clamps zoom strictly to 25%-400% (0.25..4.0)', () => {
    assert.equal(clampCadZoom(0.05), CAD_MIN_ZOOM);
    assert.equal(clampCadZoom(0.25), 0.25);
    assert.equal(clampCadZoom(1.5), 1.5);
    assert.equal(clampCadZoom(8.0), CAD_MAX_ZOOM);
    assert.equal(clampCadZoom(Number.NaN), 1.0);
  });

  it('round-trips screen and world coordinates accurately', () => {
    const cam = { panX: 140, panY: -85, zoom: 1.75 };
    const world = screenToWorld(490, 265, cam);
    const screen = worldToScreen(world.x, world.y, cam);
    assert.ok(Math.abs(screen.x - 490) < 1e-6);
    assert.ok(Math.abs(screen.y - 265) < 1e-6);
  });

  it('keeps the world point under the cursor pinned when zooming at a point', () => {
    const cam = { panX: 100, panY: 50, zoom: 1.0 };
    const anchorX = 420;
    const anchorY = 260;
    const worldBefore = screenToWorld(anchorX, anchorY, cam);
    const next = zoomAtPoint(cam, 2.4, anchorX, anchorY);
    const worldAfter = screenToWorld(anchorX, anchorY, next);

    assert.equal(next.zoom, 2.4);
    assert.ok(Math.abs(worldAfter.x - worldBefore.x) < 1e-6);
    assert.ok(Math.abs(worldAfter.y - worldBefore.y) < 1e-6);
  });

  it('zooms in on negative wheel delta and out on positive wheel delta', () => {
    const start = { panX: 0, panY: 0, zoom: 1.0 };
    const zoomedIn = zoomByWheelDelta(start, -100, 300, 200);
    const zoomedOut = zoomByWheelDelta(start, 100, 300, 200);
    assert.ok(zoomedIn.zoom > 1.0);
    assert.ok(zoomedOut.zoom < 1.0);
  });

  it('anchors the pinch midpoint accurately while scaling', () => {
    const startCam = { panX: 60, panY: 40, zoom: 1.0 };
    const worldStart = screenToWorld(200, 150, startCam);
    const next = zoomByPinch(startCam, 100, 200, 200, 150, 260, 190);
    const screenAfter = worldToScreen(worldStart.x, worldStart.y, next);
    assert.equal(next.zoom, 2.0);
    assert.ok(Math.abs(screenAfter.x - 260) < 1e-6);
    assert.ok(Math.abs(screenAfter.y - 190) < 1e-6);
  });

  it('centers and fits content bounds within [0.25, 1.0] true pixel scale', () => {
    const fit = computeFitCamera(
      { minX: 100, minY: 200, maxX: 900, maxY: 800 },
      1000,
      700,
      50,
      1.0
    );
    assert.ok(fit.zoom >= CAD_MIN_ZOOM && fit.zoom <= 1.0);
    const centerScreen = worldToScreen(500, 500, fit);
    assert.ok(Math.abs(centerScreen.x - 500) < 1e-6);
    assert.ok(Math.abs(centerScreen.y - 350) < 1e-6);
  });
});

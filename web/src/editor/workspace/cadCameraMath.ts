/**
 * Shared infinite CAD camera math (origin-anchored top-left translate + scale).
 *
 * Transform convention:
 *   screenX = worldX * zoom + panX
 *   screenY = worldY * zoom + panY
 */

export interface CadCameraState {
  readonly panX: number;
  readonly panY: number;
  readonly zoom: number;
}

export interface WorldBounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

export const CAD_MIN_ZOOM = 0.25;
export const CAD_MAX_ZOOM = 4.0;
export const CAD_DEFAULT_ZOOM = 1.0;

export function clampCadZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return CAD_DEFAULT_ZOOM;
  return Math.min(CAD_MAX_ZOOM, Math.max(CAD_MIN_ZOOM, zoom));
}

export function screenToWorld(
  localX: number,
  localY: number,
  camera: CadCameraState
): { x: number; y: number } {
  const safeZoom = clampCadZoom(camera.zoom);
  return {
    x: (localX - camera.panX) / safeZoom,
    y: (localY - camera.panY) / safeZoom,
  };
}

export function worldToScreen(
  worldX: number,
  worldY: number,
  camera: CadCameraState
): { x: number; y: number } {
  const safeZoom = clampCadZoom(camera.zoom);
  return {
    x: worldX * safeZoom + camera.panX,
    y: worldY * safeZoom + camera.panY,
  };
}

/**
 * Zooms to `targetZoom` while pinning the world point under `(anchorX, anchorY)`.
 */
export function zoomAtPoint(
  camera: CadCameraState,
  targetZoom: number,
  anchorX: number,
  anchorY: number
): CadCameraState {
  const oldZoom = clampCadZoom(camera.zoom);
  const newZoom = clampCadZoom(targetZoom);
  if (newZoom === oldZoom) return { ...camera, zoom: oldZoom };

  const worldAnchorX = (anchorX - camera.panX) / oldZoom;
  const worldAnchorY = (anchorY - camera.panY) / oldZoom;

  return {
    zoom: newZoom,
    panX: anchorX - worldAnchorX * newZoom,
    panY: anchorY - worldAnchorY * newZoom,
  };
}

/**
 * Smooth exponential wheel zoom factor matching CAD tools.
 * Negative deltaY zooms in; positive deltaY zooms out.
 */
export function zoomByWheelDelta(
  camera: CadCameraState,
  deltaY: number,
  anchorX: number,
  anchorY: number,
  sensitivity = 0.0015
): CadCameraState {
  const clampedDelta = Math.max(-240, Math.min(240, deltaY));
  const factor = Math.exp(-clampedDelta * sensitivity);
  return zoomAtPoint(camera, camera.zoom * factor, anchorX, anchorY);
}

/**
 * Pinch-to-zoom calculation keeping the pinch midpoint anchored in world space.
 */
export function zoomByPinch(
  startCamera: CadCameraState,
  startDistance: number,
  currentDistance: number,
  startMidX: number,
  startMidY: number,
  currentMidX: number,
  currentMidY: number
): CadCameraState {
  if (startDistance <= 0 || currentDistance <= 0) return startCamera;
  const worldMidX = (startMidX - startCamera.panX) / clampCadZoom(startCamera.zoom);
  const worldMidY = (startMidY - startCamera.panY) / clampCadZoom(startCamera.zoom);
  const nextZoom = clampCadZoom(startCamera.zoom * (currentDistance / startDistance));

  return {
    zoom: nextZoom,
    panX: currentMidX - worldMidX * nextZoom,
    panY: currentMidY - worldMidY * nextZoom,
  };
}

/**
 * Computes a camera that centers and fits `bounds` inside a viewport of size
 * `(viewportWidth, viewportHeight)`, clamped to true CAD zoom bounds [0.25, 4.0].
 */
export function computeFitCamera(
  bounds: WorldBounds | null,
  viewportWidth: number,
  viewportHeight: number,
  padding = 56,
  maxAutoZoom = 1.0
): CadCameraState {
  if (viewportWidth <= 0 || viewportHeight <= 0) {
    return { panX: 0, panY: 0, zoom: CAD_DEFAULT_ZOOM };
  }
  if (!bounds) {
    return {
      panX: Math.round(viewportWidth / 2),
      panY: Math.round(viewportHeight / 2),
      zoom: CAD_DEFAULT_ZOOM,
    };
  }

  const contentW = Math.max(1, bounds.maxX - bounds.minX);
  const contentH = Math.max(1, bounds.maxY - bounds.minY);
  const availW = Math.max(80, viewportWidth - padding * 2);
  const availH = Math.max(80, viewportHeight - padding * 2);

  const rawZoom = Math.min(availW / contentW, availH / contentH, maxAutoZoom);
  const zoom = clampCadZoom(rawZoom);

  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;

  return {
    zoom,
    panX: viewportWidth / 2 - centerX * zoom,
    panY: viewportHeight / 2 - centerY * zoom,
  };
}

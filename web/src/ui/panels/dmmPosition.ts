export function clampDmmPosition(
  x: number,
  y: number,
  panelWidth: number,
  panelHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  toolbarBottom = 56,
  margin = 12
): { x: number; y: number } {
  const minX = Math.min(margin, Math.max(0, viewportWidth - panelWidth));
  const maxX = Math.max(minX, viewportWidth - panelWidth - margin);
  const minY = Math.max(margin, toolbarBottom + margin);
  const maxY = Math.max(minY, viewportHeight - panelHeight - margin);
  return {
    x: Math.min(Math.max(x, minX), maxX),
    y: Math.min(Math.max(y, minY), maxY),
  };
}

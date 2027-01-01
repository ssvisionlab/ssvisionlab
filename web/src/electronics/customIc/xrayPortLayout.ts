export type XRayPortSide = 'left' | 'right' | 'top' | 'bottom';

export function resolveXRayPortSide(comp: any): XRayPortSide {
  const side = String(comp?.properties?.side || comp?.metadata?.side || '').toLowerCase();
  if (side === 'left' || side === 'right' || side === 'top' || side === 'bottom') return side;
  const direction = String(comp?.properties?.direction || comp?.metadata?.direction || '').toUpperCase();
  return direction === 'OUT' || direction === 'OUTPUT' ? 'right' : 'left';
}

export function resolveXRayPortEndpointLocal(side: XRayPortSide): { x: number; y: number } {
  if (side === 'right') return { x: -40, y: 0 };
  if (side === 'top') return { x: 0, y: 40 };
  if (side === 'bottom') return { x: 0, y: -40 };
  return { x: 40, y: 0 };
}

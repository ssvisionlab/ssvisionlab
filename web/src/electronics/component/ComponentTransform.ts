/**
 * Positional coordinates representing the component placement on the canvas.
 */
export interface ComponentPosition {
  readonly x: number;
  readonly y: number;
}

/**
 * Scale factors representing the dimensional scaling of the component.
 */
export interface ComponentScale {
  readonly x: number;
  readonly y: number;
}

/**
 * Transform state of a canvas component instance.
 */
export interface ComponentTransform {
  /**
   * Positional coordinates on the 2D plane.
   */
  readonly position: ComponentPosition;

  /**
   * Angle rotation of the component in degrees (typically 0, 90, 180, 270).
   */
  readonly rotation: number;

  /**
   * Scaling values.
   */
  readonly scale: ComponentScale;
}

export interface SvgDimensions {
  minX: number;
  minY: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

// Caching system for parsed SVG dimensions and visible artwork bounds
const svgDimensionsCache = new WeakMap<any, SvgDimensions>();
const rawSvgDimensionsCache = new Map<string, SvgDimensions>();

const artworkBoundsCache = new WeakMap<any, BoundingBox>();
const rawArtworkBoundsCache = new Map<string, BoundingBox>();

/**
 * Retrieves and caches the viewport dimensions (viewBox or width/height) from a component's SVG content.
 */
export function getComponentSvgDimensions(comp: any): SvgDimensions {
  if (svgDimensionsCache.has(comp)) {
    return svgDimensionsCache.get(comp)!;
  }

  // Check for pre-calculated normalized bounds from ASGNE
  const bounds = comp.normalizedBounds || comp.definition?.normalizedBounds || comp.assetReference?.normalizedBounds;
  if (bounds) {
    const dims: SvgDimensions = {
      minX: bounds.x,
      minY: bounds.y,
      width: bounds.width,
      height: bounds.height,
      centerX: bounds.x + bounds.width / 2,
      centerY: bounds.y + bounds.height / 2
    };
    svgDimensionsCache.set(comp, dims);
    return dims;
  }

  const rawSvg = comp.assetReference?.schematicSvgContent || comp.definition?.componentSvg || (comp.definition as any)?.componentSvgContent || '';
  
  if (rawSvgDimensionsCache.has(rawSvg)) {
    const dims = rawSvgDimensionsCache.get(rawSvg)!;
    svgDimensionsCache.set(comp, dims);
    return dims;
  }

  let minX = 0;
  let minY = 0;
  let w = 50;
  let h = 50;

  const svgTagMatch = rawSvg.match(/<svg([^>]+)>/i);
  if (svgTagMatch) {
    const attrs = svgTagMatch[1];
    const viewBoxMatch = attrs.match(/viewBox\s*=\s*["']([^"']+)["']/i);
    if (viewBoxMatch) {
      const parts = viewBoxMatch[1].trim().split(/\s+/).map(parseFloat);
      if (parts.length === 4 && parts.every((p: number) => !isNaN(p))) {
        minX = parts[0];
        minY = parts[1];
        w = parts[2];
        h = parts[3];
      }
    } else {
      const widthMatch = attrs.match(/width\s*=\s*["']([^"']+)["']/i);
      const heightMatch = attrs.match(/height\s*=\s*["']([^"']+)["']/i);
      if (widthMatch) w = parseFloat(widthMatch[1]) || 50;
      if (heightMatch) h = parseFloat(heightMatch[1]) || 50;
    }
  }

  const dims: SvgDimensions = {
    minX,
    minY,
    width: w,
    height: h,
    centerX: minX + w / 2,
    centerY: minY + h / 2
  };

  rawSvgDimensionsCache.set(rawSvg, dims);
  svgDimensionsCache.set(comp, dims);
  return dims;
}

/**
 * Computes and caches the precise local bounding box of the visible artwork elements
 * (excluding interaction overlays like selection/hover rects or pins).
 */
export function getVisibleArtworkBounds(comp: any): BoundingBox {
  if (artworkBoundsCache.has(comp)) {
    return artworkBoundsCache.get(comp)!;
  }

  // Check for pre-calculated visible bounds from ASGNE
  const visible = comp.visibleBounds || comp.definition?.visibleBounds || comp.assetReference?.visibleBounds;
  if (visible) {
    artworkBoundsCache.set(comp, visible);
    return visible;
  }

  const rawSvg = comp.assetReference?.schematicSvgContent || comp.definition?.componentSvg || '';
  if (rawArtworkBoundsCache.has(rawSvg)) {
    const b = rawArtworkBoundsCache.get(rawSvg)!;
    artworkBoundsCache.set(comp, b);
    return b;
  }

  const compId = comp.definitionId || comp.definition?.id || '';
  const lowerId = compId.toLowerCase();
  let knownBounds: BoundingBox | null = null;
  if (lowerId.includes('resistor')) {
    knownBounds = { x: -23, y: -5, width: 46, height: 10 };
  } else if (lowerId.includes('capacitor')) {
    knownBounds = { x: -23, y: -10, width: 46, height: 20 };
  } else if (lowerId.includes('led')) {
    knownBounds = { x: -23, y: -14, width: 46, height: 22 };
  } else if (lowerId.includes('battery')) {
    knownBounds = { x: -23, y: -10, width: 46, height: 20 };
  } else if (lowerId.includes('ground')) {
    knownBounds = { x: -10, y: -13, width: 20, height: 21 };
  } else if (lowerId.includes('fuse')) {
    knownBounds = { x: -23, y: -5, width: 46, height: 10 };
  } else if (lowerId.includes('diode') && !lowerId.includes('zener')) {
    knownBounds = { x: -23, y: -8, width: 46, height: 16 };
  } else if (lowerId.includes('zener')) {
    knownBounds = { x: -23, y: -8, width: 46, height: 16 };
  } else if (lowerId.includes('inductor')) {
    knownBounds = { x: -23, y: -5, width: 46, height: 10 };
  } else if (lowerId.includes('potentiometer')) {
    knownBounds = { x: -23, y: -5, width: 46, height: 28 };
  } else if (lowerId.includes('push_button') || lowerId.includes('push-button')) {
    knownBounds = { x: -23, y: -11, width: 46, height: 14 };
  } else if (lowerId.includes('switch')) {
    knownBounds = { x: -23, y: -8, width: 46, height: 11 };
  } else if (lowerId.includes('junction')) {
    knownBounds = { x: -8, y: -8, width: 16, height: 16 };
  }

  if (knownBounds) {
    rawArtworkBoundsCache.set(rawSvg, knownBounds);
    artworkBoundsCache.set(comp, knownBounds);
    return knownBounds;
  }

  const dims = getComponentSvgDimensions(comp);

  if (typeof window !== 'undefined' && rawSvg) {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(rawSvg, 'image/svg+xml');
      const svg = doc.documentElement;
      
      const visualElements = svg.querySelectorAll('path, rect, circle, ellipse, line, polygon, polyline');
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      let foundAny = false;

      visualElements.forEach(el => {
        // Skip metadata, interaction groups, or overlays
        if (
          el.id === 'selection-group' || 
          el.id === 'hover-group' || 
          el.id === 'pins-interactive-overlay' || 
          el.classList.contains('component-hit-box') ||
          el.getAttribute('id') === 'selection-group' ||
          el.getAttribute('id') === 'hover-group' ||
          el.getAttribute('id') === 'pins-interactive-overlay'
        ) {
          return;
        }

        const tagName = el.tagName.toLowerCase();
        if (tagName === 'rect') {
          const rx = parseFloat(el.getAttribute('x') || '0');
          const ry = parseFloat(el.getAttribute('y') || '0');
          const rw = parseFloat(el.getAttribute('width') || '0');
          const rh = parseFloat(el.getAttribute('height') || '0');
          minX = Math.min(minX, rx);
          minY = Math.min(minY, ry);
          maxX = Math.max(maxX, rx + rw);
          maxY = Math.max(maxY, ry + rh);
          foundAny = true;
        } else if (tagName === 'circle') {
          const cx = parseFloat(el.getAttribute('cx') || '0');
          const cy = parseFloat(el.getAttribute('cy') || '0');
          const r = parseFloat(el.getAttribute('r') || '0');
          minX = Math.min(minX, cx - r);
          minY = Math.min(minY, cy - r);
          maxX = Math.max(maxX, cx + r);
          maxY = Math.max(maxY, cy + r);
          foundAny = true;
        } else if (tagName === 'ellipse') {
          const cx = parseFloat(el.getAttribute('cx') || '0');
          const cy = parseFloat(el.getAttribute('cy') || '0');
          const rx = parseFloat(el.getAttribute('rx') || '0');
          const ry = parseFloat(el.getAttribute('ry') || '0');
          minX = Math.min(minX, cx - rx);
          minY = Math.min(minY, cy - ry);
          maxX = Math.max(maxX, cx + rx);
          maxY = Math.max(maxY, cy + ry);
          foundAny = true;
        } else if (tagName === 'line') {
          const x1 = parseFloat(el.getAttribute('x1') || '0');
          const y1 = parseFloat(el.getAttribute('y1') || '0');
          const x2 = parseFloat(el.getAttribute('x2') || '0');
          const y2 = parseFloat(el.getAttribute('y2') || '0');
          minX = Math.min(minX, x1, x2);
          minY = Math.min(minY, y1, y2);
          maxX = Math.max(maxX, x1, x2);
          maxY = Math.max(maxY, y1, y2);
          foundAny = true;
        } else if (tagName === 'path') {
          const d = el.getAttribute('d') || '';
          const matches = d.match(/[-+]?[0-9]*\.?[0-9]+/g);
          if (matches) {
            const coords = matches.map(parseFloat);
            for (let i = 0; i < coords.length; i += 2) {
              if (i < coords.length) {
                const px = coords[i];
                if (!isNaN(px)) {
                  minX = Math.min(minX, px);
                  maxX = Math.max(maxX, px);
                }
              }
              if (i + 1 < coords.length) {
                const py = coords[i + 1];
                if (!isNaN(py)) {
                  minY = Math.min(minY, py);
                  maxY = Math.max(maxY, py);
                }
              }
            }
            foundAny = true;
          }
        } else if (tagName === 'polygon' || tagName === 'polyline') {
          const pointsAttr = el.getAttribute('points') || '';
          const matches = pointsAttr.match(/[-+]?[0-9]*\.?[0-9]+/g);
          if (matches) {
            const coords = matches.map(parseFloat);
            for (let i = 0; i < coords.length; i += 2) {
              if (i < coords.length) {
                const px = coords[i];
                if (!isNaN(px)) {
                  minX = Math.min(minX, px);
                  maxX = Math.max(maxX, px);
                }
              }
              if (i + 1 < coords.length) {
                const py = coords[i + 1];
                if (!isNaN(py)) {
                  minY = Math.min(minY, py);
                  maxY = Math.max(maxY, py);
                }
              }
            }
            foundAny = true;
          }
        }
      });

      if (foundAny && isFinite(minX) && isFinite(minY) && isFinite(maxX) && isFinite(maxY)) {
        const bounds: BoundingBox = {
          x: minX,
          y: minY,
          width: maxX - minX,
          height: maxY - minY
        };
        rawArtworkBoundsCache.set(rawSvg, bounds);
        artworkBoundsCache.set(comp, bounds);
        return bounds;
      }
    } catch (e) {
      console.warn('getVisibleArtworkBounds parsing failed, falling back to SvgDimensions', e);
    }
  }

  const bounds: BoundingBox = {
    x: dims.minX,
    y: dims.minY,
    width: dims.width,
    height: dims.height
  };
  rawArtworkBoundsCache.set(rawSvg, bounds);
  artworkBoundsCache.set(comp, bounds);
  return bounds;
}

/**
 * Transforms a local SVG coordinate to world/workspace coordinates.
 * This is the SINGLE math authority for component rotation, flipping, scale, and origin offset.
 */
export function transformLocalToWorkspace(
  localPt: { x: number; y: number },
  transform: ComponentTransform,
  svgDimensions: SvgDimensions
): { x: number; y: number } {
  const cx = svgDimensions.centerX;
  const cy = svgDimensions.centerY;
  const scaleX = transform.scale?.x !== undefined ? transform.scale.x : 1;
  const scaleY = transform.scale?.y !== undefined ? transform.scale.y : 1;

  // 1. Shift relative to center
  const dx = localPt.x - cx;
  const dy = localPt.y - cy;

  // 2. Scale & Flip
  const sx = dx * scaleX;
  const sy = dy * scaleY;

  // 3. Rotate around center
  const rad = (transform.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rotX = sx * cos - sy * sin;
  const rotY = sx * sin + sy * cos;

  // 4. Move back to center and add component's world/workspace position
  return {
    x: transform.position.x + cx + rotX,
    y: transform.position.y + cy + rotY
  };
}

/**
 * Transforms a world/workspace coordinate to local SVG coordinates.
 * This is the mathematical inverse of transformLocalToWorkspace.
 */
export function transformWorkspaceToLocal(
  workspacePt: { x: number; y: number },
  transform: ComponentTransform,
  svgDimensions: SvgDimensions
): { x: number; y: number } {
  const cx = svgDimensions.centerX;
  const cy = svgDimensions.centerY;
  const scaleX = transform.scale?.x !== undefined ? transform.scale.x : 1;
  const scaleY = transform.scale?.y !== undefined ? transform.scale.y : 1;

  // 1. Subtract component position and visual center
  const rx = workspacePt.x - transform.position.x - cx;
  const ry = workspacePt.y - transform.position.y - cy;

  // 2. Inverse Rotate (rotate by -rotation)
  const rad = (transform.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const sx = rx * cos + ry * sin;
  const sy = -rx * sin + ry * cos;

  // 3. Inverse Scale / Flip
  const dx = sx / (scaleX || 1);
  const dy = sy / (scaleY || 1);

  // 4. Move back from center
  return {
    x: dx + cx,
    y: dy + cy
  };
}

/**
 * Calculates the tight workspace-aligned bounding box of a component.
 * Can either use the viewBox (false) or the precise visible artwork bounds (true).
 */
export function getComponentWorkspaceBounds(
  comp: { assetReference?: { schematicSvgContent?: string }; definition?: any; transform: ComponentTransform },
  useVisibleArtwork: boolean
): BoundingBox {
  const svgDims = getComponentSvgDimensions(comp);
  const localBounds = useVisibleArtwork 
    ? getVisibleArtworkBounds(comp) 
    : { x: svgDims.minX, y: svgDims.minY, width: svgDims.width, height: svgDims.height };

  const corners = [
    { x: localBounds.x, y: localBounds.y },
    { x: localBounds.x + localBounds.width, y: localBounds.y },
    { x: localBounds.x + localBounds.width, y: localBounds.y + localBounds.height },
    { x: localBounds.x, y: localBounds.y + localBounds.height }
  ];

  const transformedCorners = corners.map(pt => transformLocalToWorkspace(pt, comp.transform, svgDims));

  const xs = transformedCorners.map(c => c.x);
  const ys = transformedCorners.map(c => c.y);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);

  return {
    x: xMin,
    y: yMin,
    width: xMax - xMin,
    height: yMax - yMin
  };
}

/**
 * Resolves the absolute world position of a component pin based on its local definition and active transform.
 * This is the SINGLE source of truth for pin location mapping in the workspace.
 */
export function resolvePinWorldPosition(
  comp: any,
  pin: { name: string; id?: string }
): { x: number; y: number } {
  const relativePins = comp.assetReference?.pins || comp.definition?.pins || [];
  const relativeMatch = relativePins.find(
    (p: any) => p.name === pin.name || p.id === pin.name || (pin.id && (p.id === pin.id || p.name === pin.id))
  );

  const relX = relativeMatch ? relativeMatch.position?.x ?? relativeMatch.x ?? 0 : 0;
  const relY = relativeMatch ? relativeMatch.position?.y ?? relativeMatch.y ?? 0 : 0;

  const svgDims = getComponentSvgDimensions(comp);
  return transformLocalToWorkspace({ x: relX, y: relY }, comp.transform, svgDims);
}


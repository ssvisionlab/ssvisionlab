import { InteractionTheme } from '../../theme/InteractionTheme';

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AnalyzedGeometry {
  visibleBounds: BoundingBox;
  normalizedBounds: BoundingBox;
}

/**
 * 2D Affine Transform Matrix [a, b, c, d, e, f] representing:
 * x' = a*x + c*y + e
 * y' = b*x + d*y + f
 */
type Matrix = [number, number, number, number, number, number];

const IDENTITY_MATRIX: Matrix = [1, 0, 0, 1, 0, 0];

function multiplyMatrices(m1: Matrix, m2: Matrix): Matrix {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],         // a
    m1[1] * m2[0] + m1[3] * m2[1],         // b
    m1[0] * m2[2] + m1[2] * m2[3],         // c
    m1[1] * m2[2] + m1[3] * m2[3],         // d
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4], // e
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5]  // f
  ];
}

function applyMatrix(m: Matrix, x: number, y: number): { x: number; y: number } {
  return {
    x: m[0] * x + m[2] * y + m[4],
    y: m[1] * x + m[3] * y + m[5]
  };
}

/**
 * Parses individual SVG transform attributes into a Matrix.
 */
function parseTransform(transformStr: string): Matrix {
  if (!transformStr) {
    return IDENTITY_MATRIX;
  }

  let result = IDENTITY_MATRIX;
  // Match functions: translate, scale, rotate, matrix, skewX, skewY
  const funcRegex = /([a-zA-Z]+)\s*\(([^)]+)\)/g;
  let match;

  while ((match = funcRegex.exec(transformStr)) !== null) {
    const name = match[1].toLowerCase();
    const args = match[2].trim().split(/[\s,]+/).map(parseFloat);

    if (args.some(isNaN)) {
      continue;
    }

    let local: Matrix = IDENTITY_MATRIX;

    if (name === 'translate') {
      const tx = args[0];
      const ty = args[1] !== undefined ? args[1] : 0;
      local = [1, 0, 0, 1, tx, ty];
    } else if (name === 'scale') {
      const sx = args[0];
      const sy = args[1] !== undefined ? args[1] : sx;
      local = [sx, 0, 0, sy, 0, 0];
    } else if (name === 'rotate') {
      const angle = args[0];
      const rad = (angle * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);

      if (args.length >= 3) {
        // rotate around (cx, cy) -> translate(cx, cy) rotate(angle) translate(-cx, -cy)
        const cx = args[1];
        const cy = args[2];
        const t1: Matrix = [1, 0, 0, 1, cx, cy];
        const r: Matrix = [cos, sin, -sin, cos, 0, 0];
        const t2: Matrix = [1, 0, 0, 1, -cx, -cy];
        local = multiplyMatrices(multiplyMatrices(t1, r), t2);
      } else {
        local = [cos, sin, -sin, cos, 0, 0];
      }
    } else if (name === 'matrix' && args.length === 6) {
      local = [args[0], args[1], args[2], args[3], args[4], args[5]];
    } else if (name === 'skewx') {
      const angle = args[0];
      local = [1, 0, Math.tan((angle * Math.PI) / 180), 1, 0, 0];
    } else if (name === 'skewy') {
      const angle = args[0];
      local = [1, Math.tan((angle * Math.PI) / 180), 0, 1, 0, 0];
    }

    result = multiplyMatrices(result, local);
  }

  return result;
}

/**
 * Tokenizes and parses SVG path d string into endpoints and control coordinates.
 */
function parsePathPoints(d: string): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = [];
  if (!d) return points;

  // Tokenize d into commands (alphabetic) and numbers
  const tokenRegex = /([a-df-z])|(-?\d*\.?\d+(?:[eE][-+]?\d+)?)/gi;
  const tokens: string[] = [];
  let match;
  while ((match = tokenRegex.exec(d)) !== null) {
    tokens.push(match[0]);
  }

  let i = 0;
  let cx = 0;
  let cy = 0;
  let startX = 0;
  let startY = 0;

  while (i < tokens.length) {
    const token = tokens[i];
    if (/^[a-df-z]$/i.test(token)) {
      const cmd = token;
      i++;
      const args: number[] = [];
      while (i < tokens.length && !/^[a-df-z]$/i.test(tokens[i])) {
        args.push(parseFloat(tokens[i]));
        i++;
      }

      const lowerCmd = cmd.toLowerCase();
      if (lowerCmd === 'm') {
        let isFirst = true;
        for (let j = 0; j < args.length; j += 2) {
          if (j + 1 < args.length) {
            const x = args[j];
            const y = args[j + 1];
            if (cmd === 'm') {
              cx += x;
              cy += y;
            } else {
              cx = x;
              cy = y;
            }
            if (isFirst) {
              startX = cx;
              startY = cy;
              isFirst = false;
            }
            points.push({ x: cx, y: cy });
          }
        }
      } else if (lowerCmd === 'l') {
        for (let j = 0; j < args.length; j += 2) {
          if (j + 1 < args.length) {
            const x = args[j];
            const y = args[j + 1];
            if (cmd === 'l') {
              cx += x;
              cy += y;
            } else {
              cx = x;
              cy = y;
            }
            points.push({ x: cx, y: cy });
          }
        }
      } else if (lowerCmd === 'h') {
        for (let j = 0; j < args.length; j++) {
          const x = args[j];
          if (cmd === 'h') {
            cx += x;
          } else {
            cx = x;
          }
          points.push({ x: cx, y: cy });
        }
      } else if (lowerCmd === 'v') {
        for (let j = 0; j < args.length; j++) {
          const y = args[j];
          if (cmd === 'v') {
            cy += y;
          } else {
            cy = y;
          }
          points.push({ x: cx, y: cy });
        }
      } else if (lowerCmd === 'c') {
        for (let j = 0; j < args.length; j += 6) {
          if (j + 5 < args.length) {
            let x1 = args[j];
            let y1 = args[j + 1];
            let x2 = args[j + 2];
            let y2 = args[j + 3];
            let x = args[j + 4];
            let y = args[j + 5];

            if (cmd === 'c') {
              x1 += cx; y1 += cy;
              x2 += cx; y2 += cy;
              x += cx; y += cy;
            }
            points.push({ x: x1, y: y1 });
            points.push({ x: x2, y: y2 });
            points.push({ x, y });
            cx = x;
            cy = y;
          }
        }
      } else if (lowerCmd === 's') {
        for (let j = 0; j < args.length; j += 4) {
          if (j + 3 < args.length) {
            let x2 = args[j];
            let y2 = args[j + 1];
            let x = args[j + 2];
            let y = args[j + 3];

            if (cmd === 's') {
              x2 += cx; y2 += cy;
              x += cx; y += cy;
            }
            points.push({ x: x2, y: y2 });
            points.push({ x, y });
            cx = x;
            cy = y;
          }
        }
      } else if (lowerCmd === 'q') {
        for (let j = 0; j < args.length; j += 4) {
          if (j + 3 < args.length) {
            let x1 = args[j];
            let y1 = args[j + 1];
            let x = args[j + 2];
            let y = args[j + 3];

            if (cmd === 'q') {
              x1 += cx; y1 += cy;
              x += cx; y += cy;
            }
            points.push({ x: x1, y: y1 });
            points.push({ x, y });
            cx = x;
            cy = y;
          }
        }
      } else if (lowerCmd === 't') {
        for (let j = 0; j < args.length; j += 2) {
          if (j + 1 < args.length) {
            let x = args[j];
            let y = args[j + 1];

            if (cmd === 't') {
              x += cx; y += cy;
            }
            points.push({ x, y });
            cx = x;
            cy = y;
          }
        }
      } else if (lowerCmd === 'a') {
        for (let j = 0; j < args.length; j += 7) {
          if (j + 6 < args.length) {
            const rx = args[j];
            const ry = args[j + 1];
            let x = args[j + 5];
            let y = args[j + 6];

            if (cmd === 'a') {
              x += cx; y += cy;
            }
            points.push({ x, y });
            // Add arc bounds helpers
            points.push({ x: cx - rx, y: cy - ry });
            points.push({ x: cx + rx, y: cy + ry });
            points.push({ x: x - rx, y: y - ry });
            points.push({ x: x + rx, y: y + ry });
            cx = x;
            cy = y;
          }
        }
      } else if (lowerCmd === 'z') {
        cx = startX;
        cy = startY;
        points.push({ x: cx, y: cy });
      }
    } else {
      if (i + 1 < tokens.length) {
        cx = parseFloat(tokens[i]);
        cy = parseFloat(tokens[i + 1]);
        points.push({ x: cx, y: cy });
        i += 2;
      } else {
        i++;
      }
    }
  }

  // Fallback
  if (points.length === 0) {
    const numRegex = /[-+]?[0-9]*\.?[0-9]+/g;
    const matches = d.match(numRegex);
    if (matches) {
      const coords = matches.map(parseFloat);
      for (let j = 0; j < coords.length; j += 2) {
        if (j + 1 < coords.length) {
          points.push({ x: coords[j], y: coords[j + 1] });
        }
      }
    }
  }

  return points;
}

interface SimpleNode {
  tagName: string;
  attributes: Record<string, string>;
  children: SimpleNode[];
  textContent: string;
}

/**
 * Lightweight, environmental-agnostic XML/SVG string parser.
 */
function parseSVGString(svgStr: string): SimpleNode {
  const tagRegex = /<(\/?[a-zA-Z0-9:-]+)([^>]*?)(\/?)>/g;
  let match;
  const root: SimpleNode = { tagName: 'root', attributes: {}, children: [], textContent: '' };
  const stack: SimpleNode[] = [root];
  let lastIndex = 0;

  while ((match = tagRegex.exec(svgStr)) !== null) {
    const tagName = match[1];
    const attrStr = match[2];
    const isSelfClosing = match[3] === '/' || ['line', 'circle', 'ellipse', 'rect', 'path', 'polygon', 'polyline', 'image', 'use'].includes(tagName.toLowerCase());
    const isClosing = tagName.startsWith('/');

    const textBetween = svgStr.substring(lastIndex, match.index).trim();
    if (textBetween && stack.length > 0) {
      stack[stack.length - 1].textContent += textBetween;
    }
    lastIndex = tagRegex.lastIndex;

    if (isClosing) {
      if (stack.length > 1) {
        stack.pop();
      }
    } else {
      const attributes: Record<string, string> = {};
      const attrRegex = /([a-zA-Z0-9:-]+)\s*=\s*["']([^"']*)["']/g;
      let attrMatch;
      while ((attrMatch = attrRegex.exec(attrStr)) !== null) {
        attributes[attrMatch[1]] = attrMatch[2];
      }

      const newNode: SimpleNode = {
        tagName: tagName.toLowerCase(),
        attributes,
        children: [],
        textContent: ''
      };

      if (stack.length > 0) {
        stack[stack.length - 1].children.push(newNode);
      }

      if (!isSelfClosing && !tagName.startsWith('?')) {
        stack.push(newNode);
      }
    }
  }

  return root.children.find(c => c.tagName === 'svg') || root;
}

/**
 * Automatic SVG Geometry Normalization Engine (ASGNE) Analyzer.
 */
export class SVGGeometryAnalyzer {
  /**
   * Evaluates the visible bounds of the SVG components.
   * Includes stroke-widths, terminal circles, leads, polygons.
   */
  public static analyze(svgString: string): AnalyzedGeometry {
    if (!svgString) {
      return {
        visibleBounds: { x: -20, y: -20, width: 40, height: 40 },
        normalizedBounds: { x: -24, y: -24, width: 48, height: 48 }
      };
    }

    const root = parseSVGString(svgString);

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let foundAny = false;

    const addPoint = (x: number, y: number, extra: number) => {
      if (isNaN(x) || isNaN(y)) return;
      minX = Math.min(minX, x - extra);
      maxX = Math.max(maxX, x + extra);
      minY = Math.min(minY, y - extra);
      maxY = Math.max(maxY, y + extra);
      foundAny = true;
    };

    const addBounds = (x1: number, y1: number, x2: number, y2: number, extra: number) => {
      addPoint(x1, y1, extra);
      addPoint(x2, y2, extra);
    };

    const traverse = (node: SimpleNode, parentMatrix: Matrix) => {
      const id = node.attributes['id'] || '';
      const className = node.attributes['class'] || '';

      // Skip metadata, interaction groups, or overlays
      if (
        id === 'selection-group' ||
        id === 'hover-group' ||
        id === 'pins-interactive-overlay' ||
        className.includes('component-hit-box') ||
        className.includes('pins-interactive-overlay') ||
        className.includes('selection-group') ||
        className.includes('hover-group')
      ) {
        return;
      }

      const transformAttr = node.attributes['transform'] || '';
      const localMatrix = parseTransform(transformAttr);
      const currentMatrix = multiplyMatrices(parentMatrix, localMatrix);

      let strokeWidth = 0;
      const stroke = node.attributes['stroke'];
      if (stroke && stroke !== 'none') {
        const swAttr = node.attributes['stroke-width'];
        strokeWidth = swAttr ? parseFloat(swAttr) : 1.0;
      }

      const tagName = node.tagName;
      const scale = Math.sqrt((currentMatrix[0] * currentMatrix[0] + currentMatrix[1] * currentMatrix[1] + currentMatrix[2] * currentMatrix[2] + currentMatrix[3] * currentMatrix[3]) / 2);
      const scaledStroke = strokeWidth * scale;

      if (tagName === 'line') {
        const x1 = parseFloat(node.attributes['x1'] || '0');
        const y1 = parseFloat(node.attributes['y1'] || '0');
        const x2 = parseFloat(node.attributes['x2'] || '0');
        const y2 = parseFloat(node.attributes['y2'] || '0');

        const p1 = applyMatrix(currentMatrix, x1, y1);
        const p2 = applyMatrix(currentMatrix, x2, y2);

        addPoint(p1.x, p1.y, scaledStroke / 2);
        addPoint(p2.x, p2.y, scaledStroke / 2);
      } else if (tagName === 'circle') {
        const cx = parseFloat(node.attributes['cx'] || '0');
        const cy = parseFloat(node.attributes['cy'] || '0');
        const r = parseFloat(node.attributes['r'] || '0');

        const center = applyMatrix(currentMatrix, cx, cy);
        const scaledR = r * scale;

        addBounds(
          center.x - scaledR,
          center.y - scaledR,
          center.x + scaledR,
          center.y + scaledR,
          scaledStroke / 2
        );
      } else if (tagName === 'ellipse') {
        const cx = parseFloat(node.attributes['cx'] || '0');
        const cy = parseFloat(node.attributes['cy'] || '0');
        const rx = parseFloat(node.attributes['rx'] || '0');
        const ry = parseFloat(node.attributes['ry'] || '0');

        const p1 = applyMatrix(currentMatrix, cx - rx, cy);
        const p2 = applyMatrix(currentMatrix, cx + rx, cy);
        const p3 = applyMatrix(currentMatrix, cx, cy - ry);
        const p4 = applyMatrix(currentMatrix, cx, cy + ry);

        [p1, p2, p3, p4].forEach(p => addPoint(p.x, p.y, scaledStroke / 2));
      } else if (tagName === 'rect') {
        const rx = parseFloat(node.attributes['x'] || '0');
        const ry = parseFloat(node.attributes['y'] || '0');
        const rw = parseFloat(node.attributes['width'] || '0');
        const rh = parseFloat(node.attributes['height'] || '0');

        const p1 = applyMatrix(currentMatrix, rx, ry);
        const p2 = applyMatrix(currentMatrix, rx + rw, ry);
        const p3 = applyMatrix(currentMatrix, rx + rw, ry + rh);
        const p4 = applyMatrix(currentMatrix, rx, ry + rh);

        [p1, p2, p3, p4].forEach(p => addPoint(p.x, p.y, scaledStroke / 2));
      } else if (tagName === 'polygon' || tagName === 'polyline') {
        const pointsAttr = node.attributes['points'] || '';
        const matches = pointsAttr.match(/[-+]?[0-9]*\.?[0-9]+/g);
        if (matches) {
          const coords = matches.map(parseFloat);
          for (let j = 0; j < coords.length; j += 2) {
            if (j + 1 < coords.length) {
              const pt = applyMatrix(currentMatrix, coords[j], coords[j + 1]);
              addPoint(pt.x, pt.y, scaledStroke / 2);
            }
          }
        }
      } else if (tagName === 'path') {
        const dAttr = node.attributes['d'] || '';
        const points = parsePathPoints(dAttr);
        points.forEach(pt => {
          const pTrans = applyMatrix(currentMatrix, pt.x, pt.y);
          addPoint(pTrans.x, pTrans.y, scaledStroke / 2);
        });
      } else if (tagName === 'text') {
        const x = parseFloat(node.attributes['x'] || '0');
        const y = parseFloat(node.attributes['y'] || '0');
        const fontSizeAttr = node.attributes['font-size'] || '10';
        const fontSize = parseFloat(fontSizeAttr) || 10;
        const textAnchor = node.attributes['text-anchor'] || 'start';
        const textContent = node.textContent || '';
        const textLength = textContent.length || 1;

        let localMinX = x;
        let localMaxX = x;
        const localMinY = y - fontSize * 0.8;
        const localMaxY = y + fontSize * 0.2;

        if (textAnchor === 'middle') {
          localMinX = x - (fontSize * textLength * 0.3);
          localMaxX = x + (fontSize * textLength * 0.3);
        } else if (textAnchor === 'end') {
          localMinX = x - (fontSize * textLength * 0.6);
          localMaxX = x;
        } else {
          localMinX = x;
          localMaxX = x + (fontSize * textLength * 0.6);
        }

        const p1 = applyMatrix(currentMatrix, localMinX, localMinY);
        const p2 = applyMatrix(currentMatrix, localMaxX, localMinY);
        const p3 = applyMatrix(currentMatrix, localMaxX, localMaxY);
        const p4 = applyMatrix(currentMatrix, localMinX, localMaxY);

        [p1, p2, p3, p4].forEach(p => addPoint(p.x, p.y, scaledStroke / 2));
      } else if (tagName === 'image') {
        const x = parseFloat(node.attributes['x'] || '0');
        const y = parseFloat(node.attributes['y'] || '0');
        const width = parseFloat(node.attributes['width'] || '0');
        const height = parseFloat(node.attributes['height'] || '0');

        const p1 = applyMatrix(currentMatrix, x, y);
        const p2 = applyMatrix(currentMatrix, x + width, y);
        const p3 = applyMatrix(currentMatrix, x + width, y + height);
        const p4 = applyMatrix(currentMatrix, x, y + height);

        [p1, p2, p3, p4].forEach(p => addPoint(p.x, p.y, scaledStroke / 2));
      }

      node.children.forEach(child => traverse(child, currentMatrix));
    };

    traverse(root, IDENTITY_MATRIX);

    let vBounds: BoundingBox;

    if (foundAny && isFinite(minX) && isFinite(minY) && isFinite(maxX) && isFinite(maxY)) {
      vBounds = {
        x: minX,
        y: minY,
        width: maxX - minX,
        height: maxY - minY
      };
    } else {
      // Look at root viewBox fallback
      const viewBoxAttr = root.attributes['viewbox'] || root.attributes['viewBox'] || '';
      const parts = viewBoxAttr.trim().split(/[\s,]+/).map(parseFloat);
      if (parts.length === 4 && parts.every(p => !isNaN(p))) {
        vBounds = {
          x: parts[0],
          y: parts[1],
          width: parts[2],
          height: parts[3]
        };
      } else {
        const w = parseFloat(root.attributes['width']) || 50;
        const h = parseFloat(root.attributes['height']) || 50;
        vBounds = {
          x: -w / 2,
          y: -h / 2,
          width: w,
          height: h
        };
      }
    }

    // Expand margin using central theme property
    const margin = InteractionTheme.ArtworkMargin;
    const nBounds: BoundingBox = {
      x: vBounds.x - margin,
      y: vBounds.y - margin,
      width: vBounds.width + 2 * margin,
      height: vBounds.height + 2 * margin
    };

    return {
      visibleBounds: vBounds,
      normalizedBounds: nBounds
    };
  }
}

import { Renderer } from './Renderer';
import { RenderContext } from './RenderContext';
import { Component } from '../../../electronics/component/Component';
import { SVGParser } from './SVGParser';
import { ComponentAppearanceEngine } from '../../../electronics/component/AppearanceEngine';
import { 
  getComponentSvgDimensions, 
  getVisibleArtworkBounds, 
  SvgDimensions 
} from '../../../electronics/component/ComponentTransform';
import {
  SymbolHitbox
} from '../../symbols';
import {
  SCHEMATIC_THEME,
  buildGateThumbnailSvg,
  isIcBoxRenderType,
  isSingleLogicGateDefinition,
  normalizeSymbolSvgMarkup,
  renderGenericIcBoxSvg,
  resolveComponentRenderScale,
  resolveGateKind,
} from '../../../editor/workspace/schematicTheme';
import {
  buildPhysicalComponentSvg,
  canRenderPhysicalOverride,
  getPhysicalRenderKey,
  getSevenSegmentRenderKey,
  resolveSevenSegmentStates,
  SEVEN_SEGMENT_KEYS,
} from './physicalComponentSvg';
import { isSevenSegmentDefinitionId, type WorkspaceViewMode } from '../../../electronics/electrical/realWorldModel';
import { isSevenSegmentPackageOrShape } from '../../../electronics/catalog/catalogMetadata';

export { getComponentSvgDimensions };
export type { SvgDimensions };

/**
 * Concrete renderer class for SVG vector components.
 * Operates directly on SVG DOM nodes to apply viewport offsets, highlights, and pin states.
 */
export class SVGRenderer implements Renderer {
  private svgElement: SVGElement | null = null;
  private schematicElement: SVGElement | null = null;
  private schematicSvgSource = '';
  private physicalElement: SVGElement | null = null;
  private physicalKey = '';
  private unsubscribeProperties: (() => void) | null = null;
  private isSubscribedToWorkspace = false;

  /**
   * Creates an instance of SVGRenderer.
   * 
   * @param component The Component instance.
   */
  constructor(private readonly component: Component) {}

  public render(context: RenderContext): void {
    const viewMode: WorkspaceViewMode = context.options?.viewMode === 'physical' ? 'physical' : 'schematic';
    const usePhysical = viewMode === 'physical' && canRenderPhysicalOverride(this.component);
    const renderType = String(
      (this.component.metadata as any)?.renderType ||
        (this.component.definition as any)?.metadata?.renderType ||
        ''
    );
    const schematicShape = String(
      (this.component.metadata as any)?.schematic?.shape ||
        (this.component.definition as any)?.metadata?.schematic?.shape ||
        ''
    );
    const gateKind = resolveGateKind({
      id: this.component.definitionId,
      definitionId: this.component.definitionId,
      name: this.component.name,
      displayName: this.component.definition?.displayName,
      schematic: (this.component.metadata as any)?.schematic || (this.component.definition as any)?.metadata?.schematic,
      metadata: this.component.metadata as any,
    });
    const isSingleGate =
      Boolean(gateKind) ||
      isSingleLogicGateDefinition(this.component.definitionId, schematicShape);
    const isCustomIc =
      !isSingleGate &&
      Boolean(
        (this.component.metadata as any)?.isCustomIc ||
          (this.component.definition as any)?.metadata?.isCustomIc ||
          String(this.component.definitionId || '').toLowerCase().startsWith('custom_ic')
      );
    const rawSvg =
      gateKind
        ? this.component.assetReference?.schematicSvgContent ||
          (this.component.definition as any).componentSvg ||
          buildGateThumbnailSvg(gateKind)
        : this.component.assetReference?.schematicSvgContent ||
          (this.component.definition as any).componentSvg ||
          (!isSingleGate && (isIcBoxRenderType(renderType) || isCustomIc)
            ? renderGenericIcBoxSvg((this.component.metadata as any)?.ports || this.component.pins || [])
            : '');
    if (!usePhysical && !rawSvg) {
      return;
    }

    const syncPortFallbackRef = () => {
      if (String(this.component.definitionId || '').toLowerCase() !== 'port') return;
      const ws = context.options?.workspace;
      if (ws?.componentManager) {
        const allPorts = ws.componentManager
          .getAllComponents()
          .filter((c: any) => String(c.definitionId || '').toLowerCase() === 'port');
        const portIdx = allPorts.findIndex((c: any) => c.id === this.component.id);
        this.component.properties._resolvedPortRef = `P${portIdx >= 0 ? portIdx + 1 : 1}`;
      }
    };

    const workspace = context.options?.workspace;
    if (workspace && !this.isSubscribedToWorkspace) {
      this.isSubscribedToWorkspace = true;
      const onDeviceStateChange = (event: any) => {
        const payload = event.details;
        if (payload && payload.componentId === this.component.id) {
          if (payload.key) {
            this.component.properties[payload.key] = payload.value;
          }
          // Invalidate physical SVG cache so dynamic state (e.g. LED current/burnout) refreshes cleanly
          this.physicalKey = '';
          if (this.schematicElement && this.svgElement === this.schematicElement) {
            syncPortFallbackRef();
            const appearanceEngine = ComponentAppearanceEngine.getInstance();
            const innerSvg =
              this.schematicElement.tagName.toLowerCase() === 'svg'
                ? this.schematicElement
                : (this.schematicElement.querySelector('svg') || this.schematicElement);
            if (appearanceEngine.hasProcessor(this.component.definitionId)) {
              appearanceEngine.process(this.component as any, innerSvg);
            }
          }
          if (this.svgElement) {
            const resolvedOpacity =
              this.component.visibility === false
                ? '0'
                : String(this.component.properties?.opacity ?? 1);
            this.svgElement.setAttribute('opacity', resolvedOpacity);
          }
        }
      };
      this.unsubscribeProperties = workspace.addEventListener('DeviceStateChanged', onDeviceStateChange);
    }

    const targetLayer = context.layering.getLayerContainer('components');
    let svg: SVGElement | null = null;

    if (usePhysical) {
      const simSummary = workspace?.simulationSummary;
      const simMetrics =
        this.component.properties?._sim ||
        simSummary?.componentMetrics?.[this.component.id];
      const segKey =
        isSevenSegmentDefinitionId(this.component.definitionId) || isSevenSegmentPackageOrShape(this.component)
          ? `|seg:${getSevenSegmentRenderKey(this.component, simSummary)}`
          : '';
      const nextKey = `${getPhysicalRenderKey(this.component)}|sim:${Math.round(Number(simMetrics?.currentMa ?? 0) * 10)}:${simMetrics?.broken ? 1 : 0}${segKey}`;
      if (!this.physicalElement || this.physicalKey !== nextKey) {
        const physicalMarkup = buildPhysicalComponentSvg(this.component, { simMetrics, simSummary });
        if (physicalMarkup) {
          try {
            const parsed = SVGParser.parse(physicalMarkup);
            const adopted = document.importNode(parsed, true);
            const wrapper = document.createElementNS('http://www.w3.org/2000/svg', 'g');
            wrapper.setAttribute('data-view-mode', 'physical');
            wrapper.appendChild(adopted);
            if (this.physicalElement && this.physicalElement.parentNode) {
              this.physicalElement.parentNode.removeChild(this.physicalElement);
            }
            this.physicalElement = wrapper;
            this.physicalKey = nextKey;
          } catch (error) {
            console.error(`SVGRenderer failed to parse physical SVG for component "${this.component.id}":`, error);
          }
        }
      }

      if (this.physicalElement) {
        // Detach schematic element if currently mounted so only one mode renders
        if (this.schematicElement && this.schematicElement.parentNode) {
          this.schematicElement.parentNode.removeChild(this.schematicElement);
        }
        svg = this.physicalElement;
      }
    }

    // Schematic render path (or fallback if physical SVG could not be built for this component)
    const renderedPhysical = Boolean(svg && svg === this.physicalElement);
    if (!renderedPhysical) {
      if (!rawSvg) {
        return;
      }
      if (!this.schematicElement || this.schematicSvgSource !== rawSvg) {
        try {
          const rawPins = ((this.component.assetReference as any)?.pins || (this.component.definition as any)?.pins || this.component.pins || []) as any[];
          const pinCoords = rawPins.map((p: any) => ({
            x: p?.position?.x ?? p?.definition?.position?.x ?? p?.x ?? 0,
            y: p?.position?.y ?? p?.definition?.position?.y ?? p?.y ?? 0,
          }));
          const normalizedSvg = normalizeSymbolSvgMarkup(rawSvg, {
            stripTerminalCircles: true,
            pinCoords,
          });
          const parsed = SVGParser.parse(normalizedSvg);
          const adopted = document.importNode(parsed, true);
          const wrapper = document.createElementNS('http://www.w3.org/2000/svg', 'g');
          wrapper.setAttribute('data-view-mode', 'schematic');
          wrapper.appendChild(adopted);
          if (this.schematicElement && this.schematicElement.parentNode) {
            this.schematicElement.parentNode.removeChild(this.schematicElement);
          }
          this.schematicElement = wrapper;
          this.schematicSvgSource = rawSvg;
        } catch (error) {
          console.error(`SVGRenderer failed to parse SVG for component "${this.component.id}":`, error);
          return;
        }
      }
      if (this.physicalElement && this.physicalElement.parentNode) {
        this.physicalElement.parentNode.removeChild(this.physicalElement);
      }
      svg = this.schematicElement;
    }

    if (!svg) return;
    this.svgElement = svg;

    const effectiveMode: WorkspaceViewMode = renderedPhysical ? 'physical' : 'schematic';
    const innerSvgNode = svg.tagName.toLowerCase() === 'svg' ? svg : (svg.querySelector('svg') || svg);
    if (innerSvgNode instanceof SVGElement) {
      const dimensions = getComponentSvgDimensions(this.component, effectiveMode);
      innerSvgNode.setAttribute('viewBox', `${dimensions.minX} ${dimensions.minY} ${dimensions.width} ${dimensions.height}`);
      innerSvgNode.setAttribute('width', `${dimensions.width}`);
      innerSvgNode.setAttribute('height', `${dimensions.height}`);
      innerSvgNode.setAttribute('overflow', 'visible');
    }

    // Set the unique instance ID on the root SVG element
    svg.setAttribute('id', this.component.id);

    // Ensure background hitbox is present for robust hit-testing
    this.ensureHitBox(svg, effectiveMode);

    // Apply translations, rotations, and scaling (never distort multi-pin ICs with arbitrary scale factors)
    const { position, rotation, scale } = this.component.transform;
    const clampedScale = resolveComponentRenderScale(
      this.component.definitionId,
      String((this.component.definition as any)?.categoryId || ''),
      this.component.pins?.length || 0,
      scale,
      renderType
    );
    const scaleX = clampedScale.x;
    const scaleY = clampedScale.y;

    // Unify scaling, rotation, and flipping relative to visual center
    const dimensions = getComponentSvgDimensions(this.component, effectiveMode);
    const cx = dimensions.centerX;
    const cy = dimensions.centerY;
    const minX = dimensions.minX;
    const minY = dimensions.minY;

    // Use layout-coordinate visual center for accurate rotation/scaling inside SVG viewBox context
    const lcx = cx - minX;
    const lcy = cy - minY;

    // Incorporate viewport transforms and align local (0,0) to world (position.x, position.y)
    const tx = (position.x + minX) * context.viewport.scale + context.viewport.translation.x;
    const ty = (position.y + minY) * context.viewport.scale + context.viewport.translation.y;

    svg.setAttribute(
      'transform',
      `translate(${tx}, ${ty}) scale(${context.viewport.scale}) translate(${lcx}, ${lcy}) rotate(${rotation}) scale(${scaleX}, ${scaleY}) translate(${-lcx}, ${-lcy})`
    );

    // Apply exact EDA symbol states: idle #CBD5E1 (2.0px), hover #F8FAFC, selected #FFFFFF (2.2px),
    // dragging 85% opacity (0ms instant snap), derivation inactive dimmed to 35% opacity.
    const isSelected = Boolean(this.component.isSelected || context.options?.selectedComponentIds?.includes(this.component.id));
    const isHovered = context.options?.hoveredComponentId === this.component.id;
    const draggingIds: string[] = Array.isArray(context.options?.draggingComponentIds)
      ? context.options.draggingComponentIds
      : [];
    const isDragging = draggingIds.includes(this.component.id);
    const highlightedIds: string[] = Array.isArray(context.options?.highlightedComponentIds)
      ? context.options.highlightedComponentIds
      : [];
    const hasDerivationFocus = highlightedIds.length > 0;
    const isDerivationActive = hasDerivationFocus && highlightedIds.includes(this.component.id);

    if (!renderedPhysical) {
      // Disable built-in selection and hover overlays from original SVGs to prevent interference with unified overlays-layer
      const selectionGroup = svg.querySelector('#selection-group');
      if (selectionGroup instanceof SVGElement) {
        selectionGroup.setAttribute('opacity', '0');
      }

      const hoverGroup = svg.querySelector('#hover-group');
      if (hoverGroup instanceof SVGElement) {
        hoverGroup.setAttribute('opacity', '0');
      }

      const legacyValueLabel = svg.querySelector('#value-label');
      if (legacyValueLabel instanceof SVGElement) {
        legacyValueLabel.setAttribute('opacity', '0');
      }

      // Resolve Pin IDs and dynamic electrical colors (escape special chars like +, -, Ω)
      (this.component.pins || []).forEach(pin => {
        const pinName = pin?.name;
        if (!pinName) return;
        const rawPinId = `pin-${pinName}`;
        const escapedPinId =
          typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
            ? CSS.escape(rawPinId)
            : rawPinId.replace(/([^\w-])/g, '\\$1');
        const pinNode = svg.querySelector(`#${escapedPinId}`);
        if (pinNode instanceof SVGElement) {
          pinNode.setAttribute('stroke', pin.isConnected ? SCHEMATIC_THEME.colors.idleWire : '#94a3b8');
        }
      });

      syncPortFallbackRef();
      const appearanceEngine = ComponentAppearanceEngine.getInstance();
      if (appearanceEngine.hasProcessor(this.component.definitionId)) {
        const innerSvg = svg.tagName.toLowerCase() === 'svg' ? svg : (svg.querySelector('svg') || svg);
        appearanceEngine.process(this.component, innerSvg);
      }

      if (isSevenSegmentDefinitionId(this.component.definitionId) || isSevenSegmentPackageOrShape(this.component)) {
        const segState = resolveSevenSegmentStates(this.component, workspace?.simulationSummary);
        for (const key of SEVEN_SEGMENT_KEYS) {
          const el = svg.querySelector(`#seg-${key}`) as SVGElement | null;
          if (!el) continue;
          const st = segState.segments[key];
          const color = st.broken
            ? '#475569'
            : st.fault
              ? '#EF4444'
              : st.on
                ? segState.glowHex
                : '#1E293B';
          const opacity = st.broken
            ? '0.45'
            : st.fault
              ? '1'
              : st.on
                ? (0.3 + st.brightness * 0.7).toFixed(2)
                : '0.85';
          if (key === 'dp') {
            el.setAttribute('fill', color);
          } else {
            el.setAttribute('stroke', color);
          }
          el.setAttribute('opacity', opacity);
        }
        const badge = svg.querySelector('#seg-fault-badge') as SVGElement | null;
        if (badge) {
          badge.setAttribute('opacity', segState.hasOvercurrentFault ? '1' : '0');
        }
      }

      const symbolColor = isSelected
        ? SCHEMATIC_THEME.colors.selectedSymbol
        : isHovered
          ? SCHEMATIC_THEME.colors.hoverSymbol
          : SCHEMATIC_THEME.colors.idleSymbol;
      const symbolStrokeWidth = isSelected
        ? SCHEMATIC_THEME.stroke.symbolSelectedWidthPx
        : SCHEMATIC_THEME.stroke.symbolWidthPx;

      svg.style.color = symbolColor;

      // Normalize non-polarity artwork strokes cleanly to state stroke width
      const innerArt = svg.tagName.toLowerCase() === 'svg' ? svg : (svg.querySelector('svg') || svg);
      innerArt.querySelectorAll('path, line, rect, circle, polyline, polygon').forEach((el) => {
        if (el.classList.contains('component-hit-box')) return;
        const sw = parseFloat(el.getAttribute('stroke-width') || '0');
        if (sw >= 1.9 && sw <= 2.5) {
          el.setAttribute('stroke-width', String(symbolStrokeWidth));
        }
      });
    } else {
      svg.style.color = '';
    }

    svg.style.filter = '';
    if (isSelected) {
      svg.setAttribute('filter', `url(#${SCHEMATIC_THEME.box.selectedGlowFilterId})`);
    } else {
      svg.removeAttribute('filter');
    }
    svg.style.transition = isDragging
      ? 'none'
      : `filter ${SCHEMATIC_THEME.box.transitionMs}ms ease-out, stroke ${SCHEMATIC_THEME.box.transitionMs}ms ease-out, color ${SCHEMATIC_THEME.box.transitionMs}ms ease-out, opacity ${SCHEMATIC_THEME.box.transitionMs}ms ease-out`;
    svg.style.display = this.component.visibility === false ? 'none' : '';

    const rawOpacity = this.component.properties?.opacity;
    const parsedOpacity =
      rawOpacity !== undefined && rawOpacity !== null && rawOpacity !== ''
        ? Number(rawOpacity)
        : 1;
    const baseOpacity = Number.isFinite(parsedOpacity) ? Math.max(0, Math.min(1, parsedOpacity)) : 1;
    const resolvedOpacity =
      this.component.visibility === false
        ? '0'
        : isDragging
          ? String(SCHEMATIC_THEME.colors.draggingOpacity)
          : hasDerivationFocus && !isDerivationActive
            ? String(SCHEMATIC_THEME.colors.dimmedOpacity)
            : String(baseOpacity);
    svg.setAttribute('opacity', resolvedOpacity);

    // Attach SVG node to the corresponding layer container
    if (targetLayer && svg.parentNode !== targetLayer) {
      targetLayer.appendChild(svg);
    }
  }





  private ensureHitBox(svg: SVGElement, viewMode: WorkspaceViewMode = 'schematic'): void {
    const innerSvg = svg.tagName.toLowerCase() === 'svg' ? svg : (svg.querySelector('svg') || svg);
    let hitBox = innerSvg.querySelector('.component-hit-box');
    const artwork = getVisibleArtworkBounds(this.component, viewMode);
    const hitAttrs = SymbolHitbox.getHitboxAttributes(artwork);

    if (!hitBox) {
      hitBox = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      hitBox.setAttribute('class', 'component-hit-box');
      innerSvg.insertBefore(hitBox, innerSvg.firstChild);
    }

    hitBox.setAttribute('x', hitAttrs.x.toString());
    hitBox.setAttribute('y', hitAttrs.y.toString());
    hitBox.setAttribute('width', hitAttrs.width.toString());
    hitBox.setAttribute('height', hitAttrs.height.toString());
    hitBox.setAttribute('fill', hitAttrs.fill);
    hitBox.setAttribute('pointer-events', hitAttrs.pointerEvents);
  }

  public destroy(): void {
    if (this.unsubscribeProperties) {
      this.unsubscribeProperties();
      this.unsubscribeProperties = null;
    }
    if (this.schematicElement && this.schematicElement.parentNode) {
      this.schematicElement.parentNode.removeChild(this.schematicElement);
    }
    if (this.physicalElement && this.physicalElement.parentNode) {
      this.physicalElement.parentNode.removeChild(this.physicalElement);
    }
    this.schematicElement = null;
    this.schematicSvgSource = '';
    this.physicalElement = null;
    this.svgElement = null;
    this.physicalKey = '';
  }
}

import React, { useEffect, useRef, useState, useMemo } from 'react';
import { Workspace } from './Workspace';
import { PlaceComponentCommand, PlaceWireCommand } from '../commands/Command';
import { Component } from '../../electronics/component/Component';
import { ComponentRegistry } from '../../electronics/component/ComponentRegistry';
import { AssetLoader } from '../../core/services/AssetLoader';
import { ZoomIn, ZoomOut, Maximize, RotateCcw, Grid as GridIcon, Magnet } from 'lucide-react';
import { CameraController } from './CameraController';
import { ToolManager } from '../tools/ToolManager';
import { SelectionTool } from '../tools/SelectionTool';
import { ToolContext } from '../tools/Tool';
import { Pin } from '../../electronics/component/Pin';
import { NetManager } from '../../electronics/electrical/NetManager';
import { getComponentSvgDimensions, getVisibleArtworkBounds, resolvePinWorldPosition } from '../../electronics/component/ComponentTransform';
import { SymbolSelectionStyle, SymbolPinStyle, SymbolMetrics } from '../../core/symbols';
import { InteractionTheme } from '../../theme/InteractionTheme';

function isValidConnection(pinA: Pin, pinB: Pin, existingWires: any[]): { valid: boolean; reason?: string } {
  if (pinA.id === pinB.id && pinA.parentComponentId === pinB.parentComponentId) {
    return { valid: false, reason: 'Self-loop: A pin cannot connect to itself.' };
  }

  // Duplicate check
  const duplicate = existingWires.find(w => 
    (w.from === pinA.parentComponentId && w.fromPin === pinA.name && w.to === pinB.parentComponentId && w.toPin === pinB.name) ||
    (w.from === pinB.parentComponentId && w.fromPin === pinB.name && w.to === pinA.parentComponentId && w.toPin === pinA.name)
  );
  if (duplicate) {
    return { valid: false, reason: 'Duplicate: Wires are already connected between these pins.' };
  }

  // Polarity / Type compatibility
  // No output-to-output:
  if (pinA.direction === 'out' && pinB.direction === 'out') {
    return { valid: false, reason: 'Invalid Type: Cannot connect Output to Output.' };
  }

  return { valid: true };
}

const generateOrthogonalPath = (
  start: { x: number; y: number },
  end: { x: number; y: number },
  bendPoints: Array<{ x: number; y: number }> = []
): string => {
  const pts: Array<{ x: number; y: number }> = [start];

  if (bendPoints && bendPoints.length > 0) {
    let current = start;
    for (const bp of bendPoints) {
      pts.push({ x: bp.x, y: current.y });
      pts.push(bp);
      current = bp;
    }
    pts.push({ x: end.x, y: current.y });
    pts.push(end);
  } else {
    pts.push({ x: end.x, y: start.y });
    pts.push(end);
  }

  const pathParts: string[] = [];
  pathParts.push(`M ${pts[0].x} ${pts[0].y}`);
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].x !== pts[i - 1].x || pts[i].y !== pts[i - 1].y) {
      pathParts.push(`L ${pts[i].x} ${pts[i].y}`);
    }
  }
  if (pathParts.length === 1) {
    pathParts.push(`L ${pts[0].x} ${pts[0].y}`);
  }
  return pathParts.join(' ');
};

interface WorkspaceViewProps {
  readonly workspace: Workspace;
  readonly registry: ComponentRegistry;
  readonly assetLoader: AssetLoader;
  readonly onSelectComponent: (component: Component | null) => void;
  readonly onCursorMove: (x: number, y: number) => void;
  readonly updateTrigger: number;
  readonly onUpdate: () => void;
}

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({
  workspace,
  registry,
  assetLoader,
  onSelectComponent,
  onCursorMove,
  updateTrigger,
  onUpdate
}) => {
  const containerRef = useRef<SVGSVGElement>(null);
  const componentsLayerRef = useRef<SVGGElement>(null);

  // Camera controller (stable across renders)
  const cameraCtrl = useMemo(() => new CameraController(workspace), [workspace]);
  const [cameraState, setCameraState] = useState(cameraCtrl.getState());
  void cameraState; // Read by React to trigger re-renders on camera state changes

  // Stable refs for callbacks to prevent stale closures and extra tool activations
  const propsRef = useRef({ onSelectComponent, onUpdate });
  useEffect(() => {
    propsRef.current = { onSelectComponent, onUpdate };
  });

  // Tool system (stable across renders)
  const selectionTool = useMemo(() => new SelectionTool(), []);
  const toolManager = useMemo(() => {
    const tm = new ToolManager();
    return tm;
  }, []);

  // Placement tool states
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [ghostSvgContent, setGhostSvgContent] = useState<string | null>(null);
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number } | null>(null);
  const [wireStartPin, setWireStartPin] = useState<Pin | null>(null);
  const [wireError, setWireError] = useState<string | null>(null);
  const [hoveredWireId, setHoveredWireId] = useState<string | null>(null);

  // Cancel active wire preview if we exit wire mode
  useEffect(() => {
    if (activeTool !== 'wire' && wireStartPin) {
      setWireStartPin(null);
      workspace.emit('WireCancelled', { fromPin: wireStartPin });
    }
  }, [activeTool, wireStartPin, workspace]);

  // Floating Navigation Palette State (Auto-hide when idle, fade in on mouse move/hover)
  const [isPaletteVisible, setIsPaletteVisible] = useState(false);
  const paletteTimeoutRef = useRef<any>(null);

  const resetPaletteTimer = () => {
    setIsPaletteVisible(true);
    if (paletteTimeoutRef.current) {
      clearTimeout(paletteTimeoutRef.current);
    }
    paletteTimeoutRef.current = setTimeout(() => {
      setIsPaletteVisible(false);
    }, 2500); // Fades out after 2.5 seconds of idle
  };

  useEffect(() => {
    return () => {
      if (paletteTimeoutRef.current) clearTimeout(paletteTimeoutRef.current);
    };
  }, []);

  // Activate the SelectionTool as default once context helpers are ready
  useEffect(() => {
    const ctx = makeToolContext();
    toolManager.setActiveTool(selectionTool, ctx);
    return () => { toolManager.setActiveTool(null, ctx); };
  }, [workspace, toolManager, selectionTool]);

  // Register Escape interceptor with the Shortcut Manager
  useEffect(() => {
    const unsubscribe = workspace.shortcutManager.registerEscapeInterceptor(() => {
      // If we are actively drawing a wire, cancel it first!
      if (wireStartPin) {
        setWireStartPin(null);
        workspace.emit('WireCancelled', { fromPin: wireStartPin });
        onUpdate();
        return true; // Handled the Escape key
      }

      // Let the active tool cancel first (e.g. cancel drag / selection box)
      const ctx = makeToolContext();
      if (toolManager.cancel(ctx)) {
        return true; // Handled the Escape key
      }

      if ((workspace as any).currentTool) {
        (workspace as any).currentTool = null;
        workspace.emit('toolChange' as any, { tool: null });
        onUpdate();
        return true; // Handled the Escape key
      }

      return false; // Let default Shortcut Manager handle Escape (clear selection)
    });

    return () => {
      unsubscribe();
    };
  }, [workspace, onUpdate, toolManager, wireStartPin]);

  // Keyboard events for spacebar panning – delegated to CameraController
  useEffect(() => {
    const cleanup = cameraCtrl.installKeyboardListeners();
    // Sync React state whenever a keydown/up/blur fires
    const poll = setInterval(() => {
      const next = cameraCtrl.getState();
      setCameraState(prev => {
        if (prev.isPanning !== next.isPanning || prev.isSpacePressed !== next.isSpacePressed) {
          return next;
        }
        return prev;
      });
    }, 50);
    return () => { cleanup(); clearInterval(poll); };
  }, [cameraCtrl]);

  // Sync active tool from workspace
  useEffect(() => {
    const handleToolChange = (e: any) => {
      setActiveTool(e.details?.tool || null);
    };

    const unsubscribe = workspace.addEventListener('toolChange' as any, handleToolChange);
    setActiveTool((workspace as any).currentTool || null);

    return () => {
      unsubscribe();
    };
  }, [workspace]);

  // Load ghost SVG preview when activeTool changes
  useEffect(() => {
    if (!activeTool) {
      setGhostSvgContent(null);
      return;
    }

    const definition = registry.getComponent(activeTool);
    if (!definition) return;

    // Use same assetLoader resolution path
    const getCategoryFolder = (catId: string): string => {
      const id = (catId || 'passive').toLowerCase();
      if (id === 'passives' || id === 'passive') return 'passive';
      if (id === 'logic') return 'logic';
      if (id === 'mcus' || id === 'mcu') return 'mcu';
      if (id === 'fpgas' || id === 'fpga') return 'fpga';
      if (id === 'mixedsignal' || id === 'mixed_signal') return 'mixed_signal';
      if (id === 'analogics' || id === 'analog') return 'analog';
      return id;
    };
    const catFolder = getCategoryFolder(definition.categoryId);
    const basePath = `./component-library/${catFolder}/${activeTool}`;
    assetLoader.loadPackage(basePath)
      .then(pkg => {
        setGhostSvgContent(pkg.schematicSvgContent || (definition as any).componentSvg || null);
      })
      .catch(err => {
        console.warn(`Failed to load SVG for ghost preview:`, err);
        setGhostSvgContent((definition as any).componentSvg || null);
      });
  }, [activeTool, workspace, registry, assetLoader]);

  // Render trigger
  useEffect(() => {
    if (!containerRef.current || !componentsLayerRef.current) {
      return;
    }

    workspace.updateRender(containerRef.current, (layerName) => {
      if (layerName === 'components') {
        return componentsLayerRef.current;
      }
      return null;
    });
  }, [workspace, updateTrigger]);

  // Convert screen coordinates to coordinates relative to the SVG container
  const getRelativeCoords = (clientX: number, clientY: number) => {
    if (!containerRef.current) return { x: clientX, y: clientY };
    const rect = containerRef.current.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top
    };
  };

  // Track parent component root SVG elements
  const getComponentFromElement = (element: Element): Component | null => {
    if (!componentsLayerRef.current) return null;
    let curr: Element | null = element;
    while (curr && curr.parentNode !== componentsLayerRef.current) {
      curr = curr.parentElement;
    }
    if (!curr) return null;

    const allComponents = workspace.componentManager.getAllComponents();
    return allComponents.find(c => curr!.id.startsWith(c.id) || curr!.id.includes(c.id)) || null;
  };

  const getPinAbsolutePosition = (ws: Workspace, compId: string, pinName: string): { x: number, y: number } => {
    const comp = ws.componentManager.getComponent(compId);
    if (!comp) return { x: 0, y: 0 };
    return resolvePinWorldPosition(comp, { name: pinName });
  };

  const getPinFromElement = (element: Element): { componentId: string; pinName: string } | null => {
    const describeElement = (el: any) => {
      if (!el) return null;
      return {
        tagName: el.tagName,
        id: el.id,
        className: typeof el.className === 'string' ? el.className : el.className?.baseVal
      };
    };

    let targetPinId: string | null = null;
    let curr: Element | null = element;
    while (curr && curr.tagName.toLowerCase() !== 'svg') {
      if (curr.id && curr.id.startsWith('pin-')) {
        const pinName = curr.id.substring('pin-'.length);
        const comp = getComponentFromElement(curr);
        if (comp) {
          const res = { componentId: comp.id, pinName };
          console.debug('[DEBUG 2] getPinFromElement:', { element: describeElement(element), returnedValue: res });
          return res;
        }
      }
      const dataPinId = curr.getAttribute('data-pin-id');
      if (dataPinId) {
        targetPinId = dataPinId;
        break;
      }
      curr = curr.parentElement;
    }

    if (targetPinId) {
      for (const comp of workspace.componentManager.getAllComponents()) {
        const pin = comp.pins.find(p => p.id === targetPinId);
        if (pin) {
          const res = { componentId: comp.id, pinName: pin.name };
          console.debug('[DEBUG 2] getPinFromElement:', { element: describeElement(element), returnedValue: res });
          return res;
        }
      }
    }
    console.debug('[DEBUG 2] getPinFromElement:', { element: describeElement(element), returnedValue: null });
    return null;
  };

  // ToolContext factory – provides the tool with access to workspace helpers
  const makeToolContext = (): ToolContext => ({
    workspace,
    getRelativeCoords,
    getComponentFromElement,
    onSelectComponent: (comp) => propsRef.current.onSelectComponent(comp),
    onUpdate: () => propsRef.current.onUpdate(),
    capturePointer: (pointerId: number) => {
      try { containerRef.current?.setPointerCapture(pointerId); } catch { /* ignore */ }
    },
    releasePointer: (pointerId: number) => {
      try { containerRef.current?.releasePointerCapture(pointerId); } catch { /* ignore */ }
    },
  });

  const handleDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const ctx = makeToolContext();
    toolManager.doubleClick(ctx, e);
  };

  // Zoom management – delegated to CameraController
  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const coords = getRelativeCoords(e.clientX, e.clientY);
    cameraCtrl.handleWheelZoom(e.deltaY, coords.x, coords.y);
    setCameraState(cameraCtrl.getState());
    onUpdate();
  };

  // Pointer Down Interaction
  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!containerRef.current) return;

    const describeElement = (el: any) => {
      if (!el) return null;
      return {
        tagName: el.tagName,
        id: el.id,
        className: typeof el.className === 'string' ? el.className : el.className?.baseVal
      };
    };

    console.debug('[DEBUG 1] WorkspaceView.handlePointerDown:', {
      target: describeElement(e.target),
      currentTool: (workspace as any).currentTool
    });

    if ((workspace as any).currentTool === 'wire') {
      console.debug('[DEBUG 3] WireTool / wire mode entry: pointerDown received', {
        button: e.button
      });
    }

    // Check if this is a panning trigger (Middle click, Right click, or Space + Left click)
    const isPanTrigger = cameraCtrl.isPanTrigger(e.button);

    const clickedPinInfo = getPinFromElement(e.target as Element);

    if (!isPanTrigger && e.button === 0 && !clickedPinInfo) {
      workspace.clearPinSelection();
    }

    if (isPanTrigger) {
      cameraCtrl.startPan(e.clientX, e.clientY);
      setCameraState(cameraCtrl.getState());

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch (err) {
        console.warn('Failed to set pointer capture:', err);
      }

      onUpdate();
      return;
    }

    if (clickedPinInfo && e.button === 0) {
      const comp = workspace.componentManager.getComponent(clickedPinInfo.componentId);
      const pin = comp?.pins.find(p => p.name === clickedPinInfo.pinName);
      if (pin) {
        if ((workspace as any).currentTool === 'wire') {
          // Wire Creation State Machine (Task 4 & Task 5)
          if (!wireStartPin) {
            setWireStartPin(pin);
            workspace.emit('WireStarted', { fromPin: pin });
          } else {
            // Try to complete wire
            const validation = isValidConnection(wireStartPin, pin, workspace.wireManager.getWires());
            if (!validation.valid) {
              console.warn(`Connection rejected: ${validation.reason}`);
              setWireError(validation.reason || null);
              setTimeout(() => setWireError(null), 4000);
              setWireStartPin(null);
              workspace.emit('WireCancelled', { fromPin: wireStartPin });
            } else {
              const newWire = {
                id: `wire_${Date.now()}`,
                from: wireStartPin.parentComponentId,
                fromPin: wireStartPin.name,
                to: pin.parentComponentId,
                toPin: pin.name,
                color: '#10b981',
                
                // Sprint M4.1 Wire Data Model requirements
                startComponentId: wireStartPin.parentComponentId,
                startPin: wireStartPin.name,
                endComponentId: pin.parentComponentId,
                endPin: pin.name,
                segments: [],
                style: 'solid'
              };
              const cmd = new PlaceWireCommand(workspace, newWire, () => {
                workspace.emit('stateRestore', { reason: 'simulation' });
              });
              workspace.commandManager.execute(cmd);
              setWireStartPin(null);
            }
          }
        } else {
          // Regular Pin Selection (Task 3) - works regardless of tool!
          workspace.selectPin(pin);
        }
        e.stopPropagation();
        onUpdate();
        return;
      }
    }

    const placementTool = (workspace as any).currentTool;
    const targetComponent = getComponentFromElement(e.target as Element);

    if (placementTool && placementTool !== 'wire' && e.button === 0 && !targetComponent) {
      // Spawn active placement-tool component at snapped coordinates
      const coords = getRelativeCoords(e.clientX, e.clientY);
      const worldPos = workspace.viewport.screenToWorld(coords.x, coords.y);
      const snapped = workspace.grid.snapPosition(worldPos.x, worldPos.y);
      const componentId = `${placementTool}_${Date.now()}`;

      const cmd = new PlaceComponentCommand(
        workspace,
        componentId,
        placementTool,
        {
          position: { x: snapped.x, y: snapped.y },
          rotation: 0,
          scale: { x: 1.0, y: 1.0 }
        },
        undefined,
        undefined,
        onSelectComponent,
        onUpdate
      );

      workspace.commandManager.execute(cmd).then(() => {
        (workspace as any).currentTool = null;
        workspace.emit('toolChange' as any, { tool: null });
        onUpdate();
      }).catch(err => {
        console.error('Failed to place component from tool selection:', err);
      });
      return;
    }

    // Delegate to active tool (SelectionTool handles component click, drag init, selection box)
    const ctx = makeToolContext();
    toolManager.pointerDown(ctx, e);
  };

  // Pointer Move Interaction
  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!containerRef.current) return;
    resetPaletteTimer();

    // Track grid positions (generic, always runs)
    const coords = getRelativeCoords(e.clientX, e.clientY);
    const worldPos = workspace.viewport.screenToWorld(coords.x, coords.y);
    const snapped = workspace.grid.snapPosition(worldPos.x, worldPos.y);
    onCursorMove(snapped.x, snapped.y);

    // Track exact unsnapped pointer positions for the ghost preview
    setPointerPos({ x: worldPos.x, y: worldPos.y });

    if (wireStartPin) {
      workspace.emit('WirePreviewUpdated', {
        fromPin: wireStartPin,
        pointerPos: { x: worldPos.x, y: worldPos.y }
      });
    }

    if (cameraCtrl.isPanning) {
      // Camera panning (mutually exclusive with tool interactions)
      cameraCtrl.updatePan(e.clientX, e.clientY);
      setCameraState(cameraCtrl.getState());
      onUpdate();
    } else {
      // Delegate to active tool (hover, drag, selection box)
      const ctx = makeToolContext();
      toolManager.pointerMove(ctx, e);
    }
  };

  // Pointer Up Interaction
  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    // Delegate to active tool (drag end, selection box resolve)
    const ctx = makeToolContext();
    toolManager.pointerUp(ctx, e);

    // End camera pan (always safe to call)
    cameraCtrl.endPan();
    setCameraState(cameraCtrl.getState());
  };

  const handlePointerLeave = () => {
    // Clean up tool interactions
    const ctx = makeToolContext();
    selectionTool.handlePointerLeave(ctx);

    // Clean up camera
    cameraCtrl.endPan();
    setCameraState(cameraCtrl.getState());

    setPointerPos(null);
    onUpdate();
  };

  // Drag over and drop handlers from library sidebar
  const handleDragOver = (e: React.DragEvent<SVGSVGElement>) => {
    e.preventDefault();
  };

  const handleDrop = async (e: React.DragEvent<SVGSVGElement>) => {
    e.preventDefault();
    if (!containerRef.current) return;

    const rawId = e.dataTransfer.getData('text/plain');
    if (!rawId) return;

    const definitionId = rawId.trim();
    if (!definitionId) return;

    // Only allow dropping valid, registered component definitions
    const exists = workspace.componentManager.getRegistry().getComponent(definitionId);
    if (!exists) {
      console.debug(`Dropped text "${definitionId}" is not a registered component definition. Ignoring.`);
      return;
    }

    // Resolve coordinates to world space and grid snap
    const coords = getRelativeCoords(e.clientX, e.clientY);
    const worldPos = workspace.viewport.screenToWorld(coords.x, coords.y);
    const snapped = workspace.grid.snapPosition(worldPos.x, worldPos.y);

    const componentId = `${definitionId}_${Date.now()}`;

    const cmd = new PlaceComponentCommand(
      workspace,
      componentId,
      definitionId,
      {
        position: { x: snapped.x, y: snapped.y },
        rotation: 0,
        scale: { x: 1.0, y: 1.0 }
      },
      undefined,
      undefined,
      onSelectComponent,
      onUpdate
    );

    try {
      await workspace.commandManager.execute(cmd);
    } catch (err) {
      console.error('Failed to instantiate component on drop:', err);
    }
  };

  const handleZoomIn = () => {
    cameraCtrl.zoomIn();
    setCameraState(cameraCtrl.getState());
    onUpdate();
  };

  const handleZoomOut = () => {
    cameraCtrl.zoomOut();
    setCameraState(cameraCtrl.getState());
    onUpdate();
  };

  const handleZoomFit = () => {
    cameraCtrl.fitView();
    setCameraState(cameraCtrl.getState());
    onUpdate();
  };

  const renderGhostPreview = () => {
    if (!activeTool || !ghostSvgContent || !pointerPos) {
      return null;
    }

    // Parse viewBox to find minX and minY to align visual (0,0) with placement coordinate
    let minX = 0;
    let minY = 0;
    const svgTagMatch = ghostSvgContent.match(/<svg([^>]+)>/i);
    if (svgTagMatch) {
      const attrs = svgTagMatch[1];
      const viewBoxMatch = attrs.match(/viewBox\s*=\s*["']([^"']+)["']/i);
      if (viewBoxMatch) {
        const parts = viewBoxMatch[1].trim().split(/\s+/).map(parseFloat);
        if (parts.length === 4 && parts.every(p => !isNaN(p))) {
          minX = parts[0];
          minY = parts[1];
        }
      }
    }

    // Convert world coordinates to world coordinate projection
    const tx = pointerPos.x + minX;
    const ty = pointerPos.y + minY;

    return (
      <>
        <style dangerouslySetInnerHTML={{ __html: `
          .ghost-preview #selection-group,
          .ghost-preview #hover-group {
            display: none !important;
          }
        `}} />
        <g
          className="ghost-preview"
          style={{ opacity: 0.5, pointerEvents: 'none' }}
          transform={`translate(${tx}, ${ty})`}
          dangerouslySetInnerHTML={{ __html: ghostSvgContent }}
        />
      </>
    );
  };

  return (
    <div className="w-full h-full relative overflow-hidden bg-[#0b0f19]">
      {/* Drawing Canvas */}
      <svg
        ref={containerRef}
        className="w-full h-full select-none outline-none overflow-visible"
        style={{
          cursor: (hoveredWireId && !activeTool && !wireStartPin && !cameraCtrl.isPanning && !cameraCtrl.isSpacePressed)
            ? 'pointer'
            : cameraCtrl.getCursor()
        }}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onPointerCancel={handlePointerLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onContextMenu={(e) => e.preventDefault()}
        onDoubleClick={handleDoubleClick}
      >
        <defs>
          <pattern
            id="grid-dots-pattern"
            width={workspace.grid.snapSize}
            height={workspace.grid.snapSize}
            patternUnits="userSpaceOnUse"
          >
            <circle
              cx={0}
              cy={0}
              r={1}
              fill="#475569"
            />
          </pattern>
        </defs>

        <g id="camera-transform-viewport" transform={`translate(${workspace.camera.offset.x}, ${workspace.camera.offset.y}) scale(${workspace.camera.zoom})`}>
          {/* Grid Pattern Layer inside the SVG under the transform */}
          {workspace.grid.visible && (
            <rect
              x="-50000"
              y="-50000"
              width="100000"
              height="100000"
              fill="url(#grid-dots-pattern)"
              pointerEvents="none"
              opacity="0.2"
            />
          )}

          <g ref={componentsLayerRef} id="components-layer" />

        {/* Wires Layer */}
        <g id="wires-layer">
          {(() => {
            const wires = (workspace.wireManager && workspace.wireManager.getWires()) || [];
            const components = workspace.componentManager.getAllComponents();
            NetManager.getInstance().rebuild(components, wires);
            console.debug('[DEBUG 6] Renderer: number of wires rendered =', wires.length);

            const netManager = NetManager.getInstance();
            const highlightedNet = (() => {
              if (workspace.selectedWireId) {
                return netManager.getWireNet(workspace.selectedWireId);
              }
              if (workspace.selectedPins && workspace.selectedPins.length > 0) {
                const activePin = workspace.selectedPins[workspace.selectedPins.length - 1];
                const pinKey = `${activePin.parentComponentId}_${activePin.name.toUpperCase()}`;
                return netManager.getPinNet(pinKey);
              }
              return undefined;
            })();

            return wires.map(w => {
              const posA = getPinAbsolutePosition(workspace, w.from, w.fromPin);
              const posB = getPinAbsolutePosition(workspace, w.to, w.toPin);

              const x1 = posA.x;
              const y1 = posA.y;
              const x2 = posB.x;
              const y2 = posB.y;

              const pathD = generateOrthogonalPath(
                { x: x1, y: y1 },
                { x: x2, y: y2 },
                w.bendPoints || []
              );

              const isSelected = workspace.selectedWireId === w.id;
              const isNetHighlighted = !!(highlightedNet && Array.from(highlightedNet.connectedWires).some(nw => nw.id === w.id));

              const isHovered = hoveredWireId === w.id && !activeTool && !wireStartPin && !cameraCtrl.isPanning && !cameraCtrl.isSpacePressed;
              const isRouting = activeTool === 'wire' || wireStartPin !== null;
              const pointerEvents = isRouting ? 'none' : 'auto';

              return (
                <g
                  key={w.id}
                  className="wire-group cursor-pointer"
                  style={{ pointerEvents }}
                >
                  {/* Visual Glow Layer (Selected / Hovered / Net Highlighted) */}
                  {isSelected ? (
                    <path
                      d={pathD}
                      fill="none"
                      stroke={InteractionTheme.wireGlow.selectedStroke}
                      strokeWidth={w.thickness ? w.thickness + InteractionTheme.wireGlow.selectedStrokeWidthDelta : InteractionTheme.coreWire.defaultWidth + InteractionTheme.wireGlow.selectedStrokeWidthDelta}
                      strokeOpacity={InteractionTheme.wireGlow.selectedOpacity}
                      pointerEvents="none"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : isNetHighlighted ? (
                    <path
                      d={pathD}
                      fill="none"
                      stroke={InteractionTheme.wireGlow.netStroke}
                      strokeWidth={w.thickness ? w.thickness + InteractionTheme.wireGlow.netStrokeWidthDelta : InteractionTheme.coreWire.defaultWidth + InteractionTheme.wireGlow.netStrokeWidthDelta}
                      strokeOpacity={InteractionTheme.wireGlow.netOpacity}
                      pointerEvents="none"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : (
                    isHovered && (
                      <path
                        d={pathD}
                        fill="none"
                        stroke={w.color || InteractionTheme.wireGlow.hoverStroke}
                        strokeWidth={w.thickness ? w.thickness + InteractionTheme.wireGlow.hoverStrokeWidthDelta : InteractionTheme.coreWire.defaultWidth + InteractionTheme.wireGlow.hoverStrokeWidthDelta}
                        strokeOpacity={InteractionTheme.wireGlow.hoverOpacity}
                        pointerEvents="none"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )
                  )}

                  {/* Core Visible Wire */}
                  <path
                    d={pathD}
                    fill="none"
                    stroke={isSelected ? InteractionTheme.coreWire.selectedColor : (isNetHighlighted ? InteractionTheme.coreWire.netHighlightedColor : (w.color || InteractionTheme.coreWire.defaultColor))}
                    strokeWidth={isSelected || isNetHighlighted ? (w.thickness ? w.thickness + InteractionTheme.coreWire.selectedWidthDelta : InteractionTheme.coreWire.defaultWidth + InteractionTheme.coreWire.selectedWidthDelta) : (w.thickness || InteractionTheme.coreWire.defaultWidth)}
                    pointerEvents="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />

                  {/* Professional Invisible Interaction Hit Path */}
                  <path
                    id={w.id}
                    d={pathD}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={12}
                    pointerEvents={isRouting ? 'none' : 'stroke'}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    onMouseEnter={() => {
                      if (!isRouting && !cameraCtrl.isPanning && !cameraCtrl.isSpacePressed) {
                        setHoveredWireId(w.id);
                      }
                    }}
                    onMouseLeave={() => {
                      setHoveredWireId(null);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      workspace.selectedWireId = w.id;
                      workspace.selection.clear();
                      onSelectComponent(null);
                      onUpdate();
                    }}
                  />
                </g>
              );
            });
          })()}
        </g>

        {/* Pins Layer */}
        <g id="pins-layer">
          {workspace.componentManager.getAllComponents().map(comp => {
            const highlightedNet = (() => {
              const netManager = NetManager.getInstance();
              if (workspace.selectedWireId) {
                return netManager.getWireNet(workspace.selectedWireId);
              }
              if (workspace.selectedPins && workspace.selectedPins.length > 0) {
                const activePin = workspace.selectedPins[workspace.selectedPins.length - 1];
                const pinKey = `${activePin.parentComponentId}_${activePin.name.toUpperCase()}`;
                return netManager.getPinNet(pinKey);
              }
              return undefined;
            })();

            return comp.pins.map(pin => {
              const pos = getPinAbsolutePosition(workspace, comp.id, pin.name);
              const x = pos.x;
              const y = pos.y;

              const pinKey = `${comp.id}_${pin.name.toUpperCase()}`;
              const isPinHighlighted = !!(highlightedNet && highlightedNet.connectedPins.has(pinKey));

              const style = SymbolPinStyle.getPinStyle({
                isSelected: pin.isSelected,
                isHovered: pin.isHovered,
                isConnected: pin.isConnected,
                isHighlighted: isPinHighlighted
              });

              const scaleVal = pin.isSelected || isPinHighlighted ? 1.15 : (pin.isHovered ? 1.1 : 1.0);
              const showGlow = pin.isSelected || pin.isHovered || isPinHighlighted;
              const showOverlay = pin.isSelected || pin.isHovered || pin.isConnected || isPinHighlighted;

              return (
                <g
                  key={pin.id}
                  className="interactive-pin-marker group"
                  data-pin-id={pin.id}
                  style={{ cursor: 'crosshair' }}
                >
                  <title>{`${comp.name}.${pin.name}`}</title>
                  
                  {/* Glow circle - rendered only as temporary hover/selection overlay using pure SVG attributes */}
                  {showGlow && (
                    <circle
                      cx={x}
                      cy={y}
                      r={style.glow.radius}
                      fill={style.glow.fillColor}
                      opacity={style.glow.opacity}
                    />
                  )}

                  {/* Active Highlight Overlay (rendered using pure SVG concentric transparent circles on state changes) */}
                  {showOverlay && (
                    <>
                      {/* Concentric Outer Highlight */}
                      <circle
                        cx={x}
                        cy={y}
                        r={style.head.radius}
                        fill="none"
                        stroke={style.head.strokeColor}
                        strokeWidth={style.head.strokeWidth}
                        opacity={style.head.opacity}
                      />
                      {/* Concentric Inner Highlight (keeps center fully transparent unless explicitly active-colored) */}
                      <circle
                        cx={x}
                        cy={y}
                        r={SymbolMetrics.PIN_INNER_CONTACT_RADIUS * scaleVal}
                        fill={pin.isConnected || pin.isSelected || pin.isHovered || isPinHighlighted ? style.head.fillColor : 'none'}
                        stroke={pin.isConnected || pin.isSelected || pin.isHovered || isPinHighlighted ? 'none' : style.head.strokeColor}
                        strokeWidth={0.8}
                        opacity={style.head.opacity}
                      />
                    </>
                  )}

                  {/* Larger transparent target zone for easy clicks */}
                  <circle
                    className="pin-trigger"
                    cx={x}
                    cy={y}
                    r={9}
                    fill="transparent"
                    pointerEvents="all"
                    onPointerEnter={() => {
                      workspace.hoverPin(pin, true);
                      onUpdate();
                    }}
                    onPointerLeave={() => {
                      workspace.hoverPin(pin, false);
                      onUpdate();
                    }}
                  />
                </g>
              );
            });
          })}
        </g>

        {/* Overlays Layer */}
        <g id="overlays-layer" pointerEvents="none">
          {workspace.componentManager.getAllComponents().map(comp => {
            const isSelected = comp.isSelected;
            const isHovered = workspace.hoveredComponentId === comp.id;

            if (!isSelected && !isHovered) return null;

            const artwork = getVisibleArtworkBounds(comp);
            const selAttrs = SymbolSelectionStyle.getSelectionRect(artwork);
            const hoverAttrs = SymbolSelectionStyle.getHoverRect(artwork);

            const dimensions = getComponentSvgDimensions(comp);
            const cx = dimensions.centerX;
            const cy = dimensions.centerY;
            const minX = dimensions.minX;
            const minY = dimensions.minY;

            const lcx = cx - minX;
            const lcy = cy - minY;

            const tx = comp.transform.position.x + minX;
            const ty = comp.transform.position.y + minY;
            const rotation = comp.transform.rotation;
            const scaleX = comp.transform.scale?.x ?? 1;
            const scaleY = comp.transform.scale?.y ?? 1;

            const transformStr = `translate(${tx}, ${ty}) translate(${lcx}, ${lcy}) rotate(${rotation}) scale(${scaleX}, ${scaleY}) translate(${-lcx}, ${-lcy})`;

            return (
              <g key={comp.id} transform={transformStr}>
                {isSelected && (
                  <rect
                    x={selAttrs.x - minX}
                    y={selAttrs.y - minY}
                    width={selAttrs.width}
                    height={selAttrs.height}
                    fill={selAttrs.fill}
                    stroke={selAttrs.stroke}
                    strokeWidth={selAttrs.strokeWidth}
                    rx={selAttrs.rx}
                  />
                )}
                {isHovered && (
                  <rect
                    x={hoverAttrs.x - minX}
                    y={hoverAttrs.y - minY}
                    width={hoverAttrs.width}
                    height={hoverAttrs.height}
                    fill={hoverAttrs.fill}
                    stroke={hoverAttrs.stroke}
                    strokeWidth={hoverAttrs.strokeWidth}
                    strokeDasharray={hoverAttrs.strokeDasharray}
                    strokeOpacity={hoverAttrs.strokeOpacity}
                    rx={hoverAttrs.rx}
                  />
                )}
              </g>
            );
          })}
        </g>

        {/* Snapping Visualization Layer */}
        {wireStartPin && workspace.hoveredPin && (() => {
          const pos = getPinAbsolutePosition(workspace, workspace.hoveredPin.parentComponentId, workspace.hoveredPin.name);
          const x = pos.x;
          const y = pos.y;
          return (
            <g id="snap-indicator-layer" pointerEvents="none">
              <circle
                cx={x}
                cy={y}
                r={InteractionTheme.snap.outerRadius}
                fill="none"
                stroke={InteractionTheme.snap.stroke}
                strokeWidth={InteractionTheme.snap.strokeWidth - 0.5}
                className="animate-ping"
                style={{ transformOrigin: `${x}px ${y}px`, animationDuration: InteractionTheme.snap.animationDuration }}
              />
              <circle
                cx={x}
                cy={y}
                r={InteractionTheme.snap.innerRadius}
                fill="none"
                stroke={InteractionTheme.snap.stroke}
                strokeWidth={InteractionTheme.snap.strokeWidth}
              />
            </g>
          );
        })()}

        {/* Selected Pins Layer */}
        <g id="selected-pins-layer" pointerEvents="none">
          {workspace.selectedPins.map(pin => {
            const pos = getPinAbsolutePosition(workspace, pin.parentDeviceId, pin.name);
            const x = pos.x;
            const y = pos.y;
            return (
              <circle
                key={pin.id}
                cx={x}
                cy={y}
                r={InteractionTheme.selectedPin.radius}
                fill="none"
                stroke={InteractionTheme.selectedPin.stroke}
                strokeWidth={InteractionTheme.selectedPin.strokeWidth}
                strokeDasharray={InteractionTheme.selectedPin.strokeDasharray}
                className="animate-spin"
                style={{ transformOrigin: `${x}px ${y}px`, animationDuration: InteractionTheme.selectedPin.animationDuration }}
              />
            );
          })}
        </g>
        {renderGhostPreview()}

        {/* Selection Box overlay – rendered from tool overlay data */}
        {(() => {
          const overlay = toolManager.getOverlay();
          if (!overlay || overlay.type !== 'selectionBox') return null;
          return (
            <rect
              x={overlay.worldX}
              y={overlay.worldY}
              width={overlay.worldWidth}
              height={overlay.worldHeight}
              fill={InteractionTheme.selectionBox.fill}
              stroke={InteractionTheme.selectionBox.stroke}
              strokeWidth={InteractionTheme.selectionBox.strokeWidth}
              strokeDasharray={InteractionTheme.selectionBox.strokeDasharray}
              rx={InteractionTheme.selectionBox.rx}
              pointerEvents="none"
            />
          );
        })()}

        {/* Wire Preview Layer (Task 4) */}
        {wireStartPin && pointerPos && (
          <g id="wire-preview-layer" pointerEvents="none">
            {(() => {
              const posA = getPinAbsolutePosition(workspace, wireStartPin.parentComponentId, wireStartPin.name);
              const posB = workspace.hoveredPin
                ? getPinAbsolutePosition(workspace, workspace.hoveredPin.parentComponentId, workspace.hoveredPin.name)
                : pointerPos;
                
              const x1 = posA.x;
              const y1 = posA.y;
              const x2 = posB.x;
              const y2 = posB.y;

              const pathD = generateOrthogonalPath(
                { x: x1, y: y1 },
                { x: x2, y: y2 },
                []
              );
              
              return (
                <path
                  d={pathD}
                  fill="none"
                  stroke={InteractionTheme.wirePreview.stroke}
                  strokeWidth={InteractionTheme.wirePreview.strokeWidth}
                  strokeDasharray={InteractionTheme.wirePreview.strokeDasharray}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            })()}
          </g>
        )}
        </g>
      </svg>

      {/* Floating HUD Wire Error Banner (Task 5 feedback) */}
      {wireError && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 bg-red-950/90 border border-red-500/50 text-red-200 px-4 py-2 rounded-md shadow-2xl font-sans text-xs flex items-center space-x-2 animate-bounce">
          <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
          <span>{wireError}</span>
        </div>
      )}

      {/* Floating Instant Pin Tooltip (Task 2) */}
      {workspace.hoveredPin && (
        (() => {
          const pos = getPinAbsolutePosition(workspace, workspace.hoveredPin.parentComponentId, workspace.hoveredPin.name);
          const screenX = pos.x * workspace.camera.zoom + workspace.camera.offset.x;
          const screenY = pos.y * workspace.camera.zoom + workspace.camera.offset.y;
          
          // Find the component to get display name
          const comp = workspace.componentManager.getComponent(workspace.hoveredPin.parentComponentId);
          const label = comp ? `${comp.name}.${workspace.hoveredPin.name}` : workspace.hoveredPin.name;
          
          return (
            <div
              className="absolute z-30 pointer-events-none bg-slate-950/95 border border-cyan-500/40 text-cyan-400 font-mono text-[11px] px-2.5 py-1.5 rounded shadow-2xl whitespace-nowrap"
              style={{
                left: `${screenX}px`,
                top: `${screenY - 28}px`,
                transform: 'translateX(-50%)',
              }}
            >
              <div className="flex items-center space-x-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                <span>{label}</span>
              </div>
            </div>
          );
        })()
      )}

      {/* Floating CAD Navigation controls (bottom right) */}
      <div 
        className={`absolute bottom-4 right-4 z-20 flex items-center bg-[#0b0f19]/90 backdrop-blur-md border border-[#1e293b]/85 rounded-lg p-1.5 shadow-2xl space-x-1.5 font-mono text-[11px] text-slate-300 transition-all duration-300 ${
          isPaletteVisible ? 'opacity-100 translate-y-0 scale-100' : 'opacity-30 scale-95 pointer-events-auto'
        }`}
        onMouseEnter={() => setIsPaletteVisible(true)}
      >
        {/* Zoom Out */}
        <button
          onClick={handleZoomOut}
          className="p-1.5 rounded hover:bg-[#1e293b] hover:text-white transition-colors"
          title="Zoom Out (Ctrl+-)"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        
        {/* Current Zoom % / Reset Zoom to 100% */}
        <button
          onClick={() => {
            cameraCtrl.resetZoom();
            setCameraState(cameraCtrl.getState());
            onUpdate();
          }}
          className="px-2 py-1 rounded hover:bg-[#1e293b] hover:text-white transition-colors font-semibold text-[10px] bg-[#101622]"
          title="Reset Zoom to 100% (Ctrl+0)"
        >
          {Math.round(workspace.camera.zoom * 100)}%
        </button>

        {/* Zoom In */}
        <button
          onClick={handleZoomIn}
          className="p-1.5 rounded hover:bg-[#1e293b] hover:text-white transition-colors"
          title="Zoom In (Ctrl+=)"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-4 bg-[#1e293b] mx-0.5" />

        {/* Zoom Fit / Reset Viewport */}
        <button
          onClick={handleZoomFit}
          className="p-1.5 rounded hover:bg-[#1e293b] hover:text-white transition-colors"
          title="Zoom Fit Workspace (Home)"
        >
          <Maximize className="w-3.5 h-3.5" />
        </button>

        {/* Reset Camera to Default Origin */}
        <button
          onClick={() => {
            cameraCtrl.centerView();
            setCameraState(cameraCtrl.getState());
            onUpdate();
          }}
          className="p-1.5 rounded hover:bg-[#1e293b] hover:text-white transition-colors"
          title="Reset Camera Offset & Zoom"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-4 bg-[#1e293b] mx-0.5" />

        {/* Toggle Grid */}
        <button
          onClick={() => {
            workspace.grid.setVisible(!workspace.grid.visible);
            onUpdate();
          }}
          className={`p-1.5 rounded transition-colors ${
            workspace.grid.visible 
              ? 'bg-cyan-950/40 text-cyan-400 hover:bg-cyan-950/60' 
              : 'text-[#64748b] hover:bg-[#1e293b] hover:text-slate-300'
          }`}
          title="Toggle Grid Lines"
        >
          <GridIcon className="w-3.5 h-3.5" />
        </button>

        {/* Toggle Snap */}
        <button
          onClick={() => {
            workspace.grid.setSnapEnabled(!workspace.grid.snapEnabled);
            onUpdate();
          }}
          className={`p-1.5 rounded transition-colors ${
            workspace.grid.snapEnabled 
              ? 'bg-amber-950/40 text-amber-500 hover:bg-amber-950/60' 
              : 'text-[#64748b] hover:bg-[#1e293b] hover:text-slate-300'
          }`}
          title="Toggle Grid Snapping"
        >
          <Magnet className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

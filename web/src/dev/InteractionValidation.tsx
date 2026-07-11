import React, { useState, useEffect, useMemo, useRef } from 'react';
import { ComponentRegistry } from '../electronics/component/ComponentRegistry';
import { AssetLoader } from '../core/services/AssetLoader';
import { PinManager } from '../electronics/component/PinManager';
import { ComponentManager } from '../electronics/component/ComponentManager';
import { ComponentRenderer } from '../core/services/render/ComponentRenderer';
import { Workspace } from '../editor/workspace/Workspace';
import { GenericComponentDefinitionLoader } from '../core/registry/GenericComponentDefinitionLoader';
import { getVisibleArtworkBounds, resolvePinWorldPosition, getComponentSvgDimensions } from '../electronics/component/ComponentTransform';
import { SymbolMetrics } from '../core/symbols';
import { 
  RotateCw, ZoomIn, ZoomOut, CheckSquare, 
  Layers, Info, Eye, EyeOff
} from 'lucide-react';

const PASSIVE_DEFS = [
  'resistor',
  'capacitor',
  'inductor',
  'battery',
  'ground',
  'led',
  'diode',
  'zener_diode',
  'fuse',
  'potentiometer',
  'push_button',
  'spst_switch'
];

class MockSimulation {
  constructor(public readonly component: any) {}
}

export const InteractionValidation: React.FC = () => {
  // 1. Setup registries and workspace
  const { registry, compManager } = useMemo(() => {
    const reg = new ComponentRegistry();
    const loader = new AssetLoader();
    const pin = new PinManager();
    const comp = new ComponentManager(reg, loader, pin);
    const render = new ComponentRenderer();
    new Workspace(comp, render);

    reg.registerCategory({ id: 'passives', displayName: 'Passive' });
    return {
      registry: reg,
      compManager: comp
    };
  }, []);

  const [loaded, setLoaded] = useState(false);
  const [updateTrigger, setUpdateTrigger] = useState(0);
  const triggerUpdate = () => setUpdateTrigger(prev => prev + 1);

  // Interaction States
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1.2);
  const [pan, setPan] = useState({ x: 100, y: 100 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const panStart = useRef({ x: 0, y: 0 });

  // Layer Visibility States
  const [showVisibleBounds, setShowVisibleBounds] = useState(true);
  const [showHoverRect, setShowHoverRect] = useState(true);
  const [showSelectionRect, setShowSelectionRect] = useState(true);
  const [showPins, setShowPins] = useState(true);
  const [showWires, setShowWires] = useState(true);

  // Load components dynamically
  useEffect(() => {
    let ignore = false;

    const init = async () => {
      await GenericComponentDefinitionLoader.getInstance().loadAndRegisterAll(registry, MockSimulation);
      if (ignore) return;

      // Clear any pre-existing components and pins to avoid ID collisions on reload or double-render
      compManager.clear();

      // Automatically place each passive component in a clear grid
      const cols = 3;
      const colSpacing = 160;
      const rowSpacing = 130;

      for (let index = 0; index < PASSIVE_DEFS.length; index++) {
        if (ignore) return;
        const defId = PASSIVE_DEFS[index];
        const col = index % cols;
        const row = Math.floor(index / cols);
        const x = 80 + col * colSpacing;
        const y = 80 + row * rowSpacing;

        try {
          const compId = `${defId}_val_${index}`;
          const comp = await compManager.createComponent(compId, defId, {
            position: { x, y },
            rotation: 0,
            scale: { x: 1, y: 1 }
          });
          if (comp && !ignore) {
            // Pre-initialize some pins with names if not already present
            if (comp.pins.length === 0) {
              if (defId === 'resistor') {
                (comp as any).addPin({ id: `${comp.id}-p1`, name: 'p1', parentComponentId: comp.id, x: -20, y: 0 } as any);
                (comp as any).addPin({ id: `${comp.id}-p2`, name: 'p2', parentComponentId: comp.id, x: 20, y: 0 } as any);
              } else if (defId === 'capacitor') {
                (comp as any).addPin({ id: `${comp.id}-p1`, name: 'p1', parentComponentId: comp.id, x: -20, y: 0 } as any);
                (comp as any).addPin({ id: `${comp.id}-p2`, name: 'p2', parentComponentId: comp.id, x: 20, y: 0 } as any);
              } else if (defId === 'ground') {
                (comp as any).addPin({ id: `${comp.id}-p1`, name: 'p1', parentComponentId: comp.id, x: 0, y: -10 } as any);
              } else {
                (comp as any).addPin({ id: `${comp.id}-p1`, name: 'p1', parentComponentId: comp.id, x: -20, y: 0 } as any);
                (comp as any).addPin({ id: `${comp.id}-p2`, name: 'p2', parentComponentId: comp.id, x: 20, y: 0 } as any);
              }
            }
          }
        } catch (e) {
          console.error(`Failed to place passive "${defId}":`, e);
        }
      }

      if (!ignore) {
        setSelectedId(compManager.getAllComponents()[0]?.id || null);
        setLoaded(true);
        triggerUpdate();
      }
    };

    init().catch(err => {
      console.error('Failed to register components for validation:', err);
    });

    return () => {
      ignore = true;
      compManager.clear();
    };
  }, [registry, compManager]);

  const components = useMemo(() => {
    return compManager.getAllComponents();
  }, [compManager, updateTrigger]);

  const selectedComp = useMemo(() => {
    if (!selectedId) return null;
    return compManager.getComponent(selectedId);
  }, [selectedId, compManager, updateTrigger]);

  // Canvas Mouse/Pointer Event Handlers
  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button === 1 || e.shiftKey) {
      // Middle button or Shift + Left click -> Pan Canvas
      setIsDragging(true);
      dragStart.current = { x: e.clientX, y: e.clientY };
      panStart.current = { ...pan };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (isDragging) {
      const dx = e.clientX - dragStart.current.x;
      const dy = e.clientY - dragStart.current.y;
      setPan({
        x: panStart.current.x + dx,
        y: panStart.current.y + dy
      });
    }
  };

  const handlePointerUp = () => {
    setIsDragging(false);
  };

  // Component Transformations
  const handleMove = (dx: number, dy: number) => {
    if (!selectedComp) return;
    const t = selectedComp.transform as any;
    t.position = {
      x: t.position.x + dx,
      y: t.position.y + dy
    };
    triggerUpdate();
  };

  const handleRotate = () => {
    if (!selectedComp) return;
    const t = selectedComp.transform as any;
    t.rotation = (t.rotation + 90) % 360;
    triggerUpdate();
  };

  const handleMirrorX = () => {
    if (!selectedComp) return;
    const t = selectedComp.transform as any;
    const currentX = t.scale?.x ?? 1;
    t.scale = {
      ...t.scale,
      x: currentX * -1
    };
    triggerUpdate();
  };

  const handleMirrorY = () => {
    if (!selectedComp) return;
    const t = selectedComp.transform as any;
    const currentY = t.scale?.y ?? 1;
    t.scale = {
      ...t.scale,
      y: currentY * -1
    };
    triggerUpdate();
  };

  if (!loaded) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-slate-900 text-slate-400">
        <div className="animate-pulse flex flex-col items-center gap-3">
          <Layers size={36} className="text-sky-400 animate-spin" />
          <span className="text-sm font-semibold">Initializing Component Interaction validation environment...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col lg:flex-row bg-slate-900 h-full overflow-hidden text-slate-100 font-sans" id="interaction-validation-root">
      
      {/* Sidebar Controls (Left) */}
      <div className="w-full lg:w-80 bg-slate-950 border-r border-slate-800 flex flex-col h-full shrink-0 select-none">
        {/* Title Header */}
        <div className="p-4 border-b border-slate-800 flex items-center gap-2">
          <CheckSquare className="text-emerald-400" size={18} />
          <h2 className="font-extrabold text-sm tracking-wider uppercase text-white">Interaction Freeze Hub</h2>
        </div>

        {/* Selected Component Controls */}
        <div className="p-4 border-b border-slate-800 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Active Selection</span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-mono">
              {selectedComp?.definitionId || 'None'}
            </span>
          </div>

          {selectedComp ? (
            <div className="flex flex-col gap-3">
              <div className="bg-slate-900/60 rounded-lg p-3 border border-slate-800/80 font-mono text-xs text-slate-300 space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Instance ID:</span>
                  <span className="text-slate-200">{selectedComp.id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Position:</span>
                  <span className="text-sky-400">X: {selectedComp.transform.position.x}, Y: {selectedComp.transform.position.y}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Rotation:</span>
                  <span className="text-amber-400">{selectedComp.transform.rotation}°</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Scale X/Y:</span>
                  <span className="text-emerald-400">
                    {selectedComp.transform.scale?.x ?? 1} / {selectedComp.transform.scale?.y ?? 1}
                  </span>
                </div>
              </div>

              {/* Transform Action Grid */}
              <div className="grid grid-cols-2 gap-2">
                <button 
                  onClick={handleRotate}
                  className="flex items-center justify-center gap-1.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer border-none text-slate-200"
                >
                  <RotateCw size={13} />
                  Rotate 90°
                </button>
                <button 
                  onClick={handleMirrorX}
                  className="flex items-center justify-center gap-1.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer border-none text-slate-200"
                >
                  Mirror X
                </button>
                <button 
                  onClick={handleMirrorY}
                  className="flex items-center justify-center gap-1.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer border-none text-slate-200"
                >
                  Mirror Y
                </button>
                <div className="flex items-center justify-between border border-slate-800 rounded-lg px-2">
                  <span className="text-[10px] font-bold text-slate-500">Move:</span>
                  <div className="flex gap-1">
                    <button onClick={() => handleMove(-10, 0)} className="bg-slate-900 border-none hover:bg-slate-800 text-[10px] w-5 h-5 rounded cursor-pointer text-slate-300">←</button>
                    <button onClick={() => handleMove(0, -10)} className="bg-slate-900 border-none hover:bg-slate-800 text-[10px] w-5 h-5 rounded cursor-pointer text-slate-300">↑</button>
                    <button onClick={() => handleMove(0, 10)} className="bg-slate-900 border-none hover:bg-slate-800 text-[10px] w-5 h-5 rounded cursor-pointer text-slate-300">↓</button>
                    <button onClick={() => handleMove(10, 0)} className="bg-slate-900 border-none hover:bg-slate-800 text-[10px] w-5 h-5 rounded cursor-pointer text-slate-300">→</button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center py-6 text-xs text-slate-500 italic">
              Click any component in the canvas to inspect and control
            </div>
          )}
        </div>

        {/* Overlay Layers Controls */}
        <div className="p-4 border-b border-slate-800 flex flex-col gap-3">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Visual Verification Layers</span>
          
          <div className="space-y-2">
            <label className="flex items-center justify-between cursor-pointer group">
              <span className="text-xs text-slate-300 flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded bg-orange-500 inline-block"></span>
                Visible Artwork Bounds
              </span>
              <button 
                onClick={() => setShowVisibleBounds(!showVisibleBounds)}
                className="bg-transparent border-none text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                {showVisibleBounds ? <Eye size={14} /> : <EyeOff size={14} />}
              </button>
            </label>

            <label className="flex items-center justify-between cursor-pointer group">
              <span className="text-xs text-slate-300 flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded bg-green-500 inline-block"></span>
                Hover Bounds
              </span>
              <button 
                onClick={() => setShowHoverRect(!showHoverRect)}
                className="bg-transparent border-none text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                {showHoverRect ? <Eye size={14} /> : <EyeOff size={14} />}
              </button>
            </label>

            <label className="flex items-center justify-between cursor-pointer group">
              <span className="text-xs text-slate-300 flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded bg-sky-400 inline-block"></span>
                Selection Bounds
              </span>
              <button 
                onClick={() => setShowSelectionRect(!showSelectionRect)}
                className="bg-transparent border-none text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                {showSelectionRect ? <Eye size={14} /> : <EyeOff size={14} />}
              </button>
            </label>

            <label className="flex items-center justify-between cursor-pointer group">
              <span className="text-xs text-slate-300 flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded bg-rose-500 inline-block"></span>
                Pin Absolute Locations
              </span>
              <button 
                onClick={() => setShowPins(!showPins)}
                className="bg-transparent border-none text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                {showPins ? <Eye size={14} /> : <EyeOff size={14} />}
              </button>
            </label>

            <label className="flex items-center justify-between cursor-pointer group">
              <span className="text-xs text-slate-300 flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded bg-emerald-400 inline-block"></span>
                CAD Junction Endpoints
              </span>
              <button 
                onClick={() => setShowWires(!showWires)}
                className="bg-transparent border-none text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                {showWires ? <Eye size={14} /> : <EyeOff size={14} />}
              </button>
            </label>
          </div>
        </div>

        {/* Camera Zoom Control */}
        <div className="p-4 border-b border-slate-800 flex flex-col gap-2">
          <div className="flex justify-between items-center text-xs font-bold text-slate-400 uppercase tracking-wider">
            <span>Canvas Camera</span>
            <span>{Math.round(zoom * 100)}%</span>
          </div>
          <div className="flex items-center gap-2 mt-1">
            <button 
              onClick={() => setZoom(z => Math.max(0.25, z - 0.2))}
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-750 border-none text-slate-300 cursor-pointer"
            >
              <ZoomOut size={13} />
            </button>
            <input 
              type="range"
              min="0.25"
              max="4"
              step="0.05"
              value={zoom}
              onChange={(e) => setZoom(parseFloat(e.target.value))}
              className="flex-1 accent-sky-500 cursor-pointer"
            />
            <button 
              onClick={() => setZoom(z => Math.min(4, z + 0.2))}
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-750 border-none text-slate-300 cursor-pointer"
            >
              <ZoomIn size={13} />
            </button>
          </div>
          <div className="flex gap-1 mt-1 justify-between">
            {[0.25, 0.5, 1.0, 2.0, 4.0].map(val => (
              <button
                key={val}
                onClick={() => setZoom(val)}
                className={`px-1.5 py-0.5 rounded text-[10px] border-none font-bold cursor-pointer ${zoom === val ? 'bg-sky-500 text-white' : 'bg-slate-900 text-slate-400 hover:bg-slate-850'}`}
              >
                {val * 100}%
              </button>
            ))}
          </div>
        </div>

        {/* Compliance Note */}
        <div className="p-4 mt-auto text-[10px] text-slate-500 leading-relaxed font-sans border-t border-slate-800/50">
          <div className="flex items-center gap-1.5 mb-1 text-slate-400 font-bold">
            <Info size={11} className="text-sky-400 shrink-0" />
            <span>GEOMETRY MATHEMATICAL IDENTITY</span>
          </div>
          Verification validates that hover, selection, pin, wire endpoints, and hitboxes are fully coupled to the single geometry engine source.
        </div>
      </div>

      {/* Main Verification Canvas (Center/Right) */}
      <div className="flex-1 flex flex-col h-full relative overflow-hidden bg-slate-900">
        
        {/* Help Banner */}
        <div className="absolute top-4 left-4 right-4 z-10 p-3 bg-slate-950/95 backdrop-blur-sm border border-slate-800 rounded-lg flex items-center justify-between text-xs text-slate-400 shadow-lg pointer-events-auto">
          <div className="flex items-center gap-2 leading-relaxed">
            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-mono text-slate-300">Tip</span>
            <span>Click to select components. Click empty canvas to pan. Dragging and rotating updates the unified bounds instantly!</span>
          </div>
          <button 
            onClick={() => setPan({ x: 100, y: 100 })}
            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 font-bold border-none text-[10px] text-slate-300 cursor-pointer ml-4"
          >
            Reset Camera Offset
          </button>
        </div>

        {/* Canvas SVG */}
        <svg 
          className="w-full h-full cursor-grab active:cursor-grabbing select-none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          id="validation-canvas-svg"
        >
          {/* Schematic grid lines */}
          <defs>
            <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1" fill="#1E293B" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#grid)" />

          {/* Transform/Camera Group */}
          <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
            
            {/* Wires Layer (Drawn first so pins are cleanly layered on top) */}
            {showWires && (
              <g id="wires-verification-layer">
                {components.map((c, idx) => {
                  if (idx >= components.length - 1) return null;
                  const nextComp = components[idx + 1];
                  
                  // Connect pin 'p2' of current component to pin 'p1' of next component
                  const pinA = { name: 'p2' };
                  const pinB = { name: 'p1' };
                  const pA = resolvePinWorldPosition(c, pinA);
                  const pB = resolvePinWorldPosition(nextComp, pinB);

                  return (
                    <g key={`wire-${c.id}-to-${nextComp.id}`}>
                      {/* Professional CAD Wire representation */}
                      <path
                        d={`M ${pA.x} ${pA.y} L ${pB.x} ${pB.y}`}
                        stroke="#10B981"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity="0.85"
                      />
                      {/* Draw exact wire endpoints to verify no gaps */}
                      <circle cx={pA.x} cy={pA.y} r="1.5" fill="#34D399" />
                      <circle cx={pB.x} cy={pB.y} r="1.5" fill="#34D399" />
                    </g>
                  );
                })}
              </g>
            )}

            {/* Components Layer */}
            <g id="components-layer">
              {components.map(comp => {
                const isSelected = comp.id === selectedId;
                const isHovered = comp.id === hoveredId;
                const bounds = getVisibleArtworkBounds(comp);
                const svgDims = getComponentSvgDimensions(comp);

                // Compute corners in world space for visible bounds rectangle
                const corners = [
                  { x: bounds.x, y: bounds.y },
                  { x: bounds.x + bounds.width, y: bounds.y },
                  { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
                  { x: bounds.x, y: bounds.y + bounds.height }
                ];
                
                // Rotation & Translation Matrix applied visually
                const transformStr = `translate(${comp.transform.position.x}, ${comp.transform.position.y}) translate(${svgDims.centerX}, ${svgDims.centerY}) rotate(${comp.transform.rotation}) scale(${comp.transform.scale?.x ?? 1}, ${comp.transform.scale?.y ?? 1}) translate(${-svgDims.centerX}, ${-svgDims.centerY})`;

                return (
                  <g 
                    key={comp.id}
                    id={`comp-group-${comp.id}`}
                    pointerEvents="all"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedId(comp.id);
                    }}
                    onPointerEnter={() => setHoveredId(comp.id)}
                    onPointerLeave={() => setHoveredId(null)}
                    className="cursor-pointer"
                  >
                    {/* Native Component SVG */}
                    <g transform={transformStr}>
                      <g dangerouslySetInnerHTML={{ __html: (comp.definition as any)?.componentSvg || '' }} />
                    </g>

                    {/* Visible Artwork Bounds Overlay (Orange) */}
                    {showVisibleBounds && (
                      <g>
                        {/* We transform local bounds corners to world coordinates using identical transform math */}
                        {(() => {
                          const wCorners = corners.map(pt => {
                            const dx = pt.x - svgDims.centerX;
                            const dy = pt.y - svgDims.centerY;
                            const sx = dx * (comp.transform.scale?.x ?? 1);
                            const sy = dy * (comp.transform.scale?.y ?? 1);
                            const rad = (comp.transform.rotation * Math.PI) / 180;
                            const cos = Math.cos(rad);
                            const sin = Math.sin(rad);
                            const rx = sx * cos - sy * sin;
                            const ry = sx * sin + sy * cos;
                            return {
                              x: comp.transform.position.x + svgDims.centerX + rx,
                              y: comp.transform.position.y + svgDims.centerY + ry
                            };
                          });

                          return (
                            <polygon
                              points={wCorners.map(pt => `${pt.x},${pt.y}`).join(' ')}
                              fill="none"
                              stroke="#F97316"
                              strokeWidth="1.2"
                              strokeDasharray="3,3"
                            />
                          );
                        })()}
                      </g>
                    )}

                    {/* Hover Outline Bounds (Green) */}
                    {showHoverRect && isHovered && (
                      <g>
                        {(() => {
                          const pad = SymbolMetrics.HOVER_PADDING;
                          const hCorners = [
                            { x: bounds.x - pad, y: bounds.y - pad },
                            { x: bounds.x + bounds.width + pad, y: bounds.y - pad },
                            { x: bounds.x + bounds.width + pad, y: bounds.y + bounds.height + pad },
                            { x: bounds.x - pad, y: bounds.y + bounds.height + pad }
                          ].map(pt => {
                            const dx = pt.x - svgDims.centerX;
                            const dy = pt.y - svgDims.centerY;
                            const sx = dx * (comp.transform.scale?.x ?? 1);
                            const sy = dy * (comp.transform.scale?.y ?? 1);
                            const rad = (comp.transform.rotation * Math.PI) / 180;
                            const cos = Math.cos(rad);
                            const sin = Math.sin(rad);
                            const rx = sx * cos - sy * sin;
                            const ry = sx * sin + sy * cos;
                            return {
                              x: comp.transform.position.x + svgDims.centerX + rx,
                              y: comp.transform.position.y + svgDims.centerY + ry
                            };
                          });

                          return (
                            <polygon
                              points={hCorners.map(pt => `${pt.x},${pt.y}`).join(' ')}
                              fill="none"
                              stroke={SymbolMetrics.HOVER_STROKE_COLOR}
                              strokeWidth="1.5"
                              strokeDasharray="4,3"
                            />
                          );
                        })()}
                      </g>
                    )}

                    {/* Selection Outline Bounds (Blue) */}
                    {showSelectionRect && isSelected && (
                      <g>
                        {(() => {
                          const pad = SymbolMetrics.SELECTION_PADDING;
                          const sCorners = [
                            { x: bounds.x - pad, y: bounds.y - pad },
                            { x: bounds.x + bounds.width + pad, y: bounds.y - pad },
                            { x: bounds.x + bounds.width + pad, y: bounds.y + bounds.height + pad },
                            { x: bounds.x - pad, y: bounds.y + bounds.height + pad }
                          ].map(pt => {
                            const dx = pt.x - svgDims.centerX;
                            const dy = pt.y - svgDims.centerY;
                            const sx = dx * (comp.transform.scale?.x ?? 1);
                            const sy = dy * (comp.transform.scale?.y ?? 1);
                            const rad = (comp.transform.rotation * Math.PI) / 180;
                            const cos = Math.cos(rad);
                            const sin = Math.sin(rad);
                            const rx = sx * cos - sy * sin;
                            const ry = sx * sin + sy * cos;
                            return {
                              x: comp.transform.position.x + svgDims.centerX + rx,
                              y: comp.transform.position.y + svgDims.centerY + ry
                            };
                          });

                          return (
                            <polygon
                              points={sCorners.map(pt => `${pt.x},${pt.y}`).join(' ')}
                              fill={SymbolMetrics.SELECTION_FILL_COLOR}
                              stroke={SymbolMetrics.SELECTION_STROKE_COLOR}
                              strokeWidth="1.5"
                            />
                          );
                        })()}
                      </g>
                    )}

                    {/* Pin Overlays (Pink dots and labels) */}
                    {showPins && (
                      <g>
                        {comp.pins.map(pin => {
                          const pinPos = resolvePinWorldPosition(comp, pin);
                          return (
                            <g key={pin.id} id={`pin-group-${pin.id}`}>
                              {/* Glowing target circle */}
                              <circle 
                                cx={pinPos.x} 
                                cy={pinPos.y} 
                                r="4" 
                                fill="#F43F5E" 
                                stroke="#FFFFFF"
                                strokeWidth="1"
                              />
                              {/* Label */}
                              <text
                                x={pinPos.x}
                                y={pinPos.y - 7}
                                textAnchor="middle"
                                fill="#FDA4AF"
                                fontSize="7"
                                className="font-mono font-bold pointer-events-none select-none bg-slate-900"
                              >
                                {pin.name}
                              </text>
                            </g>
                          );
                        })}
                      </g>
                    )}

                    {/* Simple tag for identification */}
                    <text
                      x={comp.transform.position.x + svgDims.centerX}
                      y={comp.transform.position.y + svgDims.centerY + bounds.height / 2 + 15}
                      textAnchor="middle"
                      fill="#94A3B8"
                      fontSize="8"
                      className="font-mono pointer-events-none select-none"
                    >
                      {comp.definitionId}
                    </text>

                  </g>
                );
              })}
            </g>

          </g>
        </svg>

        {/* Legend overlays */}
        <div className="absolute bottom-4 right-4 p-4 bg-slate-950/90 backdrop-blur-sm border border-slate-800 rounded-lg shadow-xl text-[11px] space-y-2 pointer-events-auto max-w-xs font-mono">
          <div className="font-bold text-xs text-white mb-2 pb-1 border-b border-slate-800 uppercase tracking-wider">
            Verification Legend
          </div>
          <div className="flex items-center gap-2">
            <div className="w-4 h-1 border-b-2 border-orange-500 border-dashed"></div>
            <span className="text-slate-300">Visible Artwork (Dynamic Bounds)</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-4 h-1 border-b-2 border-green-500 border-dashed"></div>
            <span className="text-slate-300">Hover Highlight Box (Pad: 2px)</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-4 h-1 border-b-2 border-sky-400"></div>
            <span className="text-slate-300">Selection Highlight Box (Pad: 2px)</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full bg-rose-500 border border-white"></div>
            <span className="text-slate-300">Pin Node (World-resolved)</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-4 h-1 border-b-2 border-emerald-400"></div>
            <span className="text-slate-300">CAD Junction Wire Path (Opaque Joint)</span>
          </div>
        </div>

      </div>

    </div>
  );
};

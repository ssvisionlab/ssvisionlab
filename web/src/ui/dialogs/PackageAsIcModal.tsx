import React, { useMemo, useState } from 'react';
import { X, ArrowUp, ArrowDown, ShieldCheck, Globe, Lock, ShieldAlert, AlertCircle, Cpu, Plus, Trash2 } from 'lucide-react';
import {
  CustomIcDefinition,
  CustomIcPort,
  CustomIcVisibility,
  PortDirection,
  PortSide,
  customPortsToRawIcPins,
  validateCustomIcPorts,
} from '../../electronics/customIc/customIcSchema';
import { createCustomIc } from '../../electronics/customIc/customIcService';
import {
  SCHEMATIC_LABEL_HALO_STYLE,
  SCHEMATIC_THEME,
  buildStandardIcBlockLayout,
  getIcTopHeaderY,
  getShortIcTitle,
  renderStandardIcBlockSvg,
} from '../../editor/workspace/schematicTheme';
import { ComponentRegistry } from '../../electronics/component/ComponentRegistry';
import type {
  SerializedComponentData,
  SerializedWireData,
} from '../../editor/workspace/ProjectSerializer';

interface PackageAsIcModalProps {
  readonly initialPorts: CustomIcPort[];
  readonly internalComponents: SerializedComponentData[];
  readonly internalWires: SerializedWireData[];
  readonly registry: ComponentRegistry;
  readonly defaultName?: string;
  readonly initialVisibility?: CustomIcVisibility;
  readonly onPlacePorts?: () => void;
  readonly onClose: () => void;
  readonly onCreated: (ic: CustomIcDefinition, savedTo: 'backend' | 'local') => void;
}

const SIDES: PortSide[] = ['left', 'right', 'top', 'bottom'];
const DIRECTIONS: PortDirection[] = ['IN', 'OUT', 'BIDIR'];

export const PackageAsIcModal: React.FC<PackageAsIcModalProps> = ({
  initialPorts,
  internalComponents,
  internalWires,
  registry,
  defaultName = 'My Custom IC',
  initialVisibility = 'private',
  onPlacePorts,
  onClose,
  onCreated,
}) => {
  const [displayName, setDisplayName] = useState(defaultName);
  const [category, setCategory] = useState('Custom ICs');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<CustomIcVisibility>(initialVisibility);
  const [ports, setPorts] = useState<CustomIcPort[]>(() =>
    initialPorts.map((p, idx) => ({ ...p, order: p.order ?? idx }))
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const portValidation = useMemo(() => validateCustomIcPorts(ports), [ports]);

  // Live preview rendered strictly via schematicTheme.ts (20px grid, 2.0px stroke, 10px pin labels, header above box)
  const preview = useMemo(() => {
    const rawPins = customPortsToRawIcPins(ports);
    const layout = buildStandardIcBlockLayout(rawPins);
    const innerSvg = renderStandardIcBlockSvg(layout);
    const title = getShortIcTitle(displayName || 'Custom IC', 'custom_ic');
    const headerY = getIcTopHeaderY(layout.topEdge, layout.topEdge);
    const vbMinY = Math.min(layout.viewBoxMinY, headerY - 18);
    const vbHeight = layout.viewBoxMinY + layout.viewBoxHeight - vbMinY;
    return {
      layout,
      innerSvg,
      title,
      headerY,
      viewBox: `${layout.viewBoxMinX} ${vbMinY} ${layout.viewBoxWidth} ${vbHeight}`,
    };
  }, [ports, displayName]);

  const portsBySide = useMemo(() => {
    const map: Record<PortSide, CustomIcPort[]> = { left: [], right: [], top: [], bottom: [] };
    for (const p of ports) map[p.side].push(p);
    SIDES.forEach((s) => map[s].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)));
    return map;
  }, [ports]);

  const updatePort = (id: string, patch: Partial<CustomIcPort>) => {
    setPorts((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const nextSide = patch.side ?? p.side;
        const sideChanged = nextSide !== p.side;
        return {
          ...p,
          ...patch,
          order: sideChanged ? prev.filter((x) => x.side === nextSide).length : (patch.order ?? p.order),
        };
      })
    );
  };

  const movePortOnSide = (side: PortSide, portId: string, delta: -1 | 1) => {
    const list = [...portsBySide[side]];
    const idx = list.findIndex((p) => p.id === portId);
    const swapIdx = idx + delta;
    if (idx < 0 || swapIdx < 0 || swapIdx >= list.length) return;
    [list[idx], list[swapIdx]] = [list[swapIdx], list[idx]];
    const orderMap = new Map(list.map((p, i) => [p.id, i]));
    setPorts((prev) => prev.map((p) => (orderMap.has(p.id) ? { ...p, order: orderMap.get(p.id)! } : p)));
  };

  const addDraftPort = () => {
    setPorts((prev) => {
      const idx = prev.length + 1;
      let candidate = `P${idx}`;
      const used = new Set(prev.map((p) => p.name.trim().toUpperCase()));
      let suffix = idx;
      while (used.has(candidate.toUpperCase())) {
        suffix += 1;
        candidate = `P${suffix}`;
      }
      const side: PortSide = prev.length % 2 === 0 ? 'left' : 'right';
      const direction: PortDirection = side === 'left' ? 'IN' : 'OUT';
      return [
        ...prev,
        {
          id: `draft_port_${Date.now()}_${suffix}`,
          name: candidate,
          direction,
          side,
          order: prev.filter((x) => x.side === side).length,
        },
      ];
    });
  };

  const removeDraftPort = (id: string) => {
    setPorts((prev) => prev.filter((p) => p.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!displayName.trim()) {
      setErrorMsg('Please enter a display name for your custom IC.');
      return;
    }
    if (!portValidation.valid) {
      setErrorMsg(portValidation.errors[0]);
      return;
    }
    setSubmitting(true);
    try {
      const result = await createCustomIc(
        {
          displayName,
          category,
          description,
          visibility,
          ports,
          internal: {
            components: internalComponents,
            wires: internalWires,
          },
        },
        registry
      );
      if (result.verificationErrors.length > 0 && !result.ic.verified) {
        setErrorMsg(`Saved locally (unverified): ${result.verificationErrors[0]}`);
      }
      onCreated(result.ic, result.savedTo);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to package custom IC.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-xl bg-[#0b1220] border border-[#22304a] shadow-2xl text-slate-100 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#1d2840] bg-[#080d18]">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#38BDF8]" />
            <h2 className="text-sm font-bold text-white">Package as Custom IC</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-[#19233a] bg-transparent border-none cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4 p-4">
          {/* Left column: metadata + port ordering */}
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-slate-300">Display Name</span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Half Adder, Voltage Divider"
                className="h-9 px-2.5 rounded-lg bg-[#060a13] border border-[#22304a] text-sm text-white focus:outline-none focus:border-[#38BDF8]"
                required
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-slate-300">Category</span>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="h-9 px-2.5 rounded-lg bg-[#060a13] border border-[#22304a] text-xs text-white focus:outline-none focus:border-[#38BDF8]"
                />
              </label>

              <div className="flex flex-col gap-1 col-span-2 sm:col-span-1">
                <span className="text-[11px] font-semibold text-slate-300">Visibility</span>
                <div className="grid grid-cols-3 gap-1 p-0.5 h-9 rounded-lg bg-[#060a13] border border-[#22304a]">
                  <button
                    type="button"
                    onClick={() => setVisibility('private')}
                    title="Saved locally & synced to Google Drive appDataFolder"
                    className={`rounded-md text-[10px] font-semibold flex items-center justify-center gap-1 border-none cursor-pointer whitespace-nowrap px-1 ${
                      visibility === 'private' ? 'bg-[#162038] text-[#38BDF8]' : 'bg-transparent text-slate-400'
                    }`}
                  >
                    <Lock className="w-3 h-3 shrink-0" /> Private
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibility('public_locked')}
                    title="Published as Protected Black-Box IC (simulate only; Peek & Fork locked)"
                    className={`rounded-md text-[10px] font-semibold flex items-center justify-center gap-1 border-none cursor-pointer whitespace-nowrap px-1 ${
                      visibility === 'public_locked' ? 'bg-[#162038] text-amber-300' : 'bg-transparent text-slate-400'
                    }`}
                  >
                    <ShieldAlert className="w-3 h-3 shrink-0" /> Locked
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibility('public_open')}
                    title="Published open-source (users can place, Peek & Fork)"
                    className={`rounded-md text-[10px] font-semibold flex items-center justify-center gap-1 border-none cursor-pointer whitespace-nowrap px-1 ${
                      visibility === 'public_open' ? 'bg-[#162038] text-emerald-300' : 'bg-transparent text-slate-400'
                    }`}
                  >
                    <Globe className="w-3 h-3 shrink-0" /> Open
                  </button>
                </div>
              </div>
            </div>
            <div className="text-[10.5px] text-slate-400 px-2.5 py-1.5 rounded-lg bg-[#080d18] border border-[#1d2840]">
              {visibility === 'private'
                ? 'Private: Stored locally in IndexedDB & synced via your Google Drive App Data.'
                : visibility === 'public_locked'
                ? 'Public Locked: Anyone can place and simulate this IC, but internal schematics stay hidden.'
                : 'Public Open: Published to Community Library with Peek Inside & Fork enabled.'}
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-slate-300">Description</span>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="Brief description of what this subcircuit does..."
                className="p-2.5 rounded-lg bg-[#060a13] border border-[#22304a] text-xs text-white focus:outline-none focus:border-[#38BDF8] resize-none"
              />
            </label>

            {/* Reorder pins per side */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-300">
                  Pins ({ports.length}) — Reorder per side
                </span>
                <div className="flex items-center gap-1.5">
                  {onPlacePorts && initialPorts.length === 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onPlacePorts();
                      }}
                      className="h-6 px-2 rounded bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-300 text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Place Port on Canvas
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={addDraftPort}
                    className="h-6 px-2 rounded bg-[#11192b] hover:bg-[#19253f] border border-[#22304a] text-slate-200 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3 text-[#38BDF8]" /> Add Port
                  </button>
                </div>
              </div>
              {initialPorts.length === 0 && (
                <div className="text-[10px] text-amber-200/90 bg-amber-500/10 border border-amber-400/25 rounded-md px-2.5 py-1.5">
                  No schematic Port components detected. Place Port pins on your schematic to wire internal nodes, or add stub ports below.
                </div>
              )}
              <div className="max-h-56 overflow-y-auto flex flex-col gap-2 pr-1">
                {SIDES.map((side) => {
                  const list = portsBySide[side];
                  if (list.length === 0) return null;
                  return (
                    <div key={side} className="rounded-lg border border-[#1d2840] bg-[#080d18] p-2">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                        {side} ({list.length})
                      </div>
                      <div className="flex flex-col gap-1.5">
                        {list.map((port, idx) => (
                          <div key={port.id} className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={port.name}
                              onChange={(e) => updatePort(port.id, { name: e.target.value })}
                              className="w-20 h-7 px-2 rounded bg-[#060a13] border border-[#22304a] text-[11px] font-mono text-white"
                            />
                            <select
                              value={port.direction}
                              onChange={(e) =>
                                updatePort(port.id, { direction: e.target.value as PortDirection })
                              }
                              className="h-7 px-1.5 rounded bg-[#060a13] border border-[#22304a] text-[10px] text-slate-200"
                            >
                              {DIRECTIONS.map((d) => (
                                <option key={d} value={d}>{d}</option>
                              ))}
                            </select>
                            <select
                              value={port.side}
                              onChange={(e) =>
                                updatePort(port.id, { side: e.target.value as PortSide })
                              }
                              className="h-7 px-1.5 rounded bg-[#060a13] border border-[#22304a] text-[10px] text-slate-200"
                            >
                              {SIDES.map((s) => (
                                <option key={s} value={s}>{s}</option>
                              ))}
                            </select>
                            <div className="flex items-center gap-0.5 ml-auto">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => movePortOnSide(side, port.id, -1)}
                                className="w-6 h-6 rounded bg-[#11192b] border border-[#22304a] text-slate-300 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                                title="Move earlier"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === list.length - 1}
                                onClick={() => movePortOnSide(side, port.id, 1)}
                                className="w-6 h-6 rounded bg-[#11192b] border border-[#22304a] text-slate-300 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                                title="Move later"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeDraftPort(port.id)}
                                className="w-6 h-6 rounded bg-transparent hover:bg-rose-500/15 border border-transparent text-slate-400 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                                title="Remove port"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right column: live schematicTheme.ts SVG preview */}
          <div className="flex flex-col gap-3">
            <span className="text-[11px] font-semibold text-slate-300">
              Live Symbol Preview (20px grid · 2.0px stroke · 10px labels)
            </span>
            <div
              className="flex-1 min-h-[260px] rounded-xl border border-[#1d2840] flex items-center justify-center p-4"
              style={{
                backgroundColor: SCHEMATIC_THEME.colors.canvasBg,
                backgroundImage:
                  'radial-gradient(circle, rgba(148,163,184,0.22) 1px, transparent 1px)',
                backgroundSize: '20px 20px',
              }}
            >
              <svg
                viewBox={preview.viewBox}
                className="w-full h-full max-h-[280px] text-[#CBD5E1]"
                preserveAspectRatio="xMidYMid meet"
              >
                <g dangerouslySetInnerHTML={{ __html: preview.innerSvg.replace(/^<svg[^>]*>|<\/svg>$/gi, '') }} />
                <text
                  x="0"
                  y={preview.headerY}
                  textAnchor="middle"
                  fontFamily={SCHEMATIC_THEME.labels.valueFontFamily}
                  style={SCHEMATIC_LABEL_HALO_STYLE}
                >
                  <tspan
                    fontSize={SCHEMATIC_THEME.ic.headerFontSizePx}
                    fontWeight={SCHEMATIC_THEME.labels.designatorFontWeight}
                    fill={SCHEMATIC_THEME.labels.designatorColor}
                  >
                    U1
                  </tspan>
                  <tspan
                    fontSize={SCHEMATIC_THEME.ic.headerFontSizePx}
                    fontWeight="600"
                    fill={SCHEMATIC_THEME.labels.valueColor}
                  >
                    {` · ${preview.title}`}
                  </tspan>
                </text>
              </svg>
            </div>

            <div className="text-[11px] text-slate-400 flex items-center gap-2 px-2.5 py-2 rounded-lg bg-[#080d18] border border-[#1d2840]">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                Packages {internalComponents.length} components and {internalWires.length} wires.
                Verified automatically for port names, cycles, and max nesting depth (5).
              </span>
            </div>

            {(errorMsg || !portValidation.valid) && (
              <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{errorMsg || portValidation.errors[0]}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 mt-auto pt-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3.5 rounded-lg bg-[#11192b] hover:bg-[#19253f] border border-[#22304a] text-xs font-semibold text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !portValidation.valid}
                className="h-9 px-4 rounded-lg bg-[#38BDF8] hover:bg-sky-300 disabled:opacity-45 text-slate-950 text-xs font-bold border-none cursor-pointer transition-colors"
              >
                {submitting ? 'Verifying & Saving...' : 'Verify & Package IC'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

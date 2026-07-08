import React, { useState } from 'react';
import { 
  Trash2, 
  Settings2, 
  Info,
  AlignLeft,
  AlignRight,
  AlignCenter,
  AlignHorizontalSpaceAround,
  AlignVerticalSpaceAround,
  Layers,
  FolderPlus,
  Eye,
  EyeOff,
  Copy,
  Check,
  Plus,
  Zap,
  Paintbrush,
  Activity,
  Maximize2,
  ChevronDown,
  ChevronRight
} from 'lucide-react';
import { Component } from '../../electronics/component/Component';
import { Workspace } from '../../editor/workspace/Workspace';
import { StandardsManager } from '../../core/standards/StandardsManager';

const getUnitForKey = (key: string): string | null => {
  const k = key.toLowerCase();
  if (k.includes('resistance') || k.includes('resistor') || k === 'ohm' || k === 'r') return 'Ω';
  if (k.includes('voltage') || k.includes('volt') || k === 'v' || k === 'vcc' || k === 'vdd') return 'V';
  if (k.includes('frequency') || k.includes('freq') || k === 'hz' || k === 'clock') return 'Hz';
  if (k.includes('opacity') || k.includes('duty') || k.includes('percent')) return '%';
  if (k.includes('angle') || k.includes('rotation') || k === 'deg') return '°';
  if (k.includes('width') || k.includes('height') || k.includes('radius') || k.includes('size') || k.includes('offset')) return 'px';
  return null;
};

interface RightSidebarProps {
  readonly workspace: Workspace;
  readonly selectedComponent: Component | null;
  readonly onDeleteComponent: (id: string) => void;
  readonly onUpdate: () => void;
  readonly width: number;
}

export const RightSidebar: React.FC<RightSidebarProps> = ({
  workspace,
  selectedComponent: _selectedComponent,
  onDeleteComponent,
  onUpdate,
  width
}) => {
  const selectedComponents = workspace.selection.selectedComponents;

  // Collapsible sections states
  const [isGeneralOpen, setIsGeneralOpen] = useState(true);
  const [isTransformOpen, setIsTransformOpen] = useState(false);
  const [isElectricalOpen, setIsElectricalOpen] = useState(false);
  const [isAppearanceOpen, setIsAppearanceOpen] = useState(false);
  const [isSimulationOpen, setIsSimulationOpen] = useState(false);

  // General multi collapsible states (for multi selection)
  const [isMultiGeneralOpen, setIsMultiGeneralOpen] = useState(true);
  const [isMultiTransformOpen, setIsMultiTransformOpen] = useState(false);
  const [isMultiAppearanceOpen, setIsMultiAppearanceOpen] = useState(false);

  // Local state for copy feedback
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // New custom parameter inputs
  const [newParamKey, setNewParamKey] = useState('');
  const [newParamVal, setNewParamVal] = useState('');
  const [showAddParam, setShowAddParam] = useState(false);

  // Copy ID helper
  const handleCopyId = (id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // 1. Zero components selected empty state
  if (selectedComponents.length === 0) {
    return (
      <div 
        className="bg-[#0f172a] border-l border-[#1e293b] flex flex-col h-full items-center justify-center p-6 text-center select-none"
        style={{ width }}
      >
        <div className="p-4 rounded-full bg-slate-800/40 border border-slate-700/30 mb-4 animate-pulse">
          <Settings2 className="w-8 h-8 text-[#475569]" />
        </div>
        <span className="text-xs font-bold text-slate-300 font-sans mb-1 uppercase tracking-wider font-mono">
          No Selection
        </span>
        <span className="text-[11px] text-[#64748b] font-sans max-w-[200px] leading-relaxed">
          Select a component on the canvas or grid to inspect and tune its properties.
        </span>
      </div>
    );
  }

  // Helper: toggle visibility
  const toggleVisibility = (comp: Component) => {
    comp.setVisibility(!comp.visibility);
    onUpdate();
  };

  // 2. Single Component Selection (Exactly 1)
  if (selectedComponents.length === 1) {
    const activeComp = selectedComponents[0];

    // Read or initialize custom parameters
    const metadata = activeComp.metadata || {};
    const properties = activeComp.properties || {};

    const handleXChange = (val: number) => {
      (activeComp.transform as any).position = {
        ...activeComp.transform.position,
        x: val
      };
      onUpdate();
    };

    const handleYChange = (val: number) => {
      (activeComp.transform as any).position = {
        ...activeComp.transform.position,
        y: val
      };
      onUpdate();
    };

    const handleScaleXChange = (val: number) => {
      const scale = activeComp.transform.scale || { x: 1, y: 1 };
      (activeComp.transform as any).scale = {
        ...scale,
        x: val
      };
      onUpdate();
    };

    const handleScaleYChange = (val: number) => {
      const scale = activeComp.transform.scale || { x: 1, y: 1 };
      (activeComp.transform as any).scale = {
        ...scale,
        y: val
      };
      onUpdate();
    };

    const handleRotationChange = (val: number) => {
      (activeComp.transform as any).rotation = val;
      onUpdate();
    };

    const handleNameChange = (val: string) => {
      activeComp.setName(val);
      onUpdate();
    };

    // Update single key in metadata/properties
    const updateComponentKey = (key: string, value: any, isMeta: boolean) => {
      if (isMeta) {
        activeComp.metadata[key] = value;
      } else {
        activeComp.properties[key] = value;
        workspace.emit('DeviceStateChanged', { componentId: activeComp.id, key, value });
      }
      onUpdate();
    };

    // Helper to render property standard options or text field dynamically
    const renderPropertyField = (key: string, isMeta: boolean) => {
      const rawVal = isMeta ? activeComp.metadata[key] : activeComp.properties[key];
      
      let sourceName: string | null = null;
      let currentValue: any = '';
      let isObjectStructure = false;

      if (rawVal && typeof rawVal === 'object' && 'source' in rawVal) {
        sourceName = rawVal.source;
        currentValue = rawVal.value !== undefined ? rawVal.value : '';
        isObjectStructure = true;
      } else {
        const defMeta = activeComp.definition.metadata || {};
        if (defMeta[key] && typeof defMeta[key] === 'object' && 'source' in defMeta[key]) {
          sourceName = defMeta[key].source;
          currentValue = rawVal !== undefined ? rawVal : (defMeta[key].value !== undefined ? defMeta[key].value : '');
        } else if (key === 'resistance') {
          // Fallback to auto-detecting standard series for typical electronics properties
          sourceName = 'E12';
          currentValue = rawVal !== undefined ? rawVal : '10k';
        } else if (key === 'capacitance') {
          sourceName = activeComp.definitionId === 'polarized-capacitor' ? 'electrolytic' : 'ceramic';
          currentValue = rawVal !== undefined ? rawVal : '100n';
        } else if (key === 'inductance') {
          sourceName = 'standardInductors';
          currentValue = rawVal !== undefined ? rawVal : '10u';
        } else if (key === 'color' && activeComp.definitionId === 'led') {
          sourceName = 'ledColors';
          currentValue = rawVal !== undefined ? rawVal : '#ef4444';
        } else if (key === 'frequency' && activeComp.definitionId === 'crystal') {
          sourceName = 'crystalFrequencies';
          currentValue = rawVal !== undefined ? rawVal : '16000000';
        } else if (key === 'voltage' && activeComp.definitionId === 'battery') {
          sourceName = 'batteryVoltages';
          currentValue = rawVal !== undefined ? rawVal : '3.7';
        } else {
          currentValue = rawVal !== undefined ? rawVal : '';
        }
      }

      const handleChange = (val: any) => {
        if (isObjectStructure) {
          const updatedObj = { ...(rawVal as object), value: val };
          updateComponentKey(key, updatedObj, isMeta);
        } else {
          updateComponentKey(key, val, isMeta);
        }
      };

      if (sourceName) {
        const standards = StandardsManager.getInstance();
        const series = standards.getSeries(sourceName);
        if (series) {
          const options = standards.getExpandedDecadicValues(series.id);
          return (
            <div className="relative flex-1 flex items-center">
              <select
                value={currentValue}
                onChange={(e) => handleChange(e.target.value)}
                className="w-full bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded pl-2.5 pr-8 py-1 text-xs outline-none focus:border-cyan-500/50 font-mono cursor-pointer appearance-none"
              >
                {options.map((opt) => (
                  <option key={opt.value} value={opt.value} className="bg-[#0f1319]">
                    {opt.label}
                  </option>
                ))}
              </select>
              <div className="absolute right-2 pointer-events-none flex items-center text-slate-500">
                <ChevronDown className="w-3 h-3" />
              </div>
            </div>
          );
        }
      }

      // Default normal input renderer (fallback if no standard source matches)
      const unit = getUnitForKey(key);
      return (
        <div className="relative flex-1 flex items-center">
          <input
            type="text"
            value={currentValue !== undefined ? currentValue : ''}
            onChange={(e) => handleChange(e.target.value)}
            className={`w-full bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded pl-2.5 ${unit ? 'pr-8' : 'pr-2.5'} py-1 text-xs outline-none focus:border-cyan-500/50 font-mono`}
          />
          {unit && (
            <span className="absolute right-2 text-[10px] font-mono text-slate-500 pointer-events-none font-bold">{unit}</span>
          )}
        </div>
      );
    };

    // Add new dynamic parameter
    const handleAddParam = () => {
      if (!newParamKey.trim()) return;
      activeComp.properties[newParamKey.trim()] = newParamVal;
      setNewParamKey('');
      setNewParamVal('');
      setShowAddParam(false);
      onUpdate();
    };

    // Delete dynamic parameter
    const handleDeleteParam = (key: string, isMeta: boolean) => {
      if (isMeta) {
        delete activeComp.metadata[key];
      } else {
        delete activeComp.properties[key];
      }
      onUpdate();
    };

    // Resolve color
    const activeColor = metadata.defaultColor || properties.color || properties.fill || '#ef4444';
    const activeOpacity = properties.opacity !== undefined ? properties.opacity : (metadata.opacity !== undefined ? metadata.opacity : 1);

    return (
      <div 
        className="bg-[#0f172a] border-l border-[#1e293b] flex flex-col h-full select-none text-xs text-slate-300 overflow-hidden font-sans"
        style={{ width }}
      >
        {/* Sleek Inspector Title Bar */}
        <div className="p-3 border-b border-[#1e293b] flex items-center justify-between shrink-0 bg-[#0b0f19]">
          <div className="flex items-center space-x-2">
            <Settings2 className="w-4 h-4 text-cyan-400" />
            <span className="font-bold text-slate-200 uppercase tracking-wider font-mono text-[11px]">
              Properties Inspector
            </span>
          </div>
          
          <div className="flex items-center space-x-1">
            <button
              onClick={() => toggleVisibility(activeComp)}
              className={`p-1.5 rounded hover:bg-slate-800 transition-colors ${
                activeComp.visibility ? 'text-slate-400 hover:text-slate-200' : 'text-rose-400 hover:text-rose-300'
              }`}
              title={activeComp.visibility ? "Hide Component" : "Show Component"}
            >
              {activeComp.visibility ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            </button>

            <button
              onClick={() => onDeleteComponent(activeComp.id)}
              className="p-1.5 rounded hover:bg-slate-800 text-rose-500 hover:text-rose-400 transition-colors"
              title="Delete Component"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Scrollable Inspector Body */}
        <div className="flex-1 overflow-y-auto p-3 space-y-3.5 scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent">

          {/* 1. GENERAL SECTION */}
          <div className="border border-[#1e293b]/60 rounded-lg overflow-hidden bg-[#0f1319]/40">
            <button
              onClick={() => setIsGeneralOpen(!isGeneralOpen)}
              className="w-full flex items-center justify-between p-2.5 bg-[#0f1319]/80 border-b border-[#1e293b]/60 text-[10px] font-bold text-slate-400 hover:text-slate-200 uppercase tracking-wider font-mono"
            >
              <span className="flex items-center space-x-1.5">
                <Info className="w-3.5 h-3.5 text-cyan-500" />
                <span>General Metadata</span>
              </span>
              {isGeneralOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>

            {isGeneralOpen && (
              <div className="p-3 space-y-3">
                {/* ID field with Copy */}
                <div>
                  <label className="text-[9px] text-slate-500 font-mono block mb-1 uppercase tracking-wider">Component UUID</label>
                  <div className="flex space-x-1">
                    <input
                      type="text"
                      readOnly
                      value={activeComp.id}
                      className="flex-1 bg-slate-900/60 text-slate-400 border border-[#1e293b] rounded px-2 py-1 text-[11px] font-mono outline-none cursor-default select-all"
                    />
                    <button
                      onClick={() => handleCopyId(activeComp.id)}
                      className="p-1 border border-[#1e293b] rounded bg-[#0f1319] hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-all"
                      title="Copy ID to Clipboard"
                    >
                      {copiedId === activeComp.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Display Name Input */}
                <div>
                  <label className="text-[9px] text-slate-500 font-mono block mb-1 uppercase tracking-wider">Display Label</label>
                  <input
                    type="text"
                    value={activeComp.name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    className="w-full bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded px-2.5 py-1 text-xs outline-none focus:border-cyan-500/50 transition-colors"
                  />
                </div>

                {/* Registry Type Info */}
                <div className="grid grid-cols-2 gap-2 text-[10px] font-mono bg-slate-950/30 p-2 rounded border border-[#1e293b]/40">
                  <div>
                    <span className="text-slate-500 block uppercase text-[8px] tracking-wide">Registry Class</span>
                    <span className="text-slate-300 truncate block">{activeComp.definitionId}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block uppercase text-[8px] tracking-wide">Category</span>
                    <span className="text-cyan-500 truncate block">{activeComp.definition.categoryId.toUpperCase()}</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 2. TRANSFORM SECTION */}
          <div className="border border-[#1e293b]/60 rounded-lg overflow-hidden bg-[#0f1319]/40">
            <button
              onClick={() => setIsTransformOpen(!isTransformOpen)}
              className="w-full flex items-center justify-between p-2.5 bg-[#0f1319]/80 border-b border-[#1e293b]/60 text-[10px] font-bold text-slate-400 hover:text-slate-200 uppercase tracking-wider font-mono"
            >
              <span className="flex items-center space-x-1.5">
                <Maximize2 className="w-3.5 h-3.5 text-amber-500" />
                <span>Transforms & Placement</span>
              </span>
              {isTransformOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>

            {isTransformOpen && (
              <div className="p-3 space-y-3">
                {/* Positions Grid */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[9px] text-slate-500 block mb-1 font-mono uppercase tracking-wider">Coord X</label>
                    <div className="relative flex items-center">
                      <input
                        type="number"
                        value={Math.round(activeComp.transform.position.x)}
                        onChange={(e) => handleXChange(Number(e.target.value))}
                        className="w-full bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded pl-2.5 pr-8 py-1 text-xs outline-none focus:border-cyan-500/50 font-mono"
                      />
                      <span className="absolute right-2 text-[10px] font-mono text-slate-500 pointer-events-none font-bold">px</span>
                    </div>
                  </div>
                  <div>
                    <label className="text-[9px] text-slate-500 block mb-1 font-mono uppercase tracking-wider">Coord Y</label>
                    <div className="relative flex items-center">
                      <input
                        type="number"
                        value={Math.round(activeComp.transform.position.y)}
                        onChange={(e) => handleYChange(Number(e.target.value))}
                        className="w-full bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded pl-2.5 pr-8 py-1 text-xs outline-none focus:border-cyan-500/50 font-mono"
                      />
                      <span className="absolute right-2 text-[10px] font-mono text-slate-500 pointer-events-none font-bold">px</span>
                    </div>
                  </div>
                </div>

                {/* Scales Grid */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[9px] text-slate-500 block mb-1 font-mono uppercase tracking-wider">Scale X</label>
                    <div className="relative flex items-center">
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        max="10"
                        value={activeComp.transform.scale?.x !== undefined ? activeComp.transform.scale.x : 1}
                        onChange={(e) => handleScaleXChange(Number(e.target.value))}
                        className="w-full bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded pl-2.5 pr-6 py-1 text-xs outline-none focus:border-cyan-500/50 font-mono"
                      />
                      <span className="absolute right-2 text-[10px] font-mono text-slate-500 pointer-events-none">x</span>
                    </div>
                  </div>
                  <div>
                    <label className="text-[9px] text-slate-500 block mb-1 font-mono uppercase tracking-wider">Scale Y</label>
                    <div className="relative flex items-center">
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        max="10"
                        value={activeComp.transform.scale?.y !== undefined ? activeComp.transform.scale.y : 1}
                        onChange={(e) => handleScaleYChange(Number(e.target.value))}
                        className="w-full bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded pl-2.5 pr-6 py-1 text-xs outline-none focus:border-cyan-500/50 font-mono"
                      />
                      <span className="absolute right-2 text-[10px] font-mono text-slate-500 pointer-events-none">x</span>
                    </div>
                  </div>
                </div>

                {/* Rotation range & snapper */}
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-[9px] text-slate-500 font-mono uppercase tracking-wider">Rotation Angle</label>
                    <span className="text-[10px] font-mono text-cyan-400 bg-cyan-950/40 px-1.5 py-0.5 rounded border border-cyan-500/10">
                      {activeComp.transform.rotation}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="360"
                    step="90"
                    value={activeComp.transform.rotation}
                    onChange={(e) => handleRotationChange(Number(e.target.value))}
                    className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                  />
                  {/* Snaps shortcuts */}
                  <div className="grid grid-cols-4 gap-1 mt-1.5">
                    {[0, 90, 180, 270].map(deg => (
                      <button
                        key={deg}
                        onClick={() => handleRotationChange(deg)}
                        className={`py-0.5 rounded text-[9px] font-mono border transition-all ${
                          activeComp.transform.rotation === deg
                            ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400'
                            : 'bg-slate-900 border-[#1e293b] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {deg}°
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 3. ELECTRICAL SECTION */}
          <div className="border border-[#1e293b]/60 rounded-lg overflow-hidden bg-[#0f1319]/40">
            <button
              onClick={() => setIsElectricalOpen(!isElectricalOpen)}
              className="w-full flex items-center justify-between p-2.5 bg-[#0f1319]/80 border-b border-[#1e293b]/60 text-[10px] font-bold text-slate-400 hover:text-slate-200 uppercase tracking-wider font-mono"
            >
              <span className="flex items-center space-x-1.5">
                <Zap className="w-3.5 h-3.5 text-emerald-500" />
                <span>Electrical Parameters</span>
              </span>
              {isElectricalOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>

            {isElectricalOpen && (
              <div className="p-3 space-y-3.5">
                
                {/* Active operating properties list */}
                <div className="space-y-2">
                  <span className="text-[9px] text-slate-500 uppercase tracking-wider font-mono font-bold block mb-1">Customizable values</span>
                  
                  {/* Resistor resistance */}
                  {metadata.resistance !== undefined && (
                    <div className="grid grid-cols-3 gap-2 items-center">
                      <span className="text-[10px] text-slate-400 font-mono col-span-1">Resistance</span>
                      <div className="col-span-2 flex items-center">
                        {renderPropertyField('resistance', true)}
                      </div>
                    </div>
                  )}

                  {/* Dynamic properties table */}
                  {Object.keys(properties).filter(k => k !== 'color' && k !== 'fill' && k !== 'opacity').map(key => {
                    return (
                      <div key={key} className="grid grid-cols-3 gap-2 items-center">
                        <span className="text-[10px] text-slate-400 font-mono col-span-1 truncate" title={key}>{key}</span>
                        <div className="col-span-2 flex items-center space-x-1">
                          {typeof properties[key] === 'boolean' ? (
                            <input
                              type="checkbox"
                              checked={!!properties[key]}
                              onChange={(e) => updateComponentKey(key, e.target.checked, false)}
                              className="w-3.5 h-3.5 accent-cyan-500 rounded bg-[#0f1319] border-[#1e293b] focus:ring-0 cursor-pointer"
                            />
                          ) : (
                            renderPropertyField(key, false)
                          )}
                          <button
                            onClick={() => handleDeleteParam(key, false)}
                            className="text-rose-500 hover:text-rose-400 px-1 text-[10px] font-bold"
                            title="Delete Property"
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {/* Add parameter trigger form */}
                  {showAddParam ? (
                    <div className="p-2 border border-[#1e293b]/60 rounded space-y-2 bg-slate-950/20 mt-1">
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="text"
                          placeholder="Property name"
                          value={newParamKey}
                          onChange={(e) => setNewParamKey(e.target.value)}
                          className="w-full bg-[#0b0f19] text-slate-200 border border-[#1e293b] rounded px-1.5 py-0.5 text-[10px] outline-none font-mono"
                        />
                        <input
                          type="text"
                          placeholder="Value"
                          value={newParamVal}
                          onChange={(e) => setNewParamVal(e.target.value)}
                          className="w-full bg-[#0b0f19] text-slate-200 border border-[#1e293b] rounded px-1.5 py-0.5 text-[10px] outline-none font-mono"
                        />
                      </div>
                      <div className="flex justify-end space-x-1.5">
                        <button
                          onClick={() => setShowAddParam(false)}
                          className="text-[9px] px-1.5 py-0.5 text-slate-400 hover:text-slate-200"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={handleAddParam}
                          className="text-[9px] px-1.5 py-0.5 bg-cyan-600 hover:bg-cyan-500 text-slate-100 rounded"
                        >
                          Add
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={() => setShowAddParam(true)}
                      className="w-full py-1 border border-dashed border-[#1e293b] hover:border-cyan-500/30 rounded text-[9.5px] font-mono text-slate-500 hover:text-cyan-400 flex items-center justify-center space-x-1.5 transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Custom Parameter</span>
                    </button>
                  )}
                </div>

                {/* Pins sub-list */}
                <div className="space-y-1.5 pt-1">
                  <span className="text-[9px] text-slate-500 uppercase tracking-wider font-mono font-bold block mb-1">Pins Monitor ({activeComp.pins.length})</span>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5 scrollbar-thin scrollbar-thumb-slate-800">
                    {activeComp.pins.map(pin => (
                      <div 
                        key={pin.id}
                        className="p-2 bg-[#0b0f19]/80 border border-[#1e293b]/60 rounded space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <div className="min-w-0">
                            <span className="text-[10px] font-bold text-slate-200 font-mono">{pin.name}</span>
                            <span className="text-[8px] text-slate-500 font-mono ml-1.5">({pin.electricalType} • {pin.direction})</span>
                          </div>
                          <span className={`text-[8px] font-mono px-1 py-0.2 rounded uppercase ${
                            pin.isConnected 
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' 
                              : 'bg-slate-800 text-slate-500'
                          }`}>
                            {pin.isConnected ? 'connected' : 'floating'}
                          </span>
                        </div>

                        {/* Interactive fields for pins */}
                        <div className="grid grid-cols-2 gap-2 text-[9px]">
                          <div>
                            <span className="text-[8px] text-slate-500 block font-mono">Voltage limits</span>
                            <div className="relative flex items-center">
                              <input
                                type="number"
                                step="0.1"
                                value={pin.currentVoltage}
                                onChange={(e) => {
                                  pin.setVoltage(Number(e.target.value));
                                  onUpdate();
                                }}
                                className="w-full bg-[#0f1319] text-slate-200 border border-[#1e293b]/60 rounded pl-1.5 pr-4 py-0.5 text-[9px] font-mono outline-none focus:border-cyan-500/50"
                              />
                              <span className="absolute right-1 text-[8.5px] font-mono text-slate-500 pointer-events-none font-bold">V</span>
                            </div>
                          </div>

                          <div>
                            <span className="text-[8px] text-slate-500 block font-mono">GPIO Mode</span>
                            <select
                              value={(pin as any)._gpioMode || 'digital'}
                              onChange={(e) => {
                                (pin as any)._gpioMode = e.target.value;
                                onUpdate();
                              }}
                              className="w-full bg-[#0f1319] text-slate-200 border border-[#1e293b]/60 rounded px-1 py-0.5 text-[9px] font-mono outline-none focus:border-cyan-500/50 cursor-pointer"
                            >
                              <option value="digital">Digital IO</option>
                              <option value="analog">Analog IN</option>
                              <option value="pwm">PWM Out</option>
                              <option value="i2c">I2C Serial</option>
                              <option value="spi">SPI Bus</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

              </div>
            )}
          </div>

          {/* 4. APPEARANCE SECTION */}
          <div className="border border-[#1e293b]/60 rounded-lg overflow-hidden bg-[#0f1319]/40">
            <button
              onClick={() => setIsAppearanceOpen(!isAppearanceOpen)}
              className="w-full flex items-center justify-between p-2.5 bg-[#0f1319]/80 border-b border-[#1e293b]/60 text-[10px] font-bold text-slate-400 hover:text-slate-200 uppercase tracking-wider font-mono"
            >
              <span className="flex items-center space-x-1.5">
                <Paintbrush className="w-3.5 h-3.5 text-pink-500" />
                <span>Appearance & Style</span>
              </span>
              {isAppearanceOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>

            {isAppearanceOpen && (
              <div className="p-3 space-y-3.5">
                {/* Primary color selection (HEX and Picker) */}
                <div>
                  <label className="text-[9px] text-slate-500 font-mono block mb-1 uppercase tracking-wider">Device Color theme</label>
                  <div className="flex space-x-2">
                    {/* Visual Color Picker block */}
                    <input
                      type="color"
                      value={activeColor}
                      onChange={(e) => {
                        const targetColor = e.target.value;
                        if (metadata.defaultColor !== undefined) {
                          updateComponentKey('defaultColor', targetColor, true);
                        } else {
                          updateComponentKey('color', targetColor, false);
                        }
                      }}
                      className="w-7 h-7 bg-[#0f1319] border border-[#1e293b] rounded cursor-pointer p-0"
                    />
                    {/* Color text field */}
                    <input
                      type="text"
                      value={activeColor}
                      onChange={(e) => {
                        const targetColor = e.target.value;
                        if (metadata.defaultColor !== undefined) {
                          updateComponentKey('defaultColor', targetColor, true);
                        } else {
                          updateComponentKey('color', targetColor, false);
                        }
                      }}
                      className="flex-1 bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded px-2.5 py-1 text-xs outline-none focus:border-cyan-500/50 font-mono"
                    />
                  </div>
                </div>

                {/* Opacity range slider */}
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-[9px] text-slate-500 font-mono uppercase tracking-wider">Component Opacity</label>
                    <span className="text-[10px] font-mono text-slate-400">
                      {Math.round(activeOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={activeOpacity}
                    onChange={(e) => {
                      const op = Number(e.target.value);
                      if (properties.opacity !== undefined) {
                        updateComponentKey('opacity', op, false);
                      } else {
                        updateComponentKey('opacity', op, false);
                      }
                    }}
                    className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                  />
                </div>

                {/* Solid/Outline styling flags */}
                <div className="flex items-center justify-between p-2.5 bg-[#0b0f19] border border-[#1e293b]/60 rounded">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-semibold text-slate-300">Render Outline only</span>
                    <span className="text-[8.5px] text-slate-500">Enable wireframe schematic style</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={!!properties.schematicWireframe}
                    onChange={(e) => updateComponentKey('schematicWireframe', e.target.checked, false)}
                    className="w-4 h-4 text-cyan-500 accent-cyan-500 rounded bg-[#0f1319] border-[#1e293b] focus:ring-0 cursor-pointer"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 5. SIMULATION PLACEHOLDER SECTION */}
          <div className="border border-[#1e293b]/60 rounded-lg overflow-hidden bg-[#0f1319]/40">
            <button
              onClick={() => setIsSimulationOpen(!isSimulationOpen)}
              className="w-full flex items-center justify-between p-2.5 bg-[#0f1319]/80 border-b border-[#1e293b]/60 text-[10px] font-bold text-slate-400 hover:text-slate-200 uppercase tracking-wider font-mono"
            >
              <span className="flex items-center space-x-1.5">
                <Activity className="w-3.5 h-3.5 text-cyan-500" />
                <span>Simulation Parameters</span>
              </span>
              {isSimulationOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>

            {isSimulationOpen && (
              <div className="p-3 space-y-3 font-mono text-[10px]">
                <div>
                  <span className="text-slate-500 block uppercase text-[8px] tracking-wide mb-1">Execution Mode</span>
                  <select
                    className="w-full bg-[#0f1319] text-slate-300 border border-[#1e293b] rounded px-1.5 py-1 outline-none text-[10px]"
                    defaultValue="cycle"
                  >
                    <option value="cycle">Cycle-Accurate Delta</option>
                    <option value="spice">Spice Transient</option>
                    <option value="real">Real-Time Continuous</option>
                  </select>
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-slate-500 uppercase text-[8px] tracking-wide">Signal Frequency</span>
                    <span className="text-cyan-500 text-[9px]">1.2 KHz</span>
                  </div>
                  <input
                    type="range"
                    min="100"
                    max="10000"
                    step="100"
                    className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                    defaultValue="1200"
                  />
                </div>

                <div className="p-2 border border-[#1e293b]/40 rounded bg-slate-950/40 text-[9.5px] leading-relaxed text-slate-400">
                  <span className="text-emerald-500">✓ Diagnostic Ready</span>: Backend simulation class connected to <strong className="text-slate-300">{activeComp.definition.simulationClass.name}</strong>.
                </div>
              </div>
            )}
          </div>

        </div>
      </div>
    );
  }

  // 3. Multi Component Selection (Exactly 2 or more components)
  // Compute Type counts
  const typeCounts = selectedComponents.reduce((acc, comp) => {
    const name = comp.definition.displayName;
    acc[name] = (acc[name] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  // Compute shared positions and rotation
  const firstX = Math.round(selectedComponents[0].transform.position.x);
  const isXShared = selectedComponents.every(c => Math.round(c.transform.position.x) === firstX);

  const firstY = Math.round(selectedComponents[0].transform.position.y);
  const isYShared = selectedComponents.every(c => Math.round(c.transform.position.y) === firstY);

  const firstScaleX = selectedComponents[0].transform.scale?.x !== undefined ? selectedComponents[0].transform.scale.x : 1;
  const isScaleXShared = selectedComponents.every(c => (c.transform.scale?.x !== undefined ? c.transform.scale.x : 1) === firstScaleX);

  const firstScaleY = selectedComponents[0].transform.scale?.y !== undefined ? selectedComponents[0].transform.scale.y : 1;
  const isScaleYShared = selectedComponents.every(c => (c.transform.scale?.y !== undefined ? c.transform.scale.y : 1) === firstScaleY);

  const firstRotation = selectedComponents[0].transform.rotation;
  const isRotationShared = selectedComponents.every(c => c.transform.rotation === firstRotation);

  const firstColor = selectedComponents[0].metadata?.defaultColor || selectedComponents[0].properties?.color || selectedComponents[0].properties?.fill || '#ef4444';
  const isColorShared = selectedComponents.every(c => (c.metadata?.defaultColor || c.properties?.color || c.properties?.fill || '#ef4444') === firstColor);

  const firstOpacity = selectedComponents[0].properties?.opacity !== undefined ? selectedComponents[0].properties.opacity : 1;
  const isOpacityShared = selectedComponents.every(c => (c.properties?.opacity !== undefined ? c.properties.opacity : 1) === firstOpacity);

  // Multi mutators
  const handleMultiXChange = (val: number) => {
    selectedComponents.forEach(c => {
      (c.transform as any).position = {
        ...c.transform.position,
        x: val
      };
    });
    onUpdate();
  };

  const handleMultiYChange = (val: number) => {
    selectedComponents.forEach(c => {
      (c.transform as any).position = {
        ...c.transform.position,
        y: val
      };
    });
    onUpdate();
  };

  const handleMultiScaleXChange = (val: number) => {
    selectedComponents.forEach(c => {
      const scale = c.transform.scale || { x: 1, y: 1 };
      (c.transform as any).scale = {
        ...scale,
        x: val
      };
    });
    onUpdate();
  };

  const handleMultiScaleYChange = (val: number) => {
    selectedComponents.forEach(c => {
      const scale = c.transform.scale || { x: 1, y: 1 };
      (c.transform as any).scale = {
        ...scale,
        y: val
      };
    });
    onUpdate();
  };

  const handleMultiRotationChange = (val: number) => {
    selectedComponents.forEach(c => {
      (c.transform as any).rotation = val;
    });
    onUpdate();
  };

  const handleMultiColorChange = (color: string) => {
    selectedComponents.forEach(c => {
      if (c.metadata?.defaultColor !== undefined) {
        c.metadata.defaultColor = color;
      } else {
        c.properties.color = color;
      }
    });
    onUpdate();
  };

  const handleMultiOpacityChange = (val: number) => {
    selectedComponents.forEach(c => {
      c.properties.opacity = val;
    });
    onUpdate();
  };

  const handleMultiVisibilityToggle = (isVisible: boolean) => {
    selectedComponents.forEach(c => {
      c.setVisibility(isVisible);
    });
    onUpdate();
  };

  return (
    <div 
      className="bg-[#0f172a] border-l border-[#1e293b] flex flex-col h-full select-none text-xs text-slate-300 overflow-hidden font-sans"
      style={{ width }}
    >
      {/* Title Header with multi count */}
      <div className="p-3 border-b border-[#1e293b] flex items-center justify-between shrink-0 bg-[#0b0f19]">
        <div className="flex items-center space-x-2">
          <Settings2 className="w-4 h-4 text-emerald-400" />
          <div>
            <span className="font-bold text-slate-200 uppercase tracking-wider font-mono text-[11px] block">
              Multi-Selection
            </span>
            <span className="text-[9px] text-emerald-400 font-mono block mt-0.5 uppercase tracking-tight">
              {selectedComponents.length} components selected
            </span>
          </div>
        </div>
        
        <div className="flex items-center space-x-1.5">
          <button
            onClick={() => handleMultiVisibilityToggle(true)}
            className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200"
            title="Show All Selected"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => handleMultiVisibilityToggle(false)}
            className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200"
            title="Hide All Selected"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => onDeleteComponent(selectedComponents[0].id)}
            className="p-1.5 rounded bg-rose-950/20 hover:bg-rose-900/40 border border-rose-500/20 hover:border-rose-500/40 text-rose-400 transition-colors"
            title="Delete Selected Components"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Alignment Actions Bar (Figma / Altium style) */}
      <div className="px-3 py-2 bg-[#0f1319]/50 border-b border-[#1e293b] flex flex-col gap-1.5 shrink-0">
        <span className="text-[8.5px] font-bold text-slate-500 uppercase tracking-widest font-mono">CAD Quick Alignment</span>
        
        {/* Alignment controls */}
        <div className="grid grid-cols-6 gap-1">
          <button
            onClick={() => workspace.selection.alignSelected('left')}
            className="flex items-center justify-center p-1 bg-slate-900 hover:bg-slate-800 border border-[#1e293b]/80 rounded text-slate-400 hover:text-slate-200"
            title="Align Left"
          >
            <AlignLeft className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => workspace.selection.alignSelected('center-h')}
            className="flex items-center justify-center p-1 bg-slate-900 hover:bg-slate-800 border border-[#1e293b]/80 rounded text-slate-400 hover:text-slate-200"
            title="Align Center Horizontally"
          >
            <AlignCenter className="w-3.5 h-3.5 rotate-90" />
          </button>
          <button
            onClick={() => workspace.selection.alignSelected('right')}
            className="flex items-center justify-center p-1 bg-slate-900 hover:bg-slate-800 border border-[#1e293b]/80 rounded text-slate-400 hover:text-slate-200"
            title="Align Right"
          >
            <AlignRight className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => workspace.selection.alignSelected('top')}
            className="flex items-center justify-center p-1 bg-slate-900 hover:bg-slate-800 border border-[#1e293b]/80 rounded text-slate-400 hover:text-slate-200"
            title="Align Top"
          >
            <AlignLeft className="w-3.5 h-3.5 rotate-90" />
          </button>
          <button
            onClick={() => workspace.selection.alignSelected('center-v')}
            className="flex items-center justify-center p-1 bg-slate-900 hover:bg-slate-800 border border-[#1e293b]/80 rounded text-slate-400 hover:text-slate-200"
            title="Align Center Vertically"
          >
            <AlignCenter className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => workspace.selection.alignSelected('bottom')}
            className="flex items-center justify-center p-1 bg-slate-900 hover:bg-slate-800 border border-[#1e293b]/80 rounded text-slate-400 hover:text-slate-200"
            title="Align Bottom"
          >
            <AlignRight className="w-3.5 h-3.5 rotate-90" />
          </button>
        </div>

        {/* Distribution, Grouping and Locking */}
        <div className="grid grid-cols-3 gap-1.5 text-[8px] font-mono mt-1">
          <button
            onClick={() => workspace.selection.distributeSelected('horizontal')}
            className="flex items-center justify-center space-x-1 py-1 bg-[#1e293b]/30 hover:bg-slate-800 border border-[#1e293b]/80 text-slate-400 hover:text-slate-200 rounded"
          >
            <AlignHorizontalSpaceAround className="w-3 h-3 text-cyan-400" />
            <span>Distribute H</span>
          </button>

          <button
            onClick={() => workspace.selection.distributeSelected('vertical')}
            className="flex items-center justify-center space-x-1 py-1 bg-[#1e293b]/30 hover:bg-slate-800 border border-[#1e293b]/80 text-slate-400 hover:text-slate-200 rounded"
          >
            <AlignVerticalSpaceAround className="w-3 h-3 text-cyan-400" />
            <span>Distribute V</span>
          </button>

          <button
            onClick={() => workspace.selection.groupSelected()}
            className="flex items-center justify-center space-x-1 py-1 bg-[#1e293b]/30 hover:bg-slate-800 border border-[#1e293b]/80 text-slate-400 hover:text-slate-200 rounded"
          >
            <FolderPlus className="w-3 h-3 text-amber-500" />
            <span>Group</span>
          </button>
        </div>
      </div>

      {/* Scrollable multi selection inspector */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3.5 scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent">
        
        {/* 1. SELECTION SUMMARY CARD */}
        <div className="border border-[#1e293b]/60 rounded-lg overflow-hidden bg-[#0f1319]/40">
          <button
            onClick={() => setIsMultiGeneralOpen(!isMultiGeneralOpen)}
            className="w-full flex items-center justify-between p-2.5 bg-[#0f1319]/80 border-b border-[#1e293b]/60 text-[10px] font-bold text-slate-400 hover:text-slate-200 uppercase tracking-wider font-mono"
          >
            <span className="flex items-center space-x-1.5">
              <Info className="w-3.5 h-3.5 text-emerald-400" />
              <span>Selection Details</span>
            </span>
            {isMultiGeneralOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>

          {isMultiGeneralOpen && (
            <div className="p-3 space-y-2">
              <span className="text-[9px] text-slate-500 uppercase tracking-wider font-mono font-bold block">Selected types breakdown</span>
              <div className="flex flex-wrap gap-1">
                {Object.entries(typeCounts).map(([name, count]) => (
                  <span 
                    key={name}
                    className="bg-[#1e293b]/40 border border-[#1e293b]/80 text-slate-300 font-mono text-[9px] px-2 py-0.5 rounded flex items-center gap-1.5 shadow-sm"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-400"></span>
                    <span>{name}</span>
                    <strong className="text-slate-100 font-bold">({count})</strong>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 2. SHARED TRANSFORMS */}
        <div className="border border-[#1e293b]/60 rounded-lg overflow-hidden bg-[#0f1319]/40">
          <button
            onClick={() => setIsMultiTransformOpen(!isMultiTransformOpen)}
            className="w-full flex items-center justify-between p-2.5 bg-[#0f1319]/80 border-b border-[#1e293b]/60 text-[10px] font-bold text-slate-400 hover:text-slate-200 uppercase tracking-wider font-mono"
          >
            <span className="flex items-center space-x-1.5">
              <Maximize2 className="w-3.5 h-3.5 text-amber-500" />
              <span>Shared Transforms</span>
            </span>
            {isMultiTransformOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>

          {isMultiTransformOpen && (
            <div className="p-3 space-y-3">
              {/* Pos X and Y with Mixed Value placeholders */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[9px] text-slate-500 block mb-1 font-mono uppercase tracking-wider">Position X</label>
                  <input
                    type="text"
                    value={isXShared ? firstX : ''}
                    placeholder={isXShared ? '' : 'Mixed Values'}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!isNaN(val) && e.target.value.trim() !== '') {
                        handleMultiXChange(val);
                      }
                    }}
                    className="w-full bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded px-2.5 py-1 text-xs outline-none focus:border-cyan-500/50 font-mono placeholder:text-slate-500"
                  />
                </div>
                <div>
                  <label className="text-[9px] text-slate-500 block mb-1 font-mono uppercase tracking-wider">Position Y</label>
                  <input
                    type="text"
                    value={isYShared ? firstY : ''}
                    placeholder={isYShared ? '' : 'Mixed Values'}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!isNaN(val) && e.target.value.trim() !== '') {
                        handleMultiYChange(val);
                      }
                    }}
                    className="w-full bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded px-2.5 py-1 text-xs outline-none focus:border-cyan-500/50 font-mono placeholder:text-slate-500"
                  />
                </div>
              </div>

              {/* Scale X and Y */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[9px] text-slate-500 block mb-1 font-mono uppercase tracking-wider">Scale X</label>
                  <input
                    type="text"
                    value={isScaleXShared ? firstScaleX : ''}
                    placeholder={isScaleXShared ? '' : 'Mixed Values'}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!isNaN(val) && e.target.value.trim() !== '') {
                        handleMultiScaleXChange(val);
                      }
                    }}
                    className="w-full bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded px-2.5 py-1 text-xs outline-none focus:border-cyan-500/50 font-mono placeholder:text-slate-500"
                  />
                </div>
                <div>
                  <label className="text-[9px] text-slate-500 block mb-1 font-mono uppercase tracking-wider">Scale Y</label>
                  <input
                    type="text"
                    value={isScaleYShared ? firstScaleY : ''}
                    placeholder={isScaleYShared ? '' : 'Mixed Values'}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!isNaN(val) && e.target.value.trim() !== '') {
                        handleMultiScaleYChange(val);
                      }
                    }}
                    className="w-full bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded px-2.5 py-1 text-xs outline-none focus:border-cyan-500/50 font-mono placeholder:text-slate-500"
                  />
                </div>
              </div>

              {/* Rotation Angle range */}
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-[9px] text-slate-500 font-mono uppercase tracking-wider">Shared Rotation</label>
                  <span className="text-[10px] font-mono text-cyan-400 bg-cyan-950/40 px-1.5 py-0.5 rounded border border-cyan-500/10">
                    {isRotationShared ? `${firstRotation}°` : 'Mixed'}
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="360"
                  step="90"
                  value={isRotationShared ? firstRotation : 0}
                  onChange={(e) => handleMultiRotationChange(Number(e.target.value))}
                  className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                />
              </div>
            </div>
          )}
        </div>

        {/* 3. SHARED APPEARANCE */}
        <div className="border border-[#1e293b]/60 rounded-lg overflow-hidden bg-[#0f1319]/40">
          <button
            onClick={() => setIsMultiAppearanceOpen(!isMultiAppearanceOpen)}
            className="w-full flex items-center justify-between p-2.5 bg-[#0f1319]/80 border-b border-[#1e293b]/60 text-[10px] font-bold text-slate-400 hover:text-slate-200 uppercase tracking-wider font-mono"
          >
            <span className="flex items-center space-x-1.5">
              <Paintbrush className="w-3.5 h-3.5 text-pink-500" />
              <span>Shared Styling</span>
            </span>
            {isMultiAppearanceOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>

          {isMultiAppearanceOpen && (
            <div className="p-3 space-y-3">
              {/* Shared hex color picker */}
              <div>
                <label className="text-[9px] text-slate-500 font-mono block mb-1 uppercase tracking-wider">Multi Color theme</label>
                <div className="flex space-x-2">
                  <input
                    type="color"
                    value={isColorShared ? firstColor : '#000000'}
                    onChange={(e) => handleMultiColorChange(e.target.value)}
                    className="w-7 h-7 bg-[#0f1319] border border-[#1e293b] rounded cursor-pointer p-0"
                  />
                  <input
                    type="text"
                    value={isColorShared ? firstColor : ''}
                    placeholder={isColorShared ? '' : 'Mixed Colors'}
                    onChange={(e) => handleMultiColorChange(e.target.value)}
                    className="flex-1 bg-[#0f1319] text-slate-200 border border-[#1e293b] rounded px-2.5 py-1 text-xs outline-none focus:border-cyan-500/50 font-mono placeholder:text-slate-500"
                  />
                </div>
              </div>

              {/* Shared Opacity */}
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-[9px] text-slate-500 font-mono uppercase tracking-wider">Shared Opacity</label>
                  <span className="text-[10px] font-mono text-slate-400">
                    {isOpacityShared ? `${Math.round(firstOpacity * 100)}%` : 'Mixed'}
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={isOpacityShared ? firstOpacity : 1}
                  onChange={(e) => handleMultiOpacityChange(Number(e.target.value))}
                  className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                />
              </div>
            </div>
          )}
        </div>

        {/* 4. FUTURE ARCHITECTURE LOGS */}
        <div className="p-3 bg-[#0f1319]/20 border border-[#1e293b]/60 rounded-lg font-mono text-[9px] text-slate-500 space-y-1.5">
          <div className="flex justify-between">
            <span>Lock All selection:</span>
            <button
              onClick={() => {
                workspace.selection.lockSelected();
                onUpdate();
              }}
              className="text-amber-500 hover:text-amber-400"
            >
              🔒 Lock All
            </button>
          </div>
          <div className="flex justify-between">
            <span>Unlock All selection:</span>
            <button
              onClick={() => {
                workspace.selection.unlockComponents(workspace.selection.selectedComponentIds);
                onUpdate();
              }}
              className="text-cyan-500 hover:text-cyan-400"
            >
              🔓 Unlock All
            </button>
          </div>
          <div className="border-t border-[#1e293b]/30 pt-1.5 mt-1.5 flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
            <span>Ready for future grouping/locking models</span>
          </div>
        </div>

      </div>
    </div>
  );
};

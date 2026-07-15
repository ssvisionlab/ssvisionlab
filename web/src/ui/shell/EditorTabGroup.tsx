import React from 'react';
import { EditorGroup, useEditorStore } from '../../core/state/useEditorStore';
import { X } from 'lucide-react';

export const EditorTabGroup: React.FC<{ group: EditorGroup }> = ({ group }) => {
  const setActiveTab = useEditorStore(state => state.setActiveTab);
  const closeTab = useEditorStore(state => state.closeTab);

  // If there are no tabs in this group, show a welcome screen
  if (!group || group.tabs.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-[#010409]">
        <div className="w-24 h-24 rounded-full overflow-hidden flex items-center justify-center shrink-0 bg-transparent opacity-25 mb-6">
          <img src="/logos/logo.png" alt="SSVisionLab" className="w-full h-full object-contain rounded-full" />
        </div>
        <h2 className="text-xl font-bold text-slate-500 font-sans tracking-wide">SSVisionLab <span className="text-cyan-600">IDE</span></h2>
        <div className="mt-6 flex flex-col space-y-2 text-xs font-mono text-slate-600">
          <p>Press <span className="bg-[#161b22] px-2 py-0.5 rounded border border-[#30363d]">Ctrl+Shift+P</span> to open command palette</p>
          <p>Press <span className="bg-[#161b22] px-2 py-0.5 rounded border border-[#30363d]">Ctrl+O</span> to open a project</p>
        </div>
      </div>
    );
  }

  const activeTab = group.tabs.find(t => t.id === group.activeTabId);

  const renderActiveEditor = () => {
    if (!activeTab) return null;

    // We render the old workspaces here, but now they are just "tabs" rather than full page layouts
    switch (activeTab.type) {
      case 'schematic':
        return <div className="p-4 text-white font-sans text-xs">Schematic view of {activeTab.title}</div>;
      case 'logic_simulation':
        return <div className="p-4 text-white font-sans text-xs">Logic Simulation waveforms for {activeTab.title}</div>;
      case 'fpga':
        return <div className="p-4 text-white font-sans text-xs">FPGA constraints configuration for {activeTab.title}</div>;
      default:
        return <div className="flex-1 flex items-center justify-center text-slate-500 font-mono text-xs">Unsupported editor type</div>;
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-[#010409]">
      {/* Tabs Header */}
      <div className="flex items-center h-[35px] bg-[#0d1117] border-b border-[#30363d] overflow-x-auto shrink-0 scrollbar-hide">
        {group.tabs.map(tab => (
          <div
            key={tab.id}
            onClick={() => setActiveTab(tab.id, group.id)}
            className={`flex items-center h-full px-3 border-r border-[#30363d] min-w-[120px] max-w-[200px] cursor-pointer group transition-colors ${
              group.activeTabId === tab.id 
                ? 'bg-[#010409] text-cyan-400 border-t-2 border-t-cyan-500 border-b border-b-transparent' 
                : 'bg-[#161b22] text-slate-500 border-t-2 border-t-transparent border-b border-b-[#30363d] hover:bg-[#1f242d]'
            }`}
          >
            <div className="flex-1 truncate text-[11px] font-sans mr-2">
              {tab.title}
              {tab.isDirty && <span className="ml-1.5 w-2 h-2 inline-block rounded-full bg-white opacity-80" />}
            </div>
            
            <button
              onClick={(e) => {
                e.stopPropagation();
                closeTab(tab.id, group.id);
              }}
              className={`p-0.5 rounded border-none bg-transparent cursor-pointer transition-colors ${
                group.activeTabId === tab.id 
                  ? 'opacity-100 hover:bg-[#30363d] text-slate-300' 
                  : 'opacity-0 group-hover:opacity-100 hover:bg-[#30363d] text-slate-500'
              }`}
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>

      {/* Editor Content Area */}
      <div className="flex-1 overflow-hidden relative">
        {renderActiveEditor()}
      </div>
    </div>
  );
};

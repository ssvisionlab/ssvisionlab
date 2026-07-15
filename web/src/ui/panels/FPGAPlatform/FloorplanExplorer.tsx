import React, { useState, useMemo } from 'react';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { ResourceTreeNode } from '../../../core/tal/resourceParser';
import { 
  Search, 
  Download, 
  Folder, 
  ChevronRight, 
  ChevronDown 
} from 'lucide-react';

export const FloorplanExplorer: React.FC = () => {
  const { project, resources, selectedModule, setSelectedModule, setSelectedSignal } = useFPGAContext();
  
  const [activeTab, setActiveTab] = useState<'hierarchy' | 'instances'>('hierarchy');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<'name' | 'luts' | 'ffs' | 'percentArea'>('percentArea');
  const [sortAsc, setSortAsc] = useState(false);
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set(['top']));

  // Flattened explorer module list
  const flatInstanceList = useMemo(() => {
    const list: Array<{ name: string; path: string; luts: number; ffs: number; dsps: number; brams: number; percentArea: number }> = [];
    
    if (!resources?.tree) return list;

    const recurse = (node: ResourceTreeNode) => {
      list.push({
        name: node.name,
        path: node.fullName,
        luts: node.luts,
        ffs: node.ffs,
        dsps: node.dsps,
        brams: node.brams,
        percentArea: node.percentArea
      });
      node.subNodes.forEach(recurse);
    };

    recurse(resources.tree);
    return list;
  }, [resources]);

  // Filter and sort explorer table
  const sortedInstances = useMemo(() => {
    let list = flatInstanceList;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(item => item.path.toLowerCase().includes(q));
    }

    list.sort((a, b) => {
      const valA = a[sortField];
      const valB = b[sortField];

      if (typeof valA === 'string') {
        return sortAsc 
          ? (valA as string).localeCompare(valB as string) 
          : (valB as string).localeCompare(valA as string);
      } else {
        return sortAsc
          ? (valA as number) - (valB as number)
          : (valB as number) - (valA as number);
      }
    });

    return list;
  }, [flatInstanceList, searchQuery, sortField, sortAsc]);

  // Recursively render Hierarchical module tree sidebar
  const renderResourceTree = (node: ResourceTreeNode, depth = 0) => {
    const isExpanded = expandedNodes.has(node.fullName);
    const hasChildren = node.subNodes.length > 0;
    const isSelected = selectedModule === node.fullName;

    return (
      <div key={node.fullName} className="select-none">
        <div 
          onClick={() => {
            setSelectedModule(node.fullName);
            setSelectedSignal(node.fullName);
          }}
          className={`flex items-center gap-1.5 py-1.5 px-2 rounded cursor-pointer text-[10px] font-mono hover:bg-[#1f242c] transition-colors ${isSelected ? 'bg-sky-500/10 text-sky-400 font-bold border-l-2 border-sky-500' : 'text-slate-300 border-l-2 border-transparent'}`}
          style={{ paddingLeft: `${depth * 10 + 8}px` }}
        >
          {hasChildren ? (
            <button 
              onClick={(e) => {
                e.stopPropagation();
                setExpandedNodes(prev => {
                  const next = new Set(prev);
                  if (next.has(node.fullName)) next.delete(node.fullName);
                  else next.add(node.fullName);
                  return next;
                });
              }}
              className="p-0 bg-transparent border-none text-slate-500 hover:text-white cursor-pointer"
            >
              {isExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
            </button>
          ) : (
            <span className="w-3" />
          )}

          <Folder size={11} className="text-amber-500/70 shrink-0" />
          <span className="truncate flex-1">{node.name}</span>
          <span className="text-[9px] text-slate-500 font-bold font-mono">{node.percentArea}%</span>
        </div>

        {hasChildren && isExpanded && (
          <div>
            {node.subNodes.map(sub => renderResourceTree(sub, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  // Export utilization summary to CSV
  const exportToCSV = () => {
    let csv = 'Instance Path,LUTs,FFs,DSPs,BRAMs,Contribution\n';
    flatInstanceList.forEach(item => {
      csv += `"${item.path}",${item.luts},${item.ffs},${item.dsps},${item.brams},${item.percentArea}%\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `resource_utilization_${project?.name || 'project'}.csv`;
    link.click();
  };

  return (
    <div className="flex flex-col h-full overflow-hidden select-none bg-[#161B22]">
      {/* Header Tabs */}
      <div className="flex border-b border-[#30363D] bg-[#111622]/40 shrink-0 h-11">
        <button 
          onClick={() => setActiveTab('hierarchy')}
          className={`flex-1 text-[9px] font-black uppercase tracking-wider border-none cursor-pointer text-center transition-all outline-none ${
            activeTab === 'hierarchy' 
              ? 'text-sky-400 border-b-2 border-b-sky-500 bg-[#1f242c]/20 font-black' 
              : 'text-slate-500 hover:text-slate-350 bg-transparent'
          }`}
        >
          Netlist Tree
        </button>
        <button 
          onClick={() => setActiveTab('instances')}
          className={`flex-1 text-[9px] font-black uppercase tracking-wider border-none cursor-pointer text-center transition-all outline-none ${
            activeTab === 'instances' 
              ? 'text-sky-400 border-b-2 border-b-sky-500 bg-[#1f242c]/20 font-black' 
              : 'text-slate-500 hover:text-slate-350 bg-transparent'
          }`}
        >
          Flat Table
        </button>
      </div>

      {/* Search Input */}
      <div className="p-3 border-b border-[#30363D] bg-[#111622]/10 flex items-center shrink-0">
        <div className="flex items-center bg-[#0d1117] border border-[#30363D] rounded px-2.5 py-1.5 w-full">
          <Search size={11} className="text-slate-500 mr-2 shrink-0" />
          <input 
            type="text"
            placeholder={activeTab === 'hierarchy' ? "Search Hierarchy..." : "Search Instances..."}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="bg-transparent border-none outline-none text-[10px] text-slate-300 w-full font-sans"
          />
        </div>
      </div>

      {/* Scrollable Explorer Panel */}
      <div className="flex-1 overflow-y-auto p-3.5 scrollbar-thin">
        {activeTab === 'hierarchy' ? (
          <div className="space-y-2">
            <div className="text-[8.5px] font-extrabold text-slate-500 uppercase tracking-widest px-2 mb-1.5">Netlist Contribution</div>
            <div className="space-y-0.5">
              {resources?.tree ? renderResourceTree(resources.tree) : (
                <div className="text-[9px] text-slate-500 italic px-2">No resource data parsed.</div>
              )}
            </div>
            
            <div className="pt-4 px-1">
              <button 
                onClick={exportToCSV}
                className="w-full flex items-center justify-center gap-1.5 bg-[#0d1117] border border-[#30363D] hover:bg-[#1f242c] text-[10px] font-bold py-2 rounded text-slate-300 cursor-pointer transition-colors"
              >
                <Download size={11} className="text-sky-400" />
                <span>Export CSV Report</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-1">
            <table className="w-full border-collapse text-left font-mono text-[9px]">
              <thead>
                <tr className="border-b border-[#30363D] text-slate-500 uppercase">
                  <th 
                    className="pb-1 cursor-pointer hover:text-white"
                    onClick={() => { setSortField('name'); setSortAsc(!sortAsc); }}
                  >
                    Module
                  </th>
                  <th 
                    className="pb-1 cursor-pointer hover:text-white text-right"
                    onClick={() => { setSortField('luts'); setSortAsc(!sortAsc); }}
                  >
                    LUT
                  </th>
                  <th 
                    className="pb-1 cursor-pointer hover:text-white text-right"
                    onClick={() => { setSortField('ffs'); setSortAsc(!sortAsc); }}
                  >
                    FF
                  </th>
                  <th 
                    className="pb-1 cursor-pointer hover:text-white text-right"
                    onClick={() => { setSortField('percentArea'); setSortAsc(!sortAsc); }}
                  >
                    Area
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#30363D]/40 text-slate-350">
                {sortedInstances.map(item => (
                  <tr 
                    key={item.path} 
                    onClick={() => {
                      setSelectedModule(item.path);
                      setSelectedSignal(item.path);
                    }}
                    className={`hover:bg-[#1f242c]/50 cursor-pointer ${selectedModule === item.path ? 'bg-sky-500/10 text-sky-400 font-bold' : ''}`}
                  >
                    <td className="py-2 truncate max-w-[120px]" title={item.path}>{item.name}</td>
                    <td className="py-2 text-right">{item.luts}</td>
                    <td className="py-2 text-right">{item.ffs}</td>
                    <td className="py-2 text-right text-sky-400 font-semibold">{item.percentArea}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

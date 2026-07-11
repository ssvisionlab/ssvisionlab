import React, { useState, useMemo } from 'react';
import { 
  Folder, 
  FolderOpen, 
  FileCode, 
  File, 
  Plus, 
  Trash2, 
  ChevronDown, 
  ChevronRight,
  Sparkles,
  Copy,
  Edit,
  FolderPlus,
  CheckCircle,
  XCircle
} from 'lucide-react';
import { FPGAProject, HDLFile } from './types';

interface ProjectTreeProps {
  project: FPGAProject;
  onSelectFile: (path: string) => void;
  onCreateFile: (path: string, content: string, isTestbench?: boolean) => void;
  onDeleteFile: (path: string) => void;
}

const DEFAULT_FOLDERS = [
  'hdl',
  'testbench',
  'constraints',
  'simulation',
  'waveforms',
  'generated',
  'bitstream',
  'boards',
  'logs',
  'settings'
];

export const ProjectTree: React.FC<ProjectTreeProps> = ({
  project,
  onSelectFile,
  onCreateFile,
  onDeleteFile
}) => {
  const [folders, setFolders] = useState<string[]>(DEFAULT_FOLDERS);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({
    'hdl': true,
    'testbench': true,
    'constraints': true,
    'waveforms': true,
    'logs': true
  });
  
  const [showAddModal, setShowAddModal] = useState<string | null>(null); // folder name
  const [showFolderModal, setShowFolderModal] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState('blank');
  
  const [renameFilePath, setRenameFilePath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const toggleFolder = (folder: string) => {
    setExpandedFolders(prev => ({ ...prev, [folder]: !prev[folder] }));
  };

  // Compile status evaluation from logs
  const compileStatus = useMemo(() => {
    const logFile = project.files['logs/compile.log'];
    if (!logFile || !logFile.content.trim()) return 'idle';
    return logFile.content.toLowerCase().includes('error') ? 'failed' : 'success';
  }, [project.files]);

  // Group files into folders
  const filesByFolder = useMemo(() => {
    const groups: Record<string, HDLFile[]> = {};
    folders.forEach(f => { groups[f] = []; });

    Object.entries(project.files).forEach(([path, file]) => {
      const parts = path.split('/');
      const folder = parts[0];
      if (groups[folder]) {
        groups[folder].push(file);
      } else {
        // Fallback for root files or custom folders
        if (!groups['hdl']) groups['hdl'] = [];
        groups['hdl'].push(file);
      }
    });

    return groups;
  }, [project.files, folders]);

  const handleCreateFile = (folder: string) => {
    if (!newFileName.trim()) return;
    
    let extension = '.v';
    let isTb = false;
    
    if (folder === 'testbench') {
      extension = '.tb.v';
      isTb = true;
    } else if (folder === 'constraints') {
      extension = '.xdc';
    } else if (folder === 'simulation' || folder === 'settings' || folder === 'boards') {
      extension = '.json';
    } else if (folder === 'waveforms') {
      extension = '.vcd';
    } else if (folder === 'logs') {
      extension = '.log';
    }

    const cleanName = newFileName.trim().endsWith(extension) 
      ? newFileName.trim() 
      : `${newFileName.trim()}${extension}`;

    const path = `${folder}/${cleanName}`;
    
    let defaultContent = '';
    if (folder === 'hdl') {
      const moduleName = cleanName.replace('.v', '');
      if (selectedTemplate === 'and_gate') {
        defaultContent = `// FPGA Design Module: AND Gate\nmodule ${moduleName} (\n    input wire a,\n    input wire b,\n    output wire y\n);\n\n    assign y = a & b;\n\nendmodule\n`;
      } else if (selectedTemplate === 'counter') {
        defaultContent = `// FPGA Design Module: 4-Bit Counter\nmodule ${moduleName} (\n    input wire clk,\n    input wire rst,\n    output reg [3:0] count\n);\n\n    always @(posedge clk or posedge rst) begin\n        if (rst) begin\n            count <= 4'b0000;\n        end else begin\n            count <= count + 1'b1;\n        end\n    end\n\nendmodule\n`;
      } else if (selectedTemplate === 'dff') {
        defaultContent = `// FPGA Design Module: D Flip-Flop\nmodule ${moduleName} (\n    input wire clk,\n    input wire rst,\n    input wire d,\n    output reg q\n);\n\n    always @(posedge clk or posedge rst) begin\n        if (rst) begin\n            q <= 1'b0;\n        end else begin\n            q <= d;\n        end\n    end\n\nendmodule\n`;
      } else {
        defaultContent = `// FPGA Design Module: ${moduleName}\nmodule ${moduleName} (\n    input wire clk,\n    input wire rst,\n    input wire [1:0] sw,\n    output reg [1:0] led\n);\n\n// Add design RTL logic here\n\nendmodule\n`;
      }
    } else if (folder === 'testbench') {
      const tbName = cleanName.replace('.tb.v', '');
      defaultContent = `// Simulation Testbench: ${tbName}\n\`timescale 1ns / 1ps\n\nmodule ${tbName}_tb;\n\n    reg clk;\n    reg rst;\n    reg [1:0] sw;\n    wire [1:0] led;\n\n    // Instantiate Unit Under Test (UUT)\n    // uut_module uut (.clk(clk), .rst(rst), .sw(sw), .led(led));\n\n    // Clock generator\n    always #5 clk = ~clk;\n\n    initial begin\n        clk = 0;\n        rst = 1;\n        sw = 0;\n        #20;\n        rst = 0;\n        #100;\n        $finish;\n    end\n\nendmodule\n`;
    } else if (folder === 'constraints') {
      defaultContent = `# Physical Constraints Format (.xdc)\n# System Clock\nset_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]\ncreate_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]\n\n# User Switches\nset_property -dict { PACKAGE_PIN V17  IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]\nset_property -dict { PACKAGE_PIN V16  IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]\n\n# User LEDs\nset_property -dict { PACKAGE_PIN U16  IOSTANDARD LVCMOS33 } [get_ports {led[0]}]\nset_property -dict { PACKAGE_PIN E19  IOSTANDARD LVCMOS33 } [get_ports {led[1]}]\n`;
    }

    onCreateFile(path, defaultContent, isTb);
    setNewFileName('');
    setShowAddModal(null);
  };

  const handleCreateFolder = () => {
    if (!newFolderName.trim()) return;
    const cleanFolder = newFolderName.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (cleanFolder && !folders.includes(cleanFolder)) {
      setFolders(prev => [...prev, cleanFolder]);
      setExpandedFolders(prev => ({ ...prev, [cleanFolder]: true }));
    }
    setNewFolderName('');
    setShowFolderModal(false);
  };

  const handleDuplicate = (file: HDLFile) => {
    const extIdx = file.path.lastIndexOf('.');
    const pathNoExt = extIdx !== -1 ? file.path.substring(0, extIdx) : file.path;
    const ext = extIdx !== -1 ? file.path.substring(extIdx) : '';
    const newPath = `${pathNoExt}_copy${ext}`;
    onCreateFile(newPath, file.content, file.isTestbench);
  };

  const handleRenameSubmit = (file: HDLFile) => {
    if (!renameValue.trim()) return;
    const parts = file.path.split('/');
    parts[parts.length - 1] = renameValue.trim();
    const newPath = parts.join('/');
    if (newPath !== file.path) {
      onCreateFile(newPath, file.content, file.isTestbench);
      onDeleteFile(file.path);
    }
    setRenameFilePath(null);
    setRenameValue('');
  };

  return (
    <div className="flex flex-col h-full bg-[#0b0f19] border-r border-slate-800 text-slate-300 w-60 select-none">
      
      {/* Explorer Header */}
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-800 bg-[#070b13] shrink-0">
        <div className="flex items-center gap-1.5">
          <Sparkles size={14} className="text-sky-400" />
          <span className="font-extrabold text-[10px] uppercase tracking-wider text-slate-200">FPGA Explorer</span>
        </div>
        
        {/* Header Controls (F11) */}
        <div className="flex items-center gap-1">
          <button 
            onClick={() => setShowFolderModal(true)} 
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white border-none bg-transparent cursor-pointer"
            title="Create Custom Folder"
          >
            <FolderPlus size={12} />
          </button>
          <span className="text-[9px] px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-400 font-bold border border-sky-400/20">{project.boardId.toUpperCase()}</span>
        </div>
      </div>

      {/* New Folder Modal */}
      {showFolderModal && (
        <div className="p-2.5 m-2 rounded bg-[#0f172a] border border-slate-800 flex flex-col gap-2">
          <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">New Folder Name</span>
          <input
            type="text"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="e.g. constraints"
            className="w-full px-2 py-1 text-xs bg-slate-900 border border-slate-700 rounded text-slate-100 outline-none focus:border-sky-500"
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreateFolder();
              if (e.key === 'Escape') setShowFolderModal(false);
            }}
            autoFocus
          />
          <div className="flex justify-end gap-1.5">
            <button 
              onClick={() => setShowFolderModal(false)}
              className="px-2.5 py-1 text-[10px] rounded hover:bg-slate-800 text-slate-400 bg-transparent border-none cursor-pointer"
            >
              Cancel
            </button>
            <button 
              onClick={handleCreateFolder}
              className="px-2.5 py-1 text-[10px] rounded bg-sky-600 hover:bg-sky-500 text-white font-bold border-none cursor-pointer"
            >
              Create
            </button>
          </div>
        </div>
      )}

      {/* Directory List */}
      <div className="flex-1 overflow-y-auto py-2 px-1 space-y-1 scrollbar-thin">
        {folders.map(folder => {
          const isExpanded = expandedFolders[folder];
          const files = filesByFolder[folder] || [];

          return (
            <div key={folder} className="flex flex-col">
              {/* Folder Row */}
              <div 
                className="flex items-center justify-between group px-1 py-1 rounded hover:bg-slate-800/50 cursor-pointer"
                onClick={() => toggleFolder(folder)}
              >
                <div className="flex items-center gap-1.5 text-xs text-slate-300">
                  {isExpanded ? <ChevronDown size={13} className="text-slate-500" /> : <ChevronRight size={13} className="text-slate-500" />}
                  {isExpanded ? (
                    <FolderOpen size={13} className="text-sky-400 fill-sky-400/10" />
                  ) : (
                    <Folder size={13} className="text-sky-400 fill-sky-400/5" />
                  )}
                  <span className="font-semibold text-[11px]">{folder}/</span>
                  <span className="text-[9px] text-slate-500">({files.length})</span>
                </div>

                {/* Add file button on hover */}
                {DEFAULT_FOLDERS.includes(folder) && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowAddModal(folder);
                    }}
                    className="p-0.5 hover:bg-slate-700 hover:text-white rounded text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity bg-transparent border-none cursor-pointer"
                    title="Add File"
                  >
                    <Plus size={11} />
                  </button>
                )}
              </div>

              {/* Add file modal/inline dialog */}
              {showAddModal === folder && (
                <div className="p-2 m-1 rounded bg-[#0f172a] border border-slate-800 flex flex-col gap-1.5">
                  <span className="text-[9px] uppercase tracking-wider font-bold text-slate-400">Add to {folder}/</span>
                  <input
                    type="text"
                    value={newFileName}
                    onChange={(e) => setNewFileName(e.target.value)}
                    placeholder="filename"
                    className="w-full px-2 py-1 text-xs bg-slate-900 border border-slate-700 rounded text-slate-100 outline-none focus:border-sky-500"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCreateFile(folder);
                      if (e.key === 'Escape') setShowAddModal(null);
                    }}
                    autoFocus
                  />
                  
                  {/* Verilog templates selector */}
                  {folder === 'hdl' && (
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wide">Select Template:</span>
                      <select
                        value={selectedTemplate}
                        onChange={(e) => setSelectedTemplate(e.target.value)}
                        className="w-full px-1.5 py-0.5 text-[10px] bg-slate-900 border border-slate-750 rounded text-slate-300 outline-none font-sans font-medium"
                      >
                        <option value="blank">Blank Module Shell</option>
                        <option value="and_gate">Simple AND Gate</option>
                        <option value="counter">Simple 4-Bit Counter</option>
                        <option value="dff">Simple D Flip-Flop</option>
                      </select>
                    </div>
                  )}

                  <div className="flex justify-end gap-1.5 mt-1">
                    <button 
                      onClick={() => setShowAddModal(null)}
                      className="px-2 py-0.5 text-[9px] rounded hover:bg-slate-800 text-slate-400 bg-transparent border-none cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button 
                      onClick={() => handleCreateFile(folder)}
                      className="px-2 py-0.5 text-[9px] rounded bg-sky-600 hover:bg-sky-500 text-white font-bold border-none cursor-pointer"
                    >
                      Create
                    </button>
                  </div>
                </div>
              )}

              {/* Files in folder */}
              {isExpanded && (
                <div className="pl-4 flex flex-col gap-0.5 mt-0.5">
                  {files.length === 0 ? (
                    <span className="text-[9px] text-slate-650 italic py-0.5 pl-5">Empty folder</span>
                  ) : (
                    files.map(file => {
                      const isActive = project.activeFilePath === file.path;
                      const fileExt = file.name.split('.').pop();
                      const isRenameMode = renameFilePath === file.path;
                      
                      // Evaluate compilation status for Verilog files
                      const isVerilog = file.name.endsWith('.v');
                      
                      return (
                        <div
                          key={file.path}
                          className={`flex items-center justify-between group px-1.5 py-1 rounded cursor-pointer transition-colors ${isActive ? 'bg-sky-600 text-white font-bold' : 'hover:bg-slate-850 text-slate-400 hover:text-slate-200'}`}
                          onClick={() => onSelectFile(file.path)}
                        >
                          {isRenameMode ? (
                            <input
                              type="text"
                              value={renameValue}
                              onChange={(e) => setRenameValue(e.target.value)}
                              className="w-full px-1 py-0.5 text-[10px] bg-slate-900 border border-slate-700 rounded text-slate-100 outline-none"
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleRenameSubmit(file);
                                if (e.key === 'Escape') setRenameFilePath(null);
                              }}
                              onClick={(e) => e.stopPropagation()}
                              autoFocus
                            />
                          ) : (
                            <div className="flex items-center gap-1.5 text-xs truncate max-w-[70%]">
                              {file.isTestbench ? (
                                <FileCode size={12} className="text-amber-400 shrink-0" />
                              ) : fileExt === 'xdc' || fileExt === 'pcf' ? (
                                <FileCode size={12} className="text-purple-400 shrink-0" />
                              ) : (
                                <File size={12} className="text-emerald-400 shrink-0" />
                              )}
                              <span className="truncate text-[11px]">{file.name}</span>
                              
                              {/* Dirty dot indicator */}
                              {file.isDirty && (
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-450 shrink-0 animate-pulse" title="Unsaved edits" />
                              )}

                              {/* Compilation status badges next to Verilog files */}
                              {isVerilog && compileStatus === 'success' && (
                                <span title="RTL Compiled Success" className="shrink-0 flex items-center">
                                  <CheckCircle size={10} className="text-emerald-400" />
                                </span>
                              )}
                              {isVerilog && compileStatus === 'failed' && (
                                <span title="RTL Compile Failed" className="shrink-0 flex items-center">
                                  <XCircle size={10} className="text-rose-400" />
                                </span>
                              )}
                            </div>
                          )}

                          {/* Hover action operations (F12) */}
                          {!isRenameMode && (
                            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRenameFilePath(file.path);
                                  setRenameValue(file.name);
                                }}
                                className={`p-0.5 rounded bg-transparent border-none cursor-pointer ${isActive ? 'text-white hover:bg-sky-700' : 'text-slate-500 hover:text-sky-400 hover:bg-slate-800'}`}
                                title="Rename File"
                              >
                                <Edit size={10} />
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDuplicate(file);
                                }}
                                className={`p-0.5 rounded bg-transparent border-none cursor-pointer ${isActive ? 'text-white hover:bg-sky-700' : 'text-slate-500 hover:text-amber-400 hover:bg-slate-800'}`}
                                title="Duplicate File"
                              >
                                <Copy size={10} />
                              </button>
                              {file.name !== 'top.v' && file.name !== 'basys3.xdc' && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (confirm(`Are you sure you want to delete ${file.name}?`)) {
                                      onDeleteFile(file.path);
                                    }
                                  }}
                                  className={`p-0.5 rounded bg-transparent border-none cursor-pointer ${isActive ? 'text-white hover:bg-sky-700' : 'text-slate-500 hover:text-rose-400 hover:bg-slate-800'}`}
                                  title="Delete File"
                                >
                                  <Trash2 size={10} />
                                </button>
                              )}
                            </div>
                          )}

                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

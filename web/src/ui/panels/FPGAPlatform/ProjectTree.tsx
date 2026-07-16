import React, { useState, useMemo, useEffect } from 'react';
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
  XCircle,
  Check,
  X
} from 'lucide-react';
import { FPGAProject, HDLFile } from './types';
import { ProjectManager } from '../../../core/tal/ProjectManager';
import { useFPGAContext } from '../../workspaces/fpga/FPGAWorkbenchContext';
import { apiClient } from '../../../core/api/ApiClient';

interface ProjectTreeProps {
  project: FPGAProject;
  onSelectFile: (path: string) => void;
  onCreateFile: (path: string, content: string, isTestbench?: boolean) => void;
  onDeleteFile: (path: string) => void;
  activeCanvasView?: string;
}

const DEFAULT_FOLDERS = [
  'hdl',
  'testbench',
  'constraints',
  'waveforms',
  'logs'
];

const FOLDER_LABELS: Record<string, string> = {
  hdl: 'HDL Sources',
  testbench: 'Testbenches',
  constraints: 'Constraints (XDC)',
  waveforms: 'Waveforms (VCD)',
  logs: 'Simulation Logs',
  reports: 'Analysis Reports'
};

export const ProjectTree: React.FC<ProjectTreeProps> = ({
  project,
  onSelectFile,
  onCreateFile,
  onDeleteFile,
  activeCanvasView
}) => {
  const { setProject, appendLog } = useFPGAContext();

  const [customFolders, setCustomFolders] = useState<string[]>([]);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({
    'hdl': true,
    'testbench': true,
    'constraints': true,
    'waveforms': true,
    'logs': true
  });

  const [showAddModal, setShowAddModal] = useState<string | null>(null); // folder name
  const [showAddRoot, setShowAddRoot] = useState(false);
  const [showFolderModal, setShowFolderModal] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState('blank');

  const [renameFilePath, setRenameFilePath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteConfirmPath, setDeleteConfirmPath] = useState<string | null>(null);

  const [moveFilePath, setMoveFilePath] = useState<string | null>(null);
  const [moveValue, setMoveValue] = useState('');

  const [contextMenu, setContextMenu] = useState<{ x: number, y: number, filePath: string } | null>(null);

  const [model, setModel] = useState<any>(null);

  useEffect(() => {
    const handleCloseMenu = () => setContextMenu(null);
    window.addEventListener('click', handleCloseMenu);
    return () => window.removeEventListener('click', handleCloseMenu);
  }, []);

  useEffect(() => {
    return ProjectManager.getInstance().onProjectChanged((newModel) => {
      setModel(newModel);
    });
  }, []);

  // Dynamically find all top-level folders currently containing files, merged with defaults & custom folders
  const dynamicFolders = useMemo(() => {
    const folderSet = new Set<string>(DEFAULT_FOLDERS);
    customFolders.forEach(f => folderSet.add(f));
    if (model) {
      const allFiles = [
        ...model.hdlFiles,
        ...model.testbenches,
        ...model.constraints,
        ...model.reports,
        ...model.waveforms,
        ...model.logs,
        ...model.buildOutputs
      ];
      allFiles.forEach(file => {
        if (file.path.includes('/')) {
          folderSet.add(file.path.split('/')[0]);
        }
      });
    }
    return Array.from(folderSet);
  }, [model, customFolders]);

  const toggleFolder = (folder: string) => {
    setExpandedFolders(prev => ({
      ...prev,
      [folder]: prev[folder] !== undefined ? !prev[folder] : false
    }));
  };

  // Compile status evaluation from logs
  const compileStatus = useMemo(() => {
    const logFile = model?.logs.find((f: any) => f.path === 'logs/compile.log');
    if (!logFile || !logFile.content.trim()) return 'idle';
    return logFile.content.toLowerCase().includes('error') ? 'failed' : 'success';
  }, [model]);

  // Group files into folders and extract root files
  const { filesByFolder, rootFiles } = useMemo(() => {
    const groups: Record<string, HDLFile[]> = {};
    dynamicFolders.forEach(f => { groups[f] = []; });
    const roots: HDLFile[] = [];

    if (model) {
      const allFiles = [
        ...model.hdlFiles,
        ...model.testbenches,
        ...model.constraints,
        ...model.reports,
        ...model.waveforms,
        ...model.logs,
        ...model.buildOutputs
      ];
      allFiles.forEach(file => {
        const hdlFile: HDLFile = {
          path: file.path,
          content: file.content,
          name: file.name,
          language: file.language as any,
          isDirty: file.isDirty
        };
        if (file.path.includes('/')) {
          const folder = file.path.split('/')[0];
          if (!groups[folder]) {
            groups[folder] = [];
          }
          groups[folder].push(hdlFile);
        } else {
          roots.push(hdlFile);
        }
      });
    }

    return { filesByFolder: groups, rootFiles: roots };
  }, [model, dynamicFolders]);

  const handleCreateFile = (folder: string) => {
    if (!newFileName.trim()) return;

    let extension = '.v';
    let isTb = false;

    if (folder === 'testbench') {
      isTb = true;
      const typed = newFileName.trim();
      if (!typed.toLowerCase().includes('_tb') && !typed.endsWith('.v')) {
        extension = '_tb.v';
      } else {
        extension = '.v';
      }
    } else if (folder === 'constraints') {
      extension = '.xdc';
    } else if (folder === 'simulation' || folder === 'settings' || folder === 'boards') {
      extension = '.json';
    } else if (folder === 'waveforms') {
      extension = '.vcd';
    } else if (folder === 'logs') {
      extension = '.log';
    } else {
      const lastDot = newFileName.lastIndexOf('.');
      extension = lastDot !== -1 ? newFileName.substring(lastDot) : '.v';
    }

    const cleanName = newFileName.trim().endsWith(extension)
      ? newFileName.trim()
      : `${newFileName.trim()}${extension}`;

    const path = folder ? `${folder}/${cleanName}` : cleanName;

    let defaultContent = '';
    if (folder === 'hdl' || !folder) {
      const moduleName = cleanName.replace(/\..+$/, '');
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
      const tbName = cleanName.replace('.tb.v', '').replace('.v', '').replace('_tb', '');
      defaultContent = `// Simulation Testbench: ${tbName}\n\`timescale 1ns / 1ps\n\nmodule ${tbName}_tb;\n\n    reg clk;\n    reg rst;\n    reg [1:0] sw;\n    wire [1:0] led;\n\n    // Instantiate Unit Under Test (UUT)\n    // uut_module uut (.clk(clk), .rst(rst), .sw(sw), .led(led));\n\n    // Clock generator\n    always #5 clk = ~clk;\n\n    initial begin\n        $dumpfile("simulation.vcd");\n        $dumpvars(0, ${tbName}_tb);\n        clk = 0;\n        rst = 1;\n        sw = 0;\n        #20;\n        rst = 0;\n        #100;\n        $finish;\n    end\n\nendmodule\n`;
    } else if (folder === 'constraints') {
      defaultContent = `# Physical Constraints Format (.xdc)\n# System Clock\nset_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]\ncreate_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]\n\n# User Switches\nset_property -dict { PACKAGE_PIN V17  IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]\nset_property -dict { PACKAGE_PIN V16  IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]\n\n# User LEDs\nset_property -dict { PACKAGE_PIN U16  IOSTANDARD LVCMOS33 } [get_ports {led[0]}]\nset_property -dict { PACKAGE_PIN E19  IOSTANDARD LVCMOS33 } [get_ports {led[1]}]\n`;
    }

    onCreateFile(path, defaultContent, isTb);
    setNewFileName('');
    setShowAddModal(null);
    setShowAddRoot(false);
  };

  const handleCreateFolder = () => {
    if (!newFolderName.trim()) return;
    const cleanFolder = newFolderName.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (cleanFolder && !dynamicFolders.includes(cleanFolder)) {
      setCustomFolders(prev => [...prev, cleanFolder]);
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

  const handleMoveSubmit = (file: HDLFile) => {
    if (!moveValue.trim()) return;
    const newPath = moveValue.trim();
    if (newPath !== file.path) {
      onCreateFile(newPath, file.content, file.isTestbench);
      onDeleteFile(file.path);
    }
    setMoveFilePath(null);
    setMoveValue('');
  };

  const handleSetTopModule = async (file: HDLFile) => {
    const match = file.content.match(/\bmodule\s+([a-zA-Z_][a-zA-Z0-9_]*)/);
    const moduleName = match ? match[1] : file.name.replace(/\.[^/.]+$/, "");
    try {
      await apiClient.put(`/api/v1/project/${project.id}/top`, { topModule: moduleName });
      setProject(prev => {
        if (!prev) return prev;
        return { ...prev, topModule: moduleName };
      });
      appendLog(`Successfully set top module to "${moduleName}".`, 'success');
    } catch (err) {
      console.error('Failed to set top module:', err);
      appendLog(`Failed to set top module: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#0b0f19] border-r border-slate-800 text-slate-300 w-full select-none">

      {/* Explorer Header */}
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-800 bg-[#070b13] shrink-0">
        <div className="flex items-center gap-1.5">
          <Sparkles size={14} className="text-sky-400" />
          <span className="font-extrabold text-[10px] uppercase tracking-wider text-slate-200">FPGA Explorer</span>
        </div>

        {/* Header Controls (F11) */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => setShowAddRoot(true)}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white border-none bg-transparent cursor-pointer"
            title="Create File at Root"
          >
            <Plus size={12} />
          </button>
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

      {/* New Root File Inline Dialog */}
      {showAddRoot && (
        <div className="p-2.5 m-2 rounded bg-[#0f172a] border border-slate-800 flex flex-col gap-2">
          <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">New Root File</span>
          <input
            type="text"
            value={newFileName}
            onChange={(e) => setNewFileName(e.target.value)}
            placeholder="e.g. top.v"
            className="w-full px-2 py-1 text-xs bg-slate-900 border border-slate-700 rounded text-slate-100 outline-none focus:border-sky-500"
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreateFile('');
              if (e.key === 'Escape') { setShowAddRoot(false); setNewFileName(''); }
            }}
            autoFocus
          />
          <div className="flex justify-end gap-1.5">
            <button
              onClick={() => { setShowAddRoot(false); setNewFileName(''); }}
              className="px-2.5 py-1 text-[10px] rounded hover:bg-slate-800 text-slate-400 bg-transparent border-none cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={() => handleCreateFile('')}
              className="px-2.5 py-1 text-[10px] rounded bg-sky-600 hover:bg-sky-500 text-white font-bold border-none cursor-pointer"
            >
              Create
            </button>
          </div>
        </div>
      )}

      {/* Directory List */}
      <div className="flex-1 overflow-y-auto py-2 px-1 space-y-1 scrollbar-thin">
        {dynamicFolders.map(folder => {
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
                  <span className="font-semibold text-[11px]">{FOLDER_LABELS[folder] || folder.charAt(0).toUpperCase() + folder.slice(1)}/</span>
                  <span className="text-[9px] text-slate-500">({files.length})</span>
                </div>

                {/* Add file button on hover (all folders allowed!) */}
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
                <div className="pl-4 flex flex-col gap-0.5 mt-0.5 font-sans">
                  {files.length === 0 ? (
                    <span className="text-[9px] text-slate-650 italic py-0.5 pl-5">Empty folder</span>
                  ) : (
                    files.map(file => {
                      const isActive = (activeCanvasView ? activeCanvasView === 'monaco' : true) && project.activeFilePath === file.path;
                      const fileExt = file.name.split('.').pop();
                      const isRenameMode = renameFilePath === file.path;
                      const isMoveMode = moveFilePath === file.path;

                      // Evaluate compilation status for Verilog files
                      const isVerilog = file.name.endsWith('.v');
                      const isTopModule = (() => {
                        if (!project.topModule || !file.name.endsWith('.v')) return false;
                        const match = file.content.match(/\bmodule\s+([a-zA-Z_][a-zA-Z0-9_]*)/);
                        const moduleName = match ? match[1] : file.name.replace(/\.[^/.]+$/, "");
                        return moduleName === project.topModule;
                      })();

                      return (
                        <div
                          key={file.path}
                          className={`flex items-center justify-between group px-1.5 py-1 rounded cursor-pointer transition-colors ${isActive ? 'bg-sky-600 text-white font-bold' : 'hover:bg-slate-850 text-slate-400 hover:text-slate-200'}`}
                          onClick={() => onSelectFile(file.path)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setContextMenu({
                              x: e.clientX,
                              y: e.clientY,
                              filePath: file.path
                            });
                          }}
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
                          ) : isMoveMode ? (
                            <input
                              type="text"
                              value={moveValue}
                              onChange={(e) => setMoveValue(e.target.value)}
                              placeholder="New path..."
                              className="w-full px-1 py-0.5 text-[10px] bg-slate-900 border border-slate-700 rounded text-slate-100 outline-none"
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleMoveSubmit(file);
                                if (e.key === 'Escape') setMoveFilePath(null);
                              }}
                              onClick={(e) => e.stopPropagation()}
                              autoFocus
                            />
                          ) : (
                            <div className="flex flex-col min-w-0 max-w-[70%]">
                              <div className="flex items-center gap-1.5 text-xs truncate">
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
                              {isTopModule && (
                                <div className="text-[10px] text-amber-400 font-bold mt-0.5 pl-4.5 flex items-center gap-1">
                                  <span>⭐</span>
                                  <span>{project.topModule}</span>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Hover action operations (F12) */}
                          {!isRenameMode && !isMoveMode && (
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
                                  setMoveFilePath(file.path);
                                  setMoveValue(file.path);
                                }}
                                className={`p-0.5 rounded bg-transparent border-none cursor-pointer ${isActive ? 'text-white hover:bg-sky-700' : 'text-slate-500 hover:text-sky-400 hover:bg-slate-800'}`}
                                title="Move File"
                              >
                                <FolderOpen size={10} />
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
                              {deleteConfirmPath === file.path ? (
                                <div className="flex items-center gap-1.5 shrink-0 bg-[#161b22] px-1 py-0.5 rounded border border-rose-500/30">
                                  <span className="text-[9px] font-bold text-rose-400">Delete?</span>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onDeleteFile(file.path);
                                      setDeleteConfirmPath(null);
                                    }}
                                    className="p-0.5 rounded bg-rose-500/20 hover:bg-rose-500/40 text-rose-400 cursor-pointer border-none"
                                    title="Confirm Delete"
                                  >
                                    <Check size={10} />
                                  </button>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setDeleteConfirmPath(null);
                                    }}
                                    className="p-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer border-none"
                                    title="Cancel"
                                  >
                                    <X size={10} />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDeleteConfirmPath(file.path);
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

        {/* Root level files */}
        {rootFiles.length > 0 && (
          <div className="flex flex-col mt-4 pt-2 border-t border-slate-800/40 font-sans">
            <span className="px-2 text-[9px] uppercase tracking-wider font-bold text-slate-500 mb-1">Root Files</span>
            <div className="flex flex-col gap-0.5">
              {rootFiles.map(file => {
                const isActive = project.activeFilePath === file.path;
                const fileExt = file.name.split('.').pop();
                const isRenameMode = renameFilePath === file.path;
                const isMoveMode = moveFilePath === file.path;

                const isTopModule = (() => {
                  if (!project.topModule || !file.name.endsWith('.v')) return false;
                  const match = file.content.match(/\bmodule\s+([a-zA-Z_][a-zA-Z0-9_]*)/);
                  const moduleName = match ? match[1] : file.name.replace(/\.[^/.]+$/, "");
                  return moduleName === project.topModule;
                })();

                return (
                  <div
                    key={file.path}
                    className={`flex items-center justify-between group px-1.5 py-1 rounded cursor-pointer transition-colors ${isActive ? 'bg-sky-600 text-white font-bold' : 'hover:bg-slate-850 text-slate-400 hover:text-slate-200'}`}
                    onClick={() => onSelectFile(file.path)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        filePath: file.path
                      });
                    }}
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
                    ) : isMoveMode ? (
                      <input
                        type="text"
                        value={moveValue}
                        onChange={(e) => setMoveValue(e.target.value)}
                        placeholder="New path..."
                        className="w-full px-1 py-0.5 text-[10px] bg-slate-900 border border-slate-700 rounded text-slate-100 outline-none"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleMoveSubmit(file);
                          if (e.key === 'Escape') setMoveFilePath(null);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        autoFocus
                      />
                    ) : (
                      <div className="flex flex-col min-w-0 max-w-[70%]">
                        <div className="flex items-center gap-1.5 text-xs truncate">
                          {file.isTestbench ? (
                            <FileCode size={12} className="text-amber-400 shrink-0" />
                          ) : fileExt === 'xdc' || fileExt === 'pcf' ? (
                            <FileCode size={12} className="text-purple-400 shrink-0" />
                          ) : (
                            <File size={12} className="text-emerald-400 shrink-0" />
                          )}
                          <span className="truncate text-[11px] font-mono">{file.name}</span>

                          {/* Dirty dot indicator */}
                          {file.isDirty && (
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-450 shrink-0 animate-pulse" title="Unsaved edits" />
                          )}
                        </div>
                        {isTopModule && (
                          <div className="text-[10px] text-amber-400 font-bold mt-0.5 pl-4.5 flex items-center gap-1">
                            <span>⭐</span>
                            <span>{project.topModule}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Hover actions */}
                    {!isRenameMode && !isMoveMode && (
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
                            setMoveFilePath(file.path);
                            setMoveValue(file.path);
                          }}
                          className={`p-0.5 rounded bg-transparent border-none cursor-pointer ${isActive ? 'text-white hover:bg-sky-700' : 'text-slate-500 hover:text-sky-400 hover:bg-slate-800'}`}
                          title="Move File"
                        >
                          <FolderOpen size={10} />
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
                        {deleteConfirmPath === file.path ? (
                          <div className="flex items-center gap-1.5 shrink-0 bg-[#161b22] px-1 py-0.5 rounded border border-rose-500/30">
                            <span className="text-[9px] font-bold text-rose-400">Delete?</span>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteFile(file.path);
                                setDeleteConfirmPath(null);
                              }}
                              className="p-0.5 rounded bg-rose-500/20 hover:bg-rose-500/40 text-rose-400 cursor-pointer border-none"
                              title="Confirm Delete"
                            >
                              <Check size={10} />
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteConfirmPath(null);
                              }}
                              className="p-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer border-none"
                              title="Cancel"
                            >
                              <X size={10} />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteConfirmPath(file.path);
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
              })}
            </div>
          </div>
        )}
      </div>

      {/* Custom Context Menu */}
      {contextMenu && (
        <div
          className="fixed bg-[#121824] border border-slate-800 rounded-lg shadow-2xl py-1.5 z-[9999] min-w-[160px] text-xs text-slate-200"
          style={{ top: `${contextMenu.y}px`, left: `${contextMenu.x}px` }}
          onClick={(e) => e.stopPropagation()}
        >
          {(() => {
            let file: HDLFile | undefined = undefined;
            if (model) {
              const allFiles = [
                ...model.hdlFiles,
                ...model.testbenches,
                ...model.constraints,
                ...model.reports,
                ...model.waveforms,
                ...model.logs,
                ...model.buildOutputs
              ];
              const found = allFiles.find(f => f.path === contextMenu.filePath);
              if (found) {
                file = {
                  path: found.path,
                  content: found.content,
                  name: found.name,
                  language: found.language as any,
                  isDirty: found.isDirty
                };
              }
            }
            if (!file) {
              file = project.files[contextMenu.filePath];
            }
            if (!file) return null;
            const isVerilogFile = file.name.endsWith('.v');
            return (
              <>
                {isVerilogFile && (
                  <button
                    onClick={() => {
                      handleSetTopModule(file);
                      setContextMenu(null);
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-sky-600 hover:text-white flex items-center gap-2 border-none bg-transparent cursor-pointer font-sans"
                  >
                    <span>⭐</span> Set as Top Module
                  </button>
                )}
                <button
                  onClick={() => {
                    setRenameFilePath(file.path);
                    setRenameValue(file.name);
                    setContextMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-sky-600 hover:text-white flex items-center gap-2 border-none bg-transparent cursor-pointer font-sans"
                >
                  <Edit size={12} className="text-sky-400" /> Rename
                </button>
                <button
                  onClick={() => {
                    setMoveFilePath(file.path);
                    setMoveValue(file.path);
                    setContextMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-sky-600 hover:text-white flex items-center gap-2 border-none bg-transparent cursor-pointer font-sans"
                >
                  <FolderOpen size={12} className="text-amber-400" /> Move
                </button>
                <button
                  onClick={() => {
                    handleDuplicate(file);
                    setContextMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-sky-600 hover:text-white flex items-center gap-2 border-none bg-transparent cursor-pointer font-sans"
                >
                  <Copy size={12} className="text-emerald-400" /> Duplicate
                </button>
                <button
                  onClick={() => {
                    setDeleteConfirmPath(file.path);
                    setContextMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-rose-600 hover:text-white flex items-center gap-2 border-none bg-transparent cursor-pointer font-sans"
                >
                  <Trash2 size={12} className="text-rose-400" /> Delete
                </button>
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
};

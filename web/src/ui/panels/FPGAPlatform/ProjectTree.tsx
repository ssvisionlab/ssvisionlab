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
  Copy,
  Edit,
  FolderPlus,
  CheckCircle,
  XCircle,
  X,
  Check,
  Cpu
} from 'lucide-react';
import { FPGAProject, HDLFile } from './types';

interface ProjectTreeProps {
  project: FPGAProject;
  onSelectFile: (path: string) => void;
  onCreateFile: (path: string, content: string, isTestbench?: boolean) => void;
  onDeleteFile: (path: string) => void;
  onClose?: () => void;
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
  onDeleteFile,
  onClose
}) => {
  const [folders, setFolders] = useState<string[]>(DEFAULT_FOLDERS);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({
    hdl: true,
    testbench: true,
    constraints: true,
    waveforms: true,
    logs: true
  });

  const [showAddModal, setShowAddModal] = useState<string | null>(null);
  const [showFolderModal, setShowFolderModal] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [addFileError, setAddFileError] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState('blank');

  const [renameFilePath, setRenameFilePath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [pendingDeletePath, setPendingDeletePath] = useState<string | null>(null);

  const toggleFolder = (folder: string) => {
    setExpandedFolders((prev) => ({ ...prev, [folder]: !prev[folder] }));
  };

  const compileStatus = useMemo(() => {
    const logFile = project.files['logs/compile.log'];
    if (!logFile || !logFile.content.trim()) return 'idle';
    return logFile.content.toLowerCase().includes('error') ? 'failed' : 'success';
  }, [project.files]);

  const filesByFolder = useMemo(() => {
    const groups: Record<string, HDLFile[]> = {};
    folders.forEach((f) => {
      groups[f] = [];
    });

    Object.entries(project.files).forEach(([path, file]) => {
      const folder = path.split('/')[0];
      if (groups[folder]) {
        groups[folder].push(file);
      } else {
        if (!groups.hdl) groups.hdl = [];
        groups.hdl.push(file);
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
    const targetLower = path.toLowerCase();
    if (Object.keys(project.files).some((existing) => existing.toLowerCase() === targetLower)) {
      setAddFileError(`"${cleanName}" already exists in ${folder}/.`);
      return;
    }
    setAddFileError(null);

    let defaultContent = '';
    if (folder === 'hdl') {
      const moduleName = cleanName.replace(/\.v$/i, '');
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
      const tbName = cleanName.replace(/\.tb\.v$/i, '');
      defaultContent = `// Simulation Testbench: ${tbName}\n\`timescale 1ns / 1ps\n\nmodule ${tbName}_tb;\n\n    reg clk;\n    reg rst;\n    reg [1:0] sw;\n    wire [1:0] led;\n\n    // Instantiate Unit Under Test (UUT)\n    // uut_module uut (.clk(clk), .rst(rst), .sw(sw), .led(led));\n\n    always #5 clk = ~clk;\n\n    initial begin\n        clk = 0;\n        rst = 1;\n        sw = 0;\n        #20;\n        rst = 0;\n        #100;\n        $finish;\n    end\n\nendmodule\n`;
    } else if (folder === 'constraints') {
      defaultContent = `# Physical Constraints (.xdc)\nset_property -dict { PACKAGE_PIN W5   IOSTANDARD LVCMOS33 } [get_ports clk]\ncreate_clock -add -name sys_clk_pin -period 10.00 -waveform {0 5} [get_ports clk]\n\nset_property -dict { PACKAGE_PIN V17  IOSTANDARD LVCMOS33 } [get_ports {sw[0]}]\nset_property -dict { PACKAGE_PIN V16  IOSTANDARD LVCMOS33 } [get_ports {sw[1]}]\n\nset_property -dict { PACKAGE_PIN U16  IOSTANDARD LVCMOS33 } [get_ports {led[0]}]\nset_property -dict { PACKAGE_PIN E19  IOSTANDARD LVCMOS33 } [get_ports {led[1]}]\n`;
    }

    onCreateFile(path, defaultContent, isTb);
    setNewFileName('');
    setShowAddModal(null);
    setExpandedFolders((prev) => ({ ...prev, [folder]: true }));
  };

  const handleCreateFolder = () => {
    if (!newFolderName.trim()) return;
    const cleanFolder = newFolderName.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (cleanFolder && !folders.includes(cleanFolder)) {
      setFolders((prev) => [...prev, cleanFolder]);
      setExpandedFolders((prev) => ({ ...prev, [cleanFolder]: true }));
    }
    setNewFolderName('');
    setShowFolderModal(false);
  };

  const handleDuplicate = (file: HDLFile) => {
    const extIdx = file.path.lastIndexOf('.');
    const pathNoExt = extIdx !== -1 ? file.path.substring(0, extIdx) : file.path;
    const ext = extIdx !== -1 ? file.path.substring(extIdx) : '';
    const existingLower = new Set(Object.keys(project.files).map((p) => p.toLowerCase()));
    let newPath = `${pathNoExt}_copy${ext}`;
    let counter = 2;
    while (existingLower.has(newPath.toLowerCase())) {
      newPath = `${pathNoExt}_copy_${counter}${ext}`;
      counter += 1;
    }
    onCreateFile(newPath, file.content, file.isTestbench);
  };

  const handleRenameSubmit = (file: HDLFile) => {
    const trimmed = renameValue.trim();
    if (!trimmed) return;
    const parts = file.path.split('/');
    parts[parts.length - 1] = trimmed;
    const newPath = parts.join('/');
    if (newPath !== file.path) {
      const targetLower = newPath.toLowerCase();
      if (
        Object.keys(project.files).some(
          (existing) => existing !== file.path && existing.toLowerCase() === targetLower
        )
      ) {
        setRenameError(`"${trimmed}" already exists.`);
        return;
      }
      onCreateFile(newPath, file.content, file.isTestbench);
      onDeleteFile(file.path);
    }
    setRenameError(null);
    setRenameFilePath(null);
    setRenameValue('');
  };

  return (
    <div
      id="fpga-project-tree"
      className="flex flex-col h-full w-full md:w-56 bg-[#05080f] border-r border-slate-800 text-slate-300 select-none shrink-0"
    >
      {/* Explorer Header */}
      <div className="h-10 sm:h-9 flex items-center justify-between px-3 border-b border-slate-800 bg-[#020408] shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Cpu size={14} className="text-sky-400 shrink-0" />
          <span className="font-bold text-[11px] uppercase tracking-wider text-slate-200 truncate">
            {project.boardId || 'Files'}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowFolderModal((v) => !v)}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white border-none bg-transparent cursor-pointer"
            title="New folder"
            aria-label="Create custom folder"
          >
            <FolderPlus size={13} />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="md:hidden p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white bg-transparent border-none cursor-pointer"
              aria-label="Close files"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* New Folder Dialog */}
      {showFolderModal && (
        <div className="p-2 m-1.5 rounded bg-[#0b0f19] border border-slate-800 flex flex-col gap-1.5 shrink-0">
          <input
            type="text"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="folder name"
            className="w-full px-2 py-1.5 text-xs bg-slate-900 border border-slate-700 rounded text-slate-100 outline-none focus:border-sky-500"
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreateFolder();
              if (e.key === 'Escape') setShowFolderModal(false);
            }}
            autoFocus
          />
          <div className="flex justify-end gap-1">
            <button
              type="button"
              onClick={() => setShowFolderModal(false)}
              aria-label="Cancel new folder"
              className="p-1 rounded hover:bg-slate-800 text-slate-400 bg-transparent border-none cursor-pointer"
            >
              <X size={13} />
            </button>
            <button
              type="button"
              onClick={handleCreateFolder}
              className="px-2 py-1 text-[11px] rounded bg-sky-600 hover:bg-sky-500 text-white font-semibold border-none cursor-pointer flex items-center gap-1"
            >
              <Check size={12} /> Add
            </button>
          </div>
        </div>
      )}

      {/* Directory Tree */}
      <div className="flex-1 overflow-y-auto py-2 px-1.5 space-y-0.5 scrollbar-thin">
        {folders.map((folder) => {
          const isExpanded = Boolean(expandedFolders[folder]);
          const files = filesByFolder[folder] || [];

          return (
            <div key={folder} className="flex flex-col">
              <div
                className="flex items-center justify-between group px-1.5 py-1.5 rounded hover:bg-slate-800/50 cursor-pointer"
                onClick={() => toggleFolder(folder)}
              >
                <div className="flex items-center gap-1.5 text-xs text-slate-300 min-w-0">
                  {isExpanded ? (
                    <ChevronDown size={13} className="text-slate-500 shrink-0" />
                  ) : (
                    <ChevronRight size={13} className="text-slate-500 shrink-0" />
                  )}
                  {isExpanded ? (
                    <FolderOpen size={14} className="text-sky-400 shrink-0" />
                  ) : (
                    <Folder size={14} className="text-sky-400 shrink-0" />
                  )}
                  <span className="font-semibold truncate">{folder}</span>
                  <span className="text-[10px] text-slate-500 tabular-nums">{files.length}</span>
                </div>

                {DEFAULT_FOLDERS.includes(folder) && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowAddModal(folder);
                    }}
                    className="p-1 hover:bg-slate-700 hover:text-white rounded text-slate-400 opacity-70 md:opacity-0 md:group-hover:opacity-100 transition-opacity bg-transparent border-none cursor-pointer"
                    title={`New file in ${folder}`}
                    aria-label={`New file in ${folder}`}
                  >
                    <Plus size={13} />
                  </button>
                )}
              </div>

              {showAddModal === folder && (
                <div className="p-2 m-1 rounded bg-[#0b0f19] border border-slate-800 flex flex-col gap-1.5">
                  <input
                    type="text"
                    value={newFileName}
                    onChange={(e) => {
                      setNewFileName(e.target.value);
                      if (addFileError) setAddFileError(null);
                    }}
                    placeholder="filename"
                    className={`w-full px-2 py-1.5 text-xs bg-slate-900 border rounded text-slate-100 outline-none ${
                      addFileError ? 'border-rose-500/70 focus:border-rose-400' : 'border-slate-700 focus:border-sky-500'
                    }`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCreateFile(folder);
                      if (e.key === 'Escape') {
                        setAddFileError(null);
                        setShowAddModal(null);
                      }
                    }}
                    autoFocus
                  />
                  {addFileError && (
                    <span className="text-[10px] text-rose-300 leading-snug">{addFileError}</span>
                  )}

                  {folder === 'hdl' && (
                    <select
                      aria-label="Verilog template"
                      value={selectedTemplate}
                      onChange={(e) => setSelectedTemplate(e.target.value)}
                      className="w-full px-2 py-1 text-[11px] bg-slate-900 border border-slate-700 rounded text-slate-200 outline-none"
                    >
                      <option value="blank">Blank Module</option>
                      <option value="and_gate">AND Gate</option>
                      <option value="counter">4-Bit Counter</option>
                      <option value="dff">D Flip-Flop</option>
                    </select>
                  )}

                  <div className="flex justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => setShowAddModal(null)}
                      aria-label="Cancel new file"
                      className="p-1 rounded hover:bg-slate-800 text-slate-400 bg-transparent border-none cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCreateFile(folder)}
                      className="px-2 py-1 text-[11px] rounded bg-sky-600 hover:bg-sky-500 text-white font-semibold border-none cursor-pointer flex items-center gap-1"
                    >
                      <Check size={12} /> Add
                    </button>
                  </div>
                </div>
              )}

              {isExpanded && (
                <div className="pl-4 flex flex-col gap-0.5 mt-0.5">
                  {files.length === 0 ? (
                    <span className="text-[10px] text-slate-600 py-1 pl-5">—</span>
                  ) : (
                    files.map((file) => {
                      const isActive = project.activeFilePath === file.path;
                      const fileExt = file.name.split('.').pop();
                      const isRenameMode = renameFilePath === file.path;
                      const isVerilog = file.name.endsWith('.v') || file.name.endsWith('.sv');
                      const confirming = pendingDeletePath === file.path;

                      return (
                        <div
                          key={file.path}
                          className={`flex items-center justify-between group px-2 py-1.5 rounded cursor-pointer transition-colors ${
                            isActive
                              ? 'bg-sky-500/20 text-sky-300 font-semibold'
                              : 'hover:bg-slate-800/60 text-slate-400 hover:text-slate-200'
                          }`}
                          onClick={() => {
                            setPendingDeletePath(null);
                            onSelectFile(file.path);
                          }}
                        >
                          {isRenameMode ? (
                            <div className="w-full flex flex-col gap-0.5" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="text"
                                value={renameValue}
                                onChange={(e) => {
                                  setRenameValue(e.target.value);
                                  if (renameError) setRenameError(null);
                                }}
                                className={`w-full px-1.5 py-0.5 text-[11px] bg-slate-900 border rounded text-slate-100 outline-none ${
                                  renameError ? 'border-rose-500/70 focus:border-rose-400' : 'border-slate-700 focus:border-sky-500'
                                }`}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleRenameSubmit(file);
                                  if (e.key === 'Escape') {
                                    setRenameError(null);
                                    setRenameFilePath(null);
                                  }
                                }}
                                autoFocus
                              />
                              {renameError && (
                                <span className="text-[9.5px] text-rose-300 leading-snug">{renameError}</span>
                              )}
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 text-xs truncate flex-1 min-w-0">
                              {file.isTestbench ? (
                                <FileCode size={13} className="text-amber-400 shrink-0" />
                              ) : fileExt === 'xdc' || fileExt === 'pcf' ? (
                                <FileCode size={13} className="text-violet-400 shrink-0" />
                              ) : isVerilog ? (
                                <FileCode size={13} className="text-sky-400 shrink-0" />
                              ) : (
                                <File size={13} className="text-slate-400 shrink-0" />
                              )}
                              <span className="truncate flex-1">{file.name}</span>

                              {file.isDirty && (
                                <span
                                  className="text-[9px] font-mono font-bold text-amber-400 shrink-0"
                                  title="Unsaved changes"
                                >
                                  *
                                </span>
                              )}

                              {isVerilog && compileStatus === 'success' && (
                                <span title="Compiled OK" className="shrink-0 flex items-center">
                                  <CheckCircle size={10} className="text-emerald-400" />
                                </span>
                              )}
                              {isVerilog && compileStatus === 'failed' && (
                                <span title="Compile failed" className="shrink-0 flex items-center">
                                  <XCircle size={10} className="text-rose-400" />
                                </span>
                              )}
                            </div>
                          )}

                          {!isRenameMode && (
                            confirming ? (
                              <div
                                className="flex items-center gap-0.5 shrink-0 ml-1"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteFile(file.path);
                                    setPendingDeletePath(null);
                                  }}
                                  aria-label="Confirm delete"
                                  className="p-1 rounded bg-rose-600/90 text-white border-none cursor-pointer"
                                >
                                  <Check size={11} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPendingDeletePath(null)}
                                  aria-label="Cancel delete"
                                  className="p-1 rounded bg-slate-800 text-slate-300 border-none cursor-pointer"
                                >
                                  <X size={11} />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-0.5 opacity-65 md:opacity-0 md:group-hover:opacity-100 transition-opacity shrink-0 ml-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setRenameFilePath(file.path);
                                    setRenameValue(file.name);
                                  }}
                                  className="p-1 rounded bg-transparent border-none cursor-pointer text-slate-400 hover:text-sky-300 hover:bg-slate-800"
                                  title="Rename"
                                  aria-label={`Rename ${file.name}`}
                                >
                                  <Edit size={11} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDuplicate(file);
                                  }}
                                  className="p-1 rounded bg-transparent border-none cursor-pointer text-slate-400 hover:text-amber-300 hover:bg-slate-800"
                                  title="Duplicate"
                                  aria-label={`Duplicate ${file.name}`}
                                >
                                  <Copy size={11} />
                                </button>
                                {file.name !== 'top.v' && file.name !== 'basys3.xdc' && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setPendingDeletePath(file.path);
                                    }}
                                    className="p-1 rounded bg-transparent border-none cursor-pointer text-slate-400 hover:text-rose-400 hover:bg-slate-800"
                                    title="Delete"
                                    aria-label={`Delete ${file.name}`}
                                  >
                                    <Trash2 size={11} />
                                  </button>
                                )}
                              </div>
                            )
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

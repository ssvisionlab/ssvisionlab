import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  FolderOpen, FilePlus2, Folder, FileCode, FileText,
  ChevronRight, ChevronDown, MoreHorizontal, Save,
  Trash2, Edit3, FolderPlus, X, Check, Copy, Download, Upload
} from 'lucide-react';

import { useFPGAContextSafe } from '../workspaces/fpga/FPGAWorkbenchContext';
import { ProjectManagerModal } from '../dialogs/ProjectManagerModal';
import { HDLFile, FPGAProject } from './FPGAPlatform/types';
import { useProjectStore } from '../../core/state/useProjectStore';
import { usePerspectiveStore } from '../../core/state/usePerspectiveStore';
import { ProjectManager } from '../../core/tal/ProjectManager';

// ── File icon by extension ────────────────────────────────────────────────
function fileIcon(name: string) {
  if (name.endsWith('.v') || name.endsWith('.sv')) return <FileCode size={12} className="text-cyan-400" />;
  if (name.endsWith('.xdc') || name.endsWith('.pcf')) return <FileText size={12} className="text-amber-400" />;
  if (name.endsWith('.vcd')) return <FileText size={12} className="text-emerald-400" />;
  return <FileText size={12} className="text-slate-500" />;
}

// ── New File inline prompt ────────────────────────────────────────────────
interface InlineInputProps {
  onConfirm: (name: string) => void;
  onCancel: () => void;
  placeholder?: string;
}
const InlineInput: React.FC<InlineInputProps> = ({ onConfirm, onCancel, placeholder = 'filename.v' }) => {
  const [val, setVal] = useState('');
  return (
    <div className="flex items-center gap-1 pl-6 pr-2 py-0.5">
      <input
        autoFocus
        className="flex-1 bg-[#1c2333] border border-cyan-500/60 rounded px-1.5 py-0.5 text-[11px] font-mono text-white focus:outline-none"
        placeholder={placeholder}
        value={val}
        onChange={e => setVal(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' && val.trim()) onConfirm(val.trim());
          if (e.key === 'Escape') onCancel();
        }}
      />
      <button onClick={() => val.trim() && onConfirm(val.trim())} className="text-emerald-400 hover:text-emerald-300 cursor-pointer"><Check size={11} /></button>
      <button onClick={onCancel} className="text-red-400 hover:text-red-300 cursor-pointer"><X size={11} /></button>
    </div>
  );
};

// ── Rename inline prompt ──────────────────────────────────────────────────
interface RenameInputProps {
  initial: string;
  onConfirm: (name: string) => void;
  onCancel: () => void;
}
const RenameInput: React.FC<RenameInputProps> = ({ initial, onConfirm, onCancel }) => {
  const [val, setVal] = useState(initial);
  return (
    <div className="flex items-center gap-1 px-2 py-0.5">
      <input
        autoFocus
        className="flex-1 bg-[#1c2333] border border-cyan-500/60 rounded px-1.5 py-0.5 text-[11px] font-mono text-white focus:outline-none"
        value={val}
        onChange={e => setVal(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' && val.trim()) onConfirm(val.trim());
          if (e.key === 'Escape') onCancel();
        }}
      />
      <button onClick={() => val.trim() && onConfirm(val.trim())} className="text-emerald-400 hover:text-emerald-300 cursor-pointer"><Check size={11} /></button>
      <button onClick={onCancel} className="text-red-400 hover:text-red-300 cursor-pointer"><X size={11} /></button>
    </div>
  );
};

// ── FPGA Project Explorer (Vivado-style left sidebar) ────────────────────
export const FPGAExplorer: React.FC = () => {
  const ctx = useFPGAContextSafe();
  const setProjectName = useProjectStore(state => state.setProjectName);
  const { setActivePerspective } = usePerspectiveStore();

  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [renamingProject, setRenamingProject] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ filePath: string; x: number; y: number } | null>(null);
  const [renamingFile, setRenamingFile] = useState<string | null>(null);

  const [addingFileToFolder, setAddingFileToFolder] = useState<string | null>(null);
  const [addingFileAtRoot, setAddingFileAtRoot] = useState(false);

  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({
    'hdl': true,
    'testbench': true,
    'constraints': true,
    'waveforms': true,
    'logs': true
  });

  const [model, setModel] = useState<any>(null);

  useEffect(() => {
    return ProjectManager.getInstance().onProjectChanged((newModel) => {
      setModel(newModel);
    });
  }, []);

  // If FPGAWorkbenchProvider is not mounted yet (e.g. rendering in shell sidebar before workspace loads)
  if (!ctx) {
    return (
      <div className="flex flex-col h-full bg-[#0d1117] items-center justify-center p-4 text-center">
        <span className="text-[10px] text-slate-600 font-mono">FPGA workspace not active.</span>
        <span className="text-[9px] text-slate-700 mt-1">Open an FPGA project to use this panel.</span>
      </div>
    );
  }

  const { project, setProject, handleSave, handleRename } = ctx;

  if (!project) {
    return (
      <div className="flex flex-col h-full bg-[#0d1117] items-center justify-center p-4 text-center">
        <span className="text-[10px] text-slate-600 font-mono">No active project.</span>
      </div>
    );
  }

  const activeFile = project.activeFilePath;

  // ── Dynamic folder and file grouping ─────────────────────────────────────
  const DEFAULT_FOLDERS = ['hdl', 'testbench', 'constraints', 'waveforms', 'logs', 'reports'];
  
  const dynamicFolders = useMemo(() => {
    const folderSet = new Set<string>(DEFAULT_FOLDERS);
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
    } else {
      Object.keys(project.files).forEach(path => {
        if (path.includes('/')) {
          folderSet.add(path.split('/')[0]);
        }
      });
    }
    return Array.from(folderSet);
  }, [model, project.files]);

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
    } else {
      Object.entries(project.files).forEach(([path, file]) => {
        if (path.includes('/')) {
          const folder = path.split('/')[0];
          if (!groups[folder]) {
            groups[folder] = [];
          }
          groups[folder].push(file as HDLFile);
        } else {
          roots.push(file as HDLFile);
        }
      });
    }

    return { filesByFolder: groups, rootFiles: roots };
  }, [model, project.files, dynamicFolders]);

  const toggleFolder = (folder: string) => {
    setExpandedFolders(prev => ({
      ...prev,
      [folder]: prev[folder] !== undefined ? !prev[folder] : false
    }));
  };

  // ── Open a file in the editor ───────────────────────────────────────────
  const openFile = (path: string) => {
    setProject(prev => {
      if (!prev) return prev;
      const openFilePaths = prev.openFilePaths.includes(path)
        ? prev.openFilePaths
        : [...prev.openFilePaths, path];
      return { ...prev, activeFilePath: path, openFilePaths };
    });
    setActivePerspective('hdl');
  };

  // ── Create a new file ───────────────────────────────────────────────────
  const createFile = (folder: string, rawName: string) => {
    let name = rawName.trim();
    if (!name.includes('.')) {
      if (folder === 'testbench') {
        if (!name.toLowerCase().includes('_tb')) {
          name += '_tb.v';
        } else {
          name += '.v';
        }
      } else if (folder === 'constraints') name += '.xdc';
      else name += '.v';
    }
    const path = folder ? `${folder}/${name}` : name;
    const ext = name.split('.').pop() ?? 'v';
    const isTestbench = name.includes('tb') || name.includes('_test') || folder === 'testbench';

    setProject(prev => {
      if (!prev) return prev;
      if (prev.files[path]) return prev; // already exists
      const newFile: HDLFile = {
        name,
        path,
        content: `\`timescale 1ns / 1ps\n\nmodule ${name.replace(/\..+$/, '')} ();\n\nendmodule\n`,
        language: (ext === 'xdc' || ext === 'pcf' ? ext : 'verilog') as any,
        isDirty: false,
        isTestbench,
      };
      return {
        ...prev,
        files: { ...prev.files, [path]: newFile },
        openFilePaths: [...prev.openFilePaths, path],
        activeFilePath: path,
      };
    });
    setAddingFileToFolder(null);
    setAddingFileAtRoot(false);
    setActivePerspective('hdl');
  };

  // ── Delete a file ───────────────────────────────────────────────────────
  const deleteFile = (filePath: string) => {
    setProject(prev => {
      if (!prev) return prev;
      const files = { ...prev.files };
      delete files[filePath];
      const openFilePaths = prev.openFilePaths.filter(p => p !== filePath);
      const activeFilePath = prev.activeFilePath === filePath
        ? (openFilePaths.at(-1) ?? null)
        : prev.activeFilePath;
      return { ...prev, files, openFilePaths, activeFilePath };
    });
    setContextMenu(null);
  };

  // ── Rename a file ───────────────────────────────────────────────────────
  const renameFile = (oldPath: string, newName: string) => {
    let name = newName.trim();
    if (!name.includes('.')) {
      const origExt = oldPath.split('.').pop();
      if (origExt) name += `.${origExt}`;
    }
    const parts = oldPath.split('/');
    parts[parts.length - 1] = name;
    const newPath = parts.join('/');

    setProject(prev => {
      if (!prev) return prev;
      const oldFile = prev.files[oldPath];
      if (!oldFile) return prev;
      const files = { ...prev.files };
      delete files[oldPath];
      files[newPath] = { ...oldFile, name, path: newPath };
      const openFilePaths = prev.openFilePaths.map(p => (p === oldPath ? newPath : p));
      const activeFilePath = prev.activeFilePath === oldPath ? newPath : prev.activeFilePath;
      return { ...prev, files, openFilePaths, activeFilePath };
    });
    setRenamingFile(null);
    setContextMenu(null);
  };

  // ── Move a file ─────────────────────────────────────────────────────────
  const moveFile = (oldPath: string, targetFolder: string) => {
    setProject(prev => {
      if (!prev) return prev;
      const file = prev.files[oldPath];
      if (!file) return prev;
      const name = oldPath.split('/').pop() || oldPath;
      const newPath = targetFolder ? `${targetFolder}/${name}` : name;
      if (prev.files[newPath]) return prev; // Avoid overwriting
      const files = { ...prev.files };
      delete files[oldPath];
      files[newPath] = { ...file, path: newPath };
      const openFilePaths = prev.openFilePaths.map(p => p === oldPath ? newPath : p);
      const activeFilePath = prev.activeFilePath === oldPath ? newPath : prev.activeFilePath;
      return { ...prev, files, openFilePaths, activeFilePath };
    });
    setContextMenu(null);
  };

  // ── Copy a file ─────────────────────────────────────────────────────────
  const copyFile = (filePath: string) => {
    setProject(prev => {
      if (!prev) return prev;
      const original = prev.files[filePath];
      if (!original) return prev;
      const ext = filePath.split('.').pop() || 'v';
      const pathWithoutExt = filePath.includes('.') ? filePath.substring(0, filePath.lastIndexOf('.')) : filePath;
      const copyPath = `${pathWithoutExt}_copy.${ext}`;
      const copyName = copyPath.split('/').pop() || copyPath;
      
      const copyFileObj: HDLFile = {
        ...original,
        name: copyName,
        path: copyPath,
        isDirty: false
      };
      return {
        ...prev,
        files: { ...prev.files, [copyPath]: copyFileObj },
        openFilePaths: [...prev.openFilePaths, copyPath],
        activeFilePath: copyPath
      };
    });
    setContextMenu(null);
  };

  // ── Export a file ───────────────────────────────────────────────────────
  const exportFile = (filePath: string) => {
    const file = project.files[filePath];
    if (!file) return;
    const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setContextMenu(null);
  };

  // ── Import a file ───────────────────────────────────────────────────────
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleImportFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = event.target.files;
    if (!fileList || fileList.length === 0) return;
    const file = fileList[0];
    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result as string || '';
      const name = file.name;
      const ext = name.split('.').pop() || 'v';
      let folder = 'hdl';
      if (ext === 'xdc' || ext === 'pcf') folder = 'constraints';
      else if (name.includes('tb') || name.includes('_test')) folder = 'testbench';
      
      const path = folder ? `${folder}/${name}` : name;
      
      setProject(prev => {
        if (!prev) return prev;
        const newFile: HDLFile = {
          name,
          path,
          content,
          language: (ext === 'xdc' || ext === 'pcf' ? ext : 'verilog') as any,
          isDirty: false,
          isTestbench: folder === 'testbench'
        };
        return {
          ...prev,
          files: { ...prev.files, [path]: newFile },
          openFilePaths: [...prev.openFilePaths, path],
          activeFilePath: path
        };
      });
    };
    reader.readAsText(file);
    if (event.target) event.target.value = ''; // Reset input
  };

  const onNewProject = (proj: FPGAProject) => {
    setProject(proj);
    setProjectName(proj.name);
    setActivePerspective('hdl');
  };

  const FOLDER_LABELS: Record<string, string> = {
    hdl: 'Sources',
    testbench: 'Testbenches',
    constraints: 'Constraints',
    waveforms: 'Waveforms',
    logs: 'Simulation Logs',
    reports: 'Reports'
  };

  return (
    <>
      <div className="flex flex-col h-full bg-[#0d1117] select-none text-[11px]">

        {/* Explorer header */}
        <div className="flex items-center justify-between px-3 h-8 border-b border-[#21262d] shrink-0">
          <span className="text-[9px] font-bold uppercase tracking-[0.15em] text-slate-500">Explorer</span>
          <div className="flex items-center gap-0.5">
            <button
              onClick={() => setNewProjectOpen(true)}
              title="New Project"
              className="p-1 rounded text-slate-600 hover:text-cyan-400 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <FolderPlus size={12} />
            </button>
            <button
              onClick={handleSave}
              title="Save Project"
              className="p-1 rounded text-slate-600 hover:text-emerald-400 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Save size={12} />
            </button>
            <button
              onClick={() => setAddingFileAtRoot(true)}
              title="New Root File"
              className="p-1 rounded text-slate-600 hover:text-cyan-400 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <FilePlus2 size={12} />
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              title="Import Local File"
              className="p-1 rounded text-slate-600 hover:text-cyan-400 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Upload size={12} />
            </button>
          </div>
        </div>

        {/* Project name row */}
        <div className="px-3 py-2 border-b border-[#21262d] shrink-0">
          {renamingProject ? (
            <RenameInput
              initial={project.name}
              onConfirm={name => { handleRename(name); setRenamingProject(false); }}
              onCancel={() => setRenamingProject(false)}
            />
          ) : (
            <div className="flex items-center gap-1.5 group">
              <FolderOpen size={13} className="text-amber-400 shrink-0" />
              <span className="text-white font-semibold truncate flex-1">{project.name}</span>
              <button
                onClick={() => setRenamingProject(true)}
                title="Rename project"
                className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 rounded text-slate-600 hover:text-slate-300 cursor-pointer"
              >
                <Edit3 size={10} />
              </button>
            </div>
          )}
          <div className="text-[9px] text-slate-600 font-mono pl-5 mt-0.5 uppercase">
            {project.boardId}
          </div>
        </div>

        {/* Files tree */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden py-1">

          {/* Directory groups */}
          {dynamicFolders.map(folder => {
            const isExpanded = !!expandedFolders[folder];
            const folderFiles = filesByFolder[folder] || [];

            return (
              <div key={folder} className="mb-1">
                <div className="w-full flex items-center gap-1.5 px-3 py-0.5 group hover:bg-slate-800/40 transition-colors">
                  <button
                    className="flex items-center text-slate-400 hover:text-slate-300 cursor-pointer"
                    onClick={() => toggleFolder(folder)}
                  >
                    {isExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                  </button>
                  <Folder size={12} className="text-amber-400/70" />
                  <span className="text-[10px] font-semibold text-slate-400">
                    {FOLDER_LABELS[folder] || folder.charAt(0).toUpperCase() + folder.slice(1)}
                  </span>
                  <span className="text-[9px] text-slate-600 ml-1">({folderFiles.length})</span>
                  
                  {/* Create file in folder button on hover */}
                  <button
                    onClick={() => { setAddingFileToFolder(folder); setExpandedFolders(prev => ({ ...prev, [folder]: true })); }}
                    title={`Add File to ${folder}/`}
                    className="opacity-0 group-hover:opacity-100 ml-auto p-0.5 rounded text-slate-500 hover:text-cyan-400 cursor-pointer transition-opacity"
                  >
                    <FilePlus2 size={10} />
                  </button>
                </div>

                {isExpanded && (
                  <div className="mt-0.5">
                    {folderFiles.map(file => (
                      <div key={file.path}>
                        {renamingFile === file.path ? (
                          <InlineInput
                            placeholder={file.name}
                            onConfirm={name => renameFile(file.path, name)}
                            onCancel={() => setRenamingFile(null)}
                          />
                        ) : (
                          <div
                            className={`flex items-center gap-1.5 pl-6 pr-2 py-0.5 cursor-pointer group rounded-sm transition-colors ${
                              activeFile === file.path
                                ? 'bg-[#1f2d3d] text-white'
                                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                            }`}
                            onClick={() => openFile(file.path)}
                            onContextMenu={e => {
                              e.preventDefault();
                              setContextMenu({ filePath: file.path, x: e.clientX, y: e.clientY });
                            }}
                          >
                            {fileIcon(file.name)}
                            <span className="flex-1 truncate font-mono">{file.name}</span>
                            {file.isDirty && <span className="text-amber-400 text-[8px]">●</span>}
                            {file.isTestbench && (
                              <span className="text-[8px] text-purple-400/80 font-mono">tb</span>
                            )}
                            <button
                              className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-600 hover:text-slate-300 cursor-pointer transition-opacity"
                              onClick={e => { e.stopPropagation(); setContextMenu({ filePath: file.path, x: e.clientX, y: e.clientY }); }}
                            >
                              <MoreHorizontal size={10} />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}

                    {addingFileToFolder === folder && (
                      <InlineInput
                        onConfirm={name => createFile(folder, name)}
                        onCancel={() => setAddingFileToFolder(null)}
                      />
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* Root-level files section */}
          {rootFiles.length > 0 && (
            <div className="mt-2 pt-2 border-t border-[#21262d]">
              <div className="px-3 py-0.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                Root Files
              </div>
              {rootFiles.map(file => (
                <div key={file.path}>
                  {renamingFile === file.path ? (
                    <InlineInput
                      placeholder={file.name}
                      onConfirm={name => renameFile(file.path, name)}
                      onCancel={() => setRenamingFile(null)}
                    />
                  ) : (
                    <div
                      className={`flex items-center gap-1.5 pl-6 pr-2 py-0.5 cursor-pointer group rounded-sm transition-colors ${
                        activeFile === file.path
                          ? 'bg-[#1f2d3d] text-white'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                      }`}
                      onClick={() => openFile(file.path)}
                      onContextMenu={e => {
                        e.preventDefault();
                        setContextMenu({ filePath: file.path, x: e.clientX, y: e.clientY });
                      }}
                    >
                      {fileIcon(file.name)}
                      <span className="flex-1 truncate font-mono">{file.name}</span>
                      {file.isDirty && <span className="text-amber-400 text-[8px]">●</span>}
                      <button
                        className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-slate-600 hover:text-slate-300 cursor-pointer transition-opacity"
                        onClick={e => { e.stopPropagation(); setContextMenu({ filePath: file.path, x: e.clientX, y: e.clientY }); }}
                      >
                        <MoreHorizontal size={10} />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {addingFileAtRoot && (
            <InlineInput
              onConfirm={name => createFile('', name)}
              onCancel={() => setAddingFileAtRoot(false)}
            />
          )}

        </div>

        {/* Board info footer */}
        <div className="border-t border-[#21262d] px-3 py-2 shrink-0">
          <div className="text-[9px] text-slate-600 font-mono uppercase tracking-wider">Project</div>
          <div className="text-[10px] text-slate-400 font-mono truncate">{project.id.slice(0, 8)}…</div>
        </div>
      </div>

      {/* Context menu */}
      {contextMenu && (
        <div
          className="fixed z-[300] bg-[#161b22] border border-[#30363d] rounded-md shadow-xl py-1 min-w-[160px]"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onMouseLeave={() => setContextMenu(null)}
        >
          <button
            className="w-full flex items-center gap-2 px-3 py-1.5 text-[11px] text-slate-300 hover:bg-slate-700/60 hover:text-white cursor-pointer transition-colors"
            onClick={() => { setRenamingFile(contextMenu.filePath); setContextMenu(null); }}
          >
            <Edit3 size={11} /> Rename
          </button>
          <button
            className="w-full flex items-center gap-2 px-3 py-1.5 text-[11px] text-slate-300 hover:bg-slate-700/60 hover:text-white cursor-pointer transition-colors"
            onClick={() => { copyFile(contextMenu.filePath); }}
          >
            <Copy size={11} /> Duplicate / Copy
          </button>
          <button
            className="w-full flex items-center gap-2 px-3 py-1.5 text-[11px] text-slate-300 hover:bg-slate-700/60 hover:text-white cursor-pointer transition-colors"
            onClick={() => { exportFile(contextMenu.filePath); }}
          >
            <Download size={11} /> Export / Download
          </button>

          <div className="border-t border-[#30363d] my-1"></div>

          <div className="px-3 py-1 text-[8px] font-bold uppercase text-slate-500">Move to Folder</div>
          <button
            className="w-full flex items-center gap-2 pl-6 pr-3 py-1 text-[10px] text-slate-400 hover:bg-slate-700/60 hover:text-white cursor-pointer transition-colors"
            onClick={() => moveFile(contextMenu.filePath, 'hdl')}
          >
            Sources (hdl/)
          </button>
          <button
            className="w-full flex items-center gap-2 pl-6 pr-3 py-1 text-[10px] text-slate-400 hover:bg-slate-700/60 hover:text-white cursor-pointer transition-colors"
            onClick={() => moveFile(contextMenu.filePath, 'testbench')}
          >
            Testbenches (testbench/)
          </button>
          <button
            className="w-full flex items-center gap-2 pl-6 pr-3 py-1 text-[10px] text-slate-400 hover:bg-slate-700/60 hover:text-white cursor-pointer transition-colors"
            onClick={() => moveFile(contextMenu.filePath, 'constraints')}
          >
            Constraints (constraints/)
          </button>

          <div className="border-t border-[#30363d] my-1"></div>

          <button
            className="w-full flex items-center gap-2 px-3 py-1.5 text-[11px] text-red-400 hover:bg-red-500/10 hover:text-red-300 cursor-pointer transition-colors"
            onClick={() => deleteFile(contextMenu.filePath)}
          >
            <Trash2 size={11} /> Delete
          </button>
        </div>
      )}

      {/* Hidden file input for import */}
      <input
        type="file"
        ref={fileInputRef}
        style={{ display: 'none' }}
        onChange={handleImportFile}
        accept=".v,.sv,.xdc,.pcf,.vcd,.log,.txt"
      />

      {/* Project Manager dialog */}
      <ProjectManagerModal
        isOpen={newProjectOpen}
        onClose={() => setNewProjectOpen(false)}
        currentProject={project}
        onProjectLoaded={onNewProject}
      />
    </>
  );
};

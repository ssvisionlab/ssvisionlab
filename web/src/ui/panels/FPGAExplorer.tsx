import React, { useState } from 'react';
import {
  FolderOpen, FilePlus2, Folder, FileCode, FileText,
  ChevronRight, ChevronDown, MoreHorizontal, Save,
  Trash2, Edit3, FolderPlus, X, Check
} from 'lucide-react';

import { useFPGAContextSafe } from '../workspaces/fpga/FPGAWorkbenchContext';
import { NewProjectDialog } from '../dialogs/NewProjectDialog';
import { HDLFile, FPGAProject } from './FPGAPlatform/types';
import { useProjectStore } from '../../core/state/useProjectStore';
import { usePerspectiveStore } from '../../core/state/usePerspectiveStore';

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
  const [filesExpanded, setFilesExpanded] = useState(true);
  const [addingFile, setAddingFile] = useState(false);
  const [renamingProject, setRenamingProject] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ filePath: string; x: number; y: number } | null>(null);
  const [renamingFile, setRenamingFile] = useState<string | null>(null);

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

  const files = Object.values(project.files);
  const activeFile = project.activeFilePath;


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
  const createFile = (rawName: string) => {
    let name = rawName.trim();
    if (!name.includes('.')) name += '.v';
    const path = `hdl/${name}`;
    const ext = name.split('.').pop() ?? 'v';
    const isTestbench = name.includes('tb') || name.includes('_test');

    setProject(prev => {
      if (!prev) return prev;
      const targetLower = path.toLowerCase();
      if (Object.keys(prev.files).some((existing) => existing.toLowerCase() === targetLower)) {
        return prev; // already exists
      }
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
    setAddingFile(false);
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
    if (!name.includes('.')) name += '.v';
    const newPath = `hdl/${name}`;
    setProject(prev => {
      if (!prev) return prev;
      const oldFile = prev.files[oldPath];
      if (!oldFile) return prev;
      if (newPath !== oldPath) {
        const targetLower = newPath.toLowerCase();
        if (
          Object.keys(prev.files).some(
            (existing) => existing !== oldPath && existing.toLowerCase() === targetLower
          )
        ) {
          return prev;
        }
      }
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

  const onNewProject = (proj: FPGAProject) => {
    setProject(proj);
    setProjectName(proj.name);
    setActivePerspective('hdl');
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
              onClick={() => setAddingFile(true)}
              title="New File"
              className="p-1 rounded text-slate-600 hover:text-cyan-400 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <FilePlus2 size={12} />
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

          {/* HDL Sources group */}
          <button
            className="w-full flex items-center gap-1.5 px-3 py-0.5 text-slate-400 hover:text-slate-300 hover:bg-slate-800/40 transition-colors cursor-pointer"
            onClick={() => setFilesExpanded(p => !p)}
          >
            {filesExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
            <Folder size={12} className="text-amber-400/70" />
            <span className="text-[10px] font-semibold">Sources</span>
            <span className="ml-auto text-[9px] text-slate-600">{files.length}</span>
          </button>

          {filesExpanded && (
            <>
              {files.map(file => (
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

              {addingFile && (
                <InlineInput
                  onConfirm={createFile}
                  onCancel={() => setAddingFile(false)}
                />
              )}
            </>
          )}

          {/* Constraints group (XDC/PCF files) */}
          {files.some(f => f.path.endsWith('.xdc') || f.path.endsWith('.pcf')) && (
            <div className="mt-1">
              <div className="flex items-center gap-1.5 px-3 py-0.5 text-slate-400">
                <ChevronDown size={11} />
                <Folder size={12} className="text-amber-400/70" />
                <span className="text-[10px] font-semibold">Constraints</span>
              </div>
              {files
                .filter(f => f.path.endsWith('.xdc') || f.path.endsWith('.pcf'))
                .map(file => (
                  <div
                    key={file.path}
                    className={`flex items-center gap-1.5 pl-6 pr-2 py-0.5 cursor-pointer rounded-sm transition-colors ${
                      activeFile === file.path
                        ? 'bg-[#1f2d3d] text-white'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                    }`}
                    onClick={() => openFile(file.path)}
                  >
                    {fileIcon(file.name)}
                    <span className="flex-1 truncate font-mono">{file.name}</span>
                  </div>
                ))}
            </div>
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
          className="fixed z-[300] bg-[#161b22] border border-[#30363d] rounded-md shadow-xl py-1 min-w-[140px]"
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
            className="w-full flex items-center gap-2 px-3 py-1.5 text-[11px] text-red-400 hover:bg-red-500/10 hover:text-red-300 cursor-pointer transition-colors"
            onClick={() => deleteFile(contextMenu.filePath)}
          >
            <Trash2 size={11} /> Delete
          </button>
        </div>
      )}

      {/* New Project dialog */}
      <NewProjectDialog
        isOpen={newProjectOpen}
        onClose={() => setNewProjectOpen(false)}
        onConfirm={onNewProject}
      />
    </>
  );
};

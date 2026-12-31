import React, { useState } from 'react';
import {
  Folder,
  FolderOpen,
  FileCode,
  File,
  Plus,
  Trash2,
  ChevronDown,
  ChevronRight,
  Cpu,
  X,
  Check
} from 'lucide-react';
import { EmbeddedProject, EmbeddedFile } from './types';

interface ProjectTreeProps {
  project: EmbeddedProject;
  deviceName: string;
  onSelectFile: (path: string) => void;
  onCreateFile: (path: string, content: string) => void;
  onDeleteFile: (path: string) => void;
  onClose?: () => void;
}

const SUPPORTED_FOLDERS = [
  'src',
  'include',
  'drivers',
  'libraries',
  'build',
  'flash',
  'logs',
  'generated',
  'settings'
];

export const ProjectTree: React.FC<ProjectTreeProps> = ({
  project,
  deviceName,
  onSelectFile,
  onCreateFile,
  onDeleteFile,
  onClose
}) => {
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({
    src: true,
    include: true,
    drivers: true,
    libraries: true,
    settings: true
  });
  const [showAddModal, setShowAddModal] = useState<string | null>(null);
  const [newFileName, setNewFileName] = useState('');
  const [addFileError, setAddFileError] = useState<string | null>(null);
  const [pendingDeletePath, setPendingDeletePath] = useState<string | null>(null);

  const toggleFolder = (folder: string) => {
    setExpandedFolders(prev => ({ ...prev, [folder]: !prev[folder] }));
  };

  const filesByFolder = React.useMemo(() => {
    const groups: Record<string, EmbeddedFile[]> = {};
    SUPPORTED_FOLDERS.forEach(f => { groups[f] = []; });

    Object.entries(project.files).forEach(([path, file]) => {
      const folder = path.split('/')[0];
      if (groups[folder]) groups[folder].push(file);
      else groups.src.push(file);
    });

    return groups;
  }, [project.files]);

  const handleCreateFile = (folder: string) => {
    if (!newFileName.trim()) return;

    let extension = '.c';
    if (folder === 'include') extension = '.h';
    else if (folder === 'settings') extension = '.json';
    else if (folder === 'build') extension = '.makefile';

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
    if (folder === 'src' || folder === 'drivers' || folder === 'libraries') {
      defaultContent = `// Module: ${cleanName}\n#include "main.h"\n\nvoid ${cleanName.replace(/\.(c|cpp)$/, '')}_init(void) {\n    // Init\n}\n`;
    } else if (folder === 'include') {
      const macroGuard = `__${cleanName.replace(/\.h$/, '').toUpperCase()}_H__`;
      defaultContent = `#ifndef ${macroGuard}\n#define ${macroGuard}\n\nvoid ${cleanName.replace(/\.h$/, '')}_init(void);\n\n#endif\n`;
    } else if (folder === 'settings') {
      defaultContent = `{\n  "name": "${cleanName.replace(/\.json$/, '')}"\n}\n`;
    }

    onCreateFile(path, defaultContent);
    setNewFileName('');
    setShowAddModal(null);
  };

  return (
    <div className="flex flex-col h-full w-full md:w-56 bg-[#05080f] border-r border-slate-800 text-slate-300 select-none shrink-0" id="embedded-project-tree">
      <div className="h-10 sm:h-9 flex items-center justify-between px-3 border-b border-slate-800 bg-[#020408] shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Cpu size={14} className="text-amber-400 shrink-0" />
          <span className="font-bold text-[11px] uppercase tracking-wider text-slate-200 truncate" title={deviceName}>
            {deviceName.split(' ')[0] || 'Files'}
          </span>
        </div>
        {onClose && (
          <button
            onClick={onClose}
            className="md:hidden p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white bg-transparent border-none cursor-pointer"
            aria-label="Close files"
          >
            <X size={14} />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto py-2 px-1.5 space-y-0.5 scrollbar-thin">
        {SUPPORTED_FOLDERS.map(folder => {
          const isExpanded = expandedFolders[folder];
          const files = filesByFolder[folder] || [];

          return (
            <div key={folder} className="flex flex-col">
              <div
                className="flex items-center justify-between group px-1.5 py-1.5 rounded hover:bg-slate-800/50 cursor-pointer"
                onClick={() => toggleFolder(folder)}
              >
                <div className="flex items-center gap-1.5 text-xs text-slate-300 min-w-0">
                  {isExpanded ? <ChevronDown size={13} className="text-slate-500 shrink-0" /> : <ChevronRight size={13} className="text-slate-500 shrink-0" />}
                  {isExpanded ? (
                    <FolderOpen size={14} className="text-amber-500 shrink-0" />
                  ) : (
                    <Folder size={14} className="text-amber-500 shrink-0" />
                  )}
                  <span className="font-semibold truncate">{folder}</span>
                  <span className="text-[10px] text-slate-500 tabular-nums">{files.length}</span>
                </div>

                {['src', 'include', 'drivers', 'libraries'].includes(folder) && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowAddModal(folder);
                    }}
                    title={`New file in ${folder}`}
                    aria-label={`New file in ${folder}`}
                    className="p-1 hover:bg-slate-700 hover:text-white rounded text-slate-400 opacity-70 md:opacity-0 md:group-hover:opacity-100 transition-opacity bg-transparent border-none cursor-pointer"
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
                      addFileError ? 'border-rose-500/70 focus:border-rose-400' : 'border-slate-700 focus:border-amber-500'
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
                  <div className="flex justify-end gap-1">
                    <button
                      onClick={() => setShowAddModal(null)}
                      aria-label="Cancel"
                      className="p-1 rounded hover:bg-slate-800 text-slate-400 bg-transparent border-none cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                    <button
                      onClick={() => handleCreateFile(folder)}
                      aria-label="Create"
                      className="px-2 py-1 text-[11px] rounded bg-amber-600 hover:bg-amber-500 text-white font-bold border-none cursor-pointer flex items-center gap-1"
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
                    files.map(file => {
                      const isActive = project.activeFilePath === file.path;
                      const fileExt = file.name.split('.').pop();
                      const confirming = pendingDeletePath === file.path;

                      return (
                        <div
                          key={file.path}
                          className={`flex items-center justify-between group px-2 py-1.5 rounded cursor-pointer transition-colors ${
                            isActive
                              ? 'bg-amber-500/20 text-amber-300 font-semibold'
                              : 'hover:bg-slate-800/60 text-slate-400 hover:text-slate-200'
                          }`}
                          onClick={() => {
                            setPendingDeletePath(null);
                            onSelectFile(file.path);
                          }}
                        >
                          <div className="flex items-center gap-1.5 text-xs truncate flex-1 min-w-0">
                            {fileExt === 'h' ? (
                              <FileCode size={13} className="text-teal-400 shrink-0" />
                            ) : fileExt === 'c' || fileExt === 'cpp' ? (
                              <FileCode size={13} className="text-amber-400 shrink-0" />
                            ) : (
                              <File size={13} className="text-slate-400 shrink-0" />
                            )}
                            <span className="truncate flex-1">{file.name}</span>
                            {file.isDirty && (
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" title="Modified" />
                            )}
                          </div>

                          {file.name !== 'main.c' && file.name !== 'main.h' && (
                            confirming ? (
                              <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                                <button
                                  onClick={() => {
                                    onDeleteFile(file.path);
                                    setPendingDeletePath(null);
                                  }}
                                  aria-label="Confirm delete"
                                  className="p-1 rounded bg-rose-600/80 text-white border-none cursor-pointer"
                                >
                                  <Check size={11} />
                                </button>
                                <button
                                  onClick={() => setPendingDeletePath(null)}
                                  aria-label="Cancel delete"
                                  className="p-1 rounded bg-slate-800 text-slate-300 border-none cursor-pointer"
                                >
                                  <X size={11} />
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPendingDeletePath(file.path);
                                }}
                                aria-label={`Delete ${file.name}`}
                                className="p-1 rounded opacity-60 md:opacity-0 md:group-hover:opacity-100 transition-opacity bg-transparent border-none cursor-pointer hover:bg-slate-800 text-rose-400"
                              >
                                <Trash2 size={12} />
                              </button>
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

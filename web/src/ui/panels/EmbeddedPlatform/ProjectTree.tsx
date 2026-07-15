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
  Cpu
} from 'lucide-react';
import { EmbeddedProject, EmbeddedFile } from './types';

interface ProjectTreeProps {
  project: EmbeddedProject;
  deviceName: string;
  onSelectFile: (path: string) => void;
  onCreateFile: (path: string, content: string) => void;
  onDeleteFile: (path: string) => void;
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
  onDeleteFile
}) => {
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({
    'src': true,
    'include': true,
    'drivers': true,
    'libraries': true,
    'settings': true
  });
  const [showAddModal, setShowAddModal] = useState<string | null>(null);
  const [newFileName, setNewFileName] = useState('');

  const toggleFolder = (folder: string) => {
    setExpandedFolders(prev => ({ ...prev, [folder]: !prev[folder] }));
  };

  // Group files into standardized folders
  const filesByFolder = React.useMemo(() => {
    const groups: Record<string, EmbeddedFile[]> = {};
    SUPPORTED_FOLDERS.forEach(f => { groups[f] = []; });

    Object.entries(project.files).forEach(([path, file]) => {
      const parts = path.split('/');
      const folder = parts[0];
      if (groups[folder]) {
        groups[folder].push(file as EmbeddedFile);
      } else {
        if (!groups['src']) groups['src'] = [];
        groups['src'].push(file as EmbeddedFile);
      }
    });

    return groups;
  }, [project.files]);

  const handleCreateFile = (folder: string) => {
    if (!newFileName.trim()) return;
    
    let extension = '.c';
    if (folder === 'include') {
      extension = '.h';
    } else if (folder === 'settings') {
      extension = '.json';
    } else if (folder === 'build') {
      extension = '.makefile';
    }

    const cleanName = newFileName.trim().endsWith(extension) 
      ? newFileName.trim() 
      : `${newFileName.trim()}${extension}`;

    const path = `${folder}/${cleanName}`;
    
    let defaultContent = '';
    if (folder === 'src' || folder === 'drivers' || folder === 'libraries') {
      defaultContent = `// Embedded System Module: ${cleanName}\n#include "main.h"\n\nvoid ${cleanName.replace(/\.(c|cpp)$/, '')}_init(void) {\n    // Initialize peripheral\n}\n`;
    } else if (folder === 'include') {
      const macroGuard = `__${cleanName.replace(/\.h$/, '').toUpperCase()}_H__`;
      defaultContent = `#ifndef ${macroGuard}\n#define ${macroGuard}\n\n// Module Prototypes\nvoid ${cleanName.replace(/\.h$/, '')}_init(void);\n\n#endif // ${macroGuard}\n`;
    } else if (folder === 'settings') {
      defaultContent = `{\n  "name": "${cleanName.replace(/\.json$/, '')}"\n}\n`;
    }

    onCreateFile(path, defaultContent);
    setNewFileName('');
    setShowAddModal(null);
  };

  return (
    <div className="flex flex-col h-full bg-[#05080f] border-r border-slate-800 text-slate-300 w-full select-none" id="embedded-project-tree">
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800 bg-[#020408] shrink-0">
        <div className="flex items-center gap-1.5">
          <Cpu size={14} className="text-amber-400" />
          <span className="font-extrabold text-[10px] uppercase tracking-wider text-slate-200">Embedded Manager</span>
        </div>
        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 font-bold border border-amber-400/20 truncate max-w-[100px]" title={deviceName}>
          {deviceName.split(' ')[0] || 'MCU'}
        </span>
      </div>

      {/* Directory List */}
      <div className="flex-1 overflow-y-auto py-2 px-1 space-y-1 scrollbar-thin">
        {SUPPORTED_FOLDERS.map(folder => {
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
                  {isExpanded ? <ChevronDown size={14} className="text-slate-500" /> : <ChevronRight size={14} className="text-slate-500" />}
                  {isExpanded ? (
                    <FolderOpen size={14} className="text-amber-500 fill-amber-500/10" />
                  ) : (
                    <Folder size={14} className="text-amber-500 fill-amber-500/5" />
                  )}
                  <span className="font-semibold">{folder}/</span>
                  <span className="text-[10px] text-slate-500">({files.length})</span>
                </div>

                {/* Add file button on hover */}
                {['src', 'include', 'drivers', 'libraries'].includes(folder) && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowAddModal(folder);
                    }}
                    className="p-0.5 hover:bg-slate-700 hover:text-white rounded text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity bg-transparent border-none cursor-pointer"
                  >
                    <Plus size={12} />
                  </button>
                )}
              </div>

              {/* Add file modal/inline input */}
              {showAddModal === folder && (
                <div className="p-2 m-1 rounded bg-[#0b0f19] border border-slate-800 flex flex-col gap-1.5">
                  <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Add to {folder}/</span>
                  <input
                    type="text"
                    value={newFileName}
                    onChange={(e) => setNewFileName(e.target.value)}
                    placeholder="filename"
                    className="w-full px-2 py-1 text-xs bg-slate-900 border border-slate-700 rounded text-slate-100 outline-none focus:border-amber-500"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCreateFile(folder);
                      if (e.key === 'Escape') setShowAddModal(null);
                    }}
                    autoFocus
                  />
                  <div className="flex justify-end gap-1.5">
                    <button 
                      onClick={() => setShowAddModal(null)}
                      className="px-2 py-0.5 text-[10px] rounded hover:bg-slate-800 text-slate-400 bg-transparent border-none cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button 
                      onClick={() => handleCreateFile(folder)}
                      className="px-2 py-0.5 text-[10px] rounded bg-amber-600 hover:bg-amber-500 text-white font-bold border-none cursor-pointer"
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
                    <span className="text-[10px] text-slate-600 italic py-0.5 pl-5">Empty folder</span>
                  ) : (
                    files.map(file => {
                      const isActive = project.activeFilePath === file.path;
                      const fileExt = file.name.split('.').pop();
                      
                      return (
                        <div
                          key={file.path}
                          className={`flex items-center justify-between group px-1.5 py-1 rounded cursor-pointer transition-colors ${isActive ? 'bg-amber-600 text-white font-bold' : 'hover:bg-slate-800 text-slate-400 hover:text-slate-200'}`}
                          onClick={() => onSelectFile(file.path)}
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
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse shrink-0 mr-1" title="Modified/Dirty" />
                            )}
                          </div>

                          {/* Delete button (prevent deleting key files to avoid complete blank states) */}
                          {file.name !== 'main.c' && file.name !== 'main.h' && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                if (confirm(`Are you sure you want to delete ${file.name}?`)) {
                                  onDeleteFile(file.path);
                                }
                              }}
                              className={`p-0.5 rounded opacity-0 group-hover:opacity-100 transition-opacity bg-transparent border-none cursor-pointer ${isActive ? 'hover:bg-amber-700 text-white' : 'hover:bg-slate-800 text-rose-400'}`}
                            >
                              <Trash2 size={11} />
                            </button>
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

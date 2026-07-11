import React, { useState, useRef, useEffect } from 'react';
import { X, Upload, Download, Cloud, Share2, AlertCircle, CheckCircle, FileJson, Code, LayoutGrid, Activity, Cpu } from 'lucide-react';
import { Workspace } from '../../editor/workspace/Workspace';
import { ProjectSerializer, ProjectData } from '../../editor/workspace/ProjectSerializer';
import { useWorkspaceManager, WorkspaceType } from '../../core/services/WorkspaceContext';

interface SaveLoadDialogProps {
  readonly workspace: Workspace;
  readonly isOpen: boolean;
  readonly mode: 'save' | 'load' | 'new';
  readonly onClose: () => void;
  readonly onUpdate: () => void;
  readonly projectName: string;
  readonly onProjectNameChange: (name: string) => void;
}

export const SaveLoadDialog: React.FC<SaveLoadDialogProps> = ({
  workspace,
  isOpen,
  mode,
  onClose,
  onUpdate,
  projectName: initialProjectName,
  onProjectNameChange
}) => {
  const { activeWorkspace, setWorkspace } = useWorkspaceManager();
  const [selectedNewWorkspace, setSelectedNewWorkspace] = useState<WorkspaceType>('schematic');

  useEffect(() => {
    if (isOpen) {
      setSelectedNewWorkspace(activeWorkspace);
    }
  }, [isOpen, activeWorkspace]);

  const [activeTab, setActiveTab] = useState<'local' | 'cloud' | 'gist' | 'share'>(() => {
    if (mode === 'save') return 'local';
    if (mode === 'load') return 'local';
    return 'local';
  });

  // Save States
  const [projectName, setProjectName] = useState(initialProjectName);
  const [projectDesc, setProjectDesc] = useState('An electronic simulation circuit designed in SSVisionLab.');

  useEffect(() => {
    if (isOpen) {
      setProjectName(initialProjectName);
    }
  }, [isOpen, initialProjectName]);

  // Load States
  const [dragActive, setDragActive] = useState(false);
  const [loadedFile, setLoadedFile] = useState<File | null>(null);
  const [parsedProject, setParsedProject] = useState<ProjectData | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Share States
  const [shareUrl, setShareUrl] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  // Drag Handlers
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const processFile = (file: File) => {
    if (file.type !== 'application/json' && !file.name.endsWith('.json')) {
      setErrorMsg('Invalid file type. Please upload a .json file.');
      setLoadedFile(null);
      setParsedProject(null);
      return;
    }

    setLoadedFile(file);
    setErrorMsg(null);
    setSuccessMsg(null);

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string;
        const data = JSON.parse(text);
        if (!data.version || !data.components) {
          throw new Error('Missing standard SSVisionLab project properties.');
        }
        setParsedProject(data as ProjectData);
      } catch (err) {
        setErrorMsg(`Failed to parse file: ${(err as Error).message}`);
        setParsedProject(null);
      }
    };
    reader.readAsText(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  const triggerFileSelect = () => {
    fileInputRef.current?.click();
  };

  // Perform Actions
  const handleSaveLocal = () => {
    try {
      const jsonString = ProjectSerializer.serialize(workspace, projectName, projectDesc);
      const blob = new Blob([jsonString], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const cleanName = projectName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'project';
      link.download = `${cleanName}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      
      onProjectNameChange(projectName);
      setSuccessMsg('Project downloaded successfully!');
      setTimeout(() => {
        onClose();
        setSuccessMsg(null);
      }, 1000);
    } catch (err) {
      setErrorMsg(`Failed to save project: ${(err as Error).message}`);
    }
  };

  const handleLoadLocal = async () => {
    if (!parsedProject || !loadedFile) return;

    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const text = e.target?.result as string;
          const data = await ProjectSerializer.deserialize(workspace, text);
          if (data?.metadata?.name) {
            onProjectNameChange(data.metadata.name);
          }
          setSuccessMsg('Project loaded successfully!');
          onUpdate();
          setTimeout(() => {
            onClose();
            setSuccessMsg(null);
            setLoadedFile(null);
            setParsedProject(null);
          }, 1000);
        } catch (err) {
          setErrorMsg(`Failed to restore project: ${(err as Error).message}`);
        }
      };
      reader.readAsText(loadedFile);
    } catch (err) {
      setErrorMsg(`Failed to load file: ${(err as Error).message}`);
    }
  };

  const handleGenerateShareLink = () => {
    try {
      const jsonString = ProjectSerializer.serialize(workspace, projectName, projectDesc);
      // Compress/encode string safely in Base64
      const b64 = btoa(encodeURIComponent(jsonString));
      const origin = window.location.origin + window.location.pathname;
      const url = `${origin}#project=${b64}`;
      setShareUrl(url);
      onProjectNameChange(projectName);
      setSuccessMsg('Shareable link generated!');
    } catch (err) {
      setErrorMsg(`Failed to encode project: ${(err as Error).message}`);
    }
  };

  const handleCopyToClipboard = () => {
    navigator.clipboard.writeText(shareUrl);
    setSuccessMsg('Copied to clipboard!');
    setTimeout(() => setSuccessMsg(null), 2000);
  };

  return (
    <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center z-[100] animate-fade-in p-4">
      <div className="bg-[#0f1319] border border-[#1e293b] rounded-xl w-full max-w-lg shadow-2xl flex flex-col overflow-hidden text-slate-200">
        
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#1e293b] bg-[#0b0f19]">
          <h2 className="text-sm font-semibold tracking-wide uppercase flex items-center gap-2">
            {mode === 'save' && <Download className="w-4 h-4 text-cyan-400" />}
            {mode === 'load' && <Upload className="w-4 h-4 text-emerald-400" />}
            {mode === 'new' && <X className="w-4 h-4 text-red-400" />}
            {mode === 'save' && 'Save Project State'}
            {mode === 'load' && 'Open Workspace'}
            {mode === 'new' && 'Create New Project'}
          </h2>
          <button 
            onClick={onClose}
            className="text-slate-400 hover:text-white hover:bg-[#1e293b] p-1.5 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Specific Body */}
        {mode === 'new' ? (
          <div className="p-5 flex flex-col gap-4">
            <p className="text-xs text-slate-400 leading-relaxed">
              Are you sure you want to create a new project? This will reset the workspace canvas, clear all components, deselect all elements, and reset the camera. Any unsaved changes will be lost.
            </p>

            <div className="flex flex-col gap-2 mt-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">
                Select Initial Workspace Template:
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedNewWorkspace('schematic')}
                  className={`p-3 rounded-lg border text-center flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                    selectedNewWorkspace === 'schematic'
                      ? 'bg-cyan-950/40 border-cyan-500 text-cyan-400'
                      : 'bg-[#141922] border-[#1e293b] text-slate-400 hover:border-slate-750 hover:text-slate-200'
                  }`}
                >
                  <LayoutGrid className="w-5 h-5" />
                  <span className="text-[10px] font-bold">Schematic</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedNewWorkspace('logic_simulation')}
                  className={`p-3 rounded-lg border text-center flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                    selectedNewWorkspace === 'logic_simulation'
                      ? 'bg-emerald-950/40 border-emerald-500 text-emerald-400'
                      : 'bg-[#141922] border-[#1e293b] text-slate-400 hover:border-slate-750 hover:text-slate-200'
                  }`}
                >
                  <Activity className="w-5 h-5" />
                  <span className="text-[10px] font-bold">Logic Sim</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedNewWorkspace('fpga_development')}
                  className={`p-3 rounded-lg border text-center flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                    selectedNewWorkspace === 'fpga_development'
                      ? 'bg-rose-950/40 border-rose-500 text-rose-400'
                      : 'bg-[#141922] border-[#1e293b] text-slate-400 hover:border-slate-750 hover:text-slate-200'
                  }`}
                >
                  <Cpu className="w-5 h-5" />
                  <span className="text-[10px] font-bold">FPGA Dev</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 mt-2">
              <button
                onClick={onClose}
                className="px-4 py-2 bg-[#1e293b] text-xs font-medium rounded-lg hover:bg-slate-800 text-slate-300 transition-all cursor-pointer border-none"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  workspace.reset();
                  onProjectNameChange('Untitled Project');
                  setWorkspace(selectedNewWorkspace, workspace);
                  onUpdate();
                  onClose();
                }}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-xs font-semibold rounded-lg text-white transition-all shadow-md cursor-pointer border-none"
              >
                Yes, Reset Workspace
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Tabs Bar */}
            <div className="flex border-b border-[#1e293b] bg-[#0a0d14]">
              <button
                onClick={() => setActiveTab('local')}
                className={`flex-1 py-2.5 text-[11px] font-semibold tracking-wider uppercase border-b-2 transition-all flex items-center justify-center gap-1.5 ${
                  activeTab === 'local' 
                    ? 'border-cyan-500 text-cyan-400 bg-[#0f1319]' 
                    : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-[#141b27]'
                }`}
              >
                <FileJson className="w-3.5 h-3.5" />
                Local File
              </button>
              <button
                onClick={() => setActiveTab('share')}
                className={`flex-1 py-2.5 text-[11px] font-semibold tracking-wider uppercase border-b-2 transition-all flex items-center justify-center gap-1.5 ${
                  activeTab === 'share' 
                    ? 'border-cyan-500 text-cyan-400 bg-[#0f1319]' 
                    : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-[#141b27]'
                }`}
              >
                <Share2 className="w-3.5 h-3.5" />
                Share Link
              </button>
              <button
                onClick={() => setActiveTab('cloud')}
                className={`flex-1 py-2.5 text-[11px] font-semibold tracking-wider uppercase border-b-2 transition-all flex items-center justify-center gap-1.5 ${
                  activeTab === 'cloud' 
                    ? 'border-cyan-500 text-cyan-400 bg-[#0f1319]' 
                    : 'border-transparent text-slate-500 hover:text-slate-400 cursor-not-allowed hover:bg-[#141b27]'
                }`}
              >
                <Cloud className="w-3.5 h-3.5" />
                Cloud Sync
              </button>
              <button
                onClick={() => setActiveTab('gist')}
                className={`flex-1 py-2.5 text-[11px] font-semibold tracking-wider uppercase border-b-2 transition-all flex items-center justify-center gap-1.5 ${
                  activeTab === 'gist' 
                    ? 'border-cyan-500 text-cyan-400 bg-[#0f1319]' 
                    : 'border-transparent text-slate-500 hover:text-slate-400 cursor-not-allowed hover:bg-[#141b27]'
                }`}
              >
                <Code className="w-3.5 h-3.5" />
                Gists
              </button>
            </div>

            {/* Scrollable Form Content */}
            <div className="p-5 flex-1 max-h-[350px] overflow-y-auto flex flex-col gap-4">
              
              {/* Alert Messages */}
              {errorMsg && (
                <div className="flex items-start gap-2 bg-red-950/40 border border-red-800 text-red-200 px-3.5 py-2.5 rounded-lg text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                  <span className="leading-relaxed">{errorMsg}</span>
                </div>
              )}
              {successMsg && (
                <div className="flex items-start gap-2 bg-emerald-950/40 border border-emerald-800 text-emerald-200 px-3.5 py-2.5 rounded-lg text-xs">
                  <CheckCircle className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
                  <span className="leading-relaxed">{successMsg}</span>
                </div>
              )}

              {/* LOCAL TAB */}
              {activeTab === 'local' && (
                mode === 'save' ? (
                  <div className="flex flex-col gap-3">
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Download a local `.json` blueprint of the workspace containing all active component definitions, positions, customizable properties, and current view camera presets.
                    </p>
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">Project Name</label>
                      <input
                        type="text"
                        value={projectName}
                        onChange={(e) => setProjectName(e.target.value)}
                        placeholder="Enter project name..."
                        className="bg-[#141922] border border-[#1e293b] text-slate-100 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-cyan-500 transition-colors"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">Project Description</label>
                      <textarea
                        value={projectDesc}
                        onChange={(e) => setProjectDesc(e.target.value)}
                        placeholder="Enter project description..."
                        rows={3}
                        className="bg-[#141922] border border-[#1e293b] text-slate-100 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-cyan-500 transition-colors resize-none"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-4">
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Drag & Drop an SSVisionLab project file below, or click to browse. This will parse and validate the schema before restoring your workspace.
                    </p>

                    {/* Drag and Drop Zone */}
                    <div
                      onDragEnter={handleDrag}
                      onDragOver={handleDrag}
                      onDragLeave={handleDrag}
                      onDrop={handleDrop}
                      onClick={triggerFileSelect}
                      className={`border-2 border-dashed rounded-xl p-8 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all ${
                        dragActive 
                          ? 'border-cyan-500 bg-cyan-950/20' 
                          : 'border-[#1e293b] bg-[#141922] hover:bg-[#1a212d] hover:border-slate-500'
                      }`}
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".json"
                        onChange={handleFileInputChange}
                        className="hidden"
                      />
                      <Upload className={`w-8 h-8 ${dragActive ? 'text-cyan-400' : 'text-slate-500'}`} />
                      <p className="text-xs font-semibold text-slate-300">
                        {loadedFile ? loadedFile.name : 'Drag & drop project file, or browse'}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {loadedFile ? `${(loadedFile.size / 1024).toFixed(2)} KB` : 'Only accepts JSON file format'}
                      </p>
                    </div>

                    {/* Loaded Project Metadata Preview */}
                    {parsedProject && (
                      <div className="bg-[#0b0f19] border border-[#1e293b] rounded-lg p-3 text-xs flex flex-col gap-2">
                        <div className="flex justify-between">
                          <span className="text-slate-400">Project Name:</span>
                          <span className="font-semibold text-slate-200">{parsedProject.metadata?.name || 'Untitled'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Schema Version:</span>
                          <span className="font-semibold text-cyan-400">{parsedProject.version}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Saved At:</span>
                          <span className="font-semibold text-slate-200">
                            {new Date(parsedProject.timestamp).toLocaleString()}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Components Count:</span>
                          <span className="font-semibold text-emerald-400">{parsedProject.components?.length || 0}</span>
                        </div>
                        {parsedProject.metadata?.description && (
                          <div className="border-t border-[#1e293b] pt-1.5 mt-1.5 text-[11px] text-slate-400 leading-relaxed italic">
                            "{parsedProject.metadata.description}"
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              )}

              {/* SHARE LINK TAB */}
              {activeTab === 'share' && (
                <div className="flex flex-col gap-3">
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Generate an offline-compatible direct share link. It serializes the entire circuit layout directly into the URL hash, allowing anyone with the link to open the schematic instantly without a backend server!
                  </p>
                  
                  {shareUrl ? (
                    <div className="flex flex-col gap-2 mt-1">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">Generated Shareable Link</label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          readOnly
                          value={shareUrl}
                          className="bg-[#141922] border border-[#1e293b] text-slate-400 text-xs rounded-lg px-3 py-2 focus:outline-none flex-1 truncate font-mono text-[10px]"
                        />
                        <button
                          onClick={handleCopyToClipboard}
                          className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-xs font-semibold rounded-lg text-white transition-all shadow-md shrink-0"
                        >
                          Copy
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex justify-center py-4">
                      <button
                        onClick={handleGenerateShareLink}
                        className="px-5 py-2.5 bg-cyan-600 hover:bg-cyan-700 text-xs font-semibold rounded-lg text-white transition-all shadow-md flex items-center gap-2"
                      >
                        <Share2 className="w-4 h-4" />
                        Generate Shareable Link URL
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* CLOUD TAB (COMING SOON / ARCHITECTURE READY) */}
              {activeTab === 'cloud' && (
                <div className="flex flex-col items-center justify-center text-center p-6 gap-3">
                  <div className="w-12 h-12 bg-cyan-950/30 border border-cyan-800 rounded-full flex items-center justify-center">
                    <Cloud className="w-6 h-6 text-cyan-400 animate-pulse" />
                  </div>
                  <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">Cloud Synchronizer</h3>
                  <p className="text-[11px] text-slate-400 leading-relaxed max-w-sm">
                    Connect your project directly to Firebase Firestore for real-time collaboration, auto-saves, and persistent browser independent user profiles.
                  </p>
                  <div className="bg-[#141922] border border-[#1e293b] rounded-lg px-3 py-1.5 text-[9px] font-bold text-cyan-400 uppercase tracking-widest mt-2">
                    Firebase Schema Prepared
                  </div>
                </div>
              )}

              {/* GIST TAB (COMING SOON / ARCHITECTURE READY) */}
              {activeTab === 'gist' && (
                <div className="flex flex-col items-center justify-center text-center p-6 gap-3">
                  <div className="w-12 h-12 bg-slate-950/30 border border-slate-800 rounded-full flex items-center justify-center">
                    <Code className="w-6 h-6 text-slate-400 animate-pulse" />
                  </div>
                  <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">GitHub Gists Integration</h3>
                  <p className="text-[11px] text-slate-400 leading-relaxed max-w-sm">
                    Publish your schematic as a GitHub Gist. Great for sharing Verilog or schematic layouts with friends or embedding live visual boards in GitHub README readmes.
                  </p>
                  <div className="bg-[#141922] border border-[#1e293b] rounded-lg px-3 py-1.5 text-[9px] font-bold text-slate-400 uppercase tracking-widest mt-2">
                    GitHub OAuth Scope Prepared
                  </div>
                </div>
              )}

            </div>

            {/* Footer Buttons */}
            <div className="px-5 py-4 border-t border-[#1e293b] bg-[#0b0f19] flex items-center justify-end gap-3">
              <button
                onClick={onClose}
                className="px-4 py-2 bg-[#1e293b] text-xs font-medium rounded-lg hover:bg-slate-800 text-slate-300 transition-all"
              >
                Cancel
              </button>
              {activeTab === 'local' && (
                mode === 'save' ? (
                  <button
                    onClick={handleSaveLocal}
                    className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-xs font-semibold rounded-lg text-white transition-all shadow-md flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download JSON File
                  </button>
                ) : (
                  <button
                    onClick={handleLoadLocal}
                    disabled={!parsedProject}
                    className={`px-4 py-2 text-xs font-semibold rounded-lg text-white transition-all shadow-md flex items-center gap-1.5 ${
                      parsedProject 
                        ? 'bg-emerald-600 hover:bg-emerald-700 cursor-pointer' 
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Load Into Workspace
                  </button>
                )
              )}
            </div>
          </>
        )}

      </div>
    </div>
  );
};

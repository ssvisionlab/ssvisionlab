import React, { useState, useEffect } from 'react';
import { 
  X, 
  Cpu, 
  RotateCw, 
  Zap, 
  Trash2, 
  RefreshCw, 
  Database, 
  FolderPlus, 
  Sliders,
  HardDrive
} from 'lucide-react';
import { ProjectTree } from './ProjectTree';
import { CodeEditor } from './CodeEditor';
import { SerialMonitor } from './SerialMonitor';
import { ConsolePanel } from './ConsolePanel';
import { EmbeddedProject, EmbeddedConsoleLogEntry } from './types';
import { EmbeddedToolchainAdapter } from '../../../core/tal/EmbeddedToolchainAdapter';
import { EngineeringKernel } from '../../../core/kernel/EngineeringKernel';
import { DEFAULT_DEVICES, DEFAULT_PROGRAMMERS, INITIAL_EMBEDDED_FILES } from './constants';
import { getDriveAccessToken, signInWithGoogleDrive } from '../../../core/cloud/firebaseAuth';
import { saveWorkspaceProjectToDrive } from '../../../core/cloud/googleDriveService';
import { DRIVE_ROOT_FOLDER_NAME } from '../../../core/cloud/driveManifest';

interface EmbeddedPlatformIDEProps {
  componentId: string;
  definitionId: string;
  componentName: string;
  onClose: () => void;
}

export const EmbeddedPlatformIDE: React.FC<EmbeddedPlatformIDEProps> = ({
  componentId,
  definitionId,
  componentName,
  onClose
}) => {
  // 1. Projects State Management (Offline-first / LocalStorage)
  const [projectsMap, setProjectsMap] = useState<Record<string, EmbeddedProject>>({});
  const [project, setProject] = useState<EmbeddedProject | null>(null);
  
  // Create project form states
  const [newProjName, setNewProjName] = useState('');
  const [selectedDeviceIdx, setSelectedDeviceIdx] = useState(0);

  // Layout selection
  const [rightPanelTab, setRightPanelTab] = useState<'device' | 'serial'>('device');

  // Logs & Toolchain State
  const [consoleLogs, setConsoleLogs] = useState<Record<string, EmbeddedConsoleLogEntry[]>>({
    build: [],
    programming: [],
    toolchain: [],
    error: []
  });
  const [serialLogs, setSerialLogs] = useState<EmbeddedConsoleLogEntry[]>([]);

  // Action Spinners
  const [isBuilding, setIsBuilding] = useState(false);
  const [isFlashing, setIsFlashing] = useState(false);
  const [isErasing, setIsErasing] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  
  // Statuses
  const [isBuilt, setIsBuilt] = useState(false);
  const [isProgrammed, setIsProgrammed] = useState(false);
  const [flashProgress, setFlashProgress] = useState(0);
  const [buildSizeInfo, setBuildSizeInfo] = useState<{ size: number; percent: number } | null>(null);
  
  const [isKernelConnected, setIsKernelConnected] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' | 'warning' } | null>(null);

  const [isSavingDrive, setIsSavingDrive] = useState(false);

  const showToast = (message: string, type: 'success' | 'error' | 'info' | 'warning' = 'info') => {
    setToast({ message, type });
  };

  const handleSaveEmbeddedToDrive = async () => {
    if (!project) return;
    setIsSavingDrive(true);
    try {
      let token = getDriveAccessToken();
      if (!token) {
        const res = await signInWithGoogleDrive();
        token = res.accessToken;
      }
      await saveWorkspaceProjectToDrive(token, {
        workspaceType: 'microcontroller',
        name: project.name,
        boardId: project.deviceId,
        componentId: project.componentId,
        embeddedProject: project as unknown as Record<string, unknown>,
        files: [],
      });
      showToast(`Saved "${project.name}" to Google Drive (${DRIVE_ROOT_FOLDER_NAME}).`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save to Google Drive.', 'error');
    } finally {
      setIsSavingDrive(false);
    }
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const kernel = EngineeringKernel.getInstance();
    setIsKernelConnected(kernel.isConnected());

    const onStatusChange = (data: any) => {
      if (data && typeof data.connected === 'boolean') {
        setIsKernelConnected(data.connected);
      }
    };

    kernel.subscribe('statusChange', onStatusChange);
    return () => {
      kernel.unsubscribe('statusChange', onStatusChange);
    };
  }, []);

  const handleReconnectKernel = async () => {
    appendLog('toolchain', 'Attempting to reconnect to Engineering Kernel WebSocket...', 'info');
    try {
      await EngineeringKernel.getInstance().connect(true);
      const connected = EngineeringKernel.getInstance().isConnected();
      setIsKernelConnected(connected);
      if (connected) {
        appendLog('toolchain', 'Successfully connected to Engineering Kernel!', 'success');
        showToast('Successfully connected to Engineering Kernel', 'success');
      } else {
        appendLog('toolchain', 'Could not establish connection to Engineering Kernel.', 'error');
        showToast('Could not establish connection to Engineering Kernel', 'error');
      }
    } catch (err: any) {
      appendLog('toolchain', `Reconnection attempt failed: ${err.message}`, 'error');
      showToast(`Reconnection failed: ${err.message}`, 'error');
    }
  };

  const toolchain = React.useMemo(() => new EmbeddedToolchainAdapter(), []);

  // 2. Load projects on mount
  useEffect(() => {
    const raw = localStorage.getItem('ssvisionlab_embedded_projects');
    let map: Record<string, EmbeddedProject> = {};
    if (raw) {
      try {
        map = JSON.parse(raw);
        setProjectsMap(map);
      } catch (err) {
        console.error('Failed to parse embedded projects from localStorage', err);
      }
    }

    // Auto load project linked to this componentId if it exists
    if (map[componentId]) {
      setProject(map[componentId]);
    } else {
      // Suggest project name based on schematic part
      const cleanName = componentName.replace(/[^a-zA-Z0-9]/g, '_') + '_Project';
      setNewProjName(cleanName);

      // Guess device selection based on definition ID
      const lowercaseDef = definitionId.toLowerCase();
      let matchIdx = 0;
      if (lowercaseDef.includes('stm32')) {
        matchIdx = DEFAULT_DEVICES.findIndex(d => d.family === 'STM32');
      } else if (lowercaseDef.includes('atmega') || lowercaseDef.includes('arduino')) {
        matchIdx = DEFAULT_DEVICES.findIndex(d => d.family === 'AVR');
      } else if (lowercaseDef.includes('pico') || lowercaseDef.includes('rp2040')) {
        matchIdx = DEFAULT_DEVICES.findIndex(d => d.family === 'RP2040');
      } else if (lowercaseDef.includes('esp32')) {
        matchIdx = DEFAULT_DEVICES.findIndex(d => d.family === 'ESP32');
      } else if (lowercaseDef.includes('pic')) {
        matchIdx = DEFAULT_DEVICES.findIndex(d => d.family === 'PIC');
      } else if (lowercaseDef.includes('8051')) {
        matchIdx = DEFAULT_DEVICES.findIndex(d => d.family === '8051');
      } else if (lowercaseDef.includes('msp430')) {
        matchIdx = DEFAULT_DEVICES.findIndex(d => d.family === 'MSP430');
      }
      setSelectedDeviceIdx(matchIdx !== -1 ? matchIdx : 0);
    }

    appendLog('build', 'Embedded Foundation Workspace initialized.', 'success');
  }, [componentId, definitionId, componentName]);

  // Log logger helper
  const appendLog = (tabId: string, text: string, type: EmbeddedConsoleLogEntry['type'] = 'info') => {
    const entry: EmbeddedConsoleLogEntry = {
      timestamp: new Date().toLocaleTimeString() + '.' + String(Date.now() % 1000).padStart(3, '0'),
      text,
      type
    };
    setConsoleLogs(prev => {
      const updated = { ...prev };
      updated[tabId] = [...(updated[tabId] || []), entry].slice(-999);
      if (type === 'error' || type === 'warning') {
        updated['error'] = [...(updated['error'] || []), entry].slice(-999);
      }
      return updated;
    });
  };

  // 3. Create Project Handler
  const handleCreateProject = () => {
    if (!newProjName.trim()) return;

    const device = DEFAULT_DEVICES[selectedDeviceIdx];
    const newProject: EmbeddedProject = {
      id: 'proj_' + Math.random().toString(36).substring(2, 9),
      name: newProjName.trim(),
      deviceId: device.id,
      componentId: componentId,
      files: JSON.parse(JSON.stringify(INITIAL_EMBEDDED_FILES)), // Clone boilerplates
      activeFilePath: 'src/main.c',
      openFilePaths: ['src/main.c', 'include/main.h'],
      settings: {
        baudRate: device.supportedBaudRates.includes(115200) ? 115200 : device.supportedBaudRates[0],
        compilerFlags: '-Wall -g',
        optimization: 'Os',
        port: device.family === 'ESP32' ? '/dev/ttyUSB0' : device.family === 'AVR' ? '/dev/ttyACM0' : 'COM3',
        programmerId: device.defaultProgrammerId
      }
    };

    // Save
    const updatedMap = { ...projectsMap, [componentId]: newProject };
    localStorage.setItem('ssvisionlab_embedded_projects', JSON.stringify(updatedMap));
    
    setProjectsMap(updatedMap);
    setProject(newProject);
    appendLog('build', `Created new embedded project "${newProject.name}" linked to component ${componentName}`, 'success');
  };

  // 4. Save Project Helper
  const saveProjectToStorage = (projToSave: EmbeddedProject) => {
    const updatedMap = { ...projectsMap, [componentId]: projToSave };
    localStorage.setItem('ssvisionlab_embedded_projects', JSON.stringify(updatedMap));
    setProjectsMap(updatedMap);
  };

  // File tree selections
  const handleSelectFile = (path: string) => {
    if (!project) return;
    setProject(prev => {
      if (!prev) return prev;
      const open = prev.openFilePaths.includes(path) 
        ? prev.openFilePaths 
        : [...prev.openFilePaths, path];
      const updated = {
        ...prev,
        openFilePaths: open,
        activeFilePath: path
      };
      saveProjectToStorage(updated);
      return updated;
    });
  };

  const handleCreateFile = (path: string, content: string) => {
    if (!project) return;
    setProject(prev => {
      if (!prev) return prev;
      const parts = path.split('/');
      const name = parts[parts.length - 1];
      const fileExt = name.split('.').pop() || '';
      
      let lang: 'c' | 'h' | 'json' | 'log' | 'makefile' = 'c';
      if (fileExt === 'h') lang = 'h';
      else if (fileExt === 'json') lang = 'json';
      else if (fileExt === 'makefile') lang = 'makefile';

      const updatedFiles = {
        ...prev.files,
        [path]: {
          name,
          path,
          content,
          language: lang as any
        }
      };

      const open = prev.openFilePaths.includes(path) ? prev.openFilePaths : [...prev.openFilePaths, path];

      const updated = {
        ...prev,
        files: updatedFiles,
        openFilePaths: open,
        activeFilePath: path
      };
      saveProjectToStorage(updated);
      return updated;
    });
    appendLog('build', `File created: ${path}`, 'success');
  };

  const handleDeleteFile = (path: string) => {
    if (!project) return;
    setProject(prev => {
      if (!prev) return prev;
      const updatedFiles = { ...prev.files };
      delete updatedFiles[path];

      const open = prev.openFilePaths.filter(p => p !== path);
      const active = prev.activeFilePath === path 
        ? (open.length > 0 ? open[0] : null)
        : prev.activeFilePath;

      const updated = {
        ...prev,
        files: updatedFiles,
        openFilePaths: open,
        activeFilePath: active
      };
      saveProjectToStorage(updated);
      return updated;
    });
    appendLog('build', `File deleted: ${path}`, 'warning');
  };

  const handleUpdateFile = (path: string, content: string) => {
    if (!project) return;
    setProject(prev => {
      if (!prev) return prev;
      const file = prev.files[path];
      if (!file) return prev;
      const updated = {
        ...prev,
        files: {
          ...prev.files,
          [path]: { ...file, content, isDirty: true }
        }
      };
      saveProjectToStorage(updated);
      return updated;
    });
    // Mark built state false on modification
    if (path.endsWith('.c') || path.endsWith('.h')) {
      setIsBuilt(false);
      setIsProgrammed(false);
    }
  };

  const handleCloseFile = (path: string) => {
    if (!project) return;
    setProject(prev => {
      if (!prev) return prev;
      const open = prev.openFilePaths.filter(p => p !== path);
      const active = prev.activeFilePath === path 
        ? (open.length > 0 ? open[0] : null)
        : prev.activeFilePath;

      const updated = {
        ...prev,
        openFilePaths: open,
        activeFilePath: active
      };
      saveProjectToStorage(updated);
      return updated;
    });
  };

  // Clear Logs
  const handleClearLogs = (tabId: string) => {
    setConsoleLogs(prev => ({
      ...prev,
      [tabId]: []
    }));
  };

  // 5. Toolchain Operations Handlers
  const handleBuild = async () => {
    if (!project) return;
    setIsBuilding(true);
    appendLog('build', '--- Initiating compilation process ---', 'info');

    const device = DEFAULT_DEVICES.find(d => d.id === project.deviceId) || DEFAULT_DEVICES[0];
    const programmer = DEFAULT_PROGRAMMERS.find(p => p.id === project.settings.programmerId) || DEFAULT_PROGRAMMERS[0];

    try {
      const res = await toolchain.build(project, device, programmer);
      
      // Dump logs
      res.logs.forEach(l => {
        appendLog('build', l.text, l.type);
        appendLog('toolchain', `[BUILD_ENV] ${l.text}`, l.type);
      });

      setIsBuilt(res.success);
      if (res.success) {
        showToast('Firmware build completed successfully!', 'success');
        setProject(prev => {
          if (!prev) return prev;
          const updatedFiles = { ...prev.files };
          Object.keys(updatedFiles).forEach(k => {
            updatedFiles[k] = { ...updatedFiles[k], isDirty: false };
          });
          const updated = { ...prev, files: updatedFiles };
          saveProjectToStorage(updated);
          return updated;
        });
        setBuildSizeInfo({
          size: res.binarySize,
          percent: res.flashPercentage
        });
      } else {
        setBuildSizeInfo(null);
        showToast('Firmware build failed. Check build logs for details.', 'error');
      }
    } catch (err: any) {
      appendLog('build', `Fatal build error: ${err.message}`, 'error');
      showToast(err.message || 'Engineering Kernel Offline', 'error');
    } finally {
      setIsBuilding(false);
    }
  };

  const handleFlash = async () => {
    if (!project) return;
    if (!isBuilt) {
      appendLog('programming', '[WARN] Project not compiled yet. Building workspace first...', 'warning');
      await handleBuild();
    }

    setIsFlashing(true);
    setFlashProgress(0);
    appendLog('programming', '--- Initiating programmer flash sequence ---', 'info');

    const device = DEFAULT_DEVICES.find(d => d.id === project.deviceId) || DEFAULT_DEVICES[0];
    const programmer = DEFAULT_PROGRAMMERS.find(p => p.id === project.settings.programmerId) || DEFAULT_PROGRAMMERS[0];

    try {
      const res = await toolchain.flash(project, device, programmer, (p) => {
        setFlashProgress(p);
      });

      res.logs.forEach(l => {
        appendLog('programming', l.text, l.type);
        appendLog('toolchain', `[PROG_ENV] ${l.text}`, l.type);
      });

      setIsProgrammed(res.success);
      if (res.success) {
        showToast('Device flashed successfully!', 'success');
        setRightPanelTab('serial'); // Auto swap to serial to see output
      } else {
        showToast('Flashing device failed. Check programming logs.', 'error');
      }
    } catch (err: any) {
      appendLog('programming', `Flash failed: ${err.message}`, 'error');
      showToast(err.message || 'Engineering Kernel Offline', 'error');
    } finally {
      setIsFlashing(false);
    }
  };

  const handleErase = async () => {
    if (!project) return;
    setIsErasing(true);
    appendLog('programming', '--- Initiating sector erase sequence ---', 'info');

    const device = DEFAULT_DEVICES.find(d => d.id === project.deviceId) || DEFAULT_DEVICES[0];
    const programmer = DEFAULT_PROGRAMMERS.find(p => p.id === project.settings.programmerId) || DEFAULT_PROGRAMMERS[0];

    try {
      const res = await toolchain.erase(project, device, programmer);
      res.logs.forEach(l => {
        appendLog('programming', l.text, l.type);
      });
      setIsProgrammed(false);
      if (res.success) {
        showToast('Device flash memory erased successfully.', 'success');
      } else {
        showToast('Device erase failed.', 'error');
      }
    } catch (err: any) {
      appendLog('programming', `Erase failed: ${err.message}`, 'error');
      showToast(err.message || 'Engineering Kernel Offline', 'error');
    } finally {
      setIsErasing(false);
    }
  };

  const handleReset = async () => {
    if (!project) return;
    setIsResetting(true);
    appendLog('programming', '--- Asserting physical hardware reset line ---', 'info');

    const device = DEFAULT_DEVICES.find(d => d.id === project.deviceId) || DEFAULT_DEVICES[0];
    const programmer = DEFAULT_PROGRAMMERS.find(p => p.id === project.settings.programmerId) || DEFAULT_PROGRAMMERS[0];

    try {
      const res = await toolchain.reset(project, device, programmer);
      res.logs.forEach(l => {
        appendLog('programming', l.text, l.type);
      });
      if (res.success) {
        showToast('Target device reset completed.', 'success');
      } else {
        showToast('Target device reset failed.', 'error');
      }
    } catch (err: any) {
      appendLog('programming', `Reset failed: ${err.message}`, 'error');
      showToast(err.message || 'Engineering Kernel Offline', 'error');
    } finally {
      setIsResetting(false);
    }
  };

  // Device settings configurations updates
  const handleDeviceChange = (deviceId: string) => {
    if (!project) return;
    const device = DEFAULT_DEVICES.find(d => d.id === deviceId);
    if (!device) return;

    setProject(prev => {
      if (!prev) return prev;
      const updated = {
        ...prev,
        deviceId,
        settings: {
          ...prev.settings,
          baudRate: device.supportedBaudRates.includes(115200) ? 115200 : device.supportedBaudRates[0],
          programmerId: device.defaultProgrammerId
        }
      };
      saveProjectToStorage(updated);
      return updated;
    });
    setIsBuilt(false);
    setIsProgrammed(false);
    appendLog('build', `Swapped device target profile to: ${device.name}`, 'info');
  };

  const handleBaudChange = (baud: number) => {
    if (!project) return;
    setProject(prev => {
      if (!prev) return prev;
      const updated = {
        ...prev,
        settings: { ...prev.settings, baudRate: baud }
      };
      saveProjectToStorage(updated);
      return updated;
    });
  };

  const handlePortChange = (portStr: string) => {
    if (!project) return;
    setProject(prev => {
      if (!prev) return prev;
      const updated = {
        ...prev,
        settings: { ...prev.settings, port: portStr }
      };
      saveProjectToStorage(updated);
      return updated;
    });
  };

  const handleFlagsChange = (flags: string) => {
    if (!project) return;
    setProject(prev => {
      if (!prev) return prev;
      const updated = {
        ...prev,
        settings: { ...prev.settings, compilerFlags: flags }
      };
      saveProjectToStorage(updated);
      return updated;
    });
  };

  const handleOptChange = (opt: 'O0' | 'O1' | 'O2' | 'O3' | 'Os') => {
    if (!project) return;
    setProject(prev => {
      if (!prev) return prev;
      const updated = {
        ...prev,
        settings: { ...prev.settings, optimization: opt }
      };
      saveProjectToStorage(updated);
      return updated;
    });
  };

  const handleProgrammerChange = (progId: string) => {
    if (!project) return;
    setProject(prev => {
      if (!prev) return prev;
      const updated = {
        ...prev,
        settings: { ...prev.settings, programmerId: progId }
      };
      saveProjectToStorage(updated);
      return updated;
    });
  };

  // Serial logging
  const handleAddSerialLog = (log: EmbeddedConsoleLogEntry) => {
    setSerialLogs(prev => [...prev.slice(-499), log]); // limit lines in browser memory
  };

  // Clear serial logs
  const handleClearSerialLogs = () => {
    setSerialLogs([]);
  };

  // Helper variables
  const device = project ? (DEFAULT_DEVICES.find(d => d.id === project.deviceId) || DEFAULT_DEVICES[0]) : DEFAULT_DEVICES[0];

  return (
    <div className="fixed inset-0 bg-[#010307] flex flex-col z-[100] border-t-4 border-t-amber-500 shadow-2xl overflow-hidden font-sans select-none animate-fadeIn" id="embedded-platform-ide">
      
      {/* 1. Header Toolbar */}
      <div className="h-11 bg-[#03060d] border-b border-slate-800 flex items-center justify-between px-4 shrink-0 select-none">
        
        {/* Logo and link info */}
        <div className="flex items-center gap-3">
          <Cpu className="text-amber-500" size={18} />
          <div className="flex flex-col gap-0.5">
            <h1 className="text-xs font-black text-white flex items-center gap-1.5 leading-none tracking-wide">
              EMBEDDED CO-PROCESSOR WORKBENCH
              {project && (
                <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 font-bold border border-amber-400/20 uppercase tracking-widest">
                  Linked: {project.name}
                </span>
              )}
            </h1>
            <span className="text-[9px] text-slate-500 font-bold font-mono">SSVisionLab Core Embedded C Compiler Framework</span>
          </div>
        </div>

        {/* Action controllers (Disabled when project is not loaded yet) */}
        {project && (
          <div className="flex items-center gap-2 font-bold">
            {/* Build Button */}
            <button
              onClick={handleBuild}
              disabled={isBuilding}
              id="btn-main-build"
              className={`px-3 py-1.5 rounded text-[10px] uppercase font-black tracking-wider transition-all flex items-center gap-1.5 cursor-pointer border border-transparent ${isBuilt ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'}`}
              title="Compile source tree and verify code layout"
            >
              <RotateCw size={11} className={isBuilding ? 'animate-spin' : ''} />
              {isBuilding ? 'Compiling C...' : isBuilt ? 'C Compiled (Pass)' : 'Build Firmware'}
            </button>

            {/* Flash Programmer Button */}
            <button
              onClick={handleFlash}
              disabled={isFlashing}
              id="btn-main-flash"
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded text-[10px] uppercase font-black tracking-wider transition-all flex items-center gap-1.5 cursor-pointer border-none"
              title="Transfer compiled C binary into hardware chip flash memory"
            >
              <Zap size={11} className={isFlashing ? 'animate-pulse' : ''} />
              {isFlashing ? `Flashing MCU (${flashProgress}%)` : isProgrammed ? 'Flashed (Pass)' : 'Flash Device'}
            </button>

            {/* Erase Button */}
            <button
              onClick={handleErase}
              disabled={isErasing}
              id="btn-main-erase"
              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-rose-400 rounded text-[10px] uppercase font-black tracking-wider transition-all flex items-center gap-1.5 cursor-pointer border border-slate-700"
              title="Mass erase device sectors"
            >
              <Trash2 size={11} />
              {isErasing ? 'Clearing...' : 'Erase Chip'}
            </button>

            {/* Reset Button */}
            <button
              onClick={handleReset}
              disabled={isResetting}
              id="btn-main-reset"
              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-cyan-400 rounded text-[10px] uppercase font-black tracking-wider transition-all flex items-center gap-1.5 cursor-pointer border border-slate-700"
              title="Trigger electrical system reset"
            >
              <RefreshCw size={11} className={isResetting ? 'animate-spin' : ''} />
              Reset MCU
            </button>

            {/* Save to Google Drive Button */}
            <button
              onClick={() => void handleSaveEmbeddedToDrive()}
              disabled={isSavingDrive}
              id="btn-main-save-drive"
              className="px-2.5 py-1.5 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 rounded text-[10px] uppercase font-black tracking-wider transition-all flex items-center gap-1.5 cursor-pointer border border-sky-400/40 disabled:opacity-50"
              title="Save microcontroller project to Google Drive"
            >
              <HardDrive size={11} />
              {isSavingDrive ? 'Saving...' : 'Save to Drive'}
            </button>
          </div>
        )}

        <div className="flex items-center gap-2.5">
          {/* Kernel Connection Status */}
          <div className="flex items-center gap-2 px-2.5 py-1 rounded bg-[#0b0f19] border border-slate-800 shrink-0 select-none">
            <div className={`w-2 h-2 rounded-full ${isKernelConnected ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Kernel: {isKernelConnected ? 'Connected' : 'Offline'}
            </span>
            {!isKernelConnected && (
              <button
                onClick={handleReconnectKernel}
                className="px-1.5 py-0.5 rounded bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 text-[9px] font-black uppercase border border-amber-400/20 cursor-pointer transition-all shrink-0"
                title="Reconnect to remote compilation kernel"
              >
                Reconnect
              </button>
            )}
          </div>

          {/* Exit button */}
          <button
            onClick={onClose}
            id="btn-close-embedded-ide"
            className="p-1 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition-colors bg-transparent border-none cursor-pointer"
            title="Return to schematic canvas"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* 2. Main Workbench Content Area */}
      {!project ? (
        /* Create Project Screen when no project exists for this componentId */
        <div className="flex-1 flex flex-col items-center justify-center p-8 bg-[#010307] text-slate-300">
          <div className="max-w-md w-full bg-[#03060d] border border-slate-800 rounded-xl p-6 shadow-2xl flex flex-col gap-5 select-none" id="create-project-card">
            
            {/* Title block */}
            <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
              <div className="p-2.5 bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded-lg">
                <Cpu size={24} />
              </div>
              <div className="flex flex-col">
                <h2 className="text-sm font-black text-slate-100 uppercase tracking-wide">Initialize Embedded Workspace</h2>
                <span className="text-xs text-slate-500">Associate an Embedded C project with MCU symbol</span>
              </div>
            </div>

            {/* Inputs Form */}
            <div className="flex flex-col gap-4">
              {/* Project Name */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Embedded Project Name</label>
                <input
                  type="text"
                  value={newProjName}
                  onChange={(e) => setNewProjName(e.target.value)}
                  placeholder="e.g. STM32_Motor_Controller"
                  id="input-project-name"
                  className="w-full px-3 py-2 text-xs bg-slate-900 border border-slate-800 rounded text-slate-100 outline-none focus:border-amber-500"
                />
              </div>

              {/* Hardware Device Configuration profiles */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Target MCU device configuration</label>
                <div className="grid grid-cols-1 gap-2 max-h-48 overflow-y-auto scrollbar-thin p-1">
                  {DEFAULT_DEVICES.map((d, index) => {
                    const isSelected = selectedDeviceIdx === index;
                    return (
                      <div
                        key={d.id}
                        id={`device-card-${d.id}`}
                        onClick={() => setSelectedDeviceIdx(index)}
                        className={`p-2.5 rounded-lg border cursor-pointer flex flex-col gap-1 transition-all ${isSelected ? 'bg-amber-500/10 border-amber-500 text-slate-100 shadow-md' : 'bg-[#080d1a] border-slate-800 text-slate-400 hover:border-slate-700'}`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold">{d.name}</span>
                          <span className={`text-[9px] px-1.5 py-0.5 rounded font-black uppercase ${isSelected ? 'bg-amber-500/20 text-amber-400' : 'bg-slate-800 text-slate-500'}`}>
                            {d.family}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 text-[10px] text-slate-500 font-mono">
                          <span>Arch: {d.architecture}</span>
                          <span>•</span>
                          <span>Flash: {d.flashKb} KB</span>
                          <span>•</span>
                          <span>SRAM: {d.sramKb} KB</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Buttons */}
            <div className="flex items-center justify-between border-t border-slate-800 pt-4 mt-1">
              <button
                onClick={onClose}
                className="px-4 py-2 border border-slate-800 hover:bg-slate-800 text-slate-400 hover:text-slate-200 text-xs font-bold rounded-lg cursor-pointer bg-transparent"
              >
                Cancel
              </button>
              
              <button
                onClick={handleCreateProject}
                disabled={!newProjName.trim()}
                id="btn-create-project-submit"
                className="px-5 py-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer border-none"
              >
                <FolderPlus size={14} /> Create Embedded Project
              </button>
            </div>

          </div>
        </div>
      ) : (
        /* Standard 3-column Layout IDE when Project is Loaded */
        <div className="flex-1 flex flex-col overflow-hidden">
          
          <div className="flex-1 flex overflow-hidden">
            {/* A. Left Panel - Project Tree Manager */}
            <ProjectTree
              project={project}
              deviceName={device.name}
              onSelectFile={handleSelectFile}
              onCreateFile={handleCreateFile}
              onDeleteFile={handleDeleteFile}
            />

            {/* B. Middle Panel - Code Editor */}
            <CodeEditor
              project={project}
              onUpdateFile={handleUpdateFile}
              onCloseFile={handleCloseFile}
              onSelectFile={handleSelectFile}
            />

            {/* C. Right Panel - Specs, Settings & Live Serial Monitor */}
            <div className="w-80 bg-[#05080f] border-l border-slate-800 flex flex-col shrink-0 overflow-hidden" id="right-settings-panel">
              {/* Tabs selector */}
              <div className="h-9 bg-[#03050a] border-b border-slate-800 flex items-center justify-around shrink-0 select-none">
                <button
                  onClick={() => setRightPanelTab('device')}
                  id="tab-btn-device"
                  className={`flex-1 h-full text-[10px] font-black uppercase tracking-wider bg-transparent border-none cursor-pointer text-center ${rightPanelTab === 'device' ? 'text-amber-400 border-b-2 border-b-amber-500 bg-[#05080f]' : 'text-slate-500 hover:text-slate-300'}`}
                >
                  Specs & Configs
                </button>
                <button
                  onClick={() => setRightPanelTab('serial')}
                  id="tab-btn-serial"
                  className={`flex-1 h-full text-[10px] font-black uppercase tracking-wider bg-transparent border-none cursor-pointer text-center ${rightPanelTab === 'serial' ? 'text-amber-400 border-b-2 border-b-amber-500 bg-[#05080f]' : 'text-slate-500 hover:text-slate-300'}`}
                >
                  Live Serial Monitor
                </button>
              </div>

              {/* Tab views */}
              <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-4">
                
                {rightPanelTab === 'device' ? (
                  /* DEVICE & PROGRAMMER CONFIG TAB */
                  <div className="flex flex-col gap-4 select-none">
                    
                    {/* Device Specs Details card */}
                    <div className="p-3 bg-[#080d1a] border border-slate-800 rounded-lg flex flex-col gap-2">
                      <div className="flex items-center gap-1.5 border-b border-slate-800/80 pb-1.5">
                        <Cpu size={14} className="text-amber-500" />
                        <span className="text-[10px] uppercase font-extrabold tracking-wider text-slate-300">Device Hardware Specs</span>
                      </div>
                      
                      <div className="grid grid-cols-2 gap-x-2 gap-y-2.5 text-[11px] font-mono leading-none">
                        <div>
                          <span className="text-slate-500 block mb-1">Architecture:</span>
                          <span className="text-slate-300 font-semibold">{device.architecture}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block mb-1">Flash Memory:</span>
                          <span className="text-slate-300 font-semibold">{device.flashKb} KB</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block mb-1">SRAM Space:</span>
                          <span className="text-slate-300 font-semibold">{device.sramKb} KB</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block mb-1">Logic Voltage:</span>
                          <span className="text-slate-300 font-semibold">{device.operatingVoltage}</span>
                        </div>
                      </div>
                      
                      <div className="mt-2 pt-2 border-t border-slate-800/50 flex flex-col gap-1 text-[10px]">
                        <span className="text-slate-500">Cross-Compiler Toolchain:</span>
                        <span className="text-amber-400 font-semibold font-mono">{device.toolchainType}</span>
                      </div>
                    </div>

                    {/* Build sizing tracker */}
                    {buildSizeInfo && (
                      <div className="p-3 bg-emerald-500/5 border border-emerald-500/20 rounded-lg flex flex-col gap-2">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-400 flex items-center gap-1">
                          <Database size={12} /> Firmware Memory Footprint
                        </span>
                        <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden mt-1">
                          <div 
                            className="bg-emerald-500 h-full rounded-full transition-all duration-500" 
                            style={{ width: `${Math.min(100, buildSizeInfo.percent)}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[10px] font-mono text-slate-500">
                          <span>{(buildSizeInfo.size / 1024).toFixed(1)} KB used</span>
                          <span className="font-bold text-emerald-400">{buildSizeInfo.percent}% of Flash</span>
                        </div>
                      </div>
                    )}

                    {/* Programmer choices and parameters settings */}
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center gap-1 text-slate-400">
                        <Sliders size={13} />
                        <span className="text-[10px] font-black uppercase tracking-wider">Toolchain Parameters</span>
                      </div>

                      {/* Device Swap */}
                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] text-slate-500 font-bold">Target Device profile:</label>
                        <select
                          value={project.deviceId}
                          onChange={(e) => handleDeviceChange(e.target.value)}
                          className="w-full p-2 bg-slate-900 border border-slate-800 rounded text-xs outline-none focus:border-amber-500 text-slate-100"
                        >
                          {DEFAULT_DEVICES.map(d => (
                            <option key={d.id} value={d.id}>{d.name}</option>
                          ))}
                        </select>
                      </div>

                      {/* Programmer tool */}
                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] text-slate-500 font-bold">Hardware Programmer Interface:</label>
                        <select
                          value={project.settings.programmerId}
                          onChange={(e) => handleProgrammerChange(e.target.value)}
                          className="w-full p-2 bg-slate-900 border border-slate-800 rounded text-xs outline-none focus:border-amber-500 text-slate-100"
                        >
                          {DEFAULT_PROGRAMMERS.map(p => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </select>
                      </div>

                      {/* Baud Selection */}
                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] text-slate-500 font-bold">Baud Rate speed (bps):</label>
                        <select
                          value={project.settings.baudRate}
                          onChange={(e) => handleBaudChange(Number(e.target.value))}
                          className="w-full p-2 bg-slate-900 border border-slate-800 rounded text-xs outline-none focus:border-amber-500 text-slate-100"
                        >
                          {device.supportedBaudRates.map(b => (
                            <option key={b} value={b}>{b} bps</option>
                          ))}
                        </select>
                      </div>

                      {/* Port config selection */}
                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] text-slate-500 font-bold">Serial Connection Port:</label>
                        <select
                          value={project.settings.port}
                          onChange={(e) => handlePortChange(e.target.value)}
                          className="w-full p-2 bg-slate-900 border border-slate-800 rounded text-xs outline-none focus:border-amber-500 text-slate-100"
                        >
                          <option value="/dev/ttyUSB0">/dev/ttyUSB0 (UART-0)</option>
                          <option value="/dev/ttyUSB1">/dev/ttyUSB1 (UART-1)</option>
                          <option value="/dev/ttyACM0">/dev/ttyACM0 (Arduino CDC)</option>
                          <option value="COM1">COM1 (Standard)</option>
                          <option value="COM3">COM3 (USB Serial)</option>
                          <option value="COM4">COM4 (ST-LINK debug)</option>
                        </select>
                      </div>

                      {/* Compiler flags input */}
                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] text-slate-500 font-bold">GCC Compiler Flags:</label>
                        <input
                          type="text"
                          value={project.settings.compilerFlags}
                          onChange={(e) => handleFlagsChange(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-slate-100 placeholder-slate-600 outline-none focus:border-amber-500 font-mono"
                        />
                      </div>

                      {/* GCC Optimization Select */}
                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] text-slate-500 font-bold">GCC Optimization Option:</label>
                        <div className="grid grid-cols-5 gap-1 select-none">
                          {(['O0', 'O1', 'O2', 'O3', 'Os'] as const).map(opt => (
                            <button
                              key={opt}
                              onClick={() => handleOptChange(opt)}
                              className={`py-1 rounded text-[10px] font-bold border ${project.settings.optimization === opt ? 'bg-amber-500/10 border-amber-500 text-amber-400' : 'bg-slate-900 border-slate-800 text-slate-500 hover:border-slate-700'}`}
                            >
                              -{opt}
                            </button>
                          ))}
                        </div>
                      </div>

                    </div>
                  </div>
                ) : (
                  /* LIVE SERIAL MONITOR TAB */
                  <SerialMonitor
                    port={project.settings.port}
                    baudRate={project.settings.baudRate}
                    isProgrammed={isProgrammed}
                    onAddLog={handleAddSerialLog}
                    serialLogs={serialLogs}
                    onClearSerialLogs={handleClearSerialLogs}
                    onBaudChange={handleBaudChange}
                    onPortChange={handlePortChange}
                    supportedBaudRates={device.supportedBaudRates}
                  />
                )}

              </div>
            </div>
          </div>

          {/* D. Bottom Terminal Area */}
          <ConsolePanel
            logs={consoleLogs}
            onClearLogs={handleClearLogs}
          />
        </div>
      )}

      {/* 4. Beautiful Interactive Floating Toast Alerts */}
      {toast && (
        <div className={`fixed bottom-4 right-4 z-[500] flex items-center gap-2.5 px-4 py-3 rounded-lg border shadow-2xl transition-all animate-bounce ${toast.type === 'success' ? 'bg-emerald-950/90 border-emerald-500 text-emerald-200' : toast.type === 'error' ? 'bg-rose-950/90 border-rose-500 text-rose-200' : toast.type === 'warning' ? 'bg-amber-950/90 border-amber-500 text-amber-200' : 'bg-slate-900/90 border-slate-700 text-slate-200'}`}>
          <div className={`w-2 h-2 rounded-full ${toast.type === 'success' ? 'bg-emerald-400' : toast.type === 'error' ? 'bg-rose-400' : toast.type === 'warning' ? 'bg-amber-400' : 'bg-slate-400'}`} />
          <span className="text-xs font-bold leading-none tracking-wide">{toast.message}</span>
        </div>
      )}

    </div>
  );
};

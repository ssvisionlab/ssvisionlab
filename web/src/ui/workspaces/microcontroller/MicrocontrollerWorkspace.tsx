import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cpu,
  Zap,
  Trash2,
  RefreshCw,
  Database,
  Sliders,
  Loader2,
  Send,
  Wrench,
  X,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { WorkspaceContextData } from '../../../core/registry/WorkspaceRegistry';
import type { CircuitVerificationStatus } from '../../../electronics/electrical/circuitVerification';
import { LogicSimulationWorkspace } from '../LogicSimulationWorkspace';
import { ProjectTree } from '../../panels/EmbeddedPlatform/ProjectTree';
import { CodeEditor } from '../../panels/EmbeddedPlatform/CodeEditor';
import { SerialMonitor } from '../../panels/EmbeddedPlatform/SerialMonitor';
import { ConsolePanel } from '../../panels/EmbeddedPlatform/ConsolePanel';
import { DigitalTwinStudio } from '../../panels/FPGAPlatform/DigitalTwinStudio';
import {
  createEmbeddedBuildFingerprint,
  EmbeddedToolchainAdapter,
} from '../../../core/tal/EmbeddedToolchainAdapter';
import {
  DEFAULT_DEVICES,
  DEFAULT_PROGRAMMERS,
  INITIAL_EMBEDDED_FILES,
} from '../../panels/EmbeddedPlatform/constants';
import type {
  EmbeddedConsoleLogEntry,
  EmbeddedProject,
} from '../../panels/EmbeddedPlatform/types';
import type { TopBarActivity } from '../fpga/topBarProgress';

export type MicrocontrollerTab = 'overview' | 'board' | 'sim' | 'firmware' | 'serial' | 'specs';

export function resolveDefaultDeviceIdForProject(projectId: string | null | undefined): string {
  const lower = (projectId ?? '').toLowerCase();
  if (lower.includes('stm32') || lower.includes('f103')) return 'stm32f4_discovery';
  if (lower.includes('esp32')) return 'esp32_wroom';
  if (lower.includes('pico') || lower.includes('rp2040')) return 'rp2040_pico';
  if (lower.includes('8051')) return 'intel_8051';
  if (lower.includes('pic')) return 'pic16f877a';
  if (lower.includes('msp430')) return 'msp430g2553';
  return 'avr_atmega328p';
}

export function createInitialEmbeddedProject(
  projectName: string,
  targetProjectId: string | null | undefined
): EmbeddedProject {
  const deviceId = resolveDefaultDeviceIdForProject(targetProjectId);
  const device = DEFAULT_DEVICES.find((d) => d.id === deviceId) || DEFAULT_DEVICES[0];
  return {
    id: `mcu_${device.id}`,
    name: projectName || 'Untitled Project',
    deviceId: device.id,
    componentId: targetProjectId || 'blinky_uno',
    files: JSON.parse(JSON.stringify(INITIAL_EMBEDDED_FILES)),
    activeFilePath: 'src/main.c',
    openFilePaths: ['src/main.c', 'include/main.h'],
    settings: {
      baudRate: device.supportedBaudRates.includes(115200) ? 115200 : device.supportedBaudRates[0],
      compilerFlags: '-Wall -g',
      optimization: 'Os',
      port: device.family === 'ESP32' ? '/dev/ttyUSB0' : device.family === 'AVR' ? '/dev/ttyACM0' : 'COM3',
      programmerId: device.defaultProgrammerId,
    },
  };
}

interface MicrocontrollerWorkspaceProps {
  circuitContext: WorkspaceContextData;
  activeTab: MicrocontrollerTab;
  project: EmbeddedProject;
  onUpdateProject: React.Dispatch<React.SetStateAction<EmbeddedProject>>;
  onNotify: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  runTriggerCounter?: number;
  verificationStatus?: CircuitVerificationStatus;
  onVerifyDesign?: () => void;
  isDesktopConsoleOpen?: boolean;
  isMobileConsoleOpen?: boolean;
  onSetDesktopConsoleOpen?: (open: boolean) => void;
  onSetMobileConsoleOpen?: (open: boolean) => void;
  onIssuesCountChange?: (count: number) => void;
  onActivityChange?: (activity: TopBarActivity | null) => void;
}

const QUICK_SERIAL_COMMANDS = ['PING', 'STATUS', 'LED ON', 'LED OFF', 'RESET'];

export const MicrocontrollerWorkspace: React.FC<MicrocontrollerWorkspaceProps> = ({
  circuitContext,
  activeTab,
  project,
  onUpdateProject,
  onNotify,
  runTriggerCounter = 0,
  isDesktopConsoleOpen,
  isMobileConsoleOpen,
  onSetDesktopConsoleOpen,
  onSetMobileConsoleOpen,
  onIssuesCountChange,
  onActivityChange,
}) => {
  const toolchain = useMemo(() => new EmbeddedToolchainAdapter(), []);

  const [consoleLogs, setConsoleLogs] = useState<Record<string, EmbeddedConsoleLogEntry[]>>({
    build: [],
    programming: [],
    toolchain: [],
    error: [],
  });
  const [serialLogs, setSerialLogs] = useState<EmbeddedConsoleLogEntry[]>([]);
  const [isBuilding, setIsBuilding] = useState(false);
  const [isFlashing, setIsFlashing] = useState(false);
  const [isErasing, setIsErasing] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [builtOutput, setBuiltOutput] = useState<{
    fingerprint: string;
    size: number;
    percent: number;
  } | null>(null);
  const [programmedFingerprint, setProgrammedFingerprint] = useState<string | null>(null);
  const [flashProgress, setFlashProgress] = useState(0);

  // Inner Slides: Left (Files / Presets / Devices), Right (Target Inspector), Bottom (ConsolePanel)
  const [localDesktopBottomOpen, setLocalDesktopBottomOpen] = useState(true);
  const [localMobileBottomOpen, setLocalMobileBottomOpen] = useState(false);
  const [consoleHeight, setConsoleHeight] = useState(200);
  const [consoleDefaultTab, setConsoleDefaultTab] = useState<string>('build');
  const [isDesktopLeftOpen, setIsDesktopLeftOpen] = useState(true);
  const [isMobileLeftOpen, setIsMobileLeftOpen] = useState(false);
  const [isDesktopRightOpen, setIsDesktopRightOpen] = useState(true);
  const [isMobileRightOpen, setIsMobileRightOpen] = useState(false);

  const desktopBottomOpen = isDesktopConsoleOpen ?? localDesktopBottomOpen;
  const mobileBottomOpen = isMobileConsoleOpen ?? localMobileBottomOpen;
  const setDesktopBottomOpen = onSetDesktopConsoleOpen ?? setLocalDesktopBottomOpen;
  const setMobileBottomOpen = onSetMobileConsoleOpen ?? setLocalMobileBottomOpen;

  const issueCount = consoleLogs.error?.length ?? 0;

  useEffect(() => {
    onIssuesCountChange?.(issueCount);
  }, [issueCount, onIssuesCountChange]);

  const device = useMemo(
    () => DEFAULT_DEVICES.find((d) => d.id === project.deviceId) || DEFAULT_DEVICES[0],
    [project.deviceId]
  );

  const programmer = useMemo(
    () => DEFAULT_PROGRAMMERS.find((p) => p.id === project.settings.programmerId) || DEFAULT_PROGRAMMERS[0],
    [project.settings.programmerId]
  );

  const buildFingerprint = useMemo(
    () => createEmbeddedBuildFingerprint(project, device),
    [project, device]
  );
  const buildFingerprintRef = useRef(buildFingerprint);
  buildFingerprintRef.current = buildFingerprint;
  const isBuilt = builtOutput?.fingerprint === buildFingerprint;
  const isProgrammed = programmedFingerprint === buildFingerprint;
  const buildSizeInfo =
    isBuilt && builtOutput
      ? { size: builtOutput.size, percent: builtOutput.percent }
      : null;

  useEffect(() => {
    if (!onActivityChange) return;
    if (isFlashing) {
      onActivityChange({
        status: 'running',
        label: `Flashing Firmware (${flashProgress}%)`,
        detail: `${device.name} via ${programmer.name}`,
        progress: flashProgress > 0 ? flashProgress : 15,
        indeterminate: flashProgress <= 0,
        source: 'mcu',
      });
    } else if (isBuilding) {
      onActivityChange({
        status: 'running',
        label: `Building ${device.name}`,
        detail: `Compiling firmware with ${device.toolchainType}`,
        progress: 45,
        indeterminate: true,
        source: 'mcu',
      });
    } else if (isErasing) {
      onActivityChange({
        status: 'running',
        label: 'Erasing Flash Memory',
        detail: `${device.name} via ${programmer.name}`,
        progress: 50,
        indeterminate: true,
        source: 'mcu',
      });
    } else if (isResetting) {
      onActivityChange({
        status: 'running',
        label: 'Resetting Target MCU',
        detail: device.name,
        progress: 60,
        indeterminate: true,
        source: 'mcu',
      });
    } else {
      onActivityChange(null);
    }
    return () => {
      onActivityChange(null);
    };
  }, [
    isBuilding,
    isFlashing,
    flashProgress,
    isErasing,
    isResetting,
    device.name,
    device.toolchainType,
    programmer.name,
    onActivityChange,
  ]);

  const openConsoleToTab = (tab: string) => {
    setConsoleDefaultTab(tab);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setMobileBottomOpen(true);
    } else {
      setDesktopBottomOpen(true);
    }
  };

  const appendLog = (tabId: string, text: string, type: EmbeddedConsoleLogEntry['type'] = 'info') => {
    const entry: EmbeddedConsoleLogEntry = {
      timestamp: new Date().toLocaleTimeString([], { hour12: false }),
      text,
      type,
    };
    setConsoleLogs((prev) => {
      const updated = { ...prev };
      updated[tabId] = [...(updated[tabId] || []), entry].slice(-500);
      if (type === 'error' || type === 'warning') {
        updated.error = [...(updated.error || []), entry].slice(-500);
      }
      return updated;
    });
  };

  const handleSelectFile = (path: string) => {
    onUpdateProject((prev) => ({
      ...prev,
      openFilePaths: prev.openFilePaths.includes(path) ? prev.openFilePaths : [...prev.openFilePaths, path],
      activeFilePath: path,
    }));
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsMobileLeftOpen(false);
    }
  };

  const handleCreateFile = (path: string, content: string) => {
    const name = path.split('/').pop() || path;
    const ext = name.split('.').pop() || '';
    const language: 'c' | 'h' | 'json' | 'log' | 'makefile' =
      ext === 'h' ? 'h' : ext === 'json' ? 'json' : ext === 'makefile' ? 'makefile' : 'c';
    onUpdateProject((prev) => ({
      ...prev,
      files: {
        ...prev.files,
        [path]: { name, path, content, language },
      },
      openFilePaths: prev.openFilePaths.includes(path) ? prev.openFilePaths : [...prev.openFilePaths, path],
      activeFilePath: path,
    }));
    setBuiltOutput(null);
    setProgrammedFingerprint(null);
    appendLog('build', `Created file ${path}`, 'success');
  };

  const handleDeleteFile = (path: string) => {
    onUpdateProject((prev) => {
      const nextFiles = { ...prev.files };
      delete nextFiles[path];
      const nextOpen = prev.openFilePaths.filter((p) => p !== path);
      return {
        ...prev,
        files: nextFiles,
        openFilePaths: nextOpen,
        activeFilePath: prev.activeFilePath === path ? nextOpen[0] ?? null : prev.activeFilePath,
      };
    });
    setBuiltOutput(null);
    setProgrammedFingerprint(null);
    appendLog('build', `Deleted file ${path}`, 'warning');
  };

  const handleUpdateFile = (path: string, content: string) => {
    onUpdateProject((prev) => {
      const file = prev.files[path];
      if (!file) return prev;
      return {
        ...prev,
        files: {
          ...prev.files,
          [path]: { ...file, content, isDirty: true },
        },
      };
    });
  };

  const handleCloseFile = (path: string) => {
    onUpdateProject((prev) => {
      const nextOpen = prev.openFilePaths.filter((p) => p !== path);
      return {
        ...prev,
        openFilePaths: nextOpen,
        activeFilePath: prev.activeFilePath === path ? nextOpen[0] ?? null : prev.activeFilePath,
      };
    });
  };

  const handleBuild = async (): Promise<boolean> => {
    const fingerprintAtStart = buildFingerprint;
    setIsBuilding(true);
    openConsoleToTab('build');
    appendLog('build', `Building firmware for ${device.name}...`, 'info');
    try {
      const res = await toolchain.build(project, device, programmer);
      res.logs.forEach((l) => appendLog('build', l.text, l.type));
      if (res.success) {
        setBuiltOutput({
          fingerprint: fingerprintAtStart,
          size: res.binarySize,
          percent: res.flashPercentage,
        });
        if (buildFingerprintRef.current !== fingerprintAtStart) {
          onNotify('Project or target changed during build. Build the current version before flashing.', 'warning');
          return false;
        }
        onNotify('Firmware build completed.', 'success');
        return true;
      } else {
        setBuiltOutput(null);
        setConsoleDefaultTab('error');
        onNotify('Firmware build failed — inspect issues console.', 'error');
        return false;
      }
    } catch (err: any) {
      setBuiltOutput(null);
      appendLog('build', `Build error: ${err?.message || err}`, 'error');
      setConsoleDefaultTab('error');
      onNotify(err?.message || 'Build backend offline.', 'error');
      return false;
    } finally {
      setIsBuilding(false);
    }
  };

  const handleFlash = async () => {
    const fingerprintAtStart = buildFingerprint;
    if (!isBuilt && !(await handleBuild())) {
      return;
    }
    if (buildFingerprintRef.current !== fingerprintAtStart) {
      onNotify('Project or target changed before flashing. Build the current version first.', 'warning');
      return;
    }
    setIsFlashing(true);
    setFlashProgress(0);
    openConsoleToTab('programming');
    appendLog('programming', `Flashing ${device.name} via ${programmer.name}...`, 'info');
    try {
      const res = await toolchain.flash(project, device, programmer, (p) => setFlashProgress(p));
      res.logs.forEach((l) => appendLog('programming', l.text, l.type));
      setProgrammedFingerprint(res.success ? fingerprintAtStart : null);
      if (res.success) {
        onNotify('Device flashed successfully.', 'success');
      } else {
        setConsoleDefaultTab('error');
        onNotify('Flashing failed — check programmer logs.', 'error');
      }
    } catch (err: any) {
      appendLog('programming', `Flash error: ${err?.message || err}`, 'error');
      setConsoleDefaultTab('error');
      onNotify(err?.message || 'Flash backend offline.', 'error');
    } finally {
      setIsFlashing(false);
    }
  };

  const handleErase = async () => {
    setIsErasing(true);
    openConsoleToTab('programming');
    try {
      const res = await toolchain.erase(project, device, programmer);
      res.logs.forEach((l) => appendLog('programming', l.text, l.type));
      if (res.success) {
        setProgrammedFingerprint(null);
      }
      onNotify(res.success ? 'Flash memory erased.' : 'Erase failed.', res.success ? 'success' : 'error');
    } catch (err: any) {
      appendLog('programming', `Erase error: ${err?.message || err}`, 'error');
      onNotify(err?.message || 'Erase backend offline.', 'error');
    } finally {
      setIsErasing(false);
    }
  };

  const handleReset = async () => {
    setIsResetting(true);
    openConsoleToTab('programming');
    try {
      const res = await toolchain.reset(project, device, programmer);
      res.logs.forEach((l) => appendLog('programming', l.text, l.type));
      onNotify(res.success ? 'MCU reset complete.' : 'Reset failed.', res.success ? 'success' : 'error');
    } catch (err: any) {
      appendLog('programming', `Reset error: ${err?.message || err}`, 'error');
      onNotify(err?.message || 'Reset backend offline.', 'error');
    } finally {
      setIsResetting(false);
    }
  };

  useEffect(() => {
    if (runTriggerCounter === 0) return;
    if (activeTab === 'firmware' || activeTab === 'specs') {
      void handleBuild();
    } else if (activeTab === 'serial') {
      void handleFlash();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runTriggerCounter]);

  const statusSummary = {
    deviceName: device.name,
    toolchain: device.toolchainType,
    isBuilding,
    isFlashing,
    flashProgress,
    isBuilt,
    isProgrammed,
    buildSizeBytes: buildSizeInfo?.size,
    flashPercent: buildSizeInfo?.percent,
  };

  // Unified Single-Window Circuit + Digital Twin Bench
  if (activeTab === 'board') {
    return (
      <div className="flex-1 flex overflow-hidden min-h-0">
        <DigitalTwinStudio
          projectId={project.componentId || project.deviceId}
          deviceId={project.deviceId}
          isMcuMode
          isProgrammed={isProgrammed}
          runTriggerCounter={runTriggerCounter}
          onSelectDevice={(nextDeviceId) => {
            const nextDev = DEFAULT_DEVICES.find((d) => d.id === nextDeviceId);
            if (!nextDev) return;
            onUpdateProject((prev) => ({
              ...prev,
              deviceId: nextDev.id,
              settings: {
                ...prev.settings,
                programmerId: nextDev.defaultProgrammerId,
              },
            }));
          }}
        />
      </div>
    );
  }

  // Live Real-World Simulation Tab — has Left, Right, and Bottom Slides via LogicSimulationWorkspace
  if (activeTab === 'sim') {
    return (
      <div className="flex-1 flex overflow-hidden min-h-0">
        <LogicSimulationWorkspace {...circuitContext} />
      </div>
    );
  }

  const toggleLeftSlide = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsMobileLeftOpen((v) => !v);
    } else {
      setIsDesktopLeftOpen((v) => !v);
    }
  };

  const toggleRightSlide = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsMobileRightOpen((v) => !v);
    } else {
      setIsDesktopRightOpen((v) => !v);
    }
  };

  const sendQuickSerialCommand = (cmd: string) => {
    const timestamp = new Date().toLocaleTimeString([], { hour12: false });
    setSerialLogs((prev) => [
      ...prev.slice(-498),
      { timestamp, text: `TX > ${cmd}`, type: 'info' },
      { timestamp, text: isProgrammed ? `ACK [${device.family}]: ${cmd} OK` : 'WARN: Flash firmware first', type: isProgrammed ? 'success' : 'warning' },
    ]);
  };

  const renderLeftSlide = (onClose?: () => void) => {
    if (activeTab === 'firmware') {
      return (
        <ProjectTree
          project={project}
          deviceName={device.name}
          onSelectFile={handleSelectFile}
          onCreateFile={handleCreateFile}
          onDeleteFile={handleDeleteFile}
          onClose={onClose}
        />
      );
    }

    if (activeTab === 'serial') {
      return (
        <div className="w-[248px] h-full bg-[#0b101b] border-r border-[#1e293b] flex flex-col text-slate-200 select-none">
          <div className="h-10 px-3 border-b border-[#1e293b] bg-[#080c15] flex items-center justify-between shrink-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">Serial Presets</span>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Left Slide"
                className="w-7 h-7 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 border-none bg-transparent cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">1-Tap Commands</div>
              <div className="space-y-1.5">
                {QUICK_SERIAL_COMMANDS.map((cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    onClick={() => sendQuickSerialCommand(cmd)}
                    className="w-full min-h-[40px] px-2.5 rounded-xl bg-[#11192b] hover:bg-[#19253f] border border-[#22304a] text-xs font-mono text-slate-100 flex items-center justify-between cursor-pointer"
                  >
                    <span>{cmd}</span>
                    <Send className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">Baud Rate</div>
              <div className="grid grid-cols-2 gap-1.5">
                {device.supportedBaudRates.map((baud) => (
                  <button
                    key={baud}
                    type="button"
                    onClick={() =>
                      onUpdateProject((prev) => ({ ...prev, settings: { ...prev.settings, baudRate: baud } }))
                    }
                    className={`h-9 rounded-lg border text-[11px] font-mono tabular-nums cursor-pointer ${
                      project.settings.baudRate === baud
                        ? 'bg-amber-500/20 border-amber-400/50 text-amber-200 font-bold'
                        : 'bg-[#11192b] border-[#22304a] text-slate-400 hover:text-white'
                    }`}
                  >
                    {baud}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      );
    }

    // specs left slide: Target MCU catalog switcher
    return (
      <div className="w-[248px] h-full bg-[#0b101b] border-r border-[#1e293b] flex flex-col text-slate-200 select-none">
        <div className="h-10 px-3 border-b border-[#1e293b] bg-[#080c15] flex items-center justify-between shrink-0">
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">MCU Targets</span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Left Slide"
              className="w-7 h-7 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 border-none bg-transparent cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
          {DEFAULT_DEVICES.map((dev) => {
            const active = dev.id === device.id;
            return (
              <button
                key={dev.id}
                type="button"
                onClick={() =>
                  onUpdateProject((prev) => ({
                    ...prev,
                    deviceId: dev.id,
                    settings: {
                      ...prev.settings,
                      programmerId: dev.defaultProgrammerId,
                    },
                  }))
                }
                className={`w-full min-h-[44px] px-2.5 py-2 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  active
                    ? 'bg-amber-500/15 border-amber-400/45 text-amber-100'
                    : 'bg-[#11192b] border-[#22304a] text-slate-300 hover:bg-[#18243d]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{dev.name}</div>
                  <div className="text-[10px] font-mono text-slate-400">{dev.family} · {dev.operatingVoltage}</div>
                </div>
                {active && <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const renderRightSlide = (onClose?: () => void) => (
    <div className="w-[264px] h-full bg-[#0b101b] border-l border-[#1e293b] flex flex-col text-slate-200 select-none shrink-0">
      <div className="h-10 px-3 border-b border-[#1e293b] bg-[#080c15] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Cpu className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-200 truncate">
            Target Inspector
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Right Slide"
            className="w-7 h-7 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 border-none bg-transparent cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        <div className="rounded-xl bg-[#11192b] border border-[#22304a] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white truncate">{device.name}</span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/35 text-amber-300 shrink-0">
              {device.operatingVoltage}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
            <div className="rounded-lg bg-[#080c15] border border-[#1d2942] px-2 py-1.5">
              <div className="text-[9px] text-slate-500 uppercase">Flash</div>
              <div className="text-white font-bold tabular-nums">{device.flashKb} KB</div>
            </div>
            <div className="rounded-lg bg-[#080c15] border border-[#1d2942] px-2 py-1.5">
              <div className="text-[9px] text-slate-500 uppercase">SRAM</div>
              <div className="text-white font-bold tabular-nums">{device.sramKb} KB</div>
            </div>
          </div>
          <div className="text-[10.5px] font-mono text-slate-400 space-y-0.5 pt-1">
            <div className="flex justify-between gap-2">
              <span>Port</span>
              <span className="text-cyan-300 truncate">{project.settings.port}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Programmer</span>
              <span className="text-slate-200 truncate">{programmer.name}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Status</span>
              <span className={isProgrammed ? 'text-emerald-300 font-bold' : isBuilt ? 'text-cyan-300 font-bold' : 'text-slate-400'}>
                {isProgrammed ? 'Flashed' : isBuilt ? 'Built' : 'Standby'}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleBuild()}
            disabled={isBuilding}
            className="min-h-[40px] px-2.5 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-400/40 text-cyan-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {isBuilding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wrench className="w-3.5 h-3.5" />}
            <span>Build</span>
          </button>
          <button
            type="button"
            onClick={() => void handleFlash()}
            disabled={isFlashing}
            className="min-h-[40px] px-2.5 rounded-xl bg-amber-600/20 hover:bg-amber-600/35 border border-amber-400/45 text-amber-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {isFlashing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
            <span>{isFlashing ? `${flashProgress}%` : 'Flash'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleErase()}
            disabled={isErasing}
            className="min-h-[38px] px-2.5 rounded-xl bg-[#0e1525] hover:bg-rose-500/15 border border-[#202d47] text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Erase</span>
          </button>
          <button
            type="button"
            onClick={() => void handleReset()}
            disabled={isResetting}
            className="min-h-[38px] px-2.5 rounded-xl bg-[#0e1525] hover:bg-[#162038] border border-[#202d47] text-cyan-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isResetting ? 'animate-spin' : ''}`} />
            <span>Reset</span>
          </button>
        </div>

        {buildSizeInfo && (
          <div className="rounded-xl bg-emerald-500/5 border border-emerald-500/25 p-3 space-y-1.5">
            <div className="flex justify-between text-[10.5px] font-mono text-emerald-300 tabular-nums">
              <span>Footprint</span>
              <span>{buildSizeInfo.percent}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full"
                style={{ width: `${Math.min(100, buildSizeInfo.percent)}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );

  const isLeftOpen = isDesktopLeftOpen || isMobileLeftOpen;
  const isRightOpen = isDesktopRightOpen || isMobileRightOpen;

  // Shared 3-slide shell for firmware, serial, and specs (matches FPGA & Circuit workspaces)
  return (
    <div className="flex-1 flex flex-col overflow-hidden min-h-0 bg-[#060a13]">
      {/* Main 3-Slide Workspace Shell */}
      <div className="flex-1 flex overflow-hidden relative min-h-0">
        {/* Desktop Left Slide */}
        {isDesktopLeftOpen && (
          <div className="hidden md:flex h-full shrink-0" data-testid="desktop-mcu-left-slide">
            {renderLeftSlide(() => setIsDesktopLeftOpen(false))}
          </div>
        )}

        {/* Mobile Left Slide Drawer */}
        {isMobileLeftOpen && (
          <>
            <div
              className="md:hidden absolute inset-0 bg-slate-950/60 backdrop-blur-[1px] z-30"
              onClick={() => setIsMobileLeftOpen(false)}
            />
            <div
              data-testid="mobile-mcu-left-drawer"
              className="md:hidden absolute inset-y-0 left-0 z-40 flex h-full max-w-[85vw] shadow-2xl"
            >
              {renderLeftSlide(() => setIsMobileLeftOpen(false))}
            </div>
          </>
        )}

        {/* Center Content + Bottom Console Slide */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden relative">
          {/* Left Edge Slide Handle */}
          <button
            type="button"
            data-testid="mcu-left-edge-toggle"
            onClick={toggleLeftSlide}
            aria-label={isLeftOpen ? 'Collapse files panel' : 'Open files panel'}
            aria-expanded={isLeftOpen}
            title={isLeftOpen ? 'Collapse left panel' : 'Open left panel'}
            className="absolute left-0 top-1/2 -translate-y-1/2 z-20 w-7 sm:w-6 min-h-[48px] rounded-r-xl bg-[#0a101d]/95 hover:bg-[#131d34] border border-l-0 border-[#24324c] text-slate-300 hover:text-white flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.55)] cursor-pointer transition-colors touch-manipulation"
          >
            {isLeftOpen ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
          </button>

          {/* Right Edge Slide Handle */}
          <button
            type="button"
            data-testid="mcu-right-edge-toggle"
            onClick={toggleRightSlide}
            aria-label={isRightOpen ? 'Collapse target inspector' : 'Open target inspector'}
            aria-expanded={isRightOpen}
            title={isRightOpen ? 'Collapse inspector panel' : 'Open inspector panel'}
            className="absolute right-0 top-1/2 -translate-y-1/2 z-20 w-7 sm:w-6 min-h-[48px] rounded-l-xl bg-[#0a101d]/95 hover:bg-[#131d34] border border-r-0 border-[#24324c] text-slate-300 hover:text-white flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.55)] cursor-pointer transition-colors touch-manipulation"
          >
            {isRightOpen ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>

          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {activeTab === 'firmware' && (
              <CodeEditor
                project={project}
                onUpdateFile={handleUpdateFile}
                onCloseFile={handleCloseFile}
                onSelectFile={handleSelectFile}
              />
            )}

            {activeTab === 'serial' && (
              <div className="flex-1 flex flex-col overflow-hidden min-h-0 p-3 sm:p-4 gap-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2 min-w-0">
                    <Cpu size={16} className="text-amber-400 shrink-0" />
                    <h2 className="text-[14px] font-bold text-white whitespace-nowrap">Serial Monitor</h2>
                    <span className="text-[11px] font-mono text-slate-400 truncate">
                      {device.name} · {project.settings.port} @ {project.settings.baudRate} bps
                    </span>
                  </div>
                  <span
                    className={`text-[10.5px] font-mono font-bold px-2 py-0.5 rounded border ${
                      isProgrammed
                        ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                        : 'bg-[#0e1420] border-[#1e293b] text-slate-400'
                    }`}
                  >
                    {isFlashing ? `Flashing ${flashProgress}%` : isProgrammed ? 'Flashed' : 'Standby'}
                  </span>
                </div>
                <div className="flex-1 min-h-0 rounded-xl border border-[#1d2942] bg-[#0b111e] overflow-hidden p-3 flex flex-col">
                  <SerialMonitor
                    port={project.settings.port}
                    baudRate={project.settings.baudRate}
                    isProgrammed={isProgrammed}
                    onAddLog={(log) => setSerialLogs((prev) => [...prev.slice(-499), log])}
                    serialLogs={serialLogs}
                    onClearSerialLogs={() => setSerialLogs([])}
                    onBaudChange={(baud) =>
                      onUpdateProject((prev) => ({ ...prev, settings: { ...prev.settings, baudRate: baud } }))
                    }
                    onPortChange={(port) =>
                      onUpdateProject((prev) => ({ ...prev, settings: { ...prev.settings, port } }))
                    }
                    supportedBaudRates={device.supportedBaudRates}
                  />
                </div>
              </div>
            )}

            {activeTab === 'specs' && (
              <div className="flex-1 overflow-y-auto min-h-0 p-5 sm:p-6">
                <div className="max-w-4xl mx-auto flex flex-col gap-5">
                  <div className="flex items-center justify-between gap-4 flex-wrap">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 text-[10px] font-bold uppercase tracking-[0.08em] text-amber-300">
                          {device.family}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">{device.architecture}</span>
                      </div>
                      <h2 className="text-[22px] font-bold text-white tracking-tight">{device.name}</h2>
                    </div>
                    <span
                      className={`text-[11px] font-mono font-semibold px-2.5 py-1 rounded-lg border ${
                        isBuilt
                          ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                          : 'bg-[#0b111f] border-[#1d2942] text-slate-400'
                      }`}
                    >
                      {isBuilding ? 'Compiling...' : isBuilt ? 'Firmware Ready' : 'Not Built'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div className="rounded-xl bg-[#0b111f] border border-[#1d2942] p-4">
                      <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">Flash</div>
                      <div className="text-[18px] font-mono font-bold text-white mt-1 tabular-nums">{device.flashKb} KB</div>
                    </div>
                    <div className="rounded-xl bg-[#0b111f] border border-[#1d2942] p-4">
                      <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">SRAM</div>
                      <div className="text-[18px] font-mono font-bold text-white mt-1 tabular-nums">{device.sramKb} KB</div>
                    </div>
                    <div className="rounded-xl bg-[#0b111f] border border-[#1d2942] p-4">
                      <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">Voltage</div>
                      <div className="text-[18px] font-mono font-bold text-amber-300 mt-1 tabular-nums">{device.operatingVoltage}</div>
                    </div>
                    <div className="rounded-xl bg-[#0b111f] border border-[#1d2942] p-4">
                      <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">Toolchain</div>
                      <div className="text-[12px] font-mono font-bold text-sky-300 mt-1 truncate">{device.toolchainType}</div>
                    </div>
                  </div>

                  {buildSizeInfo && (
                    <div className="rounded-xl bg-emerald-500/5 border border-emerald-500/25 p-4 flex flex-col gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-emerald-300 flex items-center gap-1.5">
                        <Database size={13} /> Firmware Footprint
                      </span>
                      <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
                        <div
                          className="bg-emerald-500 h-full rounded-full transition-all"
                          style={{ width: `${Math.min(100, buildSizeInfo.percent)}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[11px] font-mono text-slate-400 tabular-nums">
                        <span>{(buildSizeInfo.size / 1024).toFixed(1)} KB used</span>
                        <span className="text-emerald-300 font-semibold">{buildSizeInfo.percent}% of Flash</span>
                      </div>
                    </div>
                  )}

                  <div className="rounded-xl bg-[#0b111f] border border-[#1d2942] p-5 flex flex-col gap-4">
                    <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.08em] text-slate-300">
                      <Sliders size={14} className="text-amber-400" />
                      <span>Toolchain &amp; Programmer Settings</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="flex flex-col gap-1.5">
                        <label className="text-[10.5px] font-semibold text-slate-400">Programmer Interface</label>
                        <select
                          value={project.settings.programmerId}
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              settings: { ...prev.settings, programmerId: e.target.value },
                            }))
                          }
                          className="h-9 px-3 rounded-lg bg-[#060a13] border border-[#222f4a] text-[12px] text-white outline-none focus:border-amber-400"
                        >
                          {DEFAULT_PROGRAMMERS.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <label className="text-[10.5px] font-semibold text-slate-400">Compiler Flags</label>
                        <input
                          type="text"
                          value={project.settings.compilerFlags}
                          onChange={(e) =>
                            onUpdateProject((prev) => ({
                              ...prev,
                              settings: { ...prev.settings, compilerFlags: e.target.value },
                            }))
                          }
                          className="h-9 px-3 rounded-lg bg-[#060a13] border border-[#222f4a] text-[12px] font-mono text-white outline-none focus:border-amber-400"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Desktop Bottom Slide Console */}
          {desktopBottomOpen && (
            <div className="hidden md:block shrink-0" data-testid="desktop-mcu-console-bottom">
              <ConsolePanel
                dock="bottom"
                height={consoleHeight}
                onResize={setConsoleHeight}
                onClose={() => setDesktopBottomOpen(false)}
                logs={consoleLogs}
                onClearLogs={(tabId) => setConsoleLogs((prev) => ({ ...prev, [tabId]: [] }))}
                defaultTab={consoleDefaultTab}
                statusSummary={statusSummary}
              />
            </div>
          )}
        </div>

        {/* Desktop Right Slide Inspector */}
        {isDesktopRightOpen && (
          <div className="hidden md:flex h-full shrink-0" data-testid="desktop-mcu-right-slide">
            {renderRightSlide(() => setIsDesktopRightOpen(false))}
          </div>
        )}

        {/* Mobile Right Slide Drawer */}
        {isMobileRightOpen && (
          <>
            <div
              className="md:hidden absolute inset-0 bg-slate-950/60 backdrop-blur-[1px] z-30"
              onClick={() => setIsMobileRightOpen(false)}
            />
            <div
              data-testid="mobile-mcu-right-drawer"
              className="md:hidden absolute inset-y-0 right-0 z-40 flex h-full max-w-[85vw] shadow-2xl"
            >
              {renderRightSlide(() => setIsMobileRightOpen(false))}
            </div>
          </>
        )}

        {/* Mobile Bottom Slide Drawer (< md) */}
        {mobileBottomOpen && (
          <>
            <div
              className="md:hidden absolute inset-0 bg-slate-950/60 backdrop-blur-[1px] z-30"
              onClick={() => setMobileBottomOpen(false)}
            />
            <div
              data-testid="mobile-mcu-console-drawer"
              className="md:hidden absolute inset-x-0 bottom-0 z-40 h-[55vh] max-h-[400px] flex flex-col shadow-2xl"
            >
              <ConsolePanel
                dock="bottom"
                height={280}
                onClose={() => setMobileBottomOpen(false)}
                logs={consoleLogs}
                onClearLogs={(tabId) => setConsoleLogs((prev) => ({ ...prev, [tabId]: [] }))}
                defaultTab={consoleDefaultTab}
                statusSummary={statusSummary}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
};

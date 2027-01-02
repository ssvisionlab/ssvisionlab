import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Upload,
  Download,
  HardDrive,
  Share2,
  AlertCircle,
  CheckCircle,
  FileJson,
  Loader2,
  RefreshCw,
  Trash2,
  Save,
  AlertTriangle,
  FolderOpen,
} from 'lucide-react';
import { Workspace } from '../../editor/workspace/Workspace';
import { ProjectSerializer } from '../../editor/workspace/ProjectSerializer';
import { DRIVE_ROOT_FOLDER_NAME } from '../../core/cloud/driveManifest';
import {
  getDriveAccessToken,
  signInWithGoogleDrive,
} from '../../core/cloud/firebaseAuth';
import {
  DriveProjectSummary,
  deleteDriveProject,
  listDriveProjects,
  saveWorkspaceProjectToDrive,
} from '../../core/cloud/googleDriveService';
import type { WorkspaceFamily } from '../../core/services/workspaceRouting';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import {
  IDLE_PROJECT_OPERATION,
  OperationProgressBar,
  type ProjectOperationState,
} from '../components/OperationProgressBar';
import {
  countPlacedCircuitParts,
  deleteLocalSavedProject,
  downloadProjectBlob,
  isDuplicateProjectName,
  listLocalSavedProjects,
  parseWorkspaceLocalBundle,
  sanitizeProjectFilename,
  serializeWorkspaceLocalBundle,
  upsertLocalSavedProject,
  type LocalSavedProjectRecord,
  type ParsedWorkspaceBundle,
} from '../../core/utils/projectFileTransfer';

interface SaveLoadDialogProps {
  readonly workspace: Workspace;
  readonly isOpen: boolean;
  readonly mode: 'save' | 'load' | 'new' | 'delete' | 'share';
  readonly initialTab?: 'local' | 'drive' | 'share';
  readonly workspaceFamily?: WorkspaceFamily;
  readonly embeddedProject?: Record<string, unknown> | null;
  readonly onLoadEmbeddedProject?: (embedded: Record<string, unknown>) => void;
  readonly onResetEmbeddedProject?: () => void;
  readonly activeDriveFolderId?: string | null;
  readonly onActiveDriveFolderIdChange?: (folderId: string | null) => void;
  readonly onClose: () => void;
  readonly onUpdate: () => void;
  readonly projectName: string;
  readonly onProjectNameChange: (name: string) => void;
  readonly onProjectLoaded?: (name: string) => void;
  readonly onProjectReset?: () => void;
}

interface PendingDeleteTarget {
  source: 'drive' | 'local';
  id: string;
  name: string;
}

export const SaveLoadDialog: React.FC<SaveLoadDialogProps> = ({
  workspace,
  isOpen,
  mode,
  initialTab = 'drive',
  workspaceFamily = 'circuit',
  embeddedProject = null,
  onLoadEmbeddedProject,
  onResetEmbeddedProject,
  activeDriveFolderId: externalDriveFolderId = null,
  onActiveDriveFolderIdChange,
  onClose,
  onUpdate,
  projectName: initialProjectName,
  onProjectNameChange,
  onProjectLoaded,
  onProjectReset,
}) => {
  const effectiveScope: 'local' | 'drive' | 'share' =
    mode === 'share' || initialTab === 'share'
      ? 'share'
      : initialTab === 'local'
        ? 'local'
        : 'drive';
  const [projectName, setProjectName] = useState(initialProjectName);
  const [projectDesc, setProjectDesc] = useState('A project designed in SSVisionLab.');

  // Local Load & Saved States
  const [dragActive, setDragActive] = useState(false);
  const [loadedFile, setLoadedFile] = useState<File | null>(null);
  const [loadedRawText, setLoadedRawText] = useState<string>('');
  const [parsedBundle, setParsedBundle] = useState<ParsedWorkspaceBundle | null>(null);
  const [localProjects, setLocalProjects] = useState<LocalSavedProjectRecord[]>([]);
  const [pendingDelete, setPendingDelete] = useState<PendingDeleteTarget | null>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [operation, setOperation] = useState<ProjectOperationState>(IDLE_PROJECT_OPERATION);

  // Share States
  const [shareUrl, setShareUrl] = useState('');

  // Google Drive States
  const [isDriveBusy, setIsDriveBusy] = useState(false);
  const [driveProjects, setDriveProjects] = useState<DriveProjectSummary[]>([]);
  const [hasDriveToken, setHasDriveToken] = useState<boolean>(() => Boolean(getDriveAccessToken()));
  const [internalDriveFolderId, setInternalDriveFolderId] = useState<string | null>(externalDriveFolderId);

  const effectiveDriveFolderId = externalDriveFolderId ?? internalDriveFolderId;
  const updateDriveFolderId = (nextId: string | null) => {
    setInternalDriveFolderId(nextId);
    onActiveDriveFolderIdChange?.(nextId);
  };

  const fileInputRef = useRef<HTMLInputElement>(null);

  const localWorkspaceType: Exclude<WorkspaceFamily, 'fpga'> =
    workspaceFamily === 'microcontroller' ? 'microcontroller' : 'circuit';

  const refreshLocalProjects = () => {
    setLocalProjects(listLocalSavedProjects(localWorkspaceType));
  };

  useEffect(() => {
    if (isOpen) {
      setProjectName(initialProjectName);
      setErrorMsg(null);
      setSuccessMsg(null);
      setPendingDelete(null);
      setOperation(IDLE_PROJECT_OPERATION);
      setLoadedFile(null);
      setLoadedRawText('');
      setParsedBundle(null);
      setShareUrl('');
      refreshLocalProjects();
      const token = getDriveAccessToken();
      setHasDriveToken(Boolean(token));
      const needsDriveSync =
        mode !== 'share' &&
        mode !== 'new' &&
        initialTab === 'drive' &&
        (mode === 'load' || mode === 'save');
      if (token && needsDriveSync) {
        void loadDriveList(token);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialProjectName, initialTab, mode, workspaceFamily]);

  if (!isOpen) return null;

  const loadDriveList = async (token: string) => {
    setIsDriveBusy(true);
    setErrorMsg(null);
    setOperation({
      status: 'running',
      action: 'load',
      label: 'Syncing Google Drive',
      detail: `Reading ${DRIVE_ROOT_FOLDER_NAME} projects...`,
      progress: 40,
    });
    try {
      const list = await listDriveProjects(token);
      const filtered = list.filter(
        (item) => (item.manifest.workspaceType ?? 'fpga') === workspaceFamily
      );
      setDriveProjects(filtered);
      setOperation(IDLE_PROJECT_OPERATION);
    } catch (err: any) {
      const msg = err?.message || 'Could not load Google Drive projects.';
      setErrorMsg(msg);
      setOperation({
        status: 'error',
        action: 'load',
        label: 'Google Drive sync failed',
        detail: msg,
        progress: 100,
      });
    } finally {
      setIsDriveBusy(false);
    }
  };

  const handleConnectDrive = async () => {
    setIsDriveBusy(true);
    setErrorMsg(null);
    setOperation({
      status: 'running',
      action: 'load',
      label: 'Connecting to Google Drive',
      detail: 'Requesting account permission...',
      progress: 35,
    });
    try {
      const { accessToken } = await signInWithGoogleDrive();
      setHasDriveToken(true);
      if (effectiveScope === 'drive' && (mode === 'load' || mode === 'save')) {
        await loadDriveList(accessToken);
        if (mode === 'save') {
          setSuccessMsg('Connected to Google Drive. Ready to save!');
        }
      } else {
        setOperation({
          status: 'success',
          action: 'load',
          label: 'Google Drive connected',
          detail: 'Ready to save your project.',
          progress: 100,
        });
        setSuccessMsg('Connected to Google Drive. Ready to save!');
      }
    } catch (err: any) {
      const msg = err?.message || 'Google Sign-In failed.';
      setErrorMsg(msg);
      setOperation({
        status: 'error',
        action: 'load',
        label: 'Google Sign-In failed',
        detail: msg,
        progress: 100,
      });
    } finally {
      setIsDriveBusy(false);
    }
  };

  const buildBundleString = (targetName: string) => {
    const cleanName = targetName.trim() || 'Untitled Project';
    const circuitJson = ProjectSerializer.serialize(workspace, cleanName, projectDesc);
    return {
      cleanName,
      circuitJson,
      bundleJson: serializeWorkspaceLocalBundle({
        workspaceType: localWorkspaceType,
        name: cleanName,
        description: projectDesc,
        circuitJson,
        embeddedProject: localWorkspaceType === 'microcontroller' ? embeddedProject : null,
      }),
    };
  };

  const handleSaveToDrive = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const cleanName = projectName.trim() || 'Untitled Project';
    const otherDriveNames = driveProjects
      .filter((entry) => entry.driveFolderId !== effectiveDriveFolderId)
      .map((entry) => entry.name);
    if (isDuplicateProjectName(cleanName, otherDriveNames)) {
      const msg = `A Drive project named "${cleanName}" already exists. Choose a different name.`;
      setErrorMsg(msg);
      setOperation({
        status: 'error',
        action: 'drive_save',
        label: 'Duplicate project name',
        detail: msg,
        progress: 100,
      });
      return;
    }
    setIsDriveBusy(true);
    setOperation({
      status: 'running',
      action: 'drive_save',
      label: `Saving "${cleanName}"`,
      detail: 'Connecting to Google Drive...',
      progress: 25,
    });
    try {
      let token = getDriveAccessToken();
      if (!token) {
        const signed = await signInWithGoogleDrive();
        token = signed.accessToken;
        setHasDriveToken(true);
      }
      setOperation({
        status: 'running',
        action: 'drive_save',
        label: `Saving "${cleanName}"`,
        detail: 'Packaging circuit, wires, and firmware manifest...',
        progress: 55,
      });
      const circuitData = ProjectSerializer.serialize(workspace, cleanName, projectDesc);
      setOperation({
        status: 'running',
        action: 'drive_save',
        label: `Uploading "${cleanName}"`,
        detail: `Writing project.json to Google Drive (${DRIVE_ROOT_FOLDER_NAME})...`,
        progress: 80,
      });
      const saved = await saveWorkspaceProjectToDrive(
        token,
        {
          workspaceType: workspaceFamily,
          name: cleanName,
          boardId:
            typeof embeddedProject?.deviceId === 'string'
              ? embeddedProject.deviceId
              : workspaceFamily,
          circuitData,
          embeddedProject: embeddedProject ?? undefined,
          files: [],
        },
        effectiveDriveFolderId
      );
      updateDriveFolderId(saved.driveFolderId);
      onProjectNameChange(cleanName);
      onUpdate();
      setOperation({
        status: 'success',
        action: 'drive_save',
        label: `Saved "${cleanName}"`,
        detail: `Stored cleanly in Google Drive (${DRIVE_ROOT_FOLDER_NAME}).`,
        progress: 100,
      });
      setSuccessMsg(`Saved "${cleanName}" to Google Drive (${DRIVE_ROOT_FOLDER_NAME}).`);
    } catch (err: any) {
      const msg = err?.message || 'Failed to save project to Google Drive.';
      setErrorMsg(msg);
      setOperation({
        status: 'error',
        action: 'drive_save',
        label: 'Google Drive save failed',
        detail: msg,
        progress: 100,
      });
    } finally {
      setIsDriveBusy(false);
    }
  };

  const handleLoadFromDrive = async (entry: DriveProjectSummary) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsDriveBusy(true);
    setOperation({
      status: 'running',
      action: 'load',
      label: `Opening "${entry.name}"`,
      detail: 'Restoring circuit components and wiring...',
      progress: 45,
    });
    try {
      if (entry.manifest.circuitData) {
        await ProjectSerializer.deserialize(workspace, entry.manifest.circuitData);
      }
      setOperation({
        status: 'running',
        action: 'load',
        label: `Opening "${entry.name}"`,
        detail: 'Restoring project firmware & metadata...',
        progress: 80,
      });
      if (entry.manifest.embeddedProject && onLoadEmbeddedProject) {
        onLoadEmbeddedProject(entry.manifest.embeddedProject);
      }
      updateDriveFolderId(entry.driveFolderId);
      onProjectNameChange(entry.name);
      onProjectLoaded?.(entry.name);
      onUpdate();
      setOperation({
        status: 'success',
        action: 'load',
        label: `Loaded "${entry.name}"`,
        detail: 'Project opened from Google Drive.',
        progress: 100,
      });
      setSuccessMsg(`Loaded "${entry.name}" from Google Drive.`);
      setTimeout(() => {
        onClose();
      }, 650);
    } catch (err: any) {
      const msg = err?.message || 'Failed to load project from Google Drive.';
      setErrorMsg(msg);
      setOperation({
        status: 'error',
        action: 'load',
        label: 'Open failed',
        detail: msg,
        progress: 100,
      });
    } finally {
      setIsDriveBusy(false);
    }
  };

  const handleDownloadDriveEntry = async (entry: DriveProjectSummary) => {
    setErrorMsg(null);
    const filename = sanitizeProjectFilename(entry.name);
    setOperation({
      status: 'running',
      action: 'export',
      label: `Downloading ${filename}`,
      detail: 'Packaging Drive manifest for offline use...',
      progress: 60,
    });
    try {
      const payload = entry.manifest.circuitData
        ? serializeWorkspaceLocalBundle({
            workspaceType:
              entry.manifest.workspaceType === 'microcontroller' ? 'microcontroller' : 'circuit',
            name: entry.name,
            circuitJson: entry.manifest.circuitData,
            embeddedProject: entry.manifest.embeddedProject ?? null,
          })
        : JSON.stringify(entry.manifest, null, 2);
      await downloadProjectBlob(filename, payload);
      setOperation({
        status: 'success',
        action: 'export',
        label: `Downloaded ${filename}`,
        detail: 'Export completed cleanly.',
        progress: 100,
      });
      setSuccessMsg(`Downloaded "${filename}".`);
    } catch (err: any) {
      const msg = err?.message || 'Failed to download project.';
      setErrorMsg(msg);
      setOperation({
        status: 'error',
        action: 'export',
        label: 'Download failed',
        detail: msg,
        progress: 100,
      });
    }
  };

  const confirmDeleteTarget = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    setErrorMsg(null);
    setSuccessMsg(null);

    if (target.source === 'drive') {
      const token = getDriveAccessToken();
      if (!token) {
        setErrorMsg('Google Drive session expired. Please reconnect and try deleting again.');
        return;
      }
      setIsDriveBusy(true);
      setOperation({
        status: 'running',
        action: 'delete',
        label: `Deleting "${target.name}"`,
        detail: 'Removing project folder from Google Drive...',
        progress: 45,
      });
      try {
        await deleteDriveProject(token, target.id);
        setDriveProjects((prev) => prev.filter((item) => item.driveFolderId !== target.id));
        if (effectiveDriveFolderId === target.id) {
          updateDriveFolderId(null);
        }
        setOperation({
          status: 'success',
          action: 'delete',
          label: `Deleted "${target.name}"`,
          detail: 'Removed from Google Drive.',
          progress: 100,
        });
        setSuccessMsg(`Deleted "${target.name}" from Google Drive.`);
      } catch (err: any) {
        const msg = err?.message || 'Failed to delete project from Google Drive.';
        setErrorMsg(msg);
        setOperation({
          status: 'error',
          action: 'delete',
          label: 'Delete failed',
          detail: msg,
          progress: 100,
        });
      } finally {
        setIsDriveBusy(false);
      }
      return;
    }

    // Local saved project delete
    setOperation({
      status: 'running',
      action: 'delete',
      label: `Deleting "${target.name}"`,
      detail: 'Removing saved project from browser storage...',
      progress: 65,
    });
    deleteLocalSavedProject(target.id);
    refreshLocalProjects();
    setOperation({
      status: 'success',
      action: 'delete',
      label: `Deleted "${target.name}"`,
      detail: 'Removed from saved browser projects.',
      progress: 100,
    });
    setSuccessMsg(`Deleted local saved project "${target.name}".`);
  };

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
    if (file.type !== 'application/json' && !file.name.toLowerCase().endsWith('.json')) {
      setErrorMsg('Invalid file type. Please choose a .json or .ssvision.json project file.');
      setLoadedFile(null);
      setLoadedRawText('');
      setParsedBundle(null);
      return;
    }

    setLoadedFile(file);
    setErrorMsg(null);
    setSuccessMsg(null);
    setOperation({
      status: 'running',
      action: 'import',
      label: `Reading "${file.name}"`,
      detail: 'Validating project structure...',
      progress: 45,
    });

    const reader = new FileReader();
    reader.onload = (e) => {
      const text = (e.target?.result as string) || '';
      const result = parseWorkspaceLocalBundle(text);
      if (!result.ok) {
        setErrorMsg(result.error);
        setParsedBundle(null);
        setLoadedRawText('');
        setOperation({
          status: 'error',
          action: 'import',
          label: 'Invalid project file',
          detail: result.error,
          progress: 100,
        });
        return;
      }
      setLoadedRawText(text);
      setParsedBundle(result);
      setOperation({
        status: 'success',
        action: 'import',
        label: `Ready to open "${result.name}"`,
        detail: 'Click Import & Open Project below to load into canvas.',
        progress: 100,
      });
    };
    reader.onerror = () => {
      const msg = 'Could not read the selected file.';
      setErrorMsg(msg);
      setOperation({
        status: 'error',
        action: 'import',
        label: 'Read failed',
        detail: msg,
        progress: 100,
      });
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
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      processFile(file);
    }
  };

  const handleSaveToLocalBrowser = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const cleanName = projectName.trim() || 'Untitled Project';
    const otherLocalNames = localProjects.map((entry) => entry.name);
    if (isDuplicateProjectName(cleanName, otherLocalNames, initialProjectName)) {
      const msg = `A saved local project named "${cleanName}" already exists. Choose a different name.`;
      setErrorMsg(msg);
      setOperation({
        status: 'error',
        action: 'save',
        label: 'Duplicate project name',
        detail: msg,
        progress: 100,
      });
      return;
    }
    setOperation({
      status: 'running',
      action: 'save',
      label: `Saving "${cleanName}" locally`,
      detail: 'Storing project snapshot in browser storage...',
      progress: 55,
    });
    try {
      const { bundleJson } = buildBundleString(cleanName);
      const comps = countPlacedCircuitParts(workspace.componentManager.getAllComponents());
      const wires = workspace.wireManager ? workspace.wireManager.getWires().length : 0;
      const firmwareFileCount =
        localWorkspaceType === 'microcontroller' && embeddedProject?.files
          ? Object.keys(embeddedProject.files as Record<string, unknown>).length
          : 0;
      const recordId = `local_${localWorkspaceType}_${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'project'}`;
      upsertLocalSavedProject({
        id: recordId,
        name: cleanName,
        workspaceType: localWorkspaceType,
        componentCount: comps,
        wireCount: wires,
        firmwareFileCount,
        bundleJson,
      });
      refreshLocalProjects();
      onProjectNameChange(cleanName);
      onUpdate();
      setOperation({
        status: 'success',
        action: 'save',
        label: `Saved "${cleanName}" locally`,
        detail: 'Available anytime under Local File → Open Saved Project.',
        progress: 100,
      });
      setSuccessMsg(`Saved "${cleanName}" to browser storage.`);
    } catch (err) {
      const msg = `Failed to save project locally: ${(err as Error).message}`;
      setErrorMsg(msg);
      setOperation({
        status: 'error',
        action: 'save',
        label: 'Local save failed',
        detail: msg,
        progress: 100,
      });
    }
  };

  const handleDownloadLocal = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const cleanName = projectName.trim() || 'Untitled Project';
    const filename = sanitizeProjectFilename(cleanName);
    setOperation({
      status: 'running',
      action: 'export',
      label: `Preparing "${cleanName}"`,
      detail: `Building ${filename}...`,
      progress: 45,
    });
    try {
      const { bundleJson } = buildBundleString(cleanName);
      setOperation({
        status: 'running',
        action: 'export',
        label: `Downloading ${filename}`,
        detail: `${Math.max(1, Math.round(bundleJson.length / 1024))} KB JSON bundle`,
        progress: 80,
      });
      await downloadProjectBlob(filename, bundleJson, 'application/json;charset=utf-8');
      onProjectNameChange(cleanName);
      onUpdate();
      setOperation({
        status: 'success',
        action: 'export',
        label: `Downloaded ${filename}`,
        detail: 'Export completed cleanly.',
        progress: 100,
      });
      setSuccessMsg(`Downloaded "${filename}".`);
    } catch (err) {
      const msg = `Failed to download project: ${(err as Error).message}`;
      setErrorMsg(msg);
      setOperation({
        status: 'error',
        action: 'export',
        label: 'Download failed',
        detail: msg,
        progress: 100,
      });
    }
  };

  const restoreBundleIntoWorkspace = async (bundle: ParsedWorkspaceBundle) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setOperation({
      status: 'running',
      action: 'import',
      label: `Restoring "${bundle.name}"`,
      detail: `Loading ${countPlacedCircuitParts(bundle.circuit.components)} component(s)...`,
      progress: 55,
    });
    try {
      await ProjectSerializer.deserialize(workspace, bundle.circuitJson);
      setOperation({
        status: 'running',
        action: 'import',
        label: `Restoring "${bundle.name}"`,
        detail: bundle.firmwareFileCount > 0
          ? `Restoring ${bundle.firmwareFileCount} firmware file(s)...`
          : 'Finalizing workspace...',
        progress: 85,
      });
      if (bundle.embeddedProject && onLoadEmbeddedProject) {
        onLoadEmbeddedProject(bundle.embeddedProject);
      }
      updateDriveFolderId(null);
      onProjectNameChange(bundle.name);
      onProjectLoaded?.(bundle.name);
      onUpdate();
      setOperation({
        status: 'success',
        action: 'import',
        label: `Loaded "${bundle.name}"`,
        detail: 'Workspace restored cleanly.',
        progress: 100,
      });
      setSuccessMsg(`Project "${bundle.name}" loaded successfully!`);
      setTimeout(() => {
        onClose();
        setSuccessMsg(null);
        setLoadedFile(null);
        setLoadedRawText('');
        setParsedBundle(null);
      }, 650);
    } catch (err) {
      const msg = `Failed to restore project: ${(err as Error).message}`;
      setErrorMsg(msg);
      setOperation({
        status: 'error',
        action: 'import',
        label: 'Restore failed',
        detail: msg,
        progress: 100,
      });
    }
  };

  const handleLoadLocalFile = async () => {
    if (!parsedBundle || !loadedRawText) return;
    await restoreBundleIntoWorkspace(parsedBundle);
  };

  const handleLoadLocalRecord = async (record: LocalSavedProjectRecord) => {
    const parsed = parseWorkspaceLocalBundle(record.bundleJson);
    if (!parsed.ok) {
      setErrorMsg(parsed.error);
      return;
    }
    await restoreBundleIntoWorkspace(parsed);
  };

  const handleDeleteCurrentProject = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const activeName = projectName.trim() || 'Untitled Project';
    setIsDriveBusy(true);
    setOperation({
      status: 'running',
      action: 'delete',
      label: `Deleting "${activeName}"`,
      detail: effectiveDriveFolderId
        ? 'Deleting project from Google Drive & clearing workspace...'
        : 'Clearing saved draft and resetting workspace...',
      progress: 45,
    });
    try {
      if (effectiveDriveFolderId) {
        const token = getDriveAccessToken();
        if (!token) {
          throw new Error('Google Drive session expired. Please reconnect before deleting from Drive.');
        }
        await deleteDriveProject(token, effectiveDriveFolderId);
        updateDriveFolderId(null);
      }
      const fallbackLocalId = `local_${localWorkspaceType}_${activeName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'project'}`;
      deleteLocalSavedProject(fallbackLocalId);
      workspace.reset();
      onResetEmbeddedProject?.();
      onProjectNameChange('Untitled Project');
      onProjectReset?.();
      onUpdate();
      setOperation({
        status: 'success',
        action: 'delete',
        label: `Deleted "${activeName}"`,
        detail: 'Workspace reset to blank project.',
        progress: 100,
      });
      setTimeout(() => {
        onClose();
      }, 650);
    } catch (err: any) {
      const msg = err?.message || 'Failed to delete project.';
      setErrorMsg(msg);
      setOperation({
        status: 'error',
        action: 'delete',
        label: 'Delete failed',
        detail: msg,
        progress: 100,
      });
    } finally {
      setIsDriveBusy(false);
    }
  };

  const handleGenerateShareLink = () => {
    setErrorMsg(null);
    setOperation({
      status: 'running',
      action: 'export',
      label: 'Encoding share link',
      detail: 'Packing circuit layout into URL...',
      progress: 60,
    });
    try {
      const jsonString = ProjectSerializer.serialize(workspace, projectName, projectDesc);
      const b64 = btoa(encodeURIComponent(jsonString));
      const origin = window.location.origin + window.location.pathname;
      setShareUrl(`${origin}#project=${b64}`);
      onProjectNameChange(projectName);
      setOperation({
        status: 'success',
        action: 'export',
        label: 'Shareable link ready',
        detail: 'Copy the URL below to share this project.',
        progress: 100,
      });
      setSuccessMsg('Shareable link generated!');
    } catch (err) {
      const msg = `Failed to encode project: ${(err as Error).message}`;
      setErrorMsg(msg);
      setOperation({
        status: 'error',
        action: 'export',
        label: 'Share failed',
        detail: msg,
        progress: 100,
      });
    }
  };

  const workspaceTitle =
    workspaceFamily === 'microcontroller'
      ? 'Microcontroller'
      : workspaceFamily === 'fpga'
        ? 'FPGA'
        : 'Circuit Simulation';

  const dialogTitle =
    mode === 'new'
      ? 'Create New Project'
      : mode === 'delete'
        ? `Delete ${workspaceTitle} Project`
        : effectiveScope === 'share'
          ? `Share ${workspaceTitle} Project`
          : effectiveScope === 'drive'
            ? mode === 'save'
              ? `Save ${workspaceTitle} Project to Drive`
              : `Open ${workspaceTitle} Project from Drive`
            : mode === 'save'
              ? `Save ${workspaceTitle} Project Locally`
              : `Import Local ${workspaceTitle} Project`;

  const showPinnedStatusBar = mode !== 'new';
  const idleStatusTitle =
    mode === 'delete'
      ? effectiveDriveFolderId
        ? 'Google Drive project linked'
        : 'Local workspace deletion'
      : effectiveScope === 'drive'
        ? hasDriveToken
          ? `Google Drive synced · ${DRIVE_ROOT_FOLDER_NAME}`
          : 'Google Drive not connected'
        : effectiveScope === 'share'
          ? 'Shareable link ready'
          : 'Local storage ready';
  const idleStatusDetail =
    mode === 'delete'
      ? 'Confirm below to permanently remove this project.'
      : effectiveScope === 'drive'
        ? hasDriveToken
          ? isDriveBusy
            ? 'Checking Drive project list...'
            : `${driveProjects.length} ${workspaceTitle} project${driveProjects.length === 1 ? '' : 's'} indexed`
          : `Sign in with Google to sync with ${DRIVE_ROOT_FOLDER_NAME}.`
        : effectiveScope === 'share'
          ? 'Encodes the current layout into a portable URL hash.'
          : mode === 'save'
            ? 'Stores in this browser or downloads a .ssvision.json backup.'
            : 'Load a .json backup file or open a saved browser snapshot.';
  const idleBarColor =
    effectiveScope === 'drive' && hasDriveToken
      ? 'bg-emerald-500/55'
      : 'bg-[#1e293b]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={dialogTitle}
      className="fixed inset-0 bg-slate-950/85 flex items-center justify-center z-[100] p-4"
    >
      <div className="bg-[#0f1319] border border-[#1e293b] rounded-xl w-full max-w-xl shadow-2xl flex flex-col overflow-hidden text-slate-200 relative">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#1e293b] bg-[#0b0f19] shrink-0">
          <h2 className="text-sm font-semibold tracking-wide uppercase flex items-center gap-2 min-w-0 truncate">
            {mode === 'new' && <FolderOpen className="w-4 h-4 text-amber-400 shrink-0" />}
            {mode === 'delete' && <Trash2 className="w-4 h-4 text-rose-400 shrink-0" />}
            {mode !== 'new' && mode !== 'delete' && effectiveScope === 'share' && (
              <Share2 className="w-4 h-4 text-cyan-400 shrink-0" />
            )}
            {mode !== 'new' && mode !== 'delete' && effectiveScope === 'drive' && (
              <HardDrive className="w-4 h-4 text-sky-400 shrink-0" />
            )}
            {mode !== 'new' && mode !== 'delete' && effectiveScope === 'local' && mode === 'save' && (
              <Save className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            {mode !== 'new' && mode !== 'delete' && effectiveScope === 'local' && mode === 'load' && (
              <Upload className="w-4 h-4 text-cyan-400 shrink-0" />
            )}
            <span className="truncate">{dialogTitle}</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="text-slate-400 hover:text-white hover:bg-[#1e293b] p-1.5 rounded-lg transition-colors bg-transparent border-none cursor-pointer min-w-[36px] min-h-[36px] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Always-Pinned Status / Progress Slot Directly Below Header */}
        {showPinnedStatusBar && (
          <div
            data-testid="save-load-status-slot"
            className="shrink-0 px-5 py-2.5 border-b border-[#1e293b] bg-[#0b1220] min-h-[60px] flex flex-col justify-center"
          >
            {operation.status !== 'idle' ? (
              <OperationProgressBar
                operation={operation}
                onDismiss={() => setOperation(IDLE_PROJECT_OPERATION)}
                compact
              />
            ) : (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    {effectiveScope === 'drive' && hasDriveToken ? (
                      <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : effectiveScope === 'drive' ? (
                      <HardDrive className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    ) : effectiveScope === 'share' ? (
                      <Share2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    ) : mode === 'delete' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    ) : (
                      <FileJson className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    )}
                    <span className="text-[11.5px] font-semibold text-slate-200 truncate">
                      {idleStatusTitle}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 shrink-0">
                    {effectiveScope === 'drive' && hasDriveToken ? 'Synced' : 'Ready'}
                  </span>
                </div>
                <div className="text-[10.5px] text-slate-400 truncate leading-snug">
                  {idleStatusDetail}
                </div>
                <div className="w-full h-[3px] bg-[#141a2b]/95 rounded-full overflow-hidden">
                  <div className={`h-full w-full transition-colors ${idleBarColor}`} />
                </div>
              </div>
            )}
          </div>
        )}

        {mode === 'new' ? (
          <div className="p-5 flex flex-col gap-4">
            <p className="text-xs text-slate-400 leading-relaxed">
              Reset the current workspace canvas, clear all components, and reset the camera? Unsaved changes will be lost. Save to Google Drive or download a backup first if you want to keep a copy.
            </p>
            <div className="flex items-center justify-end gap-3 mt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-[#1e293b] text-xs font-medium rounded-lg hover:bg-slate-800 text-slate-300 transition-all cursor-pointer border-none"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  workspace.reset();
                  updateDriveFolderId(null);
                  onResetEmbeddedProject?.();
                  onProjectNameChange('Untitled Project');
                  onProjectReset?.();
                  onUpdate();
                  onClose();
                }}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-xs font-semibold rounded-lg text-white transition-all shadow-md cursor-pointer border-none"
              >
                Reset Workspace
              </button>
            </div>
          </div>
        ) : mode === 'delete' ? (
          <div className="p-5 flex flex-col gap-4">
            {errorMsg && (
              <div className="flex items-start gap-2 bg-red-950/40 border border-red-800 text-red-200 px-3.5 py-2.5 rounded-lg text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                <span className="leading-relaxed">{errorMsg}</span>
              </div>
            )}
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center shrink-0">
                <AlertTriangle size={17} className="text-rose-400" />
              </div>
              <div className="text-xs text-slate-300 leading-relaxed">
                Delete project <span className="font-semibold text-white">"{projectName || 'Untitled Project'}"</span>?{' '}
                {effectiveDriveFolderId
                  ? `This permanently deletes its folder and project.json from your Google Drive (${DRIVE_ROOT_FOLDER_NAME}) and resets the current canvas.`
                  : 'This removes any matching local saved copy and resets the current workspace canvas.'}
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 mt-1">
              <button
                type="button"
                onClick={onClose}
                disabled={isDriveBusy}
                className="px-4 py-2 bg-[#1e293b] text-xs font-medium rounded-lg hover:bg-slate-800 text-slate-300 transition-all cursor-pointer border-none disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteCurrentProject()}
                disabled={isDriveBusy}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-xs font-semibold rounded-lg text-white transition-all shadow-md cursor-pointer border-none flex items-center gap-1.5 disabled:opacity-60"
              >
                {isDriveBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                {effectiveDriveFolderId ? 'Delete from Drive & Reset' : 'Delete Project'}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Body */}
            <div className="p-5 flex-1 max-h-[430px] overflow-y-auto scrollbar-thin flex flex-col gap-4">
              {errorMsg && (
                <div className="flex items-start gap-2 bg-red-950/40 border border-red-800 text-red-200 px-3.5 py-2.5 rounded-lg text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                  <span className="leading-relaxed">{errorMsg}</span>
                </div>
              )}
              {successMsg && operation.status === 'idle' && (
                <div className="flex items-start gap-2 bg-emerald-950/40 border border-emerald-800 text-emerald-200 px-3.5 py-2.5 rounded-lg text-xs">
                  <CheckCircle className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
                  <span className="leading-relaxed">{successMsg}</span>
                </div>
              )}

              {/* GOOGLE DRIVE VIEW (SEPARATE) */}
              {effectiveScope === 'drive' && (
                mode === 'save' ? (
                  <div className="flex flex-col gap-3">
                    <p className="text-[11.5px] text-slate-400 leading-relaxed">
                      Saves your {workspaceTitle} project directly inside your Google Drive{' '}
                      <span className="text-slate-200 font-semibold">{DRIVE_ROOT_FOLDER_NAME}</span> folder as a{' '}
                      <span className="font-mono text-sky-300">project.json</span> manifest.
                    </p>
                    <div className="flex flex-col gap-1">
                      <label htmlFor="drive-project-name" className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">
                        Project Name
                      </label>
                      <input
                        id="drive-project-name"
                        type="text"
                        value={projectName}
                        onChange={(e) => {
                          setProjectName(e.target.value);
                          if (errorMsg) setErrorMsg(null);
                        }}
                        placeholder="Enter project name..."
                        aria-invalid={isDuplicateProjectName(
                          projectName.trim() || 'Untitled Project',
                          driveProjects
                            .filter((entry) => entry.driveFolderId !== effectiveDriveFolderId)
                            .map((entry) => entry.name)
                        )}
                        className={`bg-[#141922] border text-slate-100 text-xs rounded-lg px-3 py-2 focus:outline-none ${
                          isDuplicateProjectName(
                            projectName.trim() || 'Untitled Project',
                            driveProjects
                              .filter((entry) => entry.driveFolderId !== effectiveDriveFolderId)
                              .map((entry) => entry.name)
                          )
                            ? 'border-rose-500/70 focus:border-rose-400'
                            : 'border-[#1e293b] focus:border-sky-400'
                        }`}
                      />
                      {isDuplicateProjectName(
                        projectName.trim() || 'Untitled Project',
                        driveProjects
                          .filter((entry) => entry.driveFolderId !== effectiveDriveFolderId)
                          .map((entry) => entry.name)
                      ) && (
                        <span className="text-[10.5px] text-rose-300">
                          A Drive project named &ldquo;{projectName.trim() || 'Untitled Project'}&rdquo; already exists. Choose a different name.
                        </span>
                      )}
                    </div>
                    <div className="flex flex-col gap-1">
                      <label htmlFor="drive-project-desc" className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">
                        Description
                      </label>
                      <textarea
                        id="drive-project-desc"
                        value={projectDesc}
                        onChange={(e) => setProjectDesc(e.target.value)}
                        rows={2}
                        className="bg-[#141922] border border-[#1e293b] text-slate-100 text-xs rounded-lg px-3 py-2 focus:outline-none focus:border-sky-400 resize-none"
                      />
                    </div>
                    {!hasDriveToken && (
                      <div className="rounded-lg bg-[#0b1526] border border-sky-500/25 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <span className="text-[11px] text-slate-300">
                          Sign in with Google to save this project to your Drive.
                        </span>
                        <GoogleSignInButton
                          onClick={() => void handleConnectDrive()}
                          disabled={isDriveBusy}
                          label={isDriveBusy ? 'Connecting...' : 'Sign in with Google'}
                          compact
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {!hasDriveToken ? (
                      <div className="rounded-xl bg-[#0b1526] border border-sky-500/25 p-5 flex flex-col items-center gap-3 text-center">
                        <HardDrive className="w-7 h-7 text-sky-400" />
                        <div className="text-xs font-semibold text-white">
                          Connect Google Drive to manage saved {workspaceTitle} projects
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <GoogleSignInButton
                            onClick={() => void handleConnectDrive()}
                            disabled={isDriveBusy}
                            label={isDriveBusy ? 'Connecting...' : 'Sign in with Google'}
                            compact
                          />
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] text-slate-400">
                            Folder: <span className="text-slate-200 font-semibold">{DRIVE_ROOT_FOLDER_NAME}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const tok = getDriveAccessToken();
                              if (tok) void loadDriveList(tok);
                            }}
                            className="text-[11px] text-sky-300 hover:text-white flex items-center gap-1 bg-transparent border-none cursor-pointer"
                          >
                            <RefreshCw className={`w-3 h-3 ${isDriveBusy ? 'animate-spin' : ''}`} />
                            Refresh
                          </button>
                        </div>
                        {isDriveBusy && driveProjects.length === 0 ? (
                          <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-400">
                            <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
                            Loading Google Drive projects...
                          </div>
                        ) : driveProjects.length === 0 ? (
                          <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-[#1e293b] rounded-lg">
                            No saved {workspaceTitle} projects found in Google Drive yet.
                          </div>
                        ) : (
                          <div className="flex flex-col gap-2">
                            {driveProjects.map((entry) => (
                              <div
                                key={entry.driveFolderId}
                                className="w-full px-3.5 py-2.5 rounded-lg bg-[#121824] border border-[#1f2c48] hover:border-sky-400/40 flex items-center justify-between gap-2 transition-colors"
                              >
                                <button
                                  type="button"
                                  disabled={isDriveBusy}
                                  onClick={() => void handleLoadFromDrive(entry)}
                                  className="flex-1 text-left min-w-0 bg-transparent border-none p-0 cursor-pointer disabled:opacity-50"
                                >
                                  <div className="text-xs font-semibold text-white truncate hover:text-sky-200 transition-colors">
                                    {entry.name}
                                  </div>
                                  <div className="text-[10px] font-mono text-slate-400">
                                    Updated {new Date(entry.updatedAt).toLocaleString()}
                                  </div>
                                </button>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => void handleLoadFromDrive(entry)}
                                    disabled={isDriveBusy}
                                    className="h-8 px-2.5 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-200 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                  >
                                    Open
                                  </button>
                                  <button
                                    type="button"
                                    title="Download project bundle"
                                    aria-label={`Download ${entry.name}`}
                                    disabled={isDriveBusy}
                                    onClick={() => void handleDownloadDriveEntry(entry)}
                                    className="w-8 h-8 rounded-md bg-[#0b111e] hover:bg-[#16223a] border border-[#1f2c48] text-sky-300 hover:text-sky-200 flex items-center justify-center cursor-pointer disabled:opacity-50"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Delete project from Google Drive"
                                    aria-label={`Delete ${entry.name}`}
                                    disabled={isDriveBusy}
                                    onClick={() =>
                                      setPendingDelete({
                                        source: 'drive',
                                        id: entry.driveFolderId,
                                        name: entry.name,
                                      })
                                    }
                                    className="w-8 h-8 rounded-md bg-[#0b111e] hover:bg-rose-500/15 border border-[#1f2c48] hover:border-rose-500/45 text-slate-400 hover:text-rose-300 flex items-center justify-center cursor-pointer disabled:opacity-50"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )
              )}

              {/* LOCAL FILE / IMPORT & SAVE VIEW (SEPARATE) */}
              {effectiveScope === 'local' && (
                mode === 'save' ? (
                  <div className="flex flex-col gap-3">
                    <p className="text-[11.5px] text-slate-400 leading-relaxed">
                      Download a complete <span className="font-mono text-cyan-300">.ssvision.json</span> backup file (circuit, wiring, camera{localWorkspaceType === 'microcontroller' ? ', and MCU firmware files' : ''}) or save to this browser.
                    </p>
                    <div className="flex flex-col gap-1">
                      <label htmlFor="local-project-name" className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">
                        Project Name
                      </label>
                      <input
                        id="local-project-name"
                        type="text"
                        value={projectName}
                        onChange={(e) => {
                          setProjectName(e.target.value);
                          if (errorMsg) setErrorMsg(null);
                        }}
                        aria-invalid={isDuplicateProjectName(
                          projectName.trim() || 'Untitled Project',
                          localProjects.map((entry) => entry.name),
                          initialProjectName
                        )}
                        className={`bg-[#141922] border text-slate-100 text-xs rounded-lg px-3 py-2 focus:outline-none ${
                          isDuplicateProjectName(
                            projectName.trim() || 'Untitled Project',
                            localProjects.map((entry) => entry.name),
                            initialProjectName
                          )
                            ? 'border-rose-500/70 focus:border-rose-400'
                            : 'border-[#1e293b] focus:border-cyan-500'
                        }`}
                      />
                      {isDuplicateProjectName(
                        projectName.trim() || 'Untitled Project',
                        localProjects.map((entry) => entry.name),
                        initialProjectName
                      ) && (
                        <span className="text-[10.5px] text-rose-300">
                          A local project named &ldquo;{projectName.trim() || 'Untitled Project'}&rdquo; already exists. Choose a different name.
                        </span>
                      )}
                    </div>
                    <div className="rounded-lg bg-[#0b101b] border border-[#1e293b] p-3 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span>Export Filename</span>
                      <span className="font-mono text-cyan-300 truncate">
                        {sanitizeProjectFilename(projectName)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-4">
                    <div
                      onDragEnter={handleDrag}
                      onDragOver={handleDrag}
                      onDragLeave={handleDrag}
                      onDrop={handleDrop}
                      onClick={() => fileInputRef.current?.click()}
                      className={`border-2 border-dashed rounded-xl p-6 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all ${
                        dragActive
                          ? 'border-cyan-500 bg-cyan-950/20'
                          : 'border-[#1e293b] bg-[#141922] hover:bg-[#1a212d] hover:border-slate-500'
                      }`}
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".json,.ssvision.json,application/json"
                        onChange={handleFileInputChange}
                        className="hidden"
                      />
                      <Upload className={`w-7 h-7 ${dragActive ? 'text-cyan-400' : 'text-slate-500'}`} />
                      <p className="text-xs font-semibold text-slate-200 text-center">
                        {loadedFile ? loadedFile.name : 'Drag & drop .json / .ssvision.json file, or click to browse'}
                      </p>
                      <p className="text-[11px] text-slate-400 text-center">
                        Restores components, wires{localWorkspaceType === 'microcontroller' ? ', MCU device & firmware files' : ', and settings'}.
                      </p>
                    </div>

                    {parsedBundle && (
                      <div className="bg-[#0b0f19] border border-cyan-500/35 rounded-lg p-3.5 text-xs flex flex-col gap-1.5">
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400">Project Name</span>
                          <span className="font-semibold text-white truncate">{parsedBundle.name}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400">Workspace &amp; Contents</span>
                          <span className="font-mono text-emerald-400 tabular-nums">
                            {parsedBundle.workspaceType === 'microcontroller' ? 'MCU' : 'Circuit'} · {countPlacedCircuitParts(parsedBundle.circuit.components)} Parts · {parsedBundle.circuit.wires?.length || 0} Wires
                            {parsedBundle.firmwareFileCount > 0 ? ` · ${parsedBundle.firmwareFileCount} Files` : ''}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Locally Saved Browser Projects List (with Open, Download & Delete) */}
                    <div className="flex flex-col gap-2 pt-2 border-t border-[#1c2536]">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Saved in This Browser
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                          {localProjects.length} saved
                        </span>
                      </div>
                      {localProjects.length === 0 ? (
                        <div className="py-4 text-center text-[11px] text-slate-500 border border-dashed border-[#1e293b] rounded-lg">
                          No local saved projects yet. Use Save → Save Locally to store one here.
                        </div>
                      ) : (
                        <div className="flex flex-col gap-2">
                          {localProjects.map((rec) => (
                            <div
                              key={rec.id}
                              className="px-3 py-2.5 rounded-lg bg-[#121824] border border-[#1f2c48] flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-white truncate">{rec.name}</div>
                                <div className="text-[10.5px] font-mono text-slate-400 tabular-nums truncate">
                                  {rec.componentCount} Parts · {rec.wireCount} Wires
                                  {rec.firmwareFileCount > 0 ? ` · ${rec.firmwareFileCount} Files` : ''} · {new Date(rec.savedAt).toLocaleDateString()}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => void handleLoadLocalRecord(rec)}
                                  className="h-8 px-2.5 rounded-md bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-200 text-[11px] font-semibold cursor-pointer"
                                >
                                  Open
                                </button>
                                <button
                                  type="button"
                                  title="Download project JSON"
                                  aria-label={`Download ${rec.name}`}
                                  onClick={() => void downloadProjectBlob(sanitizeProjectFilename(rec.name), rec.bundleJson)}
                                  className="w-8 h-8 rounded-md bg-[#0b111e] hover:bg-[#16223a] border border-[#1f2c48] text-sky-300 flex items-center justify-center cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Delete saved local project"
                                  aria-label={`Delete ${rec.name}`}
                                  onClick={() =>
                                    setPendingDelete({
                                      source: 'local',
                                      id: rec.id,
                                      name: rec.name,
                                    })
                                  }
                                  className="w-8 h-8 rounded-md bg-[#0b111e] hover:bg-rose-500/15 border border-[#1f2c48] hover:border-rose-500/45 text-slate-400 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )
              )}

              {/* SHARE VIEW (SEPARATE) */}
              {effectiveScope === 'share' && (
                <div className="flex flex-col gap-3">
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Generate a direct shareable link encoding this layout inside the URL hash.
                  </p>
                  {shareUrl ? (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        readOnly
                        value={shareUrl}
                        className="bg-[#141922] border border-[#1e293b] text-slate-400 rounded-lg px-3 py-2 flex-1 truncate font-mono text-[10px]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(shareUrl);
                          setSuccessMsg('Copied to clipboard!');
                        }}
                        className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-xs font-semibold rounded-lg text-white cursor-pointer border-none"
                      >
                        Copy
                      </button>
                    </div>
                  ) : (
                    <div className="flex justify-center py-4">
                      <button
                        type="button"
                        onClick={handleGenerateShareLink}
                        className="px-5 py-2.5 bg-cyan-600 hover:bg-cyan-700 text-xs font-semibold rounded-lg text-white flex items-center gap-2 cursor-pointer border-none"
                      >
                        <Share2 className="w-4 h-4" />
                        Generate Shareable Link
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-4 border-t border-[#1e293b] bg-[#0b0f19] flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-[#1e293b] text-xs font-medium rounded-lg hover:bg-slate-800 text-slate-300 cursor-pointer border-none"
              >
                Close
              </button>
              {effectiveScope === 'drive' && mode === 'save' && (
                <button
                  type="button"
                  onClick={() => void handleSaveToDrive()}
                  disabled={isDriveBusy}
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-xs font-semibold rounded-lg text-white flex items-center gap-1.5 cursor-pointer border-none"
                >
                  {isDriveBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <HardDrive className="w-3.5 h-3.5" />}
                  Save to Google Drive
                </button>
              )}
              {effectiveScope === 'local' && (
                mode === 'save' ? (
                  <>
                    <button
                      type="button"
                      onClick={handleSaveToLocalBrowser}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg text-white flex items-center gap-1.5 cursor-pointer border-none"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Save Locally
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadLocal()}
                      className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-xs font-semibold rounded-lg text-white flex items-center gap-1.5 cursor-pointer border-none"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download JSON
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleLoadLocalFile()}
                    disabled={!parsedBundle}
                    className={`px-4 py-2 text-xs font-semibold rounded-lg text-white flex items-center gap-1.5 border-none ${
                      parsedBundle
                        ? 'bg-emerald-600 hover:bg-emerald-500 cursor-pointer'
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Import &amp; Open
                  </button>
                )
              )}
            </div>
          </>
        )}

        {/* Inline Delete Confirmation Overlay inside SaveLoadDialog */}
        {pendingDelete && (
          <div
            className="absolute inset-0 z-20 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            role="alertdialog"
            aria-modal="true"
            aria-label="Confirm Project Deletion"
            onClick={() => setPendingDelete(null)}
          >
            <div
              className="w-full max-w-md rounded-2xl bg-[#0e1526] border border-rose-500/45 p-5 flex flex-col gap-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center shrink-0">
                  <AlertTriangle size={17} className="text-rose-400" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">
                    {pendingDelete.source === 'drive'
                      ? 'Delete project from Google Drive?'
                      : 'Delete saved local project?'}
                  </h3>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                    {pendingDelete.source === 'drive' ? (
                      <>
                        This will permanently remove <span className="font-semibold text-white">"{pendingDelete.name}"</span> and its manifest from <span className="text-slate-100">{DRIVE_ROOT_FOLDER_NAME}</span>.
                      </>
                    ) : (
                      <>
                        This will remove <span className="font-semibold text-white">"{pendingDelete.name}"</span> from your browser storage.
                      </>
                    )}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingDelete(null)}
                  className="h-9 px-4 rounded-lg bg-[#162038] hover:bg-[#1e2c4c] border border-[#2a3b61] text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void confirmDeleteTarget()}
                  className="h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 border border-rose-400/50 text-white text-xs font-bold cursor-pointer"
                >
                  {pendingDelete.source === 'drive' ? 'Delete from Drive' : 'Delete Project'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

import { Workspace } from '../../editor/workspace/Workspace';

/**
 * Valid event names dispatched by the Workspace engine.
 */
export type WorkspaceEventName =
  | 'cameraChange'
  | 'selectionChange'
  | 'gridChange'
  | 'componentAdded'
  | 'componentRemoved'
  | 'stateRestore'
  | 'historyChange'
  | 'toolChange'
  | 'pinSelectionChange'
  | 'pinInteractionChange'
  // Sprint M4.1 Events
  | 'PinHovered'
  | 'PinSelected'
  | 'WireStarted'
  | 'WirePreviewUpdated'
  | 'WireCompleted'
  | 'WireCancelled'
  | 'WireDeleted'
  // Sprint M4.2 Simulation Events
  | 'SimulationStarted'
  | 'SimulationStopped'
  | 'SimulationTick'
  | 'DeviceStateChanged'
  | 'openFPGAProject'
  | 'openEmbeddedProject';

/**
 * Event notification details dispatched to listeners.
 */
export interface WorkspaceEvent {
  /**
   * Event classification name.
   */
  readonly type: WorkspaceEventName;

  /**
   * Root Workspace origin instance.
   */
  readonly target: Workspace;

  /**
   * Timestamp of the event trigger.
   */
  readonly timestamp: number;

  /**
   * Key-value parameters.
   */
  readonly details: Readonly<Record<string, any>>;
}

/**
 * Callback handler function format.
 */
export type WorkspaceEventListener = (event: WorkspaceEvent) => void;

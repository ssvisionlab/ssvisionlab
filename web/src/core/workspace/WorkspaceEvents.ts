import { Workspace } from './Workspace';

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
  | 'pinInteractionChange';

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

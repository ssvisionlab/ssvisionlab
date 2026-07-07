import { ComponentTransform } from './ComponentTransform';
import { ComponentProperties } from './ComponentProperties';
import { SerializedPin } from '../pin/PinTypes';

/**
 * Representation of a serialized Component.
 * Used for saving, loading, or network syncing simulator canvas states.
 */
export interface SerializedComponent {
  /**
   * Unique ID of the component instance on the canvas.
   */
  readonly id: string;

  /**
   * References the ID of the registered blueprint definition.
   */
  readonly definitionId: string;

  /**
   * Customizable label or display name assigned to the component.
   */
  readonly name: string;

  /**
   * Spatial placement settings.
   */
  readonly transform: ComponentTransform;

  /**
   * Dynamic customization properties.
   */
  readonly properties: ComponentProperties;

  /**
   * Metadata mappings.
   */
  readonly metadata: Readonly<Record<string, any>>;

  /**
   * Selection highlight state on the canvas.
   */
  readonly isSelected: boolean;

  /**
   * Visiblity state.
   */
  readonly visibility: boolean;

  /**
   * List of serialized Pin nodes.
   */
  readonly pins: readonly SerializedPin[];
}

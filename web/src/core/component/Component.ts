import { ComponentInstance } from './ComponentInstance';

/**
 * Backward compatibility alias for ComponentInstance.
 * @deprecated Use ComponentInstance instead.
 */
export class Component extends ComponentInstance {
  public override get definitionId(): string {
    return super.definitionId;
  }
}


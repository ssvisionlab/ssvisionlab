import { BoardDefinition } from './types';

export class SignalBinder {
  /**
   * Translates active physical pins into a dictionary of logical signals from pinmap.
   * Example: {"V17": true} -> {"sw[0]": true}
   */
  public static mapPhysicalInputsToLogical(
    board: BoardDefinition,
    physicalInputs: Record<string, boolean>
  ): Record<string, boolean> {
    const logicalInputs: Record<string, boolean> = {};

    for (const mapping of board.pinmap) {
      const isInput = mapping.logicalSignal.startsWith('sw') || 
                      mapping.logicalSignal.startsWith('btn') || 
                      mapping.logicalSignal.startsWith('rst');
      if (!isInput) continue;

      const physicalPin = mapping.physicalPin.toUpperCase();
      const isActive = !!physicalInputs[physicalPin];
      logicalInputs[mapping.logicalSignal] = isActive;
    }

    return logicalInputs;
  }

  /**
   * Translates active logical signals from HDL simulation into physical outputs.
   * Example: {"led[0]": true} -> {"U16": true}
   */
  public static mapLogicalOutputsToPhysical(
    board: BoardDefinition,
    logicalOutputs: Record<string, boolean>
  ): Record<string, boolean> {
    const physicalOutputs: Record<string, boolean> = {};

    for (const mapping of board.pinmap) {
      const isOutput = mapping.logicalSignal.startsWith('led') || 
                       mapping.logicalSignal.startsWith('an') || 
                       mapping.logicalSignal.startsWith('seg') ||
                       mapping.logicalSignal.startsWith('ca') ||
                       mapping.logicalSignal.startsWith('cb') ||
                       mapping.logicalSignal.startsWith('cc') ||
                       mapping.logicalSignal.startsWith('cd') ||
                       mapping.logicalSignal.startsWith('ce') ||
                       mapping.logicalSignal.startsWith('cf') ||
                       mapping.logicalSignal.startsWith('cg') ||
                       mapping.logicalSignal.startsWith('dp');
      if (!isOutput) continue;

      const logicalVal = !!logicalOutputs[mapping.logicalSignal];
      physicalOutputs[mapping.physicalPin.toUpperCase()] = logicalVal;
    }

    return physicalOutputs;
  }
}

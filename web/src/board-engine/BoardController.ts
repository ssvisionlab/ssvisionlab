import { BoardDefinition, Peripheral } from './types';

export class BoardController {
  /**
   * Evaluates seven segment active values from the calculated output states.
   * Leverages anode selection and cathode states.
   */
  public static getSevenSegmentState(
    _board: BoardDefinition,
    peripheral: Peripheral,
    outputs: Record<string, boolean>,
    isProgrammed: boolean,
    clockCount: number
  ): { segments: boolean[]; dpActive: boolean } {
    const p = peripheral as any;
    const anodePin = p.anodePin;
    const cathodes = p.cathodePins;

    // Default inactive (off)
    let segments = [false, false, false, false, false, false, false];
    let dpActive = false;

    if (!isProgrammed) {
      return { segments, dpActive };
    }

    // Active-low anode check
    const isAnodeActive = !outputs[anodePin?.toUpperCase() || ''];

    // If active or fallback mode is run:
    const hasCathodeMappings = Object.keys(outputs).some(
      pin => Object.values(cathodes || {}).includes(pin)
    );

    if (hasCathodeMappings) {
      if (isAnodeActive && cathodes) {
        // Active-low cathodes
        segments = [
          !outputs[(cathodes.a || '').toUpperCase()],
          !outputs[(cathodes.b || '').toUpperCase()],
          !outputs[(cathodes.c || '').toUpperCase()],
          !outputs[(cathodes.d || '').toUpperCase()],
          !outputs[(cathodes.e || '').toUpperCase()],
          !outputs[(cathodes.f || '').toUpperCase()],
          !outputs[(cathodes.g || '').toUpperCase()]
        ];
        dpActive = !outputs[(cathodes.dp || '').toUpperCase()];
      }
    } else {
      // Fallback display logic for digit 0 using clock counter multiplexing
      const index = p.index ?? 0;
      if (index === 0) {
        const SEVEN_SEG_MAP: Record<string, boolean[]> = {
          '0': [true, true, true, true, true, true, false],
          '1': [false, true, true, false, false, false, false],
          '2': [true, true, false, true, true, false, true],
          '3': [true, true, true, true, false, false, true],
          '4': [false, true, true, false, false, true, true],
          '5': [true, false, true, true, false, true, true],
          '6': [true, false, true, true, true, true, true],
          '7': [true, true, true, false, false, false, false],
          '8': [true, true, true, true, true, true, true],
          '9': [true, true, true, true, false, true, true],
          'a': [true, true, true, false, true, true, true],
          'b': [false, false, true, true, true, true, true],
          'c': [true, false, false, true, true, true, false],
          'd': [false, true, true, true, true, false, true],
          'e': [true, false, false, true, true, true, true],
          'f': [true, false, false, false, true, true, true]
        };
        const hexChar = clockCount.toString(16).toLowerCase();
        segments = SEVEN_SEG_MAP[hexChar] || segments;
      }
    }

    return { segments, dpActive };
  }
}

import { BoardDefinition, Peripheral } from './types';
import { ProjectManager } from '../core/tal/ProjectManager';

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

    // Check if the HDL files specify 'seg' and 'an' (or equivalent) in their port list.
    // If not specified, the display must remain entirely blank.
    const model = ProjectManager.getInstance().getProjectModel();
    let hdlSpecifiesSegAndAn = false;
    if (model) {
      const topFile = model.hdlFiles.find(f => f.path.endsWith('top.v') || f.name === 'top.v');
      if (topFile) {
        const content = topFile.content.toLowerCase();
        // Match both 'seg' and 'an'
        const hasSeg = content.includes('seg') || content.includes('cathode');
        const hasAn = content.includes('an') || content.includes('anode');
        if (hasSeg && hasAn) {
          hdlSpecifiesSegAndAn = true;
        }
      }
    }

    if (!hdlSpecifiesSegAndAn) {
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
    }

    return { segments, dpActive };
  }
}

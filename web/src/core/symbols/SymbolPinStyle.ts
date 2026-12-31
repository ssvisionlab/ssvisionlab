import { SymbolMetrics } from './SymbolMetrics';
import { SCHEMATIC_THEME } from '../../editor/workspace/schematicTheme';

export interface PinStyle {
  readonly radius: number;
  readonly strokeWidth: number;
  readonly strokeColor: string;
  readonly fillColor: string;
  readonly opacity: string;
}

export class SymbolPinStyle {
  /**
   * Retrieves styling for a pin based on its current interactive and connection states.
   */
  public static getPinStyle(states: {
    readonly isSelected?: boolean;
    readonly isHovered?: boolean;
    readonly isConnected?: boolean;
    readonly isHighlighted?: boolean;
  }): {
    readonly glow: PinStyle;
    readonly head: PinStyle;
  } {
    const { isSelected, isHovered, isConnected, isHighlighted } = states;

    let glowOpacity = '0';
    let glowRadius = SymbolMetrics.PIN_RADIUS;
    let glowFill: string = SymbolMetrics.PIN_HIGHLIGHTED_FILL_COLOR;

    let headFill: string = isConnected ? SymbolMetrics.PIN_CONNECTED_STROKE_COLOR : SCHEMATIC_THEME.colors.canvasBg;
    let headStroke: string = isConnected ? SymbolMetrics.PIN_CONNECTED_STROKE_COLOR : SymbolMetrics.PIN_STROKE_COLOR;
    let headStrokeWidth = SymbolMetrics.PIN_STROKE_WIDTH;
    let headRadius = isConnected ? 2.5 : SymbolMetrics.PIN_RADIUS;

    if (isSelected) {
      glowOpacity = '0.85';
      glowRadius = SymbolMetrics.PIN_RADIUS + 5.0;
      glowFill = SymbolMetrics.PIN_SELECTED_FILL_COLOR;

      headFill = SymbolMetrics.PIN_SELECTED_FILL_COLOR;
      headStroke = SymbolMetrics.PIN_SELECTED_STROKE_COLOR;
      headStrokeWidth = SymbolMetrics.PIN_STROKE_WIDTH + 0.5;
      headRadius = SymbolMetrics.PIN_RADIUS + 1.0;
    } else if (isHovered) {
      glowOpacity = '0.65';
      glowRadius = SymbolMetrics.PIN_RADIUS + 4.0;
      glowFill = SymbolMetrics.PIN_HOVER_FILL_COLOR;

      headFill = SymbolMetrics.PIN_HOVER_FILL_COLOR;
      headStroke = SymbolMetrics.PIN_HOVER_STROKE_COLOR;
      headStrokeWidth = SymbolMetrics.PIN_STROKE_WIDTH + 0.5;
      headRadius = SymbolMetrics.PIN_RADIUS + 0.5;
    } else if (isHighlighted) {
      glowOpacity = '0.85';
      glowRadius = SymbolMetrics.PIN_RADIUS + 5.0;
      glowFill = SymbolMetrics.PIN_HIGHLIGHTED_FILL_COLOR;

      headFill = SymbolMetrics.PIN_HIGHLIGHTED_FILL_COLOR;
      headStroke = SymbolMetrics.PIN_HIGHLIGHTED_STROKE_COLOR;
      headStrokeWidth = SymbolMetrics.PIN_STROKE_WIDTH + 0.5;
      headRadius = SymbolMetrics.PIN_RADIUS + 1.0;
    }

    return {
      glow: {
        radius: glowRadius,
        strokeWidth: 0,
        strokeColor: 'transparent',
        fillColor: glowFill,
        opacity: glowOpacity
      },
      head: {
        radius: headRadius,
        strokeWidth: headStrokeWidth,
        strokeColor: headStroke,
        fillColor: headFill,
        opacity: '1'
      }
    };
  }
}

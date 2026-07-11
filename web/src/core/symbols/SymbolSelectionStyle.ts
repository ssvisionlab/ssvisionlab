import { InteractionTheme } from '../../theme/InteractionTheme';

export interface SelectionRectAttributes {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly fill: string;
  readonly stroke: string;
  readonly strokeWidth: string;
  readonly strokeDasharray?: string;
  readonly strokeOpacity?: string;
  readonly rx: string;
  readonly pointerEvents: string;
}

export class SymbolSelectionStyle {
  /**
   * Calculates selection bounding rect attributes based on visible artwork bounds.
   */
  public static getSelectionRect(bounds: { x: number; y: number; width: number; height: number }): SelectionRectAttributes {
    const theme = InteractionTheme.selection;
    const pad = theme.padding;
    return {
      x: bounds.x - pad,
      y: bounds.y - pad,
      width: bounds.width + pad * 2,
      height: bounds.height + pad * 2,
      fill: theme.fill,
      stroke: theme.stroke,
      strokeWidth: theme.strokeWidth,
      rx: theme.rx,
      pointerEvents: 'none'
    };
  }

  /**
   * Calculates hover bounding rect attributes based on visible artwork bounds.
   */
  public static getHoverRect(bounds: { x: number; y: number; width: number; height: number }): SelectionRectAttributes {
    const theme = InteractionTheme.hover;
    const pad = theme.padding;
    return {
      x: bounds.x - pad,
      y: bounds.y - pad,
      width: bounds.width + pad * 2,
      height: bounds.height + pad * 2,
      fill: 'none',
      stroke: theme.stroke,
      strokeWidth: theme.strokeWidth,
      strokeDasharray: theme.strokeDasharray,
      strokeOpacity: theme.strokeOpacity,
      rx: theme.rx,
      pointerEvents: 'none'
    };
  }
}


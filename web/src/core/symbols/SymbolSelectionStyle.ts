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
      fill: theme.fill,
      stroke: theme.stroke,
      strokeWidth: theme.strokeWidth,
      strokeDasharray: theme.strokeDasharray || undefined,
      strokeOpacity: theme.strokeOpacity,
      rx: theme.rx,
      pointerEvents: 'none'
    };
  }

  /**
   * Returns 4px square corner handle coordinates centered on the corners of the selection rect.
   */
  public static getCornerHandles(
    x: number,
    y: number,
    width: number,
    height: number,
    size: number = InteractionTheme.selection.cornerHandleSize
  ): Array<{ x: number; y: number; width: number; height: number }> {
    const half = size / 2;
    return [
      { x: x - half, y: y - half, width: size, height: size },
      { x: x + width - half, y: y - half, width: size, height: size },
      { x: x + width - half, y: y + height - half, width: size, height: size },
      { x: x - half, y: y + height - half, width: size, height: size },
    ];
  }
}


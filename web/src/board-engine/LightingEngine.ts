export class LightingEngine {
  /**
   * Generates standard radial or linear gradients, or hex glow styles for LEDs.
   */
  public static getLEDGlowColor(color: string | undefined, isActive: boolean): string {
    const defaultColor = color || 'green';
    if (!isActive) {
      switch (defaultColor) {
        case 'red': return '#7f1d1d';
        case 'blue': return '#1e3a8a';
        case 'green':
        default:
          return '#14532d';
      }
    }

    switch (defaultColor) {
      case 'red': return '#f87171';
      case 'blue': return '#60a5fa';
      case 'green':
      default:
        return '#4ade80';
    }
  }

  /**
   * Generates standard drop shadows or filters based on active bloom.
   */
  public static getBloomStyle(color: string | undefined, isActive: boolean): string | undefined {
    if (!isActive) return undefined;
    const defaultColor = color || 'green';
    switch (defaultColor) {
      case 'red': return 'drop-shadow(0 0 4px #f87171)';
      case 'blue': return 'drop-shadow(0 0 4px #60a5fa)';
      case 'green':
      default:
        return 'drop-shadow(0 0 4px #4ade80)';
    }
  }

  /**
   * Gets segment colors for 7-segments.
   */
  public static getSegmentColor(isActive: boolean): string {
    return isActive ? '#ef4444' : '#ef444415';
  }
}

import { ComponentInteraction } from './types';

export class SelectionManager {
  /**
   * Calculates the SVG stroke and filter styles based on hover and selection state.
   */
  public static getGlowStrokeStyle(
    interaction: ComponentInteraction | undefined,
    isHovered: boolean
  ): { stroke: string; strokeWidth: string; filter?: string } {
    if (!interaction) {
      return { stroke: '#334155', strokeWidth: '0.5' };
    }

    if (isHovered) {
      const glow = interaction.hoverGlow || '#38bdf8';
      return {
        stroke: glow,
        strokeWidth: '0.75',
        filter: 'url(#glow_switch)'
      };
    }

    return {
      stroke: '#334155',
      strokeWidth: '0.5'
    };
  }
}

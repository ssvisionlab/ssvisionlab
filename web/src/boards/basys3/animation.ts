export const Basys3Animation = {
  /**
   * Returns switch lever dynamic coordinate offset (y translation) based on toggle status.
   */
  getSwitchLeverY(isActive: boolean, height: number): number {
    return isActive ? 2 : height - 6;
  },

  /**
   * Returns push button cylinder press scale or radius transition.
   */
  getButtonRadius(isPressed: boolean, originalRadius: number): number {
    return isPressed ? originalRadius * 0.75 : originalRadius;
  },

  /**
   * Returns segment scale or glow class name for seven segment animations.
   */
  getSegmentClassName(isActive: boolean): string {
    return isActive 
      ? 'transition-all duration-150 ease-out scale-100' 
      : 'transition-all duration-150 ease-in opacity-40';
  }
};

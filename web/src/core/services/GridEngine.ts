import type { Component, ComponentType } from '../../types';

export class GridEngine {
  static PITCH_PX = 20;

  static pixelToGrid(pixelCoord: number): number {
    return Math.round(pixelCoord / this.PITCH_PX);
  }

  static gridToPixel(gridCoord: number): number {
    return gridCoord * this.PITCH_PX;
  }

  static snapPixel(pixelCoord: number): number {
    return Math.round(pixelCoord / this.PITCH_PX) * this.PITCH_PX;
  }

  static createComponent(type: ComponentType, id: string, name: string, gridX: number, gridY: number): Component {
    const defaultPins = this.getDefaultPinsForType(type);
    
    let width = 3;
    let height = 3;
    
    if (type === 'cro') { width = 9; height = 6; }
    if (type === 'board') { width = 11; height = 9; }
    if (type === 'led') { width = 2; height = 3; }
    if (type === 'switch') { width = 3; height = 2; }
    if (type === 'button') { width = 2; height = 2; }
    if (type === 'breadboard') { width = 11; height = 8; }
    if (type === 'lcd1602') { width = 10; height = 5; }

    return {
      id,
      type,
      name,
      gridX,
      gridY,
      x: gridX * this.PITCH_PX,
      y: gridY * this.PITCH_PX,
      pins: defaultPins,
      width,
      height
    };
  }

  static getDefaultPinsForType(type: ComponentType) {
    switch (type) {
      case 'and':
      case 'or':
      case 'xor':
        return [
          { name: 'IN1', x: 0, y: 30, type: 'input' as const },
          { name: 'IN2', x: 0, y: 70, type: 'input' as const },
          { name: 'OUT', x: 100, y: 50, type: 'output' as const }
        ];
      case 'not':
        return [
          { name: 'IN', x: 0, y: 50, type: 'input' as const },
          { name: 'OUT', x: 100, y: 50, type: 'output' as const }
        ];
      case 'dff':
        return [
          { name: 'D', x: 0, y: 30, type: 'input' as const },
          { name: 'CLK', x: 0, y: 70, type: 'input' as const },
          { name: 'Q', x: 100, y: 30, type: 'output' as const },
          { name: 'QN', x: 100, y: 70, type: 'output' as const }
        ];
      case 'clock':
        return [
          { name: 'CLK', x: 100, y: 50, type: 'output' as const }
        ];
      case 'switch':
        return [
          { name: 'COM', x: 0, y: 50, type: 'input' as const },
          { name: 'NO', x: 100, y: 50, type: 'output' as const }
        ];
      case 'button':
        return [
          { name: 'PinA', x: 0, y: 50, type: 'input' as const },
          { name: 'PinB', x: 100, y: 50, type: 'output' as const }
        ];
      case 'led':
        return [
          { name: 'Anode', x: 30, y: 100, type: 'input' as const },
          { name: 'Cathode', x: 70, y: 100, type: 'input' as const }
        ];
      case 'cro':
        return [
          { name: 'CH0', x: 20, y: 100, type: 'input' as const },
          { name: 'CH1', x: 45, y: 100, type: 'input' as const },
          { name: 'CH2', x: 70, y: 100, type: 'input' as const },
          { name: 'GND', x: 90, y: 100, type: 'input' as const }
        ];
      case 'breadboard':
        return [
          { name: 'VCC', x: 15, y: 92, type: 'io' as const },
          { name: 'GND', x: 35, y: 92, type: 'io' as const },
          { name: 'ROW1', x: 55, y: 92, type: 'io' as const },
          { name: 'ROW2', x: 75, y: 92, type: 'io' as const },
          { name: 'ROW3', x: 95, y: 92, type: 'io' as const }
        ];
      case 'lcd1602':
        return [
          { name: 'GND', x: 15, y: 8, type: 'input' as const },
          { name: 'VCC', x: 35, y: 8, type: 'input' as const },
          { name: 'SDA', x: 55, y: 8, type: 'io' as const },
          { name: 'SCL', x: 75, y: 8, type: 'input' as const }
        ];
      default:
        return [];
    }
  }
}

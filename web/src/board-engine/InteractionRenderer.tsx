import React from 'react';
import { BoardDefinition } from './types';

interface InteractionRendererProps {
  board: BoardDefinition;
  hoveredId: string | null;
  setHoveredId: (id: string | null) => void;
  switchStates: Record<string, boolean>;
  buttonStates: Record<string, boolean>;
  onToggleSwitch: (id: string) => void;
  onPressButton: (id: string, isPressed: boolean) => void;
}

export const InteractionRenderer: React.FC<InteractionRendererProps> = ({
  board,
  setHoveredId,
  onToggleSwitch,
  onPressButton,
}) => {
  return (
    <g id="layer-interaction-hotspots">
      {board.peripherals.map((comp) => {
        const loc = comp.location;
        const hotspot = loc.hotspot || { x: 0, y: 0, width: loc.width, height: loc.height };

        switch (comp.type) {
          case 'Switch': {
            return (
              <rect
                key={comp.id}
                x={loc.x + hotspot.x}
                y={loc.y + hotspot.y}
                width={hotspot.width}
                height={hotspot.height}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoveredId(comp.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => onToggleSwitch(comp.id)}
              />
            );
          }

          case 'PushButton': {
            return (
              <rect
                key={comp.id}
                x={loc.x + hotspot.x}
                y={loc.y + hotspot.y}
                width={hotspot.width}
                height={hotspot.height}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setHoveredId(comp.id)}
                onMouseLeave={() => {
                  setHoveredId(null);
                  onPressButton(comp.id, false);
                }}
                onMouseDown={() => onPressButton(comp.id, true)}
                onMouseUp={() => onPressButton(comp.id, false)}
              />
            );
          }

          case 'LED': {
            const radius = loc.radius || loc.width / 2;
            return (
              <circle
                key={comp.id}
                cx={loc.x + (loc.radius !== undefined ? 0 : loc.width / 2)}
                cy={loc.y + (loc.radius !== undefined ? 0 : loc.height / 2)}
                r={radius + 1.5}
                fill="transparent"
                className="cursor-help"
                onMouseEnter={() => setHoveredId(comp.id)}
                onMouseLeave={() => setHoveredId(null)}
              />
            );
          }

          case 'SevenSegment': {
            return (
              <rect
                key={comp.id}
                x={loc.x}
                y={loc.y}
                width={loc.width}
                height={loc.height}
                fill="transparent"
                className="cursor-help"
                onMouseEnter={() => setHoveredId(comp.id)}
                onMouseLeave={() => setHoveredId(null)}
              />
            );
          }

          default:
            return null;
        }
      })}
    </g>
  );
};

import React from 'react';
import { BoardDefinition } from './types';

interface SimulationRendererProps {
  board: BoardDefinition;
  physicalOutputs: Record<string, boolean>;
  physicalInputs: Record<string, boolean>;
  hoveredId: string | null;
  isProgrammed: boolean;
}

export const SimulationRenderer: React.FC<SimulationRendererProps> = ({
  board,
  physicalOutputs,
  physicalInputs,
  hoveredId,
  isProgrammed,
}) => {
  if (!isProgrammed) return null;

  return (
    <g id="layer-5-simulation" className="pointer-events-none">
      {board.peripherals.map((comp) => {
        const isHovered = hoveredId === comp.id;
        if (!isHovered) return null;

        // Determine active logic state
        let stateVal = false;
        if (comp.type === 'Switch' || comp.type === 'PushButton') {
          stateVal = !!physicalInputs[comp.pins[0].toUpperCase()];
        } else if (comp.type === 'LED') {
          stateVal = !!physicalOutputs[comp.pins[0].toUpperCase()];
        } else {
          return null;
        }

        return (
          <g key={`probe-${comp.id}`} transform={`translate(${comp.location.x + comp.location.width / 2}, ${comp.location.y - 8})`}>
            {/* Tooltip board logic probe badge */}
            <rect
              x="-24"
              y="-10"
              width="48"
              height="12"
              rx="2"
              fill="#090d16"
              stroke={stateVal ? "#10b981" : "#ef4444"}
              strokeWidth="0.5"
            />
            <text
              x="0"
              y="-2"
              fontSize="5"
              fontFamily="monospace"
              fontWeight="bold"
              fill={stateVal ? "#10b981" : "#ef4444"}
              textAnchor="middle"
            >
              {stateVal ? "LOGIC 1" : "LOGIC 0"}
            </text>
          </g>
        );
      })}
    </g>
  );
};

import React from 'react';
import { BoardDefinition } from './types';

interface PeripheralRendererProps {
  board: BoardDefinition;
  hoveredId: string | null;
}

export const PeripheralRenderer: React.FC<PeripheralRendererProps> = ({ board, hoveredId }) => {
  // If vector layers are loaded, rendering is handled dynamically inside SvgLayerRenderer
  if (board.layers) {
    return null;
  }

  return (
    <g id="layer-2-peripherals-fallback">
      {board.peripherals.map((comp) => {
        const isHovered = hoveredId === comp.id;
        switch (comp.type) {
          case 'Switch':
            return (
              <g key={comp.id} transform={`translate(${comp.location.x}, ${comp.location.y})`}>
                <rect 
                  x="0" 
                  y="0" 
                  width={comp.location.width} 
                  height={comp.location.height} 
                  rx="1" 
                  fill="#1e293b" 
                  stroke="#334155"
                  strokeWidth="0.5"
                  className="transition-all duration-150"
                />
              </g>
            );
          case 'PushButton':
            return (
              <g key={comp.id}>
                <rect 
                  x={comp.location.x} 
                  y={comp.location.y} 
                  width={comp.location.width} 
                  height={comp.location.height} 
                  rx="1.5" 
                  fill="#334155" 
                  className="transition-all duration-100"
                />
              </g>
            );
          case 'LED':
            return (
              <g key={comp.id}>
                <circle 
                  cx={comp.location.x + comp.location.width / 2} 
                  cy={comp.location.y + comp.location.height / 2} 
                  r={comp.location.width / 2 + 0.5} 
                  fill="#1e293b" 
                  stroke={isHovered ? "#22c55e" : "#0f172a"}
                  strokeWidth="0.4"
                />
              </g>
            );
          case 'SevenSegment':
            return (
              <g key={comp.id} transform={`translate(${comp.location.x}, ${comp.location.y})`}>
                <rect 
                  x="0" 
                  y="0" 
                  width={comp.location.width} 
                  height={comp.location.height} 
                  rx="1" 
                  fill="#090d16" 
                  stroke="#1e293b" 
                  strokeWidth="0.5" 
                />
              </g>
            );
          default:
            return null;
        }
      })}
    </g>
  );
};

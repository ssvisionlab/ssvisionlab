import React, { useMemo } from 'react';
import { BoardDefinition, SevenSegmentPeripheral } from './types';

interface SvgLayerRendererProps {
  board: BoardDefinition;
  switchStates: Record<string, boolean>;
  buttonStates: Record<string, boolean>;
  physicalOutputs: Record<string, boolean>;
  hoveredId: string | null;
  getSevenSegmentState: (comp: SevenSegmentPeripheral) => Record<string, boolean>;
  isProgrammed: boolean;
}

export const SvgLayerRenderer: React.FC<SvgLayerRendererProps> = ({
  board,
  switchStates,
  buttonStates,
  physicalOutputs,
  hoveredId,
  getSevenSegmentState,
  isProgrammed
}) => {
  const dynamicStyles = useMemo(() => {
    let styles = '';

    board.peripherals.forEach((p) => {
      // 1. Switch slider lever animation
      if (p.type === 'Switch') {
        const isActive = !!switchStates[p.id];
        styles += `
          #${p.id} .switch-lever {
            transform: translateY(${isActive ? -7 : 0}px);
            transition: transform 0.15s cubic-bezier(0.16, 1, 0.3, 1);
          }
          #${p.id}:hover .switch-housing {
            stroke: #06b6d4;
            stroke-width: 0.8px;
          }
        `;
      }

      // 2. Button plunger 3D depression animation (F72)
      if (p.type === 'PushButton') {
        const isPressed = !!buttonStates[p.id];
        styles += `
          #${p.id} .button-plunger {
            transform: scale(${isPressed ? 0.9 : 1.0}) translateY(${isPressed ? 1 : 0}px);
            transform-origin: center;
            fill: ${isPressed ? '#94a3b8' : '#cbd5e1'};
            transition: transform 0.08s ease-out;
          }
          #${p.id}:hover .button-housing {
            stroke: #38bdf8;
            stroke-width: 0.8px;
          }
        `;
      }

      // 3. LED emission lens radial glow bloom (F73)
      if (p.type === 'LED') {
        const pin = p.pins[0].toUpperCase();
        const isActive = isProgrammed && !!physicalOutputs[pin];
        styles += `
          #${p.id} .led-glow {
            opacity: ${isActive ? 0.95 : 0};
            filter: drop-shadow(0 0 3px #4ade80) drop-shadow(0 0 6px #22c55e);
            transition: opacity 0.1s ease-out;
          }
          #${p.id} .led-lens {
            fill: ${isActive ? '#4ade80' : '#15803d'};
            transition: fill 0.1s ease-out;
          }
          #${p.id}:hover .led-lens {
            stroke: #4ade80;
            stroke-width: 0.5px;
          }
        `;
      }

      // 4. Multiplexed Seven Segment segment display glow (F74)
      if (p.type === 'SevenSegment') {
        const comp = p as SevenSegmentPeripheral;
        const segmentStates = getSevenSegmentState(comp);
        
        ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'].forEach((seg) => {
          const active = isProgrammed && !!segmentStates[seg];
          styles += `
            #${comp.id}_${seg} {
              fill: ${active ? '#f87171' : '#180505'};
              filter: ${active ? 'drop-shadow(0 0 2px #ef4444) drop-shadow(0 0 4px #f87171)' : 'none'};
              transition: fill 0.05s ease-out;
            }
          `;
        });
      }
    });

    if (hoveredId) {
      styles += `
        #${hoveredId} {
          filter: drop-shadow(0 0 1.5px #38bdf8);
        }
      `;
    }

    return styles;
  }, [board, switchStates, buttonStates, physicalOutputs, getSevenSegmentState, isProgrammed, hoveredId]);

  if (!board.layers) {
    return null;
  }

  return (
    <g id="dynamic-vector-board-layers">
      <style>{dynamicStyles}</style>

      {board.layers.pcb && (
        <g id="layer-pcb" dangerouslySetInnerHTML={{ __html: board.layers.pcb }} />
      )}

      {board.layers.connectors && (
        <g id="layer-connectors" dangerouslySetInnerHTML={{ __html: board.layers.connectors }} />
      )}

      {board.layers.silkscreen && (
        <g id="layer-silkscreen" dangerouslySetInnerHTML={{ __html: board.layers.silkscreen }} />
      )}

      {board.layers.decorations && (
        <g id="layer-decorations" dangerouslySetInnerHTML={{ __html: board.layers.decorations }} />
      )}

      {board.layers.displays && (
        <g id="layer-displays" dangerouslySetInnerHTML={{ __html: board.layers.displays }} />
      )}

      {board.layers.leds && (
        <g id="layer-leds" dangerouslySetInnerHTML={{ __html: board.layers.leds }} />
      )}

      {board.layers.buttons && (
        <g id="layer-buttons" dangerouslySetInnerHTML={{ __html: board.layers.buttons }} />
      )}

      {board.layers.switches && (
        <g id="layer-switches" dangerouslySetInnerHTML={{ __html: board.layers.switches }} />
      )}
    </g>
  );
};

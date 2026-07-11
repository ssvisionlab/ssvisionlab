import React from 'react';
import { BoardDefinition, SevenSegmentPeripheral } from './types';
import { LightingEngine } from './LightingEngine';
import { AnimationEngine } from './AnimationEngine';

interface LightingRendererProps {
  board: BoardDefinition;
  physicalOutputs: Record<string, boolean>;
  getSevenSegmentState: (comp: SevenSegmentPeripheral) => { segments: boolean[]; dpActive: boolean };
}

export const LightingRenderer: React.FC<LightingRendererProps> = ({
  board,
  physicalOutputs,
  getSevenSegmentState,
}) => {
  // If the board is loaded with rich SVG vector layers, the SvgLayerRenderer handles all lighting effects natively
  if (board.layers) {
    return null;
  }

  const activeColor = LightingEngine.getSegmentColor(true);
  const inactiveColor = LightingEngine.getSegmentColor(false);
  const segClass = (act: boolean) => AnimationEngine.getSegmentClassName(act);

  return (
    <g id="layer-4-lighting-fallback">
      {board.peripherals.map((comp) => {
        switch (comp.type) {
          case 'LED': {
            const pin = comp.pins[0];
            const isActive = !!physicalOutputs[pin.toUpperCase()];
            const ledComp = comp as any;
            const ledColor = ledComp.color || 'green';
            const bloom = LightingEngine.getBloomStyle(ledColor, isActive);
            const radius = comp.location.radius || (comp.location.width / 2);

            return (
              <circle 
                key={comp.id}
                cx={comp.location.x + comp.location.width / 2} 
                cy={comp.location.y + comp.location.height / 2} 
                r={radius} 
                fill={LightingEngine.getLEDGlowColor(ledColor, isActive)} 
                style={{ filter: bloom }}
                className="transition-all duration-150 pointer-events-none"
              />
            );
          }

          case 'SevenSegment': {
            const segData = getSevenSegmentState(comp as SevenSegmentPeripheral);
            const segmentLayout = (comp as SevenSegmentPeripheral).segmentLayout || {
              a: { x: 2, y: 2, width: 8, height: 1.8 },
              b: { x: 9, y: 3.5, width: 1.8, height: 5 },
              c: { x: 9, y: 9.5, width: 1.8, height: 5 },
              d: { x: 2, y: 14, width: 8, height: 1.8 },
              e: { x: 1, y: 9.5, width: 1.8, height: 5 },
              f: { x: 1, y: 3.5, width: 1.8, height: 5 },
              g: { x: 2, y: 8, width: 8, height: 1.8 },
              dp: { x: 11.2, y: 14.8, r: 0.75 }
            };

            return (
              <g 
                key={comp.id} 
                transform={`translate(${comp.location.x}, ${comp.location.y})`}
                className="pointer-events-none"
              >
                {/* Segment A */}
                <rect 
                  x={segmentLayout.a.x} 
                  y={segmentLayout.a.y} 
                  width={segmentLayout.a.width} 
                  height={segmentLayout.a.height} 
                  fill={segData.segments[0] ? activeColor : inactiveColor} 
                  rx="0.5" 
                  className={segClass(segData.segments[0])} 
                />
                {/* Segment B */}
                <rect 
                  x={segmentLayout.b.x} 
                  y={segmentLayout.b.y} 
                  width={segmentLayout.b.width} 
                  height={segmentLayout.b.height} 
                  fill={segData.segments[1] ? activeColor : inactiveColor} 
                  rx="0.5" 
                  className={segClass(segData.segments[1])} 
                />
                {/* Segment C */}
                <rect 
                  x={segmentLayout.c.x} 
                  y={segmentLayout.c.y} 
                  width={segmentLayout.c.width} 
                  height={segmentLayout.c.height} 
                  fill={segData.segments[2] ? activeColor : inactiveColor} 
                  rx="0.5" 
                  className={segClass(segData.segments[2])} 
                />
                {/* Segment D */}
                <rect 
                  x={segmentLayout.d.x} 
                  y={segmentLayout.d.y} 
                  width={segmentLayout.d.width} 
                  height={segmentLayout.d.height} 
                  fill={segData.segments[3] ? activeColor : inactiveColor} 
                  rx="0.5" 
                  className={segClass(segData.segments[3])} 
                />
                {/* Segment E */}
                <rect 
                  x={segmentLayout.e.x} 
                  y={segmentLayout.e.y} 
                  width={segmentLayout.e.width} 
                  height={segmentLayout.e.height} 
                  fill={segData.segments[4] ? activeColor : inactiveColor} 
                  rx="0.5" 
                  className={segClass(segData.segments[4])} 
                />
                {/* Segment F */}
                <rect 
                  x={segmentLayout.f.x} 
                  y={segmentLayout.f.y} 
                  width={segmentLayout.f.width} 
                  height={segmentLayout.f.height} 
                  fill={segData.segments[5] ? activeColor : inactiveColor} 
                  rx="0.5" 
                  className={segClass(segData.segments[5])} 
                />
                {/* Segment G (Middle) */}
                <rect 
                  x={segmentLayout.g.x} 
                  y={segmentLayout.g.y} 
                  width={segmentLayout.g.width} 
                  height={segmentLayout.g.height} 
                  fill={segData.segments[6] ? activeColor : inactiveColor} 
                  rx="0.5" 
                  className={segClass(segData.segments[6])} 
                />
                {/* Decimal Point */}
                <circle 
                  cx={segmentLayout.dp.x} 
                  cy={segmentLayout.dp.y} 
                  r={segmentLayout.dp.r} 
                  fill={segData.dpActive ? activeColor : inactiveColor} 
                  className={segClass(segData.dpActive)} 
                />
              </g>
            );
          }

          default:
            return null;
        }
      })}
    </g>
  );
};

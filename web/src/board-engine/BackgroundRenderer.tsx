import React from 'react';
import { BoardDefinition } from './types';

interface BackgroundRendererProps {
  board: BoardDefinition;
}

export const BackgroundRenderer: React.FC<BackgroundRendererProps> = ({ board }) => {
  // If the board contains SVG layers, BackgroundRenderer is bypassed in favor of SvgLayerRenderer
  if (board.layers) {
    return null;
  }

  const bgSrc = board.assets?.boardFront || board.boardSvg;
  return (
    <g id="layer-1-background-fallback">
      {/* Base PCB board artwork */}
      <image href={bgSrc} width={board.width} height={board.height} x="0" y="0" />
      
      {/* Overlay layers: connectors & labels */}
      {board.assets?.overlays?.connectors && (
        <image href={board.assets.overlays.connectors} width={board.width} height={board.height} x="0" y="0" />
      )}
      {board.assets?.overlays?.labels && (
        <image href={board.assets.overlays.labels} width={board.width} height={board.height} x="0" y="0" />
      )}
    </g>
  );
};

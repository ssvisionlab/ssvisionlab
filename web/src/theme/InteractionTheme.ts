/**
 * Centralized Interaction Theme System (v1.0)
 * 
 * This file serves as the single source of truth for all interaction-related styles,
 * colors, widths, dash patterns, opacities, corner radii, and padding values.
 * 
 * Changing any value in this file instantly alters the workspace's visual styles 
 * across hover states, selection rects, snapping indicators, wire previews, 
 * and debug overlays.
 */

import { SCHEMATIC_THEME } from '../editor/workspace/schematicTheme';

export interface HoverTheme {
  fill: string;
  stroke: string;
  strokeWidth: string;
  strokeDasharray: string;
  strokeOpacity: string;
  rx: string;
  padding: number;
}

export interface SelectionTheme {
  stroke: string;
  bracketStroke: string;
  strokeWidth: string;
  cornerHandleSize: number;
  fill: string;
  rx: string;
  padding: number;
}

export interface SnapTheme {
  outerRadius: number;
  innerRadius: number;
  stroke: string;
  strokeWidth: number;
  opacity: number;
  animationDuration: string;
}

export interface WirePreviewTheme {
  stroke: string;
  strokeWidth: number;
  strokeDasharray: string;
}

export interface WireGlowTheme {
  selectedStroke: string;
  selectedStrokeWidthDelta: number;
  selectedOpacity: number;
  netStroke: string;
  netStrokeWidthDelta: number;
  netOpacity: number;
  hoverStroke: string;
  hoverStrokeWidthDelta: number;
  hoverOpacity: number;
}

export interface CoreWireTheme {
  defaultColor: string;
  hoverColor: string;
  selectedColor: string;
  netHighlightedColor: string;
  defaultWidth: number;
  selectedWidthDelta: number;
}

export interface SelectionBoxTheme {
  fill: string;
  stroke: string;
  strokeWidth: string;
  strokeDasharray: string;
  rx: string;
}

export interface SelectedPinTheme {
  radius: number;
  stroke: string;
  strokeWidth: number;
  strokeDasharray: string;
  animationDuration: string;
}

export interface InteractionThemeType {
  hover: HoverTheme;
  selection: SelectionTheme;
  snap: SnapTheme;
  wirePreview: WirePreviewTheme;
  wireGlow: WireGlowTheme;
  coreWire: CoreWireTheme;
  selectionBox: SelectionBoxTheme;
  selectedPin: SelectedPinTheme;
  ArtworkMargin: number;
}

export const InteractionTheme: InteractionThemeType = {
  ArtworkMargin: 4,
  hover: {
    fill: SCHEMATIC_THEME.colors.hoverFill,
    stroke: SCHEMATIC_THEME.colors.hoverStroke,
    strokeWidth: String(SCHEMATIC_THEME.box.hoverStrokeWidthPx),
    strokeDasharray: SCHEMATIC_THEME.box.hoverDashArray,
    strokeOpacity: '1',
    rx: String(SCHEMATIC_THEME.box.hoverRadiusPx),
    padding: SCHEMATIC_THEME.box.paddingPx,
  },
  selection: {
    stroke: SCHEMATIC_THEME.colors.selectedStroke,
    bracketStroke: SCHEMATIC_THEME.colors.selectedBracketStroke,
    strokeWidth: String(SCHEMATIC_THEME.box.selectedStrokeWidthPx),
    cornerHandleSize: SCHEMATIC_THEME.box.cornerHandleSizePx,
    fill: SCHEMATIC_THEME.colors.selectedFill,
    rx: String(SCHEMATIC_THEME.box.selectedRadiusPx),
    padding: SCHEMATIC_THEME.box.paddingPx,
  },
  snap: {
    outerRadius: 9,
    innerRadius: 4.5,
    stroke: SCHEMATIC_THEME.colors.accent,
    strokeWidth: 1.5,
    opacity: 0.9,
    animationDuration: '0s',
  },
  wirePreview: {
    stroke: SCHEMATIC_THEME.colors.idleWire,
    strokeWidth: SCHEMATIC_THEME.stroke.wireWidthPx,
    strokeDasharray: '4,4',
  },
  wireGlow: {
    selectedStroke: SCHEMATIC_THEME.colors.selectedWire,
    selectedStrokeWidthDelta: 0,
    selectedOpacity: 0,
    netStroke: SCHEMATIC_THEME.colors.accent,
    netStrokeWidthDelta: 0,
    netOpacity: 0,
    hoverStroke: SCHEMATIC_THEME.colors.hoverWire,
    hoverStrokeWidthDelta: 0,
    hoverOpacity: 0,
  },
  coreWire: {
    defaultColor: SCHEMATIC_THEME.colors.idleWire,
    hoverColor: SCHEMATIC_THEME.colors.hoverWire,
    selectedColor: SCHEMATIC_THEME.colors.selectedWire,
    netHighlightedColor: SCHEMATIC_THEME.colors.accent,
    defaultWidth: SCHEMATIC_THEME.stroke.wireWidthPx,
    selectedWidthDelta: SCHEMATIC_THEME.stroke.wireActiveWidthPx - SCHEMATIC_THEME.stroke.wireWidthPx,
  },
  selectionBox: {
    fill: SCHEMATIC_THEME.colors.selectedFill,
    stroke: SCHEMATIC_THEME.colors.selectedStroke,
    strokeWidth: '1',
    strokeDasharray: '4,3',
    rx: '4',
  },
  selectedPin: {
    radius: 4.5,
    stroke: SCHEMATIC_THEME.colors.accent,
    strokeWidth: 1.5,
    strokeDasharray: '',
    animationDuration: '0s',
  }
};

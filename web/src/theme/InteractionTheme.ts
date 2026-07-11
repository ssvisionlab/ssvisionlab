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

export interface HoverTheme {
  stroke: string;
  strokeWidth: string;
  strokeDasharray: string;
  strokeOpacity: string;
  rx: string;
  padding: number;
}

export interface SelectionTheme {
  stroke: string;
  strokeWidth: string;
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
    stroke: '#8A909A',
    strokeWidth: '1',
    strokeDasharray: '4,3',
    strokeOpacity: '0.75',
    rx: '4',
    padding: 4,
  },
  selection: {
    stroke: '#38BDF8',
    strokeWidth: '1.5',
    fill: 'rgba(56, 189, 248, 0.08)',
    rx: '4',
    padding: 5,
  },
  snap: {
    outerRadius: 14,
    innerRadius: 6,
    stroke: '#10b981',
    strokeWidth: 2,
    opacity: 1,
    animationDuration: '1.5s',
  },
  wirePreview: {
    stroke: '#10b981',
    strokeWidth: 2,
    strokeDasharray: '4,4',
  },
  wireGlow: {
    selectedStroke: '#f59e0b',
    selectedStrokeWidthDelta: 5,
    selectedOpacity: 0.45,
    netStroke: '#38bdf8',
    netStrokeWidthDelta: 5,
    netOpacity: 0.5,
    hoverStroke: '#10b981',
    hoverStrokeWidthDelta: 5,
    hoverOpacity: 0.35,
  },
  coreWire: {
    defaultColor: '#10b981',
    selectedColor: '#fbbf24',
    netHighlightedColor: '#38bdf8',
    defaultWidth: 2,
    selectedWidthDelta: 1,
  },
  selectionBox: {
    fill: 'rgba(56, 189, 248, 0.08)',
    stroke: '#38bdf8',
    strokeWidth: '1.5',
    strokeDasharray: '4,4',
    rx: '2',
  },
  selectedPin: {
    radius: 8,
    stroke: '#10b981',
    strokeWidth: 2,
    strokeDasharray: '3,3',
    animationDuration: '3s',
  }
};

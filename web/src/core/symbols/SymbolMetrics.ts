import { InteractionTheme } from '../../theme/InteractionTheme';
import { SCHEMATIC_THEME } from '../../editor/workspace/schematicTheme';

/**
 * Permanent single source of truth for all symbol metrics and visual standards in SSVisionLab.
 * Backed directly by SCHEMATIC_THEME.
 */
export const SymbolMetrics = {
  // Pin Visual Styles
  PIN_RADIUS: SCHEMATIC_THEME.markers.pinCircleRadiusPx,
  PIN_INNER_CONTACT_RADIUS: 2.0,
  PIN_STROKE_WIDTH: SCHEMATIC_THEME.stroke.pinCircleWidthPx,
  PIN_STROKE_COLOR: '#94A3B8',
  PIN_FILL_COLOR: '#94A3B8',
  PIN_CONNECTED_STROKE_COLOR: SCHEMATIC_THEME.colors.idleWire,
  PIN_HOVER_STROKE_COLOR: SCHEMATIC_THEME.colors.accent,
  PIN_HOVER_FILL_COLOR: SCHEMATIC_THEME.colors.accent,
  PIN_SELECTED_STROKE_COLOR: SCHEMATIC_THEME.colors.accent,
  PIN_SELECTED_FILL_COLOR: SCHEMATIC_THEME.colors.accent,
  PIN_HIGHLIGHTED_STROKE_COLOR: SCHEMATIC_THEME.colors.accent,
  PIN_HIGHLIGHTED_FILL_COLOR: SCHEMATIC_THEME.colors.accent,

  // Lead and Outline Weights
  LEAD_THICKNESS: SCHEMATIC_THEME.stroke.symbolWidthPx,
  BODY_THICKNESS: SCHEMATIC_THEME.stroke.symbolWidthPx,
  DETAIL_THICKNESS: SCHEMATIC_THEME.stroke.pinCircleWidthPx,
  CORNER_RADIUS: 2.5,

  // Spacing and Dimensions (20px = 1G, 80px = 4G 2-pin span)
  DEFAULT_COMPONENT_WIDTH: SCHEMATIC_THEME.twoPin.pinToPinSpanPx,
  DEFAULT_COMPONENT_HEIGHT: SCHEMATIC_THEME.twoPin.bodyHeightPx,
  IC_PIN_SPACING: SCHEMATIC_THEME.grid.basePx / 2,
  BUS_SPACING: SCHEMATIC_THEME.grid.minParallelWireSpacingPx,
  NEGATIVE_SPACE: 5, // Cushion around bounding box

  // Padding
  DEFAULT_PADDING: 4,
  get HOVER_PADDING() { return InteractionTheme.hover.padding; },
  get SELECTION_PADDING() { return InteractionTheme.selection.padding; },
  HITBOX_PADDING: 4,

  // Text / Typography
  TEXT_OFFSET: 8,
  FONT_FAMILY: SCHEMATIC_THEME.labels.valueFontFamily,
  FONT_SIZE: `${SCHEMATIC_THEME.labels.valueFontSizePx}px`,
  FONT_WEIGHT: '600',

  // Selection
  get SELECTION_CORNER_RADIUS() { return Number(InteractionTheme.selection.rx); },
  get SELECTION_STROKE_COLOR() { return InteractionTheme.selection.stroke; },
  get SELECTION_FILL_COLOR() { return InteractionTheme.selection.fill; },
  get HOVER_STROKE_COLOR() { return InteractionTheme.hover.stroke; },

  // Rotation
  ROTATION_ORIGIN: { x: 0, y: 0 }
};


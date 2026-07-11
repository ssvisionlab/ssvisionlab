import { InteractionTheme } from '../../theme/InteractionTheme';

/**
 * Permanent single source of truth for all symbol metrics and visual standards in SSVisionLab.
 * Following KiCad and Altium guidelines.
 */
export const SymbolMetrics = {
  // Pin Visual Styles
  PIN_RADIUS: 3.5,
  PIN_INNER_CONTACT_RADIUS: 2.0,
  PIN_STROKE_WIDTH: 1.5,
  PIN_STROKE_COLOR: '#1E293B',
  PIN_FILL_COLOR: '#94A3B8',
  PIN_CONNECTED_STROKE_COLOR: '#10B981',
  PIN_HOVER_STROKE_COLOR: '#22D3EE',
  PIN_HOVER_FILL_COLOR: '#06B6D4',
  PIN_SELECTED_STROKE_COLOR: '#FBBF24',
  PIN_SELECTED_FILL_COLOR: '#F59E0B',
  PIN_HIGHLIGHTED_STROKE_COLOR: '#38BDF8',
  PIN_HIGHLIGHTED_FILL_COLOR: '#06B6D4',

  // Lead and Outline Weights
  LEAD_THICKNESS: 2.3,
  BODY_THICKNESS: 2.0,
  DETAIL_THICKNESS: 1.5,
  CORNER_RADIUS: 2.5,

  // Spacing and Dimensions
  DEFAULT_COMPONENT_WIDTH: 50,
  DEFAULT_COMPONENT_HEIGHT: 30,
  IC_PIN_SPACING: 10,
  BUS_SPACING: 20,
  NEGATIVE_SPACE: 5, // Cushion around bounding box

  // Padding
  DEFAULT_PADDING: 4,
  get HOVER_PADDING() { return InteractionTheme.hover.padding; },
  get SELECTION_PADDING() { return InteractionTheme.selection.padding; },
  HITBOX_PADDING: 4,

  // Text / Typography
  TEXT_OFFSET: 8,
  FONT_FAMILY: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
  FONT_SIZE: '10px',
  FONT_WEIGHT: '500',

  // Selection
  get SELECTION_CORNER_RADIUS() { return Number(InteractionTheme.selection.rx); },
  get SELECTION_STROKE_COLOR() { return InteractionTheme.selection.stroke; },
  get SELECTION_FILL_COLOR() { return InteractionTheme.selection.fill; },
  get HOVER_STROKE_COLOR() { return InteractionTheme.hover.stroke; },

  // Rotation
  ROTATION_ORIGIN: { x: 0, y: 0 }
};


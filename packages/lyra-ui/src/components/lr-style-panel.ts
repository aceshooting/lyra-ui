// policy-allow(component-dependency: lr-icon): the composed <lr-icon-button> reaches this graph
// through its lean registration entry, which registers only that tag. Every launcher icon button
// slots its own inline SVG and never sets `icon`/`path`/`src`, so <lr-icon> is unreachable here.
export * from './utility/style-panel/style-panel.class.js';
export type {} from './lr-button.js';
export type {} from './lr-segmented.js';
export type {} from './lr-select.js';
export type {} from './lr-option.js';
export type {} from './lr-slider.js';
export type {} from './lr-swatch-picker.js';
import { LyraStylePanel } from './utility/style-panel/style-panel.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';

defineLazyChildren('style-panel', {
  button: () => import('./lr-button.js'),
  segmented: () => import('./lr-segmented.js'),
  select: () => import('./lr-select.js'),
  option: () => import('./lr-option.js'),
  slider: () => import('./lr-slider.js'),
  'swatch-picker': () => import('./lr-swatch-picker.js'),
});

defineElement('style-panel', LyraStylePanel);

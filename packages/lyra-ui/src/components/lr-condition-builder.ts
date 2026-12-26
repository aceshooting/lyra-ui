// policy-allow(component-dependency: lr-icon): the composed <lr-icon-button> reaches this graph
// through its LEAN registration entry, which deliberately registers only that tag. <lr-icon> is
// reachable from lr-icon-button's class module only when its `icon`/`src` attribute is set, and
// nothing here sets either -- every composed icon button slots its own inline SVG. Registering
// <lr-icon> here would pull the icon catalog and remote-SVG sanitizer chunk into every consumer's
// graph, which is what the lean entry exists to avoid.
export * from './data/condition-builder/condition-builder.class.js';
import { LyraConditionBuilder } from './data/condition-builder/condition-builder.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
import './lr-select.js';
import './lr-button.js';
import './forms/icon-button/icon-button-register.js';

defineLazyChildren('condition-builder', {
  'number-input': () => import('./lr-number-input.js'),
  input: () => import('./lr-input.js'),
  'date-input': () => import('./lr-date-input.js'),
  combobox: () => import('./lr-combobox.js'),
});

defineElement('condition-builder', LyraConditionBuilder);

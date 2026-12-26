// Lean entry for conditions without date fields or multi-value enum operators.
// Import lr-date-input.js and lr-combobox.js when those field types can be supplied.
export * from './condition-builder.class.js';
import { LyraConditionBuilder } from './condition-builder.class.js';
import { defineElement } from '../../../internal/prefix.js';
import '../../lr-select.js';
import '../../lr-input.js';
import '../../lr-number-input.js';
import '../../lr-button.js';
import '../../forms/icon-button/icon-button-register.js';

defineElement('condition-builder', LyraConditionBuilder);

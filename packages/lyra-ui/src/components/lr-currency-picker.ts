export type { LyraCatalogPickerChangeDetail, LyraCatalogPickerEventMap } from './forms/catalog-picker-base.js';
export * from './forms/currency-picker/currency-picker.class.js';
import { LyraCurrencyPicker } from './forms/currency-picker/currency-picker.class.js';
import { defineElement } from '../internal/prefix.js';

import './lr-select.js';

defineElement('currency-picker', LyraCurrencyPicker);

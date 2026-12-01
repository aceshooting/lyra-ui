export * from './utility/element-picker/element-picker.class.js';
import { LyraElementPicker } from './utility/element-picker/element-picker.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('element-picker', LyraElementPicker);

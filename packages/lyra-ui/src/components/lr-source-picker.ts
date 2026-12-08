export * from './retrieval/source-picker/source-picker.class.js';
import { LyraSourcePicker } from './retrieval/source-picker/source-picker.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
import './lr-file-icon.js';
defineLazyChildren('source-picker', {
  input: () => import('./lr-input.js'),
  checkbox: () => import('./lr-checkbox.js'),
  empty: () => import('./lr-empty.js'),
});
defineElement('source-picker', LyraSourcePicker);

export type { TableSortDirection } from './data/table/table-support.js';
export * from './data/document-library/document-library.class.js';
export type {} from './lr-checkbox.js';
export type {} from './lr-chip.js';
export type {} from './lr-chip-group.js';
export type {} from './lr-file-icon.js';
import { LyraDocumentLibrary } from './data/document-library/document-library.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
import './lr-table.js';
import './lr-input.js';
// Register conditional facets and table-cell children the first time they render.
defineLazyChildren('document-library', {
  combobox: () => import('./lr-combobox.js'),
  checkbox: () => import('./lr-checkbox.js'),
  chip: () => import('./lr-chip.js'),
  'chip-group': () => import('./lr-chip-group.js'),
  'file-icon': () => import('./lr-file-icon.js'),
});
defineElement('document-library', LyraDocumentLibrary);

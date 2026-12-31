export type { TableSortDirection } from './data/table/table-support.js';
export * from './data/document-library/document-library.class.js';
import { LyraDocumentLibrary } from './data/document-library/document-library.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
import './lr-table.js';
import './lr-input.js';
import './lr-checkbox.js';
import './lr-chip.js';
import './lr-chip-group.js';
import './lr-file-icon.js';
// Register the conditional tag facet the first time it renders.
defineLazyChildren('document-library', {
  combobox: () => import('./lr-combobox.js'),
});
defineElement('document-library', LyraDocumentLibrary);

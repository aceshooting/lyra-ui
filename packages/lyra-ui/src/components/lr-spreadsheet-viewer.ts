export type { LyraAnchorKind } from '../internal/document-anchors.js';
export type { TableViewerScrollMode } from './viewers/table-viewer-shared.js';
export type { LyraAnchorTargetEventMap } from '../internal/anchor-target-base.js';
export type { LyraSearchChangeDetail } from '../internal/text-viewer-target.js';
export * from './viewers/spreadsheet-viewer/spreadsheet-viewer.class.js';
export type { SheetJsApi } from './viewers/spreadsheet-viewer/spreadsheet-loader.js';
export type {} from './lr-tab-group.js';
export type {} from './lr-tab-panel.js';
export type {} from './lr-tab.js';
export type {} from './lr-virtual-list.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
import { registerDocumentRenderer, type LyraDocumentRendererDefinition } from '../internal/document-renderer-registry.js';
import { LyraSpreadsheetViewer } from './viewers/spreadsheet-viewer/spreadsheet-viewer.class.js';
import {
  matchesSpreadsheetFile,
  renderSpreadsheetFile,
  SPREADSHEET_MIME_TYPES,
  spreadsheetRendererCapabilities,
} from './viewers/spreadsheet-viewer/spreadsheet-renderer.js';

// Virtualized rows and sheet tabs register only once loaded workbook content renders them.
defineLazyChildren('spreadsheet-viewer', {
  'virtual-list': () => import('./lr-virtual-list.js'),
  'tab-group': () => import('./lr-tab-group.js'),
  tab: () => import('./lr-tab.js'),
  'tab-panel': () => import('./lr-tab-panel.js'),
});
defineElement('spreadsheet-viewer', LyraSpreadsheetViewer);
const renderer: LyraDocumentRendererDefinition = {
  matches: matchesSpreadsheetFile,
  render: renderSpreadsheetFile,
  capabilities: spreadsheetRendererCapabilities(),
};
for (const mimeType of SPREADSHEET_MIME_TYPES) registerDocumentRenderer(mimeType, renderer);

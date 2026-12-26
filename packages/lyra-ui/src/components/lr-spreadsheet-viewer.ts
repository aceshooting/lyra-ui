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
import { html } from 'lit';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
import { registerDocumentRenderer, type LyraDocumentFile, type LyraDocumentRendererDefinition } from '../internal/document-renderer-registry.js';
import { LyraSpreadsheetViewer } from './viewers/spreadsheet-viewer/spreadsheet-viewer.class.js';

// Virtualized rows and sheet tabs register only once loaded workbook content renders them.
defineLazyChildren('spreadsheet-viewer', {
  'virtual-list': () => import('./lr-virtual-list.js'),
  'tab-group': () => import('./lr-tab-group.js'),
  tab: () => import('./lr-tab.js'),
  'tab-panel': () => import('./lr-tab-panel.js'),
});
defineElement('spreadsheet-viewer', LyraSpreadsheetViewer);
const matches = (file: LyraDocumentFile): boolean => /\.xlsx?$/i.test(file.name);
const renderer: LyraDocumentRendererDefinition = {
  matches,
  capabilities: { anchors: ['cell-range'], search: true, textSelect: false },
  // strings-forwarding-exempt: lr-document-viewer synchronizes .strings onto the rendered viewer element.
  render: (file: LyraDocumentFile) => html`<lr-spreadsheet-viewer
    src=${file.src}
    name=${file.name}
    .anchor=${file.anchor ?? null}
    .highlights=${file.highlights ?? []}
  ></lr-spreadsheet-viewer>`,
};
registerDocumentRenderer('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', renderer);
registerDocumentRenderer('application/vnd.ms-excel', renderer);

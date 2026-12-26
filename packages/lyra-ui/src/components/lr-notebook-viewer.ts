// policy-allow(component-dependency: lr-icon): the composed <lr-icon-button> reaches this graph
// through its LEAN registration entry, which deliberately registers only that tag. <lr-icon> is
// reachable from lr-icon-button's class module only when its `icon`/`src` attribute is set, and
// nothing here sets either -- every composed icon button slots its own SVG. Registering <lr-icon>
// here would put the icon implementation plus its unreachable sanitizer chunk back into every
// consumer's graph, which is exactly what the lean entry exists to avoid -- see
// icon-button-register.ts's own header comment for the full trade.
export type {} from './lr-markdown.js';
export type {} from './lr-code-block.js';
export type {} from './lr-json-viewer.js';
export type { LyraAnchorKind } from '../internal/document-anchors.js';
export type { LyraViewerDiagnosticEventDetail } from './viewers/viewer-diagnostics.js';
export type { LyraViewerSource } from './viewers/viewer-source.js';
export type { LyraAnchorTargetEventMap } from '../internal/anchor-target-base.js';
export type { LyraSearchChangeDetail } from '../internal/text-viewer-target.js';
export * from './viewers/notebook-viewer/notebook-viewer.class.js';
import { LyraNotebookViewer } from './viewers/notebook-viewer/notebook-viewer.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
import { registerDocumentRenderer } from '../internal/document-renderer-registry.js';
import { matchesNotebookFile, NOTEBOOK_MIME_TYPE, notebookRendererCapabilities, renderNotebookFile } from './viewers/notebook-viewer/notebook-renderer.js';
import './lr-virtual-list.js';

defineLazyChildren('notebook-viewer', {
  markdown: () => import('./lr-markdown.js'),
  'code-block': () => import('./lr-code-block.js'),
  'json-viewer': () => import('./lr-json-viewer.js'),
});
defineElement('notebook-viewer', LyraNotebookViewer);

registerDocumentRenderer(NOTEBOOK_MIME_TYPE, {
  matches: matchesNotebookFile,
  capabilities: notebookRendererCapabilities(),
  render: renderNotebookFile,
});

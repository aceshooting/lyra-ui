export type {} from './lr-pan-zoom.js';
export type { HighlightActivateDetail, LyraAnchor, LyraHighlight } from '../internal/document-anchors.js';
export * from './viewers/document-preview/document-preview.class.js';
import { LyraDocumentPreview } from './viewers/document-preview/document-preview.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
defineLazyChildren('document-preview', {
  'pan-zoom': () => import('./lr-pan-zoom.js'),
});
defineElement('document-preview', LyraDocumentPreview);

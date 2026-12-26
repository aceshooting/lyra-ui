export type { LyraAnchor } from '../internal/document-anchors.js';
export type { LyraPageViewerStateChangeDetail } from './viewers/page-rail/page-rail.class.js';
export type { LyraPageViewerSnapshot } from '../internal/page-viewer-snapshot.js';
export type { LyraAnchorTargetEventMap } from '../internal/anchor-target-base.js';
export type { LyraSearchChangeDetail } from '../internal/text-viewer-target.js';
export * from './viewers/pdf-viewer/pdf-viewer.class.js';
import { html } from 'lit';
import { LyraPdfViewer } from './viewers/pdf-viewer/pdf-viewer.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
import { registerDocumentRenderer, type LyraDocumentFile } from '../internal/document-renderer-registry.js';

defineElement('pdf-viewer', LyraPdfViewer);
defineLazyChildren('pdf-viewer', {
  'virtual-list': () => import('./lr-virtual-list.js'),
  'highlight-layer': () => import('./lr-highlight-layer.js'),
});

registerDocumentRenderer('application/pdf', {
  matches: (file: LyraDocumentFile) => file.name.toLowerCase().endsWith('.pdf'),
  capabilities: { anchors: ['page', 'text-quote', 'region'], textSelect: true, search: true },
  load: async () => ({
    // strings-forwarding-exempt: lr-document-viewer synchronizes .strings onto the rendered viewer element.
    render: (file: LyraDocumentFile) => html`<lr-pdf-viewer
      src=${file.src}
      .data=${file.data ?? null}
      name=${file.name}
      .workerSrc=${file.workerSrc ?? ''}
      fit=${file.fit ?? 'none'}
      toolbar=${file.toolbar ?? 'standard'}
      ?fill=${Boolean(file.fill)}
      .anchor=${file.anchor ?? null}
      .highlights=${file.highlights ?? []}
    ></lr-pdf-viewer>`,
  }),
});

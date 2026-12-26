import { html } from 'lit';
import { tag } from '../../../internal/prefix.js';
import { registerDocumentRenderer, type LazyDocumentRendererDefinition, type LyraDocumentFile } from '../../../internal/document-renderer-registry.js';
import { DRAWING_MIME_TYPES, isDrawingName } from './svg-viewer-formats.js';

export const SVG_VIEWER_TAG = tag('svg-viewer');

const definition: LazyDocumentRendererDefinition = {
  matches: (file: LyraDocumentFile) => file.name.toLowerCase().endsWith('.svg'),
  capabilities: { anchors: ['region'], search: false, textSelect: false },
  load: () => import('../../lr-svg-viewer.js').then(() => ({
    // strings-forwarding-exempt: lr-document-viewer synchronizes .strings onto the rendered viewer element.
    render: (file: LyraDocumentFile) => html`<lr-svg-viewer
      src=${file.src}
      name=${file.name}
      .anchor=${file.anchor ?? null}
      .highlights=${file.highlights ?? []}
    ></lr-svg-viewer>`,
  })),
};

registerDocumentRenderer('image/svg+xml', definition);
for (const mimeType of DRAWING_MIME_TYPES) {
  registerDocumentRenderer(mimeType, { ...definition, matches: (file: LyraDocumentFile) => isDrawingName(file.name) });
}

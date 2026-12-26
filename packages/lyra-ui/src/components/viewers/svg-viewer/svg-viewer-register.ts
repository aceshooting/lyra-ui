import { html } from 'lit';
import { tag } from '../../../internal/prefix.js';
import { registerDocumentRenderer, type LazyDocumentRendererDefinition, type LyraDocumentFile } from '../../../internal/document-renderer-registry.js';

export const SVG_VIEWER_TAG = tag('svg-viewer');

/** Metafile and Visio types that the SVG viewer draws besides `image/svg+xml`. */
const DRAWING_MIME_TYPES: readonly string[] = [
  'image/emf',
  'image/x-emf',
  'application/emf',
  'application/x-emf',
  'image/wmf',
  'image/x-wmf',
  'application/x-msmetafile',
  'application/vnd.ms-visio.drawing',
  'application/vnd.ms-visio.drawing.main+xml',
  'application/vnd.ms-visio.drawing.macroenabled.main+xml',
];

const DRAWING_EXTENSIONS: readonly string[] = ['.emf', '.wmf', '.vsdx', '.vsdm'];

/** Whether a file name ends in one of the drawing extensions. */
function isDrawingName(name: string): boolean {
  const lower = name.toLowerCase();
  return DRAWING_EXTENSIONS.some((extension) => lower.endsWith(extension));
}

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

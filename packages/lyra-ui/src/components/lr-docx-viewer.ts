export type { LyraAnchorTargetEventMap } from '../internal/anchor-target-base.js';
export type { LyraSearchChangeDetail } from '../internal/text-viewer-target.js';
export type { DocxDeps, MammothApi } from './viewers/docx-viewer/docx-loader.js';
export * from './viewers/docx-viewer/docx-viewer.class.js';

import { defineElement } from '../internal/prefix.js';
import { registerDocumentRenderer } from '../internal/document-renderer-registry.js';
import { LyraDocxViewer } from './viewers/docx-viewer/docx-viewer.class.js';
import {
  DOC_MIME_TYPE,
  DOCX_MIME_TYPE,
  docxRendererCapabilities,
  matchesDocFile,
  matchesDocxFile,
  renderDocxFile,
} from './viewers/docx-viewer/docx-renderer.js';

defineElement('docx-viewer', LyraDocxViewer);

for (const [mimeType, matches] of [[DOCX_MIME_TYPE, matchesDocxFile], [DOC_MIME_TYPE, matchesDocFile]] as const) {
  registerDocumentRenderer(mimeType, {
    matches,
    render: renderDocxFile,
    capabilities: docxRendererCapabilities(),
  });
}

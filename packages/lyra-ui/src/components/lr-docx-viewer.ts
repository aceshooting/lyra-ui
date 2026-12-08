export type { LyraAnchorTargetEventMap } from '../internal/anchor-target-base.js';
export type { LyraSearchChangeDetail } from '../internal/text-viewer-target.js';
export * from './viewers/docx-viewer/docx-loader.js';
export * from './viewers/docx-viewer/docx-viewer.class.js';

import { defineElement } from '../internal/prefix.js';
import { registerDocumentRenderer } from './viewers/document-viewer/registry.js';
import { LyraDocxViewer } from './viewers/docx-viewer/docx-viewer.class.js';
import { DOCX_MIME_TYPE, docxRendererCapabilities, matchesDocxFile, renderDocxFile } from './viewers/docx-viewer/docx-renderer.js';

defineElement('docx-viewer', LyraDocxViewer);

registerDocumentRenderer(DOCX_MIME_TYPE, {
  matches: matchesDocxFile,
  render: renderDocxFile,
  capabilities: docxRendererCapabilities(),
});

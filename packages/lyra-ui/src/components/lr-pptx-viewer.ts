export type { AnchorResultDetail, LyraAnchorKind, TextSelectDetail } from '../internal/document-anchors.js';
export type { LyraPageViewerStateChangeDetail, PageThumbnailRenderHandle } from './viewers/page-rail/page-rail.class.js';
export type { LyraPageViewerSnapshot } from './viewers/page-rail/page-viewer-snapshot.js';
export type { LyraSearchChangeDetail, LyraTextViewerTargetEventMap } from '../internal/text-viewer-target.js';
export * from './viewers/pptx-viewer/pptx-viewer.class.js';
import { defineElement } from '../internal/prefix.js';
import { LyraPptxViewer } from './viewers/pptx-viewer/pptx-viewer.class.js';
import { registerDocumentRenderer } from './viewers/document-viewer/registry.js';
import { matchesPptxFile, PPTX_MIME_TYPE, pptxRendererCapabilities, renderPptxFile } from './viewers/pptx-viewer/pptx-renderer.js';

defineElement('pptx-viewer', LyraPptxViewer);
registerDocumentRenderer(PPTX_MIME_TYPE, {
  matches: matchesPptxFile,
  render: renderPptxFile,
  capabilities: pptxRendererCapabilities(),
});

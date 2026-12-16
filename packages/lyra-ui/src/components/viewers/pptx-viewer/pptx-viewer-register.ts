import { tag } from '../../../internal/prefix.js';
import { registerDocumentRenderer } from '../document-viewer/registry.js';
import { matchesPptxFile, PPTX_MIME_TYPE, pptxRendererCapabilities, renderPptxFile } from './pptx-renderer.js';

/** The stable tag `<lr-document-viewer>` upgrades a matched file to once `load` below settles --
 *  importing this register-only entry alone never registers the element itself. */
export const PPTX_VIEWER_TAG = tag('pptx-viewer');

registerDocumentRenderer(PPTX_MIME_TYPE, {
  matches: matchesPptxFile,
  capabilities: pptxRendererCapabilities(),
  load: () => import('../../lr-pptx-viewer.js').then(() => ({ render: renderPptxFile })),
});

import { tag } from '../../../internal/prefix.js';
import { registerDocumentRenderer } from '../../../internal/document-renderer-registry.js';
import { PPT_MIME_TYPE } from './ppt-format.js';
import {
  matchesPptFile,
  matchesPptxFile,
  PPTX_MIME_TYPE,
  pptxRendererCapabilities,
  renderPptxFile,
} from './pptx-renderer.js';

/** The stable tag `<lr-document-viewer>` upgrades a matched file to once `load` below settles --
 *  importing this register-only entry alone never registers the element itself. */
export const PPTX_VIEWER_TAG = tag('pptx-viewer');

for (const [mimeType, matches] of [[PPTX_MIME_TYPE, matchesPptxFile], [PPT_MIME_TYPE, matchesPptFile]] as const) {
  registerDocumentRenderer(mimeType, {
    matches,
    capabilities: pptxRendererCapabilities(),
    load: () => import('../../lr-pptx-viewer.js').then(() => ({ render: renderPptxFile })),
  });
}

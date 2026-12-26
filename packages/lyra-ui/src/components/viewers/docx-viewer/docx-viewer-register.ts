import { tag } from '../../../internal/prefix.js';
import { registerDocumentRenderer } from '../../../internal/document-renderer-registry.js';
import {
  DOC_MIME_TYPE,
  DOCX_MIME_TYPE,
  docxRendererCapabilities,
  matchesDocFile,
  matchesDocxFile,
  renderDocxFile,
} from './docx-renderer.js';

/** The stable tag `<lr-document-viewer>` upgrades a matched file to once `load` below settles --
 *  importing this register-only entry alone never registers the element itself. */
export const DOCX_VIEWER_TAG = tag('docx-viewer');

for (const [mimeType, matches] of [[DOCX_MIME_TYPE, matchesDocxFile], [DOC_MIME_TYPE, matchesDocFile]] as const) {
  registerDocumentRenderer(mimeType, {
    matches,
    capabilities: docxRendererCapabilities(),
    load: () => import('../../lr-docx-viewer.js').then(() => ({ render: renderDocxFile })),
  });
}

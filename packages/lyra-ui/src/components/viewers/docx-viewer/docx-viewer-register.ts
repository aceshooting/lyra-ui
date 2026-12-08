import { tag } from '../../../internal/prefix.js';
import { registerDocumentRenderer } from '../document-viewer/registry.js';
import { DOCX_MIME_TYPE, docxRendererCapabilities, matchesDocxFile, renderDocxFile } from './docx-renderer.js';

/** The stable tag `<lr-document-viewer>` upgrades a matched file to once `load` below settles --
 *  importing this register-only entry alone never registers the element itself. */
export const DOCX_VIEWER_TAG = tag('docx-viewer');

registerDocumentRenderer(DOCX_MIME_TYPE, {
  matches: matchesDocxFile,
  capabilities: docxRendererCapabilities(),
  load: () => import('../../lr-docx-viewer.js').then(() => ({ render: renderDocxFile })),
});

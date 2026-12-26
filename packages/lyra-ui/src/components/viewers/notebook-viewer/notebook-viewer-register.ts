import { tag } from '../../../internal/prefix.js';
import { registerDocumentRenderer } from '../../../internal/document-renderer-registry.js';
import { matchesNotebookFile, NOTEBOOK_MIME_TYPE, notebookRendererCapabilities, renderNotebookFile } from './notebook-renderer.js';

/** The stable tag `<lr-document-viewer>` upgrades a matched file to once `load` below settles --
 *  importing this register-only entry alone never registers the element itself. */
export const NOTEBOOK_VIEWER_TAG = tag('notebook-viewer');

registerDocumentRenderer(NOTEBOOK_MIME_TYPE, {
  matches: matchesNotebookFile,
  capabilities: notebookRendererCapabilities(),
  load: () => import('../../lr-notebook-viewer.js').then(() => ({ render: renderNotebookFile })),
});

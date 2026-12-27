import { tag } from '../../../internal/prefix.js';
import {
  registerDocumentRenderer,
  type LazyDocumentRendererDefinition,
} from '../../../internal/document-renderer-registry.js';
import {
  matchesSpreadsheetFile,
  renderSpreadsheetFile,
  SPREADSHEET_MIME_TYPES,
  spreadsheetRendererCapabilities,
} from './spreadsheet-renderer.js';

/** The stable tag `<lr-document-viewer>` upgrades a matched file to once `load` below settles --
 *  importing this register-only entry alone never registers the element itself. */
export const SPREADSHEET_VIEWER_TAG = tag('spreadsheet-viewer');

const renderer: LazyDocumentRendererDefinition = {
  matches: matchesSpreadsheetFile,
  capabilities: spreadsheetRendererCapabilities(),
  load: () => import('../../lr-spreadsheet-viewer.js').then(() => ({ render: renderSpreadsheetFile })),
};
for (const mimeType of SPREADSHEET_MIME_TYPES) registerDocumentRenderer(mimeType, renderer);

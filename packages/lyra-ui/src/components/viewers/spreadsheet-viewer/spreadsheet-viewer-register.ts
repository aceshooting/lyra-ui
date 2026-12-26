import { html } from 'lit';
import { tag } from '../../../internal/prefix.js';
import {
  registerDocumentRenderer,
  type LyraDocumentFile,
  type LazyDocumentRendererDefinition,
} from '../../../internal/document-renderer-registry.js';

/** The stable tag `<lr-document-viewer>` upgrades a matched file to once `load` below settles --
 *  importing this register-only entry alone never registers the element itself. */
export const SPREADSHEET_VIEWER_TAG = tag('spreadsheet-viewer');

const matches = (file: LyraDocumentFile): boolean => /\.(?:xlsx?|xlsm|xlsb|ods)$/i.test(file.name);
const renderer: LazyDocumentRendererDefinition = {
  matches,
  capabilities: { anchors: ['cell-range'], search: true, textSelect: false },
  load: () => import('../../lr-spreadsheet-viewer.js').then(() => ({
    // strings-forwarding-exempt: lr-document-viewer synchronizes .strings onto the rendered viewer element.
    render: (file: LyraDocumentFile) => html`<lr-spreadsheet-viewer
      src=${file.src}
      name=${file.name}
      .anchor=${file.anchor ?? null}
      .highlights=${file.highlights ?? []}
    ></lr-spreadsheet-viewer>`,
  })),
};
registerDocumentRenderer('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', renderer);
registerDocumentRenderer('application/vnd.ms-excel', renderer);
registerDocumentRenderer('application/vnd.ms-excel.sheet.macroEnabled.12', renderer);
registerDocumentRenderer('application/vnd.ms-excel.sheet.binary.macroEnabled.12', renderer);
registerDocumentRenderer('application/vnd.oasis.opendocument.spreadsheet', renderer);

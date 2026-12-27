import { html, type TemplateResult } from 'lit';
import type { AnchorTargetCapabilities } from '../../../internal/document-anchors.js';
import type { LyraDocumentFile } from '../../../internal/document-renderer-registry.js';

/** The registration of both entries, eager and lazy, so that they accept the same files. */
export const SPREADSHEET_MIME_TYPES = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/vnd.ms-excel.sheet.macroEnabled.12',
  'application/vnd.ms-excel.sheet.binary.macroEnabled.12',
  'application/vnd.oasis.opendocument.spreadsheet',
] as const;

export function matchesSpreadsheetFile(file: LyraDocumentFile): boolean {
  return /\.(?:xlsx?|xlsm|xlsb|ods)$/i.test(file.name);
}

export function spreadsheetRendererCapabilities(): AnchorTargetCapabilities {
  return { anchors: ['cell-range'], search: true, textSelect: false };
}

export function renderSpreadsheetFile(file: LyraDocumentFile): TemplateResult {
  // strings-forwarding-exempt: lr-document-viewer synchronizes .strings onto the rendered viewer element.
  return html`<lr-spreadsheet-viewer
    src=${file.src}
    name=${file.name}
    .anchor=${file.anchor ?? null}
    .highlights=${file.highlights ?? []}
  ></lr-spreadsheet-viewer>`;
}

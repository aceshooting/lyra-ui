import { html, type TemplateResult } from 'lit';
import type { AnchorTargetCapabilities } from '../../../internal/document-anchors.js';
import type { LyraDocumentFile } from '../../../internal/document-renderer-registry.js';

/** The renderer descriptor shared by the eager `lr-docx-viewer` entry and its lazy register-only entry. */
export const DOCX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export function matchesDocxFile(file: LyraDocumentFile): boolean {
  return file.name.toLowerCase().endsWith('.docx');
}

export function docxRendererCapabilities(): AnchorTargetCapabilities {
  return { anchors: ['fragment', 'text-quote'], search: true, textSelect: true };
}

export function renderDocxFile(file: LyraDocumentFile): TemplateResult {
  // strings-forwarding-exempt: lr-document-viewer synchronizes .strings onto the rendered viewer element.
  return html`<lr-docx-viewer
    src=${file.src}
    .data=${file.data ?? null}
    name=${file.name}
    .anchor=${file.anchor ?? null}
    .highlights=${file.highlights ?? []}
  ></lr-docx-viewer>`;
}

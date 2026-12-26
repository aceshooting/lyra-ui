import { html, type TemplateResult } from 'lit';
import type { AnchorTargetCapabilities } from '../../../internal/document-anchors.js';
import type { LyraDocumentFile } from '../../../internal/document-renderer-registry.js';
import { PPT_EXTENSIONS } from './ppt-format.js';

/** The renderer descriptor shared by the eager `lr-pptx-viewer` entry and its lazy register-only
 *  entry, so whichever registers last forwards the same file fields. */
export const PPTX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';


export function matchesPptxFile(file: LyraDocumentFile): boolean {
  return file.name.toLowerCase().endsWith('.pptx');
}

export function matchesPptFile(file: LyraDocumentFile): boolean {
  const name = file.name.toLowerCase();
  return PPT_EXTENSIONS.some((extension) => name.endsWith(extension));
}

export function pptxRendererCapabilities(): AnchorTargetCapabilities {
  return { anchors: ['text-quote', 'fragment', 'page'], search: true, textSelect: true };
}

export function renderPptxFile(file: LyraDocumentFile): TemplateResult {
  // strings-forwarding-exempt: lr-document-viewer synchronizes .strings onto the rendered viewer element.
  return html`<lr-pptx-viewer
    src=${file.src}
    .data=${file.data ?? null}
    name=${file.name}
    .anchor=${file.anchor ?? null}
    .highlights=${file.highlights ?? []}
  ></lr-pptx-viewer>`;
}

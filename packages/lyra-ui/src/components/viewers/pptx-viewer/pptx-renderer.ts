import { html, type TemplateResult } from 'lit';
import type { AnchorTargetCapabilities } from '../../../internal/document-anchors.js';
import type { LyraDocumentFile } from '../../../internal/document-renderer-registry.js';
import { PPT_EXTENSIONS, PPTX_EXTENSIONS } from './ppt-format.js';

export function matchesPptxFile(file: LyraDocumentFile): boolean {
  const name = file.name.toLowerCase();
  return PPTX_EXTENSIONS.some((extension) => name.endsWith(extension));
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

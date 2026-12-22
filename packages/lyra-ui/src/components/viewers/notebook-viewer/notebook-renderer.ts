import { html, type TemplateResult } from 'lit';
import type { AnchorTargetCapabilities } from '../../../internal/document-anchors.js';
import type { LyraDocumentFile } from '../../../internal/document-renderer-registry.js';

/** The renderer descriptor shared by the eager `lr-notebook-viewer` entry and its lazy register-only entry. */
export const NOTEBOOK_MIME_TYPE = 'application/x-ipynb+json';

export function matchesNotebookFile(file: LyraDocumentFile): boolean {
  return file.name.toLowerCase().endsWith('.ipynb');
}

export function notebookRendererCapabilities(): AnchorTargetCapabilities {
  return { anchors: ['node-path', 'fragment'], search: true };
}

export function renderNotebookFile(file: LyraDocumentFile): TemplateResult {
  // strings-forwarding-exempt: lr-document-viewer synchronizes .strings onto the rendered viewer element.
  return html`<lr-notebook-viewer
    src=${file.src}
    name=${file.name}
    .anchor=${file.anchor ?? null}
    .highlights=${file.highlights ?? []}
  ></lr-notebook-viewer>`;
}

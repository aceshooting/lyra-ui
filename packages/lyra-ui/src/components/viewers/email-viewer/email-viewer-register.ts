import { html } from 'lit';
import { tag } from '../../../internal/prefix.js';
import {
  registerDocumentRenderer,
  type LazyDocumentRendererDefinition,
  type LyraDocumentFile,
} from '../../../internal/document-renderer-registry.js';

export const EMAIL_VIEWER_TAG = tag('email-viewer');

const renderer: LazyDocumentRendererDefinition = {
  matches: (file: LyraDocumentFile) => /\.(?:eml|msg)$/i.test(file.name),
  capabilities: { anchors: ['text-quote', 'fragment'], search: true, textSelect: true },
  load: () => import('../../lr-email-viewer.js').then(() => ({
    // strings-forwarding-exempt: lr-document-viewer synchronizes .strings onto the rendered viewer element.
    render: (file: LyraDocumentFile) => html`<lr-email-viewer
      src=${file.src}
      name=${file.name}
      .anchor=${file.anchor ?? null}
      .highlights=${file.highlights ?? []}
    ></lr-email-viewer>`,
  })),
};

registerDocumentRenderer('message/rfc822', renderer);
registerDocumentRenderer('application/vnd.ms-outlook', renderer);

import { html } from 'lit';
import { tag } from '../../../internal/prefix.js';
import { registerDocumentRenderer, type LyraDocumentFile } from '../../../internal/document-renderer-registry.js';

export const CONTACT_VIEWER_TAG = tag('contact-viewer');

registerDocumentRenderer('text/vcard', {
  // `text/x-vcard` is the legacy media type many servers still send for extensionless cards.
  matches: (file: LyraDocumentFile) => /\.vcf$/i.test(file.name)
    || file.mimeType.split(';', 1)[0]!.trim().toLowerCase() === 'text/x-vcard',
  capabilities: { anchors: ['text-quote', 'fragment'], search: true, textSelect: true },
  load: () => import('../../lr-contact-viewer.js').then(() => ({
    // strings-forwarding-exempt: lr-document-viewer synchronizes .strings onto the rendered viewer element.
    render: (file: LyraDocumentFile) => html`<lr-contact-viewer
      src=${file.src}
      name=${file.name}
      .anchor=${file.anchor ?? null}
      .highlights=${file.highlights ?? []}
    ></lr-contact-viewer>`,
  })),
});

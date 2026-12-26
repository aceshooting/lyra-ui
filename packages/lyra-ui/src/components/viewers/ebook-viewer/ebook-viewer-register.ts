import { html } from 'lit';
import { tag } from '../../../internal/prefix.js';
import { registerDocumentRenderer, type LyraDocumentFile } from '../../../internal/document-renderer-registry.js';

/** The stable tag `<lr-document-viewer>` upgrades a matched file to once `load` below settles --
 *  importing this register-only entry alone never registers the element itself. */
export const EBOOK_VIEWER_TAG = tag('ebook-viewer');

registerDocumentRenderer('application/epub+zip', {
  matches: (file: LyraDocumentFile) => file.name.toLowerCase().endsWith('.epub'),
  capabilities: { anchors: ['cfi', 'text-quote'], search: true, textSelect: true },
  load: () => import('../../lr-ebook-viewer.js').then(() => ({
    // strings-forwarding-exempt: lr-document-viewer synchronizes .strings onto the rendered viewer element.
    render: (file: LyraDocumentFile) => html`
      <lr-ebook-viewer
        src=${file.src}
        name=${file.name}
        .anchor=${file.anchor ?? null}
        .highlights=${file.highlights ?? []}
      ></lr-ebook-viewer>
    `,
  })),
});

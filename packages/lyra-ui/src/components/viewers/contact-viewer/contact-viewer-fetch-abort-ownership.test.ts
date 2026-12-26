import { html } from '@open-wc/testing';
import { describeViewerFetchAbortOwnership } from '../../../../test/contracts/viewer-transport-ownership.js';
import type { LyraContactViewer } from '../../lr-contact-viewer.js';
import '../../lr-contact-viewer.js';

describeViewerFetchAbortOwnership<LyraContactViewer>({
  tag: 'lr-contact-viewer',
  extension: 'vcf',
  readySelector: '[part~="contact"]',
  documentText: ['BEGIN:VCARD', 'VERSION:4.0', 'FN:Resumed document', 'END:VCARD'].join('\r\n'),
  render: strings => strings
    ? html`<lr-contact-viewer .strings=${strings}></lr-contact-viewer>`
    : html`<lr-contact-viewer></lr-contact-viewer>`,
});

import { html } from '@open-wc/testing';
import { describeViewerFetchAbortOwnership } from '../../../../test/contracts/viewer-transport-ownership.js';
import type { LyraHtmlViewer } from '../../lr-html-viewer.js';
import '../../lr-html-viewer.js';

describeViewerFetchAbortOwnership<LyraHtmlViewer>({
  tag: 'lr-html-viewer',
  extension: 'html',
  readySelector: '[part~="html"]',
  documentText: '<p>Resumed document</p>',
  render: strings => strings
    ? html`<lr-html-viewer .strings=${strings}></lr-html-viewer>`
    : html`<lr-html-viewer></lr-html-viewer>`,
});

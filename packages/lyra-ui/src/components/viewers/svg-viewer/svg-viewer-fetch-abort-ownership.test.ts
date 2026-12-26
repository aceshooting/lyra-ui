import { html } from '@open-wc/testing';
import { describeViewerFetchAbortOwnership } from '../../../../test/contracts/viewer-transport-ownership.js';
import type { LyraSvgViewer } from '../../lr-svg-viewer.js';
import '../../lr-svg-viewer.js';

describeViewerFetchAbortOwnership<LyraSvgViewer>({
  tag: 'lr-svg-viewer',
  extension: 'svg',
  readySelector: '[part~="svg"]',
  documentText: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 20"><text x="0" y="15">Resumed document</text></svg>',
  render: strings => strings
    ? html`<lr-svg-viewer .strings=${strings}></lr-svg-viewer>`
    : html`<lr-svg-viewer></lr-svg-viewer>`,
});

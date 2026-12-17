import { html } from '@open-wc/testing';
import { describeViewerResponseLifecycle } from '../../../../test/contracts/viewer-response-lifecycle.js';
import { loadDompurify } from '../../../internal/dompurify-loader.js';
import '../../lr-html-viewer.js';

describeViewerResponseLifecycle('lr-html-viewer', html`<lr-html-viewer></lr-html-viewer>`, {
  extension: 'html', contentSelector: '[part="html"]',
  source: label => `<p>${label}</p>`, preload: loadDompurify,
});

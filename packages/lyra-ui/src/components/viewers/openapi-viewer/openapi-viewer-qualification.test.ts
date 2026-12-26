import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';
import { __setDompurifyImporterForTesting, clearDompurifyCache } from '../../../internal/dompurify-loader.js';
import { __setShikiHighlighterCoreLoaderForTesting } from '../../../internal/shiki/core.js';
import type { LyraOpenapiViewer } from './openapi-viewer.class.js';
import '../../lr-openapi-viewer.js';

const SPEC = {
  openapi: '3.0.3',
  info: {
    title: 'Library API',
    version: '1.0.0',
    description: '**Welcome** to Library API <img src="x" onerror="window.__xss=1">',
  },
  paths: {
    '/books': {
      get: {
        operationId: 'listBooks',
        summary: 'List books',
        responses: {
          '200': {
            description: 'Book list',
          },
        },
      },
    },
  },
};

describe('<lr-openapi-viewer> optional peer failure qualification', () => {
  afterEach(() => {
    __setDompurifyImporterForTesting(undefined);
    clearDompurifyCache();
    __setShikiHighlighterCoreLoaderForTesting(undefined);
  });

  it('fails closed to safe plain text when optional dompurify and shiki peer loaders reject', async () => {
    clearDompurifyCache();
    __setDompurifyImporterForTesting(() => Promise.reject(new Error('dompurify peer unavailable')));
    __setShikiHighlighterCoreLoaderForTesting(() => Promise.reject(new Error('shiki peer unavailable')));

    await captureConsoleWarnings(async () => {
      const el = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${SPEC}></lr-openapi-viewer>`);
      await waitUntil(
        () => el.shadowRoot!.querySelector('[part="description"]') !== null,
        'overview description mounted',
      );
      const description = el.shadowRoot!.querySelector<HTMLElement>('[part="description"]')!;
      await waitUntil(
        () => (description.shadowRoot?.textContent ?? '').includes('Welcome'),
        'plain text fallback rendered',
      );

      expect(description.shadowRoot!.querySelector('img') === null).to.equal(true);
      expect(description.shadowRoot!.querySelector('script') === null).to.equal(true);
      expect(el.shadowRoot!.querySelector('[part="search-input"]') !== null).to.equal(true);
    });
  });
});

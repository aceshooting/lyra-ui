import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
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
    let failSanitizer!: (reason: Error) => void;
    __setDompurifyImporterForTesting(() => new Promise((_, reject) => { failSanitizer = reject; }));
    __setShikiHighlighterCoreLoaderForTesting(() => Promise.reject(new Error('shiki peer unavailable')));

    const warnings = await captureConsoleWarnings(async () => {
      const el = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${SPEC}></lr-openapi-viewer>`);
      await waitUntil(
        () => el.shadowRoot!.querySelector('[part="description"]') !== null,
        'overview description mounted',
      );
      const description = el.shadowRoot!.querySelector<HTMLElement>('[part="description"]')!;
      await waitUntil(
        () => (description.shadowRoot?.textContent ?? '').includes('Welcome'),
        'plain text while the sanitizer loads',
      );
      // The same text stays after the failure, so only the event tells that it was handled.
      const failed = oneEvent(description, 'lr-render-error');
      failSanitizer(new Error('dompurify peer unavailable'));
      await failed;
      await (description as unknown as { updateComplete: Promise<unknown> }).updateComplete;
      expect(description.shadowRoot!.textContent).to.include('Welcome');

      expect(description.shadowRoot!.querySelector('img') === null).to.equal(true);
      expect(description.shadowRoot!.querySelector('script') === null).to.equal(true);
      expect(el.shadowRoot!.querySelector('[part="search-input"]') !== null).to.equal(true);
    });
    expect(warnings.filter(([text]) => String(text).includes('HTML sanitization is unavailable')).length).to.equal(1);
  });
});

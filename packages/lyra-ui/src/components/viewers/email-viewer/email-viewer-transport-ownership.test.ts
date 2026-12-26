import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import {
  deferred,
  describeViewerStreamTransportOwnership,
} from '../../../../test/contracts/viewer-transport-ownership.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { twoFrames } from '../../../../test/frames.js';
import type { LyraEmailViewer } from '../../lr-email-viewer.js';
import '../../lr-email-viewer.js';
import { type PostalMessageApi } from './email-loader.js';
import { setEmailDeps } from './fixtures/email-deps.js';

expectDevWarning('lyra-dompurify-unavailable');
expectDevWarning('lyra-email-viewer-postal-mime-unavailable');

function documentText(fresh: boolean): string {
  return fresh ? 'Current document' : 'Retired document';
}

function renderedText(element: LyraEmailViewer): string {
  return element.shadowRoot?.querySelector('[part="body-text"]')?.textContent ?? '';
}

async function loaded(element: LyraEmailViewer): Promise<void> {
  await waitUntil(() => renderedText(element).includes('Current document'),
    'the current document is rendered', { timeout: 5_000 });
  await element.updateComplete;
}

function assertCurrent(element: LyraEmailViewer): void {
  expect(renderedText(element)).to.include('Current document');
  expect(renderedText(element)).not.to.include('Retired document');
  expect(element.shadowRoot!.querySelector('[part~="error"]') === null).to.equal(true);
  expect(element.shadowRoot!.querySelector('[part~="spinner"]') === null).to.equal(true);
  expect(element.shadowRoot!.querySelector('[part~="base"]')?.getAttribute('aria-busy')).to.equal('false');
}

describeViewerStreamTransportOwnership<LyraEmailViewer>({
  tag: 'lr-email-viewer',
  beforeEach() {
    setEmailDeps({
      PostalMime: { parse: async buffer => ({ text: new TextDecoder().decode(buffer) }) },
      DOMPurify: undefined,
    });
  },
  afterEach() {
    setEmailDeps(undefined);
  },
  async mount() {
    const element = await fixture<LyraEmailViewer>(html`<lr-email-viewer
      .strings=${{ documentPreviewFailedToLoad: 'Document transport unavailable' }}></lr-email-viewer>`);
    const errors: unknown[] = [];
    element.addEventListener('lr-render-error', event => { errors.push(event.detail.error); });
    return { element, errors };
  },
  documentText,
  loaded,
  assertCurrent,
  extraTests(mount) {
    it('preserves a pending parser across a same-task move without repeating transport or parsing', async () => {
      const pending = deferred<PostalMessageApi>();
      let fetches = 0;
      let parses = 0;
      window.fetch = async () => { fetches++; return new Response(documentText(true)); };
      setEmailDeps({
        PostalMime: { parse: () => { parses++; return pending.promise; } },
        DOMPurify: undefined,
      });
      const { element, errors } = await mount();
      try {
        element.src = 'https://example.test/parsing';
        await waitUntil(() => parses === 1, 'transport has completed and the parser owns the pending message');
        const parent = element.parentNode!;
        element.remove();
        parent.appendChild(element);
        await twoFrames();
        expect(fetches).to.equal(1);
        expect(parses).to.equal(1);
        pending.resolve({ text: documentText(true) });
        await loaded(element);
        assertCurrent(element);
        expect(fetches).to.equal(1);
        expect(parses).to.equal(1);
        expect(errors).to.deep.equal([]);
      } finally {
        element.remove();
        pending.resolve({ text: documentText(false) });
        await twoFrames();
      }
    });
  },
});

import { setEmailDeps } from './fixtures/email-deps.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-email-viewer.js';
import type { LyraEmailViewer } from '../../lr-email-viewer.js';
import { type EmailDeps } from './email-loader.js';

expectDevWarning('lyra-dompurify-unavailable');

const EML = ['Subject: Stub', 'Content-Type: text/plain; charset=utf-8', '', 'ignored', ''].join('\r\n');

function stubFetch(): () => void {
  const original = window.fetch;
  const bytes = new TextEncoder().encode(EML);
  window.fetch = (() => Promise.resolve({
    ok: true,
    status: 200,
    statusText: 'OK',
    arrayBuffer: () => Promise.resolve(bytes.buffer),
  } as Response)) as typeof window.fetch;
  return () => { window.fetch = original; };
}

function parserReturning(value: unknown): EmailDeps {
  return { PostalMime: { parse: () => Promise.resolve(value as never) }, DOMPurify: undefined };
}

async function mount(value: unknown, selector: string): Promise<{ el: LyraEmailViewer; restore: () => void }> {
  setEmailDeps(parserReturning(value));
  const restore = stubFetch();
  const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer
    src="https://example.test/message.eml"></lr-email-viewer>`);
  await waitUntil(() => el.shadowRoot!.querySelector(selector) !== null, `${selector} never rendered`, { timeout: 5000 });
  return { el, restore };
}

describe('lr-email-viewer attachment content', () => {
  afterEach(() => setEmailDeps(undefined));

  it('keeps byte and text attachments but drops typed arrays that are not bytes', async () => {
    const { el, restore } = await mount({
      text: 'See attached.',
      attachments: [
        { filename: 'samples.raw', mimeType: 'application/octet-stream', content: new Int16Array([1, 2, 3]) },
        { filename: 'floats.raw', mimeType: 'application/octet-stream', content: new Float32Array([1.5]) },
        { filename: 'bytes.bin', mimeType: 'application/octet-stream', content: new Uint8Array([1, 2, 3, 4]) },
        { filename: 'note.txt', mimeType: 'text/plain', content: 'hello' },
      ],
    }, '[part="attachment-button"]');
    try {
      const names = [...el.shadowRoot!.querySelectorAll('[part="attachment-name"]')].map((node) => node.textContent);
      expect(names).to.deep.equal(['bytes.bin', 'note.txt']);
    } finally {
      restore();
    }
  });
});

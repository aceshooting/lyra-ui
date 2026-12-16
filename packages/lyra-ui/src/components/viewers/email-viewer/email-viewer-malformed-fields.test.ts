import { setEmailDeps } from './fixtures/email-deps.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-email-viewer.js';
import type { LyraEmailViewer } from '../../lr-email-viewer.js';

expectDevWarning('lyra-dompurify-unavailable');

const hostileArray = (): unknown => new Proxy([] as unknown[], {
  getOwnPropertyDescriptor: (target, key) =>
    key === 'length' ? { value: -1, writable: true, enumerable: false, configurable: false } : Reflect.getOwnPropertyDescriptor(target, key),
});

describe('lr-email-viewer with malformed parser output', () => {
  const nativeFetch = window.fetch;
  beforeEach(() => { window.fetch = async () => new Response('Subject: Stub\r\n\r\nbody'); });
  afterEach(() => { window.fetch = nativeFetch; setEmailDeps(undefined); });

  async function open(value: unknown): Promise<LyraEmailViewer> {
    setEmailDeps({ PostalMime: { parse: async () => value as never }, DOMPurify: undefined });
    const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer src="https://example.test/message.eml"></lr-email-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="headers"]'), 'message headers', { timeout: 5000 });
    return el;
  }
  const part = (el: LyraEmailViewer, name: string): string => el.shadowRoot!.querySelector(`[part="${name}"]`)?.textContent?.trim() ?? '';

  it('shows the message when its recipient and attachment lists report an impossible length', async () => {
    const el = await open({ subject: 'Report', text: 'Body', from: { address: 'ada@example.test' }, to: hostileArray(), attachments: hostileArray() });
    expect([part(el, 'subject'), part(el, 'from'), part(el, 'to')]).to.deep.equal(['Report', 'ada@example.test', '']);
    expect(el.shadowRoot!.querySelectorAll('[part="attachment-button"]')).to.have.length(0);
  });

  it('names a sender that only has a display name', async () => {
    expect(part(await open({ text: 'Body', from: { name: 'Ada' } }), 'from')).to.equal('Ada');
  });

  it('opens the attachment the reader picked and reports its content as a blob', async () => {
    const el = await open({ text: 'Body', attachments: [{ filename: 'note.txt', mimeType: 'text/plain', content: 'hello' }] });
    const opened = oneEvent(el, 'lr-attachment-open');
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="attachment-button"]')!.click();
    const { attachment } = (await opened).detail;
    expect([attachment.filename, await attachment.content!.text()]).to.deep.equal(['note.txt', 'hello']);
  });
});

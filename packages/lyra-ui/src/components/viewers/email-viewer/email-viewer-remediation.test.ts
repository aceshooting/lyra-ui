import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import '../../lr-email-viewer.js';
import type { LyraEmailViewer } from '../../lr-email-viewer.js';
import { TEXT_QUOTE_LIMITS } from '../../../internal/text-selection.js';
import { setEmailDeps } from './fixtures/email-deps.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';

const originalFetch = window.fetch;
afterEach(() => { window.fetch = originalFetch; });

async function message(kind: 'plain' | 'html', fold = true) {
  const body = kind === 'plain'
    ? 'New reply.\n\n> Target café word   next fi\u00adnal ος.\n> Older line two.\n> Older line three.'
    : '<p>New reply.</p><blockquote type="cite">Target café word   next fi\u00adnal ος.</blockquote>';
  const source = ['Subject: Reply', `Content-Type: text/${kind}; charset=utf-8`, 'Content-Transfer-Encoding: 8bit', '', body].join('\r\n');
  window.fetch = (() => Promise.resolve(new Response(source))) as typeof fetch;
  const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer .foldQuotes=${fold}></lr-email-viewer>`);
  const loaded = oneEvent(el, 'lr-load');
  el.src = 'https://example.test/normalized.eml';
  await loaded;
  return el;
}

for (const kind of ['plain', 'html'] as const) {
  for (const query of ['  Target  ', 'cafe\u0301', 'word \n next', 'final', 'ΟΣ']) {
    it(`reveals folded ${kind} quotes for the shared normalized query ${JSON.stringify(query)}`, async () => {
      const el = await message(kind);
      const quoted = () => el.shadowRoot!.querySelector<HTMLElement>('[part="quoted"]')!;
      expect(quoted().hidden).to.equal(true);
      expect(await el.search(query)).to.equal(1);
      expect(quoted().hidden).to.equal(false);
      expect(el.shadowRoot!.querySelector('[part="quote-toggle"]')?.getAttribute('aria-expanded')).to.equal('true');
      expect(quoted().getBoundingClientRect().height).to.be.greaterThan(0);
      expect(await el.searchNext()).to.equal(true);
      expect(await el.searchPrevious()).to.equal(true);
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="quote-toggle"]')!.click();
      await el.updateComplete;
      expect(quoted().hidden).to.equal(true);
      expect(await el.search('Target')).to.equal(1);
      expect(quoted().hidden).to.equal(false);
    });
  }

  it(`retains ${kind} fold defaults and query bounds`, async () => {
    const el = await message(kind);
    expect(await el.search(' '.repeat(TEXT_QUOTE_LIMITS.maxQueryCodeUnits) + 'Target')).to.equal(0);
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="quoted"]')!.hidden).to.equal(true);
    expect(await el.search(' \u00ad ')).to.equal(0);
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="quoted"]')!.hidden).to.equal(true);
    const unfolded = await message(kind, false);
    expect(unfolded.shadowRoot!.querySelectorAll('[part="quote-toggle"]').length).to.equal(0);
    expect(await unfolded.search('Target')).to.equal(1);
  });
}

it('wraps the expanded plain-text quote like the visible body, without the pre UA margin', async () => {
  const el = await message('plain');
  el.style.inlineSize = '12rem';
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="quote-toggle"]')!.click();
  await el.updateComplete;
  const quoted = el.shadowRoot!.querySelector<HTMLElement>('[part="quoted"]')!;
  const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body-text"]')!;
  const style = getComputedStyle(quoted);
  expect(style.whiteSpace).to.equal(getComputedStyle(body).whiteSpace);
  expect(style.fontFamily).to.equal(getComputedStyle(body).fontFamily);
  expect(style.marginBlockEnd).to.equal('0px');
  expect(quoted.scrollWidth).to.be.at.most(quoted.clientWidth);
});

describe('lr-email-viewer search, quote and parser edges', () => {
  afterEach(() => setEmailDeps(undefined));

  it('drops a quote-revealing search that clearSearch() superseded', async () => {
    const el = await message('html');
    const queries: string[] = [];
    el.addEventListener('lr-search-change', (event) => queries.push(event.detail.query));
    const pending = el.search('Target');
    el.clearSearch();
    expect(await pending).to.equal(0);
    expect(queries.at(-1)).to.equal('');
  });

  it('keeps normal whitespace collapsing in expanded HTML quotes', async () => {
    const htmlMessage = await message('html');
    await htmlMessage.search('Target');
    const plainMessage = await message('plain');
    await plainMessage.search('Target');
    const whiteSpace = (el: LyraEmailViewer) =>
      getComputedStyle(el.shadowRoot!.querySelector('[part="quoted"]')!).whiteSpace;
    expect([whiteSpace(htmlMessage), whiteSpace(plainMessage)]).to.deep.equal(['normal', 'pre-wrap']);
  });

  async function parsedWith(parsed: Record<string, unknown>, sanitize = false): Promise<LyraEmailViewer> {
    if (!sanitize) expectDevWarning('lyra-dompurify-unavailable');
    setEmailDeps({
      PostalMime: { parse: () => Promise.resolve(parsed) },
      DOMPurify: sanitize ? { sanitize: (value: string) => value } : undefined,
    });
    window.fetch = (() => Promise.resolve(new Response('Subject: x\r\n\r\nx'))) as typeof fetch;
    const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer></lr-email-viewer>`);
    const settled = Promise.race([oneEvent(el, 'lr-load'), oneEvent(el, 'lr-render-error')]);
    el.src = 'https://example.test/message.eml';
    await settled;
    await el.updateComplete;
    return el;
  }

  it('fails closed for HTML without a sanitizer when the text alternative is blank', async () => {
    const el = await parsedWith({ html: '<p>Rich</p>', text: '  \n ', attachments: [] });
    expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.include('dompurify');
  });

  it('names blank attachment filenames and keeps attachments created in another realm', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const Foreign = (frame.contentWindow as unknown as typeof globalThis);
    const el = await parsedWith({
      text: 'See attachments.',
      attachments: [
        { filename: '   ', mimeType: 'text/plain', content: new Foreign.Uint8Array([1, 2]) },
        { filename: 'buffer.bin', mimeType: 'application/octet-stream', content: new Foreign.ArrayBuffer(3) },
      ],
    }, true);
    const names = [...el.shadowRoot!.querySelectorAll('[part="attachment-name"]')].map((node) => node.textContent);
    expect(names).to.deep.equal(['Unnamed attachment', 'buffer.bin']);
  });

  it('releases decoded fetchState on a genuine detach while keeping it across a same-task move', async () => {
    const el = await message('plain');
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect((el as unknown as { fetchState: { kind: string } }).fetchState.kind).to.equal('loaded');

    el.remove();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect((el as unknown as { fetchState: { kind: string } }).fetchState.kind).to.equal('idle');
  });
});

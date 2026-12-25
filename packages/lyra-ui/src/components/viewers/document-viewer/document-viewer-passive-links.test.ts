import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-document-viewer.js';
import type { LyraDocumentViewer } from '../../lr-document-viewer.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import { createDocumentRendererRegistry } from './registry.js';

const registry = createDocumentRendererRegistry([['text/x-links', { render: () => html`<div class="links">
  <a class="empty" href="  ">Empty</a><a class="hash" href="#part">Section</a><a class="script" href="javascript:void 0">Script</a>
  <a class="mail" href="mailto:reader@example.test">Mail</a><a class="login" href="https://user:password@example.com/">Login</a>
  <a class="broken" href="https://[broken/">Broken</a><a class="web" href="https://example.test/guide">Guide</a>
  <svg width="10" height="10"><a class="svg" xlink:href="https://example.test/drawing"><rect width="10" height="10"></rect></a></svg>
</div>` }]]);

async function mount(): Promise<{ el: LyraDocumentViewer; link: (name: string) => Element; hrefs: string[] }> {
  const el = await fixture<LyraDocumentViewer>(html`<lr-document-viewer inline name="a.txt" mime-type="text/x-links"
    src="https://example.test/a.txt" .registry=${registry}></lr-document-viewer>`);
  await waitUntil(() => el.shadowRoot!.querySelector('.links'), 'document shown');
  const hrefs: string[] = [];
  el.addEventListener('lr-link-activate', event => { hrefs.push((event as CustomEvent<{ href: string }>).detail.href); });
  // The page under test must never navigate, whichever links the viewer leaves alone.
  el.addEventListener('click', event => { event.preventDefault(); });
  return { el, link: name => el.shadowRoot!.querySelector(`.${name}`)!, hrefs };
}
const click = (target: Element, type = 'click', init: MouseEventInit = {}): MouseEvent => {
  const event = new MouseEvent(type, { bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};

describe('lr-document-viewer links in rendered documents', () => {
  it('reports web links and leaves empty, in-page, unsafe, credentialed and malformed ones alone', async () => {
    const { link, hrefs } = await mount();
    for (const name of ['empty', 'hash', 'script', 'mail', 'login', 'broken']) {
      click(link(name));
      expect(hrefs, name).to.deep.equal([]);
    }
    click(link('web'));
    expect(hrefs).to.deep.equal(['https://example.test/guide']);
  });

  it('follows the middle button and Enter, and ignores other buttons and keys', async () => {
    const { link, hrefs } = await mount();
    click(link('web'), 'auxclick', { button: 2 });
    link('web').dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true, composed: true, cancelable: true }));
    expect(hrefs).to.deep.equal([]);
    click(link('web'), 'auxclick', { button: 1 });
    link('web').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    expect(hrefs).to.deep.equal(['https://example.test/guide', 'https://example.test/guide']);
  });

  it('keeps its owned highlights when the same list or its own snapshot is assigned again', async () => {
    const { el } = await mount();
    const highlights: LyraHighlight[] = [{ id: 'h', anchor: { kind: 'page', page: 1 } }];
    el.highlights = highlights;
    const owned = el.highlights;
    await el.updateComplete;
    el.highlights = highlights;
    el.highlights = owned;
    expect(el.highlights === owned).to.equal(true);
    expect(el.isUpdatePending).to.equal(false);
  });

  it('drops the failure of a renderer that rejects after the source changed', async () => {
    let reject!: (error: Error) => void;
    const slow = createDocumentRendererRegistry([
      ['text/x-slow', { load: () => new Promise<never>((_resolve, fail) => { reject = fail; }) }],
      ['text/x-links', { render: () => html`<p class="current">Current</p>` }],
    ] as unknown as Parameters<typeof createDocumentRendererRegistry>[0]);
    const el = await fixture<LyraDocumentViewer>(html`<lr-document-viewer inline name="a" mime-type="text/x-slow"
      src="https://example.test/a" .registry=${slow}></lr-document-viewer>`);
    await waitUntil(() => reject !== undefined, 'renderer requested');
    const errors: Event[] = [];
    el.addEventListener('lr-render-error', event => { errors.push(event); });
    el.mimeType = 'text/x-links';
    await waitUntil(() => el.shadowRoot!.querySelector('.current'), 'current document shown');
    reject(new Error('late'));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(errors.length).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  });
});

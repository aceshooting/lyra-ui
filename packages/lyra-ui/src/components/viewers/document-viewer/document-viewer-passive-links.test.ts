import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-document-viewer.js';
import type { LyraDocumentViewer } from '../../lr-document-viewer.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import { createDocumentRendererRegistry } from './registry.js';

const OWN_BLOB = `blob:${location.origin}/1`;
const registry = createDocumentRendererRegistry([['text/x-links', { render: () => html`<div class="links">
  <a class="empty" href="  ">Empty</a><a class="hash" href="#part">Section</a><a class="script" href="javascript:void 0">Script</a>
  <a class="data" href="data:text/html,hi">Data</a><a class="blob" href=${OWN_BLOB}>Blob</a>
  <a class="blob-dl" href="blob:https://example.test/1" download="a.csv">Foreign</a><a class="own-dl" href=${OWN_BLOB} download="a.csv">Own</a>
  <a class="mail" href="mailto:reader@example.test">Mail</a><a class="login" href="https://user:password@example.com/">Login</a>
  <a class="broken" href="https://[broken/">Broken</a><a class="web" href="https://example.test/guide">Guide</a>
  <a class="dl" href="https://example.test/file.bin" download="file.bin">Download</a>
  <a class="dl-hash" href="#part" download="part.html">DownloadHash</a>
  <a class="nbsp" href="&#xA0;#part">Another page</a><a class="nbsp-web" href="&#xA0;https://example.test/">Another page</a>
  <svg width="10" height="10"><a class="nbsp-svg" href="&#xA0;#part"><rect width="10" height="10"></rect></a></svg>
  <math><mtext class="nbsp-math" href="&#xA0;#part">Another page</mtext></math>
  <svg width="10" height="10"><a class="svg" xlink:href="https://example.test/drawing"><rect width="10" height="10"></rect></a></svg>
</div>` }]]);

async function mount(): Promise<{ el: LyraDocumentViewer; link: (name: string) => Element; hrefs: string[] }> {
  const el = await fixture<LyraDocumentViewer>(html`<lr-document-viewer inline name="a.txt" mime-type="text/x-links"
    src="https://example.test/a.txt" .registry=${registry}></lr-document-viewer>`);
  await waitUntil(() => el.shadowRoot!.querySelector('.links'), 'document shown');
  const hrefs: string[] = [];
  el.addEventListener('lr-link-activate', event => { hrefs.push((event as CustomEvent<{ href: string }>).detail.href); });
  return { el, link: name => el.shadowRoot!.querySelector(`.${name}`)!, hrefs };
}
const click = (target: Element, type = 'click', init: MouseEventInit = {}): MouseEvent => {
  const event = new MouseEvent(type, { bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};

describe('lr-document-viewer links in rendered documents', () => {
  it('blocks unsafe, credentialed, blank, and download anchors in capture phase before failing open, while sparing plain fragments', async () => {
    const { link, hrefs } = await mount();
    for (const name of ['empty', 'script', 'data', 'blob', 'blob-dl', 'login', 'broken', 'dl-hash']) {
      let preventedAtTarget = false;
      const target = link(name);
      target.addEventListener('click', (event) => {
        preventedAtTarget = event.defaultPrevented;
        event.preventDefault();
      }, { once: true });
      const ev = click(target);
      expect(preventedAtTarget, `${name} must be prevented in capture phase before target`).to.equal(true);
      expect(ev.defaultPrevented, name).to.equal(true);
      expect(hrefs, name).to.deep.equal([]);
    }

    // Plain #fragment link without download is left intact for in-page navigation.
    let hashPreventedAtTarget = false;
    const hashTarget = link('hash');
    hashTarget.addEventListener('click', (event) => {
      hashPreventedAtTarget = event.defaultPrevented;
      event.preventDefault();
    }, { once: true });
    click(hashTarget);
    expect(hashPreventedAtTarget).to.equal(false);
    expect(hrefs).to.deep.equal([]);

    // Valid web link and [download] web link are both intercepted in capture phase and routed via lr-link-activate.
    const webClick = click(link('web'));
    expect(webClick.defaultPrevented).to.equal(true);
    const dlClick = click(link('dl'));
    expect(dlClick.defaultPrevented).to.equal(true);
    expect(hrefs).to.deep.equal(['https://example.test/guide', 'https://example.test/file.bin']);
  });

  it('leaves mail links and downloads of its own blobs to the browser, unless links are off', async () => {
    const { el, link, hrefs } = await mount();
    const reaches = (name: string, type = 'click', init: MouseEventInit = {}): boolean => {
      let open = false;
      link(name).addEventListener(type, (event) => { open = !event.defaultPrevented; event.preventDefault(); }, { once: true });
      click(link(name), type, init);
      return open;
    };
    expect(['mail', 'own-dl', 'blob', 'blob-dl'].map(name => reaches(name))).to.deep.equal([true, true, false, false]);
    expect([reaches('own-dl', 'click', { ctrlKey: true }), reaches('own-dl', 'auxclick', { button: 1 })]).to.deep.equal([false, false]);
    el.links = 'off';
    await el.updateComplete;
    expect(['mail', 'own-dl'].map(name => reaches(name))).to.deep.equal([false, false]);
    expect(hrefs).to.deep.equal([]);
  });

  it('treats an address that only looks like a fragment as the page it opens', async () => {
    const { el, link, hrefs } = await mount();
    const names = ['nbsp', 'nbsp-svg', 'nbsp-math', 'nbsp-web'];
    const prevented = (): boolean[] => names.map((name) => {
      let held = false;
      link(name).addEventListener('click', (event) => { held = event.defaultPrevented; event.preventDefault(); }, { once: true });
      click(link(name));
      return held;
    });
    expect(prevented()).to.deep.equal([true, true, true, true]);
    expect(hrefs).to.deep.equal(names.map((name) => new URL(link(name).getAttribute('href')!, document.baseURI).href));
    el.links = 'off';
    await el.updateComplete;
    expect(prevented()).to.deep.equal([true, true, true, true]);
    expect(hrefs.length).to.equal(names.length);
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

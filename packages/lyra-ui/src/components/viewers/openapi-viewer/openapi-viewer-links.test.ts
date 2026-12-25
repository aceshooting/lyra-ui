import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-openapi-viewer.js';
import type { LyraOpenapiViewer } from '../../lr-openapi-viewer.js';
import { enterForcedColors, setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';

const names = Array.from({ length: 12 }, (_, index) => 'Tag ' + index);
const spec = {
  openapi: '3.1.0',
  paths: Object.fromEntries(names.flatMap((tag, index) => [0, 1, 2, 3].map(item =>
    [`/t${index}/${item}`, { get: { tags: [tag], summary: `Operation ${index}.${item}` } }]))),
};
const op = (path: string) => 'GET%20' + encodeURIComponent(path);

async function withHash(hash: string, run: () => Promise<void>): Promise<void> {
  const { href } = location;
  const state: unknown = history.state;
  history.replaceState(state, '', hash || location.pathname + location.search);
  try { await run(); } finally {
    history.replaceState(state, '', href);
    window.scrollTo(0, 0);
  }
}
const entry = (root: ParentNode, path: string) => root.querySelector<HTMLElement>(`[data-operation="GET ${path}"]`)!;
const button = (element: ParentNode) => element.querySelector('button')!;
const go = (hash: string): void => {
  history.replaceState(history.state, '', hash);
  window.dispatchEvent(new Event('hashchange'));
};
const top = (element: Element): number => Math.round(element.getBoundingClientRect().top);
const current = (root: ParentNode, part: string) => root.querySelector(`[part="${part}"][aria-current]`)?.textContent?.trim();

describe('OpenAPI links', () => {
  it('keeps the slashes of a router prefix and restores the route when the operation closes', () => withHash('#/reference', async () => {
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer hash-prefix="/reference" .spec=${spec}></lr-openapi-viewer>`);
    const toggle = button(entry(host.shadowRoot!, '/t0/0'));
    toggle.click();
    expect(location.hash).to.equal('#/reference/' + op('/t0/0'));
    await host.updateComplete;
    toggle.click();
    expect(location.hash).to.equal('#/reference');
  }));

  for (const [form, prefix] of [['current', '#/reference/'], ['fully encoded', '#%2Freference/']] as const) {
    it(`opens and scrolls to the operation of a ${form} link after the document loads`, () => withHash(prefix + op('/t9/1'), async () => {
      const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer hash-prefix="/reference"
        src=${'data:application/json,' + encodeURIComponent(JSON.stringify(spec))}></lr-openapi-viewer>`);
      const root = host.shadowRoot!;
      await waitUntil(() => root.querySelector('[part="operation"]') !== null);
      const target = entry(root, '/t9/1');
      expect(button(target).getAttribute('aria-expanded')).to.equal('true');
      await waitUntil(() => Math.abs(top(target)) <= 1);
    }));
  }

  for (const key of ['', 'PageDown']) {
    it(key ? 'leaves the page alone once the reader scrolls with the keyboard' : 'places a linked operation again after late content', () => withHash('#api/' + op('/t9/1'), async () => {
      const original = Element.prototype.scrollIntoView;
      let placed = 0;
      Element.prototype.scrollIntoView = function (options) {
        original.call(this, options);
        // Queued ahead of the second placement, which waits for the update to complete.
        if (++placed === 1 && key) queueMicrotask(() => window.dispatchEvent(new KeyboardEvent('keydown', { key })));
      };
      try {
        const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer hash-prefix="api" .spec=${spec}></lr-openapi-viewer>`);
        await host.updateComplete;
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(placed).to.equal(key ? 1 : 2);
      } finally { Element.prototype.scrollIntoView = original; }
    }));
  }

  it('follows a later link to an operation hidden by the search, without animation under reduced motion', () => withHash('', async () => {
    await setReducedMotion('reduce');
    const original = Element.prototype.scrollIntoView;
    const behaviors: unknown[] = [];
    Element.prototype.scrollIntoView = function (options) {
      behaviors.push((options as ScrollIntoViewOptions).behavior);
      original.call(this, options);
    };
    try {
      const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer hash-prefix="api" .spec=${spec}></lr-openapi-viewer>`);
      const root = host.shadowRoot!;
      go('#api/');
      await host.updateComplete;
      expect(behaviors, 'a link without an operation').to.deep.equal([]);
      const search = root.querySelector('input')!;
      search.value = 'Tag 1';
      search.dispatchEvent(new Event('input'));
      await host.updateComplete;
      go('#api/' + op('/t8/2'));
      await host.updateComplete;
      expect(behaviors).to.deep.equal(['instant']);
      await waitUntil(() => Math.abs(top(entry(root, '/t8/2'))) <= 1);
      await setReducedMotion('no-preference');
      go('#api/tag/' + encodeURIComponent('Tag 2'));
      await host.updateComplete;
      expect(behaviors).to.deep.equal(['instant', 'smooth']);
      expect(root.querySelector('[part="operation"]') === null).to.equal(true);
    } finally {
      Element.prototype.scrollIntoView = original;
      await setReducedMotion('no-preference');
    }
  }));

  it('links tag headings only with a prefix, and jumps on a plain click', () => withHash('', async () => {
    const plain = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${spec}></lr-openapi-viewer>`);
    expect(plain.shadowRoot!.querySelector('a') === null).to.equal(true);
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer hash-prefix="/ref" .spec=${spec}></lr-openapi-viewer>`);
    const link = host.shadowRoot!.querySelectorAll<HTMLAnchorElement>('[part="tag-link"]')[7]!;
    expect(link.getAttribute('href')).to.equal('#/ref/tag/Tag%207');
    link.click();
    expect(location.hash).to.equal('#/ref/tag/Tag%207');
    await waitUntil(() => Math.abs(top(link.parentElement!)) <= 1, undefined, { timeout: 5000 });
  }));
});

describe('OpenAPI navigation', () => {
  const navigated = (style = '') => fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer with-navigation style=${style} .spec=${spec}></lr-openapi-viewer>`);

  it('lists the operations of the active tag, opens other tags on request and jumps to an operation', async () => {
    const host = await navigated('inline-size: 900px');
    const root = host.shadowRoot!;
    const operations = () => [...root.querySelectorAll('[part="nav-operation"]')].map(item => item.textContent?.trim());
    expect(operations()).to.deep.equal([0, 1, 2, 3].map(item => 'GET Operation 0.' + item));
    const toggle = root.querySelectorAll<HTMLButtonElement>('[part="nav-toggle"]')[1]!;
    expect(toggle.getAttribute('aria-label')).to.equal('Operations in Tag 1');
    toggle.click();
    await host.updateComplete;
    expect(toggle.getAttribute('aria-expanded')).to.equal('true');
    expect(operations().length).to.equal(8);
    [...root.querySelectorAll<HTMLButtonElement>('[part="nav-operation"]')].at(-1)!.click();
    await host.updateComplete;
    expect(button(entry(root, '/t1/3')).getAttribute('aria-expanded')).to.equal('true');
    expect(current(root, 'nav-operation')).to.equal('GET Operation 1.3');
    expect(current(root, 'nav-item')).to.equal('Tag 1');
    // An unfinished smooth scroll would carry on into the next test.
    await waitUntil(() => Math.abs(top(entry(root, '/t1/3'))) <= 1, 'the jump did not land', { timeout: 5_000 });
    await expect(host).to.be.accessible();
    window.scrollTo(0, 0);
  });

  it('stays in view, bounded, and marks the entry the page is scrolled to', async () => {
    const host = await navigated('inline-size: 900px; --lr-openapi-viewer-navigation-max-block-size: 200px');
    const root = host.shadowRoot!;
    const list = root.querySelector<HTMLElement>('[part="navigation-list"]')!;
    try {
      expect(list.getBoundingClientRect().height).to.be.at.most(200);
      expect(list.scrollHeight).to.be.greaterThan(list.clientHeight);
      entry(root, '/t5/2').scrollIntoView({ block: 'start', behavior: 'instant' });
      await waitUntil(() => current(root, 'nav-operation') === 'GET Operation 5.2');
      expect(current(root, 'nav-item')).to.equal('Tag 5');
      expect(top(list)).to.equal(0);
      const item = root.querySelector('[part="nav-operation"][aria-current]')!;
      await waitUntil(() => item.getBoundingClientRect().bottom <= list.getBoundingClientRect().bottom + 1);
      expect(top(item)).to.be.at.least(top(list) - 1);
    } finally { window.scrollTo(0, 0); }
  });

  it('collapses into one disclosure in a narrow container and closes after a jump', async () => {
    const host = await navigated('inline-size: 320px');
    const root = host.shadowRoot!;
    const toggle = root.querySelector<HTMLButtonElement>('[part="navigation-toggle"]')!;
    const list = root.querySelector<HTMLElement>('[part="navigation-list"]')!;
    expect(getComputedStyle(list).display).to.equal('none');
    expect(toggle.textContent).to.equal('Navigation Tag 0');
    toggle.click();
    await host.updateComplete;
    expect(toggle.getAttribute('aria-expanded')).to.equal('true');
    expect(getComputedStyle(list).display).to.equal('flex');
    await expect(host).to.be.accessible();
    const item = root.querySelectorAll<HTMLButtonElement>('[part="nav-item"]')[6]!;
    item.focus();
    item.click();
    await host.updateComplete;
    expect(getComputedStyle(list).display).to.equal('none');
    expect(root.activeElement?.getAttribute('part')).to.equal('navigation-toggle');
    expect(toggle.textContent).to.equal('Navigation Tag 6');
    window.scrollTo(0, 0);
    const wide = await navigated('inline-size: 900px');
    expect(getComputedStyle(wide.shadowRoot!.querySelector('[part="navigation-toggle"]')!).display).to.equal('none');
  });

  it('keeps the current operation distinguishable in forced colors', async function () {
    if (!(await enterForcedColors())) this.skip();
    try {
      const host = await navigated('inline-size: 900px');
      const root = host.shadowRoot!;
      const items = root.querySelectorAll<HTMLButtonElement>('[part="nav-operation"]');
      items[1]!.click();
      await host.updateComplete;
      const paint = (element: Element) => { const { backgroundColor, borderColor, outline } = getComputedStyle(element); return backgroundColor + borderColor + outline; };
      await waitUntil(() => paint(items[1]!) !== paint(items[2]!));
    } finally {
      await setForcedColors('none');
      window.scrollTo(0, 0);
    }
  });

  it('renders no navigation or observer work unless asked', async () => {
    const host = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${spec}></lr-openapi-viewer>`);
    expect(host.shadowRoot!.querySelectorAll('button').length).to.equal(48);
    expect(host.shadowRoot!.querySelector('nav') === null).to.equal(true);
  });
});

import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-openapi-viewer.js';
import type { LyraOpenapiViewer } from '../../lr-openapi-viewer.js';
import { OperationScrollSpy, revealCurrentEntry } from './openapi-navigation.js';

const frame = (): Promise<void> => new Promise(resolve => requestAnimationFrame(() => resolve()));

async function scroller() {
  const root = await fixture<HTMLElement>(html`<div style="block-size: 100px; overflow: auto">
    ${[0, 1, 2, 3].map(index => html`<p data-entry=${index} style="block-size: 150px; margin: 0; scroll-margin-top: 10px">Entry ${index}</p>`)}
  </div>`);
  const entries = [...root.querySelectorAll<HTMLElement>('p')];
  const active: string[] = [];
  const spy = new OperationScrollSpy(root, entry => { active.push((entry as HTMLElement).dataset['entry']!); });
  return { root, entries, active, spy };
}

describe('OpenAPI navigation scroll tracking', () => {
  it('reports the first entry in view and follows the scroller', async () => {
    const { root, entries, active, spy } = await scroller();
    spy.observe(entries);
    await waitUntil(() => active.at(-1) === '0');
    root.scrollTop = 310;
    await waitUntil(() => active.at(-1) === '2');
    spy.clear();
  });

  it('forgets an entry that left the list, and reports nothing once the list is empty', async () => {
    const { root, entries, active, spy } = await scroller();
    spy.observe(entries);
    await waitUntil(() => active.at(-1) === '0');
    spy.observe(entries.slice(1));
    root.scrollTop = 120;
    await waitUntil(() => active.at(-1) === '1');
    spy.observe([]);
    const reported = active.length;
    root.scrollTop = 460;
    await frame();
    await frame();
    expect(active.length).to.equal(reported);
    spy.observe(entries);
    await waitUntil(() => active.at(-1) === '3', 'tracks a list given after an empty one');
    spy.clear();
  });

  it('keeps a requested entry until it has been in view and left again', async () => {
    const { root, entries, active, spy } = await scroller();
    spy.observe(entries);
    await waitUntil(() => active.at(-1) === '0');
    spy.pin(entries[3]!);
    root.scrollTop = 160;
    await frame();
    await frame();
    expect(active.at(-1), 'passing entries are not reported').to.equal('0');
    root.scrollTop = 460;
    await frame();
    await frame();
    expect(active.at(-1), 'the requested entry is already current').to.equal('0');
    root.scrollTop = 160;
    await waitUntil(() => active.at(-1) === '1');
    spy.clear();
  });

  it('stops while disconnected and starts again on resume', async () => {
    const { root, entries, active, spy } = await scroller();
    spy.observe(entries);
    await waitUntil(() => active.at(-1) === '0');
    spy.disconnect();
    root.scrollTop = 310;
    await frame();
    await frame();
    expect(active.at(-1)).to.equal('0');
    spy.resume();
    await waitUntil(() => active.at(-1) === '2');
    spy.clear();
  });

  it('scrolls only the list, in both directions, to its innermost current entry', async () => {
    const root = await fixture<HTMLElement>(html`<div><div part="navigation-list" style="block-size: 100px; overflow: auto">
      ${[0, 1, 2, 3, 4].map(index => html`<button style="display: block; block-size: 60px">Item ${index}</button>`)}
    </div></div>`);
    const list = root.firstElementChild as HTMLElement;
    const items = [...list.querySelectorAll('button')];
    const inView = (item: Element): boolean => {
      const [box, rect] = [list.getBoundingClientRect(), item.getBoundingClientRect()];
      return rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1;
    };
    revealCurrentEntry(root);
    expect(list.scrollTop, 'nothing is current').to.equal(0);
    items[0]!.setAttribute('aria-current', 'true');
    items[4]!.setAttribute('aria-current', 'true');
    revealCurrentEntry(root);
    expect(inView(items[4]!)).to.equal(true);
    items[4]!.removeAttribute('aria-current');
    revealCurrentEntry(root);
    expect(list.scrollTop).to.equal(0);
    revealCurrentEntry(document.createElement('div'));
  });
});

const spec = {
  openapi: '3.1.0',
  paths: Object.fromEntries(['Pets', 'Orders'].flatMap(tag => [0, 1, 2].map(index =>
    [`/${tag}/${index}`, { get: { tags: [tag], summary: `${tag} ${index}` } }]))),
};

describe('OpenAPI navigation panel', () => {
  const mount = async (width: string) => {
    const wrapper = await fixture<HTMLElement>(html`<div style="inline-size: ${width}"><lr-openapi-viewer
      with-navigation hash-prefix="nav" .spec=${spec}></lr-openapi-viewer></div>`);
    const host = wrapper.querySelector<LyraOpenapiViewer>('lr-openapi-viewer')!;
    await host.updateComplete;
    return { host, root: host.shadowRoot! };
  };
  const { href } = location;
  afterEach(() => {
    history.replaceState(history.state, '', href);
    window.scrollTo(0, 0);
  });

  it('keeps an open operation open when its own entry is pressed again', async () => {
    const { host, root } = await mount('1000px');
    const tag = [...root.querySelectorAll<HTMLButtonElement>('[part="nav-item"]')].find(item => item.textContent === 'Orders')!;
    tag.click();
    await host.updateComplete;
    expect(tag.getAttribute('aria-current')).to.equal('true');
    expect(location.hash).to.equal('#nav/tag/Orders');
    if (!root.querySelector('[part="nav-operation"]')) {
      root.querySelectorAll<HTMLButtonElement>('[part="nav-toggle"]')[1]!.click();
      await host.updateComplete;
    }
    const operation = () => [...root.querySelectorAll<HTMLButtonElement>('[part="nav-operation"]')].find(item => item.textContent!.includes('Orders 1'))!;
    operation().click();
    await host.updateComplete;
    const opened = location.hash;
    expect(root.querySelectorAll('[part="operation"]').length).to.equal(1);
    history.replaceState(history.state, '', '#elsewhere');
    operation().click();
    await host.updateComplete;
    expect(location.hash).to.equal(opened);
    expect(root.querySelectorAll('[part="operation"]').length).to.equal(1);
    expect(operation().getAttribute('aria-current')).to.equal('true');
  });

  it('closes the narrow list after a choice and returns focus to its button', async () => {
    const { host, root } = await mount('320px');
    const toggle = root.querySelector<HTMLButtonElement>('[part="navigation-toggle"]')!;
    toggle.click();
    await host.updateComplete;
    expect(toggle.getAttribute('aria-expanded')).to.equal('true');
    const item = root.querySelectorAll<HTMLButtonElement>('[part="nav-item"]')[1]!;
    item.focus();
    item.click();
    await host.updateComplete;
    expect(toggle.getAttribute('aria-expanded')).to.equal('false');
    expect(root.activeElement?.getAttribute('part')).to.equal('navigation-toggle');
  });

  it('leaves a modified or already handled tag link to the browser and the page', async () => {
    const { host, root } = await mount('1000px');
    const link = root.querySelectorAll<HTMLAnchorElement>('[part="tag-link"]')[1]!;
    const before = location.hash;
    // Cancelled after the viewer has read it, so the test page never opens a tab.
    let handled: boolean | undefined;
    const stop = (event: Event): void => { handled = event.defaultPrevented; event.preventDefault(); };
    root.addEventListener('click', stop);
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, ...init }));
      expect(handled, JSON.stringify(init)).to.equal(false);
    }
    await host.updateComplete;
    expect(location.hash).to.equal(before);
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true }));
    expect(handled).to.equal(true);
    expect(location.hash).to.equal('#nav/tag/Orders');
  });

  it('removes its scroll listeners when it leaves the page before the first scroll has settled', async () => {
    history.replaceState(history.state, '', '#nav/tag/Orders');
    const removed: string[] = [];
    const original = window.removeEventListener;
    window.removeEventListener = function (this: Window, ...args: Parameters<typeof original>) {
      removed.push(args[0]);
      original.apply(this, args);
    } as typeof original;
    try {
      const { host } = await mount('1000px');
      host.remove();
      await waitUntil(() => removed.includes('hashchange'));
      for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown']) expect(removed, type).to.include(type);
    } finally { window.removeEventListener = original; }
  });
});

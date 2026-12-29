import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-notebook-viewer.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import type { LyraNotebookViewer } from '../../lr-notebook-viewer.js';

const notebook = {
  nbformat: 4,
  nbformat_minor: 5,
  metadata: {},
  cells: [
    { cell_type: 'markdown', id: 'md', source: ['![x](https://example.test/cell.png)\n\n[l](https://example.invalid/)'], metadata: {} },
    {
      cell_type: 'code', id: 'code', source: 'print(1)', metadata: {}, execution_count: 1,
      outputs: [{ output_type: 'stream', name: 'stderr', text: 'warning text' }, { output_type: 'stream', name: 'stdout', text: 'result' }],
    },
  ],
};

async function mount(): Promise<{ el: LyraNotebookViewer; list: HTMLElement }> {
  const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${notebook}></lr-notebook-viewer>`);
  const list = el.shadowRoot!.querySelector<HTMLElement>('lr-virtual-list')!;
  await waitUntil(() => (list.shadowRoot?.querySelectorAll('[part~="cell"]').length ?? 0) === 2, 'cells did not render');
  return { el, list };
}

describe('lr-notebook-viewer cell output', () => {
  it('labels a stderr stream with visually hidden text', async () => {
    const { list } = await mount();
    const label = list.shadowRoot!.querySelector<HTMLElement>('[data-stream="stderr"] [part~="output-stream-label"]')!;
    expect(label !== null).to.equal(true);
    expect(label.textContent!.trim().length).to.be.greaterThan(0);
    const rect = label.getBoundingClientRect();
    expect(rect.width).to.be.at.most(1);
    expect(rect.height).to.be.at.most(1);
  });

  it('visually distinguishes stderr from stdout without relying on its color', async () => {
    const { list } = await mount();
    const style = (stream: string) => getComputedStyle(list.shadowRoot!.querySelector(`[data-stream="${stream}"]`)!);
    expect(parseFloat(style('stderr').borderInlineStartWidth)).to.be.greaterThan(parseFloat(style('stdout').borderInlineStartWidth));
  });

  it('does not render remote images from a markdown cell', async () => {
    const { list } = await mount();
    const markdown = list.shadowRoot!.querySelector('lr-markdown')!;
    await waitUntil(() => markdown.shadowRoot?.querySelector('a') != null, 'markdown did not render');
    const remote = [...markdown.shadowRoot!.querySelectorAll('img')].filter((img) => (img.getAttribute('src') ?? '').includes('example.test/cell.png')).length;
    expect(remote).to.equal(0);
  });

  it('seals the markdown link activation event so it does not reach the host', async () => {
    const { el, list } = await mount();
    const markdown = list.shadowRoot!.querySelector('lr-markdown')!;
    let leaked = 0;
    const listener = () => { leaked++; };
    el.addEventListener('lr-link-activate', listener);
    markdown.dispatchEvent(new CustomEvent('lr-link-activate', { bubbles: true, composed: true, detail: {} }));
    el.removeEventListener('lr-link-activate', listener);
    expect(leaked).to.equal(0);
  });

  it('outlines the active cell under forced colors', async () => {
    await setForcedColors('active');
    try {
      const { el, list } = await mount();
      expect(await el.scrollToAnchor({ kind: 'node-path', path: [1] })).to.equal(true);
      await waitUntil(() => list.shadowRoot!.querySelector('[part~="cell-active"]') !== null, 'active cell did not render');
      const style = getComputedStyle(list.shadowRoot!.querySelector('[part~="cell-active"]')!);
      expect(style.outlineStyle).to.equal('solid');
      expect(parseFloat(style.outlineWidth)).to.be.greaterThan(0);
    } finally {
      await setForcedColors('none');
    }
  });
});

it('shrinks a one-cell notebook to its content inside the height cap', async () => {
  const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer dir="rtl" max-height="500px"
    .notebook=${{ nbformat: 4, nbformat_minor: 5, cells: [{ cell_type: 'raw', source: 'total = 1' }] }}></lr-notebook-viewer>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await waitUntil(() => !!list.shadowRoot?.querySelector('[part="raw-source"]'));
  const raw = list.shadowRoot!.querySelector<HTMLElement>('[part="raw-source"]')!;
  expect(getComputedStyle(raw).direction).to.equal('ltr');
  expect(raw.hasAttribute('tabindex'), 'a raw cell that fits its width is not a tab stop').to.equal(false);
  const port = list.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const spacer = list.shadowRoot!.querySelector<HTMLElement>('[part="spacer"]')!;
  expect(port.clientHeight).to.be.closeTo(spacer.offsetHeight, 1);
});

it('lets a wide raster output shrink to the cell', async () => {
  const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer style="inline-size: 240px" .notebook=${{
    nbformat: 4, nbformat_minor: 5,
    cells: [{ cell_type: 'code', source: 'x', outputs: [{ output_type: 'display_data', data: { 'image/png': 'iVBORw0KGgoAAAANSUhEUgAAAfQAAAABCAYAAAA=', 'text/plain': 'wide' } }] }],
  }}></lr-notebook-viewer>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await waitUntil(() => !!list.shadowRoot?.querySelector('[part~="output-image"]'));
  const style = getComputedStyle(list.shadowRoot!.querySelector('[part~="output-image"]')!);
  expect(style.maxWidth).to.equal('100%');
});

it('keeps one parsed JSON object per output across row re-renders', async () => {
  const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${{
    nbformat: 4, nbformat_minor: 5,
    cells: [{ cell_type: 'code', source: 'x', outputs: [{ output_type: 'display_data', data: { 'application/json': '{"a":{"b":1}}' } }] }],
  }}></lr-notebook-viewer>`);
  const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
  await waitUntil(() => !!list.shadowRoot?.querySelector('lr-json-viewer'));
  const first = (list.shadowRoot!.querySelector('lr-json-viewer') as unknown as { data: unknown }).data;
  el.requestUpdate();
  await el.updateComplete;
  await waitUntil(() => !!list.shadowRoot?.querySelector('lr-json-viewer'));
  const second = (list.shadowRoot!.querySelector('lr-json-viewer') as unknown as { data: unknown }).data;
  expect(first === second).to.equal(true);
});

it('reuses sanitized output without joining markup chunks on a row repaint', async () => {
  const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${{
    nbformat: 4, nbformat_minor: 5, cells: [{ cell_type: 'code', source: 'x',
      outputs: [{ output_type: 'display_data', data: { 'text/html': ['<b>chunk', 'ed</b>'] } }] }],
  }}></lr-notebook-viewer>`);
  const root = el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!;
  await waitUntil(() => root.querySelector('b')?.textContent === 'chunked');
  const join = Array.prototype.join;
  let joins = 0;
  Array.prototype.join = function (separator?: string) {
    if (this[0] === '<b>chunk') joins++;
    return join.call(this, separator);
  };
  try {
    el.requestUpdate();
    await el.updateComplete;
    await (el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & { updateComplete: Promise<boolean> }).updateComplete;
    expect(root.querySelector('b')?.textContent).to.equal('chunked');
    expect(joins).to.equal(0);
  } finally { Array.prototype.join = join; }
});

describe('notebook document links', () => {
  it('resolves destinations once, gates native opening and removes disabled links from focus order', async () => {
    const { el, list } = await mount();
    const root = list.shadowRoot!.querySelector('lr-markdown')!.shadowRoot!;
    await waitUntil(() => root.querySelector('a') != null);
    const anchor = root.querySelector('a')!;
    expect(el.links).to.equal('event');
    expect(anchor.hasAttribute('href')).to.equal(false);
    const events: string[] = [];
    const opened: unknown[][] = [];
    const original = window.open;
    window.open = (...args) => { opened.push(args); return null; };
    try {
      el.addEventListener('lr-link-activate', event => {
        expect(event.cancelable && event.bubbles && event.composed).to.equal(true);
        events.push((event as CustomEvent<{ href: string }>).detail.href);
      });
      anchor.click();
      expect(getComputedStyle(anchor).textDecorationLine).to.include('underline');
      await focusByKeyboard(anchor);
      await sendKeys({ press: 'Enter' });
      await waitUntil(() => events.length === 2);
      anchor.scrollIntoView({ block: 'center' });
      const rect = anchor.getBoundingClientRect();
      try {
        await sendMouse({ type: 'click', button: 'middle', position: [Math.round(rect.x + rect.width / 2), Math.round(rect.y + rect.height / 2)] });
        await waitUntil(() => events.length === 3);
      } finally { await resetMouse(); }
      expect(events).to.deep.equal(Array(3).fill('https://example.invalid/'));
      expect(opened).to.have.length(0);
      el.links = 'native';
      el.addEventListener('lr-link-activate', event => event.preventDefault(), { once: true });
      anchor.click();
      expect(opened).to.have.length(0);
      el.addEventListener('lr-link-activate', () => {
        anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
      }, { once: true });
      anchor.click();
      expect(opened).to.deep.equal([['https://example.invalid/', '_blank', 'noopener,noreferrer']]);
      el.addEventListener('lr-link-activate', () => { el.links = 'off'; }, { once: true });
      anchor.click();
      await el.updateComplete;
      anchor.click();
      expect(anchor.matches('[href],[tabindex],[role=link]')).to.equal(false);
      expect(getComputedStyle(anchor).cursor).not.to.equal('pointer');
      expect(getComputedStyle(anchor).textDecorationLine).not.to.include('underline');
      expect(events).to.have.length(6);
      el.setAttribute('links', 'native');
      el.addEventListener('lr-link-activate', () => el.removeAttribute('links'), { once: true });
      anchor.click();
      el.links = 'native';
      el.src = 'ignored.ipynb';
      el.addEventListener('lr-link-activate', () => {
        el.notebook = { ...notebook, cells: [{ cell_type: 'markdown', id: 'md', source: '[new](/next)' }] };
      }, { once: true });
      anchor.click();
      anchor.click();
      expect(events).to.have.length(8);
      el.links = 'event';
      const next = () => list.shadowRoot!.querySelector('lr-markdown')?.shadowRoot?.querySelector('a');
      await waitUntil(() => next()?.textContent === 'new');
      next()!.click();
      expect(events.at(-1)).to.equal(new URL('/next', document.baseURI).href);
      expect(opened).to.have.length(1);
    } finally {
      window.open = original;
    }
  });

  it('rechecks the loaded URL and reused anchor destinations before activation', async () => {
    const src = 'data:application/json,' + encodeURIComponent(JSON.stringify(notebook));
    const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer src=${src}></lr-notebook-viewer>`);
    const anchor = () => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('lr-markdown')?.shadowRoot?.querySelector('a');
    await waitUntil(() => !!anchor());
    const link = anchor()!;
    const seen: string[] = [];
    el.addEventListener('lr-link-activate', e => seen.push((e as CustomEvent<{ href: string }>).detail.href));
    link.href = 'https://example.invalid/replaced';
    await waitUntil(() => !link.hasAttribute('href'));
    link.click();
    el.src = '';
    link.click();
    expect(seen).to.deep.equal(['https://example.invalid/replaced']);
  });

  it('routes sanitized HTML, SVG and raw inline Markdown markup through the same gate', async () => {
    const markup = '<a title="wrong" href="/safe" ping="/log" target="_top">go</a><a href="javascript:alert(1)">bad</a>';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><a xlink:href="/drawing"><rect width="10" height="10"/></a></svg>';
    const doc = { ...notebook, cells: [
      { cell_type: 'markdown', source: markup },
      { cell_type: 'code', source: '', outputs: [
        { output_type: 'display_data', data: { 'text/html': markup } },
        { output_type: 'display_data', data: { 'image/svg+xml': svg } },
      ] },
    ] };
    const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${doc}></lr-notebook-viewer>`);
    const rows = el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!;
    await waitUntil(() => rows.querySelector('svg rect') && rows.querySelector('lr-markdown')?.shadowRoot?.querySelector('a') != null);
    const markdown = rows.querySelector('lr-markdown')!.shadowRoot!;
    expect(rows.querySelector('svg a')?.getAttribute('aria-label')).to.equal(new URL('/drawing', document.baseURI).href);
    const events: string[] = [];
    el.addEventListener('lr-link-activate', event => events.push((event as CustomEvent<{ href: string }>).detail.href));
    for (const root of [markdown, rows]) {
      expect(root.querySelectorAll('a[href],a[ping],a[target],a[title],a[xlink\\:href]')).to.have.length(0);
      for (const link of root.querySelectorAll('a')) link.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    }
    expect(events).to.deep.equal(['/safe', '/safe', '/drawing'].map(path => new URL(path, document.baseURI).href));
    el.links = 'off';
    await el.updateComplete;
    await waitUntil(() => rows.querySelector('svg a')?.hasAttribute('aria-label') === false);
    expect(rows.querySelector('svg a')?.hasAttribute('tabindex')).to.equal(false);
    el.links = 'event';
    await el.updateComplete;
    await waitUntil(() => rows.querySelector('svg a')?.getAttribute('aria-label') === new URL('/drawing', document.baseURI).href);
    expect(events).to.have.length(3);
  });

  it('gives a formula that is a link the same policy as any other link', async () => {
    const source = '<math><mtext href="/formula">x</mtext></math> <math><mi href="/other">y</mi><mo>+</mo></math>';
    const el = await fixture<LyraNotebookViewer>(html`<lr-notebook-viewer .notebook=${{ ...notebook, cells: [{ cell_type: 'markdown', source }] }}></lr-notebook-viewer>`);
    const rows = el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!;
    const markdown = (): ShadowRoot | null | undefined => rows.querySelector('lr-markdown')?.shadowRoot;
    await waitUntil(() => markdown()?.querySelector('mtext') && markdown()!.querySelector('[href]') === null, 'no address is left on a formula');
    const links = [...markdown()!.querySelectorAll('mtext, mi')];
    const events: string[] = [];
    el.addEventListener('lr-link-activate', event => events.push((event as CustomEvent<{ href: string }>).detail.href));
    const activate = (): boolean[] => links.map(link => !link.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true })));
    expect(activate()).to.deep.equal([true, true]);
    expect(events).to.deep.equal(['/formula', '/other'].map(path => new URL(path, document.baseURI).href));
    expect(links.map(link => link.getAttribute('role'))).to.deep.equal(['link', 'link']);
    expect(markdown()!.querySelector('mo')!.hasAttribute('role')).to.equal(false);
    el.links = 'off';
    await waitUntil(() => links.every(link => !link.hasAttribute('role')));
    expect(activate()).to.deep.equal([true, true]);
    expect(events.length).to.equal(2);
  });

  it('keeps off and invalid modes passive across Markdown replacement and rejects unsafe destinations', async () => {
    const { el, list } = await mount();
    const events: string[] = [];
    el.addEventListener('lr-link-activate', e => events.push((e as CustomEvent<{ href: string }>).detail.href));
    el.setAttribute('links', 'off');
    const source = ['https://example.invalid/ok', 'https://name:pass@example.invalid/', 'mailto:test@example.invalid',
      'javascript:alert(1)', 'data:text/html,test', 'blob:https://example.invalid/file']
      .map(href => `<a href="${href}">changed</a>`).join(' ');
    el.notebook = { ...notebook, cells: [{ cell_type: 'markdown', id: 'md', source }] };
    const root = () => list.shadowRoot!.querySelector('lr-markdown')?.shadowRoot;
    await waitUntil(() => root()?.querySelector('a')?.textContent === 'changed');
    const links = root()!.querySelectorAll('a');
    expect(links.length).to.equal(6);
    for (const link of links) {
      expect(link.matches('[href],[tabindex],[role=link]')).to.equal(false);
      link.click();
    }
    el.setAttribute('links', 'unknown');
    links[0]!.click();
    expect(events).to.have.length(0);
    el.removeAttribute('links');
    expect(el.links).to.equal('event');
    await el.updateComplete;
    for (const link of links) link.click();
    expect(events).to.deep.equal(['https://example.invalid/ok']);
  });
});

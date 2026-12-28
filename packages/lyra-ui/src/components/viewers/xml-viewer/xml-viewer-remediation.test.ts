import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraHierarchyQuery, LyraHierarchyRow, LyraHierarchySource, LyraInspectionNode } from '../../../data-sources.js';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../lr-xml-viewer.js';
import type { LyraXmlViewer } from '../../lr-xml-viewer.js';

function node(viewer: LyraXmlViewer, tagName: string): HTMLElement | undefined {
  return [...viewer.shadowRoot!.querySelectorAll<HTMLElement>('[part="node"]')]
    .find((row) => row.querySelector('[part="tag"]')?.textContent === tagName);
}

async function collapse(viewer: LyraXmlViewer, tagName: string) {
  const toggle = node(viewer, tagName)?.querySelector<HTMLButtonElement>('[part="toggle"]');
  expect(toggle?.getAttribute('aria-expanded'), `${tagName} starts expanded`).to.equal('true');
  toggle!.click();
  await viewer.updateComplete;
  expect(node(viewer, tagName)?.querySelector('[part="toggle"]')?.getAttribute('aria-expanded')).to.equal('false');
}

for (const method of ['search', 'searchNext', 'searchPrevious'] as const) {
  it(`${method} reopens only the active match path after manual collapse and reveals its text`, async () => {
    const padding = Array.from({ length: 30 }, (_, index) => `<padding>${index}</padding>`).join('');
    const viewer = await fixture<LyraXmlViewer>(html`<lr-xml-viewer max-height="180px"
      style="inline-size: 400px"
      .xml=${`<root>${padding}<branchA><hitA>needle one</hitA></branchA>${padding}<branchB><hitB>needle two</hitB></branchB></root>`}
    ></lr-xml-viewer>`);
    await viewer.updateComplete;
    if (method !== 'search') expect(await viewer.search('needle')).to.equal(2);
    for (const tagName of ['hitA', 'hitB', 'branchA', 'branchB', 'root']) await collapse(viewer, tagName);
    expect(viewer.shadowRoot!.querySelectorAll('[data-active-match]').length).to.equal(0);

    if (method === 'search') expect(await viewer.search('needle')).to.equal(2);
    else expect(await viewer[method]()).to.equal(true);
    const selected = method === 'search' ? 'A' : 'B';
    const other = selected === 'A' ? 'B' : 'A';
    const active = viewer.shadowRoot!.querySelector<HTMLElement>('[data-active-match]');
    expect(active?.querySelector('[part="tag"]')?.textContent).to.equal(`hit${selected}`);
    expect(active?.querySelector('[part="toggle"]')?.getAttribute('aria-expanded')).to.equal('true');
    expect(node(viewer, `branch${other}`)?.querySelector('[part="toggle"]')?.getAttribute('aria-expanded')).to.equal('false');
    expect([...viewer.shadowRoot!.querySelectorAll('[part="text"]')].some((row) => row.textContent === `needle ${selected === 'A' ? 'one' : 'two'}`)).to.equal(true);
    await waitUntil(() => {
      const base = viewer.shadowRoot!.querySelector('[part="base"]')!.getBoundingClientRect();
      const rect = active!.getBoundingClientRect();
      return rect.top >= base.top && rect.bottom <= base.bottom;
    }, 'successful search navigation did not bring the selected row into the visible allocation');

    await collapse(viewer, `branch${selected}`);
    viewer.expandDepth = 1;
    await viewer.updateComplete;
    expect(viewer.shadowRoot!.querySelectorAll('[data-active-match]').length).to.equal(0);
    expect(node(viewer, `branch${selected}`)?.querySelector('[part="toggle"]')?.getAttribute('aria-expanded')).to.equal('false');
  });
}

const PARSE_ERROR = 'This document could not be parsed as XML.';

describe('lr-xml-viewer remediation', () => {
  it('reports rootless input as a parse error and keeps an author parsererror element as content', async () => {
    for (const raw of ['not xml at all', '<?xml version="1.0"?>']) {
      const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer></lr-xml-viewer>`);
      const failure = oneEvent(el, 'lr-render-error');
      el.xml = raw;
      await failure;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal(PARSE_ERROR);
    }
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .xml=${'<report><parsererror>0</parsererror></report>'}></lr-xml-viewer>`);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    expect(node(el, 'parsererror') !== undefined).to.equal(true);
  });

  it('keeps a search run right after a synchronous xml assignment, and ignores src while xml has authority', async () => {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer></lr-xml-viewer>`);
    el.xml = '<root><item>needle</item><item>needle</item></root>';
    expect(await el.search('needle')).to.equal(2);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[data-active-match]').length).to.equal(1);
    const changes: number[] = [];
    el.addEventListener('lr-search-change', (event) => changes.push(event.detail.matchCount));
    el.src = 'https://example.test/ignored.xml';
    await el.updateComplete;
    await el.updateComplete;
    expect(changes).to.deep.equal([]);
    expect(el.shadowRoot!.querySelectorAll('[data-active-match]').length).to.equal(1);
  });

  it('reveals a legacy anchor target inside a capped viewer and drops it when the document is replaced', async () => {
    const padding = Array.from({ length: 40 }, (_, index) => `<pad>${index}</pad>`).join('');
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer max-height="120px" .xml=${`<root>${padding}<target/></root>`}></lr-xml-viewer>`);
    await el.updateComplete;
    expect(await el.scrollToAnchor({ kind: 'node-path', path: [40] })).to.equal(true);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await waitUntil(() => {
      const rect = el.shadowRoot!.querySelector('[part="node"][data-active]')!.getBoundingClientRect();
      const frame = base.getBoundingClientRect();
      return rect.top >= frame.top && rect.bottom <= frame.bottom;
    }, 'the anchor target never scrolled into the capped viewer');
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="node"][data-active]')!).outlineStyle).to.equal('solid');
    el.xml = `<root>${padding}<other/></root>`;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[data-active]').length).to.equal(0);
  });

  it('localizes markup the preflight scan rejects on the remote path as a parse error', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(new Response('<root <child/></root>'))) as typeof window.fetch;
    try {
      const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer></lr-xml-viewer>`);
      const failure = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/broken.xml';
      await failure;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal(PARSE_ERROR);
    } finally {
      window.fetch = original;
    }
  });

  it('announces a legacy copy outcome through the shared document sink', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } });
    try {
      const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer copyable .xml=${'<root/>'}></lr-xml-viewer>`);
      await el.updateComplete;
      const copied = oneEvent(el, 'lr-copy');
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toolbar"] [part="copy-button"]')!.click();
      await copied;
      await waitUntil(() => sinkTexts().includes('Copied!'), 'the copy outcome was never announced');
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('caps legacy indentation and transitions the toggle and copy-button repaints', async () => {
    const depth = 40;
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer copyable style="inline-size: 320px"
      .xml=${`${'<d>'.repeat(depth)}${'</d>'.repeat(depth)}`}></lr-xml-viewer>`);
    await el.updateComplete;
    const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="node"]')];
    const inset = (row: HTMLElement): number => parseFloat(getComputedStyle(row).paddingInlineStart);
    expect(inset(rows[depth - 1]!)).to.equal(inset(rows[32]!));
    expect(inset(rows[32]!)).to.be.greaterThan(inset(rows[31]!));
    for (const part of ['toggle', 'copy-button']) {
      const control = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
      expect(getComputedStyle(control).transitionProperty, part).to.contain('background-color');
    }
  });

  it('renders source-mode syntax parts once per kind with a visible attribute separator', async () => {
    const values: LyraInspectionNode[] = [
      { name: 'item', kind: 'element', path: 'e' },
      { name: 'href', kind: 'attribute', value: 'https://example.test', path: 'a' },
      { name: '#comment', kind: 'comment', value: 'note', path: 'c' },
    ];
    const rows: LyraHierarchyRow<LyraInspectionNode>[] = values.map((value, index) => ({ key: value.path, value, parentKey: null,
      level: 1, position: index + 1, setSize: values.length, childCount: 0, expanded: false, selected: false }));
    const provider: LyraHierarchySource<LyraInspectionNode, LyraHierarchyQuery> = { revision: 1, async project() {
      return { state: 'one', total: rows.length, rows: { count: rows.length, indexOfKey: async (key: string) => rows.findIndex((row) => row.key === key),
        async read({ offset, limit }) { return rows.slice(offset, offset + limit); } } };
    } };
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .treeSource=${provider}></lr-xml-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part~="source-row"]').length === 3, 'source rows never rendered');
    const row = (key: string): Element => el.shadowRoot!.querySelector(`[data-source-key="${key}"]`)!;
    expect(row('e').querySelectorAll('[part="tag"]').length).to.equal(1);
    expect(row('a').querySelector('.syntax')!.textContent).to.equal('href="https://example.test"');
    expect(row('c').querySelectorAll('[part="tag"], [part="text"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part~="anchor-live-region"]') !== null).to.equal(true);
  });
});

it('a source node-path anchor on a detached host never builds a source controller once the lazy runtime loads', async () => {
  let projections = 0;
  const provider: LyraHierarchySource<LyraInspectionNode, LyraHierarchyQuery> = { revision: 1, async project() {
    projections += 1;
    return { state: 'one', total: 0, rows: { count: 0, indexOfKey: async () => -1, async read() { return []; } } };
  } };
  const el = document.createElement('lr-xml-viewer') as LyraXmlViewer;
  document.body.append(el);
  el.treeSource = provider;
  el.remove();
  const internals = el as unknown as { applyAnchor(anchor: unknown): Promise<boolean>; provider?: unknown };
  // The lazy runtime resolves while the host is detached, so the gate's ensure() yields no runtime.
  expect(await internals.applyAnchor({ kind: 'node-path', path: [0] })).to.equal(false);
  expect(internals.provider, 'no source controller is created for a detached host').to.equal(undefined);
  expect(projections).to.equal(0);
});

it('forgets a search made between two replacements of the document', async () => {
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .xml=${'<item/>'}></lr-xml-viewer>`);
  expect(await el.search('item')).to.equal(1);
  const reported: [string, number][] = [];
  el.addEventListener('lr-search-change', (event) => reported.push([event.detail.query, event.detail.matchCount]));
  el.xml = '<b/>';
  void el.search('item');
  el.xml = '<item/>';
  await el.updateComplete;
  expect(reported.at(-1)).to.deep.equal(['', 0]);
  expect(el.shadowRoot!.querySelectorAll('[data-match], [data-active-match]').length).to.equal(0);
});

for (const virtual of [false, true]) {
  it(`shows the attribute an anchor names past the rendered ones${virtual ? ' in virtual rows' : ''}`, async () => {
    const attributes = Array.from({ length: 300 }, (_, index) => `a${index}="v"`).join(' ');
    const xml = `<root><wide ${attributes}/>${virtual ? '<item/>'.repeat(400) : ''}</root>`;
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer max-height=${virtual ? '200px' : ''} .xml=${xml}></lr-xml-viewer>`);
    await el.updateComplete;
    if (virtual) await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list [part~="node"]'), 'rows shown', { timeout: 5_000 });
    const shown = (): string[] => [...el.shadowRoot!.querySelectorAll('[part="attribute"][data-active] [part="attribute-name"]')].map((name) => name.textContent ?? '');
    for (const name of ['a299', 'a280', 'a5', 'a299', 'a255']) {
      expect(await el.scrollToAnchor({ kind: 'node-path', path: [0, `@${name}`] }), name).to.equal(true);
      expect(shown(), name).to.deep.equal([name]);
      expect(el.shadowRoot!.querySelectorAll('[part="attribute"]').length, name).to.equal(256);
    }
    expect(await el.scrollToAnchor({ kind: 'node-path', path: [0] })).to.equal(true);
    expect(shown()).to.deep.equal([]);
  });
}

it('gives every highlight on one element its own action and tints the row for the active one', async () => {
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .xml=${'<r a="1" b="2"/>'}></lr-xml-viewer>`);
  el.highlights = [
    { id: 'a', tone: 'success', anchor: { kind: 'node-path', path: ['@a'] } },
    { id: 'b', tone: 'danger', anchor: { kind: 'node-path', path: ['@b'] } },
  ];
  await el.updateComplete;
  const activated: string[] = [];
  el.addEventListener('lr-highlight-activate', (event) => activated.push(event.detail.highlightId));
  const actions = (): HTMLButtonElement[] => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="highlight-action"]')];
  const row = el.shadowRoot!.querySelector('[part="node"]')!;
  expect(actions().map((action) => action.getAttribute('aria-label'))).to.deep.equal(['Highlight 1 of 2', 'Highlight 2 of 2']);
  expect(row.getAttribute('data-highlight')).to.equal('success');
  for (const action of actions()) action.click();
  expect(activated).to.deep.equal(['a', 'b']);
  el.activeHighlightId = 'b';
  await el.updateComplete;
  expect([row.getAttribute('data-highlight'), row.hasAttribute('data-active-highlight')]).to.deep.equal(['danger', true]);
  expect(actions().length).to.equal(2);
});

import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { twoFrames, twoFrames as nextFrames } from '../../../../test/frames.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { aTimeout, fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-xml-viewer.js';
import type { LyraXmlViewer } from '../../lr-xml-viewer.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import { stubClipboard } from '../../../../test/clipboard.js';
import { SIMPLE_XML, RSS_XML, stubFetch, textResponse } from '../../../../test/xml-viewer-fixtures.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-xml-viewer', 'collapsed-depth');

// Search locale changes use explicit UI messages rather than triggering fallback warnings.
registerLyraLocale('fr', LYRA_DEFAULT_STRINGS);

it('validates maxHeight before assigning the base custom property', async () => {
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer></lr-xml-viewer>`);
  el.maxHeight = '10rem;position:fixed';
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.style.position).to.equal('');
  expect(base.style.getPropertyValue('--lr-xml-viewer-max-height')).to.equal('');
  el.maxHeight = 'calc(10rem + 2px)';
  await el.updateComplete;
  expect(base.style.getPropertyValue('--lr-xml-viewer-max-height')).to.equal('calc(10rem + 2px)');
});

describe('clipboard failures', () => {
  it('localizes failure and emits lr-copy-error, never lr-copy or lr-error, after a synchronous throw', async () => {
    const error = new Error('denied');
    const restore = stubClipboard(navigator, { writeText: () => { throw error; } });
    try {
      const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML} copyable></lr-xml-viewer>`)) as LyraXmlViewer;
      el.strings = { copyFailed: 'Échec de la copie' };
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector('[part="toolbar"] [part="copy-button"]') as HTMLButtonElement;
      let copies = 0;
      el.addEventListener('lr-copy', () => copies++);
      el.addEventListener('lr-error', () => copies++);
      const detailedError = oneEvent(el, 'lr-copy-error');
      button.click();
      const event = await detailedError;
      expect(copies).to.equal(0);
      expect(event.detail).to.deep.include({ ok: false, reason: 'failed', error });
      expect(event.detail.text).to.include('<root>');
      await el.updateComplete;
      expect(button.textContent!.trim()).to.equal('Échec de la copie');
      expect(button.getAttribute('aria-label')).to.equal('Échec de la copie');
    } finally {
      restore();
    }
  });
});

describe('max-height', () => {
  it('exposes max-height as the --lr-xml-viewer-max-height cssprop on the base part', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML} max-height="20rem"></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.style.getPropertyValue('--lr-xml-viewer-max-height').trim()).to.equal('20rem');
  });
});

// -- Document-renderer registry entry ---------------------------------------

it('registers a application/xml renderer whose matches() and render() behave as declared', async () => {
  const { getDefaultDocumentRendererRegistry } = await import('../document-viewer/registry.js');
  const def = getDefaultDocumentRendererRegistry().get('application/xml');
  expect(def, 'importing the module registers the renderer').to.exist;
  expect(def!.matches!({ name: 'report.XML', mimeType: 'application/xml', src: 'https://example.test/f' }), 'report.XML').to.be.true;
  expect(def!.matches!({ name: 'feed.atom', mimeType: 'application/atom+xml', src: 'https://example.test/f' }), 'feed.atom').to.be.true;
  expect(def!.matches!({ name: 'notes.txt', mimeType: 'text/plain', src: 'https://example.test/f' }), 'notes.txt').to.be.false;
  expect(def!.capabilities, 'capabilities are declared for host feature-detection').to.exist;

  const host = (await fixture(html`<div>${def!.render!({
    name: 'report.XML', mimeType: 'application/xml', src: 'https://example.test/f',
  })}</div>`)) as HTMLElement;
  expect(host.querySelector('lr-xml-viewer'), 'render() produces the viewer element').to.exist;
});

it('also registers the same definition under text/xml', async () => {
  const { getDefaultDocumentRendererRegistry } = await import('../document-viewer/registry.js');
  const registry = getDefaultDocumentRendererRegistry();
  expect(registry.get('text/xml')).to.equal(registry.get('application/xml'));
});

// -- Non-integer node-path segments must not produce a false "found" ----------

describe('non-integer node-path segments', () => {
  const armed = async (): Promise<LyraXmlViewer> => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${RSS_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 30;
    (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;
    return el;
  };

  it('reports not-found for a fractional or NaN trailing segment instead of a phantom jump', async () => {
    for (const path of [[0.5], [Number.NaN]]) {
      const el = await armed();
      expect(await el.scrollToAnchor({ kind: 'node-path', path }), JSON.stringify(path)).to.be.false;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[data-active]').length, 'nothing may be active').to.equal(0);
    }
  });

  it('resolves false rather than rejecting when a non-trailing segment is non-integer', async () => {
    const el = await armed();
    let rejected = false;
    const result = await el.scrollToAnchor({ kind: 'node-path', path: [0.5, 0] }).catch(() => {
      rejected = true;
      return undefined;
    });
    expect(rejected, 'scrollToAnchor must never reject -- lr-anchor-result would never fire').to.be.false;
    expect(result).to.be.false;
  });
});

it('searchNext/searchPrevious resolve a boolean, matching the shared viewer search contract', async () => {
  // `internal/text-viewer-target.ts`'s `LyraTextViewerTarget` declares both as
  // `Promise<boolean>`. These returned `void`, so a host driving several viewers through that one
  // typed surface -- `if (await viewer.searchNext())` -- got `undefined` here and took the
  // "nothing to move to" branch on every press, while every other viewer returned a real boolean.
  const el = (await fixture(html`<lr-xml-viewer .xml=${'<root><first>foo</first><second>bar</second></root>'}></lr-xml-viewer>`)) as LyraXmlViewer;
  await el.updateComplete;

  expect(await el.search('foo')).to.be.greaterThan(0);
  expect(await el.searchNext(), 'moved to the next match').to.be.true;
  expect(await el.searchPrevious(), 'moved to the previous match').to.be.true;

  expect(await el.search('__definitely_absent__')).to.equal(0);
  expect(await el.searchNext(), 'no matches to move to').to.be.false;
  expect(await el.searchPrevious(), 'no matches to move to').to.be.false;
});

describe('host-supplied highlights', () => {
  const HIGHLIGHT_XML = '<root><alpha id="a">One</alpha><beta id="b">Two</beta><gamma id="c">Three</gamma></root>';

  function nodeRows(el: LyraXmlViewer): HTMLElement[] {
    return Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="node"]'));
  }

  it('keeps loaded content and later updates working when a highlight omits its anchor', async () => {
    const el = await fixture<LyraXmlViewer>(
      html`<lr-xml-viewer .xml=${HIGHLIGHT_XML}></lr-xml-viewer>`,
    );
    await el.updateComplete;
    const initialNodeCount = nodeRows(el).length;

    el.highlights = [{ id: 'missing-anchor' }] as unknown as LyraXmlViewer['highlights'];
    await el.updateComplete;
    el.name = 'Updated XML';
    await el.updateComplete;

    expect(el.highlights.map((highlight) => highlight.id)).to.deep.equal([]);
    expect(nodeRows(el).length).to.equal(initialNodeCount);
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal(
      'Updated XML',
    );
  });

  it('paints a node-path highlight on the addressed element row, with its tone', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${HIGHLIGHT_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;

    el.highlights = [{ id: 'h1', tone: 'success', anchor: { kind: 'node-path', path: [1] } }];
    await el.updateComplete;

    const highlighted = nodeRows(el).filter((row) => row.hasAttribute('data-highlight'));
    expect(highlighted.length, 'exactly the addressed element row is painted').to.equal(1);
    expect(highlighted[0]!.querySelector('[part="tag"]')!.textContent).to.equal('beta');
    expect(highlighted[0]!.getAttribute('data-highlight')).to.equal('success');
    // Rendered result, not stylesheet text: the tint must actually reach the box.
    expect(getComputedStyle(highlighted[0]!).backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
  });

  describe('-bg custom properties and their deprecated -background aliases', () => {
    const tones = ['accent', 'success', 'warning', 'danger', 'neutral'] as const;
    const colorFor = (index: number): string => `rgb(${index + 1}, ${index + 2}, ${index + 3})`;
    const declarations = (suffix: 'bg' | 'background', offset: number): string =>
      tones.map((tone, index) => `--lr-xml-viewer-highlight-${tone}-${suffix}: ${colorFor(index + offset)};`).join(' ');
    const TONE_XML = '<root><a/><b/><c/><d/><e/></root>';

    const paints = async (style: string): Promise<string[]> => {
      const el = (await fixture(html`<lr-xml-viewer style=${style} .xml=${TONE_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
      el.highlights = tones.map((tone, index) => ({ id: tone, tone, anchor: { kind: 'node-path', path: [index] } }));
      await el.updateComplete;
      return nodeRows(el)
        .filter((row) => row.hasAttribute('data-highlight'))
        .map((row) => getComputedStyle(row).backgroundColor);
    };

    const expected = (offset: number): string[] => tones.map((_, index) => colorFor(index + offset));

    it('paints every tone from the canonical -bg properties', async () => {
      expect(await paints(declarations('bg', 0))).to.deep.equal(expected(0));
    });

    it('ignores the retired -background spellings while canonical paint remains available', async () => {
      expect(await paints(declarations('background', 50))).to.deep.equal(await paints(''));
      expect(await paints(declarations('bg', 0))).to.deep.equal(expected(0));
    });

    it('lets the canonical -bg property win when both spellings are set', async () => {
      expect(await paints(`${declarations('background', 50)} ${declarations('bg', 0)}`)).to.deep.equal(expected(0));
    });
  });

  it('defaults an untoned highlight to accent and clears painting when highlights are removed', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${HIGHLIGHT_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;

    el.highlights = [{ id: 'h1', anchor: { kind: 'node-path', path: [0] } }];
    await el.updateComplete;
    expect(nodeRows(el).filter((row) => row.hasAttribute('data-highlight'))[0]!.getAttribute('data-highlight'))
      .to.equal('accent');

    el.highlights = [];
    await el.updateComplete;
    expect(nodeRows(el).filter((row) => row.hasAttribute('data-highlight')).length).to.equal(0);
  });

  it('exposes each highlight as a focusable action emitting lr-highlight-activate', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${HIGHLIGHT_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;

    el.highlights = [
      { id: 'h1', anchor: { kind: 'node-path', path: [0] }, label: 'First finding' },
      { id: 'h2', anchor: { kind: 'node-path', path: [2] } },
    ];
    await el.updateComplete;

    const actions = Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="highlight-action"]'));
    expect(actions.length).to.equal(2);
    expect(actions[0]!.getAttribute('aria-label')).to.equal('Highlight: First finding');
    expect(actions[1]!.getAttribute('aria-label')).to.equal('Highlight 2 of 2');

    const activated = oneEvent(el, 'lr-highlight-activate');
    actions[1]!.click();
    const event = await activated as CustomEvent<{ highlightId: string }>;
    expect(event.detail.highlightId).to.equal('h2');
    expect(event.cancelable).to.be.false;
  });

  it('counts each highlight id once even when a duplicate addresses another row', async () => {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .xml=${HIGHLIGHT_XML}></lr-xml-viewer>`);
    el.highlights = [
      { id: 'finding', anchor: { kind: 'node-path', path: [0] } },
      { id: 'finding', anchor: { kind: 'node-path', path: [1] } },
      { id: 'next', anchor: { kind: 'node-path', path: [2] } },
    ];
    await el.updateComplete;

    const actions = Array.from(el.shadowRoot!.querySelectorAll('[part="highlight-action"]'));
    expect(actions.map(action => action.getAttribute('data-highlight-id'))).to.deep.equal(['finding', 'next']);
    expect(actions.map(action => action.getAttribute('aria-label'))).to.deep.equal(['Highlight 1 of 2', 'Highlight 2 of 2']);
    const highlightedTags = nodeRows(el).filter(row => row.hasAttribute('data-highlight'))
      .map(row => row.querySelector('[part="tag"]')?.textContent);
    expect(highlightedTags).to.deep.equal(['alpha', 'gamma']);
  });

  it('marks the activeHighlightId row so a host can show which citation is current', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${HIGHLIGHT_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;

    el.highlights = [
      { id: 'h1', anchor: { kind: 'node-path', path: [0] } },
      { id: 'h2', anchor: { kind: 'node-path', path: [1] } },
    ];
    el.activeHighlightId = 'h2';
    await el.updateComplete;

    const active = nodeRows(el).filter((row) => row.hasAttribute('data-active-highlight'));
    expect(active.length).to.equal(1);
    expect(active[0]!.querySelector('[part="tag"]')!.textContent).to.equal('beta');
    expect(getComputedStyle(active[0]!).outlineStyle).to.equal('solid');
  });

  it('bounds painted highlights while retaining an active entry beyond the candidate cap', async () => {
    const xml = `<root>${Array.from({ length: 1_001 }, (_, index) => `<item-${index}/>`).join('')}</root>`;
    const el = (await fixture(html`<lr-xml-viewer .xml=${xml}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    el.highlights = Array.from({ length: 1_001 }, (_, index) => ({
      id: `h${index}`,
      anchor: { kind: 'node-path' as const, path: [index] },
    }));
    el.activeHighlightId = 'h1000';
    await el.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length).to.equal(100);
    const active = nodeRows(el).filter((row) => row.hasAttribute('data-active-highlight'));
    expect(active).to.have.length(1);
    expect(active[0]!.querySelector('[part="tag"]')!.textContent).to.equal('item-1000');
  });

  it('ignores highlights whose anchor kind or path this viewer cannot resolve', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${HIGHLIGHT_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;

    el.highlights = [
      { id: 'wrong-kind', anchor: { kind: 'page', page: 2 } },
      { id: 'out-of-range', anchor: { kind: 'node-path', path: [99] } },
      { id: 'bad-attr', anchor: { kind: 'node-path', path: [0, '@missing'] } },
    ];
    await el.updateComplete;

    expect(nodeRows(el).filter((row) => row.hasAttribute('data-highlight')).length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="highlight-action"]').length).to.equal(0);
  });

  it('omits missing and non-array node paths without losing a valid neighboring highlight', async () => {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .xml=${HIGHLIGHT_XML}></lr-xml-viewer>`);
    await el.updateComplete;

    el.highlights = [
      { id: 'missing-path', anchor: { kind: 'node-path' } },
      { id: 'string-path', anchor: { kind: 'node-path', path: '0' } },
      { id: 'valid', anchor: { kind: 'node-path', path: [1] } },
    ] as unknown as LyraXmlViewer['highlights'];
    await el.updateComplete;

    const actions = el.shadowRoot!.querySelectorAll('[part="highlight-action"]');
    expect(actions.length).to.equal(1);
    expect(actions[0]!.getAttribute('data-highlight-id')).to.equal('valid');
  });

  it('is accessible with highlights painted', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${HIGHLIGHT_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    el.highlights = [{ id: 'h1', tone: 'danger', anchor: { kind: 'node-path', path: [1] } }];
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

describe('per-row copy-button reveal', () => {
  /** Two animation frames -- enough for a pointer move to have been dispatched and the resulting
   *  :hover state to have been applied and painted. */

  async function moveMouseTo(target: HTMLElement): Promise<void> {
    target.scrollIntoView({ block: 'center', inline: 'center' });
    await nextFrames();
    const rect = target.getBoundingClientRect();
    await sendMouse({
      type: 'move',
      position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
    });
    await nextFrames();
  }

  /** The document-element row, which carries both a real toggle button and its own copy button. */
  async function rootRow(): Promise<{ row: HTMLElement; button: HTMLElement }> {
    const el = (await fixture(
      html`<lr-xml-viewer .xml=${SIMPLE_XML} copyable></lr-xml-viewer>`,
    )) as LyraXmlViewer;
    await el.updateComplete;
    const row = el.shadowRoot!.querySelector<HTMLElement>('[part~="node"]')!;
    return { row, button: row.querySelector('[part="copy-button"]') as HTMLElement };
  }

  it('holds a per-row copy button hidden at rest', async () => {
    const { button } = await rootRow();
    expect(getComputedStyle(button).opacity).to.equal('0');
  });

  it('reveals a per-row copy button while the pointer rests on its row', async function () {
    if (window.matchMedia('(hover: none), (pointer: coarse)').matches) this.skip();
    const { row, button } = await rootRow();
    expect(getComputedStyle(button).opacity).to.equal('0');
    try {
      await resetMouse();
      await moveMouseTo(row);
      await waitUntil(
        () => getComputedStyle(button).opacity === '1',
        'row :hover never revealed the per-row copy button',
      );
    } finally {
      await resetMouse();
    }
  });

  it('reveals a per-row copy button while focus is anywhere inside its row', async () => {
    const { row, button } = await rootRow();
    expect(getComputedStyle(button).opacity).to.equal('0');
    // Focus a DIFFERENT control in the row -- the disclosure toggle -- so the reveal can only
    // come from the row's :focus-within arm, never from the button's own :focus-visible rule.
    const toggle = row.querySelector('[part="toggle"]') as HTMLElement;
    expect(toggle != null, 'expected a disclosure toggle in the document-element row').to.equal(true);
    toggle.focus();
    await waitUntil(
      () => getComputedStyle(button).opacity === '1',
      'row :focus-within never revealed the per-row copy button',
    );
  });

  it('leaves the toolbar copy button visible at rest -- it has no ancestor row', async () => {
    const el = (await fixture(
      html`<lr-xml-viewer .xml=${SIMPLE_XML} copyable></lr-xml-viewer>`,
    )) as LyraXmlViewer;
    await el.updateComplete;
    const toolbarButton = el.shadowRoot!.querySelector(
      '[part="toolbar"] [part="copy-button"]',
    ) as HTMLElement;
    expect(getComputedStyle(toolbarButton).opacity).to.equal('1');
  });
});

it('keeps the per-node copy button visible in coarse/no-hover mode instead of depending on a hover/focus gesture', async () => {
  const el = (await fixture(
    html`<lr-xml-viewer .xml=${SIMPLE_XML} copyable></lr-xml-viewer>`,
  )) as LyraXmlViewer;
  await el.updateComplete;
  const restore = forceCoarsePointer(el);
  try {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const button = el.shadowRoot!.querySelector('.row [part="copy-button"]') as HTMLElement;
    expect(getComputedStyle(button).opacity).to.equal('1');
  } finally {
    restore();
  }
});

describe('identity re-assignment', () => {
  it('does not re-parse identical xml text', async () => {
    const el = (await fixture(html`<lr-xml-viewer .xml=${SIMPLE_XML}></lr-xml-viewer>`)) as LyraXmlViewer;
    await el.updateComplete;
    const original = DOMParser.prototype.parseFromString;
    let parses = 0;
    DOMParser.prototype.parseFromString = function (this: DOMParser, ...args: Parameters<DOMParser['parseFromString']>): Document {
      parses++;
      return original.apply(this, args);
    };
    try {
      el.xml = SIMPLE_XML;
      await el.updateComplete;
      expect(parses).to.equal(0);
    } finally {
      DOMParser.prototype.parseFromString = original;
    }
  });
});

describe('DOM moves', () => {
  it('keeps a src-loaded document across a same-task move, and reloads after a genuine reconnect', async () => {
    let fetches = 0;
    const restore = stubFetch(async () => {
      fetches++;
      return textResponse(SIMPLE_XML);
    });
    const host = document.createElement('div');
    document.body.append(host);
    try {
      const el = (await fixture(html`<lr-xml-viewer src="https://example.test/a.xml"></lr-xml-viewer>`)) as LyraXmlViewer;
      await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="tag"]').length > 0);
      host.append(el); // a move: disconnect and reconnect within one task
      await twoFrames();
      expect(fetches).to.equal(1);
      expect(el.shadowRoot!.querySelectorAll('[part="tag"]').length).to.be.greaterThan(0);
      el.remove();
      await new Promise((resolve) => setTimeout(resolve, 0)); // a genuine disconnect
      host.append(el);
      await waitUntil(() => fetches === 2);
    } finally {
      host.remove();
      restore();
    }
  });
});

it('rejects a text node beyond the parsed XML depth ceiling and recovers on replacement', async () => {
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .strings=${{ xmlViewerTooManyNodes: 'XML depth limit reached' }}></lr-xml-viewer>`);
  const failed = oneEvent(el, 'lr-render-error');
  el.xml = '<node>'.repeat(256) + 'deep text' + '</node>'.repeat(256);
  await failed;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal('XML depth limit reached');
  expect(el.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(0);
  el.xml = '<root><item>recovered</item></root>';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  expect(await el.search('recovered')).to.equal(1);
});

it('retains an unmatched public search issued while a remote XML document is loading', async () => {
  let resolveResponse!: (response: Response) => void;
  let requested = false;
  const restore = stubFetch(() => { requested = true; return new Promise<Response>(resolve => { resolveResponse = resolve; }); });
  try {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer src="https://example.test/search.xml"></lr-xml-viewer>`);
    await waitUntil(() => requested);
    expect(await el.search('missing')).to.equal(0);
    const changed = oneEvent(el, 'lr-search-change');
    resolveResponse(new Response('<root><item>present</item></root>'));
    const event = await changed;
    await el.updateComplete;
    expect(event.detail).to.deep.include({ query: 'missing', matchCount: 0, activeIndex: -1 });
    expect(el.shadowRoot!.querySelectorAll('[data-active-match]').length).to.equal(0);
    expect(await el.search('present')).to.equal(1);
  } finally { restore(); }
});

it('keeps XML syntax left-to-right inside a right-to-left viewer', async () => {
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer dir="rtl" .xml=${'<root label="مرحبا">text</root>'}></lr-xml-viewer>`);
  const syntax = el.shadowRoot!.querySelector('[part="attribute"]')!.parentElement!;
  expect(getComputedStyle(syntax).direction).to.equal('ltr');
  expect(getComputedStyle(syntax).unicodeBidi).to.equal('isolate');
});

it('outlines a highlighted XML node in forced colors', async () => {
  await setForcedColors('active');
  try {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .xml=${'<root/>'}
      .highlights=${[{ id: 'root', anchor: { kind: 'node-path', path: [] } }]}></lr-xml-viewer>`);
    const row = el.shadowRoot!.querySelector('[part="node"][data-highlight]')!;
    expect(getComputedStyle(row).outlineStyle).to.equal('solid');
  } finally { await setForcedColors('none'); }
});

it('reports a clipboard failure once when its listener disconnects the viewer', async () => {
  const restore = stubClipboard(navigator, { writeText: async () => { throw new Error('denied'); } });
  try {
    const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .xml=${SIMPLE_XML} copyable></lr-xml-viewer>`);
    const first = oneEvent(el, 'lr-copy-error');
    let generic = 0;
    let details = 0;
    el.addEventListener('lr-error', () => generic++);
    el.addEventListener('lr-copy-error', () => { details++; el.remove(); });
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toolbar"] button')!.click();
    await first;
    expect(details).to.equal(1);
    expect(generic).to.equal(0);
  } finally { restore(); }
});

it('does not stringify a path per hidden element when loading and searching a wide document', async () => {
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer expand-depth="0"></lr-xml-viewer>`);
  const stringify = JSON.stringify;
  let paths = 0;
  JSON.stringify = new Proxy(stringify, {
    apply(target, receiver, args) {
      if (Array.isArray(args[0]) && args[0].length === 1 && typeof args[0][0] === 'number') paths++;
      return Reflect.apply(target, receiver, args);
    },
  });
  try {
    el.xml = `<root>${'<leaf/>'.repeat(400)}<needle/></root>`;
    await el.updateComplete;
    expect(paths).to.be.lessThan(10);
    const result = el.search('needle');
    expect(paths).to.be.lessThan(10);
    expect(await result).to.equal(1);
  } finally { JSON.stringify = stringify; }
});

it('keeps one disclosure name naming its XML element in both states', async () => {
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer expand-depth="0" .xml=${'<orders><order/></orders>'}></lr-xml-viewer>`);
  const toggle = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!;
  expect(toggle().getAttribute('aria-label')).to.equal('Toggle orders');
  expect(toggle().getAttribute('aria-expanded')).to.equal('false');
  toggle().click();
  await el.updateComplete;
  expect(toggle().getAttribute('aria-label')).to.equal('Toggle orders');
  expect(toggle().getAttribute('aria-expanded')).to.equal('true');
});

it('steps through matches in a capped viewer without scrolling the page or an outer scroller', async () => {
  const xml = `<root>${Array.from({ length: 80 }, (_, i) => `<item>${i === 70 ? 'needle' : 'hay'}</item>`).join('')}</root>`;
  const outer = await fixture<HTMLElement>(html`<div style="block-size: 300px; overflow: auto">
    <div style="block-size: 600px"></div>
    <lr-xml-viewer max-height="150px" .xml=${xml}></lr-xml-viewer>
    <div style="block-size: 600px"></div>
  </div>`);
  const el = outer.querySelector('lr-xml-viewer') as LyraXmlViewer;
  await el.updateComplete;
  await setReducedMotion('reduce');
  try {
    expect(await el.search('needle')).to.equal(1);
    await waitUntil(() => el.shadowRoot!.querySelector('[data-active-match]') !== null);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const scroller = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(scroller.scrollTop, 'the capped viewer revealed the match itself').to.be.greaterThan(0);
    expect(outer.scrollTop).to.equal(0);
  } finally {
    await setReducedMotion('no-preference');
  }
});

it('releases the rendered tree caches once the document is no longer loaded', async () => {
  type Caches = { treeMemo?: unknown; nodeElements: Map<string, Element>; attributeElements: Map<string, Element>; cursorElements: unknown[] };
  const el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .xml=${'<root a="1"><child/></root>'}></lr-xml-viewer>`);
  const caches = el as unknown as Caches;
  await el.scrollToAnchor({ kind: 'node-path', path: [0] });
  expect(caches.treeMemo !== undefined).to.equal(true);
  expect(caches.nodeElements.size).to.be.greaterThan(0);
  for (const next of ['<broken', undefined]) {
    el.xml = next;
    await el.updateComplete;
    expect(caches.treeMemo === undefined, String(next)).to.equal(true);
    expect(caches.nodeElements.size + caches.attributeElements.size, String(next)).to.equal(0);
    expect(caches.cursorElements.filter(Boolean).length, String(next)).to.equal(0);
    el.xml = '<root a="1"><child/></root>';
    await el.updateComplete;
  }
});

it('releases the parsed document to a tree source and on a genuine disconnect', async () => {
  type Memory = {
    treeMemo?: unknown; highlightDeps?: readonly unknown[]; renderedHighlights: Map<string, unknown>; nodeElements: Map<string, Element>;
    xmlState: { kind: string };
  };
  const highlights = [{ id: 'h', anchor: { kind: 'node-path' as const, path: [0] } }];
  const provider = { revision: 1, project: () => new Promise<never>(() => {}) };
  const originalFetch = window.fetch;
  let fetches = 0;
  window.fetch = (() => { fetches++; return Promise.resolve(new Response('<root><child/></root>')); }) as typeof fetch;
  const held = (el: LyraXmlViewer): boolean[] => {
    const memory = el as unknown as Memory;
    return [memory.treeMemo !== undefined, memory.highlightDeps !== undefined, memory.renderedHighlights.size > 0, memory.nodeElements.size > 0];
  };
  const rowHighlighted = (el: LyraXmlViewer): boolean => el.shadowRoot!.querySelector('[part="highlight-action"]') !== null;
  try {
    const remote = await fixture<LyraXmlViewer>(html`<lr-xml-viewer src="https://example.test/a.xml" .highlights=${highlights}></lr-xml-viewer>`);
    await waitUntil(() => rowHighlighted(remote), 'remote document renders');
    expect(held(remote)).to.deep.equal([true, true, true, true]);
    remote.treeSource = provider;
    await remote.updateComplete;
    // The provider rows keep their own highlight map, which holds nothing of the document.
    const [tree, deps, , nodes] = held(remote);
    expect([tree, deps, nodes], 'tree source takeover').to.deep.equal([false, false, false]);
    expect((remote as unknown as Memory).xmlState.kind).to.equal('idle');
    remote.treeSource = undefined;
    await waitUntil(() => rowHighlighted(remote), 'remote document loads again');
    expect(fetches).to.equal(2);

    const inline = await fixture<LyraXmlViewer>(html`<lr-xml-viewer .xml=${'<root><child/></root>'} .highlights=${highlights}></lr-xml-viewer>`);
    await waitUntil(() => rowHighlighted(inline), 'inline document renders');
    const parent = inline.parentElement!;
    inline.remove();
    await aTimeout(0);
    expect(held(inline), 'detached').to.deep.equal([false, false, false, false]);
    parent.append(inline);
    await inline.updateComplete;
    expect(rowHighlighted(inline), 'reconnected').to.equal(true);
    expect(held(inline), 'reconnected').to.deep.equal([true, true, true, true]);
    expect(await inline.scrollToAnchor({ kind: 'node-path', path: [0] })).to.equal(true);
  } finally {
    window.fetch = originalFetch;
  }
});

import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, aTimeout, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-diff-view.js';
import type { LyraDiffView } from '../../lr-diff-view.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { stubClipboard } from '../../../../test/clipboard.js';

expectLocaleFallback('ar', ['diffViewHiddenLines', 'diffViewLabel']);

it('contains hostile non-string text and language descriptors without rejecting its update', async () => {
  const hostileText = new Proxy({}, {
    get() {
      throw new Error('text must not be read');
    },
  });
  const hostileLanguages = new Proxy({}, {
    get() {
      throw new Error('language map must not be read');
    },
  });
  const el = (await fixture(html`<lr-diff-view .oldText=${'old'} .newText=${'new'}></lr-diff-view>`)) as LyraDiffView;
  const seam = el as unknown as {
    oldText: unknown;
    languages: unknown;
    language: unknown;
    loadHighlighterCore: () => Promise<unknown>;
  };
  let loads = 0;
  seam.loadHighlighterCore = () => {
    loads += 1;
    return Promise.resolve(null);
  };

  seam.oldText = hostileText;
  seam.languages = hostileLanguages;
  seam.language = 'text';
  let rejected = false;
  try {
    await el.updateComplete;
  } catch {
    rejected = true;
  }

  expect(rejected).to.equal(false);
  expect(el.shadowRoot!.textContent).to.contain('+ new');
  expect(loads).to.equal(0);
});

it('contains an optional highlighter-loader rejection and retains the plain diff', async () => {
  const el = (await fixture(html`<lr-diff-view .oldText=${'old'} .newText=${'new'}></lr-diff-view>`)) as LyraDiffView;
  const seam = el as unknown as {
    languages: unknown;
    language: unknown;
    loadHighlighterCore: () => Promise<unknown>;
  };
  seam.loadHighlighterCore = () => Promise.reject(new Error('optional loader failed'));
  seam.languages = { text: {} };
  seam.language = 'text';
  await el.updateComplete;
  await aTimeout(0);

  expect(el.shadowRoot!.textContent).to.contain('old');
  expect(el.shadowRoot!.textContent).to.contain('new');
});

it('bounds language descriptor projection before an enumerable hostile tail', async () => {
  const languageMap = Object.create(null) as Record<string, unknown>;
  languageMap['text'] = {};
  for (let index = 0; index < 30_000; index += 1) languageMap[`tail-${index}`] = {};
  languageMap['unreachable-tail'] = {};
  let descriptorReads = 0;
  let objectKeysCalls = 0;
  const originalDescriptor = Object.getOwnPropertyDescriptor;
  const originalKeys = Object.keys;
  Object.getOwnPropertyDescriptor = function <T>(value: T, key: PropertyKey) {
    if ((value as unknown) === languageMap) descriptorReads += 1;
    return originalDescriptor(value, key);
  };
  Object.keys = ((value: object): string[] => {
    if (value === languageMap) {
      objectKeysCalls += 1;
      throw new Error('language projection must not use Object.keys');
    }
    return originalKeys(value);
  }) as typeof Object.keys;
  const el = (await fixture(html`<lr-diff-view .oldText=${'old'} .newText=${'new'}></lr-diff-view>`)) as LyraDiffView;
  const seam = el as unknown as {
    languages: unknown;
    language: unknown;
    loadHighlighterCore: () => Promise<unknown>;
  };
  let loads = 0;
  seam.loadHighlighterCore = () => {
    loads += 1;
    return Promise.resolve(null);
  };

  try {
    seam.languages = languageMap;
    seam.language = 'text';
    await el.updateComplete;
    await aTimeout(0);
  } finally {
    Object.getOwnPropertyDescriptor = originalDescriptor;
    Object.keys = originalKeys;
  }

  expect(loads).to.equal(1);
  expect(objectKeysCalls).to.equal(0);
  expect(descriptorReads <= 10_000).to.equal(true);
});

it('retains a later language descriptor after a hostile proxy descriptor trap', async () => {
  let descriptorTrapReads = 0;
  const languages = new Proxy(
    {},
    {
      ownKeys: () => ['unsafe', 'text'],
      getOwnPropertyDescriptor(_target, key) {
        if (key === 'unsafe') {
          descriptorTrapReads += 1;
          throw new Error('unsafe language descriptor must not discard text');
        }
        return key === 'text'
          ? { value: {}, enumerable: true, configurable: true }
          : undefined;
      },
    },
  );
  const el = (await fixture(html`<lr-diff-view .oldText=${'old'} .newText=${'new'}></lr-diff-view>`)) as LyraDiffView;
  const seam = el as unknown as {
    languages: unknown;
    language: string;
    loadHighlighterCore: (value: Record<string, unknown>) => Promise<unknown>;
  };
  let loads = 0;
  seam.loadHighlighterCore = (value) => {
    loads += 1;
    expect(Object.hasOwn(value, 'text')).to.equal(true);
    return Promise.resolve(null);
  };
  seam.languages = languages;
  seam.language = 'text';
  let rejected = false;
  try {
    await el.updateComplete;
    await aTimeout(0);
  } catch {
    rejected = true;
  }

  expect(rejected).to.equal(false);
  expect(descriptorTrapReads).to.equal(1);
  expect(loads).to.equal(1);
});

it('does not let non-enumerable grammar names consume an admitted language slot', async () => {
  const languages = Object.create(null) as Record<string, unknown>;
  for (let index = 0; index < 5000; index += 1) {
    Object.defineProperty(languages, `hidden-${index}`, {
      value: {},
      enumerable: false,
      configurable: true,
    });
  }
  languages['text'] = {};
  const el = (await fixture(html`<lr-diff-view .oldText=${'old'} .newText=${'new'}></lr-diff-view>`)) as LyraDiffView;
  const seam = el as unknown as {
    languages: unknown;
    language: string;
    loadHighlighterCore: (value: Record<string, unknown>) => Promise<unknown>;
  };
  let loads = 0;
  seam.loadHighlighterCore = (value) => {
    loads += 1;
    expect(Object.hasOwn(value, 'text')).to.equal(true);
    expect(Object.hasOwn(value, 'hidden-0')).to.equal(false);
    return Promise.resolve(null);
  };
  seam.languages = languages;
  seam.language = 'text';
  await el.updateComplete;
  await aTimeout(0);

  expect(loads).to.equal(1);
});

describe('-bg custom properties and their deprecated -background aliases', () => {
  const oldText = ['a', 'ctx1', 'ctx2', 'ctx3', 'ctx4', 'ctx5', 'ctx6', 'z'].join('\n');
  const newText = ['A', 'ctx1', 'ctx2', 'ctx3', 'ctx4', 'ctx5', 'ctx6', 'Z'].join('\n');
  const tones = ['accent', 'success', 'warning', 'danger', 'neutral'] as const;
  const colorFor = (index: number): string => `rgb(${index + 1}, ${index + 2}, ${index + 3})`;
  const kinds = ['add', 'remove', 'fold'] as const;

  const declarations = (suffix: 'bg' | 'background', offset: number): string =>
    [
      ...kinds.map((kind, index) => `--lr-diff-view-${kind}-${suffix}: ${colorFor(index + offset)};`),
      ...tones.map((tone, index) => `--lr-diff-view-highlight-${tone}-${suffix}: ${colorFor(index + 10 + offset)};`),
    ].join(' ');

  const paints = async (style: string): Promise<Record<string, string>> => {
    const el = (await fixture(
      html`<lr-diff-view style=${style} .oldText=${oldText} .newText=${newText} .contextLines=${1}></lr-diff-view>`,
    )) as LyraDiffView;
    await el.updateComplete;
    const root = el.shadowRoot!;
    const background = (selector: string): string =>
      getComputedStyle(root.querySelector(selector) as HTMLElement).backgroundColor;
    const result: Record<string, string> = {
      add: background('[part="line"][data-type="add"]'),
      remove: background('[part="line"][data-type="remove"]'),
      fold: background('[part="line"][data-type="fold"]'),
    };
    for (const tone of tones) {
      el.highlights = [{ id: tone, anchor: { kind: 'line-range', start: 0 }, tone }];
      await el.updateComplete;
      result[tone] = background(`[part="line"][data-highlight="${tone}"]`);
    }
    return result;
  };

  const expected = (offset: number): Record<string, string> => ({
    ...Object.fromEntries(kinds.map((kind, index) => [kind, colorFor(index + offset)])),
    ...Object.fromEntries(tones.map((tone, index) => [tone, colorFor(index + 10 + offset)])),
  });

  it('paints every line and highlight tone from the canonical -bg properties', async () => {
    expect(await paints(declarations('bg', 0))).to.deep.equal(expected(0));
  });

  it('ignores the retired -background spellings while retaining the canonical paint baseline', async () => {
    expect(await paints(declarations('background', 50))).to.deep.equal(await paints(''));
    expect(await paints(declarations('bg', 0))).to.deep.equal(expected(0));
  });

  it('lets the canonical -bg property win when both spellings are set', async () => {
    expect(await paints(`${declarations('background', 50)} ${declarations('bg', 0)}`)).to.deep.equal(expected(0));
  });
});

it('recomputes an active search when its inherited locale changes', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div lang="en"><lr-diff-view .strings=${{ viewerSearchNoMatches: 'No matching lines', diffViewLabel: 'Changes' }} .newText=${'I'}></lr-diff-view></div>`);
  const el = wrapper.querySelector('lr-diff-view') as LyraDiffView;
  await el.updateComplete;
  expect(await el.search('i')).to.equal(1);
  const changes: number[] = [];
  el.addEventListener('lr-search-change', (event) => changes.push(event.detail.matchCount));
  wrapper.lang = 'tr';
  await waitUntil(() => changes.includes(0));
  expect(el.shadowRoot!.querySelectorAll('[data-match]').length).to.equal(0);
});

it('contains a synchronous optional highlighter failure and retains the plain diff', async () => {
  const el = await fixture<LyraDiffView>(html`<lr-diff-view .oldText=${'before'} .newText=${'after'}></lr-diff-view>`);
  const loader = el as unknown as { loadHighlighterCore: () => Promise<never> };
  loader.loadHighlighterCore = (): never => { throw new Error('loader unavailable'); };
  el.languages = { text: { name: 'text', scopeName: 'source.text', patterns: [] } };
  el.language = 'text';
  await el.updateComplete;
  expect(el.shadowRoot!.textContent).to.contain('- before');
  expect(el.shadowRoot!.textContent).to.contain('+ after');
});

it('removes the copied confirmation after its real timeout while retaining the copy action', async () => {
  const restore = stubClipboard(navigator, { writeText: async () => {} });
  try {
    const el = await fixture<LyraDiffView>(html`<lr-diff-view copyable .newText=${'after'}></lr-diff-view>`);
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
    const copied = oneEvent(el, 'lr-copy');
    button.click();
    await copied;
    await el.updateComplete;
    expect(button.textContent).to.contain('Copied');
    await waitUntil(() => !button.textContent?.includes('Copied'), 'confirmation expires', { timeout: 2500 });
    expect(button.textContent).to.contain('Copy');
  } finally {
    restore();
  }
});

it('retains a plain diff when language name discovery throws', async () => {
  const el = await fixture<LyraDiffView>(html`<lr-diff-view .newText=${'visible'} language="text"></lr-diff-view>`);
  const languages = new Proxy({}, {
    ownKeys(): never { throw new Error('grammar names unavailable'); },
  });
  el.languages = languages;
  await el.updateComplete;
  expect(el.shadowRoot!.textContent).to.contain('+ visible');
});

it('does not search diff operations rejected by the render ceiling', async () => {
  const el = await fixture<LyraDiffView>(html`<lr-diff-view .maxLines=${20_000} .newText=${Array(10_001).fill('hit').join('\n')}></lr-diff-view>`);
  let detail: { matchCount: number; matchCountExact: boolean } | undefined;
  el.addEventListener('lr-search-change', (event) => { detail = event.detail; });
  expect(await el.search('hit')).to.equal(0);
  expect(detail?.matchCount).to.equal(0);
  expect(detail?.matchCountExact).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('[data-active-match]').length).to.equal(0);
  expect(Boolean(el.shadowRoot!.querySelector('[part="limit"]'))).to.equal(true);
});

let lazyDiffFailureRun = 0;

it('keeps a readable diff after a public lazy grammar rejects and highlights a supported replacement', async function () {
  this.timeout(20000);
  const name = `diff-recovery-${++lazyDiffFailureRun}`;
  const unavailable = `${name}-unavailable`;
  const grammar = { name, scopeName: `source.${name}`, patterns: [{ match: 'new', name: 'keyword.control' }] };
  let calls = 0;
  const warningKey = 'lyra-shiki-lazy-language-source-failed';
  const warningSet = (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings;
  const wasIssued = warningSet?.has(warningKey) ?? false;
  warningSet?.delete(warningKey);
  const originalWarn = console.warn;
  const warnings: string[] = [];
  console.warn = (...args: unknown[]) => {
    if (String(args[0]).includes('could not load a lazy `languages` grammar loader')) warnings.push(String(args[0]));
    else originalWarn(...args);
  };
  try {
    const el = await fixture<LyraDiffView>(html`<lr-diff-view
      .oldText=${'old'} .newText=${'new'} .language=${unavailable}
      .languages=${{ [name]: grammar }}
      .languageLoaders=${{ [unavailable]: () => { calls++; return Promise.reject(new Error('grammar unavailable')); } }}
    ></lr-diff-view>`);
    await waitUntil(() => warnings.length === 1, 'the real lazy grammar failure completed', { timeout: 8000 });
    await el.updateComplete;
    expect(calls).to.equal(1);
    const removed = el.shadowRoot!.querySelector('[part="line"][data-type="remove"]')!;
    const added = el.shadowRoot!.querySelector('[part="line"][data-type="add"]')!;
    expect(removed.textContent).to.include('old');
    expect(added.textContent).to.include('new');
    expect(added.querySelectorAll('span[style]').length).to.equal(0);
    el.language = name;
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="line"][data-type="add"] span[style]') !== null,
      'the supported replacement grammar paints the actual changed line', { timeout: 8000 });
    expect(el.shadowRoot!.querySelector('[part="line"][data-type="add"]')!.textContent).to.include('new');
    expect(calls).to.equal(1);
    expect(warnings.length).to.equal(1);
  } finally {
    console.warn = originalWarn;
    const currentWarnings = (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings;
    if (wasIssued) currentWarnings?.add(warningKey);
    else currentWarnings?.delete(warningKey);
  }
});

it('reports an inexact search when admitted Unicode text exceeds the folding work budget, then recovers', async () => {
  const text = '\u0130'.repeat(800_001);
  const el = await fixture<LyraDiffView>(html`<lr-diff-view .newText=${text}></lr-diff-view>`);
  let detail: { matchCount: number; matchCountExact: boolean } | undefined;
  el.addEventListener('lr-search-change', event => { detail = event.detail; });
  expect(Boolean(el.shadowRoot!.querySelector('[part="limit"]'))).to.equal(false);
  expect(await el.search('i')).to.equal(0);
  expect(detail?.matchCount).to.equal(0);
  expect(detail?.matchCountExact).to.equal(false);
  expect(el.shadowRoot!.querySelectorAll('[data-active-match]').length).to.equal(0);

  el.newText = '\u0130';
  await el.updateComplete;
  expect(await el.search('i')).to.equal(1);
  expect(detail?.matchCount).to.equal(1);
  expect(detail?.matchCountExact).to.equal(true);
});

it('reflects the opt-in copyable attribute and toggles the copy button', async () => {
  const el = await fixture<LyraDiffView>(html`<lr-diff-view></lr-diff-view>`);
  for (const enabled of [false, true, false]) {
    el.copyable = enabled;
    await el.updateComplete;
    expect(el.hasAttribute('copyable')).to.equal(enabled);
    expect(Boolean(el.shadowRoot!.querySelector('[part="copy-button"]'))).to.equal(enabled);
  }
  el.setAttribute('copyable', '');
  await el.updateComplete;
  expect(el.copyable).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="copy-button"]') !== null).to.equal(true);
  el.copyable = false;
  await el.updateComplete;
  expect(el.hasAttribute('copyable')).to.equal(false);
  expect(el.shadowRoot!.querySelector('[part="copy-button"]') === null).to.equal(true);
});

it('applies the action hover and pressed colors to the rendered buttons', async () => {
  const el = await fixture<HTMLElement>(html`<lr-diff-view copyable .newText=${'new'} .highlights=${[{ id: 'item', anchor: { kind: 'line-range', start: 0 } }]}></lr-diff-view>`);
  el.style.setProperty('--lr-transition-interactive', 'none');
  try {
    for (const [part, token] of [['copy-button', 'copy'], ['line-highlight-action', 'highlight-action']] as const) {
      const prefix = `--lr-diff-view-${token}`;
      el.style.setProperty(`${prefix}-hover-bg`, 'rgb(11, 22, 33)');
      el.style.setProperty(`${prefix}-active-bg`, 'rgb(44, 55, 66)');
      el.style.setProperty(`${prefix}-hover-color`, 'rgb(77, 88, 99)');
      el.style.setProperty(`${prefix}-active-color`, 'rgb(99, 88, 77)');
      const button = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
      await hoverUntilMatched(button, part);
      await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(11, 22, 33)' &&
        getComputedStyle(button).color === 'rgb(77, 88, 99)', part);
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(44, 55, 66)' &&
        getComputedStyle(button).color === 'rgb(99, 88, 77)', part);
      await resetMouse();
    }
  } finally {
    await resetMouse();
  }
});

it('reuses the rendered diff rows when only copy chrome changes', async () => {
  const el = await fixture<LyraDiffView>(html`<lr-diff-view .oldText=${'a'} .newText=${'b'} layout="split"></lr-diff-view>`);
  const seam = el as unknown as { computeFolds(): unknown };
  const folds = seam.computeFolds.bind(el);
  let calls = 0;
  seam.computeFolds = () => { calls++; return folds(); };
  el.copyable = true;
  await el.updateComplete;
  expect(calls).to.equal(0);
  expect(el.shadowRoot!.querySelectorAll('[part=line]').length).to.equal(2);
  el.oldText = 'changed';
  await el.updateComplete;
  expect(el.shadowRoot!.textContent).to.include('changed');
});

it('reports a clipboard failure once, as lr-copy-error', async () => {
  const el = await fixture<LyraDiffView>(html`<lr-diff-view copyable .newText=${'new'}></lr-diff-view>`);
  const restore = stubClipboard(navigator, undefined);
  try {
    const events: string[] = [];
    el.addEventListener('lr-error', () => events.push('error'));
    el.addEventListener('lr-copy-error', () => events.push('copy-error'));
    const failed = oneEvent(el, 'lr-copy-error');
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part=copy-button]')!.click();
    await failed;
    expect(events).to.deep.equal(['copy-error']);
  } finally {
    restore();
  }
});

it('leaves the surrounding scroll position intact when the whole diff is visible in its own body', async () => {
  const outer = await fixture<HTMLDivElement>(html`<div style="height:50px;overflow:auto">
    <div style="height:220px"></div><lr-diff-view .newText=${'needle'}></lr-diff-view></div>`);
  const viewer = outer.querySelector<LyraDiffView>('lr-diff-view')!;
  expect(await viewer.scrollToAnchor({ kind: 'line-range', start: 0 })).to.equal(true);
  expect(outer.scrollTop).to.equal(0);
});

it('renders max-height without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraDiffView;
  const writes = await recordInlineStyleWrites(async () => {
    el = (await fixture(
      html`<lr-diff-view max-height="12rem" .oldText=${'a'} .newText=${'b'}></lr-diff-view>`,
    )) as LyraDiffView;
    await el.updateComplete;
    el.maxHeight = '10rem';
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  expect(base.style.getPropertyValue('--lr-diff-view-max-height')).to.equal('10rem');
});

it('handles hostile or revoked anchors without throwing and aligns non-integer end values across highlights and anchors', async () => {
  const revocable = Proxy.revocable({ kind: 'line-range', start: 0 }, {});
  let startGetterCalls = 0;
  let endGetterCalls = 0;
  const hostileStart: Record<string, unknown> = { kind: 'line-range' };
  Object.defineProperty(hostileStart, 'start', {
    enumerable: true,
    get() {
      startGetterCalls += 1;
      throw new Error('anchor start getter must not run');
    },
  });
  const hostileEnd: Record<string, unknown> = { kind: 'line-range', start: 0 };
  Object.defineProperty(hostileEnd, 'end', {
    enumerable: true,
    get() {
      endGetterCalls += 1;
      throw new Error('anchor end getter must not run');
    },
  });

  const el = await fixture<LyraDiffView>(html`<lr-diff-view .oldText=${'a\nb\nc'} .newText=${'a\nb\nd'}></lr-diff-view>`);
  (el as unknown as { anchorTimeoutMs: number }).anchorTimeoutMs = 20;
  (el as unknown as { anchorRetryIntervalMs: number }).anchorRetryIntervalMs = 5;

  el.highlights = [
    { id: 'revoked', anchor: revocable.proxy as never },
    { id: 'hostile-start', anchor: hostileStart as never },
    { id: 'hostile-end', anchor: hostileEnd as never },
    { id: 'nan-end', anchor: { kind: 'line-range', start: 1, end: Number.NaN } },
    { id: 'float-end', anchor: { kind: 'line-range', start: 2, end: 3.5 } },
  ];
  revocable.revoke();
  await el.updateComplete;

  expect(startGetterCalls).to.equal(0);
  expect(endGetterCalls).to.equal(0);
  expect(el.shadowRoot!.querySelector('[data-op-index="0"]')?.hasAttribute('data-highlight')).to.equal(true);
  expect(el.shadowRoot!.querySelector('[data-op-index="1"]')?.hasAttribute('data-highlight')).to.equal(true);
  expect(el.shadowRoot!.querySelector('[data-op-index="2"]')?.hasAttribute('data-highlight')).to.equal(true);
  expect(el.shadowRoot!.querySelector('[data-op-index="3"]')?.hasAttribute('data-highlight')).to.equal(false);

  expect(await el.scrollToAnchor(revocable.proxy as never)).to.equal(false);
  expect(await el.scrollToAnchor(hostileStart as never)).to.equal(false);
  expect(await el.scrollToAnchor({ kind: 'line-range', start: 1, end: Number.NaN })).to.equal(true);
  expect(startGetterCalls).to.equal(0);
  expect(endGetterCalls).to.equal(0);
});

it('renders a leading fold marker in both split columns when contextLines is 0', async () => {
  const oldText = ['x1', 'x2', 'x3', 'a'].join('\n');
  const newText = ['x1', 'x2', 'x3', 'A'].join('\n');
  const el = await fixture<LyraDiffView>(html`
    <lr-diff-view layout="split" .oldText=${oldText} .newText=${newText} .contextLines=${0}></lr-diff-view>
  `);
  for (const [side, expectedChange] of [['old', 'remove'], ['new', 'add']] as const) {
    const lines = [...el.shadowRoot!.querySelectorAll(`[part="side"][data-side="${side}"] [part="line"]`)];
    expect(lines.map((line) => line.getAttribute('data-type'))).to.deep.equal(['fold', expectedChange]);
    expect(lines[0]!.textContent!.trim()).to.equal('3 unchanged lines');
  }
});

it('draws forced-colors highlight outlines and action hover/active indicators', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <lr-diff-view
        .oldText=${'a\nb'}
        .newText=${'a\nc'}
        .highlights=${[
          { id: 'h1', anchor: { kind: 'line-range', start: 0 } },
          { id: 'h2', anchor: { kind: 'line-range', start: 1 } },
        ]}
        active-highlight-id="h2"
        style="--lr-transition-interactive: none"
      ></lr-diff-view>
    </div>
  `);
  const el = wrapper.querySelector<LyraDiffView>('lr-diff-view')!;
  const probe = document.createElement('div');
  probe.style.backgroundColor = 'Highlight';
  probe.style.color = 'HighlightText';
  probe.style.outlineColor = 'CanvasText';
  wrapper.append(probe);
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const highlightColor = getComputedStyle(probe).backgroundColor;
    const highlightText = getComputedStyle(probe).color;
    const canvasText = getComputedStyle(probe).outlineColor;

    const inactiveLine = el.shadowRoot!.querySelector<HTMLElement>('[data-op-index="0"]')!;
    const activeLine = el.shadowRoot!.querySelector<HTMLElement>('[data-op-index="1"]')!;
    const inactiveStyle = getComputedStyle(inactiveLine);
    const activeStyle = getComputedStyle(activeLine);
    expect(inactiveStyle.outlineStyle).to.equal('solid');
    expect(inactiveStyle.outlineColor).to.equal(highlightColor);
    expect(parseFloat(inactiveStyle.outlineOffset) < 0).to.equal(true);
    expect(activeStyle.outlineStyle).to.equal('solid');
    expect(activeStyle.outlineColor).to.equal(canvasText);

    const action = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="line-highlight-action"]')!;
    await hoverUntilMatched(action, 'highlight action forced-colors hover');
    await waitUntil(
      () =>
        getComputedStyle(action).backgroundColor === highlightColor &&
        getComputedStyle(action).color === highlightText &&
        getComputedStyle(action).outlineStyle === 'solid',
      'highlight action forced-colors hover',
    );
    await sendMouse({ type: 'down' });
    await waitUntil(
      () => getComputedStyle(action).outlineStyle === 'double',
      'highlight action forced-colors active',
    );
  } finally {
    await resetMouse();
    probe.remove();
    await setForcedColors('none');
  }
});

it('renders no template whitespace under inherited white-space: pre', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="white-space: pre">
      <lr-diff-view
        copyable
        .oldText=${'x1\nx2\na'}
        .newText=${'x1\nx2\nb'}
        .contextLines=${0}
        .highlights=${[{ id: 'h1', anchor: { kind: 'line-range', start: 2 } }]}
      ></lr-diff-view>
    </div>
  `);
  const el = wrapper.querySelector<LyraDiffView>('lr-diff-view')!;
  expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);

  el.layout = 'split';
  await el.updateComplete;
  expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);

  el.maxLines = 1;
  await el.updateComplete;
  expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
});

it('treats a non-string search query as empty', async () => {
  const el = await fixture<LyraDiffView>(html`<lr-diff-view .oldText=${'null 42 undefined'} .newText=${'null 42 undefined b'}></lr-diff-view>`);
  const queries: unknown[] = [];
  el.addEventListener('lr-search-change', (event) => queries.push((event as CustomEvent<{ query: unknown }>).detail.query));
  for (const query of [null, undefined, 42]) expect(await el.search(query as unknown as string), String(query)).to.equal(0);
  expect(queries.every((query) => query === ''), JSON.stringify(queries)).to.equal(true);
});

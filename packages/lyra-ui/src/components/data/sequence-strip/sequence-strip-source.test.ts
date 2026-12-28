import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { twoFrames } from '../../../../test/frames.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import '../../lr-sequence-strip.js';
import '../../../translations/fr/data.js';
import '../../../translations/fr/shared.js';
import type { LyraSequenceStrip, SequenceStripItem } from './sequence-strip.class.js';
import { sequenceItem, sequenceSnapshot, type LyraSequenceSource } from './sequence-strip-source.js';

expectLocaleFallback('fr', ['sequenceStripCellKeyboardHelp']);

const item = (index: number): SequenceStripItem => ({ id: `item-${index}`, categoryId: 'a', label: `Item ${index}`, marker: index === 999999 });
const source = (): LyraSequenceSource<SequenceStripItem> => ({ revision: 1, length: 1000000,
  getItem: index => item(index), findIndex: id => Number(id.slice(5)),
  summarize: () => [{ startIndex: 0, endIndex: 1000000, categoryCounts: { a: 1000000 }, markerCount: 1, enabledCount: 1000000 }],
});
describe('sequence complete source', () => {
  it('acquires its source live region only when a source is assigned', async () => {
    const sink = () => document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`) !== null;
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .items=${[item(0)]}></lr-sequence-strip>`);
    expect(sink()).to.equal(false);
    el.source = source();
    await waitUntil(sink);
    await waitUntil(() => el.shadowRoot!.querySelector('[data-range-end]') !== null);
    el.source = null;
    await el.updateComplete;
    expect(sink()).to.equal(false);
  });

  it('represents the full range and resolves the final exact item', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .strings=${{ sequenceStripSourceItemLabel: '{label}, item {index} of {total}' }} .source=${source()}></lr-sequence-strip>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[data-range-end]')?.getAttribute('data-range-end') === '999999');
    expect(await el.revealSourceItem(999999)).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="source-exact"]')!.textContent).to.include('Item 999999');
  });
});

const ready = async (el: LyraSequenceStrip) => { await el.updateComplete; await waitUntil(() => !!el.shadowRoot!.querySelector('[data-range-start]')); await el.updateComplete; };
const smallSource = (): LyraSequenceSource<SequenceStripItem> => ({ revision: 1, length: 3,
  getItem: index => ({ id: `id-${index}`, categoryId: 'a', label: `Exact ${index}`, disabled: index === 1 }),
  findIndex: id => Number(id.slice(3)),
  summarize: () => [{ startIndex: 0, endIndex: 3, categoryCounts: { a: 3 }, markerCount: 0, enabledCount: 2 }],
});

it('retires a reveal requested before the first update when its source is replaced', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-sequence-strip');
  const initial = smallSource();
  const reads: number[] = [];
  initial.getItem = (index) => { reads.push(index); return item(index); };
  el.source = initial;
  wrapper.append(el);
  const reveal = el.revealSourceItem(2);
  el.source = smallSource();

  expect(await reveal).to.equal(false);
  await ready(el);
  expect(reads).to.deep.equal([]);
  expect(await el.revealSourceItem(1)).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="source-exact"]')!.textContent).to.contain('Exact 1');
});

it('leaves modified exact navigation and range activation keys to the browser', async () => {
  const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${smallSource()}></lr-sequence-strip>`);
  await ready(el);
  await el.revealSourceItem(0);
  const exact = el.shadowRoot!.querySelector('[part="source-exact"]')!;
  const range = el.shadowRoot!.querySelector('[part="cell"]')!;
  let activations = 0;
  el.addEventListener('lr-item-activate', () => { activations += 1; });
  const shortcut = new KeyboardEvent('keydown', { key: 'End', altKey: true, bubbles: true, cancelable: true });
  const activation = new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true });
  exact.dispatchEvent(shortcut);
  range.dispatchEvent(activation);
  expect(shortcut.defaultPrevented).to.equal(false);
  expect(activation.defaultPrevented).to.equal(false);
  await twoFrames();
  expect(exact.textContent).to.contain('Exact 0');
  expect(activations).to.equal(0);
});

describe('sequence source admission and actions', () => {
  for (const invalid of ['gap', 'overlap', 'count', 'unsafe', 'marker', 'enabled', 'accessor', 'budget', 'category-budget', 'category-text']) {
    it(`rejects ${invalid} summary without legacy fallback`, async () => {
      let getterReads = 0;
      const input = smallSource();
      input.summarize = () => {
        const ranges = [{ startIndex: 0, endIndex: 3, categoryCounts: { a: 3 } as Record<string, number>, markerCount: 0, enabledCount: 2 }];
        if (invalid === 'gap') ranges[0]!.startIndex = 1;
        if (invalid === 'overlap') ranges.push(ranges[0]!);
        if (invalid === 'count') ranges[0]!.categoryCounts = { a: 2 };
        if (invalid === 'unsafe') ranges[0]!.endIndex = Number.MAX_SAFE_INTEGER + 1;
        if (invalid === 'marker') ranges[0]!.markerCount = 4;
        if (invalid === 'enabled') ranges[0]!.enabledCount = 4;
        if (invalid === 'accessor') Object.defineProperty(ranges[0], 'markerCount', { get() { getterReads++; return 0; } });
        if (invalid === 'budget') return new Array(201);
        if (invalid === 'category-budget') ranges[0]!.categoryCounts = Object.fromEntries(Array.from({ length: 201 }, (_, index) => [String(index), 1]));
        if (invalid === 'category-text') ranges[0]!.categoryCounts = { ['x'.repeat(1025)]: 3 };
        return ranges;
      };
      const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${input} .items=${[{ id: 'legacy', categoryId: 'a', label: 'Legacy' }]}></lr-sequence-strip>`);
      await waitUntil(() => !!el.shadowRoot!.querySelector('[part="source-retry"]'));
      expect(el.shadowRoot!.querySelectorAll('[part="cell"]').length).to.equal(0);
      expect(getterReads).to.equal(0);
    });
  }

  it('keeps exact disabled items inspectable without activation and uses original IDs', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${smallSource()}></lr-sequence-strip>`);
    await ready(el); const events: unknown[] = [];
    el.addEventListener('lr-item-activate', event => events.push((event as CustomEvent).detail));
    expect(await el.revealSourceItem('id-1')).to.equal(true);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="source-exact"]')!.click();
    expect(events.length).to.equal(0);
    expect(await el.revealSourceItem(2)).to.equal(true);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="source-exact"]')!.click();
    expect(events).to.deep.equal([{ index: 2, id: 'id-2', item: { id: 'id-2', categoryId: 'a', label: 'Exact 2', disabled: false } }]);
    expect(el.selectedIndex).to.equal(-1);
  });

  it('activates a range first item rather than its previously inspected final item', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${smallSource()}></lr-sequence-strip>`);
    await ready(el); await el.revealSourceItem(2); const indices: number[] = [];
    el.addEventListener('lr-item-activate', event => indices.push((event as CustomEvent<{ index: number }>).detail.index));
    el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!.click();
    await waitUntil(() => indices.length === 1); expect(indices).to.deep.equal([0]);
  });

  it('fails a mismatched ID lookup and malformed exact item without activation', async () => {
    const input = smallSource(); input.findIndex = () => 0;
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${input}></lr-sequence-strip>`);
    await ready(el); expect(await el.revealSourceItem('wrong')).to.equal(false);
    let reads = 0;
    input.getItem = () => Object.defineProperty({ id: 'id-0', categoryId: 'a' }, 'label', { get() { reads++; return 'unsafe'; } });
    el.source = input; await ready(el);
    expect(await el.revealSourceItem(0)).to.equal(false); expect(reads).to.equal(0);
  });

  it('clears source precedence on null and undefined and rejects other invalid values', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${smallSource()} .items=${[{ id: 'legacy', categoryId: 'a', label: 'Legacy' }]}></lr-sequence-strip>`);
    await ready(el); el.source = null; await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="cell"]')!.getAttribute('data-item-id')).to.equal('legacy');
    el.source = {} as LyraSequenceSource<SequenceStripItem>; await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="source-retry"]').length).to.equal(1);
    el.source = undefined as unknown as null; await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="cell"]')!.getAttribute('data-item-id')).to.equal('legacy');
  });
});

describe('sequence source authority', () => {
  it('retains one physical exact permit and only the latest ignored-abort intent', async () => {
    const input = smallSource(); const reads: number[] = []; const releases: (() => void)[] = [];
    let active = 0; let peak = 0;
    input.getItem = index => new Promise(resolve => {
      reads.push(index); active++; peak = Math.max(peak, active);
      releases.push(() => { active--; resolve({ id: `id-${index}`, categoryId: 'a', label: `Exact ${index}` }); });
    });
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${input}></lr-sequence-strip>`); await ready(el);
    const first = el.revealSourceItem(0); await waitUntil(() => releases.length === 1);
    const middle = el.revealSourceItem(1); const last = el.revealSourceItem(2);
    expect(await first).to.equal(false); expect(await middle).to.equal(false);
    releases.shift()!(); await waitUntil(() => reads.length === 2); expect(reads).to.deep.equal([0, 2]);
    releases.shift()!(); expect(await last).to.equal(true); expect(peak).to.equal(1);
  });

  it('revokes stale exact and overview controls immediately on provider replacement', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${smallSource()}></lr-sequence-strip>`); await ready(el);
    await el.revealSourceItem(0);
    const exact = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="source-exact"]')!;
    const range = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!;
    let events = 0; el.addEventListener('lr-item-activate', () => events++);
    el.source = smallSource(); exact.click(); range.click(); await ready(el);
    expect(events).to.equal(0);
  });

  it('does not invoke a provider method returned by a getter that replaced its source', async () => {
    const input = smallSource(); let methodReads = 0; let staleCalls = 0;
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip></lr-sequence-strip>`);
    Object.defineProperty(input, 'getItem', { get() {
      methodReads++;
      if (methodReads > 1) el.source = smallSource();
      return () => { staleCalls++; return { id: 'bad', categoryId: 'a' }; };
    } });
    el.source = input; await ready(el);
    expect(await el.revealSourceItem(0)).to.equal(false); await ready(el); expect(staleCalls).to.equal(0);
  });

  it('preserves the newest exact request issued by an abort listener', async () => {
    const input = smallSource(); const reads: number[] = []; let release!: () => void;
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip></lr-sequence-strip>`);
    let newest: Promise<boolean> | undefined;
    input.getItem = (index, request) => {
      reads.push(index);
      if (index === 0) return new Promise(resolve => {
        release = () => resolve({ id: 'id-0', categoryId: 'a' });
        request.signal.addEventListener('abort', () => { newest = el.revealSourceItem(2); }, { once: true });
      });
      return { id: `id-${index}`, categoryId: 'a' };
    };
    el.source = input; await ready(el);
    const old = el.revealSourceItem(0); await waitUntil(() => !!release);
    const superseded = el.revealSourceItem(1); expect(await old).to.equal(false);
    release(); await waitUntil(() => reads.length === 2);
    expect(reads).to.deep.equal([0, 2]); expect(await superseded).to.equal(false); expect(await newest!).to.equal(true);
  });

  for (const lifecycle of ['reconnect', 'adoption', 'locale']) {
    it(`accepts only the current summary after ${lifecycle}`, async () => {
      const input = smallSource(); const replies: ((value: readonly import('./sequence-strip-source.js').LyraSequenceRangeSummary[]) => void)[] = [];
      input.summarize = () => new Promise(resolve => replies.push(resolve));
      const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${input}></lr-sequence-strip>`);
      await waitUntil(() => replies.length === 1);
      let frame: HTMLIFrameElement | undefined;
      try {
        if (lifecycle === 'reconnect') { const parent = el.parentNode!; el.remove(); parent.appendChild(el); }
        else if (lifecycle === 'adoption') { frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`); frame.contentDocument!.adoptNode(el); frame.contentDocument!.body.appendChild(el); }
        else { el.locale = 'fr'; await el.updateComplete; }
        replies[0]!([{ startIndex: 0, endIndex: 3, categoryCounts: { obsolete: 3 }, markerCount: 0, enabledCount: 3 }]);
        await waitUntil(() => replies.length === 2);
        expect(el.shadowRoot!.querySelectorAll('[part="cell"]').length).to.equal(0);
        replies[1]!([{ startIndex: 0, endIndex: 3, categoryCounts: { a: 3 }, markerCount: 1, enabledCount: 3 }]);
        await ready(el); expect(el.shadowRoot!.querySelectorAll('[part="marker"]').length).to.equal(1);
        expect(replies.length).to.equal(2);
      } finally { if (frame) { el.remove(); frame.remove(); } }
    });
  }
});

describe('sequence exact navigation and focus', () => {
  it('starts the overview tab stop on an enabled range', async () => {
    const input = smallSource(); input.summarize = () => [
      { startIndex: 0, endIndex: 1, categoryCounts: { a: 1 }, markerCount: 0, enabledCount: 0 },
      { startIndex: 1, endIndex: 3, categoryCounts: { a: 2 }, markerCount: 0, enabledCount: 2 },
    ];
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${input}></lr-sequence-strip>`); await ready(el);
    expect(el.shadowRoot!.querySelector('[part="cell"][tabindex="0"]')!.getAttribute('data-index')).to.equal('1');
  });

  it('does not steal focus after it moves outside during exact resolution', async () => {
    const input = smallSource(); let release!: (value: SequenceStripItem) => void;
    input.getItem = () => new Promise(resolve => { release = resolve; });
    const wrapper = await fixture<HTMLDivElement>(html`<div><button id="before">Before</button><lr-sequence-strip .source=${input}></lr-sequence-strip><button id="after">After</button></div>`);
    const el = wrapper.querySelector<LyraSequenceStrip>('lr-sequence-strip')!; await ready(el);
    await focusByKeyboard(wrapper.querySelector<HTMLButtonElement>('#before')!);
    const pending = el.revealSourceItem(2); await waitUntil(() => !!release);
    await focusByKeyboard(wrapper.querySelector<HTMLButtonElement>('#after')!);
    release({ id: 'id-2', categoryId: 'a' }); expect(await pending).to.equal(true);
    expect(document.activeElement?.id).to.equal('after');
  });
});

describe('sequence source refresh and localization', () => {
  it('uses bound English messages and instance overrides without requerying for paints', async () => {
    const input = smallSource(); let summaries = 0; const summarize = input.summarize;
    input.summarize = request => { summaries++; return summarize(request); };
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${input}></lr-sequence-strip>`); await ready(el);
    expect(el.shadowRoot!.querySelector('[part="source-exact"]')!.textContent).to.include('Sequence item unavailable.');
    await el.revealSourceItem(2);
    expect(el.shadowRoot!.querySelector('[part="source-exact"]')!.textContent).to.include('Exact 2, item 3 of 3');
    el.strings = { sequenceStripSourceItemLabel: '{index}/{total}: {label}' }; await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="source-exact"]')!.textContent).to.include('3/3: Exact 2');
    expect(summaries).to.equal(1);
    el.source = input; await ready(el); expect(summaries).to.equal(2);
    el.requestUpdate(); el.requestUpdate('strings'); await ready(el); expect(summaries).to.equal(3);
  });

  it('maps controlled selection and source ties without emitting activation', async () => {
    const input = smallSource(); input.summarize = () => [{ startIndex: 0, endIndex: 3, categoryCounts: { a: 1, b: 1, c: 1 }, markerCount: 0, enabledCount: 3 }];
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${input} .categories=${[{ id: 'b', color: 'rgb(1, 2, 3)', label: 'Preferred' }]}></lr-sequence-strip>`); await ready(el);
    let events = 0; el.addEventListener('lr-item-activate', () => events++);
    el.selectedIndex = 2; await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="source-exact"]')!.textContent!.includes('Exact 2'));
    expect(el.shadowRoot!.querySelector('[part="cell"]')!.getAttribute('aria-current')).to.equal('true');
    expect(el.shadowRoot!.querySelector('[part="cell"]')!.getAttribute('aria-label')).to.include('Preferred');
    expect(events).to.equal(0);
  });
});

it('fails a throwing metadata read once and waits for explicit retry', async () => {
  const input = smallSource(); let reads = 0;
  Object.defineProperty(input, 'revision', { get() { reads++; if (reads === 1) throw new Error('private metadata'); return 1; } });
  const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${input}></lr-sequence-strip>`);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="source-retry"]').length).to.equal(1);
  expect(reads).to.equal(1);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="source-retry"]')!.click(); await ready(el);
});

it('closes the source keyboard tooltip when focus leaves the strip', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div><lr-sequence-strip .source=${smallSource()}></lr-sequence-strip><button>Outside</button></div>`);
  const el = wrapper.querySelector<LyraSequenceStrip>('lr-sequence-strip')!; await ready(el);
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!); await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="tooltip"]').length).to.equal(1);
  await focusByKeyboard(wrapper.querySelector<HTMLButtonElement>('button')!); await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="tooltip"]').length).to.equal(0);
});

it('keeps a mixed range truthful when its first exact item is disabled', async () => {
  const input = smallSource(); input.getItem = index => ({ id: String(index), categoryId: 'a', disabled: index === 0 });
  const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${input}></lr-sequence-strip>`); await ready(el);
  let events = 0; el.addEventListener('lr-item-activate', () => events++);
  el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!.click();
  await waitUntil(() => el.shadowRoot!.querySelector('[part="source-exact"]')!.textContent!.includes('item 1 of 3'));
  expect(events).to.equal(0); expect(el.shadowRoot!.querySelector('[part="source-exact"]')!.getAttribute('aria-disabled')).to.equal('true');
});

it('keeps the source view accessible with a narrow allocation and long exact label', async () => {
  const input = smallSource(); input.getItem = () => ({ id: 'long', categoryId: 'a', label: 'Long word '.repeat(80) });
  const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip style="width:320px" .source=${input}></lr-sequence-strip>`); await ready(el);
  await el.revealSourceItem(0);
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="source-exact"]')!;
  expect(button.getBoundingClientRect().width).to.be.at.most(320);
  await expect(el).to.be.accessible();
});

it('advances past an unavailable exact position without compacting indices', async () => {
  const reads: number[] = []; const input = smallSource();
  input.getItem = index => { reads.push(index); return index === 1 ? null : { id: String(index), categoryId: 'a' }; };
  const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${input}></lr-sequence-strip>`); await ready(el);
  await el.revealSourceItem(0);
  const exact = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="source-exact"]')!;
  await focusByKeyboard(exact);
  await sendKeys({ press: 'ArrowRight' }); await waitUntil(() => reads.length === 2); await el.updateComplete;
  await sendKeys({ press: 'ArrowRight' }); await waitUntil(() => reads.length === 3); await el.updateComplete;
  expect(reads).to.deep.equal([0, 1, 2]);
});

it('keeps a newer explicit reveal ahead of an earlier controlled selection write', async () => {
 const reads: number[] = [];
 const source: LyraSequenceSource<SequenceStripItem> = {revision: 1, length: 3,
 getItem: index => {reads.push(index); return {id: `i${index}`, categoryId: 'a', label: `Exact ${index}`};}, findIndex: () => null,
 summarize: () => [{startIndex: 0, endIndex: 3, categoryCounts: {a: 3}, markerCount: 0, enabledCount: 3}]};
 const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${source}></lr-sequence-strip>`);
 await waitUntil(() => !!el.shadowRoot!.querySelector('[data-range-start]')); await el.updateComplete;
 let events = 0; el.addEventListener('lr-item-activate', () => events++);
 el.selectedIndex = 1;
 const latest = el.revealSourceItem(2);
 expect(await latest).to.equal(true);
 await el.updateComplete;
 expect(el.shadowRoot!.querySelector('[part="source-exact"]')!.textContent).to.include('Exact 2');
 expect(el.selectedIndex).to.equal(1); expect(events).to.equal(0);
});

it('keeps a keyboard-reachable fallback while the first summary is pending', async () => {
 let release!: (value: readonly import('./sequence-strip-source.js').LyraSequenceRangeSummary[]) => void;
 const source: LyraSequenceSource<SequenceStripItem> = {revision: 1, length: 1, getItem: () => null, findIndex: () => null, summarize: () => new Promise(resolve => {release = resolve;})};
 const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${source}></lr-sequence-strip>`);
 await waitUntil(() => !!release); await el.updateComplete;
 try {
  const controls = [...el.shadowRoot!.querySelectorAll<HTMLElement>('button, input, a[href], [tabindex]')].filter(node => node.tabIndex >= 0 && !node.hasAttribute('disabled'));
  expect(controls.length).to.be.greaterThan(0);
 } finally {release([{startIndex: 0, endIndex: 1, categoryCounts: {a: 1}, markerCount: 0, enabledCount: 1}]);}
});

for (const state of ['empty', 'error'] as const) {
  it(`keeps a named fallback reachable for a ${state} source`, async () => {
    const input = smallSource();
    if (state === 'empty') Object.defineProperty(input, 'length', { value: 0 });
    else input.summarize = () => { throw new Error('unavailable'); };
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${input}></lr-sequence-strip>`);
    await waitUntil(() => !!el.shadowRoot!.querySelector(state === 'empty' ? '[part="empty"]' : '[part="source-retry"]'));
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(base.tabIndex).to.equal(0);
    expect(base.getAttribute('aria-label')).to.be.a('string').and.not.equal('');
    await focusByKeyboard(base);
    expect(el.shadowRoot!.activeElement === base).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[part="source-exact"]').length).to.equal(0);
  });
}

it('lets a later controlled selection supersede an earlier reveal', async () => {
  const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${smallSource()}></lr-sequence-strip>`);
  await ready(el);
  const earlier = el.revealSourceItem(2);
  el.selectedIndex = 1;
  expect(await earlier).to.equal(false);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="source-exact"]')?.textContent?.includes('Exact 1') === true);
});

describe('sequence source range-cell keyboard', () => {
  const rangedSource = (): LyraSequenceSource<SequenceStripItem> => ({ revision: 1, length: 3,
    getItem: index => ({ id: `id-${index}`, categoryId: 'a', label: `Exact ${index}`, disabled: index === 1 }),
    findIndex: id => Number(id.slice(3)),
    summarize: () => [
      { startIndex: 0, endIndex: 1, categoryCounts: { a: 1 }, markerCount: 0, enabledCount: 1 },
      { startIndex: 1, endIndex: 2, categoryCounts: { a: 1 }, markerCount: 0, enabledCount: 0 },
      { startIndex: 2, endIndex: 3, categoryCounts: { a: 1 }, markerCount: 0, enabledCount: 1 },
    ],
  });
  const cellsOf = (el: LyraSequenceStrip) => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')];

  it('arrow keys skip a disabled range, Enter activates the focused enabled range and never a disabled one', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${rangedSource()}></lr-sequence-strip>`);
    await waitUntil(() => cellsOf(el).length === 3);
    expect(cellsOf(el)[1]!.getAttribute('aria-disabled')).to.equal('true');
    await focusByKeyboard(cellsOf(el)[0]!);
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => el.shadowRoot!.activeElement === cellsOf(el)[2]);
    const activated = new Promise<CustomEvent>(resolve => el.addEventListener('lr-item-activate', e => resolve(e as CustomEvent), { once: true }));
    await sendKeys({ press: 'Enter' });
    expect((await activated).detail.index).to.equal(2);
    let activations = 0;
    el.addEventListener('lr-item-activate', () => { activations += 1; });
    cellsOf(el)[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(activations, 'a disabled range does not activate').to.equal(0);
  });

  it('mirrors the arrow keys under RTL', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip dir="rtl" .source=${rangedSource()}></lr-sequence-strip>`);
    await waitUntil(() => cellsOf(el).length === 3);
    await focusByKeyboard(cellsOf(el)[2]!);
    await sendKeys({ press: 'ArrowRight' });
    await waitUntil(() => el.shadowRoot!.activeElement === cellsOf(el)[0]);
  });

  const trailingDisabledSource = (): LyraSequenceSource<SequenceStripItem> => ({ revision: 1, length: 4,
    getItem: index => ({ id: `id-${index}`, categoryId: 'a', disabled: index >= 2 }),
    findIndex: id => Number(id.slice(3)),
    summarize: () => [0, 1, 2, 3].map(index => ({
      startIndex: index, endIndex: index + 1, categoryCounts: { a: 1 }, markerCount: 0, enabledCount: index < 2 ? 1 : 0,
    })),
  });
  const tabStop = (el: LyraSequenceStrip) => cellsOf(el).findIndex(cell => cell.tabIndex === 0);

  it('rests on the nearest enabled range before a disabled selection', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip selected-index="3" .source=${trailingDisabledSource()}></lr-sequence-strip>`);
    await waitUntil(() => cellsOf(el).length === 4);
    expect(tabStop(el)).to.equal(1);
  });

  it('claims boundary arrows and leaves an already-handled key alone', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${trailingDisabledSource()}></lr-sequence-strip>`);
    await waitUntil(() => cellsOf(el).length === 4);
    const key = (target: HTMLElement, name: string) => {
      const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, composed: true });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect([key(cellsOf(el)[0]!, 'ArrowLeft'), key(cellsOf(el)[1]!, 'ArrowRight'), key(cellsOf(el)[0]!, 'Tab')]).to.deep.equal([true, true, false]);
    const handled = (event: Event) => event.preventDefault();
    el.addEventListener('keydown', handled, { capture: true });
    try {
      key(cellsOf(el)[0]!, 'ArrowRight');
      await el.updateComplete;
      expect(tabStop(el)).to.equal(0);
    } finally {
      el.removeEventListener('keydown', handled, { capture: true });
    }
  });

  it('keeps the visible empty-source text out of the accessibility tree beside the named list', async () => {
    const empty: LyraSequenceSource<SequenceStripItem> = { revision: 1, length: 0,
      getItem: () => null, findIndex: () => null, summarize: () => [] };
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${empty}></lr-sequence-strip>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="empty"]') !== null);
    expect(el.shadowRoot!.querySelector('[part="empty"]')!.getAttribute('aria-hidden')).to.equal('true');
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('No items');
  });
});

describe('sequence source validators', () => {
  const live = (): boolean => true;
  const range = (overrides: Record<string, unknown> = {}) => ({
    startIndex: 0, endIndex: 3, categoryCounts: { a: 3 }, markerCount: 0, enabledCount: 2, ...overrides,
  });

  it('totals a complete partition and freezes the result', () => {
    const snapshot = sequenceSnapshot([
      range({ endIndex: 2, categoryCounts: { a: 1, b: 1 }, markerCount: 1, enabledCount: 2 }),
      range({ startIndex: 2, endIndex: 3, categoryCounts: { a: 1 }, markerCount: 0, enabledCount: 0 }),
    ], 3, live);
    expect([...snapshot.counts]).to.deep.equal([['a', 2], ['b', 1]]);
    expect([snapshot.markerCount, snapshot.enabledCount]).to.deep.equal([1, 2]);
    expect(Object.isFrozen(snapshot) && Object.isFrozen(snapshot.ranges)).to.equal(true);
  });

  it('rejects summaries that are not arrays and entries that are not records', () => {
    expect(() => sequenceSnapshot({ length: 1, 0: range() }, 3, live)).to.throw(TypeError, 'Invalid sequence ranges');
    expect(() => sequenceSnapshot([5], 3, live)).to.throw(TypeError, 'Invalid sequence record');
    expect(() => sequenceSnapshot([null], 3, live)).to.throw(TypeError, 'Invalid sequence record');
  });

  it('rejects category maps that are missing, scalar or array-shaped', () => {
    for (const categoryCounts of [undefined, null, 4, 'a', [3]]) {
      expect(() => sequenceSnapshot([range({ categoryCounts })], 3, live), String(categoryCounts)).to.throw(TypeError, 'Invalid sequence categories');
    }
  });

  it('stops reading as soon as the owner revokes the operation', () => {
    let revoked = false;
    const categoryCounts = new Proxy({ a: 3 }, { ownKeys(target) { revoked = true; return Reflect.ownKeys(target); } });
    expect(() => sequenceSnapshot([range({ categoryCounts })], 3, () => !revoked)).to.throw(Error, 'Sequence operation revoked');
  });

  it('rejects a zero category count, too many categories overall and an unfinished partition', () => {
    expect(() => sequenceSnapshot([range({ categoryCounts: { a: 0, b: 3 } })], 3, live)).to.throw(RangeError, 'Invalid sequence category count');
    const wide = (prefix: string) => Object.fromEntries(Array.from({ length: 150 }, (_, index) => [`${prefix}${index}`, 1]));
    expect(() => sequenceSnapshot([
      range({ endIndex: 150, categoryCounts: wide('a') }),
      range({ startIndex: 150, endIndex: 300, categoryCounts: wide('b') }),
    ], 300, live)).to.throw(RangeError, 'Too many sequence categories');
    expect(() => sequenceSnapshot([range({ endIndex: 2, categoryCounts: { a: 2 } })], 3, live)).to.throw(RangeError, 'Incomplete sequence partition');
  });

  it('copies a valid item and rejects malformed records, field types and text', () => {
    expect(sequenceItem(null, live)).to.equal(null);
    expect(sequenceItem({ id: 'i', categoryId: 'c' }, live)).to.deep.equal({ id: 'i', categoryId: 'c' });
    expect(sequenceItem({ id: 'i', categoryId: 'c', label: 'L', marker: true, disabled: false }, live))
      .to.deep.equal({ id: 'i', categoryId: 'c', label: 'L', marker: true, disabled: false });
    expect(() => sequenceItem(7, live)).to.throw(TypeError, 'Invalid sequence record');
    expect(() => sequenceItem('item', live)).to.throw(TypeError, 'Invalid sequence record');
    for (const bad of [{ marker: 'yes' }, { disabled: 1 }, { label: 3 }, { id: 5 }, { categoryId: null }]) {
      expect(() => sequenceItem({ id: 'i', categoryId: 'c', ...bad }, live), JSON.stringify(bad)).to.throw(TypeError, 'Invalid sequence item');
    }
    for (const bad of [{ id: '   ' }, { categoryId: '   ' }, { label: 'x'.repeat(65_536) }]) {
      expect(() => sequenceItem({ id: 'i', categoryId: 'c', ...bad }, live), JSON.stringify(bad).slice(0, 40)).to.throw(RangeError, 'Invalid sequence item text');
    }
  });
});

describe('sequence source exact-control keyboard', () => {
  for (const [direction, forward, backward] of [['ltr', 'ArrowRight', 'ArrowLeft'], ['rtl', 'ArrowLeft', 'ArrowRight']] as const) {
    it(`starts from the first item, steps with the ${direction} arrows and jumps with Home and End`, async () => {
      const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip dir=${direction} .source=${smallSource()}></lr-sequence-strip>`);
      await ready(el);
      const exact = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="source-exact"]')!;
      // Each press is made only after the previous inspection has rendered, because the control
      // ignores keys that arrive while it still shows the item being replaced.
      const press = async (key: string, shown: number) => {
        exact().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        await waitUntil(() => exact().getAttribute('aria-busy') === 'false' && (exact().textContent ?? '').includes(`Exact ${shown}`), `${key} did not inspect item ${shown}`);
        await twoFrames();
      };
      await press(forward, 1);
      await press('End', 2);
      // Stepping past the last item inspects it again rather than moving beyond the source.
      await press(forward, 2);
      await press('Home', 0);
      await press(backward, 0);
      await press('Escape', 0);
    });
  }
});

it('shows the exact-item key help below the source button only while it has keyboard focus', async () => {
  const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${smallSource()}></lr-sequence-strip>`);
  await ready(el);
  await el.revealSourceItem(0);
  const exact = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="source-exact"]')!;
  const help = el.shadowRoot!.querySelector<HTMLElement>('#sequence-strip-source-help')!;
  const visible = (): boolean => getComputedStyle(help).display !== 'none' && help.getBoundingClientRect().height > 0;
  exact.blur();
  const rest = visible();
  await focusByKeyboard(exact);
  expect({
    rest,
    keyboard: visible(),
    describedBy: exact.getAttribute('aria-describedby'),
    text: help.textContent,
  }).to.deep.equal({
    rest: false,
    keyboard: true,
    describedBy: 'sequence-strip-source-help',
    text: 'Use Left and Right Arrow to inspect adjacent items, Home and End for the first and last item, and Enter to activate the inspected item.',
  });
});

describe('sequence source refresh', () => {
  const refreshed = (revision: number, length = 4): LyraSequenceSource<SequenceStripItem> => ({ revision, length, getItem: item,
    findIndex: id => Number(id.slice(5)),
    summarize: () => Array.from({ length: length / 2 }, (_, index) => (
      { startIndex: index * 2, endIndex: index * 2 + 2, categoryCounts: { a: 2 }, markerCount: 0, enabledCount: 2 })),
  });
  const focused = (el: LyraSequenceStrip) => {
    const active = el.shadowRoot!.activeElement as HTMLElement | null;
    return active && [active.getAttribute('part'), active.dataset['rangeStart']];
  };

  for (const [name, selector, length, expected] of [
    ['its range', '[data-range-start="2"]', 6, ['cell', '2']],
    ['the last range of a shorter sequence', '[data-range-start="2"]', 2, ['cell', '0']],
    ['the exact item button', '[part="source-exact"]', 4, ['source-exact', undefined]],
    ['the strip once nothing is left', '[data-range-start="2"]', 0, ['base', undefined]],
  ] as const) {
    it(`returns focus to ${name}`, async () => {
      const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${refreshed(1)}></lr-sequence-strip>`);
      await ready(el);
      await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>(selector)!);
      el.source = refreshed(2, length);
      await el.updateComplete;
      await twoFrames();
      await waitUntil(() => JSON.stringify(focused(el)) === JSON.stringify(expected), `focus on ${name}`);
    });
  }

  it('returns focus to the strip after a failed summary unless the reader moved elsewhere', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-sequence-strip></lr-sequence-strip><button>Other</button></div>`);
    const el = wrapper.querySelector('lr-sequence-strip')!;
    const other = wrapper.querySelector('button')!;
    for (const leave of [false, true]) {
      el.source = refreshed(1);
      await ready(el);
      await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[data-range-start="2"]')!);
      let reject!: () => void;
      el.source = { ...refreshed(2), summarize: () => new Promise<never>((_, fail) => { reject = () => fail(new Error('Unavailable')); }) };
      await waitUntil(() => !!reject);
      if (leave) await focusByKeyboard(other);
      reject();
      await waitUntil(() => !!el.shadowRoot!.querySelector('[part="source-retry"]'));
      if (leave) expect(document.activeElement === other).to.equal(true);
      else expect(focused(el)?.[0]).to.equal('base');
    }
  });

  it('leaves focus alone after it moved elsewhere during the refresh', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-sequence-strip .source=${refreshed(1)}></lr-sequence-strip><button>Other</button></div>`);
    const el = wrapper.querySelector('lr-sequence-strip')!;
    await ready(el);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[data-range-start="2"]')!);
    el.source = refreshed(2);
    const other = wrapper.querySelector('button')!;
    other.focus();
    await ready(el);
    await twoFrames();
    expect(document.activeElement === other).to.equal(true);
  });
});

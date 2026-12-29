import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { wav } from '../../test/wav-fixture.js';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import '../components/lr-accordion.js';
import '../components/lr-accordion-item.js';
import '../components/lr-audio-waveform.js';
import '../components/lr-carousel.js';
import '../components/lr-color-picker.js';
import '../components/lr-diff-view.js';
import '../components/lr-json-viewer.js';
import '../components/lr-log-viewer.js';
import '../components/lr-search-query-input.js';
import '../components/lr-segmented.js';
import '../components/lr-tab-group.js';
import '../components/lr-tab.js';
import '../components/lr-tab-panel.js';
import '../components/lr-terminal.js';
import '../components/lr-video.js';

type Tags = HTMLElementTagNameMap;

/** Runs `body` with a component that has rendered `before`, and with one that has rendered nothing yet. */
function bothWays<T extends keyof Tags>(
  name: string, tagName: T, before: Partial<Tags[T]>, body: (el: Tags[T]) => void | Promise<void>,
): void {
  for (const rendered of [true, false]) {
    it(`${name}, ${rendered ? 'in the task that sets the data' : 'before the first render'}`, async () => {
      const el = document.createElement(tagName);
      if (rendered) Object.assign(el, before);
      document.body.append(el);
      try {
        if (rendered) await settled(el);
        await body(el);
      } finally {
        el.remove();
      }
    });
  }
}

async function settled(el: HTMLElement): Promise<void> {
  await (el as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
}

function child(tagName: string, attributes: Record<string, string>, text = ''): HTMLElement {
  const el = document.createElement(tagName);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  el.textContent = text;
  return el;
}

const OLD_TEXT = 'old error\nold error';
const TEXT = 'alpha\nerror\nomega\nerror';

bothWays('lr-terminal answers for new content', 'lr-terminal', { content: OLD_TEXT }, async (el) => {
  const details: unknown[] = [];
  el.addEventListener('lr-search-change', (event) => details.push(event.detail));
  el.content = TEXT;
  expect(el.getPlainText()).to.equal(TEXT);
  el.content = `${TEXT}\nend`;
  expect(await el.search('error')).to.equal(2);
  expect(details).to.deep.equal([{ query: 'error', matchCount: 2, matchCountExact: true, activeIndex: 0 }]);
  el.content = `error\n${TEXT}`;
  // New content ends the search, so there is nothing to step to.
  expect([await el.searchPrevious(), await el.searchNext()]).to.deep.equal([false, false]);
  el.content = `${TEXT}\nend\nlast`;
  expect(await el.scrollToAnchor({ kind: 'line-range', start: 6, end: 6 })).to.equal(true);
  el.maxScrollback = 2;
  expect(el.getPlainText()).to.equal('end\nlast');
});

it('lr-terminal and lr-log-viewer keep their lines when a question comes between two changes', async () => {
  const terminal = await fixture<Tags['lr-terminal']>(html`<lr-terminal .content=${TEXT}></lr-terminal>`);
  terminal.write('\nmore');
  await terminal.search('error');
  const { maxScrollback } = terminal;
  terminal.maxScrollback = 1;
  terminal.content = 'other';
  expect(terminal.getPlainText()).to.equal('other');
  terminal.content = TEXT;
  expect(terminal.getPlainText()).to.equal('more');
  terminal.maxScrollback = maxScrollback;
  await settled(terminal);
  expect(terminal.getPlainText()).to.equal(`${TEXT}\nmore`);
  expect(await terminal.searchNext()).to.equal(true);

  const log = await fixture<Tags['lr-log-viewer']>(html`<lr-log-viewer .entries=${LOG}></lr-log-viewer>`);
  const { entries, maxEntries } = log;
  log.maxEntries = 2;
  expect(log.entries.map(({ message }) => message)).to.deep.equal(['3', '4 timeout']);
  expect(log.exportJsonl().split('\n').filter(Boolean).length).to.equal(2);
  log.maxEntries = maxEntries;
  await settled(log);
  expect(log.entries).to.deep.equal(entries);
  log.maxEntries = 2;
  const kept = log.entries;
  await settled(log);
  expect(log.entries).to.deep.equal(kept);
  expect(log.shadowRoot!.querySelectorAll('[part~="row"]').length).to.equal(2);
});

const LOG = [
  { message: '1 timeout', level: 'error' },
  { message: '2 timeout', level: 'info' },
  { message: '3', level: 'error' },
  { message: '4 timeout', level: 'error' },
] as const;
const FILTERS: [string, Partial<Tags['lr-log-viewer']>, string][] = [
  ['levels', { levels: ['error'] }, '134'],
  ['query', { query: 'TIMEOUT' }, '124'],
  ['regex', { query: '^[23]', regex: true }, '23'],
  ['maxEntries', { maxEntries: 3 }, '234'],
  ['all of them', { levels: ['error'], query: 'timeout', maxEntries: 3 }, '4'],
];
for (const [name, filter, expected] of FILTERS) {
  bothWays(`lr-log-viewer exports only what ${name} admits`, 'lr-log-viewer', { entries: LOG }, async (el) => {
    el.entries = LOG;
    Object.assign(el, filter);
    const exported = (): string => el.exportJsonl().split('\n').filter(Boolean).map((line) => JSON.parse(line).message[0]).join('');
    expect(exported()).to.equal(expected);
    await settled(el);
    expect(exported()).to.equal(expected);
    expect(el.shadowRoot!.querySelectorAll('[part~="row"]').length).to.equal(expected.length);
  });
}

bothWays('lr-diff-view searches new texts', 'lr-diff-view', { oldText: OLD_TEXT, newText: OLD_TEXT }, async (el) => {
  const counts: number[] = [];
  el.addEventListener('lr-search-change', (event) => counts.push(event.detail.matchCount));
  el.oldText = el.newText = TEXT;
  expect(await el.search('error')).to.equal(2);
  await settled(el);
  expect(counts).to.deep.equal([2]);
  expect(el.shadowRoot!.querySelectorAll('[data-active-match]').length).to.equal(1);
  // New texts end the search, so there is nothing to step to.
  el.oldText = el.newText = `error\n${TEXT}`;
  expect(await el.searchNext()).to.equal(false);
  expect(await el.searchPrevious()).to.equal(false);
  expect(counts).to.deep.equal([2, 0]);
});

bothWays('lr-diff-view jumps to a line of new texts', 'lr-diff-view', { oldText: OLD_TEXT, newText: OLD_TEXT }, async (el) => {
  const found: boolean[] = [];
  el.addEventListener('lr-anchor-result', (event) => found.push(event.detail.found));
  const former = el.scrollToAnchor({ kind: 'line-range', start: 0, end: 0 });
  el.oldText = el.newText = TEXT;
  expect(await el.scrollToAnchor({ kind: 'line-range', start: 3, end: 3 })).to.equal(true);
  expect([await former, found]).to.deep.equal([false, [true]]);
});

for (const [method, activeIndex] of [['searchNext', 0], ['searchPrevious', 1]] as const) {
  bothWays(`lr-json-viewer ${method}() searches new data`, 'lr-json-viewer', { data: { old: 'token' }, query: 'token' }, async (el) => {
    const last: unknown[] = [];
    el.addEventListener('lr-search-change', (event) => { last[0] = event.detail; });
    el.data = { a: 'token', b: 'no', c: 'token' };
    el.query = 'token';
    expect(await el[method]()).to.equal(true);
    await settled(el);
    expect(last).to.deep.equal([{ query: 'token', matchCount: 2, matchCountExact: true, activeIndex }]);
    el.data = { a: 'token' };
    const cleared = el[method]();
    el.query = '';
    expect(await cleared).to.equal(false);
    el.query = 'token';
    const removed = el[method]();
    el.remove();
    expect(await removed, 'removed').to.equal(false);
    document.body.append(el);
    el.data = { c: 'token' };
    const replaced = el[method]();
    el.data = { b: 'token' };
    expect(await replaced, 'other data').to.equal(false);
    el.query = '';
    expect(await el[method]()).to.equal(false);
  });
}

it('lr-search-query-input edits and selects the text set in the same task', async () => {
  const el = await fixture<Tags['lr-search-query-input']>(html`<lr-search-query-input label="Search" value="old"></lr-search-query-input>`);
  el.facets = [{ key: 'status', label: 'Status', options: [{ value: 'open', label: 'Open' }] }];
  el.value = 'status:open hello world';
  el.setRangeText('planet', 6, 11);
  expect(el.value).to.equal('status:open hello planet');
  el.value = 'hello world';
  el.setSelectionRange(1, 5);
  await settled(el);
  expect([el.selectionStart, el.selectionEnd]).to.deep.equal([1, 5]);
  el.tokens = [{ kind: 'text', value: 'planet', raw: 'planet' }];
  el.select();
  await settled(el);
  expect([el.selectionStart, el.selectionEnd]).to.deep.equal([0, 6]);
});

for (const [what, change] of [
  ['new facets', (el: Tags['lr-search-query-input']) => { el.facets = [...el.facets]; }],
  ['the same value', (el: Tags['lr-search-query-input']) => { el.value = 'cat'; }],
] as const) {
  it(`lr-search-query-input keeps what is typed while a listener sets ${what}`, async () => {
    const el = await fixture<Tags['lr-search-query-input']>(html`<lr-search-query-input label="Search" value="cat"></lr-search-query-input>`);
    el.addEventListener('input', () => { change(el); }, { capture: true, once: true });
    await focusByKeyboard(el);
    el.setSelectionRange(3, 3);
    await sendKeys({ press: 's' });
    await settled(el);
    expect([el.value, el.shadowRoot!.querySelector('input')!.value]).to.deep.equal(['cats', 'cats']);
    await sendKeys({ press: '!' });
    expect(el.value).to.equal('cats!');
  });
}

bothWays('lr-color-picker formats a new value', 'lr-color-picker', { value: '#0000ff' }, async (el) => {
  const seen = ['#ff0000', 'none of these', ''].map((value) => {
    el.value = value;
    return el.getFormattedValue('rgb');
  });
  // Text that is no color keeps the working color, and an empty value is black.
  expect([seen[0], seen[2]]).to.deep.equal(['rgb(255, 0, 0)', 'rgb(0, 0, 0)']);
  el.value = '#00ff00';
  await settled(el);
  expect(el.getFormattedValue()).to.equal('#00ff00');
});

for (const kind of ['src', 'source children'] as const) {
  it(`lr-video seek() after a change of ${kind} applies to the new clip`, async () => {
    const el = await fixture<Tags['lr-video']>(html`<lr-video preload="none" .src=${kind === 'src' ? '/a.mp4' : ''}>${kind === 'src' ? '' : html`<source src="/a.mp4">`}</lr-video>`);
    const video = el.getVideoElement()!;
    Object.defineProperty(video, 'duration', { configurable: true, value: 10 });
    video.dispatchEvent(new Event('durationchange'));
    await settled(el);
    el.seek(45);
    expect(el.currentTime).to.equal(10);
    Object.defineProperty(video, 'duration', { configurable: true, value: NaN });
    if (kind === 'src') el.src = '/b.mp4';
    else el.querySelector('source')!.replaceWith(child('source', { src: '/b.mp4' }));
    el.seek(45);
    expect(el.currentTime).to.equal(45);
    await settled(el);
    await settled(el);
    expect([el.currentTime, el.getState().currentTime]).to.deep.equal([45, 45]);
    if (kind === 'src') el.src = '/c.mp4';
    else el.querySelector('source')!.replaceWith(child('source', { src: '/c.mp4' }));
    el.seek(45);
    el.seek(12);
    await settled(el);
    await settled(el);
    expect([el.currentTime, el.getState().currentTime], 'the last of two calls').to.deep.equal([12, 12]);
  });
}

for (const method of ['play', 'toggle'] as const) {
  it(`lr-audio-waveform ${method}() starts in the task that connects it`, async () => {
    const native = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'play')!;
    let plays = 0;
    HTMLMediaElement.prototype.play = async () => { plays += 1; };
    const el = document.createElement('lr-audio-waveform');
    try {
      el.data = wav();
      void el[method]();
      expect(plays, 'a detached player').to.equal(0);
      document.body.append(el);
      void el[method]();
      expect(plays).to.equal(1);
      await settled(el);
      expect(plays).to.equal(1);
    } finally {
      Object.defineProperty(HTMLMediaElement.prototype, 'play', native);
      el.remove();
    }
  });
}

bothWays('lr-accordion expands and collapses items added in the same task', 'lr-accordion', {}, async (el) => {
  const items = [1, 2].map((n) => child('lr-accordion-item', { label: `Item ${n}` }, 'Text') as Tags['lr-accordion-item']);
  const expanded = (): boolean[] => items.map((item) => item.expanded);
  el.append(items[0]!);
  el.expandAll();
  expect(expanded()).to.deep.equal([true, false]);
  el.append(items[1]!);
  el.expandAll();
  expect(expanded()).to.deep.equal([true, true]);
  await settled(el);
  expect(expanded()).to.deep.equal([true, true]);
  items[1]!.remove();
  el.collapseAll();
  expect(expanded()).to.deep.equal([false, true]);
});

it('lr-accordion expands its items before it is connected', async () => {
  const el = document.createElement('lr-accordion');
  const item = child('lr-accordion-item', { label: 'Item' }, 'Text') as Tags['lr-accordion-item'];
  el.append(item);
  el.expandAll();
  document.body.append(el);
  await settled(el);
  await settled(item);
  expect(item.expanded).to.equal(true);
  expect(item.shadowRoot!.querySelector('[part~="button"]')!.getAttribute('tabindex')).to.equal('0');
  el.remove();
});

const tab = (name: string): HTMLElement[] => [child('lr-tab', { panel: name }, name), child('lr-tab-panel', { name }, name)];

for (const state of ['rendered', 'connected', 'detached'] as const) {
  it(`lr-tab-group show() finds a tab added in the same task to a ${state} group`, async () => {
    const el = document.createElement('lr-tab-group');
    el.append(...tab('one'));
    try {
      if (state !== 'detached') document.body.append(el);
      if (state === 'rendered') await settled(el);
      el.append(...tab('two'));
      el.show('two');
      expect(el.active).to.equal('two');
      if (state !== 'detached') el.show('unknown');
      document.body.append(el);
      await settled(el);
      expect(el.active).to.equal('two');
      expect(el.shadowRoot!.querySelector('[part~="tab"][aria-selected="true"]')!.getAttribute('data-slot')).to.equal('two');
    } finally {
      el.remove();
    }
  });
}

it('lr-tab-group show() reads the properties of an added tab and moves the focus out of the hidden panel', async () => {
  const el = await fixture<Tags['lr-tab-group']>(html`<lr-tab-group>${tab('one')}</lr-tab-group>`);
  const events: string[] = [];
  for (const type of ['lr-tab-hide', 'lr-tab-show'] as const) el.addEventListener(type, (event) => events.push(`${type} ${event.detail.name}`));
  const inside = document.createElement('button');
  el.querySelector('lr-tab-panel')!.append(inside);
  await focusByKeyboard(inside);
  const add = (name: string, properties: Partial<Tags['lr-tab']>): void => {
    el.append(Object.assign(child('lr-tab', {}, name), { panel: name, ...properties }), child('lr-tab-panel', { name }, name));
  };
  for (const [name, properties] of [['off', { disabled: true }], ['inert', { inert: true }]] as const) {
    add(name, properties);
    el.show(name);
    expect([el.active, events.length], name).to.deep.equal(['one', 0]);
  }
  await settled(el);
  expect(document.activeElement === inside).to.equal(true);
  add('two', {});
  el.show('two');
  expect(events).to.deep.equal(['lr-tab-hide one', 'lr-tab-show two']);
  await settled(el);
  expect(el.active).to.equal('two');
  await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('data-slot') === 'two', 'the new tab has the focus');
});

it('lr-carousel moves and removes slides before the first render', async () => {
  const cases: [(el: Tags['lr-carousel']) => void, number, number][] = [
    [(el) => el.goToSlide(2), 3, 2],
    [(el) => el.goToSlide(9), 3, 2],
    [(el) => { el.next(); el.next(); el.previous(); }, 3, 1],
    [(el) => { el.slidesPerPage = el.slidesPerMove = 2; el.next(); }, 3, 1],
    [(el) => { el.loop = true; el.previous(); }, 3, 2],
    [(el) => { el.removeSlide(0); el.goToSlide(1); }, 2, 1],
  ];
  for (const [index, [act, slides, current]] of cases.entries()) {
    const el = document.createElement('lr-carousel');
    for (const name of ['one', 'two', 'three']) el.addSlide(child('lr-carousel-item', {}, name) as Parameters<typeof el.addSlide>[0]);
    try {
      act(el);
      document.body.append(el);
      await settled(el);
      await settled(el);
      expect([el.slides, el.currentSlide], `case ${index}`).to.deep.equal([slides, current]);
    } finally {
      el.remove();
    }
  }
});

const segments = (prefix: string) => Array.from({ length: 30 }, (_unused, index) => ({ value: `${prefix}${index}`, label: `Segment ${prefix}${index}` }));

bothWays('lr-segmented reveals a segment of new items', 'lr-segmented', { items: segments('a'), value: 'a0' }, async (el) => {
  el.style.inlineSize = '200px';
  const shown = (value: string): boolean => {
    const track = el.shadowRoot!.querySelector('[part="base"]')!.getBoundingClientRect();
    const segment = el.shadowRoot!.querySelector(`[part="segment"][data-value="${value}"]`)!.getBoundingClientRect();
    return segment.left >= track.left - 1 && segment.right <= track.right + 1;
  };
  el.setAttribute('data-lr-motion', 'reduce');
  el.items = segments('b');
  el.value = 'b0';
  el.scrollToValue('b12');
  el.scrollToValue('b29');
  await settled(el);
  expect([shown('b0'), shown('b29')]).to.deep.equal([false, true]);
  // A selection made after the call is revealed instead.
  el.items = segments('c');
  el.scrollToValue('c29');
  el.value = 'c1';
  await settled(el);
  expect(shown('c1')).to.equal(true);
  // A value that no segment has changes nothing.
  el.items = segments('d');
  el.value = 'd0';
  el.scrollToValue('d29');
  el.scrollToValue('unknown');
  await settled(el);
  expect(shown('d29')).to.equal(true);
  // The reader's own scrolling ends the call.
  el.items = segments('e');
  el.value = 'e0';
  el.scrollToValue('e29');
  el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(new WheelEvent('wheel'));
  await settled(el);
  expect(shown('e29')).to.equal(false);
});

it('lr-segmented reveals the segment of the last call instead of a new selection', async () => {
  const el = await fixture<Tags['lr-segmented']>(html`<lr-segmented style="inline-size: 200px" .items=${segments('a')} value="a0"></lr-segmented>`);
  const track = el.shadowRoot!.querySelector('[part="base"]')!;
  el.value = 'a29';
  el.scrollToValue('a0');
  await settled(el);
  await aTimeout(300); // wait-reason: a smooth scroll to the selection would be under way by now
  expect(track.scrollLeft).to.equal(0);
  el.value = 'a28';
  await waitUntil(() => track.scrollLeft > 0, 'the next selection is revealed again');
});

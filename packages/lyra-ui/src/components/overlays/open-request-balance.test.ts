import { aTimeout, expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { setReducedMotion } from '../../../test/wtr-media.js';
import { __setAnchoredOverlayRuntimeLoaderForTesting } from '../../internal/anchored-overlay-runtime.js';
import '../lr-color-picker.js';
import '../lr-date-input.js';
import '../lr-model-select.js';
import '../lr-time-input.js';
import '../lr-tree-select.js';
import '../lr-voice-picker.js';

type Subject = HTMLElement & Record<string, unknown> & { updateComplete: Promise<unknown>; open: boolean };
type End = 'removed' | 'not placed' | 'disabled' | 'readonly';
const catalog = [{ id: 'a', label: 'Alpha' }];
const shown = ['lr-show', 'lr-after-show'];
const ended = ['lr-hide', 'lr-after-hide'];

/** Markup and the ends that apply. A removed picker reports no `lr-after-hide`. */
const pickers: Readonly<Record<string, readonly [TemplateResult, readonly End[]]>> = {
  'lr-time-input': [html`<lr-time-input label="Time"></lr-time-input>`, ['removed', 'not placed', 'disabled', 'readonly']],
  'lr-date-input': [html`<lr-date-input label="Date"></lr-date-input>`, ['removed', 'not placed', 'disabled', 'readonly']],
  // A removed color picker closes without events, as documented.
  'lr-color-picker': [html`<lr-color-picker label="Color"></lr-color-picker>`, ['not placed', 'disabled', 'readonly']],
  'lr-tree-select': [html`<lr-tree-select label="Pick" .items=${[{ id: 'a', label: 'A' }]}></lr-tree-select>`, ['removed', 'not placed', 'disabled', 'readonly']],
  'lr-model-select': [html`<lr-model-select .catalog=${catalog}></lr-model-select>`, ['removed', 'not placed', 'disabled']],
  'lr-voice-picker': [html`<lr-voice-picker .catalog=${catalog}></lr-voice-picker>`, ['removed', 'not placed', 'disabled']],
};

describe('every announced opening of a picker reports its end', () => {
  before(() => setReducedMotion('reduce'));
  after(() => setReducedMotion('no-preference'));
  afterEach(() => {
    __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
    fixtureCleanup();
  });

  const open = async (name: string, how: 'show' | 'write', end: End): Promise<{ el: Subject; log: string[] }> => {
    const home = await fixture<HTMLElement>(html`<div>${pickers[name]![0]}</div>`);
    const el = home.querySelector<Subject>(name)!;
    await el.updateComplete;
    const log: string[] = [];
    for (const type of [...shown, ...ended]) el.addEventListener(type, (event) => {
      log.push(type);
      // No listener can keep a picker open that has to close.
      if (type === 'lr-hide') event.preventDefault();
    });
    if (end === 'not placed') {
      __setAnchoredOverlayRuntimeLoaderForTesting(() => Promise.reject(new Error('Positioning chunk unavailable')));
    }
    if (how === 'show' && typeof el['show'] === 'function') void (el['show'] as () => unknown)();
    else el.open = true;
    expect(el.open).to.equal(true);
    if (end !== 'not placed') {
      if (log.length > 0) await waitUntil(() => log.includes('lr-after-show'));
      else await el.updateComplete;
      if (end === 'removed') el.remove();
      else el[end] = true;
    }
    await waitUntil(() => !el.open);
    return { el, log };
  };

  for (const [name, [, ends]] of Object.entries(pickers)) for (const end of ends) {
    it(`${name} when it is ${end}`, async () => {
      const { log } = await open(name, 'show', end);
      const last = end === 'removed' ? 'lr-hide' : 'lr-after-hide';
      await waitUntil(() => log.includes(last), `${last} arrives`);
      await aTimeout(20);
      expect(log.filter((type) => type !== 'lr-after-show')).to.deep.equal(['lr-show', ...(end === 'removed' ? ['lr-hide'] : ended)]);
    });
  }

  for (const name of ['lr-time-input', 'lr-date-input']) for (const [how, reopen] of [
    ['open = false and show()', (el: Subject) => { el.open = false; void (el['show'] as () => unknown)(); }],
    ['open = false and open = true', (el: Subject) => { el.open = false; el.open = true; }],
  ] as const) {
    it(`${name} that a listener of lr-hide kept open with ${how}`, async () => {
      const el = (await fixture<HTMLElement>(html`<div>${pickers[name]![0]}</div>`)).querySelector<Subject>(name)!;
      await el.updateComplete;
      const shows = new Promise((resolve) => { el.addEventListener('lr-after-show', resolve, { once: true }); });
      void (el['show'] as () => unknown)();
      await shows;
      const log: string[] = [];
      for (const type of ended) el.addEventListener(type, () => log.push(type));
      el.addEventListener('lr-hide', () => { reopen(el); }, { once: true });
      void (el['hide'] as () => unknown)();
      await el.updateComplete;
      expect([el.open, ...log]).to.deep.equal([true, 'lr-hide']);
      el.remove();
      expect(log).to.deep.equal(['lr-hide', 'lr-hide']);
    });
  }

  for (const end of ['removed', 'not placed'] as const) {
    it(`lr-date-input opened by open = true reports no end without a start when it is ${end}`, async () => {
      const { log } = await open('lr-date-input', 'write', end);
      await aTimeout(20);
      expect(log).to.deep.equal([]);
    });
  }
});

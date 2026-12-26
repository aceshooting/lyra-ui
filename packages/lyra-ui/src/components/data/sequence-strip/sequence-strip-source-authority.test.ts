import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../lr-sequence-strip.js';
import type { LyraSequenceStrip, SequenceStripCategory, SequenceStripItem } from './sequence-strip.class.js';
import type { LyraSequenceSource } from './sequence-strip-source.js';

const item = (index: number, prefix = 'id'): SequenceStripItem => ({ id: `${prefix}-${index}`, categoryId: 'a', label: `${prefix} ${index}` });
const source = (prefix = 'id', counts: Record<string, number> = { a: 4 }): LyraSequenceSource<SequenceStripItem> => ({
  revision: 1, length: 4, getItem: index => item(index, prefix), findIndex: id => Number(id.split('-')[1]),
  summarize: () => [{ startIndex: 0, endIndex: 4, categoryCounts: counts, markerCount: 0, enabledCount: 4 }],
});
const cells = (el: LyraSequenceStrip): HTMLElement[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]')];
const ready = async (el: LyraSequenceStrip): Promise<void> => {
  await waitUntil(() => el.shadowRoot!.querySelector('[data-range-start]') !== null, 'the source ranges did not render');
  await el.updateComplete;
};

describe('sequence strip source lifecycle', () => {
  it('shows its loading state while it is detached before the source support arrived, then recovers', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement('lr-sequence-strip');
    el.source = source();
    wrapper.append(el);
    const reveal = el.revealSourceItem(1);
    el.remove();
    expect(await reveal).to.equal(false);
    await el.updateComplete;
    const status = el.shadowRoot!.querySelector('[part="source-status"]')!;
    expect(status.getAttribute('aria-busy')).to.equal('true');
    expect(cells(el).length).to.equal(0);

    wrapper.append(el);
    el.requestUpdate();
    await ready(el);
    expect(await el.revealSourceItem(1)).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="source-exact"]')!.textContent).to.include('id 1');
  });

  for (const field of ['revision', 'length', 'getItem'] as const) {
    it(`loads a source assigned while the previous source reads its ${field}`, async () => {
      const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip></lr-sequence-strip>`);
      const replacement = source('new');
      const initial = source('old');
      const value = initial[field];
      let replaced = false;
      Object.defineProperty(initial, field, { get: () => {
        if (!replaced) { replaced = true; el.source = replacement; }
        return value;
      } });
      el.source = initial;
      await ready(el);
      expect(el.source === replacement).to.equal(true);
      expect(await el.revealSourceItem(0)).to.equal(true);
      expect(el.shadowRoot!.querySelector('[part="source-exact"]')!.textContent).to.include('new 0');
    });
  }

  for (const mode of ['same source', 'new source', 'keyless refresh'] as const) {
    it(`settles without throwing when every revision read assigns a ${mode}`, async () => {
      const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip></lr-sequence-strip>`);
      const errors: unknown[] = [];
      const onError = (event: ErrorEvent): void => { errors.push(event.error); event.preventDefault(); };
      window.addEventListener('error', onError);
      try {
        let reads = 0;
        const hostile = (): LyraSequenceSource<SequenceStripItem> => {
          const value = source('loop');
          Object.defineProperty(value, 'revision', { get: () => {
            reads += 1;
            if (mode === 'same source') el.source = value;
            else if (mode === 'new source') el.source = hostile();
            else el.requestUpdate();
            return 1;
          } });
          return value;
        };
        el.source = hostile();
        await waitUntil(() => el.shadowRoot!.querySelector('[part="source-retry"]') !== null, 'the strip did not settle on a visible failure');
        await el.updateComplete;
        const settledReads = reads;
        await el.updateComplete;
        expect(el.isUpdatePending).to.equal(false);
        expect(reads).to.equal(settledReads);
        expect(reads).to.be.lessThan(10);
        expect(errors.length).to.equal(0);
        const last = el.source!;
        Object.defineProperty(last, 'revision', { value: 1 });
        el.requestUpdate();
        await ready(el);
        expect(el.source === last).to.equal(true);
        expect(await el.revealSourceItem(1)).to.equal(true);
        expect(el.shadowRoot!.querySelector('[part="source-exact"]')!.textContent).to.include('loop 1');
      } finally { window.removeEventListener('error', onError); }
    });
  }

  it('returns to its items when a source clears itself while it is read', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .items=${[item(0), item(1)]}></lr-sequence-strip>`);
    const initial = source('old');
    Object.defineProperty(initial, 'revision', { get: () => { el.source = null; return 1; } });
    el.source = initial;
    await waitUntil(() => el.source === null && cells(el).length === 2, 'the items did not return');
    expect(el.shadowRoot!.querySelectorAll('[part="source-status"]').length).to.equal(0);
  });

  it('stops an activation whose listener replaces the source', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${source('old')}></lr-sequence-strip>`);
    await ready(el);
    const activated: string[] = [];
    el.addEventListener('lr-item-activate', event => {
      activated.push((event as CustomEvent<{ id: string }>).detail.id);
      el.source = source('new');
    });
    cells(el)[0]!.click();
    await waitUntil(() => activated.length === 1);
    await ready(el);
    expect(activated).to.deep.equal(['old-0']);
    expect(await el.revealSourceItem(2)).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="source-exact"]')!.textContent).to.include('new 2');
  });

  it('leaves a range key to the browser once its source was replaced', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .source=${source('old')}></lr-sequence-strip>`);
    await ready(el);
    let activations = 0;
    el.addEventListener('lr-item-activate', () => { activations += 1; });
    const cell = cells(el)[0]!;
    for (let count = 0; count < 2; count += 1) {
      const live = new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true, cancelable: true });
      cell.dispatchEvent(live);
      expect(live.defaultPrevented).to.equal(true);
    }
    el.source = source('new');
    const key = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true });
    cell.dispatchEvent(key);
    expect(key.defaultPrevented).to.equal(false);
    await ready(el);
    expect(activations).to.equal(0);
  });

  it('paints a tied range from the first listed category, else from the first identifier', async () => {
    const paint = async (counts: Record<string, number>, categories: SequenceStripCategory[]): Promise<string> => {
      const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip .categories=${categories} .source=${source('id', counts)}></lr-sequence-strip>`);
      await ready(el);
      return cells(el)[0]!.getAttribute('aria-label')!;
    };
    const a = { id: 'a', color: 'rgb(1, 2, 3)', label: 'Alpha' };
    const b = { id: 'b', color: 'rgb(4, 5, 6)', label: 'Beta' };
    expect(await paint({ a: 2, b: 2 }, [b, a])).to.include('Beta');
    expect(await paint({ a: 2, b: 2 }, [a, b])).to.include('Alpha');
    expect(await paint({ b: 1, a: 3 }, [b, a])).to.include('Alpha');
  });
});

describe('sequence strip collection writes', () => {
  it('skips empty entries of items and categories', async () => {
    const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip
      .categories=${[null, { id: 'a', color: 'rgb(1, 2, 3)' }] as unknown as SequenceStripCategory[]}
      .items=${[null, item(0), undefined, item(1)] as unknown as SequenceStripItem[]}></lr-sequence-strip>`);
    expect(el.items.map(entry => entry.id)).to.deep.equal(['id-0', 'id-1']);
    expect(el.categories.map(entry => entry.id)).to.deep.equal(['a']);
    expect(cells(el).map(cell => getComputedStyle(cell).backgroundColor)).to.deep.equal(['rgb(1, 2, 3)', 'rgb(1, 2, 3)']);
  });

  for (const property of ['items', 'categories'] as const) {
    it(`keeps the ${property} assigned while an older collection was being measured`, async () => {
      const el = await fixture<LyraSequenceStrip>(html`<lr-sequence-strip></lr-sequence-strip>`);
      const write = (value: unknown): void => { Reflect.set(el, property, value); };
      const newer = [{ id: 'newer', categoryId: 'a', color: 'rgb(1, 2, 3)' }];
      write(new Proxy([], { getOwnPropertyDescriptor: (target, key) => {
        if (key === 'length') write(newer);
        return Reflect.getOwnPropertyDescriptor(target, key);
      } }));
      expect(el[property].map(entry => entry.id)).to.deep.equal(['newer']);
    });
  }
});

it('announces a source module that cannot load, on first render and again after a failed retry', async () => {
  const frame = document.createElement('iframe');
  frame.title = 'Isolated sequence source loader';
  const registration = new URL('../../lr-sequence-strip.ts', import.meta.url).href;
  const sourceModule = new URL('./sequence-strip-source-controller.ts', import.meta.url).href;
  const rejected = `data:text/javascript,${encodeURIComponent("throw new Error('offline');")}`;
  frame.srcdoc = `<!doctype html><html><head><script type="importmap">${JSON.stringify({
    imports: { [sourceModule]: rejected, [sourceModule.replace(/\.ts$/, '.js')]: rejected },
  })}</script><script type="module" src="${registration}"></script></head><body></body></html>`;
  document.body.append(frame);
  try {
    await waitUntil(() => !!frame.contentWindow?.customElements.get('lr-sequence-strip'), 'iframe strip registers', { timeout: 5000 });
    const owner = frame.contentDocument!;
    const el = owner.createElement('lr-sequence-strip');
    el.strings = { sequenceStripSourceError: 'Sequence could not load' };
    el.source = { revision: 1, length: 1 } as unknown as typeof el.source;
    owner.body.append(el);
    const announced = () => sinkTexts('polite', owner).filter(text => text === 'Sequence could not load').length;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="source-retry"]') !== null, 'retry shown');
    await waitUntil(() => announced() === 1, 'failure announced');
    el.markerLabel = 'Marker';
    await el.updateComplete;
    expect(announced()).to.equal(1);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="source-retry"]')!.click();
    await waitUntil(() => announced() === 2, 'failed retry announced');
  } finally {
    frame.remove();
  }
});

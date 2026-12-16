import { aTimeout, expect, fixture, html } from '@open-wc/testing';
import '../../lr-word-cloud.js';
import type { LyraWordCloud, WordCloudLegendItem, WordCloudWord } from '../../lr-word-cloud.js';
import type { LyraPreparedWordCloud } from '../../../utilities/data-preparation.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

function svg(el: LyraWordCloud): SVGSVGElement {
  return el.shadowRoot!.querySelector('[part="svg"]') as unknown as SVGSVGElement;
}
function texts(el: LyraWordCloud): string[] {
  return [...el.shadowRoot!.querySelectorAll('[part="word"]')].map(word => word.textContent ?? '');
}
function fills(el: LyraWordCloud): string[] {
  return [...el.shadowRoot!.querySelectorAll('[part="word"]')].map(word => word.getAttribute('fill') ?? '');
}
function describedIds(el: LyraWordCloud): string[] {
  return (svg(el).ariaDescribedByElements ?? []).map(node => node.id);
}

describe('<lr-word-cloud> hardening', () => {
  it('keeps a words assignment made from inside a record getter over the outer snapshot', async () => {
    const el = await fixture<LyraWordCloud>(html`<lr-word-cloud></lr-word-cloud>`);
    const newer: WordCloudWord[] = [{ text: 'newer', weight: 2 }];
    let fired = false;
    const outer = [{ get text() { if (!fired) { fired = true; el.words = newer; } return 'outer'; }, weight: 1 }];
    el.words = outer as unknown as WordCloudWord[];
    await el.updateComplete;
    expect(el.words.map(word => word.text)).to.deep.equal(['newer']);
    expect(texts(el)).to.deep.equal(['newer']);
    el.words = [{ text: 'third', weight: 1 }];
    el.words = newer;
    await el.updateComplete;
    expect(texts(el)).to.deep.equal(['newer']);
  });

  it('keeps reentrant palette and legend assignments over the outer snapshot', async () => {
    const el = await fixture<LyraWordCloud>(html`<lr-word-cloud with-legend .words=${[{ text: 'alpha', weight: 1 }]}></lr-word-cloud>`);
    const palette = ['#ff0000'];
    const outerPalette: string[] = [];
    Object.defineProperty(outerPalette, 0, { enumerable: true, get: () => { el.palette = palette; return '#00ff00'; } });
    el.palette = outerPalette;
    expect(el.palette).to.deep.equal(['#ff0000']);
    const legend: WordCloudLegendItem[] = [{ label: 'Newer', color: '#ff0000' }];
    let fired = false;
    el.legend = [{ get label() { if (!fired) { fired = true; el.legend = legend; } return 'Outer'; }, color: '#00ff00' }] as WordCloudLegendItem[];
    await el.updateComplete;
    expect(el.legend.map(item => item.label)).to.deep.equal(['Newer']);
    expect([...el.shadowRoot!.querySelectorAll('[part="legend-label"]')].map(node => node.textContent)).to.deep.equal(['Newer']);
  });

  it('keeps a current-value write made from inside a getter over the outer snapshot, and accepts the outer value again', async () => {
    const el = await fixture<LyraWordCloud>(html`<lr-word-cloud .words=${[{ text: 'first', weight: 1 }]} .palette=${['#ff0000']}
      .legend=${[{ label: 'First', color: '#ff0000' }]}></lr-word-cloud>`);
    let rebind = true;
    const words = [{ get text() { if (rebind) el.words = el.words; return 'outer'; }, weight: 1 }] as WordCloudWord[];
    const palette: string[] = [];
    Object.defineProperty(palette, 0, { enumerable: true, get: () => { if (rebind) el.palette = el.palette; return '#00ff00'; } });
    const legend = [{ get label() { if (rebind) el.legend = el.legend; return 'Outer'; }, color: '#00ff00' }] as WordCloudLegendItem[];
    el.words = words;
    el.palette = palette;
    el.legend = legend;
    expect([el.words[0]?.text, el.palette?.[0], el.legend[0]?.label]).to.deep.equal(['first', '#ff0000', 'First']);
    rebind = false;
    el.words = words;
    el.palette = palette;
    el.legend = legend;
    expect([el.words[0]?.text, el.palette?.[0], el.legend[0]?.label]).to.deep.equal(['outer', '#00ff00', 'Outer']);
  });

  it('keeps a palette cleared from inside a getter cleared', async () => {
    const el = await fixture<LyraWordCloud>(html`<lr-word-cloud .words=${[{ text: 'first', weight: 1 }]}></lr-word-cloud>`);
    const palette: string[] = [];
    Object.defineProperty(palette, 0, { enumerable: true, get: () => { el.palette = undefined; return '#00ff00'; } });
    el.palette = palette;
    expect(el.palette).to.equal(undefined);
  });

  it('treats a fractional or non-finite collection length as unreadable input', async () => {
    const source = [{ text: 'alpha', weight: 1 }, { text: 'beta', weight: 2 }, null];
    const lying = new Proxy(source, { get: (target, key, receiver) => key === 'length' ? 2.5 : Reflect.get(target, key, receiver) });
    const el = await fixture<LyraWordCloud>(html`<lr-word-cloud .words=${[{ text: 'x', weight: 1 }]}></lr-word-cloud>`);
    const warn = console.warn;
    console.warn = () => {};
    try {
      el.words = lying as unknown as WordCloudWord[];
      await el.updateComplete;
    } finally { console.warn = warn; }
    expect(el.shadowRoot!.textContent).to.not.contain('2.5');
    expect(texts(el)).to.deep.equal([]);
    el.words = [{ text: 'x', weight: 1 }];
    el.palette = ['#ff0000'];
    await el.updateComplete;
    const nan = new Proxy([{ text: 'x', weight: 1 }], { get: (target, key, receiver) => key === 'length' ? NaN : Reflect.get(target, key, receiver) });
    el.words = nan as unknown as WordCloudWord[];
    el.legend = nan as unknown as WordCloudLegendItem[];
    el.palette = nan as unknown as string[];
    await el.updateComplete;
    expect(el.shadowRoot!.textContent).to.not.contain('NaN');
    expect([el.words.length, el.legend.length, el.palette]).to.deep.equal([0, 0, undefined]);
  });

  it('projects host ariaDescribedByElements and late-added described targets onto the svg', async function () {
    const wrapper = await fixture<HTMLDivElement>(html`<div><p id="wc-element-note">Element note</p>
      <lr-word-cloud aria-describedby="wc-late-note" .words=${[{ text: 'alpha', weight: 1 }]}></lr-word-cloud></div>`);
    const el = wrapper.querySelector<LyraWordCloud>('lr-word-cloud')!;
    if (!('ariaDescribedByElements' in svg(el))) this.skip();
    const late = document.createElement('p');
    late.id = 'wc-late-note';
    wrapper.append(late);
    await aTimeout(30);
    expect(describedIds(el)).to.include('wc-late-note');
    el.removeAttribute('aria-describedby');
    (el as unknown as { ariaDescribedByElements: Element[] }).ariaDescribedByElements = [wrapper.querySelector('#wc-element-note')!];
    el.requestUpdate();
    await el.updateComplete;
    await aTimeout(30);
    expect(describedIds(el)).to.deep.equal(['wc-element-note']);
    expect(svg(el).getAttribute('aria-describedby') ?? '').to.not.contain('wc-late-note');
  });

  it('re-reads palette and typography after reparenting into another theme scope', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <div id="a" style="--lr-word-cloud-color-1: rgb(1, 2, 3); --lr-font: serif"><lr-word-cloud .words=${[{ text: 'alpha', weight: 1 }]}></lr-word-cloud></div>
      <div id="b" style="--lr-word-cloud-color-1: rgb(4, 5, 6); --lr-font: monospace"></div>
    </div>`);
    const el = wrapper.querySelector<LyraWordCloud>('lr-word-cloud')!;
    await el.updateComplete;
    expect(fills(el)).to.deep.equal(['rgb(1, 2, 3)']);
    let refreshes = 0;
    const refresh = el.refreshTheme;
    el.refreshTheme = function () { refreshes++; refresh.call(this); };
    try {
      wrapper.querySelector('#b')!.append(el);
      await el.updateComplete;
      expect(fills(el)).to.deep.equal(['rgb(4, 5, 6)']);
      expect(refreshes).to.equal(1);
    } finally { el.refreshTheme = refresh; }
  });

  it('re-reads palette and remeasures after adoption into another document', async () => {
    const el = await fixture<LyraWordCloud>(html`<lr-word-cloud .words=${[{ text: 'alpha', weight: 1 }]}></lr-word-cloud>`);
    const parent = el.parentNode!;
    const frame = document.createElement('iframe');
    document.body.append(frame);
    let refreshes = 0;
    const refresh = el.refreshTheme;
    el.refreshTheme = function () { refreshes++; refresh.call(this); };
    try {
      const body = frame.contentDocument!.body;
      body.style.setProperty('--lr-word-cloud-color-1', 'rgb(7, 8, 9)');
      body.append(el);
      await el.updateComplete;
      expect(fills(el)).to.deep.equal(['rgb(7, 8, 9)']);
      expect(refreshes).to.equal(1);
    } finally {
      el.refreshTheme = refresh;
      parent.appendChild(el);
      frame.remove();
    }
  });

  it('does not re-announce the prepared summary when only its localized wording changes', async () => {
    const prepared: LyraPreparedWordCloud = { revision: 1, counts: { sourceCount: 3, validCount: 3, invalidCount: 0 }, totalWeight: 3,
      retainedWeight: 3, words: [{ id: 'a', text: 'alpha', weight: 2 }, { id: 'b', text: 'beta', weight: 1 }] };
    const el = await fixture<LyraWordCloud>(html`<lr-word-cloud .preparedWords=${prepared}></lr-word-cloud>`);
    await aTimeout(30);
    const before = sinkTexts().length;
    el.strings = { wordCloudPreparedSummary: 'Kept {retainedCount} of {validCount}' };
    await el.updateComplete;
    await aTimeout(40);
    expect(el.shadowRoot!.querySelector('[part="summary"]')!.textContent).to.contain('Kept 2 of 3');
    expect(sinkTexts().length).to.equal(before);
    el.preparedWords = { ...prepared, revision: 2, totalWeight: 4, counts: { sourceCount: 4, validCount: 4, invalidCount: 0 } };
    await el.updateComplete;
    await aTimeout(40);
    expect(sinkTexts().some(text => text.includes('Kept 2 of 4'))).to.equal(true);
  });

  it('prevents page scrolling for an auto-repeated Space without re-activating', async () => {
    const el = await fixture<LyraWordCloud>(html`<lr-word-cloud .words=${[{ text: 'alpha', weight: 1 }]}></lr-word-cloud>`);
    await focusByKeyboard(svg(el));
    let activations = 0;
    el.addEventListener('lr-word-activate', () => { activations++; });
    const repeat = new KeyboardEvent('keydown', { key: ' ', repeat: true, bubbles: true, composed: true, cancelable: true });
    svg(el).dispatchEvent(repeat);
    expect([repeat.defaultPrevented, activations]).to.deep.equal([true, 0]);
  });
});

import { aTimeout, expect, fixture, html } from '@open-wc/testing';
import '../../lr-word-cloud.js';
import type { LyraWordCloud } from '../../lr-word-cloud.js';
import { layoutWordCloud } from './word-cloud-layout.js';
import { invalidateLyraTheme } from '../../../internal/theme-watcher.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const WORDS = [{ text: 'alpha', weight: 10 }, { text: 'beta', weight: 5 }, { text: 'gamma', weight: 1 }];
const svgOf = (el: LyraWordCloud) => el.shadowRoot!.querySelector<SVGSVGElement>('svg')!;
const pressedRing = (el: LyraWordCloud) => el.shadowRoot!.querySelector('[part="focus-ring"][data-pressed]') !== null;
const fontSizes = (el: LyraWordCloud) => [...el.shadowRoot!.querySelectorAll('[part="word"]')]
  .map((node) => `${node.textContent}:${node.getAttribute('font-size')}`).sort();

function pointerDown(el: LyraWordCloud, text: string, button = 0): void {
  const word = [...el.shadowRoot!.querySelectorAll<SVGTextElement>('[part="word"]')].find((node) => node.textContent === text)!;
  const point = new DOMPoint(Number(word.getAttribute('x')), Number(word.getAttribute('y'))).matrixTransform(svgOf(el).getScreenCTM()!);
  svgOf(el).dispatchEvent(new PointerEvent('pointerdown', {
    clientX: point.x, clientY: point.y, pointerId: 1, button, buttons: button === 0 ? 1 : 2, bubbles: true, composed: true,
  }));
}

for (const scale of ['linear', 'sqrt'] as const) {
  for (const reversed of [false, true]) {
    it(`keeps extreme ${reversed ? 'reversed' : 'forward'} finite domains bounded through ${scale} layout and SVG rendering`, async () => {
      const domain: [number, number] = reversed ? [1e308, -1e308] : [-1e308, 1e308];
      const words = [{ text: 'low', weight: 0 }, { text: 'high', weight: 1e308 }, { text: 'negative', weight: -1 }];
      const result = layoutWordCloud(words, { domain, scale, minFontSize: 12, maxFontSize: 48, wordRotation: 'none', measureText: (text, size) => text.length * size / 2 });
      expect(result.placed.length).to.equal(3);
      expect(result.skippedCount).to.equal(0);
      const lowSize = 12 + (scale === 'sqrt' ? Math.sqrt(0.5) : 0.5) * 36;
      expect(result.placed.find((word) => word.text === 'low')?.fontSize).to.be.closeTo(lowSize, 0.001);
      expect(result.placed.find((word) => word.text === 'high')?.fontSize).to.equal(48);
      expect(result.placed.find((word) => word.text === 'negative')?.weight).to.equal(0);
      expect([result.width, result.height, ...result.placed.flatMap((word) => [word.x, word.y, word.width, word.height, word.fontSize])].every(Number.isFinite)).to.equal(true);
      const element = await fixture<LyraWordCloud>(html`<lr-word-cloud .domain=${domain} .words=${words} scale=${scale} min-font-size="12" max-font-size="48"></lr-word-cloud>`);
      const rendered = [...element.shadowRoot!.querySelectorAll<SVGTextElement>('[part="word"]')];
      expect(rendered.length).to.equal(3);
      const word = (name: string) => rendered.find((node) => node.textContent === name)!;
      expect(Number(word('low').getAttribute('font-size'))).to.be.closeTo(lowSize, 0.001);
      expect(Number(word('high').getAttribute('font-size'))).to.equal(48);
      expect(rendered.every((node) => Number.isFinite(node.getBBox().width) && node.getBBox().width > 0)).to.equal(true);
      const viewBox = element.shadowRoot!.querySelector('svg')!.viewBox.baseVal;
      expect([viewBox.x, viewBox.y, viewBox.width, viewBox.height].every(Number.isFinite)).to.equal(true);
      expect(viewBox.width).to.be.greaterThan(0);
      expect(viewBox.height).to.be.greaterThan(0);
      expect(element.shadowRoot!.textContent).not.to.contain('NaN');
    });
  }
}

describe('word-cloud interaction and description state', () => {
  it('removes the reflected svg description once the host aria-describedby is removed', async function () {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <span id="word-cloud-removable-note">Note</span>
      <lr-word-cloud aria-describedby="word-cloud-removable-note" .words=${WORDS}></lr-word-cloud>
    </div>`);
    const el = wrapper.querySelector('lr-word-cloud')!;
    await el.updateComplete;
    const svg = svgOf(el);
    if (!Reflect.has(svg, 'ariaDescribedByElements')) this.skip();
    const described = () => (svg.ariaDescribedByElements ?? []).map((node) => node.id);
    expect(described()).to.deep.equal(['word-cloud-removable-note']);
    el.removeAttribute('aria-describedby');
    await el.updateComplete;
    expect([svg.getAttribute('aria-describedby'), described().length]).to.deep.equal([null, 0]);
  });

  it('does not carry a pointer press into a replacement layout', async () => {
    const el = await fixture<LyraWordCloud>(html`<lr-word-cloud style="inline-size: 320px; block-size: 192px" .words=${WORDS}></lr-word-cloud>`);
    pointerDown(el, 'alpha');
    await el.updateComplete;
    expect(pressedRing(el)).to.equal(true);
    el.words = [{ text: 'delta', weight: 4 }, { text: 'epsilon', weight: 2 }];
    await el.updateComplete;
    svgOf(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="focus-ring"]') !== null).to.equal(true);
    expect(pressedRing(el)).to.equal(false);
  });

  it('ignores a secondary-button press', async () => {
    const el = await fixture<LyraWordCloud>(html`<lr-word-cloud style="inline-size: 320px; block-size: 192px" .words=${WORDS}></lr-word-cloud>`);
    pointerDown(el, 'beta', 2);
    await el.updateComplete;
    expect(pressedRing(el)).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="focus-ring"]') !== null).to.equal(false);
  });

  it('falls back to the data-derived scale for a malformed domain without throwing', async () => {
    const el = await fixture<LyraWordCloud>(html`<lr-word-cloud .words=${WORDS} min-font-size="10" max-font-size="40"></lr-word-cloud>`);
    const baseline = fontSizes(el);
    const revocable = Proxy.revocable([0, 100], {});
    revocable.revoke();
    const malformed: unknown[] = [5, {}, 'ab', { 0: 0, 1: 100 }, revocable.proxy];
    for (const [index, domain] of malformed.entries()) {
      el.domain = domain as never;
      await el.updateComplete;
      expect(fontSizes(el), `malformed domain #${index}`).to.deep.equal(baseline);
    }
    el.domain = [0, 100];
    await el.updateComplete;
    expect(fontSizes(el)).to.not.deep.equal(baseline);
  });

  it('repaints without relayout for a palette-only theme change after words arrive late', async () => {
    const el = await fixture<LyraWordCloud>(html`<lr-word-cloud word-rotation="mixed"></lr-word-cloud>`);
    el.words = WORDS;
    await el.updateComplete;
    const viewBox = svgOf(el).getAttribute('viewBox');
    let refreshes = 0;
    const originalRefresh = el.refreshTheme.bind(el);
    el.refreshTheme = () => { refreshes += 1; originalRefresh(); };
    try {
      el.style.setProperty('--lr-word-cloud-color-1', 'rgb(9, 9, 9)');
      invalidateLyraTheme(el);
      await aTimeout(0);
      await el.updateComplete;
      const alpha = [...el.shadowRoot!.querySelectorAll('[part="word"]')].find((node) => node.textContent === 'alpha')!;
      expect([refreshes, svgOf(el).getAttribute('viewBox'), alpha.getAttribute('fill')]).to.deep.equal([0, viewBox, 'rgb(9, 9, 9)']);
    } finally {
      el.refreshTheme = originalRefresh;
    }
  });

  it('keeps the keyboard ring inside the scrolling base and lets a flex parent shrink the host', async () => {
    const many = Array.from({ length: 24 }, (_, index) => ({ text: `entry${index}`, weight: 24 - index }));
    const wrapper = await fixture<HTMLDivElement>(html`<div style="display:flex; inline-size:120px">
      <lr-word-cloud .words=${many} min-font-size="12" max-font-size="40"></lr-word-cloud>
    </div>`);
    const el = wrapper.querySelector('lr-word-cloud')!;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(el.getBoundingClientRect().width).to.be.at.most(120.5);
    expect(base.scrollWidth).to.be.greaterThan(base.clientWidth);
    await focusByKeyboard(svgOf(el));
    const ring = getComputedStyle(svgOf(el));
    expect(ring.outlineStyle).to.equal('solid');
    expect(parseFloat(ring.outlineOffset) + parseFloat(ring.outlineWidth)).to.be.at.most(0);
  });
});

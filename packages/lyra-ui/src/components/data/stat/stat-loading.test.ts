import { expect, fixture, html } from '@open-wc/testing';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-stat.js';
import type { LyraStat } from '../../lr-stat.js';

const part = (el: LyraStat, name: string): HTMLElement | null => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`);

describe('lr-stat loading', () => {
  it('renders a skeleton in place of the value, busy and without announcing text', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat label="Revenue" value="1,234" unit="EUR" loading></lr-stat>`);
    expect(el.getAttribute('aria-busy')).to.equal('true');
    const skeleton = part(el, 'value-skeleton')!;
    expect(skeleton).to.exist;
    expect(skeleton.getAttribute('aria-hidden')).to.equal('true');
    expect(part(el, 'value')!.textContent!.trim()).to.equal('');
    expect(getComputedStyle(part(el, 'unit')!).display).to.equal('none');
  });

  it('keeps the tile size stable when the real value arrives', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat label="Revenue" value="12345" loading style="inline-size: 240px"></lr-stat>`);
    const loadingHeight = el.getBoundingClientRect().height;
    el.loading = false;
    await el.updateComplete;
    expect(el.hasAttribute('aria-busy')).to.equal(false);
    expect(Math.abs(el.getBoundingClientRect().height - loadingHeight)).to.be.lessThan(2);
    expect(part(el, 'value')!.textContent).to.contain('12345');
    expect(part(el, 'value-skeleton') === null).to.equal(true);
  });

  it('sizes the skeleton from --lr-stat-skeleton-width and stops pulsing under reduced motion', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="1" loading style="--lr-stat-skeleton-width: 77px"></lr-stat>`);
    const skeleton = part(el, 'value-skeleton')!;
    expect(skeleton.getBoundingClientRect().width).to.be.closeTo(77, 1);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    expect(getComputedStyle(skeleton).animationName === 'none').to.equal(reduced);
  });

  it('exposes no stale unit or exact value while the skeleton stands in for the value', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat label="Latency" value="42" unit="ms" exact-value="42.03 ms" loading></lr-stat>`);
    const value = part(el, 'value')!;
    const unitId = part(el, 'unit')!.id;
    const exposure = () => [value.getAttribute('title'), value.getAttribute('tabindex'), value.getAttribute('aria-describedby'),
      (value.getAttribute('aria-labelledby') ?? '').split(' ').includes(unitId), el.shadowRoot!.querySelectorAll('.exact-reveal').length];
    expect(exposure()).to.deep.equal([null, null, null, false, 0]);
    el.loading = false;
    await el.updateComplete;
    expect(exposure()).to.deep.equal(['42.03 ms', '0', `${value.id}-exact`, true, 1]);
    const linked = await fixture<LyraStat>(html`<lr-stat label="Latency" value="42" unit="ms" exact-value="42.03 ms" href="#x" loading></lr-stat>`);
    const anchor = linked.shadowRoot!.querySelector('a')!;
    expect([anchor.textContent!.trim(), anchor.hasAttribute('aria-describedby')]).to.deep.equal(['Latency', false]);
    linked.loading = false;
    await linked.updateComplete;
    expect([anchor.textContent!.trim(), anchor.hasAttribute('aria-describedby')]).to.deep.equal(['Latency 42 ms', true]);
  });

  it('stops pulsing under an application reduced-motion scope', async () => {
    const response = await fetch(new URL('../../../preferences.css', import.meta.url));
    expect(response.ok).to.equal(true);
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(await response.text());
    const previousSheets = document.adoptedStyleSheets;
    document.adoptedStyleSheets = [...previousSheets, sheet];
    try {
      await setReducedMotion('no-preference');
      const scope = await fixture<HTMLDivElement>(html`<div data-lr-motion="system"><lr-stat value="1" loading></lr-stat></div>`);
      const skeleton = part(scope.querySelector<LyraStat>('lr-stat')!, 'value-skeleton')!;
      expect(getComputedStyle(skeleton).animationName).to.equal('lr-loading-block-pulse');
      scope.setAttribute('data-lr-motion', 'reduce');
      expect(getComputedStyle(skeleton).animationName).to.equal('none');
      scope.setAttribute('data-lr-motion', 'system');
      expect(getComputedStyle(skeleton).animationName).to.equal('lr-loading-block-pulse');
    } finally {
      document.adoptedStyleSheets = previousSheets;
      await setReducedMotion('no-preference');
    }
  });

  it('keeps the loading placeholder outlined under forced colors', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat value="1" loading></lr-stat>`);
    const skeleton = part(el, 'value-skeleton')!;
    expect(getComputedStyle(skeleton).outlineStyle).to.equal('none');
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const computed = getComputedStyle(skeleton);
      expect(computed.outlineStyle).to.equal('solid');
      expect(Number.parseFloat(computed.outlineOffset)).to.be.lessThan(0);
    } finally {
      await setForcedColors('none');
    }
  });

  it('is inert when unset', async () => {
    const el = await fixture<LyraStat>(html`<lr-stat label="Revenue" value="9"></lr-stat>`);
    expect(el.loading).to.equal(false);
    expect(el.hasAttribute('aria-busy')).to.equal(false);
    expect(part(el, 'value-skeleton') === null).to.equal(true);
  });
});

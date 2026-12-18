import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-scroller.js';
import type { LyraScroller } from './scroller.class.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';

const part = (el: LyraScroller, name: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;

/** The computed form of a system colour keyword in the current (forced) palette. */
function systemColor(keyword: string, property: 'color' | 'backgroundColor' = 'color'): string {
  const probe = document.createElement('span');
  probe.style.setProperty(property === 'color' ? 'color' : 'background-color', keyword);
  document.body.append(probe);
  try {
    return getComputedStyle(probe)[property];
  } finally {
    probe.remove();
  }
}

async function overflowingScroller(markup = html`<lr-scroller controls style="inline-size:120px">
  <div style="inline-size:600px">wide content</div>
</lr-scroller>`): Promise<LyraScroller> {
  const el = await fixture<LyraScroller>(markup);
  await waitUntil(() => !(part(el, 'next') as HTMLButtonElement).disabled, 'next control never enabled');
  return el;
}

describe('lr-scroller hardening', () => {
  it('normalizes an unsupported orientation attribute and property write to horizontal', async () => {
    const el = await fixture<LyraScroller>(html`<lr-scroller orientation="diagonal"><div>x</div></lr-scroller>`);
    expect([el.orientation, el.getAttribute('orientation')]).to.deep.equal(['horizontal', 'horizontal']);
    (el as unknown as { orientation: string }).orientation = 'sideways';
    await el.updateComplete;
    expect([el.orientation, el.getAttribute('orientation')]).to.deep.equal(['horizontal', 'horizontal']);
    el.orientation = 'vertical';
    await el.updateComplete;
    expect(el.getAttribute('orientation')).to.equal('vertical');
  });

  it('scrolls an unsupported orientation along the inline axis it renders', async () => {
    const el = await overflowingScroller(html`<lr-scroller controls scroll-step="40"
      style="inline-size:120px"><div style="inline-size:600px">wide content</div></lr-scroller>`);
    (el as unknown as { orientation: string }).orientation = 'diagonal';
    await el.updateComplete;
    const viewport = part(el, 'viewport');
    const calls: ScrollToOptions[] = [];
    viewport.scrollBy = ((options: ScrollToOptions) => {
      calls.push(options);
    }) as typeof viewport.scrollBy;
    part(el, 'next').click();
    expect(calls.map((call) => [call.left, call.top])).to.deep.equal([[40, undefined]]);
  });

  it('scrolls its controls instantly under an inherited data-lr-motion="reduce"', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div data-lr-motion="reduce">
      <lr-scroller controls scroll-step="50" style="inline-size:120px">
        <div style="inline-size:600px">wide content</div>
      </lr-scroller>
    </div>`);
    const el = wrapper.querySelector<LyraScroller>('lr-scroller')!;
    await waitUntil(() => !(part(el, 'next') as HTMLButtonElement).disabled, 'next control never enabled');
    part(el, 'next').click();
    expect(Math.round(Math.abs(part(el, 'viewport').scrollLeft))).to.equal(50);
    part(el, 'next').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }));
    const viewport = part(el, 'viewport');
    expect(Math.round(Math.abs(viewport.scrollLeft))).to.equal(viewport.scrollWidth - viewport.clientWidth);
  });

  it('defers control scrolling to the viewport scroll-behavior when motion is not reduced', async () => {
    const el = await overflowingScroller();
    const viewport = part(el, 'viewport');
    const behaviors: (ScrollBehavior | undefined)[] = [];
    viewport.scrollBy = ((options: ScrollToOptions) => {
      behaviors.push(options.behavior);
    }) as typeof viewport.scrollBy;
    viewport.scrollTo = ((options: ScrollToOptions) => {
      behaviors.push(options.behavior);
    }) as typeof viewport.scrollTo;
    part(el, 'next').click();
    part(el, 'next').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }));
    expect(behaviors).to.deep.equal(['auto', 'auto']);
  });

  it('keeps focus in the scroller when the focused control is removed by controls=false', async () => {
    const el = await overflowingScroller();
    await focusByKeyboard(part(el, 'next'));
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('control next');
    el.controls = false;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('viewport');
  });

  it('lets a present host aria-label win over an empty accessibleLabel property', async () => {
    const el = await fixture<LyraScroller>(html`<lr-scroller aria-label="Gallery"><div>x</div></lr-scroller>`);
    el.accessibleLabel = '';
    await el.updateComplete;
    expect(el.getAttribute('aria-label')).to.equal('Gallery');
    expect(part(el, 'viewport').getAttribute('aria-label')).to.equal('Gallery');
  });

  it('still lets an explicit empty accessibleLabel blank the viewport name without a host attribute', async () => {
    const el = await fixture<LyraScroller>(html`<lr-scroller label="Items"><div>x</div></lr-scroller>`);
    el.accessibleLabel = '';
    await el.updateComplete;
    expect(part(el, 'viewport').getAttribute('aria-label')).to.equal('');
  });

  it('paints forced-colors hover feedback and a GrayText disabled control', async function () {
    this.timeout(15000);
    const el = await overflowingScroller();
    try {
      await setForcedColors('active');
    } catch {
      this.skip();
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const previous = part(el, 'previous') as HTMLButtonElement;
      const next = part(el, 'next') as HTMLButtonElement;
      expect(previous.disabled).to.equal(true);
      // The control transitions between palettes, so wait for the settled paint.
      await waitUntil(() => getComputedStyle(previous).color === systemColor('GrayText'), 'disabled control never painted GrayText');
      expect(getComputedStyle(previous).opacity).to.equal('1');
      await hoverUntilMatched(next, 'next control never hovered');
      await waitUntil(
        () => getComputedStyle(next).backgroundColor === systemColor('Highlight', 'backgroundColor'),
        'hovered control never painted Highlight',
      );
      await waitUntil(
        () => getComputedStyle(next).color === systemColor('HighlightText'),
        'hovered control never painted HighlightText',
      );
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('renders no template whitespace with controls under white-space: pre-wrap', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap"><lr-scroller controls
      style="inline-size:120px"><div style="inline-size:600px">wide</div></lr-scroller></div>`);
    const el = wrapper.querySelector<LyraScroller>('lr-scroller')!;
    await el.updateComplete;
    expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
  });
});

it('reflects the default orientation on first render', async () => {
  const el = await fixture<LyraScroller>(html`<lr-scroller><div>x</div></lr-scroller>`);
  expect(el.getAttribute('orientation')).to.equal('horizontal');
});

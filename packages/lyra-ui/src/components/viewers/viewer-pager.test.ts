import { expect, fixture, html } from '@open-wc/testing';
import { LyraElement } from '../../internal/lyra-element.js';
import { setReducedMotion } from '../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import {
  captureFocusedButtonPart,
  keepPagerFocus,
  renderViewerPagerButton,
  viewerPagerStyles,
} from './viewer-pager.js';

class ViewerPagerFixture extends LyraElement {
  static override styles = [LyraElement.styles, viewerPagerStyles];
  prevDisabled = false;
  nextDisabled = false;
  protected override render() {
    return html`${renderViewerPagerButton('previous', 'Previous', this.prevDisabled, () => {})}${renderViewerPagerButton('next', 'Next', this.nextDisabled, () => {})}`;
  }
}
if (!customElements.get('test-viewer-pager')) customElements.define('test-viewer-pager', ViewerPagerFixture);

class ViewerPagerLifecycleFixture extends LyraElement {
  static override styles = [LyraElement.styles, viewerPagerStyles];
  showPrevious = true;
  prevDisabled = false;
  nextDisabled = false;
  nextInert = false;
  protected override render() {
    return html`<div tabindex="-1" class="fallback">${this.showPrevious ? renderViewerPagerButton('previous', 'Previous', this.prevDisabled, () => {}) : ''}<span ?inert=${this.nextInert}>${renderViewerPagerButton('next', 'Next', this.nextDisabled, () => {})}</span></div>`;
  }
}
if (!customElements.get('test-viewer-pager-lifecycle')) customElements.define('test-viewer-pager-lifecycle', ViewerPagerLifecycleFixture);

describe('shared viewer pager', () => {
  it('keeps a visible hit target and removes transitions under reduced motion', async () => {
    await setReducedMotion('no-preference');
    try {
      const viewer = await fixture<ViewerPagerFixture>(html`<test-viewer-pager></test-viewer-pager>`);
      const button = viewer.shadowRoot!.querySelector<HTMLButtonElement>('button')!;
      expect(button.getAttribute('aria-label')).to.equal('Previous');
      expect(button.getAttribute('part')).to.equal('previous-button');
      expect(button.getBoundingClientRect().width).to.be.greaterThan(0);
      for (const part of ['previous-button', 'next-button'] as const) {
        const pagerButton = viewer.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${part}"]`)!;
        const glyph = pagerButton.querySelector<SVGSVGElement>('svg')!;
        expect(getComputedStyle(pagerButton).lineHeight).to.equal('0px');
        const box = pagerButton.getBoundingClientRect();
        const ink = glyph.getBoundingClientRect();
        expect(Math.abs((ink.left + ink.width / 2) - (box.left + box.width / 2))).to.be.at.most(0.5);
        expect(Math.abs((ink.top + ink.height / 2) - (box.top + box.height / 2))).to.be.at.most(0.5);
      }
      await setReducedMotion('reduce');
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      expect(getComputedStyle(button).transitionDuration).to.equal('0s');
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('transfers keyboard focus to the paired pager button when the focused one disables', async () => {
    const viewer = await fixture<ViewerPagerFixture>(html`<test-viewer-pager></test-viewer-pager>`);
    const prev = viewer.shadowRoot!.querySelector<HTMLButtonElement>('[part="previous-button"]')!;
    const next = viewer.shadowRoot!.querySelector<HTMLButtonElement>('[part="next-button"]')!;
    expect(captureFocusedButtonPart(viewer)).to.equal(null);
    await focusByKeyboard(prev);
    const part = captureFocusedButtonPart(viewer);
    expect(part).to.equal('previous-button');
    keepPagerFocus(viewer, part);
    expect(viewer.shadowRoot!.activeElement === prev).to.equal(true);
    viewer.prevDisabled = true;
    viewer.requestUpdate();
    await viewer.updateComplete;
    keepPagerFocus(viewer, part);
    expect(viewer.shadowRoot!.activeElement === next).to.equal(true);
    keepPagerFocus(viewer, null);
  });

  it('restores focus when the focused pager button unmounts, skipping inert twins and using a fallback', async () => {
    const viewer = await fixture<ViewerPagerLifecycleFixture>(html`<test-viewer-pager-lifecycle></test-viewer-pager-lifecycle>`);
    const root = viewer.shadowRoot!;
    const fallback = root.querySelector<HTMLElement>('.fallback')!;
    await focusByKeyboard(root.querySelector<HTMLButtonElement>('[part="previous-button"]')!);
    let part = captureFocusedButtonPart(viewer);
    viewer.showPrevious = false;
    viewer.requestUpdate();
    await viewer.updateComplete;
    keepPagerFocus(viewer, part);
    expect(root.activeElement === root.querySelector('[part="next-button"]'), 'unmounted button hands focus to its twin').to.equal(true);

    viewer.showPrevious = true;
    viewer.requestUpdate();
    await viewer.updateComplete;
    await focusByKeyboard(root.querySelector<HTMLButtonElement>('[part="previous-button"]')!);
    part = captureFocusedButtonPart(viewer);
    viewer.prevDisabled = true;
    viewer.nextInert = true;
    viewer.requestUpdate();
    await viewer.updateComplete;
    keepPagerFocus(viewer, part, undefined, fallback);
    expect(root.activeElement === fallback, 'an inert twin is skipped for the fallback').to.equal(true);

    viewer.prevDisabled = false;
    viewer.nextInert = false;
    viewer.requestUpdate();
    await viewer.updateComplete;
    await focusByKeyboard(root.querySelector<HTMLButtonElement>('[part="previous-button"]')!);
    part = captureFocusedButtonPart(viewer);
    viewer.prevDisabled = true;
    viewer.nextDisabled = true;
    viewer.requestUpdate();
    await viewer.updateComplete;
    keepPagerFocus(viewer, part, undefined, fallback);
    expect(root.activeElement === fallback, 'both buttons disabled').to.equal(true);
  });

  it('does not steal focus that moved elsewhere', async () => {
    const viewer = await fixture<ViewerPagerLifecycleFixture>(html`<test-viewer-pager-lifecycle></test-viewer-pager-lifecycle>`);
    const root = viewer.shadowRoot!;
    const outside = await fixture<HTMLButtonElement>(html`<button>Outside</button>`);
    await focusByKeyboard(root.querySelector<HTMLButtonElement>('[part="previous-button"]')!);
    const part = captureFocusedButtonPart(viewer);
    await focusByKeyboard(outside);
    viewer.showPrevious = false;
    viewer.requestUpdate();
    await viewer.updateComplete;
    keepPagerFocus(viewer, part);
    expect(document.activeElement === outside).to.equal(true);
  });
});

describe('focus after a pager button is gone', () => {
  const twins = new Map([['previous-button', 'next-button']]);
  async function pager(): Promise<{ host: HTMLElement; button: (name: string) => HTMLButtonElement; fallback: HTMLElement }> {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<button part="previous-button">1</button><button part="next-button">2</button><button class="other">3</button><div tabindex="-1">4</div>';
    return { host, button: (name) => root.querySelector(name)!, fallback: root.querySelector('div')! };
  }

  it('goes to the fallback when neither button can take it, and nowhere without one', async () => {
    for (const usable of [true, false]) {
      const { host, button, fallback } = await pager();
      button('[part="previous-button"]').disabled = button('[part="next-button"]').disabled = true;
      if (!usable) fallback.remove();
      keepPagerFocus(host, 'previous-button', twins, fallback);
      expect(host.shadowRoot!.activeElement === (usable ? fallback : null)).to.equal(true);
    }
  });

  it('is not taken from another control of the viewer', async () => {
    const { host, button, fallback } = await pager();
    button('.other').focus();
    button('[part="previous-button"]').disabled = true;
    keepPagerFocus(host, 'previous-button', twins, fallback);
    expect(host.shadowRoot!.activeElement?.className).to.equal('other');
  });
});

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

describe('shared viewer pager', () => {
  it('keeps a visible hit target and removes transitions under reduced motion', async () => {
    await setReducedMotion('no-preference');
    try {
      const viewer = await fixture<ViewerPagerFixture>(html`<test-viewer-pager></test-viewer-pager>`);
      const button = viewer.shadowRoot!.querySelector<HTMLButtonElement>('button')!;
      expect(button.getAttribute('aria-label')).to.equal('Previous');
      expect(button.getAttribute('part')).to.equal('previous-button');
      expect(button.getBoundingClientRect().width).to.be.greaterThan(0);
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
});

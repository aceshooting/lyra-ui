import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-split-panel.js';
import type { LyraSplitPanel } from './split-panel.class.js';

for (const primary of ['start', 'end'] as const) {
  for (const canceled of [false, true]) {
    it(`proposes ${primary}-edge percentages and pixels with cancellation=${canceled}`, async () => {
      const element = await fixture<LyraSplitPanel>(html`<lr-split-panel primary=${primary} style="inline-size:400px;block-size:100px"></lr-split-panel>`);
      await waitUntil(() => element.positionInPixels > 0);
      element.position = 30;
      await element.updateComplete;
      const before = { position: element.position, positionInPixels: element.positionInPixels };
      let proposal: { position: number; positionInPixels: number } | undefined;
      let commits = 0;
      element.addEventListener('lr-reposition-request', event => {
        proposal = event.detail;
        if (canceled) event.preventDefault();
      });
      element.addEventListener('lr-reposition', () => commits++);
      const divider = element.shadowRoot!.querySelector<HTMLElement>('[part~="divider"]')!;
      divider.focus();
      divider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      await element.updateComplete;
      expect(proposal !== undefined).to.equal(true);
      const size = before.positionInPixels / (before.position / 100);
      expect(proposal!.position).to.be.closeTo(proposal!.positionInPixels / size * 100, 0.001);
      expect(element.position).to.be.closeTo(canceled ? before.position : proposal!.position, 0.001);
      expect(element.positionInPixels).to.be.closeTo(canceled ? before.positionInPixels : proposal!.positionInPixels, 0.001);
      expect(commits).to.equal(canceled ? 0 : 1);
      proposal = undefined;
      element.position = 45;
      await element.updateComplete;
      expect(proposal).to.equal(undefined);
      expect(commits).to.equal(canceled ? 0 : 1);
    });
  }
}

describe('split-panel divider keyboard and paint', () => {
  it('leaves modified arrows to the browser', async () => {
    const element = await fixture<LyraSplitPanel>(html`<lr-split-panel position="40" style="inline-size:400px;block-size:100px"></lr-split-panel>`);
    await waitUntil(() => element.positionInPixels > 0);
    const divider = element.shadowRoot!.querySelector<HTMLElement>('[part~="divider"]')!;
    for (const init of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      const event = new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true, ...init });
      divider.dispatchEvent(event);
      expect(event.defaultPrevented, JSON.stringify(init)).to.equal(false);
    }
    expect(element.position).to.equal(40);
  });

  it('tints a keyboard-focused divider with the hover color', async () => {
    const element = await fixture<LyraSplitPanel>(html`<lr-split-panel
      style="inline-size:400px;block-size:100px;--lr-split-panel-divider-hover-color: rgb(70, 80, 90)"></lr-split-panel>`);
    const divider = element.shadowRoot!.querySelector<HTMLElement>('[part~="divider"]')!;
    await focusByKeyboard(divider);
    await waitUntil(() => getComputedStyle(divider).backgroundColor === 'rgb(70, 80, 90)', 'focus-visible divider paint');
  });
});

describe('split-panel divider keyboard focus', () => {
  it('paints the hover color on keyboard focus', async () => {
    const element = await fixture<LyraSplitPanel>(html`<lr-split-panel style="inline-size:400px;block-size:100px;--lr-split-panel-divider-hover-color: rgb(10, 20, 30)"></lr-split-panel>`);
    const divider = element.shadowRoot!.querySelector<HTMLElement>('[part~="divider"]')!;
    const resting = getComputedStyle(divider).backgroundColor;
    await focusByKeyboard(divider);
    await waitUntil(() => getComputedStyle(divider).backgroundColor === 'rgb(10, 20, 30)', 'the focused divider did not take the hover color');
    expect(resting).to.not.equal('rgb(10, 20, 30)');
  });
});

describe('split-panel measured reflection and pre-layout writes', () => {
  it('reflects a measured position without re-entering the position setter', async () => {
    const element = await fixture<LyraSplitPanel>(html`<lr-split-panel primary="start" position-in-pixels="100"
      style="inline-size:400px;block-size:100px"></lr-split-panel>`);
    await waitUntil(() => element.getAttribute('position') === '25');
    const baseElement = element.shadowRoot!.querySelector('[part~="base"]')!;
    const originalRect = Element.prototype.getBoundingClientRect;
    let baseReads = 0;
    Element.prototype.getBoundingClientRect = function (this: Element): DOMRect {
      if (this === baseElement) baseReads += 1;
      return originalRect.call(this);
    };
    try {
      element.style.inlineSize = '500px';
      (element as unknown as { measureAndSynchronize(initial: boolean): void }).measureAndSynchronize(false);
    } finally {
      Element.prototype.getBoundingClientRect = originalRect;
    }
    expect(element.getAttribute('position')).to.equal('20');
    expect(baseReads, 'one measurement, no setter round trip').to.equal(1);
  });

  it('ignores a non-finite position-in-pixels written before the first layout', async () => {
    const element = await fixture<LyraSplitPanel>(html`<lr-split-panel position-in-pixels="abc"
      style="inline-size:400px;block-size:100px"></lr-split-panel>`);
    await waitUntil(() => element.positionInPixels > 0, 'the split is not collapsed to 0px');
    expect(element.position).to.equal(50);
    const unmounted = document.createElement('lr-split-panel');
    unmounted.positionInPixels = Number.NaN;
    unmounted.setAttribute('default-position', '30');
    unmounted.style.cssText = 'inline-size:400px;block-size:100px';
    document.body.append(unmounted);
    try {
      await unmounted.updateComplete;
      expect(unmounted.position, 'an ignored write leaves default-position in charge').to.equal(30);
    } finally {
      unmounted.remove();
    }
  });

  it('resets once per Enter press, not per auto-repeat', async () => {
    const element = await fixture<LyraSplitPanel>(html`<lr-split-panel default-position="30" position="60"
      style="inline-size:400px;block-size:100px"></lr-split-panel>`);
    await waitUntil(() => element.positionInPixels > 0);
    let requests = 0;
    element.addEventListener('lr-resize-request', (event) => {
      requests += 1;
      event.preventDefault();
    });
    const divider = element.shadowRoot!.querySelector<HTMLElement>('[part~="divider"]')!;
    divider.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const repeated = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true });
    divider.dispatchEvent(repeated);
    expect(requests).to.equal(1);
    expect(repeated.defaultPrevented).to.equal(true);
    expect(element.position).to.equal(60);
  });
});

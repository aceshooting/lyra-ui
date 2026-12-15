import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import '../../lr-responsive-panel.js';
import type { LyraResponsivePanel } from '../../lr-responsive-panel.js';

describe('lr-responsive-panel attribute normalization', () => {
  it('restores defaults on removal, normalizes shape and coerces open', async () => {
    const el = await fixture<LyraResponsivePanel>(html`<lr-responsive-panel mode="inline" shape="start" label="P" overlay-breakpoint="500px"
      >Body</lr-responsive-panel
    >`);
    el.removeAttribute('shape');
    el.removeAttribute('label');
    el.removeAttribute('overlay-breakpoint');
    await el.updateComplete;
    expect(el.shape).to.equal('fullscreen');
    expect(el.label).to.equal('');
    expect(el.overlayBreakpoint).to.equal('768px');
    el.shape = 'end';
    await el.updateComplete;
    el.shape = 'circle' as never;
    await el.updateComplete;
    expect(el.shape).to.equal('fullscreen');
    expect(el.getAttribute('shape')).to.equal('fullscreen');
    el.open = 'yes' as never;
    await el.updateComplete;
    expect(el.open).to.equal(true);
  });
});

describe('lr-responsive-panel allocation', () => {
  it('ignores a zero-size allocation instead of flipping to the overlay', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 1000px"><lr-responsive-panel>Body</lr-responsive-panel></div>`);
    const el = wrapper.querySelector<LyraResponsivePanel>('lr-responsive-panel')!;
    await waitUntil(() => el.effectiveMode === 'inline');
    el.style.display = 'none';
    for (let frame = 0; frame < 4; frame += 1) await nextFrame();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(el.effectiveMode).to.equal('inline');
  });
});

describe('lr-responsive-panel heading name', () => {
  it('skips a hidden heading and names the panel from the visible one', async () => {
    const el = await fixture<LyraResponsivePanel>(html`<lr-responsive-panel mode="overlay" open
      ><div slot="header"><h2 hidden>Stale</h2><h2 aria-hidden="true">Decoration</h2><h2>Visible</h2></div>Body</lr-responsive-panel
    >`);
    await el.updateComplete;
    const owner = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"][role="dialog"], [data-native-modal-carrier]')!;
    await waitUntil(() => owner.getAttribute('aria-label') === 'Visible', 'the visible heading names the panel');
    el.open = false;
  });
});

describe('lr-responsive-panel host description', () => {
  it('describes only the active dialog owner and follows a late target', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><dialog><button>Outer</button></dialog
      ><lr-responsive-panel mode="overlay" label="P" aria-describedby="late">Body</lr-responsive-panel></div>`);
    const outer = wrapper.querySelector('dialog')!;
    const el = wrapper.querySelector<LyraResponsivePanel>('lr-responsive-panel')!;
    outer.showModal();
    try {
      el.open = true;
      await el.updateComplete;
      const carrier = el.shadowRoot!.querySelector<HTMLElement>('[data-native-modal-carrier]');
      expect(carrier, 'the panel presents through a native carrier').not.to.equal(null);
      const late = document.createElement('p');
      late.id = 'late';
      late.textContent = 'Late help';
      wrapper.append(late);
      await waitUntil(() => (carrier!.ariaDescribedByElements ?? []).includes(late), 'the carrier follows the late target');
      const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
      expect((panel.ariaDescribedByElements ?? []).length).to.equal(0);
    } finally {
      el.open = false;
      await el.updateComplete;
      outer.close();
    }
  });
});

describe('lr-responsive-panel template whitespace', () => {
  it('renders no template whitespace under a preserving white-space', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre-wrap"><lr-responsive-panel mode="inline" open
      ><span slot="header">H</span>Body<span slot="footer">F</span></lr-responsive-panel
    ></div>`);
    const el = wrapper.querySelector<LyraResponsivePanel>('lr-responsive-panel')!;
    await el.updateComplete;
    expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
  });
});

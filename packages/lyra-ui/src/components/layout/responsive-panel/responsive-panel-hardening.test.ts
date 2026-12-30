import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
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

describe('lr-responsive-panel narrow query updates, inline focus return, and carrier reparenting', () => {
  it('rebinds narrow-shape media queries on breakpoint and shape updates, falling back to default for blank breakpoints', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <button id="rp-narrow-anchor">Anchor</button>
      <lr-responsive-panel for="rp-narrow-anchor" mode="overlay" shape="popover" narrow-shape="bottom-sheet" narrow-breakpoint="99999px" open
        >Body</lr-responsive-panel
      >
    </div>`);
    const el = wrapper.querySelector<LyraResponsivePanel>('lr-responsive-panel')!;
    await el.updateComplete;
    const base = () => el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    try {
      expect(base().classList.contains('bottom-sheet')).to.equal(true);
      el.narrowBreakpoint = '   ';
      await el.updateComplete;
      expect(base().classList.contains('bottom-sheet')).to.equal(window.matchMedia('(max-width: 40rem)').matches);
      // Switching shape releases the active narrow media query listener.
      el.shape = 'end';
      await el.updateComplete;
      expect(base().classList.contains('end')).to.equal(true);
    } finally {
      el.open = false;
      await el.updateComplete;
    }
  });

  it('restores focus to the opener or a nearby control when an inline panel closes with focus inside', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <button id="neighbor">Neighbor</button>
      <button id="opener">Open inline</button>
      <lr-responsive-panel mode="inline"><button id="inside">Inside</button></lr-responsive-panel>
    </div>`);
    const neighbor = wrapper.querySelector<HTMLButtonElement>('#neighbor')!;
    const opener = wrapper.querySelector<HTMLButtonElement>('#opener')!;
    const inside = wrapper.querySelector<HTMLButtonElement>('#inside')!;
    const el = wrapper.querySelector<LyraResponsivePanel>('lr-responsive-panel')!;
    await el.updateComplete;

    // Connected opener receives focus back on inline close.
    await focusByKeyboard(opener);
    el.open = true;
    await el.updateComplete;
    inside.focus();
    el.open = false;
    await el.updateComplete;
    expect(document.activeElement === opener).to.equal(true);

    // Removed opener falls back to a nearby surviving control instead of dropping to body.
    await focusByKeyboard(opener);
    el.open = true;
    await el.updateComplete;
    inside.focus();
    opener.remove();
    el.open = false;
    await el.updateComplete;
    expect(document.activeElement === neighbor).to.equal(true);
  });

  it('rebinds host description cleanly across rapid reparenting out of a native modal dialog', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <p id="rp-rapid-note">Panel help</p>
      <dialog><lr-responsive-panel mode="overlay" open label="P" aria-describedby="rp-rapid-note">Body</lr-responsive-panel></dialog>
      <section id="rp-staging"></section>
    </div>`);
    const dialog = wrapper.querySelector('dialog')!;
    const staging = wrapper.querySelector('#rp-staging')!;
    const el = wrapper.querySelector<LyraResponsivePanel>('lr-responsive-panel')!;
    dialog.showModal();
    try {
      await el.updateComplete;
      // Moving out of the dialog marks nativeModal.requested before the carrier renders; a second
      // synchronous reparent runs HostDescriptionController.hostConnected while carrier is absent.
      wrapper.append(el);
      staging.append(el);
      await el.updateComplete;
      const carrier = el.shadowRoot!.querySelector<HTMLDialogElement>('dialog[data-native-modal-carrier]');
      await waitUntil(() => carrier?.matches(':modal') === true, 'carrier enters top layer');
      const note = wrapper.querySelector('#rp-rapid-note')!;
      await waitUntil(() => (carrier!.ariaDescribedByElements ?? []).includes(note), 'the carrier keeps the panel description');
      expect(el.open).to.equal(true);
    } finally {
      el.open = false;
      await el.updateComplete;
      dialog.close();
    }
  });
});

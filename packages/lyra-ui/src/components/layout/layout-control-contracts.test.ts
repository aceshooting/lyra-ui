import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../test/wtr-mouse.js';
import '../lr-tab-group.js';
import '../lr-tab.js';
import '../lr-tab-panel.js';
import '../lr-stepper.js';
import '../lr-step.js';
import '../lr-dock-panel.js';
import '../lr-widget.js';
import type { LyraTabGroup } from '../lr-tab-group.js';
import type { LyraStepper } from '../lr-stepper.js';
import type { LyraStep } from '../lr-step.js';
import type { LyraWidget } from '../lr-widget.js';

/** Background of `target` while the primary button holds it down. */
async function pressedBackground(target: HTMLElement): Promise<string> {
  await hoverUntilMatched(target, 'the control never matched :hover');
  await sendMouse({ type: 'down' });
  await waitUntil(() => target.matches(':active'), 'the control never matched :active');
  return getComputedStyle(target).backgroundColor;
}

describe('host click() on descriptor elements', () => {
  it('selects a tab through tab.click(), and leaves a disabled tab alone', async () => {
    const group = await fixture<LyraTabGroup>(html`<lr-tab-group>
      <lr-tab panel="one">One</lr-tab><lr-tab panel="two">Two</lr-tab><lr-tab panel="three" disabled>Three</lr-tab>
      <lr-tab-panel name="one">1</lr-tab-panel><lr-tab-panel name="two">2</lr-tab-panel><lr-tab-panel name="three">3</lr-tab-panel>
    </lr-tab-group>`);
    await group.updateComplete;
    const shown = oneEvent(group, 'lr-tab-show');
    group.querySelector<HTMLElement>('lr-tab[panel="two"]')!.click();
    expect((await shown).detail.name).to.equal('two');
    group.querySelector<HTMLElement>('lr-tab[panel="three"]')!.click();
    await group.updateComplete;
    expect(group.querySelector('lr-tab-panel[name="two"]')!.hasAttribute('active')).to.equal(true);
  });

  it('moves a clickable stepper through step.click(), and leaves a disabled step alone', async () => {
    const stepper = await fixture<LyraStepper>(html`<lr-stepper clickable label="Checkout">
      <lr-step name="cart">Cart</lr-step><lr-step name="ship">Ship</lr-step><lr-step name="pay" disabled>Pay</lr-step>
    </lr-stepper>`);
    await stepper.updateComplete;
    const changed = oneEvent(stepper, 'lr-step-change');
    stepper.querySelector<LyraStep>('lr-step[name="ship"]')!.click();
    await changed;
    expect(stepper.active).to.equal('ship');
    stepper.querySelector<LyraStep>('lr-step[name="pay"]')!.click();
    await stepper.updateComplete;
    expect(stepper.active).to.equal('ship');
  });
});

describe('<lr-dock-panel> toggle glyph slots', () => {
  it('keeps slotted glyphs out of the toggle name and the tab order', async () => {
    const panel = await fixture<HTMLElement>(html`<lr-dock-panel collapsible>
      <span slot="collapse-icon" tabindex="0" id="glyph">X</span>body</lr-dock-panel>`);
    await (panel as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    const toggle = panel.shadowRoot!.querySelector<HTMLElement>('[part="collapse-toggle"]')!;
    const wrapper = toggle.firstElementChild as HTMLElement;
    expect(wrapper.getAttribute('aria-hidden')).to.equal('true');
    expect(wrapper.inert).to.equal(true);
    const glyph = panel.querySelector<HTMLElement>('#glyph')!;
    glyph.focus();
    expect(document.activeElement === glyph).to.equal(false);
    expect(toggle.getAttribute('aria-label')).to.equal('Toggle panel');
    await expect(panel).to.be.accessible();
  });
});

describe('press fills follow the authored hover fill', () => {
  it('mixes a pressed step from --lr-stepper-hover-bg', async () => {
    const stepper = await fixture<LyraStepper>(html`<lr-stepper clickable label="Checkout"
      style="--lr-stepper-hover-bg: rgb(200, 0, 0); --lr-transition-interactive: none">
      <lr-step name="cart">Cart</lr-step><lr-step name="ship">Ship</lr-step></lr-stepper>`);
    await stepper.updateComplete;
    const button = stepper.querySelector<LyraStep>('lr-step[name="ship"]')!.shadowRoot!.querySelector<HTMLElement>('[part="button"]')!;
    try {
      const red = await pressedBackground(button);
      stepper.style.setProperty('--lr-stepper-hover-bg', 'rgb(0, 0, 200)');
      await waitUntil(() => getComputedStyle(button).backgroundColor !== red, 'the pressed fill follows the hover token');
    } finally {
      await resetMouse();
    }
  });
});

describe('storage of the owning window', () => {
  it('persists a widget preference in the storage of the window it was moved to', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const view = frame.contentWindow! as Window & typeof globalThis;
    const writes: string[] = [];
    const own = view.Storage.prototype.setItem;
    view.Storage.prototype.setItem = function (this: Storage, key: string, value: string) { writes.push(key); own.call(this, key, value); };
    const parentWrites: string[] = [];
    const parentOwn = Storage.prototype.setItem;
    Storage.prototype.setItem = function (this: Storage, key: string, value: string) { parentWrites.push(key); parentOwn.call(this, key, value); };
    try {
      const widget = document.createElement('lr-widget') as LyraWidget;
      widget.storageKey = 'owner-window';
      widget.textContent = 'body';
      view.document.body.append(view.document.adoptNode(widget));
      await widget.updateComplete;
      widget.collapsed = true;
      await widget.updateComplete;
      expect(writes).to.include('lr-widget:owner-window');
      expect(parentWrites).to.not.include('lr-widget:owner-window');
    } finally {
      view.Storage.prototype.setItem = own;
      Storage.prototype.setItem = parentOwn;
      localStorage.removeItem('lr-widget:owner-window');
    }
  });
});

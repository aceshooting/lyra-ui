import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-element-picker.js';
import '../../lr-dialog.js';
import type { LyraElementPicker } from '../../lr-element-picker.js';
import type { LyraDialog } from '../../lr-dialog.js';

describe('lr-element-picker overlay-stack coexistence', () => {
  beforeEach(() => setReducedMotion('reduce'));
  afterEach(() => setReducedMotion('no-preference'));

  it('yields capture-phase pointer, click, and keyboard events to an lr-dialog stacked above it', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <button id="page-target">Page target</button>
        <lr-element-picker active></lr-element-picker>
        <lr-dialog label="Above picker"><button id="dialog-action">Action</button></lr-dialog>
      </div>
    `);
    const picker = wrapper.querySelector<LyraElementPicker>('lr-element-picker')!;
    const dialog = wrapper.querySelector<LyraDialog>('lr-dialog')!;
    const action = wrapper.querySelector<HTMLButtonElement>('#dialog-action')!;
    let picked = 0;
    let actionClicks = 0;
    picker.addEventListener('lr-element-pick', () => { picked += 1; });
    action.addEventListener('click', () => { actionClicks += 1; });

    await dialog.show();
    await dialog.updateComplete;

    const down = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, composed: true, isPrimary: true, button: 0 });
    action.dispatchEvent(down);
    expect(down.defaultPrevented, 'picker does not swallow pointerdown while dialog is topmost').to.equal(false);

    const click = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true });
    action.dispatchEvent(click);
    expect(click.defaultPrevented, 'picker does not swallow click while dialog is topmost').to.equal(false);
    expect(actionClicks).to.equal(1);
    expect(picked).to.equal(0);

    const arrow = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true, composed: true });
    action.dispatchEvent(arrow);
    expect(arrow.defaultPrevented, 'picker does not hijack arrow navigation inside a topmost dialog').to.equal(false);
    expect(picker.active).to.equal(true);

    await dialog.close();
    await waitUntil(() => !dialog.open);
    picker.active = false;
    await picker.updateComplete;
  });

  it('yields capture-phase events while a native modal dialog is open above it', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-element-picker active></lr-element-picker>
        <dialog id="native"><button id="native-btn">Native action</button></dialog>
      </div>
    `);
    const picker = wrapper.querySelector<LyraElementPicker>('lr-element-picker')!;
    const native = wrapper.querySelector<HTMLDialogElement>('#native')!;
    const nativeBtn = wrapper.querySelector<HTMLButtonElement>('#native-btn')!;
    let clicks = 0;
    nativeBtn.addEventListener('click', () => { clicks += 1; });

    native.showModal();
    try {
      await waitUntil(() => picker.active);
      const click = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true });
      nativeBtn.dispatchEvent(click);
      expect(click.defaultPrevented, 'picker yields to native modal dialog').to.equal(false);
      expect(clicks).to.equal(1);
    } finally {
      native.close();
      picker.active = false;
      await picker.updateComplete;
    }
  });
});

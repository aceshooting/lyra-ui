import { aTimeout, expect, fixture, nextFrame, waitUntil } from '@open-wc/testing';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { focusAfterPointer, focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-popover.js';
import '../../lr-tooltip.js';

type Popup = HTMLElement & { open: boolean; updateComplete: Promise<unknown> };

const centre = (element: Element): [number, number] => {
  const box = element.getBoundingClientRect();
  return [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)];
};

/** A popup whose `lr-show` listener moves the focus to another control. */
async function setup(tag: string, trigger: string): Promise<{ popup: Popup; button: HTMLElement; events: string[] }> {
  const name = unsafeStatic(tag);
  const root = await fixture<HTMLElement>(staticHtml`<div style="padding:80px">
    <${name} trigger=${trigger} style="--show-delay:0ms;--hide-delay:0ms"><button slot="trigger">Trigger</button>Text</${name}>
    <button id="other" style="margin-inline-start:200px">Other</button>
  </div>`);
  const popup = root.querySelector<Popup>(tag)!;
  await popup.updateComplete;
  const events: string[] = [];
  for (const type of ['lr-show', 'lr-hide']) popup.addEventListener(type, () => events.push(type));
  popup.addEventListener('lr-show', () => root.querySelector<HTMLElement>('#other')!.focus());
  return { popup, button: popup.querySelector('button')!, events };
}

const settled = async (): Promise<void> => { await nextFrame(); await aTimeout(50); };

describe('a listener of lr-show that moves the focus away', () => {
  beforeEach(() => setReducedMotion('reduce'));
  afterEach(async () => { await resetMouse(); await setReducedMotion('no-preference'); });

  for (const tag of ['lr-popover', 'lr-tooltip']) {
    it(`leaves ${tag} open after a click`, async () => {
      const { popup, button, events } = await setup(tag, 'click focus');
      await sendMouse({ type: 'click', position: centre(button) });
      await waitUntil(() => events.length > 0);
      await settled();
      expect([popup.open, ...events, document.activeElement?.id]).to.deep.equal([true, 'lr-show', 'other']);
    });

    it(`leaves ${tag} open while the pointer is over its trigger`, async () => {
      const { popup, button, events } = await setup(tag, 'hover focus');
      await focusAfterPointer(button);
      expect(events).to.deep.equal([]);
      await sendMouse({ type: 'move', position: centre(button) });
      await waitUntil(() => events.length > 0);
      await settled();
      expect([popup.open, ...events, document.activeElement?.id]).to.deep.equal([true, 'lr-show', 'other']);
    });

    it(`closes ${tag} that keyboard focus opened`, async () => {
      const { popup, button, events } = await setup(tag, 'hover focus');
      await focusByKeyboard(button);
      await waitUntil(() => events.length > 1);
      expect([popup.open, ...events]).to.deep.equal([false, 'lr-show', 'lr-hide']);
    });
  }
});

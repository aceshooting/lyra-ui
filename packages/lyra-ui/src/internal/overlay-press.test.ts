import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setReducedMotion } from '../../test/wtr-media.js';
import { resetMouse, sendMouse } from '../../test/wtr-mouse.js';
import '../components/lr-dialog.js';
import '../components/lr-popover.js';
import { activateOverlayStack, type OverlayStackHandle } from './overlay-stack.js';

type Overlay = HTMLElement & { open: boolean; show(): Promise<void> };

const CORNER: [number, number] = [4, 4];
const pause = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

/** A click that an application sends to the backdrop. It does not leave the shadow root. */
const clickInside = (modal: Overlay): void => {
  modal.shadowRoot!.querySelector('[part~="backdrop"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
};

describe('presses that an overlay remembers', () => {
  let modal: Overlay;
  let popup: Overlay;

  beforeEach(async () => {
    await setReducedMotion('reduce');
    const page = await fixture<HTMLElement>(html`<div><lr-dialog label="Modal" light-dismiss>
      <button id="anchor">Anchor</button><lr-popover id="popup" for="anchor"><p id="inside">Popup</p></lr-popover>
    </lr-dialog></div>`);
    modal = page.querySelector<Overlay>('lr-dialog')!;
    popup = page.querySelector<Overlay>('#popup')!;
    await modal.show();
    await popup.show();
    await pause(60);
  });
  afterEach(async () => { await resetMouse(); await setReducedMotion('no-preference'); });

  for (const button of ['right', 'middle'] as const) {
    it(`does not block the backdrop after a ${button} click`, async () => {
      await sendMouse({ type: 'move', position: CORNER });
      await sendMouse({ type: 'down', button });
      await sendMouse({ type: 'up', button });
      popup.open = false;
      await waitUntil(() => !popup.open);
      expect(modal.open).to.equal(true);
      clickInside(modal);
      await waitUntil(() => !modal.open, 'the backdrop closes the modal');
    });
  }

  it('does not block the backdrop for good after a release outside the window', async () => {
    await sendMouse({ type: 'move', position: CORNER });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [-60, -60] });
    await sendMouse({ type: 'up' });
    await sendMouse({ type: 'move', position: CORNER });
    await waitUntil(() => !popup.open);
    // wait-reason: longer than a press waits for its click.
    await pause(700);
    if (modal.open) clickInside(modal);
    await waitUntil(() => !modal.open, 'the backdrop closes the modal');
  });

  it('keeps the owner of a press when the end of the press before it comes late', async () => {
    const late: (() => void)[] = [];
    const original = window.setTimeout;
    const box = popup.querySelector('#inside')!.getBoundingClientRect();
    // Holds back what the overlay code schedules for the end of the first press.
    window.addEventListener('pointerup', () => {
      window.setTimeout = ((run: () => void, ...rest: unknown[]) => {
        late.push(run);
        return Reflect.apply(original, window, [() => undefined, ...rest]) as number;
      }) as typeof window.setTimeout;
    }, { capture: true, once: true });
    window.addEventListener('click', () => { window.setTimeout = original; }, { capture: true, once: true });
    try {
      await sendMouse({ type: 'click', position: [box.x + box.width / 2, box.y + box.height / 2] });
      expect([popup.open, late.length > 0]).to.deep.equal([true, true]);
      await sendMouse({ type: 'move', position: CORNER });
      await sendMouse({ type: 'down' });
      await waitUntil(() => !popup.open, 'the press closes the popup');
      for (const run of late) run();
      await sendMouse({ type: 'up' });
      await pause(60);
      expect(modal.open, 'the modal below stays open').to.equal(true);
    } finally {
      window.setTimeout = original;
    }
  });
});

it('gives a press to the overlay that finishes opening during it', async () => {
  const page = await fixture<HTMLElement>(html`<div>
    <section id="outer"><div tabindex="-1">Outer</div></section>
    <section id="inner"><div tabindex="-1">Inner</div><div id="cover" style="position:fixed;inset:0"></div></section>
  </div>`);
  const handles: OverlayStackHandle[] = [];
  let dismissed = 0;
  const activate = (id: string, onBackdrop: () => void): OverlayStackHandle => {
    const host = page.querySelector<HTMLElement>(`#${id}`)!;
    const handle = activateOverlayStack({
      host, panel: () => host.querySelector('div'), onEscape: () => undefined, onBackdrop, modal: false, trapFocus: false,
    });
    handles.push(handle);
    return handle;
  };
  activate('outer', () => undefined);
  let inner: OverlayStackHandle | undefined;
  page.querySelector('#cover')!.addEventListener('click', () => { inner?.dismissBackdrop(); });
  try {
    await sendMouse({ type: 'move', position: CORNER });
    await sendMouse({ type: 'down' });
    inner = activate('inner', () => { dismissed += 1; });
    await sendMouse({ type: 'up' });
    await waitUntil(() => dismissed === 1, 'the click reaches the new overlay');
  } finally {
    for (const handle of handles.reverse()) handle.deactivate({ restoreFocus: false });
    await resetMouse();
  }
});

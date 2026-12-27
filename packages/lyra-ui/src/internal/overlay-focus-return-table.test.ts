import { expect, fixture, html } from '@open-wc/testing';
import { twoFrames } from '../../test/frames.js';
import '../components/lr-popover.js';
import '../components/lr-tooltip.js';
import { deepActiveElementIn } from './active-element.js';
import { activateNonmodalOverlay, type OverlayHandle } from './nonmodal-overlay-manager.js';

type Popup = HTMLElement & { open: boolean; show(): Promise<void> };

const focused = (): string => {
  const active = deepActiveElementIn(document);
  return active?.id || active?.localName || '';
};
const button = (id: string): HTMLButtonElement => Object.assign(document.createElement('button'), { id, textContent: id });

/** A popup made of plain elements: a trigger and a panel with a button. */
function plainPopup(name: string, parent: HTMLElement): { trigger: HTMLElement; panel: HTMLElement; inner: HTMLElement; open(): OverlayHandle } {
  const trigger = button(`${name}-trigger`);
  const panel = Object.assign(document.createElement('div'), { id: `${name}-panel`, tabIndex: -1 });
  const inner = button(`${name}-inner`);
  panel.append(inner);
  parent.append(trigger, panel);
  return {
    trigger, panel, inner,
    open: () => activateNonmodalOverlay({ host: panel, panel: () => panel, restoreFocusTo: trigger, onEscape: () => undefined }),
  };
}

describe('focus of nonmodal popups', () => {
  interface Scene {
    readonly root: HTMLElement;
    readonly popup: ReturnType<typeof plainPopup>;
    readonly outerHandle: OverlayHandle | undefined;
    handle: OverlayHandle;
  }
  type Step = readonly [name: string, step: (scene: Scene) => void, expected: string];
  const cleanups: (() => void)[] = [];
  afterEach(() => { for (const cleanup of cleanups.splice(0).reverse()) cleanup(); });

  const close = ({ popup, handle }: Scene): void => { handle.deactivate(); popup.panel.hidden = true; };
  const reopen = (scene: Scene): void => { scene.popup.panel.hidden = false; scene.handle = scene.popup.open(); };
  const cover = ({ root }: Scene, passesPress = false): void => {
    const panel = Object.assign(document.createElement('div'), { tabIndex: -1 });
    const field = Object.assign(document.createElement('input'), { id: 'cover-field' });
    field.toggleAttribute('autofocus', true);
    panel.append(field);
    root.append(panel);
    const handle = activateNonmodalOverlay({ host: panel, panel: () => panel, onEscape: () => undefined, ...(passesPress ? { passesPress } : {}) });
    if (!passesPress) handle.focusAutofocus();
    cleanups.push(() => { handle.deactivate({ restoreFocus: false }); });
  };
  const elsewhere = ({ root }: Scene): HTMLElement => root.querySelector<HTMLElement>('#elsewhere')!;
  const nothing = (): void => {};
  const moveAway = (scene: Scene): void => elsewhere(scene).focus();
  const moveAndBlur = (scene: Scene): void => { moveAway(scene); elsewhere(scene).blur(); };
  const loseOpener = (scene: Scene): void => { scene.popup.inner.focus(); scene.popup.trigger.remove(); close(scene); };

  const asks: Record<string, { readonly nested: boolean; ask(scene: Scene): void; readonly steps: readonly Step[] }> = {
    'opening with an autofocus target': {
      nested: false,
      ask: ({ handle }) => { handle.focusAutofocus(); },
      steps: [
        ['nothing', nothing, 'popup-inner'],
        ['close', close, 'popup-trigger'],
        ['close and reopen', (scene) => { close(scene); reopen(scene); }, 'popup-trigger'],
        ['cover', cover, 'cover-field'],
        ['cover with a tooltip', (scene) => cover(scene, true), 'popup-inner'],
        ['the reader moves focus', moveAway, 'elsewhere'],
        ['the reader moves focus and leaves it', moveAndBlur, 'body'],
      ],
    },
    'closing after the opener is gone': {
      nested: false,
      ask: loseOpener,
      steps: [
        ['nothing', nothing, 'popup-neighbour'],
        ['reopen', (scene) => { reopen(scene); scene.popup.inner.focus(); }, 'popup-inner'],
        ['cover', cover, 'cover-field'],
        ['the reader moves focus', moveAway, 'elsewhere'],
      ],
    },
    'closing inside another popup after the opener is gone': {
      nested: true,
      ask: loseOpener,
      steps: [
        ['nothing', nothing, 'popup-neighbour'],
        ['the outer popup closes', ({ outerHandle }) => { outerHandle!.deactivate(); }, 'outer-trigger'],
        ['the reader moves focus', moveAway, 'elsewhere'],
      ],
    },
  };

  for (const [asked, { nested, ask, steps }] of Object.entries(asks)) for (const [name, step, expected] of steps) {
    it(`${asked}, then ${name}`, async () => {
      const root = await fixture<HTMLElement>(html`<div><button id="elsewhere">Elsewhere</button></div>`);
      const outer = plainPopup('outer', root);
      const popup = plainPopup('popup', nested ? outer.panel : root);
      popup.inner.toggleAttribute('autofocus', asked.startsWith('opening'));
      popup.trigger.after(button('popup-neighbour'));
      outer.trigger.focus();
      const outerHandle = nested ? outer.open() : undefined;
      popup.trigger.focus();
      const scene: Scene = { root, popup, outerHandle, handle: popup.open() };
      cleanups.push(() => { scene.handle.deactivate({ restoreFocus: false }); outerHandle?.deactivate({ restoreFocus: false }); });
      ask(scene);
      step(scene);
      await twoFrames();
      expect(focused()).to.equal(expected);
    });
  }

  it('goes to the upper of two lr-popovers', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <button id="lower-trigger">Lower</button>
      <lr-popover id="lower" for="lower-trigger"><input id="lower-field" autofocus>
        <button id="upper-trigger">Upper</button>
        <lr-popover id="upper" for="upper-trigger"><input id="upper-field" autofocus></lr-popover>
      </lr-popover>
    </div>`);
    root.querySelector<HTMLElement>('#lower-trigger')!.focus();
    await root.querySelector<Popup>('#lower')!.show();
    await root.querySelector<Popup>('#upper')!.show();
    await twoFrames();
    expect(focused()).to.equal('upper-field');
  });

  // An interactive tooltip has role="dialog", but it is opened by pointing or focus and so takes none.
  it('stays in the popover below an interactive tooltip', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <button id="lower-trigger">Lower</button>
      <lr-popover id="lower" for="lower-trigger"><input id="lower-field" autofocus><button id="tip-trigger">Tip</button></lr-popover>
      <lr-tooltip id="tip" for="tip-trigger" trigger="manual"><span slot="content">Name <input id="tip-field" autofocus></span></lr-tooltip>
    </div>`);
    root.querySelector<HTMLElement>('#lower-trigger')!.focus();
    await root.querySelector<Popup>('#lower')!.show();
    const tip = root.querySelector<Popup>('#tip')!;
    await tip.show();
    await twoFrames();
    expect([tip.open, focused()]).to.deep.equal([true, 'lower-field']);
  });
});

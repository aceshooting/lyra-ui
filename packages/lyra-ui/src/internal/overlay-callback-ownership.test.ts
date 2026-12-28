import { expect } from '@open-wc/testing';
import { createOverlay } from '../../test/overlay-manager-fixtures.js';
import { deepActiveElementIn } from './active-element.js';
import { activateOverlay, type OverlayActivationOptions } from './overlay-manager.js';

type Overlay = ReturnType<typeof createOverlay>;

const optionsFor = ({ host, panel }: Overlay): OverlayActivationOptions => ({
  host, panel: () => panel, onEscape: () => undefined,
});
const active = (): Element | null => deepActiveElementIn(document);

afterEach(() => {
  for (const host of document.querySelectorAll('[data-overlay]')) host.remove();
});

describe('a modal that is forwarded through slots', () => {
  const cases: readonly (readonly ShadowRootMode[])[] = [
    ['open'], ['open', 'open'], ['open', 'open', 'open'],
    ['closed'], ['closed', 'closed'], ['open', 'closed'], ['closed', 'open'],
  ];
  for (const modes of cases) {
    it(`stays interactive through ${modes.join(', ')}`, () => {
      const overlay = createOverlay(document, 'forwarded');
      const outer = document.createElement('div');
      const path: HTMLElement[] = [overlay.host, outer];
      const siblings = [document.createElement('button')];
      outer.append(overlay.host, siblings[0]!);
      let owner = outer;
      modes.forEach((mode, index) => {
        const root = owner.attachShadow({ mode });
        const slot = document.createElement('slot');
        const sibling = document.createElement('button');
        siblings.push(sibling);
        path.push(slot);
        if (index === modes.length - 1) {
          root.append(slot, sibling);
          return;
        }
        owner = document.createElement('div');
        path.push(owner);
        owner.append(slot, sibling);
        root.append(owner);
      });
      const background = document.createElement('main');
      document.body.append(outer, background);
      const handle = activateOverlay(optionsFor(overlay));
      try {
        expect(path.map((element) => element.inert), 'the way to the modal').to.deep.equal(path.map(() => false));
        // Nothing outside a closed root can reach what it holds.
        expect(siblings.map((element) => element.inert), 'a sibling at each level').to.deep.equal(
          siblings.map((_, level) => modes.slice(0, level).every((mode) => mode === 'open')),
        );
        expect(background.inert).to.equal(true);
        handle.focusInitial();
        expect(active() === overlay.first, 'the modal takes the focus').to.equal(true);
      } finally {
        handle.deactivate({ restoreFocus: false });
        outer.remove();
        background.remove();
      }
      expect([...path, ...siblings, background].some((element) => element.inert), 'after the release').to.equal(false);
    });
  }
});

for (const lockScroll of [true, false]) {
  it(`keeps lockScroll ${lockScroll} when the caller reuses its options`, () => {
    const options = { ...optionsFor(createOverlay(document, 'reused')), lockScroll };
    const locked = (): boolean =>
      [document.documentElement, document.body].some(({ style }) => style.overflowY === 'hidden');
    const handle = activateOverlay(options);
    try {
      expect(locked()).to.equal(lockScroll);
      handle.suspend();
      expect(locked()).to.equal(false);
      options.lockScroll = !lockScroll;
      handle.resume();
      expect(locked()).to.equal(lockScroll);
    } finally {
      handle.deactivate({ restoreFocus: false });
    }
    expect(locked()).to.equal(false);
  });
}

it('follows a stacking base that an ancestor changes at the next stack change', async () => {
  const lower = createOverlay(document, 'lower');
  const upper = createOverlay(document, 'upper');
  const wrapper = document.createElement('div');
  wrapper.style.setProperty('--lr-overlay-stack-base', '1000');
  wrapper.append(lower.host);
  document.body.append(wrapper);
  const index = (): string => lower.host.style.getPropertyValue('--lr-overlay-stack-index');
  const handles = [activateOverlay(optionsFor(lower))];
  try {
    expect(index()).to.equal('1000');
    await Promise.resolve();
    wrapper.style.setProperty('--lr-overlay-stack-base', '5000');
    handles.push(activateOverlay(optionsFor(upper)));
    expect(index()).to.equal('5000');
  } finally {
    for (const handle of handles) handle.deactivate({ restoreFocus: false });
    wrapper.remove();
  }
});

it('wraps Tab in the modal below when onTab closes the popup on top', () => {
  const modal = createOverlay(document, 'modal');
  const popup = createOverlay(document, 'popup');
  modal.first.after(popup.host);
  const handle = activateOverlay(optionsFor(modal));
  modal.last.focus();
  const popupHandle = activateOverlay({
    ...optionsFor(popup),
    modal: false,
    trapFocus: false,
    onTab: () => { popupHandle.deactivate({ restoreFocus: false }); },
  });
  try {
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    modal.last.dispatchEvent(tab);
    expect(popupHandle.isActive()).to.equal(false);
    expect(tab.defaultPrevented).to.equal(true);
    expect(active() === modal.first).to.equal(true);
  } finally {
    popupHandle.deactivate({ restoreFocus: false });
    handle.deactivate({ restoreFocus: false });
  }
});

for (const callback of ['beforeInitialFocus', 'preferredInitialFocus'] as const) {
  it(`leaves the focus alone when ${callback} closes the overlay`, () => {
    const overlay = createOverlay(document, 'closing');
    const outside = createOverlay(document, 'outside').first;
    outside.focus();
    const close = (): void => { handle.deactivate({ restoreFocus: false }); };
    const handle = activateOverlay({
      ...optionsFor(overlay),
      modal: false,
      beforeInitialFocus: () => { if (callback === 'beforeInitialFocus') close(); return true; },
      preferredInitialFocus: () => { if (callback === 'preferredInitialFocus') close(); return overlay.last; },
    });
    handle.focusInitial();
    expect(handle.isActive()).to.equal(false);
    expect(active() === outside).to.equal(true);
  });
}

it('calls preferredInitialFocus without an argument', () => {
  const overlay = createOverlay(document, 'preferred');
  const original: OverlayActivationOptions = {
    ...optionsFor(overlay),
    preferredInitialFocus: (selector = 'button:last-child') => overlay.panel.querySelector<HTMLElement>(selector),
  };
  const handle = activateOverlay({
    ...original,
    preferredInitialFocus: () => original.preferredInitialFocus?.() ?? overlay.first,
  });
  try {
    handle.focusInitial();
    expect(active() === overlay.last).to.equal(true);
  } finally {
    handle.deactivate({ restoreFocus: false });
  }
});

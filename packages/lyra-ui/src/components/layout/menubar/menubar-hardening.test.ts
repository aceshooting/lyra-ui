import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { deepActiveElementIn as deepActiveElement } from '../../../internal/active-element.js';
import type { LyraMenubar } from './menubar.class.js';
import type { LyraMenubarItem } from './menubar-item.class.js';
import '../../lr-menubar.js';

const item = (bar: Element, id: string): LyraMenubarItem => bar.querySelector<LyraMenubarItem>(`#${id}`)!;
const key = (target: HTMLElement, value: string): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key: value, bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};
const activeId = (): string => deepActiveElement(document)?.id ?? '';

async function bar(attributes: { dir?: string; style?: string } = {}): Promise<LyraMenubar> {
  const el = await fixture<LyraMenubar>(html`
    <lr-menubar data-lr-theme-scope label="Application" dir=${attributes.dir ?? 'ltr'} style=${`--lr-transition-fast:0ms;${attributes.style ?? ''}`}>
      <lr-menubar-item id="file">File<lr-menu slot="menu"><lr-menu-item id="new">New</lr-menu-item><lr-menu-item id="open">Open</lr-menu-item></lr-menu></lr-menubar-item>
      <lr-menubar-item id="edit">Edit<lr-menu slot="menu"><lr-menu-item id="undo">Undo</lr-menu-item></lr-menu></lr-menubar-item>
      <lr-menubar-item id="help">Help</lr-menubar-item>
    </lr-menubar>`);
  await waitUntil(() => item(el, 'file').hasMenu && item(el, 'file').tabIndex === 0);
  return el;
}

describe('lr-menubar-item forced-colors focus ring', () => {
  it('keeps the focus ring on a focused title whose menu is open', async () => {
    const el = await bar();
    const file = item(el, 'file');
    file.style.setProperty('--lr-focus-ring-width', '5px');
    await focusByKeyboard(file);
    await file.openMenu('none');
    expect(file.getAttribute('aria-expanded')).to.equal('true');
    expect(activeId()).to.equal('file');
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const base = file.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      expect(getComputedStyle(base).outlineWidth).to.equal('5px');
    } finally {
      await setForcedColors('none');
      await file.closeMenu();
    }
  });
});

describe('lr-menubar-item panel name', () => {
  it('falls back to the visible label for a dangling aria-labelledby, never to the open menu items', async () => {
    const el = await bar();
    const file = item(el, 'file');
    file.setAttribute('aria-labelledby', 'missing-label');
    const panel = file.querySelector('lr-menu')!;
    await waitUntil(() => panel.getAttribute('aria-label') === 'File', 'closed panel named after the title');
    await file.openMenu('none');
    // Resync while open: an author name edit makes the title recompute its panel's name.
    file.setAttribute('aria-label', 'Ignored');
    file.removeAttribute('aria-label');
    await nextFrame();
    expect(panel.getAttribute('aria-label')).to.equal('File');
    await file.closeMenu();
  });

  it('ignores a whitespace-only aria-label when naming the panel', async () => {
    const el = await bar();
    const file = item(el, 'file');
    file.setAttribute('aria-label', '   ');
    const panel = file.querySelector('lr-menu')!;
    await nextFrame();
    expect(panel.getAttribute('aria-label')).to.equal('File');
  });
});

describe('lr-menubar-item deferred inert after close', () => {
  it('inerts the menu wrapper again once a focused panel closes and hides', async () => {
    const el = await bar();
    const file = item(el, 'file');
    await focusByKeyboard(file);
    key(file, 'ArrowDown');
    await waitUntil(() => activeId() === 'new', 'the first menu item takes focus');
    const wrapper = file.shadowRoot!.querySelector<HTMLElement>('.menu')!;
    expect(wrapper.inert).to.equal(false);
    await file.closeMenu();
    await waitUntil(() => wrapper.inert, 'the hidden panel wrapper becomes inert again');
    expect((file as unknown as { pendingFocusout?: unknown }).pendingFocusout).to.equal(undefined);
  });

  it('inerts a standalone title wrapper again once its focused panel closes and hides', async () => {
    const file = await fixture<LyraMenubarItem>(html`<lr-menubar-item data-lr-theme-scope id="solo" style="--lr-transition-fast:0ms"
      >File<lr-menu slot="menu"><lr-menu-item id="solo-new">New</lr-menu-item></lr-menu></lr-menubar-item
    >`);
    await waitUntil(() => file.hasMenu);
    await file.openMenu('first');
    await waitUntil(() => activeId() === 'solo-new', 'the first menu item takes focus');
    const wrapper = file.shadowRoot!.querySelector<HTMLElement>('.menu')!;
    expect(wrapper.inert).to.equal(false);
    await file.closeMenu();
    await waitUntil(() => wrapper.inert, 'the hidden panel wrapper becomes inert again');
    expect((file as unknown as { pendingFocusout?: unknown }).pendingFocusout).to.equal(undefined);
  });
});

describe('lr-menubar arrow keys follow the rendered direction', () => {
  it('moves ArrowRight to the visually next title when CSS overrides an RTL dir attribute', async () => {
    const el = await bar({ dir: 'rtl', style: 'direction: ltr' });
    await focusByKeyboard(item(el, 'file'));
    key(item(el, 'file'), 'ArrowRight');
    expect(activeId()).to.equal('edit');
  });

  it('still mirrors ArrowRight in a genuinely RTL menubar', async () => {
    const el = await bar({ dir: 'rtl' });
    await focusByKeyboard(item(el, 'edit'));
    key(item(el, 'edit'), 'ArrowRight');
    expect(activeId()).to.equal('file');
  });
});

describe('lr-menubar attribute normalization', () => {
  it('restores defaults on removal and repairs invalid size and frame attributes', async () => {
    const el = await bar();
    el.setAttribute('size', 'l');
    el.setAttribute('frame', 'plain');
    await el.updateComplete;
    el.removeAttribute('size');
    el.removeAttribute('frame');
    await el.updateComplete;
    expect([el.size, el.frame]).to.deep.equal(['m', 'card']);
    el.setAttribute('size', 'gigantic');
    el.setAttribute('frame', 'glass');
    await el.updateComplete;
    expect([el.size, el.frame]).to.deep.equal(['m', 'card']);
    expect([el.getAttribute('size'), el.getAttribute('frame')]).to.deep.equal(['m', 'card']);
    const loose = el as unknown as Record<'size' | 'frame', unknown>;
    loose.size = 7;
    loose.frame = 'none';
    expect([el.size, el.frame]).to.deep.equal(['m', 'card']);
  });

  it('keeps the established initial reflection of size and frame', async () => {
    const el = await bar();
    expect([el.getAttribute('size'), el.getAttribute('frame')]).to.deep.equal(['m', 'card']);
  });
});

describe('lr-menubar-item inert settlement when focus leaves silently', () => {
  type State = { pendingFocusout?: unknown };

  it('settles once the panel hides after its focused item was removed mid-exit', async () => {
    const el = await bar({ style: '--lr-transition-fast:120ms' });
    const file = item(el, 'file');
    await file.openMenu('first');
    await waitUntil(() => activeId() === 'new', 'the first menu item takes focus');
    const wrapper = file.shadowRoot!.querySelector<HTMLElement>('.menu')!;
    const panel = file.querySelector('lr-menu')!;
    const surface = panel.shadowRoot!.querySelector<HTMLElement>('.submenu-surface')!;
    await file.closeMenu();
    expect([wrapper.inert, surface.hidden], 'still leaving').to.deep.equal([false, false]);
    panel.replaceChildren();
    await waitUntil(() => surface.hidden, 'the exit transition finishes');
    await waitUntil(() => wrapper.inert, 'the hidden panel wrapper becomes inert');
    expect((file as unknown as State).pendingFocusout).to.equal(undefined);
  });

  for (const swap of ['unassigned while connected', 'emptied, then replaced'] as const) {
    it(`drops the closing panel's focus listener when that panel is ${swap}`, async () => {
      const el = await bar({ style: '--lr-transition-fast:120ms' });
      const file = item(el, 'file');
      await file.openMenu('first');
      await waitUntil(() => activeId() === 'new', 'the first menu item takes focus');
      const wrapper = file.shadowRoot!.querySelector<HTMLElement>('.menu')!;
      const previous = file.querySelector('lr-menu')!;
      await file.closeMenu();
      const next = document.createElement('lr-menu');
      next.slot = 'menu';
      next.innerHTML = '<lr-menu-item id="next">Next</lr-menu-item>';
      if (swap === 'unassigned while connected') {
        previous.slot = 'unused';
        file.append(next);
      } else {
        previous.replaceChildren();
        previous.before(next);
      }
      await waitUntil(() => file.menuElement === next, 'the new panel is attached', { interval: 1 });
      expect([wrapper.inert, (file as unknown as State).pendingFocusout === undefined]).to.deep.equal([true, true]);
      await file.openMenu('first');
      await waitUntil(() => activeId() === 'next', 'the new panel takes focus');
      expect(wrapper.inert).to.equal(false);
      await file.closeMenu();
      previous.remove();
    });
  }

});

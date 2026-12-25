import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../lr-alert.js';
import '../lr-dialog.js';
import '../lr-drawer.js';
import '../lr-help.js';
import '../lr-popover.js';
import '../lr-popup.js';
import '../lr-progress-bar.js';
import '../lr-progress-ring.js';
import '../lr-sheet.js';
import type { LyraDialog } from '../lr-dialog.js';
import type { LyraPopover } from '../lr-popover.js';
import type { LyraPopup } from '../lr-popup.js';
import type { LyraSheet } from '../lr-sheet.js';
import { expectDevWarning } from '../../../test/expected-dev-warnings.js';
import { registerIconLibrary, unregisterIconLibrary } from '../utility/icon/icon-library.js';

// A listener of an overlay's own events, or a user, can call the overlay again before it is done.

type Overlay = HTMLElement & { open: boolean; show(): Promise<void>; hide(): Promise<void>; updateComplete: Promise<unknown> };

for (const tag of ['lr-dialog', 'lr-drawer', 'lr-alert', 'lr-popover', 'lr-sheet'] as const) {
  describe(`${tag} called again by its own listeners`, () => {
    const mount = async (): Promise<Overlay> => {
      const box = await fixture<HTMLElement>(html`<div><button id="overlay-anchor">Anchor</button></div>`);
      const el = document.createElement(tag) as Overlay;
      if (tag === 'lr-popover') el.setAttribute('for', 'overlay-anchor');
      else if (tag !== 'lr-alert') el.setAttribute('label', 'Title');
      el.append('Content');
      box.append(el);
      await el.updateComplete;
      return el;
    };

    it('opens and closes once, and every caller can wait for the result', async () => {
      const el = await mount(), seen: string[] = [], nested: Promise<void>[] = [];
      for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']) el.addEventListener(name, event => { if (event.target === el) seen.push(name); });
      el.addEventListener('lr-show', () => { nested.push(el.show()); });
      el.addEventListener('lr-hide', () => { nested.push(el.hide()); });
      const opening = el.show();
      nested.push(el.show());
      await opening;
      await waitUntil(() => seen.includes('lr-after-show'));
      nested.push(el.show());
      expect(el.open).to.equal(true);
      const closing = el.hide();
      nested.push(el.hide());
      await closing;
      await waitUntil(() => seen.includes('lr-after-hide'));
      nested.push(el.hide());
      await Promise.all(nested);
      expect(el.open).to.equal(false);
      expect(seen).to.deep.equal(['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']);
    });

    it('stays removed when a listener removes it while it opens or closes', async () => {
      for (const name of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']) {
        const el = await mount(), parent = el.parentElement!;
        el.addEventListener(name, () => el.remove(), { once: true });
        await Promise.race([el.show(), nextFrame().then(nextFrame)]);
        await waitUntil(() => name.endsWith('show') ? !el.isConnected : el.open, name);
        if (el.isConnected) { void el.hide(); await waitUntil(() => !el.isConnected, name); }
        parent.append(el);
        await el.updateComplete;
        await el.hide();
        await el.updateComplete;
        expect(el.open, name).to.equal(false);
        el.remove();
      }
    });
  });
}

describe('peer popovers', () => {
  const group = async (): Promise<LyraPopover[]> => {
    const box = await fixture<HTMLElement>(html`<div>
      ${[0, 1, 2].map(index => html`<button id=${`peer-${index}`}>${index}</button><lr-popover for=${`peer-${index}`} group=${`g${index === 2 ? '' : index}`}>Peer ${index}</lr-popover>`)}
    </div>`);
    const popovers = [...box.querySelectorAll('lr-popover')] as LyraPopover[];
    await Promise.all(popovers.map(popover => popover.updateComplete));
    return popovers;
  };
  for (const change of ['removes', 'closes', 'regroups'] as const) {
    it(`open one of a group although closing the first ${change} the next one`, async () => {
      const [first, second, third] = await group() as [LyraPopover, LyraPopover, LyraPopover];
      await Promise.all([first.show(), second.show()]);
      expect([first.open, second.open]).to.deep.equal([true, true]);
      for (const popover of [first, second]) popover.setAttribute('group', 'g');
      third.setAttribute('group', 'g');
      await third.updateComplete;
      for (const popover of [first, second]) await popover.show();
      const other = first.open ? second : first, open = first.open ? first : second;
      open.addEventListener('lr-hide', () => {
        if (change === 'removes') other.remove(); else if (change === 'closes') void other.hide(); else other.setAttribute('group', 'elsewhere');
      }, { once: true });
      await third.show();
      expect(third.open).to.equal(true);
      expect(open.open).to.equal(false);
    });
  }
});

describe('overlays changed between two steps', () => {
  it('a popup deactivated or given another anchor in the task that shows it is not left at the old anchor', async () => {
    const box = await fixture<HTMLElement>(html`<div style="position:relative;block-size:300px">
      <button style="position:absolute;inset:10px auto auto 10px">A</button><button style="position:absolute;inset:150px auto auto 200px">B</button>
      <lr-popup strategy="fixed"><div>Popup</div></lr-popup></div>`);
    const [a, b] = [...box.querySelectorAll('button')] as [HTMLButtonElement, HTMLButtonElement], popup = box.querySelector('lr-popup') as LyraPopup;
    const surface = () => popup.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;
    for (const microtasks of [0, 1, 2, 3, 4, 6]) {
      popup.anchor = a; popup.active = true;
      await popup.updateComplete;
      for (let count = 0; count < microtasks; count++) await Promise.resolve();
      popup.anchor = b;
      const distance = (anchor: Element): number => {
        const from = anchor.getBoundingClientRect(), to = surface().getBoundingClientRect();
        return Math.hypot(from.left + from.width / 2 - to.left - to.width / 2, from.top + from.height / 2 - to.top - to.height / 2);
      };
      await waitUntil(() => surface().getClientRects().length > 0 && distance(b) < distance(a), `+${microtasks}`);
      popup.active = false;
      popup.active = true;
      popup.active = false;
      await popup.updateComplete;
      await waitUntil(() => surface().getClientRects().length === 0 || getComputedStyle(surface()).visibility === 'hidden', 'the popup is hidden');
    }
  });

  it('a sheet handle does nothing once the sheet is closed', async () => {
    const sheet = await fixture<LyraSheet>(html`<lr-sheet label="Sheet" open .detents=${[0.3, 0.6, 1]}><p>Content</p></lr-sheet>`);
    await sheet.updateComplete;
    const handle = sheet.shadowRoot!.querySelector<HTMLElement>('[part~="handle"]')!, changes: Event[] = [];
    sheet.addEventListener('lr-snap-change', event => changes.push(event));
    void sheet.hide();
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, composed: true, cancelable: true }));
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture'])
      handle.dispatchEvent(new PointerEvent(type, { pointerId: 5, isPrimary: true, bubbles: true, composed: true, clientY: 40 }));
    await sheet.updateComplete;
    expect(changes.length).to.equal(0);
    expect(sheet.open).to.equal(false);
  });

  it('a dialog keeps its accessible name when its heading changes while it is closed', async () => {
    const dialog = await fixture<LyraDialog>(html`<lr-dialog><h2 slot="label">First</h2><p style="block-size:2000px">Long</p></lr-dialog>`);
    await dialog.show();
    await dialog.hide();
    dialog.querySelector('h2')!.textContent = 'Second';
    dialog.append(document.createElement('p'));
    await nextFrame();
    await dialog.show();
    dialog.querySelector('h2')!.textContent = 'Third';
    dialog.append(document.createElement('p'));
    await nextFrame();
    await dialog.updateComplete;
    expect(dialog.querySelector('h2')!.textContent).to.equal('Third');
    await expect(dialog).to.be.accessible();
    await dialog.hide();
  });

  for (const tag of ['lr-progress-bar', 'lr-progress-ring'] as const) {
    it(`${tag} uses its default color for a variant it does not know`, async () => {
      const box = await fixture<HTMLElement>(html`<div></div>`);
      box.innerHTML = `<${tag} value="40" label="Upload"></${tag}><${tag} value="40" label="Upload"></${tag}>`;
      const [known, unknown] = [...box.children] as (HTMLElement & { variant: string; updateComplete: Promise<unknown> })[];
      unknown!.variant = 'sparkling';
      await Promise.all([known!.updateComplete, unknown!.updateComplete]);
      expect(unknown!.variant).to.equal(known!.variant);
    });
  }

  it('help redraws its icon when the library it names is registered, not when another one is', async () => {
    expectDevWarning('lr-help-icon:overlay-late:late');
    const help = await fixture<HTMLElement & { updateComplete: Promise<unknown> }>(html`<lr-help icon="late" library="overlay-late">Text</lr-help>`);
    const plain = await fixture<HTMLElement & { updateComplete: Promise<unknown> }>(html`<lr-help>Text</lr-help>`);
    const glyph = (el: Element) => (el.shadowRoot!.querySelector('lr-icon-button') as HTMLElement & { icon: string }).icon;
    try {
      registerIconLibrary('overlay-other', { resolver: name => `data:image/svg+xml,${name}` });
      registerIconLibrary('overlay-late', { resolver: () => `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>')}` });
      await Promise.all([help.updateComplete, plain.updateComplete]);
      await waitUntil(() => glyph(help) === 'late', 'the named icon');
      expect(glyph(plain)).to.equal('');
    } finally {
      unregisterIconLibrary('overlay-other');
      unregisterIconLibrary('overlay-late');
    }
  });
});

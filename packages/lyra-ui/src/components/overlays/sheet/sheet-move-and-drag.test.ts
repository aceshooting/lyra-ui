import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraSheet } from '../../lr-sheet.js';
import '../../lr-sheet.js';

const part = (el: LyraSheet, name: string): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
const dragSize = (el: LyraSheet): string => part(el, 'panel').style.getPropertyValue('--_lr-sheet-drag-size');

async function openSheet(): Promise<{ el: LyraSheet; other: HTMLElement }> {
  const root = await fixture<HTMLElement>(html`<div>
    <div><lr-sheet open label="Filters" detents="0.4,0.8"><button type="button">Apply</button></lr-sheet></div><div></div>
  </div>`);
  const el = root.querySelector<LyraSheet>('lr-sheet')!;
  await el.updateComplete;
  await waitUntil(() => part(el, 'base').matches(':modal'));
  return { el, other: root.lastElementChild as HTMLElement };
}

function drag(el: LyraSheet, delta = 60): void {
  const init = { bubbles: true, composed: true, cancelable: true, pointerId: 7, button: 0 };
  part(el, 'handle').dispatchEvent(new PointerEvent('pointerdown', { ...init, clientX: 200, clientY: 200 }));
  window.dispatchEvent(new PointerEvent('pointermove', { ...init, clientX: 200 + delta, clientY: 200 + delta }));
  expect(dragSize(el)).to.not.equal('');
}

describe('<lr-sheet> moved in the page or closed during a drag', () => {
  beforeEach(() => setReducedMotion('reduce'));
  afterEach(() => setReducedMotion('no-preference'));

  for (const dismiss of ['escape', 'backdrop'] as const) {
    it(`still closes with ${dismiss} and locks the page after a move`, async () => {
      const { el, other } = await openSheet();
      const locked = getComputedStyle(document.documentElement).overflow;
      other.append(el);
      await waitUntil(() => part(el, 'base').matches(':modal'));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(el.open).to.equal(true);
      expect(getComputedStyle(document.documentElement).overflow).to.equal(locked);
      const reasons: string[] = [];
      el.addEventListener('lr-close', (event) => reasons.push(event.detail.reason));
      if (dismiss === 'escape') await sendKeys({ press: 'Escape' });
      else part(el, 'backdrop').click();
      await waitUntil(() => !el.open, 'the moved sheet closes');
      expect(reasons).to.deep.equal([dismiss]);
    });
  }

  function moveOrRelease(type: 'pointermove' | 'pointerup', coord: number): void {
    window.dispatchEvent(new PointerEvent(type, { pointerId: 7, clientX: coord, clientY: coord }));
  }

  function expand(): void {
    const end = -Math.max(window.innerHeight, window.innerWidth);
    moveOrRelease('pointermove', end);
    moveOrRelease('pointerup', end);
  }

  for (const [name, change] of [
    ['changes axis', (el: LyraSheet) => { el.placement = 'end'; }],
    ['changes edge', (el: LyraSheet) => { el.placement = 'top'; }],
    ['loses its handle', (el: LyraSheet) => { el.withoutHandle = true; }],
    ['changes snap points', (el: LyraSheet) => { el.detents = [0.4, 0.9]; }],
    ['moves to another snap point', (el: LyraSheet) => { el.activeDetent = 1; }],
    ['changes presentation', (el: LyraSheet) => { el.nonModal = true; }],
  ] as const) {
    it(`abandons a drag when the sheet ${name} and accepts a fresh drag`, async () => {
      const { el } = await openSheet();
      const handle = part(el, 'handle');
      let captured: number | undefined;
      handle.setPointerCapture = id => { captured = id; };
      handle.hasPointerCapture = id => captured === id;
      handle.releasePointerCapture = id => { if (id === captured) captured = undefined; };
      const events: string[] = [];
      el.addEventListener('lr-snap-change', event => events.push(event.type));
      el.addEventListener('lr-close-request', event => events.push(event.type));
      drag(el);
      expect(captured).to.equal(7);
      change(el);
      const index = el.activeDetent;
      await el.updateComplete;
      expect(captured).to.equal(undefined);
      expect(el.hasAttribute('data-dragging')).to.equal(false);
      moveOrRelease('pointermove', 200 + window.innerHeight);
      expect(dragSize(el)).to.equal('');
      expect(part(el, 'backdrop').style.getPropertyValue('--_lr-sheet-backdrop-opacity')).to.equal('');
      moveOrRelease('pointerup', 200 + window.innerHeight);
      expect(events).to.deep.equal([]);
      expect(el.open).to.equal(true);
      expect(el.activeDetent).to.equal(index);

      el.placement = 'bottom';
      el.withoutHandle = false;
      el.activeDetent = 0;
      await el.updateComplete;
      drag(el, -60);
      expand();
      expect(el.activeDetent).to.equal(1);
      expect(events).to.deep.equal(['lr-snap-change']);
    });
  }

  it('rejects a stale release before the next render', async () => {
    const { el } = await openSheet();
    drag(el);
    moveOrRelease('pointermove', 200 + window.innerHeight);
    el.activeDetent = 1;
    moveOrRelease('pointerup', 200 + window.innerHeight);
    expect(el.open).to.equal(true);
    expect(el.activeDetent).to.equal(1);
    expect(dragSize(el)).to.equal('');
  });

  it('keeps dragging through equivalent detents and unrelated updates', async () => {
    const { el } = await openSheet();
    drag(el, -60);
    const preview = dragSize(el);
    el.detents = [0.8, 0.4, 0.4];
    el.label = 'Updated filters';
    el.placement = 'bottom';
    el.withoutDismiss = true;
    el.dir = 'rtl';
    await el.updateComplete;
    expect(dragSize(el)).to.equal(preview);
    expand();
    expect(el.activeDetent).to.equal(1);
  });

  it('honors the current dismissal policy on release', async () => {
    const { el } = await openSheet();
    drag(el);
    el.withoutDismiss = true;
    await el.updateComplete;
    expect(el.hasAttribute('data-dragging')).to.equal(true);
    moveOrRelease('pointermove', 200 + window.innerHeight);
    moveOrRelease('pointerup', 200 + window.innerHeight);
    expect(el.open).to.equal(true);
    expect(dragSize(el)).to.equal('');
  });

  it('drops an inline drag when the direction reverses', async () => {
    const { el } = await openSheet();
    el.placement = 'end';
    const parent = el.parentElement!;
    parent.dir = 'ltr';
    await el.updateComplete;
    drag(el);
    parent.dir = 'rtl';
    await waitUntil(() => !el.hasAttribute('data-dragging'));
    expand();
    expect(dragSize(el)).to.equal('');
    expect(el.open).to.equal(true);
    expect(el.activeDetent).to.equal(0);
  });

  for (const [source, change, expected] of [
    ['inherited direction', (parent: HTMLElement) => { parent.dir = 'rtl'; }, 0],
    ['CSS direction', (parent: HTMLElement) => { parent.style.direction = 'rtl'; }, 0],
    ['unchanged CSS direction', (parent: HTMLElement) => { parent.dir = 'rtl'; parent.style.direction = 'ltr'; }, 1],
  ] as const) {
    it(`checks ${source} on release before observer delivery`, async () => {
      const { el } = await openSheet();
      const parent = el.parentElement!;
      parent.dir = 'ltr';
      el.placement = 'end';
      await el.updateComplete;
      const snaps: number[] = [];
      el.addEventListener('lr-snap-change', event => snaps.push(event.detail.index));
      drag(el, -window.innerWidth);
      change(parent);
      moveOrRelease('pointerup', 200 - window.innerWidth);
      expect(el.activeDetent).to.equal(expected);
      expect(snaps).to.deep.equal(expected === 1 ? [1] : []);
      expect(dragSize(el)).to.equal('');
    });
  }

  it('starts a new inline drag in the current direction before observer delivery', async () => {
    const { el } = await openSheet();
    const parent = el.parentElement!;
    parent.dir = 'ltr';
    el.placement = 'end';
    await el.updateComplete;
    drag(el);
    parent.dir = 'rtl';
    moveOrRelease('pointerup', 260);
    expect(el.open).to.equal(true);
    drag(el, window.innerWidth);
    moveOrRelease('pointerup', 200 + window.innerWidth);
    expect(el.activeDetent).to.equal(1);
  });

  it('drops a drag when the viewport extent changes', async () => {
    const { el } = await openSheet();
    drag(el);
    part(el, 'base').style.blockSize = '75%';
    await waitUntil(() => !el.hasAttribute('data-dragging'));
    expand();
    expect(dragSize(el)).to.equal('');
    expect(el.activeDetent).to.equal(0);
  });

  it('opens at its snap point after it closed during a drag', async () => {
    const { el } = await openSheet();
    drag(el);
    await el.hide();
    expect(dragSize(el)).to.equal('');
    expect(part(el, 'backdrop').style.getPropertyValue('--_lr-sheet-backdrop-opacity')).to.equal('');
  });

  it('drops the drag size when it reopens before the exit ends, and when it moves', async () => {
    const { el, other } = await openSheet();
    drag(el);
    void el.hide();
    await el.show();
    expect(dragSize(el)).to.equal('');
    drag(el);
    other.append(el);
    expect(dragSize(el)).to.equal('');
  });
});

describe('<lr-sheet> dismissed by a drag', () => {
  beforeEach(() => setReducedMotion('no-preference'));
  const release = (el: LyraSheet): void => {
    drag(el);
    const init = { bubbles: true, composed: true, cancelable: true, pointerId: 7, button: 0, clientY: 200 + window.innerHeight };
    window.dispatchEvent(new PointerEvent('pointermove', init));
    window.dispatchEvent(new PointerEvent('pointerup', init));
  };

  it('leaves from where the drag ended', async () => {
    const { el } = await openSheet();
    release(el);
    expect(el.open).to.equal(false);
    expect(dragSize(el)).to.not.equal('');
    await waitUntil(() => dragSize(el) === '', 'the end of the exit clears the size', { timeout: 4000 });
  });

  it('returns to its snap point when the close is refused', async () => {
    const { el } = await openSheet();
    el.addEventListener('lr-close-request', (event) => event.preventDefault(), { once: true });
    release(el);
    expect(el.open).to.equal(true);
    expect(dragSize(el)).to.equal('');
  });

  it('does not size a sheet inside it', async () => {
    const { el } = await openSheet();
    const inner = document.createElement('lr-sheet') as LyraSheet;
    inner.label = 'Inner';
    inner.nonModal = true;
    el.append(inner);
    await inner.show();
    const before = getComputedStyle(part(inner, 'panel')).blockSize;
    drag(el);
    expect(getComputedStyle(part(inner, 'panel')).blockSize).to.equal(before);
    window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 7 }));
  });
});

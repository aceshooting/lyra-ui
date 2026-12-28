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

function drag(el: LyraSheet): void {
  const init = { bubbles: true, composed: true, cancelable: true, pointerId: 7, button: 0 };
  part(el, 'handle').dispatchEvent(new PointerEvent('pointerdown', { ...init, clientY: 200 }));
  window.dispatchEvent(new PointerEvent('pointermove', { ...init, clientY: 260 }));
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

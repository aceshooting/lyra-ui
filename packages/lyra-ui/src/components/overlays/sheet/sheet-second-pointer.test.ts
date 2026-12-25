import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-sheet.js';
import type { LyraSheet } from '../../lr-sheet.js';

const pointer = (target: EventTarget, type: string, pointerId: number, clientY: number): void => {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, pointerId, button: 0, clientY }));
};

describe('lr-sheet drag with a second pointer', () => {
  it('ignores the release of a pointer that did not start the drag', async () => {
    const sheet = await fixture<LyraSheet>(html`<lr-sheet open label="Filters" detents="0.3,0.6,0.9" active-detent="1">Body</lr-sheet>`);
    await sheet.updateComplete;
    await waitUntil(() => sheet.shadowRoot!.querySelector('[part~="handle"]') !== null, 'handle rendered', { timeout: 5_000 });
    const handle = sheet.shadowRoot!.querySelector<HTMLElement>('[part~="handle"]')!;
    const start = window.innerHeight * 0.4;
    pointer(handle, 'pointerdown', 1, start);
    expect(sheet.hasAttribute('data-dragging')).to.equal(true);
    pointer(window, 'pointerup', 2, window.innerHeight * 0.05);
    expect(sheet.hasAttribute('data-dragging'), 'the first pointer still drags').to.equal(true);
    expect(sheet.activeDetent).to.equal(1);
    pointer(window, 'pointerup', 1, start);
    expect(sheet.hasAttribute('data-dragging')).to.equal(false);
    expect(sheet.activeDetent).to.equal(1);
  });
});

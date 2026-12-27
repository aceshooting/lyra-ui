import { expect, fixture, html } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-button.js';
import '../../lr-dialog.js';
import type { LyraDialog } from '../../lr-dialog.js';

/** Counts the computed-style reads of each element until `restore()`. */
function countStyleReads(): { take(): Map<Element, number>; restore(): void } {
  const original = window.getComputedStyle;
  let reads = new Map<Element, number>();
  window.getComputedStyle = ((element: Element, pseudo?: string | null) => {
    reads.set(element, (reads.get(element) ?? 0) + 1);
    return original.call(window, element, pseudo);
  }) as typeof window.getComputedStyle;
  return {
    take: () => { const taken = reads; reads = new Map(); return taken; },
    restore: () => { window.getComputedStyle = original; },
  };
}

const sum = (reads: Map<Element, number>): number => [...reads.values()].reduce((total, count) => total + count, 0);

describe('dialog style reads', () => {
  afterEach(() => setReducedMotion('no-preference'));

  for (const motion of ['reduce', 'no-preference'] as const) {
    it(`reads each element's style once to open and once to close (${motion})`, async () => {
      await setReducedMotion(motion);
      const wrapper = await fixture<HTMLElement>(html`<div>
        <button>Open</button>
        <lr-dialog label="Settings"><input aria-label="Name"><lr-button slot="footer">Save</lr-button></lr-dialog>
      </div>`);
      const opener = wrapper.querySelector('button')!;
      const field = wrapper.querySelector('input')!;
      const dialog = wrapper.querySelector<LyraDialog>('lr-dialog')!;
      const panel = (): Element => dialog.shadowRoot!.querySelector('[part~="panel"]')!;
      opener.focus();
      const reads = countStyleReads();
      try {
        for (const round of ['first', 'second']) {
          await dialog.show();
          await twoFrames();
          expect(document.activeElement === field, `${round} open focuses the field`).to.equal(true);
          const opened = reads.take();
          // The glass layer of the panel is measured one frame later, after the opening has settled.
          const repeated = [...opened].filter(([element, count]) => count > (element === panel() ? 2 : 1));
          expect(repeated.map(([element]) => element.localName), `${round} open`).to.deep.equal([]);
          expect(sum(opened), `${round} open`).to.be.within(1, 10);

          await dialog.close();
          await twoFrames();
          expect(document.activeElement === opener, `${round} close returns focus`).to.equal(true);
          const closed = reads.take();
          expect(Math.max(...closed.values()), `${round} close`).to.equal(1);
          // The opener, and the panel and backdrop that animate out.
          expect(sum(closed), `${round} close`).to.be.within(1, 3);
        }
      } finally {
        reads.restore();
      }
    });
  }

  it('still prefers a rendered autofocus target and skips one that style hides', async () => {
    const dialog = await fixture<LyraDialog>(html`<lr-dialog label="Settings">
      <input id="first" aria-label="First">
      <div style="display: none"><input id="hidden" aria-label="Hidden" autofocus></div>
      <input id="marked" aria-label="Marked" autofocus>
    </lr-dialog>`);
    await dialog.show();
    expect(document.activeElement?.id).to.equal('marked');
  });
});

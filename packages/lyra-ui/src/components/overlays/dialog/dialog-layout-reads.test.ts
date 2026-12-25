import { expect, fixture, html } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import { pageOverflow } from '../../../../test/scroll-lock-state.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-dialog.js';
import '../../lr-drawer.js';
import type { LyraDialog } from '../../lr-dialog.js';

interface Reads {
  /** Takes the counts since the last call. */
  take(): { rects: number; body: number };
}

/** Counts the reads that need a layout: the panel's client rects and the scroll size of the body. */
function countLayoutReads(dialog: LyraDialog): Reads {
  const panel = dialog.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
  const body = dialog.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  let counts = { rects: 0, body: 0 };
  const rects = panel.getClientRects.bind(panel);
  Object.defineProperty(panel, 'getClientRects', { configurable: true, value: () => { counts.rects += 1; return rects(); } });
  const { get } = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight')!;
  Object.defineProperty(body, 'scrollHeight', { configurable: true, get() { counts.body += 1; return get!.call(body) as number; } });
  return { take: () => { const taken = counts; counts = { rects: 0, body: 0 }; return taken; } };
}

describe('dialog layout reads', () => {
  beforeEach(() => setReducedMotion('reduce'));
  afterEach(() => setReducedMotion('no-preference'));

  for (const tagName of ['lr-dialog', 'lr-drawer'] as const) {
    it(`opens and closes ${tagName} with a bounded number of layout reads`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div><button>Opener</button></div>`);
      const opener = wrapper.querySelector('button')!;
      const dialog = document.createElement(tagName) as LyraDialog;
      dialog.label = 'Details';
      dialog.innerHTML = '<p>Short text</p>';
      wrapper.append(dialog);
      await dialog.updateComplete;
      await twoFrames();
      opener.focus();
      const reads = countLayoutReads(dialog);

      await dialog.show();
      expect(dialog.shadowRoot!.activeElement !== null, 'focus moved inside').to.equal(true);
      await twoFrames();
      const opened = reads.take();
      // The panel's box is confirmed by style alone. The body is measured for the initial focus and
      // by the first resize delivery; the third read allows one later slot or content change.
      if (typeof dialog.checkVisibility === 'function') expect(opened.rects).to.equal(0);
      expect(opened.body).to.be.within(1, 3);

      await dialog.close();
      expect(document.activeElement === opener).to.equal(true);
      await twoFrames();
      expect(reads.take().body, 'a closed body is not measured').to.equal(0);
    });
  }

  it('forces one layout to open a modal: the scrollbar is read before the first write', async () => {
    const dialog = await fixture<LyraDialog>(html`<lr-dialog label="Details"><p>Short text</p></lr-dialog>`);
    await twoFrames();
    const reads: string[] = [];
    const root = document.documentElement;
    const { get } = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')!;
    Object.defineProperty(root, 'clientWidth', { configurable: true, get() {
      reads.push(dialog.shadowRoot!.querySelector('[role="dialog"]') ? 'after render' : 'before render');
      return get!.call(root) as number;
    } });
    try {
      await dialog.show();
      expect(reads).to.deep.equal(['before render']);
      expect(pageOverflow()).to.equal('hidden');
    } finally {
      delete (root as { clientWidth?: number }).clientWidth;
      await dialog.close();
    }
    expect(pageOverflow()).to.not.equal('hidden');
  });

  it('measures the body once per frame for any number of updates while open', async () => {
    const dialog = await fixture<LyraDialog>(html`<lr-dialog open label="Details"><p>Short text</p></lr-dialog>`);
    await twoFrames();
    const reads = countLayoutReads(dialog);
    for (let index = 0; index < 10; index += 1) {
      dialog.label = `Details ${index}`;
      await dialog.updateComplete;
    }
    expect(reads.take().body, 'no update forces a layout').to.equal(0);
    await twoFrames();
    expect(reads.take().body).to.be.within(1, 2);
  });
});

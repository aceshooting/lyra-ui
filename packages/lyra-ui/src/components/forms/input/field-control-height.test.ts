import { expect, fixture } from '@open-wc/testing';
import { unsafeStatic, html as staticHtml } from 'lit/static-html.js';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-input.js';
import '../../lr-number-input.js';
import '../../lr-duration-input.js';
import '../../lr-phone-input.js';
import '../../lr-date-input.js';
import '../../lr-time-input.js';

type Updating = HTMLElement & { updateComplete: Promise<unknown> };

const rows = [
  { tag: 'lr-input', token: '--lr-input', parts: ['input', 'password-toggle'], attributes: 'type="password" password-toggle' },
  { tag: 'lr-input', token: '--lr-input', parts: ['input', 'clear-button'], attributes: 'with-clear value="Text"' },
  { tag: 'lr-number-input', token: '--lr-input', parts: ['input', 'stepper-up'], attributes: '' },
  { tag: 'lr-duration-input', token: '--lr-input', parts: ['input'], attributes: '' },
  { tag: 'lr-phone-input', token: '--lr-phone-input', parts: ['input'], attributes: '' },
  { tag: 'lr-date-input', token: '--lr-date-input', parts: ['input', 'clear-button', 'expand-button'], attributes: 'with-clear value="2026-07-15"' },
  { tag: 'lr-time-input', token: '--lr-time-input', parts: ['clear-button', 'expand-button'], attributes: 'with-clear value="10:30"' },
];
type Row = (typeof rows)[number];

const field = async (row: Row, style = '', attributes = ''): Promise<Updating> => {
  const el = await fixture<Updating>(staticHtml`<${unsafeStatic(
    `${row.tag} ${row.attributes} ${attributes} aria-label="Field" style="inline-size: 320px; ${style}"`,
  )}></${unsafeStatic(row.tag)}>`);
  await el.updateComplete;
  return el;
};
const box = (el: Element, part: string): DOMRect =>
  el.shadowRoot!.querySelector(`[part~="${part}"]`)!.getBoundingClientRect();
const middle = ({ top, height }: DOMRect): number => top + height / 2;

const tall = [
  { name: 'an exact height', height: 72, render: (row: Row) => field(row, `${row.token}-control-height: 72px`) },
  { name: 'a minimum height', height: 72, render: (row: Row) => field(row, `${row.token}-control-min-height: 72px`) },
  { name: 'size xl', height: 56, render: (row: Row) => field(row, '', 'size="xl"') },
  { name: 'a coarse pointer', height: 44, coarse: true, render: (row: Row) => field(row) },
];

describe('fields in a tall row', () => {
  afterEach(resetMouse);

  for (const row of rows) {
    for (const { name, height, coarse, render } of tall) {
      it(`${row.tag} (${row.parts.join(', ')}) takes a press at the top and bottom edge with ${name}`, async () => {
        const el = await render(row);
        const restore = coarse ? forceCoarsePointer(el) : undefined;
        try {
          const wrapper = box(el, 'input-wrapper');
          expect(wrapper.height).to.be.at.least(height - 0.5);
          for (const part of row.parts) {
            const { left, width } = box(el, part);
            const hits = [wrapper.top + 3, wrapper.bottom - 3].map((y) =>
              el.shadowRoot!.elementFromPoint(left + width / 2, y)?.closest('[part]')?.getAttribute('part')?.split(' ').includes(part));
            expect(hits, part).to.deep.equal([true, true]);
          }
        } finally {
          restore?.();
        }
      });
    }

    it(`${row.tag} (${row.parts.join(', ')}) stays centred in a row that is lower than its parts`, async () => {
      const el = await field(row, `${row.token}-control-height: 18px`);
      for (const part of row.parts) expect(middle(box(el, part)), part).to.be.closeTo(middle(box(el, 'input-wrapper')), 1);
    });
  }

  it('lr-time-input focuses the segment above or below which a press lands, without leaving the field', async () => {
    const el = await field(rows.at(-1)!, '--lr-time-input-control-height: 72px');
    const [hour, minute] = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="segment"]')];
    let blurs = 0;
    el.addEventListener('blur', () => { blurs++; });
    const wrapper = box(el, 'input-wrapper');
    for (const [segment, y] of [[hour!, wrapper.top + 4], [minute!, wrapper.bottom - 4]] as const) {
      const { left, width } = segment.getBoundingClientRect();
      await sendMouse({ type: 'click', position: [Math.round(left + width / 2), Math.round(y)] });
      expect(el.shadowRoot!.activeElement?.getAttribute('data-segment')).to.equal(segment.dataset['segment']);
    }
    expect(blurs).to.equal(0);
  });
});

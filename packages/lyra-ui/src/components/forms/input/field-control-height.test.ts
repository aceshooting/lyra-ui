import { expect, fixture } from '@open-wc/testing';
import { unsafeStatic, html as staticHtml } from 'lit/static-html.js';
import '../../lr-input.js';
import '../../lr-number-input.js';
import '../../lr-duration-input.js';
import '../../lr-phone-input.js';
import '../../lr-date-input.js';

type Updating = HTMLElement & { updateComplete: Promise<unknown> };

const rows = [
  { tag: 'lr-input', token: '--lr-input-control-height', parts: ['input', 'password-toggle'], attributes: 'type="password" password-toggle' },
  { tag: 'lr-number-input', token: '--lr-input-control-height', parts: ['input', 'stepper-up'], attributes: '' },
  { tag: 'lr-duration-input', token: '--lr-input-control-height', parts: ['input'], attributes: '' },
  { tag: 'lr-phone-input', token: '--lr-phone-input-control-height', parts: ['input'], attributes: '' },
  { tag: 'lr-date-input', token: '--lr-date-input-control-height', parts: ['input', 'expand-button'], attributes: '' },
];

const field = async (row: (typeof rows)[number], height: string): Promise<Updating> => {
  const el = await fixture<Updating>(staticHtml`<${unsafeStatic(
    `${row.tag} ${row.attributes} aria-label="Field" style="inline-size: 320px; ${row.token}: ${height}"`,
  )}></${unsafeStatic(row.tag)}>`);
  await el.updateComplete;
  return el;
};
const box = (el: Element, part: string): DOMRect =>
  el.shadowRoot!.querySelector(`[part~="${part}"]`)!.getBoundingClientRect();

describe('fields with an exact control height', () => {
  for (const row of rows) {
    it(`${row.tag} takes a press at the top and bottom edge of a tall row`, async () => {
      const el = await field(row, '72px');
      const wrapper = box(el, 'input-wrapper');
      expect(wrapper.height).to.be.closeTo(72, 0.5);
      for (const part of row.parts) {
        const { left, width } = box(el, part);
        const hits = [wrapper.top + 4, wrapper.bottom - 4].map((y) =>
          el.shadowRoot!.elementFromPoint(left + width / 2, y)?.closest('[part]')?.getAttribute('part')?.split(' ').includes(part));
        expect(hits, part).to.deep.equal([true, true]);
      }
    });

    it(`${row.tag} stays centred in a row that is lower than its text field`, async () => {
      const el = await field(row, '18px');
      const middle = ({ top, height }: DOMRect): number => top + height / 2;
      expect(middle(box(el, 'input'))).to.be.closeTo(middle(box(el, 'input-wrapper')), 1);
    });
  }
});

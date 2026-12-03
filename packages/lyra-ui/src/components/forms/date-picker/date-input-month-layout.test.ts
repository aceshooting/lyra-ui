import { expect, fixture, html } from '@open-wc/testing';
import { setViewport } from '@web/test-runner-commands';
import '../../../translations/de/forms.js';
import '../../../translations/de/shared.js';
import '../../lr-date-input.js';
import type { LyraDateInput } from '../../lr-date-input.js';

describe('two-month date-input popup layout', () => {
  for (const dir of ['ltr', 'rtl']) {
    for (const width of [760, 320]) {
      it(`fits both month grids at the inline end in ${width}px, ${dir}`, async () => {
        const previous = { width: window.innerWidth, height: window.innerHeight };
        try {
          await setViewport({ width, height: 450 });
          const field = await fixture<LyraDateInput>(html`
            <lr-date-input dir=${dir} lang="de" mode="range" months="2"
              value="2026-09-10/2026-10-12"
              .presets=${[{ label: 'Gesamter vorheriger Abrechnungszeitraum', start: '2026-09-01', end: '2026-09-30' }]}
            ></lr-date-input>
          `);
          Object.assign(field.style, {
            position: 'fixed', insetInlineEnd: '10px', insetBlockStart: '12px', inlineSize: '150px',
          });
          await field.show();
          const popup = field.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
          const calendar = field.shadowRoot!.querySelector('lr-date-picker')!;
          await calendar.updateComplete;
          const [first, second] = [...calendar.shadowRoot!.querySelectorAll('[part="month"]')]
            .map(month => month.getBoundingClientRect());
          const bounds = popup.getBoundingClientRect();
          expect(bounds.left).to.be.at.least(-1);
          expect(bounds.right).to.be.at.most(width + 1);
          for (const month of [first!, second!]) {
            expect(month.width).to.be.greaterThan(0);
            expect(month.left).to.be.at.least(bounds.left - 1);
            expect(month.right).to.be.at.most(bounds.right + 1);
          }
          if (width === 760) {
            expect(second!.top).to.be.closeTo(first!.top, 1);
          } else {
            expect(second!.top).to.be.at.least(first!.bottom - 1);
          }
        } finally {
          await setViewport(previous);
        }
      });
    }
  }
});

it('sizes an open calendar from the normalized month count as attributes and properties change', async () => {
  const previous = { width: window.innerWidth, height: window.innerHeight };
  try {
    await setViewport({ width: 760, height: 450 });
    const field = await fixture<LyraDateInput>(html`
      <lr-date-input mode="range" months="02" value="2026-09-10/2026-10-12"></lr-date-input>
    `);
    await field.show();
    const calendar = field.shadowRoot!.querySelector('lr-date-picker')!;
    const popup = field.shadowRoot!.querySelector<HTMLElement>('[part="popup"]')!;
    async function checkLayout(count: 1 | 2): Promise<void> {
      await field.updateComplete;
      await calendar.updateComplete;
      const months = [...calendar.shadowRoot!.querySelectorAll('[part="month"]')];
      expect(months.length).to.equal(count);
      if (count === 2) {
        expect(months[1]!.getBoundingClientRect().top).to.be.closeTo(months[0]!.getBoundingClientRect().top, 1);
      } else {
        expect(popup.getBoundingClientRect().width).to.be.lessThan(448);
      }
    }
    await checkLayout(2);
    for (const value of ['2.0', '3']) {
      field.months = 1;
      await checkLayout(1);
      field.setAttribute('months', value);
      await checkLayout(2);
    }
    field.removeAttribute('months');
    await checkLayout(1);
    field.months = 2;
    await checkLayout(2);
  } finally {
    await setViewport(previous);
  }
});

it('uses the requested preset placement in the date input popup', async () => {
  const field = await fixture<LyraDateInput>(html`<lr-date-input mode="range" label="Date"
    .presets=${[{ label: 'One day', start: '2026-03-16', end: '2026-03-16' }]}></lr-date-input>`);
  await field.show();
  const picker = field.shadowRoot!.querySelector('lr-date-picker')!;
  const side = () => picker.shadowRoot!.querySelector('[part="presets"]')!.hasAttribute('data-side');
  expect(side()).to.equal(false);
  field.presetsPlacement = 'start';
  await field.updateComplete;
  await picker.updateComplete;
  expect(side()).to.equal(true);
});

import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraCalendar } from '../../src/components/lr-calendar.js';

it('adopts the twelve mini-months, counts and legend, then opens a hydrated month', async () => {
  const calendar = await ssrFixture<LyraCalendar>(html`
    <lr-calendar view="year" year="2024" value="2024-02-29"
      .events=${[{ date: '2024-02-29', title: 'Training' }]}>
      <p slot="legend">Training days</p>
    </lr-calendar>
  `);
  const root = calendar.shadowRoot!;
  expect(root.querySelectorAll('[part="year-month"]').length).to.equal(12);
  expect(root.querySelectorAll('[data-date][tabindex="0"]').length).to.equal(1);
  expect(root.querySelector('[data-date="2024-02-29"] [part="year-event-count"]')?.textContent).to.equal('1');
  expect(root.querySelector<HTMLSlotElement>('slot[name="legend"]')?.assignedElements()[0]?.textContent).to.equal('Training days');
  let selected: string | undefined;
  calendar.addEventListener('lr-month-select', event => { selected = event.detail.viewDate; });
  root.querySelectorAll<HTMLButtonElement>('[part="month-select"]')[1]!.click();
  await calendar.updateComplete;
  expect(calendar.view).to.equal('month');
  expect(selected).to.equal('2024-02-01');
  expect(root.querySelector('[data-date="2024-02-29"] [part="event"]')?.textContent?.trim()).to.equal('Training');
});

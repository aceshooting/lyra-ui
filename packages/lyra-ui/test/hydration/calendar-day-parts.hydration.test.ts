import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraCalendar } from '../../src/components/lr-calendar.js';

it('keeps the hydrated day cell and applies parts when a client supplies dayParts', async () => {
  const calendar = await ssrFixture<LyraCalendar>(
    html`<lr-calendar view-date="2026-07-01" value="2026-07-15"></lr-calendar>`,
  );
  const cell = calendar.shadowRoot!.querySelector('[data-date="2026-07-15"]')!;
  expect(cell.getAttribute('part')).to.equal('day');
  calendar.dayParts = (_date, { date }) => date === '2026-07-15' ? ['day-rest'] : undefined;
  await calendar.updateComplete;
  expect(cell.isConnected).to.equal(true);
  expect(cell.getAttribute('part')).to.equal('day day-rest');
  expect(cell.getAttribute('aria-selected')).to.equal('true');
});

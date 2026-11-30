import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect, oneEvent } from '@open-wc/testing';
import type { LyraCalendar } from '../../src/components/lr-calendar.js';

it('hydrates the year-boundary week header and dispatches its current range', async () => {
  const el = await ssrFixture<LyraCalendar>(html`<lr-calendar show-week-numbers first-day-of-week="mon"
    view-date="2021-01-01"></lr-calendar>`);
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="week-number"]')!;
  expect(button.textContent!.trim()).to.equal('53');
  expect(button.getAttribute('aria-label')).to.match(/^Week 53, .*December.*January/);
  expect(button.getAttribute('aria-label')).not.to.match(/[\u2009\u202f]/u);
  const selected = oneEvent(el, 'lr-week-select');
  button.click();
  expect((await selected).detail).to.deep.equal({ start: '2020-12-28', end: '2021-01-03' });
});

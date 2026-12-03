import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraTimeInput } from '../../src/components/lr-time-input.js';
import type { LyraDateInput } from '../../src/components/lr-date-input.js';

it('applies the server-specified date format on upgrade and uses it for the first edit', async () => {
  const template = html`<lr-date-input locale="en" date-format="DD/MM/YYYY" value="2024-06-03"></lr-date-input>`;
  const served = await ssrStaticDocument(template);
  const host = served.querySelector<LyraDateInput>('lr-date-input')!;
  expect(host.getAttribute('date-format')).to.equal('DD/MM/YYYY');
  const registration = '/dist/components/lr-date-input.js';
  await import(registration);
  served.defaultView!.frameElement!.parentElement!.append(host);
  await host.updateComplete;
  expect(host.input!.value).to.equal('03/06/2024');
  host.input!.value = '04/06/2024';
  host.input!.dispatchEvent(new Event('change'));
  await host.updateComplete;
  expect(host.value).to.equal('2024-06-04');
});

it('hydrates range dates, times and preset placement together', async () => {
  const picker = await ssrFixture(html`<lr-date-picker today="2026-03-16" mode="range" with-time
    value="2026-03-16/2026-03-16" start-time="08:30" end-time="10:00" presets-placement="start"
    .presets=${[{ label: 'Morning', start: '2026-03-16', end: '2026-03-16', startTime: '08:30', endTime: '10:00' }]}>
  </lr-date-picker>`);
  expect(picker.shadowRoot?.querySelector<LyraTimeInput>('[part="start-time"]')?.value).to.equal('08:30');
  expect(picker.shadowRoot?.querySelector<LyraTimeInput>('[part="end-time"]')?.value).to.equal('10:00');
  expect(picker.shadowRoot?.querySelector('[part="preset-button"]')?.getAttribute('aria-pressed')).to.equal('true');
});

it('hydrates a reporting range across the skipped Apia date and reinterprets its bounds after a zone change', async () => {
  const picker = await ssrFixture<HTMLElementTagNameMap['lr-date-picker']>(html`<lr-date-picker
    mode="range" time-zone="Pacific/Apia" today="2011-12-29" value="2011-12-29/2011-12-31"
  ></lr-date-picker>`);
  expect(picker.valueAsRange.from?.toISOString()).to.equal('2011-12-29T10:00:00.000Z');
  expect(picker.valueAsRange.to?.toISOString()).to.equal('2011-12-31T09:59:59.999Z');
  picker.timeZone = 'UTC';
  await picker.updateComplete;
  expect(picker.value).to.equal('2011-12-29/2011-12-31');
  expect(picker.valueAsRange.to?.toISOString()).to.equal('2011-12-31T23:59:59.999Z');
});

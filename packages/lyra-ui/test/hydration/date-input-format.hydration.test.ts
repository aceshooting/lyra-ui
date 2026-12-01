import { html, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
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

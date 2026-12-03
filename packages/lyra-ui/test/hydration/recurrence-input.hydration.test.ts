import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraRecurrenceInput } from '../../src/components/lr-recurrence-input.js';

it('hydrates a recurrence description and adds previews when requested', async () => {
  const template = html`<lr-recurrence-input locale="en"
    label="Schedule" preview-count="0" time-zone="Europe/Paris" value="0 9 * * MON"></lr-recurrence-input>`;
  const server = await ssrStaticDocument(template);
  expect(server.querySelector('lr-recurrence-input')!.shadowRoot!.querySelector('[part="description"]')!.textContent).to.include('Monday');
  const field = await ssrFixture<LyraRecurrenceInput>(template);
  expect(field.shadowRoot!.querySelector('[part="description"]')!.textContent).to.include('Monday');
  expect(field.shadowRoot!.querySelectorAll('time').length).to.equal(0);
  field.previewCount = 2;
  await field.updateComplete;
  expect(field.shadowRoot!.querySelectorAll('time').length).to.equal(2);
});

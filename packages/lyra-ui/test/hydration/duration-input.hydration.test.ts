import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraDurationInput } from '../../src/components/lr-duration-input.js';

it('renders elapsed hours on the server and accepts the first edit after hydration', async () => {
  const template = html`<lr-duration-input label="Effort" unit="minutes" value="1505" locale="en"></lr-duration-input>`;
  const server = await ssrStaticDocument(template);
  const input = server.querySelector('lr-duration-input')!.shadowRoot!.querySelector('input')!;
  expect(input.defaultValue).to.equal('25:05');
  expect(input.value).to.equal('25:05');
  const field = await ssrFixture<LyraDurationInput>(template);
  expect(field.input!.value).to.equal('25:05');
  field.input!.value = '26:05';
  field.input!.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  expect(field.value).to.equal(1565);
  field.input!.setSelectionRange(2, 2);
  await field.updateComplete;
  expect(field.input!.selectionStart).to.equal(2);
  field.value = 15;
  await field.updateComplete;
  expect(field.input!.value).to.equal('0:15');
  expect(field.input!.defaultValue).to.equal('25:05');
});

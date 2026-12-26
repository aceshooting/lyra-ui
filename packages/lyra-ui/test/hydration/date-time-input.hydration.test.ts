import { html, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraDateTimeInput } from '../../src/components/lr-date-time-input.js';

const registration = '/dist/components/lr-date-time-input.js';

it('upgrades the server date-time field host in place and submits its single instant', async () => {
  const value = '2026-06-15T12:30:00Z';
  const server = await ssrStaticDocument(html`
    <form>
      <lr-date-time-input name="expires" label="Expires" locale="en-GB" time-zone="Europe/Paris"
        value=${value}></lr-date-time-input>
    </form>
  `);
  const form = server.querySelector('form')!;
  const field = form.querySelector<LyraDateTimeInput>('lr-date-time-input')!;
  const serverShadow = field.shadowRoot;
  expect(serverShadow !== null).to.equal(true);
  expect(serverShadow!.querySelector('lr-date-input') !== null).to.equal(true);
  expect(serverShadow!.querySelector('lr-time-input') !== null).to.equal(true);
  expect(field.getAttribute('value')).to.equal(value);

  const container = server.defaultView!.frameElement!.parentElement!;
  await import(registration);
  container.append(form);
  await field.updateComplete;
  expect(form.querySelector('lr-date-time-input') === field).to.equal(true);
  expect(field.shadowRoot === serverShadow).to.equal(true);
  const date = field.shadowRoot!.querySelector('lr-date-input')!;
  const time = field.shadowRoot!.querySelector('lr-time-input')!;
  await waitUntil(() => date.shadowRoot !== null && time.shadowRoot !== null);
  await date.updateComplete;
  await time.updateComplete;
  expect(date.value).to.equal('2026-06-15');
  expect(time.value).to.equal('14:30');
  expect([...new FormData(form)]).to.deep.equal([['expires', field.value]]);
  expect(new Date(field.value).toISOString()).to.equal('2026-06-15T12:30:00.000Z');
});

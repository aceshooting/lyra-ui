import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';

const ZONES = ['UTC', 'Europe/Paris'];

it('serves and hydrates compact fallbacks without slotted children', async () => {
  const template = html`
    <lr-time-zone-picker
      trigger-display="compact"
      label="Zone"
      hint="Used for schedules"
      error-text="This field is required."
      required
      .timeZones=${ZONES}
    ></lr-time-zone-picker>
  `;

  const served = (await ssrStaticDocument(template)).querySelector('lr-time-zone-picker')!;
  const servedRoot = served.shadowRoot!;
  const servedTrigger = servedRoot.querySelector<HTMLButtonElement>('[part="compact-trigger"]')!;
  expect(servedTrigger.getAttribute('aria-label')).to.equal('Zone');
  expect(servedTrigger.getAttribute('aria-labelledby')).to.equal(null);
  expect(servedTrigger.getAttribute('title')).to.equal('Zone');
  expect(servedRoot.getElementById('compact-error')?.textContent?.trim()).to.equal('This field is required.');
  expect(servedRoot.getElementById('compact-hint')?.textContent?.trim()).to.equal('Used for schedules');
  expect(servedRoot.getElementById('compact-required') === null).to.equal(true);
  expect(servedRoot.querySelector('slot[name="label"]') !== null).to.equal(true);
  expect(servedRoot.querySelector('slot[name="error"]') !== null).to.equal(true);
  expect(servedRoot.querySelector('slot[name="hint"]') !== null).to.equal(true);

  const hydrated = await ssrFixture<HTMLElement>(template);
  const root = hydrated.shadowRoot!;
  const trigger = root.querySelector<HTMLButtonElement>('[part="compact-trigger"]')!;
  expect(trigger.getAttribute('aria-label')).to.equal('Zone');
  expect(trigger.getAttribute('aria-labelledby')).to.equal(null);
  expect(trigger.getAttribute('title')).to.equal('Zone');
  expect(root.getElementById('compact-error')?.textContent?.trim()).to.equal('This field is required.');
  expect(root.getElementById('compact-hint')?.textContent?.trim()).to.equal('Used for schedules');
  expect(root.getElementById('compact-required') === null).to.equal(true);
});

it('serves mounted slots and promotes slotted label, hint and error after hydration', async () => {
  const template = html`
    <lr-time-zone-picker
      trigger-display="compact"
      label="Zone"
      hint="Fallback hint"
      error-text="Fallback error"
      required
      .timeZones=${ZONES}
    ><span slot="label">Meeting zone</span><span slot="hint">Used for scheduling</span
      ><span slot="error">Choose a working zone</span></lr-time-zone-picker>
  `;

  const served = (await ssrStaticDocument(template)).querySelector('lr-time-zone-picker')!;
  const servedRoot = served.shadowRoot!;
  const servedTrigger = servedRoot.querySelector<HTMLButtonElement>('[part="compact-trigger"]')!;
  expect(servedTrigger.getAttribute('aria-label')).to.equal('Zone');
  expect(servedTrigger.getAttribute('aria-labelledby')).to.equal(null);
  expect(servedTrigger.getAttribute('title')).to.equal('Zone');
  expect(servedRoot.querySelector<HTMLSlotElement>('slot[name="label"]')?.assignedElements()[0]?.textContent).to.equal('Meeting zone');
  expect(servedRoot.querySelector<HTMLSlotElement>('slot[name="error"]')?.assignedElements()[0]?.textContent).to.equal('Choose a working zone');
  expect(servedRoot.querySelector<HTMLSlotElement>('slot[name="hint"]')?.assignedElements()[0]?.textContent).to.equal('Used for scheduling');

  const hydrated = await ssrFixture<HTMLElement & { updateComplete: Promise<boolean> }>(template);
  const root = hydrated.shadowRoot!;
  const trigger = root.querySelector<HTMLButtonElement>('[part="compact-trigger"]')!;
  expect(trigger.getAttribute('aria-labelledby')).to.equal('compact-label');
  expect(root.getElementById('compact-label')?.querySelector('slot')?.assignedElements()[0]?.textContent).to.equal('Meeting zone');
  expect(trigger.getAttribute('title')).to.equal(null);

  const errorEl = root.getElementById('compact-error')!;
  const hintEl = root.getElementById('compact-hint')!;
  expect(errorEl.querySelector('slot')?.assignedElements()[0]?.textContent).to.equal('Choose a working zone');
  expect(errorEl.textContent?.trim()).to.equal('');
  expect(hintEl.querySelector('slot')?.assignedElements()[0]?.textContent).to.equal('Used for scheduling');
  expect(hintEl.textContent?.trim()).to.equal('');
  expect(root.getElementById('compact-required')?.textContent?.trim()).to.equal('This field is required.');

  hydrated.setAttribute('error-text', 'This field is required.');
  await hydrated.updateComplete;
  expect(root.getElementById('compact-required')?.textContent?.trim()).to.equal('This field is required.');
});

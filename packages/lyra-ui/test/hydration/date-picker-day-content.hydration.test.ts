import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';

describe('lr-date-picker day content under SSR', () => {
  it('serves slotted day content and drops the unused slots after hydration', async () => {
    const template = html`<lr-date-picker value="2026-07-15" today="2026-07-16" locale="en-US">
      <b slot="day-2026-07-20">Holiday</b>
    </lr-date-picker>`;
    const served = (await ssrStaticDocument(template)).querySelector('lr-date-picker')!.shadowRoot!;
    const servedSlot = served.querySelector<HTMLSlotElement>('slot[name="day-2026-07-20"]');
    expect(servedSlot?.assignedElements().length).to.equal(1);
    expect(served.querySelector('slot[name="day-2026-07-21"]')?.textContent).to.equal('21');

    const picker = await ssrFixture<HTMLElementTagNameMap['lr-date-picker']>(template);
    const root = picker.shadowRoot!;
    await waitUntil(() => root.querySelectorAll('slot[name^="day-"]').length === 1);
    expect(root.querySelector<HTMLSlotElement>('slot[name="day-2026-07-20"]')!.assignedElements().length).to.equal(1);
    expect(root.querySelector('[data-date="2026-07-21"]')!.textContent!.trim()).to.equal('21');
  });
});

import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';

describe('lr-date-picker day content under SSR', () => {
  it('shows slotted day content after hydration and names the day in full', async () => {
    const picker = await ssrFixture<HTMLElementTagNameMap['lr-date-picker']>(
      html`<lr-date-picker value="2026-07-15" today="2026-07-16" locale="en-US">
        <b slot="day-2026-07-20">Holiday</b>
      </lr-date-picker>`,
      {
        knownDefect: {
          matches: /server-rendered node\(s\) were replaced/,
          reason: 'the server cannot see slotted days, so their slot first appears after hydration',
        },
      },
    );
    const root = picker.shadowRoot!;
    const holiday = root.querySelector('[data-date="2026-07-20"]')!;
    await waitUntil(() => holiday.querySelector('.sr-only') !== null);
    expect(holiday.getAttribute('aria-label')).to.equal(null);
    expect(root.querySelector<HTMLSlotElement>('slot[name="day-2026-07-20"]')!.assignedElements().length).to.equal(1);
    expect(root.querySelector('[data-date="2026-07-21"]')!.textContent!.trim()).to.equal('21');
  });
});

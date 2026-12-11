import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-description-list.js';
import type { LyraDescriptionList, LyraDescriptionListItem } from '../../lr-description-list.js';

describe('<lr-description-list> malformed items', () => {
  it('skips non-record items and values that are neither text nor finite numbers', async () => {
    const items = [
      null,
      ['Region', 'eu-west'],
      { label: 'Uptime', value: Number.NaN },
      { label: 'Healthy', value: true },
      { label: 'Owner', value: 'Platform team' },
      { label: 'Replicas', value: 3 },
    ] as unknown as LyraDescriptionListItem[];
    const el = await fixture<LyraDescriptionList>(html`<lr-description-list .items=${items}></lr-description-list>`);
    const labels = [...el.shadowRoot!.querySelectorAll('[part~="label"]')].map((label) => label.textContent?.trim());
    const values = [...el.shadowRoot!.querySelectorAll('[part~="value"]')].map((value) => value.textContent?.trim());
    expect(labels).to.deep.equal(['Owner', 'Replicas']);
    expect(values).to.deep.equal(['Platform team', '3']);
    await expect(el).shadowDom.to.be.accessible();
  });
});

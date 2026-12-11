import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-env-list.js';
import type { EnvEntry, LyraEnvList } from '../../lr-env-list.js';

const names = (el: LyraEnvList): string[] =>
  [...el.shadowRoot!.querySelectorAll('[part~="name"]')].map((name) => name.textContent?.trim() ?? '');

describe('<lr-env-list> non-array entries', () => {
  it('renders no rows for a non-array entries value and recovers with an array', async () => {
    const el = await fixture<LyraEnvList>(html`<lr-env-list label="Environment"
      .entries=${{ name: 'API_URL', value: 'https://example.test' }}></lr-env-list>`);
    expect(names(el)).to.deep.equal([]);

    el.entries = [{ name: 'API_URL', value: 'https://example.test' }] as EnvEntry[];
    await el.updateComplete;
    expect(names(el)).to.deep.equal(['API_URL']);
  });
});

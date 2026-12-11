import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tool-call-block.js';
import type { LyraToolCallBlock } from '../../lr-tool-call-block.js';

const argsSections = async (args: unknown): Promise<number> => {
  const el = await fixture<LyraToolCallBlock>(html`<lr-tool-call-block name="lookup" expanded .args=${args}></lr-tool-call-block>`);
  return el.shadowRoot!.querySelectorAll('[part="args"]').length;
};

describe('<lr-tool-call-block> non-plain arguments', () => {
  it('shows an arguments section for primitive and class-instance args but not for an empty record', async () => {
    expect(await argsSections('city=Oslo')).to.equal(1);
    expect(await argsSections(new Map([['city', 'Oslo']]))).to.equal(1);
    expect(await argsSections({ city: 'Oslo' })).to.equal(1);
    expect(await argsSections({})).to.equal(0);
  });
});

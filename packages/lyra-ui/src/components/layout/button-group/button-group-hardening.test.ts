import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-button-group.js';
import type { LyraButtonGroup } from '../../lr-button-group.js';

describe('lr-button-group orientation normalization', () => {
  it('normalizes removal and an unsupported property write to horizontal', async () => {
    const el = await fixture<LyraButtonGroup>(html`<lr-button-group orientation="vertical"></lr-button-group>`);
    el.removeAttribute('orientation');
    await el.updateComplete;
    expect(el.orientation).to.equal('horizontal');
    el.orientation = 'vertical';
    await el.updateComplete;
    expect(el.getAttribute('orientation')).to.equal('vertical');
    el.orientation = 'diagonal' as never;
    await el.updateComplete;
    expect(el.orientation).to.equal('horizontal');
    expect(el.getAttribute('orientation')).to.equal('horizontal');
  });
});

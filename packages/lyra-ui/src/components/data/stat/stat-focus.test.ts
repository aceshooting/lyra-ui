import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-stat.js';
import type { LyraStat } from '../../lr-stat.js';

describe('lr-stat focus() and blur()', () => {
  it('a linked stat forwards focus() and blur() to its whole-card anchor, including before the first render', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const stat = document.createElement('lr-stat') as LyraStat;
    stat.label = 'Revenue';
    stat.value = '1200';
    stat.href = '/revenue';
    host.append(stat);
    stat.focus();
    await stat.updateComplete;
    await Promise.resolve();
    const anchor = stat.shadowRoot!.querySelector('a[part="base"]');
    expect(anchor !== null, 'anchor rendered').to.equal(true);
    expect(stat.shadowRoot!.activeElement === anchor, 'anchor focused').to.equal(true);
    stat.blur();
    expect(stat.shadowRoot!.activeElement === null, 'blurred').to.equal(true);
  });

  it('an unlinked stat leaves focus where it was', async () => {
    const stat = await fixture<LyraStat>(html`<lr-stat label="Revenue" value="1200"></lr-stat>`);
    stat.focus();
    expect(stat.shadowRoot!.activeElement === null).to.equal(true);
    expect(document.activeElement === stat).to.equal(false);
  });
});

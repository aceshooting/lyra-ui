import { expect, fixture, html } from '@open-wc/testing';
import type { LyraSectionNav } from '../../lr-section-nav.js';
import '../../lr-section-nav.js';

describe('<lr-section-nav> narrow allocation qualification', () => {
  it('stays within a 320px narrow layout with long section titles without horizontal overflow', async () => {
    const page = await fixture<HTMLElement>(html`
      <div id="narrow-doc" style="inline-size: 320px">
        <lr-section-nav for="narrow-doc"></lr-section-nav>
        <section id="s1"><h2>Architecture and Operational Readiness Overview</h2></section>
        <section id="s2"><h2>SupercalifragilisticexpialidociousSectionIdentifier</h2></section>
      </div>
    `);
    const nav = page.querySelector<LyraSectionNav>('lr-section-nav')!;
    await nav.updateComplete;

    expect(nav.shadowRoot!.querySelectorAll('a').length).to.equal(2);
    expect(nav.scrollWidth).to.be.at.most(320 + 1);
    expect(nav.getBoundingClientRect().width).to.be.at.most(320 + 1);
  });
});

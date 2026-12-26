import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-app-rail.js';
import '../../lr-page.js';
import type { LyraAppRail } from '../../lr-app-rail.js';
import type { LyraPage } from '../../lr-page.js';

describe('closed mobile drawers stay out of layout and overflow', () => {
  beforeEach(() => setReducedMotion('reduce'));
  afterEach(() => setReducedMotion('no-preference'));

  for (const dir of ['ltr', 'rtl'] as const) {
    for (const placement of ['start', 'end'] as const) {
      it(`hides closed mobile lr-app-rail (${placement}, ${dir}) without leaking scrollWidth`, async () => {
        const host = await fixture<HTMLDivElement>(html`
          <div dir=${dir} style="inline-size: 360px; block-size: 480px; overflow: auto; transform: translateZ(0); position: relative;">
            <lr-app-rail mobile-breakpoint="99999px" placement=${placement}>
              <a href="#one">Nav link</a>
            </lr-app-rail>
            <div style="inline-size: 100%; block-size: 100px;">Main</div>
          </div>
        `);
        const rail = host.querySelector<LyraAppRail>('lr-app-rail')!;
        await rail.updateComplete;

        const panel = rail.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
        expect(panel.hidden).to.equal(true);
        expect(getComputedStyle(panel).display).to.equal('none');
        expect(host.scrollWidth).to.be.at.most(host.clientWidth + 1);

        rail.open = true;
        await rail.updateComplete;
        expect(panel.hidden).to.equal(false);
        expect(getComputedStyle(panel).display).to.not.equal('none');

        rail.open = false;
        await waitUntil(() => panel.hidden);
        expect(getComputedStyle(panel).display).to.equal('none');
        expect(host.scrollWidth).to.be.at.most(host.clientWidth + 1);
      });

      it(`hides closed mobile lr-page drawer (${placement}, ${dir}) without leaking scrollWidth`, async () => {
        const host = await fixture<HTMLDivElement>(html`
          <div dir=${dir} style="inline-size: 360px; block-size: 480px; overflow: auto; transform: translateZ(0); position: relative;">
            <lr-page view="mobile" navigation-placement=${placement}>
              <nav slot="navigation"><a href="#one">Nav link</a></nav>
              <main>Main content</main>
            </lr-page>
          </div>
        `);
        const page = host.querySelector<LyraPage>('lr-page')!;
        await page.updateComplete;

        const wrapper = page.shadowRoot!.querySelector<HTMLElement>('[part~="dialog-wrapper"]')!;
        expect(wrapper.hidden).to.equal(true);
        expect(getComputedStyle(wrapper).display).to.equal('none');
        expect(host.scrollWidth).to.be.at.most(host.clientWidth + 1);

        page.showNavigation();
        await page.updateComplete;
        expect(wrapper.hidden).to.equal(false);
        expect(getComputedStyle(wrapper).display).to.not.equal('none');

        page.hideNavigation();
        await waitUntil(() => wrapper.hidden);
        expect(getComputedStyle(wrapper).display).to.equal('none');
        expect(host.scrollWidth).to.be.at.most(host.clientWidth + 1);
      });
    }
  }
});

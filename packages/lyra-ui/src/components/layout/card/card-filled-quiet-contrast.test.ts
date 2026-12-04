import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-card.js';
import type { LyraCard } from '../../lr-card.js';
import { GEMSTONE_KEYS } from '../../../theme/gemstones-data.js';
import { contrastRatio, toRgba } from '../../../../test/color-contrast.js';

const composite = (foreground: string, background: string): string => {
  const a = toRgba(foreground);
  const b = toRgba(background);
  return `rgb(${a.slice(0, 3).map((value, i) => (value * a[3]) / 255 + b[i]! * (1 - a[3] / 255)).join(' ')})`;
};

describe('lr-card filled appearances re-scope --lr-color-text-quiet for their own ground', () => {
  let previous: CSSStyleSheet[];
  before(async () => {
    previous = document.adoptedStyleSheets;
    const sheets = await Promise.all(
      ['theme.css', 'looks/shadcn.css', 'looks/material.css', 'looks/data.css', 'looks/terminal.css', 'looks/high-contrast.css', 'accents.css'].map(async (path) => {
        const response = await fetch(new URL(`../../../${path}`, import.meta.url));
        if (!response.ok) throw new Error(`Missing fixture ${path}`);
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(await response.text());
        return sheet;
      }),
    );
    document.adoptedStyleSheets = [...previous, ...sheets];
  });
  after(() => {
    document.adoptedStyleSheets = previous;
  });

  for (const look of ['lyra', 'shadcn', 'material', 'data', 'terminal', 'high-contrast']) {
    for (const mode of ['light', 'dark']) {
      it(`keeps quiet text at AA on filled and filled-outlined cards (${look}/${mode}, every accent)`, async function () {
        this.timeout(30000);
        const host = await fixture<HTMLElement>(html`<div data-lr-look=${look} data-lr-mode=${mode} style="background: var(--lr-color-surface); padding: 8px">
          <lr-card appearance="filled"><span class="quiet" style="color: var(--lr-color-text-quiet)">Caption</span></lr-card>
          <lr-card appearance="filled-outlined"><span class="quiet" style="color: var(--lr-color-text-quiet)">Caption</span></lr-card>
        </div>`);
        const cards = [...host.querySelectorAll<LyraCard>('lr-card')];
        await Promise.all(cards.map((card) => card.updateComplete));
        for (const accent of ['', ...GEMSTONE_KEYS]) {
          if (accent) host.setAttribute('data-lr-accent', accent);
          else host.removeAttribute('data-lr-accent');
          for (const card of cards) {
            const base = card.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
            const ground = composite(getComputedStyle(base).backgroundColor, getComputedStyle(host).backgroundColor);
            const quiet = getComputedStyle(card.querySelector('.quiet')!).color;
            expect(contrastRatio(quiet, ground), `${look}/${mode}/${accent || 'default'}/${card.getAttribute('appearance')}`).to.be.at.least(4.5);
          }
        }
      });
    }
  }

  it('leaves quiet text untouched on the default, accent and plain appearances', async () => {
    const host = await fixture<HTMLElement>(html`<div>
      <lr-card><span class="quiet" style="color: var(--lr-color-text-quiet)">x</span></lr-card>
      <span class="outside" style="color: var(--lr-color-text-quiet)">x</span>
    </div>`);
    const card = host.querySelector<LyraCard>('lr-card')!;
    await card.updateComplete;
    expect(getComputedStyle(card.querySelector('.quiet')!).color).to.equal(getComputedStyle(host.querySelector('.outside')!).color);
  });
});

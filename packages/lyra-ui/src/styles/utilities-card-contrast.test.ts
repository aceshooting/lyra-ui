import { expect, fixture, html } from '@open-wc/testing';
import { contrastRatio, toRgba } from '../../test/color-contrast.js';

const composite = (foreground: string, background: string): string => {
  const a = toRgba(foreground);
  const b = toRgba(background);
  return `rgb(${a.slice(0, 3).map((value, i) => (value * a[3]) / 255 + b[i]! * (1 - a[3] / 255)).join(' ')})`;
};

describe('.lr-card filled quiet-text contrast', () => {
  let previousSheets: CSSStyleSheet[];

  before(async () => {
    previousSheets = document.adoptedStyleSheets;
    const sheets = await Promise.all(
      ['../theme.css', '../accents.css', './utilities.css'].map(async (path) => {
        const response = await fetch(new URL(path, import.meta.url));
        if (!response.ok) throw new Error(`Missing stylesheet ${path}`);
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(await response.text());
        return sheet;
      }),
    );
    document.adoptedStyleSheets = [...previousSheets, ...sheets];
  });

  after(() => {
    document.adoptedStyleSheets = previousSheets;
  });

  for (const mode of ['light', 'dark'] as const) {
    for (const modifier of ['lr-filled', 'lr-filled-outlined'] as const) {
      it(`maintains WCAG AA quiet-text contrast on .lr-card.${modifier} (${mode})`, async () => {
        const wrap = await fixture<HTMLElement>(html`<div
          data-lr-mode=${mode}
          style="background: var(--lr-color-surface); padding: 8px"
        >
          <div class=${`lr-card ${modifier}`}>
            <span class="lr-text-quiet">Supporting copy</span>
          </div>
        </div>`);
        const card = wrap.querySelector<HTMLElement>('.lr-card')!;
        const quiet = card.querySelector<HTMLElement>('.lr-text-quiet')!;
        const ground = composite(getComputedStyle(card).backgroundColor, getComputedStyle(wrap).backgroundColor);
        expect(contrastRatio(getComputedStyle(quiet).color, ground), `${mode} .lr-card.${modifier}`).to.be.at.least(4.5);
      });
    }
  }
});

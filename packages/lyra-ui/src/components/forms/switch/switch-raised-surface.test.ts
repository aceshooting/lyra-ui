import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { contrastRatio, resolvedColorToken } from '../../../../test/color-contrast.js';
import '../../lr-popover.js';
import '../../lr-switch.js';
import type { LyraSwitch } from '../../lr-switch.js';

const SURFACES = ['--lr-color-surface', '--lr-color-surface-raised', '--lr-color-surface-overlay'];

describe('lr-switch contrast on raised surfaces', () => {
  let previous: CSSStyleSheet[];
  let sheets: CSSStyleSheet[];
  before(async () => {
    const paths = ['theme.css', ...['shadcn', 'material', 'data', 'terminal', 'high-contrast'].map((look) => `looks/${look}.css`)];
    sheets = await Promise.all(paths.map(async (path) => {
      const response = await fetch(new URL(`../../../${path}`, import.meta.url));
      if (!response.ok) throw new Error(`Missing theme sheet ${path}`);
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(await response.text());
      return sheet;
    }));
  });
  beforeEach(() => { previous = [...document.adoptedStyleSheets]; document.adoptedStyleSheets = [...previous, ...sheets]; });
  afterEach(() => { document.adoptedStyleSheets = previous; });

  for (const look of ['lyra', 'shadcn', 'material', 'data', 'terminal', 'high-contrast']) {
    for (const mode of ['light', 'dark']) {
      it(`keeps the unchecked track and thumb at 3:1 in the ${look} look, ${mode}`, async () => {
        const scope = await fixture<HTMLElement>(html`<div data-lr-look=${look} data-lr-mode=${mode}><lr-switch>Label</lr-switch></div>`);
        const el = scope.querySelector<LyraSwitch>('lr-switch')!;
        await el.updateComplete;
        const fill = (part: string) => getComputedStyle(el.shadowRoot!.querySelector(`[part~="${part}"]`)!).backgroundColor;
        for (const surface of SURFACES) {
          expect(contrastRatio(fill('track'), resolvedColorToken(el.shadowRoot!, surface)), surface).to.be.at.least(3);
        }
        expect(contrastRatio(fill('thumb'), fill('track')), 'thumb').to.be.at.least(3);
      });
    }
  }

  it('reaches 3:1 on lifted dark surfaces with its own track fill', async () => {
    const scope = await fixture<HTMLElement>(html`<div data-lr-mode="dark" data-lr-theme-scope style="
      --lr-theme-color-surface-default: #1f2023; --lr-theme-color-surface-raised: #26272b; --lr-theme-color-surface-overlay: #26272b;
      "><lr-switch>Label</lr-switch></div>`);
    const el = scope.querySelector<LyraSwitch>('lr-switch')!;
    await el.updateComplete;
    const track = el.shadowRoot!.querySelector<HTMLElement>('[part~="track"]')!;
    track.style.transition = 'none';
    const fill = (part: string) => getComputedStyle(el.shadowRoot!.querySelector(`[part~="${part}"]`)!).backgroundColor;
    const lowest = () => Math.min(contrastRatio(fill('thumb'), fill('track')),
      ...SURFACES.map((surface) => contrastRatio(fill('track'), resolvedColorToken(el.shadowRoot!, surface))));
    expect(lowest(), 'the border colour as the fill').to.be.below(3);
    scope.style.setProperty('--lr-switch-track-fill', '#7a7a7a');
    expect(lowest()).to.be.at.least(3);
  });
});

const words = (el: LyraSwitch, label: string): number[] => {
  const text = [...el.childNodes].find((node) => node.textContent?.includes(label))!;
  const start = text.textContent!.indexOf(label);
  return [...label.matchAll(/\S+/g)].map((word) => {
    const range = document.createRange();
    range.setStart(text, start + word.index);
    range.setEnd(text, start + word.index + word[0].length);
    return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
  });
};

describe('lr-switch label in a narrow popover when the host may shrink', () => {
  for (const layout of ['column', 'row'] as const) {
    for (const [label, width] of [['Benachrichtigungseinstellungen', 160], ['Show new alerts', 130]] as const) {
      it(`${label.includes(' ') ? 'keeps ordinary words whole' : 'wraps an unbroken label'} in a flex ${layout}`, async () => {
        const popover = await fixture<HTMLElement & { updateComplete: Promise<unknown> }>(html`
          <lr-popover open><button slot="trigger">Settings</button>
            <div class="column" style="display: flex; flex-direction: column; max-inline-size: ${width}px">
              <div class="row" style=${layout === 'row' ? 'display: flex' : 'display: contents'}>
                <lr-switch style="min-inline-size: 0">${label}</lr-switch>
              </div>
            </div>
          </lr-popover>`);
        await popover.updateComplete;
        const el = popover.querySelector<LyraSwitch>('lr-switch')!, column = popover.querySelector<HTMLElement>('.column')!;
        await el.updateComplete;
        await waitUntil(() => el.getBoundingClientRect().width > 0, 'the popover is shown');
        expect(column.clientWidth).to.be.at.most(width);
        expect(column.scrollWidth).to.be.at.most(column.clientWidth);
        const lines = words(el, label);
        if (lines.length === 1) expect(lines[0]).to.be.greaterThan(1);
        else expect(lines).to.deep.equal([1, 1, 1]);
      });
    }
  }
});

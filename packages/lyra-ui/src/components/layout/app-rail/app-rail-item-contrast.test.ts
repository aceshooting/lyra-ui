import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-app-rail.js';
import '../../lr-app-rail-item.js';
import type { LyraAppRail } from '../../lr-app-rail.js';
import type { LyraAppRailItem } from '../../lr-app-rail-item.js';
import { applyLyraStyleScope } from '../../../theme/theme.js';
import { contrastRatio, toRgba } from '../../../../test/color-contrast.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';

const composite = (foreground: string, background: string): string => {
  const a = toRgba(foreground);
  const b = toRgba(background);
  return `rgb(${a.slice(0, 3).map((value, index) => (value * a[3]) / 255 + b[index]! * (1 - a[3] / 255)).join(' ')})`;
};

const resolvedBackground = (target: HTMLElement, fallbackSurface: string): string => {
  const bg = getComputedStyle(target).backgroundColor;
  const rgba = toRgba(bg);
  if (rgba[3] === 0) return fallbackSurface;
  if (rgba[3] < 255) return composite(bg, fallbackSurface);
  return bg;
};

describe('lr-app-rail-item contrast in Lyra solid look', () => {
  let previousSheets: CSSStyleSheet[];
  let themeSheets: CSSStyleSheet[];

  before(async () => {
    themeSheets = await Promise.all(
      ['../../../theme.css', '../../../styles/tokens-root.css'].map(async (path) => {
        const response = await fetch(new URL(path, import.meta.url));
        if (!response.ok) throw new Error(`Missing theme fixture: ${path}`);
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(await response.text());
        return sheet;
      }),
    );
  });

  beforeEach(() => {
    previousSheets = document.adoptedStyleSheets;
    document.adoptedStyleSheets = [...previousSheets, ...themeSheets];
  });

  afterEach(async () => {
    document.adoptedStyleSheets = previousSheets;
    await sendMouse({ type: 'up' });
    await resetMouse();
  });

  for (const mode of ['light', 'dark'] as const) {
    for (const highlight of ['base', 'row'] as const) {
      it(`maintains >= 4.5:1 contrast for current item across rest, hover, and active (${mode}, highlight="${highlight}")`, async () => {
        const scope = await fixture<HTMLElement>(html`
          <div data-lr-theme-scope style="--lr-transition-fast: 0s" @click=${(event: Event) => { event.preventDefault(); }}>
            <lr-app-rail force-mode="full" label="Navigation">
              <lr-app-rail-item id="current-item" current highlight=${highlight} href="/inbox">Inbox</lr-app-rail-item>
              <lr-app-rail-item id="other-item" highlight=${highlight} href="/archive">Archive</lr-app-rail-item>
            </lr-app-rail>
          </div>
        `);
        const rail = scope.querySelector<LyraAppRail>('lr-app-rail')!;
        const currentItem = scope.querySelector<LyraAppRailItem>('#current-item')!;
        const otherItem = scope.querySelector<LyraAppRailItem>('#other-item')!;
        await Promise.all([rail.updateComplete, currentItem.updateComplete, otherItem.updateComplete]);
        try {
          applyLyraStyleScope(scope, { look: 'lyra', mode, surface: 'solid' });
          const railBase = rail.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
          const surfaceBg = getComputedStyle(railBase).backgroundColor;
          const currentBase = currentItem.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
          const currentPaint = currentItem.shadowRoot!.querySelector<HTMLElement>(
            highlight === 'row' ? '[part="row"]' : '[part="base"]',
          )!;
          const otherBase = otherItem.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
          const otherPaint = otherItem.shadowRoot!.querySelector<HTMLElement>(
            highlight === 'row' ? '[part="row"]' : '[part="base"]',
          )!;

          // 1. Resting current state
          const restBg = resolvedBackground(currentPaint, surfaceBg);
          const restFg = getComputedStyle(currentBase).color;
          expect(
            contrastRatio(restFg, restBg),
            `${mode} highlight="${highlight}" current rest (${restFg} on ${restBg})`,
          ).to.be.at.least(4.5);

          // 2. Hovered current state
          await hoverUntilMatched(currentBase, `${mode} current item never matched :hover`);
          await waitUntil(
            () => resolvedBackground(currentPaint, surfaceBg) !== restBg,
            `${mode} current item hover fill never changed from rest`,
          );
          const hoverBg = resolvedBackground(currentPaint, surfaceBg);
          const hoverFg = getComputedStyle(currentBase).color;
          expect(
            contrastRatio(hoverFg, hoverBg),
            `${mode} highlight="${highlight}" current hover (${hoverFg} on ${hoverBg})`,
          ).to.be.at.least(4.5);

          // 3. Active (pressed) current state
          await sendMouse({ type: 'down' });
          await waitUntil(
            () => resolvedBackground(currentPaint, surfaceBg) !== hoverBg,
            `${mode} current item active fill never changed from hover`,
          );
          const activeBg = resolvedBackground(currentPaint, surfaceBg);
          const activeFg = getComputedStyle(currentBase).color;
          expect(
            contrastRatio(activeFg, activeBg),
            `${mode} highlight="${highlight}" current active (${activeFg} on ${activeBg})`,
          ).to.be.at.least(4.5);
          await sendMouse({ type: 'up' });

          // 4. Non-current hover and active states
          await hoverUntilMatched(otherBase, `${mode} non-current item never matched :hover`);
          await waitUntil(
            () => resolvedBackground(otherPaint, surfaceBg) !== surfaceBg,
            `${mode} non-current item hover fill never painted`,
          );
          const otherHoverBg = resolvedBackground(otherPaint, surfaceBg);
          const otherHoverFg = getComputedStyle(otherBase).color;
          expect(
            contrastRatio(otherHoverFg, otherHoverBg),
            `${mode} highlight="${highlight}" non-current hover (${otherHoverFg} on ${otherHoverBg})`,
          ).to.be.at.least(4.5);

          await sendMouse({ type: 'down' });
          await waitUntil(
            () => resolvedBackground(otherPaint, surfaceBg) !== otherHoverBg,
            `${mode} non-current item active fill never changed from hover`,
          );
          const otherActiveBg = resolvedBackground(otherPaint, surfaceBg);
          const otherActiveFg = getComputedStyle(otherBase).color;
          expect(
            contrastRatio(otherActiveFg, otherActiveBg),
            `${mode} highlight="${highlight}" non-current active (${otherActiveFg} on ${otherActiveBg})`,
          ).to.be.at.least(4.5);
        } finally {
          await sendMouse({ type: 'up' });
          await resetMouse();
          applyLyraStyleScope(scope, null);
        }
      });
    }
  }

  it('preserves an explicit --lr-app-rail-item-current-color override across hover and active', async () => {
    const scope = await fixture<HTMLElement>(html`
      <div data-lr-theme-scope
        style="
          --lr-transition-fast: 0s;
          --lr-app-rail-item-current-bg: rgb(0, 51, 102);
          --lr-app-rail-item-current-color: rgb(255, 255, 255);
        "
        @click=${(event: Event) => { event.preventDefault(); }}
      >
        <lr-app-rail-item current href="/inbox">Inbox</lr-app-rail-item>
      </div>
    `);
    const item = scope.querySelector<LyraAppRailItem>('lr-app-rail-item')!;
    await item.updateComplete;
    const base = item.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    try {
      expect(getComputedStyle(base).color).to.equal('rgb(255, 255, 255)');
      await hoverUntilMatched(base, 'overridden current item never matched :hover');
      await waitUntil(() => getComputedStyle(base).backgroundColor !== 'rgb(0, 51, 102)');
      expect(getComputedStyle(base).color).to.equal('rgb(255, 255, 255)');
      const hoveredBg = getComputedStyle(base).backgroundColor;
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(base).backgroundColor !== hoveredBg);
      expect(getComputedStyle(base).color).to.equal('rgb(255, 255, 255)');
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });

  for (const highlight of ['base', 'row'] as const) {
    it(`pairs text with the fill it is painted on when current and pressed colours are both set (${highlight})`, async () => {
      const scope = await fixture<HTMLElement>(html`
        <div data-lr-theme-scope
          style="
            --lr-transition-fast: 0s;
            --lr-app-rail-item-current-bg: rgb(0, 0, 128);
            --lr-app-rail-item-current-color: rgb(255, 255, 255);
            --lr-app-rail-item-hover-bg: rgb(230, 230, 250);
            --lr-app-rail-item-hover-color: rgb(0, 0, 128);
            --lr-app-rail-item-active-bg: rgb(255, 255, 255);
            --lr-app-rail-item-active-color: rgb(0, 0, 0);
          "
          @click=${(event: Event) => { event.preventDefault(); }}
        >
          <lr-app-rail-item current highlight=${highlight} href="/inbox">Inbox</lr-app-rail-item>
        </div>
      `);
      const item = scope.querySelector<LyraAppRailItem>('lr-app-rail-item')!;
      await item.updateComplete;
      const base = item.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      const paint = item.shadowRoot!.querySelector<HTMLElement>(`[part="${highlight}"]`)!;
      try {
        await hoverUntilMatched(base, 'current item never matched :hover');
        await waitUntil(() => getComputedStyle(paint).backgroundColor !== 'rgb(0, 0, 128)');
        expect(getComputedStyle(base).color).to.equal('rgb(255, 255, 255)');
        await sendMouse({ type: 'down' });
        await waitUntil(() => getComputedStyle(paint).backgroundColor === 'rgb(255, 255, 255)');
        expect(getComputedStyle(base).color).to.equal('rgb(0, 0, 0)');
      } finally {
        await sendMouse({ type: 'up' });
        await resetMouse();
      }
    });
  }
});

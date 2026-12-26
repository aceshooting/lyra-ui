import { expect, fixture, html } from '@open-wc/testing';
import { css } from 'lit';
import { LyraElement } from './lyra-element.js';
import { glassSurface } from './glass-surface.styles.js';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { contrastRatio, toRgba } from '../../test/color-contrast.js';
import { enterForcedColors, setContrast, setForcedColors } from '../../test/wtr-media.js';
import { GEMSTONE_KEYS } from '../theme/gemstones-data.js';

class GlassFocusFixture extends LyraElement {
  static override styles = [LyraElement.styles, css`
    .surface { position: relative; padding: 16px; }
    button { color: inherit; background: transparent; }
    button:focus-visible { outline: var(--lr-focus-ring); outline-offset: var(--lr-focus-ring-offset); }
    ${glassSurface('.surface', css`var(--lr-color-surface-overlay)`)}
  `];
  override render() { return html`<div class="surface"><button>Action</button></div>`; }
}
customElements.define('test-glass-focus', GlassFocusFixture);

const composite = (foreground: string, background: string): string => {
  const a = toRgba(foreground);
  const b = toRgba(background);
  return `rgb(${a.slice(0, 3).map((value, index) => value * a[3] / 255 + b[index]! * (1 - a[3] / 255)).join(' ')})`;
};

describe('glass surface keyboard focus paint', () => {
  let previous: CSSStyleSheet[];
  let sheets: CSSStyleSheet[];
  before(async () => {
    sheets = await Promise.all(['theme.css', 'looks/shadcn.css', 'looks/material.css', 'looks/data.css', 'looks/terminal.css', 'looks/high-contrast.css', 'accents.css', 'surfaces/glass.css'].map(async path => {
      const response = await fetch(new URL(`../${path}`, import.meta.url));
      if (!response.ok) throw new Error(`Missing fixture ${path}`);
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(await response.text());
      return sheet;
    }));
  });
  beforeEach(() => { previous = [...document.adoptedStyleSheets]; document.adoptedStyleSheets = [...previous, ...sheets]; });
  afterEach(() => { document.adoptedStyleSheets = previous; });

  for (const treatment of ['unset', 'solid', 'glass']) {
    for (const shorthand of [false, true]) {
      it(`preserves authored host ${shorthand ? 'shorthand' : 'color and width aliases'} with ${treatment} treatment`, async () => {
        const host = await fixture<GlassFocusFixture>(html`<test-glass-focus></test-glass-focus>`);
        if (treatment !== 'unset') host.setAttribute('data-lr-surface', treatment);
        if (shorthand) host.style.setProperty('--lr-focus-ring', '5px dashed rgb(1, 2, 3)');
        else {
          host.setAttribute('data-lr-theme-scope', '');
          host.style.setProperty('--lr-focus-ring-color', 'rgb(1, 2, 3)');
          host.style.setProperty('--lr-focus-ring-width', '6px');
        }
        host.style.setProperty('--lr-focus-ring-offset', '4px');
        const target = host.shadowRoot!.querySelector('button')!;
        await focusByKeyboard(target);
        expect(target.matches(':focus-visible')).to.equal(true);
        const paint = getComputedStyle(target);
        expect(paint.outlineStyle).to.equal(shorthand ? 'dashed' : 'solid');
        expect(paint.outlineWidth).to.equal(shorthand ? '5px' : '6px');
        expect(toRgba(paint.outlineColor)).to.deep.equal([1, 2, 3, 255]);
        expect(paint.outlineOffset).to.equal('4px');
      });
    }
  }

  for (const look of ['lyra', 'shadcn', 'material', 'data', 'terminal', 'high-contrast']) for (const mode of ['light', 'dark']) {
    it(`keeps the default ${look}/${mode} glass outline visible over extreme backdrops for every accent`, async () => {
      const host = await fixture<GlassFocusFixture>(html`<test-glass-focus data-lr-look=${look} data-lr-mode=${mode} data-lr-surface="glass"></test-glass-focus>`);
      const target = host.shadowRoot!.querySelector('button')!;
      const surface = host.shadowRoot!.querySelector<HTMLElement>('.surface')!;
      await focusByKeyboard(target);
      expect(target.matches(':focus-visible')).to.equal(true);
      for (const accent of ['', ...GEMSTONE_KEYS]) {
        if (accent) host.setAttribute('data-lr-accent', accent);
        else host.removeAttribute('data-lr-accent');
        for (const backdrop of ['black', 'white']) {
          const paint = getComputedStyle(target);
          const behind = composite(getComputedStyle(surface).backgroundColor, backdrop);
          const highlighted = composite('rgb(255 255 255 / 0.12)', behind);
          expect(paint.outlineStyle, `${accent}: visible outline`).to.equal('solid');
          expect(Number.parseFloat(paint.outlineWidth), `${accent}: outline width`).to.be.greaterThan(0);
          expect(contrastRatio(paint.outlineColor, highlighted), `${accent}/${backdrop}: outline contrast`).to.be.at.least(3);
        }
      }
    });
  }

  it('stops qualifying the host focus ring when prefers-contrast: more flattens glass', async function () {
    try {
      await setContrast('more');
    } catch {
      this.skip();
    }
    if (!matchMedia('(prefers-contrast: more)').matches) this.skip();
    try {
      const host = await fixture<GlassFocusFixture>(html`<test-glass-focus data-lr-surface="glass" data-lr-theme-scope style="--lr-theme-color-focus: rgb(16 120 220)"></test-glass-focus>`);
      // WebKit can cache a shared constructed sheet's prior media-query answer across emulation changes.
      host.shadowRoot!.adoptedStyleSheets = host.shadowRoot!.adoptedStyleSheets.map((shared) => {
        const cloned = new CSSStyleSheet();
        cloned.replaceSync([...shared.cssRules].map((rule) => rule.cssText).join('\n'));
        return cloned;
      });
      const target = host.shadowRoot!.querySelector('button')!;
      await focusByKeyboard(target);
      expect(target.matches(':focus-visible')).to.equal(true);
      // Without resetting --_lr-glass-qualified-focus-ring-color on :host, the ring would be mixed
      // 99% toward --lr-color-text (nearly black/white) instead of preserving the focus hue.
      expect(getComputedStyle(host).getPropertyValue('--_lr-glass-qualified-focus-ring-color').trim()).to.equal('');
      expect(toRgba(getComputedStyle(target).outlineColor)).to.deep.equal([16, 120, 220, 255]);
    } finally {
      await setContrast('no-preference').catch(() => undefined);
    }
  });

  it('stops qualifying the host focus ring under forced-colors', async function () {
    if (!await enterForcedColors()) this.skip();
    try {
      const host = await fixture<GlassFocusFixture>(html`<test-glass-focus data-lr-surface="glass"></test-glass-focus>`);
      expect(getComputedStyle(host).getPropertyValue('--_lr-glass-qualified-focus-ring-color').trim()).to.equal('');
      expect(getComputedStyle(host).getPropertyValue('--lr-focus-ring-color').trim()).to.equal('Highlight');
    } finally {
      await setForcedColors('none').catch(() => undefined);
    }
  });

  it('preserves inherited text color and focus-ring geometry on .lr-surface-chrome across theme.css and standalone glass.css', async () => {
    for (const standalone of [false, true] as const) {
      if (standalone) document.adoptedStyleSheets = [...previous, sheets[sheets.length - 1]!];
      const scope = await fixture<HTMLDivElement>(html`<div data-lr-theme-scope style="--lr-color-text: rgb(12 34 56); --lr-focus-ring-width: 5px; --lr-focus-ring-offset: 4px">
        <div class="lr-surface-chrome" data-lr-surface="solid">Solid chrome</div>
        <div class="lr-surface-chrome" data-lr-surface="glass">Glass chrome</div>
      </div>`);
      for (const chrome of scope.querySelectorAll<HTMLElement>('.lr-surface-chrome')) {
        const style = getComputedStyle(chrome);
        const label = `${standalone ? 'standalone' : 'theme.css'} ${chrome.getAttribute('data-lr-surface')}`;
        expect(toRgba(style.color), `${label}: inherited text color`).to.deep.equal([12, 34, 56, 255]);
        expect(style.getPropertyValue('--lr-focus-ring-width').trim(), `${label}: inherited focus ring width`).to.equal('5px');
        expect(style.getPropertyValue('--lr-focus-ring-offset').trim(), `${label}: inherited focus ring offset`).to.equal('4px');
      }
      if (standalone) {
        const bare = await fixture<HTMLDivElement>(html`<div class="lr-surface-chrome" data-lr-surface="glass">Bare</div>`);
        // Fallback width matches the default 3px ring rather than an outdated 2px value.
        expect(getComputedStyle(bare).getPropertyValue('--lr-focus-ring').trim()).to.include('3px');
      }
    }
  });
});

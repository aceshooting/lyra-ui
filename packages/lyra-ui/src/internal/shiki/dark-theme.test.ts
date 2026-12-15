import { expect, fixture, html } from '@open-wc/testing';
import { resolveIsDarkTheme } from './dark-theme.js';

describe('resolveIsDarkTheme', () => {
  it('treats transparent or zero-alpha rgb/rgba surfaces as unresolved rather than opaque black', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    host.style.setProperty('--lr-color-text', 'rgb(17, 24, 39)');

    for (const surface of ['transparent', 'rgba(0, 0, 0, 0)', 'rgb(0 0 0 / 0)', 'rgb(0 0 0 / 0%)', 'rgba(0, 0, 0, 0%)']) {
      host.style.setProperty('--lr-color-surface', surface);
      expect(resolveIsDarkTheme(host), `surface ${surface} must not read as opaque black`).to.equal(false);
    }
  });

  it('parses comma and CSS Color 4 slash alpha directly and rejects alpha <= 0 without relying on canvas', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const originalGetComputedStyle = window.getComputedStyle;
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    let fakeColor = 'rgb(248, 250, 252)';
    let fakeBackground = 'rgb(15, 23, 42)';

    (window as unknown as { getComputedStyle: typeof window.getComputedStyle }).getComputedStyle = () =>
      ({ color: fakeColor, backgroundColor: fakeBackground }) as CSSStyleDeclaration;
    HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;

    try {
      // Zero or negative alpha in comma and slash syntaxes must return null -> false.
      for (const transparent of [
        'rgba(0, 0, 0, 0)',
        'rgba(0, 0, 0, 0.0)',
        'rgba(0, 0, 0, 0%)',
        'rgba(0, 0, 0, -0.25)',
        'rgb(0 0 0 / 0)',
        'rgb(0 0 0 / 0%)',
        'rgba(0 0 0 / 0)',
        'rgb(0 0 0 / -10%)',
      ]) {
        fakeColor = 'rgb(17, 24, 39)';
        fakeBackground = transparent;
        expect(resolveIsDarkTheme(host), `background ${transparent}`).to.equal(false);
      }

      // Transparent text on an opaque dark surface must also fail closed to false.
      fakeColor = 'rgb(255 255 255 / 0%)';
      fakeBackground = 'rgb(15, 23, 42)';
      expect(resolveIsDarkTheme(host)).to.equal(false);

      // Trailing unanchored text must not match parseRgbTriplet.
      fakeColor = 'rgb(248, 250, 252)';
      fakeBackground = 'rgb(15, 23, 42) extra';
      expect(resolveIsDarkTheme(host)).to.equal(false);

      // Positive alpha in both comma and slash forms still resolves dark vs light accurately.
      for (const [color, background, expected] of [
        ['rgba(248, 250, 252, 0.9)', 'rgba(15, 23, 42, 0.85)', true],
        ['rgb(248 250 252 / 90%)', 'rgb(15 23 42 / 85%)', true],
        ['rgb(248 250 252 / .5)', 'rgb(15 23 42 / .5)', true],
        ['rgba(17, 24, 39, 1)', 'rgba(255, 255, 255, 0.95)', false],
        ['rgb(17 24 39 / 100%)', 'rgb(255 255 255 / 95%)', false],
      ] as const) {
        fakeColor = color;
        fakeBackground = background;
        expect(resolveIsDarkTheme(host), `${color} on ${background}`).to.equal(expected);
      }
    } finally {
      window.getComputedStyle = originalGetComputedStyle;
      HTMLCanvasElement.prototype.getContext = originalGetContext;
    }
  });

  it('detects light and dark themes from live CSS custom properties including modern color spaces', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    host.style.setProperty('--lr-color-text', '#111827');
    host.style.setProperty('--lr-color-surface', '#ffffff');
    expect(resolveIsDarkTheme(host)).to.equal(false);

    host.style.setProperty('--lr-color-text', 'oklch(95% 0 0)');
    host.style.setProperty('--lr-color-surface', 'oklch(18% 0 0)');
    expect(resolveIsDarkTheme(host)).to.equal(true);
  });
});

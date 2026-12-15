import { expect, fixture, html } from '@open-wc/testing';
import { serializeStandaloneSvg } from './svg-standalone.js';

function parseSerialized(markup: string): SVGSVGElement {
  const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
  return doc.documentElement as unknown as SVGSVGElement;
}

describe('serializeStandaloneSvg', () => {
  it('normalizes same-SVG url() paint references to fragment-only url(#id) and resolves trailing fallback colors', async () => {
    const host = await fixture<HTMLDivElement>(html`
      <div>
        <svg viewBox="0 0 100 100" width="100" height="100">
          <defs>
            <linearGradient id="grad-fill">
              <stop offset="0%" stop-color="red"></stop>
              <stop offset="100%" stop-color="blue"></stop>
            </linearGradient>
            <pattern id="stripe-pat" width="4" height="4" patternUnits="userSpaceOnUse">
              <rect width="4" height="4" fill="rgb(10, 20, 30)"></rect>
            </pattern>
          </defs>
          <rect id="plain-ref" width="40" height="40" fill="url(#grad-fill)"></rect>
          <rect id="fallback-ref" x="50" width="40" height="40" fill="url(#stripe-pat) color(srgb 1 0 0)" stroke="url(#grad-fill) rgba(10, 20, 30, 0.6)" stroke-width="2"></rect>
        </svg>
      </div>
    `);
    const svg = host.querySelector('svg')!;
    const markup = serializeStandaloneSvg(svg);
    const parsed = parseSerialized(markup);

    const plainRef = parsed.querySelector('#plain-ref')!;
    const fallbackRef = parsed.querySelector('#fallback-ref')!;
    expect(plainRef.getAttribute('fill')).to.equal('url(#grad-fill)');
    expect(fallbackRef.getAttribute('fill')).to.equal('url(#stripe-pat) rgb(255, 0, 0)');
    expect(fallbackRef.getAttribute('stroke')).to.equal('url(#grad-fill) rgba(10, 20, 30, 0.6)');
    // Fallback alpha must not leak into stroke-opacity, which would dim the gradient paint server.
    expect(fallbackRef.hasAttribute('stroke-opacity')).to.equal(false);
  });

  it('normalizes document-absolute same-SVG url("https://...#id") while leaving external paint URLs untouched', () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const doc = frame.contentDocument!;
      const view = frame.contentWindow!;
      doc.head.innerHTML = '<base href="https://example.test/charts/view">';
      doc.body.innerHTML = `
        <svg viewBox="0 0 60 60" width="60" height="60">
          <defs><linearGradient id="local-grad"></linearGradient></defs>
          <rect id="same-doc" width="20" height="20"></rect>
          <rect id="external-doc" x="30" width="20" height="20"></rect>
        </svg>
      `;
      const svg = doc.querySelector('svg')!;
      const sameDoc = svg.querySelector('#same-doc')!;
      const externalDoc = svg.querySelector('#external-doc')!;
      const originalGetComputedStyle = view.getComputedStyle.bind(view);
      Object.defineProperty(view, 'getComputedStyle', {
        configurable: true,
        value: (element: Element) => {
          const base = originalGetComputedStyle(element);
          if (element !== sameDoc && element !== externalDoc) return base;
          const fill = element === sameDoc
            ? 'url("https://example.test/charts/view#local-grad") rgb(12, 34, 56)'
            : 'url("https://other.example/defs.svg#local-grad")';
          return new Proxy(base, {
            get(target, prop) {
              if (prop === 'getPropertyValue') {
                return (name: string) => (name === 'fill' ? fill : target.getPropertyValue(name));
              }
              return Reflect.get(target, prop, target);
            },
          });
        },
      });
      const parsed = parseSerialized(serializeStandaloneSvg(svg));
      expect(parsed.querySelector('#same-doc')!.getAttribute('fill')).to.equal('url(#local-grad) rgb(12, 34, 56)');
      expect(parsed.querySelector('#external-doc')!.getAttribute('fill')).to.equal('url("https://other.example/defs.svg#local-grad")');
    } finally {
      frame.remove();
    }
  });

  it('copies computed CSS circle radius onto the standalone r attribute and drops zero overrides', async () => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`
      #css-point { r: 6px; fill: rgb(10, 20, 30); }
      #zero-point { r: 0px; }
      #hidden-attr-point { r: 0px; }
      #override-point { r: 7.5px; }
    `);
    const adopted = document.adoptedStyleSheets;
    document.adoptedStyleSheets = [...adopted, sheet];
    try {
      const host = await fixture<HTMLDivElement>(html`
        <div>
          <svg viewBox="0 0 100 100" width="100" height="100">
            <circle id="css-point" cx="20" cy="20"></circle>
            <circle id="zero-point" cx="40" cy="40"></circle>
            <circle id="hidden-attr-point" cx="50" cy="50" r="5"></circle>
            <circle id="override-point" cx="60" cy="60" r="3"></circle>
            <circle id="attr-point" cx="80" cy="80" r="9"></circle>
          </svg>
        </div>
      `);
      const svg = host.querySelector('svg')!;
      const parsed = parseSerialized(serializeStandaloneSvg(svg));

      expect(parsed.querySelector('#css-point')!.getAttribute('r')).to.equal('6');
      expect(parsed.querySelector('#zero-point')!.hasAttribute('r')).to.equal(false);
      expect(parsed.querySelector('#hidden-attr-point')!.hasAttribute('r')).to.equal(false);
      expect(parsed.querySelector('#override-point')!.getAttribute('r')).to.equal('7.5');
      expect(parsed.querySelector('#attr-point')!.getAttribute('r')).to.equal('9');
      expect(svg.querySelector('#css-point')!.hasAttribute('r')).to.equal(false);
    } finally {
      document.adoptedStyleSheets = adopted;
    }
  });
});

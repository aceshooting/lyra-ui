import { expect, fixture, html } from '@open-wc/testing';
import { serializeStandaloneSvg } from './svg-standalone.js';

function parse(markup: string): Element {
  return new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
}

/** Serializes `svg` in a realm whose computed style answers `values` for the element with `id`. */
function serializeWithStyle(svg: SVGSVGElement, id: string, values: Readonly<Record<string, string>>): Element {
  const original = window.getComputedStyle;
  window.getComputedStyle = (element, pseudo) => {
    const style = original.call(window, element, pseudo);
    if (element.id !== id) return style;
    return new Proxy(style, {
      get: (target, key) => key === 'getPropertyValue'
        ? (name: string) => values[name] ?? target.getPropertyValue(name)
        : Reflect.get(target, key, target) as unknown,
    });
  };
  try { return parse(serializeStandaloneSvg(svg)); } finally { window.getComputedStyle = original; }
}

describe('serializeStandaloneSvg fallbacks', () => {
  it('keeps a hidden part hidden and sizes an SVG that has no viewBox', async () => {
    const host = await fixture<HTMLElement>(html`<div><svg id="standalone-root" style="display:block;width:120px;height:80px">
      <g id="standalone-hidden" style="display:none"><rect id="inner" width="5" height="5"></rect></g>
      <rect id="standalone-shown" width="10" height="10" fill="url(#standalone-root)"></rect></svg></div>`);
    const copy = parse(serializeStandaloneSvg(host.querySelector('svg')!));
    expect(copy.getAttribute('viewBox')).to.equal('0 0 120 80');
    expect([copy.getAttribute('width'), copy.getAttribute('height')]).to.deep.equal(['120', '80']);
    expect(copy.querySelector('#standalone-hidden')!.getAttribute('display')).to.equal('none');
    expect(copy.querySelector('#standalone-shown')!.hasAttribute('display')).to.equal(false);
    expect(copy.querySelector('#standalone-shown')!.getAttribute('fill'), 'the root id is local').to.equal('url(#standalone-root)');
  });

  it('keeps paint it cannot resolve as authored and drops properties the engine does not compute', async () => {
    const host = await fixture<HTMLElement>(html`<div><svg viewBox="0 0 10 10" width="10" height="10">
      <defs><pattern id="standalone-tile"></pattern></defs>
      <rect id="standalone-odd" width="10" height="10" stroke-linecap="round"></rect></svg></div>`);
    const svg = host.querySelector('svg')!;
    const odd = (values: Record<string, string>) => serializeWithStyle(svg, 'standalone-odd', values).querySelector('#standalone-odd')!;
    expect(odd({ fill: 'url("http://[broken#standalone-tile")' }).getAttribute('fill')).to.equal('url("http://[broken#standalone-tile")');
    expect(odd({ fill: 'url("#standalone-tile") future-color(1)' }).getAttribute('fill')).to.equal('url(#standalone-tile) future-color(1)');
    const unresolved = odd({ fill: 'future-color(1)', 'fill-opacity': '', 'stroke-linecap': '' });
    expect(unresolved.getAttribute('fill')).to.equal('future-color(1)');
    expect(unresolved.hasAttribute('fill-opacity')).to.equal(false);
    expect(unresolved.hasAttribute('stroke-linecap')).to.equal(false);
    expect(odd({ fill: '' }).getAttribute('fill'), 'no computed paint').to.equal('none');
  });

  it('returns an empty string for an SVG whose document has no window', () => {
    const detached = new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg"/>', 'image/svg+xml');
    expect(serializeStandaloneSvg(detached.documentElement as unknown as SVGSVGElement)).to.equal('');
  });
});

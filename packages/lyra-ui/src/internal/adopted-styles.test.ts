import { expect } from '@open-wc/testing';
import { adoptStyles } from './adopted-styles.js';

it('retries an interrupted shadow stylesheet adoption while preserving application styles', () => {
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  const own = new CSSStyleSheet();
  own.replaceSync(':host { --app-color: blue }');
  root.adoptedStyleSheets = [own];
  document.body.append(host);
  const css = ':host { --panel-gap: 12px }';
  try {
    Object.defineProperty(root, 'adoptedStyleSheets', {
      configurable: true, get: () => [own],
      set() { throw new DOMException('Stylesheet adoption unavailable', 'NotAllowedError'); },
    });
    expect(adoptStyles(root, css)).to.equal(false);
    Reflect.deleteProperty(root, 'adoptedStyleSheets');
    expect(adoptStyles(root, css)).to.equal(true);
    expect(adoptStyles(root, css)).to.equal(true);
    expect(root.adoptedStyleSheets.length).to.equal(2);
    expect(root.adoptedStyleSheets[0] === own).to.equal(true);
    expect(getComputedStyle(host).getPropertyValue('--panel-gap').trim()).to.equal('12px');
    expect(getComputedStyle(host).getPropertyValue('--app-color').trim()).to.equal('blue');
  } finally { host.remove(); }
});

it('adopts nothing for a missing root', () => {
  expect(adoptStyles(null as unknown as ShadowRoot, 'b { color: red; }')).to.equal(false);
});

import { expect } from '@open-wc/testing';
import { flattenCascadeLayers, installHappyDomShadowFocusShim, installHappyDomShims } from './happy-dom-shims.js';

function overriding(target: object, key: string, descriptor: PropertyDescriptor, run: () => void): void {
  const own = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, ...descriptor });
  try { run(); } finally {
    if (own) Object.defineProperty(target, key, own);
    else Reflect.deleteProperty(target, key);
  }
}

describe('happy-dom shims in degraded environments', () => {
  it('guards a sibling activeElement that throws only under Happy DOM, and leaves one without a body alone', () => {
    const native = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'activeElement')!;
    const read = (): PropertyDescriptor => Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'activeElement')!;
    // Throws the way Happy DOM does: for a connected root while focus sits in another one.
    const throwing = function (this: ShadowRoot): Element | null {
      const active = native.get!.call(this) as Element | null;
      if (this.isConnected && active === null && document.activeElement?.shadowRoot) throw new TypeError('missing host');
      return active;
    };
    overriding(ShadowRoot.prototype, 'activeElement', { get: throwing }, () => {
      overriding(navigator, 'userAgent', { get: () => 'Mozilla/5.0 HappyDOM/20' }, () => {
        overriding(document, 'body', { get: () => null }, () => {
          installHappyDomShadowFocusShim()();
          expect(read().get === throwing).to.equal(true);
        });
        const restore = installHappyDomShadowFocusShim();
        expect(read().get === throwing).to.equal(false);
        const hosts = [0, 1].map(() => document.body.appendChild(document.createElement('div')));
        try {
          const [focused, sibling] = hosts.map((host) => host.attachShadow({ mode: 'open' }));
          const button = focused!.appendChild(document.createElement('button'));
          button.focus();
          expect(sibling!.activeElement === null).to.equal(true);
          expect(focused!.activeElement === button).to.equal(true);
        } finally { hosts.forEach((host) => host.remove()); }
        restore();
        expect(read().get === throwing).to.equal(true);
      });
      overriding(navigator, 'userAgent', { get: () => { throw new Error('no navigator data'); } }, () => {
        installHappyDomShadowFocusShim();
        expect(read().get === throwing, 'an unreadable user agent is not Happy DOM').to.equal(true);
      });
    });
  });

  it('answers null past the end of a shimmed styleSheets list', () => {
    const own = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'styleSheets');
    const inherited = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(ShadowRoot.prototype) as object, 'styleSheets');
    if (!own || inherited) return;
    Reflect.deleteProperty(ShadowRoot.prototype, 'styleSheets');
    try {
      installHappyDomShims();
      const host = document.body.appendChild(document.createElement('div'));
      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = '<style>a{color:red}</style>';
      expect(root.styleSheets.item(0)?.cssRules.length).to.equal(1);
      expect(root.styleSheets.item(4) === null).to.equal(true);
      host.remove();
    } finally {
      Object.defineProperty(ShadowRoot.prototype, 'styleSheets', own);
    }
  });

  it('adds no direction hints where the engine already resolves dir', () => {
    const before = document.head.querySelectorAll('style').length;
    overriding(navigator, 'userAgent', { get: () => 'Mozilla/5.0 HappyDOM/20' }, () => installHappyDomShims());
    expect(document.head.querySelectorAll('style').length).to.equal(before);
  });

  it('keeps unquoted urls and identifiers that end in "url" intact while unwrapping layers', () => {
    expect(flattenCascadeLayers('@layer a{b{background:url( a\\)}.png )}}')).to.equal('b{background:url( a\\)}.png )}');
    expect(flattenCascadeLayers('@layer a{b{--x:my-url(c)}}')).to.equal('b{--x:my-url(c)}');
    expect(flattenCascadeLayers('@layer a{b{background:URL("}")}}')).to.equal('b{background:URL("}")}');
  });
});

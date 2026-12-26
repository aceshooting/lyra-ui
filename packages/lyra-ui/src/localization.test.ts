import { expect, fixture, html } from '@open-wc/testing';
import * as localizationEntry from './localization.js';
import * as localizationRuntime from './internal/localization-runtime.js';
import * as localizationCatalog from './internal/localization.js';
import { bridgeLyraLocale, localizedGemstoneName, resolveLyraScopedString, subscribeLyraLocale } from './localization.js';
import { registerLyraLocale } from './internal/localization.js';
import { getLyraLocale, setLyraLocale } from './internal/localization-runtime.js';
import { LYRA_DEFAULT_fieldRequired } from './internal/default-strings/shared.generated.js';

/** Restores the module-global active locale after each case; it is shared by the whole file. */
function withActiveLocale(body: () => void): void {
  const previous = getLyraLocale();
  try {
    body();
  } finally {
    setLyraLocale(previous);
  }
}

async function host(): Promise<HTMLElement> {
  return fixture<HTMLElement>(html`<div></div>`);
}

it('exposes the active-locale subscription, which is not the registry subscription', () => {
  withActiveLocale(() => {
    setLyraLocale('');
    let calls = 0;
    const unsubscribe = subscribeLyraLocale(() => {
      calls += 1;
    });
    try {
      setLyraLocale('x-bridge-subscribe');
      expect(calls).to.equal(1);
    } finally {
      unsubscribe();
    }
    setLyraLocale('x-bridge-subscribe-2');
    expect(calls, 'the disposer must stop further notifications').to.equal(1);
  });
});

class LocaleTarget extends HTMLElement {
  onLanguage?: (value: string | null) => void;
  static observedAttributes = ['lang'];
  attributeChangedCallback(_name: string, _previous: string | null, value: string | null): void {
    this.onLanguage?.(value);
  }
}
customElements.define('test-bridge-replacement', LocaleTarget);

describe('bridgeLyraLocale', () => {
  it('keeps a bridge installed while final cleanup restores the authored language', () => {
    const target = new LocaleTarget();
    target.lang = 'en';
    target.dir = 'rtl';
    withActiveLocale(() => {
      setLyraLocale('fr');
      const first = bridgeLyraLocale({ target });
      let replacement: (() => void) | undefined;
      target.onLanguage = value => {
        if (value !== 'en') return;
        target.onLanguage = undefined;
        replacement = bridgeLyraLocale({ target });
      };
      try {
        first();
        expect(target.lang).to.equal('fr');
        expect(target.dir).to.equal('ltr');
        setLyraLocale('de');
        expect(target.lang).to.equal('de');
      } finally {
        replacement?.();
      }
      expect(target.lang).to.equal('en');
      expect(target.dir).to.equal('rtl');
    });
  });

  it('keeps direction aligned with a locale selected by a synchronous language reaction', () => {
    const target = new LocaleTarget();
    withActiveLocale(() => {
      setLyraLocale('en');
      const stop = bridgeLyraLocale({ target });
      target.onLanguage = value => { if (value === 'ar') setLyraLocale('fr'); };
      try {
        setLyraLocale('ar');
        expect(getLyraLocale()).to.equal('fr');
        expect(target.lang).to.equal('fr');
        expect(target.dir).to.equal('ltr');
      } finally {
        stop();
      }
    });
  });

  it('does not let a released handle remove a later bridge on the same target', async () => {
    const el = await host();
    el.setAttribute('lang', 'fr');
    el.setAttribute('dir', 'rtl');
    withActiveLocale(() => {
      setLyraLocale('en');
      const stopPrevious = bridgeLyraLocale({ target: el });
      stopPrevious();
      const stopCurrent = bridgeLyraLocale({ target: el });
      try {
        stopPrevious();
        setLyraLocale('de');
        expect(el.getAttribute('lang')).to.equal('de');
        expect(el.getAttribute('dir')).to.equal('ltr');
      } finally {
        stopCurrent();
      }
      expect(el.getAttribute('lang')).to.equal('fr');
      expect(el.getAttribute('dir')).to.equal('rtl');
    });
  });

  it('restores the authored language when the first bridge ends while a second one starts', async () => {
    const el = await host();
    el.setAttribute('lang', 'fr');
    withActiveLocale(() => {
      setLyraLocale('en');
      const stopFirst = bridgeLyraLocale({ target: el, direction: false });
      const read = el.getAttribute.bind(el);
      el.getAttribute = (name) => { if (name === 'dir') stopFirst(); return read(name); };
      const stopSecond = bridgeLyraLocale({ target: el });
      el.getAttribute = read;
      expect(el.getAttribute('lang')).to.equal('en');
      stopSecond();
      expect(el.getAttribute('lang')).to.equal('fr');
      expect(el.hasAttribute('dir')).to.equal(false);
    });
  });

  it('mirrors the canonical public BCP-47 spelling chosen by setLyraLocale', async () => {
    const el = await host();
    withActiveLocale(() => {
      setLyraLocale('  PT_BR  ');
      const stop = bridgeLyraLocale({ target: el });
      try {
        expect(el.getAttribute('lang')).to.equal('pt-BR');
      } finally {
        stop();
      }
    });
  });

  it('mirrors the active locale onto lang and dir, and keeps mirroring on later changes', async () => {
    const el = await host();
    withActiveLocale(() => {
      registerLyraLocale('x-bridge-rtl', { close: 'x' }, { dir: 'rtl' });
      setLyraLocale('en');
      const stop = bridgeLyraLocale({ target: el });
      try {
        expect(el.getAttribute('lang')).to.equal('en');
        expect(el.getAttribute('dir')).to.equal('ltr');

        setLyraLocale('x-bridge-rtl');
        expect(el.getAttribute('lang')).to.equal('x-bridge-rtl');
        expect(el.getAttribute('dir')).to.equal('rtl');
      } finally {
        stop();
      }
    });
  });

  it('restores the prior lang and dir on dispose, including their absence', async () => {
    const el = await host();
    withActiveLocale(() => {
      setLyraLocale('en');
      const stop = bridgeLyraLocale({ target: el });
      expect(el.hasAttribute('lang')).to.equal(true);
      stop();
      expect(el.hasAttribute('lang'), 'an absent attribute must come back absent').to.equal(false);
      expect(el.hasAttribute('dir')).to.equal(false);
    });
  });

  it('keeps distinct targets and their restoration snapshots independent', async () => {
    const first = await host();
    const second = await host();
    first.setAttribute('lang', 'fr');
    first.setAttribute('dir', 'rtl');
    second.setAttribute('lang', 'de');
    second.setAttribute('dir', 'ltr');
    withActiveLocale(() => {
      setLyraLocale('en');
      const stopFirst = bridgeLyraLocale({ target: first });
      const stopSecond = bridgeLyraLocale({ target: second });
      try {
        expect(first.getAttribute('lang')).to.equal('en');
        expect(second.getAttribute('lang')).to.equal('en');
        stopFirst();
        setLyraLocale('es');
        expect(first.getAttribute('lang')).to.equal('fr');
        expect(first.getAttribute('dir')).to.equal('rtl');
        expect(second.getAttribute('lang')).to.equal('es');
        expect(second.getAttribute('dir')).to.equal('ltr');
      } finally {
        stopFirst();
        stopSecond();
      }
      expect(second.getAttribute('lang')).to.equal('de');
      expect(second.getAttribute('dir')).to.equal('ltr');
    });
  });

  it('preserves authored empty language and direction attributes after cleanup', async () => {
    const el = await host();
    el.setAttribute('lang', '');
    el.setAttribute('dir', '');
    withActiveLocale(() => {
      setLyraLocale('en');
      const stop = bridgeLyraLocale({ target: el });
      try {
        expect(el.getAttribute('lang')).to.equal('en');
      } finally {
        stop();
      }
      expect(el.getAttribute('lang')).to.equal('');
      expect(el.getAttribute('dir')).to.equal('');
      setLyraLocale('de');
      expect(el.getAttribute('lang')).to.equal('');
      expect(el.getAttribute('dir')).to.equal('');
    });
  });

  it('restores authored values rather than removing them', async () => {
    const el = await host();
    el.setAttribute('lang', 'de');
    el.setAttribute('dir', 'ltr');
    withActiveLocale(() => {
      setLyraLocale('en');
      const stop = bridgeLyraLocale({ target: el });
      expect(el.getAttribute('lang')).to.equal('en');
      stop();
      expect(el.getAttribute('lang')).to.equal('de');
      expect(el.getAttribute('dir')).to.equal('ltr');
    });
  });

  it('is idempotent on repeated dispose', async () => {
    const el = await host();
    el.setAttribute('lang', 'de');
    withActiveLocale(() => {
      setLyraLocale('en');
      const stop = bridgeLyraLocale({ target: el });
      stop();
      el.setAttribute('lang', 'fr');
      stop();
      expect(el.getAttribute('lang'), 'a second dispose must not re-restore').to.equal('fr');
    });
  });

  it('shares ownership across nested handles and restores only after the last out-of-order release', async () => {
    const el = await host();
    el.setAttribute('lang', 'de');
    el.setAttribute('dir', 'ltr');
    withActiveLocale(() => {
      setLyraLocale('x-bridge-nested');
      const stopOlder = bridgeLyraLocale({ target: el });
      const stopNewer = bridgeLyraLocale({ target: el });
      const activeDirection = el.getAttribute('dir');

      stopOlder();
      expect(el.getAttribute('lang'), 'the newer owner must keep the active locale applied').to.equal('x-bridge-nested');
      expect(el.getAttribute('dir')).to.equal(activeDirection);

      setLyraLocale('x-bridge-nested-next');
      expect(el.getAttribute('lang'), 'the shared subscription remains live for the surviving owner').to.equal('x-bridge-nested-next');

      stopNewer();
      expect(el.getAttribute('lang')).to.equal('de');
      expect(el.getAttribute('dir')).to.equal('ltr');
    });
  });

  it('also releases safely in newest-first order', async () => {
    const el = await host();
    withActiveLocale(() => {
      setLyraLocale('en');
      const stopOlder = bridgeLyraLocale({ target: el });
      const stopNewer = bridgeLyraLocale({ target: el });
      stopNewer();
      expect(el.getAttribute('lang')).to.equal('en');
      stopOlder();
      expect(el.hasAttribute('lang')).to.equal(false);
      expect(el.hasAttribute('dir')).to.equal(false);
    });
  });

  it('mirrors direction while any owner requests it and restores authored dir for direction-false survivors', async () => {
    const el = await host();
    el.setAttribute('dir', 'ltr');
    withActiveLocale(() => {
      registerLyraLocale('x-bridge-mixed-direction', { close: 'x' }, { dir: 'rtl' });
      setLyraLocale('x-bridge-mixed-direction');
      const stopLangOnly = bridgeLyraLocale({ target: el, direction: false });
      expect(el.getAttribute('dir')).to.equal('ltr');
      const stopDirection = bridgeLyraLocale({ target: el });
      expect(el.getAttribute('dir')).to.equal('rtl');

      stopDirection();
      expect(el.getAttribute('lang')).to.equal('x-bridge-mixed-direction');
      expect(el.getAttribute('dir'), 'the remaining lang-only owner must not retain a stale bridged direction').to.equal('ltr');
      stopLangOnly();
      expect(el.getAttribute('dir')).to.equal('ltr');
    });
  });

  it('leaves the authored lang alone while no locale is active, and again once it is cleared', async () => {
    const el = await host();
    el.setAttribute('lang', 'de');
    withActiveLocale(() => {
      setLyraLocale('');
      const stop = bridgeLyraLocale({ target: el });
      try {
        expect(el.getAttribute('lang'), 'no active locale means nothing to mirror').to.equal('de');

        setLyraLocale('en');
        expect(el.getAttribute('lang')).to.equal('en');

        setLyraLocale('');
        expect(el.getAttribute('lang'), 'clearing the locale restores the authored value').to.equal('de');
      } finally {
        stop();
      }
    });
  });

  it('leaves application direction live between direction-mirroring owners', async () => {
    const el = await host();
    el.dir = 'ltr';
    withActiveLocale(() => {
      setLyraLocale('en');
      const stop = bridgeLyraLocale({ target: el, direction: false });
      try {
        el.dir = 'rtl';
        setLyraLocale('fr');
        expect(el.lang).to.equal('fr');
        expect(el.dir).to.equal('rtl');
        const stopDirection = bridgeLyraLocale({ target: el });
        expect(el.dir).to.equal('ltr');
        stopDirection();
        expect(el.dir).to.equal('rtl');
        el.removeAttribute('dir');
        setLyraLocale('de');
        expect(el.hasAttribute('dir')).to.equal(false);
      } finally {
        stop();
      }
      expect(el.hasAttribute('dir')).to.equal(false);
    });
  });

  it('refreshes direction when the active catalog arrives but ignores unrelated registrations', async () => {
    const el = await host();
    withActiveLocale(() => {
      const active = 'x-bridge-lazy-active';
      setLyraLocale(active);
      const originalSetAttribute = el.setAttribute.bind(el);
      let bridgeWrites = 0;
      el.setAttribute = ((name: string, value: string) => {
        if (name === 'lang' || name === 'dir') bridgeWrites += 1;
        originalSetAttribute(name, value);
      }) as typeof el.setAttribute;
      const stop = bridgeLyraLocale({ target: el });
      try {
        bridgeWrites = 0;
        registerLyraLocale('x-bridge-unrelated-catalog', { close: 'unrelated' }, { dir: 'rtl' });
        expect(bridgeWrites).to.equal(0);

        registerLyraLocale(active, { close: 'active' }, { dir: 'rtl' });
        expect(el.getAttribute('dir')).to.equal('rtl');
        expect(bridgeWrites).to.be.greaterThan(0);
      } finally {
        stop();
        el.setAttribute = originalSetAttribute;
      }
    });
  });

  it('defaults its target to the document element', () => {
    withActiveLocale(() => {
      setLyraLocale('x-bridge-default-target');
      const stop = bridgeLyraLocale();
      try {
        expect(document.documentElement.getAttribute('lang')).to.equal('x-bridge-default-target');
      } finally {
        stop();
      }
    });
  });

  it('rejects a target that is not an element', () => {
    expect(() => bridgeLyraLocale({ target: {} as Element })).to.throw(TypeError);
  });
});

describe('resolveLyraScopedString', () => {
  function localeHost(locale: string): HTMLElement {
    const el = document.createElement('div');
    el.setAttribute('locale', locale);
    return el;
  }

  // The same probe check-localization-slices.mjs runs against the unbundled dist graph: `lr-button`
  // genuinely localizes `fieldRequired` (its `valueMissing` validity message), so it stands in for
  // "a real component's own tree-shakable per-key constant" without this test importing the class.
  it('resolves a key against caller-supplied defaults, not the full compatibility catalog', () => {
    const defaults = { fieldRequired: LYRA_DEFAULT_fieldRequired };
    expect(resolveLyraScopedString(localeHost('en'), 'fieldRequired', defaults))
      .to.equal('This field is required.');
  });

  it('still prefers a registered locale catalog over the supplied defaults', () => {
    registerLyraLocale('x-scoped-resolver-test', { fieldRequired: 'Champ requis' });
    const defaults = { fieldRequired: LYRA_DEFAULT_fieldRequired };
    expect(resolveLyraScopedString(localeHost('x-scoped-resolver-test'), 'fieldRequired', defaults))
      .to.equal('Champ requis');
  });

  it('still prefers an explicit override, then an explicit fallback, over the supplied defaults', () => {
    const defaults = { fieldRequired: LYRA_DEFAULT_fieldRequired };
    expect(
      resolveLyraScopedString(localeHost('en'), 'fieldRequired', defaults, { fieldRequired: 'Overridden' }),
    ).to.equal('Overridden');
    expect(
      resolveLyraScopedString(localeHost('en'), 'somethingElse', defaults, undefined, 'Explicit fallback'),
    ).to.equal('Explicit fallback');
  });

  it('falls back to the bare key when neither a catalog nor the supplied defaults carry it', () => {
    expect(resolveLyraScopedString(localeHost('en'), 'notInAnyCatalog', {})).to.equal('notInAnyCatalog');
  });
});

it('releases a bridge handle whose first attribute write throws', () => {
  withActiveLocale(() => {
    setLyraLocale('fr');
    const target = document.createElement('div');
    let blocked = true;
    target.setAttribute = function (this: Element, name: string, value: string): void {
      if (blocked) throw new Error('attribute write blocked');
      Element.prototype.setAttribute.call(this, name, value);
    };
    expect(() => bridgeLyraLocale({ target })).to.throw('attribute write blocked');
    blocked = false;
    const stop = bridgeLyraLocale({ target });
    expect(target.getAttribute('lang')).to.equal('fr');
    stop();
    expect(target.hasAttribute('lang'), 'the failed handle kept no count').to.equal(false);
  });
});

it('does not leak subscriptions or refcounts when initial attribute reads or cleanup restoration throw', () => {
  withActiveLocale(() => {
    setLyraLocale('fr');

    // Throwing getAttribute('lang') must not register a dangling subscription.
    const langBlocked = document.createElement('div');
    let blockLang = true;
    let langWrites = 0;
    langBlocked.getAttribute = function (this: Element, name: string): string | null {
      if (blockLang && name === 'lang') throw new Error('lang read blocked');
      return Element.prototype.getAttribute.call(this, name);
    };
    langBlocked.setAttribute = function (this: Element, name: string, value: string): void {
      langWrites += 1;
      Element.prototype.setAttribute.call(this, name, value);
    };
    expect(() => bridgeLyraLocale({ target: langBlocked })).to.throw('lang read blocked');
    blockLang = false;
    setLyraLocale('de');
    expect(langWrites).to.equal(0);

    // Throwing getAttribute('dir') must not leak a subscription or inflate an existing handle's count.
    const dirBlocked = document.createElement('div');
    dirBlocked.setAttribute('lang', 'en');
    dirBlocked.setAttribute('dir', 'rtl');
    let blockDir = true;
    dirBlocked.getAttribute = function (this: Element, name: string): string | null {
      if (blockDir && name === 'dir') throw new Error('dir read blocked');
      return Element.prototype.getAttribute.call(this, name);
    };
    const stopLangOnly = bridgeLyraLocale({ target: dirBlocked, direction: false });
    expect(dirBlocked.getAttribute('lang')).to.equal('de');
    expect(() => bridgeLyraLocale({ target: dirBlocked, direction: true })).to.throw('dir read blocked');
    stopLangOnly();
    expect(dirBlocked.getAttribute('lang')).to.equal('en');
    blockDir = false;
    expect(dirBlocked.getAttribute('dir')).to.equal('rtl');
    setLyraLocale('es');
    expect(dirBlocked.getAttribute('lang')).to.equal('en');

    // Throwing during cleanup restoration must still unsubscribe and delete target state.
    const cleanupTarget = document.createElement('div');
    const stopCleanup = bridgeLyraLocale({ target: cleanupTarget });
    expect(cleanupTarget.getAttribute('lang')).to.equal('es');
    let blockRemove = true;
    let postCleanupWrites = 0;
    cleanupTarget.removeAttribute = function (this: Element, name: string): void {
      if (blockRemove) throw new Error('restore remove blocked');
      Element.prototype.removeAttribute.call(this, name);
    };
    expect(() => stopCleanup()).to.throw('restore remove blocked');
    blockRemove = false;
    cleanupTarget.setAttribute = function (this: Element, name: string, value: string): void {
      postCleanupWrites += 1;
      Element.prototype.setAttribute.call(this, name, value);
    };
    setLyraLocale('ja');
    expect(postCleanupWrites).to.equal(0);
    const replacement = bridgeLyraLocale({ target: cleanupTarget });
    expect(cleanupTarget.getAttribute('lang')).to.equal('ja');
    replacement();
    expect(cleanupTarget.getAttribute('lang')).to.equal('es');
  });
});

describe('localization entry bindings', () => {
  it('takes runtime functions from the lean runtime and only the catalog bindings from the catalog module', () => {
    for (const name of ['getLyraLocale', 'getLyraLocaleDirection', 'getRegisteredLyraLocaleKeys', 'getRegisteredLyraLocales',
      'registerLyraLocale', 'registerLyraLocaleDelta', 'resolveLyraDirection', 'resolveLyraLocale', 'setLyraLocale',
      'subscribeLyraLocaleRegistry', 'subscribeLyraLocale'] as const) {
      expect(localizationEntry[name] === localizationRuntime[name], name).to.equal(true);
    }
    expect(localizationEntry.resolveLyraString === localizationCatalog.resolveLyraString).to.equal(true);
    expect(localizationEntry.LYRA_DEFAULT_STRINGS === localizationCatalog.LYRA_DEFAULT_STRINGS).to.equal(true);
  });

  it('names gemstones in English by default, from a registered catalog and from an override', () => {
    const host = document.createElement('div');
    host.setAttribute('locale', 'en');
    expect(localizedGemstoneName(host, 'emerald')).to.equal('Emerald');
    expect(localizedGemstoneName(host, 'ruby', { styleAccentRuby: 'Rubis' })).to.equal('Rubis');
    localizationEntry.registerLyraLocale('x-gemstone-entry-test', { styleAccentTopaz: 'Topaze' });
    host.setAttribute('locale', 'x-gemstone-entry-test');
    expect(localizedGemstoneName(host, 'topaz')).to.equal('Topaze');
  });
});

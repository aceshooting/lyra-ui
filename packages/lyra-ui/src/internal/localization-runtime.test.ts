import { expectLocaleFallback } from '../../test/expected-locale-fallbacks.js';
import { expect } from '@open-wc/testing';
import { enableLyraLocaleCache, getLyraLocale, getLyraLocaleDirection, getRegisteredLyraLocaleKeys, registerLyraExactLocale, registerLyraLocale, registerLyraLocaleDelta, resolveLyraDirection, resolveLyraLocale, resolveLyraString, resolveLyraStringWithLocale, setLyraLocale, snapshotLyraLocaleStrings, subscribeLyraLocale, subscribeLyraLocaleForHost, trustedLyraDefaultStrings } from './localization-runtime.js';
import { canonicalizeLyraLocale, peekLyraDirection } from './localization-runtime-core.js';
import { resolveLocalizedParts, resolveLocalizedSlots } from './localization-runtime-parts.js';

// Most of localization-runtime.ts is already exercised indirectly, at high volume, through every
// component that extends LyraElement (src/internal/lyra-element.test.ts) and through the public
// wrapper's own extensive suites (src/internal/localization.test.ts,
// src/internal/localization-reactivity.test.ts). This file targets the defensive/adversarial-scale
// branches those realistic call sites never reach: resolveLocalizedParts()'s marker-exhaustion
// fallbacks, the catalog message cap, and the bounded identity/candidate caches under pressure.

function localeHost(locale: string): HTMLElement {
  const host = document.createElement('div');
  host.setAttribute('locale', locale);
  return host;
}

it('resolves class defaults per key when their record cannot be enumerated', () => {
  let enumerations = 0, getters = 0;
  const values = { retained: 'Safe fallback', inaccessible: 'Hidden fallback' };
  const defaults = new Proxy(values, {
    ownKeys(): never { enumerations++; throw new Error('Enumeration unavailable'); },
    getOwnPropertyDescriptor(target, key) {
      if (key === 'inaccessible') throw new Error('Descriptor unavailable');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    get(): never { getters++; throw new Error('Property access unavailable'); },
  });
  const trusted = trustedLyraDefaultStrings(defaults);
  const host = localeHost('en');
  expect(resolveLyraString(host, 'retained', undefined, undefined, undefined, trusted)).to.equal('Safe fallback');
  expect(resolveLyraString(host, 'inaccessible', undefined, undefined, undefined, trusted)).to.equal('inaccessible');
  expect(trustedLyraDefaultStrings(defaults) === trusted).to.equal(true);
  expect(enumerations).to.equal(1);
  expect(getters).to.equal(0);
});

for (const meta of [null, [], new Map([['dir', 'rtl']])]) {
  it(`ignores ${meta === null ? 'null' : Array.isArray(meta) ? 'array' : 'Map'} locale metadata while retaining its messages`, () => {
    const locale = meta === null ? 'x-null-meta' : Array.isArray(meta) ? 'x-array-meta' : 'x-map-meta';
    registerLyraLocale(locale, { metadataProbe: 'Available' }, meta as never);
    expect(resolveLyraString(localeHost(locale), 'metadataProbe')).to.equal('Available');
    expect(getLyraLocaleDirection(locale)).to.equal('ltr');
    registerLyraLocale(locale, {}, { dir: 'rtl' });
    expect(getLyraLocaleDirection(locale)).to.equal('rtl');
    expect(resolveLyraString(localeHost(locale), 'metadataProbe')).to.equal('Available');
  });
}

it('splits interpolated text around the caller-selected rich value', () => {
  const template = 'Confirm {value}';
  const parts = resolveLocalizedParts(template, (marker) => `Confirm ${marker}!!`);
  expect(parts).to.deep.equal(['Confirm ', '!!']);
});

it('falls back to a general BMP code point when the template exhausts the private-use area', () => {
  // Every private-use code point (0xE000-0xF8FF) is present, so the first marker-selection loop
  // never finds a gap and the function must fall through to the wider 65,536-entry scan.
  const template = Array.from(
    { length: 0xf8ff - 0xe000 + 1 },
    (_, index) => String.fromCharCode(0xe000 + index),
  ).join('');

  const parts = resolveLocalizedParts(template, (marker) => `left${marker}right`);
  expect(parts).to.deep.equal(['left', 'right']);
});

it('falls back to a least-frequent code unit and follower pair when the template exhausts every BMP code unit', () => {
  // Every UTF-16 code unit 0..65535 appears exactly once, so even the wider single-code-point scan
  // finds nothing free and the function must fall back to a two-code-unit least-frequent pair.
  const template = Array.from({ length: 65_536 }, (_, code) => String.fromCharCode(code)).join('');

  const parts = resolveLocalizedParts(template, (marker) => `before☃${marker}after☃`);
  expect(parts).to.deep.equal(['before☃', 'after☃']);
});

it('resolves direction from Intl.Locale text info when no catalog meta declares it', () => {
  // This test file never registers or imports a catalog for 'ar', so getLyraLocaleDirection()
  // cannot take the registered-meta shortcut and must fall through to the Intl.Locale text-info
  // lookup — the one branch every other suite's pre-registered he/fa/ar catalogs short-circuit.
  expect(getLyraLocaleDirection('ar')).to.equal('rtl');
  expect(getLyraLocaleDirection('en')).to.equal('ltr');
});

it('resolves ltr for a structurally invalid tag instead of throwing', () => {
  expect(getLyraLocaleDirection('not a locale !!')).to.equal('ltr');
  expect(getLyraLocaleDirection('')).to.equal('ltr');
});

it('bounds a registered catalog to the maximum retained message count', () => {
  const locale = 'zz-catalog-message-cap';
  const strings: Record<string, string> = {};
  for (let index = 0; index < 4_100; index += 1) strings[`key${index}`] = `value${index}`;
  const ignoredSymbol = Symbol('ignored');
  Object.defineProperty(strings, 'hidden', { enumerable: false, value: 'hidden' });
  const reordered = new Proxy(strings, {
    ownKeys(target) {
      return [ignoredSymbol, 'hidden', ...Reflect.ownKeys(target).filter(
        (key) => key !== ignoredSymbol && key !== 'hidden',
      )];
    },
  });
  registerLyraLocale(locale, reordered);

  const host = localeHost(locale);
  expect(resolveLyraString(host, 'key0')).to.equal('value0');
  expect(resolveLyraString(host, 'key4095')).to.equal('value4095');
  // Well past the 4,096-entry cap: never copied into the snapshot, so lookup falls through to the
  // raw key (no fallback/defaults were supplied).
  expectLocaleFallback(locale, ['key4099']);
  expect(resolveLyraString(host, 'key4099')).to.equal('key4099');
});

it('clears the bounded identity/candidate caches under sustained unique-locale pressure without breaking resolution', () => {
  for (let index = 0; index < 140; index += 1) {
    const tag = `zz-cache-pressure-${index}`;
    getLyraLocaleDirection(tag);
  }
  // Re-resolving an early tag after the cache has cleared and refilled several times over must
  // still produce the correct, stable identity.
  expect(canonicalizeLyraLocale('zz-cache-pressure-0')).to.equal('zz-cache-pressure-0');
  expect(canonicalizeLyraLocale('zz-cache-pressure-139')).to.equal('zz-cache-pressure-139');
});

/** Builds `<div lang="x-outer"><div lang=""><span></span></div></div>`, appended to the document
 *  so `:lang()` (which only matches in a rendered tree) can attest to the platform contract. */
function langBlockedTree(): { outer: HTMLElement; blocked: HTMLElement; leaf: HTMLElement } {
  const outer = document.createElement('div');
  outer.setAttribute('lang', 'x-outer');
  const blocked = document.createElement('div');
  blocked.setAttribute('lang', '');
  const leaf = document.createElement('span');
  blocked.append(leaf);
  outer.append(blocked);
  document.body.append(outer);
  return { outer, blocked, leaf };
}

it('matches the platform: lang="" is "language unknown" and blocks inheritance, not an absent attribute', () => {
  // HTML's language-of-a-node algorithm stops at the nearest ancestor carrying `lang` "regardless
  // of its value", and defines the empty string as "the primary language is unknown". CSS
  // `:lang()` matches off that same computation, so the engine itself attests to it here rather
  // than the assertion resting on a quoted spec sentence.
  const { outer, blocked, leaf } = langBlockedTree();
  const previous = getLyraLocale();
  try {
    setLyraLocale('');
    expect(outer.matches(':lang(x-outer)')).to.equal(true);
    expect(blocked.matches(':lang(x-outer)')).to.equal(false);
    expect(leaf.matches(':lang(x-outer)')).to.equal(false);

    // ...and the library resolves the same way: an empty `lang` refuses the ancestor's locale
    // instead of falling through to it.
    expect(resolveLyraLocale(blocked)).to.equal('en');
    expect(resolveLyraLocale(leaf)).to.equal('en');
    expect(resolveLyraLocale(outer)).to.equal('x-outer');
  } finally {
    setLyraLocale(previous);
    outer.remove();
  }
});

it('lets setLyraLocale() supply the locale a lang="" subtree refuses to inherit', () => {
  const { outer, leaf } = langBlockedTree();
  const previous = getLyraLocale();
  try {
    setLyraLocale('x-explicit');
    // `lang=""` withdraws the subtree from DOM language *inheritance*; the app-level locale is not
    // inherited from an ancestor, so it still applies.
    expect(resolveLyraLocale(leaf)).to.equal('x-explicit');
    expect(resolveLyraLocale(outer)).to.equal('x-outer');
  } finally {
    setLyraLocale(previous);
    outer.remove();
  }
});

it('treats an empty `locale` as unset, so that element lang and its ancestors still resolve', () => {
  // `locale` is this library's own attribute and carries no HTML empty-string semantics: an empty
  // one simply declares nothing, and must not block what an absent one would have allowed.
  const outer = document.createElement('div');
  outer.setAttribute('lang', 'x-outer');
  const host = document.createElement('div');
  host.setAttribute('locale', '');
  outer.append(host);
  document.body.append(outer);
  const previous = getLyraLocale();
  try {
    setLyraLocale('');
    expect(resolveLyraLocale(host)).to.equal('x-outer');
    host.setAttribute('lang', 'x-element');
    expect(resolveLyraLocale(host)).to.equal('x-element');
  } finally {
    setLyraLocale(previous);
    outer.remove();
  }
});

it('rejects missing and unbounded registered locale identifiers', () => {
  expect(() => registerLyraLocale('', {})).to.throw(TypeError, 'required');
  expect(() => registerLyraLocale(`x-${'a'.repeat(300)}`, {})).to.throw(TypeError, 'BCP-47');
});

it('contains non-string locale inputs at the public runtime boundary', () => {
  expect(canonicalizeLyraLocale(null as never)).to.equal('en');
  expect(() => registerLyraLocale(null as never, {})).to.throw(TypeError, 'string');
});

it('removes reverse regional fallback when an existing catalog becomes exact-only', () => {
  registerLyraLocale('qaa-AA', { topologyProbe: 'regional' });
  expect(resolveLyraString(localeHost('qaa'), 'topologyProbe')).to.equal('regional');

  registerLyraExactLocale('qaa-AA', { topologyProbe: 'exact' });

  expect(resolveLyraString(localeHost('qaa-AA'), 'topologyProbe')).to.equal('exact');
  expectLocaleFallback('qaa', ['topologyProbe']);
  expect(resolveLyraString(localeHost('qaa'), 'topologyProbe')).to.equal('topologyProbe');
});

it('snapshots hostile catalogs without invoking accessors or retaining live traps', () => {
  let getterCalls = 0;
  const accessorCatalog = Object.create(null) as Record<string, string>;
  accessorCatalog['retained'] = 'yes';
  Object.defineProperty(accessorCatalog, 'unsafe', {
    enumerable: true,
    get() {
      getterCalls += 1;
      return 'unsafe';
    },
  });
  registerLyraLocale('x-accessor-catalog', accessorCatalog);
  accessorCatalog['retained'] = 'mutated';
  expect(resolveLyraString(localeHost('x-accessor-catalog'), 'retained')).to.equal('yes');
  expectLocaleFallback('x-accessor-catalog', ['unsafe']);
  expect(resolveLyraString(localeHost('x-accessor-catalog'), 'unsafe')).to.equal('unsafe');
  expect(getterCalls).to.equal(0);

  const prototypeTrap = new Proxy({}, {
    getPrototypeOf() {
      throw new Error('prototype unavailable');
    },
  });
  registerLyraLocale('x-prototype-trap', prototypeTrap as Record<string, string>);
  expectLocaleFallback('x-prototype-trap', ['missing']);
  expect(resolveLyraString(localeHost('x-prototype-trap'), 'missing')).to.equal('missing');

  const enumerationTrap = new Proxy({ retained: 'yes', unread: 'no' }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'unread') throw new Error('descriptor unavailable');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  registerLyraLocale('x-enumeration-trap', enumerationTrap);
  expect(resolveLyraString(localeHost('x-enumeration-trap'), 'retained')).to.equal('yes');
  expectLocaleFallback('x-enumeration-trap', ['unread']);
  expect(resolveLyraString(localeHost('x-enumeration-trap'), 'unread')).to.equal('unread');

  const ownKeysTrap = new Proxy({ unread: 'no' }, {
    ownKeys() {
      throw new Error('enumeration unavailable');
    },
  });
  registerLyraLocale('x-own-keys-trap', ownKeysTrap);
  expectLocaleFallback('x-own-keys-trap', ['unread']);
  expect(resolveLyraString(localeHost('x-own-keys-trap'), 'unread')).to.equal('unread');
});

it('follows an assigned-slot direction context and exposes the cached resolution', () => {
  const wrapper = document.createElement('div');
  const shadow = wrapper.attachShadow({ mode: 'open' });
  const slot = shadow.appendChild(document.createElement('slot'));
  slot.setAttribute('dir', 'rtl');
  const host = wrapper.appendChild(document.createElement('span'));
  expect(resolveLyraDirection(host)).to.equal('rtl');

  const directed = document.createElement('div');
  directed.setAttribute('dir', 'rtl');
  enableLyraLocaleCache(directed);
  document.body.append(directed);
  try {
    expect(peekLyraDirection(directed)).to.equal(undefined);
    expect(resolveLyraDirection(directed)).to.equal('rtl');
    expect(peekLyraDirection(directed)).to.equal('rtl');
  } finally {
    directed.remove();
  }
});

it('contains hostile plural and interpolation value lookups', () => {
  const host = localeHost('x-invalid-plural-locale');
  const values = new Proxy({} as Record<string, string | number>, {
    get() {
      throw new Error('value unavailable');
    },
  });
  const result = resolveLyraString(
    host,
    'items',
    { items: { one: 'one {count}', other: 'many {count}' } },
    undefined,
    values,
  );
  expect(result).to.equal('many {count}');
});

it('contains descriptor and enumeration failures inside catalog snapshots', () => {
  let descriptorReads = 0;
  const descriptorTrap = new Proxy({ retained: 'yes' }, {
    getOwnPropertyDescriptor(target, key) {
      descriptorReads += 1;
      if (descriptorReads > 1) throw new Error('second descriptor read unavailable');
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  registerLyraLocale('x-descriptor-trap', descriptorTrap);
  expect(resolveLyraString(localeHost('x-descriptor-trap'), 'retained')).to.equal('yes');
  expect(descriptorReads).to.equal(1);

  const pluralTrap = new Proxy({ other: 'many' }, {
    ownKeys() {
      throw new Error('plural enumeration unavailable');
    },
  });
  registerLyraLocale('x-plural-enumeration-trap', {
    items: pluralTrap,
  } as unknown as Parameters<typeof registerLyraLocale>[1]);
  expectLocaleFallback('x-plural-enumeration-trap', ['items']);
  expect(resolveLyraString(localeHost('x-plural-enumeration-trap'), 'items')).to.equal('items');

  const pluralDescriptorTrap = new Proxy({ other: 'many' }, {
    getOwnPropertyDescriptor() {
      throw new Error('plural descriptor unavailable');
    },
  });
  registerLyraLocale('x-plural-descriptor-trap', {
    items: pluralDescriptorTrap,
  } as unknown as Parameters<typeof registerLyraLocale>[1]);
  expectLocaleFallback('x-plural-descriptor-trap', ['items']);
  expect(resolveLyraString(localeHost('x-plural-descriptor-trap'), 'items')).to.equal('items');
});

it('contains a plural data-descriptor failure after safe enumeration', () => {
  const plural = { other: 'many' };
  const original = Object.getOwnPropertyDescriptor;
  Object.getOwnPropertyDescriptor = ((target: object, key: PropertyKey) => {
    if (target === plural) throw new Error('plural data unavailable');
    return original(target, key);
  }) as typeof Object.getOwnPropertyDescriptor;
  try {
    registerLyraLocale('x-plural-data-trap', {
      items: plural,
    } as unknown as Parameters<typeof registerLyraLocale>[1]);
  } finally {
    Object.getOwnPropertyDescriptor = original;
  }

  expectLocaleFallback('x-plural-data-trap', ['items']);
  expect(resolveLyraString(localeHost('x-plural-data-trap'), 'items')).to.equal('items');
});

it('falls through malformed plural locale candidates and bounds their cache', () => {
  const message = { items: { other: 'many {count}' } };
  for (let index = 0; index < 70; index += 1) {
    const host = localeHost(`zz-plural-cache-${index}`);
    expect(resolveLyraString(host, 'items', message, undefined, { count: index }))
      .to.equal(`many ${index}`);
  }
});

it('does not retain candidate-cache state for an unbounded inherited locale', () => {
  const unbounded = `x-${'a'.repeat(600)}`;
  expect(getLyraLocaleDirection(unbounded)).to.equal('ltr');
  expect(getLyraLocaleDirection(unbounded)).to.equal('ltr');
});

describe('getRegisteredLyraLocaleKeys', () => {
  it('returns exactly a registered catalog\'s own keys, with no English-merged extras', () => {
    registerLyraLocale('x-key-introspection', { cancel: 'Annuler' });
    expect(getRegisteredLyraLocaleKeys('x-key-introspection')).to.deep.equal(['cancel']);
  });

  it('reflects a later extension of the same catalog', () => {
    registerLyraLocale('x-key-introspection-extend', { cancel: 'Annuler' });
    registerLyraLocale('x-key-introspection-extend', { confirm: 'Confirmer' });
    expect([...getRegisteredLyraLocaleKeys('x-key-introspection-extend')].sort())
      .to.deep.equal(['cancel', 'confirm']);
  });

  it('returns a frozen empty snapshot for a locale nothing ever registered', () => {
    const keys = getRegisteredLyraLocaleKeys('x-key-introspection-unregistered');
    expect(keys).to.deep.equal([]);
    expect(Object.isFrozen(keys)).to.be.true;
  });

  it('does not widen through the BCP-47 fallback chain -- a region-only catalog does not leak into its base language\'s own key set', () => {
    registerLyraLocale('x-key-introspection-region-ZZ', { cancel: 'Annuler' });
    expect(getRegisteredLyraLocaleKeys('x-key-introspection-region')).to.deep.equal([]);
  });

  it('is case-insensitive at lookup, matching every other public locale API', () => {
    registerLyraLocale('x-Key-Introspection-Case', { cancel: 'Annuler' });
    expect(getRegisteredLyraLocaleKeys('x-key-introspection-case')).to.deep.equal(['cancel']);
  });
});

describe('resolveLyraString dev-mode locale-fallback warning', () => {
  type LitWarningGlobal = { litIssuedWarnings?: Set<string> };

  /** Mirrors `request-commit.test.ts`'s `warningsWhile()`: forces Lit's dev-mode signal on or off
   *  around `body`, captures `console.warn`, and restores both globals unconditionally. A fresh
   *  `Set` per run keeps "warns once" honest since that set is `devWarnOnce()`'s own dedupe store. */
  function warningsWhile(devMode: boolean, body: () => void): string[] {
    const target = globalThis as LitWarningGlobal;
    const hadSignal = 'litIssuedWarnings' in target;
    const previousSignal = target.litIssuedWarnings;
    const previousWarn = console.warn;
    const messages: string[] = [];
    if (devMode) target.litIssuedWarnings = new Set<string>();
    else delete target.litIssuedWarnings;
    console.warn = (...args: unknown[]) => {
      messages.push(args.map(String).join(' '));
    };
    try {
      body();
    } finally {
      console.warn = previousWarn;
      if (hadSignal) target.litIssuedWarnings = previousSignal;
      else delete target.litIssuedWarnings;
    }
    return messages;
  }

  it('warns exactly once in dev mode for a missing key under a non-English resolved locale', () => {
    const host = localeHost('x-locale-fallback-warn');
    const messages = warningsWhile(true, () => {
      expect(resolveLyraString(host, 'x-fallback-warn-key')).to.equal('x-fallback-warn-key');
      expect(resolveLyraString(host, 'x-fallback-warn-key')).to.equal('x-fallback-warn-key');
    });
    expect(messages).to.have.length(1);
    expect(messages[0]).to.contain('x-fallback-warn-key');
    expect(messages[0]).to.contain('x-locale-fallback-warn');
  });

  it('never warns in production (Lit dev-mode signal absent)', () => {
    const host = localeHost('x-locale-fallback-warn-prod');
    const messages = warningsWhile(false, () => {
      resolveLyraString(host, 'x-fallback-warn-key-prod');
    });
    expect(messages).to.have.length(0);
  });

  it('never warns for an English-resolved locale falling through to defaults', () => {
    const host = localeHost('en-GB');
    const messages = warningsWhile(true, () => {
      resolveLyraString(host, 'x-fallback-warn-key-en');
    });
    expect(messages).to.have.length(0);
  });

  it('ships the fallback diagnostic only in the development entry; production carries a no-op', async () => {
    const production = (await import('./dev-warning.production.js')) as Record<string, unknown>;
    const development = (await import('./dev-warning.development.js')) as Record<string, unknown>;
    const productionWarn = production['warnLocaleFallback'] as ((locale: string, key: string) => void) | undefined;
    const developmentWarn = development['warnLocaleFallback'] as ((locale: string, key: string) => void) | undefined;
    expect(typeof productionWarn).to.equal('function');
    expect(typeof developmentWarn).to.equal('function');
    expect(warningsWhile(true, () => productionWarn!('fr', 'x-split-key'))).to.have.length(0);
    const messages = warningsWhile(true, () => {
      developmentWarn!('fr', 'x-split-key');
      developmentWarn!('fr', 'x-split-key');
      developmentWarn!('en-GB', 'x-split-key');
    });
    expect(messages).to.have.length(1);
    expect(messages[0]).to.contain('x-split-key');
  });

  it('stays quiet for a message a published catalog omits as its English default, including from a regional child', async () => {
    const development = (await import('./dev-warning.development.js')) as Record<string, unknown>;
    const developmentWarn = development['warnLocaleFallback'] as (locale: string, key: string) => void;
    const { localeEnglishDefaultKeys } = await import('./locale-english-defaults.generated.js');
    const omitted = localeEnglishDefaultKeys('fr')!;
    expect(omitted.length).to.be.greaterThan(0);
    const messages = warningsWhile(true, () => {
      developmentWarn('fr', omitted[0]!);
      developmentWarn('fr-CA', omitted[0]!);
      developmentWarn('FR-be', omitted.at(-1)!);
      developmentWarn('fr', 'x-omitted-elsewhere-key');
    });
    expect(messages).to.have.length(1);
    expect(messages[0]).to.contain('x-omitted-elsewhere-key');
  });

  it('never warns once an override, fallback, or registered message already resolved the key', () => {
    const registeredHost = localeHost('x-locale-fallback-warn-registered');
    registerLyraLocale('x-locale-fallback-warn-registered', { cancel: 'Annuler' });
    const messages = warningsWhile(true, () => {
      resolveLyraString(registeredHost, 'cancel');
      resolveLyraString(localeHost('x-locale-fallback-warn-fallback'), 'anything', undefined, 'Fallback text');
    });
    expect(messages).to.have.length(0);
  });
});


it('preserves literal adjacent code units when selecting a rich-text separator from an exhausted alphabet', () => {
  const literal = Array.from({ length: 65_536 }, (_, code) => String.fromCharCode(code).repeat(2)).join('');
  const template = `${literal}{value}${literal}{value}`;
  let calls = 0;
  const parts = resolveLocalizedParts(template, marker => {
    calls++;
    expect(marker.length).to.equal(2);
    expect(template.includes(marker)).to.equal(false);
    return `${literal}${marker}${literal}${marker}`;
  });
  expect(calls).to.equal(1);
  expect(parts).to.deep.equal([literal, literal, '']);
});

describe('numeric interpolation', () => {
  it('formats a numeric value with the resolved locale numerals and leaves strings untouched', () => {
    const arabic = resolveLyraStringWithLocale(() => 'ar-EG-u-nu-arab', 'k', undefined, 'N {count} {name}', { count: 12, name: '12' });
    expect(arabic).to.equal('N ١٢ 12');
  });

  it('keeps plain integers, decimals and negative zero in ASCII form without grouping', () => {
    const format = (count: number): string => resolveLyraStringWithLocale(() => 'en', 'k', undefined, '{count}', { count });
    expect(format(1234567)).to.equal('1234567');
    expect(format(0.25)).to.equal('0.25');
    expect(format(-0)).to.equal('0');
    expect(format(Number.POSITIVE_INFINITY)).to.equal('Infinity');
  });
});

it('resolves several rich slots, repeated or omitted by the translation', () => {
  expect(resolveLocalizedSlots('{current} / {duration}', ['current', 'duration'], (m) => `${m['duration']} of ${m['current']}!`))
    .to.deep.equal([{ slot: 'duration' }, ' of ', { slot: 'current' }, '!']);
  expect(resolveLocalizedSlots('x', ['a', 'b', 'a'], (m) => `${m['a']}${m['a']}-`))
    .to.deep.equal([{ slot: 'a' }, { slot: 'a' }, '-']);
  expect(resolveLocalizedSlots('plain', ['a'], () => 'plain')).to.deep.equal(['plain']);
  expect(resolveLocalizedSlots('', [], () => '')).to.deep.equal([]);
});

it('keeps rich slot markers distinct when the template exhausts the private-use area', () => {
  const template = Array.from({ length: 0xf8ff - 0xe000 + 1 }, (_, index) => String.fromCharCode(0xe000 + index)).join('');
  const parts = resolveLocalizedSlots(template, ['a', 'b'], (m) => `L${m['a']}M${m['b']}R`);
  expect(parts).to.deep.equal(['L', { slot: 'a' }, 'M', { slot: 'b' }, 'R']);
});

it('selects plural categories through a custom delta locale\'s parent chain', () => {
  registerLyraLocale('ru', { pluralChainProbe: { one: 'one', few: 'few', many: 'many', other: 'other' } });
  registerLyraLocaleDelta('customrussianvariant', 'ru', {});
  const host = localeHost('customrussianvariant');
  expect(resolveLyraString(host, 'pluralChainProbe', undefined, undefined, { count: 2 })).to.equal('few');
  expect(resolveLyraString(host, 'pluralChainProbe', undefined, undefined, { count: 5 })).to.equal('many');
});

it('resolves numeric interpolation and fallback direction through a custom delta locale\'s parent chain', () => {
  registerLyraLocaleDelta('x-custom-ar-numerals', 'ar-EG-u-nu-arab', {});
  expect(
    resolveLyraStringWithLocale(() => 'x-custom-ar-numerals', 'k', undefined, 'N {count}', { count: 12 }),
  ).to.equal('N ١٢');
  expect(getLyraLocaleDirection('x-custom-ar-numerals')).to.equal('rtl');

  registerLyraLocaleDelta('x-custom-rtl-parent', 'ar', {});
  registerLyraLocaleDelta('x-custom-rtl-parent-en', 'en', {});
  expect(getLyraLocaleDirection('x-custom-rtl-parent')).to.equal('rtl');
  expect(getLyraLocaleDirection('x-custom-rtl-parent-en')).to.equal('ltr');
});

it('treats whitespace-only locale and lang attributes as declaring nothing', () => {
  const previous = getLyraLocale();
  setLyraLocale('fr');
  try {
    expect(resolveLyraLocale(localeHost('   '))).to.equal('fr');
    const wrapper = document.createElement('div');
    wrapper.setAttribute('lang', '  ');
    const child = wrapper.appendChild(document.createElement('div'));
    expect(resolveLyraLocale(child)).to.equal('fr');
  } finally {
    setLyraLocale(previous);
  }
});

it('reads catalogs and metadata built in another realm', async () => {
  const frame = document.body.appendChild(document.createElement('iframe'));
  try {
    const foreign = frame.contentWindow as Window & typeof globalThis;
    const strings = new foreign.Object() as Record<string, unknown>;
    strings['crossRealmGreeting'] = 'Hallo';
    const meta = new foreign.Object() as Record<string, unknown>;
    meta['dir'] = 'rtl';
    registerLyraLocale('qaa', strings as Record<string, string>, meta);
    const defaults = { crossRealmGreeting: 'English' };
    expect(resolveLyraString(localeHost('qaa'), 'crossRealmGreeting', undefined, undefined, undefined, defaults))
      .to.equal('Hallo');
    expect(getLyraLocaleDirection('qaa')).to.equal('rtl');
  } finally {
    frame.remove();
  }
});

it('ignores accessor-backed catalog keys even when Object.prototype.value is polluted', () => {
  const originalValue = Object.getOwnPropertyDescriptor(Object.prototype, 'value');
  let protoReads = 0;
  let catalogGetterReads = 0;
  const catalog = Object.defineProperty(
    { ok: 'Safe' },
    'close',
    {
      enumerable: true,
      configurable: true,
      get() {
        catalogGetterReads += 1;
        throw new Error('catalog getter must not execute');
      },
    },
  );
  try {
    Object.defineProperty(Object.prototype, 'value', {
      configurable: true,
      get() {
        protoReads += 1;
        return 'poisoned';
      },
    });
    const snap = snapshotLyraLocaleStrings(catalog) as Record<string, unknown>;
    expect(snap['ok']).to.equal('Safe');
    expect(snap['close']).to.equal(undefined);
    expect(protoReads).to.equal(0);
    expect(catalogGetterReads).to.equal(0);
  } finally {
    if (originalValue) Object.defineProperty(Object.prototype, 'value', originalValue);
    else Reflect.deleteProperty(Object.prototype, 'value');
  }
});

it('returns a safe string instead of undefined or throwing when resolveLyraStringWithLocale receives a non-string key', () => {
  const throwingKey = {
    toString() {
      throw new Error('key toString must not run');
    },
  };
  for (const key of [Object, Symbol('bad'), null, undefined, 42, throwingKey]) {
    expect(
      resolveLyraStringWithLocale(() => 'en', key as unknown as string),
      String(typeof key),
    ).to.equal('');
    expect(
      resolveLyraStringWithLocale(() => 'en', key as unknown as string, undefined, undefined, { count: 2 }),
      `values:${String(typeof key)}`,
    ).to.equal('');
    expect(
      resolveLyraStringWithLocale(() => 'en', key as unknown as string, undefined, 'Fallback {count}', { count: 3 }),
      `fallback:${String(typeof key)}`,
    ).to.equal('Fallback 3');
  }
});

it('retains hot locale identities across the 256-entry LRU bound without flushing the cache', () => {
  expect(canonicalizeLyraLocale('pt-BR')).to.equal('pt-BR');
  for (let index = 0; index < 270; index += 1) {
    expect(canonicalizeLyraLocale(`qaa-lru-${index}`)).to.equal(`qaa-lru-${index}`);
    if (index % 50 === 0) expect(canonicalizeLyraLocale('pt-BR')).to.equal('pt-BR');
  }
  const originalCanonical = Intl.getCanonicalLocales;
  let canonicalCalls = 0;
  Intl.getCanonicalLocales = ((...args: Parameters<typeof Intl.getCanonicalLocales>) => {
    canonicalCalls += 1;
    return originalCanonical(...args);
  }) as typeof Intl.getCanonicalLocales;
  try {
    expect(canonicalizeLyraLocale('pt-BR')).to.equal('pt-BR');
    expect(canonicalizeLyraLocale('qaa-lru-269')).to.equal('qaa-lru-269');
  } finally {
    Intl.getCanonicalLocales = originalCanonical;
  }
  expect(canonicalCalls, 'promoted and recent locale identities stay cached').to.equal(0);
});

it('invalidates cached host locales before delivering synchronous setLyraLocale listeners', () => {
  const host = document.createElement('div') as HTMLElement & { requestUpdate(): void };
  host.requestUpdate = () => undefined;
  document.body.append(host);
  enableLyraLocaleCache(host);
  const previous = getLyraLocale();
  const stopHost = subscribeLyraLocaleForHost(host);
  let observedInListener = '';
  const stopListener = subscribeLyraLocale(() => {
    observedInListener = resolveLyraLocale(host);
  });
  try {
    setLyraLocale('en');
    expect(resolveLyraLocale(host)).to.equal('en');
    setLyraLocale('fr');
    expect(observedInListener).to.equal('fr');
    expect(resolveLyraLocale(host)).to.equal('fr');
  } finally {
    stopListener();
    stopHost();
    setLyraLocale(previous);
    host.remove();
  }
});

it('keeps idle locale registry reads side-effect-free when no global registry has been created yet', async () => {
  const registryKey = Symbol.for('@aceshooting/lyra-ui.locale-registry.v1');
  const scope = window as unknown as Record<PropertyKey, unknown>;
  const saved = scope[registryKey];
  delete scope[registryKey];
  try {
    const freshCore = await import(
      new URL('./localization-runtime-core.ts?lazy-registry-probe', import.meta.url).href
    ) as typeof import('./localization-runtime-core.js');
    expect(freshCore.peekLocaleRegistry()).to.equal(undefined);
    expect(freshCore.getLyraLocale()).to.equal('');
    expect(freshCore.resolveLyraLocale(localeHost(''))).to.equal('en');
    expect(registryKey in scope, 'idle reads must not allocate the shared registry').to.equal(false);
  } finally {
    if (saved !== undefined) scope[registryKey] = saved;
  }
});

// Registers English metadata, so it stays the last case in this file.
it('keeps a registered English direction off unrelated right-to-left locales', () => {
  registerLyraLocale('en', {}, { dir: 'ltr' });
  expect(getLyraLocaleDirection('ar')).to.equal('rtl');
  expect(getLyraLocaleDirection('he-IL')).to.equal('rtl');
  expect(getLyraLocaleDirection('x-custom-ar-numerals')).to.equal('rtl');
  expect(getLyraLocaleDirection('en-GB')).to.equal('ltr');
});

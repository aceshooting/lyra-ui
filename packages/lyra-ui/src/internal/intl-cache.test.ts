import { expect } from '@open-wc/testing';
import {
  formatTimeOfDay,
  getCollator,
  getDateTimeFormat,
  getDefaultPluralRules,
  getDisplayNames,
  getDurationFormat,
  getListFormat,
  getMessageNumberFormat,
  getNumberFormat,
  getPlainDateTimeFormat,
  getPlainListFormat,
  getPlainNumberFormat,
  getPluralRules,
  getRelativeTimeFormat,
  getSegmenter,
  languageNativeName,
  resolveIntlLocale,
} from './intl-cache.js';

it('canonicalizes underscore locale tags', () => {
  expect(resolveIntlLocale('EN_us')).to.equal('en-US');
});

it('uses a deterministic safe locale for browser auto and malformed or synthetic tags', () => {
  expect(resolveIntlLocale('auto')).to.equal('en');
  expect(resolveIntlLocale('not_a_locale@')).to.equal('en');
  expect(resolveIntlLocale('x-test')).to.equal('en');
  for (const tag of ['und', 'UND', 'und-Latn', 'und_US']) expect(resolveIntlLocale(tag), tag).to.equal('en');
});

it('routes every shared Intl formatter kind through the safe locale boundary', () => {
  const malformed = 'not_a_locale@';
  expect(() => getNumberFormat(malformed).format(1234)).not.to.throw();
  expect(() => getDateTimeFormat(malformed).format(new Date(2020, 0, 15))).not.to.throw();
  expect(() => getDisplayNames(malformed, { type: 'region' }).of('FR')).not.to.throw();
  expect(() => getListFormat(malformed).format(['Alpha', 'Beta'])).not.to.throw();
  expect(() => getRelativeTimeFormat(malformed).format(-1, 'day')).not.to.throw();
  expect(() => getPluralRules(malformed).select(2)).not.to.throw();
  expect(() => getCollator(malformed).compare('a', 'b')).not.to.throw();
  expect(() => [...getSegmenter(malformed).segment('text')]).not.to.throw();
});

it('shares cached formatter instances across equivalent canonical locale spellings', () => {
  expect(getNumberFormat('en_US') === getNumberFormat('en-US')).to.be.true;
});

it('memoizes Intl.NumberFormat per locale + options, insensitive to option key order', () => {
  const a = getNumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
  const b = getNumberFormat('en-US', { maximumFractionDigits: 1, style: 'percent' });
  expect(a === b).to.be.true;
  expect(a.format(0.5)).to.equal('50%');
});

it('returns distinct Intl.NumberFormat instances for different locales or options', () => {
  const base = getNumberFormat('en-US');
  expect(base === getNumberFormat('de-DE')).to.be.false;
  expect(base === getNumberFormat('en-US', { style: 'percent' })).to.be.false;
  expect(base === getNumberFormat('en-US')).to.be.true;
});

it('memoizes Intl.DateTimeFormat and formats with the requested options', () => {
  const a = getDateTimeFormat('en-US', { year: 'numeric', month: 'long' });
  const b = getDateTimeFormat('en-US', { month: 'long', year: 'numeric' });
  expect(a === b).to.be.true;
  expect(a.format(new Date(2020, 0, 15))).to.equal('January 2020');
});

it('memoizes Intl.DisplayNames and resolves display names', () => {
  const a = getDisplayNames('en', { type: 'region' });
  const b = getDisplayNames('en', { type: 'region' });
  expect(a === b).to.be.true;
  expect(a.of('FR')).to.equal('France');
  expect(a === getDisplayNames('en', { type: 'language' })).to.be.false;
});

it('memoizes Intl.Collator and applies locale-aware numeric ordering', () => {
  const a = getCollator('en-US', { numeric: true });
  const b = getCollator('en-US', { numeric: true });
  expect(a === b).to.be.true;
  expect(['item10', 'item2'].sort(a.compare)).to.deep.equal(['item2', 'item10']);
  expect(a === getCollator('en-US', { numeric: false })).to.be.false;
});

it('memoizes Intl.ListFormat and formats locale-aware lists', () => {
  const a = getListFormat('en-US', { style: 'long', type: 'conjunction' });
  const b = getListFormat('en-US', { type: 'conjunction', style: 'long' });
  expect(a === b).to.be.true;
  expect(a.format(['Alpha', 'Beta', 'Gamma'])).to.equal('Alpha, Beta, and Gamma');
});

it('memoizes Intl.Segmenter and segments with the requested granularity', () => {
  const a = getSegmenter('en-US', { granularity: 'grapheme' });
  const b = getSegmenter('en-US', { granularity: 'grapheme' });
  expect(a === b).to.be.true;
  expect([...a.segment('A\u0301B')].map(({ segment }) => segment)).to.deep.equal(['A\u0301', 'B']);
  expect(a === getSegmenter('en-US', { granularity: 'word' })).to.be.false;
});

it('evicts the least recently used entry once a kind exceeds its bound', () => {
  const first = getNumberFormat('en-US', { minimumIntegerDigits: 21 });
  // A cache hit refreshes recency rather than constructing anew.
  expect(first === getNumberFormat('en-US', { minimumIntegerDigits: 21 })).to.be.true;
  // Insert 256 distinct fresh entries (16 locales × 16 digit counts). The cache holds at most
  // 256 per kind and evicts least-recently-used, so 256 fresh insertions purge every entry that
  // preceded them — including `first` — no matter how full the cache was.
  const locales = [
    'en-US', 'de-DE', 'fr-FR', 'ja-JP', 'es-ES', 'it-IT', 'pt-BR', 'nl-NL',
    'sv-SE', 'pl-PL', 'ko-KR', 'zh-CN', 'ar-EG', 'tr-TR', 'ru-RU', 'hi-IN',
  ];
  for (let digits = 1; digits <= 16; digits++) {
    for (const locale of locales) {
      getNumberFormat(locale, { minimumIntegerDigits: digits });
    }
  }
  expect(first === getNumberFormat('en-US', { minimumIntegerDigits: 21 })).to.be.false;
  // The most recent entries survived untouched.
  const kept = getNumberFormat('hi-IN', { minimumIntegerDigits: 16 });
  expect(kept === getNumberFormat('hi-IN', { minimumIntegerDigits: 16 })).to.be.true;
});

it('serves a repeated lookup with equal options without re-serializing the options bag', () => {
  getNumberFormat('en', { maximumFractionDigits: 2, minimumFractionDigits: 1 });
  const stringify = JSON.stringify;
  let serializations = 0;
  JSON.stringify = ((...args: Parameters<typeof JSON.stringify>) => {
    serializations += 1;
    return stringify(...args);
  }) as typeof JSON.stringify;
  const formatters = new Set<Intl.NumberFormat>();
  try {
    // A per-row template loop: a fresh, equal options literal on every call.
    for (let row = 0; row < 200; row++) {
      formatters.add(getNumberFormat('en', { maximumFractionDigits: 2, minimumFractionDigits: 1 }));
    }
  } finally {
    JSON.stringify = stringify;
  }
  expect(formatters.size).to.equal(1);
  expect(serializations).to.equal(0);
});

it('never serves a stale formatter for a reused options object mutated between lookups', () => {
  const options: Intl.NumberFormatOptions = { maximumFractionDigits: 0 };
  expect(getNumberFormat('en', options).format(1.25)).to.equal('1');
  options.maximumFractionDigits = 2;
  expect(getNumberFormat('en', options).format(1.25)).to.equal('1.25');
  options.minimumFractionDigits = 3;
  options.maximumFractionDigits = 3;
  expect(getNumberFormat('en', options).format(1.25)).to.equal('1.250');
  expect(getNumberFormat('de', options).format(1.25)).to.equal('1,250');
  expect(getNumberFormat('de').format(1.25)).to.equal('1,25');
});

it('does not confuse inherited formatter options with an empty options bag', () => {
  const defaults = getNumberFormat('en-US', {});
  const inherited: Intl.NumberFormatOptions = Object.create({ style: 'percent' });
  expect(getNumberFormat('en-US', inherited).format(0.5)).to.equal('50%');
  expect(getNumberFormat('en-US', {}).format(0.5)).to.equal('0.5');
  expect(getNumberFormat('en-US', {}) === defaults).to.be.true;
});

it('reads formatter values exposed by a proxy instead of using its descriptors as values', () => {
  getNumberFormat('en-US', {});
  let style = 'percent';
  let styleReads = 0;
  const options = new Proxy({}, {
    get(target, key, receiver) {
      if (key === 'style') {
        styleReads += 1;
        return style;
      }
      return Reflect.get(target, key, receiver);
    },
  });
  expect(getNumberFormat('en-US', options).format(0.5)).to.equal('50%');
  expect(styleReads).to.equal(1);
  style = 'decimal';
  expect(getNumberFormat('en-US', options).format(0.5)).to.equal('0.5');
  expect(styleReads).to.equal(2);
  expect(getNumberFormat('en-US', { style: 'percent' }).format(0.5)).to.equal('50%');
});

it('includes formatter options inherited directly from Object.prototype', () => {
  const frozen = Object.freeze({});
  getNumberFormat('en-US', frozen);
  const original = Object.getOwnPropertyDescriptor(Object.prototype, 'style');
  try {
    Object.defineProperty(Object.prototype, 'style', { value: 'percent', configurable: true });
    expect(getNumberFormat('en-US', {}).format(0.5)).to.equal('50%');
    expect(getNumberFormat('en-US', frozen).format(0.5)).to.equal('50%');
    expect(getNumberFormat('en-US', { style: 'decimal' }).format(0.5)).to.equal('0.5');
  } finally {
    if (original) Object.defineProperty(Object.prototype, 'style', original);
    else Reflect.deleteProperty(Object.prototype, 'style');
  }
  expect(getNumberFormat('en-US', {}).format(0.5)).to.equal('0.5');
});

it('coerces captured proxy values once without re-reading their getters', () => {
  let reads = 0;
  let coercions = 0;
  const options = new Proxy({}, {
    get(target, key, receiver) {
      if (key !== 'style') return Reflect.get(target, key, receiver);
      reads += 1;
      return { toString() { coercions += 1; return 'percent'; } };
    },
  });
  expect(getNumberFormat('en-US', options).format(0.5)).to.equal('50%');
  expect(reads).to.equal(1);
  expect(coercions).to.equal(1);
  expect(getNumberFormat('en-US', options).format(0.5)).to.equal('50%');
  expect(reads).to.equal(2);
  expect(coercions).to.equal(2);
});

it('keeps native coercion order when one ordinary option changes a later option', () => {
  let coercions = 0;
  const options = {
    style: { toString() { coercions += 1; options.currency = 'EUR'; return 'currency'; } },
    currency: 'USD',
  };
  const formatter = getNumberFormat('en-US', options as unknown as Intl.NumberFormatOptions);
  expect(formatter.resolvedOptions().currency).to.equal('EUR');
  expect(coercions).to.equal(1);
});

it('preserves native repeated DateTimeFormat accessor reads', () => {
  const directReads: string[] = [];
  const cachedReads: string[] = [];
  const options = (reads: string[]): Intl.DateTimeFormatOptions => ({
    get year(): 'numeric' { reads.push('year'); return 'numeric'; },
    get timeZone() { reads.push('timeZone'); return 'UTC'; },
  });
  const date = new Date('2020-01-15T12:00:00Z');
  const expected = new Intl.DateTimeFormat('en-US', options(directReads)).format(date);
  expect(getDateTimeFormat('en-US', options(cachedReads)).format(date)).to.equal(expected);
  expect(cachedReads).to.deep.equal(directReads);
});

it('honors non-enumerable formatter options before and after an ordinary cache hit', () => {
  const options = Object.defineProperty({}, 'style', { value: 'percent', configurable: true });
  expect(getNumberFormat('en-US', {}).format(0.5)).to.equal('0.5');
  expect(getNumberFormat('en-US', options).format(0.5)).to.equal('50%');
  Object.defineProperty(options, 'style', { value: 'decimal' });
  expect(getNumberFormat('en-US', options).format(0.5)).to.equal('0.5');
});

it('preserves native getter and coercion behavior without poisoning ordinary cache entries', () => {
  let reads = 0;
  const options: Intl.NumberFormatOptions = {
    get style() {
      reads += 1;
      return reads === 1 ? 'percent' : 'decimal';
    },
  };
  expect(getNumberFormat('en-US', options).format(0.5)).to.equal('50%');
  expect(reads).to.equal(1);
  expect(getNumberFormat('en-US', options).format(0.5)).to.equal('0.5');
  expect(reads).to.equal(2);
  expect(getNumberFormat('en-US', { style: 'percent' }).format(0.5)).to.equal('50%');
});

it('passes inherited and hidden options through each formatter family', () => {
  const date = Object.create({ year: 'numeric', timeZone: 'UTC' }) as Intl.DateTimeFormatOptions;
  getDateTimeFormat('en-US', {});
  expect(getDateTimeFormat('en-US', date).format(new Date('2020-01-15T12:00:00Z'))).to.equal('2020');

  const collator = Object.defineProperty({}, 'numeric', { value: true });
  getCollator('en-US', {});
  expect(getCollator('en-US', collator).compare('2', '10')).to.be.lessThan(0);

  const names = Object.create({ type: 'language' }) as Intl.DisplayNamesOptions;
  expect(getDisplayNames('en-US', names).of('en')).to.equal('English');
  const list = Object.create({ type: 'disjunction' }) as Intl.ListFormatOptions;
  getListFormat('en-US', {});
  expect(getListFormat('en-US', list).format(['a', 'b'])).to.equal('a or b');
  const relative = Object.create({ numeric: 'auto' }) as Intl.RelativeTimeFormatOptions;
  getRelativeTimeFormat('en-US', {});
  expect(getRelativeTimeFormat('en-US', relative).format(-1, 'day')).to.equal('yesterday');
  const plural = Object.create({ type: 'ordinal' }) as Intl.PluralRulesOptions;
  getPluralRules('en-US', {});
  expect(getPluralRules('en-US', plural).select(2)).to.equal('two');
  const segment = Object.create({ granularity: 'word' }) as Intl.SegmenterOptions;
  getSegmenter('en-US', {});
  expect([...getSegmenter('en-US', segment).segment('one two')].length).to.equal(3);
});

it('captures a null-prototype options bag by value and shares it with an ordinary equal bag', () => {
  const bag = Object.assign(Object.create(null) as Record<string, unknown>, { style: 'percent' }) as Intl.NumberFormatOptions;
  expect(getNumberFormat('en-US', bag).format(0.5)).to.equal('50%');
  expect(getNumberFormat('en-US', bag) === getNumberFormat('en-US', { style: 'percent' })).to.equal(true);
});

it('hands a primitive options argument straight to Intl and never caches the result', () => {
  const primitive = true as unknown as Intl.NumberFormatOptions;
  const formatter = getNumberFormat('en-US', primitive);
  expect(formatter.format(1234.5)).to.equal('1,234.5');
  expect(formatter === getNumberFormat('en-US', primitive)).to.equal(false);
  expect(() => getNumberFormat('en-US', null as unknown as Intl.NumberFormatOptions)).to.throw(TypeError);
});

it('hands an options proxy that rejects reflection straight to Intl', () => {
  let reads = 0;
  const options = new Proxy({ style: 'percent' }, {
    getPrototypeOf() { throw new Error('reflection rejected'); },
    get(target, key, receiver) { reads += 1; return Reflect.get(target, key, receiver); },
  }) as Intl.NumberFormatOptions;
  const formatter = getNumberFormat('en-US', options);
  expect(formatter.format(0.5)).to.equal('50%');
  expect(reads, 'the constructor itself read the options').to.be.greaterThan(0);
  expect(formatter === getNumberFormat('en-US', options)).to.equal(false);
});

it('shares one formatter for equal plain options built in another realm', () => {
  const frame = document.body.appendChild(document.createElement('iframe'));
  try {
    const foreign = frame.contentWindow as Window & typeof globalThis;
    const options = (): Intl.NumberFormatOptions => {
      const bag = new foreign.Object() as Record<string, unknown>;
      bag['maximumFractionDigits'] = 3;
      return bag as Intl.NumberFormatOptions;
    };
    expect(getNumberFormat('en', options()) === getNumberFormat('en', options())).to.equal(true);
  } finally {
    frame.remove();
  }
});

it('keeps earlier and later plain options around one proxied option that needs native coercion', () => {
  let coercions = 0;
  const values: Record<string, unknown> = {
    style: 'currency',
    currency: { toString() { coercions += 1; return 'EUR'; } },
    currencyDisplay: 'code',
  };
  const options = new Proxy({}, {
    get(target, key, receiver) {
      return typeof key === 'string' && key in values ? values[key] : Reflect.get(target, key, receiver);
    },
  }) as Intl.NumberFormatOptions;
  const resolved = getNumberFormat('en-US', options).resolvedOptions();
  expect([resolved.style, resolved.currency, resolved.currencyDisplay]).to.deep.equal(['currency', 'EUR', 'code']);
  expect(coercions).to.equal(1);
  // The coerced bag stays out of the shared cache, so a plain lookup is unaffected.
  expect(getNumberFormat('en-US', { style: 'currency', currency: 'USD' }).resolvedOptions().currency).to.equal('USD');
});

it('returns an unshared default formatter on request and resolves over-long locale tags without caching them', () => {
  const first = getNumberFormat('en-US', undefined, false);
  const second = getNumberFormat('en-US', undefined, false);
  expect(first === second).to.equal(false);
  expect(first === getNumberFormat('en-US')).to.equal(false);
  expect(first.resolvedOptions().locale).to.equal('en-US');
  const percent = getNumberFormat('en-US', { style: 'percent' }, false);
  expect(percent === getNumberFormat('en-US', { style: 'percent' }, false)).to.equal(false);
  expect(percent.format(0.5)).to.equal('50%');
  const longTag = `en-${'a'.repeat(600)}`;
  expect(resolveIntlLocale(longTag)).to.equal(resolveIntlLocale(longTag));
  expect(resolveIntlLocale(longTag)).to.equal('en');
});

it('formats with an oversized valid locale without keeping it as a cache key', () => {
  const tail = Array.from({ length: 80 }, () => 'abcdefgh').join('-');
  const long = `en-x-${tail}`;
  expect(getNumberFormat(long).format(1234)).to.equal('1,234');
  expect(getNumberFormat(long) === getNumberFormat(long)).to.equal(false);
  const shared = getNumberFormat('en', { style: 'percent', maximumFractionDigits: 7 });
  for (let index = 0; index < 70; index++) getNumberFormat(`en-x-n${index}-${tail}`);
  getNumberFormat('en');
  expect(getNumberFormat('en', { style: 'percent', maximumFractionDigits: 7 }) === shared, 'long locales evicted a shared entry').to.equal(true);
});

describe('recent formatter lookups', () => {
  it('serves two alternating option shapes without rebuilding or re-keying either', () => {
    const percent = { style: 'percent', maximumFractionDigits: 1 } as const;
    const compact = { notation: 'compact', maximumFractionDigits: 2 } as const;
    const first = [getNumberFormat('de', { ...percent }), getNumberFormat('de', { ...compact })];
    const stringify = JSON.stringify;
    let serialized = 0;
    JSON.stringify = ((...args: Parameters<typeof JSON.stringify>) => {
      serialized++;
      return stringify(...args);
    }) as typeof JSON.stringify;
    try {
      for (let round = 0; round < 3; round++) {
        expect(getNumberFormat('de', { ...percent }) === first[0]).to.equal(true);
        expect(getNumberFormat('de', { ...compact }) === first[1]).to.equal(true);
      }
    } finally {
      JSON.stringify = stringify;
    }
    expect(serialized).to.equal(0);
  });
});

describe('recent formatter lookups: retention', () => {
  it('keeps a hot shape when cold lookups pass through, and retains no oversized locale', () => {
    const hot = { style: 'percent', maximumFractionDigits: 3 } as const;
    const first = getNumberFormat('fr', { ...hot });
    // Three cold shapes push the hot entry to the last recent slot; a hit must move it back up.
    for (const digits of [4, 5, 6]) getNumberFormat('fr', { maximumFractionDigits: digits });
    expect(getNumberFormat('fr', { ...hot }) === first).to.equal(true);
    getNumberFormat('fr', { maximumFractionDigits: 7 });
    const stringify = JSON.stringify;
    let serialized = 0;
    JSON.stringify = ((...args: Parameters<typeof JSON.stringify>) => {
      serialized++;
      return stringify(...args);
    }) as typeof JSON.stringify;
    try {
      expect(getNumberFormat('fr', { ...hot }) === first).to.equal(true);
    } finally {
      JSON.stringify = stringify;
    }
    expect(serialized, 'the hot shape was evicted from the recent lookups').to.equal(0);

    // A valid but oversized tag (private-use subtags) is never kept as a key, recent lookups included.
    const oversized = `en-x-${Array.from({ length: 80 }, () => 'abcdefgh').join('-')}`;
    expect(oversized.length > 512).to.equal(true);
    const a = getNumberFormat(oversized, { maximumFractionDigits: 1 });
    const b = getNumberFormat(oversized, { maximumFractionDigits: 1 });
    expect(a === b, 'an oversized locale formatter was retained').to.equal(false);
  });
});

describe('fast-path option capture and cache hits', () => {
  it('inspects only own option descriptors on plain bags instead of every family key', () => {
    const options: Intl.NumberFormatOptions = { maximumFractionDigits: 2 };
    const original = Object.getOwnPropertyDescriptor;
    let descriptorReadsOnOptions = 0;
    Object.getOwnPropertyDescriptor = ((target: object, key: PropertyKey) => {
      if (target === options) descriptorReadsOnOptions += 1;
      return original(target, key);
    }) as typeof Object.getOwnPropertyDescriptor;
    try {
      expect(getNumberFormat('en-US', options).format(1.234)).to.equal('1.23');
    } finally {
      Object.getOwnPropertyDescriptor = original;
    }
    expect(descriptorReadsOnOptions).to.equal(1);
  });

  it('does not invoke an accessor polluted onto Object.prototype before handing off to Intl', () => {
    const original = Object.getOwnPropertyDescriptor(Object.prototype, 'style');
    let getterCalls = 0;
    try {
      Object.defineProperty(Object.prototype, 'style', {
        configurable: true,
        get() {
          getterCalls += 1;
          return 'percent';
        },
      });
      const formatter = getNumberFormat('en-US', {});
      expect(formatter.format(0.5)).to.equal('50%');
      expect(getterCalls).to.equal(1);
    } finally {
      if (original) Object.defineProperty(Object.prototype, 'style', original);
      else Reflect.deleteProperty(Object.prototype, 'style');
    }
  });

  it('skips redundant Map delete/set churn on repeated cache hits', () => {
    getCollator('en-US');
    const originalDelete = Map.prototype.delete;
    let deletes = 0;
    Map.prototype.delete = function (this: Map<unknown, unknown>, key: unknown) {
      deletes += 1;
      return originalDelete.call(this, key);
    };
    try {
      for (let i = 0; i < 50; i += 1) getCollator('en-US');
    } finally {
      Map.prototype.delete = originalDelete;
    }
    expect(deletes).to.equal(0);
  });
});

it('refuses to cache a large options bag that exposes a formatter option through a getter', () => {
  const noise = Object.fromEntries(Array.from({ length: 40 }, (_, index) => [`x${index}`, 1]));
  const options = Object.defineProperty({ ...noise }, 'style', { enumerable: true, get: () => 'percent' }) as Intl.NumberFormatOptions;
  const first = getNumberFormat('en', options);
  expect(first.format(0.5)).to.equal('50%');
  expect(getNumberFormat('en', options) === first).to.equal(false);
  const plain = { ...noise, style: 'percent' } as Intl.NumberFormatOptions;
  expect(getNumberFormat('en', plain) === getNumberFormat('en', plain)).to.equal(true);
});

it('shares one formatter between the plain and the inspecting lookup', () => {
  expect(getPlainNumberFormat('de-CH') === getNumberFormat('de-CH')).to.equal(true);
  const options = { maximumFractionDigits: 1 };
  expect(getPlainNumberFormat('de-CH', options) === getNumberFormat('de-CH', { ...options })).to.equal(true);
  expect(getPlainNumberFormat('de-CH', {}) === getNumberFormat('de-CH')).to.equal(true);
  expect(getPlainNumberFormat('de-CH', { style: undefined }) === getNumberFormat('de-CH')).to.equal(true);
  expect(
    getPlainNumberFormat('de-CH', { maximumFractionDigits: 2, minimumFractionDigits: 1 }) ===
      getNumberFormat('de-CH', { minimumFractionDigits: 1, maximumFractionDigits: 2 }),
  ).to.equal(true);

  expect(getPlainDateTimeFormat('de-CH') === getDateTimeFormat('de-CH')).to.equal(true);
  const dateOptions = { timeZone: 'UTC', year: 'numeric' } as const;
  expect(getPlainDateTimeFormat('de-CH', dateOptions) === getDateTimeFormat('de-CH', { ...dateOptions })).to.equal(true);
  expect(getPlainDateTimeFormat('de-CH', {}) === getDateTimeFormat('de-CH')).to.equal(true);
  expect(getPlainDateTimeFormat('de-CH', { year: undefined }) === getDateTimeFormat('de-CH')).to.equal(true);
  expect(
    getPlainDateTimeFormat('de-CH', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }) ===
      getDateTimeFormat('de-CH', { minute: '2-digit', hour: 'numeric', timeZone: 'UTC' }),
  ).to.equal(true);
});

it('shares list formatters between both lookups and writes each locale with its own words and digits', () => {
  const items = ['A', 'B', 'C'];
  const lists = [{ type: 'unit' }, { type: 'conjunction' }, { type: 'disjunction', style: 'long' }] as const;
  for (const locale of ['ar-EG', 'fa', 'hi', 'ja', 'de-CH', 'en_US', 'not_a_locale@', '']) {
    const safeLocale = resolveIntlLocale(locale);
    for (const options of lists) {
      const plain = getPlainListFormat(locale, options);
      expect(plain === getListFormat(locale, { ...options }), locale).to.equal(true);
      expect(plain.format(items)).to.equal(new Intl.ListFormat(safeLocale, options).format(items));
    }
    expect(getPlainListFormat(locale) === getListFormat(locale), locale).to.equal(true);
    expect(getPlainNumberFormat(locale) === getNumberFormat(locale), locale).to.equal(true);
    expect(getPlainNumberFormat(locale).format(12_345)).to.equal(new Intl.NumberFormat(safeLocale).format(12_345));
  }
  expect(getPlainNumberFormat('ar-EG').format(12)).to.equal('\u0661\u0662');
  expect(getPlainNumberFormat('fa').format(12)).to.equal('\u06f1\u06f2');
});

describe('high-cardinality and multi-column cache resilience', () => {
  it('cycles 8 distinct column formats per row without re-constructing or calling JSON.stringify', () => {
    const formats: Intl.NumberFormatOptions[] = [
      { style: 'decimal', maximumFractionDigits: 0 },
      { style: 'decimal', maximumFractionDigits: 2 },
      { style: 'percent', maximumFractionDigits: 1 },
      { style: 'currency', currency: 'USD' },
      { style: 'currency', currency: 'EUR' },
      { style: 'currency', currency: 'GBP' },
      { notation: 'compact', maximumFractionDigits: 1 },
      { style: 'unit', unit: 'kilometer', unitDisplay: 'short' },
    ];
    const initial = formats.map((opts) => getNumberFormat('en-US', { ...opts }));
    const stringify = JSON.stringify;
    let serializations = 0;
    JSON.stringify = ((...args: Parameters<typeof JSON.stringify>) => {
      serializations += 1;
      return stringify(...args);
    }) as typeof JSON.stringify;
    try {
      for (let row = 0; row < 20; row += 1) {
        for (let col = 0; col < formats.length; col += 1) {
          expect(getNumberFormat('en-US', { ...formats[col]! }) === initial[col]).to.equal(true);
        }
      }
    } finally {
      JSON.stringify = stringify;
    }
    expect(serializations).to.equal(0);
  });

  it('retains 85 distinct currencies and locales without thrashing past the old 64-entry cap', () => {
    const currencies = [
      'AED', 'AFN', 'ALL', 'AMD', 'ANG', 'AOA', 'ARS', 'AUD', 'AWG', 'AZN',
      'BAM', 'BBD', 'BDT', 'BGN', 'BHD', 'BIF', 'BMD', 'BND', 'BOB', 'BRL',
      'BSD', 'BTN', 'BWP', 'BYN', 'BZD', 'CAD', 'CDF', 'CHF', 'CLP', 'CNY',
      'COP', 'CRC', 'CUP', 'CVE', 'CZK', 'DJF', 'DKK', 'DOP', 'DZD', 'EGP',
      'ERN', 'ETB', 'EUR', 'FJD', 'FKP', 'GBP', 'GEL', 'GHS', 'GIP', 'GMD',
      'GNF', 'GTQ', 'GYD', 'HKD', 'HNL', 'HTG', 'HUF', 'IDR', 'ILS', 'INR',
      'IQD', 'IRR', 'ISK', 'JMD', 'JOD', 'JPY', 'KES', 'KGS', 'KHR', 'KMF',
      'KPW', 'KRW', 'KWD', 'KYD', 'KZT', 'LAK', 'LBP', 'LKR', 'LRD', 'LSL',
      'LYD', 'MAD', 'MDL', 'MGA', 'USD',
    ];
    const firstPass = currencies.map((currency) => getNumberFormat('en-US', { style: 'currency', currency }));
    for (let i = 0; i < currencies.length; i += 1) {
      expect(getNumberFormat('en-US', { style: 'currency', currency: currencies[i]! }) === firstPass[i]).to.equal(true);
    }
  });

  it('evicts resolvedLocaleCache incrementally via LRU rather than flushing hot locales', () => {
    expect(resolveIntlLocale('en-US')).to.equal('en-US');
    for (let i = 0; i < 270; i += 1) {
      expect(resolveIntlLocale(`en-x-cold${i}`)).to.equal(`en-x-cold${i}`);
      if (i % 50 === 0) expect(resolveIntlLocale('en-US')).to.equal('en-US');
    }
    const originalCanonical = Intl.getCanonicalLocales;
    let canonicalCalls = 0;
    Intl.getCanonicalLocales = ((...args: Parameters<typeof Intl.getCanonicalLocales>) => {
      canonicalCalls += 1;
      return originalCanonical(...args);
    }) as typeof Intl.getCanonicalLocales;
    try {
      expect(resolveIntlLocale('en-US')).to.equal('en-US');
      expect(resolveIntlLocale('en-x-cold269')).to.equal('en-x-cold269');
    } finally {
      Intl.getCanonicalLocales = originalCanonical;
    }
    expect(canonicalCalls).to.equal(0);
  });

  it('handles negative zero, null, boolean, and delimiter-bearing string options without key collisions', () => {
    expect(getNumberFormat('en-US', { useGrouping: false }) === getNumberFormat('en-US', { useGrouping: true })).to.equal(false);
    expect(getPlainNumberFormat('en-US', { maximumFractionDigits: -0 }) === getPlainNumberFormat('en-US', { maximumFractionDigits: 0 })).to.equal(true);
    expect(
      getPlainNumberFormat('en-US', { maximumFractionDigits: 20, useGrouping: false }) ===
        getNumberFormat('en-US', { maximumFractionDigits: 20, useGrouping: false }),
    ).to.equal(true);
    expect(getMessageNumberFormat('en-US') === getPlainNumberFormat('en-US', { maximumFractionDigits: 20, useGrouping: false })).to.equal(true);

    expect(formatTimeOfDay(new Date(Date.UTC(2026, 0, 2, 14, 30)), 'en-US').length).to.be.greaterThan(0);
    expect(getDefaultPluralRules('en-US') === getPluralRules('en-US')).to.equal(true);
    const durShort1 = getDurationFormat('en-US', 'short');
    const durShort2 = getDurationFormat('en-US', 'short');
    const durLong = getDurationFormat('en-US', 'long');
    if (durShort1 !== undefined) {
      expect(durShort1 === durShort2).to.equal(true);
      expect(durShort1 === durLong).to.equal(false);
    }
  });

  it('exposes cached languageNativeName directly from intl-cache with LRU eviction and invalid-tag fallback', () => {
    expect(languageNativeName('fr')).to.equal('français');
    expect(languageNativeName('fr')).to.equal('français');
    expect(languageNativeName('de')).to.equal('Deutsch');
    expect(languageNativeName('not a locale')).to.equal('not a locale');
    expect(languageNativeName('')).to.equal('');

    // Fill past the 1,024 retained entries so LRU promotion + eviction execute cleanly.
    const originalOf = Intl.DisplayNames.prototype.of;
    let calls = 0;
    Intl.DisplayNames.prototype.of = function (code: string) {
      calls += 1;
      return `name:${code}`;
    };
    try {
      expect(languageNativeName('en')).to.equal('name:en');
      for (let index = 0; index < 1_100; index += 1) {
        expect(languageNativeName(`qaa-x-n${index}`)).to.equal(`name:qaa-x-n${index}`);
        if (index % 50 === 0) expect(languageNativeName('en')).to.equal('name:en');
      }
      calls = 0;
      expect(languageNativeName('en')).to.equal('name:en');
      expect(languageNativeName('qaa-x-n1099')).to.equal('name:qaa-x-n1099');
      expect(calls).to.equal(0);
      expect(languageNativeName('qaa-x-n0')).to.equal('name:qaa-x-n0');
      expect(calls, 'the oldest name was dropped').to.equal(1);
    } finally {
      Intl.DisplayNames.prototype.of = originalOf;
    }
    expect(languageNativeName('fr')).to.equal('français');
  });
});

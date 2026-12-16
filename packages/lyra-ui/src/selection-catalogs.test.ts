import { expect } from '@open-wc/testing';
import { COUNTRY_CODES, resolveCountryNames } from './countries.js';
import { UNIT_CODES, resolveUnitNames } from './units.js';
import { getTimeZoneCodes } from './time-zones.js';

describe('public selection catalogs', () => {
  it('provides an immutable ISO country catalog and localized caller-ordered display rows', () => {
    expect(COUNTRY_CODES.length).to.equal(249);
    expect(new Set(COUNTRY_CODES).size).to.equal(249);
    expect(Object.isFrozen(COUNTRY_CODES)).to.equal(true);
    const rows = resolveCountryNames([
      { code: ' fr ', group: 'Nearby' },
      { code: 'DE', label: 'Our German office', disabled: true },
      { code: 'FR', label: 'Duplicate' },
    ], 'en');
    expect(rows.map((row) => row.code)).to.deep.equal(['FR', 'DE']);
    expect(rows[0]!.label).to.equal('France');
    expect(rows[0]!.group).to.equal('Nearby');
    expect(rows[1]!.label).to.equal('Our German office');
    expect(rows[1]!.searchText).to.include('Germany');
    expect(rows[1]!.disabled).to.equal(true);
    expect(Object.isFrozen(rows)).to.equal(true);
    expect(Object.isFrozen(rows[0])).to.equal(true);
    expect(resolveCountryNames(['DE'], 'fr')[0]!.label).to.equal('Allemagne');
    expect(resolveCountryNames([], 'en')).to.deep.equal([]);
  });

  it('does not invoke catalog getters at public helper boundaries', () => {
    let reads = 0;
    const entry = Object.defineProperty({}, 'code', {
      get() { reads++; throw new Error('Catalog getters must not execute.'); },
    });
    const hostile = [entry] as unknown as readonly string[];
    expect(resolveCountryNames(hostile, 'en').length).to.equal(0);
    expect(resolveUnitNames(hostile, 'en').length).to.equal(0);
    expect(reads).to.equal(0);
  });

  it('reuses resolved unit names across calls instead of rebuilding two formatters per unit', () => {
    const Original = Intl.NumberFormat;
    let constructed = 0;
    Intl.NumberFormat = new Proxy(Original, {
      construct(target, args, newTarget) {
        constructed++;
        return Reflect.construct(target, args, newTarget);
      },
    });
    try {
      resolveUnitNames(UNIT_CODES, 'sw');
      constructed = 0;
      for (let call = 0; call < 3; call++) resolveUnitNames(UNIT_CODES, 'sw');
      expect(constructed).to.equal(0);
    } finally {
      Intl.NumberFormat = Original;
    }
  });

  it('localizes standard units while retaining custom identifiers and supplied symbols', () => {
    expect(UNIT_CODES).to.include('kilometer');
    expect(UNIT_CODES).to.include('microsecond');
    expect(Object.isFrozen(UNIT_CODES)).to.equal(true);
    const entries = [
      { code: 'kilometer' },
      { code: 'kWh', label: 'Energy', symbol: 'kWh', group: 'Electricity' },
    ];
    const en = resolveUnitNames(entries, 'en');
    const fr = resolveUnitNames(entries, 'fr');
    expect(en[0]!.label).to.equal('kilometer');
    expect(fr[0]!.label).to.equal('kilomètre');
    expect(en[0]!.symbol).to.equal('km');
    expect(en[1]!.code).to.equal('kWh');
    expect(en[1]!.label).to.equal('Energy');
    expect(en[1]!.symbol).to.equal('kWh');
    expect(en[1]!.group).to.equal('Electricity');
    entries[1]!.label = 'Changed later';
    expect(en[1]!.label).to.equal('Energy');
    expect(Object.isFrozen(en[1])).to.equal(true);
    expect(resolveUnitNames([], 'en')).to.deep.equal([]);
  });

  it('resolves an omitted catalog to no rows', () => {
    expect(resolveCountryNames(undefined as unknown as readonly string[], 'en')).to.deep.equal([]);
    expect(resolveCountryNames(null as unknown as readonly string[], 'en')).to.deep.equal([]);
    expect(resolveUnitNames(undefined as unknown as readonly string[], 'en')).to.deep.equal([]);
    expect(resolveUnitNames(null as unknown as readonly string[], 'en')).to.deep.equal([]);
    expect(resolveCountryNames(['DE'], 'en').length).to.equal(1);
  });

  it('keeps each country code as its name when region names are unavailable', () => {
    const descriptor = Object.getOwnPropertyDescriptor(Intl, 'DisplayNames');
    Object.defineProperty(Intl, 'DisplayNames', {
      configurable: true,
      writable: true,
      value: class { constructor() { throw new RangeError('region names unavailable'); } },
    });
    try {
      const rows = resolveCountryNames([{ code: 'DE' }, { code: 'FR', label: 'Custom' }], 'is-IS');
      expect(rows.map((row) => row.label)).to.deep.equal(['DE', 'Custom']);
      expect(rows.map((row) => row.searchText)).to.deep.equal(['DE DE DE', 'FR FR Custom']);
    } finally {
      if (descriptor) Object.defineProperty(Intl, 'DisplayNames', descriptor);
    }
    expect(resolveCountryNames(['DE'], 'is-IS')[0]!.label, 'the failure was not cached').to.not.equal('DE');
  });

  it('keeps resolving unit names after the per-locale name cache reaches its bound', () => {
    const labels = new Set<string>();
    for (let index = 0; index < 1100; index++) labels.add(resolveUnitNames(['meter'], `bad_${index}`)[0]!.label);
    expect([...labels]).to.deep.equal(['meter']);
    for (let index = 0; index < 1100; index++) resolveUnitNames([`custom-unit-${index}`], 'en');
    expect(resolveUnitNames(['meter'], 'fr')[0]!.label).to.equal('mètre');
    expect(resolveUnitNames(['meter'], 'en')[0]!.symbol).to.equal('m');
  });

  it('preserves separator literals in compound ECMA-402 unit names and caches under canonicalized locales', () => {
    const compound = resolveUnitNames(['megabyte-per-second', 'kilometer-per-hour'], 'en');
    expect(compound[0]!.label).to.equal('megabyte per second');
    expect(compound[0]!.symbol).to.equal('MB/s');
    expect(compound[1]!.label).to.equal('kilometer per hour');
    expect(compound[1]!.symbol).to.equal('km/h');

    const Original = Intl.NumberFormat;
    let constructed = 0;
    Intl.NumberFormat = new Proxy(Original, {
      construct(target, args, newTarget) {
        constructed += 1;
        return Reflect.construct(target, args, newTarget);
      },
    });
    try {
      resolveUnitNames(['meter'], 'en-US');
      resolveUnitNames(['meter'], 'en');
      constructed = 0;
      for (const locale of ['en_US', 'EN-us', '  en-US  ', 'bad_a', 'bad_b', 'auto']) {
        resolveUnitNames(['meter'], locale);
      }
      expect(constructed).to.equal(0);
    } finally {
      Intl.NumberFormat = Original;
    }
  });

  it('joins unit text that surrounds the number without keeping the gap the number left', () => {
    const name = (code: string, locale: string) => resolveUnitNames([code], locale)[0]!;
    // Chinese and Japanese put no space between the two halves.
    expect(name('celsius', 'ja').label).to.equal('摂氏度');
    expect(name('fahrenheit', 'ja').label).to.equal('華氏度');
    expect(name('celsius', 'zh-TW').label).to.equal('攝氏度');
    expect(name('fahrenheit', 'zh-TW').label).to.equal('華氏度');
    expect(name('kilometer-per-hour', 'ja').label).to.equal('時速キロメートル');
    expect(name('kilometer-per-hour', 'zh-TW').label).to.equal('每小時公里');
    // A suffix written against the number joins the word before it; two words stay apart.
    expect(name('celsius', 'ko').label).to.equal('섭씨도');
    expect(name('kilometer-per-hour', 'ko').label).to.equal('시속 킬로미터');
    expect(name('fluid-ounce', 'sw').label).to.equal('aunsi ya ujazo');
    expect(name('mile-scandinavian', 'sw').label).to.equal('maili ya skandinavia');
    expect(name('kilometer-per-hour', 'sw').label).to.equal('kilomita kwa saa');
    expect(name('kilometer-per-hour', 'sw').symbol).to.equal('km/saa');
    // The direction mark beside the number goes with it.
    expect(name('megabyte-per-second', 'he').symbol).to.match(/^MB\/\S+$/u);
    expect(name('megabyte-per-second', 'he').symbol).not.to.include('\u200f');
  });

  it('never leaves doubled spaces, edge spaces or edge direction marks in a unit name', () => {
    const codes = [...UNIT_CODES, 'kilometer-per-hour', 'mile-per-hour', 'meter-per-second', 'megabyte-per-second', 'liter-per-kilogram'];
    const bad: string[] = [];
    for (const locale of ['ar', 'cy', 'de', 'en', 'fa', 'fr', 'he', 'hi', 'ja', 'km', 'ko', 'lo', 'my', 'pl', 'pt', 'ru', 'sd', 'si', 'sw', 'th', 'tr', 'ur', 'vi', 'zh', 'zh-HK', 'zh-TW']) {
      for (const row of resolveUnitNames(codes, locale)) {
        for (const text of [row.label, row.symbol ?? '']) {
          if (text === '' || text.trim() !== text || /\s{2}|^[\u200e\u200f\u061c]|[\u200e\u200f\u061c]$/u.test(text)) bad.push(`${locale} ${row.code} ${JSON.stringify(text)}`);
        }
      }
    }
    expect(bad).to.deep.equal([]);
  });

  it('returns UTC and runtime time zones without duplicates or current-zone inference', () => {
    const codes = getTimeZoneCodes();
    expect(codes[0]).to.equal('UTC');
    expect(new Set(codes).size).to.equal(codes.length);
    expect(codes.length).to.be.at.most(1024);
    expect(Object.isFrozen(codes)).to.equal(true);
  });

  it('retains UTC when the runtime cannot enumerate time zones', () => {
    const descriptor = Object.getOwnPropertyDescriptor(Intl, 'supportedValuesOf');
    try {
      Object.defineProperty(Intl, 'supportedValuesOf', { configurable: true, value: undefined });
      expect(getTimeZoneCodes()).to.deep.equal(['UTC']);
    } finally {
      if (descriptor) Object.defineProperty(Intl, 'supportedValuesOf', descriptor);
      else Reflect.deleteProperty(Intl, 'supportedValuesOf');
    }
  });
});

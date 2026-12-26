import { expect } from '@open-wc/testing';
import {
  formatISO,
  localeWeekend,
  monthMatrix,
  monthTitle,
  resolveFirstDayOfWeek,
  weekdayLabels,
} from './calendar-core.js';

describe('calendar-core', () => {
  it('constructs each monthMatrix cell independently so a midnight DST jump does not drift later cells', () => {
    const originalSetFullYear = Date.prototype.setFullYear;
    const originalSetDate = Date.prototype.setDate;
    const applyMidnightSpringForward = (date: Date): void => {
      if (date.getFullYear() === 2026 && date.getMonth() === 9 && date.getDate() === 18 && date.getHours() === 0) {
        date.setHours(1, 0, 0, 0);
      }
    };
    try {
      Date.prototype.setFullYear = function (this: Date, ...args: Parameters<Date['setFullYear']>) {
        const result = originalSetFullYear.apply(this, args);
        applyMidnightSpringForward(this);
        return result;
      };
      Date.prototype.setDate = function (this: Date, ...args: Parameters<Date['setDate']>) {
        const result = originalSetDate.apply(this, args);
        applyMidnightSpringForward(this);
        return result;
      };

      const cells = monthMatrix(2026, 9, 0).flat();
      expect(cells).to.have.length(42);
      const dstDay = cells.find((cell) => formatISO(cell) === '2026-10-18');
      const dayAfter = cells.find((cell) => formatISO(cell) === '2026-10-19');
      expect(dstDay?.getHours()).to.equal(1);
      expect(dayAfter?.getHours()).to.equal(0);
      expect(cells.filter((cell) => cell.getHours() !== 0).map((cell) => formatISO(cell))).to.deep.equal(['2026-10-18']);
    } finally {
      Date.prototype.setFullYear = originalSetFullYear;
      Date.prototype.setDate = originalSetDate;
    }
  });

  it('memoizes localeFirstDayOfWeek per normalized locale without reconstructing Intl.Locale', () => {
    const descriptor = Object.getOwnPropertyDescriptor(Intl, 'Locale')!;
    const originalLocale = Intl.Locale;
    let constructions = 0;
    try {
      const proxy = new Proxy(originalLocale, {
        construct(target, args, newTarget) {
          constructions += 1;
          return Reflect.construct(target, args, newTarget);
        },
      });
      Object.defineProperty(Intl, 'Locale', { ...descriptor, value: proxy });

      expect(resolveFirstDayOfWeek('auto', 'en-GB')).to.equal(1);
      expect(resolveFirstDayOfWeek('auto', 'en-gb')).to.equal(1);
      expect(resolveFirstDayOfWeek('auto', ' EN-gb ')).to.equal(1);
      expect(constructions).to.equal(1);

      // Sunday (0) is falsy and must still hit the cache on subsequent lookups.
      expect(resolveFirstDayOfWeek('auto', 'en-US')).to.equal(0);
      expect(resolveFirstDayOfWeek('auto', 'en-us')).to.equal(0);
      expect(constructions).to.equal(2);

      // Invalid locales also memoize their fallback instead of re-throwing on every lookup.
      expect(resolveFirstDayOfWeek('auto', 'not_a_locale')).to.equal(0);
      expect(resolveFirstDayOfWeek('auto', 'NOT_A_LOCALE')).to.equal(0);
      expect(constructions).to.equal(3);

      // Sharing the unified week-info cache means localeWeekend reuses the already-read locale.
      expect([...localeWeekend('en-GB')]).to.deep.equal([6, 0]);
      expect([...localeWeekend('en-US')]).to.deep.equal([6, 0]);
      expect(constructions).to.equal(3);

      // Bounded 256-entry cache evicts cleanly when exceeded.
      for (let i = 0; i < 260; i += 1) {
        expect(resolveFirstDayOfWeek('auto', `en-US-x-cap${i}`)).to.equal(0);
      }
    } finally {
      Object.defineProperty(Intl, 'Locale', descriptor);
    }
  });

  it('matches native Intl.Locale weekInfo for common fast-path locales', () => {
    for (const tag of ['en', 'en-US', 'en-GB', 'fr', 'de-DE', 'ja-JP', 'sv-SE']) {
      const l = new Intl.Locale(tag) as Intl.Locale & {
        weekInfo?: { firstDay: number; weekend?: readonly number[] };
        getWeekInfo?: () => { firstDay: number; weekend?: readonly number[] };
      };
      const info = l.weekInfo ?? l.getWeekInfo?.();
      if (!info) continue;
      expect(resolveFirstDayOfWeek('auto', tag), tag).to.equal(info.firstDay % 7);
      if (Array.isArray(info.weekend)) {
        expect([...localeWeekend(tag)], tag).to.deep.equal(info.weekend.map((d) => d % 7));
      }
    }
  });

  it('memoizes weekdayLabels and monthTitle per locale without re-formatting, and returns fresh mutable arrays', () => {
    const descriptor = Object.getOwnPropertyDescriptor(Intl, 'DateTimeFormat')!;
    const originalDtf = Intl.DateTimeFormat;
    let formatCalls = 0;
    const proxy = new Proxy(originalDtf, {
      construct(target, args, newTarget) {
        const instance = Reflect.construct(target, args, newTarget) as Intl.DateTimeFormat;
        const boundFormat = instance.format.bind(instance);
        Object.defineProperty(instance, 'format', {
          configurable: true,
          value: (date?: Date | number) => {
            formatCalls += 1;
            return boundFormat(date);
          },
        });
        return instance;
      },
    });
    Object.defineProperty(Intl, 'DateTimeFormat', { ...descriptor, value: proxy });
    try {
      const sunStart = weekdayLabels(0, 'short', 'en-US-x-memo');
      expect(sunStart).to.have.length(7);
      const afterFirstWeekdays = formatCalls;
      expect(afterFirstWeekdays).to.equal(7);

      // Different start day reuses the cached Sunday-to-Saturday tuple without re-formatting.
      const monStart = weekdayLabels(1, 'short', 'en-US-x-memo');
      expect(monStart).to.deep.equal([...sunStart.slice(1), sunStart[0]]);
      expect(formatCalls).to.equal(afterFirstWeekdays);

      // Mutating the returned array must not poison the cache.
      monStart[0] = 'MUTATED';
      expect(weekdayLabels(1, 'short', 'en-US-x-memo')[0]).to.equal(sunStart[1]);

      const title1 = monthTitle(2026, 3, 'en-US-x-memo');
      const afterFirstTitle = formatCalls;
      expect(afterFirstTitle).to.equal(afterFirstWeekdays + 1);
      expect(monthTitle(2026, 3, 'en-US-x-memo')).to.equal(title1);
      expect(formatCalls).to.equal(afterFirstTitle);

      // Normalized weekend cache hits across casing/whitespace.
      expect([...localeWeekend(' EN-us ')]).to.deep.equal([...localeWeekend('en-US')]);

      // Default locale + non-finite firstDayOfWeek paths and bounded cache evictions work cleanly.
      expect(weekdayLabels(Number.NaN, 'short')).to.have.length(7);
      expect(monthTitle(2026, 3)).to.be.a('string').and.not.be.empty;
      for (let i = 0; i < 66; i += 1) {
        expect(weekdayLabels(0, 'short', `en-US-x-w${i}`)).to.have.length(7);
        expect(localeWeekend(`en-US-x-k${i}`).length).to.be.greaterThan(0);
      }
      for (let m = 0; m < 130; m += 1) {
        expect(monthTitle(2000 + Math.floor(m / 12), m % 12, 'en-US-x-evict')).to.be.a('string').and.not.be.empty;
      }
    } finally {
      Object.defineProperty(Intl, 'DateTimeFormat', descriptor);
    }
  });
});

it('uses the English weekend when no locale is given', () => {
  expect([localeWeekend(), localeWeekend(' ')]).to.deep.equal([localeWeekend('en'), localeWeekend('en')]);
});

it('retains hot weekday, month-title, and week-info entries via single-entry LRU eviction past capacity', () => {
  const dtfDescriptor = Object.getOwnPropertyDescriptor(Intl, 'DateTimeFormat')!;
  const localeDescriptor = Object.getOwnPropertyDescriptor(Intl, 'Locale')!;
  let formatCalls = 0;
  let localeConstructions = 0;
  const dtfProxy = new Proxy(Intl.DateTimeFormat, {
    construct(target, args, newTarget) {
      const instance = Reflect.construct(target, args, newTarget) as Intl.DateTimeFormat;
      const boundFormat = instance.format.bind(instance);
      Object.defineProperty(instance, 'format', {
        configurable: true,
        value: (date?: Date | number) => {
          formatCalls += 1;
          return boundFormat(date);
        },
      });
      return instance;
    },
  });
  const localeProxy = new Proxy(Intl.Locale, {
    construct(target, args, newTarget) {
      localeConstructions += 1;
      return Reflect.construct(target, args, newTarget);
    },
  });
  Object.defineProperty(Intl, 'DateTimeFormat', { ...dtfDescriptor, value: dtfProxy });
  Object.defineProperty(Intl, 'Locale', { ...localeDescriptor, value: localeProxy });
  try {
    // Seed a hot weekday locale, then fill beyond 64 distinct locales while touching the hot key.
    weekdayLabels(0, 'short', 'en-US-x-hot-wd');
    for (let i = 0; i < 70; i += 1) {
      weekdayLabels(0, 'short', `en-US-x-cold-wd${i}`);
      if (i % 16 === 0) weekdayLabels(0, 'short', 'en-US-x-hot-wd');
    }
    const beforeHotWd = formatCalls;
    weekdayLabels(0, 'short', 'en-US-x-hot-wd');
    expect(formatCalls, 'hot weekdayLabels entry survived eviction').to.equal(beforeHotWd);
    weekdayLabels(0, 'short', 'en-US-x-cold-wd0');
    expect(formatCalls, 'oldest cold weekdayLabels entry was evicted').to.be.greaterThan(beforeHotWd);

    // Seed a hot monthTitle entry, then fill beyond 128 months while touching the hot key.
    monthTitle(2026, 0, 'en-US-x-hot-mt');
    for (let m = 0; m < 135; m += 1) {
      monthTitle(2000 + Math.floor(m / 12), m % 12, 'en-US-x-cold-mt');
      if (m % 32 === 0) monthTitle(2026, 0, 'en-US-x-hot-mt');
    }
    const beforeHotMt = formatCalls;
    monthTitle(2026, 0, 'en-US-x-hot-mt');
    expect(formatCalls, 'hot monthTitle entry survived eviction').to.equal(beforeHotMt);
    monthTitle(2000, 0, 'en-US-x-cold-mt');
    expect(formatCalls, 'oldest cold monthTitle entry was evicted').to.be.greaterThan(beforeHotMt);

    // Seed a hot week-info locale, then fill beyond 256 locales while touching the hot key.
    resolveFirstDayOfWeek('auto', 'en-US-x-hot-wi');
    for (let i = 0; i < 265; i += 1) {
      resolveFirstDayOfWeek('auto', `en-US-x-cold-wi${i}`);
      if (i % 64 === 0) resolveFirstDayOfWeek('auto', 'en-US-x-hot-wi');
    }
    const beforeHotWi = localeConstructions;
    resolveFirstDayOfWeek('auto', 'en-US-x-hot-wi');
    expect(localeConstructions, 'hot weekInfo entry survived eviction').to.equal(beforeHotWi);
    resolveFirstDayOfWeek('auto', 'en-US-x-cold-wi0');
    expect(localeConstructions, 'oldest cold weekInfo entry was evicted').to.be.greaterThan(beforeHotWi);
  } finally {
    Object.defineProperty(Intl, 'DateTimeFormat', dtfDescriptor);
    Object.defineProperty(Intl, 'Locale', localeDescriptor);
  }
});

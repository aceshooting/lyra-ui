import { expect } from '@open-wc/testing';
import { formatISO, monthMatrix, resolveFirstDayOfWeek } from './calendar-core.js';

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
    } finally {
      Object.defineProperty(Intl, 'Locale', descriptor);
    }
  });
});

import { expect } from '@open-wc/testing';
import { localeWeekend, resolveFirstDayOfWeek } from './calendar-core.js';

/** Runs `run` with `Intl.Locale` replaced, as on an engine with other week-info support. */
function withLocale(value: unknown, run: () => void): void {
  const native = Intl.Locale;
  Object.defineProperty(Intl, 'Locale', { configurable: true, writable: true, value });
  try { run(); } finally { Object.defineProperty(Intl, 'Locale', { configurable: true, writable: true, value: native }); }
}

describe('calendar-core locale week information', () => {
  it('falls back to Sunday and a Saturday/Sunday weekend for blank, malformed or unsupported locales', () => {
    expect(resolveFirstDayOfWeek('auto', '   ')).to.equal(0);
    expect(resolveFirstDayOfWeek('auto', 'not a locale')).to.equal(0);
    expect([...localeWeekend('not a locale')]).to.deep.equal([6, 0]);
    expect([...localeWeekend('')]).to.deep.equal([...localeWeekend('en')]);
    withLocale(undefined, () => { expect(resolveFirstDayOfWeek('auto', 'fr')).to.equal(0); });
  });

  it('re-reads a locale when the engine gains week information, in either spelling', () => {
    class Getter { get weekInfo(): object { return { firstDay: 6, weekend: [5] }; } }
    class Method { getWeekInfo(): object { return { firstDay: 3, weekend: [5] }; } }
    class Value {}
    Object.defineProperty(Value.prototype, 'weekInfo', { configurable: true, value: { firstDay: 7 } });
    withLocale(Getter, () => { expect(resolveFirstDayOfWeek('auto', 'en-x-probe')).to.equal(6); });
    withLocale(Method, () => {
      expect(resolveFirstDayOfWeek('auto', 'en-x-probe')).to.equal(3);
      expect([...localeWeekend('en-x-method')]).to.deep.equal([5]);
    });
    withLocale(Value, () => { expect(resolveFirstDayOfWeek('auto', 'en-x-probe')).to.equal(0); });
  });

  it('keeps answering correctly after many distinct locales', () => {
    const first = resolveFirstDayOfWeek('auto', 'en-US');
    const weekend = [...localeWeekend('en-US')];
    for (let index = 0; index < 70; index++) {
      const tag = `en-US-x-v${index}`;
      expect(resolveFirstDayOfWeek('auto', tag), tag).to.equal(first);
      expect([...localeWeekend(tag)], tag).to.deep.equal(weekend);
    }
    expect(resolveFirstDayOfWeek('auto', 'en-US')).to.equal(first);
  });
});

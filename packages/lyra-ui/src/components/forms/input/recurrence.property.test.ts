import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { describeRecurrence, nextRecurrences, parseRecurrence } from './recurrence.js';

it('matches generated hourly steps against minute-by-minute UTC enumeration', async () => {
  await fc.assert(fc.property(fc.integer({ min: 1, max: 59 }), fc.integer({ min: 0, max: 1439 }), (step, start) => {
    const expected: number[] = [];
    for (let m = start + 1; expected.length < 3; m++) {
      if ((m % 60) % step === 0) expected.push(m * 60_000);
    }
    const dates = nextRecurrences(`*/${step} * * * *`, 'UTC', new Date(start * 60_000), 3);
    expect(dates.map(date => date.getTime())).to.deep.equal(expected);
  }), propertyRuns());
});

it('bounds arbitrary cron input and rejects corrupt field syntax', async () => {
  await fc.assert(fc.property(fc.string(), suffix => {
    expect(parseRecurrence(`0 9 * * MON!${suffix}`)).to.equal(undefined);
  }), propertyRuns());
});

it('filters malformed ranges and steps while preserving Sunday aliases and mixed lists', () => {
  for (const expression of ['*', '0 1 * * SUN-FUNDAY', '0 1 * * *-5', '0 1 * JAN-DEC/0 *',
    '0 1 * SEP-APR *', '0/9007199254740992 1 * * *', '*'.repeat(513)]) {
    expect(parseRecurrence(expression), expression).to.equal(undefined);
  }
  const parsed = parseRecurrence('1,2-8/3,1 9 * feb-apr 0,7,SUN');
  expect(parsed?.minute.values).to.deep.equal([1, 2, 5, 8]);
  expect(parsed?.month.values).to.deep.equal([2, 3, 4]);
  expect(parsed?.weekday.values).to.deep.equal([0]);
  const after = new Date('2024-06-01T22:00:00Z');
  expect(nextRecurrences('0 9 * * 7', 'Asia/Kathmandu', after, 1)[0]?.toISOString()).to.equal('2024-06-02T03:15:00.000Z');
  expect(nextRecurrences('0 9 * * 0', '', after, 2)).to.deep.equal([]);
  expect(nextRecurrences('0 9 * * 0', 'UTC', new Date(NaN), 2)).to.deep.equal([]);
});

it('describes frequency, restricted hours and alternative days in the requested locale', () => {
  const locale = 'en-GB';
  const unit = (value: string) => new Intl.NumberFormat(locale, {
    style: 'unit', unit: value, unitDisplay: 'long',
  }).format(1);
  expect(describeRecurrence('* * * * *', locale)).to.equal(unit('minute'));
  const hourly = describeRecurrence('17 * * * *', locale);
  expect(hourly).to.include(unit('hour'));
  expect(hourly).to.include('17');
  expect(describeRecurrence('45 11 * * *', locale)).to.include(unit('day'));
  const alternative = describeRecurrence('5,35 9,17 13 * FRI', locale);
  for (const fragment of ['5', '35', '9', '17', '13', ' or ', 'Friday']) {
    expect(alternative).to.include(fragment);
  }
  expect(describeRecurrence('0 12 1-31 * MON', locale)).to.include(' or ');
});

it('stops cleanly at the representable date limits', () => {
  for (const timestamp of [-8.64e15, 8.64e15]) {
    expect(nextRecurrences('* * * * *', 'UTC', new Date(timestamp), 2)).to.deep.equal([]);
  }
});

it('rejects names in fields that have none', () => {
  expect(parseRecurrence('MON 9 * * *')).to.equal(undefined);
});

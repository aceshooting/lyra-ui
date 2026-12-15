import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-format-bytes.js';
import type { LyraFormatBytes } from './format-bytes.class.js';
import { getLyraLocale, setLyraLocale } from '../../../internal/localization-runtime.js';

const text = (el: LyraFormatBytes): string => (el.shadowRoot?.textContent ?? '').trim().replace(/\s/gu, ' ');

it('words a short base-rung rate with the symbol its kilo rate uses', async () => {
  const el = await fixture<LyraFormatBytes>(html`<lr-format-bytes value="20" per="second" locale="en"></lr-format-bytes>`);
  expect(text(el)).to.equal('20 B/s');
  el.value = 1500;
  await el.updateComplete;
  expect(text(el)).to.equal('1.5 kB/s');
});

it('renders the fallback slot when the platform formatter throws', async () => {
  const proto = Intl.NumberFormat.prototype;
  const original = { format: Object.getOwnPropertyDescriptor(proto, 'format')!, formatToParts: proto.formatToParts };
  const fail = (): never => { throw new RangeError('unit formatting unavailable'); };
  Object.defineProperty(proto, 'format', { configurable: true, get: () => fail });
  proto.formatToParts = fail;
  try {
    const el = await fixture<LyraFormatBytes>(html`<lr-format-bytes value="20" locale="en">n/a</lr-format-bytes>`);
    expect(el.shadowRoot!.querySelector('slot') !== null).to.equal(true);
  } finally {
    Object.defineProperty(proto, 'format', original.format);
    proto.formatToParts = original.formatToParts;
  }
});

it('words an IEC rate through the unregistered English pattern and a .strings override', async () => {
  const el = await fixture<LyraFormatBytes>(html`<lr-format-bytes locale="en" unit-names="iec" per="second" value="1536"></lr-format-bytes>`);
  expect(text(el)).to.match(/^1\.5 ?KiB\/s$/u);
  el.strings = { formatIecUnit: '[{prefix}{symbol}]' };
  await el.updateComplete;
  expect(text(el)).to.match(/^1\.5 ?\[KiB\]\/s$/u);
});

it('falls back to English when the engine rejects both the requested and active locale', async () => {
  const rejected = 'tcy-IN';
  const previousLocale = getLyraLocale();
  const original = Intl.NumberFormat;
  Intl.NumberFormat = new Proxy(original, {
    construct(target, args: unknown[]) {
      if (args[0] === rejected) throw new RangeError('locale unavailable');
      return Reflect.construct(target, args);
    },
  });
  try {
    setLyraLocale(rejected);
    const el = await fixture<LyraFormatBytes>(html`<lr-format-bytes locale=${rejected} value="1500">n/a</lr-format-bytes>`);
    expect(text(el)).to.equal('1.5 kB');
    expect(el.shadowRoot!.querySelector('slot') === null).to.equal(true);
  } finally {
    Intl.NumberFormat = original;
    setLyraLocale(previousLocale);
  }
});

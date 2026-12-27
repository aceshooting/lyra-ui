import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { captureConsoleWarnings } from '../../../../test/flag-fixtures.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import '../../lr-locale-picker.js';
import '../../lr-phone-input.js';
import { setFlagUrlResolver, type LyraFlag } from '../../lr-flag.js';

const image = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/%3E';
/** Esperanto has no country, so its flag is never asked for. */
const locales = ['en', 'de', 'eo'];
const adapter = {
  countries: [{ code: 'LU', callingCode: '352' }],
  parse: (value: string) => ({ e164: value, country: 'LU', formatted: value, valid: true, possible: true }),
  format: (value: string) => value,
};
const cases: Readonly<Record<string, readonly [TemplateResult, number]>> = {
  'lr-locale-picker': [html`<lr-locale-picker label="A" value="en" open .locales=${locales}></lr-locale-picker>`, 4],
  'lr-locale-picker with only a flag': [html`<lr-locale-picker label="A" value="en" trigger-display="flag" .locales=${locales}></lr-locale-picker>`, 1],
  'lr-phone-input': [html`<lr-phone-input label="A" flags default-country="LU" .adapter=${adapter}></lr-phone-input>`, 1],
};
const flagsIn = (host: Element): LyraFlag[] => [...host.shadowRoot!.querySelectorAll<LyraFlag>('lr-flag')];
const announced = (): string => [...document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}]`)].map((el) => el.textContent).join('');
const settled = (flags: LyraFlag[]): boolean => flags.every((flag) => flag.hasUpdated && !flag.loading);

describe('a flag beside a name', () => {
  afterEach(() => setFlagUrlResolver(null));

  for (const [name, [markup, count]] of Object.entries(cases)) for (const [reason, resolver] of [
    ['no resolver is registered', null],
    ['the resolver does not know the code', async () => undefined],
    ['the resolver fails', async () => { throw new Error('offline'); }],
    ['the image is broken', async () => 'data:image/png;base64,AAAA'],
  ] as const) {
    it(`${name}: shows nothing in its place when ${reason}`, async () => {
      setFlagUrlResolver(resolver);
      const { result: flags, warnings } = await captureConsoleWarnings(async () => {
        const host = (await fixture<HTMLElement>(html`<div>${markup}</div>`)).firstElementChild!;
        await waitUntil(() => flagsIn(host).length === count && settled(flagsIn(host)), 'the flags settle');
        // wait-reason: a failed flag is announced 100 ms after it failed.
        await aTimeout(150);
        return flagsIn(host);
      });
      expect(warnings.filter((text) => text.includes('no flag resolver')).length).to.equal(resolver === null ? 1 : 0);
      expect(announced()).to.not.contain('Flag unavailable');
      const widths = flags.map((flag) => flag.getBoundingClientRect().width);
      const errors = flags.filter((flag) => (flag.shadowRoot!.querySelector('[part="error"]')?.getClientRects().length ?? 0) > 0);
      expect(errors.length, 'no error text').to.equal(0);
      expect(widths[0], 'no gap in the trigger').to.equal(0);
      const rows = widths.slice(1);
      expect(rows.every((width) => width === 0), `no empty flag column: ${rows.join()}`).to.equal(true);
      const text = flags[0]!.parentElement!.querySelector('[part="trigger-label"], [part="country-code"]')!;
      expect(text.getBoundingClientRect().width, 'the name shows').to.be.greaterThan(10);
      setFlagUrlResolver(async () => image);
      await waitUntil(() => flags[0]!.getBoundingClientRect().width > 0 && settled(flags), 'a later resolver brings the flag');
      const restored = flags.slice(1).map((flag) => flag.getBoundingClientRect().width);
      expect(restored.every((width) => width > 0 && width === restored[0]), 'the missing Esperanto flag keeps its alignment box').to.equal(true);
    });
  }

  it('keeps the error text and the announcement of a standalone lr-flag', async () => {
    const { result: flag } = await captureConsoleWarnings(async () => {
      const el = await fixture<LyraFlag>(html`<lr-flag country="fr"></lr-flag>`);
      await waitUntil(() => settled([el]) && announced().includes('Flag unavailable'), 'it is announced');
      return el;
    });
    expect(flag.shadowRoot!.querySelector('[part="error"]')!.getBoundingClientRect().width).to.be.greaterThan(10);
  });
});

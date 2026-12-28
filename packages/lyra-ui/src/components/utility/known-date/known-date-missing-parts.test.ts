import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-known-date.js';
import type { LyraKnownDate, LyraKnownDateParts } from '../../lr-known-date.js';

it('shows empty fields for missing parts and for parts that are not a record', async () => {
  const el = await fixture<LyraKnownDate>(html`<lr-known-date label="Born"></lr-known-date>`);
  const shown = async (parts: unknown): Promise<string[]> => {
    el.parts = parts as LyraKnownDateParts;
    await el.updateComplete;
    return ['day', 'month', 'year'].map(name => el.shadowRoot!.querySelector<HTMLInputElement>(`input[data-field="${name}"]`)!.value);
  };
  expect(await shown({ day: 4, month: 5, year: 2024 })).to.deep.equal(['4', '5', '2024']);
  expect(await shown({ year: '2024' })).to.deep.equal(['', '', '2024']);
  expect(await shown({ day: '4' })).to.deep.equal(['4', '', '']);
  expect(await shown(null)).to.deep.equal(['', '', '']);
});

it('keeps the text of a part with spaces or signs and reports it as bad input', async () => {
  const el = await fixture<LyraKnownDate>(html`<lr-known-date label="Born"></lr-known-date>`);
  for (const parts of [
    { year: ' 2026', month: '03', day: '27' },
    { year: '2026', month: '+3', day: '27' },
    { year: '2026', month: '03', day: '7 ' },
  ]) {
    el.parts = parts;
    await el.updateComplete;
    expect([el.value, el.validity.badInput, el.parts], JSON.stringify(parts)).to.deep.equal(['', true, parts]);
  }
  el.parts = { year: '2026', month: '3', day: '7' };
  await el.updateComplete;
  expect([el.value, el.validity.badInput]).to.deep.equal(['2026-03-07', false]);
});

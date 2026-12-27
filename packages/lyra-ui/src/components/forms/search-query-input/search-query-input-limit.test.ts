import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-search-query-input.js';
import type { LyraSearchQueryInput } from '../../lr-search-query-input.js';

const mount = async (max: number): Promise<{ el: LyraSearchQueryInput; submitted: () => FormDataEntryValue | null }> => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-search-query-input name="q" label="Search" max-tokens=${max}></lr-search-query-input></form>`);
  return { el: form.querySelector('lr-search-query-input')!, submitted: () => new FormData(form).get('q') };
};

it('submits only the kept terms before the next update', async () => {
  const { el, submitted } = await mount(2);
  el.value = 'one two three';
  expect(submitted()).to.equal('one two');
  await el.updateComplete;
  expect(el.value).to.equal('one two');
  expect(submitted()).to.equal('one two');
});

it('keeps every term when the limit rises in the same task', async () => {
  const { el, submitted } = await mount(2);
  el.value = 'one two three';
  el.maxTokens = 3;
  await el.updateComplete;
  expect(el.value).to.equal('one two three');
  expect(submitted()).to.equal('one two three');
});

it('drops a term past the highest limit', async () => {
  const { el, submitted } = await mount(1000);
  el.value = Array.from({ length: 1001 }, (_, index) => `t${index}`).join(' ');
  expect(String(submitted()).endsWith(' t999')).to.equal(true);
  await el.updateComplete;
  expect(el.value.endsWith(' t999')).to.equal(true);
  el.value = 'one   ';
  await el.updateComplete;
  expect(submitted()).to.equal(el.value);
});

const terms = (count: number): string => Array.from({ length: count }, (_, index) => `t${index}`).join(' ');
const countOf = (value: FormDataEntryValue | null): number => String(value).split(' ').length;

for (const count of [1000, 1001]) {
  it(`shows and submits the same terms for ${count} terms at the highest limit`, async () => {
    const { el, submitted } = await mount(1000);
    el.value = terms(count);
    expect(countOf(submitted())).to.equal(1000);
    await el.updateComplete;
    expect(el.tokens.length).to.equal(1000);
    expect(countOf(submitted())).to.equal(1000);
  });
}

it('submits only the kept terms when the limit falls in the same task as the value', async () => {
  const { el, submitted } = await mount(50);
  el.value = 'one two three';
  el.maxTokens = 2;
  await el.updateComplete;
  expect(el.value).to.equal('one two');
  expect(submitted()).to.equal('one two');
});

it('keeps a control pristine when only the limit shortens its default, and restores the default on reset', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-search-query-input name="q" label="Search" max-tokens="1000" value=${terms(1001)}></lr-search-query-input></form>`);
  const el = form.querySelector<LyraSearchQueryInput>('lr-search-query-input')!;
  expect(countOf(new FormData(form).get('q'))).to.equal(1000);
  el.defaultValue = 'new default';
  await el.updateComplete;
  expect(el.value, 'a pristine control follows its default').to.equal('new default');
  el.defaultValue = terms(1001);
  await el.updateComplete;
  el.value = 'edited';
  await el.updateComplete;
  form.reset();
  expect(countOf(new FormData(form).get('q'))).to.equal(1000);
  await el.updateComplete;
  expect(el.tokens.length).to.equal(1000);
  el.defaultValue = 'after reset';
  await el.updateComplete;
  expect(el.value, 'a reset control is pristine again').to.equal('after reset');
});

it('trims the same text again after it was cleared, and after a reconnect', async () => {
  const { el, submitted } = await mount(2);
  const parent = el.parentElement!;
  for (const step of ['first', 'cleared', 'reconnected']) {
    el.value = '';
    await el.updateComplete;
    expect(submitted() ?? '', step).to.equal('');
    if (step === 'reconnected') {
      el.remove();
      parent.append(el);
    }
    el.value = '"one two" three four';
    expect(submitted(), step).to.equal('"one two" three');
    await el.updateComplete;
    expect(el.value, step).to.equal('"one two" three');
    expect(submitted(), step).to.equal('"one two" three');
  }
});

it('submits what a changed limit shows, before the next update and after it', async () => {
  const { el, submitted } = await mount(2);
  el.value = 'one two three';
  el.maxTokens = 3;
  expect(submitted(), 'raised').to.equal('one two three');
  el.maxTokens = 2;
  expect(submitted(), 'lowered').to.equal('one two');
  el.setAttribute('max-tokens', '3');
  expect(submitted(), 'raised by the attribute').to.equal('one two three');
  await el.updateComplete;
  expect([el.value, submitted()]).to.deep.equal(['one two three', 'one two three']);
  el.maxTokens = 2;
  expect(submitted(), 'lowered after an update').to.equal('one two');
  await el.updateComplete;
  expect([el.value, submitted()]).to.deep.equal(['one two', 'one two']);
});

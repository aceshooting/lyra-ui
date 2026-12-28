import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../lr-search-query-input.js';
import type { LyraSearchQueryInput } from '../../lr-search-query-input.js';

const mount = async (max: number): Promise<{ el: LyraSearchQueryInput; submitted: () => FormDataEntryValue | null }> => {
  const form = await fixture<HTMLFormElement>(html`<form @submit=${(event: Event) => event.preventDefault()}><lr-search-query-input name="q" label="Search" max-tokens=${max}></lr-search-query-input></form>`);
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

it('keeps every term when Enter follows a raised limit or new facets in the same task', async () => {
  const { el, submitted } = await mount(2);
  const searched: string[] = [];
  el.addEventListener('lr-search', (event) => { searched.push(event.detail.query); });
  const enter = () => el.shadowRoot!.querySelector('input')!
    .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
  el.value = 'one two three';
  el.maxTokens = 3;
  expect(el.tokens.length, 'raised').to.equal(3);
  enter();
  expect([el.value, submitted(), searched.pop()]).to.deep.equal(['one two three', 'one two three', 'one two three']);
  await el.updateComplete;
  el.maxTokens = 2;
  expect([el.tokens.length, submitted()], 'lowered').to.deep.equal([2, 'one two']);
  el.value = 'status:open extra1 extra2';
  el.facets = [{ key: 'STATUS', label: 'Status', options: [{ value: 'open', label: 'Open' }] }];
  expect(submitted(), 'facets').to.equal('STATUS:open extra1');
  enter();
  expect([el.value, submitted(), searched.pop()]).to.deep.equal(['STATUS:open extra1', 'STATUS:open extra1', 'STATUS:open extra1']);
});

it('keeps a control pristine, and an open edit uncommitted, when facets respell a filter', async () => {
  const facets = [{ key: 'STATUS', label: 'Status', options: [{ value: 'open', label: 'Open' }] }];
  const { el, submitted } = await mount(50);
  const changes: string[] = [];
  el.addEventListener('lr-change', (event) => { changes.push(event.detail.value); });
  el.defaultValue = 'status:open x';
  el.facets = facets;
  await el.updateComplete;
  expect(submitted()).to.equal('STATUS:open x');
  el.defaultValue = 'later';
  await el.updateComplete;
  expect(el.value, 'a pristine control follows its default').to.equal('later');
  el.facets = [];
  el.value = '';
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('input')!;
  input.value = 'status:open';
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  changes.length = 0;
  el.facets = facets;
  await el.updateComplete;
  input.dispatchEvent(new FocusEvent('blur'));
  expect(changes).to.deep.equal(['STATUS:open']);
});

it('leaves unfinished text alone when new facets or a new limit arrive with every key', async () => {
  const { el, submitted } = await mount(50);
  const facets = () => [{ key: 'STATUS', label: 'Status', options: [{ value: 'open', label: 'Open' }] }];
  const input = el.shadowRoot!.querySelector('input')!;
  const chips = () => [...el.shadowRoot!.querySelectorAll('[part="token"]')].length;
  let limit = 40;
  el.addEventListener('lr-input', () => { el.facets = facets(); el.maxTokens = limit--; });
  el.focus();
  await sendKeys({ type: 'foo bar status:open' });
  await el.updateComplete;
  expect([input.value, chips(), submitted()]).to.deep.equal(['foo bar status:open', 0, 'foo bar STATUS:open']);
  await sendKeys({ type: ' x' });
  await el.updateComplete;
  expect([input.value, chips(), submitted()]).to.deep.equal(['foo bar x', 1, 'STATUS:open foo bar x']);
  // The chips follow the new names beside the unfinished text.
  el.facets = [{ key: 'Status', label: 'Status' }];
  await el.updateComplete;
  expect([input.value, chips(), submitted()]).to.deep.equal(['foo bar x', 1, 'Status:open foo bar x']);
});

it('leaves unfinished text alone when the application adds facets and hands the value back', async () => {
  const { el, submitted } = await mount(50);
  el.addEventListener('lr-input', (event) => {
    el.facets = [{ key: 'STATUS', label: 'Status', options: [{ value: 'open', label: 'Open' }] }];
    el.value = event.detail.value;
  });
  el.focus();
  await sendKeys({ type: 'status:op' });
  await el.updateComplete;
  const shown = () => [el.shadowRoot!.querySelector('input')!.value, el.shadowRoot!.querySelectorAll('[part="token"]').length, submitted()];
  expect(shown()).to.deep.equal(['status:op', 0, 'STATUS:op']);
  el.value = 'other';
  await el.updateComplete;
  expect(shown()).to.deep.equal(['other', 0, 'other']);
});

describe('text past max-tokens', () => {
  const facets = [{ key: 'status', label: 'Status', options: [{ value: 'open', label: 'Open' }] }];
  const typed = async (text: string, max = 2) => {
    const { el, submitted } = await mount(max);
    el.facets = facets;
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector('input')!;
    const type = async (next: string): Promise<void> => {
      input.value = next;
      input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
      await el.updateComplete;
    };
    el.focus();
    await type(text);
    return { el, input, submitted, type };
  };
  const leave = {
    'the field is left': (_el: LyraSearchQueryInput, input: HTMLInputElement) => input.blur(),
    'Enter is pressed': (_el: LyraSearchQueryInput, input: HTMLInputElement) => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    },
  };
  for (const [name, act] of Object.entries(leave)) {
    it(`stays while it is edited and goes once ${name}`, async () => {
      const { el, input, submitted } = await typed('one two three');
      expect([input.value, el.value, submitted()]).to.deep.equal(['one two three', 'one two', 'one two']);
      act(el, input);
      await el.updateComplete;
      expect([input.value, el.value, submitted()]).to.deep.equal(['one two', 'one two', 'one two']);
      expect(sinkTexts('polite').join(' ')).to.include('2');
    });

    it(`keeps the terms before a filter past the limit once ${name}`, async () => {
      const { el, input, submitted } = await typed('one two status:open ');
      expect(submitted()).to.equal('one two');
      act(el, input);
      await el.updateComplete;
      expect([input.value, el.tokens.length, submitted()]).to.deep.equal(['one two', 2, 'one two']);
    });

    it(`goes when the filters alone reach the limit once ${name}`, async () => {
      const { el, input, submitted } = await typed('status:open three', 1);
      act(el, input);
      await el.updateComplete;
      expect([input.value, submitted()]).to.deep.equal(['', 'status:open']);
      expect(el.shadowRoot!.querySelectorAll('[part="token"]').length).to.equal(1);
    });
  }

  it('is submitted after it is shortened before the field is left', async () => {
    const { el, input, submitted, type } = await typed('one two three');
    await type('two three');
    input.blur();
    await el.updateComplete;
    expect([input.value, submitted()]).to.deep.equal(['two three', 'two three']);
  });

  it('does not give way to a suggested filter', async () => {
    const { el, input, submitted } = await typed('one two status:op');
    el.shadowRoot!.querySelector<HTMLElement>('[part="option"]')!.click();
    await el.updateComplete;
    expect([el.tokens.length, submitted()]).to.deep.equal([2, 'one two']);
    input.blur();
    await el.updateComplete;
    expect(input.value).to.equal('one two');
  });
});

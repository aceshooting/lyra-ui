import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-select.js';
import '../../lr-option.js';
import type { LyraSelect } from '../../lr-select.js';

const options = html`<lr-option value="a">Apple</lr-option><lr-option value="b">Banana</lr-option><lr-option value="c">Cherry</lr-option>`;
const rows = (el: LyraSelect): HTMLElement[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="option"]')];
const removeButtons = (el: LyraSelect): HTMLButtonElement[] => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="tag__remove-button"]')];
async function multiple(value: string[]): Promise<LyraSelect> {
  const el = await fixture<LyraSelect>(html`<lr-select multiple label="Fruit">${options}</lr-select>`);
  el.value = value;
  await el.updateComplete;
  return el;
}

it('keeps only the first value when leaving multiple before its options are known', () => {
  const el = document.createElement('lr-select') as LyraSelect;
  el.multiple = true;
  el.value = ['', 'b'];
  el.multiple = false;
  expect(el.value).to.equal('');
  el.multiple = true;
  el.value = ['b', 'a'];
  el.multiple = false;
  expect(el.value).to.equal('b');
});

it('resolves show() at once while open or disabled', async () => {
  const el = await fixture<LyraSelect>(html`<lr-select label="Fruit">${options}</lr-select>`);
  let shows = 0;
  el.addEventListener('lr-show', () => { shows += 1; });
  await el.show();
  await el.show();
  expect([el.open, shows]).to.deep.equal([true, 1]);
  await el.hide();
  el.disabled = true;
  await el.show();
  expect([el.open, shows]).to.deep.equal([false, 1]);
});

it('clears a custom error for a nullish message', async () => {
  const el = await fixture<LyraSelect>(html`<lr-select label="Fruit">${options}</lr-select>`);
  el.setCustomValidity('Choose another fruit');
  expect(el.checkValidity()).to.equal(false);
  el.setCustomValidity(null as unknown as string);
  expect([el.checkValidity(), el.validationMessage]).to.deep.equal([true, '']);
});

it('ignores a second choice made while the first is still being proposed', async () => {
  const el = await multiple(['a', 'ghost']);
  el.withUnknownOption = true;
  await el.show();
  await el.updateComplete;
  const unknown = rows(el).find((row) => row.hasAttribute('data-unknown-value'))!;
  let requests = 0;
  el.addEventListener('lr-change-request', () => {
    requests += 1;
    if (requests === 1) {
      rows(el)[2]!.click();
      unknown.click();
    }
  });
  rows(el)[1]!.click();
  await el.updateComplete;
  expect(requests).to.equal(1);
  expect([...el.value].sort()).to.deep.equal(['a', 'b', 'ghost']);
});

it('drops a choice whose option data was replaced while it was being proposed', async () => {
  const el = await multiple(['a']);
  await el.show();
  await el.updateComplete;
  const option = el.querySelectorAll('lr-option')[1]!;
  el.addEventListener('lr-change-request', () => { option.data = { revised: true }; }, { once: true });
  rows(el)[1]!.click();
  await el.updateComplete;
  expect(el.value).to.deep.equal(['a']);
  rows(el)[1]!.click();
  expect(el.value).to.deep.equal(['a', 'b']);
});

it('leaves focus where the user moved it after removing a tag, and keeps a vetoed tag focused', async () => {
  const el = await multiple(['a', 'b', 'c']);
  const outside = document.createElement('button');
  el.after(outside);
  try {
    const veto = (event: Event): void => event.preventDefault();
    el.addEventListener('lr-change-request', veto);
    const first = removeButtons(el)[0]!;
    first.focus();
    first.click();
    await el.updateComplete;
    expect(el.value).to.deep.equal(['a', 'b', 'c']);
    expect(el.shadowRoot!.activeElement === first).to.equal(true);
    el.removeEventListener('lr-change-request', veto);
    first.click();
    outside.focus();
    await el.updateComplete;
    expect(el.value).to.deep.equal(['b', 'c']);
    expect(document.activeElement === outside).to.equal(true);
  } finally {
    outside.remove();
  }
});

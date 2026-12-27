import { expect } from '@open-wc/testing';
import { inNewPage } from '../../test/new-page.js';

it('keeps the value and checkedness assigned before the definition beside a default from markup', async () => {
  const result = await inNewPage<unknown>(`
    const form = document.createElement('form');
    form.innerHTML = '<lr-input name="text" label="Text" value="default"></lr-input>'
      + '<lr-input name="plain" label="Plain" value="default"></lr-input>'
      + '<lr-checkbox name="box" checked>Box</lr-checkbox>';
    document.body.append(form);
    const [text, plain, box] = form.children;
    text.value = 'assigned';
    box.checked = false;
    await Promise.all([load('components/lr-input.ts'), load('components/lr-checkbox.ts')]);
    for (const field of form.children) await settle(field);
    const values = Object.fromEntries(new FormData(form));
    const shown = text.shadowRoot.querySelector('input').value;
    form.reset();
    return { values, shown, reset: Object.fromEntries(new FormData(form)) };
  `);
  expect(result).to.deep.equal({
    values: { text: 'assigned', plain: 'default' },
    shown: 'assigned',
    reset: { text: 'default', plain: 'default', box: 'on' },
  });
});

it('does so for fields that keep a default of their own', async () => {
  const result = await inNewPage<unknown>(`
    const form = document.createElement('form');
    form.innerHTML = '<lr-slider name="slider" label="Level" value="10"></lr-slider>'
      + '<lr-token-input name="tokens" label="Tags" value="a"></lr-token-input>'
      + '<lr-textarea name="area" label="Area" value="default"></lr-textarea>'
      + '<lr-number-input name="number" label="Number" value="1"></lr-number-input>'
      + '<lr-rating name="rating" label="Rating" value="1"></lr-rating>'
      + '<lr-currency-picker name="currency" label="Currency" value="EUR"></lr-currency-picker>';
    document.body.append(form);
    const [slider, tokens, area, number, rating, currency] = form.children;
    slider.value = 40;
    tokens.value = ['x'];
    area.value = 'assigned';
    number.value = '7';
    rating.value = 4;
    currency.value = 'USD';
    await Promise.all(['slider', 'token-input', 'textarea', 'number-input', 'rating', 'currency-picker'].map((name) => load('components/lr-' + name + '.ts')));
    for (const field of form.children) await settle(field);
    return { slider: slider.value, tokens: [...tokens.value], area: area.value, number: number.value, rating: rating.value, currency: currency.value };
  `);
  expect(result).to.deep.equal({ slider: 40, tokens: ['x'], area: 'assigned', number: '7', rating: 4, currency: 'USD' });
});

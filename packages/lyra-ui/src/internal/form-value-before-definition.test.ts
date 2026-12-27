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

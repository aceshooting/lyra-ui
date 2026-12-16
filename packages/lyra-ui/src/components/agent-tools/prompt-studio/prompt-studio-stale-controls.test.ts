import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-prompt-studio.js';
import type { LyraPromptStudio } from '../../lr-prompt-studio.js';

const messages = [{ id: 'one', role: 'user', content: 'One' }, { id: 'two', role: 'assistant', content: 'Two' }] as const;
async function mount(): Promise<{ el: LyraPromptStudio; changes: () => number; control: (part: string) => HTMLElement }> {
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio reorderable .messages=${messages}
    .variables=${[{ name: 'city', value: 'Oslo' }]}></lr-prompt-studio>`);
  let count = 0;
  el.addEventListener('lr-change', () => { count += 1; });
  return { el, changes: () => count, control: (part) => el.shadowRoot!.querySelector<HTMLElement>(`[data-message-id="one"] [part="${part}"]`)! };
}

it('ignores controls of messages and variables the host replaced in the same task', async () => {
  const { el, changes, control } = await mount();
  const row = el.shadowRoot!.querySelector('[data-message-id="one"]')!;
  const [remove, down, role, content] = [control('remove-message'), control('move-message-down'), control('message-role'), row.querySelector('textarea')!];
  const variable = [...el.shadowRoot!.querySelectorAll('input')].find((input) => input.value === 'Oslo')!;
  const replacement = [{ id: 'new', role: 'user', content: 'New' }, { id: 'newer', role: 'user', content: 'Newer' }] as const;
  el.messages = replacement;
  el.variables = [];
  remove.click();
  down.click();
  role.dispatchEvent(new Event('change'));
  content.dispatchEvent(new Event('input'));
  variable.dispatchEvent(new Event('input'));
  await el.updateComplete;
  expect(changes()).to.equal(0);
  expect(el.messages.map(({ id }) => id)).to.deep.equal(['new', 'newer']);
  expect(el.variables).to.deep.equal([]);
});

it('ignores a second move made while the first is being proposed, and any move once disabled', async () => {
  const { el, changes, control } = await mount();
  let requests = 0;
  el.addEventListener('lr-message-reorder-request', () => {
    requests += 1;
    if (requests === 1) control('move-message-down').click();
  });
  control('move-message-down').click();
  await el.updateComplete;
  expect([requests, changes()]).to.deep.equal([1, 1]);
  expect(el.messages.map(({ id }) => id)).to.deep.equal(['two', 'one']);
  const up = control('move-message-up');
  el.disabled = true;
  up.click();
  expect(requests).to.equal(1);
});

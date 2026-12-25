import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-prompt-studio.js';
import type { LyraPromptStudio } from '../../lr-prompt-studio.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { reorderMessages } from '../../../../test/prompt-studio-fixtures.js';

const parts = (el: LyraPromptStudio, name: string): HTMLElement[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>(`[part="${name}"]`)];
const activePart = (el: LyraPromptStudio): string | null => el.shadowRoot!.activeElement?.getAttribute('part') ?? null;

it('hands focus to Add message once the last message is removed', async () => {
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio .messages=${reorderMessages.slice(0, 1)}></lr-prompt-studio>`);
  el.addEventListener('lr-change', event => { el.messages = event.detail.messages; });
  const remove = parts(el, 'remove-message')[0]!;
  await focusByKeyboard(remove);
  remove.click();
  await el.updateComplete;
  expect(parts(el, 'remove-message').length).to.equal(0);
  await waitUntil(() => activePart(el) === 'add-message', 'focus on Add message', { timeout: 5_000 });
});

it('refuses a second move while the first is still being proposed', async () => {
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio reorderable .messages=${reorderMessages}></lr-prompt-studio>`);
  let proposals = 0;
  el.addEventListener('lr-message-reorder-request', () => {
    proposals += 1;
    if (proposals === 1) parts(el, 'move-message-down')[1]!.click();
  });
  parts(el, 'move-message-down')[0]!.click();
  await el.updateComplete;
  expect(proposals).to.equal(1);
});

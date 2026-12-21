import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-prompt-studio.js';
import type { LyraPromptStudio, PromptStudioMessage, PromptStudioMessageReorderDetail } from '../../lr-prompt-studio.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { messages, reorderMessages } from '../../../../test/prompt-studio-fixtures.js';

// -- Opt-in controlled message reordering -----------------------------------

it('keeps message reordering opt-in and disables boundary actions', async () => {
  const el = (await fixture(html`<lr-prompt-studio .messages=${reorderMessages}></lr-prompt-studio>`)) as LyraPromptStudio;
  expect(el.hasAttribute('reorderable')).to.be.false;
  expect((el.shadowRoot!.querySelector('[part="message-actions"]')) == null).to.be.true;
  expect((el.shadowRoot!.querySelector('[part="move-message-up"]')) == null).to.be.true;

  el.reorderable = true;
  await el.updateComplete;
  expect(el.hasAttribute('reorderable')).to.be.true;
  const up = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="move-message-up"]')];
  const down = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="move-message-down"]')];
  expect(up).to.have.length(3);
  expect(down).to.have.length(3);
  expect(up[0]!.disabled).to.be.true;
  expect(down[2]!.disabled).to.be.true;
  expect(up[1]!.disabled).to.be.false;
  expect(down[1]!.disabled).to.be.false;
  el.strings = { promptStudioMoveMessageUp: 'Déplacer le message {index} vers le haut', promptStudioMoveMessageDown: 'Déplacer le message {index} vers le bas' };
  await el.updateComplete;
  expect(up[1]!.getAttribute('aria-label')).to.equal('Déplacer le message 2 vers le haut');
  expect(down[1]!.getAttribute('aria-label')).to.equal('Déplacer le message 2 vers le bas');
  await expect(el).shadowDom.to.be.accessible();

  el.reorderable = false;
  await el.updateComplete;
  expect(el.hasAttribute('reorderable')).to.be.false;
  expect((el.shadowRoot!.querySelector('[part="message-actions"]')) == null).to.be.true;
  expect((el.shadowRoot!.querySelector('[part="move-message-up"]')) == null).to.be.true;
});

it('emits a cancelable reorder request before applying an immutable next message order', async () => {
  const original = reorderMessages.map((message) => ({ ...message }));
  const el = (await fixture(html`<lr-prompt-studio reorderable .messages=${original}></lr-prompt-studio>`)) as LyraPromptStudio;
  const emitted: string[] = [];
  el.addEventListener('lr-message-reorder-request', () => emitted.push('lr-message-reorder-request'));
  el.addEventListener('lr-message-reorder', () => emitted.push('lr-message-reorder'));
  el.addEventListener('lr-change-request', () => emitted.push('lr-change-request'));
  el.addEventListener('lr-change', () => emitted.push('lr-change'));
  const reorderPending = oneEvent(el, 'lr-message-reorder-request');
  const changePending = oneEvent(el, 'lr-change');
  (el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="move-message-down"]')[0]!).click();

  const reorder = (await reorderPending) as CustomEvent<PromptStudioMessageReorderDetail>;
  const changed = await changePending;
  expect(reorder.cancelable).to.be.true;
  expect(reorder.detail).to.deep.equal({
    messages: [original[1], original[0], original[2]],
    messageId: 'system',
    fromIndex: 0,
    toIndex: 1,
  });
  expect(reorder.detail.messages === original, 'reorder detail must not expose the caller array').to.be.false;
  expect(changed.detail.messages.map((message: PromptStudioMessage) => message.id)).to.deep.equal(['user', 'system', 'assistant']);
  expect(el.messages.map((message) => message.id)).to.deep.equal(['user', 'system', 'assistant']);
  expect(original.map((message) => message.id), 'the caller array remains untouched').to.deep.equal([
    'system',
    'user',
    'assistant',
  ]);
  expect(emitted).to.deep.equal(['lr-message-reorder-request', 'lr-change-request', 'lr-change']);
});

it('honors a prevented message reorder without mutating state or emitting lr-change', async () => {
  const original = reorderMessages.map((message) => ({ ...message }));
  const el = (await fixture(html`<lr-prompt-studio reorderable .messages=${original}></lr-prompt-studio>`)) as LyraPromptStudio;
  let reorderCount = 0;
  let changeCount = 0;
  el.addEventListener('lr-message-reorder-request', (event) => {
    reorderCount++;
    event.preventDefault();
  });
  el.addEventListener('lr-change', () => changeCount++);

  (el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="move-message-down"]')[0]!).click();
  await el.updateComplete;
  expect(reorderCount).to.equal(1);
  expect(changeCount).to.equal(0);
  expect(el.messages.map((message) => message.id)).to.deep.equal(['system', 'user', 'assistant']);
  expect(original.map((message) => message.id)).to.deep.equal(['system', 'user', 'assistant']);
});

it('emits a cancelable lr-change-request before mutating state, honoring a prevented edit', async () => {
  const original = messages.map((message) => ({ ...message }));
  const el = (await fixture(html`<lr-prompt-studio .messages=${original}></lr-prompt-studio>`)) as LyraPromptStudio;
  const accepted = el.messages;
  let changeCount = 0;
  el.addEventListener('lr-change-request', (event) => {
    changeCount++;
    expect(event.cancelable).to.be.true;
    expect(el.messages, 'messages must still be the accepted pre-edit snapshot while lr-change-request is pending').to.equal(accepted);
    event.preventDefault();
  });

  const textarea = el.shadowRoot!.querySelector('textarea')!;
  textarea.value = 'Changed';
  textarea.dispatchEvent(new Event('input', { bubbles: true }));

  expect(changeCount).to.equal(1);
  expect(el.messages).to.equal(accepted);
  expect(el.messages[0]!.content).to.equal(original[0]!.content);
});

it('supports native keyboard activation and keeps focus with the moved message action', async () => {
  const el = (await fixture(html`<lr-prompt-studio reorderable .messages=${reorderMessages}></lr-prompt-studio>`)) as LyraPromptStudio;
  const moveDown = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="move-message-down"]')[0]!;
  moveDown.focus();
  const reorderPending = oneEvent(el, 'lr-message-reorder-request');
  const changePending = oneEvent(el, 'lr-change');
  await sendKeys({ press: 'Enter' });
  await Promise.all([reorderPending, changePending]);
  await el.updateComplete;

  const focusedAction = el.shadowRoot!.activeElement as HTMLElement | null;
  expect(focusedAction?.closest<HTMLElement>('[data-message-id]')?.dataset['messageId']).to.equal('system');
  expect(focusedAction?.getAttribute('part')).to.equal('move-message-down');
  expect(el.messages.map((message) => message.id)).to.deep.equal(['user', 'system', 'assistant']);

  const secondMoveDown = el.shadowRoot!.querySelector<HTMLButtonElement>(
    '[data-message-id="system"] [part="move-message-down"]',
  )!;
  secondMoveDown.focus();
  const secondReorderPending = oneEvent(el, 'lr-message-reorder-request');
  const secondChangePending = oneEvent(el, 'lr-change');
  await sendKeys({ press: 'Enter' });
  await Promise.all([secondReorderPending, secondChangePending]);
  await el.updateComplete;

  const boundaryFocusedAction = el.shadowRoot!.activeElement as HTMLElement | null;
  expect(boundaryFocusedAction?.closest<HTMLElement>('[data-message-id]')?.dataset['messageId']).to.equal('system');
  expect(boundaryFocusedAction?.getAttribute('part')).to.equal('move-message-up');
  expect(el.messages.map((message) => message.id)).to.deep.equal(['user', 'assistant', 'system']);
});

describe('lr-prompt-studio retired lr-message-reorder event', () => {
  const moveFirstDown = (el: LyraPromptStudio): void =>
    el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="move-message-down"]')[0]!.click();

  it('ignores the old event while the canonical request still commits the move', async () => {
    const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio reorderable .messages=${reorderMessages}></lr-prompt-studio>`);
    const canonical: CustomEvent<PromptStudioMessageReorderDetail>[] = [];
    let retiredCount = 0;
    let changes = 0;
    el.addEventListener('lr-message-reorder-request', (event) => canonical.push(event));
    el.addEventListener('lr-change', () => changes++);
    (el as HTMLElement).addEventListener('lr-message-reorder', () => retiredCount++);
    moveFirstDown(el);
    await el.updateComplete;
    expect(canonical).to.have.length(1);
    expect(canonical[0]!.cancelable).to.equal(true);
    expect(retiredCount).to.equal(0);
    expect(changes).to.equal(1);
    expect(el.messages.map((message) => message.id)).to.deep.equal(['user', 'system', 'assistant']);
  });

  it('keeps canonical veto effective and the old event cannot veto or emit', async () => {
    const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio reorderable .messages=${reorderMessages}></lr-prompt-studio>`);
    let retiredCount = 0;
    (el as HTMLElement).addEventListener('lr-message-reorder', (event) => {
      retiredCount++;
      event.preventDefault();
    });
    el.addEventListener('lr-message-reorder-request', (event) => event.preventDefault());
    moveFirstDown(el);
    await el.updateComplete;
    expect(retiredCount).to.equal(0);
    expect(el.messages.map((message) => message.id)).to.deep.equal(['system', 'user', 'assistant']);
  });
});

it('preserves host replacement during a reorder request and prevents recursive moves', async () => {
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio reorderable .messages=${reorderMessages}></lr-prompt-studio>
  `);
  const move = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="move-message-down"]')!;
  let requests = 0;
  let changes = 0;
  el.addEventListener('lr-message-reorder-request', () => {
    requests++;
    if (requests === 1) move.click();
    el.messages = [{ id: 'host', role: 'system', content: 'Replacement' }];
  });
  el.addEventListener('lr-change', () => changes++);
  move.click();
  expect(requests).to.equal(1);
  expect(changes).to.equal(0);
  expect(el.messages.map(message => message.id)).to.deep.equal(['host']);
});

it('preserves application focus transferred by a message reorder listener', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <lr-prompt-studio reorderable .messages=${reorderMessages}></lr-prompt-studio>
      <button type="button">Continue to review</button>
    </div>
  `);
  const el = wrapper.querySelector('lr-prompt-studio')!;
  const next = wrapper.querySelector('button')!;
  const move = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-message-id="system"] [part="move-message-down"]')!;
  await focusByKeyboard(move);
  el.addEventListener('lr-change', () => next.focus({ preventScroll: true }), { once: true });
  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
  expect(el.messages.map(message => message.id)).to.deep.equal(['user', 'system', 'assistant']);
  expect(document.activeElement === next).to.equal(true);
});

it('keeps focus inside the studio when a reorder listener disables reordering', async () => {
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio reorderable .messages=${reorderMessages}></lr-prompt-studio>`);
  const moveDown = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-message-id="system"] [part="move-message-down"]')!;
  await focusByKeyboard(moveDown);
  el.addEventListener('lr-change', () => { el.reorderable = false; }, { once: true });
  const changePending = oneEvent(el, 'lr-change');
  await sendKeys({ press: 'Enter' });
  await changePending;
  await el.updateComplete;
  await Promise.resolve();
  expect(el.reorderable).to.equal(false);
  expect(el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="base"]')).to.equal(true);
});

it('leaves focus on an external control when a message move is clicked programmatically', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <button type="button">Outside</button>
      <lr-prompt-studio reorderable .messages=${reorderMessages}></lr-prompt-studio>
    </div>
  `);
  const outside = wrapper.querySelector<HTMLButtonElement>('button')!;
  const el = wrapper.querySelector<LyraPromptStudio>('lr-prompt-studio')!;
  await el.updateComplete;
  await focusByKeyboard(outside);
  const moveDown = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-message-id="system"] [part="move-message-down"]')!;
  moveDown.click();
  await el.updateComplete;
  await Promise.resolve();
  expect(el.messages.map((message) => message.id)).to.deep.equal(['user', 'system', 'assistant']);
  expect(document.activeElement === outside).to.equal(true);
});

it('rotates only the chevron glyphs on reorder buttons so custom inline padding keeps uniform non-overlapping boxes', async () => {
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio
      reorderable
      style="inline-size: 48rem; --lr-button-padding-inline: 1.25rem;"
      .messages=${reorderMessages}
    ></lr-prompt-studio>
  `);
  const actions = el.shadowRoot!.querySelector<HTMLElement>('[part="message-actions"]')!;
  const up = actions.querySelector<HTMLElement>('[part="move-message-up"]')!.getBoundingClientRect();
  const down = actions.querySelector<HTMLElement>('[part="move-message-down"]')!.getBoundingClientRect();
  const remove = actions.querySelector<HTMLElement>('[part="remove-message"]')!.getBoundingClientRect();
  expect(up.width).to.be.closeTo(remove.width, 0.5);
  expect(up.height).to.be.closeTo(remove.height, 0.5);
  expect(down.width).to.be.closeTo(remove.width, 0.5);
  expect(down.height).to.be.closeTo(remove.height, 0.5);
  expect(up.bottom).to.be.at.most(down.top + 0.5);
  expect(down.bottom).to.be.at.most(remove.top + 0.5);
});

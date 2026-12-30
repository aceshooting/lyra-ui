import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type {
  LyraComment,
  LyraCommentDeleteDetail,
  LyraCommentEditDetail,
  LyraCommentReactDetail,
  LyraCommentSubmitDetail,
  LyraThreadResolveDetail,
} from './comment-thread-model.js';
import type { LyraCommentThread } from './comment-thread.class.js';
import '../../lr-comment-thread.js';

const THREAD_COMMENTS: readonly LyraComment[] = [
  {
    id: 'c1',
    author: 'Ada Lovelace',
    body: 'Initial review comment',
    editable: true,
    deletable: true,
    reactions: [
      { emoji: '👍', label: 'Thumbs up', count: 2, reacted: false },
      { emoji: '❤️', label: 'Heart', count: 1, reacted: true },
    ],
  },
  {
    id: 'c2',
    parentId: 'c1',
    author: 'Grace Hopper',
    body: 'Follow-up note',
    editable: true,
    deletable: true,
  },
];

describe('<lr-comment-thread> interactions, keyboard & focus', () => {
  it('submits a top-level comment via button click and Mod+Enter, ignores blank and IME Enter, and syncs via live()', async () => {
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread .comments=${THREAD_COMMENTS}></lr-comment-thread>
    `);
    const input = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="composer-input"]')!;
    const submit = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!;

    // Blank/whitespace input keeps submit disabled and ignores Mod+Enter.
    input.value = '   ';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(submit.disabled).to.equal(true);
    let emitted = 0;
    el.addEventListener('lr-comment-submit', () => {
      emitted += 1;
    });
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    expect(emitted).to.equal(0);

    // IME composing Enter does not submit.
    input.value = 'Draft note';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, isComposing: true, bubbles: true }),
    );
    expect(emitted).to.equal(0);

    // Non-shortcut keys in composer are ignored.
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(emitted).to.equal(0);

    // Button click submits and clears input via live().
    const pendingSubmit = oneEvent(el, 'lr-comment-submit');
    submit.click();
    const ev = (await pendingSubmit) as CustomEvent<LyraCommentSubmitDetail>;
    expect(ev.detail).to.deep.equal({ body: 'Draft note', parentId: null });
    expect(ev.cancelable).to.equal(false);
    await el.updateComplete;
    expect(input.value).to.equal('');
    expect(sinkTexts('polite')).to.include('Comment submitted.');

    // Meta+Enter submits as well.
    input.value = '  Second note  ';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const pendingMod = oneEvent(el, 'lr-comment-submit');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true }));
    const ev2 = (await pendingMod) as CustomEvent<LyraCommentSubmitDetail>;
    expect(ev2.detail).to.deep.equal({ body: 'Second note', parentId: null });
    await el.updateComplete;
    expect(input.value).to.equal('');
  });

  it('handles inline Reply target, Escape dismissal, cancel button focus repair, and threaded parentId submit', async () => {
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread .comments=${THREAD_COMMENTS}></lr-comment-thread>
    `);
    const replyBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="reply"]')!;
    const input = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="composer-input"]')!;

    await focusByKeyboard(replyBtn);
    replyBtn.click();
    await el.updateComplete;
    await Promise.resolve();

    const banner = el.shadowRoot!.querySelector<HTMLElement>('.reply-banner')!;
    expect(banner.textContent).to.include('Replying to Ada Lovelace');
    expect(deepActiveElementIn(document) === input).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="submit-button"]')!.textContent).to.equal('Reply');

    // Cancel via dismiss button restores focus to composer input.
    const cancelReplyBtn = banner.querySelector<HTMLButtonElement>('[data-action="cancel-reply"]')!;
    await focusByKeyboard(cancelReplyBtn);
    cancelReplyBtn.click();
    await el.updateComplete;
    await Promise.resolve();
    expect(el.shadowRoot!.querySelector('.reply-banner') === null).to.equal(true);
    expect(deepActiveElementIn(document) === input).to.equal(true);

    // Re-open reply and dismiss with Escape inside composer.
    replyBtn.click();
    await el.updateComplete;
    await Promise.resolve();
    expect(Boolean(el.shadowRoot!.querySelector('.reply-banner'))).to.equal(true);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('.reply-banner') === null).to.equal(true);

    // Re-open reply and submit with parentId.
    replyBtn.click();
    await el.updateComplete;
    input.value = 'Threaded reply body';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const pending = oneEvent(el, 'lr-comment-submit');
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!.click();
    const ev = (await pending) as CustomEvent<LyraCommentSubmitDetail>;
    expect(ev.detail).to.deep.equal({ body: 'Threaded reply body', parentId: 'c1' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('.reply-banner') === null).to.equal(true);
  });

  it('keeps focus in a non-modal dialog opened by the host during Edit', async () => {
    const host = await fixture<HTMLDivElement>(html`
      <div>
        <lr-comment-thread .comments=${THREAD_COMMENTS}></lr-comment-thread>
        <dialog><input aria-label="Note" /></dialog>
      </div>
    `);
    const thread = host.querySelector('lr-comment-thread')!;
    const dialog = host.querySelector('dialog')!;
    const edit = thread.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="edit"]')!;
    await focusByKeyboard(edit);
    thread.addEventListener('click', () => dialog.show(), { once: true });
    edit.click();
    expect(deepActiveElementIn(document) === dialog.querySelector('input')).to.equal(true);
    await thread.updateComplete;
    expect(thread.shadowRoot!.querySelector<HTMLTextAreaElement>('.edit-input')?.value).to.equal(THREAD_COMMENTS[0]!.body);
    expect(deepActiveElementIn(document) === dialog.querySelector('input')).to.equal(true);
  });

  it('handles inline Edit with live(), Escape cancel focus restoration, Mod+Enter save, and outside-focus preservation', async () => {
    const el = await fixture<LyraCommentThread>(html`
      <div>
        <button id="outside" type="button">Outside</button>
        <lr-comment-thread .comments=${THREAD_COMMENTS}></lr-comment-thread>
      </div>
    `);
    const outside = el.querySelector<HTMLButtonElement>('#outside')!;
    const thread = el.querySelector<LyraCommentThread>('lr-comment-thread')!;
    const editBtn = thread.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="edit"]')!;

    await focusByKeyboard(editBtn);
    editBtn.click();
    await thread.updateComplete;
    await Promise.resolve();

    const editForm = thread.shadowRoot!.querySelector<HTMLElement>('[part="edit-form"]')!;
    const editInput = editForm.querySelector<HTMLTextAreaElement>('.edit-input')!;
    expect(editInput.value).to.equal('Initial review comment');
    expect(deepActiveElementIn(document) === editInput).to.equal(true);
    await expect(thread).to.be.accessible();

    // Escape cancels and returns focus to the Edit trigger button.
    editInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await thread.updateComplete;
    await Promise.resolve();
    expect(thread.shadowRoot!.querySelector('[part="edit-form"]') === null).to.equal(true);
    const restoredEditBtn = thread.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="edit"]')!;
    expect(deepActiveElementIn(document) === restoredEditBtn).to.equal(true);

    // Open again, edit text, save with Ctrl+Enter.
    restoredEditBtn.click();
    await thread.updateComplete;
    await Promise.resolve();
    const editInput2 = thread.shadowRoot!.querySelector<HTMLTextAreaElement>('.edit-input')!;
    editInput2.value = 'Updated review comment';
    editInput2.dispatchEvent(new Event('input', { bubbles: true }));
    await thread.updateComplete;

    const pendingEdit = oneEvent(thread, 'lr-comment-edit');
    editInput2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    const ev = (await pendingEdit) as CustomEvent<LyraCommentEditDetail>;
    expect(ev.detail).to.deep.equal({ commentId: 'c1', body: 'Updated review comment' });
    await thread.updateComplete;
    await Promise.resolve();
    expect(thread.shadowRoot!.querySelector('[part="edit-form"]') === null).to.equal(true);
    expect(sinkTexts('polite')).to.include('Comment updated.');
    expect(
      deepActiveElementIn(document) ===
        thread.shadowRoot!.querySelector('[data-comment-id="c1"] [data-action="edit"]'),
    ).to.equal(true);

    // Blank edit cannot be saved (neither via button nor Ctrl+Enter); non-shortcut keys & composing Escape are ignored.
    thread.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="edit"]')!.click();
    await thread.updateComplete;
    const editInput3 = thread.shadowRoot!.querySelector<HTMLTextAreaElement>('.edit-input')!;
    editInput3.value = '   ';
    editInput3.dispatchEvent(new Event('input', { bubbles: true }));
    await thread.updateComplete;
    const saveBtn = thread.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="save-edit"]')!;
    expect(saveBtn.disabled).to.equal(true);
    let blankEditFired = 0;
    thread.addEventListener('lr-comment-edit', () => {
      blankEditFired += 1;
    });
    editInput3.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    editInput3.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true }));
    editInput3.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    expect(blankEditFired).to.equal(0);
    // Focus moved outside before cancel -> focus stays outside.
    outside.focus();
    thread.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="cancel-edit"]')!.click();
    await thread.updateComplete;
    await Promise.resolve();
    expect(deepActiveElementIn(document) === outside).to.equal(true);

    // Saving an edit when the host synchronously removes that comment falls back cleanly to composer.
    const editBtnAgain = thread.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="edit"]')!;
    await focusByKeyboard(editBtnAgain);
    editBtnAgain.click();
    await thread.updateComplete;
    await Promise.resolve();
    thread.addEventListener(
      'lr-comment-edit',
      () => {
        thread.comments = [THREAD_COMMENTS[1]!];
      },
      { once: true },
    );
    thread.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="save-edit"]')!.click();
    await thread.updateComplete;
    await Promise.resolve();
    expect(
      deepActiveElementIn(document) === thread.shadowRoot!.querySelector('[part="composer-input"]'),
    ).to.equal(true);
  });

  it('keeps the drafts and announces nothing when a submit, edit or delete request is canceled', async () => {
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread .comments=${THREAD_COMMENTS}></lr-comment-thread>
    `);
    const press = async (selector: string) => {
      el.shadowRoot!.querySelector<HTMLButtonElement>(selector)!.click();
      await el.updateComplete;
    };
    const type = async (selector: string, value: string) => {
      const input = el.shadowRoot!.querySelector<HTMLTextAreaElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;
    };
    const values = () => [...el.shadowRoot!.querySelectorAll('textarea')].map((input) => input.value).sort();
    const steps = ['[data-comment-id="c2"] [data-action="delete"]', '[data-action="save-edit"]', '[part="submit-button"]'];
    const details = [{ commentId: 'c2' }, { commentId: 'c1', body: 'Edited text' }, { body: 'New text', parentId: null }];
    const names = ['delete', 'edit', 'submit'].map((action) => `lr-comment-${action}`);
    const seen: unknown[] = [];
    let veto = true;
    for (const name of names) {
      el.addEventListener(`${name}-request`, (event) => {
        seen.push([event.type, (event as CustomEvent).detail]);
        if (veto) event.preventDefault();
      });
      el.addEventListener(name, (event) => seen.push([event.type, (event as CustomEvent).detail, event.cancelable]));
    }
    await press('[data-comment-id="c1"] [data-action="edit"]');
    await type('[part="edit-form"] .edit-input', 'Edited text');
    await type('[part="composer-input"]', 'New text');
    const announced = sinkTexts('polite');

    for (const step of steps) await press(step);
    expect(seen).to.deep.equal(names.map((name, index) => [`${name}-request`, details[index]]));
    expect(values()).to.deep.equal(['Edited text', 'New text']);
    expect(sinkTexts('polite')).to.deep.equal(announced);

    seen.length = 0;
    veto = false;
    for (const step of steps) await press(step);
    expect(seen).to.deep.equal(names.flatMap((name, index) => [[`${name}-request`, details[index]], [name, details[index], false]]));
    expect(values()).to.deep.equal(['']);
  });

  it('drops withdrawn comment actions and retains the unsent reply when its parent disappears', async () => {
    const el = await fixture<LyraCommentThread>(html`<lr-comment-thread .comments=${THREAD_COMMENTS}></lr-comment-thread>`);
    const press = async (action: string) => {
      el.shadowRoot!.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!.click();
      await el.updateComplete;
    };
    const commits: string[] = [];
    for (const action of ['delete', 'edit', 'submit']) {
      el.addEventListener(`lr-comment-${action}`, event => commits.push(event.type));
    }
    el.addEventListener('lr-comment-delete-request', () => {
      el.comments = el.comments.map(comment => ({ ...comment, deletable: false }));
    });
    await press('delete');
    expect(el.comments[0]!.deletable).to.equal(false);
    await press('reply');
    await press('edit');
    const edit = el.shadowRoot!.querySelector<HTMLTextAreaElement>('.edit-input')!;
    edit.value = 'Keep this edit';
    edit.dispatchEvent(new Event('input'));
    el.addEventListener('lr-comment-edit-request', () => { el.disabled = true; });
    await press('save-edit');
    expect(el.disabled).to.equal(true);
    el.disabled = false;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLTextAreaElement>('.edit-input')?.value).to.equal('Keep this edit');
    await press('cancel-edit');
    expect(el.shadowRoot!.querySelector('.reply-banner') !== null).to.equal(true);
    const composer = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="composer-input"]')!;
    composer.value = 'Keep this reply';
    composer.dispatchEvent(new Event('input'));
    el.addEventListener('lr-comment-submit-request', () => { el.comments = []; });
    composer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true }));
    await el.updateComplete;
    expect(el.comments.length).to.equal(0);
    expect(commits).to.deep.equal([]);
    expect(composer.value).to.equal('Keep this reply');
  });

  it('emits lr-comment-delete and repairs focus to a surviving neighbor when synchronously removed', async () => {
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread .comments=${THREAD_COMMENTS}></lr-comment-thread>
    `);
    const deleteBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="delete"]')!;
    await focusByKeyboard(deleteBtn);

    let deletedId = '';
    el.addEventListener('lr-comment-delete', (event) => {
      deletedId = (event as CustomEvent<LyraCommentDeleteDetail>).detail.commentId;
      el.comments = el.comments.filter((c) => c.id !== deletedId);
    });

    deleteBtn.click();
    await el.updateComplete;
    await Promise.resolve();
    expect(deletedId).to.equal('c1');
    expect(sinkTexts('polite')).to.include('Comment deleted.');
    const remaining = el.shadowRoot!.querySelector<HTMLElement>('[data-comment-id="c2"]')!;
    expect(remaining.contains(deepActiveElementIn(document))).to.equal(true);

    // Deleting the last comment in a 2-comment list falls back to the previous neighbor;
    // deleting the sole remaining comment falls back to the composer input.
    el.comments = THREAD_COMMENTS;
    await el.updateComplete;
    const secondDelete = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c2"] [data-action="delete"]')!;
    await focusByKeyboard(secondDelete);
    secondDelete.click();
    await el.updateComplete;
    await Promise.resolve();
    const firstItem = el.shadowRoot!.querySelector<HTMLElement>('[data-comment-id="c1"]')!;
    expect(firstItem.contains(deepActiveElementIn(document))).to.equal(true);

    const lastDelete = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="delete"]')!;
    await focusByKeyboard(lastDelete);
    lastDelete.click();
    await el.updateComplete;
    await Promise.resolve();
    expect(
      deepActiveElementIn(document) === el.shadowRoot!.querySelector('[part="composer-input"]'),
    ).to.equal(true);

    // Deleting beside a non-interactive neighbor (without-reply, no actions) falls back to the neighbor comment itself.
    el.withoutReply = true;
    el.comments = [
      { id: 'del-me', author: 'Ada', body: 'Remove me', deletable: true },
      { id: 'plain-neighbor', author: 'Grace', body: 'No buttons here' },
    ];
    await el.updateComplete;
    const delMeBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="del-me"] [data-action="delete"]')!;
    await focusByKeyboard(delMeBtn);
    delMeBtn.click();
    await el.updateComplete;
    await Promise.resolve();
    expect(
      deepActiveElementIn(document) === el.shadowRoot!.querySelector('[data-comment-id="plain-neighbor"]'),
    ).to.equal(true);
  });

  it('emits lr-comment-react with toggled reacted boolean', async () => {
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread .comments=${THREAD_COMMENTS}></lr-comment-thread>
    `);
    const reactions = Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="reaction"]'));

    const pending1 = oneEvent(el, 'lr-comment-react');
    reactions[0]!.click();
    const ev1 = (await pending1) as CustomEvent<LyraCommentReactDetail>;
    expect(ev1.detail).to.deep.equal({ commentId: 'c1', emoji: '👍', reacted: true });

    const pending2 = oneEvent(el, 'lr-comment-react');
    reactions[1]!.click();
    const ev2 = (await pending2) as CustomEvent<LyraCommentReactDetail>;
    expect(ev2.detail).to.deep.equal({ commentId: 'c1', emoji: '❤️', reacted: false });
  });

  it('handles cancelable lr-thread-resolve-request, VetoWriteGuard, resolved collapse/expand, and reopen focus repair', async () => {
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread allow-resolve .comments=${THREAD_COMMENTS}></lr-comment-thread>
    `);

    // 1. Vetoed resolve via preventDefault leaves resolved=false.
    const vetoOnce = (event: Event): void => {
      event.preventDefault();
    };
    const committed: boolean[] = [];
    el.addEventListener('lr-thread-resolve', (event) => {
      expect(event.cancelable).to.equal(false);
      expect(el.resolved).to.equal(event.detail.resolved);
      committed.push(event.detail.resolved);
    });
    el.addEventListener('lr-thread-resolve-request', vetoOnce, { once: true });
    const resolveBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="resolve"]')!;
    await focusByKeyboard(resolveBtn);
    resolveBtn.click();
    await el.updateComplete;
    expect(el.resolved).to.equal(false);

    // 2. Synchronous host write inside listener wins via VetoWriteGuard.
    el.addEventListener(
      'lr-thread-resolve-request',
      () => {
        el.resolved = false;
      },
      { once: true },
    );
    resolveBtn.click();
    await el.updateComplete;
    expect(el.resolved).to.equal(false);

    expect(committed).to.deep.equal([]);

    // 3. Uncanceled resolve commits resolved=true, collapses body, announces, and moves focus to banner.
    const pendingResolve = oneEvent(el, 'lr-thread-resolve-request');
    resolveBtn.click();
    const resEv = (await pendingResolve) as CustomEvent<LyraThreadResolveDetail>;
    expect(resEv.cancelable).to.equal(true);
    expect(resEv.detail).to.deep.equal({ resolved: true });
    await el.updateComplete;
    await Promise.resolve();

    expect(el.resolved).to.equal(true);
    expect(el.hasAttribute('resolved')).to.equal(true);
    expect(sinkTexts('polite')).to.include('Thread resolved.');
    const banner = el.shadowRoot!.querySelector<HTMLElement>('[part="resolved-banner"]')!;
    const toggleBtn = banner.querySelector<HTMLButtonElement>('[data-action="toggle-resolved"]')!;
    const reopenBtn = banner.querySelector<HTMLButtonElement>('[data-action="reopen"]')!;
    const threadBody = el.shadowRoot!.querySelector<HTMLElement>('.thread-body')!;
    expect(toggleBtn.getAttribute('aria-expanded')).to.equal('false');
    expect(threadBody.hidden).to.equal(true);
    expect(deepActiveElementIn(document) === toggleBtn).to.equal(true);
    await expect(el).to.be.accessible();

    // Expand and collapse resolved thread.
    toggleBtn.click();
    await el.updateComplete;
    expect(toggleBtn.getAttribute('aria-expanded')).to.equal('true');
    expect(threadBody.hidden).to.equal(false);
    await expect(el).to.be.accessible();

    toggleBtn.click();
    await el.updateComplete;
    expect(toggleBtn.getAttribute('aria-expanded')).to.equal('false');
    expect(threadBody.hidden).to.equal(true);

    // Reopen thread restores focus to Resolve button.
    await focusByKeyboard(reopenBtn);
    const pendingReopen = oneEvent(el, 'lr-thread-resolve-request');
    reopenBtn.click();
    const reopenEv = (await pendingReopen) as CustomEvent<LyraThreadResolveDetail>;
    expect(reopenEv.detail).to.deep.equal({ resolved: false });
    await el.updateComplete;
    await Promise.resolve();

    expect(el.resolved).to.equal(false);
    expect(committed).to.deep.equal([true, false]);
    expect(sinkTexts('polite')).to.include('Thread reopened.');
    expect(
      deepActiveElementIn(document) === el.shadowRoot!.querySelector('[data-action="resolve"]'),
    ).to.equal(true);
  });

  it('enforces without-reply, disabled, readonly, and clears stale edit/reply when comments change', async () => {
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread without-reply allow-resolve .comments=${THREAD_COMMENTS}></lr-comment-thread>
    `);
    expect(el.withoutReply).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="composer"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[data-action="reply"]') === null).to.equal(true);

    // Removing the attribute restores the replies.
    el.removeAttribute('without-reply');
    await el.updateComplete;
    expect(el.withoutReply).to.equal(false);
    expect(Boolean(el.shadowRoot!.querySelector('[part="composer"]'))).to.equal(true);

    // Open edit and reply, then remove the target comment -> transient state clears cleanly.
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="reply"]')!.click();
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="edit"]')!.click();
    await el.updateComplete;
    expect(Boolean(el.shadowRoot!.querySelector('[part="edit-form"]'))).to.equal(true);
    expect(Boolean(el.shadowRoot!.querySelector('.reply-banner'))).to.equal(true);

    el.comments = [THREAD_COMMENTS[1]!];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="edit-form"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('.reply-banner') === null).to.equal(true);

    // Readonly hides mutating controls and disables reactions, but allows resolved expand/collapse.
    el.comments = THREAD_COMMENTS;
    el.readonly = true;
    el.resolved = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="composer"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="actions"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[data-action="reopen"]') === null).to.equal(true);
    const toggleBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="toggle-resolved"]')!;
    expect(toggleBtn.disabled).to.equal(false);
    toggleBtn.click();
    await el.updateComplete;
    expect(toggleBtn.getAttribute('aria-expanded')).to.equal('true');
    const reaction = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="reaction"]')!;
    expect(reaction.disabled).to.equal(true);
    await expect(el).to.be.accessible();

    // Disabled disables every control including resolved banner toggle and blocks keyboard shortcuts.
    el.readonly = false;
    el.resolved = false;
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="edit"]')!.click();
    await el.updateComplete;
    const composerInput = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="composer-input"]')!;
    const editInput = el.shadowRoot!.querySelector<HTMLTextAreaElement>('.edit-input')!;
    el.disabled = true;
    // Synthetic keydown while disabled is ignored cleanly.
    composerInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    editInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    el.resolved = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="toggle-resolved"]')!.disabled).to.equal(true);
    expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="reopen"]')!.disabled).to.equal(true);
    expect(el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="composer-input"]')!.disabled).to.equal(true);
    await expect(el).to.be.accessible();
  });

  it('guards lifecycle transitions when disconnected mid-event or before scheduled focus callbacks', async () => {
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread allow-resolve .comments=${THREAD_COMMENTS}></lr-comment-thread>
    `);
    const parent = el.parentElement!;

    // Disconnecting inside lr-thread-resolve-request prevents stale commit.
    el.addEventListener(
      'lr-thread-resolve-request',
      () => {
        el.remove();
      },
      { once: true },
    );
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="resolve"]')!.click();
    expect(el.resolved).to.equal(false);

    // Reattach, trigger reply + edit + resolve with disconnect+reconnect so generation guards bail safely.
    parent.appendChild(el);
    await el.updateComplete;
    const replyBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="reply"]')!;
    replyBtn.click();
    el.remove();
    parent.appendChild(el);
    await el.updateComplete;
    await Promise.resolve();

    const editBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="edit"]')!;
    await focusByKeyboard(editBtn);
    editBtn.click();
    el.remove();
    parent.appendChild(el);
    await el.updateComplete;
    await Promise.resolve();

    const resolveBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="resolve"]')!;
    await focusByKeyboard(resolveBtn);
    resolveBtn.click();
    el.remove();
    parent.appendChild(el);
    await el.updateComplete;
    await Promise.resolve();
    expect(el.resolved).to.equal(true);

    // Same-task disabled writes block clicks/submits before the disabled attribute reflects to DOM.
    el.resolved = false;
    await el.updateComplete;
    let sameTaskEvents = 0;
    for (const type of [
      'lr-comment-submit',
      'lr-comment-edit',
      'lr-comment-delete',
      'lr-comment-react',
      'lr-thread-resolve-request',
      'lr-thread-resolve',
    ]) {
      el.addEventListener(type, () => {
        sameTaskEvents += 1;
      });
    }
    const input = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="composer-input"]')!;
    input.value = 'Ready';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    const btnResolve = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="resolve"]')!;
    const btnReact = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="reaction"]')!;
    const btnReply = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="reply"]')!;
    const btnEdit = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="edit"]')!;
    const btnDelete = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="delete"]')!;
    const btnSubmit = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!;
    el.disabled = true;
    btnResolve.click();
    btnReact.click();
    btnReply.click();
    btnEdit.click();
    btnDelete.click();
    btnSubmit.click();
    await el.updateComplete;

    // Also same-task disabled on edit Save and resolved banner toggle.
    el.disabled = false;
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="edit"]')!.click();
    await el.updateComplete;
    const btnSave = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="save-edit"]')!;
    el.disabled = true;
    btnSave.click();
    await el.updateComplete;

    el.disabled = false;
    el.resolved = true;
    await el.updateComplete;
    const btnToggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="toggle-resolved"]')!;
    el.disabled = true;
    btnToggle.click();
    await el.updateComplete;
    expect(btnToggle.getAttribute('aria-expanded')).to.equal('false');
    expect(sameTaskEvents).to.equal(0);
  });

  it('supports Edit and threaded Reply inside an expanded resolved thread and clears drafts on collapse', async () => {
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread resolved allow-resolve .comments=${THREAD_COMMENTS}></lr-comment-thread>
    `);
    const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="toggle-resolved"]')!;
    toggle.click();
    await el.updateComplete;
    expect(toggle.getAttribute('aria-expanded')).to.equal('true');

    // Edit inside an expanded resolved thread opens the edit form and saves cleanly.
    const editBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="edit"]')!;
    editBtn.click();
    await el.updateComplete;
    const editInput = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="edit-form"] .edit-input');
    expect(editInput !== null).to.equal(true);
    editInput!.value = 'Updated inside resolved';
    editInput!.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const editEventPromise = oneEvent(el, 'lr-comment-edit');
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="save-edit"]')!.click();
    const editEv = (await editEventPromise) as CustomEvent<LyraCommentEditDetail>;
    expect(editEv.detail).to.deep.equal({ commentId: 'c1', body: 'Updated inside resolved' });

    // Reply inside an expanded resolved thread preserves parentId instead of submitting top-level.
    const replyBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="reply"]')!;
    replyBtn.click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('.reply-banner') !== null).to.equal(true);
    const composer = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="composer-input"]')!;
    composer.value = 'Reply inside resolved';
    composer.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const submitPromise = oneEvent(el, 'lr-comment-submit');
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!.click();
    const submitEv = (await submitPromise) as CustomEvent<LyraCommentSubmitDetail>;
    expect(submitEv.detail).to.deep.equal({ body: 'Reply inside resolved', parentId: 'c1' });

    // Collapsing the resolved thread again clears open edit/reply drafts.
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="edit"]')!.click();
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="reply"]')!.click();
    await el.updateComplete;
    toggle.click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="edit-form"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('.reply-banner') === null).to.equal(true);
  });

  it('repairs focus across controlled resolved, readonly, withoutReply, disabled, and async comment removal without stealing external focus', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <button id="outside" type="button">Outside</button>
        <lr-comment-thread allow-resolve .comments=${THREAD_COMMENTS}></lr-comment-thread>
      </div>
    `);
    const outside = wrap.querySelector<HTMLButtonElement>('#outside')!;
    const el = wrap.querySelector<LyraCommentThread>('lr-comment-thread')!;

    // 1. Controlled async resolve: veto click, then set resolved = true later.
    el.addEventListener('lr-thread-resolve-request', (event) => event.preventDefault(), { once: true });
    const resolveBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="resolve"]')!;
    await focusByKeyboard(resolveBtn);
    resolveBtn.click();
    await el.updateComplete;
    expect(deepActiveElementIn(document) === resolveBtn).to.equal(true);
    el.resolved = true;
    await el.updateComplete;
    expect(
      deepActiveElementIn(document) === el.shadowRoot!.querySelector('[data-action="toggle-resolved"]'),
    ).to.equal(true);

    // 2. Controlled async reopen moves focus back into the thread.
    el.resolved = false;
    await el.updateComplete;
    expect(
      deepActiveElementIn(document) === el.shadowRoot!.querySelector('[data-action="resolve"]'),
    ).to.equal(true);

    // 3. External readonly = true repairs focus from a removed action onto the comment item.
    const editBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="edit"]')!;
    await focusByKeyboard(editBtn);
    el.readonly = true;
    await el.updateComplete;
    expect(
      deepActiveElementIn(document) === el.shadowRoot!.querySelector('[data-comment-id="c1"]'),
    ).to.equal(true);
    el.readonly = false;
    await el.updateComplete;

    // 4. External withoutReply = true repairs focus from composer onto a surviving control inside the thread.
    const composer = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="composer-input"]')!;
    await focusByKeyboard(composer);
    el.withoutReply = true;
    await el.updateComplete;
    expect(composedContains(el, deepActiveElementIn(document))).to.equal(true);
    expect(deepActiveElementIn(document) === document.body).to.equal(false);
    el.withoutReply = false;
    await el.updateComplete;

    // 5. External disabled = true repairs focus from a now-disabled control onto the comment/base instead of body.
    const reactBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [part="reaction"]')!;
    await focusByKeyboard(reactBtn);
    el.disabled = true;
    await el.updateComplete;
    expect(composedContains(el, deepActiveElementIn(document))).to.equal(true);
    expect(deepActiveElementIn(document) === document.body).to.equal(false);
    el.disabled = false;
    await el.updateComplete;

    // 6. Async comment removal: Delete click without synchronous removal keeps focus until async comments update.
    const deleteBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="delete"]')!;
    await focusByKeyboard(deleteBtn);
    deleteBtn.click();
    await el.updateComplete;
    expect(deepActiveElementIn(document) === deleteBtn).to.equal(true);
    el.comments = [THREAD_COMMENTS[1]!];
    await el.updateComplete;
    const neighbor = el.shadowRoot!.querySelector<HTMLElement>('[data-comment-id="c2"]')!;
    expect(neighbor.contains(deepActiveElementIn(document))).to.equal(true);

    // 7. External focus outside the thread is never stolen by prop updates.
    outside.focus();
    el.resolved = true;
    await el.updateComplete;
    expect((deepActiveElementIn(document) as HTMLElement | null)?.id).to.equal('outside');
  });

  it('ignores modified Escape/Mod+Enter chords and defaultPrevented keydown events', async () => {
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread .comments=${THREAD_COMMENTS}></lr-comment-thread>
    `);
    let submits = 0;
    let edits = 0;
    el.addEventListener('lr-comment-submit', () => {
      submits += 1;
    });
    el.addEventListener('lr-comment-edit', () => {
      edits += 1;
    });

    // Activate reply target and draft text in composer.
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="reply"]')!.click();
    await el.updateComplete;
    const composer = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="composer-input"]')!;
    composer.value = 'Draft reply';
    composer.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    // Modified Escape and Mod+Enter chords + defaultPrevented events must not cancel or submit.
    for (const init of [
      { key: 'Escape', ctrlKey: true },
      { key: 'Escape', metaKey: true },
      { key: 'Escape', altKey: true },
      { key: 'Escape', shiftKey: true },
      { key: 'Enter', ctrlKey: true, shiftKey: true },
      { key: 'Enter', ctrlKey: true, altKey: true },
      { key: 'Enter', ctrlKey: true, metaKey: true },
    ]) {
      composer.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true }));
    }
    const preventedEscape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    preventedEscape.preventDefault();
    composer.dispatchEvent(preventedEscape);
    const preventedEnter = new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true });
    preventedEnter.preventDefault();
    composer.dispatchEvent(preventedEnter);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('.reply-banner') !== null).to.equal(true);
    expect(submits).to.equal(0);

    // Same guards apply inside the inline edit textarea.
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-comment-id="c1"] [data-action="edit"]')!.click();
    await el.updateComplete;
    const editInput = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="edit-form"] .edit-input')!;
    for (const init of [
      { key: 'Escape', ctrlKey: true },
      { key: 'Escape', metaKey: true },
      { key: 'Escape', altKey: true },
      { key: 'Escape', shiftKey: true },
      { key: 'Enter', metaKey: true, shiftKey: true },
      { key: 'Enter', ctrlKey: true, metaKey: true },
    ]) {
      editInput.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true }));
    }
    const preventedEditEsc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    preventedEditEsc.preventDefault();
    editInput.dispatchEvent(preventedEditEsc);
    const preventedEditSave = new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true });
    preventedEditSave.preventDefault();
    editInput.dispatchEvent(preventedEditSave);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="edit-form"]') !== null).to.equal(true);
    expect(edits).to.equal(0);
  });
});

it('keeps focus and an open edit on their own comment when another comment arrives before it', async () => {
  const [first, second] = THREAD_COMMENTS as [LyraComment, LyraComment];
  const later: LyraComment = { ...second, parentId: undefined };
  const reply: LyraComment = { id: 'reply', parentId: 'c1', author: 'Alan Turing', body: 'New reply', editable: true, deletable: true };
  const el = await fixture<LyraCommentThread>(html`<lr-comment-thread .comments=${[first, later]}></lr-comment-thread>`);
  const focusedComment = (): string | undefined =>
    (deepActiveElementIn(document) as HTMLElement | null)?.closest<HTMLElement>('[part="comment"]')?.dataset['commentId'];
  const control = (action: string): HTMLElement =>
    el.shadowRoot!.querySelector<HTMLElement>(`[data-comment-id="c2"] [data-action="${action}"]`)!;
  await focusByKeyboard(control('delete'));
  el.comments = [first, reply, later];
  await el.updateComplete;
  expect(focusedComment()).to.equal('c2');

  control('edit').click();
  await el.updateComplete;
  const editor = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[data-comment-id="c2"] textarea')!;
  await focusByKeyboard(editor);
  editor.setSelectionRange(3, 6);
  el.comments = [first, later];
  await el.updateComplete;
  expect([editor.isConnected, editor.selectionStart, editor.selectionEnd]).to.deep.equal([true, 3, 6]);
  expect(focusedComment()).to.equal('c2');

  const reactions = first.reactions!;
  const heart = el.shadowRoot!.querySelectorAll<HTMLElement>('[data-comment-id="c1"] [part="reaction"]')[1]!;
  await focusByKeyboard(heart);
  el.comments = [{ ...first, reactions: [{ emoji: '🎉', label: 'Party', count: 1, reacted: false }, ...reactions] }, later];
  await el.updateComplete;
  expect(deepActiveElementIn(document)?.getAttribute('aria-label')).to.include('Heart');
});

for (const [title, reopen, type, withdraw] of [
  ['disabled', false, 'lr-thread-resolve-request', (el) => { el.disabled = true; }],
  ['readonly', false, 'lr-thread-resolve-request', (el) => { el.readonly = true; }],
  ['without Resolve', false, 'lr-thread-resolve-request', (el) => { el.allowResolve = false; }],
  ['without Resolve before the click arrives', false, 'click', (el) => { el.allowResolve = false; }],
  ['readonly while reopening', true, 'lr-thread-resolve-request', (el) => { el.readonly = true; }],
] as [string, boolean, string, (el: LyraCommentThread) => void][]) {
  it(`keeps the thread as it is when a listener makes it ${title}`, async () => {
    const el = await fixture<LyraCommentThread>(html`
      <lr-comment-thread allow-resolve .resolved=${reopen} .comments=${THREAD_COMMENTS}></lr-comment-thread>
    `);
    let settled = 0;
    el.addEventListener('lr-thread-resolve', () => { settled += 1; });
    el.addEventListener(type, () => withdraw(el), { capture: true });
    el.shadowRoot!.querySelector<HTMLButtonElement>(`[data-action="${reopen ? 'reopen' : 'resolve'}"]`)!.click();
    await el.updateComplete;
    expect(el.resolved).to.equal(reopen);
    expect(settled).to.equal(0);
  });
}

it('says so when a comment has more reactions than are shown', async () => {
  const comment = (id: string, count: number): LyraComment => ({
    id, author: 'Ada', body: 'Hi', reactions: Array.from({ length: count }, (_, index) => ({ emoji: String.fromCodePoint(0x1f400 + index), count: 1 })),
  });
  const long = comment('unusable', 65);
  const unusable = { ...long, reactions: long.reactions!.map((reaction, index) => (index < 64 ? { ...reaction, emoji: ' ' } : reaction)) };
  const el = await fixture<LyraCommentThread>(html`
    <lr-comment-thread .comments=${[comment('full', 64), comment('over', 65), unusable]}></lr-comment-thread>
  `);
  const shown = [...el.shadowRoot!.querySelectorAll('[part="comment"]')].map((row) => [
    row.querySelectorAll('[part="reaction"]').length, row.querySelector('.limit-notice')?.textContent ?? null,
  ]);
  expect(shown).to.deep.equal([
    [64, null], [64, 'Only the first 64 items are shown.'], [0, 'Only the first 64 items are shown.'],
  ]);
  await expect(el).to.be.accessible();
});

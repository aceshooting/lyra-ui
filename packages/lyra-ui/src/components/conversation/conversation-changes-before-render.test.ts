import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import '../lr-prompt-queue.js';
import '../lr-selection-toolbar.js';
import '../lr-transcript-feed.js';
import type { LyraPromptQueue } from '../lr-prompt-queue.js';
import type { LyraSelectionToolbar } from '../lr-selection-toolbar.js';
import type { LyraTranscriptFeed } from '../lr-transcript-feed.js';

describe('conversation components changed before their next render', () => {
  it('lr-prompt-queue keeps focus when the application only asks for its items to be read again', async () => {
    const el = await fixture<LyraPromptQueue>(html`<lr-prompt-queue .items=${[{ id: 'a', value: 'First' }, { id: 'b', value: 'Second' }]}></lr-prompt-queue>`);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[data-id="b"] [data-action="remove"]')!);
    el.requestUpdate('items');
    await el.updateComplete;
    const focused = el.shadowRoot!.activeElement as HTMLElement | null;
    expect([focused?.dataset['action'], focused?.closest<HTMLElement>('[data-id]')?.dataset['id']]).to.deep.equal(['remove', 'b']);
  });

  it('lr-selection-toolbar opens after being moved before its first open render', async () => {
    const box = await fixture<HTMLElement>(html`<div><lr-selection-toolbar></lr-selection-toolbar></div>`);
    const el = box.querySelector<LyraSelectionToolbar>('lr-selection-toolbar')!;
    const errors: unknown[] = [];
    const onRejection = (event: PromiseRejectionEvent): void => { event.preventDefault(); errors.push(event.reason); };
    window.addEventListener('unhandledrejection', onRejection);
    try {
      el.text = 'selected';
      el.open = true;
      box.append(el);
      await waitUntil(() => el.shadowRoot!.querySelectorAll('[data-action]').length > 0);
      await new Promise<void>(resolve => { setTimeout(resolve); });
    } finally {
      window.removeEventListener('unhandledrejection', onRejection);
    }
    expect(errors.map(String)).to.deep.equal([]);
  });

  it('lr-transcript-feed follows when a listener engages it before the jump button handles the click', async () => {
    const el = await fixture<LyraTranscriptFeed>(html`<lr-transcript-feed style="display:block;block-size:120px"
      .entries=${Array.from({ length: 40 }, (_, i) => ({ id: `e${i}`, speaker: 'A', text: `Line ${i}` }))}></lr-transcript-feed>`);
    const scroller = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    scroller.style.blockSize = '120px';
    await waitUntil(() => scroller.scrollHeight > scroller.clientHeight);
    scroller.scrollTop = 0;
    scroller.dispatchEvent(new Event('scroll'));
    await waitUntil(() => !el.follow);
    await el.updateComplete;
    const jump = el.shadowRoot!.querySelector<HTMLElement>('[part="jump-button"]')!;
    const changes: unknown[] = [];
    el.addEventListener('lr-follow-change', event => changes.push((event as CustomEvent).detail));
    // A real key press lets the update finish between the two click listeners.
    el.addEventListener('click', () => { el.follow = true; }, { capture: true, once: true });
    await focusByKeyboard(jump);
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect([el.follow, changes]).to.deep.equal([true, []]);
  });
});

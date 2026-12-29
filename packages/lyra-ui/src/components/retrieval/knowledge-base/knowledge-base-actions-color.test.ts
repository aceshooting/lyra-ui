import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import '../../lr-knowledge-base.js';
import type { LyraKnowledgeBase } from '../../lr-knowledge-base.js';

it('keeps a set resting colour on the row actions while hovered and pressed', async () => {
  const el = await fixture<LyraKnowledgeBase>(html`<lr-knowledge-base style="--lr-icon-button-color: rgb(1, 2, 3)"
    .sources=${[{ id: 'a', name: 'Guide', syncStatus: 'synced' }] as LyraKnowledgeBase['sources']}></lr-knowledge-base>`);
  const trigger = (): HTMLElement | null | undefined =>
    el.shadowRoot!.querySelector('lr-table')?.shadowRoot?.querySelector<HTMLElement>('[part="actions-trigger"]');
  await waitUntil(trigger, 'the row actions');
  const button = trigger()!;
  const color = async (): Promise<string> => {
    await settlePointer();
    await Promise.all(button.getAnimations().map((animation) => animation.finished.catch(() => undefined)));
    return getComputedStyle(button).color;
  };
  try {
    await hoverUntilMatched(button, 'the row actions never hovered');
    expect(await color(), 'hover').to.equal('rgb(1, 2, 3)');
    await sendMouse({ type: 'down' });
    expect(await color(), 'press').to.equal('rgb(1, 2, 3)');
  } finally {
    await resetMouse();
  }
});

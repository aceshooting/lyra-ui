import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-rag-answer.js';
import '../../lr-source-card.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraRagAnswer } from './rag-answer.class.js';

const citations = ['a', 'b', 'c'].map((id) => ({ id, sourceId: id, label: id }));
const sources = ['a', 'b', 'c'].map((id) => ({ id, name: `${id}.md` }));
const assessment = { supportedClaims: 1, unsupportedClaims: 0, coverage: 1 };

const answer = async (): Promise<LyraRagAnswer> => {
  const el = await fixture<LyraRagAnswer>(html`<lr-rag-answer answer="x" .citations=${citations} .sources=${sources}></lr-rag-answer>`);
  await waitUntil(() => el.shadowRoot!.querySelectorAll('lr-source-card')[2]?.shadowRoot?.querySelector('button'));
  return el;
};
const badges = (root: ParentNode): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('lr-citation-badge')];
const focusBadge = (badge: HTMLElement) => focusByKeyboard(badge.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!);

describe('lr-rag-answer focus', () => {
  it('moves focus from a removed citation to its neighbor and then to the answer', async () => {
    const el = await answer();
    await focusBadge(badges(el.shadowRoot!)[1]!);
    el.citations = [citations[0]!, citations[2]!];
    await waitUntil(() => el.shadowRoot!.activeElement === badges(el.shadowRoot!)[1], 'the neighbor');
    el.citations = [];
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'base', 'the answer');
  });

  it('follows a citation into the grounding summary and back', async () => {
    const el = await answer();
    await focusBadge(badges(el.shadowRoot!)[2]!);
    el.assessment = assessment;
    const grounding = () => el.shadowRoot!.querySelector('[part="grounding"]')?.shadowRoot;
    await waitUntil(() => grounding()?.activeElement && grounding()!.activeElement === badges(grounding()!)[2], 'in the summary');
    el.assessment = null;
    await waitUntil(() => el.shadowRoot!.activeElement === badges(el.shadowRoot!)[2], 'back in the answer');
  });

  it('moves focus from a removed source to its neighbor and leaves other focus alone', async () => {
    const el = await answer();
    const cards = () => [...el.shadowRoot!.querySelectorAll<HTMLElement>('lr-source-card')];
    await focusByKeyboard(cards()[2]!.shadowRoot!.querySelector<HTMLElement>('button')!);
    el.sources = sources.slice(0, 2);
    await waitUntil(() => el.shadowRoot!.activeElement === cards()[1], 'the neighbor');

    const outside = await fixture<HTMLButtonElement>(html`<button>Outside</button>`);
    await focusByKeyboard(outside);
    el.sources = [];
    el.citations = [];
    await el.updateComplete;
    await aTimeout(0);
    expect(document.activeElement === outside).to.equal(true);
  });
});

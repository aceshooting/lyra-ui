import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-rag-answer.js';
import type { LyraRagAnswer } from '../../lr-rag-answer.js';
import type { LyraSourceCard } from '../../lr-source-card.js';

describe('<lr-rag-answer> blank source names', () => {
  it('gives a source with a whitespace-only name an empty card heading', async () => {
    const el = await fixture<LyraRagAnswer>(html`<lr-rag-answer answer="See the sources."
      .sources=${[{ id: 'guide', name: 'guide.md' }, { id: 'blank', name: '   ' }]}></lr-rag-answer>`);
    const cards = [...el.shadowRoot!.querySelectorAll<LyraSourceCard>('lr-source-card')];
    expect(cards.map((card) => card.heading)).to.deep.equal(['guide.md', '']);
  });
});

import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-retrieval-compare.js';
import type { LyraRetrievalCompare } from '../../lr-retrieval-compare.js';

const chunk = (id: string, score: number, rank?: number) => ({ id, text: id, score, rank, source: { id: 's', name: 'Source' } });
const order = (el: LyraRetrievalCompare): (string | undefined)[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-chunk-id]')].map((node) => node.dataset['chunkId']);

it('renders a set without a chunk list as empty and tied ranks by score, then input order', async () => {
  const el = await fixture<LyraRetrievalCompare>(html`<lr-retrieval-compare></lr-retrieval-compare>`);
  (el as { sets: unknown }).sets = [
    { id: 'broken', label: 'Broken', chunks: 'none' },
    { id: 'tied', label: 'Tied', chunks: [chunk('low', 0.1, 1), chunk('first', 0.9, 1), chunk('second', 0.9, 1), chunk('unscored', NaN, 1)] },
  ];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="set"]')).to.have.length(2);
  expect(order(el).slice(0, 3)).to.deep.equal(['first', 'second', 'low']);
});

it('selects nothing for a selection that is not text and shows no set for a value that is not a list', async () => {
  const el = await fixture<LyraRetrievalCompare>(html`<lr-retrieval-compare selected-chunk-id="a" .sets=${[{ id: 's', label: 'S', chunks: [chunk('a', 1)] }]}></lr-retrieval-compare>`);
  expect(el.shadowRoot!.querySelectorAll('[aria-pressed="true"]')).to.have.length(1);
  (el as { selectedChunkId: unknown }).selectedChunkId = 7;
  await el.updateComplete;
  expect(el.selectedChunkId).to.equal('');
  expect(el.shadowRoot!.querySelectorAll('[aria-pressed="true"]')).to.have.length(0);
  (el as { sets: unknown }).sets = 'none';
  await el.updateComplete;
  expect(order(el)).to.deep.equal([]);
});

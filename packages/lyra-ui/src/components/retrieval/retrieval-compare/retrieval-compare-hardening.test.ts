import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-retrieval-compare.js';
import type { LyraRetrievalCompare, RetrievalComparisonSet } from '../../lr-retrieval-compare.js';

const chunk = { id: 'c1', text: 'Shared', score: 0.5, source: { id: 's', name: 'Source' } };
const sets = (labels: unknown[]): RetrievalComparisonSet[] =>
  labels.map((label, index) => ({ id: `set-${index}`, label, chunks: [chunk] }) as RetrievalComparisonSet);

describe('retrieval-compare hardening', () => {
  it('restores and reflects the size and frame defaults when removed or invalid', async () => {
    const el = await fixture<LyraRetrievalCompare>(html`<lr-retrieval-compare size="s" frame="plain"
      selected-chunk-id="c1" .sets=${sets(['A'])}></lr-retrieval-compare>`);
    el.removeAttribute('size');
    el.removeAttribute('frame');
    el.removeAttribute('selected-chunk-id');
    await el.updateComplete;
    expect([el.size, el.frame, el.selectedChunkId]).to.deep.equal(['m', 'card', '']);
    expect(el.shadowRoot!.querySelector('[aria-pressed="true"]') === null).to.equal(true);
    el.setAttribute('size', 'huge');
    el.setAttribute('frame', 'bogus');
    await el.updateComplete;
    expect([el.size, el.frame]).to.deep.equal(['m', 'card']);
    expect([el.getAttribute('size'), el.getAttribute('frame')]).to.deep.equal(['m', 'card']);
    (el as unknown as Record<string, unknown>)['size'] = 'xl';
    await el.updateComplete;
    expect(el.getAttribute('size')).to.equal('xl');
  });

  it('renders a blank or missing set label as neither a heading nor a section name', async () => {
    const el = await fixture<LyraRetrievalCompare>(html`<lr-retrieval-compare .sets=${sets(['', '   ', undefined, 'Named'])}></lr-retrieval-compare>`);
    const sections = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="set"]')];
    const summary = sections.map((section) => {
      const heading = section.querySelector('[part="set-heading"]')!;
      return [section.hasAttribute('aria-labelledby'), heading.getAttribute('role'), heading.getAttribute('aria-level')];
    });
    expect(summary).to.deep.equal([[false, null, null], [false, null, null], [false, null, null], [true, 'heading', '3']]);
    const named = sections[3]!;
    expect(named.getAttribute('aria-labelledby')).to.equal(named.querySelector('[part="set-heading"]')!.id);
  });
});

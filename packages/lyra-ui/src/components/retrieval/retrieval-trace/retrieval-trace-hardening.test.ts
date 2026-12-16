import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-retrieval-trace.js';
import type { LyraRetrievalTrace } from '../../lr-retrieval-trace.js';
import type { RetrievalStage } from './retrieval-trace.class.js';
import type { LyraSpanWaterfall } from '../../lr-span-waterfall.js';

describe('lr-retrieval-trace hardening', () => {
  it('omits a stage with unplaceable timing from the evidence list as well as the timeline', async () => {
    const stages = [
      { id: 'ok', kind: 'embed', startMs: 0, endMs: 10, status: 'success', evidence: { text: 'Placed' } },
      { id: 'nan', kind: 'embed', startMs: Number.NaN, status: 'success', evidence: { text: 'Orphan' } },
      { id: 'text', kind: 'embed', startMs: '5', status: 'success', evidence: { text: 'Orphan' } },
      { id: 'end', kind: 'embed', startMs: 1, endMs: Number.POSITIVE_INFINITY, status: 'success', evidence: { text: 'Orphan' } },
    ] as unknown as RetrievalStage[];
    const el = await fixture<LyraRetrievalTrace>(html`<lr-retrieval-trace .stages=${stages}></lr-retrieval-trace>`);
    const rows = [...el.shadowRoot!.querySelectorAll('[part="evidence-row"]')].map((row) => row.getAttribute('data-id'));
    expect(rows).to.deep.equal(['ok']);
    const waterfall = el.shadowRoot!.querySelector('lr-span-waterfall') as LyraSpanWaterfall;
    expect(waterfall.spans.map((span) => span.id)).to.deep.equal(['ok']);
  });

  it('caps evidence rows at the timeline ceiling with a localized notice', async () => {
    const stages: RetrievalStage[] = Array.from({ length: 501 }, (_, index) => ({
      id: `s${index}`, kind: 'retrieve', startMs: index, endMs: index + 1, status: 'success', evidence: { text: `Evidence ${index}` },
    }));
    const el = await fixture<LyraRetrievalTrace>(html`<lr-retrieval-trace .stages=${stages}></lr-retrieval-trace>`);
    expect(el.shadowRoot!.querySelectorAll('[part="evidence-row"]').length).to.equal(500);
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal('Only the first 500 items are shown.');
  });

  it('ignores stage entries that are not records', async () => {
    const stages = [null, undefined, 7, 'stage', { id: 'ok', kind: 'embed', startMs: 0, endMs: 10, status: 'success', evidence: { text: 'Placed' } }] as unknown as RetrievalStage[];
    const el = await fixture<LyraRetrievalTrace>(html`<lr-retrieval-trace .stages=${[{ id: 'first', kind: 'embed', startMs: 0, status: 'success' }]}></lr-retrieval-trace>`);
    el.stages = stages;
    await el.updateComplete;
    expect([...el.shadowRoot!.querySelectorAll('[part="evidence-row"]')].map((row) => row.getAttribute('data-id'))).to.deep.equal(['ok']);
    el.stages = [null] as unknown as RetrievalStage[];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="empty"]').length).to.equal(1);
  });
});

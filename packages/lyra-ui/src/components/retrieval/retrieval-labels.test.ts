import { expect, fixture } from '@open-wc/testing';
import { html, unsafeStatic } from 'lit/static-html.js';
import { chunks } from '../../../test/retrieval-results-fixtures.js';
import '../lr-chunk-inspector.js';
import '../lr-claim-evidence.js';
import '../lr-graph-legend.js';
import '../lr-grounding-summary.js';
import '../lr-ingestion-queue.js';
import '../lr-memory-panel.js';
import '../lr-mind-map.js';
import '../lr-path-strip.js';
import '../lr-provenance-panel.js';
import '../lr-rag-answer.js';
import '../lr-retrieval-compare.js';
import '../lr-retrieval-results.js';
import '../lr-retrieval-search.js';

for (const name of ['chunk-inspector', 'claim-evidence', 'graph-legend', 'grounding-summary', 'ingestion-queue',
  'memory-panel', 'mind-map', 'path-strip', 'provenance-panel', 'rag-answer', 'retrieval-compare', 'retrieval-results', 'retrieval-search']) {
  it(`lr-${name} keeps its default name for a blank label and has none for an empty one`, async () => {
    const element = unsafeStatic(`lr-${name}`);
    const el = await fixture<HTMLElement & { label?: string; updateComplete: Promise<unknown> }>(html`<${element}></${element}>`);
    // These two name only a list that has entries.
    if (name === 'chunk-inspector' || name === 'retrieval-results') Object.assign(el, { chunks });
    if (name === 'mind-map') Object.assign(el, { topics: [{ id: 'a', label: 'A' }] });
    await el.updateComplete;
    const named = name === 'mind-map' ? '[part="svg"]' : '[part~="base"]';
    const label = () => el.shadowRoot!.querySelector(named)!.getAttribute('aria-label');
    const standard = label();
    expect(standard).to.match(/\S/);
    el.label = '  \n';
    await el.updateComplete;
    expect(label()).to.equal(standard);
    el.label = '';
    await el.updateComplete;
    expect(label()).to.equal('');
  });
}

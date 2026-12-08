import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-rag-eval-dashboard.js';
import type { LyraRagEvalDashboard } from './rag-eval-dashboard.class.js';

const metrics = [{ id: 'mrr', label: 'MRR', category: 'retrieval' as const }];
const runs = [{ id: 'r1', label: 'Run 1', metrics: { mrr: 0.85 } }];

it('registers stat, lite-chart and empty lazily only when the state renders them', async () => {
  expect(Boolean(customElements.get('lr-lite-chart'))).to.equal(false);
  expect(Boolean(customElements.get('lr-stat'))).to.equal(false);
  expect(Boolean(customElements.get('lr-empty'))).to.equal(false);

  const el = await fixture<LyraRagEvalDashboard>(
    html`<lr-rag-eval-dashboard without-chart .metrics=${metrics} .runs=${runs}></lr-rag-eval-dashboard>`
  );
  const Stat = customElements.get('lr-stat');
  expect(Boolean(Stat && el.shadowRoot!.querySelector('lr-stat') instanceof Stat)).to.equal(true);
  expect(Boolean(customElements.get('lr-lite-chart'))).to.equal(false);
  expect(Boolean(customElements.get('lr-empty'))).to.equal(false);

  el.withoutChart = false;
  await el.updateComplete;
  const Chart = customElements.get('lr-lite-chart');
  expect(Boolean(Chart && el.shadowRoot!.querySelector('lr-lite-chart') instanceof Chart)).to.equal(true);
  expect(Boolean(customElements.get('lr-empty'))).to.equal(false);

  el.runs = [];
  await el.updateComplete;
  const Empty = customElements.get('lr-empty');
  expect(Boolean(Empty && el.shadowRoot!.querySelector('lr-empty') instanceof Empty)).to.equal(true);
});

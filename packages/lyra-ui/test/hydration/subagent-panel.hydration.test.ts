import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraSubagentPanel, SubagentNavigationRun } from '../../src/components/lr-subagent-panel.js';

it('serves the nested navigation and current page before hydration and updates selection afterward', async () => {
  const navigationRuns: SubagentNavigationRun[] = [
    { id: 'research', label: 'Researcher', href: '/research' },
    { id: 'review', parentId: 'research', label: 'Reviewer', href: '/review' },
  ];
  const template = html`
    <lr-subagent-panel selected-run-id="review" .navigationRuns=${navigationRuns}></lr-subagent-panel>
  `;
  const server = await ssrStaticDocument(template);
  const review = server.querySelector('lr-subagent-panel')!.shadowRoot!.querySelector('a[href="/review"]');
  expect(review?.getAttribute('aria-current')).to.equal('page');
  expect(review?.closest('li')?.parentElement?.closest('li')?.textContent).to.contain('Researcher');

  const panel = await ssrFixture<LyraSubagentPanel>(template);
  panel.selectedRunId = 'research';
  await panel.updateComplete;
  expect(panel.shadowRoot!.querySelector('a[aria-current="page"]')?.getAttribute('href')).to.equal('/research');
});

it('marks a current structural row before and after hydration', async () => {
  const template = html`
    <lr-subagent-panel selected-run-id="summary" .navigationRuns=${[
      { id: 'summary', label: 'Summary', detail: 'Three completed runs' },
    ]}></lr-subagent-panel>
  `;
  const server = await ssrStaticDocument(template);
  const serverRow = server.querySelector('lr-subagent-panel')!.shadowRoot!.querySelector('li');
  expect(serverRow?.getAttribute('aria-current')).to.equal('true');

  const panel = await ssrFixture<LyraSubagentPanel>(template);
  const row = panel.shadowRoot!.querySelector('li');
  expect(row?.getAttribute('aria-current')).to.equal('true');
  expect(row?.querySelector('[part="detail"]')?.textContent).to.equal('Three completed runs');
});

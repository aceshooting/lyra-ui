import { expect, fixture, html } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import '../components/lr-emoji-picker.js';
import '../components/lr-eval-dataset.js';
import '../components/lr-mention-popover.js';
import '../components/lr-node-palette.js';
import '../components/lr-openapi-viewer.js';
import '../components/lr-org-chart.js';
import '../components/lr-terminal.js';
import type { LyraMentionPopover } from '../components/lr-mention-popover.js';
import type { LyraOrgChart } from '../components/lr-org-chart.js';
import type { LyraTerminal } from '../components/lr-terminal.js';
import { boundedViewerSearchQuery, ViewerSearchWorkBudget } from '../components/viewers/viewer-search-limits.js';
import { caseFold } from './search-haystack.js';

// The capital sigma that ends the query is lower-cased to a final sigma, which the longer word does not contain.
const QUERY = 'ΠΟΛΙΣ';
const TEXT = 'Πολισμα';

/** Types into the search field, through the shadow roots of composed inputs, and counts the matching rows. */
async function matches(template: TemplateResult, field: readonly string[], rows: string): Promise<number> {
  const el = await fixture<HTMLElement & { updateComplete: Promise<unknown> }>(template);
  let input: HTMLElement = el;
  for (const selector of field) input = input.shadowRoot!.querySelector<HTMLElement>(selector)!;
  (input as HTMLInputElement).value = QUERY;
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await el.updateComplete;
  return el.shadowRoot!.querySelectorAll(rows).length;
}

describe('searches that end in a capital sigma', () => {
  it('folds both small sigmas to one letter and keeps accents', () => {
    expect([caseFold(QUERY, 'el'), caseFold('Πόλις', 'el'), caseFold('ΠΟΛΙΣ')]).to.deep.equal(['πολισ', 'πόλισ', 'πολισ']);
  });

  it('match in the viewers', () => {
    const { needle } = boundedViewerSearchQuery(QUERY, 'el');
    expect(new ViewerSearchWorkBudget().includes(TEXT, needle, 'el')).to.equal(true);
  });

  it('match in the terminal, the mention list and the org chart', async () => {
    const terminal = await fixture<LyraTerminal>(html`<lr-terminal></lr-terminal>`);
    terminal.write(`${TEXT}\n`);
    expect(await terminal.search(QUERY), 'terminal').to.equal(1);
    const mentions = await fixture<LyraMentionPopover>(html`<lr-mention-popover .items=${[{ id: 'a', label: TEXT }]} .query=${QUERY}></lr-mention-popover>`);
    expect(mentions.filteredItems.length, 'mention list').to.equal(1);
    const chart = await fixture<LyraOrgChart>(html`<lr-org-chart label="Team" .query=${QUERY} .nodes=${[{ id: 'a', name: TEXT }]}></lr-org-chart>`);
    expect(chart.matchCount, 'org chart').to.equal(1);
  });

  it('match in fields that filter a list', async () => {
    expect(await matches(
      html`<lr-emoji-picker .groups=${[{ key: 'a', label: 'A', emojis: [{ emoji: '🏛️', name: TEXT }] }]}></lr-emoji-picker>`,
      ['[part="search"]'], '[part="emoji"]'), 'emoji picker').to.equal(1);
    expect(await matches(
      html`<lr-node-palette .items=${[{ type: 'a', label: TEXT }]}></lr-node-palette>`,
      ['[part="search"]'], '[part="item"]'), 'node palette').to.equal(1);
    expect(await matches(
      html`<lr-openapi-viewer .spec=${{ openapi: '3.1.0', paths: { '/a': { get: { summary: TEXT } } } }}></lr-openapi-viewer>`,
      ['input'], 'button[aria-expanded]'), 'API reference').to.equal(1);
    const dataset = html`<lr-eval-dataset searchable .examples=${[{ id: 'a', input: TEXT }]}></lr-eval-dataset>`;
    await matches(dataset, ['[part="search-input"]', 'input'], 'lr-table');
    expect(document.querySelector('lr-eval-dataset')!.shadowRoot!.querySelector('lr-table')!.rows.length, 'examples').to.equal(1);
  });
});

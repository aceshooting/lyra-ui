import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-knowledge-base.js';
import type { KnowledgeBaseSource, KnowledgeBaseSourceQuery, KnowledgeSource, LyraKnowledgeBase } from '../../lr-knowledge-base.js';
import type { LyraTable } from '../../data/table/table.class.js';
import type { LyraDropdown } from '../../overlays/overlay/dropdown.class.js';
import type { LyraMenu } from '../../layout/menu/menu.class.js';
import type { LyraMenuItem } from '../../layout/menu/menu-item.class.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';

const row = (id: string, extra: Partial<KnowledgeSource> = {}): KnowledgeSource => ({ id, name: `Source ${id}`, syncStatus: 'synced', ...extra });
function provider(value = row('s0')) {
  const queries: KnowledgeBaseSourceQuery[] = [];
  const source: KnowledgeBaseSource = { revision: 1, lookup: async () => [], locate: async () => null, query: async ({ query }) => {
    queries.push(query);
    return { total: 1, summary: { total: 1, synced: 1, syncing: 0, attention: 0 }, rows: [{ key: value.id, order: 0, value }] };
  } };
  return { source, queries };
}
async function grid(el: LyraKnowledgeBase): Promise<LyraTable<KnowledgeSource>> {
  await waitUntil(() => (el.shadowRoot?.querySelector<LyraTable<KnowledgeSource>>('lr-table')?.rows.length ?? 0) > 0);
  await el.updateComplete;
  const table = el.shadowRoot!.querySelector<LyraTable<KnowledgeSource>>('lr-table')!;
  await table.updateComplete;
  return table;
}
const cellParts = (table: LyraTable<KnowledgeSource>, part: string) =>
  [...table.shadowRoot!.querySelectorAll<HTMLElement>(`[part="cell"] [part="${part}"]`)];

describe('lr-knowledge-base remediation', () => {
  it('mounts only the polite live region it announces through', async () => {
    const pending: KnowledgeBaseSource = { revision: 1, lookup: async () => [], locate: async () => null, query: () => new Promise(() => {}) };
    const el = await fixture<LyraKnowledgeBase>(html`<lr-knowledge-base .dataSource=${pending}></lr-knowledge-base>`);
    expect(el.shadowRoot!.querySelector('lr-table') === null).to.equal(true);
    expect(document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`) !== null).to.equal(true);
    expect(document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`) === null).to.equal(true);
  });

  it('treats prototype-named status, health and permission values as unknown and inert', async () => {
    const rows = [row('p', { syncStatus: 'toString', indexingHealth: 'constructor', permission: 'valueOf' } as unknown as Partial<KnowledgeSource>)];
    const el = await fixture<LyraKnowledgeBase>(html`<lr-knowledge-base .sources=${rows}></lr-knowledge-base>`);
    const table = await grid(el);
    const variants = ['sync-badge', 'health-badge', 'permission-badge'].map((part) => cellParts(table, part)[0]!.getAttribute('variant'));
    expect(variants).to.deep.equal(['neutral', 'neutral', 'neutral']);
    const dropdown = table.shadowRoot!.querySelector<LyraDropdown>('lr-dropdown')!;
    await dropdown.show();
    const sync = dropdown.querySelector<LyraMenuItem>('lr-menu-item[value="sync"]')!;
    await sync.updateComplete;
    expect(sync.disabled).to.equal(true);
  });

  it('renders never synced for non-Date, non-string timestamps and still formats a foreign Date', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const ForeignDate = (frame.contentWindow as unknown as typeof globalThis).Date;
      const stamps = [null, false, true, 0, [0], new ForeignDate('2026-01-15T10:30:00Z')];
      const rows = stamps.map((lastSyncedAt, index) => row(`t${index}`, { lastSyncedAt } as unknown as Partial<KnowledgeSource>));
      const el = await fixture<LyraKnowledgeBase>(html`<lr-knowledge-base .sources=${rows}></lr-knowledge-base>`);
      const text = cellParts(await grid(el), 'sync-timestamp').map((stamp) => stamp.textContent!.trim());
      expect(text.slice(0, 5)).to.deep.equal(Array(5).fill('Never synced'));
      expect(text[5]).to.include('2026');
    } finally {
      frame.remove();
    }
  });

  it('relabels the nested columns when the active locale catalog changes after mount', async () => {
    registerLyraLocale('fr-test-kb-columns', { ...LYRA_DEFAULT_STRINGS });
    const el = await fixture<LyraKnowledgeBase>(html`<lr-knowledge-base locale="fr-test-kb-columns" .sources=${[row('a')]}></lr-knowledge-base>`);
    const table = await grid(el);
    expect(table.columns[0]!.label).to.equal(LYRA_DEFAULT_STRINGS['knowledgeBaseNameColumn']);
    registerLyraLocale('fr-test-kb-columns', { knowledgeBaseNameColumn: 'Origine' });
    await waitUntil(() => table.columns[0]?.label === 'Origine', 'the registered catalog reaches the column header');
  });

  it('renders a provider revision failure raised while reconnecting', async () => {
    let broken = false;
    const { source } = provider();
    const failing = { ...source, get revision() { if (broken) throw new Error('revision unavailable'); return 1; } } as KnowledgeBaseSource;
    const el = await fixture<LyraKnowledgeBase>(html`<lr-knowledge-base .dataSource=${failing}
      .strings=${{ tableLoadFailed: 'Sources unavailable' }}></lr-knowledge-base>`);
    await grid(el);
    const parent = el.parentNode!;
    el.remove();
    await new Promise((resolve) => setTimeout(resolve));
    broken = true;
    parent.appendChild(el);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="source-status"]')?.textContent === 'Sources unavailable',
      'the reconnect failure renders');
  });

  it('ignores and closes the retained action menu of a removed legacy row', async () => {
    const el = await fixture<LyraKnowledgeBase>(html`<lr-knowledge-base .sources=${[row('a'), row('b')]}></lr-knowledge-base>`);
    const table = await grid(el);
    const dropdown = table.shadowRoot!.querySelector<LyraDropdown>('lr-dropdown')!;
    await dropdown.show();
    const menu = dropdown.querySelector<LyraMenu>('lr-menu')!;
    const events: string[] = [];
    for (const type of ['lr-source-sync', 'lr-source-pause', 'lr-source-delete']) el.addEventListener(type, () => events.push(type));
    el.sources = [row('b')];
    await el.updateComplete;
    expect([dropdown.open, menu.querySelectorAll('lr-menu-item').length]).to.deep.equal([false, 0]);
    await table.updateComplete;
    menu.dispatchEvent(new CustomEvent('lr-select', { detail: { item: { value: 'delete' } } }));
    expect(events).to.deep.equal([]);
  });

  it('queries a replacement provider unsorted after sorting the previous one', async () => {
    const first = provider();
    const next = provider();
    const el = await fixture<LyraKnowledgeBase>(html`<lr-knowledge-base .dataSource=${first.source}></lr-knowledge-base>`);
    const table = await grid(el);
    table.shadowRoot!.querySelector<HTMLElement>('[role="columnheader"][tabindex]')!.click();
    await waitUntil(() => first.queries.length === 2);
    expect(first.queries[1]!.sortKey).to.equal('name');
    el.dataSource = next.source;
    await waitUntil(() => next.queries.length === 1);
    expect(next.queries[0]).to.deep.equal({ sortKey: null, sortDir: 'asc' });
  });

  it('fits its allocation and wraps unbroken heading, name and sync-error text', async () => {
    const long = 'x'.repeat(200);
    const el = await fixture<LyraKnowledgeBase>(html`<div style="inline-size: 320px"><lr-knowledge-base
      label=${long} .sources=${[row('w', { name: long, syncStatus: 'error', errorMessage: long })]}></lr-knowledge-base></div>`)
      .then((wrapper) => wrapper.querySelector<LyraKnowledgeBase>('lr-knowledge-base')!);
    const table = await grid(el);
    const host = getComputedStyle(el);
    expect([host.minInlineSize, host.maxInlineSize]).to.deep.equal(['0px', '100%']);
    const wraps = [el.shadowRoot!.querySelector<HTMLElement>('[part="heading"]')!, cellParts(table, 'source-name')[0]!, cellParts(table, 'sync-error')[0]!]
      .map((node) => getComputedStyle(node).overflowWrap);
    expect(wraps).to.deep.equal(['break-word', 'break-word', 'break-word']);
  });
});

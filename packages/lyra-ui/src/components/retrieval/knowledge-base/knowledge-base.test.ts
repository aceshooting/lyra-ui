import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import {
  hoverUntilMatched,
  resetMouse,
  sendMouse,
} from '../../../../test/wtr-mouse.js';
import '../../lr-knowledge-base.js';
import type { LyraKnowledgeBase, KnowledgeSource } from '../../lr-knowledge-base.js';
import type { LyraTable } from '../../data/table/table.class.js';
import type { LyraMenu } from '../../layout/menu/menu.class.js';
import type { LyraMenuItem } from '../../layout/menu/menu-item.class.js';
import type { LyraDropdown } from '../../overlays/overlay/dropdown.class.js';
import type { LyraStat } from '../../data/stat/stat.class.js';

const sources: KnowledgeSource[] = [
  {
    id: 's1',
    name: 'Product Drive',
    type: 'drive',
    syncStatus: 'synced',
    indexingHealth: 'healthy',
    permission: 'owner',
    documentCount: 128,
    lastSyncedAt: new Date('2026-01-15T10:30:00Z'),
  },
  {
    id: 's2',
    name: 'Support Notion',
    type: 'notion',
    syncStatus: 'syncing',
    indexingHealth: 'degraded',
    permission: 'editor',
    documentCount: 42,
  },
  {
    id: 's3',
    name: 'Broken Feed',
    syncStatus: 'error',
    indexingHealth: 'failed',
    errorMessage: 'Connector token expired',
  },
];

function tableEl(el: LyraKnowledgeBase): LyraTable<KnowledgeSource> {
  return el.shadowRoot!.querySelector('lr-table') as LyraTable<KnowledgeSource>;
}

function rowCells(el: LyraKnowledgeBase, part: string): HTMLElement[] {
  return [
    ...tableEl(el).shadowRoot!.querySelectorAll(
      `[part="cell"] [part="${part}"]`
    ),
  ] as HTMLElement[];
}

async function menuFor(el: LyraKnowledgeBase, rowIndex: number): Promise<LyraMenu> {
  const dropdown = dropdownFor(el, rowIndex);
  await dropdown.show();
  const menu = [...tableEl(el).shadowRoot!.querySelectorAll('lr-menu')][
    rowIndex
  ] as LyraMenu;
  await menu.updateComplete;
  return menu;
}

function dropdownFor(el: LyraKnowledgeBase, rowIndex: number): LyraDropdown {
  return [...tableEl(el).shadowRoot!.querySelectorAll('lr-dropdown')][
    rowIndex
  ] as LyraDropdown;
}

function menuItems(menu: LyraMenu): LyraMenuItem[] {
  return [...menu.querySelectorAll('lr-menu-item')] as LyraMenuItem[];
}

function activate(item: LyraMenuItem): void {
  item
    .shadowRoot!.querySelector('[part="base"]')!
    .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
}

// Locale/numbering fixtures intentionally use English fallback text.
expectLocaleFallback('ar-u-nu-arab', [
  'knowledgeBaseHeading',
  'knowledgeBaseCreateSource',
  'knowledgeBaseNameColumn',
  'knowledgeBaseSyncColumn',
  'knowledgeBaseHealthColumn',
  'knowledgeBasePermissionColumn',
  'knowledgeBaseActionsColumn',
  'knowledgeBaseEmptyHeading',
  'knowledgeBaseEmptyDescription',
  'knowledgeBaseTotalSources',
  'knowledgeBaseSyncedSources',
  'knowledgeBaseSyncingSources',
  'knowledgeBaseNeedsAttention',
  'trendUnchanged',
  'tableFilterLabel',
  'tableFilterPlaceholder',
  'knowledgeBaseSyncSynced',
  'knowledgeBaseHealthHealthy',
  'knowledgeBaseDocumentCount',
  'knowledgeBasePermissionOwner',
  'knowledgeBaseRowActionsLabel',
  'knowledgeBaseSyncAction',
  'knowledgeBasePauseAction',
  'knowledgeBaseDeleteAction',
  'menuLabel',
]);
describe('lr-knowledge-base', () => {
  it('defaults to withoutSummary=false, withoutCreate=false, and an empty sources list', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    expect(el.sources).to.deep.equal([]);
    expect(el.withoutSummary).to.be.false;
    expect(el.withoutCreate).to.be.false;
  });

  it('keeps an explicitly empty label distinct from an omitted one', async () => {
    const omitted = (await fixture(
      html`<lr-knowledge-base></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    expect(omitted.label).to.be.undefined;
    expect(
      omitted.shadowRoot!.querySelector('[part="heading"]')!.textContent
    ).to.equal('Knowledge base');

    const explicitEmpty = (await fixture(
      html`<lr-knowledge-base label=""></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    expect(explicitEmpty.label).to.equal('');
    expect(
      explicitEmpty.shadowRoot!.querySelector('[part="heading"]')!.textContent
    ).to.equal('');
    // The visible heading honors the explicit empty string, but the nested grid must never be
    // left without an accessible name, so its label falls back to the localized default.
    expect(
      explicitEmpty.shadowRoot!.querySelector<LyraTable>('lr-table')!.getAttribute('aria-label')
    ).to.equal('Knowledge base');
  });

  it('renders the default localized heading, and `label` overrides it', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    expect(
      el.shadowRoot!.querySelector('[part="heading"]')!.textContent
    ).to.equal('Knowledge base');

    el.label = 'Research library';
    await el.updateComplete;
    await tableEl(el).updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="heading"]')!.textContent
    ).to.equal('Research library');
    expect(tableEl(el).getAttribute('aria-label')).to.equal('Research library');
  });

  it('keeps a host name distinct from the table name and visible heading', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base
        aria-label="Team A sources"
        label="Research library"
      ></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    const table = tableEl(el);
    await table.updateComplete;
    expect(el.getAttribute('aria-label')).to.equal('Team A sources');
    expect(table.getAttribute('aria-label')).to.equal('Research library');
    expect(
      el.shadowRoot!.querySelector('[part="heading"]')!.textContent
    ).to.equal('Research library');
  });

  it('keeps explicit-empty and dynamic host naming distinct from the nested grid', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base
        aria-label="Team A sources"
        label="Research library"
        .sources=${[sources[0]!]}
      ></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    const table = tableEl(el);
    await table.updateComplete;
    const grid =
      table.shadowRoot!.querySelector<HTMLElement>('[part="table"]')!;
    expect(el.getAttribute('aria-label')).to.equal('Team A sources');
    expect(table.getAttribute('aria-label')).to.equal('Research library');
    expect(grid.getAttribute('aria-label')).to.equal('Research library');

    el.setAttribute('aria-label', '');
    await el.updateComplete;
    await table.updateComplete;
    expect(el.getAttribute('aria-label')).to.equal('');
    expect(table.getAttribute('aria-label')).to.equal('Research library');
    expect(grid.getAttribute('aria-label')).to.equal('Research library');

    el.setAttribute('aria-label', 'Revised sources');
    await el.updateComplete;
    await table.updateComplete;
    expect(el.getAttribute('aria-label')).to.equal('Revised sources');
    expect(table.getAttribute('aria-label')).to.equal('Research library');
    expect(grid.getAttribute('aria-label')).to.equal('Research library');

    el.removeAttribute('aria-label');
    await el.updateComplete;
    await table.updateComplete;
    expect(el.getAttribute('aria-label')).to.equal(null);
    expect(table.getAttribute('aria-label')).to.equal('Research library');
    expect(grid.getAttribute('aria-label')).to.equal('Research library');
  });

  it('renders one table row per source with the source name and type', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    await el.updateComplete;
    const names = rowCells(el, 'source-name').map((n) => n.textContent!.trim());
    expect(names).to.deep.equal([
      'Product Drive',
      'Support Notion',
      'Broken Feed',
    ]);
    const types = rowCells(el, 'source-type').map((n) => n.textContent!.trim());
    expect(types).to.deep.equal(['drive', 'notion']);
  });

  it('uses the localized untitled fallback for a missing source name and its row actions', async () => {
    const el = await fixture<LyraKnowledgeBase>(html`
      <lr-knowledge-base
        .sources=${[
          {
            id: 'nameless',
            syncStatus: 'idle',
          },
        ] as unknown as KnowledgeSource[]}
        .strings=${{ untitledSource: 'Unnamed connector' }}
      ></lr-knowledge-base>
    `);

    expect(rowCells(el, 'source-name')[0]?.textContent?.trim()).to.equal(
      'Unnamed connector'
    );
    const trigger = tableEl(el).shadowRoot!.querySelector(
      '[part="actions-trigger"]'
    ) as HTMLButtonElement;
    expect(trigger.getAttribute('aria-label')).to.contain('Unnamed connector');
    await expect(el).shadowDom.to.be.accessible();
  });

  it('renders sync-status badges with the matching variant and label per status', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    await el.updateComplete;
    const badges = rowCells(el, 'sync-badge');
    expect(badges.map((b) => b.textContent!.trim())).to.deep.equal([
      'Synced',
      'Syncing',
      'Error',
    ]);
    expect(badges.map((b) => b.getAttribute('variant'))).to.deep.equal([
      'success',
      'brand',
      'danger',
    ]);
  });

  it('formats lastSyncedAt and falls back to "Never synced" when unset', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    await el.updateComplete;
    const timestamps = rowCells(el, 'sync-timestamp').map((n) =>
      n.textContent!.trim()
    );
    expect(timestamps[0]).to.not.equal('');
    expect(timestamps[0]).to.not.equal('Never synced');
    expect(timestamps[1]).to.equal('Never synced');
  });

  it('shows the sync-error text only for an error-status row with errorMessage set', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    await el.updateComplete;
    const errors = rowCells(el, 'sync-error');
    expect(errors.length).to.equal(1);
    expect(errors[0]!.textContent!.trim()).to.equal('Connector token expired');
  });

  it('renders indexing-health badges and the formatted document count, omitted when unset', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    await el.updateComplete;
    const healthBadges = rowCells(el, 'health-badge');
    expect(healthBadges.map((b) => b.textContent!.trim())).to.deep.equal([
      'Healthy',
      'Degraded',
      'Failed',
    ]);
    const counts = rowCells(el, 'document-count').map((n) =>
      n.textContent!.trim()
    );
    expect(counts).to.deep.equal(['128 indexed', '42 indexed']);
  });

  it('renders a permission badge only when permission is set', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    await el.updateComplete;
    const permissionBadges = rowCells(el, 'permission-badge');
    expect(permissionBadges.map((b) => b.textContent!.trim())).to.deep.equal([
      'Owner',
      'Editor',
    ]);
  });

  it('clicking "Add source" emits lr-source-create with no detail; without-create removes the button', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    const button = el.shadowRoot!.querySelector(
      '[part="create-button"]'
    ) as HTMLElement;
    expect(button != null).to.equal(true);
    const listener = oneEvent(el, 'lr-source-create');
    button.click();
    const event = (await listener) as CustomEvent<null>;
    // CustomEventInit's `detail` member defaults to `null` when omitted/undefined -- WebIDL
    // dictionary conversion substitutes the default for an explicitly-`undefined` value too, so
    // this.emit('lr-source-create') (no 2nd argument) still reads back as `null`, not `undefined`.
    expect(event.detail).to.equal(null);

    el.withoutCreate = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="create-button"]') == null).to.be
      .true;
  });

  it('renders the aggregate summary with correct counts, and omits it via withoutSummary or an empty sources list', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    await el.updateComplete;
    const stats = [
      ...el.shadowRoot!.querySelectorAll('[part="summary-stat"]'),
    ] as LyraStat[];
    // total=3, synced=1 (s1), syncing=1 (s2), needs-attention=2 (s2 via degraded health, s3 via
    // error status).
    expect(stats.map((s) => s.value)).to.deep.equal(['3', '1', '1', '2']);

    el.withoutSummary = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="summary"]') == null).to.be.true;

    el.withoutSummary = false;
    el.sources = [];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="summary"]') == null).to.be.true;
  });

  it('activating "Sync now" on a row emits lr-source-sync with that row\'s sourceId', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    await el.updateComplete;
    const menu = await menuFor(el, 2);
    const items = menuItems(menu);
    const listener = oneEvent(el, 'lr-source-sync');
    activate(items.find((i) => i.value === 'sync')!);
    const event = (await listener) as CustomEvent<{ sourceId: string }>;
    expect(event.detail).to.deep.equal({ sourceId: 's3' });
  });

  it('mounts row action items only while their dropdown is open', async () => {
    const el = (await fixture(html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`)) as LyraKnowledgeBase;
    await tableEl(el).updateComplete;
    expect(tableEl(el).shadowRoot!.querySelectorAll('lr-dropdown').length).to.equal(sources.length);
    expect(tableEl(el).shadowRoot!.querySelectorAll('lr-menu-item').length).to.equal(0);
    const dropdown = dropdownFor(el, 0);
    const menu = await menuFor(el, 0);
    expect(menuItems(menu).length).to.equal(3);
    await dropdown.hide({ focusTrigger: false });
    expect(menuItems(menu).length).to.equal(0);
  });

  it('rejects a stale sync action when the same source starts syncing before render', async () => {
    const el = await fixture<LyraKnowledgeBase>(html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`);
    const menu = await menuFor(el, 0);
    const sync = menuItems(menu).find(item => item.value === 'sync')!;
    expect(sync.disabled).to.equal(false);
    const requests: string[] = [];
    el.addEventListener('lr-source-sync', () => requests.push('sync'));
    el.addEventListener('lr-source-pause', () => requests.push('pause'));
    el.sources = [{ ...sources[0]!, syncStatus: 'syncing' }, ...sources.slice(1)];
    activate(sync);
    await el.updateComplete;
    await tableEl(el).updateComplete;
    expect(requests).to.deep.equal([]);
    await dropdownFor(el, 0).hide({ focusTrigger: false });
    const currentMenu = await menuFor(el, 0);
    activate(menuItems(currentMenu).find(item => item.value === 'pause')!);
    expect(requests).to.deep.equal(['pause']);
  });

  it('refreshes an open row menu when source status and localized labels change', async () => {
    const el = (await fixture(html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`)) as LyraKnowledgeBase;
    await tableEl(el).updateComplete;
    const menu = await menuFor(el, 0);
    el.sources = [{ ...sources[0]!, syncStatus: 'syncing' }, ...sources.slice(1)];
    el.strings = { knowledgeBaseDeleteAction: 'Remove source' };
    await el.updateComplete;
    await tableEl(el).updateComplete;
    const currentMenu = dropdownFor(el, 0).querySelector('lr-menu') as LyraMenu;
    expect(menuItems(currentMenu).find((item) => item.value === 'sync')!.disabled).to.equal(true);
    expect(menuItems(currentMenu).find((item) => item.value === 'pause')!.disabled).to.equal(false);
    expect(menuItems(currentMenu).find((item) => item.value === 'delete')!.textContent).to.include('Remove source');
    expect(menu === currentMenu).to.equal(true);
  });

  it('activating "Pause sync" emits lr-source-pause with that row\'s sourceId', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    await el.updateComplete;
    const menu = await menuFor(el, 1);
    const items = menuItems(menu);
    const listener = oneEvent(el, 'lr-source-pause');
    activate(items.find((i) => i.value === 'pause')!);
    const event = (await listener) as CustomEvent<{ sourceId: string }>;
    expect(event.detail).to.deep.equal({ sourceId: 's2' });
  });

  it('activating "Delete source" emits lr-source-delete with that row\'s sourceId', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    await el.updateComplete;
    const menu = await menuFor(el, 0);
    const items = menuItems(menu);
    const listener = oneEvent(el, 'lr-source-delete');
    activate(items.find((i) => i.value === 'delete')!);
    const event = (await listener) as CustomEvent<{ sourceId: string }>;
    expect(event.detail).to.deep.equal({ sourceId: 's1' });
  });

  it('disables "Sync now" only while syncing, and "Pause sync" only while syncing', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    await el.updateComplete;

    const syncedRowItems = menuItems(await menuFor(el, 0)); // syncStatus: 'synced'
    expect(syncedRowItems.find((i) => i.value === 'sync')!.disabled).to.be
      .false;
    expect(syncedRowItems.find((i) => i.value === 'pause')!.disabled).to.be
      .true;

    const syncingRowItems = menuItems(await menuFor(el, 1)); // syncStatus: 'syncing'
    expect(syncingRowItems.find((i) => i.value === 'sync')!.disabled).to.be
      .true;
    expect(syncingRowItems.find((i) => i.value === 'pause')!.disabled).to.be
      .false;

    const errorRowItems = menuItems(await menuFor(el, 2)); // syncStatus: 'error' -- re-sync must stay available
    expect(errorRowItems.find((i) => i.value === 'sync')!.disabled).to.be.false;
  });

  it('does not leak the internal lr-table row activation events through the host', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    await el.updateComplete;
    let leaked = false;
    el.addEventListener('lr-row-activate', () => (leaked = true));
    el.addEventListener('lr-row-click', () => (leaked = true));
    const nameCell = rowCells(el, 'source-name')[0]!;
    nameCell.dispatchEvent(
      new MouseEvent('click', { bubbles: true, composed: true })
    );
    await el.updateComplete;
    expect(leaked).to.be.false;
  });

  it('renders within a 320px allocation without the host overflowing it', async () => {
    const container = document.createElement('div');
    container.style.inlineSize = '320px';
    const el = (await fixture(
      html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`,
      {
        parentNode: container,
      }
    )) as LyraKnowledgeBase;
    await el.updateComplete;
    expect(
      (el as unknown as HTMLElement).getBoundingClientRect().width
    ).to.be.at.most(320);
  });

  it('renders and functions correctly under dir="rtl"', async () => {
    const el = document.createElement('lr-knowledge-base') as LyraKnowledgeBase;
    el.setAttribute('dir', 'rtl');
    el.sources = sources;
    document.body.append(el);
    await el.updateComplete;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="heading"]')).to.exist;
    const menu = await menuFor(el, 0);
    await menu.updateComplete;
    const listener = oneEvent(el, 'lr-source-delete');
    activate(menuItems(menu).find((i) => i.value === 'delete')!);
    const event = (await listener) as CustomEvent<{ sourceId: string }>;
    expect(event.detail).to.deep.equal({ sourceId: 's1' });
    el.remove();
  });

  it('is accessible (empty default state)', async () => {
    const el = await fixture(html`<lr-knowledge-base></lr-knowledge-base>`);
    await expect(el).to.be.accessible();
  });

  it('is accessible with populated sources and an open row action menu', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    await el.updateComplete;
    const dropdown = dropdownFor(el, 0);
    const trigger = tableEl(el).shadowRoot!.querySelectorAll(
      '[part="actions-trigger"]'
    )[0] as HTMLButtonElement;
    trigger.click();
    const menu = [...tableEl(el).shadowRoot!.querySelectorAll('lr-menu')][0] as LyraMenu;
    await menu.updateComplete;
    expect(dropdown.open).to.be.true;
    await expect(el).to.be.accessible();
  });

  it('.strings overrides reach the rendered heading and create-button text', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base
        .strings=${{
          knowledgeBaseHeading: 'Base de connaissances',
          knowledgeBaseCreateSource: 'Ajouter une source',
        }}
      ></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    expect(
      el.shadowRoot!.querySelector('[part="heading"]')!.textContent
    ).to.equal('Base de connaissances');
    expect(
      el
        .shadowRoot!.querySelector('[part="create-button"]')!
        .textContent!.trim()
    ).to.equal('Ajouter une source');
  });
});

it('formats document and summary counts with the effective locale', async () => {
  const el = (await fixture(
    html`<lr-knowledge-base lang="ar-u-nu-arab"></lr-knowledge-base>`
  )) as LyraKnowledgeBase;
  el.sources = [{ ...sources[0]!, documentCount: 1234 }];
  await el.updateComplete;
  expect(rowCells(el, 'document-count')[0]!.textContent).to.include('١٬٢٣٤');
  const summary = [
    ...el.shadowRoot!.querySelectorAll('[part="summary-stat"]'),
  ] as LyraStat[];
  expect(summary.map((stat) => stat.value)).to.deep.equal(['١', '١', '٠', '٠']);
});

it('suppresses the canonical child menu selection after translating it', async () => {
  const el = (await fixture(
    html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`
  )) as LyraKnowledgeBase;
  let leaked = 0;
  el.addEventListener('lr-select', () => leaked++);
  const sourceEvent = oneEvent(el, 'lr-source-sync');
  activate(menuItems(await menuFor(el, 0)).find((item) => item.value === 'sync')!);
  await sourceEvent;
  expect(leaked).to.equal(0);
});

it('omits blank and later duplicate source ids before summary, table rows, and actions', async () => {
  const first = sources[0]!;
  const el = (await fixture(
    html`<lr-knowledge-base
      .sources=${[
        { ...first, id: '' },
        first,
        { ...first, name: 'Later duplicate', syncStatus: 'error' as const },
        { ...first, id: ' ' },
      ]}
    ></lr-knowledge-base>`
  )) as LyraKnowledgeBase;
  await tableEl(el).updateComplete;

  expect(tableEl(el).rows).to.deep.equal([first]);
  expect(
    rowCells(el, 'source-name').map((cell) => cell.textContent)
  ).to.deep.equal([first.name]);
  const summary = [
    ...el.shadowRoot!.querySelectorAll('[part="summary-stat"]'),
  ] as LyraStat[];
  expect(summary.map((stat) => stat.value)).to.deep.equal(['1', '1', '0', '0']);

  const selected = oneEvent(el, 'lr-source-sync');
  activate(menuItems(await menuFor(el, 0)).find((entry) => entry.value === 'sync')!);
  expect((await selected).detail).to.deep.equal({ sourceId: first.id });
});

it('renders every remaining status vocabulary and safely normalizes timestamps and collections', async () => {
  const variants: KnowledgeSource[] = [
    {
      id: 'idle',
      name: 'Idle source',
      syncStatus: 'idle',
      permission: 'viewer',
      lastSyncedAt: '2026-02-03T04:05:00Z',
    },
    {
      id: 'paused',
      name: 'Paused source',
      syncStatus: 'paused',
      indexingHealth: 'unknown',
      permission: 'restricted',
      lastSyncedAt: 'not-a-date',
    },
  ];
  const el = (await fixture(html`
    <lr-knowledge-base .sources=${variants}></lr-knowledge-base>
  `)) as LyraKnowledgeBase;
  await tableEl(el).updateComplete;

  expect(
    rowCells(el, 'sync-badge').map((badge) => badge.textContent!.trim())
  ).to.deep.equal(['Idle', 'Paused']);
  expect(
    rowCells(el, 'health-badge').map((badge) => badge.textContent!.trim())
  ).to.deep.equal(['Unknown', 'Unknown']);
  expect(
    rowCells(el, 'permission-badge').map((badge) => badge.textContent!.trim())
  ).to.deep.equal(['Viewer', 'Restricted']);
  expect(
    rowCells(el, 'sync-timestamp').map((timestamp) =>
      timestamp.textContent!.trim()
    )
  ).to.satisfy(
    (timestamps: string[]) =>
      timestamps[0] !== 'Never synced' && timestamps[1] === 'Never synced'
  );

  el.sources = null as unknown as readonly KnowledgeSource[];
  await el.updateComplete;
  expect(tableEl(el).rows).to.deep.equal([]);
  expect(el.shadowRoot!.querySelector('[part="summary"]') === null).to.equal(
    true
  );
});

it('forwards every documented table part and renders the actual nested action trigger states', async function () {
  this.timeout(20000);
  const parts = [
    'name-cell',
    'source-name',
    'source-type',
    'sync-cell',
    'sync-badge',
    'sync-timestamp',
    'sync-error',
    'health-cell',
    'health-badge',
    'document-count',
    'permission-badge',
    'actions-menu',
    'actions-trigger',
  ];
  const sheet = document.createElement('style');
  sheet.textContent = parts
    .map(
      (part) =>
        `lr-knowledge-base.part-probe::part(${part}) { outline-color: rgb(1, 2, 3); }`
    )
    .join('\n');
  const stateSheet = document.createElement('style');
  stateSheet.textContent = `
    lr-knowledge-base.part-probe::part(actions-trigger) {
      --lr-color-text: rgb(1, 2, 3);
      --lr-color-text-quiet: rgb(4, 5, 6);
      --lr-color-mix-partner: rgb(7, 8, 9);
      --lr-color-mix-active: 100%;
      --lr-transition-fast: 0s;
      --lr-focus-ring-width: 3px;
      --lr-focus-ring-color: rgb(10, 11, 12);
      --lr-focus-ring-offset: 2px;
    }
  `;
  document.head.append(sheet);
  try {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <button type="button">Before knowledge base</button>
        <lr-knowledge-base
          class="part-probe"
          label="Part probe"
          style="font-size: 20px"
          .sources=${sources}
        ></lr-knowledge-base>
      </div>
    `);
    const el = wrapper.querySelector('lr-knowledge-base') as LyraKnowledgeBase;
    const keyboardStart = wrapper.querySelector('button') as HTMLButtonElement;
    const table = tableEl(el);
    await table.updateComplete;

    // This is deliberately an external consumer stylesheet: every assertion below starts at the
    // outer host and proves that its documented forwarded name reaches a rendered table child.
    for (const part of parts) {
      const target = table.shadowRoot!.querySelector<HTMLElement>(
        `[part="${part}"]`
      );
      expect(target != null).to.equal(true);
      expect(getComputedStyle(target!).outlineColor).to.equal('rgb(1, 2, 3)');
    }

    // The generic external probe must not mask the component's own focus outline below.
    sheet.remove();
    document.head.append(stateSheet);

    const trigger = table.shadowRoot!.querySelector<HTMLElement>(
      '[part="actions-trigger"]'
    )!;
    const glyph = trigger.querySelector<SVGElement>('svg')!;
    const style = getComputedStyle(trigger);
    const rect = trigger.getBoundingClientRect();
    expect(parseFloat(style.minInlineSize) >= 36).to.equal(true);
    expect(parseFloat(style.minBlockSize) >= 36).to.equal(true);
    expect(rect.width >= 36).to.equal(true);
    expect(rect.height >= 36).to.equal(true);
    expect(style.cursor).to.equal('pointer');
    expect(style.fontSize).to.equal('20px');
    expect(glyph.getAttribute('width')).to.equal('1em');
    expect(glyph.getAttribute('height')).to.equal('1em');
    expect(getComputedStyle(glyph).fontSize).to.equal('20px');
    expect(getComputedStyle(glyph).width).to.equal('20px');
    expect(getComputedStyle(glyph).height).to.equal('20px');

    await waitUntil(
      () => getComputedStyle(trigger).color === 'rgb(4, 5, 6)',
      'the real nested action trigger never settled to its resting quiet colour'
    );
    const restingBackground = getComputedStyle(trigger).backgroundColor;
    expect(getComputedStyle(trigger).color).to.equal('rgb(4, 5, 6)');
    let pointerDown = false;
    try {
      await hoverUntilMatched(
        trigger,
        'the real nested action trigger never registered :hover'
      );
      await waitUntil(
        () => {
          const hovered = getComputedStyle(trigger);
          return (
            hovered.color === 'rgb(1, 2, 3)' &&
            hovered.backgroundColor !== restingBackground
          );
        },
        'the real nested action trigger never painted its hover color and background',
        { timeout: 2000 }
      );

      const hoverBackground = getComputedStyle(trigger).backgroundColor;
      const activeProbe = document.createElement('span');
      activeProbe.style.backgroundColor = 'color-mix(in oklab, rgb(1, 2, 3), rgb(7, 8, 9) 100%)';
      trigger.append(activeProbe);
      const activeBackground = getComputedStyle(activeProbe).backgroundColor;
      activeProbe.remove();
      expect(activeBackground).not.to.equal('rgba(0, 0, 0, 0)');
      await sendMouse({ type: 'down' });
      pointerDown = true;
      await waitUntil(
        () => {
          const active = getComputedStyle(trigger);
          return (
            trigger.matches(':active') &&
            active.color === 'rgb(1, 2, 3)' &&
            active.backgroundColor === activeBackground &&
            active.backgroundColor !== hoverBackground
          );
        },
        'the real nested action trigger never painted its pressed color and background',
        { timeout: 2000 }
      );
    } finally {
      if (pointerDown) await sendMouse({ type: 'up' });
      await resetMouse();
    }

    const dropdown = dropdownFor(el, 0);
    await dropdown.updateComplete;
    if (dropdown.open) await dropdown.hide({ focusTrigger: false });

    keyboardStart.focus();
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await sendKeys({ press: 'Tab' });
      if (table.shadowRoot!.activeElement === trigger) break;
    }
    expect(
      table.shadowRoot!.activeElement === trigger,
      'Tab must reach the real nested action trigger'
    ).to.equal(true);
    await waitUntil(
      () => {
        const focused = getComputedStyle(trigger);
        return (
          trigger.matches(':focus-visible') &&
          focused.outlineStyle === 'solid' &&
          focused.outlineWidth === '3px' &&
          focused.outlineColor === 'rgb(10, 11, 12)' &&
          focused.outlineOffset === '2px'
        );
      },
      'the real nested action trigger never painted its keyboard focus-visible outline',
      { timeout: 2000 }
    );
  } finally {
    sheet.remove();
    stateSheet.remove();
  }
});

describe('error state', () => {
  it('forwards `error`/`error-heading`/`error-description` to the nested table, keeping the toolbar and summary mounted', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base
        error
        error-heading="Sync backend unavailable"
        error-description="Retry the connection."
        .sources=${sources}
      ></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    await tableEl(el).updateComplete;

    expect(el.shadowRoot!.querySelector('[part="toolbar"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="summary"]')).to.exist;
    const table = tableEl(el);
    expect(table.error).to.equal(true);
    const failed = table.shadowRoot!.querySelector('lr-empty[part="error"]');
    expect(failed != null).to.equal(true);
    expect(failed!.getAttribute('heading')).to.equal('Sync backend unavailable');
    expect(failed!.getAttribute('description')).to.equal('Retry the connection.');
    expect(table.shadowRoot!.querySelector('[part="retry-button"]')).to.exist;
  });

  it('lets `error` take precedence over the nested table\'s empty state', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base error .sources=${[]}></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    await tableEl(el).updateComplete;

    const table = tableEl(el);
    expect(table.shadowRoot!.querySelector('[part="error-row"]')).to.exist;
    expect(
      table.shadowRoot!.querySelector('lr-empty[part="empty"]') === null
    ).to.equal(true);
  });

  it('leaves the nested table unset while `error` is false, so its own built-in empty state renders', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base .sources=${[]}></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    await tableEl(el).updateComplete;

    const table = tableEl(el);
    expect(table.error).to.equal(false);
    expect(table.shadowRoot!.querySelector('[part="error-row"]') === null).to.equal(
      true
    );
  });

  it('re-proposes its own cancelable `lr-retry-request`, clearing `error` only when the default action runs', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base error .sources=${sources}></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    await tableEl(el).updateComplete;
    const retryButton = tableEl(el).shadowRoot!.querySelector<HTMLButtonElement>(
      '[part="retry-button"]'
    )!;

    let received: CustomEvent | undefined;
    const vetoListener = (event: Event): void => {
      received = event as CustomEvent;
      event.preventDefault();
    };
    el.addEventListener('lr-retry-request', vetoListener);
    retryButton.click();
    expect(received?.cancelable).to.equal(true);
    expect(received?.defaultPrevented).to.equal(true);
    expect(el.error, 'a vetoed retry must not clear error').to.equal(true);
    expect(
      tableEl(el).error,
      'a vetoed retry must not clear the nested table error either'
    ).to.equal(true);
    el.removeEventListener('lr-retry-request', vetoListener);

    retryButton.click();
    await el.updateComplete;
    expect(el.error, 'the default action clears the outer error').to.equal(false);
    expect(
      tableEl(el).error,
      'the outer property re-syncs the nested table on the next render'
    ).to.equal(false);
  });

  it('does not leak a second canonical retry event from the nested table', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base error .sources=${sources}></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    await tableEl(el).updateComplete;
    const retryButton = tableEl(el).shadowRoot!.querySelector<HTMLButtonElement>(
      '[part="retry-button"]'
    )!;

    let count = 0;
    el.addEventListener('lr-retry-request', () => count++);
    retryButton.click();
    expect(count).to.equal(1);
  });

  it('lets the `error` slot override the nested table\'s built-in failed-load content, without hiding it when unused', async () => {
    const withoutSlot = (await fixture(
      html`<lr-knowledge-base error .sources=${sources}></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    await tableEl(withoutSlot).updateComplete;
    expect(
      tableEl(withoutSlot).shadowRoot!.querySelector('lr-empty[part="error"]')
    ).to.exist;

    const withSlot = (await fixture(
      html`<lr-knowledge-base error .sources=${sources}
        ><div slot="error">Custom failure UI</div></lr-knowledge-base
      >`
    )) as LyraKnowledgeBase;
    await tableEl(withSlot).updateComplete;

    // The built-in failed-load state generates no boxes once slotted content replaces it -- the
    // same assertion `<lr-table>`'s own equivalent test makes.
    const builtIn = tableEl(withSlot).shadowRoot!.querySelector(
      '[part~="error"]'
    ) as HTMLElement;
    expect(builtIn.getClientRects().length).to.equal(0);

    // This component's OWN re-projecting slot (nested one level inside the composed table's own
    // `error` slot) is where the light-DOM content actually lands.
    const ownSlot = withSlot.shadowRoot!.querySelector(
      'slot[name="error"]'
    ) as HTMLSlotElement;
    expect(ownSlot != null).to.equal(true);
    expect(
      ownSlot.assignedElements({ flatten: true }).map((n) => n.textContent)
    ).to.deep.equal(['Custom failure UI']);
  });

  it('is accessible in the error state', async () => {
    const el = (await fixture(
      html`<lr-knowledge-base error .sources=${sources}></lr-knowledge-base>`
    )) as LyraKnowledgeBase;
    await tableEl(el).updateComplete;
    await expect(el).to.be.accessible();
  });
});

describe('lr-knowledge-base retired hide-summary and hide-create aliases', () => {
  const chrome = (el: LyraKnowledgeBase): string =>
    JSON.stringify({
      create: el.shadowRoot!.querySelector('[part="create-button"]') !== null,
      summary: el.shadowRoot!.querySelector('[part="summary"]') !== null,
    });

  it('renders the canonical without-summary and without-create with canonical defaults', async () => {
    let canonical = '';
    let plain = '';
    canonical = chrome(
      await fixture<LyraKnowledgeBase>(
        html`<lr-knowledge-base .sources=${sources} without-summary without-create></lr-knowledge-base>`
      )
    );
    plain = chrome(
      await fixture<LyraKnowledgeBase>(
        html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`
      )
    );
    expect(JSON.parse(canonical)).to.deep.equal({ create: false, summary: false });
    expect(JSON.parse(plain)).to.deep.equal({ create: true, summary: true });
  });
});


describe('knowledge-base retry request boundary', () => {
  it('forwards only the cancelable canonical request and preserves nested event ordering', async () => {
    const el = await fixture<LyraKnowledgeBase>(html`<lr-knowledge-base error></lr-knowledge-base>`);
    const table = el.shadowRoot!.querySelector('lr-table') as HTMLElement & {
      error: boolean;
      updateComplete: Promise<unknown>;
    };
    await table.updateComplete;
    const events: string[] = [];
    const childRequests: Event[] = [];
    const childAliases: Event[] = [];
    table.addEventListener('lr-retry-request', event => childRequests.push(event));
    table.addEventListener('lr-retry', event => childAliases.push(event));
    el.addEventListener('lr-retry', event => events.push(event.type));
    el.addEventListener('lr-retry-request', event => {
      events.push(event.type);
      expect(event.cancelable).to.equal(true);
      expect((event as CustomEvent).detail).to.equal(null);
      expect(el.error, 'dispatch precedes the outer commit').to.equal(true);
      expect(table.error, 'dispatch precedes the nested commit').to.equal(true);
      event.preventDefault();
    });
    table.shadowRoot!.querySelector<HTMLButtonElement>('[part="retry-button"]')!.click();
    await el.updateComplete;
    await table.updateComplete;
    expect(events).to.deep.equal(['lr-retry-request']);
    expect(childRequests).to.have.length(1);
    expect(childAliases).to.have.length(0);
    expect(el.error).to.equal(true);
    expect(table.error).to.equal(true);
  });
});

describe('knowledge-base retry reentry', () => {
  it('cancels a nested child retry before an outer veto and releases the guard for the next attempt', async () => {
    const el = await fixture<LyraKnowledgeBase>(html`<lr-knowledge-base error></lr-knowledge-base>`);
    const table = el.shadowRoot!.querySelector('lr-table') as HTMLElement & {
      error: boolean;
      updateComplete: Promise<unknown>;
    };
    await table.updateComplete;
    const button = table.shadowRoot!.querySelector<HTMLButtonElement>('[part="retry-button"]')!;
    const events: string[] = [];
    const childRequests: Event[] = [];
    table.addEventListener('lr-retry-request', event => childRequests.push(event));
    el.addEventListener('lr-retry-request', () => events.push('request'));
    el.addEventListener('lr-retry-request', event => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      event.preventDefault();
    }, { once: true });
    button.click();
    await el.updateComplete;
    await table.updateComplete;
    expect(events).to.deep.equal(['request']);
    expect(childRequests).to.have.length(2);
    expect(childRequests.every(event => event.defaultPrevented)).to.equal(true);
    expect(el.error).to.equal(true);
    expect(table.error).to.equal(true);
    button.click();
    await el.updateComplete;
    await table.updateComplete;
    expect(events).to.deep.equal(['request', 'request']);
    expect(el.error).to.equal(false);
    expect(table.error).to.equal(false);
  });
});

describe('lr-knowledge-base review fixes', () => {
  const future = [
    { id: 'q', name: 'Queued source', syncStatus: 'queued', indexingHealth: 'stale', permission: 'guest' },
  ] as unknown as KnowledgeSource[];

  it('shows a neutral Unknown badge, offers no sync, and leaves the row out of the counts for values it does not know', async () => {
    const el = await fixture<LyraKnowledgeBase>(html`<lr-knowledge-base .sources=${future}></lr-knowledge-base>`);
    await tableEl(el).updateComplete;
    for (const part of ['sync-badge', 'health-badge', 'permission-badge']) {
      const badge = rowCells(el, part)[0] as HTMLElement & { variant: string };
      expect(badge.textContent!.trim(), part).to.equal('Unknown');
      expect(badge.variant, part).to.equal('neutral');
    }
    const items = menuItems(await menuFor(el, 0));
    expect(items.map((item) => `${item.value}:${item.disabled}`)).to.deep.equal(['sync:true', 'pause:true', 'delete:false']);
    const counts = [...el.shadowRoot!.querySelectorAll<LyraStat>('[part="summary-stat"]')].map((stat) => stat.value);
    expect(counts).to.deep.equal(['1', '0', '0', '0']);
  });

  it('keeps the nested table inputs across an unrelated update', async () => {
    const el = await fixture<LyraKnowledgeBase>(html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`);
    const table = tableEl(el);
    const before = [table.rows, table.columns, table.rowKey];
    el.errorHeading = 'Could not load';
    await el.updateComplete;
    expect(table.rows === before[0] && table.columns === before[1] && table.rowKey === before[2]).to.equal(true);
  });

  it('relabels the nested columns when the strings change', async () => {
    const el = await fixture<LyraKnowledgeBase>(html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`);
    el.strings = { knowledgeBaseNameColumn: 'Origine' };
    await el.updateComplete;
    expect(tableEl(el).columns[0]!.label).to.equal('Origine');
  });
});

describe('lr-knowledge-base heading level', () => {
  it('keeps level 3 by default, takes heading-level, and drops heading semantics for none', async () => {
    const el = await fixture<LyraKnowledgeBase>(html`<lr-knowledge-base></lr-knowledge-base>`);
    const heading = (): Element => el.shadowRoot!.querySelector('[part="heading"]')!;
    expect([heading().getAttribute('role'), heading().getAttribute('aria-level')]).to.deep.equal(['heading', '3']);
    el.setAttribute('heading-level', '5');
    await el.updateComplete;
    expect(heading().getAttribute('aria-level')).to.equal('5');
    el.setAttribute('heading-level', 'none');
    await el.updateComplete;
    expect([heading().getAttribute('role'), heading().getAttribute('aria-level')]).to.deep.equal([null, null]);
  });
});


describe('blank label', () => {
  it('falls back to the localized default heading for a whitespace-only label and drops the heading role for an empty one', async () => {
    const base = (await fixture(html`<lr-knowledge-base></lr-knowledge-base>`)) as HTMLElement;
    const spaced = (await fixture(html`<lr-knowledge-base label="   " heading-level="2"></lr-knowledge-base>`)) as HTMLElement;
    const part = (el: HTMLElement) => el.shadowRoot!.querySelector('[part="heading"]') as HTMLElement;
    expect(part(spaced).textContent!.trim()).to.not.equal('');
    expect(part(spaced).textContent!.trim()).to.equal(part(base).textContent!.trim());
    expect(part(spaced).getAttribute('role')).to.equal('heading');
    const empty = (await fixture(html`<lr-knowledge-base label="" heading-level="2"></lr-knowledge-base>`)) as HTMLElement;
    expect(part(empty).hasAttribute('role')).to.equal(false);
    expect(part(empty).hasAttribute('aria-level')).to.equal(false);
  });
});

describe('legacy paging and row menu event boundary', () => {
  const many = Array.from({ length: 150 }, (_, index): KnowledgeSource => ({ id: `m${index}`, name: `Many ${index}`, syncStatus: 'synced' }));
  async function nextPage(el: LyraKnowledgeBase): Promise<void> {
    const pager = tableEl(el).shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('[part="pagination"]');
    expect(pager !== null, 'legacy sources beyond one page render a pager').to.equal(true);
    await pager!.updateComplete;
    pager!.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next-button"]')!.click();
    await waitUntil(() => tableEl(el).page === 2);
    await el.updateComplete;
  }

  it('pages legacy sources past the first 100 rows and keeps that page across re-renders', async () => {
    const el = await fixture<LyraKnowledgeBase>(html`<lr-knowledge-base .sources=${many}></lr-knowledge-base>`);
    await tableEl(el).updateComplete;
    await nextPage(el);
    await tableEl(el).updateComplete;
    expect(rowCells(el, 'source-name').map(cell => cell.textContent?.trim())[0]).to.equal('Many 100');
    el.label = 'Renamed'; await el.updateComplete; await tableEl(el).updateComplete;
    expect(tableEl(el).page).to.equal(2);
  });

  it('shows the provider first page when switching from a later legacy page', async () => {
    const el = await fixture<LyraKnowledgeBase>(html`<lr-knowledge-base .sources=${many}></lr-knowledge-base>`);
    await tableEl(el).updateComplete;
    await nextPage(el);
    const value: KnowledgeSource = { id: 'p0', name: 'Provider 0', syncStatus: 'synced' };
    el.dataSource = { revision: 1, lookup: async () => [], locate: async () => null, query: async () => ({
      total: 1, summary: { total: 1, synced: 1, syncing: 0, attention: 0 }, rows: [{ key: 'p0', order: 0, value }] }) };
    await waitUntil(() => el.sourceTotal === 1 && tableEl(el)?.rows[0]?.id === 'p0');
    await tableEl(el).updateComplete;
    expect(tableEl(el).page).to.equal(1);
  });

  it('keeps row menu lifecycle events inside the component, so an outer veto cannot block them', async () => {
    const el = await fixture<LyraKnowledgeBase>(html`<lr-knowledge-base .sources=${sources}></lr-knowledge-base>`);
    const seen: string[] = [];
    const veto = (event: Event) => { seen.push(event.type); event.preventDefault(); };
    const names = ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide'];
    for (const name of names) document.addEventListener(name, veto);
    try {
      const dropdown = dropdownFor(el, 0);
      await dropdown.show();
      expect(dropdown.open).to.equal(true);
      await dropdown.hide();
      expect(dropdown.open).to.equal(false);
      expect(seen).to.deep.equal([]);
    } finally {
      for (const name of names) document.removeEventListener(name, veto);
    }
  });
});

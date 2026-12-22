import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { SLOT_PRESENCE_UNRESOLVED } from '../../../internal/lyra-element.js';
import '../../lr-tool-timeline.js';
import '../../lr-tool-approval-dialog.js';
import type { LyraToolTimeline, ToolTimelineEntry } from '../../lr-tool-timeline.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { entriesEl, entryAt, chipIn, resultViewIn, openEntry, dialog, makeEntry } from '../../../../test/tool-timeline-fixtures.js';

// Locale formatting and RTL fixtures deliberately retain the unregistered English messages.
expectLocaleFallback('de-DE', [
  'accessibleLabelSeparator',
  'approve',
  'deny',
  'edit',
  'envListValueHidden',
  'jsonObject',
  'jsonViewerLabel',
  'statusSuccess',
  'toolApprovalGenericTool',
  'toolApprovalHeading',
  'toolTimelineDetailsFor',
]);

it('registers lr-tool-result-view when an entry first opens, not at import', async () => {
  const el = (await fixture(html`<lr-tool-timeline .entries=${[{ id: 'a', name: 'search', status: 'success' }]}></lr-tool-timeline>`)) as LyraToolTimeline;
  expect(customElements.get('lr-tool-result-view') === undefined).to.equal(true);
  await openEntry(el);
  expect(customElements.get('lr-tool-result-view') !== undefined).to.equal(true);
});

it('owns one chip activation and emits one correlated timeline event', async () => {
  const el = (await fixture(
    html`<lr-tool-timeline .entries=${[makeEntry()]}></lr-tool-timeline>`,
  )) as LyraToolTimeline;
  let rawSelections = 0;
  el.addEventListener('lr-tool-call-chip-select', () => rawSelections++);
  const activation = oneEvent(el, 'lr-tool-activate');

  chipIn(entriesEl(el)[0]).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  expect((await activation).detail).to.deep.equal({ invocationId: 'call-1' });
  expect(rawSelections).to.equal(0);
});

it('defaults to entries=[] and approvalReadonly=false, rendering an empty list with no dialog decision affordance', async () => {
  const el = (await fixture(html`<lr-tool-timeline></lr-tool-timeline>`)) as LyraToolTimeline;
  expect(el.entries).to.deep.equal([]);
  expect(el.approvalReadonly).to.be.false;
  expect(el.pendingApproval).to.equal(null);
  expect(entriesEl(el).length).to.equal(0);
  expect(el.shadowRoot!.querySelector('[part="empty"]')).to.exist;
  expect(dialog(el).open).to.be.false;
});

it('composes lr-tool-call-chip per entry, wiring name/status/call-id and a duration derived from startedAt/endedAt', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'call-a', name: 'search_web', status: 'success', startedAt: 1000, endedAt: 1820 }),
    makeEntry({ id: 'call-b', name: 'run_python', status: 'running', startedAt: 2000 }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  const rows = entriesEl(el);
  const chipA = chipIn(rows[0]);
  expect(chipA.name).to.equal('search_web');
  expect(chipA.status).to.equal('success');
  expect(chipA.callId).to.equal('call-a');
  expect(chipA.durationMs).to.equal(820);

  const chipB = chipIn(rows[1]);
  expect(chipB.durationMs).to.be.undefined;
});

it('forwards an entry icon to the composed tool-call chip', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline .entries=${[makeEntry({ icon: '🔎' })]}></lr-tool-timeline>
  `);
  expect(chipIn(entriesEl(el)[0]).icon).to.equal('🔎');
});

it('does not open the dialog for an entry that does not need approval and emits its owned activation', async () => {
  const entries: ToolTimelineEntry[] = [makeEntry({ id: 'call-plain' })];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  const listener = oneEvent(el, 'lr-tool-activate');
  chipIn(entriesEl(el)[0]).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  const event = (await listener) as CustomEvent<{ invocationId: string }>;
  expect(event.detail).to.deep.equal({ invocationId: 'call-plain' });
  expect(dialog(el).open).to.be.false;
});

it('renders a retry badge with the localized "Retry" label and formatted count only when retryCount > 0', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'call-a', retryCount: 2 }),
    makeEntry({ id: 'call-b', retryCount: 0 }),
    makeEntry({ id: 'call-c' }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  const rows = entriesEl(el);
  const firstRow = rows[0];
  const secondRow = rows[1];
  const thirdRow = rows[2];
  if (!firstRow || !secondRow || !thirdRow) throw new Error('Expected three retry-state rows.');
  const badge = firstRow.querySelector('[part="entry-retries"]');
  expect((badge) != null).to.equal(true);
  expect(firstRow.querySelector('[part="entry-retries-label"]')!.textContent).to.equal('Retry');
  expect(firstRow.querySelector('[part="entry-retries-count"]')!.textContent).to.equal('2');
  expect((secondRow.querySelector('[part="entry-retries"]')) == null).to.be.true;
  expect((thirdRow.querySelector('[part="entry-retries"]')) == null).to.be.true;
});

it('formats timestamps with the component locale', async () => {
  const timestamp = new Date('2024-01-01T13:05:00Z');
  const el = (await fixture(html`
    <lr-tool-timeline locale="de-DE" .entries=${[
      makeEntry({ startedAt: timestamp.getTime() }),
    ]}></lr-tool-timeline>
  `)) as LyraToolTimeline;
  const expected = new Intl.DateTimeFormat('de-DE', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(timestamp);
  expect(entryAt(el).querySelector('[part="entry-timestamp"]')!.textContent).to.equal(expected);
});

it('honors a `.strings` override for the reused "retry" key', async () => {
  const entries: ToolTimelineEntry[] = [makeEntry({ retryCount: 1 })];
  const el = (await fixture(
    html`<lr-tool-timeline .entries=${entries} .strings=${{ retry: 'Nouvelle tentative' }}></lr-tool-timeline>`,
  )) as LyraToolTimeline;
  expect(entryAt(el).querySelector('[part="entry-retries-label"]')!.textContent).to.equal('Nouvelle tentative');
});

it('keeps a non-empty host name on the host and preserves an explicit-empty list name', async () => {
  const el = (await fixture(html`
    <lr-tool-timeline aria-label="Run timeline" .entries=${[makeEntry()]}></lr-tool-timeline>
  `)) as LyraToolTimeline;
  const list = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(el.getAttribute('aria-label')).to.equal('Run timeline');
  expect(list.hasAttribute('aria-label')).to.equal(false);

  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(list.getAttribute('aria-label')).to.equal('');
});

it('names each details disclosure with its entry name', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'search', name: 'web_search' }),
    makeEntry({ id: 'code', name: 'run_code' }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  await el.updateComplete;
  const details = [...el.shadowRoot!.querySelectorAll<HTMLElement>('lr-details')];
  expect(details.map((item) => (item as HTMLElement & { summary: string }).summary)).to.deep.equal([
    'Details for web_search',
    'Details for run_code',
  ]);
});

it('shows an entry display name on its chip and details disclosure while the renderer keeps the raw name', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'read', name: 'read_file', displayName: 'Lecture d’un fichier' }),
    makeEntry({ id: 'code', name: 'run_code', displayName: '' }),
    makeEntry({ id: 'odd', name: 'odd_tool', displayName: 7 as unknown as string }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  const chip = chipIn(entryAt(el, 0));
  await chip.updateComplete;
  expect(chip.name).to.equal('read_file');
  expect(chip.displayName).to.equal('Lecture d’un fichier');
  expect(chip.shadowRoot!.querySelector('[part="name"]')!.textContent).to.equal('Lecture d’un fichier');
  expect(chipIn(entryAt(el, 2)).displayName, 'a non-string display name is dropped').to.equal(undefined);

  const details = [...el.shadowRoot!.querySelectorAll<HTMLElement>('lr-details')];
  expect(details.map((item) => (item as HTMLElement & { summary: string }).summary)).to.deep.equal([
    'Details for Lecture d’un fichier',
    'Details for run_code',
    'Details for odd_tool',
  ]);

  const opened = await openEntry(el, 0);
  expect(resultViewIn(opened).toolName).to.equal('read_file');

  const gated = (await fixture(html`<lr-tool-timeline .entries=${[
    makeEntry({ name: 'read_file', displayName: 'Lecture d’un fichier', status: 'pending', needsApproval: true }),
  ]}></lr-tool-timeline>`)) as LyraToolTimeline;
  chipIn(entryAt(gated)).dispatchEvent(new CustomEvent('lr-tool-call-chip-select', { bubbles: true, composed: true }));
  await gated.updateComplete;
  expect(dialog(gated).open).to.equal(true);
  expect(dialog(gated).toolName, 'the approval dialog names the exact tool').to.equal('read_file');
});

it('renders correctly under dir="rtl" with no crash, preserving chronological order', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'c-first', name: 'first', startedAt: 1000 }),
    makeEntry({ id: 'c-second', name: 'second', startedAt: 2000 }),
  ];
  const wrapper = document.createElement('div');
  wrapper.dir = 'rtl';
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`, {
    parentNode: wrapper,
  })) as LyraToolTimeline;
  const rows = entriesEl(el);
  expect(rows.map((r) => chipIn(r).name)).to.deep.equal(['first', 'second']);
});

it('stays within a 320px allocation without the host overflowing it', async () => {
  const container = document.createElement('div');
  container.style.inlineSize = '320px';
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'c-a', name: 'query_customer_database_readonly', startedAt: 1000, endedAt: 4200, retryCount: 3 }),
    makeEntry({ id: 'c-b', name: 'run_python', status: 'error', startedAt: 5000, error: 'Timed out after 30s' }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`, { parentNode: container })) as LyraToolTimeline;
  await el.updateComplete;
  expect((el as unknown as HTMLElement).getBoundingClientRect().width).to.be.at.most(320);
});

it('retints denied and pending rail-dots plus the pending-approval border through independent cssprops', async () => {
  const denied: ToolTimelineEntry[] = [
    makeEntry({ id: 'c-denied', status: 'denied', approved: false }),
    makeEntry({ id: 'c-pending', status: 'pending', needsApproval: true }),
  ];
  const el = (await fixture(
    html`<lr-tool-timeline
      .entries=${denied}
      style="
        --lr-tool-timeline-denied-marker-color: rgb(1, 2, 3);
        --lr-tool-timeline-pending-marker-color: rgb(4, 5, 6);
        --lr-tool-timeline-pending-approval-border-color: rgb(7, 8, 9);
      "
    ></lr-tool-timeline>`,
  )) as LyraToolTimeline;
  const rows = entriesEl(el);
  const deniedRow = rows[0];
  const pendingRow = rows[1];
  if (!deniedRow || !pendingRow) throw new Error('Expected denied and pending timeline rows.');
  const deniedMarker = deniedRow.querySelector('[part="entry-marker"]') as HTMLElement;
  const pendingMarker = pendingRow.querySelector('[part="entry-marker"]') as HTMLElement;
  const pendingBody = pendingRow.querySelector('[part="entry-body"]') as HTMLElement;

  expect(getComputedStyle(deniedMarker, '::before').backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(pendingMarker, '::before').backgroundColor).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(pendingBody).borderInlineStartColor).to.equal('rgb(7, 8, 9)');
});

it('falls back denied and pending marker colors plus the pending-approval border to their shared token defaults when unset', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'c-denied', status: 'denied', approved: false }),
    makeEntry({ id: 'c-pending', status: 'pending', needsApproval: true }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  const rows = entriesEl(el);
  const deniedRow = rows[0];
  const pendingRow = rows[1];
  if (!deniedRow || !pendingRow) throw new Error('Expected denied and pending timeline rows.');
  const deniedMarker = deniedRow.querySelector('[part="entry-marker"]') as HTMLElement;
  const pendingMarker = pendingRow.querySelector('[part="entry-marker"]') as HTMLElement;
  const pendingBody = pendingRow.querySelector('[part="entry-body"]') as HTMLElement;
  const probe = document.createElement('div');
  probe.style.color = 'var(--lr-color-warning)';
  const quietProbe = document.createElement('div');
  quietProbe.style.color = 'var(--lr-color-text-quiet)';
  el.shadowRoot!.append(probe, quietProbe);
  const warningColor = getComputedStyle(probe).color;
  const quietColor = getComputedStyle(quietProbe).color;
  probe.remove();
  quietProbe.remove();

  expect(getComputedStyle(deniedMarker, '::before').backgroundColor).to.equal(warningColor);
  expect(getComputedStyle(pendingMarker, '::before').backgroundColor).to.equal(quietColor);
  expect(getComputedStyle(pendingBody).borderInlineStartColor).to.equal(warningColor);
});

it('paints an incomplete rail-dot through its own cssprop, never the pending one', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'c-incomplete', status: 'incomplete' }),
    makeEntry({ id: 'c-pending', status: 'pending' }),
  ];
  const el = (await fixture(html`<lr-tool-timeline
    .entries=${entries}
    style="--lr-tool-timeline-pending-marker-color: rgb(4, 5, 6);"
  ></lr-tool-timeline>`)) as LyraToolTimeline;
  const incompleteMarker = entryAt(el, 0).querySelector('[part="entry-marker"]') as HTMLElement;
  const pendingMarker = entryAt(el, 1).querySelector('[part="entry-marker"]') as HTMLElement;
  const quietProbe = document.createElement('div');
  quietProbe.style.color = 'var(--lr-color-text-quiet)';
  el.shadowRoot!.append(quietProbe);
  const quietColor = getComputedStyle(quietProbe).color;
  quietProbe.remove();

  expect(getComputedStyle(pendingMarker, '::before').backgroundColor).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(incompleteMarker, '::before').backgroundColor).to.equal(quietColor);

  el.style.setProperty('--lr-tool-timeline-incomplete-marker-color', 'rgb(10, 11, 12)');
  expect(getComputedStyle(incompleteMarker, '::before').backgroundColor).to.equal('rgb(10, 11, 12)');
  expect(getComputedStyle(pendingMarker, '::before').backgroundColor).to.equal('rgb(4, 5, 6)');
});

it('retints success markers and approval badges through component-scoped state hooks', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'c-approved', status: 'success', approved: true }),
  ];
  const el = (await fixture(html`
    <lr-tool-timeline
      style="
        --lr-tool-timeline-success-marker-color: rgb(1, 2, 3);
        --lr-tool-timeline-approved-color: rgb(4, 5, 6);
      "
      .entries=${entries}
    ></lr-tool-timeline>
  `)) as LyraToolTimeline;
  const row = entryAt(el);
  const marker = row.querySelector('[part="entry-marker"]') as HTMLElement;
  const approval = row.querySelector('[part="entry-approval-status"]') as HTMLElement;
  expect(getComputedStyle(marker, '::before').backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(approval).color).to.equal('rgb(4, 5, 6)');
});

it('is accessible with a populated timeline and the approval dialog open', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'c-a', status: 'success', startedAt: 1000, endedAt: 1500, retryCount: 1 }),
    makeEntry({ id: 'c-b', name: 'delete_file', status: 'pending', needsApproval: true, args: { path: '/tmp/x' } }),
    makeEntry({ id: 'c-c', name: 'send_email', status: 'denied', approved: false, error: 'Blocked by policy' }),
  ];
  const el = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  chipIn(entriesEl(el)[1]).shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!.click();
  await el.updateComplete;
  expect(dialog(el).open).to.be.true;
  await expect(el).to.be.accessible();
});

it('releases document-owned announcement state when adopted', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline .entries=${[makeEntry()]}></lr-tool-timeline>
  `);
  const foreignDocument = document.implementation.createHTMLDocument('tool timeline owner');

  foreignDocument.adoptNode(el);

  expect(el.ownerDocument === foreignDocument).to.equal(true);
  expect(el.isConnected).to.equal(false);
  document.adoptNode(el);
});

describe('lr-tool-timeline grouped disclosure', () => {
  it('keeps the default chronology and folds a group behind one named disclosure', async () => {
    const entries = [
      makeEntry({ id: 'a', displayName: 'Search' }),
      makeEntry({ id: 'b', displayName: 'Search' }),
      makeEntry({ id: 'c', name: 'Read', status: 'running' }),
    ];
    const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`);
    expect(el.shadowRoot!.querySelector('[part="group"]') === null).to.equal(true);
    el.grouped = true;
    await el.updateComplete;
    const group = el.shadowRoot!.querySelector<HTMLElementTagNameMap['lr-details']>('lr-details[part="group"]')!;
    await group.updateComplete;
    expect(group.open).to.equal(false);
    const summary = group.querySelector('[slot="summary"]')!;
    expect(summary.textContent).to.include('Using Search and Read');
    const control = group.shadowRoot!.querySelector('summary')!;
    control.click();
    await group.updateComplete;
    expect(control.getAttribute('aria-expanded')).to.equal('true');
    expect(group.querySelectorAll('[part="entry"]').length).to.equal(3);
    el.entries = [makeEntry({ status: 'error' }), ...entries];
    el.strings = { toolCallBlockHeaderError: 'Tools failed ({name})' };
    await el.updateComplete;
    expect(summary.textContent).to.include('Tools failed (');
    expect(summary.getAttribute('data-status')).to.equal('error');
    expect(group.open).to.equal(true);
    el.groupSummary = 'Research';
    await el.updateComplete;
    expect(summary.textContent).to.include('Research');
    await expect(el).to.be.accessible();
  });

  it('words the group header by its worst status instead of always saying Used', async () => {
    const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline grouped
      .entries=${[makeEntry({ id: 'a', displayName: 'Search', status: 'error' }), makeEntry({ id: 'b', displayName: 'Read' })]}
    ></lr-tool-timeline>`);
    const summary = el.shadowRoot!.querySelector('[part="group-summary"]')!;
    expect(summary.textContent).to.include('Failed to use');
    expect(summary.textContent).to.not.include('Used ');
    expect(summary.querySelector('.sr-only') === null).to.equal(true);
  });

  it('preserves a slotted summary and its status when entries change', async () => {
    const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline grouped group-summary="Fallback"
      .entries=${[makeEntry({ status: 'pending' })]}
    ><span slot="summary">Research steps</span></lr-tool-timeline>`);
    const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="summary"]')!;
    expect(slot.assignedElements()[0]?.textContent).to.equal('Research steps');
    el.groupSummary = '';
    for (const status of ['denied', 'running', 'pending', 'incomplete', 'success'] as const) {
      el.entries = [makeEntry({ status }), makeEntry({ id: 'other' })];
      await el.updateComplete;
      expect(slot.parentElement?.dataset['status']).to.equal(status);
      expect(slot.parentElement?.querySelector('.sr-only')?.textContent?.trim()).to.equal(
        status === 'success' ? 'Success' : status[0]!.toUpperCase() + status.slice(1),
      );
    }
    el.entries = [];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="group"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="empty"]').length).to.equal(1);
  });
});

it('falls back to the default time when formatTimestamp throws', async () => {
  const timestamp = new Date('2024-01-01T13:05:00Z');
  const entries = [makeEntry({ startedAt: timestamp.getTime() })];
  const plain = (await fixture(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`)) as LyraToolTimeline;
  const expected = entryAt(plain).querySelector('[part="entry-timestamp"]')!.textContent;
  const el = (await fixture(html`
    <lr-tool-timeline .entries=${entries} .formatTimestamp=${() => { throw new Error('formatter failed'); }}></lr-tool-timeline>
  `)) as LyraToolTimeline;
  expect(entryAt(el).querySelector('[part="entry-timestamp"]')!.textContent).to.equal(expected);
  expect(expected!.length).to.be.greaterThan(0);
});

it('omits the duplicate screen-reader group status while slot presence is unresolved', async () => {
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline grouped
    .entries=${[makeEntry({ id: 'a', displayName: 'Search', status: 'error' })]}
  ></lr-tool-timeline>`);
  el[SLOT_PRESENCE_UNRESOLVED] = () => true;
  el.requestUpdate();
  await el.updateComplete;
  const summary = el.shadowRoot!.querySelector('[part="group-summary"]')!;
  expect(summary.querySelector('.sr-only') === null).to.equal(true);
});

it('keeps the group status icon non-shrinking and constrains entry tracks inside 320px', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="inline-size:320px">
      <lr-tool-timeline
        grouped
        .entries=${[
          makeEntry({
            id: 'narrow-1',
            displayName: 'UnbrokenVeryLongToolNameForNarrowViewportVerification'.repeat(2),
            status: 'running',
          }),
        ]}
      ></lr-tool-timeline>
    </div>
  `);
  const el = wrapper.querySelector<LyraToolTimeline>('lr-tool-timeline')!;
  const svg = el.shadowRoot!.querySelector<SVGElement>('[part="group-summary"] svg')!;
  expect(getComputedStyle(svg).flexShrink).to.equal('0');
  const group = el.shadowRoot!.querySelector<HTMLElement & { open: boolean }>('[part="group"]')!;
  group.open = true;
  await el.updateComplete;
  const entry = entryAt(el);
  expect(entry.scrollWidth).to.be.at.most(321);
});

it('styles load-error with zero margin, error token color, and wrapping', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline
      style="--lr-tool-timeline-error-color: rgb(180, 20, 30)"
      .entries=${[makeEntry({ id: 'a1', needsApproval: true })]}
    ></lr-tool-timeline>
  `);
  const internals = el as unknown as {
    loadSurface: () => Promise<never>;
    loadingSurfaces: Map<string, string>;
    ensureSurface: (kind: 'approval', retry: boolean) => void;
  };
  internals.loadingSurfaces.delete('approval');
  internals.loadSurface = () => Promise.reject(new Error('offline'));
  internals.ensureSurface('approval', true);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="load-error"]') !== null);
  const errorEl = el.shadowRoot!.querySelector<HTMLElement>('[part="load-error"]')!;
  const cs = getComputedStyle(errorEl);
  expect(cs.marginTop).to.equal('0px');
  expect(cs.color).to.equal('rgb(180, 20, 30)');
  expect(cs.overflowWrap).to.equal('anywhere');
});

it('normalizes whitespace displayName and empty name with the localized toolCall fallback across ungrouped and grouped views', async () => {
  const entries: ToolTimelineEntry[] = [
    makeEntry({ id: 'ws', name: 'search', displayName: '   ' }),
    makeEntry({ id: 'empty', name: '' }),
  ];
  const el = await fixture<LyraToolTimeline>(html`<lr-tool-timeline .entries=${entries}></lr-tool-timeline>`);

  const firstChip = chipIn(entryAt(el, 0));
  const secondChip = chipIn(entryAt(el, 1));
  await Promise.all([firstChip.updateComplete, secondChip.updateComplete]);
  const firstLabel = firstChip.shadowRoot!.querySelector('[part="name"]')!.textContent!.trim();
  const secondLabel = secondChip.shadowRoot!.querySelector('[part="name"]')!.textContent!.trim();
  expect(firstLabel).to.equal('search');
  expect(secondLabel).to.equal('Tool call');

  const details = [...el.shadowRoot!.querySelectorAll<HTMLElement & { summary: string }>('lr-details[part="entry-details"]')];
  expect(details.map((item) => item.summary)).to.deep.equal([
    `Details for ${firstLabel}`,
    `Details for ${secondLabel}`,
  ]);

  el.grouped = true;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="group-summary"]')!.textContent).to.include(`Used ${firstLabel} and ${secondLabel}`);

  el.strings = { toolCall: 'Appel outil' };
  await el.updateComplete;
  const groupedSecondChip = chipIn(entryAt(el, 1));
  await groupedSecondChip.updateComplete;
  expect(groupedSecondChip.shadowRoot!.querySelector('[part="name"]')!.textContent!.trim()).to.equal('Appel outil');
  const groupedDetails = [...el.shadowRoot!.querySelectorAll<HTMLElement & { summary: string }>('lr-details[part="entry-details"]')];
  expect(groupedDetails[1]!.summary).to.equal('Details for Appel outil');
  expect(el.shadowRoot!.querySelector('[part="group-summary"]')!.textContent).to.include('Used search and Appel outil');
});

it('contains lr-request-close dispatched by the internal approval dialog', async () => {
  const el = await fixture<LyraToolTimeline>(html`
    <lr-tool-timeline .entries=${[makeEntry({ id: 'a1', name: 'delete_file', status: 'pending', needsApproval: true })]}></lr-tool-timeline>
  `);
  const leaked: string[] = [];
  el.addEventListener('lr-request-close', () => leaked.push('lr-request-close'));

  const dialog = el.shadowRoot!.querySelector<HTMLElement>('[part="approval-dialog"]')!;
  dialog.dispatchEvent(new CustomEvent('lr-request-close', { bubbles: true, composed: true, detail: { source: 'escape' } }));
  await el.updateComplete;
  expect(leaked).to.deep.equal([]);
});

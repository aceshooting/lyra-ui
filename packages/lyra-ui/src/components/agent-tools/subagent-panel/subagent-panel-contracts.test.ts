import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-subagent-panel.js';
import type { LyraSubagentPanel, SubagentRun } from '../../lr-subagent-panel.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sinkTexts } from '../../../../test/announcements.js';

const RUNS = [
  { id: 'a', label: 'A', status: 'running' },
  { id: 'b', label: 'B', status: 'done' },
] as const;

it('ignores modified and composing keys on the run tree without cancelling them', async () => {
  const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel .runs=${RUNS}></lr-subagent-panel>`);
  const list = el.shadowRoot!.querySelector('[part="list"]') as HTMLElement;
  for (const init of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { isComposing: true }]) {
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true, ...init });
    list.dispatchEvent(event);
    expect(event.defaultPrevented).to.equal(false);
  }
  const plain = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true });
  list.dispatchEvent(plain);
  expect(plain.defaultPrevented).to.equal(true);
});

it('outlines the selected run under forced colors', async () => {
  try {
    await setForcedColors('active');
    const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel selected-run-id="a" .runs=${[{ ...RUNS[0], progressRatio: 0.5 }, RUNS[1]]}></lr-subagent-panel>`);
    const runs = Array.from(el.shadowRoot!.querySelectorAll('[part~="run"]')) as HTMLElement[];
    const selected = runs.find((run) => run.getAttribute('part')!.includes('run-selected'))!;
    const other = runs.find((run) => run !== selected)!;
    expect(getComputedStyle(selected).outlineStyle).to.equal('solid');
    expect(getComputedStyle(other).outlineStyle).to.equal('none');
    const track = selected.querySelector('[part="progress"]')!;
    const fill = track.firstElementChild!;
    expect(getComputedStyle(fill).borderTopStyle).to.equal('solid');
    expect(getComputedStyle(fill).backgroundColor).to.not.equal(getComputedStyle(track).backgroundColor);
  } finally {
    await setForcedColors('none');
  }
});

const insetFocusRing = (el: HTMLElement): boolean => {
  const style = getComputedStyle(el);
  return parseFloat(style.outlineOffset) <= -parseFloat(style.outlineWidth);
};

it('draws the run trigger focus ring inside the clipping run box', async () => {
  const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel .runs=${RUNS}></lr-subagent-panel>`);
  const trigger = el.shadowRoot!.querySelector('[part="run-trigger"]') as HTMLElement;
  await focusByKeyboard(trigger);
  expect(trigger.matches(':focus-visible')).to.equal(true);
  expect(insetFocusRing(trigger)).to.equal(true);
});

it('keeps focus in the row when its Cancel button is swapped for Retry', async () => {
  const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel .runs=${RUNS}></lr-subagent-panel>`);
  const cancel = el.shadowRoot!.querySelector('[data-run-id="a"] [part="cancel"]') as HTMLElement;
  await focusByKeyboard(cancel);
  el.runs = [{ id: 'a', label: 'A', status: 'error' }, RUNS[1]];
  await el.updateComplete;
  const active = el.shadowRoot!.activeElement;
  expect(active !== null && active.closest('[data-run-id="a"]') !== null).to.equal(true);
});

it('numbers retry requests per run', async () => {
  const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel .runs=${[{ id: 'a', label: 'A', status: 'error' }, { id: 'b', label: 'B', status: 'error' }]}></lr-subagent-panel>`);
  const details: unknown[] = [];
  el.addEventListener('lr-run-retry', (event) => details.push((event as CustomEvent).detail));
  const retry = (id: string): void => el.shadowRoot!.querySelector<HTMLElement>(`[data-run-id="${id}"] [part="retry"]`)!.click();
  retry('a');
  retry('a');
  retry('b');
  const original = el.runs;
  el.runs = [original[1]!];
  await el.updateComplete;
  el.runs = original;
  await el.updateComplete;
  retry('a');
  retry('b');
  expect(details).to.deep.equal([{ runId: 'a', attempt: 1 }, { runId: 'a', attempt: 2 }, { runId: 'b', attempt: 1 }, { runId: 'a', attempt: 1 }, { runId: 'b', attempt: 2 }]);
});

it('names separate retry actions by run and exposes progress outside the trigger', async () => {
  const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel .runs=${[
    { id: 'a', label: 'Alpha', status: 'error', progressRatio: 0.5 }, { id: 'b', label: '', status: 'error' },
  ]}></lr-subagent-panel>`);
  const names = Array.from(el.shadowRoot!.querySelectorAll('[part="retry"]'), button => button.getAttribute('aria-label'));
  expect(names).to.deep.equal(['Retry subagent Alpha', 'Retry subagent b']);
  const progress = el.shadowRoot!.querySelector('[role="progressbar"]')!;
  expect(progress.closest('button') === null).to.equal(true);
  expect(progress.getAttribute('aria-valuenow')).to.equal('50');
});

it('keeps focus on the remaining content when the final action disappears', async () => {
  const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel .runs=${RUNS}></lr-subagent-panel>`);
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('[part="run-trigger"]')!);
  el.runs = [];
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('empty');
});

it('reads structured and inherited-name statuses without trusting prototype members', async () => {
  const runs = [
    { id: 's', label: 'Structured', status: { kind: 'error' } },
    { id: 'p', label: 'Prototype', status: 'constructor' },
    { id: 'm', label: 'Missing' },
  ] as unknown as SubagentRun[];
  const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel .runs=${runs}></lr-subagent-panel>`);
  const row = (id: string) => el.shadowRoot!.querySelector<HTMLElement>(`[data-run-id="${id}"]`)!;
  const badge = (id: string) => row(id).querySelector('[part="status"]')!;
  expect(badge('s').getAttribute('variant')).to.equal('danger');
  expect(row('s').querySelector('[part="retry"]') !== null).to.equal(true);
  expect(badge('p').getAttribute('variant')).to.equal('neutral');
  expect(badge('p').textContent?.trim()).to.equal('Constructor');
  expect(badge('m').getAttribute('variant')).to.equal('neutral');
  let retried = '';
  el.addEventListener('lr-run-retry', (event) => { retried = event.detail.runId; });
  row('s').querySelector<HTMLButtonElement>('[part="retry"]')!.click();
  expect(retried).to.equal('s');
});

it('leaves navigation keys on a nested run action to the button', async () => {
  const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel .runs=${RUNS}></lr-subagent-panel>`);
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="cancel"]')!;
  await focusByKeyboard(button);
  const event = new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowDown', cancelable: true });
  button.dispatchEvent(event);
  expect(event.defaultPrevented).to.equal(false);
  expect(el.shadowRoot!.activeElement === button).to.equal(true);
});

it('keeps the selected run visible and tokenized under frame="plain"', async () => {
  const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel frame="plain" selected-run-id="a"
    style="--lr-subagent-panel-selected-border-color: rgb(1, 2, 3)" .runs=${RUNS}></lr-subagent-panel>`);
  const run = (id: string) => getComputedStyle(el.shadowRoot!.querySelector(`[data-run-id="${id}"]`)!);
  expect(parseFloat(run('a').borderInlineStartWidth)).to.be.greaterThan(0);
  expect(run('a').borderInlineStartColor).to.equal('rgb(1, 2, 3)');
  expect(run('b').borderInlineStartWidth).to.equal('0px');
});

it('falls back to plain detail when navigationDetailRenderer is invalid or throws and ignores non-string link attrs', async () => {
  const navRuns = [
    { id: 'n1', label: 'Nav 1', href: 'https://example.com', target: 42 as unknown as string, rel: {} as unknown as string, detail: 'Fallback detail' },
  ];
  const el = await fixture<LyraSubagentPanel>(html`
    <lr-subagent-panel
      .navigationRuns=${navRuns}
      .navigationDetailRenderer=${'not-a-function' as unknown as LyraSubagentPanel['navigationDetailRenderer']}
    ></lr-subagent-panel>
  `);
  expect(el.shadowRoot!.querySelector('[part="detail"]')?.textContent).to.equal('Fallback detail');
  const link = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="run-link"]')!;
  expect(link.hasAttribute('target')).to.equal(false);
  expect(link.hasAttribute('rel')).to.equal(false);

  el.navigationDetailRenderer = () => { throw new Error('boom'); };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="detail"]')?.textContent).to.equal('Fallback detail');
});

it('ignores repeated Enter/Space activation and stale triggers after switching to navigationRuns', async () => {
  const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel .runs=${RUNS}></lr-subagent-panel>`);
  let activations = 0;
  let cancels = 0;
  el.addEventListener('lr-run-activate', () => { activations += 1; });
  el.addEventListener('lr-run-cancel', () => { cancels += 1; });
  const item = el.shadowRoot!.querySelector<HTMLElement>('[role="treeitem"]')!;
  for (const key of ['Enter', ' ']) {
    const repeated = new KeyboardEvent('keydown', { key, repeat: true, bubbles: true, cancelable: true });
    item.dispatchEvent(repeated);
    expect(repeated.defaultPrevented).to.equal(true);
  }
  expect(activations).to.equal(0);

  const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="run-trigger"]')!;
  const cancel = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="cancel"]')!;
  el.navigationRuns = [{ id: 'n1', label: 'Read-only' }];
  trigger.click();
  cancel.click();
  expect(activations).to.equal(0);
  expect(cancels).to.equal(0);
});

it('ignores run-trigger clicks and Enter/Space activation for stale or detached runs', async () => {
  const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel .runs=${RUNS}></lr-subagent-panel>`);
  const activated: Array<{ runId: string; label: string | undefined }> = [];
  el.addEventListener('lr-run-activate', (event) => {
    activated.push({ runId: event.detail.runId, label: event.detail.run?.label });
  });

  const staleTrigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-run-id="a"] [part="run-trigger"]')!;
  const staleItem = el.shadowRoot!.querySelector<HTMLElement>('[data-run-id="a"][role="treeitem"]')!;
  // Replace runs synchronously before the re-render so the rendered trigger and treeitem hold stale entries.
  el.runs = [{ id: 'a', label: 'A updated', status: 'running' }, RUNS[1]];
  staleTrigger.click();
  staleItem.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  staleItem.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
  expect(activated).to.deep.equal([]);

  await el.updateComplete;
  const detachedTrigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-run-id="a"] [part="run-trigger"]')!;
  el.runs = [RUNS[1]];
  await el.updateComplete;
  detachedTrigger.click();
  expect(activated).to.deep.equal([]);

  el.shadowRoot!.querySelector<HTMLButtonElement>('[data-run-id="b"] [part="run-trigger"]')!.click();
  el.shadowRoot!.querySelector<HTMLElement>('[data-run-id="b"][role="treeitem"]')!.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
  );
  expect(activated).to.deep.equal([
    { runId: 'b', label: 'B' },
    { runId: 'b', label: 'B' },
  ]);
});

it('keeps compact depth-12 status labels untruncated and drops stacked side borders in LTR and RTL', async () => {
  const deepRuns: SubagentRun[] = Array.from({ length: 13 }, (_, depth) => ({
    id: `depth-${depth}`,
    ...(depth > 0 ? { parentId: `depth-${depth - 1}` } : {}),
    label: `Depth ${depth}`,
    status: depth === 11 ? 'error' : depth === 12 ? 'waiting-approval' : 'done',
  }));

  for (const dir of ['ltr', 'rtl'] as const) {
    const host = await fixture<HTMLElement>(html`
      <div dir=${dir} style="inline-size: 320px;">
        <lr-subagent-panel selected-run-id="depth-12" .runs=${deepRuns}></lr-subagent-panel>
      </div>
    `);
    const panel = host.querySelector('lr-subagent-panel') as LyraSubagentPanel;
    await panel.updateComplete;

    const depth11 = panel.shadowRoot!.querySelector<HTMLElement>('[data-run-id="depth-11"]')!;
    const depth12 = panel.shadowRoot!.querySelector<HTMLElement>('[data-run-id="depth-12"]')!;
    const badge = depth12.querySelector('[part="status"]') as HTMLElement & { updateComplete?: Promise<unknown> };
    await badge.updateComplete;
    const badgeContent = badge.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;

    expect(
      badgeContent.scrollWidth,
      `Waiting approval badge must not truncate in ${dir}`,
    ).to.be.at.most(badgeContent.clientWidth + 1);

    const retry = depth11.querySelector<HTMLButtonElement>('[part="retry"]')!;
    const trigger11 = depth11.querySelector<HTMLButtonElement>('[part="run-trigger"]')!;
    const cancel = depth12.querySelector<HTMLButtonElement>('[part="cancel"]')!;

    expect(getComputedStyle(retry).borderInlineStartWidth, `retry side border (${dir})`).to.equal('0px');
    expect(getComputedStyle(cancel).borderInlineStartWidth, `cancel side border (${dir})`).to.equal('0px');
    expect(
      parseFloat(getComputedStyle(retry).paddingInlineStart),
      `retry inline padding (${dir})`,
    ).to.be.at.least(parseFloat(getComputedStyle(trigger11).paddingInlineStart));
  }
});

it('shows and announces the limit note when runs or navigationRuns truncate at the snapshot boundary below 500 rows', async () => {
  const heavyMetadata = (count: number): Record<string, number> => {
    const record: Record<string, number> = {};
    for (let index = 0; index < count; index += 1) record[`k${index}`] = index;
    return record;
  };

  const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel></lr-subagent-panel>`);
  expectDevWarning(collectionTruncationWarningKey(el.localName, 'runs'));
  expectDevWarning(collectionTruncationWarningKey(el.localName, 'navigationRuns'));

  el.runs = [
    { id: 'r1', label: 'Run 1', status: 'done', metadata: heavyMetadata(20_000) },
    { id: 'r2', label: 'Run 2', status: 'done', metadata: heavyMetadata(20_000) },
    { id: 'r3', label: 'Run 3', status: 'done', metadata: heavyMetadata(20_000) },
  ];
  await el.updateComplete;

  expect(el.shadowRoot!.querySelectorAll('[part~="run"]').length).to.equal(2);
  const partialLimit = el.shadowRoot!.querySelector('[part="limit"]');
  expect(partialLimit?.getAttribute('role')).to.equal('note');
  expect(partialLimit?.textContent?.trim()).to.equal('Only the first 2 subagent runs are shown.');
  await waitUntil(() =>
    (document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)?.textContent ?? '')
      .includes('Only the first 2 subagent runs are shown.'),
  );

  // Even when boundary truncation drops every row, [part="limit"] still renders alongside the empty state.
  el.runs = [{ id: 'oversized', label: 'Oversized', status: 'done', metadata: heavyMetadata(50_100) }];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="empty"]') !== null).to.equal(true);
  const emptyLimit = el.shadowRoot!.querySelector('[part="limit"]');
  expect(emptyLimit?.getAttribute('role')).to.equal('note');
  expect(emptyLimit?.textContent?.trim()).to.equal('Subagent runs were omitted because a display limit was reached.');

  // Boundary truncation on navigationRuns is also surfaced when deduplicated rows stay below 500.
  el.navigationRuns = Array.from({ length: 10_001 }, () => ({ id: 'dup', label: 'Duplicate' }));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part~="run"]').length).to.equal(1);
  const navLimit = el.shadowRoot!.querySelector('[part="limit"]');
  expect(navLimit?.getAttribute('role')).to.equal('note');
  expect(navLimit?.textContent?.trim()).to.equal('Only the first 1 subagent runs are shown.');
});

it('announces the limit note once on entering truncation, not again when the shown count changes', async () => {
  const heavyRuns = (count: number, entries: number): SubagentRun[] => Array.from({ length: count }, (_, run) => {
    const metadata: Record<string, number> = {};
    for (let index = 0; index < entries; index += 1) metadata[`k${index}`] = index;
    return { id: `r${run}`, label: `Run ${run}`, status: 'done', metadata };
  });
  const limitMessages = (): string[] => sinkTexts().filter(text => text.includes('subagent runs') || text.includes('Subagent runs'));
  const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel .runs=${RUNS}></lr-subagent-panel>`);
  expectDevWarning(collectionTruncationWarningKey(el.localName, 'runs'));
  el.runs = heavyRuns(3, 20_000);
  await el.updateComplete;
  const first = el.shadowRoot!.querySelector('[part="limit"]')!.textContent!.trim();
  expect(first).to.equal('Only the first 2 subagent runs are shown.');
  await waitUntil(() => limitMessages().length > 0);

  el.runs = heavyRuns(6, 10_000);
  await el.updateComplete;
  const second = el.shadowRoot!.querySelector('[part="limit"]')!.textContent!.trim();
  expect(second).not.to.equal(first);
  expect(second).to.match(/^Only the first \d+ subagent runs are shown\.$/);
  // wait-reason: asserting no second announcement, so outlast the announcer's debounce window
  await new Promise(resolve => setTimeout(resolve, 800));
  expect(limitMessages()).to.deep.equal([first]);

  // Leaving and re-entering the truncated state announces again.
  el.runs = RUNS;
  await el.updateComplete;
  el.runs = heavyRuns(3, 20_000);
  await el.updateComplete;
  await waitUntil(() => limitMessages().length === 2);
  expect(limitMessages()).to.deep.equal([first, first]);
});

it('hovers the cancel action with the same fill as the row beside it', async () => {
  const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel style="--lr-subagent-panel-hover-bg: rgb(1, 2, 3); --lr-transition-interactive: none" .runs=${RUNS}></lr-subagent-panel>`);
  const cancel = el.shadowRoot!.querySelector<HTMLElement>('[part="cancel"]')!;
  try {
    await hoverUntilMatched(cancel, 'cancel is hovered');
    await waitUntil(() => getComputedStyle(cancel).backgroundColor === 'rgb(1, 2, 3)', 'the row hover fill is painted');
    await sendMouse({ type: 'down' });
    await waitUntil(() => getComputedStyle(cancel).backgroundColor !== 'rgb(1, 2, 3)', 'a press goes one step further');
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});

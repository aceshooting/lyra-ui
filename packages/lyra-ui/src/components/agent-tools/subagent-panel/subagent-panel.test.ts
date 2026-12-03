import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { accessibleName } from '../../../../test/accessible-name.js';
import { expectValidAriaRules } from '../../../../test/aria-rules.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-subagent-panel.js';
import type { LyraSubagentPanel, SubagentNavigationRun, SubagentRun } from '../../lr-subagent-panel.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';

type CssEscapeHost = { escape?: (identifier: string) => string };

function createRealmFrame(): {
  iframe: HTMLIFrameElement;
  frameDocument: Document;
  frameWindow: Window;
} {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument;
  const frameWindow = iframe.contentWindow;
  if (!frameDocument || !frameWindow) {
    iframe.remove();
    throw new Error('Could not create an iframe realm for the subagent-panel test.');
  }
  return { iframe, frameDocument, frameWindow };
}

function replaceCssEscape(
  target: CssEscapeHost,
  replacement: CssEscapeHost['escape'],
): () => void {
  const previous = Object.getOwnPropertyDescriptor(target, 'escape');
  Object.defineProperty(target, 'escape', {
    configurable: true,
    writable: true,
    value: replacement,
  });
  return () => {
    if (previous) Object.defineProperty(target, 'escape', previous);
    else Reflect.deleteProperty(target, 'escape');
  };
}

const runs: SubagentRun[] = [
  { id: 'research', label: 'Researcher', status: 'running', task: 'Find sources', progressRatio: 0.5 },
  { id: 'writer', parentId: 'research', label: 'Writer', status: 'waiting-input', task: 'Draft answer' },
  { id: 'review', label: 'Reviewer', status: 'error', task: 'Verify claims' },
];

it('renders nested runs, localized statuses, tasks, and guarded progress', async () => {
  const el = (await fixture(html`<lr-subagent-panel .runs=${runs}></lr-subagent-panel>`)) as LyraSubagentPanel;
  expect(el.shadowRoot!.querySelectorAll('[part~="run"]').length).to.equal(3);
  expect(el.shadowRoot!.querySelector('[data-run-id="writer"]')!.getAttribute('data-depth')).to.equal('1');
  expect(el.shadowRoot!.textContent).to.contain('Find sources');
  expect(el.shadowRoot!.querySelector('[part="progress"]')!.getAttribute('aria-valuenow')).to.equal('50');
  const list = el.shadowRoot!.querySelector('[part="list"]')!;
  const writer = el.shadowRoot!.querySelector('[data-run-id="writer"]')!;
  expect(list.getAttribute('role')).to.equal('tree');
  expect(writer.getAttribute('role')).to.equal('treeitem');
  expect(writer.getAttribute('aria-level')).to.equal('2');
  expect(writer.getAttribute('aria-posinset')).to.equal('1');
  expect(writer.getAttribute('aria-setsize')).to.equal('1');
});

it('renders the shared badge tone for every built-in lifecycle kind', async () => {
  // The tone per kind is shared library vocabulary, not a per-component choice: the same run shown
  // in two agent-tools components must not read as two different tones.
  const kinds: SubagentRun['status'][] = [
    'idle',
    'queued',
    'running',
    'collecting',
    'waiting-input',
    'waiting-approval',
    'done',
    'error',
    'cancelled',
  ];
  const el = (await fixture(
    html`<lr-subagent-panel
      .runs=${kinds.map((status, index) => ({ id: `run-${index}`, label: status, status }))}
    ></lr-subagent-panel>`,
  )) as LyraSubagentPanel;
  const tones = Array.from(
    el.shadowRoot!.querySelectorAll('[part="status"]'),
    (badge) => badge.getAttribute('variant'),
  );
  expect(tones).to.deep.equal([
    'neutral',
    'neutral',
    'brand',
    'brand',
    'warning',
    'warning',
    'success',
    'danger',
    'neutral',
  ]);
});

it('falls back to the neutral tone for an application-defined lifecycle kind', async () => {
  const el = (await fixture(
    html`<lr-subagent-panel
      .runs=${[{ id: 'custom', label: 'Rate limited', status: 'rate-limited' }]}
    ></lr-subagent-panel>`,
  )) as LyraSubagentPanel;
  expect(
    el.shadowRoot!.querySelector('[part="status"]')!.getAttribute('variant'),
  ).to.equal('neutral');
});

it('emits full selections plus status-appropriate cancel and retry intents', async () => {
  const el = (await fixture(html`<lr-subagent-panel .runs=${runs}></lr-subagent-panel>`)) as LyraSubagentPanel;
  const selectPending = oneEvent(el, 'lr-run-activate');
  (el.shadowRoot!.querySelector('[data-run-id="research"] [part="run-trigger"]') as HTMLButtonElement).click();
  expect((await selectPending).detail).to.deep.equal({ runId: 'research', run: runs[0] });

  const cancelPending = oneEvent(el, 'lr-run-cancel');
  (el.shadowRoot!.querySelector('[data-run-id="research"] [part="cancel"]') as HTMLButtonElement).click();
  expect((await cancelPending).detail).to.deep.equal({ runId: 'research' });

  const retryPending = oneEvent(el, 'lr-run-retry');
  (el.shadowRoot!.querySelector('[data-run-id="review"] [part="retry"]') as HTMLButtonElement).click();
  expect((await retryPending).detail).to.deep.equal({ runId: 'review', attempt: 1 });
});

it('activates the focused treeitem with Enter/Space and contextualizes row actions', async () => {
  const el = (await fixture(html`<lr-subagent-panel .runs=${runs}></lr-subagent-panel>`)) as LyraSubagentPanel;
  await el.updateComplete;
  const research = el.shadowRoot!.querySelector<HTMLElement>('[data-run-id="research"]')!;
  const review = el.shadowRoot!.querySelector<HTMLElement>('[data-run-id="review"]')!;
  research.focus();
  const enterPending = oneEvent(el, 'lr-run-activate');
  research.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
  expect((await enterPending).detail).to.deep.equal({ runId: 'research', run: runs[0] });

  review.focus();
  const spacePending = oneEvent(el, 'lr-run-activate');
  review.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, composed: true }));
  expect((await spacePending).detail).to.deep.equal({ runId: 'review', run: runs[2] });
  expect(
    el.shadowRoot!.querySelector('[data-run-id="research"] [part="cancel"]')!.getAttribute('aria-label'),
  ).to.equal('Cancel Researcher');
  expect(
    el.shadowRoot!.querySelector('[data-run-id="review"] [part="retry"]')!.getAttribute('aria-description'),
  ).to.equal('Retry Reviewer');
});

it('renders an empty state and has an accessible populated state', async () => {
  const empty = (await fixture(html`<lr-subagent-panel></lr-subagent-panel>`)) as LyraSubagentPanel;
  expect(empty.shadowRoot!.querySelector('lr-empty')).to.exist;
  const populated = (await fixture(html`<lr-subagent-panel .runs=${runs}></lr-subagent-panel>`)) as LyraSubagentPanel;
  await expect(populated).shadowDom.to.be.accessible();
});

it('omits blank run identities and keeps the first valid duplicate', async () => {
  const el = await fixture<LyraSubagentPanel>(html`
    <lr-subagent-panel .runs=${[
      { id: '', label: 'Empty', status: 'done' },
      { id: '   ', label: 'Blank', status: 'done' },
      { id: 'run', label: 'First', status: 'done' },
      { id: 'run', label: 'Later duplicate', status: 'error' },
    ]}></lr-subagent-panel>
  `);

  const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="run"]')];
  expect(rows).to.have.length(1);
  expect(rows[0]!.textContent).to.contain('First');
});

it('drops malformed run identities while retaining valid neighboring runs', async () => {
  const el = await fixture<LyraSubagentPanel>(html`
    <lr-subagent-panel .runs=${[
      null,
      { label: 'Missing id', status: 'running' },
      { id: 42, label: 'Numeric id', status: 'done' },
      { id: 'good', label: 'Good', status: 'done' },
    ] as unknown as SubagentRun[]}></lr-subagent-panel>
  `);

  const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="run"]')];
  expect(rows).to.have.length(1);
  expect(rows[0]!.textContent).to.contain('Good');
});

it('uses normalized valid rows for the localized empty state and recovers for a later valid sibling', async () => {
  const invalidRuns = [
    null,
    { label: 'Missing id', status: 'running' },
    { id: 42, label: 'Numeric id', status: 'done' },
  ] as unknown as SubagentRun[];
  const el = await fixture<LyraSubagentPanel>(html`
    <lr-subagent-panel
      .runs=${invalidRuns}
      .strings=${{ subagentPanelEmpty: 'No valid agent runs' }}
    ></lr-subagent-panel>
  `);

  const empty = el.shadowRoot!.querySelector<HTMLElement>('lr-empty');
  expect((empty) != null).to.equal(true);
  expect(empty!.getAttribute('heading')).to.equal('No valid agent runs');
  expect(el.shadowRoot!.querySelectorAll('[part~="run"]').length).to.equal(0);
  await expect(el).shadowDom.to.be.accessible();

  el.runs = [...invalidRuns, { id: 'valid', label: 'Valid later run', status: 'done' }];
  await el.updateComplete;
  expect((el.shadowRoot!.querySelector('lr-empty')) === null).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('[part~="run"]').length).to.equal(1);
  expect(el.shadowRoot!.querySelector('[data-run-id="valid"]')!.textContent).to.contain('Valid later run');
});

it('applies per-instance localized strings', async () => {
  const el = (await fixture(html`<lr-subagent-panel
    .runs=${runs}
    .strings=${{ subagentPanelLabel: 'Localized agent hierarchy' }}
  ></lr-subagent-panel>`)) as LyraSubagentPanel;
  expect(el.shadowRoot!.querySelector('[part="list"]')!.getAttribute('aria-label')).to.equal('Localized agent hierarchy');
});

it('defaults label to undefined and keeps an explicit empty override verbatim', async () => {
  const unset = (await fixture(html`<lr-subagent-panel .runs=${runs}></lr-subagent-panel>`)) as LyraSubagentPanel;
  expect(unset.label).to.be.undefined;
  expect(unset.shadowRoot!.querySelector('[part="list"]')!.getAttribute('aria-label')).to.equal('Subagents');

  const empty = (await fixture(
    html`<lr-subagent-panel .runs=${runs} label=""></lr-subagent-panel>`,
  )) as LyraSubagentPanel;
  expect(empty.label).to.equal('');
  expect(empty.shadowRoot!.querySelector('[part="list"]')!.getAttribute('aria-label')).to.equal('');
});

it('honors a programmatic accessibleLabel binding on the owned list', async () => {
  const el = await fixture<LyraSubagentPanel>(html`
    <lr-subagent-panel .runs=${runs} .accessibleLabel=${'Research agents'}></lr-subagent-panel>
  `);
  expect(el.shadowRoot!.querySelector('[role="tree"]')!.getAttribute('aria-label')).to.equal('Research agents');
});

it('iteratively bounds a deeply nested hierarchy without overflowing the stack', async () => {
  const deep: SubagentRun[] = Array.from({ length: 10_000 }, (_, index) => ({
    id: `run-${index}`,
    parentId: index === 0 ? undefined : `run-${index - 1}`,
    label: `Run ${index}`,
    status: 'done',
  }));
  const el = (await fixture(html`<lr-subagent-panel .runs=${deep}></lr-subagent-panel>`)) as LyraSubagentPanel;
  const rows = el.shadowRoot!.querySelectorAll('[part~="run"]');
  expect(rows.length).to.equal(500);
  expect((rows[rows.length - 1] as HTMLElement).style.getPropertyValue('--lr-subagent-depth')).to.equal('12');
  expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal(
    'Only the first 500 subagent runs are shown.',
  );
  expect(el.shadowRoot!.querySelector('[part="limit"]')?.getAttribute('role')).to.equal('note');
  expect(sinkTexts(), 'a hierarchy that mounts already truncated is not a live change').to.deep.equal([]);
});

it('still renders a controlled selection outside the render cap as selected (regression)', async () => {
  const flat: SubagentRun[] = Array.from({ length: 600 }, (_, index) => ({
    id: `run-${index}`,
    label: `Run ${index}`,
    status: 'done' as const,
  }));
  const el = (await fixture(
    html`<lr-subagent-panel .runs=${flat} selected-run-id="run-599"></lr-subagent-panel>`,
  )) as LyraSubagentPanel;
  const selected = el.shadowRoot!.querySelector('[part~="run-selected"]');
  expect(selected, 'the selected run must render even past the first 500 array-order entries').to.not.equal(null);
  expect(selected!.getAttribute('data-run-id')).to.equal('run-599');
  expect(selected!.getAttribute('aria-selected')).to.equal('true');
  expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal(
    'Only the first 500 subagent runs are shown.',
  );
});

it('keeps depth-12 status actions reachable on both sides of the compact boundary in LTR and RTL', async () => {
  const originalRootSize = document.documentElement.style.fontSize;
  try {
    for (const { rootSize, width, direction } of [16, 20].flatMap((rootSize) =>
      (['ltr', 'rtl'] as const).flatMap((direction) =>
        [-1, 0].map((delta) => ({ rootSize, width: rootSize * 20 + delta, direction })),
      ),
    )) {
      document.documentElement.style.fontSize = `${rootSize}px`;
      for (const { status, actionPart } of [
        { status: 'waiting-approval', actionPart: 'cancel' },
        { status: 'error', actionPart: 'retry' },
      ] as const) {
        const deepRuns: SubagentRun[] = Array.from({ length: 13 }, (_, index) => ({
          id: `depth-${index}`,
          ...(index === 0 ? {} : { parentId: `depth-${index - 1}` }),
          label: 'Longest reachable agent task title with translated words',
          status,
          task: 'Longest reachable task description with translated words',
          model: 'Longest model identifier',
        }));
        const wrapper = await fixture<HTMLElement>(html`
          <div dir=${direction} style=${`inline-size: ${width}px`}>
            <lr-subagent-panel
              style="inline-size: 100%; --lr-space-s: 8px; --lr-space-l: 24px"
              .runs=${deepRuns}
              .strings=${{
                agentRunStatusWaitingApproval: 'Waiting for a very long approval decision',
                statusError: 'A very long task failure status',
                subagentPanelRetry: 'Retry this longest reachable subagent action',
              }}
            ></lr-subagent-panel>
          </div>
        `);
        const el = wrapper.querySelector('lr-subagent-panel') as LyraSubagentPanel;
        await el.updateComplete;
        const hostRect = el.getBoundingClientRect();
        const deepest = el.shadowRoot!.querySelector<HTMLElement>('[data-run-id="depth-12"]')!;
        const statusElement = deepest.querySelector<HTMLElement>('[part="status"]')!;
        const action = deepest.querySelector<HTMLButtonElement>(`[part="${actionPart}"]`)!;
        const deepestRect = deepest.getBoundingClientRect();
        const statusRect = statusElement.getBoundingClientRect();
        const actionRect = action.getBoundingClientRect();

        expect(getComputedStyle(deepest).marginInlineStart).to.equal(
          `${width < rootSize * 20 ? 96 : width - rootSize * 12}px`,
        );
        expect(getComputedStyle(deepest.querySelector('[part="run-row"]')!).gridTemplateColumns.split(' ')).to.have.lengthOf(1);
        expect(deepest.querySelector<HTMLElement>('[part="label"]')!.getBoundingClientRect().width).to.be.greaterThan(0);
        expect(statusRect.width).to.be.greaterThan(0);
        expect(actionRect.width).to.be.at.least(parseFloat(getComputedStyle(action).minInlineSize));
        expect(actionRect.height).to.be.at.least(parseFloat(getComputedStyle(action).minBlockSize));
        expect(deepestRect.left).to.be.at.least(hostRect.left);
        expect(deepestRect.right).to.be.at.most(hostRect.right);
        for (const rect of [statusRect, actionRect]) {
          expect(rect.left).to.be.at.least(hostRect.left);
          expect(rect.right).to.be.at.most(hostRect.right);
        }
      }
    }
  } finally {
    document.documentElement.style.fontSize = originalRootSize;
  }
});

it('announces a newly reached run ceiling through the shared light-DOM sink', async () => {
  const el = (await fixture(html`<lr-subagent-panel .runs=${runs}></lr-subagent-panel>`)) as LyraSubagentPanel;
  el.runs = Array.from({ length: 501 }, (_, index) => ({
    id: `run-${index}`,
    label: `Run ${index}`,
    status: 'done' as const,
  }));
  await el.updateComplete;

  expect(sinkTexts()).to.deep.equal(['Only the first 500 subagent runs are shown.']);
  expect(el.shadowRoot!.querySelector('[part="limit"]')?.getAttribute('role')).to.equal('note');
  el.remove();
  expect(document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`).length).to.equal(0);
});

it('moves roving tabindex through a nested hierarchy with ArrowDown/ArrowUp/Home/End', async () => {
  const nested: SubagentRun[] = [
    { id: 'root', label: 'Root', status: 'running' },
    { id: 'child', parentId: 'root', label: 'Child', status: 'running' },
    { id: 'grandchild', parentId: 'child', label: 'Grandchild', status: 'done' },
  ];
  const el = (await fixture(html`<lr-subagent-panel .runs=${nested}></lr-subagent-panel>`)) as LyraSubagentPanel;
  await el.updateComplete;
  const list = el.shadowRoot!.querySelector('[part="list"]') as HTMLElement;
  const root = el.shadowRoot!.querySelector('[data-run-id="root"]') as HTMLElement;
  const child = el.shadowRoot!.querySelector('[data-run-id="child"]') as HTMLElement;
  const grandchild = el.shadowRoot!.querySelector('[data-run-id="grandchild"]') as HTMLElement;
  const tabbableCount = () =>
    Array.from(el.shadowRoot!.querySelectorAll('[role="treeitem"]')).filter(
      (row) => row.getAttribute('tabindex') === '0',
    ).length;

  expect(root.getAttribute('tabindex')).to.equal('0');
  expect(child.getAttribute('tabindex')).to.equal('-1');
  expect(grandchild.getAttribute('tabindex')).to.equal('-1');
  expect(tabbableCount()).to.equal(1);

  list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
  await el.updateComplete;
  expect(root.getAttribute('tabindex')).to.equal('-1');
  expect(child.getAttribute('tabindex')).to.equal('0');
  expect((el.shadowRoot!.activeElement) === (child)).to.equal(true);
  expect(tabbableCount()).to.equal(1);

  list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
  await el.updateComplete;
  expect(grandchild.getAttribute('tabindex')).to.equal('0');
  expect((el.shadowRoot!.activeElement) === (grandchild)).to.equal(true);
  expect(tabbableCount()).to.equal(1);

  // Already at the last row -- ArrowDown must clamp, not run off the end.
  list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
  await el.updateComplete;
  expect(grandchild.getAttribute('tabindex')).to.equal('0');
  expect(tabbableCount()).to.equal(1);

  list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, composed: true }));
  await el.updateComplete;
  expect(child.getAttribute('tabindex')).to.equal('0');
  expect((el.shadowRoot!.activeElement) === (child)).to.equal(true);
  expect(tabbableCount()).to.equal(1);

  list.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true }));
  await el.updateComplete;
  expect(grandchild.getAttribute('tabindex')).to.equal('0');
  expect((el.shadowRoot!.activeElement) === (grandchild)).to.equal(true);
  expect(tabbableCount()).to.equal(1);

  list.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, composed: true }));
  await el.updateComplete;
  expect(root.getAttribute('tabindex')).to.equal('0');
  expect((el.shadowRoot!.activeElement) === (root)).to.equal(true);
  expect(tabbableCount()).to.equal(1);
});

it('uses the adopted owner realm CSS escape when keyboard focus targets a special run id', async () => {
  const specialId = 'target\"] [data-run-id=\"decoy';
  const adoptedRuns: SubagentRun[] = [
    { id: 'start', label: 'Start', status: 'running' },
    { id: specialId, label: 'Special', status: 'done' },
    { id: 'decoy', label: 'Decoy', status: 'done' },
  ];
  const { iframe, frameDocument, frameWindow } = createRealmFrame();
  const el = (await fixture(
    html`<lr-subagent-panel .runs=${adoptedRuns}></lr-subagent-panel>`,
  )) as LyraSubagentPanel;
  el.remove();
  frameDocument.adoptNode(el);
  frameDocument.body.append(el);
  await el.updateComplete;

  const ownerEscape = frameWindow.CSS.escape.bind(frameWindow.CSS);
  let ownerCalls = 0;
  const restoreOwner = replaceCssEscape(frameWindow.CSS, (identifier) => {
    ownerCalls += 1;
    return ownerEscape(identifier);
  });
  const restoreAmbient = replaceCssEscape(CSS, () => 'decoy');
  try {
    el.shadowRoot!.querySelector<HTMLElement>('[part="list"]')!.dispatchEvent(
      new frameWindow.KeyboardEvent('keydown', {
        key: 'ArrowDown',
        bubbles: true,
        composed: true,
      }),
    );
    await el.updateComplete;
    await Promise.resolve();

    expect(ownerCalls).to.equal(1);
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('data-run-id')).to.equal(specialId);
  } finally {
    restoreAmbient();
    restoreOwner();
    el.remove();
    iframe.remove();
  }
});

it('falls back to an exact run-id scan when adopted owner CSS escape is missing or throws', async () => {
  const specialId = 'target\"] [data-run-id=\"decoy';
  for (const mode of ['missing', 'throwing'] as const) {
    const { iframe, frameDocument, frameWindow } = createRealmFrame();
    const el = (await fixture(
      html`<lr-subagent-panel
        .runs=${[
          { id: 'start', label: 'Start', status: 'running' as const },
          { id: specialId, label: 'Special', status: 'done' as const },
          { id: 'decoy', label: 'Decoy', status: 'done' as const },
        ]}
      ></lr-subagent-panel>`,
    )) as LyraSubagentPanel;
    el.remove();
    frameDocument.adoptNode(el);
    frameDocument.body.append(el);
    await el.updateComplete;

    let ownerCalls = 0;
    const restoreOwner = replaceCssEscape(
      frameWindow.CSS,
      mode === 'missing'
        ? undefined
        : () => {
            ownerCalls += 1;
            throw new Error('owner CSS escape unavailable');
          },
    );
    const restoreAmbient = replaceCssEscape(CSS, () => 'decoy');
    try {
      el.shadowRoot!.querySelector<HTMLElement>('[part="list"]')!.dispatchEvent(
        new frameWindow.KeyboardEvent('keydown', {
          key: 'ArrowDown',
          bubbles: true,
          composed: true,
        }),
      );
      await el.updateComplete;
      await Promise.resolve();

      expect((el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('data-run-id')).to.equal(specialId);
      expect(ownerCalls).to.equal(mode === 'throwing' ? 1 : 0);
    } finally {
      restoreAmbient();
      restoreOwner();
      el.remove();
      iframe.remove();
    }
  }
});

it('re-points roving tabindex to a surviving row when the focused row disappears from a runs update (regression)', async () => {
  const nested: SubagentRun[] = [
    { id: 'root', label: 'Root', status: 'running' },
    { id: 'child', parentId: 'root', label: 'Child', status: 'running' },
    { id: 'grandchild', parentId: 'child', label: 'Grandchild', status: 'done' },
  ];
  const el = (await fixture(html`<lr-subagent-panel .runs=${nested}></lr-subagent-panel>`)) as LyraSubagentPanel;
  await el.updateComplete;
  const list = el.shadowRoot!.querySelector('[part="list"]') as HTMLElement;

  // Focus the grandchild -- the row about to disappear.
  list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
  await el.updateComplete;
  list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
  await el.updateComplete;
  expect((el.shadowRoot!.querySelector('[data-run-id="grandchild"]') as HTMLElement).getAttribute('tabindex')).to.equal(
    '0',
  );

  // Data shrinks below the roving index: the focused row is removed by a `runs` update.
  el.runs = nested.filter((run) => run.id !== 'grandchild');
  await el.updateComplete;

  expect((el.shadowRoot!.querySelector('[data-run-id="grandchild"]')) == null).to.be.true;
  const tabbable = Array.from(el.shadowRoot!.querySelectorAll('[role="treeitem"]')).filter(
    (row) => row.getAttribute('tabindex') === '0',
  );
  // Exactly one stop remains tabbable -- never zero -- and it's a row that still exists.
  expect(tabbable.length).to.equal(1);
  expect((tabbable[0] as HTMLElement).getAttribute('data-run-id')).to.equal('root');
});

it('tracks roving focus when focus lands directly on a nested action button, bypassing the row (regression)', async () => {
  // Non-bubbling native "focus" only fires the row's own listener when focus lands on the <li>
  // itself. Landing focus directly on a nested run-trigger/cancel/retry button (script .focus(),
  // or Tab-then-click) must still update the tracker -- verified here by checking that a
  // SUBSEQUENT arrow-key press moves relative to the row that actually owns the focused button,
  // not from a stale tracked id.
  const chain: SubagentRun[] = [
    { id: 'root', label: 'Root', status: 'running' },
    { id: 'child', parentId: 'root', label: 'Child', status: 'running' },
    { id: 'grandchild', parentId: 'child', label: 'Grandchild', status: 'running' },
    { id: 'leaf', parentId: 'grandchild', label: 'Leaf', status: 'running' },
  ];
  const el = (await fixture(html`<lr-subagent-panel .runs=${chain}></lr-subagent-panel>`)) as LyraSubagentPanel;
  await el.updateComplete;
  const list = el.shadowRoot!.querySelector('[part="list"]') as HTMLElement;
  const root = el.shadowRoot!.querySelector('[data-run-id="root"]') as HTMLElement;
  const grandchild = el.shadowRoot!.querySelector('[data-run-id="grandchild"]') as HTMLElement;
  const leafCancel = el.shadowRoot!.querySelector('[data-run-id="leaf"] [part="cancel"]') as HTMLButtonElement;

  // Skip the row entirely -- focus the nested cancel button directly, as native Tab can too.
  leafCancel.focus();
  await el.updateComplete;

  list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, composed: true }));
  await el.updateComplete;

  // A correctly-updated tracker moves up from "leaf" (index 3) to "grandchild" (index 2). A
  // tracker still stuck at the default first row ("root", index 0) would instead re-focus root.
  expect(grandchild.getAttribute('tabindex')).to.equal('0');
  expect(el.shadowRoot!.activeElement === grandchild).to.equal(true);
  expect(root.getAttribute('tabindex')).to.equal('-1');
});

it('keeps only the roving row\'s nested run-trigger/cancel/retry buttons in the Tab order', async () => {
  const withActionable: SubagentRun[] = [
    { id: 'active', label: 'Active', status: 'running' },
    { id: 'broken', label: 'Broken', status: 'error' },
  ];
  const el = (await fixture(
    html`<lr-subagent-panel .runs=${withActionable}></lr-subagent-panel>`,
  )) as LyraSubagentPanel;
  await el.updateComplete;

  const tabIndexes = (id: string): number[] => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>(
    `[data-run-id="${id}"] button`,
  )].map((button) => button.tabIndex);
  expect(tabIndexes('active')).to.deep.equal([0, 0]);
  expect(tabIndexes('broken')).to.deep.equal([-1, -1]);
  el.shadowRoot!.querySelector<HTMLElement>('[data-run-id="broken"]')!.focus();
  await el.updateComplete;
  expect(tabIndexes('active')).to.deep.equal([-1, -1]);
  expect(tabIndexes('broken')).to.deep.equal([0, 0]);
});

it('moves to the first child with ArrowRight and to the parent with ArrowLeft, swapped under RTL', async () => {
  const tree: SubagentRun[] = [
    { id: 'root', label: 'Root', status: 'running' },
    { id: 'child', parentId: 'root', label: 'Child', status: 'running' },
  ];
  for (const [dir, forward, back] of [['ltr', 'ArrowRight', 'ArrowLeft'], ['rtl', 'ArrowLeft', 'ArrowRight']] as const) {
    const wrapper = await fixture<HTMLElement>(html`<div dir=${dir}><lr-subagent-panel .runs=${tree}></lr-subagent-panel></div>`);
    const el = wrapper.querySelector('lr-subagent-panel') as LyraSubagentPanel;
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('[part="list"]') as HTMLElement;
    const tabbable = (): string | null => el.shadowRoot!.querySelector('[role="treeitem"][tabindex="0"]')!.getAttribute('data-run-id');
    list.dispatchEvent(new KeyboardEvent('keydown', { key: forward, bubbles: true, composed: true }));
    await el.updateComplete;
    expect(tabbable(), dir).to.equal('child');
    list.dispatchEvent(new KeyboardEvent('keydown', { key: back, bubbles: true, composed: true }));
    await el.updateComplete;
    expect(tabbable(), dir).to.equal('root');
  }
});

it('re-reserves a selection made after mount when it lies past the render cap', async () => {
  const flat: SubagentRun[] = Array.from({ length: 600 }, (_, index) => ({
    id: `run-${index}`,
    label: `Run ${index}`,
    status: 'done' as const,
  }));
  const el = (await fixture(html`<lr-subagent-panel .runs=${flat}></lr-subagent-panel>`)) as LyraSubagentPanel;
  el.selectedRunId = 'run-599';
  await el.updateComplete;
  const selected = el.shadowRoot!.querySelector('[part~="run-selected"]');
  expect(selected?.getAttribute('data-run-id')).to.equal('run-599');
});

it('keeps each row\'s buttons on their own run when the host prepends a run', async () => {
  const el = (await fixture(html`<lr-subagent-panel .runs=${runs}></lr-subagent-panel>`)) as LyraSubagentPanel;
  const before = el.shadowRoot!.querySelector('[data-run-id="review"]');
  el.runs = [{ id: 'new', label: 'New', status: 'running' }, ...runs];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[data-run-id="review"]') === before).to.equal(true);
});

it('caches tree ordering across keydown handling and recomputes it when `runs` changes (regression)', async () => {
  const nested: SubagentRun[] = [
    { id: 'root', label: 'Root', status: 'running' },
    { id: 'child', parentId: 'root', label: 'Child', status: 'running' },
  ];
  const el = (await fixture(html`<lr-subagent-panel .runs=${nested}></lr-subagent-panel>`)) as LyraSubagentPanel;
  await el.updateComplete;

  const instrumented = el as unknown as { ordered(source: readonly SubagentRun[]): unknown };
  const original = instrumented.ordered.bind(el);
  let calls = 0;
  instrumented.ordered = (source) => {
    calls += 1;
    return original(source);
  };

  const list = el.shadowRoot!.querySelector('[part="list"]') as HTMLElement;
  // Several keydowns must reuse the cached ordering rather than recomputing it.
  list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
  await el.updateComplete;
  list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
  await el.updateComplete;
  list.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, composed: true }));
  await el.updateComplete;

  expect(calls, 'ordered() must not be recomputed by keydown handling').to.equal(0);
  // The cached ordering must still be correct across all of that -- Home moved focus back to root.
  expect(
    (el.shadowRoot!.querySelector('[data-run-id="root"]') as HTMLElement).getAttribute('tabindex'),
  ).to.equal('0');

  // Changing `runs` must recompute exactly once and reflect the new tree correctly.
  el.runs = [...nested, { id: 'grandchild', parentId: 'child', label: 'Grandchild', status: 'done' }];
  await el.updateComplete;
  expect(calls).to.equal(1);
  const grandchild = el.shadowRoot!.querySelector('[data-run-id="grandchild"]');
  // A derived primitive, never the node itself: handing chai a live DOM node as actual/expected
  // hangs the whole file in the runner's message serialization.
  expect(grandchild !== null).to.equal(true);
  expect(grandchild!.getAttribute('data-depth')).to.equal('2');
});

it('allows selected and progress states to be rethemed independently', async () => {
  const el = (await fixture(html`
    <lr-subagent-panel
      style="
        --lr-subagent-panel-selected-border-color: rgb(1, 2, 3);
        --lr-subagent-panel-progress-fill: rgb(4, 5, 6);
      "
      selected-run-id="research"
      .runs=${runs}
    ></lr-subagent-panel>
  `)) as LyraSubagentPanel;
  const selected = el.shadowRoot!.querySelector('[part~="run-selected"]') as HTMLElement;
  const fill = el.shadowRoot!.querySelector('[part="progress"] > span') as HTMLElement;
  expect(getComputedStyle(selected).borderTopColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(fill).backgroundColor).to.equal('rgb(4, 5, 6)');
});

it('uses break-word, not anywhere, on label/task text', async () => {
  const el = (await fixture(html`<lr-subagent-panel .runs=${runs}></lr-subagent-panel>`)) as LyraSubagentPanel;
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  const task = el.shadowRoot!.querySelector('[part="task"]') as HTMLElement;
  expect(getComputedStyle(label).overflowWrap).to.equal('break-word');
  expect(getComputedStyle(task).overflowWrap).to.equal('break-word');
});

it('falls back to a generic accessible name for the progressbar when a run has a blank label', async () => {
  const blankLabelRuns: SubagentRun[] = [
    { id: 'blank', label: '', status: 'running', progressRatio: 0.25 },
  ];
  const el = (await fixture(
    html`<lr-subagent-panel .runs=${blankLabelRuns}></lr-subagent-panel>`
  )) as LyraSubagentPanel;
  const progressbar = el.shadowRoot!.querySelector('[part="progress"]')!;
  expect(progressbar.getAttribute('aria-label')).to.equal('Progress');
});

it('reflects size="s" and reduces run-trigger padding without dropping each row\'s own border', async () => {
  const normal = (await fixture(html`<lr-subagent-panel .runs=${runs}></lr-subagent-panel>`)) as LyraSubagentPanel;
  const el = (await fixture(html`<lr-subagent-panel size="s" .runs=${runs}></lr-subagent-panel>`)) as LyraSubagentPanel;
  expect(el.getAttribute('size')).to.equal('s');
  const normalTrigger = normal.shadowRoot!.querySelector('[part="run-trigger"]') as HTMLElement;
  const compactTrigger = el.shadowRoot!.querySelector('[part="run-trigger"]') as HTMLElement;
  const run = el.shadowRoot!.querySelector('[part~="run"]') as HTMLElement;
  expect(
    parseFloat(getComputedStyle(compactTrigger).paddingBlockStart)
  ).to.be.lessThan(parseFloat(getComputedStyle(normalTrigger).paddingBlockStart));
  expect(getComputedStyle(run).borderTopWidth).to.not.equal('0px');
});

it('drops each run row\'s border/radius under frame="plain"', async () => {
  const el = (await fixture(html`<lr-subagent-panel frame="plain" .runs=${runs}></lr-subagent-panel>`)) as LyraSubagentPanel;
  expect(el.getAttribute('frame')).to.equal('plain');
  const run = el.shadowRoot!.querySelector('[part~="run"]') as HTMLElement;
  expect(getComputedStyle(run).borderTopWidth).to.equal('0px');
  expect(getComputedStyle(run).borderRadius).to.equal('0px');
});

describe('run-row chrome theming hooks', () => {
  const runPart = (el: LyraSubagentPanel, selector: string) =>
    el.shadowRoot!.querySelector(selector) as HTMLElement;

  it('repaints each run row through --lr-subagent-panel-bg/-border-color/-radius', async () => {
    const el = (await fixture(html`
      <lr-subagent-panel
        .runs=${runs}
        style="--lr-subagent-panel-bg: rgb(1, 2, 3); --lr-subagent-panel-border-color: rgb(4, 5, 6); --lr-subagent-panel-radius: 11px"
      ></lr-subagent-panel>
    `)) as LyraSubagentPanel;
    const row = getComputedStyle(runPart(el, '[part~="run"]'));
    expect(row.borderTopColor).to.equal('rgb(4, 5, 6)');
    expect(row.borderTopLeftRadius).to.equal('11px');
    expect(getComputedStyle(runPart(el, '[part="run-trigger"]')).backgroundColor).to.equal(
      'rgb(1, 2, 3)',
    );
  });

  it('leaves the run-row paint byte-identical when the hooks are unset', async () => {
    const control = (await fixture(
      html`<lr-subagent-panel .runs=${runs}></lr-subagent-panel>`,
    )) as LyraSubagentPanel;
    const tokened = (await fixture(html`
      <lr-subagent-panel
        .runs=${runs}
        style="--lr-subagent-panel-bg: var(--lr-color-surface); --lr-subagent-panel-border-color: var(--lr-color-border); --lr-subagent-panel-radius: var(--lr-radius)"
      ></lr-subagent-panel>
    `)) as LyraSubagentPanel;
    const unset = getComputedStyle(runPart(control, '[part~="run"]'));
    const explicit = getComputedStyle(runPart(tokened, '[part~="run"]'));
    expect(unset.borderTopColor).to.equal(explicit.borderTopColor);
    expect(unset.borderTopLeftRadius).to.equal(explicit.borderTopLeftRadius);
    expect(unset.borderTopLeftRadius).to.not.equal('0px');
    const unsetFill = getComputedStyle(runPart(control, '[part="run-trigger"]')).backgroundColor;
    expect(unsetFill).to.equal(
      getComputedStyle(runPart(tokened, '[part="run-trigger"]')).backgroundColor,
    );
    expect(unsetFill).to.not.equal('rgba(0, 0, 0, 0)');
  });

  // The resting hook alone cannot retune these controls: hover is the one state whose fill is
  // painted by a different declaration, so a panel retuned to a dark fill would flash the stock
  // light raised surface under the pointer. Both readings below are of the RENDERED result.
  it('paints the hovered run control from --lr-subagent-panel-hover-bg', async () => {
    const el = (await fixture(html`
      <lr-subagent-panel data-lr-theme-scope
        .runs=${runs}
        style="--lr-subagent-panel-bg: rgb(1, 2, 3); --lr-subagent-panel-hover-bg: rgb(7, 8, 9); --lr-transition-fast: 0s"
      ></lr-subagent-panel>
    `)) as LyraSubagentPanel;
    const trigger = runPart(el, '[part="run-trigger"]');
    expect(getComputedStyle(trigger).backgroundColor).to.equal('rgb(1, 2, 3)');
    try {
      await hoverUntilMatched(trigger, 'the run trigger never registered :hover');
      await waitUntil(
        () => getComputedStyle(trigger).backgroundColor === 'rgb(7, 8, 9)',
        'the hovered run trigger never took the hover hook',
      );
      expect(getComputedStyle(trigger).backgroundColor).to.equal('rgb(7, 8, 9)');
    } finally {
      await resetMouse();
    }
  });

  it('keeps the hovered fill on the raised surface token when the hover hook is unset', async () => {
    const el = (await fixture(html`
      <lr-subagent-panel data-lr-theme-scope
        .runs=${runs}
        style="--lr-color-surface-raised: rgb(4, 5, 6); --lr-transition-fast: 0s"
      ></lr-subagent-panel>
    `)) as LyraSubagentPanel;
    const trigger = runPart(el, '[part="run-trigger"]');
    try {
      await hoverUntilMatched(trigger, 'the run trigger never registered :hover');
      await waitUntil(
        () => getComputedStyle(trigger).backgroundColor === 'rgb(4, 5, 6)',
        'the hovered run trigger never fell back to the raised surface token',
      );
      expect(getComputedStyle(trigger).backgroundColor).to.equal('rgb(4, 5, 6)');
    } finally {
      await resetMouse();
    }
  });
});

describe('lr-subagent-panel deprecated --lr-subagent-panel-background/-hover-background aliases', () => {
  const fill = (el: LyraSubagentPanel): string =>
    getComputedStyle(el.shadowRoot!.querySelector('[part="run-trigger"]') as HTMLElement).backgroundColor;

  it('paints the resting fill from --lr-subagent-panel-bg and ignores the retired name', async () => {
    const canonical = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel .runs=${runs} style="--lr-subagent-panel-bg: rgb(1, 2, 3)"></lr-subagent-panel>`);
    const alias = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel .runs=${runs} style="--lr-subagent-panel-background: rgb(1, 2, 3)"></lr-subagent-panel>`);
    const both = await fixture<LyraSubagentPanel>(
      html`<lr-subagent-panel .runs=${runs} style="--lr-subagent-panel-bg: rgb(4, 5, 6); --lr-subagent-panel-background: rgb(1, 2, 3)"></lr-subagent-panel>`,
    );
    expect(fill(canonical)).to.equal('rgb(1, 2, 3)');
    expect(fill(alias)).to.not.equal('rgb(1, 2, 3)');
    expect(fill(both)).to.equal('rgb(4, 5, 6)');
  });

  it('paints the hovered fill from --lr-subagent-panel-hover-bg and ignores the retired name', async () => {
    const expectHovered = async (style: string, expected: string, shouldMatch = true): Promise<void> => {
      const el = await fixture<LyraSubagentPanel>(
        html`<lr-subagent-panel data-lr-theme-scope .runs=${runs} style=${`--lr-transition-fast: 0s; ${style}`}></lr-subagent-panel>`,
      );
      const trigger = el.shadowRoot!.querySelector('[part="run-trigger"]') as HTMLElement;
      try {
        await hoverUntilMatched(trigger, 'the run trigger never registered :hover');
        if (shouldMatch) {
          await waitUntil(
            () => getComputedStyle(trigger).backgroundColor === expected,
            `the hovered run trigger never painted ${expected} for ${style}`,
          );
        } else {
          expect(getComputedStyle(trigger).backgroundColor, `retired token had an effect for ${style}`).to.not.equal(expected);
        }
      } finally {
        await resetMouse();
      }
    };
    await expectHovered('--lr-subagent-panel-hover-bg: rgb(7, 8, 9)', 'rgb(7, 8, 9)');
    await expectHovered('--lr-subagent-panel-hover-background: rgb(7, 8, 9)', 'rgb(7, 8, 9)', false);
    await expectHovered(
      '--lr-subagent-panel-hover-bg: rgb(4, 5, 6); --lr-subagent-panel-hover-background: rgb(7, 8, 9)',
      'rgb(4, 5, 6)',
    );
  });
});

it('requests cancellation through lr-run-cancel and no longer fires the removed lr-cancel alias', async () => {
  const el = (await fixture(html`<lr-subagent-panel .runs=${runs}></lr-subagent-panel>`)) as LyraSubagentPanel;
  const seen: string[] = [];
  for (const name of ['lr-run-cancel', 'lr-cancel']) {
    el.addEventListener(name, (event) => seen.push(`${name}:${(event as CustomEvent<{ runId: string }>).detail.runId}`));
  }
  el.shadowRoot!.querySelector<HTMLButtonElement>('[data-run-id="research"] [part="cancel"]')!.click();
  expect(seen).to.deep.equal(['lr-run-cancel:research']);
});

it('names retry actions from their visible localized labels and keeps the run context in the description', async () => {
  const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel .runs=${runs}></lr-subagent-panel>`);
  const button = el.shadowRoot!.querySelector<HTMLElement>('[data-run-id="review"] [part="retry"]')!;
  expect(button.textContent!.trim()).to.equal('Retry subagent');
  expect(button.getAttribute('aria-description')).to.equal('Retry Reviewer');
  await expectValidAriaRules(button, ['label-content-name-mismatch']);
  expect(accessibleName(button)).to.equal('Retry subagent Reviewer');
  el.strings = { subagentPanelRetry: 'Relancer le sous-agent', subagentPanelRetryRun: 'Relancer {name}' };
  await el.updateComplete;
  expect(button.getAttribute('aria-description')).to.equal('Relancer Reviewer');
  await expectValidAriaRules(button, ['label-content-name-mismatch']);
  expect(accessibleName(button)).to.equal('Relancer le sous-agent Reviewer');
});

it('leaves nested-button activation and unhandled keys to the browser', async () => {
  const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel .runs=${runs}></lr-subagent-panel>`);
  const key = (target: Element, value: string) => {
    const event = new KeyboardEvent('keydown', { key: value, bubbles: true, composed: true, cancelable: true });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const activations: Event[] = [];
  el.addEventListener('lr-run-activate', (event) => activations.push(event));
  const trigger = el.shadowRoot!.querySelector('[data-run-id="research"] [part="run-trigger"]')!;
  expect(key(trigger, 'Enter'), 'the nested button keeps its native activation').to.equal(false);
  expect(key(el.shadowRoot!.querySelector('[data-run-id="research"]')!, 'a')).to.equal(false);
  expect(activations.length).to.equal(0);
  const review = el.shadowRoot!.querySelector<HTMLElement>('[data-run-id="review"]')!;
  review.focus();
  expect(key(review, 'ArrowRight'), 'a leaf claims the child key without moving').to.equal(true);
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === review).to.equal(true);
});

it('roots every run of a parent cycle and keeps a root in place on the parent key', async () => {
  const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel selected-run-id="a" .runs=${[
    { id: 'a', parentId: 'b', label: 'Alpha', status: 'running' },
    { id: 'b', parentId: 'a', label: 'Beta', status: 'done' },
  ]}></lr-subagent-panel>`);
  const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"]')];
  expect(rows.map((row) => [row.dataset['runId'], row.getAttribute('aria-level')])).to.deep.equal([['a', '1'], ['b', '1']]);
  rows[0]!.focus();
  const left = new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, composed: true, cancelable: true });
  rows[0]!.dispatchEvent(left);
  await el.updateComplete;
  expect(left.defaultPrevented).to.equal(true);
  expect(el.shadowRoot!.activeElement === rows[0]).to.equal(true);
});

for (const [action, status] of [['cancel', 'running'], ['retry', 'error']] as const) {
  it(`ignores a rendered ${action} action after its run becomes ineligible during click capture`, async () => {
    const run: SubagentRun = { id: 'test', label: 'Run', status };
    const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel .runs=${[run]}></lr-subagent-panel>`);
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${action}"]`)!;
    const emitted: string[] = [];
    el.addEventListener(`lr-run-${action}`, ({ detail }) => emitted.push(detail.runId));
    el.addEventListener('click', () => {
      el.runs = [{ ...run, status: 'done' }];
    }, { capture: true, once: true });
    button.click();
    await el.updateComplete;
    expect(emitted).to.deep.equal([]);
    expect(el.shadowRoot!.querySelector(`[part="${action}"]`) === null).to.equal(true);
  });
}

describe('subagent panel navigation', () => {
  const navigationRuns = [
    { id: 'writer', parentId: 'research', label: 'Writer', href: '#writer', detail: 'Draft ready' },
    { id: 'research', label: 'Researcher' },
    { id: 'review', label: 'Reviewer', href: '#review', status: 'done' },
  ] satisfies readonly SubagentNavigationRun[];

  it('renders a semantic nested list with optional detail and status', async () => {
    const el = await fixture<LyraSubagentPanel>(html`
      <lr-subagent-panel .runs=${runs} .navigationRuns=${navigationRuns}></lr-subagent-panel>
    `);
    const root = el.shadowRoot!;
    const writer = root.querySelector<HTMLAnchorElement>('a[href="#writer"]');
    expect(writer?.closest('li')?.parentElement?.closest('li')?.textContent).to.contain('Researcher');
    expect(writer?.closest('li')?.textContent).to.contain('Draft ready');
    const review = root.querySelector<HTMLAnchorElement>('a[href="#review"]');
    expect(review?.closest('li')?.textContent).to.contain('Reviewer');
    expect(root.querySelectorAll('[part="status"]')).to.have.length(1);
    expect(root.querySelector('[part="status"]')?.textContent).to.contain('Done');
    expect(root.querySelectorAll('button, [role="tree"], [role="treeitem"], [tabindex]')).to.have.length(0);
    await expect(el).shadowDom.to.be.accessible();
  });

  it('uses native link activation and updates the current page with selection', async () => {
    const el = await fixture<LyraSubagentPanel>(html`
      <lr-subagent-panel selected-run-id="writer" .navigationRuns=${navigationRuns}></lr-subagent-panel>
    `);
    const root = el.shadowRoot!;
    const writer = root.querySelector<HTMLAnchorElement>('a[href="#writer"]')!;
    expect(writer.getAttribute('aria-current')).to.equal('page');
    const before = document.createElement('button');
    before.textContent = 'Previous control';
    el.before(before);
    try {
      await focusByKeyboard(before);
      await sendKeys({ press: 'Tab' });
      expect(root.activeElement === writer).to.equal(true);
      const activated: string[] = [];
      el.addEventListener('lr-run-activate', () => activated.push('run'));
      writer.addEventListener('click', (event) => {
        activated.push('link');
        event.preventDefault();
      }, { once: true });
      await sendKeys({ press: 'Enter' });
      expect(activated).to.deep.equal(['link']);
      expect(el.selectedRunId).to.equal('writer');
      await sendKeys({ press: 'Tab' });
      expect(root.activeElement?.getAttribute('href')).to.equal('#review');
    } finally {
      before.remove();
    }
    el.selectedRunId = 'review';
    await el.updateComplete;
    expect(root.querySelector('a[aria-current="page"]')?.getAttribute('href')).to.equal('#review');
    expect(root.querySelectorAll('[aria-current="page"]')).to.have.length(1);
  });

  it('guards targets and keeps rejected destinations as plain rows', async () => {
    const links: SubagentNavigationRun[] = [
      { id: 'safe', label: 'Read notes', href: '/notes', target: '_blank', rel: 'nofollow Opener' },
      { id: 'unsafe', label: 'Unavailable notes', href: 'javascript:void(0)' },
    ];
    const el = await fixture<LyraSubagentPanel>(html`
      <lr-subagent-panel .navigationRuns=${links}></lr-subagent-panel>
    `);
    const root = el.shadowRoot!;
    const link = root.querySelector<HTMLAnchorElement>('a[href]');
    expect(root.querySelectorAll('a[href]')).to.have.length(1);
    expect(link?.getAttribute('href')).to.equal('/notes');
    expect(link?.target).to.equal('_blank');
    expect(link?.rel.split(/\s+/)).to.have.members(['nofollow', 'noopener', 'noreferrer']);
    expect(root.querySelectorAll('li')).to.have.length(2);
    expect(root.textContent).to.contain('Unavailable notes');
  });

  it('bounds deep navigation input and keeps the selected destination visible', async () => {
    const deep: SubagentNavigationRun[] = Array.from({ length: 600 }, (_, index) => ({
      id: `run-${index}`,
      parentId: index === 0 ? undefined : `run-${index - 1}`,
      label: `Run ${index}`,
      href: `#run-${index}`,
    }));
    const el = await fixture<LyraSubagentPanel>(html`
      <lr-subagent-panel selected-run-id="run-599" .navigationRuns=${deep}></lr-subagent-panel>
    `);
    const root = el.shadowRoot!;
    expect(root.querySelectorAll('li')).to.have.length(500);
    expect(root.querySelector('a[aria-current="page"]')?.getAttribute('href')).to.equal('#run-599');
    expect(root.querySelector('[part="limit"]')?.getAttribute('role')).to.equal('note');
  });

  it('treats an empty navigation array as empty and restores tree activation when set to null', async () => {
    const el = await fixture<LyraSubagentPanel>(html`<lr-subagent-panel .runs=${runs}></lr-subagent-panel>`);
    const root = el.shadowRoot!;
    expect(root.querySelectorAll('[role="treeitem"]')).to.have.length(3);
    el.navigationRuns = [];
    await el.updateComplete;
    expect(root.querySelectorAll('[role="treeitem"], li')).to.have.length(0);
    expect(root.querySelector('lr-empty')).to.exist;

    el.navigationRuns = null;
    await el.updateComplete;
    expect(root.querySelectorAll('[role="treeitem"]')).to.have.length(3);
    const activation = oneEvent(el, 'lr-run-activate');
    root.querySelector<HTMLButtonElement>('[data-run-id="research"] [part="run-trigger"]')!.click();
    expect((await activation).detail).to.deep.equal({ runId: 'research', run: runs[0] });
  });
});

it('marks a current non-link row and renders rich navigation details with a text fallback', async () => {
  const panel = await fixture<LyraSubagentPanel>(html`
    <lr-subagent-panel selected-run-id="summary" .navigationRuns=${[
      { id: 'summary', label: 'Summary', detail: '3 items' },
      { id: 'audit', label: 'Audit', href: '#audit', detail: 'Audit ready' },
    ]} .navigationDetailRenderer=${(run: SubagentNavigationRun) =>
      run.id === 'summary' ? html`<strong>${run.detail}</strong>` : undefined}
    ></lr-subagent-panel>
  `);
  const root = panel.shadowRoot!;
  expect(root.querySelector('[data-run-id="summary"]')?.closest('li')?.getAttribute('aria-current'))
    .to.equal('true');
  expect(root.querySelector('[part="detail"] strong')?.textContent).to.equal('3 items');
  expect(root.querySelector('[data-run-id="audit"] [part="detail"]')?.textContent).to.equal('Audit ready');

  panel.selectedRunId = 'audit';
  await panel.updateComplete;
  expect(root.querySelectorAll('[aria-current]')).to.have.length(1);
  expect(root.querySelector('a[aria-current="page"]')?.getAttribute('href')).to.equal('#audit');
});

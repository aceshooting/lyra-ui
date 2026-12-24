import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-eval-run.js';
import type { LyraEvalRun, EvalExampleResult } from '../../lr-eval-run.js';
import type { Citation, GroundingAssessment } from '../../../ai/types.js';
import type { LyraToolTimeline, ToolTimelineEntry } from '../tool-timeline/tool-timeline.class.js';
import type { LyraToolApprovalDialog } from '../tool-approval-dialog/tool-approval-dialog.class.js';
import type { LyraProgressBar } from '../../overlays/progress/progress-bar.class.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';

// The locale-formatting fixture deliberately retains the unregistered English messages.
expectLocaleFallback('ar-EG', [
  'agentRunStatusDone',
  'evaluationRunExampleLabel',
  'evaluationRunFailedCount',
  'evaluationRunLabel',
  'evaluationRunProgressLabel',
  'evaluationRunProgressSummary',
  'evaluationRunRunningCount',
  'progress',
  'statusError',
  'statusRunning',
]);

const examples: EvalExampleResult[] = [
  {
    id: 'ex-1',
    label: 'Refund policy question',
    status: { kind: 'done' },
    input: { text: 'What is the refund policy?' },
    output: { text: 'Refunds are available within 30 days.' },
    grounding: { supportedClaims: 3, unsupportedClaims: 1, coverage: 0.85, confidence: 0.9 },
  },
  {
    id: 'ex-2',
    status: { kind: 'running' },
    input: { text: 'print("hi")', format: 'code', language: 'python' },
    output: { text: '' },
  },
  {
    id: 'ex-3',
    status: { kind: 'error', message: 'Timed out' },
    input: { text: 'What is 2+2?' },
    output: { text: '' },
  },
];

const toolTrace: ToolTimelineEntry[] = [
  { id: 'call-1', name: 'search', args: { query: 'refund policy' }, status: 'success', result: { hits: 2 } },
];

async function expandExample(el: LyraEvalRun, index = 0): Promise<HTMLElement> {
  const row = el.shadowRoot!.querySelectorAll('[part="example"]')[index] as HTMLElement;
  row.dispatchEvent(new CustomEvent('lr-toggle', {
    bubbles: true,
    composed: true,
    detail: { expanded: true },
  }));
  await el.updateComplete;
  const rendered = row.querySelectorAll('[part="input"], [part="output"], [part="grounding-summary"], [part="tool-trace"]');
  await Promise.all([...rendered].map((element) => customElements.whenDefined(element.localName)));
  return el.shadowRoot!.querySelectorAll('[part="example"]')[index] as HTMLElement;
}

it('registers as lr-eval-run (renamed to match eval-dataset/eval-result siblings)', async () => {
  const el = (await fixture(html`<lr-eval-run></lr-eval-run>`)) as LyraEvalRun;
  expect(el.tagName.toLowerCase()).to.equal('lr-eval-run');
  expect(customElements.get('lr-eval-run')).to.exist;
});

it('registers just the children an opened example uses', async () => {
  const branchTags = ['lr-markdown', 'lr-code-block', 'lr-grounding-summary', 'lr-tool-timeline'];
  const defined = () => branchTags.filter((name) => customElements.get(name) !== undefined);
  expect(defined()).to.deep.equal([]);
  const el = await fixture<LyraEvalRun>(html`<lr-eval-run .examples=${examples}></lr-eval-run>`);
  expect(defined()).to.deep.equal([]);
  await expandExample(el);
  expect(defined()).to.deep.equal(['lr-markdown', 'lr-grounding-summary']);
  await expandExample(el, 1);
  expect(defined()).to.deep.equal(['lr-markdown', 'lr-code-block', 'lr-grounding-summary']);
});

it('defaults to examples=[], total=null, label=""', async () => {
  const el = (await fixture(html`<lr-eval-run></lr-eval-run>`)) as LyraEvalRun;
  expect(el.examples).to.deep.equal([]);
  expect(el.total).to.equal(null);
  expect(el.label).to.equal(undefined);
});

it('defaults a missing runtime example status to idle without losing the run', async () => {
  const el = await fixture<LyraEvalRun>(html`
    <lr-eval-run .examples=${[{ id: 'e1', label: 'Example' }] as never}></lr-eval-run>
  `);

  expect(el.shadowRoot!.querySelectorAll('[part="example"]')).to.have.length(1);
  expect(el.shadowRoot!.querySelector('[part="example-status"]')!.textContent!.trim()).to.equal('Idle');
  expect(el.shadowRoot!.querySelector('[part="progress"]')!.getAttribute('value')).to.equal('0');
});

it('renders an expanded streaming example before its input and output payloads arrive', async () => {
  const el = await fixture<LyraEvalRun>(html`
    <lr-eval-run
      .examples=${[{ id: 'ex-1', label: 'Example 1', status: { kind: 'queued' } }] as unknown as EvalExampleResult[]}
    ></lr-eval-run>
  `);
  const row = await expandExample(el);
  expect((row.querySelector('[part="input"]') as HTMLElement & { content: string }).content).to.equal('');
  expect((row.querySelector('[part="output"]') as HTMLElement & { content: string }).content).to.equal('');
});

it('renders a batch progress bar reflecting completed/total and a completed-of-total summary', async () => {
  const el = (await fixture(
    html`<lr-eval-run .examples=${examples} total="4"></lr-eval-run>`,
  )) as LyraEvalRun;
  const progress = el.shadowRoot!.querySelector('[part="progress"]') as HTMLElement;
  // ex-1 (done) and ex-3 (error) are terminal; ex-2 (running) is not.
  expect(progress.getAttribute('value')).to.equal('2');
  expect(progress.getAttribute('max')).to.equal('4');
  expect(el.shadowRoot!.querySelector('[part="summary"]')!.textContent!.trim()).to.equal(
    '2 of 4 examples complete',
  );
});

it('composes the batch progress bar through its canonical value and naming API only', async () => {
  const el = await fixture<LyraEvalRun>(html`<lr-eval-run .examples=${examples} total="4"></lr-eval-run>`);
  const progress = el.shadowRoot!.querySelector('[part="progress"]') as LyraProgressBar;
  await progress.updateComplete;
  expect(progress.withValue).to.be.true;
  expect(progress.hasAttribute('show-value')).to.be.false;
  expect(progress.hasAttribute('accessible-label')).to.be.false;
  expect(progress.getAttribute('aria-label')).to.equal('Evaluation batch progress');
  expect(progress.shadowRoot!.querySelector('[role="progressbar"]')!.getAttribute('aria-label')).to.equal(
    'Evaluation batch progress',
  );
});

it('never reports an explicit total below the observed example count', async () => {
  const el = (await fixture(
    html`<lr-eval-run .examples=${examples} total="1"></lr-eval-run>`,
  )) as LyraEvalRun;
  const progress = el.shadowRoot!.querySelector('[part="progress"]') as HTMLElement;
  expect(progress.getAttribute('max')).to.equal('3');
  expect(el.shadowRoot!.querySelector('[part="summary"]')!.textContent!.trim()).to.equal(
    '2 of 3 examples complete',
  );
});

it('formats generated example, progress, and status counts with the effective locale', async () => {
  const el = (await fixture(
    html`<lr-eval-run lang="ar-EG" .examples=${examples} total="4"></lr-eval-run>`,
  )) as LyraEvalRun;
  const number = new Intl.NumberFormat('ar-EG');
  expect(el.shadowRoot!.querySelector('[part="summary"]')!.textContent).to.include(number.format(2));
  expect(el.shadowRoot!.querySelector('[part="summary"]')!.textContent).to.include(number.format(4));
  expect(el.shadowRoot!.querySelectorAll('[part="example-label"]')[1]!.textContent).to.include(number.format(2));
  expect([...el.shadowRoot!.querySelectorAll('[part="count"]')].every((node) =>
    node.textContent?.includes(number.format(1)))).to.be.true;
});

it('falls back to examples.length when total is unset', async () => {
  const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
  expect(el.shadowRoot!.querySelector('[part="progress"]')!.getAttribute('max')).to.equal('3');
});

it('shows a running/failed count badge only when that count is nonzero', async () => {
  const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
  const counts = [...el.shadowRoot!.querySelectorAll('[part="count"]')] as HTMLElement[];
  expect(counts.map((c) => c.dataset['kind'])).to.deep.equal(['running', 'error']);
});

it('renders an empty state when examples is []', async () => {
  const el = (await fixture(html`<lr-eval-run></lr-eval-run>`)) as LyraEvalRun;
  expect(el.shadowRoot!.querySelector('[part="empty"]')).to.exist;
  expect((el.shadowRoot!.querySelector('[part="example"]')) == null).to.be.true;
});

it('renders one lr-details[part="example"] per example, carrying data-status', async () => {
  const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
  const rows = [...el.shadowRoot!.querySelectorAll('[part="example"]')] as HTMLElement[];
  expect(rows.length).to.equal(3);
  expect(rows[1]!.dataset['status']).to.equal('running');
});

it('uses the example label when provided, and a localized "Example N" fallback otherwise', async () => {
  const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
  const rows = [...el.shadowRoot!.querySelectorAll('[part="example"]')] as HTMLElement[];
  expect(rows[0]!.querySelector('[part="example-label"]')!.textContent!.trim()).to.equal('Refund policy question');
  expect(rows[1]!.querySelector('[part="example-label"]')!.textContent!.trim()).to.equal('Example 2');
});

it('renders a per-example status badge with the right text', async () => {
  const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
  const rows = [...el.shadowRoot!.querySelectorAll('[part="example"]')] as HTMLElement[];
  expect(rows[0]!.querySelector('[part="example-status"]')!.textContent!.trim()).to.equal('Done');
  expect(rows[1]!.querySelector('[part="example-status"]')!.textContent!.trim()).to.equal('Running');
  expect(rows[2]!.querySelector('[part="example-status"]')!.textContent!.trim()).to.equal('Error');
});

it('renders caller status presentation and counts a custom terminal kind as complete', async () => {
  const custom: EvalExampleResult[] = [{
    id: 'custom',
    status: {
      kind: 'provider-complete',
      label: 'Archived',
      variant: 'success',
      terminal: true,
      message: 'Stored by the provider',
    },
    input: { text: 'input' },
    output: { text: 'output' },
  }];
  const el = await fixture<LyraEvalRun>(html`<lr-eval-run .examples=${custom}></lr-eval-run>`);
  const badge = el.shadowRoot!.querySelector('lr-badge[part="example-status"]') as HTMLElement & { variant: string };
  expect(badge.textContent!.trim()).to.equal('Archived');
  expect(badge.variant).to.equal('success');
  expect(el.shadowRoot!.querySelector('[part="example-status-message"]')!.textContent).to.equal('Stored by the provider');
  expect(el.shadowRoot!.querySelector('[part="progress"]')!.getAttribute('value')).to.equal('1');
});

it('renders plain-text input/output via lr-markdown by default', async () => {
  const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
  const row = await expandExample(el);
  const input = row.querySelector('[part="input"]') as HTMLElement;
  expect(input.tagName.toLowerCase()).to.equal('lr-markdown');
  expect((input as unknown as { content: string }).content).to.equal('What is the refund policy?');
});

it('renders code input/output via lr-code-block when the example requests it, with its language', async () => {
  const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
  const row = await expandExample(el, 1);
  const input = row.querySelector('[part="input"]') as HTMLElement;
  expect(input.tagName.toLowerCase()).to.equal('lr-code-block');
  expect(input.getAttribute('language')).to.equal('python');
});

it('renders no grounding section when the example carries no grounding assessment', async () => {
  const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
  const row = await expandExample(el, 1);
  expect((row.querySelector('[part="grounding-section"]')) == null).to.be.true;
});

it('composes lr-grounding-summary with the example assessment and citations when grounding is present', async () => {
  const citations: Citation[] = [{ id: 'cite-1', sourceId: 'doc-1', label: 'Refund policy doc' }];
  const withCitations: EvalExampleResult[] = [{ ...examples[0]!, citations }];
  const el = (await fixture(html`<lr-eval-run .examples=${withCitations}></lr-eval-run>`)) as LyraEvalRun;
  const row = await expandExample(el);
  const section = row.querySelector('[part="grounding-section"]') as HTMLElement;
  expect((section) != null).to.equal(true);
  const summary = section.querySelector('[part="grounding-summary"]') as HTMLElement;
  expect(summary.tagName.toLowerCase()).to.equal('lr-grounding-summary');
  expect((summary as unknown as { assessment: GroundingAssessment }).assessment).to.deep.equal(examples[0]!.grounding);
  expect((summary as unknown as { citations: Citation[] }).citations).to.deep.equal(citations);
});

it('renders every non-primary status label, including a title-cased fallback for an unrecognized kind', async () => {
  const statusExamples: EvalExampleResult[] = [
    { id: 's-idle', status: { kind: 'idle' }, input: { text: 'a' }, output: { text: '' } },
    { id: 's-wi', status: { kind: 'waiting-input' }, input: { text: 'b' }, output: { text: '' } },
    { id: 's-wa', status: { kind: 'waiting-approval' }, input: { text: 'c' }, output: { text: '' } },
    { id: 's-cancel', status: { kind: 'cancelled' }, input: { text: 'd' }, output: { text: '' } },
    { id: 's-unknown', status: { kind: 'custom_state-x' }, input: { text: 'e' }, output: { text: '' } },
  ];
  const el = (await fixture(html`<lr-eval-run .examples=${statusExamples}></lr-eval-run>`)) as LyraEvalRun;
  const rows = [...el.shadowRoot!.querySelectorAll('[part="example"]')] as HTMLElement[];
  const texts = rows.map((row) => row.querySelector('[part="example-status"]')!.textContent!.trim());
  expect(texts).to.deep.equal([
    'Idle',
    'Waiting for input',
    'Waiting for approval',
    'Cancelled',
    'Custom State X',
  ]);
});

it('falls back to an empty language attribute when a code-formatted example omits its language', async () => {
  const noLanguage: EvalExampleResult[] = [
    { id: 'ex-nolang', status: { kind: 'done' }, input: { text: 'x = 1', format: 'code' }, output: { text: '' } },
  ];
  const el = (await fixture(html`<lr-eval-run .examples=${noLanguage}></lr-eval-run>`)) as LyraEvalRun;
  const row = await expandExample(el);
  const input = row.querySelector('[part="input"]') as HTMLElement;
  expect(input.tagName.toLowerCase()).to.equal('lr-code-block');
  expect(input.getAttribute('language')).to.equal('');
});

it('deletes the id from expandedIds (and reports expanded: false) when an example is collapsed', async () => {
  const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
  const details = el.shadowRoot!.querySelector('[part="example"]') as HTMLElement & { open: boolean };
  details.open = true;
  await el.updateComplete;
  const summary = details.shadowRoot!.querySelector('summary') as HTMLElement;

  const firing = oneEvent(el, 'lr-example-toggle');
  summary.click(); // was open -> collapses
  const event = await firing;
  expect((event as CustomEvent).detail).to.deep.equal({ exampleId: 'ex-1', expanded: false });
});

it('forgets an expanded example id once that example is removed', async () => {
  const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
  await expandExample(el);
  el.examples = examples.slice(1);
  await el.updateComplete;
  el.examples = [examples[0]!];
  await el.updateComplete;
  const restored = el.shadowRoot!.querySelector('[part="example"]') as HTMLElement & { open: boolean };
  expect(restored.open).to.be.false;
});

it('renders no tool-trace section when the example has no toolTrace', async () => {
  const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
  const row = await expandExample(el);
  expect((row.querySelector('[part="tool-trace-section"]')) == null).to.be.true;
});

it('composes lr-tool-timeline with the example entries for the tool-trace section', async () => {
  const withTrace: EvalExampleResult[] = [{ ...examples[0]!, toolTrace }];
  const el = (await fixture(html`<lr-eval-run .examples=${withTrace}></lr-eval-run>`)) as LyraEvalRun;
  const row = await expandExample(el);
  const timeline = row.querySelector('[part="tool-trace"]') as HTMLElement;
  expect(timeline.tagName.toLowerCase()).to.equal('lr-tool-timeline');
  expect((timeline as unknown as { entries: ToolTimelineEntry[] }).entries).to.deep.equal(toolTrace);
});

it('fires lr-example-toggle (not a raw lr-toggle) when an example is expanded', async () => {
  const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
  const details = el.shadowRoot!.querySelector('[part="example"]') as HTMLElement;
  const summary = details.shadowRoot!.querySelector('summary') as HTMLElement;

  const firing = oneEvent(el, 'lr-example-toggle');
  summary.click();
  const event = await firing;
  expect((event as CustomEvent).detail).to.deep.equal({ exampleId: 'ex-1', expanded: true });
});

it('correlates a nested grounding-summary citation selection with its example id via lr-example-citation-select', async () => {
  const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
  const row = await expandExample(el);
  const summary = row.querySelector('[part="grounding-summary"]') as HTMLElement;
  const citation: Citation = { id: 'cite-1', sourceId: 'doc-1', label: 'Refund policy doc' };

  const firing = oneEvent(el, 'lr-example-citation-select');
  summary.dispatchEvent(new CustomEvent('lr-citation-select', { detail: { citation }, bubbles: true, composed: true }));
  const event = await firing;
  expect((event as CustomEvent).detail).to.deep.equal({ exampleId: 'ex-1', citation });
});

it('correlates a nested grounding-summary claim selection with its example id', async () => {
  const claim = {
    id: 'claim-1',
    text: 'Refunds are available.',
    status: 'supported' as const,
    citationIds: ['cite-1'],
  };
  const withClaim: EvalExampleResult[] = [{
    ...examples[0]!,
    grounding: { ...examples[0]!.grounding!, claims: [claim] },
  }];
  const el = await fixture<LyraEvalRun>(html`<lr-eval-run .examples=${withClaim}></lr-eval-run>`);
  const row = await expandExample(el);
  const grounding = row.querySelector('lr-grounding-summary')!;
  const selected = oneEvent(el, 'lr-example-claim-select');
  grounding.dispatchEvent(new CustomEvent('lr-claim-select', {
    bubbles: true,
    composed: true,
    detail: { claim },
  }));

  expect((await selected).detail).to.deep.equal({ exampleId: 'ex-1', claim });
});

it('correlates a nested tool-approval decision with its example id via lr-example-tool-approval-decide-request', async () => {
  const withTrace: EvalExampleResult[] = [{ ...examples[0]!, toolTrace }];
  const el = (await fixture(html`<lr-eval-run .examples=${withTrace}></lr-eval-run>`)) as LyraEvalRun;
  const row = await expandExample(el);
  const timeline = row.querySelector('[part="tool-trace"]') as HTMLElement;

  const firing = oneEvent(el, 'lr-example-tool-approval-decide-request');
  timeline.dispatchEvent(
    new CustomEvent('lr-tool-approval-decide-request', {
      detail: { invocationId: 'call-1', approved: true, args: { query: 'refund policy' } },
      bubbles: true,
      composed: true,
    }),
  );
  const event = await firing;
  expect((event as CustomEvent).detail).to.deep.equal({
    exampleId: 'ex-1',
    invocationId: 'call-1',
    approved: true,
    args: { query: 'refund policy' },
  });
});

it('contains nested lifecycle/tool events and correlates the second example at its boundary', async () => {
  const withTwoTraces: EvalExampleResult[] = [
    { ...examples[0]!, toolTrace },
    { ...examples[1]!, toolTrace: [{ ...toolTrace[0]!, id: 'call-2', sourceKey: 'run-b' }] },
  ];
  const el = await fixture<LyraEvalRun>(html`
    <lr-eval-run .examples=${withTwoTraces}></lr-eval-run>
  `);
  let rawShows = 0;
  let rawActivations = 0;
  let rawRenderErrors = 0;
  el.addEventListener('lr-show', () => rawShows++);
  el.addEventListener('lr-tool-activate', () => rawActivations++);
  el.addEventListener('lr-tool-render-error', () => rawRenderErrors++);
  const second = await expandExample(el, 1);
  expect(rawShows).to.equal(0);
  const timeline = second.querySelector('lr-tool-timeline')!;

  const activated = oneEvent(el, 'lr-example-tool-activate');
  timeline.dispatchEvent(new CustomEvent('lr-tool-activate', {
    bubbles: true,
    composed: true,
    detail: { invocationId: 'call-2', sourceKey: 'run-b' },
  }));
  expect((await activated).detail).to.deep.equal({
    exampleId: 'ex-2',
    invocationId: 'call-2',
    sourceKey: 'run-b',
  });

  const failed = oneEvent(el, 'lr-example-tool-render-error');
  timeline.dispatchEvent(new CustomEvent('lr-tool-render-error', {
    bubbles: true,
    composed: true,
    detail: { invocationId: 'call-2', sourceKey: 'run-b', toolName: 'search', error: 'failed' },
  }));
  expect((await failed).detail).to.deep.equal({
    exampleId: 'ex-2',
    invocationId: 'call-2',
    sourceKey: 'run-b',
    toolName: 'search',
    error: 'failed',
  });
  expect([rawActivations, rawRenderErrors]).to.deep.equal([0, 0]);
});

it('contains raw lr-code-block events at the example boundary, including a collapse lr-toggle that must not be mistaken for the details disclosure', async () => {
  const el = await fixture<LyraEvalRun>(html`<lr-eval-run .examples=${examples}></lr-eval-run>`);
  const row = await expandExample(el, 1); // ex-2, format: 'code'
  const codeBlock = row.querySelector('[part="input"]') as HTMLElement;
  expect(codeBlock.tagName.toLowerCase()).to.equal('lr-code-block');

  const leaked: string[] = [];
  for (const type of ['lr-copy', 'lr-error', 'lr-copy-error', 'lr-load', 'lr-toggle-request', 'lr-line-activate', 'lr-text-select']) {
    el.addEventListener(type, () => leaked.push(type));
  }
  let toggles = 0;
  el.addEventListener('lr-example-toggle', () => toggles++);

  codeBlock.dispatchEvent(new CustomEvent('lr-copy', { bubbles: true, composed: true, detail: { ok: true, text: 'print("hi")' } }));
  codeBlock.dispatchEvent(new CustomEvent('lr-error', { bubbles: true, composed: true, detail: null }));
  codeBlock.dispatchEvent(new CustomEvent('lr-copy-error', { bubbles: true, composed: true, detail: { ok: false } }));
  codeBlock.dispatchEvent(new CustomEvent('lr-load', { bubbles: true, composed: true, detail: { highlighted: true } }));
  codeBlock.dispatchEvent(new CustomEvent('lr-toggle-request', { bubbles: true, composed: true, detail: { expanded: false } }));
  codeBlock.dispatchEvent(new CustomEvent('lr-line-activate', { bubbles: true, composed: true, detail: { line: 1 } }));
  codeBlock.dispatchEvent(new CustomEvent('lr-text-select', { bubbles: true, composed: true, detail: { text: 'hi', anchor: null, rects: [] } }));
  // lr-code-block's own internal collapse toggle shares its event name with lr-details' disclosure
  // toggle -- unstopped, it bubbles straight into the ancestor <lr-details>'s own @lr-toggle handler
  // and gets misread as the example collapsing because both nested events now carry `expanded`.
  codeBlock.dispatchEvent(new CustomEvent('lr-toggle', { bubbles: true, composed: true, detail: { expanded: false } }));
  await el.updateComplete;

  expect(leaked).to.deep.equal([]);
  expect(toggles).to.equal(0);
  expect(row.querySelector('[part="input"]')).to.not.equal(null); // example is still expanded
});

it('contains raw lr-markdown events at the example boundary', async () => {
  const el = await fixture<LyraEvalRun>(html`<lr-eval-run .examples=${examples}></lr-eval-run>`);
  const row = await expandExample(el); // ex-1, default (markdown) format
  const markdown = row.querySelector('[part="input"]') as HTMLElement;
  expect(markdown.tagName.toLowerCase()).to.equal('lr-markdown');

  const leaked: string[] = [];
  for (const type of ['lr-render-error', 'lr-highlight-activate', 'lr-text-select', 'lr-anchor-result']) {
    el.addEventListener(type, () => leaked.push(type));
  }
  markdown.dispatchEvent(new CustomEvent('lr-render-error', { bubbles: true, composed: true, detail: { error: new Error('boom') } }));
  markdown.dispatchEvent(new CustomEvent('lr-highlight-activate', { bubbles: true, composed: true, detail: { highlightId: 'h1' } }));
  markdown.dispatchEvent(new CustomEvent('lr-text-select', { bubbles: true, composed: true, detail: { text: 'x', anchor: null, rects: [] } }));
  markdown.dispatchEvent(new CustomEvent('lr-anchor-result', { bubbles: true, composed: true, detail: { anchor: null, found: false } }));

  expect(leaked).to.deep.equal([]);
});

it('keeps the real nested approval pending when the correlated wrapper decision is vetoed', async () => {
  const pendingTrace: ToolTimelineEntry[] = [
    {
      id: 'call-pending',
      name: 'search',
      args: { query: 'refund policy' },
      status: 'pending',
      needsApproval: true,
    },
  ];
  const withTrace: EvalExampleResult[] = [{ ...examples[0]!, toolTrace: pendingTrace }];
  const el = (await fixture(html`<lr-eval-run .examples=${withTrace}></lr-eval-run>`)) as LyraEvalRun;
  const row = await expandExample(el);
  const timeline = row.querySelector<LyraToolTimeline>('[part="tool-trace"]')!;
  const chip = timeline.shadowRoot!.querySelector('lr-tool-call-chip')!;

  chip.dispatchEvent(new CustomEvent('lr-tool-call-chip-select', { bubbles: true, composed: true }));
  await timeline.updateComplete;
  const dialog = timeline.shadowRoot!.querySelector<LyraToolApprovalDialog>('lr-tool-approval-dialog')!;
  await customElements.whenDefined('lr-tool-approval-dialog');
  await dialog.updateComplete;
  expect(dialog.open).to.be.true;

  let wrapperCancelable = false;
  el.addEventListener('lr-example-tool-approval-decide-request', (event) => {
    wrapperCancelable = event.cancelable;
    event.preventDefault();
  }, { once: true });
  dialog.shadowRoot!.querySelector<HTMLElement>('[part="approve-button"]')!.click();
  await dialog.updateComplete;

  expect(wrapperCancelable).to.be.true;
  expect(dialog.open).to.be.true;
  expect(dialog.pendingAction).to.equal('approve');
});

it('settles a vetoed nested approval through finalizePendingApproval/revertPendingApproval(exampleId)', async () => {
  const pendingTrace: ToolTimelineEntry[] = [
    { id: 'call-pending', name: 'search', args: { query: 'refund policy' }, status: 'pending', needsApproval: true },
  ];
  const withTrace: EvalExampleResult[] = [{ ...examples[0]!, toolTrace: pendingTrace }];
  const el = (await fixture(html`<lr-eval-run .examples=${withTrace}></lr-eval-run>`)) as LyraEvalRun;
  const row = await expandExample(el);
  const timeline = row.querySelector<LyraToolTimeline>('[part="tool-trace"]')!;
  timeline.shadowRoot!.querySelector('lr-tool-call-chip')!
    .dispatchEvent(new CustomEvent('lr-tool-call-chip-select', { bubbles: true, composed: true }));
  await timeline.updateComplete;
  const dialog = timeline.shadowRoot!.querySelector<LyraToolApprovalDialog>('lr-tool-approval-dialog')!;
  await customElements.whenDefined('lr-tool-approval-dialog');
  await dialog.updateComplete;
  el.addEventListener('lr-example-tool-approval-decide-request', (event) => event.preventDefault());
  dialog.shadowRoot!.querySelector<HTMLElement>('[part="approve-button"]')!.click();
  await dialog.updateComplete;
  expect(dialog.pendingAction).to.equal('approve');

  el.revertPendingApproval('missing');
  expect(dialog.pendingAction).to.equal('approve');
  el.revertPendingApproval('ex-1');
  await timeline.updateComplete;
  await dialog.updateComplete;
  expect(dialog.pendingAction).to.equal(null);
  expect(dialog.open).to.be.true;

  dialog.shadowRoot!.querySelector<HTMLElement>('[part="approve-button"]')!.click();
  await dialog.updateComplete;
  el.finalizePendingApproval('ex-1');
  await timeline.updateComplete;
  await dialog.updateComplete;
  expect(dialog.open).to.be.false;
});

it('keeps every example of a large batch whose tool traces would exhaust a per-field budget', async function () {
  // Allow the same WebKit render time as the 500-row ceiling fixture below.
  this.timeout(30_000);
  const traced = (index: number): EvalExampleResult => ({
    id: `ex-${index}`,
    status: { kind: 'done' },
    input: { text: `in ${index}` },
    output: { text: `out ${index}` },
    toolTrace: Array.from({ length: 20 }, (_, call) => ({
      id: `call-${index}-${call}`,
      name: 'search',
      status: 'success' as const,
      args: { a: 1, b: 2, c: 3, d: 4 },
      result: call === 0 ? new URL('https://example.test/') : { hits: call },
    })),
  });
  const batch = Array.from({ length: 400 }, (_, index) => traced(index));
  const el = await fixture<LyraEvalRun>(html`<lr-eval-run .examples=${batch}></lr-eval-run>`);
  expect(el.shadowRoot!.querySelectorAll('[part="example"]')).to.have.lengthOf(400);
  expect(el.shadowRoot!.querySelector('[part="summary"]')!.textContent).to.equal('400 of 400 examples complete');
});

it('keeps an example row on its own example when the host prepends another', async () => {
  const el = await fixture<LyraEvalRun>(html`<lr-eval-run .examples=${examples}></lr-eval-run>`);
  const before = el.shadowRoot!.querySelectorAll('[part="example"]')[1]!;
  el.examples = [{ id: 'ex-new', status: { kind: 'idle' }, input: { text: 'n' }, output: { text: '' } }, ...examples];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="example"]')[2] === before).to.be.true;
});

describe('status-change announcements', () => {
  async function getLiveRegionText(el: LyraEvalRun): Promise<string> {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return el.shadowRoot!.querySelector('lr-live-region')!.shadowRoot!.querySelector('[part="region"]')!
      .textContent!;
  }

  it('never announces on first sight (mount)', async () => {
    const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
    expect(await getLiveRegionText(el)).to.equal('');
  });

  it('announces an example completing (running -> done), politely', async () => {
    const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
    el.examples = examples.map((ex) => (ex.id === 'ex-2' ? { ...ex, status: { kind: 'done' as const } } : ex));
    await el.updateComplete;
    expect(await getLiveRegionText(el)).to.equal('Example 2 completed');
  });

  it('announces an example failing (running -> error), assertively', async () => {
    const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
    expect(document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`) !== null).to.equal(true);
    el.examples = examples.map((ex) => (ex.id === 'ex-2' ? { ...ex, status: { kind: 'error' as const } } : ex));
    await el.updateComplete;
    expect(sinkTexts('assertive')).to.deep.equal(['Example 2 failed']);
    expect(sinkTexts('polite')).to.deep.equal([]);
    expect(await getLiveRegionText(el)).to.equal('Example 2 failed');
  });

  it('announces an example starting (idle -> running), politely', async () => {
    const startingExamples = examples.map((ex) => (ex.id === 'ex-2' ? { ...ex, status: { kind: 'idle' as const } } : ex));
    const el = (await fixture(html`<lr-eval-run .examples=${startingExamples}></lr-eval-run>`)) as LyraEvalRun;
    el.examples = examples; // ex-2 idle -> running
    await el.updateComplete;
    expect(sinkTexts('polite')).to.deep.equal(['Example 2 started']);
    expect(sinkTexts('assertive')).to.deep.equal([]);
    expect(await getLiveRegionText(el)).to.equal('Example 2 started');
  });

  it('announces an example being cancelled (running -> cancelled), politely', async () => {
    const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
    el.examples = examples.map((ex) => (ex.id === 'ex-2' ? { ...ex, status: { kind: 'cancelled' as const } } : ex));
    await el.updateComplete;
    expect(await getLiveRegionText(el)).to.equal('Example 2 cancelled');
  });

  it('announces an example needing input (running -> waiting-input), politely', async () => {
    const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
    el.examples = examples.map((ex) => (ex.id === 'ex-2' ? { ...ex, status: { kind: 'waiting-input' as const } } : ex));
    await el.updateComplete;
    expect(await getLiveRegionText(el)).to.equal('Example 2 needs input');
  });

  it('announces an example needing approval (running -> waiting-approval), politely', async () => {
    const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
    el.examples = examples.map((ex) => (ex.id === 'ex-2' ? { ...ex, status: { kind: 'waiting-approval' as const } } : ex));
    await el.updateComplete;
    expect(await getLiveRegionText(el)).to.equal('Example 2 needs approval');
  });

  it('announces an example being queued (running -> queued) by its localized status name, politely', async () => {
    const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
    el.examples = examples.map((ex) => (ex.id === 'ex-2' ? { ...ex, status: { kind: 'queued' as const } } : ex));
    await el.updateComplete;
    expect(sinkTexts('polite')).to.deep.equal(['Example 2: Queued']);
    expect(sinkTexts('assertive')).to.deep.equal([]);
    expect(await getLiveRegionText(el)).to.equal('Example 2: Queued');
  });

  it('announces an example collecting context (running -> collecting), politely', async () => {
    const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
    el.examples = examples.map((ex) => (ex.id === 'ex-2' ? { ...ex, status: { kind: 'collecting' as const } } : ex));
    await el.updateComplete;
    expect(await getLiveRegionText(el)).to.equal('Example 2: Collecting context');
  });

  it('announces an application-defined status with its own label', async () => {
    const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
    el.examples = examples.map((ex) =>
      ex.id === 'ex-2' ? { ...ex, status: { kind: 'retrying', label: 'Retrying after rate limit' } } : ex,
    );
    await el.updateComplete;
    expect(await getLiveRegionText(el)).to.equal('Example 2: Retrying after rate limit');
  });

  it('localizes the queued announcement through the shared status strings', async () => {
    const el = (await fixture(
      html`<lr-eval-run .examples=${examples} .strings=${{ agentRunStatusQueued: 'En file', taskListStepIncompleteAnnounce: '{label} : {status}' }}></lr-eval-run>`,
    )) as LyraEvalRun;
    el.examples = examples.map((ex) => (ex.id === 'ex-2' ? { ...ex, status: { kind: 'queued' as const } } : ex));
    await el.updateComplete;
    expect(await getLiveRegionText(el)).to.equal('Example 2 : En file');
  });

  it('does not announce a transition to idle (a no-op status, unlike the other terminal/waiting kinds)', async () => {
    const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
    el.examples = examples.map((ex) => (ex.id === 'ex-2' ? { ...ex, status: { kind: 'idle' as const } } : ex));
    await el.updateComplete;
    expect(await getLiveRegionText(el)).to.equal('');
  });

  it('pre-mounts both sinks and keeps polite and assertive notices intact across mixed batches', async () => {
    const batch: EvalExampleResult[] = [
      { id: 'ex-1', label: 'First', status: { kind: 'running' }, input: { text: 'a' }, output: { text: '' } },
      { id: 'ex-2', label: 'Second', status: { kind: 'running' }, input: { text: 'b' }, output: { text: '' } },
    ];
    const el = await fixture<LyraEvalRun>(html`<lr-eval-run .examples=${batch}></lr-eval-run>`);
    expect(document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`) !== null).to.equal(true);
    expect(document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`) !== null).to.equal(true);

    el.examples = [
      { ...batch[0]!, status: { kind: 'error' } },
      { ...batch[1]!, status: { kind: 'done' } },
    ];
    await el.updateComplete;
    expect(sinkTexts('assertive')).to.deep.equal(['First failed']);
    expect(sinkTexts('polite')).to.deep.equal(['Second completed']);

    el.examples = [
      { ...batch[0]!, status: { kind: 'done' } },
      { ...batch[1]!, status: { kind: 'error' } },
    ];
    await el.updateComplete;
    expect(sinkTexts('assertive')).to.deep.equal(['First failed', 'Second failed']);
    expect(sinkTexts('polite')).to.deep.equal(['Second completed', 'First completed']);
  });

  it('routes polite and assertive announcements to the adopted document', async () => {
    const batch: EvalExampleResult[] = [
      { id: 'ex-1', label: 'First', status: { kind: 'running' }, input: { text: 'a' }, output: { text: '' } },
      { id: 'ex-2', label: 'Second', status: { kind: 'running' }, input: { text: 'b' }, output: { text: '' } },
    ];
    const el = await fixture<LyraEvalRun>(html`<lr-eval-run .examples=${batch}></lr-eval-run>`);
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const destination = frame.contentDocument!;
    try {
      destination.body.append(destination.adoptNode(el));
      await el.updateComplete;
      el.examples = [
        { ...batch[0]!, status: { kind: 'error' } },
        { ...batch[1]!, status: { kind: 'done' } },
      ];
      await el.updateComplete;
      expect(sinkTexts('assertive', destination)).to.deep.equal(['First failed']);
      expect(sinkTexts('polite', destination)).to.deep.equal(['Second completed']);
      expect(sinkTexts('assertive', document)).to.deep.equal([]);
      expect(sinkTexts('polite', document)).to.deep.equal([]);
    } finally {
      document.adoptNode(el);
      el.remove();
      frame.remove();
    }
  });
});

it('localizes built-in strings via .strings while an unregistered key still renders its English default', async () => {
  const el = (await fixture(
    html`<lr-eval-run .examples=${examples} .strings=${{ evaluationRunGroundingHeading: 'Ancrage' }}></lr-eval-run>`,
  )) as LyraEvalRun;
  const details = await expandExample(el);
  const heading = details.querySelector('[part="grounding-section"] [part="section-heading"]');
  expect(heading!.textContent!.trim()).to.equal('Ancrage');
});

it('mirrors correctly and stays within a 320px allocation (RTL + narrow-container coverage)', async () => {
  const container = document.createElement('div');
  container.setAttribute('dir', 'rtl');
  container.style.inlineSize = '320px';
  const el = (await fixture(
    html`<lr-eval-run .examples=${examples} total="4"></lr-eval-run>`,
    { parentNode: container },
  )) as LyraEvalRun;
  await el.updateComplete;
  expect((el as unknown as HTMLElement).getBoundingClientRect().width).to.be.at.most(320);
  expect(el.shadowRoot!.querySelector('[part="summary"]')!.textContent!.trim()).to.equal(
    '2 of 4 examples complete',
  );
});

it('is accessible with no examples', async () => {
  const el = await fixture(html`<lr-eval-run></lr-eval-run>`);
  await expect(el).to.be.accessible();
});

it('is accessible with populated, expanded examples including grounding and a tool trace', async () => {
  const populated: EvalExampleResult[] = [
    {
      ...examples[0]!,
      toolTrace,
      citations: [{ id: 'cite-1', sourceId: 'doc-1', label: 'Refund policy doc' }],
      grounding: { ...examples[0]!.grounding!, warnings: ['Check pricing claim'] },
    },
    examples[1]!,
    examples[2]!,
  ];
  const el = (await fixture(html`<lr-eval-run .examples=${populated}></lr-eval-run>`)) as LyraEvalRun;
  await expandExample(el);
  expect(el.shadowRoot!.querySelector('[part="grounding-summary"]')).to.exist;
  expect(el.shadowRoot!.querySelector('[part="tool-trace"]')).to.exist;
  await expect(el).to.be.accessible();
});

it('localizes queued and collecting statuses with the existing agent status keys', async () => {
  const el = (await fixture(html`
    <lr-eval-run
      .strings=${{
        agentRunStatusQueued: 'Dans la file',
        agentRunStatusCollecting: 'Collecte',
      }}
      .examples=${[
        { ...examples[0], status: { kind: 'queued' } },
        { ...examples[1], status: { kind: 'collecting' } },
      ]}
    ></lr-eval-run>
  `)) as LyraEvalRun;
  const labels = [...el.shadowRoot!.querySelectorAll('[part="example-status"]')].map((node) => node.textContent!.trim());
  expect(labels).to.deep.equal(['Dans la file', 'Collecte']);
});

it('does not mount heavy example bodies until their disclosure opens', async () => {
  const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
  expect(el.shadowRoot!.querySelectorAll('lr-markdown').length).to.equal(0);
  const first = el.shadowRoot!.querySelector('[part="example"]') as HTMLElement & { open: boolean };
  first.open = true;
  first.dispatchEvent(new CustomEvent('lr-toggle', { bubbles: true, composed: true, detail: { expanded: true } }));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('lr-markdown').length).to.equal(2);
});

it('normalizes duplicate example ids first-wins before progress and disclosures', async () => {
  const el = await fixture<LyraEvalRun>(html`
    <lr-eval-run .examples=${[
      { id: 'same', label: 'First example', status: { kind: 'done' }, input: { text: 'first' }, output: { text: 'first' } },
      { id: 'same', label: 'Later example', status: { kind: 'error' }, input: { text: 'later' }, output: { text: 'later' } },
    ]}></lr-eval-run>
  `);
  const rows = el.shadowRoot!.querySelectorAll('[part="example"]');
  expect(rows).to.have.length(1);
  expect(rows[0]!.textContent).to.contain('First example');
  expect(rows[0]!.textContent).not.to.contain('Later example');
});

it('caps rendered example rows at the render ceiling and shows a localized limit notice', async function () {
  // Rendering the full 500-row ceiling takes about 5 s in WebKit, close to the 6 s default.
  this.timeout(30_000);
  const many: EvalExampleResult[] = Array.from({ length: 600 }, (_, index) => ({
    id: `ex-${index}`,
    status: { kind: 'done' as const },
    input: { text: `in ${index}` },
    output: { text: `out ${index}` },
  }));
  const el = (await fixture(html`<lr-eval-run .examples=${many}></lr-eval-run>`)) as LyraEvalRun;
  const rows = el.shadowRoot!.querySelectorAll('[part="example"]');
  expect(rows).to.have.lengthOf(500);
  expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal(
    'Only the first 500 examples are shown.',
  );
  // The batch progress summary still counts every example, not just the rendered subset.
  expect(el.shadowRoot!.querySelector('[part="summary"]')?.textContent).to.equal('600 of 600 examples complete');
});

it('renders no limit notice when examples stays within the render ceiling', async () => {
  const el = (await fixture(html`<lr-eval-run .examples=${examples}></lr-eval-run>`)) as LyraEvalRun;
  expect((el.shadowRoot!.querySelector('[part="limit"]')) == null).to.be.true;
});

it('renders its example section headings at heading-level, and none as plain text', async () => {
  const el = await fixture<LyraEvalRun>(html`<lr-eval-run heading-level="3" .examples=${examples}></lr-eval-run>`);
  const row = await expandExample(el);
  const levels = (): (string | null)[] => [...row.querySelectorAll('[part="section-heading"]')].map((node) => node.getAttribute('aria-level'));
  expect(levels().every((level) => level === '3')).to.equal(true);
  el.headingLevel = 'none';
  await el.updateComplete;
  expect(levels().every((level) => level === null)).to.equal(true);
});

it('keeps an explicitly empty label verbatim instead of falling back to the default', async () => {
  const el = await fixture<LyraEvalRun>(html`<lr-eval-run label=""></lr-eval-run>`);
  expect(el.shadowRoot!.querySelector('[part="header-label"]')!.textContent).to.equal('');
});

it('lets a non-empty host aria-label own the run region name and role', async () => {
  const el = await fixture<LyraEvalRun>(html`<lr-eval-run aria-label="Nightly evaluation" .examples=${examples}></lr-eval-run>`);
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.hasAttribute('role')).to.equal(false);
  expect(base.hasAttribute('aria-label')).to.equal(false);
  expect(el.shadowRoot!.querySelectorAll('[part~="example"]').length).to.be.greaterThan(0);
});

describe('lr-eval-run remediation (evals batch)', () => {
  it('does not throw from the approval helpers on an element that has not rendered', () => {
    const el = document.createElement('lr-eval-run') as LyraEvalRun;
    expect(() => el.finalizePendingApproval('x')).to.not.throw();
    expect(() => el.revertPendingApproval('x')).to.not.throw();
  });

  it('renders an application-defined status kind that collides with an Object.prototype name as neutral', async () => {
    const el = await fixture<LyraEvalRun>(html`<lr-eval-run .examples=${[
      { id: 'e1', label: 'One', input: 'in', status: { kind: 'constructor' } },
    ]}></lr-eval-run>`);
    expect(el.shadowRoot!.querySelector('[part="example-status"]')!.getAttribute('variant')).to.equal('neutral');
  });

  it('ignores non-array toolTrace and prevents re-entrant tool approval decisions', async () => {
    const el = await fixture<LyraEvalRun>(html`<lr-eval-run .examples=${[
      {
        id: 'e1',
        label: 'One',
        status: { kind: 'done' },
        input: { text: 'in' },
        output: { text: 'out' },
        toolTrace: 'not-an-array',
      },
      {
        id: 'e2',
        label: 'Two',
        status: { kind: 'waiting-approval' },
        input: { text: 'in' },
        output: { text: 'out' },
        toolTrace: [{ invocationId: 'inv-1', name: 'run', status: 'waiting-approval' }],
      },
    ] as unknown as EvalExampleResult[]}></lr-eval-run>`);
    const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="example"]')];
    rows[0]!.dispatchEvent(new CustomEvent('lr-toggle', { bubbles: true, composed: true, detail: { expanded: true } }));
    rows[1]!.dispatchEvent(new CustomEvent('lr-toggle', { bubbles: true, composed: true, detail: { expanded: true } }));
    await el.updateComplete;
    expect(rows[0]!.querySelector('[part="tool-trace"]') === null).to.equal(true);

    const timeline = rows[1]!.querySelector('[part="tool-trace"]')!;
    let reentrantPrevented = false;
    let leakedNested = 0;
    el.addEventListener('lr-tool-approval-decide-request', () => leakedNested++);
    el.addEventListener('lr-example-tool-approval-decide-request', () => {
      const nested = new CustomEvent('lr-tool-approval-decide-request', {
        bubbles: true, composed: true, cancelable: true, detail: { invocationId: 'inv-1', approved: true },
      });
      timeline.dispatchEvent(nested);
      reentrantPrevented = nested.defaultPrevented;
    }, { once: true });
    timeline.dispatchEvent(new CustomEvent('lr-tool-approval-decide-request', {
      bubbles: true, composed: true, cancelable: true, detail: { invocationId: 'inv-1', approved: true },
    }));
    expect(reentrantPrevented).to.equal(true);
    expect(leakedNested).to.equal(0);
  });

  it('tolerates throwing getters and revoked Proxies on identity-retained rows without crashing', async () => {
    const revokedRow = Proxy.revocable(
      { id: 'revoked', status: { kind: 'done' }, input: { text: 'x' }, output: { text: 'y' } },
      {},
    );
    revokedRow.revoke();
    const revokedLater = Proxy.revocable(
      { id: 'later', label: 'Later', status: { kind: 'running' as const }, input: { text: 'a' }, output: { text: 'b' } },
      {},
    );
    const revokedStatus = Proxy.revocable({ kind: 'done' }, {});
    revokedStatus.revoke();
    const revokedTrace = Proxy.revocable([{ id: 'c1', name: 'run', status: 'success' }], {});
    revokedTrace.revoke();
    const revokedGrounding = Proxy.revocable({ supportedClaims: 1, unsupportedClaims: 0, coverage: 1, confidence: 1 }, {});
    revokedGrounding.revoke();
    const hostileRow: Record<string, unknown> = { id: 'hostile' };
    for (const key of ['label', 'status', 'input', 'output', 'grounding', 'citations', 'toolTrace']) {
      Object.defineProperty(hostileRow, key, {
        enumerable: true,
        get() {
          throw new Error(`hostile ${key}`);
        },
      });
    }
    const revokedFieldsRow = {
      id: 'revoked-fields',
      status: revokedStatus.proxy,
      input: revokedStatus.proxy,
      output: revokedStatus.proxy,
      grounding: revokedGrounding.proxy,
      citations: revokedTrace.proxy,
      toolTrace: revokedTrace.proxy,
    };
    const goodRow: EvalExampleResult = {
      id: 'good',
      label: 'Good row',
      status: { kind: 'done' },
      input: { text: 'ok' },
      output: { text: 'done' },
    };

    const el = await fixture<LyraEvalRun>(html`<lr-eval-run
      .examples=${[revokedRow.proxy, revokedLater.proxy, hostileRow, revokedFieldsRow, goodRow] as unknown as EvalExampleResult[]}
    ></lr-eval-run>`);
    expect(el.shadowRoot!.querySelectorAll('[part="example"]').length).to.equal(4);

    // Expanding hostile and revoked-field rows must render safely without throwing.
    await expandExample(el, 1);
    await expandExample(el, 2);
    expect(el.shadowRoot!.querySelectorAll('[part="tool-trace"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="grounding-summary"]').length).to.equal(0);

    // Revoking a previously valid row before a later render must also fail safe.
    revokedLater.revoke();
    el.label = 'Updated run';
    await el.updateComplete;
    const labels = [...el.shadowRoot!.querySelectorAll('[part="example-label"]')].map((node) => node.textContent!.trim());
    expect(labels).to.include('Good row');
  });
});

it('shows an example without its tool trace when the trace cannot be measured', async () => {
  const unreadable = new Proxy([...toolTrace], {
    get(target, key, receiver) {
      if (key === 'length') throw new Error('Unreadable');
      return Reflect.get(target, key, receiver) as unknown;
    },
  });
  const el = await fixture<LyraEvalRun>(html`<lr-eval-run .examples=${[{ ...examples[0]!, toolTrace: unreadable }]}></lr-eval-run>`);
  const row = await expandExample(el);
  expect(row.querySelector('[part="tool-trace-section"]') === null).to.equal(true);
  expect(row.querySelector('[part="input"]') !== null).to.equal(true);
});

it('reads a plain status name, custom status flags and non-text content', async () => {
  const el = await fixture<LyraEvalRun>(html`<lr-eval-run .examples=${[
    { id: 'plain', status: 'done', input: { text: 5 }, output: { text: 'x = 1', format: 'code', language: 'python' }, toolTrace: [] },
    { id: 'custom', status: { kind: 'paused', label: 'On hold', variant: 'warning', terminal: false, active: false }, input: { text: 'a' }, output: { text: 'b' } },
  ] as unknown as EvalExampleResult[]}></lr-eval-run>`);
  const rows = [...el.shadowRoot!.querySelectorAll('[part="example"]')];
  expect(rows.length).to.equal(2);
  expect(rows[1]!.textContent).to.contain('On hold');
  const row = await expandExample(el);
  expect(row.querySelector('[part="output"]') !== null).to.equal(true);
  expect(row.querySelector('[part="tool-trace"]') === null).to.equal(true);
});

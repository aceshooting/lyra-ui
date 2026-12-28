import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../test/wtr-media.js';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../test/wtr-mouse.js';
import { messages, versions } from '../../test/prompt-studio-fixtures.js';
import './lr-activity-feed.js';
import './lr-agent-eval-dashboard.js';
import './lr-agent-trace.js';
import './lr-approval-queue.js';
import './lr-compare-panel.js';
import './lr-context-meter.js';
import './lr-date-picker.js';
import './lr-diff-view.js';
import './lr-eval-dataset.js';
import './lr-flame-graph.js';
import './lr-image-viewer.js';
import './lr-period-picker.js';
import './lr-prompt-studio.js';
import './lr-subagent-panel.js';
import './lr-widget.js';

// Forced colors fill a hovered, pressed or selected control with one system color. An outline inside
// that fill is a cue only in another color.

type Mounted = HTMLElement & { updateComplete: Promise<unknown> };

const IMAGE = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="80" height="60"/%3E';
const image = (): Promise<Mounted> => fixture(html`<lr-image-viewer src=${IMAGE} alt="Photo"></lr-image-viewer>`);
const dates = (): Promise<Mounted> => fixture(html`<lr-date-picker value="2026-02-10"></lr-date-picker>`);
const range = (): Promise<Mounted> => fixture(html`<lr-date-picker mode="range" value="2026-02-10/2026-02-13"></lr-date-picker>`);
const meter = (): Promise<Mounted> => fixture(html`<lr-context-meter label="Context" total="20" interactive .selectedIndices=${[0]}
  .segments=${[{ id: 'a', label: 'A', value: 8 }, { id: 'b', label: 'B', value: 6 }]}></lr-context-meter>`);
const period = async (): Promise<Mounted> => {
  const el = await fixture<Mounted>(html`<lr-period-picker value="month:2026-02"></lr-period-picker>`);
  el.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!.click();
  return el;
};

const board = (): Promise<Mounted> => fixture(html`<lr-agent-eval-dashboard without-chart metric-id="a"
  .metrics=${[{ id: 'a', label: 'A', value: 1 }, { id: 'b', label: 'B', value: 2 }]} .runs=${[{ id: 'r', label: 'R', status: 'done' }]}></lr-agent-eval-dashboard>`);
const trace = (): Promise<Mounted> => fixture(html`<lr-agent-trace active-span-id="a" .spans=${[
  { id: 'a', name: 'A', kind: 'agent', startMs: 0, endMs: 9, status: 'success' },
  { id: 'b', parentId: 'a', name: 'B', kind: 'agent', startMs: 1, endMs: 5, status: 'success' }]}></lr-agent-trace>`);
const approvals = (): Promise<Mounted> => fixture(html`<lr-approval-queue selected-invocation-id="a"
  .requests=${[{ id: 'a', toolName: 'A', args: {} }, { id: 'b', toolName: 'B', args: {} }]}></lr-approval-queue>`);
const votes = (): Promise<Mounted> => fixture(html`<lr-compare-panel vote="a"><p slot="a">A</p><p slot="b">B</p></lr-compare-panel>`);
const studio = (): Promise<Mounted> => fixture(html`<lr-prompt-studio selected-version-id="v1" .messages=${messages}
  .versions=${[...versions, { id: 'v2', label: 'Draft', messages }]}></lr-prompt-studio>`);
const views = (): Promise<Mounted> => fixture(html`<lr-widget label="Usage" collapsible expandable .activeViewId=${'a'}
  .views=${[{ viewId: 'a', label: 'A' }, { viewId: 'b', label: 'B' }]}>Body</lr-widget>`);

const CASES: ReadonlyArray<readonly [name: string, mount: () => Promise<Mounted>, selector: string, prepare?: (part: HTMLElement) => void]> = [
  ['the current breadcrumb of lr-flame-graph', () => fixture(html`<lr-flame-graph label="Profile"
    .data=${{ id: 'root', name: 'root', value: 9, children: [{ id: 'a', name: 'a', value: 4 }] }}></lr-flame-graph>`), '[part~="breadcrumb-item-current"]'],
  ['the fit control of lr-image-viewer', image, '[part="fit-control"]'],
  ['the rotate button of lr-image-viewer', image, '[part="rotate-button"]'],
  ['the annotate toggle of lr-image-viewer', image, '[part="annotate-toggle"]'],
  ['the pressed annotate toggle of lr-image-viewer', image, '[part="annotate-toggle"]', (part) => part.click()],
  ['the highlight action of lr-diff-view', () => fixture(html`<lr-diff-view .oldText=${'a\nb'} .newText=${'a\nc'}
    .highlights=${[{ id: 'one', label: 'One', anchor: { kind: 'line-range', start: 0 } }]}></lr-diff-view>`), '[part="line-highlight-action"]'],
  ['the header of lr-activity-feed', () => fixture(html`<lr-activity-feed expanded .entries=${[{ id: 'a', text: 'A' }]}></lr-activity-feed>`), '[part="header"]'],
  ['the selected day of lr-date-picker', dates, '[part~="day-selected"]'],
  ['the first day of a range in lr-date-picker', range, '[part~="day-range-start"]'],
  ['the last day of a range in lr-date-picker', range, '[part~="day-range-end"]'],
  ['the chosen granularity of lr-period-picker', period, '[part~="granularity-pressed"]'],
  ['the current metric of lr-agent-eval-dashboard', board, '[part="metric"][aria-pressed="true"]'],
  ['another metric of lr-agent-eval-dashboard', board, '[part="metric"][aria-pressed="false"]'],
  ['a run of lr-agent-eval-dashboard', board, '[part="run"]'],
  ['the current handoff of lr-agent-trace', trace, '[part="handoff"][data-active]'],
  ['another handoff of lr-agent-trace', trace, '[part="handoff"]:not([data-active])'],
  ['the current request of lr-approval-queue', approvals, '[part="request"][aria-current="true"]'],
  ['another request of lr-approval-queue', approvals, '[part="request"][aria-current="false"]'],
  ['the chosen vote of lr-compare-panel', votes, '[part="vote-button"][data-selected]'],
  ['another vote of lr-compare-panel', votes, '[part="vote-button"]:not([data-selected])'],
  ['the current version of lr-prompt-studio', studio, '[part="version"][aria-pressed="true"]'],
  ['another version of lr-prompt-studio', studio, '[part="version"][aria-pressed="false"]'],
  ['a run of lr-subagent-panel', () => fixture(html`<lr-subagent-panel .runs=${[{ id: 'a', label: 'A', status: 'running' }]}></lr-subagent-panel>`), '[part="run-trigger"]'],
  ['the add action of lr-eval-dataset', () => fixture(html`<lr-eval-dataset .examples=${[]}></lr-eval-dataset>`), '[part="add-button"]'],
  ['the pressed view of lr-widget', views, '[part="view-toggle"][aria-pressed="true"]'],
  ['another view of lr-widget', views, '[part="view-toggle"][aria-pressed="false"]'],
  ['the collapse button of lr-widget', views, '[part="collapse-button"]'],
  ['the fullscreen button of lr-widget', views, '[part="fullscreen-button"]'],
  ['a band of lr-context-meter', meter, 'button[part="segment"]'],
  ['the selected band of lr-context-meter', meter, 'button[part~="segment-selected"]'],
];

describe('pointer outlines in forced colors', () => {
  for (const [name, mount, selector, prepare] of CASES) {
    it(`shows hover and press on ${name}`, async function () {
      const el = await mount();
      await el.updateComplete;
      const find = (): HTMLElement | null => el.shadowRoot!.querySelector<HTMLElement>(selector);
      await waitUntil(() => find()?.matches(':not(:disabled)'), 'the part is there and enabled');
      if (prepare) {
        prepare(find()!);
        await el.updateComplete;
      }
      if (!(await enterForcedColors())) this.skip();
      const part = find()!;
      part.style.transition = 'none';
      const cue = (): readonly string[] => {
        const style = getComputedStyle(part);
        // An outline outside the box lies on the page, not on the fill.
        const behind = Number.parseFloat(style.outlineOffset) < 0 ? style.backgroundColor : 'outside';
        expect(style.outlineStyle).to.not.equal('none');
        expect(style.outlineColor).to.not.equal(behind);
        return [style.outlineStyle, style.outlineWidth, style.outlineOffset];
      };
      try {
        await hoverUntilMatched(part, 'the pointer is on the part');
        const hovered = cue();
        await sendMouse({ type: 'down' });
        await waitUntil(() => part.matches(':active'), 'the part is pressed');
        expect(cue(), 'press and hover differ').to.not.deep.equal(hovered);
      } finally {
        await resetMouse();
        await setForcedColors('none');
      }
    });
  }
});

describe('keyboard focus on a control filled in forced colors', () => {
  for (const [name, mount, selector] of CASES.filter(([label]) => /current (metric|handoff|request|version)|chosen vote|add action|pressed view/.test(label))) {
    it(`draws the ring of ${name} inside the fill, in the color of its text`, async function () {
      const el = await mount();
      await el.updateComplete;
      const find = (): HTMLElement | null => el.shadowRoot!.querySelector<HTMLElement>(selector);
      await waitUntil(() => find()?.matches(':not(:disabled)'), 'the part is there and enabled');
      if (!(await enterForcedColors())) this.skip();
      const part = find()!;
      part.style.transition = 'none';
      try {
        await focusByKeyboard(part);
        expect(part.matches(':focus-visible')).to.equal(true);
        const style = getComputedStyle(part);
        expect(style.outlineStyle).to.equal('solid');
        expect([style.outlineColor, Number.parseFloat(style.outlineOffset)]).to.deep.equal([style.color, -Number.parseFloat(style.outlineWidth)]);
        expect(style.outlineColor).to.not.equal(style.backgroundColor);
      } finally {
        await setForcedColors('none');
      }
    });
  }
});

it('does not paint a disabled selected control as selected in forced colors', async function () {
  if (!(await enterForcedColors())) this.skip();
  try {
    const probe = await fixture<HTMLElement>(html`<span style="forced-color-adjust:none;color:GrayText;background-color:Highlight"></span>`);
    const system = getComputedStyle(probe);
    for (const [mount, selector] of [
      [votes, '[part="vote-button"][data-selected]'],
      [studio, '[part="version"][aria-pressed="true"]'],
    ] as const) {
      const el = await mount();
      (el as Mounted & { disabled: boolean }).disabled = true;
      await el.updateComplete;
      const style = getComputedStyle(el.shadowRoot!.querySelector(selector)!);
      expect(style.backgroundColor, selector).to.not.equal(system.backgroundColor);
      expect([style.color, style.outlineStyle, style.opacity], selector).to.deep.equal([system.color, 'solid', '1']);
    }
  } finally {
    await setForcedColors('none');
  }
});

it('shows the label of the current metric in the text color of its fill', async function () {
  const el = await board();
  if (!(await enterForcedColors())) this.skip();
  try {
    const metric = el.shadowRoot!.querySelector('[part="metric"][aria-pressed="true"]')!;
    const label = metric.querySelector('lr-stat')!.shadowRoot!.querySelector('[part="label"]')!;
    expect(getComputedStyle(label).color).to.equal(getComputedStyle(metric).color);
  } finally {
    await setForcedColors('none');
  }
});

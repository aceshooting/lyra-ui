import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../test/wtr-mouse.js';
import './lr-activity-feed.js';
import './lr-context-meter.js';
import './lr-date-picker.js';
import './lr-diff-view.js';
import './lr-flame-graph.js';
import './lr-image-viewer.js';
import './lr-period-picker.js';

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

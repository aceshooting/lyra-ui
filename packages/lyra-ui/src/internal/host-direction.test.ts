import { expect, fixture, html } from '@open-wc/testing';
import '../components/lr-data-grid.js';
import '../components/lr-gantt.js';
import '../components/lr-slider.js';
import type { LyraDataGrid } from '../components/lr-data-grid.js';
import type { LyraGantt } from '../components/lr-gantt.js';
import type { LyraSlider } from '../components/lr-slider.js';
import type { LyraElement } from './lyra-element.js';

const opposite = { ltr: 'rtl', rtl: 'ltr' } as const;
const directionOf = (el: LyraElement): string => (el as unknown as { effectiveDirection: string }).effectiveDirection;
const box = (el: Element, selector: string): DOMRect => el.shadowRoot!.querySelector(selector)!.getBoundingClientRect();

for (const dir of ['ltr', 'rtl'] as const) {
  describe(`dir="${dir}" against the opposite CSS direction`, () => {
    const style = `direction: ${opposite[dir]}; inline-size: 600px`;

    it('moves the slider thumb and answers a press on the same side', async () => {
      const el = await fixture<LyraSlider>(html`<lr-slider dir=${dir.toUpperCase()} style=${style} label="Volume" value="10"></lr-slider>`);
      const track = box(el, '[part="track"]');
      const middle = (): number => {
        const { left, width } = box(el, '[role="slider"]');
        return (left + width / 2 - track.left) / track.width;
      };
      expect(middle()).to.be.closeTo(dir === 'ltr' ? 0.1 : 0.9, 0.03);
      el.shadowRoot!.querySelector('[part="track"]')!.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0,
        clientX: track.left + track.width * 0.75, clientY: track.top + track.height / 2,
      }));
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
      await el.updateComplete;
      expect(el.value).to.equal(dir === 'ltr' ? 75 : 25);
      expect(middle()).to.be.closeTo(0.75, 0.03);
    });

    it('lays the grid and the gantt out as their keys and drags read them', async () => {
      const grid = await fixture<LyraDataGrid>(html`<lr-data-grid dir=${dir} style=${style} label="Parts"
        .columns=${[{ field: 'a', label: 'A' }, { field: 'b', label: 'B' }]} .data=${[{ a: 1, b: 2 }]}></lr-data-grid>`);
      const gantt = await fixture<LyraGantt>(html`<lr-gantt dir=${dir} style=${style} aria-label="Plan"
        .tasks=${[{ id: 'a', title: 'A', start: '2026-01-01', end: '2026-01-05' }]}></lr-gantt>`);
      for (const el of [grid, gantt] as LyraElement[]) {
        await el.updateComplete;
        expect([directionOf(el), getComputedStyle(el.shadowRoot!.querySelector('[part~="base"], [part="table"]')!).direction], el.localName)
          .to.deep.equal([dir, dir]);
      }
      const [first, second] = [...grid.shadowRoot!.querySelectorAll('[part~="header-cell"]')].map((cell) => cell.getBoundingClientRect().left);
      expect(first! < second!).to.equal(dir === 'ltr');
    });
  });
}

it('follows a CSS direction on an element without a dir', async () => {
  const el = await fixture<LyraSlider>(html`<lr-slider style="direction: rtl" label="Volume"></lr-slider>`);
  expect([directionOf(el), getComputedStyle(el).direction]).to.deep.equal(['rtl', 'rtl']);
});

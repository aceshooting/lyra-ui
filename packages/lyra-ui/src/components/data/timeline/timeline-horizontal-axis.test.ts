import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-timeline.js';
import '../../lr-timeline-item.js';
import type { LyraTimeline } from '../../lr-timeline.js';

for (const collision of ['overlap', 'stack', 'cluster'] as const) {
  for (const dir of ['ltr', 'rtl'] as const) {
    it(`shows every item of a horizontal time axis whole, without scrolling (${collision}, ${dir})`, async () => {
      const el = await fixture<LyraTimeline>(html`<lr-timeline
        orientation="horizontal" scale="time" collision=${collision} dir=${dir} style="--lr-timeline-time-extent: 40rem">
        <lr-timeline-item .timestamp=${'2024-01-01'}>Kick-off</lr-timeline-item>
        <lr-timeline-item .timestamp=${'2024-01-02'}>Plan</lr-timeline-item>
        <lr-timeline-item .timestamp=${'2024-12-31'}><strong>Launch review</strong><p>Everyone reads the numbers of the first week.</p></lr-timeline-item>
      </lr-timeline>`);
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      const outside = (): string[] => {
        const view = base.getBoundingClientRect();
        return [...el.querySelectorAll('lr-timeline-item')].flatMap((item) => {
          const box = item.getBoundingClientRect();
          if (!box.width) return [];
          const inside = box.left >= view.left - 1 && box.right <= view.right + 1 && box.top >= view.top - 1 && box.bottom <= view.bottom + 1;
          return inside ? [] : [item.textContent!];
        });
      };
      if (collision === 'cluster') {
        await waitUntil(() => el.querySelector('lr-timeline-item')!.shadowRoot!.querySelector('[part="cluster"]') !== null, 'the two early items as one group');
      }
      await waitUntil(() => outside().length === 0, 'every item inside the timeline');
      expect(base.scrollLeft).to.equal(0);
      const starts = [...el.querySelectorAll('lr-timeline-item')].filter((item) => item.getBoundingClientRect().width)
        .map((item) => item.getBoundingClientRect()[dir === 'ltr' ? 'left' : 'right']);
      expect(Math.abs(starts.at(-1)! - starts[0]!), 'the axis keeps most of its length').to.be.greaterThan(base.clientWidth / 2);
    });
  }
}

import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-timeline.js';
import '../../lr-timeline-item.js';
import type { LyraTimeline } from '../../lr-timeline.js';

describe('lr-timeline document adoption', () => {
  it('re-measures an auto orientation in the document it moves into, and again on return', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 900px; font-size: 16px">
        <lr-timeline orientation="auto" aria-label="Release">
          <lr-timeline-item>Queued</lr-timeline-item>
          <lr-timeline-item>Built</lr-timeline-item>
          <lr-timeline-item>Released</lr-timeline-item>
        </lr-timeline>
      </div>
    `);
    const timeline = wrapper.querySelector<LyraTimeline>('lr-timeline')!;
    await waitUntil(() => timeline.effectiveOrientation === 'horizontal', 'never ran as a row at 900px');

    const frame = document.createElement('iframe');
    frame.style.inlineSize = '320px';
    document.body.append(frame);
    try {
      const doc = frame.contentDocument!;
      doc.body.style.fontSize = '16px';
      const parent = wrapper.parentNode!;
      doc.body.append(timeline);
      expect(timeline.ownerDocument === doc).to.equal(true);
      await waitUntil(() => timeline.getAttribute('data-effective-orientation') === 'vertical',
        'never re-measured inside the narrow frame');
      expect(timeline.effectiveOrientation).to.equal('vertical');

      wrapper.append(timeline);
      expect(wrapper.parentNode === parent).to.equal(true);
      await waitUntil(() => timeline.getAttribute('data-effective-orientation') === 'horizontal',
        'never re-measured after returning to the wide wrapper');
    } finally {
      frame.remove();
    }
  });
});

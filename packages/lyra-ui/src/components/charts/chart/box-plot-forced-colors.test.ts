import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import '../../lr-box-plot.js';
import type { LyraBoxPlot } from '../../lr-box-plot.js';

describe('<lr-box-plot> forced-colors interactive cues', () => {
  it('paints forced-colors hover and active outlines on the data-table toggle', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const el = await fixture<LyraBoxPlot>(html`
        <lr-box-plot
          data-table-toggle
          style="--lr-transition-interactive: none"
          .labels=${['Q1', 'Q2']}
          .datasets=${[{ label: 'Latency', data: [[1, 2, 3, 4, 5], [2, 3, 4, 5, 6]] }]}
        ></lr-box-plot>
      `);
      await waitUntil(
        () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="data-table-toggle"]') !== null,
        'box-plot data-table-toggle never rendered',
      );
      const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="data-table-toggle"]')!;

      await hoverUntilMatched(toggle, 'box-plot data-table-toggle never hovered');
      await waitUntil(() => getComputedStyle(toggle).outlineStyle === 'solid', 'hover outline missing');
      expect(getComputedStyle(toggle).outlineStyle).to.equal('solid');
      await sendMouse({ type: 'down' });
      try {
        await waitUntil(() => getComputedStyle(toggle).outlineStyle === 'double', 'active outline missing');
        expect(getComputedStyle(toggle).outlineStyle).to.equal('double');
      } finally {
        await sendMouse({ type: 'up' });
      }
      await settlePointer();
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});

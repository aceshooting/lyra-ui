import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import '../../lr-stack-trace.js';
import type { LyraStackTrace } from '../../lr-stack-trace.js';

const sampleTrace = [
  'TypeError: Cannot read properties of undefined',
  '    at Object.doThing (/app/src/util.js:10:5)',
  '    at Module._compile (node:internal/modules/cjs/loader:1105:14)',
  '    at Module._extensions..js (node:internal/modules/cjs/loader:1179:10)',
].join('\n');

describe('<lr-stack-trace> coarse-pointer touch floor and forced colors', () => {
  it('enforces a 44px touch target on interactive frame rows and the internal-frames toggle under coarse pointers', async () => {
    const el = await fixture<LyraStackTrace>(html`<lr-stack-trace .trace=${sampleTrace}></lr-stack-trace>`);
    await el.updateComplete;

    const frame = el.shadowRoot!.querySelector<HTMLButtonElement>('button[part="frame"]')!;
    const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="internal-toggle"]')!;
    expect(frame.getBoundingClientRect().height).to.be.at.least(24);
    expect(toggle.getBoundingClientRect().height).to.be.at.least(24);

    const restore = forceCoarsePointer(el);
    try {
      expect(frame.getBoundingClientRect().width).to.be.at.least(44);
      expect(frame.getBoundingClientRect().height).to.be.at.least(44);
      expect(toggle.getBoundingClientRect().width).to.be.at.least(44);
      expect(toggle.getBoundingClientRect().height).to.be.at.least(44);
    } finally {
      restore();
    }
  });

  it('paints forced-colors hover and active outlines on interactive frame rows and the internal toggle', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const el = await fixture<LyraStackTrace>(html`
        <lr-stack-trace data-lr-theme-scope style="--lr-transition-fast: 0s" .trace=${sampleTrace}></lr-stack-trace>
      `);
      await el.updateComplete;

      const frame = el.shadowRoot!.querySelector<HTMLButtonElement>('button[part="frame"]')!;
      const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="internal-toggle"]')!;

      for (const control of [frame, toggle]) {
        await hoverUntilMatched(control, 'stack-trace control never hovered');
        await waitUntil(() => getComputedStyle(control).outlineStyle === 'solid', 'hover outline missing');
        expect(getComputedStyle(control).outlineStyle).to.equal('solid');
        await sendMouse({ type: 'down' });
        await waitUntil(() => getComputedStyle(control).outlineStyle === 'double', 'active outline missing');
        expect(getComputedStyle(control).outlineStyle).to.equal('double');
        await sendMouse({ type: 'up' });
        await settlePointer();
      }
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});

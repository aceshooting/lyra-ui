import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-flow-canvas.js';
import '../../lr-flow-run-status.js';
import type { LyraFlowRunStatus } from '../../lr-flow-run-status.js';
import type { FlowRunDecorations } from '../../lr-flow-canvas.js';

describe('lr-flow-run-status hardening', () => {
  afterEach(async () => {
    await setForcedColors('none');
  });

  it('keeps every themed count dot visible in forced colors', async () => {
    const el = await fixture<LyraFlowRunStatus>(html`<lr-flow-run-status
      style="--lr-flow-status-running-color: rgb(10, 120, 200)"
      .decorations=${{ a: { status: 'running' }, b: { status: 'success' } } as FlowRunDecorations}
    ></lr-flow-run-status>`);
    await setForcedColors('active');
    await twoFrames();
    expect(matchMedia('(forced-colors: active)').matches).to.equal(true);
    const reference = document.createElement('div');
    reference.style.backgroundColor = 'CanvasText';
    el.after(reference);
    const expected = getComputedStyle(reference).backgroundColor;
    const dots = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.tone-dot')];
    expect(dots.length).to.equal(2);
    expect(dots.map((dot) => getComputedStyle(dot).backgroundColor)).to.deep.equal([expected, expected]);
    reference.remove();
  });

  it('forwards a host aria-describedby onto the summary group', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <p id="run-hint">Statuses update while the workflow runs.</p>
      <lr-flow-run-status aria-describedby="run-hint"></lr-flow-run-status>
    </div>`);
    const el = root.querySelector<LyraFlowRunStatus>('lr-flow-run-status')!;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement & { ariaDescribedByElements?: Element[] | null };
    const hint = root.querySelector('#run-hint')!;
    if (Reflect.has(base, 'ariaDescribedByElements')) {
      await waitUntil(() => (base.ariaDescribedByElements ?? []).includes(hint), 'the host description never reached the group');
    } else {
      await waitUntil(() => (base.getAttribute('aria-describedby') ?? '').includes('run-hint'), 'no fallback description');
    }
  });
});

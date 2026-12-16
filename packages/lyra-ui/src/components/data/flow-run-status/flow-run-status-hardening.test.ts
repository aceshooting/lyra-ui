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

  it('forwards a host aria-describedby onto the summary group', async function () {
    const root = await fixture<HTMLElement>(html`<div>
      <p id="run-hint">Statuses update while the workflow runs.</p>
      <lr-flow-run-status aria-describedby="run-hint"></lr-flow-run-status>
    </div>`);
    const el = root.querySelector<LyraFlowRunStatus>('lr-flow-run-status')!;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement & { ariaDescribedByElements?: Element[] | null };
    const hint = root.querySelector('#run-hint')!;
    // Where element references are unsupported the host keeps its description and nothing is projected.
    if (!Reflect.has(base, 'ariaDescribedByElements')) this.skip();
    const described = (target: Element = hint): boolean => (base.ariaDescribedByElements ?? []).includes(target);
    await waitUntil(() => described(), 'the host description never reached the group');
    hint.remove();
    await waitUntil(() => !described(), 'a removed description stayed on the group');
    const replacement = document.createElement('p');
    replacement.id = hint.id;
    root.prepend(replacement);
    await waitUntil(() => described(replacement), 'the replacement description was not picked up');

    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Flow"></iframe>`);
    const destination = frame.contentDocument!;
    const foreign = destination.createElement('p');
    foreign.id = hint.id;
    destination.body.append(foreign, destination.adoptNode(el));
    await waitUntil(() => described(foreign), 'the new document did not supply the description');
    expect(described(replacement), 'the previous document let go').to.equal(false);
  });
});

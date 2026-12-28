import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import '../../lr-chart.js';
import type { LyraChart } from './chart.class.js';
import { ChartSyncController } from './chart-sync.js';

interface Stage { readonly host: HTMLElement; readonly container: HTMLElement; readonly mark: HTMLElement }
const stages: Stage[] = [];
const controllers: ChartSyncController[] = [];

function stage(doc = document): Stage {
  const host = doc.createElement('div');
  const container = doc.createElement('div');
  container.style.cssText = 'position:relative;inline-size:200px;block-size:100px';
  const mark = doc.createElement('button');
  container.append(mark);
  host.attachShadow({ mode: 'open' }).append(container);
  doc.body.append(host);
  const created = { host, container, mark };
  stages.push(created);
  return created;
}
/** Joins a chart to a group; `during` runs each time the chart is asked to project a category. */
function join(target: Stage, group: string, during: (label: string) => void = () => undefined, reset?: () => void): ChartSyncController {
  const controller = new ChartSyncController(target.host, (label) => {
    during(label);
    return { container: target.container, x: 10, top: 0, height: 50 };
  }, reset);
  controllers.push(controller);
  controller.update(group, true);
  return controller;
}
const cued = (target: Stage) => target.container.querySelectorAll('[part="sync-crosshair"]').length;

describe('chart synchronization boundaries', () => {
  afterEach(() => {
    for (const controller of controllers.splice(0)) controller.disconnect();
    for (const { host } of stages.splice(0)) host.remove();
  });

  it('skips a peer whose host left the page before the frame, and one removed while peers project', async () => {
    const [owner, gone, removed, last] = [stage(), stage(), stage(), stage()];
    const projected: string[] = [];
    const source = join(owner, 'detached-peers');
    join(gone, 'detached-peers', () => { projected.push('gone'); });
    join(removed, 'detached-peers');
    join(last, 'detached-peers', () => { removed.host.remove(); });
    source.publish('Q1', 0);
    gone.host.remove();
    await waitUntil(() => cued(last) === 1);
    expect([cued(owner), cued(gone), cued(removed), projected]).to.deep.equal([1, 0, 0, []]);
  });

  it('drops a stale cue when a newer category is published while a peer re-projects', async () => {
    const [owner, peer] = [stage(), stage()];
    const source = join(owner, 'newer-category');
    const labels: string[] = [];
    let republish = false;
    const receiver = join(peer, 'newer-category', (label) => {
      labels.push(label);
      if (!republish) return;
      republish = false;
      source.publish('Q2', 1);
    });
    source.publish('Q1', 0);
    await waitUntil(() => cued(peer) === 1);
    republish = true;
    receiver.update('newer-category', true);
    expect(cued(peer)).to.equal(0);
    await waitUntil(() => cued(peer) === 1);
    expect(labels).to.deep.equal(['Q1', 'Q1', 'Q2']);
  });

  it('resets a chart that joined while its group was being cleared', async () => {
    const [owner, peer] = [stage(), stage()];
    const source = join(owner, 'cleared-join');
    source.publish('Q1', 0);
    await waitUntil(() => cued(owner) === 1);
    let resets = 0;
    join(peer, 'cleared-join', () => source.clear(), () => { resets += 1; });
    expect([cued(owner), cued(peer), resets]).to.deep.equal([0, 0, 1]);
  });

  it('publishes nothing from a document without a window', () => {
    const detached = document.implementation.createHTMLDocument('');
    const target = stage(detached);
    let projections = 0;
    const controller = join(target, 'windowless', () => { projections += 1; });
    controller.publish('Q1', 0);
    expect([controller.enabled, projections, cued(target)]).to.deep.equal([true, 0, 0]);
  });

  it('keeps a cue that is still waiting for its frame when the page scrolls, and clears a shown one', async () => {
    const [owner, peer] = [stage(), stage()];
    const source = join(owner, 'scroll');
    join(peer, 'scroll');
    source.publish('Q1', 0);
    document.dispatchEvent(new Event('scroll'));
    await twoFrames();
    expect([cued(owner), cued(peer)]).to.deep.equal([1, 1]);
    document.dispatchEvent(new Event('scroll'));
    expect([cued(owner), cued(peer)]).to.deep.equal([0, 0]);
  });

  it('keeps the cue while focus moves inside the chart and clears it when focus leaves', async () => {
    const [owner, other] = [stage(), stage()];
    const source = join(owner, 'focus');
    source.publish('Q1', 0);
    await waitUntil(() => cued(owner) === 1);
    const blur = (relatedTarget: EventTarget) => owner.mark.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true, relatedTarget }));
    blur(owner.container);
    expect(cued(owner)).to.equal(1);
    blur(other.host);
    expect(cued(owner)).to.equal(0);
  });
});

it('shares every bar that sampling="none" draws, in both directions', async () => {
  const [full, plain] = await Promise.all([2, 1000].map(async (maxRecords) => {
    const el = await fixture<LyraChart>(html`<lr-chart type="bar" sampling="none" without-animation sync-group="all-marks" max-records=${maxRecords}
      style="inline-size:320px;block-size:200px" .labels=${['A', 'B', 'C']} .datasets=${[{ label: 'S', data: [1, 2, 3] }]}></lr-chart>`);
    const internals = el as unknown as { chartSync: { enabled: boolean } };
    await waitUntil(() => el.chart !== undefined && internals.chartSync.enabled, 'chart joins its group', { timeout: 5000 });
    return el;
  }));
  const cue = (el: LyraChart) => el.shadowRoot!.querySelector('[part="sync-crosshair"]') !== null;
  for (const [source, peer] of [[full!, plain!], [plain!, full!]] as const) {
    const chart = source.chart as unknown as { getElementsAtEventForMode(): unknown };
    const query = chart.getElementsAtEventForMode;
    chart.getElementsAtEventForMode = () => [{ datasetIndex: 0, index: 1 }];
    const { onSyncPointerMove } = (source as unknown as { interaction: { onSyncPointerMove(event: PointerEvent): void } }).interaction;
    try {
      onSyncPointerMove(new PointerEvent('pointermove'));
      await waitUntil(() => cue(source) && cue(peer), 'both charts mark the category');
    } finally { chart.getElementsAtEventForMode = query; }
    (source as unknown as { chartSync: { clear(): void } }).chartSync.clear();
    await waitUntil(() => !cue(source) && !cue(peer), 'the mark is gone');
  }
});

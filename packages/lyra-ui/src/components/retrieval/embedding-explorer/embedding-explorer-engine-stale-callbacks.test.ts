import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { Engine3dHost, Engine3dInstance } from '../../../internal/engine-3d-loader.js';
import { EmbeddingRows } from './embedding-explorer-data.js';
import { EmbeddingEngineController, embeddingEngineEnvironment, embeddingPointsLoader } from './embedding-explorer-engine.js';

it('ignores every callback of a retired engine, survives repeated context loss, and falls back once for a failing hover', async () => {
  const available = embeddingEngineEnvironment.available;
  embeddingEngineEnvironment.available = () => true;
  const mounts: Engine3dHost[] = [];
  let failState = false;
  let styled = 0;
  let onState: (() => void) | undefined;
  let onStyle: (() => void) | undefined;
  let onResize: (() => void) | undefined;
  embeddingPointsLoader.override(async () => ({ createEngine: (): Engine3dInstance => ({
    contract: 1,
    async mount(_container, callbacks) { mounts.push(callbacks); },
    setData() {}, setCamera() {}, setStyle() { styled++; onStyle?.(); }, resize() { onResize?.(); }, dispose() {},
    setState() { onState?.(); if (failState) throw new Error('state rejected'); },
  }) }));
  const host = Object.assign(await fixture<HTMLElement>(html`<div style="inline-size:200px;block-size:100px"><div style="block-size:100px"></div></div>`), { requestUpdate() {} });
  const surface = host.firstElementChild as HTMLElement;
  const rows = new EmbeddingRows(null, [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 1, y: 1 }]);
  const fallbacks: string[] = [];
  const picks: number[] = [];
  const controller = new EmbeddingEngineController(host, () => {}, (detail) => fallbacks.push(detail.reason), (index) => picks.push(index));
  const start = async (): Promise<Engine3dHost> => {
    controller.update('webgl', rows, false, surface, -1, -1);
    await waitUntil(() => controller.ready);
    return mounts.at(-1)!;
  };
  const pointer = { shift: false, ctrl: false, double: false };
  try {
    const retired = await start();
    retired.pick(1, pointer);
    controller.disconnect();
    const before = styled;
    retired.hover(0);
    retired.pick(0, pointer);
    retired.restored!();
    retired.lost('context-lost');
    retired.rendering?.({ software: true } as never);
    expect(picks).to.deep.equal([1]);
    expect(styled).to.equal(before);
    expect(controller.software).to.equal(false);
    expect(fallbacks).to.deep.equal([]);

    // A hover that retires the engine itself is not reported as an engine failure.
    const replaced = await start();
    onState = () => { onState = undefined; controller.disconnect(); throw new Error('state rejected'); };
    replaced.hover(1);
    expect(fallbacks).to.deep.equal([]);

    // A context lost again while it is being restored stays lost, whichever step reports it.
    const flaky = await start();
    for (const step of ['style', 'resize'] as const) {
      flaky.lost('context-lost');
      const again = (): void => { onStyle = onResize = undefined; flaky.lost('context-lost'); };
      if (step === 'style') onStyle = again; else onResize = again;
      flaky.restored!();
      expect(controller.ready, step).to.equal(false);
    }
    flaky.restored!();
    expect(controller.ready).to.equal(true);
    controller.disconnect();
    fallbacks.length = 0;

    const failing = await start();
    failState = true;
    failing.hover(0);
    failing.hover(1);
    expect(fallbacks).to.deep.equal(['error']);
    expect(controller.ready).to.equal(false);
  } finally {
    onState = onStyle = onResize = undefined;
    controller.disconnect();
    embeddingEngineEnvironment.available = available;
    embeddingPointsLoader.override(undefined);
  }
});

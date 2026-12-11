import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tool-call-block.js';
import type { LyraToolCallBlock } from './tool-call-block.class.js';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';

it('reads nothing from a 10,000-key payload while collapsed, across unrelated updates', async () => {
  let reads = 0;
  const payload = (): Record<string, unknown> => new Proxy(
    Object.fromEntries(Array.from({ length: 10_000 }, (_, index) => [`key${index}`, index])),
    {
      ownKeys(target) { reads++; return Reflect.ownKeys(target); },
      get(target, key, receiver) { reads++; return Reflect.get(target, key, receiver); },
      getOwnPropertyDescriptor(target, key) { reads++; return Reflect.getOwnPropertyDescriptor(target, key); },
      getPrototypeOf(target) { reads++; return Reflect.getPrototypeOf(target); },
    },
  );
  const el = await fixture<LyraToolCallBlock>(html`<lr-tool-call-block name="search"></lr-tool-call-block>`);
  el.args = payload();
  el.result = payload();
  await el.updateComplete;
  for (const status of ['running', 'success'] as const) {
    el.status = status;
    el.durationMs = 1200;
    await el.updateComplete;
  }
  expect(reads).to.equal(0);
  recordScaleMeasurement('lr-tool-call-block', 'collapsed 10000-key payload', { payloadReads: reads });
});

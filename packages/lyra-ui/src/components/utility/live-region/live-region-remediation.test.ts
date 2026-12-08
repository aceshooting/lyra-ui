import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import '../../lr-live-region.js';
import type { LyraLiveRegion } from './live-region.class.js';
import { Basic } from './live-region.stories.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';

for (const buttonIndex of [0, 1]) {
it(`lets Basic story button ${buttonIndex + 1} announce through the rendered region and visible log`, async () => {
  const root = await fixture<HTMLElement>((Basic.render as () => TemplateResult)());
  const buttons = root.querySelectorAll<HTMLButtonElement>('button');
  const log = root.querySelector<HTMLElement>('[data-log]')!;
  expect(buttons.length).to.equal(2);
  await waitUntil(() => root.querySelector('lr-live-region')!.hasAttribute('data-observed'));
  for (let index = 0; index < buttons.length; index++) {
    buttons[buttonIndex]!.click();
    await waitUntil(() => log.children.length === index + 1, 'the story action did not append its announcement');
    expect(log.firstElementChild?.textContent).to.include('3 new messages');
    const sink = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;
    expect(sink.textContent).to.include('3 new messages');
  }
});
}

describe('lr-live-region timing and lifecycle boundaries', () => {
  const sinkText = (): string =>
    document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)?.textContent ?? '';

  it('applies a throttle-ms change made in the same turn as announce()', async () => {
    const el = await fixture<LyraLiveRegion>(html`<lr-live-region throttle-ms="5000"></lr-live-region>`);
    el.throttleMs = 10;
    el.announce('same turn window');
    await waitUntil(() => sinkText().includes('same turn window'), 'the new window did not apply', { timeout: 1500 });
  });

  it('ignores announce() while detached so a later connection replays nothing', async () => {
    const el = document.createElement('lr-live-region') as LyraLiveRegion;
    el.throttleMs = 10;
    el.announce('before connect');
    el.announce('forced before connect', { force: true });
    document.body.append(el);
    try {
      await el.updateComplete;
      // wait-reason: negative assertion, outlasts the 10ms window a stale detached burst would use
      await aTimeout(100);
      expect(sinkText().includes('before connect')).to.equal(false);
      expect(el.shadowRoot!.querySelector('[part="region"]')!.textContent).to.equal('');
    } finally {
      el.remove();
    }
  });
});

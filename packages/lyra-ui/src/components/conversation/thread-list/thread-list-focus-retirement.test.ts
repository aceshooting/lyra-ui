import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { twoFrames } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-thread-list.js';
import type { LyraThreadList } from '../../lr-thread-list.js';

for (const retirement of ['replace the thread model', 'disconnect and reconnect the same list']) {
  it(`retires a deferred virtual boundary move when the host can ${retirement}`, async () => {
    const threads = Array.from({ length: 60 }, (_, index) => ({ id: `thread-${index}`, title: `Thread ${index}` }));
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <style>lr-thread-list::part(row) { block-size: 48px; overflow: hidden; }</style>
      <lr-thread-list style="block-size:200px;inline-size:360px" grouping="none" .threads=${threads}></lr-thread-list>
    </div>`);
    const list = wrapper.querySelector<LyraThreadList>('lr-thread-list')!;
    const first = () => list.itemElement('thread-0');
    const destination = () => list.itemElement('thread-59');
    await waitUntil(() => first(), 'render the initial virtual window');
    expect(destination() === null).to.equal(true);
    await first()!.updateComplete;
    await focusByKeyboard(first()!.shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!);

    let navigationHandled = false;
    let destinationFocused = false;
    wrapper.addEventListener('focusin', (event) => {
      const row = destination();
      if (row && event.composedPath().includes(row)) destinationFocused = true;
    });
    list.addEventListener('keydown', (event) => {
      if (event.key !== 'End') return;
      navigationHandled = event.isTrusted && event.defaultPrevented;
      if (retirement === 'replace the thread model') {
        list.threads = threads.map((thread) => ({ ...thread, title: `Updated ${thread.title}` }));
      } else {
        list.remove();
        wrapper.append(list);
      }
    }, { once: true });
    await sendKeys({ press: 'End' });
    expect(navigationHandled).to.equal(true);
    await list.updateComplete;
    await twoFrames();
    expect(destinationFocused).to.equal(false);
    expect(destination()?.matches(':focus-within') ?? false).to.equal(false);

    const ready = destination() ?? first();
    expect(ready === null).to.equal(false);
    await ready!.updateComplete;
    await focusByKeyboard(ready!.shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!);
    await sendKeys({ press: destination() ? 'Home' : 'End' });
    const expected = ready!.conversationId === 'thread-59' ? first : destination;
    await waitUntil(() => expected()?.matches(':focus-within'), 'a fresh boundary move reaches the available thread');
  });
}

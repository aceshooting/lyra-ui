import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { observeOverlayStack } from '../../../internal/overlay-stack.js';
import '../../lr-multi-split.js';
import type { LyraMultiSplit } from '../../lr-multi-split.js';

it('does not restore an open floating drawer whose same-task move is undone by a removal', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <lr-multi-split collapse="start" style="inline-size:300px;block-size:200px">
      <div><button>Drawer action</button></div><div>Content</div>
    </lr-multi-split>
  </div>`);
  const split = wrapper.querySelector<LyraMultiSplit>('lr-multi-split')!;
  let hosts: readonly HTMLElement[] = [];
  const release = observeOverlayStack(document, ({ entries }) => { hosts = entries.map(entry => entry.host); });
  try {
    await waitUntil(() => split.collapseState === 'floating');
    split.open = true;
    await split.updateComplete;
    await waitUntil(() => hosts.includes(split), 'the open drawer owns an overlay');

    // A move reconnects synchronously and queues the deferred restore; the removal that follows in
    // the same task must win, leaving no overlay owned by a detached drawer.
    wrapper.append(split);
    split.remove();
    await nextFrame();
    await nextFrame();
    expect(hosts.includes(split), 'a detached drawer still owns an overlay').to.equal(false);

    wrapper.append(split);
    await split.updateComplete;
    await waitUntil(() => hosts.includes(split), 'a later reconnect restores the still-open drawer');
    expect(split.open).to.equal(true);
  } finally {
    release();
    split.remove();
  }
});

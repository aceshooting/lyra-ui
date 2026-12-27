import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraConversationItem } from '../conversation-item/conversation-item.class.js';
import type { LyraVirtualList } from '../../lr-virtual-list.js';
import type { LyraChatThread, LyraThreadList } from '../../lr-thread-list.js';
import '../../lr-thread-list.js';

const tallThreads: LyraChatThread[] = Array.from({ length: 600 }, (_, index) => ({
  id: `t-${index}`,
  title: `Conversation ${index}`,
}));

const renderTallExcerpt = (thread: LyraChatThread) => html`
  <div style="line-height:24px;white-space:pre-line">
    ${thread.title} line 1
    line 2 with extra detail
    line 3 describing recent replies
    line 4 making this row taller than the estimate
  </div>
`;

function virtualList(host: LyraThreadList): LyraVirtualList {
  return host.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
}

function row(host: LyraThreadList, id: string): LyraConversationItem | undefined {
  return Array.from(virtualList(host).shadowRoot!.querySelectorAll<LyraConversationItem>('lr-conversation-item'))
    .find((item) => item.conversationId === id);
}

beforeEach(async () => {
  await setReducedMotion('no-preference');
});

afterEach(async () => {
  await setReducedMotion('no-preference');
});

describe('lr-thread-list reduced motion under CSS smooth scrolling', () => {
  for (const mode of ['prefers-reduced-motion', 'data-lr-motion'] as const) {
    it(`lands activeConversationId in view without a 150ms stall (${mode})`, async () => {
      if (mode === 'prefers-reduced-motion') await setReducedMotion('reduce');
      const wrapper = await fixture<HTMLElement>(html`
        <div>
          <style>
            .smooth-threads::part(viewport) {
              scroll-behavior: smooth;
            }
          </style>
          <lr-thread-list
            class="smooth-threads"
            data-lr-motion=${mode === 'data-lr-motion' ? 'reduce' : 'system'}
            label="Conversations"
            grouping="none"
            without-rename
            style="inline-size:320px;block-size:280px"
            .threads=${tallThreads}
            .renderExcerpt=${renderTallExcerpt}
          ></lr-thread-list>
        </div>
      `);
      const host = wrapper.querySelector<LyraThreadList>('lr-thread-list')!;
      for (let frame = 0; frame < 6; frame += 1) await nextFrame();
      await host.updateComplete;
      await virtualList(host).updateComplete;

      host.activeConversationId = 't-480';
      for (let frame = 0; frame < 5; frame += 1) await nextFrame();
      await host.updateComplete;
      await virtualList(host).updateComplete;

      const target = row(host, 't-480');
      expect(target === undefined, 't-480 mounted within 5 frames').to.equal(false);
      const vp = virtualList(host).scrollContainer!.getBoundingClientRect();
      const rect = target!.getBoundingClientRect();
      expect(rect.top, 't-480 inside top edge').to.be.at.least(vp.top - 2);
      expect(rect.bottom, 't-480 inside bottom edge').to.be.at.most(vp.bottom + 2);
    });

    it(`keeps End on tall rows inside the viewport (${mode})`, async () => {
      if (mode === 'prefers-reduced-motion') await setReducedMotion('reduce');
      const wrapper = await fixture<HTMLElement>(html`
        <div>
          <style>
            .smooth-end::part(viewport) {
              scroll-behavior: smooth;
            }
          </style>
          <lr-thread-list
            class="smooth-end"
            data-lr-motion=${mode === 'data-lr-motion' ? 'reduce' : 'system'}
            label="Conversations"
            grouping="none"
            without-rename
            style="inline-size:320px;block-size:280px"
            .threads=${tallThreads}
            .renderExcerpt=${renderTallExcerpt}
          ></lr-thread-list>
        </div>
      `);
      const host = wrapper.querySelector<LyraThreadList>('lr-thread-list')!;
      await waitUntil(() => row(host, 't-0') !== undefined, 'first thread mounted');
      for (let frame = 0; frame < 6; frame += 1) await nextFrame();

      const firstButton = row(host, 't-0')!.shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!;
      firstButton.focus();
      await sendKeys({ press: 'End' });

      await waitUntil(() => {
        const last = row(host, 't-599');
        const btn = last?.shadowRoot?.querySelector<HTMLElement>('[part="select-button"]');
        return btn !== null && btn !== undefined && last!.shadowRoot!.activeElement === btn;
      }, 't-599 received focus', { timeout: 3000 });

      await waitUntil(() => {
        const last = row(host, 't-599');
        if (!last) return false;
        const vp = virtualList(host).scrollContainer!.getBoundingClientRect();
        const rect = last.getBoundingClientRect();
        return rect.top >= vp.top - 2 && rect.bottom <= vp.bottom + 2;
      }, 't-599 settled inside the viewport', { timeout: 2500 });
    });
  }
});

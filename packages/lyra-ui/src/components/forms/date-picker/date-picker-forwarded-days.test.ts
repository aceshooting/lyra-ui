import { expect, fixture, waitUntil } from '@open-wc/testing';
import '../../lr-date-picker.js';

const DAY = '2026-05-15';

/** A wrapper around a picker, and the accessible name of the picker's day: only a day without content of its own has one. */
async function wrapped(content: string, light = '') {
  const wrapper = await fixture<HTMLElement>(`<div>${light}</div>`);
  wrapper.attachShadow({ mode: 'open' }).innerHTML = `<lr-date-picker value="${DAY}">${content}</lr-date-picker>`;
  const picker = wrapper.shadowRoot!.firstElementChild as HTMLElement & { updateComplete: Promise<unknown> };
  await picker.updateComplete;
  const hasContent = (): boolean => !picker.shadowRoot!.querySelector(`[data-date="${DAY}"]`)!.hasAttribute('aria-label');
  return { wrapper, hasContent };
}

describe('lr-date-picker day content that a wrapper forwards', () => {
  it('follows content that arrives in and leaves a forwarded slot', async () => {
    const { wrapper, hasContent } = await wrapped(`<slot slot="day-${DAY}"></slot>`);
    // wait-reason: proves that an empty forwarded slot stays without effect.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(hasContent(), 'an empty forwarded slot').to.equal(false);
    wrapper.innerHTML = '<span>Holiday</span>';
    await waitUntil(hasContent, 'the content that arrived');
    wrapper.replaceChildren();
    await waitUntil(() => !hasContent(), 'the content that left');
  });

  it('keeps the content of a day when only one of its two slots is emptied', async () => {
    const { wrapper, hasContent } = await wrapped(
      `<slot name="day-${DAY}" slot="day-${DAY}"></slot><span slot="day-${DAY}">Kept</span>`,
      `<span slot="day-${DAY}">More</span>`,
    );
    await waitUntil(hasContent, 'both contents');
    wrapper.replaceChildren();
    // wait-reason: proves that the change of the forwarded slot has no effect.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(hasContent()).to.equal(true);
  });
});

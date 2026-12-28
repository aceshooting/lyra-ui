import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-emoji-picker.js';
import '../../../translations/tr/forms.js';
import '../../../translations/tr/shared.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraEmojiPicker } from '../../lr-emoji-picker.js';
import { groups, manyEmojis } from '../../../../test/emoji-picker-fixtures.js';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';

const search = (el: LyraEmojiPicker): HTMLInputElement => el.shadowRoot!.querySelector('input')!;
const rows = (el: LyraEmojiPicker): number => el.shadowRoot!.querySelectorAll('[part="virtual-row"]').length;
const active = (el: LyraEmojiPicker): string | null => search(el).getAttribute('aria-activedescendant');
const key = (el: LyraEmojiPicker, name: string): void => {
  search(el).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, composed: true, cancelable: true }));
};

async function windowed(): Promise<LyraEmojiPicker> {
  const el = await fixture<LyraEmojiPicker>(html`<lr-emoji-picker .groups=${manyEmojis(1200)}></lr-emoji-picker>`);
  await waitUntil(() => rows(el) > 0, 'rows are windowed');
  await nextFrame();
  return el;
}

describe('lr-emoji-picker windowed grid at its edges', () => {
  it('clears stale built-in rows and retries a failed locale reload', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const el = document.createElement('lr-emoji-picker');
    let attempts = 0;
    Reflect.set(el, 'loadGroups', async () => {
      if (++attempts === 2) throw new Error('unavailable');
      return groups;
    });
    el.locale = 'en';
    host.append(el);
    await waitUntil(() => el.groups.length > 0);
    el.locale = 'tr';
    await waitUntil(() => attempts === 2);
    await el.updateComplete;
    expect(el.groups.length).to.equal(0);
    const retry = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="load-retry"]');
    expect(retry !== null).to.equal(true);
    retry!.click();
    await waitUntil(() => el.groups.length > 0);
    expect(attempts).to.equal(3);
  });

  for (const empty of [false, true]) {
    it(`respects external focus after a replacement with ${empty ? 'no' : 'some'} options`, async () => {
      const host = await fixture<HTMLDivElement>(html`<div><lr-emoji-picker .groups=${groups}></lr-emoji-picker><button>Next</button></div>`);
      const el = host.querySelector('lr-emoji-picker')!;
      const outside = host.querySelector('button')!;
      await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"]')!);
      el.groups = empty ? [] : groups.slice(1);
      // The application moves focus synchronously before the queued render.
      outside.focus();
      await el.updateComplete;
      expect(document.activeElement === outside).to.equal(true);
    });
  }

  it('keeps a resolving active option and keyboard selection after locale-specific filtering', async () => {
    const data = [{ key: 'letters', label: 'Letters', emojis: [{ emoji: '😀', name: 'i' }, { emoji: '😂', name: 'I' }] }];
    const el = await fixture<LyraEmojiPicker>(html`<lr-emoji-picker locale="en" .groups=${data}></lr-emoji-picker>`);
    search(el).value = 'i';
    search(el).dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    key(el, 'ArrowDown');
    expect(active(el)).to.match(/-1$/);
    el.locale = 'tr';
    await el.updateComplete;
    const stops = el.shadowRoot!.querySelectorAll('[part="emoji"][tabindex="0"]');
    expect(stops.length).to.equal(1);
    expect(active(el)).to.equal(stops[0]!.id);
    key(el, 'Enter');
    expect(el.value).to.equal('😀');
  });

  it('stays on the first and last row when an arrow would leave the grid', async () => {
    const el = await windowed();
    key(el, 'ArrowDown');
    key(el, 'ArrowUp');
    key(el, 'ArrowUp');
    await el.updateComplete;
    const first = active(el);
    key(el, 'ArrowUp');
    expect(active(el)).to.equal(first);
    const option = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"]')!;
    option.focus();
    option.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true, cancelable: true }));
    await nextFrame();
    const last = active(el);
    key(el, 'ArrowDown');
    await nextFrame();
    expect(active(el)).to.equal(last);
  });

  it('returns to the plain grid when the set shrinks, also while the window is still being built', async () => {
    const el = await windowed();
    el.groups = manyEmojis(1300);
    el.groups = groups;
    await el.updateComplete;
    expect(rows(el)).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="emoji"]').length).to.equal(3);

    el.groups = manyEmojis(1200);
    await el.updateComplete;
    el.groups = groups;
    await el.updateComplete;
    await nextFrame();
    expect(rows(el)).to.equal(0);
  });

  it('keeps the focused option when the windowed set is replaced', async () => {
    const el = await windowed();
    const option = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"][data-index="3"]')!;
    option.focus();
    const name = option.getAttribute('aria-label');
    el.groups = manyEmojis(1100);
    await el.updateComplete;
    await nextFrame();
    expect(el.shadowRoot!.activeElement?.getAttribute('aria-label')).to.equal(name);
  });

  it('survives removal before its first window is measured', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
    el.groups = manyEmojis(1200);
    wrapper.append(el);
    await el.updateComplete;
    el.remove();
    await nextFrame();
    wrapper.append(el);
    await waitUntil(() => rows(el) > 0, 'rows return with the picker');
    expect(el.shadowRoot!.querySelector('[part="grid"]')!.scrollTop).to.equal(0);
  });

  it('hydrates declarative virtual rows, scrolls them declaratively, and recalculates on initial size overrides', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const hydrated = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
    const preRoot = hydrated.attachShadow({ mode: 'open' });
    const preRow = document.createElement('div');
    preRow.setAttribute('part', 'virtual-row');
    preRoot.append(preRow);
    hydrated.style.display = 'none';
    hydrated.groups = manyEmojis(320);
    const warnings = await captureDevWarnings(async () => {
      host.append(hydrated);
      await hydrated.updateComplete;
    });
    expect(warnings.some((text) => text.includes('hydration.js'))).to.equal(true);
    expect(rows(hydrated)).to.be.greaterThan(0);

    // Scroll once while display:none (cachedGridHeight undefined -> 256 fallback), then show and scroll with measured height.
    const grid = hydrated.shadowRoot!.querySelector<HTMLElement>('[part="grid"]')!;
    grid.scrollTop = 300;
    grid.dispatchEvent(new Event('scroll'));
    await nextFrame();
    await hydrated.updateComplete;

    hydrated.style.display = '';
    await nextFrame();
    await nextFrame();
    grid.scrollTop = 1200;
    grid.dispatchEvent(new Event('scroll'));
    await nextFrame();
    await hydrated.updateComplete;
    expect(rows(hydrated)).to.be.greaterThan(0);
    const stops = hydrated.shadowRoot!.querySelectorAll('[part="emoji"][tabindex="0"]');
    expect(stops.length).to.equal(1);
    expect(stops[0]!.id).to.equal(active(hydrated));
    expect(stops[0]!.getAttribute('data-index')).to.equal('0');
    expect(grid.scrollTop).to.be.greaterThan(0);
    key(hydrated, 'ArrowDown');
    hydrated.style.width = '240px';
    await nextFrame();
    await nextFrame();
    hydrated.size = 'l';
    await hydrated.updateComplete;
    expect(hydrated.getAttribute('size')).to.equal('l');

    // Initial virtualized mount with property size='l' reflects size during update and re-syncs probe geometry.
    const sized = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
    sized.size = 'l';
    sized.groups = manyEmojis(300);
    host.append(sized);
    await sized.updateComplete;
    await nextFrame();
    await nextFrame();
    expect(sized.getAttribute('size')).to.equal('l');
    expect(rows(sized)).to.be.greaterThan(0);
  });

  it('applies fast-path disabled, value, and label updates and defers offscreen focus reveal in windowed mode', async () => {
    const rawGroups = manyEmojis(1200);
    const el = await fixture<LyraEmojiPicker>(html`<lr-emoji-picker .groups=${rawGroups}></lr-emoji-picker>`);
    await waitUntil(() => rows(el) > 0, 'rows are windowed');
    await nextFrame();
    el.disabled = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"]')!.disabled).to.equal(true);
    el.disabled = false;
    await el.updateComplete;

    const targetEmoji = el.groups[0]!.emojis[1]!.emoji;
    el.value = targetEmoji;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"][data-index="1"]')!.getAttribute('aria-selected')).to.equal('true');

    el.label = 'Reactions';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="form-control-label"]')!.textContent).to.include('Reactions');

    // Preserve a focused item (via its original raw object) moved far down the virtual list so revealRange schedules scrollFrame.
    const focused = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"][data-index="2"]')!;
    focused.focus();
    const keptRaw = rawGroups[0]!.emojis[2]!;
    const prefix = manyEmojis(260)[0]!.emojis;
    el.groups = [{ key: 'shifted', label: 'Shifted', emojis: [...prefix, keptRaw] }];
    await el.updateComplete;
    await nextFrame();
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="grid"]')!.scrollTop).to.be.greaterThan(0);
  });

  it('handles pre-render focus, unfocused blur, blank placeholders, load retry focus, hidden grids, and interrupted batches', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    // Pre-render focus() defers until rendered; blur() while unfocused is a no-op.
    const pre = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
    pre.groups = groups;
    pre.searchPlaceholder = '   ';
    host.append(pre);
    pre.focus();
    await pre.updateComplete;
    expect(pre.shadowRoot!.activeElement === search(pre)).to.equal(true);
    expect(search(pre).placeholder).to.equal(search(pre).getAttribute('aria-label'));
    search(pre).blur();
    pre.blur();

    // Non-emoji click inside grid and disabled search-clear click do nothing.
    pre.shadowRoot!.querySelector<HTMLElement>('[part="group-label"]')!.click();
    expect(pre.value).to.equal('');
    search(pre).value = 'grin';
    search(pre).dispatchEvent(new Event('input', { bubbles: true }));
    await pre.updateComplete;
    const clearBtn = pre.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]')!;
    pre.disabled = true;
    clearBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await pre.updateComplete;
    expect(search(pre).value).to.equal('grin');
    pre.disabled = false;
    await pre.updateComplete;
    pre.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]')!.click();
    await pre.updateComplete;
    expect(search(pre).value).to.equal('');

    // Emptying groups while a grid button is focused moves focus to the search input.
    const option = pre.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"]')!;
    option.focus();
    pre.groups = [];
    await pre.updateComplete;
    expect(pre.shadowRoot!.activeElement === search(pre)).to.equal(true);

    // Synchronous ArrowDown before Lit renders newly assigned groups hits the zero-button guard cleanly.
    pre.groups = groups;
    key(pre, 'ArrowDown');
    await pre.updateComplete;
    // Synchronous End when groups grew past rendered buttons hits the non-virtualized missing-target fallback.
    const firstBtn = pre.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"]')!;
    firstBtn.focus();
    pre.groups = [{
      key: 'grown',
      label: 'Grown',
      emojis: [...groups[0]!.emojis, ...groups[1]!.emojis, { emoji: '🔥', name: 'fire' }, { emoji: '🚀', name: 'rocket' }],
    }];
    firstBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true, cancelable: true }));
    await pre.updateComplete;

    // Focused load-retry button ignores clicks while disabled, then moves focus to search when enabled.
    const failing = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
    let attempts = 0;
    Reflect.set(failing, 'loadGroups', () => {
      attempts += 1;
      return attempts === 1 ? Promise.resolve({ reason: 'failed' }) : Promise.resolve(groups);
    });
    host.append(failing);
    await waitUntil(() => Boolean(failing.shadowRoot?.querySelector('[part="load-retry"]')), 'retry button appears');
    const retryBtn = failing.shadowRoot!.querySelector<HTMLButtonElement>('[part="load-retry"]')!;
    failing.disabled = true;
    retryBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(attempts).to.equal(1);
    failing.disabled = false;
    await failing.updateComplete;
    retryBtn.focus();
    retryBtn.click();
    await waitUntil(() => failing.groups.length > 0, 'retry loads groups');
    expect(failing.shadowRoot!.activeElement === search(failing)).to.equal(true);
    // Calling blur() while disconnected takes the null shadowRoot path cleanly.
    failing.remove();
    failing.blur();

    // Exceeding the 64-group admission limit after mount renders [part="limit"] and announces politely.
    const limited = await fixture<LyraEmojiPicker>(html`<lr-emoji-picker .groups=${groups}></lr-emoji-picker>`);
    await limited.updateComplete;
    limited.groups = Array.from({ length: 65 }, (_, i) => ({
      key: `g-${i}`,
      label: `Group ${i}`,
      emojis: [{ emoji: '😀', name: `face ${i}` }],
    }));
    await limited.updateComplete;
    expect(limited.shadowRoot!.querySelector('[part="limit"]') !== null).to.equal(true);
    limited.remove();

    // Disconnecting while an async built-in load is pending clears pendingGroupsLoad cleanly.
    const pending = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
    Reflect.set(pending, 'loadGroups', () => new Promise(() => {}));
    host.append(pending);
    pending.remove();
    expect(pending.isConnected).to.equal(false);

    // Hidden virtualized grid (0x0 layout box) falls back safely without caching zero dimensions.
    const hidden = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
    hidden.style.display = 'none';
    hidden.groups = manyEmojis(300);
    host.append(hidden);
    await hidden.updateComplete;
    expect(rows(hidden)).to.be.greaterThan(0);
    hidden.remove();

    // Shrinking during a queued virtual batch hits read/write guards, rescheduling hits cancelVirtualBatch,
    // leaving virtual mode while a batch is queued cancels it, disconnecting cancels a pending batch,
    // disconnected update samples scrollTop, and synchronous End before spacer renders returns early in syncVirtualRows.
    const batched = await fixture<LyraEmojiPicker>(html`<lr-emoji-picker .groups=${groups}></lr-emoji-picker>`);
    await batched.updateComplete;
    batched.groups = manyEmojis(300);
    await Promise.resolve();
    batched.groups = groups;
    await Promise.resolve();
    await batched.updateComplete;
    expect(rows(batched)).to.equal(0);

    // Leave virtual mode synchronously via performUpdate while cancelVirtualBatch is pending (hits line 1214).
    const flushSync = (picker: LyraEmojiPicker): void => {
      (picker as unknown as { performUpdate(): void }).performUpdate();
    };
    batched.groups = manyEmojis(300);
    await Promise.resolve();
    batched.groups = groups;
    flushSync(batched);
    await batched.updateComplete;
    expect(rows(batched)).to.equal(0);

    // Non-virtualized scrollable grid transitions synchronously to virtualized groups before render,
    // then ArrowDown/End triggers setActiveIndex -> syncVirtualRows() while [part="virtual-spacer"] is not yet mounted.
    batched.groups = manyEmojis(80);
    await batched.updateComplete;
    const preSpacerGrid = batched.shadowRoot!.querySelector<HTMLElement>('[part="grid"]')!;
    preSpacerGrid.scrollTop = 0;
    const preSpacerOption = batched.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"]')!;
    preSpacerOption.focus();
    batched.groups = manyEmojis(300);
    preSpacerOption.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true, cancelable: true }));
    await batched.updateComplete;
    await Promise.resolve();

    // Schedule two virtual batches in the same microtask turn so scheduleVirtualBatch cancels the prior batch.
    batched.groups = groups;
    await batched.updateComplete;
    batched.groups = manyEmojis(300);
    await Promise.resolve();
    batched.groups = manyEmojis(305);
    flushSync(batched);
    await Promise.resolve();
    await batched.updateComplete;
    expect(rows(batched)).to.be.greaterThan(0);

    // Disconnect while a virtual batch is queued (hits resetOwnerRealmResources cancelVirtualBatch),
    // then update groups while disconnected so syncVirtualRows samples scrollTop directly.
    batched.groups = manyEmojis(300);
    await Promise.resolve();
    batched.remove();
    batched.groups = manyEmojis(310);
    await batched.updateComplete;
    expect(batched.isConnected).to.equal(false);
  });
});

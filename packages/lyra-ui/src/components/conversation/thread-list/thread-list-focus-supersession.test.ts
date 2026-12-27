import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { twoFrames } from '../../../../test/frames.js';
import '../../lr-thread-list.js';
import type { LyraThreadList } from '../../lr-thread-list.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';

const threads = Array.from({ length: 60 }, (_, index) => ({ id: `thread-${index}`, title: `Thread ${index}` }));

async function longList(): Promise<{ wrapper: HTMLElement; list: LyraThreadList; button: (id: string) => HTMLElement }> {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <style>lr-thread-list::part(row) { block-size: 48px; overflow: hidden; }</style>
    <button type="button">Outside</button>
    <lr-thread-list searchable style="block-size:260px;inline-size:360px" grouping="none" .threads=${threads}></lr-thread-list>
  </div>`);
  const list = wrapper.querySelector<LyraThreadList>('lr-thread-list')!;
  await waitUntil(() => list.itemElement('thread-0'));
  await list.itemElement('thread-0')!.updateComplete;
  const button = (id: string): HTMLElement => list.itemElement(id)!.shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!;
  await focusByKeyboard(button('thread-0'));
  return { wrapper, list, button };
}

const press = (target: Element, key: string): boolean => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
};
const focused = (list: LyraThreadList, id: string): boolean => list.itemElement(id)?.matches(':focus-within') ?? false;

describe('lr-thread-list pending row focus', () => {
  it('lets the latest boundary key win when an earlier one is still scrolling', async () => {
    const { list, button } = await longList();
    const origin = button('thread-0');
    expect(press(origin, 'End')).to.equal(true);
    expect(press(origin, 'Home')).to.equal(true);
    await twoFrames();
    await waitUntil(() => focused(list, 'thread-0'));
    expect(press(button('thread-0'), 'End')).to.equal(true);
    expect(press(button('thread-0'), 'End')).to.equal(true);
    await waitUntil(() => focused(list, 'thread-59'));
  });

  it('drops a pending boundary move when the search field asks for the first match', async () => {
    const { list, button } = await longList();
    press(button('thread-0'), 'End');
    expect(press(list.shadowRoot!.querySelector('[part="search-input"]')!, 'ArrowDown')).to.equal(true);
    await waitUntil(() => focused(list, 'thread-0'));
    await twoFrames();
    expect(focused(list, 'thread-59')).to.equal(false);
  });

  it('gives up a pending move once focus goes elsewhere or the list changes document', async () => {
    const { wrapper, list, button } = await longList();
    const outside = wrapper.querySelector('button')!;
    press(button('thread-0'), 'End');
    outside.focus();
    await twoFrames();
    await list.updateComplete;
    expect(document.activeElement === outside).to.equal(true);

    await waitUntil(() => list.itemElement('thread-0') ?? list.itemElement('thread-59'));
    const row = list.itemElement('thread-0') ? 'thread-0' : 'thread-59';
    await focusByKeyboard(button(row));
    const frame = document.createElement('iframe');
    frame.title = 'Adopting document';
    wrapper.append(frame);
    press(button(row), row === 'thread-0' ? 'End' : 'Home');
    frame.contentDocument!.body.append(list);
    await twoFrames();
    expect(frame.contentDocument!.activeElement === list).to.equal(false);
  });

  it('renders medium rows for a cleared size and leaves keys alone without rows', async () => {
    const list = await fixture<LyraThreadList>(html`<lr-thread-list .threads=${threads.slice(0, 2)}></lr-thread-list>`);
    (list as unknown as { size: unknown }).size = null;
    await list.updateComplete;
    await waitUntil(() => list.itemElement('thread-0'));
    expect(list.itemElement('thread-0')!.size).to.equal('m');

    const empty = await fixture<LyraThreadList>(html`<lr-thread-list><span id="note">No threads</span></lr-thread-list>`);
    for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End']) expect(press(empty.querySelector('#note')!, key), key).to.equal(false);
  });

  it('focuses End, Home, and search ArrowDown targets across 600 rows when viewport CSS enables smooth scrolling', async () => {
    const many = Array.from({ length: 600 }, (_, index) => ({
      id: `thread-${index}`,
      title: `Thread ${index}`,
    }));
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <style>
        lr-thread-list::part(viewport) { scroll-behavior: smooth; }
      </style>
      <lr-thread-list
        searchable
        style="block-size:260px;inline-size:360px"
        grouping="none"
        .threads=${many}
      ></lr-thread-list>
    </div>`);
    const list = wrapper.querySelector<LyraThreadList>('lr-thread-list')!;
    await waitUntil(() => list.itemElement('thread-0') !== null);
    await list.itemElement('thread-0')!.updateComplete;
    await twoFrames();

    const virtualList = list.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
    const viewport = virtualList.scrollContainer!;
    expect(getComputedStyle(viewport).scrollBehavior).to.equal('smooth');
    expect(list.itemElement('thread-599') === null).to.equal(true);

    const focusedRowId = (): string => {
      const rendered = virtualList.renderedRows.flatMap((row) => [
        ...row.querySelectorAll('lr-conversation-item'),
      ]);
      return rendered.find((row) => row.matches(':focus-within'))?.conversationId ?? 'none';
    };

    const rowInViewport = (id: string): boolean => {
      const row = list.itemElement(id);
      if (!row) return false;
      const vpRect = viewport.getBoundingClientRect();
      const rowRect = row.getBoundingClientRect();
      return rowRect.top >= vpRect.top - 1.5 && rowRect.bottom <= vpRect.bottom + 1.5;
    };

    const waitForFocusedRow = async (id: string, action: string): Promise<void> => {
      try {
        await waitUntil(
          () => focused(list, id) && rowInViewport(id),
          `${action} focuses ${id} inside a smooth-scrolling viewport`,
          { timeout: 2500 },
        );
      } catch {
        expect(
          {
            focusedId: focusedRowId(),
            inViewport: rowInViewport(id),
            mounted: list.itemElement(id) !== null,
            scrollTop: Math.round(viewport.scrollTop),
          },
          `${action} under smooth viewport`,
        ).to.deep.equal({
          focusedId: id,
          inViewport: true,
          mounted: true,
          scrollTop: Math.round(viewport.scrollTop),
        });
      }
    };

    await focusByKeyboard(
      list.itemElement('thread-0')!.shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!,
    );
    await sendKeys({ press: 'End' });
    await waitForFocusedRow('thread-599', 'End');
    await twoFrames();
    expect(focusedRowId()).to.equal('thread-599');
    expect(rowInViewport('thread-599')).to.equal(true);

    await sendKeys({ press: 'Home' });
    await waitForFocusedRow('thread-0', 'Home');
    await twoFrames();
    expect(focusedRowId()).to.equal('thread-0');
    expect(rowInViewport('thread-0')).to.equal(true);

    await sendKeys({ press: 'End' });
    await waitForFocusedRow('thread-599', 'second End');
    const searchInput = list.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
    await focusByKeyboard(searchInput);
    await sendKeys({ press: 'ArrowDown' });
    await waitForFocusedRow('thread-0', 'search ArrowDown');
    await twoFrames();
    expect(focusedRowId()).to.equal('thread-0');
    expect(rowInViewport('thread-0')).to.equal(true);
  });
});

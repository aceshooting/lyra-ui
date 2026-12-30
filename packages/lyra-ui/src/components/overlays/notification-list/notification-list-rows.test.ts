import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-notification-list.js';
import type { LyraAvatar } from '../../media/avatar/avatar.class.js';
import type { LyraNotificationList, NotificationListItem } from './notification-list.class.js';

const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const createdAt = new Date('2025-01-02T03:04:05Z');
const items: readonly NotificationListItem[] = [
  { id: 'one', title: 'Review complete', actor: 'Riley', excerpt: 'Ready to share.', createdAt, read: false, href: '#review' },
  { id: 'two', title: 'Storage almost full', createdAt, read: true },
  { id: 'three', title: 'A new comment', createdAt: 'invalid', read: false, href: 'javascript:void 0' },
];
const visuals: readonly NotificationListItem[] = [
  { ...items[0]!, avatarSrc: PIXEL, avatarInitials: 'RI' },
  { ...items[1]!, iconName: 'calendar', variant: 'warning' },
  { ...items[2]!, avatarInitials: 'AC' },
  { id: 'four', title: 'Plain reminder', createdAt, read: true, avatarSrc: 'javascript:void 0' },
];

const all = (host: LyraNotificationList, selector: string): HTMLElement[] =>
  Array.from(host.shadowRoot!.querySelectorAll<HTMLElement>(selector));
const row = (host: LyraNotificationList, id: string): HTMLElement => all(host, `[data-notification-id="${id}"]`)[0]!;
const target = (host: LyraNotificationList, id: string): HTMLElement =>
  row(host, id).querySelector<HTMLElement>('[part="item-action"]')!;
const inbox = (list = items): Promise<LyraNotificationList> =>
  fixture<LyraNotificationList>(html`<lr-notification-list row-activation .items=${list}></lr-notification-list>`);
const hitAt = (host: LyraNotificationList, element: Element): Element | null => {
  const rect = element.getBoundingClientRect();
  return host.shadowRoot!.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
};

describe('lr-notification-list rows', () => {
  afterEach(() => resetMouse());

  it('keeps the separate actions and adds nothing while the options are unset', async () => {
    const host = await fixture<LyraNotificationList>(html`<lr-notification-list .items=${items}></lr-notification-list>`);
    expect([host.rowActivation, host.withoutReadActions]).to.deep.equal([false, false]);
    expect(all(host, '[part="item-action"], [part="avatar"], lr-avatar, lr-icon, li [id]').length).to.equal(0);
    expect(all(host, 'lr-button[data-open]').length).to.equal(3);
    expect(all(host, 'lr-button[data-read-one]').length).to.equal(2);
    expect(all(host, 'lr-button[data-read-all]').length).to.equal(1);
    expect(getComputedStyle(row(host, 'one')).position).to.equal('static');
    expect(getComputedStyle(row(host, 'one').querySelector('.body')!).display).to.equal('contents');
  });

  it('covers each row with one link or button named by its title', async () => {
    const host = await inbox();
    expect(all(host, '[part="item-action"]').map(element => element.localName)).to.deep.equal(['a', 'button', 'button']);
    expect(target(host, 'one').getAttribute('href')).to.equal('#review');
    expect(all(host, 'lr-button[data-open]').length).to.equal(0);
    expect(target(host, 'one').textContent!.trim()).to.equal('Review complete');
    const described = target(host, 'one').getAttribute('aria-describedby')!.split(' ')
      .map(id => host.shadowRoot!.getElementById(id)!.getAttribute('part'));
    expect(described).to.deep.equal(['unread-marker', 'metadata']);
    for (const id of ['one', 'two', 'three']) {
      const item = row(host, id);
      const box = item.getBoundingClientRect();
      for (const x of [box.left + 3, box.right - 3]) {
        for (const y of [box.top + 3, box.bottom - 3]) {
          expect(host.shadowRoot!.elementFromPoint(x, y) === target(host, id), `${id} corner`).to.equal(true);
        }
      }
    }
    const marker = row(host, 'one').querySelector('[part="unread-marker"]')!;
    expect(hitAt(host, marker) === target(host, 'one')).to.equal(true);
    const read = row(host, 'one').querySelector('[data-read-one]')!;
    expect(hitAt(host, read) === read).to.equal(true);
    expect(read.closest('a, button') === null).to.equal(true);
  });

  it('names a row without a title by its ID', async () => {
    const host = await inbox([{ ...items[0]!, title: ' ' }]);
    expect(target(host, 'one').getAttribute('aria-label')).to.equal('one');
  });

  it('opens from anywhere in the row while the read action stays separate', async () => {
    const host = await inbox();
    const log: string[] = [];
    host.addEventListener('lr-notification-open', event => {
      log.push(`open ${event.detail.id} ${event.detail.href ?? ''}`.trim());
      event.preventDefault();
    });
    host.addEventListener('lr-notification-read-request', event => log.push(`read ${event.detail.ids.join()}`));
    const press = async (element: Element, count: number): Promise<void> => {
      const rect = element.getBoundingClientRect();
      const position: [number, number] = [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)];
      await sendMouse({ type: 'click', position });
      await waitUntil(() => log.length === count);
    };
    const hash = location.hash;
    await press(row(host, 'one').querySelector('[part="excerpt"]')!, 1);
    await press(row(host, 'one').querySelector('[data-read-one]')!, 2);
    await press(row(host, 'two').querySelector('[part="metadata"]')!, 3);
    expect(log).to.deep.equal(['open one #review', 'read one', 'open two']);
    expect(location.hash).to.equal(hash);
  });

  it('leaves modified and middle clicks on a link to the browser', async () => {
    const host = await inbox();
    const opened: string[] = [];
    host.addEventListener('lr-notification-open', event => {
      opened.push(event.detail.id);
      event.preventDefault();
    });
    // Observed after the component: whether it vetoed the native action, which is then stopped here.
    const vetoed: boolean[] = [];
    const observe = (event: Event): void => {
      vetoed.push(event.defaultPrevented);
      event.preventDefault();
    };
    host.addEventListener('click', observe);
    host.addEventListener('auxclick', observe);
    const send = (id: string, type: string, init: MouseEventInit): boolean => target(host, id).dispatchEvent(
      new MouseEvent(type, { bubbles: true, composed: true, cancelable: true, ...init }));
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }]) send('one', 'click', init);
    send('one', 'auxclick', { button: 1 });
    expect(vetoed).to.deep.equal([false, false, false, false]);
    expect(opened).to.deep.equal([]);
    send('one', 'click', {});
    send('two', 'click', { shiftKey: true });
    expect(vetoed.slice(4)).to.deep.equal([true, true]);
    expect(opened).to.deep.equal(['one', 'two']);
  });

  it('has one tab stop per row without read actions and keeps the unread markers', async () => {
    const host = await fixture<LyraNotificationList>(html`<lr-notification-list
      row-activation without-read-actions .items=${items}></lr-notification-list>`);
    expect(all(host, 'lr-button').length).to.equal(0);
    expect(all(host, 'a, button').length).to.equal(3);
    expect(all(host, '[part="unread-marker"]').length).to.equal(2);
    expect(host.unreadCount).to.equal(2);
    host.rowActivation = false;
    await host.updateComplete;
    expect(all(host, 'lr-button[data-open]').length).to.equal(3);
    expect(all(host, '[data-read-one], [data-read-all]').length).to.equal(0);
  });

  it('keeps focus on the row when its control is replaced or its read action goes away', async () => {
    const host = await inbox();
    await focusByKeyboard(target(host, 'one'));
    host.items = items.map(item => item.id === 'one' ? { ...item, href: undefined } as unknown as NotificationListItem : item);
    await host.updateComplete;
    expect(host.shadowRoot!.activeElement?.localName).to.equal('button');
    const read = row(host, 'one').querySelector('[data-read-one]')!;
    await focusByKeyboard(read.shadowRoot!.querySelector('button')!);
    host.withoutReadActions = true;
    await host.updateComplete;
    expect(host.shadowRoot!.activeElement === target(host, 'one')).to.equal(true);
    host.items = host.items.slice(1);
    await host.updateComplete;
    expect(host.shadowRoot!.activeElement?.getAttribute('part')).to.equal('label');
  });

  it('paints hover, press and focus on the whole row', async () => {
    const host = await inbox();
    const item = row(host, 'one');
    const background = (): string => getComputedStyle(item).backgroundColor;
    const resting = background();
    await hoverUntilMatched(target(host, 'one'), 'the row is hovered');
    await waitUntil(() => background() !== resting && item.getAnimations().length === 0);
    const hovered = background();
    await sendMouse({ type: 'down' });
    await waitUntil(() => background() !== hovered && background() !== resting);
    await sendMouse({ type: 'up' });
    await focusByKeyboard(target(host, 'two'));
    const overlay = getComputedStyle(target(host, 'two'), '::after');
    expect(overlay.outlineStyle).to.equal('solid');
    expect(Number.parseFloat(overlay.outlineOffset)).to.be.below(0);
  });

  it('marks the hovered row in forced colors', async function () {
    if (!(await enterForcedColors())) this.skip();
    try {
      const host = await inbox();
      await hoverUntilMatched(target(host, 'one'), 'the row is hovered');
      expect(getComputedStyle(row(host, 'one')).outlineStyle).to.equal('solid');
    } finally {
      await setForcedColors('none');
    }
  });

  it('keeps 44px row and read targets on touch screens', async () => {
    const host = await inbox([{ ...items[2]!, title: 'Hi' }, { ...items[1]!, createdAt: 'invalid' }]);
    const restore = forceCoarsePointer(host);
    try {
      const read = all(host, '[data-read-one]')[0]!.shadowRoot!.querySelector('button')!;
      for (const element of [...all(host, 'li'), read]) {
        expect(element.getBoundingClientRect().height).to.be.at.least(43.9);
      }
    } finally {
      restore();
    }
  });

  it('renders decorative avatars and reserves their width in every row once one exists', async () => {
    const host = await inbox(visuals);
    const wrappers = all(host, '[part="avatar"]');
    expect(wrappers.map(element => element.getAttribute('aria-hidden'))).to.deep.equal(Array(4).fill('true'));
    const avatars = all(host, 'lr-avatar') as LyraAvatar[];
    expect(avatars.map(({ image, initials, variant }) => [image, initials, variant])).to.deep.equal([
      [PIXEL, 'RI', 'neutral'], ['', '', 'warning'], ['', 'AC', 'neutral'],
    ]);
    expect(avatars[1]!.querySelector('lr-icon')!.getAttribute('name')).to.equal('calendar');
    expect(avatars[0]!.shadowRoot!.querySelector('[part="image"]')!.getAttribute('src')).to.equal(PIXEL);
    expect(wrappers[3]!.childElementCount).to.equal(0);
    const starts = all(host, '[part="title"]').map(element => Math.round(element.getBoundingClientRect().left));
    expect(new Set(starts).size).to.equal(1);
    expect(hitAt(host, wrappers[0]!) === target(host, 'one')).to.equal(true);

    host.items = items;
    await host.updateComplete;
    expect(all(host, '[part="avatar"]').length).to.equal(0);
  });

  for (const direction of ['ltr', 'rtl']) {
    for (const rowActivation of [false, true]) {
      it(`fits 320px and is accessible in ${direction}${rowActivation ? ' with row activation' : ''}`, async () => {
        const wrapper = await fixture<HTMLElement>(html`<div dir=${direction} style="inline-size: 320px">
          <lr-notification-list ?row-activation=${rowActivation} .items=${[
            ...visuals, { ...visuals[0]!, id: 'long', title: 'w'.repeat(100), excerpt: 'long'.repeat(60) },
          ]}></lr-notification-list></div>`);
        const host = wrapper.querySelector('lr-notification-list')!;
        await host.updateComplete;
        const base = all(host, '[part="base"]')[0]!;
        expect(base.scrollWidth).to.be.at.most(base.clientWidth);
        const avatar = all(host, '[part="avatar"]')[0]!.getBoundingClientRect();
        const title = all(host, '[part="title"]')[0]!.getBoundingClientRect();
        expect(title.top).to.be.below(avatar.bottom);
        expect(direction === 'ltr' ? avatar.right <= title.left : avatar.left >= title.right).to.equal(true);
        await expect(host).to.be.accessible();
      });
    }
  }

  it('caps rendered notifications at 200 with a localized limit notice and caches row URL parsing across unrelated updates', async () => {
    const many: NotificationListItem[] = Array.from({ length: 500 }, (_, index) => ({
      id: `n-${index}`,
      title: `Alert ${index}`,
      createdAt,
      read: index % 2 === 0,
      href: `#alert-${index}`,
      avatarSrc: index < 5 ? PIXEL : undefined,
    }));
    const host = await fixture<LyraNotificationList>(html`<lr-notification-list .items=${many}></lr-notification-list>`);
    await host.updateComplete;
    expect(all(host, '[part~="item"]').length).to.equal(200);
    const limit = host.shadowRoot!.querySelector<HTMLElement>('.limit');
    expect(limit?.textContent?.trim()).to.equal('Only the first 200 items are shown.');

    const OrigURL = globalThis.URL;
    let urlConstructions = 0;
    globalThis.URL = class CountingURL extends OrigURL {
      constructor(url: string | URL, base?: string | URL) {
        super(url, base);
        urlConstructions += 1;
      }
    } as typeof URL;
    try {
      host.withoutReadActions = true;
      await host.updateComplete;
      host.rowActivation = true;
      await host.updateComplete;
      expect(urlConstructions, 'unrelated re-renders reuse the cached row projection').to.equal(0);
    } finally {
      globalThis.URL = OrigURL;
    }
  });

  it('only parses new destinations when expanding the same notification list', async () => {
    const rows = Array.from({ length: 450 }, (_, index) => ({
      id: `row-${index}`, title: 'Alert', createdAt: '', read: true, href: `https://example.test/destination-${index}`,
    }));
    const host = await inbox(rows);
    await host.updateComplete;
    const OriginalURL = globalThis.URL;
    const parsed: string[] = [];
    globalThis.URL = class extends OriginalURL {
      constructor(url: string | URL, base?: string | URL) {
        super(url, base);
        if (typeof url === 'string' && url.startsWith('https://example.test/destination-')) parsed.push(url);
      }
    };
    try {
      for (let step = 0; step < 2; step += 1) {
        all(host, '[data-show-more]')[0]!.click();
        await host.updateComplete;
      }
    } finally {
      globalThis.URL = OriginalURL;
    }
    expect(parsed).to.deep.equal(rows.slice(200).map(({ href }) => href));
    expect(target(host, 'row-449').getAttribute('href')).to.equal('https://example.test/destination-449');
  });

  it('adds rows with "Show more", keeps focus in the list, and marks every unread item read', async () => {
    const many: NotificationListItem[] = Array.from({ length: 450 }, (_, index) => ({
      id: `n-${index}`, title: `Alert ${index}`, createdAt, read: index < 300,
    }));
    const host = await fixture<LyraNotificationList>(html`<lr-notification-list .items=${many}></lr-notification-list>`);
    await host.updateComplete;
    const more = (): HTMLElement | undefined => all(host, '[data-show-more]')[0];
    expect(more()!.textContent!.trim()).to.equal('Show more');
    await focusByKeyboard(more()!);
    more()!.click();
    await host.updateComplete;
    expect(all(host, '[part~="item"]').length).to.equal(400);
    expect(all(host, '.limit')[0]!.textContent!.trim()).to.equal('Only the first 400 items are shown.');
    expect(host.shadowRoot!.activeElement === more(), 'focus stays on a button that stays').to.equal(true);

    more()!.click();
    await host.updateComplete;
    expect(all(host, '[part~="item"]').length).to.equal(450);
    expect(all(host, '[data-show-more], .limit').length).to.equal(0);
    await waitUntil(() => host.shadowRoot!.activeElement?.closest<HTMLElement>('[data-notification-id]')?.dataset['notificationId'] === 'n-400',
      'focus moves to the first added row');

    host.items = many.slice(0, 449);
    await host.updateComplete;
    expect(all(host, '[part~="item"]').length, 'new data keeps the opened length').to.equal(449);
    host.items = many;
    await host.updateComplete;
    let ids: readonly string[] = [];
    host.addEventListener('lr-notification-read-request', (event) => { ids = event.detail.ids; });
    all(host, '[data-read-all]')[0]!.click();
    expect([ids.length, host.unreadCount]).to.deep.equal([150, 150]);
  });
});

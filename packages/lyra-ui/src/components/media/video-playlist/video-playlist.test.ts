import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { aTimeout, fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-video-playlist.js';
import type { LyraVideoPlaylist } from '../../lr-video-playlist.js';
import type { LyraVideo } from '../../lr-video.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { childVideos, media, items, settle, stubPlayback, press } from '../../../../test/video-playlist-fixtures.js';

for (const action of ['click', 'Enter', ' ']) {
  it(`activates the rendered video after insertion during ${action} capture`, async () => {
    const el = await fixture<LyraVideoPlaylist>(html`
      <lr-video-playlist><lr-video title="A"></lr-video><lr-video title="B"></lr-video></lr-video-playlist>
    `);
    await settle(el);
    const row = items(el)[1]!;
    await focusByKeyboard(row);
    const changes: number[] = [];
    el.addEventListener('lr-video-change', event => changes.push(event.detail.currentIndex));
    el.addEventListener(action === 'click' ? 'click' : 'keydown', () => {
      el.prepend(document.createElement('lr-video'));
    }, { capture: true, once: true });
    if (action === 'click') row.click();
    else press(row, action);
    await settle(el);
    expect(changes).to.deep.equal([2]);
    expect(childVideos(el).filter(video => !video.hidden).map(video => video.title)).to.deep.equal(['B']);
  });
}

it('preserves a listener selection when activation replaces a removed current video', async () => {
  const el = await fixture<LyraVideoPlaylist>(html`
    <lr-video-playlist><lr-video title="A"></lr-video><lr-video title="B"></lr-video><lr-video title="C"></lr-video></lr-video-playlist>
  `);
  await settle(el);
  const changes: number[] = [];
  el.addEventListener('lr-video-change', event => {
    changes.push(event.detail.currentIndex);
    if (changes.length === 1) el.goTo(0);
  });
  const row = items(el)[2]!;
  childVideos(el)[0]!.remove();
  row.click();
  await settle(el);
  expect(changes).to.deep.equal([1, 0]);
  expect(childVideos(el)[0]!.hidden).to.equal(false);
});

describe('lr-video-playlist automatic advance', () => {
  // Ends the first video and reports whether the playlist moved on to the second one.
  async function advancesOnEnded(el: LyraVideoPlaylist): Promise<boolean> {
    await settle(el);
    const [a, b] = childVideos(el);
    stubPlayback(a!);
    const bPlayback = stubPlayback(b!);
    a!.dispatchEvent(new Event('ended'));
    await aTimeout(0);
    return !b!.hidden && bPlayback.playCalls === 1;
  }

  it('keeps without-auto-advance authoritative with the retired attribute present', async () => {
    const el = await fixture<LyraVideoPlaylist>(html`
      <lr-video-playlist auto-advance without-auto-advance>
        <lr-video title="A"></lr-video><lr-video title="B"></lr-video>
      </lr-video-playlist>
    `);
    expect(el.withoutAutoAdvance).to.be.true;
    expect(await advancesOnEnded(el)).to.be.false;
  });
});

describe('lr-video-playlist inert handling', () => {
  it('skips an inert video while every enabled row remains in the sequential Tab order', async () => {
    const el = await fixture<LyraVideoPlaylist>(html`
      <lr-video-playlist>
        <lr-video title="One"></lr-video><lr-video title="Two" inert></lr-video><lr-video title="Three"></lr-video>
      </lr-video-playlist>
    `);
    await settle(el);
    let buttons = items(el);
    // The row standing in for inert content is itself disabled, so it refuses focus outright --
    // which is exactly why arrow navigation must never step onto it.
    expect(buttons[1]!.disabled).to.be.true;
    expect(buttons.map((button) => button.tabIndex)).to.deep.equal([0, -1, 0]);

    buttons[0]!.focus();
    expect(press(buttons[0]!, 'ArrowDown').defaultPrevented).to.be.true;
    await el.updateComplete;
    buttons = items(el);
    expect(el.shadowRoot!.activeElement === buttons[2]).to.be.true;
    expect(buttons.map((button) => button.tabIndex)).to.deep.equal([0, -1, 0]);

    press(buttons[2]!, 'ArrowUp');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === items(el)[0]).to.be.true;
  });

  it('never activates an inert video, and steps past it on next()', async () => {
    const el = await fixture<LyraVideoPlaylist>(html`
      <lr-video-playlist>
        <lr-video title="One"></lr-video><lr-video title="Two" inert></lr-video><lr-video title="Three"></lr-video>
      </lr-video-playlist>
    `);
    await settle(el);
    el.goTo(1);
    await settle(el);
    expect(childVideos(el)[1]!.hidden).to.be.true;

    el.next();
    await settle(el);
    expect(childVideos(el)[1]!.hidden).to.be.true;
    expect(childVideos(el)[2]!.hidden).to.be.false;
  });

  it('rehomes arrow-navigation focus when the row it sits on becomes inert', async () => {
    const el = await fixture<LyraVideoPlaylist>(html`
      <lr-video-playlist>
        <lr-video title="One"></lr-video><lr-video title="Two"></lr-video>
      </lr-video-playlist>
    `);
    await settle(el);
    items(el)[0]!.focus();

    childVideos(el)[0]!.inert = true;
    await settle(el);
    await settle(el);

    const buttons = items(el);
    expect(buttons[0]!.disabled).to.be.true;
    expect(buttons.map((button) => button.tabIndex)).to.deep.equal([-1, 0]);
    expect(el.shadowRoot!.activeElement === buttons[1]).to.be.true;
  });

  it('keeps the active video playable when an ancestor inerts the whole playlist', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <lr-video-playlist>
          <lr-video title="One"></lr-video><lr-video title="Two"></lr-video>
        </lr-video-playlist>
      </div>
    `);
    const el = wrapper.querySelector('lr-video-playlist') as LyraVideoPlaylist;
    await settle(el);
    expect(childVideos(el)[0]!.hidden).to.be.false;

    // A modal inerting the page behind it inerts every child alike. Treating them all as
    // unavailable would drop the active video, pause it, and unload its media element.
    wrapper.inert = true;
    el.iconLibrary = 'system-2';
    await settle(el);

    expect(items(el)[0]!.disabled).to.be.false;
    expect(items(el)[0]!.tabIndex).to.equal(0);
    expect(childVideos(el)[0]!.hidden).to.be.false;
  });

  it('leaves host focus() and click() inert when every row is disabled', async () => {
    const el = await fixture<LyraVideoPlaylist>(html`
      <lr-video-playlist>
        <lr-video title="One" inert></lr-video><lr-video title="Two" inert></lr-video>
      </lr-video-playlist>
    `);
    await settle(el);
    expect(items(el).map((button) => button.disabled)).to.deep.equal([true, true]);
    let changes = 0;
    el.addEventListener('lr-video-change', () => { changes += 1; });

    el.focus();
    el.click();
    el.blur();
    await settle(el);

    expect(el.shadowRoot!.activeElement === null).to.be.true;
    expect(changes).to.equal(0);
    expect(childVideos(el).map((video) => video.hidden)).to.deep.equal([true, true]);
  });
});

it('forwards host focus()/blur()/click() to the arrow-navigation playlist row and re-dispatches its focus/blur with no prefixed alias', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <lr-video-playlist>
        <lr-video title="First"></lr-video>
        <lr-video title="Second"></lr-video>
      </lr-video-playlist>
    </div>
  `);
  const el = wrapper.querySelector('lr-video-playlist') as LyraVideoPlaylist;
  await settle(el);
  const nativeEvents: FocusEvent[] = [];
  const aliases: string[] = [];
  const sequence: string[] = [];
  wrapper.addEventListener('focus', (event) => {
    nativeEvents.push(event as FocusEvent);
    sequence.push('focus');
  });
  wrapper.addEventListener('blur', (event) => {
    nativeEvents.push(event as FocusEvent);
    sequence.push('blur');
  });
  wrapper.addEventListener('lr-focus', () => {
    aliases.push('lr-focus');
  });
  wrapper.addEventListener('lr-blur', () => {
    aliases.push('lr-blur');
  });

  el.focus();
  expect(el.shadowRoot!.activeElement === items(el)[0]).to.equal(true);

  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);

  const changed = oneEvent(el, 'lr-video-change');
  el.goTo(1);
  await changed;
  await settle(el);
  el.focus();
  expect(el.shadowRoot!.activeElement === items(el)[1], 'focus follows the arrow-navigation row').to.equal(true);

  let clicks = 0;
  items(el)[1]!.addEventListener('click', () => {
    clicks += 1;
  });
  el.click();
  expect(clicks, 'click() activates the arrow-navigation row').to.equal(1);
  expect(nativeEvents.map((event) => event.type)).to.deep.equal(['focus', 'blur', 'focus']);
  expect(nativeEvents.every((event) => event instanceof FocusEvent)).to.be.true;
  expect(nativeEvents.every((event) => event.target === el && event.bubbles && event.composed)).to.be.true;
  expect(sequence).to.deep.equal(['focus', 'blur', 'focus']);
  expect(aliases, 'lr-focus/lr-blur compatibility aliases must not fire').to.deep.equal([]);
});

function unavailableActiveElement(root: ShadowRoot): () => void {
  const descriptor = Object.getOwnPropertyDescriptor(root, 'activeElement');
  Object.defineProperty(root, 'activeElement', {
    configurable: true,
    get() { throw new TypeError('Unavailable activeElement'); },
  });
  return () => {
    if (descriptor) Object.defineProperty(root, 'activeElement', descriptor);
    else Reflect.deleteProperty(root, 'activeElement');
  };
}

it('reconciles children without an unhandled error when shadowRoot.activeElement throws (e.g. a downstream consumer\'s happy-dom test environment)', async () => {
  const el = await fixture<LyraVideoPlaylist>(html`
    <lr-video-playlist>
      <lr-video title="First"></lr-video>
    </lr-video-playlist>
  `);
  await settle(el);
  const restore = unavailableActiveElement(el.shadowRoot!);
  const errors: ErrorEvent[] = [];
  const onError = (event: ErrorEvent): void => {
    errors.push(event);
  };
  window.addEventListener('error', onError);
  try {
    const video = document.createElement('lr-video') as LyraVideo;
    video.title = 'Second';
    el.append(video);
    await settle(el);
  } finally {
    window.removeEventListener('error', onError);
    restore();
  }
  expect(
    errors.filter((event) => event.message.includes('Unavailable activeElement')),
    'no uncaught error should escape reconcileChildren()'
  ).to.deep.equal([]);
  expect(childVideos(el).length).to.equal(2);
});

expectStaleAttribute('lr-video-playlist', 'auto-advance');

describe('lr-video-playlist remediation', () => {
  const pair = () => html`
    <lr-video-playlist>
      <lr-video title="First" src="https://example.test/a.mp4"></lr-video>
      <lr-video title="Second" src="https://example.test/b.mp4"></lr-video>
    </lr-video-playlist>
  `;

  it('keeps focus inside the playlist when the focused video is swapped out', async () => {
    const el = await fixture<LyraVideoPlaylist>(pair());
    await settle(el);
    const first = childVideos(el)[0]!;
    const play = first.shadowRoot!.querySelector<HTMLButtonElement>('[data-control="play"], [part="poster-play-button"]')!;
    await focusByKeyboard(play);
    expect(first.shadowRoot!.activeElement === play).to.equal(true);
    el.next();
    await settle(el);
    await aTimeout(0);
    const active = deepActiveElementIn(document);
    const inside = active !== null && active !== document.body && (el.contains(active) || el.shadowRoot!.contains(active));
    expect(inside).to.equal(true);
  });

  it('moves focus to the final current row after two immediate video changes', async () => {
    const el = await fixture<LyraVideoPlaylist>(html`<lr-video-playlist>
      <lr-video title="First"></lr-video><lr-video title="Second"></lr-video><lr-video title="Third"></lr-video>
    </lr-video-playlist>`);
    await settle(el);
    const first = childVideos(el)[0]!;
    const play = first.shadowRoot!.querySelector<HTMLButtonElement>('[data-control="play"], [part="poster-play-button"]')!;
    await focusByKeyboard(play);
    el.next();
    el.next();
    await settle(el);
    await waitUntil(() => el.shadowRoot!.activeElement === items(el)[2], 'focus follows the final active video');
    expect(childVideos(el).map(video => video.hidden)).to.deep.equal([true, true, false]);
  });

  it('isolates the row title direction and clamps arrow keys at the ends', async () => {
    const el = await fixture<LyraVideoPlaylist>(pair());
    await settle(el);
    const rows = items(el);
    expect(rows[0]!.querySelector('[part="playlist-title"]')!.getAttribute('dir')).to.equal('auto');
    await focusByKeyboard(rows[1]!);
    rows[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    await settle(el);
    expect(el.shadowRoot!.activeElement === rows[1]).to.equal(true);
    const home = new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true });
    rows[1]!.dispatchEvent(home);
    await settle(el);
    expect(home.defaultPrevented).to.equal(true);
    expect(el.shadowRoot!.activeElement === rows[0]).to.equal(true);
  });

  it('keeps dir="auto" playlist titles aligned with the RTL inline-start edge beside the thumbnail', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div dir="rtl" style="inline-size: 640px">
        <lr-video-playlist>
          <lr-video title="Getting started with Lyra"></lr-video>
          <lr-video title="Build an accessible conversation"></lr-video>
        </lr-video-playlist>
      </div>
    `);
    const el = wrapper.querySelector('lr-video-playlist') as LyraVideoPlaylist;
    await settle(el);
    const title = items(el)[0]!.querySelector<HTMLElement>('[part="playlist-title"]')!;
    expect(title.getAttribute('dir')).to.equal('auto');
    expect(getComputedStyle(title).textAlign).to.equal('right');
    const range = document.createRange();
    range.selectNodeContents(title);
    expect(title.getBoundingClientRect().right - range.getBoundingClientRect().right).to.be.at.most(4);
  });
});

describe('non-current row state tokens', () => {
  it('paints hovered and pressed non-current rows from their own tokens', async () => {
    const el = await fixture<LyraVideoPlaylist>(html`
      <lr-video-playlist
        data-lr-theme-scope
        style="--lr-transition-fast: 0s; --lr-video-playlist-item-hover-bg: rgb(10, 20, 30); --lr-video-playlist-item-hover-border-color: rgb(40, 50, 60); --lr-video-playlist-item-active-bg: rgb(70, 80, 90); --lr-video-playlist-item-current-border-color: rgb(200, 100, 50)"
      >
        <lr-video title="First"></lr-video>
        <lr-video title="Second"></lr-video>
      </lr-video-playlist>
    `);
    await settle(el);
    const [current, other] = items(el);
    try {
      await hoverUntilMatched(current!, 'the current row never took the pointer hover state');
      await waitUntil(() => getComputedStyle(current!).borderTopColor === 'rgb(200, 100, 50)', 'current row lost its own border under hover');
      expect(getComputedStyle(current!).backgroundColor).to.not.equal('rgb(10, 20, 30)');
      await hoverUntilMatched(other!, 'the non-current row never took the pointer hover state');
      await waitUntil(() => getComputedStyle(other!).backgroundColor === 'rgb(10, 20, 30)', 'hover background token never painted');
      expect(getComputedStyle(other!).borderTopColor).to.equal('rgb(40, 50, 60)');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(other!).backgroundColor === 'rgb(70, 80, 90)', 'pressed background token never painted');
    } finally {
      await resetMouse();
    }
  });
});

it('keeps the current item distinguishable under forced colors', async () => {
  const live = await fixture<LyraVideoPlaylist>(html`
    <lr-video-playlist>
      <lr-video title="One"></lr-video>
      <lr-video title="Two"></lr-video>
    </lr-video-playlist>
  `);
  await settle(live);
  const seeded = await fixture<LyraVideoPlaylist>(html`
    <lr-video-playlist .items=${[{ title: 'One' }, { title: 'Two' }]}></lr-video-playlist>
  `);
  await waitUntil(() => items(seeded).length === 2, 'both seeded rows render');
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const [current, other] = items(live).map((button) => getComputedStyle(button));
    expect(current!.backgroundColor).not.to.equal(other!.backgroundColor);
    expect(current!.outlineStyle).to.equal('solid');
    expect(other!.outlineStyle).to.equal('none');

    // Seeded rows remain disabled until live children adopt them, so forced colors keep disabled
    // Canvas/GrayText contrast while distinguishing the current row with a solid GrayText outline.
    const [seededCurrent, seededOther] = items(seeded).map((button) => getComputedStyle(button));
    expect(seededCurrent!.outlineStyle).to.equal('solid');
    expect(seededOther!.outlineStyle).to.equal('none');
  } finally {
    await setForcedColors('none');
  }
});

describe('lr-video-playlist row cursor, activation and row paint', () => {
  const POSTER = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const frames = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

  it('treats a Tab-focused row as the cursor for host focus methods and inert rehoming', async () => {
    const el = await fixture<LyraVideoPlaylist>(html`
      <lr-video-playlist>
        <lr-video title="One"></lr-video><lr-video title="Two"></lr-video><lr-video title="Three"></lr-video>
      </lr-video-playlist>
    `);
    await settle(el);
    await focusByKeyboard(items(el)[2]!);
    el.blur();
    expect(el.shadowRoot!.activeElement === null, 'blur() releases the focused row').to.equal(true);
    el.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute('data-index'), 'focus() returns to the cursor row').to.equal('2');

    await focusByKeyboard(items(el)[1]!);
    childVideos(el)[1]!.inert = true;
    await settle(el);
    await settle(el);
    expect(el.shadowRoot!.activeElement?.getAttribute('data-index'), 'focus stays on an enabled row').to.equal('0');
  });

  it('activates once for a held Enter or Space key', async () => {
    const el = await fixture<LyraVideoPlaylist>(html`
      <lr-video-playlist><lr-video title="One"></lr-video><lr-video title="Two"></lr-video></lr-video-playlist>
    `);
    await settle(el);
    let changes = 0;
    el.addEventListener('lr-video-change', () => { changes += 1; });
    for (const key of ['Enter', ' ']) {
      const event = new KeyboardEvent('keydown', { key, repeat: true, bubbles: true, composed: true, cancelable: true });
      items(el)[1]!.dispatchEvent(event);
      expect(event.defaultPrevented, `${key} repeat is still consumed`).to.equal(true);
    }
    expect(changes).to.equal(0);
  });

  it('ignores Shift+Enter and Shift+Space instead of switching playlist items', async () => {
    const el = await fixture<LyraVideoPlaylist>(html`
      <lr-video-playlist><lr-video title="One"></lr-video><lr-video title="Two"></lr-video></lr-video-playlist>
    `);
    await settle(el);
    let changes = 0;
    el.addEventListener('lr-video-change', () => { changes += 1; });
    for (const key of ['Enter', ' ']) {
      const event = new KeyboardEvent('keydown', { key, shiftKey: true, bubbles: true, composed: true, cancelable: true });
      items(el)[1]!.dispatchEvent(event);
      expect(event.defaultPrevented, `Shift+${key} is consumed without activating`).to.equal(true);
    }
    expect(changes).to.equal(0);
    expect(childVideos(el)[0]!.hidden).to.equal(false);
    expect(childVideos(el)[1]!.hidden).to.equal(true);
  });

  it('binds the duration flush, keeps a disabled current row painted under the pointer, and inks current-row text in forced colors', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap">
      <lr-video-playlist data-lr-theme-scope style="--lr-transition-fast: 0s"
        .items=${[{ title: 'One', poster: POSTER, duration: 65 }, { title: 'Two', poster: POSTER }]}></lr-video-playlist>
    </div>`);
    const el = wrapper.querySelector<LyraVideoPlaylist>('lr-video-playlist')!;
    await waitUntil(() => items(el).length === 2, 'both seeded rows render');
    const current = items(el)[0]!;
    expect(current.disabled).to.equal(true);
    expect(renderedTemplateWhitespace(current)).to.deep.equal([]);
    const resting = getComputedStyle(current).backgroundColor;
    try {
      await hoverUntilMatched(current, 'the disabled current row never took the pointer hover state');
      await frames();
      expect(getComputedStyle(current).backgroundColor).to.equal(resting);
    } finally {
      await resetMouse();
    }
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const ink = getComputedStyle(current).color;
      for (const part of ['playlist-title', 'playlist-duration']) {
        expect(getComputedStyle(current.querySelector(`[part="${part}"]`)!).color, part).to.equal(ink);
      }
    } finally {
      await setForcedColors('none');
    }
  });
});

describe('seed snapshot and restart hardening', () => {
  it('snapshots seed items so later caller mutation does not reach the rows', async () => {
    const seed = [{ title: 'First' }, { title: 'Second' }];
    const el = await fixture<LyraVideoPlaylist>(html`<lr-video-playlist .items=${seed}></lr-video-playlist>`);
    expect(items(el).length).to.equal(2);
    (seed as Array<{ title: string }>).push({ title: 'Third' });
    seed[0]!.title = 'Mutated';
    el.requestUpdate();
    await el.updateComplete;
    expect(items(el).map((button) => button.getAttribute('aria-label'))).to.deep.equal(['First', 'Second']);
    expect(Object.isFrozen(el.items)).to.equal(true);
  });

  it('fails closed on revoked proxies and throwing accessors instead of throwing from render', async () => {
    const el = await fixture<LyraVideoPlaylist>(html`<lr-video-playlist></lr-video-playlist>`);
    const revocable = Proxy.revocable([{ title: 'Hidden' }], {});
    revocable.revoke();
    el.items = revocable.proxy as never;
    await el.updateComplete;
    expect(items(el).length).to.equal(0);
    const hostile = { get title(): string { throw new Error('hostile'); }, poster: 'https://example.test/p.jpg' };
    const entryRevoked = Proxy.revocable({ title: 'Gone' }, {});
    entryRevoked.revoke();
    el.items = [hostile, entryRevoked.proxy, { title: 'Kept' }] as never;
    await el.updateComplete;
    expect(items(el).map((button) => button.getAttribute('aria-label'))).to.deep.equal(['Video 1', 'Kept']);
  });

  it('bounds the seed it retains', () => {
    const el = document.createElement('lr-video-playlist') as LyraVideoPlaylist;
    el.items = Array.from({ length: 10_050 }, (_, index) => ({ title: `Item ${index}` }));
    expect(el.items.length).to.equal(10_000);
    expect(el.items[0]!.title).to.equal('Item 0');
    expect(el.items[9_999]!.title).to.equal('Item 9999');
    expect(Object.isFrozen(el.items)).to.equal(true);
  });

  it('does not replay a repeat-one video after a seek listener removes the playlist', async () => {
    const el = await fixture<LyraVideoPlaylist>(html`
      <lr-video-playlist repeat="one"><lr-video title="Only"></lr-video></lr-video-playlist>
    `);
    await settle(el);
    const video = childVideos(el)[0]!;
    const playback = stubPlayback(video);
    Object.defineProperty(media(video), 'currentTime', { configurable: true, value: 9, writable: true });
    video.addEventListener('timeupdate', () => { el.remove(); }, { once: true });
    video.dispatchEvent(new Event('ended'));
    expect(el.isConnected).to.equal(false);
    expect(playback.playCalls).to.equal(0);
  });

  it('renders no template whitespace in seeded or live rows under white-space: pre', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre"><lr-video-playlist
      .items=${[{ title: 'One', duration: 65 }, { title: 'Two' }]}></lr-video-playlist></div>`);
    const el = wrapper.querySelector('lr-video-playlist')!;
    await el.updateComplete;
    expect(renderedTemplateWhitespace(el)).to.deep.equal([]);
  });
});

it('reads at most 10,000 slots of a sparse or malformed items assignment', async () => {
  const el = document.createElement('lr-video-playlist') as LyraVideoPlaylist;
  for (const malformed of [undefined, 7]) {
    let reads = 0;
    const items = new Proxy([{ title: 'First' }] as unknown[], {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'length') return Reflect.getOwnPropertyDescriptor(target, key);
        reads++;
        return key === '0' ? Reflect.getOwnPropertyDescriptor(target, key)
          : malformed === undefined ? undefined : { configurable: true, enumerable: true, writable: true, value: malformed };
      },
    });
    Reflect.set(items, 'length', 30_000);
    el.items = items as never;
    expect(el.items.map(item => item.title)).to.deep.equal(['First']);
    expect(reads).to.be.at.most(10_000);
  }
});

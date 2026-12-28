import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-emoji-picker.js';
import type { LyraEmojiPicker, EmojiPickerGroup } from '../../lr-emoji-picker.js';
import { styles } from './emoji-picker.styles.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusAfterPointer, focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { readScrollbarColor, readScrollbarWidth } from '../../../../test/scrollbar-reporting.js';
import { groups, requiredItem, fixtureGroup, fixtureEmoji, created, manyEmojis, rowOffsets, connectEmojiPicker } from '../../../../test/emoji-picker-fixtures.js';

afterEach(() => {
  for (const el of created) el.remove();
  created.length = 0;
});

expectLocaleFallback('tr', ['clear', 'emojiPickerGridLabel', 'emojiPickerSearchLabel', 'emojiPickerSearchPlaceholder']);

expectLocaleFallback('ja', [
  'clear',
  'emojiPickerEmpty',
  'emojiPickerGridLabel',
  'emojiPickerGroupSmileysEmotion',
  'emojiPickerSearchLabel',
  'emojiPickerSearchPlaceholder',
]);

it('contains a throwing shadow-root activeElement getter while replacing groups', async () => {
  const el = await connectEmojiPicker();
  const root = el.shadowRoot!;
  const prior = Object.getOwnPropertyDescriptor(root, 'activeElement');
  let unavailable = true;
  Object.defineProperty(root, 'activeElement', {
    configurable: true,
    get(): Element {
      if (unavailable) throw new TypeError('active element unavailable');
      return {} as Element;
    },
  });
  try {
    el.groups = [];
    await el.updateComplete;
    unavailable = false;
    el.groups = [];
    await el.updateComplete;
    expect(el.groups).to.deep.equal([]);
  } finally {
    if (prior) Object.defineProperty(root, 'activeElement', prior);
    else delete (root as unknown as { activeElement?: unknown }).activeElement;
  }
});

it('renders the inherited pressed-emoji hook while a direct host value still wins', async () => {
  const wrapper = document.createElement('div');
  wrapper.style.setProperty('--lr-emoji-picker-pressed-bg', 'rgb(1, 2, 3)');
  created.push(wrapper);
  document.body.append(wrapper);

  const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
  (el as unknown as { loadGroups: () => Promise<EmojiPickerGroup[] | null> }).loadGroups = () =>
    Promise.resolve(null);
  el.groups = groups;
  wrapper.append(el);
  await el.updateComplete;
  const emoji = el.shadowRoot!.querySelector('[part="emoji"]') as HTMLButtonElement;
  const rect = emoji.getBoundingClientRect();
  const position: [number, number] = [
    Math.round(rect.left + rect.width / 2),
    Math.round(rect.top + rect.height / 2),
  ];

  try {
    await sendMouse({ type: 'move', position });
    await sendMouse({ type: 'down' });
    await waitUntil(() => getComputedStyle(emoji).backgroundColor === 'rgb(1, 2, 3)');

    el.style.setProperty('--lr-emoji-picker-pressed-bg', 'rgb(4, 5, 6)');
    await waitUntil(() => getComputedStyle(emoji).backgroundColor === 'rgb(4, 5, 6)');
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});

it('leaves the resting search border and fill at the shared tokens when the hooks are unset', async () => {
  const el = await connectEmojiPicker();
  const search = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
  const sharedBorder = getComputedStyle(el).getPropertyValue('--lr-color-border').trim();
  const sharedFill = getComputedStyle(el).getPropertyValue('--lr-color-surface').trim();
  const borderProbe = document.createElement('div');
  borderProbe.style.color = sharedBorder;
  const fillProbe = document.createElement('div');
  fillProbe.style.color = sharedFill;
  el.shadowRoot!.append(borderProbe, fillProbe);
  const resolvedBorder = getComputedStyle(borderProbe).color;
  const resolvedFill = getComputedStyle(fillProbe).color;
  borderProbe.remove();
  fillProbe.remove();

  expect(getComputedStyle(search).borderTopColor).to.equal(resolvedBorder);
  expect(getComputedStyle(search).backgroundColor).to.equal(resolvedFill);
});

it('lets a consumer retint the resting search border and fill through component hooks', async () => {
  const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
  // Set before the first connect/render, not after: [part='search'] eases border-color, so a
  // later mutation would be read mid-transition instead of at its settled target value.
  el.style.setProperty('--lr-emoji-picker-search-border-color', 'rgb(1, 2, 3)');
  el.style.setProperty('--lr-emoji-picker-search-fill', 'rgb(4, 5, 6)');
  created.push(el);
  document.body.append(el);
  await el.updateComplete;
  const search = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
  expect(getComputedStyle(search).borderTopColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(search).backgroundColor).to.equal('rgb(4, 5, 6)');
});

it('paints no box-shadow on the search field by default', async () => {
  const el = await connectEmojiPicker();
  const search = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
  expect(getComputedStyle(search).boxShadow).to.equal('none');
});

it('paints the shared focus-halo hook on the focused search field', async () => {
  const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
  el.style.setProperty('--lr-form-control-focus-shadow', '0 0 0 3px rgb(20, 22, 24)');
  created.push(el);
  document.body.append(el);
  await el.updateComplete;
  const search = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
  search.focus();
  await waitUntil(
    () => getComputedStyle(search).boxShadow.includes('rgb(20, 22, 24)'),
    'the focused search field never painted the halo',
  );
});

it('forwards host focus, blur, and click to the live search control with disabled guards', async () => {
  const el = await connectEmojiPicker();
  const search = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
  let clicks = 0;
  search.addEventListener('click', () => clicks++);

  el.focus({ preventScroll: true });
  expect(el.shadowRoot!.activeElement === search).to.be.true;
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.be.true;
  el.click();
  expect(clicks).to.equal(1);

  el.disabled = true;
  el.focus();
  el.click();
  expect(el.shadowRoot!.activeElement === null).to.be.true;
  expect(clicks).to.equal(1);
});

it('scales every emoji tier while keeping the shared hit-area floor', async () => {
  const expected: Record<string, string> = {
    '2xs': '36px',
    xs: '36px',
    s: '36px',
    m: '36px',
    l: '48px',
    xl: '56px',
  };
  for (const [size, px] of Object.entries(expected)) {
    const el = await connectEmojiPicker();
    el.groups = groups;
    el.setAttribute('size', size);
    await el.updateComplete;
    const emoji = el.shadowRoot!.querySelector('[part="emoji"]') as HTMLElement;
    expect(getComputedStyle(emoji).blockSize, `size=${size}`).to.equal(px);
  }
});

it('accepts the Web Awesome size spellings, rendering small/medium/large as s/m/l', async () => {
  const pairs: ReadonlyArray<readonly [string, string]> = [
    ['small', 's'],
    ['medium', 'm'],
    ['large', 'l'],
  ];
  const measure = async (size: string): Promise<string> => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    el.setAttribute('size', size);
    await el.updateComplete;
    const emoji = el.shadowRoot!.querySelector('[part="emoji"]') as HTMLElement;
    return getComputedStyle(emoji).blockSize;
  };
  for (const [alias, step] of pairs) {
    expect(await measure(alias), `emoji block-size for ${alias}`).to.equal(await measure(step));
  }
});

it('defaults to size "m" and reflects a size attribute', async () => {
  const el = await connectEmojiPicker();
  expect(el.size).to.equal('m');
  el.setAttribute('size', 's');
  await el.updateComplete;
  expect(el.size).to.equal('s');
});

it('defaults to value "" (unset, matching FormAssociated\'s native-<input>-like contract) and empty groups', async () => {
  const el = await connectEmojiPicker();
  expect(el.value).to.equal('');
  expect(el.groups).to.deep.equal([]);
});

it('renders one button per emoji, grouped under a heading per group', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="emoji"]').length).to.equal(3);
  const headings = [...el.shadowRoot!.querySelectorAll('[part="group-label"]')].map((h) => h.textContent);
  expect(headings).to.deep.equal(['Smileys', 'Animals']);
});

it('owns a bounded frozen snapshot of consumer emoji groups', async () => {
  const source = [{
    key: 'custom',
    label: 'Custom',
    emojis: [{ emoji: '🧪', name: 'test tube', shortcodes: ['test'] }],
  }];
  const el = await connectEmojiPicker();
  el.groups = source;
  await el.updateComplete;
  source[0]!.label = 'Forged';
  source[0]!.emojis[0]!.name = 'forged item';
  source[0]!.emojis.push({ emoji: '💥', name: 'collision', shortcodes: [] });
  expect(el.groups).to.deep.equal([{
    key: 'custom',
    label: 'Custom',
    emojis: [{ emoji: '🧪', name: 'test tube', shortcodes: ['test'] }],
  }]);
  expect(Object.isFrozen(el.groups)).to.be.true;
  expect(Object.isFrozen(el.groups[0]!.emojis)).to.be.true;
  expect(el.shadowRoot!.querySelectorAll('[part="emoji"]')).to.have.lengthOf(1);
});

it('treats a non-array groups source as empty rather than throwing', async () => {
  const el = await connectEmojiPicker();
  el.groups = 'not-an-array' as unknown as EmojiPickerGroup[];
  await el.updateComplete;
  expect(el.groups).to.deep.equal([]);
});

it('drops malformed or hostile group/item entries from a snapshot while keeping valid ones reachable', async () => {
  const hostileGroup: Record<string, unknown> = {};
  Object.defineProperty(hostileGroup, 'key', {
    enumerable: true,
    get(): string {
      throw new Error('hostile group getter');
    },
  });
  const hostileItem: Record<string, unknown> = {};
  Object.defineProperty(hostileItem, 'emoji', {
    enumerable: true,
    get(): string {
      throw new Error('hostile item getter');
    },
  });
  const source = [
    null,
    'not-an-object',
    { key: 'incomplete' }, // missing label/emojis
    hostileGroup,
    {
      key: 'mixed',
      label: 'Mixed',
      emojis: [
        null,
        'not-an-object',
        { emoji: 'x' }, // missing name
        hostileItem,
        { emoji: '🍕', name: 'pizza' },
      ],
    },
  ];
  const el = await connectEmojiPicker();
  el.groups = source as unknown as EmojiPickerGroup[];
  await el.updateComplete;

  expect(el.groups).to.deep.equal([
    { key: 'mixed', label: 'Mixed', emojis: [{ emoji: '🍕', name: 'pizza' }] },
  ]);
});

it('virtualizes large emoji sets while keeping the full option count in ARIA metadata', async () => {
  const largeGroup: EmojiPickerGroup = {
    key: 'large',
    label: 'Large set',
    emojis: Array.from({ length: 500 }, (_, index) => ({ emoji: `😀${index}`, name: `emoji ${index}` })),
  };
  const el = await connectEmojiPicker();
  el.groups = [largeGroup];
  await el.updateComplete;

  const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
  const buttons = el.shadowRoot!.querySelectorAll('[part="emoji"]');
  expect(el.shadowRoot!.querySelector('[part="virtual-spacer"]')).to.exist;
  expect(buttons.length).to.be.lessThan(500);
  expect(buttons[0]!.getAttribute('aria-setsize')).to.equal('500');
  expect(grid.scrollHeight).to.be.greaterThan(0);
});

it('is form-associated, participating in an ancestor form.elements', async () => {
  const form = document.createElement('form');
  const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
  (el as unknown as { loadGroups: () => Promise<EmojiPickerGroup[] | null> }).loadGroups = () => Promise.resolve(null);
  form.append(el);
  created.push(form);
  document.body.append(form);
  await el.updateComplete;
  expect(Array.from(form.elements)).to.include(el);
});

it('sets value and fires lr-change when an emoji is picked', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups;
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector('[part="emoji"]') as HTMLButtonElement;
  const eventPromise = oneEvent(el, 'lr-change');
  button.click();
  const event = await eventPromise;
  expect(el.value).to.equal('😀');
  expect(event.detail).to.deep.equal({ value: '😀', previousValue: '' });
});

it('keeps programmatic value assignments silent across native and prefixed value events', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups;
  await el.updateComplete;
  const seen: string[] = [];
  for (const name of ['input', 'change', 'lr-input', 'lr-change'] as const) {
    el.addEventListener(name, () => seen.push(name));
  }

  el.value = '🐶';
  await el.updateComplete;

  expect(el.value).to.equal('🐶');
  expect(seen).to.deep.equal([]);
});

it('keeps committed aria-selected state separate from roving active navigation', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups;
  await el.updateComplete;
  const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')];
  requiredItem(buttons, 0, 'first emoji button').click();
  await el.updateComplete;
  expect(buttons.map((button) => button.getAttribute('aria-selected'))).to.deep.equal([
    'true',
    'false',
    'false',
  ]);

  const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
  grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(requiredItem(buttons, 1, 'second emoji button').hasAttribute('data-active')).to.be.true;
  expect(buttons.map((button) => button.getAttribute('aria-selected'))).to.deep.equal([
    'true',
    'false',
    'false',
  ]);

  el.value = '🐶';
  await el.updateComplete;
  expect(buttons.map((button) => button.getAttribute('aria-selected'))).to.deep.equal([
    'false',
    'false',
    'true',
  ]);
});

it('gives each emoji button the shared minimum hit area without enlarging the glyph', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups;
  el.style.setProperty('--lr-emoji-picker-item-size', '1rem');
  el.style.setProperty('--lr-emoji-picker-glyph-size', '0.75rem');
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector('[part="emoji"]') as HTMLElement;
  expect(getComputedStyle(button).minInlineSize).to.equal('36px');
  expect(getComputedStyle(button).minBlockSize).to.equal('36px');
  expect(getComputedStyle(button).inlineSize).to.equal('36px');
  expect(getComputedStyle(button).blockSize).to.equal('36px');
  expect(getComputedStyle(button).fontSize).to.equal('12px');
});

it('clips cross-axis overflow instead of creating a phantom horizontal grid scrollbar', async () => {
  const el = await connectEmojiPicker();
  el.style.inlineSize = '2rem';
  el.groups = groups;
  await el.updateComplete;
  const grid = el.shadowRoot!.querySelector<HTMLElement>('[part="grid"]')!;
  expect(grid.scrollWidth).to.be.greaterThan(grid.clientWidth);
  expect(getComputedStyle(grid).overflowX).to.equal('hidden');
});

it('reads the theme-level scrollbar hook on the grid, defaulting to its own stable/auto pair', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups;
  await el.updateComplete;
  const grid = el.shadowRoot!.querySelector<HTMLElement>('[part="grid"]')!;
  const computed = getComputedStyle(grid);
  expect(computed.scrollbarGutter).to.equal('stable');
  expect(readScrollbarWidth(grid, '[part="grid"]')).to.equal('auto');
  expect(readScrollbarColor(grid) ?? 'auto').to.equal('auto');
});

it('lets a --lr-theme-scrollbar-width/-gutter ancestor override retune the grid', async () => {
  const wrapper = document.createElement('div');
  wrapper.style.setProperty('--lr-theme-scrollbar-width', 'thin');
  wrapper.style.setProperty('--lr-theme-scrollbar-gutter', 'auto');
  wrapper.style.setProperty('--lr-theme-scrollbar-color', 'rgb(255, 0, 0) rgb(0, 0, 255)');
  created.push(wrapper);
  document.body.append(wrapper);

  const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
  (el as unknown as { loadGroups: () => Promise<EmojiPickerGroup[] | null> }).loadGroups = () =>
    Promise.resolve(null);
  el.groups = groups;
  wrapper.append(el);
  await el.updateComplete;
  const grid = el.shadowRoot!.querySelector<HTMLElement>('[part="grid"]')!;
  const computed = getComputedStyle(grid);
  expect(readScrollbarWidth(grid, '[part="grid"]')).to.equal('thin');
  expect(computed.scrollbarGutter).to.equal('auto');
  const color = readScrollbarColor(grid);
  if (color === null) expect(CSS.supports('scrollbar-color', 'red blue')).to.equal(false);
  else expect(color).to.equal('rgb(255, 0, 0) rgb(0, 0, 255)');
});

it('localizes the search label, grid label, and empty-state message via .strings', async () => {
  const el = await connectEmojiPicker();
  // The deliberate `[]` opt-out, which is what renders the ordinary empty state. Leaving `groups`
  // unset would instead land on the peer-load-failure surface, since this helper's default loader
  // resolves `null`.
  el.groups = [];
  el.strings = {
    emojiPickerSearchLabel: 'Filtrer les emoji',
    emojiPickerGridLabel: 'Emoji disponibles',
    emojiPickerEmpty: 'Aucun emoji trouvé',
  };
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('[part="search"]')!;
  const grid = el.shadowRoot!.querySelector('[part="grid"]')!;
  expect(input.getAttribute('aria-label')).to.equal('Filtrer les emoji');
  expect(grid.getAttribute('aria-label')).to.equal('Emoji disponibles');
  expect(el.shadowRoot!.querySelector('[part="empty"]')!.textContent).to.equal('Aucun emoji trouvé');
});

it('localizes auto-loaded headings through private provenance without exposing label keys', async () => {
  const el = await connectEmojiPicker(() =>
    Promise.resolve([
      { key: '0', label: 'Smileys & Emotion', emojis: [{ emoji: '😀', name: 'grinning face' }] },
      { key: '9', label: 'Flags', emojis: [{ emoji: '🏳️', name: 'white flag' }] },
    ]),
  );
  await waitUntil(() => el.groups.length === 2, 'auto-loaded groups never arrived');
  await el.updateComplete;
  expect(el.groups.every((group) => !('labelKey' in group))).to.be.true;
  expect([...el.shadowRoot!.querySelectorAll('[part="group-label"]')].map((h) => h.textContent!.trim())).to.deep.equal([
    'Smileys & Emotion',
    'Flags',
  ]);
  el.strings = { emojiPickerGroupSmileysEmotion: 'Émotions', emojiPickerGroupFlags: 'Drapeaux' };
  await el.updateComplete;
  expect([...el.shadowRoot!.querySelectorAll('[part="group-label"]')].map((h) => h.textContent!.trim())).to.deep.equal([
    'Émotions',
    'Drapeaux',
  ]);
});

it('localizes the fallback heading for a built-in group id with no registered label, via .strings', async () => {
  // '42' is not one of emojibase's own ids (0-9, all mapped in BUILT_IN_GROUP_LABEL_KEYS) -- the
  // loader can only supply a bare numeric placeholder for it (see emoji-data-loader.test.ts), so the
  // localized "Group {group}" phrasing has to come from the picker's own groupLabel() at render time.
  const el = await connectEmojiPicker(() =>
    Promise.resolve([{ key: '42', label: '42', emojis: [{ emoji: '🛸', name: 'flying saucer' }] }]),
  );
  await waitUntil(() => el.groups.length === 1, 'auto-loaded groups never arrived');
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="group-label"]')!.textContent!.trim()).to.equal('Group 42');

  el.strings = { emojiPickerGroupUnknown: 'Groupe {group}' };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="group-label"]')!.textContent!.trim()).to.equal('Groupe 42');
});

it('keeps a consumer-supplied label verbatim even for a built-in numeric key', async () => {
  const el = await connectEmojiPicker();
  el.groups = [{ key: '0', label: 'My own zero group', emojis: fixtureGroup(0).emojis }];
  el.strings = { emojiPickerGroupSmileysEmotion: 'Émotions' };
  await el.updateComplete;
  expect([...el.shadowRoot!.querySelectorAll('[part="group-label"]')].map((h) => h.textContent!.trim())).to.deep.equal([
    'My own zero group',
  ]);
});

it('loads and searches the real Japanese default emoji dataset through the public picker', async () => {
  const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
  el.setAttribute('lang', 'ja');
  created.push(el);
  document.body.append(el);

  await waitUntil(
    () => el.groups.some((group) => group.emojis.some(
      (item) => item.emoji === '😀' && item.name === 'にっこり笑う',
    )),
    'the Japanese default emoji dataset did not load',
  );

  const search = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search"]')!;
  search.value = 'にっこり笑う';
  search.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;

  const options = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')];
  const option = options.find((candidate) => candidate.getAttribute('aria-label') === 'にっこり笑う') ?? null;
  expect(option !== null, 'the localized emoji appears in the rendered search results').to.equal(true);
  expect(options.map((candidate) => candidate.getAttribute('aria-label')).sort()).to.deep.equal([
    'にっこり笑う',
    'にっこり笑う猫',
  ]);
  expect(option!.textContent).to.equal('😀');
  expect(option!.getAttribute('role')).to.equal('option');
  expect(option!.getAttribute('aria-posinset')).to.equal(String(options.indexOf(option!) + 1));
  expect(option!.getAttribute('aria-setsize')).to.equal(String(options.length));
});

it('forwards a host aria-label to the emoji listbox, falling back to the localized default', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups;
  await el.updateComplete;
  const grid = el.shadowRoot!.querySelector('[part="grid"]')!;
  expect(grid.getAttribute('aria-label')).to.equal('Emoji');

  el.setAttribute('aria-label', 'Reaction picker');
  await el.updateComplete;
  expect(grid.getAttribute('aria-label')).to.equal('Reaction picker');
});

it('auto-loads a default emoji set on connect when groups is left unset', async () => {
  const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
  (el as unknown as { loadGroups: () => Promise<EmojiPickerGroup[] | null> }).loadGroups = () => Promise.resolve(groups);
  created.push(el);
  document.body.append(el);
  // The fake resolves asynchronously relative to the element's own first render (a real loader
  // would too), so poll for the rendered result rather than trusting a single `updateComplete`
  // right after connect to already include it -- same reasoning as `pdf-viewer.test.ts`'s/
  // `qr-code.test.ts`'s `waitFor()` helpers.
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="emoji"]').length > 0);
  await el.updateComplete;
  expect(el.groups).to.deep.equal(groups);
  expect(el.shadowRoot!.querySelectorAll('[part="emoji"]').length).to.equal(3);
  expect(el.shadowRoot!.querySelector('[part="emoji"]')!.textContent).to.equal('😀');
});

it('preserves an explicitly assigned empty groups array from before connection', async () => {
  const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
  let loaderCalls = 0;
  (el as unknown as { loadGroups: () => Promise<EmojiPickerGroup[] | null> }).loadGroups = async () => {
    loaderCalls += 1;
    return groups;
  };
  el.groups = [];
  created.push(el);
  document.body.append(el);
  await el.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(loaderCalls, 'an explicit empty data set opts out of convenience loading').to.equal(0);
  expect(el.groups).to.deep.equal([]);
  expect(el.shadowRoot!.querySelectorAll('[part="emoji"]').length).to.equal(0);
});

it('does not let a slow auto-load overwrite an explicitly-set groups value', async () => {
  const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
  // Resolves asynchronously (a real microtask round-trip) rather than synchronously, so the
  // explicit `el.groups = groups` assignment below genuinely races it, matching what a slow real
  // import would do.
  (el as unknown as { loadGroups: () => Promise<EmojiPickerGroup[] | null> }).loadGroups = () =>
    Promise.resolve().then(() => groups);
  created.push(el);
  document.body.append(el);
  el.groups = groups; // set immediately, before any real network/import round-trip could resolve
  await el.updateComplete;
  // wait-reason: asserting no stray auto-load overwrites the explicit groups (negative assertion)
  await new Promise((resolve) => setTimeout(resolve, 50)); // let any stray auto-load attempt settle
  expect(el.groups).to.deep.equal(groups);
});

it('is accessible with groups populated', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('resets the native search-cancel glyph on the search field', () => {
  const css = styles.cssText.replace(/\s+/g, ' ');
  expect(css).to.match(/\[part='search'\]::-webkit-search-cancel-button/);
});

it('draws a focus ring on an emoji reached by keyboard', async () => {
  const el = await connectEmojiPicker(async () => groups);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="emoji"]') !== null);
  const emoji = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"]')!;
  el.style.setProperty('--lr-focus-ring-color', 'rgb(1, 2, 3)');
  el.style.setProperty('--lr-focus-ring-offset', '2px');
  await focusByKeyboard(emoji);
  expect(getComputedStyle(emoji).outlineColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(emoji).outlineStyle).to.equal('solid');
  expect(getComputedStyle(emoji).outlineOffset).to.equal('-2px');
});

it('resets the active index back to 0 when a smaller groups array leaves the previous active index out of range', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups; // 3 items
  await el.updateComplete;
  const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
  grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true })); // active index -> 2 (last)
  await el.updateComplete;
  expect(requiredItem(
    el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]'),
    2,
    'third active-index emoji button',
  ).tabIndex).to.equal(0);

  // Reassigning `groups` directly (not filtering via the search input, which already zeroes the
  // active index itself) is what leaves updated()'s own out-of-range clamp as the only thing that
  // can catch this.
  el.groups = [{ key: 'smileys', label: 'Smileys', emojis: [fixtureEmoji(0, 0)] }];
  await el.updateComplete;

  const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')];
  expect(buttons.length).to.equal(1);
  expect(requiredItem(buttons, 0, 'sole clamped emoji button').tabIndex).to.equal(0);
});

it('moves owned grid focus to the clamped survivor when groups remove the focused emoji', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups;
  await el.updateComplete;

  const originalButtons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')];
  const originalThird = requiredItem(originalButtons, 2, 'third original emoji button');
  originalThird.focus();
  expect(el.shadowRoot!.activeElement?.id).to.equal(originalThird.id);

  el.groups = [{ key: 'smileys', label: 'Smileys', emojis: [fixtureEmoji(0, 0)] }];
  await el.updateComplete;

  const survivor = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"]')!;
  expect(survivor.tabIndex).to.equal(0);
  expect(el.shadowRoot!.activeElement?.id).to.equal(survivor.id);
});

it('clears a pending grid focus and refocuses the search input when a groups reassignment leaves no options at all', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups;
  await el.updateComplete;
  const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')];
  const first = requiredItem(buttons, 0, 'first focused emoji button');
  first.focus();
  expect(el.shadowRoot!.activeElement?.id).to.equal(first.id);

  el.groups = []; // the focused emoji itself disappears, and no option survives to take its place
  await el.updateComplete;

  const input = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
  expect(el.shadowRoot!.activeElement === input).to.be.true;
  expect(input.hasAttribute('aria-activedescendant')).to.be.false;
});

it('clamps the active index to 0 without stealing focus from the search input when a smaller groups array drops it out of range', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups; // 3 items
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
  input.focus();
  // Combobox idiom: moves the active index without moving real DOM focus off the input, so the
  // groups setter below sees the input (not an emoji button) as the focused element.
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  expect(el.shadowRoot!.activeElement === input).to.be.true;
  expect(input.getAttribute('aria-activedescendant')).to.match(/-item-2$/);

  el.groups = [{ key: 'smileys', label: 'Smileys', emojis: [fixtureEmoji(0, 0)] }];
  await el.updateComplete;

  const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')];
  expect(buttons.length).to.equal(1);
  expect(requiredItem(buttons, 0, 'sole search-focused emoji button').tabIndex).to.equal(0);
  expect(el.shadowRoot!.activeElement === input).to.be.true;
});

it("falls back to a pending grid focus entry's clamped index when its item reference is missing", async () => {
  const el = await connectEmojiPicker();
  el.groups = groups; // 3 items
  await el.updateComplete;

  // Synthesizes the otherwise-unreachable shape where a pending grid focus entry carries an
  // index but no surviving item reference, proving updated() clamps to the index instead of
  // throwing on the missing item.
  el.groups = groups; // re-triggers updated()'s changed.has('groups') branch
  (el as unknown as { pendingGridFocus?: { item?: unknown; index: number; keepsFocus: () => boolean } }).pendingGridFocus = {
    index: 1,
    keepsFocus: () => true,
  };
  await el.updateComplete;

  const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')];
  const second = requiredItem(buttons, 1, 'second pending-focus emoji button');
  expect(second.tabIndex).to.equal(0);
  expect(el.shadowRoot!.activeElement === second).to.equal(true);
});

it('preserves focused emoji identity across group reordering without stealing foreign focus', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups;
  await el.updateComplete;

  const dog = el.shadowRoot!.querySelector<HTMLButtonElement>('[aria-label="dog face"]')!;
  dog.focus();
  el.groups = [fixtureGroup(1), fixtureGroup(0)];
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('aria-label')).to.equal('dog face');

  const foreign = document.createElement('button');
  foreign.id = 'emoji-picker-foreign-focus';
  created.push(foreign);
  document.body.append(foreign);
  foreign.focus();
  el.groups = [{ key: 'smileys', label: 'Smileys', emojis: [fixtureEmoji(0, 0)] }];
  await el.updateComplete;
  expect(document.activeElement?.id).to.equal(foreign.id);
});

it('resolves a pending grid-focus item from the flat list when the focused-item cache itself is stale', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups;
  await el.updateComplete;

  const dog = el.shadowRoot!.querySelector<HTMLButtonElement>('[aria-label="dog face"]')!;
  dog.focus();
  // Directly clears the private focused-item cache (bookkeeping normally kept in lockstep by
  // onGridFocusIn) while real DOM focus stays on the dog button, so the groups setter's
  // `this.focusedGridItem ?? this.flatItems[focusedIndex]` fallback is what has to recover the
  // identity below, not the cache.
  (el as unknown as { focusedGridItem?: unknown }).focusedGridItem = undefined;

  el.groups = [fixtureGroup(1), fixtureGroup(0)];
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('aria-label')).to.equal('dog face');
});

it('leaves a pending grid focus untouched when restoring finds no matching rendered button', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups;
  await el.updateComplete;
  // restorePendingGridFocus() looks up the target button by `this.activeIndex`, not by
  // `pendingGridFocus.index` -- both are pushed out of range here so no button can ever match.
  const internals = el as unknown as { pendingGridFocus?: { index: number }; activeIndex: number };
  internals.activeIndex = 9999;
  internals.pendingGridFocus = { index: 9999 };

  el.label = 'Reactions'; // an update that touches neither queryText nor groups
  await el.updateComplete;

  expect(internals.pendingGridFocus).to.deep.equal({ index: 9999 });
});

it('reflects aria-required and aria-invalid as true on the grid once required is set and the field has been touched', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups;
  el.required = true;
  await el.updateComplete;
  const grid = el.shadowRoot!.querySelector('[part="grid"]')!;
  expect(grid.getAttribute('aria-required')).to.equal('true');
  expect(grid.getAttribute('aria-invalid')).to.equal('false'); // not yet touched

  const input = el.shadowRoot!.querySelector('[part="search"]') as HTMLInputElement;
  input.focus();
  input.blur();
  await el.updateComplete;
  expect(grid.getAttribute('aria-invalid')).to.equal('true');
});

// Regression: inside @media (forced-colors: active), [part='emoji'][data-active] was declared
// BEFORE [part='emoji'][aria-selected='true']. Both are (0,2,0) and both declare `outline`, so the
// selected rule won and the roving active-descendant marker disappeared the moment it landed on
// the committed selection -- in the one display mode that exists to make state legible. The base
// (non-forced-colors) block already declares them the other way round, so the two modes disagreed.
it('keeps the active-descendant marker visible on the SELECTED emoji under forced colors', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups;
  await el.updateComplete;
  const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')];
  const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
  buttons[0]!.click();
  await el.updateComplete;
  expect(buttons[0]!.getAttribute('aria-selected'), 'sanity: emoji 0 is the committed selection').to.equal(
    'true',
  );

  // Park the roving active descendant on a DIFFERENT emoji first, so the selected one can be read
  // in its selection-only state.
  grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  await el.updateComplete;
  expect(buttons[0]!.hasAttribute('data-active'), 'sanity: emoji 0 is not the active descendant').to.be
    .false;

  try {
    await setForcedColors('active');
    const outline = (button: HTMLElement) => `${getComputedStyle(button).outlineStyle} ${getComputedStyle(button).outlineWidth}`;
    expect(getComputedStyle(buttons[0]!).outlineStyle, 'sanity: a selected emoji draws a solid outline here').to.equal('solid');
    const selectionOnly = outline(buttons[0]!);

    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await el.updateComplete;
    expect(
      buttons[0]!.hasAttribute('data-active'),
      'sanity: the active descendant is back on the selected emoji',
    ).to.be.true;
    // A keyboard-focused active cell shows the focus ring instead of the dotted marker, so the ring
    // itself is what tells it apart from the selection outline.
    expect(
      outline(buttons[0]!),
      'the active-descendant marker must stay distinguishable on the selected emoji',
    ).to.not.equal(selectionOnly);
  } finally {
    await setForcedColors('none');
  }
});

// The two modes must agree on which of the pair wins; the base block already gets this right, and
// pinning it keeps a future edit from "fixing" forced colors by inverting the ordinary case.
it('marks the active descendant on the selected emoji outside forced colors too', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups;
  await el.updateComplete;
  const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')];
  const grid = el.shadowRoot!.querySelector('[part="grid"]') as HTMLElement;
  await focusAfterPointer(grid);
  buttons[0]!.click();
  await el.updateComplete;
  grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  await el.updateComplete;
  const selectionOnly = getComputedStyle(buttons[0]!).outlineStyle;
  grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  await el.updateComplete;
  expect(getComputedStyle(buttons[0]!).outlineStyle).to.not.equal(selectionOnly);
});

describe('optional-peer load failure: missing vs. failed', () => {
  type Outcome = EmojiPickerGroup[] | null | { reason: 'missing' | 'failed' };
  const connectWithOutcome = (outcome: Outcome): Promise<LyraEmojiPicker> =>
    connectEmojiPicker(() => Promise.resolve(outcome) as Promise<EmojiPickerGroup[] | null>);
  const errorText = (el: LyraEmojiPicker): string | null =>
    (el.shadowRoot!.querySelector('[part="load-error"]') as HTMLElement | null)?.textContent?.trim() ?? null;
  const hasRetry = (el: LyraEmojiPicker): boolean => el.shadowRoot!.querySelector('[part="load-retry"]') !== null;
  const announced = (): string[] => {
    const sink = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`);
    return sink ? Array.from(sink.children, (child) => (child.textContent ?? '').trim()) : [];
  };

  it('says the emoji set is unavailable, without a Retry button, when the peer is not installed', async () => {
    const errors: unknown[] = [];
    const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
    (el as unknown as { loadGroups: () => Promise<Outcome> }).loadGroups = () => Promise.resolve({ reason: 'missing' });
    el.addEventListener('lr-load-error', (event) => errors.push(event.detail.error));
    created.push(el);
    document.body.append(el);
    await waitUntil(() => errorText(el) !== null, 'load-error surface never rendered');
    expect(errorText(el)).to.equal('Emoji are not available.');
    expect(hasRetry(el)).to.be.false;
    expect(announced()).to.include('Emoji are not available.');
    expect(errors.length).to.equal(1);
    expect(errors[0] instanceof Error).to.equal(true);
    await expect(el).to.be.accessible();
  });

  it('keeps the load-error message and Retry button when an installed peer fails to load', async () => {
    const el = await connectWithOutcome({ reason: 'failed' });
    await waitUntil(() => errorText(el) !== null, 'load-error surface never rendered');
    expect(errorText(el)).to.equal('Could not load emoji.');
    expect(hasRetry(el)).to.be.true;
    expect(announced()).to.include('Could not load emoji.');
  });

  it('treats a bare null from the loader as a failed load', async () => {
    const el = await connectWithOutcome(null);
    await waitUntil(() => errorText(el) !== null, 'load-error surface never rendered');
    expect(errorText(el)).to.equal('Could not load emoji.');
    expect(hasRetry(el)).to.be.true;
  });

  it('localizes the peer-missing message through .strings', async () => {
    const el = await connectWithOutcome({ reason: 'missing' });
    el.strings = { emojiPickerPeerMissing: 'MARKER-PEER-MISSING' };
    await waitUntil(() => errorText(el) === 'MARKER-PEER-MISSING', 'the .strings override never reached the DOM');
  });

  it('clears the peer-missing state when a consumer supplies groups', async () => {
    const el = await connectWithOutcome({ reason: 'missing' });
    await waitUntil(() => errorText(el) !== null, 'load-error surface never rendered');
    el.groups = groups;
    await el.updateComplete;
    expect(errorText(el)).to.equal(null);
    expect(hasRetry(el)).to.be.false;
  });
});

it('keeps modified navigation and held activation out of the emoji selection', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups;
  await el.updateComplete;
  const grid = el.shadowRoot!.querySelector<HTMLElement>('[part="grid"]')!;
  const event = new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true, cancelable: true });
  grid.dispatchEvent(event);
  expect(event.defaultPrevented).to.equal(false);
  expect(grid.querySelector('[tabindex="0"]')?.getAttribute('data-index')).to.equal('0');
  grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true }));
  expect(el.value).to.equal('');
});

it('emits the native and Lyra pick events before activation on both first and repeat picks', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups;
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="emoji"]')!;
  const events: string[] = [];
  for (const name of ['input', 'lr-input', 'change', 'lr-change']) el.addEventListener(name, () => events.push(name));
  const edits: { value: string; previousValue: string }[] = [];
  el.addEventListener('lr-change', event => edits.push(event.detail));
  el.addEventListener('lr-activate', event => events.push(`activate:${event.detail.value}`));
  button.click();
  button.click();
  expect(edits).to.deep.equal([{ value: '😀', previousValue: '' }, { value: '😀', previousValue: '😀' }]);
  const pick = ['input', 'lr-input', 'change', 'lr-change', 'activate:😀'];
  expect(events).to.deep.equal([...pick, ...pick]);
  expect(el.value).to.equal('😀');
});

it('renders searchable virtual options when geometry observation fails', async () => {
  const Original = window.ResizeObserver;
  class UnsupportedTargetObserver extends Original {
    override observe(target: Element, options?: ResizeObserverOptions): void {
      if (target.hasAttribute('data-probe') || target.part.contains('grid')) throw new Error('Unsupported target');
      super.observe(target, options);
    }
  }
  window.ResizeObserver = UnsupportedTargetObserver;
  try {
    const el = await connectEmojiPicker();
    el.groups = manyEmojis();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="virtual-spacer"]').length).to.equal(1);
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search"]')!;
    input.value = 'no-matching-emoji';
    input.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="empty"]').length).to.equal(1);
  } finally {
    window.ResizeObserver = Original;
  }
});

it('mixes hover over a selected cell from its selected fill and caps the grid with a token', async () => {
  const el = await connectEmojiPicker();
  el.groups = groups;
  el.style.setProperty('--lr-emoji-picker-selected-bg', 'rgb(200, 0, 0)');
  el.style.setProperty('--lr-color-brand-quiet', 'rgb(0, 0, 200)');
  el.style.setProperty('--lr-emoji-picker-grid-max-height', '120px');
  el.style.setProperty('--lr-transition-fast', '0s');
  await el.updateComplete;
  const grid = el.shadowRoot!.querySelector<HTMLElement>('[part="grid"]')!;
  expect(getComputedStyle(grid).maxBlockSize).to.equal('120px');
  const first = requiredItem([...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')], 0, 'first emoji');
  first.click();
  await el.updateComplete;
  first.removeAttribute('data-active');
  try {
    await hoverUntilMatched(first, 'the pointer never hovered the selected emoji');
    const hovered = getComputedStyle(first).backgroundColor;
    expect(hovered).to.not.equal('rgb(0, 0, 200)');
    expect(hovered).to.not.equal('rgb(200, 0, 0)');
  } finally {
    await resetMouse();
  }
});

it('falls back to a localized group name and the glyph content for blank caller labels', async () => {
  const el = await connectEmojiPicker();
  el.groups = [{ key: 'custom', label: '   ', emojis: [{ emoji: '🦊', name: '  ' }, { emoji: '🐼', name: ' Panda ' }] }];
  await el.updateComplete;
  const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="emoji"]')];
  expect(buttons.map((button) => button.getAttribute('aria-label'))).to.deep.equal([null, 'Panda']);
  const labels = [...el.shadowRoot!.querySelectorAll('[part="group-label"]')].map((node) => node.textContent?.trim());
  expect(labels).to.deep.equal(['Group custom']);
});

it('places the label in an inline-start column with label-placement="start" and keeps it above by default', async () => {
  const geometry = async (placement: string | null, width: number) => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    el.label = 'Reaction';
    el.hint = 'Pick one';
    if (placement) el.setAttribute('label-placement', placement);
    el.style.inlineSize = `${width}px`;
    await el.updateComplete;
    const root = el.shadowRoot!;
    const label = root.querySelector('[part~="form-control-label"]')!.getBoundingClientRect();
    const base = root.querySelector('[part="base"]')!.getBoundingClientRect();
    const hint = root.querySelector('[part~="hint"]')!.getBoundingClientRect();
    return { el, beside: label.right <= base.left + 1 && Math.abs(label.top - base.top) < base.height, hintUnderField: Math.abs(hint.left + parseFloat(getComputedStyle(root.querySelector('[part~="hint"]')!).paddingInlineStart) - base.left) < 2 };
  };
  const start = await geometry('start', 640);
  expect(start.el.labelPlacement).to.equal('start');
  expect([start.beside, start.hintUnderField]).to.deep.equal([true, true]);
  const narrow = await geometry('start', 200);
  expect(narrow.beside, 'collapses above the field when narrow').to.equal(false);
  const unset = await geometry(null, 640);
  expect([unset.el.labelPlacement, unset.el.getAttribute('label-placement'), unset.beside]).to.deep.equal(['top', 'top', false]);
});

describe('lr-emoji-picker frame', () => {
  const surface = (el: LyraEmojiPicker) => getComputedStyle(el.shadowRoot!.querySelector('[part="base"]')!);
  const resolved = (el: LyraEmojiPicker, property: 'backgroundColor' | 'borderTopColor' | 'paddingTop', declaration: string) => {
    const probe = document.createElement('span');
    probe.setAttribute('style', `display:block;border-top:1px solid transparent;${declaration}`);
    el.shadowRoot!.append(probe);
    const value = getComputedStyle(probe)[property];
    probe.remove();
    return value;
  };

  it('defaults to the card frame and frame="plain" drops the background, border and padding', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    await el.updateComplete;
    expect([el.frame, el.getAttribute('frame')]).to.deep.equal(['card', 'card']);
    expect(surface(el).backgroundColor).to.equal(resolved(el, 'backgroundColor', 'background-color:var(--lr-color-surface)'));
    expect(surface(el).borderTopStyle).to.equal('solid');
    expect(surface(el).paddingTop).to.equal(resolved(el, 'paddingTop', 'padding-top:var(--lr-space-s)'));
    el.frame = 'plain';
    await el.updateComplete;
    const plain = surface(el);
    expect([plain.backgroundColor, plain.borderTopStyle, plain.paddingTop]).to.deep.equal(['rgba(0, 0, 0, 0)', 'none', '0px']);
  });

  it('restyles the card through the frame tokens, and plain still reads the padding token', async () => {
    const el = await connectEmojiPicker();
    el.groups = groups;
    el.style.cssText = '--lr-emoji-picker-bg: rgb(1, 2, 3); --lr-emoji-picker-border-color: rgb(4, 5, 6); --lr-emoji-picker-padding: 9px';
    await el.updateComplete;
    expect([surface(el).backgroundColor, surface(el).borderTopColor, surface(el).paddingTop]).to.deep.equal(['rgb(1, 2, 3)', 'rgb(4, 5, 6)', '9px']);
    el.frame = 'plain';
    await el.updateComplete;
    expect([surface(el).backgroundColor, surface(el).paddingTop]).to.deep.equal(['rgba(0, 0, 0, 0)', '9px']);
  });
});

it('renders the virtualized grid without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraEmojiPicker;
  const writes = await recordInlineStyleWrites(async () => {
    el = await connectEmojiPicker();
    el.style.inlineSize = '320px';
    el.groups = manyEmojis();
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  const spacer = el.shadowRoot!.querySelector<HTMLElement>('[part="virtual-spacer"]')!;
  expect(Number.parseFloat(spacer.style.blockSize)).to.be.greaterThan(0);
  expect(rowOffsets(el).every(Number.isFinite)).to.be.true;
});

it('skips groups and shortcodes whose length cannot be read and keeps the rest', async () => {
  const unreadable = <T>(values: T[]): T[] => new Proxy(values, {
    get(target, key, receiver) {
      if (key === 'length') throw new Error('Unreadable');
      return Reflect.get(target, key, receiver) as unknown;
    },
  });
  const el = await fixture<LyraEmojiPicker>(html`<lr-emoji-picker .groups=${[
    { key: 'lost', label: 'Lost', emojis: unreadable([{ emoji: '\u{1F47B}', name: 'ghost' }]) },
    { key: 'kept', label: 'Kept', emojis: [
      { emoji: '\u{1F47D}', name: 'alien', shortcodes: unreadable(['alien']) },
      { emoji: '\u{1F600}', name: 'grin', shortcodes: ['grin'] },
    ] },
  ]}></lr-emoji-picker>`);
  await el.updateComplete;
  const shown = [...el.shadowRoot!.querySelectorAll('[part="emoji"]')].map((node) => node.textContent!.trim());
  expect(shown).to.deep.equal(['\u{1F600}']);
});

it('reverts rejected search input when disabled by a fieldset in the same task', async () => {
  const fieldset = await fixture<HTMLFieldSetElement>(html`
    <fieldset><lr-emoji-picker .groups=${groups}></lr-emoji-picker></fieldset>
  `);
  const el = fieldset.querySelector<LyraEmojiPicker>('lr-emoji-picker')!;
  await el.updateComplete;
  const search = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search"]')!;
  fieldset.disabled = true;
  search.value = 'smile';
  search.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(search.value).to.equal('');
});

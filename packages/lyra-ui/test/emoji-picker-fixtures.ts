import { expect } from '@open-wc/testing';
import type { LyraEmojiPicker, EmojiPickerGroup, EmojiPickerItem } from '../src/components/lr-emoji-picker.js';

export const groups: EmojiPickerGroup[] = [
  {
    key: 'smileys',
    label: 'Smileys',
    emojis: [
      { emoji: '😀', name: 'grinning face', shortcodes: ['grinning'] },
      { emoji: '😂', name: 'face with tears of joy', shortcodes: ['joy'] },
    ],
  },
  {
    key: 'animals',
    label: 'Animals',
    emojis: [{ emoji: '🐶', name: 'dog face', shortcodes: ['dog'] }],
  },
];

export function requiredItem<T>(
  items: ArrayLike<T>,
  index: number,
  description: string,
): T {
  const item = items[index];
  if (item === undefined) {
    throw new Error(`Expected ${description} at index ${index}.`);
  }
  return item;
}

export function fixtureGroup(index: number): EmojiPickerGroup {
  return requiredItem(groups, index, 'emoji fixture group');
}

export function fixtureEmoji(groupIndex: number, emojiIndex: number): EmojiPickerItem {
  return requiredItem(fixtureGroup(groupIndex).emojis, emojiIndex, 'emoji fixture item');
}

export function adjacentRowOffsetDifference(offsets: readonly number[]): number {
  return requiredItem(offsets, 1, 'second virtual-row offset') -
    requiredItem(offsets, 0, 'first virtual-row offset');
}

export function expectDisabledStatusOption(el: LyraEmojiPicker, part: 'empty' | 'load-error'): void {
  const row = el.shadowRoot!.querySelector(`[part="${part}"]`);
  expect(row?.getAttribute('role')).to.equal('option');
  expect(row?.getAttribute('aria-selected')).to.equal('false');
  expect(row?.getAttribute('aria-disabled')).to.equal('true');
}

// Elements created below bypass `fixture()` (see `connectEmojiPicker()`), so they don't benefit
// from `fixture()`'s own automatic wrapper cleanup -- track and remove them here instead.
export const created: Element[] = [];

/** A single large group, for tests that need the windowed (virtualized) rendering path. */
export function manyEmojis(count = 500): EmojiPickerGroup[] {
  return [
    {
      key: 'large',
      label: 'Large set',
      emojis: Array.from({ length: count }, (_, index) => ({ emoji: `😀${index}`, name: `emoji ${index}` })),
    },
  ];
}

/** Each windowed row's `translateY` offset, in the order they are rendered. */
export function rowOffsets(el: LyraEmojiPicker): number[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="virtual-row"]')].map((row) =>
    Number.parseFloat(/translateY\((-?[\d.]+)px\)/.exec(row.style.transform)?.[1] ?? 'NaN'),
  );
}

/**
 * Creates a `<lr-emoji-picker>` with `loadGroups` overridden to `loadGroups` *before* the element
 * connects to `document.body` -- `connectedCallback()` kicks off the auto-load synchronously the
 * moment the element becomes connected, so `fixture()` can't intercept it: it inserts (and thus
 * connects) the element before handing it back, by which point the real default loader has already
 * been called. `document.createElement()` runs the constructor/field initializers (so `loadGroups`
 * starts out as the real loader) without firing `connectedCallback()`, so overriding the field here,
 * between creation and insertion, is what actually lets the fake intercept the initial auto-load.
 * Defaults to a no-op loader (resolves `null`) for tests that supply their own `groups` afterward.
 * `dir` is applied to the host *before* it connects, so the first direction resolution already
 * sees it (mirrors a consumer writing `<lr-emoji-picker dir="rtl">` declaratively).
 */
export async function connectEmojiPicker(
  loadGroups: () => Promise<EmojiPickerGroup[] | null> = () => Promise.resolve(null),
  dir?: 'ltr' | 'rtl',
): Promise<LyraEmojiPicker> {
  const el = document.createElement('lr-emoji-picker') as LyraEmojiPicker;
  (el as unknown as { loadGroups: () => Promise<EmojiPickerGroup[] | null> }).loadGroups = loadGroups;
  if (dir) el.setAttribute('dir', dir);
  created.push(el);
  document.body.append(el);
  await el.updateComplete;
  return el;
}

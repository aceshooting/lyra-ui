import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '../../lr-emoji-picker.js';
import type { EmojiPickerGroup } from './emoji-picker.class.js';

const meta: Meta = {
  title: 'Emoji Picker',
  component: 'lr-emoji-picker',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Every pick, also of the same emoji again, emits input, lr-input, change, lr-change and lr-activate in order, with the old and new values on the lr-input and lr-change aliases. Search focus and blur are native FocusEvent relays.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

const groups: EmojiPickerGroup[] = [
  {
    key: 'smileys',
    label: 'Smileys & Emotion',
    emojis: [
      { emoji: '😀', name: 'grinning face', shortcodes: ['grinning'] },
      { emoji: '😂', name: 'face with tears of joy', shortcodes: ['joy'] },
      { emoji: '😍', name: 'heart eyes', shortcodes: ['heart_eyes'] },
    ],
  },
  {
    key: 'animals',
    label: 'Animals & Nature',
    emojis: [
      { emoji: '🐶', name: 'dog face', shortcodes: ['dog'] },
      { emoji: '🐱', name: 'cat face', shortcodes: ['cat'] },
    ],
  },
];

export const WithSuppliedGroups: Story = {
  parameters: {
    docs: { description: { story: 'Caller group headings remain literal. Reassign groups to capture edits to reused item objects; existing snapshots remain frozen.' } },
  },
  render: () => html`<lr-emoji-picker .groups=${groups}></lr-emoji-picker>`,
};

export const CustomSearchPlaceholder: Story = {
  parameters: {
    docs: { description: { story: '`search-placeholder` replaces the localized `emojiPickerSearchPlaceholder` copy for one instance. The search field keeps its localized accessible name.' } },
  },
  render: () => html`<lr-emoji-picker search-placeholder="Find a reaction" .groups=${groups}></lr-emoji-picker>`,
};

/** The opt-in theme-level scrollbar hooks retheme the emoji grid, plus every other internal
 *  scroll container in the library, from one declaration on an ancestor. */
export const ThemedScrollbar: Story = {
  name: 'Themed scrollbar (theme-level cssprops)',
  parameters: {
    docs: {
      description: {
        story:
          'Setting `--lr-theme-scrollbar-width` and `--lr-theme-scrollbar-gutter` on an ancestor retunes the emoji grid -- and, set on `:root`, every other internal scroll container in the library (`lr-table`, `lr-virtual-list`, `lr-scroller`, `lr-carousel`, `lr-time-input`, `lr-code-block`, `lr-code-editor`) at once.',
      },
    },
  },
  render: () => html`
    <div style="--lr-theme-scrollbar-width: thin; --lr-theme-scrollbar-gutter: auto;">
      <lr-emoji-picker .groups=${groups}></lr-emoji-picker>
    </div>
  `,
};

export const DescribedRequiredPicker: Story = {
  parameters: {
    docs: { description: { story: 'External guidance describes the emoji listbox alongside the local hint. Blur the search, then reset: required validity remains, while interaction feedback becomes pristine. Composing search keys do not pick or navigate emoji.' } },
  },
  render: () => html`
    <form>
      <p id="emoji-story-guidance">Choose a reaction for this message.</p>
      <lr-emoji-picker label="Reaction" required hint="Search by name or shortcode."
        aria-describedby="emoji-story-guidance" .groups=${groups}></lr-emoji-picker>
      <button type="reset">Reset</button>
    </form>
  `,
};

/** Focus an emoji option, then use the pointer to replace the controlled collection. Preventing
 *  the button's pointer-down default keeps the grid's real focus ownership observable. */
export const ControlledGroupReplacement: Story = {
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-m); max-inline-size: 100%;">
      <button
        type="button"
        @pointerdown=${(event: PointerEvent) => event.preventDefault()}
        @click=${(event: Event) => {
          const picker = (event.currentTarget as HTMLElement).parentElement?.querySelector('lr-emoji-picker');
          if (picker) picker.groups = [{ key: 'smileys', label: 'Smileys & Emotion', emojis: [groups[0]!.emojis[0]!] }];
        }}
      >Keep only the first emoji</button>
      <lr-emoji-picker .groups=${groups}></lr-emoji-picker>
    </div>
  `,
};

/** Hover, roving-active, committed-selected, and pointer-pressed states have independent hooks.
 *  They are inherited inline fallbacks, so an ancestor can theme each without host shadowing. */
export const ThemedInteractionStates: Story = {
  name: 'Themed interaction states (cssprops)',
  parameters: {
    docs: {
      description: {
        story:
          'The hover, keyboard-active, committed-selected, and pointer-pressed states are independently themeable. Pick one emoji, then hover or arrow to another to compare them.',
      },
    },
  },
  render: () => html`<lr-emoji-picker
    style="--lr-emoji-picker-hover-bg: var(--lr-color-success-quiet); --lr-emoji-picker-keyboard-active-bg: var(--lr-color-warning-quiet); --lr-emoji-picker-selected-bg: var(--lr-color-brand-quiet); --lr-emoji-picker-pressed-bg: var(--lr-color-danger-quiet); --lr-emoji-picker-search-border-color: var(--lr-color-warning); --lr-emoji-picker-search-fill: var(--lr-color-surface-raised);"
    .groups=${groups}
  ></lr-emoji-picker>`,
};

// The windowed path (200+ filtered items) with all three geometry tokens overridden in `rem`.
// Row pitch and columns-per-row are resolved to real pixels from those tokens, so the windowed
// geometry stays in step with what is painted for any CSS length unit, `calc()` included.
const pool = ['😀', '😂', '😍', '🐶', '🐱', '🦊', '🍎', '🍇', '⚽', '🚀'];
const largeGroups: EmojiPickerGroup[] = [
  {
    key: 'all',
    label: 'A large set',
    emojis: Array.from({ length: 400 }, (_, index) => ({
      emoji: pool[index % pool.length]!,
      name: `sample emoji ${index + 1}`,
    })),
  },
];

export const WindowedWithRemGeometry: Story = {
  render: () => html`<lr-emoji-picker
    style="--lr-emoji-picker-item-size: 3rem; --lr-emoji-picker-gap: 0.5rem; --lr-emoji-picker-row-height: calc(3rem + 1rem)"
    .groups=${largeGroups}
  ></lr-emoji-picker>`,
};

// Leaves `groups` unset, exercising the optional emoji-picker-element-data auto-loader from
// emoji-data-loader.ts. A missing peer shows the distinct localized "not available" load-error state; a peer that
// fails to load shows "Could not load emoji." with a Retry button; explicitly
// supplying groups = [] opts out of loading and shows the ordinary empty state.
export const WithAutoLoadedData: Story = {
  render: () => html`<lr-emoji-picker></lr-emoji-picker>`,
};

/** Small tiers retain compact glyphs inside the shared icon-button hit-area floor. */
export const Sizes: Story = {
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 2rem;">
      ${(['2xs', 'xs', 's', 'm', 'l', 'xl'] as const).map(
        (size) => html`
          <div>
            <p style="margin: 0 0 0.5rem 0; font-size: var(--lr-font-size-sm); color: var(--lr-color-text-quiet);">
              size="${size}"
            </p>
            <lr-emoji-picker size=${size} .groups=${groups}></lr-emoji-picker>
          </div>
        `,
      )}
    </div>
  `,
};

/** 320px allocation with long localized labels and a populated grid. */
export const Narrow: Story = {
  name: 'Narrow (320px)',
  render: () => html`
    <div style="inline-size: 320px; max-inline-size: 100%;">
      <lr-emoji-picker
        label="Choose an emoji for the international incident-response announcement"
        hint="Search by a localized name or shortcode; groups and results wrap within this panel."
        .groups=${groups}
      ></lr-emoji-picker>
    </div>
  `,
};

/** Component theme inputs inherit through an ancestor even when a size tier supplies fallbacks. */
export const AncestorTheme: Story = {
  render: () => html`
    <div
      style="
        --lr-emoji-picker-item-size: var(--lr-space-2xl);
        --lr-emoji-picker-glyph-size: var(--lr-font-size-xl);
        --lr-emoji-picker-gap: var(--lr-space-s);
        --lr-emoji-picker-control-gap: var(--lr-space-l);
        --lr-emoji-picker-radius: var(--lr-radius);
        --lr-emoji-picker-item-radius: var(--lr-radius);
      "
    >
      <lr-emoji-picker size="2xs" .groups=${groups}></lr-emoji-picker>
    </div>
  `,
};

/** An allocation narrower than one option clips inline overflow without adding a second scrollbar. */
export const CrossAxisContainment: Story = {
  render: () => html`
    <div style="inline-size: 2rem; max-inline-size: 100%;">
      <lr-emoji-picker .groups=${groups}></lr-emoji-picker>
    </div>
  `,
};

export const InputLimit: Story = {
  render: () => html`<lr-emoji-picker label="Bounded catalog" .groups=${Array.from({length:65}, (_, i) => ({key:`group-${i}`,label:`Group ${i}`,emojis:[{emoji:'😀',name:'Smile'}]}))}></lr-emoji-picker>`,
};

/** `frame="plain"` draws no second frame inside a surface that already frames the picker. */
export const PlainFrame: Story = {
  render: () => html`<lr-emoji-picker frame="plain" .groups=${groups}></lr-emoji-picker>`,
};

/** `label-placement="start"` puts the label in an inline-start column beside the picker. */
export const LabelStart: Story = {
  render: () => html`<lr-emoji-picker label="Reaction" hint="Pick one" label-placement="start" .groups=${groups}></lr-emoji-picker>`,
};

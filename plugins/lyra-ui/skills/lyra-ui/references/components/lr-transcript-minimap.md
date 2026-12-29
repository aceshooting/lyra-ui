<!-- GENERATED from llms/conversation/lr-transcript-minimap.md -->

# `lr-transcript-minimap`

- **Import** `import '@aceshooting/lyra-ui/components/lr-transcript-minimap.js';` (stable alias, registers tag)
- **Class** `LyraTranscriptMinimap`, unregistered from `@aceshooting/lyra-ui/components/conversation/transcript-minimap/transcript-minimap.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `experimental` since `unreleased` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 13 parts, 5 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-transcript-minimap`

A narrow column of marks beside an `lr-chat-viewport`, one for each turn of a long conversation. Marks
of turns in view are highlighted. Pointing at a mark, or reaching it with the keyboard, previews the
turn; activating it scrolls the viewport there.

Place it beside the viewport in a flex or grid row, which gives it its height; it has no height of its
own beyond a small minimum. When there are more turns than fit, neighbouring turns share a mark, which
previews and opens the first of them and shows the numbers of all, so 10,000 turns need no more
elements than 100.

**Properties:** `for: string = ''` — id of the viewport in the same document or shadow root; it may be
added later. `viewport: LyraChatViewport | null = null` (property only) — the viewport itself, where
an id cannot reach it; wins over `for`. `items: readonly TranscriptMinimapItem[] = []` (property only)
— the turns in transcript order, required: the viewport does not know titles. Replace the array to
change them. `placement: 'start' | 'end' = 'end'` (reflected) — the edge of the transcript the
minimap stands at; the preview opens away from it. `label?: string` — accessible name; unset uses the
localized word for navigation. `accessibleLabel: string | null = null` (attribute `aria-label`) — wins
over `label`. `showOnTouch: boolean = false` (attribute `show-on-touch`, reflected) — by default the
minimap is hidden where the primary pointer is a finger, whose touch is larger than a mark.

`TranscriptMinimapItem { id: string; title: string; snippet?: string; role?: ChatMessageRole; index?: number }`. `snippet` is plain text, cut
after three lines. `role` (`'user' | 'assistant' | 'system'`) only sets the length of the mark, so say
who wrote the turn in `title` where that matters. `index` is the row of the viewport the turn begins
at, counted as in its `scrollToMessage()`: `items` row, slotted element, or, when one element wraps all
messages, child of it. It defaults to the position in `items`; set it when a turn has several rows or
there are date lines between messages.

`items` is copied, so changes to the assigned array do not reach the minimap. The newest 10,000 turns
are kept, of at most 50,000 values altogether (one for each turn and each of its fields). Marks still
open the right rows; earlier turns have no mark, and the first preview (part `limit`) and the
toolbar's description say so through `transcriptFeedInputLimit`.

**Events:** `lr-turn-select` (cancelable) — a mark was activated. Its `detail` is
`TranscriptMinimapSelectDetail { id: string; index: number }`; `index` is the position in the assigned array.
Canceling it leaves the viewport where it is.

**Keyboard:** one tab stop. ArrowUp and ArrowDown move by one mark, Home and End to the first and
last, Enter or Space activates, Escape closes the preview.

**CSS parts:** `base` (the toolbar), `tick` (the button of a mark), `mark` (its visible line, with the
aliases `mark-in-view`, `mark-user`, `mark-assistant`, `mark-system`), `tooltip__base` (the surface of
the preview), `preview`, `preview-title`, `preview-range`, `preview-snippet`, `limit`.

**Themeable custom properties:** `--lr-transcript-minimap-inline-size` (default `1.5rem`),
`--lr-transcript-minimap-mark-size` (thickness), `--lr-transcript-minimap-mark-color`,
`--lr-transcript-minimap-in-view-color`, and `--lr-transcript-minimap-hover-inline-size` (default
`100%`) — length of a mark under the pointer or with keyboard focus.

```html
<div style="display: flex; block-size: 30rem">
  <lr-chat-viewport id="chat" style="flex: 1; min-inline-size: 0">
    <lr-chat-message message-role="user">How do I start?</lr-chat-message>
    <lr-chat-message message-role="assistant">Install the package.</lr-chat-message>
  </lr-chat-viewport>
  <lr-transcript-minimap for="chat"></lr-transcript-minimap>
</div>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-chat-viewport.js';
  import '@aceshooting/lyra-ui/components/lr-chat-message.js';
  import '@aceshooting/lyra-ui/components/lr-transcript-minimap.js';

  document.querySelector('lr-transcript-minimap').items = [
    { id: 'q1', title: 'How do I start?', role: 'user' },
    { id: 'a1', title: 'Answer', snippet: 'Install the package.', role: 'assistant' },
  ];
</script>
```

<!-- GENERATED from llms/conversation/lr-chat-viewport.md -->

# `lr-chat-viewport`

- **Import** `import '@aceshooting/lyra-ui/components/lr-chat-viewport.js';` (stable alias, registers tag)
- **Class** `LyraChatViewport`, unregistered from `@aceshooting/lyra-ui/components/conversation/chat-viewport/chat-viewport.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 5 parts, 9 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-chat-viewport`

The transcript scroll container: owns stick-to-bottom behavior while an answer streams, the "jump to
latest" pill, and the unread divider. Two supported content shapes, auto-detected: ordinary element
children (typically `lr-chat-message`s — _slotted mode_), or exactly one `lr-virtual-list`
(_virtual mode_, detected by its `scrollToIndex()`/`scrollContainer` API, so custom prefixes and
other realms work). In virtual mode this component defers all scrolling to the slotted list's own
`scrollToIndex()` and follows its content extent (`items` or `source`) as rows are appended or grow.
The viewport owns no message array. A slotted virtual-list's `items` binding retains its first
10,000 identities; provide a bounded newest chronological window or an indexed `source` to expose
a larger or latest stream.
Logical count changes update following and unread counts even after the virtual list reaches
its capped native scroll extent. Reconnecting refreshes the unread count, while growth preserves
an explicitly released follow state.
Follow/release state machine: while `follow` is engaged, content growth re-scrolls to the end;
release happens only on a user-intent gesture (wheel, touchmove, scrollbar-drag, or
PageUp/ArrowUp/Home/Shift+Space while the log region has focus) that leaves the
view more than `bottomThreshold` from the end — a scroll caused by this component's own programmatic
scrolling, or by a layout shift, never releases it. Reaching the bottom again by any means re-engages
`follow`. The first layout with `follow` engaged opens at the last message, or at the first unread
one when `unreadStartIndex` is set (at the unread divider, or at that row of a slotted virtual list),
also when the messages were there before the viewport was connected. The view stays there while those messages get their final height, until the
reader scrolls, a message is added or removed, or the host changes `unreadStartIndex` or `follow` or
calls a scroll method; after that, growth follows the end again. The shadow `role="log"` always remains `aria-live="off"`, which avoids announcing every
streaming token. Consumers that append complete messages at an announcement-safe cadence can opt
into `polite` or `assertive`; each newly appended direct child's accessibility-exposed text is then
copied to the matching shared light-DOM announcement sink in the component's `ownerDocument`.
Hidden, inert, `aria-hidden`, and CSS-hidden content is omitted. Existing declarative children stay
silent on mount, and appending the same text again creates another announcement. `off` acquires no
sink and produces no announcements.

**Host layout contract.** The host is a flex column (`display: flex; flex-direction: column`), and
`[part="base"]` and `[part="scroll"]` grow with `flex: 1` inside it. Do not override the host's
`display`, and give the viewport a bounded block size: an explicit height, a definite-height
flex/grid track, or a positioned container. With `display: block` (or an unbounded parent) the
transcript grows with its content and nothing scrolls, without any error. This applies to both
slotted and virtual mode.

**Properties:** `follow: boolean = true` (reflected) — component-managed stick-to-bottom state,
host-writable: setting `true` scrolls to the end and re-engages following, setting `false` releases
it. `bottomThreshold: number = 24` (attribute `bottom-threshold`) — px distance from the end still
counted as "at bottom," in both modes. While `follow` is released in slotted mode, the first visible
message keeps its place when messages above it are added or change height, also at the very start of
the transcript, so history prepended from `lr-reach-start` needs no scroll correction in the
application. The messages may sit in wrapper elements, such as one centred column, one section per
day or one element that renders the whole transcript in its open shadow root, and a "Show earlier" button or a date line above the first message does not take its place. An
application that corrects the scroll offset itself is not corrected twice. Native scroll anchoring does
this where it acts; the component does it at scroll offset 0, and at any offset in browsers without
working native anchoring, so do not set `overflow-anchor` on `::part(scroll)`. `jumpIconOnly: boolean = false`
(attribute `jump-icon-only`) renders a down chevron with a localized accessible name and, when
there are unread messages, a localized unread count as its accessible description.
`unreadStartIndex: number | null = null` (attribute `unread-start-index`) —
index of the first unread item (element-child index in slotted mode, `items` index in virtual mode);
`null` disables both the divider and the pill's unread count. In slotted mode the pill counts only
the rows that are or contain an `<lr-chat-message>`, so date lines between messages do not count; a
transcript without any such row counts every element. `live: 'off' | 'polite' | 'assertive' =
'off'` (reflected) — policy for the shared light-DOM announcement sink; the internal log itself
remains non-live. Keep `off` for token-by-token streaming and opt in only when complete messages are
appended as direct children at an announcement-safe cadence, or use `liveSettle` for streamed
replies. `liveSettle: number | null = null` (attribute `live-settle`) — announce-when-settled delay
in ms. While `null`, each appended direct child is announced once at append time. When set and
`live` is `polite` or `assertive`, a newly appended child is instead announced once, with its final
accessibility-exposed text, after that text has stayed unchanged for at least the delay and the child
no longer reports work in progress: `aria-busy="true"` or `status="streaming"` on the child, or an
`aria-busy="true"`, `status="streaming"` or `streaming` descendant (such as a streaming
`lr-streaming-text`). The text is sampled every delay, so text rendered in a child's own shadow
root is followed too; the announcement lands between one and two delays after the last change.
Values below `50` are raised to `50`; a non-finite value uses `1000`. A child removed before it
settles, or that never gains text, is not announced. `status="streaming"` and `streaming` hold the announcement until they
end; `aria-busy="true"` that nobody clears holds it for 60 checks at most. Changing `live`, switching between eager
and settled mode, or disconnecting drops pending announcements from the old session. An `lr-chat-message` moving from
`streaming` to `sent` still makes its own short "Message complete." announcement; the settled
announcement follows with the reply text.
`label?: string` — accessible name
for the log region. Omitting it localizes the default `chatViewportLabel` message; an explicit
empty string suppresses that default and renders no label. `accessibleLabel: string | null =
null` (attribute `aria-label`) — host `aria-label`, forwarded to the internal `role="log"` element
(an `aria-label` left on the host itself names nothing, since the log role lives inside the shadow
root); wins over `label` and the localized default.

**Methods:** `scrollToBottom(options?)` — scrolls to the end and re-engages `follow`; default
`smooth`, forced to `instant` under `prefers-reduced-motion`. `scrollToUnread(options?)` — scrolls the
unread divider to the top of the view, returning `false` when `unreadStartIndex` is `null`/out of
range; does not re-engage `follow`. `scrollToTop(options?)` — scrolls to the start of the transcript
and releases `follow`. `scrollToMessage(target, options?)` — scrolls a message into view and releases
`follow`; returns `false` and does nothing when the transcript does not hold it. `target` is an element of the
transcript, also deep inside a wrapper around the messages, an index (`items` row, slotted element, or, when one element wraps all messages, child of it), or a message id: the `id` of a slotted element, the
row key of a slotted virtual list (`keyFunction` with `items`, `indexOfKey` of an indexed `source`). `options` are
`block: 'start' | 'end' | 'nearest' = 'start'` (the edge of the scroll area the message is aligned to) and `behavior: ScrollBehavior = 'smooth'`; `'instant'` jumps even where a style sets `scroll-behavior: smooth`, as in all four scroll methods. Only the
transcript scrolls, never the page. A message that has no height yet is waited for
only shortly: it is scrolled to when it gets one within two seconds. Neither method emits `lr-follow-change`, and
`follow` stays off where they end, even at the end of the transcript; it resumes when the view later
moves down to the end. `observeVisibleRange(callback)` — calls `callback` with
`{ start, end }`, the first and last message in view counted as in `scrollToMessage()`, at once and
whenever they change, or with `null` while none is in view; returns the function that ends it. The
messages in view are only looked up while somebody observes them.

**Events:** `lr-follow-change` (`detail: { following: boolean }`) reports a reader's follow-state
change after mount: scrolling releases or resumes it, or the user activates the jump button. Direct
`follow` assignments and `scrollToBottom()` are controlled input and stay silent, the same contract as
`lr-transcript-feed`, `lr-terminal`, `lr-activity-feed` and `lr-thinking-panel`. It never fires for
the initial mount state. `lr-reach-start` and `lr-reach-end` (`detail: null`, not cancelable) fire
when the view arrives within `bottomThreshold` of the start or end, in slotted and virtual mode; load
older history on `lr-reach-start`. Each fires on arrival only: prepending history does not repeat it,
and keeping the reading position is not an arrival; it fires again when the reader returns.

While `follow` is off, content added, removed or resized above the first visible message leaves that message in place,
also at the very start. In virtual mode the rows need keys for this (`keyFunction` with `items`, `keyAt` and
`indexOfKey` of an indexed `source`).

Activating a focused jump-to-latest pill, or directly setting `follow = true`, transfers focus to
the transcript's stable scroll owner after the pill disappears: `[part="scroll"]` in slotted mode,
or the nested virtual list's real focus owner in virtual mode. Focus that moved elsewhere before the
update is preserved.

**Slots:** default — the transcript: ordinary element children, or exactly one `lr-virtual-list`.

Only a direct child `lr-virtual-list` selects virtual mode; bubbled list events from nested message
content are ignored. In slotted mode the visual unread divider remains an absolutely positioned
paint layer while a separate hidden semantic boundary is inserted immediately before the first
unread child, so DOM/accessibility order matches the visible boundary. Reordering an existing child
does not announce it again; only genuinely appended complete-message nodes do. A primary
`pointerdown` begins scrollbar-drag tracking only when the scroll container itself is the event
target, never for arbitrary descendant controls.

**CSS parts:** `base` (the positioning root), `scroll` (the scroll container, non-live `role="log"`,
`tabindex="0"`; in virtual mode it stops scrolling itself, keeps the role, and drops its tab stop), `content` (the
slotted-content wrapper the growth observers watch), `jump-pill` (the built-in jump-to-latest button,
absent while `follow` is engaged; it stacks above positioned message content, such as a box at
`--lr-layer-content`, and below a page's sticky bars and overlays), `unread-divider` (the "New messages" separator, slotted mode
only).

**Themeable custom properties:** `--lr-chat-viewport-padding` (default `var(--lr-space-m)`) —
padding of `[part="scroll"]` around the transcript, slotted mode only (in virtual mode the slotted
list owns its spacing). `--lr-chat-viewport-gap` (default `0`) — block-direction gap between slotted
messages. In slotted mode `[part="content"]` is a flex column, so adjacent message margins add up
rather than collapse. The unread divider is centred in the space above the first unread message.
`--lr-chat-viewport-content-max-inline-size` (default `none`) — maximum inline size of the
transcript column (`[part="content"]`), centred in the scroll container when narrower.

`--lr-chat-viewport-jump-bg` (surface), `--lr-chat-viewport-jump-hover-bg` (brand quiet),
`--lr-chat-viewport-jump-color` (text), `--lr-chat-viewport-jump-border` (thin solid border),
`--lr-chat-viewport-jump-radius` (pill), and `--lr-chat-viewport-jump-shadow` (medium shadow)
style the jump-to-latest button.

```html
<lr-chat-viewport
  style="--lr-chat-viewport-padding: 1rem; --lr-chat-viewport-gap: 0.75rem; --lr-chat-viewport-content-max-inline-size: 44rem"
>
  <lr-chat-message message-role="user">A</lr-chat-message>
  <lr-chat-message message-role="assistant">B</lr-chat-message>
</lr-chat-viewport>
```

Renders no messages and computes no unread state itself — the host supplies `unreadStartIndex`; no
virtualization of its own (`lr-virtual-list`); not a generic overflow surface (`lr-scroller`); no
message semantics (`lr-chat-message`).

**Sizing in virtual mode.** `[part='scroll']` steps aside and the slotted `lr-virtual-list`'s own
viewport becomes the real scroller, so it is given this component's full height — otherwise it would
scroll inside `lr-virtual-list`'s `24rem` default no matter how tall the viewport is. An explicit
`block-size` on the slotted list is what makes that resolvable: without it the list host is
auto-height, its own base percentage chains to `auto`, and the two size each other circularly.
`<lr-thread-list>` solves the same problem by turning the internal list's shipped `24rem` into a
flex-basis through `::part(base)`, which is not available here — that list lives in the _consumer's_
light DOM, and `::slotted()` cannot be followed by `::part()`. Virtual mode therefore inherits this
component's existing requirement of a height-bounded parent, exactly as slotted mode's own
`[part='scroll']` already does. A document-tree declaration on the list (a consumer's own rule or an
inline style) still wins over the built-in one.

```html
<lr-chat-viewport unread-start-index="12">
  <lr-chat-message message-role="user">…</lr-chat-message>
  <lr-chat-message message-role="assistant" status="streaming">
    <lr-streaming-text streaming></lr-streaming-text>
  </lr-chat-message>
</lr-chat-viewport>
<lr-chat-composer status="streaming"></lr-chat-composer>
<script type="module">
  const viewport = document.querySelector("lr-chat-viewport");
  viewport.querySelector("lr-streaming-text").content = partial;
  viewport.addEventListener("lr-follow-change", (e) => console.log(e.detail.following));
</script>
```

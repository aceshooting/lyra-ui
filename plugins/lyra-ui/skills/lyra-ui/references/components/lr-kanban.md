<!-- GENERATED from llms/data/lr-kanban.md -->

# `lr-kanban`

- **Import** `import '@aceshooting/lyra-ui/components/lr-kanban.js';` (stable alias, registers tag)
- **Class** `LyraKanban`, unregistered from `@aceshooting/lyra-ui/components/data/kanban/kanban.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `experimental` since `36.2.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 19 parts, 16 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-kanban`

An accessible multi-column board with optional swimlanes, work-in-progress limits, keyboard and
pointer card movement, and windowed rendering of long columns. Import the types from the
registration entry or the package root:
`LyraKanbanColumn { readonly id: string; readonly label: string; readonly limit?: number }`,
`LyraKanbanLane { readonly id: string; readonly label: string }`,
`LyraKanbanCard { readonly id: string; readonly column: string; readonly lane?: string; readonly label: string; readonly description?: string; readonly disabled?: boolean }`,
`LyraKanbanPlacement { readonly column: string; readonly lane: string | null; readonly index: number }`,
`LyraKanbanMoveDetail { readonly card: string; readonly from: LyraKanbanPlacement; readonly to: LyraKanbanPlacement; readonly overLimit: boolean }`,
`LyraKanbanCardContext { readonly column: string; readonly lane: string | null; readonly index: number; readonly total: number; readonly grabbed: boolean }`
and `LyraKanbanCardRenderer = (card: LyraKanbanCard, context: LyraKanbanCardContext) => unknown`.

| Property | Attribute | Purpose |
| --- | --- | --- |
| `columns` | — | `readonly LyraKanbanColumn[]`, default `[]`, in display order. |
| `lanes` | — | `readonly LyraKanbanLane[]`, default `[]`. Empty shows one band with no lane labels. |
| `cards` | — | `readonly LyraKanbanCard[]`, default `[]`. Order within a cell follows this array. Item objects keep their identity. |
| `renderCard` | — | Optional `(card, { column, lane, index, total, grabbed }) => unknown` that replaces the default `label` and `description`. |
| `label` | `label` | Names the board. A host `aria-label` wins; unset, the board is unnamed. |
| `disabled` | `disabled` | Blocks picking cards up. Cards stay focusable. Defaults to `false`; reflects. |
| `enforceLimits` | `enforce-limits` | Refuses, and announces, a move that would take a column past its `limit`. Defaults to `false`. |
| `virtualizeThreshold` | `virtualize-threshold` | A cell with more cards than this renders a window of them. `0` turns windowing off. Defaults to `100`. |

**Events:** `lr-card-move-request` — cancelable, fired before a move with `{ card, from, to, overLimit }`.
`from` and `to` are `{ column, lane, index }`; `lane` is `null` without lanes, and `to.index` counts
the target cell without the moved card. `lr-card-move` — the same detail, fired after the board
assigned the new `cards` array.

A moving card returns to where it started when the host disables it or the board, or a board
collection is truncated mid-move. Its preview index follows a target cell that shrinks, and a move
into a column or lane the host removed is never committed. A disabled card never paints the hover
fill. A move keeps repeated references to the same card object and any skipped records that share
the moved card's id, so the moved card stays the one admitted.

**CSS parts:** `base`, `board`, `column`, `column-over-limit`, `column-header`, `column-label`,
`column-count`, `limit-status`, `cell`, `lane-label`, `cards`, `card`, `card-grabbed`,
`card-disabled`, `content`, `card-label`, `card-description`, `empty`, `limit`. An over-limit column
also carries `data-over-limit`, and a moving card carries `data-grabbed`.

**CSS custom properties:** `--lr-kanban-gap` (default `var(--lr-space-s)`),
`--lr-kanban-column-min-inline-size` (`var(--lr-size-16rem)`), `--lr-kanban-column-bg`
(`var(--lr-color-neutral-fill-quiet)`), `--lr-kanban-column-radius` (`var(--lr-radius-container)`),
`--lr-kanban-column-padding` (`var(--lr-space-s)`), `--lr-kanban-card-bg`
(`var(--lr-color-surface)`), `--lr-kanban-card-hover-bg` (`var(--lr-color-surface-raised)`),
`--lr-kanban-card-border-color` (`var(--lr-color-border)`), `--lr-kanban-card-radius`
(`var(--lr-radius)`), `--lr-kanban-card-padding` (`var(--lr-space-s)`),
`--lr-kanban-card-grabbed-bg` (`var(--lr-color-brand-fill-quiet)`),
`--lr-kanban-card-grabbed-border-color` (`var(--lr-color-brand)`), `--lr-kanban-over-limit-color`
(`var(--lr-color-danger-on-quiet)`), `--lr-kanban-over-limit-bg`
(`var(--lr-color-danger-fill-quiet)`), `--lr-kanban-over-limit-border-color`
(`var(--lr-color-danger)`) and `--lr-kanban-cell-max-block-size` (`var(--lr-size-32rem)`).

A card sits in the cell named by its `column` and, while `lanes` is non-empty, its `lane`. The
first column, lane and card per id wins; a record without a nonblank string id is skipped, a card
naming an unknown column (or, with lanes, an unknown lane) is not shown, and a blank label falls
back to the id. The card's `label` names it in every announcement, including with `renderCard`.
When the collection limit cuts off `columns`, `lanes` or `cards`, the board shows a localized
`limit` note for each shortened collection and prevents moves. Each array keeps its first 10,000
entries at most. Columns and lanes may reach the 50,000-value snapshot limit sooner.
A board has at most 10,000 cells (columns times lanes). With more, it shows the leading lanes that fit
and a `limit` note with their number, counts only the cards of those lanes, and moves no card.

Every move is proposed first. Unless an `lr-card-move-request` listener calls `preventDefault()`,
the board assigns a new `cards` array — the moved card becomes a shallow copy with its new
`column` (and `lane`), every other entry keeps its identity, and your array is never mutated — and
then fires `lr-card-move`. A host that prevents the request can apply the move itself, at once or
after saving, by assigning `cards`; a prevented move the host did not apply is announced as not
applied. A drop on the starting position fires nothing. A listener that disconnects or disables the
board, or replaces its `cards`, `columns` or `lanes`, cancels the move; `lr-card-move` then does
not fire. If the host changes `cards` while a card is held, the move starts from the card's new
place, and a focused card the host moves keeps focus.

Keyboard: the board is one tab stop. Arrow keys move between cards (up and down through a column
and its lanes, left and right across columns, swapped under right-to-left layout), and Home and
End reach the ends of a cell. Space or Enter picks the focused card up; arrow keys then move it,
Space or Enter drops it, and Escape (on any card), focusing another card or leaving the board
returns it. Trying to pick up a disabled card, or any card of a disabled board, announces that it
cannot be moved; disabling the board while a card is held returns it. Each step is announced
through the shared polite live region, and every card is described by localized keyboard help.
Keys and presses on controls inside a card belong to those controls. Pointer: drag a card with
the primary mouse or pen button; releasing drops it, and a cancelled gesture, a lost pointer
capture or Escape returns it, swallowing the click the release would otherwise produce. The board
does not auto-scroll while dragging: drop within the visible area, or use the keyboard.
Touch input scrolls the board; set `touch-action: none` on `::part(card)` to drag by touch.

A column `limit` must be a whole number at or above zero. Its header then shows the card count
against the limit, counted across every lane. Once the count exceeds the limit, the column shows
a localized over-limit status. A move within a card's own column never changes the count, so it
is never over the limit, even in a column that already is. With `enforce-limits`, a keyboard user
keeps holding a refused card to choose another place, and a pointer drop returns it.

A cell holding more than `virtualize-threshold` cards scrolls on its own, capped by
`--lr-kanban-cell-max-block-size`, and renders only the cards near its viewport. Every card carries
`aria-setsize` and `aria-posinset`. The moving card (or else the board's tab stop) is also
rendered at its own offset when it lies outside the scrolled-to cards, so the board always keeps
one tab stop.

`renderCard` output renders in the card's `content` part inside the board's shadow root, so page
styles do not reach it: style it through `::part(content)`, inherited properties, or elements that
carry their own styles. Columns stack below a 30rem allocation.

```html
<lr-kanban id="board" label="Release board"></lr-kanban>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-kanban.js';
  const board = document.querySelector('#board');
  board.columns = [
    { id: 'todo', label: 'To do', limit: 4 },
    { id: 'doing', label: 'In progress', limit: 2 },
    { id: 'done', label: 'Done' },
  ];
  board.cards = [
    { id: 'a', column: 'todo', label: 'Draft release notes' },
    { id: 'b', column: 'doing', label: 'Pointer drag' },
  ];
  board.addEventListener('lr-card-move', () => localStorage.setItem('board', JSON.stringify(board.cards)));
</script>
```

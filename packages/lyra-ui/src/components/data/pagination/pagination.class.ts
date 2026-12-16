import { stopChildEvent } from '../../../internal/child-event-containment.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { needsLocalizedNumberField } from '../../../internal/native-number-locale.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { styleMap } from '../../../internal/style-map.js';
import { activeFocusFromHost } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { chevronIcon } from '../../../internal/icons.js';
import { literalSetConverter, trueDefaultBooleanConverter, blankNumberConverter } from '../../../internal/converters.js';
import { shouldIgnoreActivationKey } from '../../../internal/list-navigation.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { finiteCount, finiteInteger } from '../../../internal/numbers.js';
import { styles } from './pagination.styles.js';
import { safeLinkHref } from '../../../internal/safe-url.js';
import { sizes } from '../../../internal/sizes.styles.js';
import type { LyraAppearance, LyraSize } from '../../../internal/variants.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { pageForOffset, pageOffset, pageSizeChoices, remapPageForSize } from '../../../internal/page-size.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_paginationAppliedUnknownTotal, LYRA_DEFAULT_paginationEmptySummary, LYRA_DEFAULT_paginationInvalidPage, LYRA_DEFAULT_paginationInvalidPageUnknownTotal, LYRA_DEFAULT_paginationJumpToPage, LYRA_DEFAULT_paginationPage, LYRA_DEFAULT_paginationPageSize, LYRA_DEFAULT_paginationPageSizeOption } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_items, LYRA_DEFAULT_next, LYRA_DEFAULT_paginationApplied, LYRA_DEFAULT_paginationFirstPage, LYRA_DEFAULT_paginationLabel, LYRA_DEFAULT_paginationLastPage, LYRA_DEFAULT_paginationSummary, LYRA_DEFAULT_previous } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** `standard` renders the numbered page list; `compact` collapses it to the page-jump field. */
export type LyraPaginationFormat = 'standard' | 'compact';

const PAGINATION_FORMAT = literalSetConverter<LyraPaginationFormat>(['standard', 'compact'], 'standard');

export interface LyraPaginationChangeDetail {
  readonly page: number;
  readonly pageSize: number;
  /** Zero-based index of the page's first item, `(page - 1) * pageSize`, for offset/limit back ends. */
  readonly offset: number;
}

/** Frozen change detail; `offset` is derived so callers never convert page numbers by hand. */
function changeDetail(page: number, pageSize: number): LyraPaginationChangeDetail {
  return Object.freeze({ page, pageSize, offset: pageOffset(page, pageSize) });
}

export interface LyraPaginationEventMap {
  'lr-before-page-change': CustomEvent<LyraPaginationChangeDetail>;
  'lr-page-change': CustomEvent<LyraPaginationChangeDetail>;
  'lr-before-page-size-change': CustomEvent<LyraPaginationChangeDetail>;
  'lr-page-size-change': CustomEvent<LyraPaginationChangeDetail>;
  'lr-activate': CustomEvent<{ value: number }>;
  blur: FocusEvent;
  focus: FocusEvent;
}

/** One rendered slot in the page list: a real page, or a run of pages that was skipped. */
type PaginationItem =
  | { readonly type: 'page'; readonly page: number }
  | { readonly type: 'gap'; readonly target: number };

/** Upper bound on rendered page slots. `totalPages` is derived from consumer-supplied item counts
 *  and can be arbitrarily large (a million items at one per page), so the list length is capped
 *  rather than trusted; `siblingCount`/`boundaryCount` are clamped to keep it reachable. */
const MAX_PAGE_SLOTS = 101;
const MAX_WINDOW_COUNT = 25;

/** Inclusive integer sequence, empty when the bounds cross. */
function pageSequence(from: number, to: number): number[] {
  return to < from ? [] : Array.from({ length: to - from + 1 }, (_, offset) => from + offset);
}

/**
 * Lays out the page list: `boundaryCount` pages pinned at each end, a window of `siblingCount`
 * pages either side of the current page, and a gap wherever a run of pages was skipped.
 *
 * The rendered slot count stays the same on every page, so the control keeps its width while the
 * reader pages through instead of jittering as gaps appear and disappear. That is what the last
 * step buys: a side that turns out not to need a gap hands its slot back to the window as one more
 * page number.
 */
function paginationItems(
  current: number,
  totalPages: number,
  siblingCount: number,
  boundaryCount: number
): PaginationItem[] {
  if (totalPages <= 0) return [];
  const asPage = (page: number): PaginationItem => ({ type: 'page', page });
  // Both boundaries, both sibling runs, the current page, and one slot per potential gap.
  const budget = Math.min(boundaryCount * 2 + siblingCount * 2 + 3, MAX_PAGE_SLOTS);
  if (totalPages <= budget) return pageSequence(1, totalPages).map(asPage);

  const windowFloor = boundaryCount + 1; // first page after the leading boundary
  const windowCeiling = totalPages - boundaryCount; // last page before the trailing boundary
  let from = current - siblingCount;
  let to = current + siblingCount;
  // Push the window back inside the boundaries, spending the overflow on the opposite side rather
  // than shortening the window.
  if (from < windowFloor) {
    to += windowFloor - from;
    from = windowFloor;
  }
  if (to > windowCeiling) {
    from -= to - windowCeiling;
    to = windowCeiling;
  }
  from = Math.max(from, windowFloor);
  to = Math.min(to, windowCeiling);

  let spare = (from > windowFloor ? 0 : 1) + (to < windowCeiling ? 0 : 1);
  while (spare > 0) {
    if (to < windowCeiling) to += 1;
    else if (from > windowFloor) from -= 1;
    else break;
    spare -= 1;
  }
  // A gap standing for one page shows that page instead; the slot count is unchanged.
  if (from === windowFloor + 1) from = windowFloor;
  if (to === windowCeiling - 1) to = windowCeiling;

  return [
    ...pageSequence(1, boundaryCount).map(asPage),
    ...(from > windowFloor
      ? [
          {
            type: 'gap',
            target: Math.max(windowFloor, from - Math.max(1, siblingCount * 2 + 1)),
          } as const,
        ]
      : []),
    ...pageSequence(from, to).map(asPage),
    ...(to < windowCeiling
      ? [
          {
            type: 'gap',
            target: Math.min(windowCeiling, to + Math.max(1, siblingCount * 2 + 1)),
          } as const,
        ]
      : []),
    ...pageSequence(totalPages - boundaryCount + 1, totalPages).map(asPage),
  ];
}

/**
 * `<lr-pagination>` — controlled, server-friendly page navigation: a numbered
 * page list with elided gaps, optional first/last controls, an optional
 * item-range summary, and a compact layout that swaps the list for an
 * editable page jump.
 *
 * The component never mutates `page`. Button and compact-field activation emits
 * `lr-page-change`; link-mode anchors navigate without either page-change event. The consumer
 * applies a button/field request after its own routing or data-fetch decision. Once the `page` property changes, a polite
 * live region announces the applied page and focus follows the newly current
 * page control (or the compact page field).
 * Public `focus()`, `blur()`, and `click()` resolve the primary control for the active format:
 * the applied page control in standard format, or the page-jump input in compact format.
 *
 * `total="-1"` enters indeterminate mode for a server API that never returns a total (limit/offset
 * and cursor/keyset APIs typically don't) -- it renders previous/next plus a page-number field, no
 * numbered page list, no item-range summary, and no `page-count`. `format`, `with-summary`, and
 * `with-edges` are ignored in this mode: there is no total to lay a page list or a "last page"
 * button against. `hasNext` (default `true`) is the one extra signal the mode needs -- previous
 * availability stays derivable from `page` alone, but forward availability generally is not for a
 * caller with no total. Any OTHER negative `total` (e.g. a computed `-50`) still renders the
 * ordinary empty state, exactly like today: only the exact `-1` sentinel opts in, so a garbage or
 * miscalculated negative value never silently reclassifies into a different rendering mode. Picked
 * over a pair of `has-next`/`has-previous` booleans as the sole entry point because `total` is the
 * one property every consumer already sets, and it mirrors `<lr-table>`'s own established
 * negative-sentinel `total-items` precedent (see that property's own doc for why the two sentinels
 * are kept numerically distinct). Event, focus-management, and announcement contracts are
 * unchanged: `lr-before-page-change`/`lr-page-change`/`lr-activate` fire the same way, and the
 * applied-page announcement/focus-follow both still run, just against a page-only message with no
 * total-pages figure.
 *
 * @customElement lr-pagination
 * @event lr-before-page-change - Fired before a valid button or compact-field page request.
 *   `detail: { page, pageSize, offset }`, where `offset` is `(page - 1) * pageSize`. Cancelable;
 *   vetoing it suppresses `lr-page-change`. Link-mode
 *   anchors navigate without emitting.
 *   The page field's own editing events (`beforeinput`, `input`, `change` and the localized
 *   field's `lr-input`/`lr-change`/`lr-change-request`/`lr-invalid`) stay inside the pager, so an
 *   ancestor listener can neither observe nor veto a typed draft; key events, including the Enter
 *   that commits it, still reach the host. A draft past the last
 *   requestable page (the current page in indeterminate mode once `has-next` is false) or text
 *   the field cannot parse marks the field `aria-invalid="true"` while typed.
 * @event lr-page-change - Fired when a button or compact field requests a valid page.
 *   `detail: { page, pageSize, offset }`. The component remains controlled and never mutates `page`
 *   itself; link-mode anchors navigate without emitting.
 * @event lr-activate - Fired on every accepted page request, whether or not the page actually
 *   moved. `detail: { value }` carries the requested page number. Bubbling and composed, so a host
 *   outside the shadow tree receives it. Not cancelable: `lr-before-page-change` is this
 *   component's veto point, and a vetoed request emits no activation at all. Re-requesting the
 *   current page is the case `lr-page-change` deliberately stays silent for -- "load that page
 *   again" is a real intent, and it is otherwise unobservable, because the page buttons and the
 *   jump input live in this shadow root, so a retargeted `click` names no page and pressing Enter
 *   on the jump field produces no click. When a request does move the page,
 *   `lr-before-page-change` and `lr-page-change` are emitted first. Link-mode anchors navigate
 *   without emitting.
 * @event lr-before-page-size-change - Fired before a page-size selector request (rendered only
 *   when `pageSizeOptions` is non-empty). `detail: { page, pageSize, offset }` carries the proposed size
 *   and the page that keeps the current first item in view. Cancelable; vetoing it suppresses
 *   `lr-page-size-change` and restores the selector to the applied size.
 * @event lr-page-size-change - Fired when the page-size selector requests a different size.
 *   `detail: { page, pageSize, offset }`, where `page` is `floor(((page - 1) * oldSize) / pageSize) + 1`,
 *   clamped to the new page count when the total is known. The component remains controlled: it
 *   mutates neither `pageSize` nor `page`, and the selector keeps showing the applied size until
 *   the consumer sets both.
 * @slot first-icon - Replacement for the first-page icon.
 * @slot previous-icon - Replacement for the previous-page icon.
 * @slot next-icon - Replacement for the next-page icon.
 * @slot last-icon - Replacement for the last-page icon.
 * @event {FocusEvent} blur - Re-dispatched from an internal pagination control as one bubbling,
 *   composed native `FocusEvent`, preserving its focus payload.
 * @event {FocusEvent} focus - Re-dispatched from an internal pagination control as one bubbling,
 *   composed native `FocusEvent`, preserving its focus payload.
 * @csspart base - Compatibility name for the navigation wrapper; use `pagination`.
 * @csspart pagination - The navigation wrapper. It is the same node as `base`.
 * @csspart summary - The item-range summary.
 * @csspart controls - The previous/pages/next control group.
 * @csspart pages - The `role="list"` wrapper around the numbered page items.
 * @csspart page - One numbered page control; a `<button>`, or an `<a>` when `href-template` is set.
 * @csspart page-current - Also carried by the page control for the applied page, alongside `page`.
 * @csspart button - Shared part on every page, ellipsis, and navigation control.
 * @csspart ellipsis - An interactive control that jumps across a skipped run of pages.
 * @csspart first-button - The first-page button, rendered with `with-edges`.
 * @csspart first-icon - The first-page directional icon.
 * @csspart previous-button - The previous-page button.
 * @csspart previous-icon - The previous-page directional icon.
 * @csspart page-field - The current-page input and page-count wrapper (`format="compact"`).
 * @csspart label - Upstream alias on the same compact wrapper as `page-field`.
 * @csspart page-input - The validated numeric page-jump input (`format="compact"`).
 * @csspart page-count - The total page count shown after the input (`format="compact"`).
 * @csspart page-error - The visible correction message for an out-of-range or non-integer page-jump
 *   draft; it describes the input, and committing that draft also announces it politely.
 * @csspart page-size - The native page-size `<select>`, rendered after the navigation controls
 *   only while `pageSizeOptions` is non-empty, in every format including indeterminate mode.
 * @csspart next-button - The next-page button.
 * @csspart next-icon - The next-page directional icon.
 * @csspart last-button - The last-page button, rendered with `with-edges`.
 * @csspart last-icon - The last-page directional icon.
 * @csspart live-region - The visually hidden, `aria-hidden` mirror of the applied-page
 * announcement. The announcement itself lands in the shared light-DOM polite region
 * (`acquireAnnouncementSink()` in `internal/announcer.ts`), because a live region inside a shadow
 * root is not reliably announced; this part is a styling/inspection surface only.
 * @cssstate disabled - Applied when the public `disabled` property is true.
 * @cssprop --lr-form-control-touch-font-size-min - Minimum font size of the inner text inputs under touch density.
 * @cssprop --lr-pagination-control-size - Control inline/block size; defaults from the `size` variant.
 * @cssprop --lr-pagination-font-size - Control font size; defaults from the `size` variant.
 * @cssprop --lr-pagination-control-bg - Resting background of every control; defaults from the
 *   `appearance` variant.
 * @cssprop --lr-pagination-control-border-color - Resting border color of every control; defaults
 *   from the `appearance` variant.
 * @cssprop [--lr-pagination-control-color=var(--lr-color-text)] - Resting control foreground.
 * @cssprop [--lr-pagination-current-bg=var(--lr-color-brand)] - Current-page background.
 * @cssprop [--lr-pagination-current-border-color=transparent] - Current-page border color.
 * @cssprop [--lr-pagination-current-color=var(--lr-color-on-brand)] - Current-page foreground.
 * @cssprop [--lr-pagination-hover-bg=var(--lr-color-brand-quiet)] - Ordinary control hover background.
 * @cssprop [--lr-pagination-hover-border-color=var(--lr-color-brand)] - Ordinary control hover border color.
 * @cssprop --lr-pagination-active-bg - Ordinary control pressed background; defaults to the
 *   current quiet-brand active mix.
 * @cssprop [--lr-pagination-active-border-color=var(--lr-color-brand)] - Ordinary control pressed border color.
 * @cssprop [--lr-pagination-current-hover-bg=var(--lr-color-brand)] - Current-page hover background.
 *   Unset, falls back to `--lr-pagination-current-bg`, then brand.
 * @cssprop [--lr-pagination-current-hover-border-color=transparent] - Current-page hover border color.
 *   Unset, falls back to `--lr-pagination-current-border-color`, then transparent.
 * @cssprop --lr-pagination-current-active-bg - Current-page pressed background; defaults to the
 *   current brand active mix, mixed from `--lr-pagination-current-bg`.
 * @cssprop [--lr-pagination-current-active-border-color=transparent] - Current-page pressed border color.
 *   Unset, falls back to `--lr-pagination-current-border-color`, then transparent.
 * @cssprop [--lr-pagination-control-radius=var(--lr-radius)] - Border radius of navigation
 * buttons and the page input.
 * @cssprop [--lr-pagination-control-padding=var(--lr-space-xs)] - Inner padding of the nav buttons
 * and the page input. Uniform across every `size` (the control footprint is fixed by
 * `--lr-pagination-control-size`, so this only adjusts the icon/digit inset).
 * @cssprop [--lr-pagination-base-gap=var(--lr-space-m)] - Gap between the summary and controls.
 * @cssprop [--lr-pagination-controls-gap=var(--lr-space-xs)] - Gap between the navigation controls
 *   and the numbered-page list or compact page field.
 * @cssprop [--lr-pagination-pages-gap=var(--lr-space-xs)] - Gap between numbered page controls.
 * @cssprop [--lr-pagination-page-field-gap=var(--lr-space-2xs)] - Gap between the compact page
 *   input and the page count (`[part="page-field"]`).
 * @cssprop [--lr-pagination-invalid-border-color=var(--lr-color-danger)] - Border color of
 *   `[part="page-input"]` while the typed page is out of range (`aria-invalid="true"`).
 * @status stable
 * @since 4.0.0
 */
export class LyraPagination extends LyraElement<LyraPaginationEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    items: LYRA_DEFAULT_items,
    next: LYRA_DEFAULT_next,
    paginationApplied: LYRA_DEFAULT_paginationApplied,
    paginationAppliedUnknownTotal: LYRA_DEFAULT_paginationAppliedUnknownTotal,
    paginationEmptySummary: LYRA_DEFAULT_paginationEmptySummary,
    paginationFirstPage: LYRA_DEFAULT_paginationFirstPage,
    paginationInvalidPage: LYRA_DEFAULT_paginationInvalidPage,
    paginationInvalidPageUnknownTotal: LYRA_DEFAULT_paginationInvalidPageUnknownTotal,
    paginationJumpToPage: LYRA_DEFAULT_paginationJumpToPage,
    paginationLabel: LYRA_DEFAULT_paginationLabel,
    paginationLastPage: LYRA_DEFAULT_paginationLastPage,
    paginationPage: LYRA_DEFAULT_paginationPage,
    paginationPageSize: LYRA_DEFAULT_paginationPageSize,
    paginationPageSizeOption: LYRA_DEFAULT_paginationPageSizeOption,
    paginationSummary: LYRA_DEFAULT_paginationSummary,
    previous: LYRA_DEFAULT_previous,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, sizes, styles];

  /** The currently applied page. Controlled; this component never mutates it. */
  @property({ converter: blankNumberConverter(1), reflect: true }) page = 1;
  /** Number of items represented by one page. Non-positive values produce no pages. */
  @property({ converter: blankNumberConverter(10), attribute: 'page-size' }) pageSize = 10;
  private _offset?: number;
  /** Whether `offset` is the last value that positioned the page (see `applyOffset`). */
  private offsetDrivesPage = false;
  /** Zero-based index of the first item on the applied page, for offset/limit back ends. While
   *  set to a finite non-negative number it derives `page` as `floor(offset / pageSize) + 1` (a
   *  non-multiple floors to the page containing it) whenever it changes, and again on a `pageSize`
   *  change until `page` is written on its own; `page` wins when both are set in the same update,
   *  and a `page` written without `offset` leaves the stale offset inert until `offset` is written
   *  again (even with the same value). Negative and non-finite values normalize to
   *  `undefined`, which leaves `page` alone. Change events report the matching `offset`. */
  @property({ converter: blankNumberConverter(undefined) })
  get offset(): number | undefined {
    return this._offset;
  }
  set offset(value: number | undefined) {
    const old = this._offset;
    this._offset = typeof value === 'number' && Number.isFinite(value) && value >= 0 ? finiteCount(value) : undefined;
    // After a `page` write left the offset inert, writing the same offset again is still a request
    // to page by it: report a change so `applyOffset()` re-engages it.
    const reengage = this._offset !== undefined && old === this._offset && !this.offsetDrivesPage;
    this.requestUpdate('offset', reengage ? undefined : old);
  }
  /** Total item count. `-1` enables indeterminate mode. Other non-positive values render the empty state. */
  @property({ converter: blankNumberConverter(0) }) total = 0;
  /** Whether at least one more page exists past the current one. Consulted only in indeterminate
   *  mode (`total="-1"`, see the class doc) -- previous availability is always derivable from
   *  `page`, but forward availability generally is not for a caller with no total. Defaults to
   *  `true` so an indeterminate pager stays navigable until told otherwise. */
  @property({ type: Boolean, attribute: 'has-next', reflect: true, converter: trueDefaultBooleanConverter })
  hasNext = true;
  /** Disables all navigation controls. Pagination is navigation, not a form control: like a native
   *  link, it ignores an ancestor `<fieldset disabled>`, so set this to disable it with a form. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /** Disables navigation and exposes `aria-busy="true"` while a page is loading. */
  @property({ type: Boolean, reflect: true }) loading = false;
  /** Shows the localized range summary. Defaults to `false`. */
  @property({ type: Boolean, attribute: 'with-summary', reflect: true })
  withSummary = false;
  /** Control footprint, on the library-wide six-step ladder. Web Awesome's and Shoelace's
   *  `small`/`medium`/`large` spellings are accepted as exact synonyms of `s`/`m`/`l`, so
   *  migrating from either is a tag rename with no attribute rewrite. */
  @property({ reflect: true }) size: LyraSize = 'm';
  private _format: LyraPaginationFormat = 'standard';
  /** `standard` renders the numbered page list; `compact` swaps it for the editable page jump,
   *  which fits a toolbar or a card footer where a full list would not. Unknown runtime values
   *  normalize to `standard`. */
  @property({ reflect: true, converter: PAGINATION_FORMAT })
  get format(): LyraPaginationFormat {
    return this._format;
  }
  set format(value: LyraPaginationFormat) {
    const normalized = PAGINATION_FORMAT.normalizeReflected(this, 'format', value);
    const previous = this._format;
    if (previous === normalized) return;
    this._format = normalized;
    this.requestUpdate('format', previous);
  }
  /** Pages shown either side of the current page in the numbered list. */
  @property({ converter: blankNumberConverter(2), attribute: 'sibling-count' }) siblingCount = 2;
  /** Pages always pinned at the start and at the end of the numbered list. */
  @property({ converter: blankNumberConverter(1), attribute: 'boundary-count' }) boundaryCount = 1;
  /** Renders buttons that jump straight to the first and last page. */
  @property({ type: Boolean, attribute: 'with-edges', reflect: true })
  withEdges = false;
  /** Hides the previous and next controls while retaining pages and optional edge controls. */
  @property({ type: Boolean, attribute: 'without-nav', reflect: true })
  withoutNav = false;
  /** Renders nothing when zero or one page exists. */
  @property({ type: Boolean, attribute: 'hide-single-page', reflect: true })
  hideSinglePage = false;
  /** Renders each page as a link instead of a button, for SSR, crawlers, and no-JS navigation.
   *  A string uses `{page}` as the placeholder (`/products?page={page}`); a function receives the
   *  page number and returns the URL. A page whose resolved URL is not a safe navigation target
   *  falls back to a button. */
  @property({ attribute: 'href-template' }) hrefTemplate:
    | string | ((page: number) => string) = '';
  /** Resting look of every control. The applied page stays a solid brand chip in all of them, so
   *  it is never the appearance that decides whether the current page is identifiable. */
  @property({ reflect: true }) appearance: LyraAppearance = 'outlined';

  private _pageSizeOptions: readonly number[] = Object.freeze([]);
  /** Bumped by every `pageSizeOptions` write, so one made while another is being read wins. */
  private pageSizeOptionsAssignment = 0;
  /** Page sizes offered by an opt-in page-size selector. JS property only. Values that are not
   *  finite positive integers are dropped, duplicates collapse and the list sorts ascending; the
   *  applied `pageSize` is always offered even when absent. Empty (the default) renders no selector.
   * @default [] */
  @property({ attribute: false })
  get pageSizeOptions(): readonly number[] {
    return this._pageSizeOptions;
  }
  set pageSizeOptions(value: readonly number[]) {
    const assignment = ++this.pageSizeOptionsAssignment;
    const next = Object.freeze(pageSizeChoices(value, 0));
    if (assignment !== this.pageSizeOptionsAssignment) return;
    const previous = this._pageSizeOptions;
    if (next.length === previous.length && next.every((size, index) => size === previous[index])) return;
    this._pageSizeOptions = next;
    this.requestUpdate('pageSizeOptions', previous);
  }
  /** Accessible-name override for the page-size selector. Omitting it, or an empty or
   *  whitespace-only value, localizes the `paginationPageSize` message. */
  @property({ attribute: 'page-size-label' }) pageSizeLabel?: string;

  /** Optional item noun used in the summary. Omitted, the localized `items` message is used; an
   *  explicit empty string is used as given. */
  @property({ attribute: 'item-label' }) itemLabel?: string;
  /** Accessible name forwarded from the host to the internal navigation landmark. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  /** Accessible-name override for the internal navigation landmark, applied when no host
   *  `aria-label` is set. Optional. Omitting it localizes the default `paginationLabel` message;
   *  an explicit empty string renders no visible/accessible label. */
  @property() label?: string;
  /** Optional control-label overrides. Omission localizes the matching message key; supplied
   * strings, including the built-in English text, render verbatim. An empty or whitespace-only
   * value is treated as unset, because these controls have no visible text to name them. */
  @property({ attribute: 'page-label' }) pageLabel?: string;
  /** Accessible name for the previous-page control. */
  @property({ attribute: 'previous-label' }) previousLabel?: string;
  /** Accessible name for the next-page control. */
  @property({ attribute: 'next-label' }) nextLabel?: string;
  /** Accessible name for the first-page control. */
  @property({ attribute: 'first-label' }) firstLabel?: string;
  /** Accessible name for the last-page control. */
  @property({ attribute: 'last-label' }) lastLabel?: string;

  @state() private draftPage = '';
  @state() private invalidDraft = false;
  /** The rejected draft whose correction message was last announced, so one commit speaks once. */
  private announcedInvalidDraft: string | null = null;
  @state() private liveText = '';
  /** Whether the page field may compare against the browser's own number locale. A server has none
   *  and renders against English, so a hydrating first render keeps that baseline and the browser
   *  locale applies from the following update. */
  @state() private browserNumberLocale = false;
  @query('[part="page-input"]') private pageInput?: HTMLInputElement;
  private readonly internals = attachInternalsSafely(this);
  private initialized = false;
  /** Handle on the shared light-DOM live region page changes actually announce through -- a region
   *  rendered inside this shadow root is not reliably announced (JAWS with Firefox ignores one
   *  outright), so `[part="live-region"]` is only an `aria-hidden` mirror. */
  private readonly sink = new AnnouncementSinkController(this, { eager: ['polite'] });
  private pendingFocusPage?: number;
  private pendingFocusOrigin: Element | null = null;

  private clearPendingFocus(): void {
    this.pendingFocusPage = undefined;
    this.pendingFocusOrigin = null;
  }

  /** Whether `target` sits in this pager along the flattened tree, crossing nested shadow roots
   *  and constructor realms. */
  private focusTargetIsInside(target: Element): boolean {
    return composedContains(this, target);
  }

  override disconnectedCallback(): void {
    this.clearPendingFocus();
    this.announcedInvalidDraft = null;
    super.disconnectedCallback();
  }

  /** The primary page control for the active format. Indeterminate mode always renders the
   *  page-jump field (see `render()`), regardless of `format`. */
  private get primaryControl(): HTMLElement | undefined {
    return this.format === 'compact' || this.indeterminate
      ? this.pageInput
      : this.renderRoot?.querySelector<HTMLElement>('[part~="page-current"]') ?? undefined;
  }

  /** Focus the current-page button/link, or the editable page-jump input in compact format. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.primaryControl?.focus(options);
  }

  /** Blur the primary page control for the active format. */
  override blur(): void {
    this.primaryControl?.blur();
  }

  /** Forward host activation to the primary page control for the active format. */
  override click(): void {
    if (!this.controlsDisabled) this.primaryControl?.click();
  }

  /** Read-time-safe view of `total` -- non-negative, finite, truncated to a whole item count. */
  private get normalizedTotalItems(): number {
    return finiteCount(this.total);
  }

  /** Read-time-safe view of `pageSize` -- non-negative, finite, truncated to a whole item count. */
  private get normalizedPageSize(): number {
    return finiteCount(this.pageSize);
  }

  /** Private total-page calculation used by rendering and navigation. */
  private get calculatedTotalPages(): number {
    if (this.normalizedTotalItems === 0 || this.normalizedPageSize === 0) return 0;
    return Math.ceil(this.normalizedTotalItems / this.normalizedPageSize);
  }

  /** The total number of pages, derived from `total` and `pageSize`. Always `0` in indeterminate
   *  mode -- there is no total to derive a page count from. */
  get totalPages(): number {
    return this.calculatedTotalPages;
  }

  /** `total === -1` exactly (see the class doc and `total`'s own doc) -- the one sentinel that
   *  enters indeterminate mode. Any other negative `total` still renders the ordinary empty state. */
  private get indeterminate(): boolean {
    return this.total === -1;
  }

  /** True whenever the control has a page to show at all -- either a real derived page count, or
   *  indeterminate mode, which always has "a" current page even though it has no total. Replaces a
   *  bare `calculatedTotalPages === 0` empty-state check everywhere indeterminate mode also counts
   *  as non-empty. A non-positive page size has no page in either mode. */
  private get hasPages(): boolean {
    return (this.indeterminate && this.normalizedPageSize > 0) || this.calculatedTotalPages > 0;
  }

  /** The highest page a request may target: unbounded in indeterminate mode while `hasNext` holds
   *  and the current page once it does not, the derived page count otherwise. */
  private get maxRequestablePage(): number {
    if (!this.indeterminate) return this.calculatedTotalPages;
    return this.hasNext ? Number.MAX_SAFE_INTEGER : Math.max(1, this.currentPage);
  }

  /** The last page the field accepts, or `undefined` while indeterminate mode has further pages. */
  private get knownLastPage(): number | undefined {
    return this.indeterminate && this.hasNext ? undefined : Math.max(1, this.maxRequestablePage);
  }

  /** Read-time-safe view of the controlled `page` property, clamped to `[1, totalPages]` (the
   *  page count itself depending on the now-safe `total`/`pageSize` above) -- never mutates
   *  `page` itself, matching this component's fully controlled contract. Indeterminate mode has no
   *  upper bound to clamp against, only a floor of `1`. */
  private get currentPage(): number {
    if (this.indeterminate) return finiteInteger(this.page, 1, 1, Number.MAX_SAFE_INTEGER);
    if (this.calculatedTotalPages === 0) return 0;
    return finiteInteger(this.page, 1, 1, this.calculatedTotalPages);
  }

  private get controlsDisabled(): boolean {
    return this.disabled || this.loading || !this.hasPages;
  }

  /** Read-time-safe view of `siblingCount`, clamped so the rendered list stays bounded. */
  private get normalizedSiblingCount(): number {
    return finiteCount(this.siblingCount, 2, MAX_WINDOW_COUNT);
  }

  /** Read-time-safe view of `boundaryCount`, clamped so the rendered list stays bounded. */
  private get normalizedBoundaryCount(): number {
    return finiteCount(this.boundaryCount, 1, MAX_WINDOW_COUNT);
  }

  /** The URL this page would navigate to, or `null` when there is no template or the resolved URL
   *  is not a safe navigation target (a `javascript:`/`data:` template fails closed to a button
   *  rather than shipping the scheme into an anchor). A throwing function template also fails
   *  closed to a button. */
  private pageHref(page: number): string | null {
    const template = this.hrefTemplate;
    if (typeof template === 'function') {
      try {
        return safeLinkHref(template(page));
      } catch {
        return null;
      }
    }
    if (typeof template !== 'string' || template === '') return null;
    return safeLinkHref(template.split('{page}').join(String(page)));
  }

  private get hasHrefTemplate(): boolean {
    const template = this.hrefTemplate;
    return (
      typeof template === 'function' || (typeof template === 'string' && template !== '')
    );
  }

  /** Resolve a URL only for a control that can navigate. Configured link mode keeps inactive
   * controls as anchors without invoking a consumer callback or exposing an `href`. */
  private pageLink(page: number, inactive: boolean): { href: string | null; renderAnchor: boolean } {
    if (!this.hasHrefTemplate) return { href: null, renderAnchor: false };
    if (inactive || page < 1 || page > this.maxRequestablePage) {
      return { href: null, renderAnchor: true };
    }
    const href = this.pageHref(page);
    return { href, renderAnchor: href !== null };
  }

  private summaryText(): string {
    const total = this.normalizedTotalItems;
    const itemLabel = this.itemLabel == null ? this.localize('items', undefined, { count: total }) : this.itemLabel;
    if (this.calculatedTotalPages === 0) {
      return this.localize('paginationEmptySummary', undefined, {
        total: this.formatLocaleNumber(0),
        itemLabel,
      });
    }
    const start = (this.currentPage - 1) * this.normalizedPageSize + 1;
    const end = Math.min(total, this.currentPage * this.normalizedPageSize);
    return this.localize('paginationSummary', undefined, {
      start: this.formatLocaleNumber(start),
      end: this.formatLocaleNumber(end),
      total: this.formatLocaleNumber(total),
      itemLabel,
    });
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.seedFirstRenderState(() => {
      this.browserNumberLocale = true;
    });
    this.applyOffset(changed);
    setCustomState(this.internals, 'disabled', this.disabled);
    if (changed.has('page') || changed.has('pageSize') || changed.has('total')) {
      this.draftPage = this.hasPages ? String(this.currentPage) : '';
      this.invalidDraft = false;
      this.announcedInvalidDraft = null;
    } else if (changed.has('hasNext') && this.indeterminate && this.draftPage !== '') {
      // The limit moved under a typed draft. Empty and unparseable text stay as they were judged.
      this.invalidDraft = this.validRequestedPage(this.draftPage) === null;
      this.announcedInvalidDraft = null;
    }
    if (this.initialized && changed.has('pageSize') && this.pageSizeOptions.length > 0 && this.normalizedPageSize > 0) {
      // Same contract as an applied page: announced once the controlled value changes.
      this.liveText = this.pageSizeOptionText(this.normalizedPageSize);
      this.sink.announcePolite(this.liveText);
    }
    if (this.initialized && changed.has('page') && this.indeterminate && this.hasPages) {
      this.liveText = this.localize('paginationAppliedUnknownTotal', undefined, {
        page: this.formatLocaleNumber(this.currentPage),
      });
      // Announced from the computation, not from a rendered text change: the shared region appends
      // each announcement as its own node, so returning to a page already announced is read again
      // instead of being a silent no-op.
      this.sink.announcePolite(this.liveText);
    } else if (this.initialized && changed.has('page') && this.calculatedTotalPages > 0) {
      this.liveText = this.localize('paginationApplied', undefined, {
        page: this.formatLocaleNumber(this.currentPage),
        totalPages: this.formatLocaleNumber(this.calculatedTotalPages),
      });
      this.sink.announcePolite(this.liveText);
    }
    this.initialized = true;
  }

  /** Derives `page` from `offset` before anything reads it. On the first update `page` is in the
   *  change set with its default, so only an authored `page` attribute or a non-default value
   *  there counts as "page set in the same update". */
  private applyOffset(changed: PropertyValues): void {
    const offset = this._offset;
    const pageSet = changed.has('page') && (this.hasUpdated || this.hasAttribute('page') || this.page !== 1);
    // A `page` written on its own (or winning over `offset`) leaves `offset` stale, so a later
    // `pageSize`-only change must not rederive the page from it.
    if (changed.has('offset')) this.offsetDrivesPage = offset !== undefined && !pageSet;
    else if (pageSet) this.offsetDrivesPage = false;
    if (offset === undefined || !this.offsetDrivesPage || !(changed.has('offset') || changed.has('pageSize'))) return;
    if (this.normalizedPageSize === 0) return;
    this.page = pageForOffset(offset, this.normalizedPageSize);
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // Only the page-jump field composes a child element (the localized number field).
    if (this.indeterminate || this.format === 'compact') ensureLazyChildren(this, 'pagination');
    if (!changed.has('page') || this.pendingFocusPage === undefined) return;
    const requestedPage = this.pendingFocusPage;
    // Read from the host's own tree (closed application roots included) and treat any focus inside
    // this pager -- nested shadow roots such as the localized page field's included -- or fallen
    // back to the document root as still ours to place.
    const active = activeFocusFromHost(this);
    const doc = this.ownerDocument;
    const focusMovedOutside =
      active !== this.pendingFocusOrigin &&
      active !== null &&
      active !== doc.body &&
      active !== doc.documentElement &&
      !this.focusTargetIsInside(active);
    this.clearPendingFocus();
    if (this.currentPage !== requestedPage || focusMovedOutside) return;
    const target =
      this.format === 'compact' || this.indeterminate
        ? this.pageInput
        : this.renderRoot.querySelector<HTMLElement>('[part~="page-current"]');
    target?.focus();
  }

  private validRequestedPage(value: string): number | null {
    if (value.trim() === '') return null;
    const page = Number(value);
    if (!Number.isInteger(page) || page < 1 || page > this.maxRequestablePage) return null;
    return page;
  }

  private requestPage(page: number): void {
    if (this.controlsDisabled || page < 1 || page > this.maxRequestablePage) {
      return;
    }
    // Indeterminate mode has no upper page bound, so `hasNext` is the only thing standing between
    // an accepted request and a page past the caller's known last one.
    if (this.indeterminate && page > this.currentPage && !this.hasNext) {
      return;
    }
    if (page !== this.currentPage) {
      const previousPage = this.page;
      const focusOrigin = activeFocusFromHost(this);
      const pageSize = this.normalizedPageSize;
      const detail = (): LyraPaginationChangeDetail => changeDetail(page, pageSize);
      const vetoed = this.emit('lr-before-page-change', detail(), { cancelable: true }).defaultPrevented;
      // A listener may also have disabled or detached the control; the accepted request no longer
      // applies. (A listener may still change `pageSize`: the request reports what was proposed.)
      if (vetoed || !this.isConnected || this.controlsDisabled || this.page !== previousPage ||
        page > this.maxRequestablePage || (this.indeterminate && page > this.currentPage && !this.hasNext)) {
        this.draftPage = this.hasPages ? String(this.currentPage) : '';
        this.invalidDraft = false;
        this.announcedInvalidDraft = null;
        return;
      }
      this.pendingFocusPage = page;
      this.pendingFocusOrigin = focusOrigin;
      this.emit('lr-page-change', detail());
      // A controlled input reflects the applied property again after a request.
      this.draftPage = this.hasPages ? String(this.currentPage) : '';
      this.invalidDraft = false;
      this.announcedInvalidDraft = null;
    }
    // Every accepted request reports, including the re-request of the current page that
    // `lr-page-change` is defined to stay silent for. See the class doc's `lr-activate` entry.
    this.emit('lr-activate', Object.freeze({ value: page }));
  }

  private onPageInput = (event: Event): void => {
    // The page field's own editing events are internal to the pager; its public contract is the
    // page-change event pair.
    event.stopPropagation();
    const input = event.currentTarget as HTMLInputElement;
    this.draftPage = input.value;
    // Text the field could not parse leaves `value` empty but is still an invalid entry.
    const badInput = input.validity?.badInput === true;
    this.invalidDraft = badInput || (input.value !== '' && this.validRequestedPage(input.value) == null);
    this.announcedInvalidDraft = null;
  };

  private invalidPageText(): string {
    const max = this.knownLastPage;
    return max === undefined
      ? this.localize('paginationInvalidPageUnknownTotal')
      : this.localize('paginationInvalidPage', undefined, { max: this.formatLocaleNumber(max) });
  }

  /** The native `change` stays inside the pager; the Enter `keydown` that also commits does not. */
  private onPageChange = (event: Event): void => {
    event.stopPropagation();
    this.commitPage(event);
  };

  private commitPage = (event: Event): void => {
    const input = event.currentTarget as HTMLInputElement;
    const page = this.validRequestedPage(input.value);
    if (page == null) {
      this.invalidDraft = true;
      // Enter and the following native `change` both commit the same draft; speak it once.
      if (this.announcedInvalidDraft !== input.value) {
        this.announcedInvalidDraft = input.value;
        this.sink.announcePolite(this.invalidPageText());
      }
      return;
    }
    this.requestPage(page);
  };

  private pageSizeOptionText(size: number): string {
    return this.localize('paginationPageSizeOption', undefined, { count: this.formatLocaleNumber(size) });
  }

  /** Mirrors `requestPage()`: propose, honor a veto or a listener's own change, then request. */
  private onPageSizeChange = (event: Event): void => {
    const select = event.currentTarget as HTMLSelectElement;
    const restore = (): void => {
      select.value = String(this.normalizedPageSize);
    };
    const pageSize = Number(select.value);
    const previousSize = this.pageSize;
    const previousPage = this.page;
    if (this.controlsDisabled || !Number.isInteger(pageSize) || pageSize < 1 || pageSize === this.normalizedPageSize) {
      restore();
      return;
    }
    const page = remapPageForSize(
      Math.max(1, this.currentPage),
      this.normalizedPageSize,
      pageSize,
      this.indeterminate ? 0 : this.normalizedTotalItems,
    );
    const detail = (): LyraPaginationChangeDetail => changeDetail(page, pageSize);
    const vetoed = this.emit('lr-before-page-size-change', detail(), { cancelable: true }).defaultPrevented;
    if (vetoed || !this.isConnected || this.controlsDisabled || this.page !== previousPage || this.pageSize !== previousSize) {
      restore();
      return;
    }
    this.emit('lr-page-size-change', detail());
    // A controlled selector reflects the applied property again after a request.
    restore();
  };

  private renderPageSize(): TemplateResult | typeof nothing {
    if (this.pageSizeOptions.length === 0) return nothing;
    const applied = this.normalizedPageSize;
    const choices = pageSizeChoices(this.pageSizeOptions, applied);
    const label = normalizeLabel(this.pageSizeLabel) ?? this.localize('paginationPageSize');
    // Each option binds `selected` rather than the select's `.value`, which would be assigned
    // before the options render and dropped; `live()` re-checks it after a restore.
    return html`<span class="page-size-wrapper"
      ><select
        part="page-size"
        aria-label=${label}
        ?disabled=${this.controlsDisabled}
        @input=${stopChildEvent}
        @change=${this.onPageSizeChange}
        @focus=${this.onControlFocus}
        @blur=${this.onControlBlur}
      >
        ${choices.map(
          (size) => html`<option value=${size} .selected=${liveBooleanProperty(size === applied)}>${this.pageSizeOptionText(size)}</option>`
        )}
      </select
      ><span class="page-size-chevron" aria-hidden="true">${chevronIcon()}</span></span
    >`;
  }

  private onPageKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Enter' || shouldIgnoreActivationKey(event)) return;
    event.preventDefault();
    this.commitPage(event);
  };

  private onControlFocus = (event: FocusEvent): void => {
    relayNativeEvent(this, event);
  };

  private onControlBlur = (event: FocusEvent): void => {
    relayNativeEvent(this, event);
  };

  /** Previous/next. Both directions share one shape so the two never drift apart. */
  private renderNavButton(direction: 'previous' | 'next'): TemplateResult {
    const isPrevious = direction === 'previous';
    const current = this.currentPage;
    const label = isPrevious
      ? normalizeLabel(this.previousLabel) ?? this.localize('previous')
      : normalizeLabel(this.nextLabel) ?? this.localize('next');
    const spent = isPrevious
      ? current <= 1
      : this.indeterminate
        ? !this.hasNext
        : current >= this.calculatedTotalPages;
    const target = isPrevious ? current - 1 : current + 1;
    const inactive = this.controlsDisabled || spent;
    const { href, renderAnchor } = this.pageLink(target, inactive);
    const part = isPrevious ? 'button previous-button' : 'button next-button';
    const icon = html`<span part=${isPrevious ? 'previous-icon' : 'next-icon'} aria-hidden="true"
      ><slot name=${isPrevious ? 'previous-icon' : 'next-icon'}>${chevronIcon()}</slot></span
    >`;

    if (renderAnchor) {
      return html`<a
        part=${part}
        href=${href ?? nothing}
        role=${href ? nothing : 'link'}
        aria-label=${label}
        aria-disabled=${inactive ? 'true' : 'false'}
        @focus=${this.onControlFocus}
        @blur=${this.onControlBlur}
        >${icon}</a
      >`;
    }

    return html`<button
      part=${part}
      type="button"
      aria-label=${label}
      ?disabled=${this.controlsDisabled || spent}
      @click=${() => this.requestPage(target)}
      @focus=${this.onControlFocus}
      @blur=${this.onControlBlur}
    >
      ${icon}
    </button>`;
  }

  /** First/last. The doubled chevron is the conventional "all the way to the end" glyph, and it
   *  mirrors under RTL through the wrapping part rather than the icon itself. */
  private renderEdgeButton(edge: 'first' | 'last'): TemplateResult {
    const isFirst = edge === 'first';
    const current = this.currentPage;
    const label = isFirst
      ? normalizeLabel(this.firstLabel) ?? this.localize('paginationFirstPage')
      : normalizeLabel(this.lastLabel) ?? this.localize('paginationLastPage');
    const spent = isFirst ? current <= 1 : current >= this.calculatedTotalPages;
    const target = isFirst ? 1 : this.calculatedTotalPages;
    const inactive = this.controlsDisabled || spent;
    const { href, renderAnchor } = this.pageLink(target, inactive);
    const part = isFirst ? 'button first-button' : 'button last-button';
    const icon = html`<span part=${isFirst ? 'first-icon' : 'last-icon'} aria-hidden="true"
      ><slot name=${isFirst ? 'first-icon' : 'last-icon'}>${chevronIcon()}${chevronIcon()}</slot></span
    >`;

    if (renderAnchor) {
      return html`<a
        part=${part}
        href=${href ?? nothing}
        role=${href ? nothing : 'link'}
        aria-label=${label}
        aria-disabled=${inactive ? 'true' : 'false'}
        @focus=${this.onControlFocus}
        @blur=${this.onControlBlur}
        >${icon}</a
      >`;
    }

    return html`<button
      part=${part}
      type="button"
      aria-label=${label}
      ?disabled=${this.controlsDisabled || spent}
      @click=${() => this.requestPage(target)}
      @focus=${this.onControlFocus}
      @blur=${this.onControlBlur}
    >
      ${icon}
    </button>`;
  }

  /** One numbered page. The visible number is its accessible name -- an extra `aria-label` would
   *  only make a screen reader announce the same digit twice. */
  private renderPage(page: number, number: Intl.NumberFormat): TemplateResult {
    const isCurrent = page === this.currentPage;
    // Both branches render the same part names, so the state lives in the part token rather than
    // in an attribute: `::part(page)[aria-current]` is invalid CSS and would silently never match.
    const part = isCurrent ? 'button page page-current' : 'button page';
    const label = number.format(page);
    const inactive = isCurrent || this.controlsDisabled;
    const { href, renderAnchor } = this.pageLink(page, inactive);

    if (renderAnchor) {
      return html`<a
        part=${part}
        href=${href ?? nothing}
        role=${href ? nothing : 'link'}
        tabindex=${isCurrent && !this.controlsDisabled ? '0' : nothing}
        aria-current=${isCurrent ? 'page' : 'false'}
        aria-disabled=${this.controlsDisabled ? 'true' : 'false'}
        @focus=${this.onControlFocus}
        @blur=${this.onControlBlur}
        >${label}</a
      >`;
    }

    return html`<button
      part=${part}
      type="button"
      aria-current=${isCurrent ? 'page' : 'false'}
      ?disabled=${this.controlsDisabled}
      @click=${() => this.requestPage(page)}
      @focus=${this.onControlFocus}
      @blur=${this.onControlBlur}
    >
      ${label}
    </button>`;
  }

  /** One skipped range. Its target lands several pages toward that side while remaining inside
   * the omitted range, so repeated activation makes steady progress without duplicating a visible
   * page button. */
  private renderEllipsis(target: number, number: Intl.NumberFormat): TemplateResult {
    const label = this.localize('paginationJumpToPage', undefined, {
      page: number.format(target),
    });
    const inactive = this.controlsDisabled;
    const { href, renderAnchor } = this.pageLink(target, inactive);
    if (renderAnchor) {
      return html`<a
        part="button ellipsis"
        href=${href ?? nothing}
        role=${href ? nothing : 'link'}
        aria-label=${label}
        aria-disabled=${this.controlsDisabled ? 'true' : 'false'}
        @focus=${this.onControlFocus}
        @blur=${this.onControlBlur}
        >…</a
      >`;
    }
    return html`<button
      part="button ellipsis"
      type="button"
      aria-label=${label}
      ?disabled=${this.controlsDisabled}
      @click=${() => this.requestPage(target)}
      @focus=${this.onControlFocus}
      @blur=${this.onControlBlur}
    >
      …
    </button>`;
  }

  private renderPageList(): TemplateResult {
    const items = paginationItems(
      this.currentPage,
      this.calculatedTotalPages,
      this.normalizedSiblingCount,
      this.normalizedBoundaryCount
    );
    const number = getNumberFormat(this.effectiveLocale);

    return html`<ul part="pages" role="list">
      ${items.map((item) =>
        item.type === 'gap'
          ? html`<li role="listitem">${this.renderEllipsis(item.target, number)}</li>`
          : html`<li role="listitem">${this.renderPage(item.page, number)}</li>`
      )}
    </ul>`;
  }

  private renderPageField(): TemplateResult {
    const pageLabel = normalizeLabel(this.pageLabel) ?? this.localize('paginationPage');
    // The field grows with the digits it must show (the last page or the typed draft), so a
    // four-digit page is not clipped by the fixed control width.
    const digits = Math.max(2, this.indeterminate ? 0 : String(this.calculatedTotalPages).length, this.draftPage.length);

    // The localized field keeps its own error text so its inner input is invalid and described by
    // it; that copy stays visually hidden (see the styles) behind the shared page-error message.
    const browserDocument = this.browserNumberLocale ? this.ownerDocument : undefined;
    const pageField = needsLocalizedNumberField(this.effectiveLocale, browserDocument)
      ? html`<lr-number-input localized without-steppers @lr-input=${stopChildEvent} @lr-change=${stopChildEvent}
          @lr-change-request=${stopChildEvent} @lr-invalid=${stopChildEvent} @beforeinput=${stopChildEvent} part="page-input" .strings=${this.strings}
          style=${styleMap({ '--_lr-pagination-page-digits': String(digits), '--_lr-pagination-page-width': `${digits}ch` })}
          inputmode="numeric" min="1" max=${this.knownLastPage ?? nothing} step="1"
          required aria-label=${pageLabel} error-text=${this.invalidDraft ? this.invalidPageText() : nothing}
          aria-invalid=${this.invalidDraft ? 'true' : 'false'} .value=${live(this.draftPage)} ?disabled=${this.controlsDisabled}
          @input=${this.onPageInput} @change=${this.onPageChange} @keydown=${this.onPageKeyDown}
          @focus=${this.onControlFocus} @blur=${this.onControlBlur}></lr-number-input>`
      : html`<input
        part="page-input"
        style=${styleMap({ '--_lr-pagination-page-digits': String(digits), '--_lr-pagination-page-width': `${digits}ch` })}
        type="number" lang=${this.effectiveLocale}
        inputmode="numeric"
        min="1"
        max=${this.knownLastPage ?? nothing}
        step="1"
        required
        aria-label=${pageLabel}
        aria-invalid=${this.invalidDraft ? 'true' : 'false'}
        aria-describedby=${this.invalidDraft ? 'page-error' : nothing}
        .value=${live(this.draftPage)}
        ?disabled=${this.controlsDisabled}
        @beforeinput=${stopChildEvent}
        @input=${this.onPageInput}
        @change=${this.onPageChange}
        @keydown=${this.onPageKeyDown}
        @focus=${this.onControlFocus}
        @blur=${this.onControlBlur}
      />`;
    return html`<span part="page-field label">
      ${pageField}
      ${this.indeterminate
        ? nothing
        : html`<span part="page-count" aria-hidden="true"> / ${this.formatLocaleNumber(this.calculatedTotalPages)}</span>`}
    </span>${this.invalidDraft ? html`<span part="page-error" id="page-error">${this.invalidPageText()}</span>` : nothing}`;
  }

  constructor() {
    super();
    // A control that disables itself while focused (the spent next/last button) hands focus on.
    repairControlFocusOnUpdate(this, () => this.renderRoot.querySelectorAll<HTMLElement>('[part~="page-current"], [part="page-input"], button, input, select'));
  }

  override render(): TemplateResult | typeof nothing {
    if (this.hideSinglePage && !this.indeterminate && this.calculatedTotalPages <= 1) return nothing;
    const authoredLabel = hostAriaLabel(this) ?? this.label;
    const navigationLabel = authoredLabel === '' ? '' : normalizeLabel(authoredLabel) ?? this.localize('paginationLabel');
    // Indeterminate mode has no total to lay a numbered page list, an item-range summary, or a
    // "last page" edge button against, so it always renders the page-jump field regardless of
    // `format`, and ignores `withSummary`/`withEdges`.
    const showSummary = this.withSummary && !this.indeterminate;
    const showEdges = this.withEdges && !this.indeterminate;

    return html`<nav part="base pagination" aria-label=${navigationLabel} aria-busy=${this.loading ? 'true' : 'false'}>
        ${!showSummary ? nothing : html`<span part="summary">${this.summaryText()}</span>`}
        <div part="controls">
          ${showEdges ? this.renderEdgeButton('first') : nothing}
          ${this.withoutNav ? nothing : this.renderNavButton('previous')}
          ${this.indeterminate || this.format === 'compact' ? this.renderPageField() : this.renderPageList()}
          ${this.withoutNav ? nothing : this.renderNavButton('next')}
          ${showEdges ? this.renderEdgeButton('last') : nothing}
          ${this.renderPageSize()}
        </div>
        <span part="live-region" class="sr-only" aria-hidden="true">${this.liveText}</span>
      </nav>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-pagination': LyraPagination;
  }
}

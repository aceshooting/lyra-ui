import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { isDateObject } from '../../../internal/dom-guards.js';
import { finiteInteger } from '../../../internal/numbers.js';
import { tag } from '../../../internal/prefix.js';
import { serverParentOwner } from '../../../internal/server-ancestor.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { styles } from './timeline-item.styles.js';
import type { LyraMessageKey } from '../../../internal/localization-types.js';
import { getDateTimeFormat, getNumberFormat } from '../../../internal/intl-cache.js';
import { resolveDateSource } from '../../../internal/locale-date.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { assignedSlotOf } from '../../../internal/composed-tree.js';
import type { LyraVariant } from '../../../internal/variants.js';
import {
  OBSERVE_TIMELINE_ITEM_TIMESTAMP,
  SET_TIMELINE_CLUSTER_HIDDEN,
  SET_TIMELINE_CLUSTER_PRESENTATION,
  SET_TIMELINE_DEFER_TIMESTAMP,
  SET_TIMELINE_ITEM_ORDINAL,
  TIMELINE_ITEM_ORDINAL_OF,
  isTimelineOrdinalOwner,
  type TimelineClusterPresentation,
  type TimelineOrdinalOwnerContract,
  type TimelineTimestampObserver,
  timeValueChanged,
} from './timeline-cluster.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_timelineItemVariantBrand } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_chartValueLabel, LYRA_DEFAULT_statusError, LYRA_DEFAULT_statusSuccess, LYRA_DEFAULT_timelineItemVariantWarning } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


const timelineItemVariantConverter = {
  fromAttribute(value: string | null): LyraVariant {
    return normalizeTimelineItemVariant(value);
  },
  toAttribute(value: LyraVariant): string | null {
    return value === 'neutral' ? null : value;
  },
};

const normalizeTimelineItemVariant = (value: unknown): LyraVariant =>
  value === 'brand' ||
  value === 'success' ||
  value === 'warning' ||
  value === 'danger'
    ? value
    : 'neutral';

/** Forwarding-slot depth searched for the owning timeline; real compositions nest a few levels. */
const MAX_FORWARDING_DEPTH = 32;

/** The timeline this item is a list item of: its parent, or the host whose slot it reaches through
 *  a chain of forwarding slots in wrapper components. */
function owningTimeline(item: Element): (Element & TimelineOrdinalOwnerContract) | null {
  if (isTimelineOrdinalOwner(item.parentElement)) return item.parentElement;
  let slot = assignedSlotOf(item);
  for (let depth = 0; slot && depth < MAX_FORWARDING_DEPTH; depth++) {
    const host = (slot.getRootNode() as Partial<ShadowRoot>).host ?? null;
    if (isTimelineOrdinalOwner(host)) return host;
    slot = assignedSlotOf(slot);
  }
  return null;
}

const VARIANT_NAME_KEYS: Partial<Record<LyraVariant, LyraMessageKey>> = {
  brand: 'timelineItemVariantBrand',
  success: 'statusSuccess',
  warning: 'timelineItemVariantWarning',
  danger: 'statusError',
};

interface ServerOrderedTimelineOwner extends Element {
  readonly ordered?: boolean;
  readonly start?: number;
}

/** Tracks sequential step numbers per server-rendered `<lr-timeline ordered>` host. */
const serverOrderedTimelines = new WeakMap<Element, { next: number; assigned: WeakMap<Element, number> }>();

/**
 * `<lr-timeline-item>` — one marker + title + optional timestamp + optional description row inside
 * `<lr-timeline>`'s default slot. See that component's class doc for the overall shape; this class
 * doc covers the rail-connecting mechanism this item's own `[part="track"]`/`[part~="rail"]`
 * implement.
 *
 * Each item owns and renders *its own trailing rail segment*, not the whole connecting line — think
 * of it as a linked list of line segments, one per item, each reaching toward the next item's marker.
 * `[part="track"]` (marker then rail) is a flex sibling of `[part="content"]` inside `[part~="base"]`,
 * with `[part~="base"]`'s default `align-items: stretch` left alone — so `[part="track"]`'s
 * cross-axis size automatically equals `[part="content"]`'s own size, including any content-driven
 * height from a long slotted description. `[part~="rail"]` is `flex: 1 1 auto` inside `[part="track"]`,
 * so once the marker (fixed size) takes its share, the rail fills the rest — no JS measurement, no
 * `ResizeObserver`, no absolute positioning. `[part="content"]` carries a trailing logical padding
 * (block-end in vertical mode, inline-end in horizontal mode) equal to `<lr-timeline>`'s
 * `--lr-timeline-gap`, so the stretched rail visually reaches *into* the gap before the next item's
 * marker with no seam. The last item's rail is suppressed by `<lr-timeline>`'s own pure-CSS
 * `::slotted(:last-child)` rule (see that component's stylesheet) — no JS coordination between the
 * two components is needed anywhere in this mechanism.
 *
 * A pure display row by default: no events, no keyboard interaction, and no selection/expansion
 * state of its own — a deliberate scope decision, not an oversight. When a parent timeline opts
 * into collision clustering, the first item in each author-ordered group temporarily represents
 * that group with a native count button in this item's list position; activation still belongs to
 * the parent timeline and emits its `lr-cluster-activate` event. A
 * consumer who wants a clickable entry slots an actual interactive element inside `description`
 * themselves — `role="listitem"` places no restriction on focusable descendants. Not a
 * form-associated control — no value to submit, no label/hint/error chrome.
 *
 * @customElement lr-timeline-item
 * @slot - The item's primary heading/title content. Rich content allowed (inline code, a badge, a
 *   link) — nothing renders when this slot is empty, a valid if unusual usage.
 * @slot opposite - Content on the far side of the rail from the main content, usually a date or
 *   time. Takes a fixed share beside the rail (`--lr-timeline-opposite-size`) so every item's rail
 *   lines up; in a horizontal timeline it sits above the marker, and in a
 *   `marker-placement="alternate"` timeline it fills the column opposite the content.
 * @slot icon - Alias of `marker-icon`. Both may be used; their content renders in that order.
 * @slot marker-icon - Marker/glyph override (e.g. a `<lr-icon>`, an emoji, a small avatar-like
 *   element). When empty, the marker falls back to a plain color-coded dot driven by `variant`.
 * @slot timestamp - Full override of the timestamp presentation (e.g.
 *   `<lr-format-date slot="timestamp">`, a custom string, a differently-configured
 *   `<lr-relative-time>`). Wins over the `timestamp` property whenever it has assigned content,
 *   even if `timestamp` is also set. Falls back to an internally-rendered `<lr-relative-time>`
 *   (driven by the `timestamp` property) wrapped in a `<time>`, or renders nothing at all
 *   (`[part="timestamp"]` hidden) when neither the slot nor a valid `timestamp` is present.
 * @slot description - Secondary/body content below the title (explanatory text, a diff snippet, a
 *   "view details" affordance). `[part="description"]` is hidden entirely when this slot is empty.
 * @csspart timeline-item - Alias of `base`.
 * @csspart opposite - Wrapper around the `opposite` slot. Hidden when the slot is empty and
 *   `with-opposite` is unset.
 * @csspart connector - Alias of `rail`.
 * @csspart base - The root wrapper. Flex container; `flex-direction` is driven by the
 *   parent timeline's private cross-shadow orientation state -- `row` in vertical-timeline mode
 *   (marker beside content), `column` in horizontal-timeline mode (marker above content).
 * @csspart track - Wrapper around the marker and rail (the "spine"). Always the opposite axis from
 *   `[part~="base"]` -- see the class doc's rail-mechanism note.
 * @csspart marker - The dot/icon circle. `aria-hidden="true"` -- purely decorative, the item's
 *   accessible content is its title/timestamp/description text -- except inside an `ordered`
 *   `<lr-timeline>`, where it is a ring (`--lr-timeline-marker-color` border, transparent fill)
 *   around `marker-number`, is exposed to assistive technology, and replaces the `marker-icon`
 *   slot. Its default size there is `--lr-size-1-5rem`, and it widens for a long number.
 * @csspart marker-number - The step number inside the marker, rendered only inside an `ordered`
 *   `<lr-timeline>`: real text formatted for the effective locale.
 * @csspart rail - The connecting line segment extending from this item's marker toward the next
 *   item's marker. Hidden (`visibility: hidden`, not removed) for the last item in a
 *   `<lr-timeline>` -- see the class doc.
 * @csspart content - Wrapper around `header` and `description`.
 * @csspart header - Flex row wrapping `title` and `timestamp`; wraps at narrow widths rather than
 *   truncating either.
 * @csspart title - Wrapper around the default (title) slot.
 * @csspart timestamp - Wrapper around the `timestamp` slot / the internally-rendered `<time>`
 *   fallback. Hidden entirely when there's nothing to show.
 * @csspart description - Wrapper around the `description` slot. Hidden entirely when the slot is
 *   empty.
 * @csspart cluster - The native count-marker button rendered while this item represents a parent
 *   timeline collision cluster; keeps the `--lr-icon-button-size` minimum action surface.
 * @csspart cluster-count - The painted count pill inside a representative cluster button.
 * @cssprop [--lr-timeline-opposite-size=30%] - Share of the item's inline size taken by the
 *   `opposite` column beside the rail. Inherits from theme ancestors.
 * @cssprop [--lr-timeline-marker-size=1em] - Diameter of the marker circle
 *   (both inline-size and block-size, so the default dot stays circular). Inherits from theme
 *   ancestors.
 * @cssprop [--lr-timeline-icon-marker-size=2em] - Diameter of the marker
 *   when the item has `icon`/`marker-icon` content (or `with-icon`).
 * @cssprop [--lr-timeline-connector-color=var(--lr-timeline-rail-color)] - Alias of
 *   `--lr-timeline-rail-color`; wins when both are set.
 * @cssprop [--lr-timeline-connector-width=var(--lr-timeline-rail-width)] - Alias of
 *   `--lr-timeline-rail-width`; wins when both are set.
 * @cssprop [--lr-timeline-connector-gap=0.35em] - Gap between the marker and the connector line.
 * @cssprop --lr-timeline-ordered-marker-size - Minimum width and height for ordered markers. Falls back to
 *   `--lr-timeline-marker-size`, then `var(--lr-size-1-5rem)`.
 * @cssprop [--lr-timeline-marker-number-color=var(--lr-color-text)] - Step-number colour inside an
 *   `ordered` timeline's marker ring.
 * @cssprop [--lr-timeline-rail-width=var(--lr-border-width-medium)] - Thickness of the
 *   connecting rail line. Inherits from theme ancestors.
 * @cssprop [--lr-timeline-rail-color=var(--lr-color-border-subtle)] - Color of the connecting rail
 *   line. A component-scoped property (not just inlining `var(--lr-color-border-subtle)` at every
 *   use site) so a consumer can retint just the rail without touching the library-wide border color
 *   elsewhere. Inherits from theme ancestors.
 * @cssprop [--lr-timeline-title-font-weight=var(--lr-font-weight-semibold)] - Font weight of the item title.
 * @cssprop [--lr-timeline-marker-color=var(--lr-color-text-quiet)] - Marker fill/accent color.
 *   Its private default changes per `variant`; a consumer can
 *   override it on an ancestor for a themed group or directly on one item, with the direct value
 *   winning via the normal cascade.
 * @cssprop [--lr-timeline-marker-neutral-color=var(--lr-color-text-quiet)] - Neutral marker color when no shared marker color is set.
 * @cssprop [--lr-timeline-marker-brand-color=var(--lr-color-brand)] - Brand marker color when no shared marker color is set.
 * @cssprop [--lr-timeline-marker-success-color=var(--lr-color-success)] - Success marker color when no shared marker color is set.
 * @cssprop [--lr-timeline-marker-warning-color=var(--lr-color-warning)] - Warning marker color when no shared marker color is set.
 * @cssprop [--lr-timeline-marker-danger-color=var(--lr-color-danger)] - Danger marker color when no shared marker color is set.
 * @cssprop [--lr-timeline-active-ring-color=var(--lr-timeline-marker-color)] - Static outline color
 *   for the current/in-progress marker. The outline remains visible when reduced motion disables
 *   the optional pulse animation.
 * @cssprop [--lr-timeline-cluster-size=var(--lr-size-2rem)] - Minimum inline and block size of the
 *   painted cluster count pill. Its containing button keeps the `--lr-icon-button-size` minimum action
 *   surface.
 * @cssprop [--lr-timeline-cluster-bg=var(--lr-color-brand)] - Cluster count pill background.
 * @cssprop [--lr-timeline-cluster-color=var(--lr-color-on-brand)] - Cluster count pill foreground.
 * @status stable
 * @since 4.0.0
 */
export class LyraTimelineItem extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    chartValueLabel: LYRA_DEFAULT_chartValueLabel,
    statusError: LYRA_DEFAULT_statusError,
    statusSuccess: LYRA_DEFAULT_statusSuccess,
    timelineItemVariantBrand: LYRA_DEFAULT_timelineItemVariantBrand,
    timelineItemVariantWarning: LYRA_DEFAULT_timelineItemVariantWarning,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, srOnly, styles];

  /** When this event happened. Accepts a `Date` (from any realm), anything `new Date()` can parse
   *  (e.g. an ISO 8601 string), or epoch milliseconds. `null`, other value types and
   *  invalid/unparseable input normalize to "unset" -- no timestamp UI renders, identical to
   *  `timestamp` never having been set at all. `attribute: false` since
   *  `Date` instances aren't attribute-serializable -- set via a property binding
   *  (`.timestamp=${...}`) or imperatively, never a plain HTML attribute. Ignored entirely when the
   *  `timestamp` slot has assigned content -- see the class doc / that slot's own description. */
  @property({ attribute: false, hasChanged: timeValueChanged }) timestamp?: Date | string | number;

  /** Forwarded 1:1 onto the internally-rendered `<lr-relative-time>`'s own `sync` property, so a
   *  live feed (e.g. streaming agent actions) can opt this item into auto-refreshing relative text
   *  ("just now" ticking to "1 minute ago"). Named to match `<lr-relative-time>`'s own `sync`
   *  property verbatim. Has no effect when the `timestamp` slot is populated -- there is no internal
   *  `<lr-relative-time>` to forward onto in that case. */
  @property({ type: Boolean }) sync = false;

  private _variant: LyraVariant = 'neutral';
  /** Tone of the marker. `'neutral'` (default) is a plain past event; `'brand'` is highlighted/
   *  informational; `'success'` is completed positively (e.g. a successful deploy); `'warning'` needs
   *  attention; `'danger'` is a failed/error event. The library-wide `LyraVariant` set. */
  @property({ reflect: true, converter: timelineItemVariantConverter })
  get variant(): LyraVariant {
    return this._variant;
  }
  set variant(value: LyraVariant) {
    const normalized = normalizeTimelineItemVariant(value);
    const raw = this.getAttribute('variant');
    if (raw !== null && raw !== normalized) {
      const reflected = timelineItemVariantConverter.toAttribute(normalized);
      if (reflected === null) this.removeAttribute('variant');
      else this.setAttribute('variant', reflected);
    }
    const previous = this._variant;
    if (previous === normalized) return;
    this._variant = normalized;
    this.requestUpdate('variant', previous);
  }

  /** Server-render hint: set it when `icon`/`marker-icon` content is slotted so the marker renders
   *  as an icon marker before the element hydrates. Also forces the icon marker presentation. */
  @property({ type: Boolean, attribute: 'with-icon' }) withIcon = false;

  /** Server-render hint: set it when `opposite` content is slotted so the opposite column renders
   *  before the element hydrates. Also keeps the column even when the slot is empty. */
  @property({ type: Boolean, attribute: 'with-opposite' }) withOpposite = false;

  /** Marks this as the current/in-progress item (e.g. "the agent is executing this step right now"),
   *  as opposed to a resolved past entry. Drives a pulsing marker (disabled under
   *  `prefers-reduced-motion: reduce`) and an explicit `aria-current` state on the host. */
  @property({ type: Boolean, reflect: true }) active = false;

  // Slot content replaces the internal timestamp/description/dot markup outright, so presence is
  // tracked in JS; the icon only suppresses the dot fill and keeps [part='marker'] visible.
  private readonly slotPresence = new SlotPresenceController(this);
  @state() private clusterPresentation?: TimelineClusterPresentation;
  @state() private clusterHidden = false;
  @state() private deferTimestamp = false;
  private visibilityListenerBound = false;
  /** Step number pushed by an `ordered` parent timeline; `undefined` renders the ordinary marker. */
  @state() private ordinal?: number;
  private readonly timestampObservers = new Set<TimelineTimestampObserver>();
  private timestampObserversReady = false;

  /** @internal */
  [SET_TIMELINE_CLUSTER_HIDDEN](hidden: boolean): void {
    if (this.clusterHidden === hidden) return;
    this.clusterHidden = hidden;
  }

  /** @internal Defers mounting `<lr-relative-time>` for off-screen items in large flow timelines
   *  until `contentvisibilityautostatechange` reveals the host. */
  [SET_TIMELINE_DEFER_TIMESTAMP](defer: boolean): void {
    if (this.deferTimestamp === defer) return;
    this.deferTimestamp = defer;
    this.syncVisibilityListener();
  }

  private onContentVisibilityChange = (event: Event): void => {
    if (!(event as Event & { skipped?: boolean }).skipped && this.deferTimestamp) {
      this.deferTimestamp = false;
      this.syncVisibilityListener();
    }
  };

  private syncVisibilityListener(): void {
    const need = this.deferTimestamp && this.isConnected;
    if (need && !this.visibilityListenerBound) {
      this.addEventListener('contentvisibilityautostatechange', this.onContentVisibilityChange);
      this.visibilityListenerBound = true;
    } else if (!need && this.visibilityListenerBound) {
      this.removeEventListener('contentvisibilityautostatechange', this.onContentVisibilityChange);
      this.visibilityListenerBound = false;
    }
  }

  /** @internal */
  [SET_TIMELINE_CLUSTER_PRESENTATION](
    presentation: TimelineClusterPresentation | undefined
  ): void {
    const current = this.clusterPresentation;
    if (
      current === presentation ||
      (current !== undefined &&
        presentation !== undefined &&
        current.accessibleLabel === presentation.accessibleLabel &&
        current.countText === presentation.countText &&
        current.activate === presentation.activate)
    ) {
      return;
    }
    this.clusterPresentation = presentation;
  }

  /** @internal */
  [SET_TIMELINE_ITEM_ORDINAL](ordinal: number | undefined): void {
    this.updateBrowserDerivedState(() => {
      this.ordinal = ordinal;
    });
  }

  /** @internal */
  [OBSERVE_TIMELINE_ITEM_TIMESTAMP](
    observer: TimelineTimestampObserver,
    observe: boolean
  ): void {
    if (observe) this.timestampObservers.add(observer);
    else this.timestampObservers.delete(observer);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.getAttribute('role') !== 'listitem') this.setAttribute('role', 'listitem');
    // An item that connects or upgrades after its ordered timeline last numbered its children
    // syncs its ordinal immediately; the timeline pushes every later change. During hydration,
    // defer updating `ordinal` until after the first render adopts the server shadow DOM.
    this.updateBrowserDerivedState(() => {
      const owner = owningTimeline(this);
      this.ordinal = owner ? owner[TIMELINE_ITEM_ORDINAL_OF](this) : undefined;
    });
    this.syncVisibilityListener();
  }

  override disconnectedCallback(): void {
    this.ordinal = undefined;
    this.clusterPresentation = undefined;
    this.clusterHidden = false;
    this.deferTimestamp = false;
    this.syncVisibilityListener();
    super.disconnectedCallback();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (typeof Node === 'undefined') {
      const timeline = serverParentOwner(this, tag('timeline')) as ServerOrderedTimelineOwner | null;
      if (timeline?.ordered) {
        let tracker = serverOrderedTimelines.get(timeline);
        if (!tracker) {
          tracker = { next: finiteInteger(timeline.start ?? 1, 1), assigned: new WeakMap() };
          serverOrderedTimelines.set(timeline, tracker);
        }
        let step = tracker.assigned.get(this);
        if (step === undefined) {
          step = tracker.next;
          tracker.next += 1;
          tracker.assigned.set(this, step);
        }
        this.ordinal = step;
      } else {
        this.ordinal = undefined;
      }
    }
    // aria-current lives on the host (role="listitem" does too -- see connectedCallback), so it's a
    // plain imperative attribute write here rather than part of render()'s shadow-DOM template.
    if (this.clusterPresentation) {
      if (this.hasAttribute('aria-current')) this.removeAttribute('aria-current');
    } else {
      const activeValue = String(this.active);
      if (this.getAttribute('aria-current') !== activeValue) {
        this.setAttribute('aria-current', activeValue);
      }
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.timestampObserversReady && changed.has('timestamp')) {
      this.scheduleAfterUpdate(
        () => {
          for (const observer of [...this.timestampObservers]) observer();
        },
        'timeline-item-timestamp-observers'
      );
    }
    this.timestampObserversReady = true;
  }

  private get normalizedTimestamp(): Date | undefined {
    // Untyped callers can assign null, booleans or arbitrary objects; only a real Date, a string or
    // a number reaches the shared parser, which never runs caller conversion hooks.
    const value: unknown = this.timestamp;
    if (value === null || value === undefined) return undefined;
    const date = resolveDateSource(value);
    // A caller's own valid Date is handed on as is, so the relative-time child keeps one instance.
    return date && isDateObject(value) ? value : date;
  }


  override render(): TemplateResult {
    if (this.clusterPresentation) {
      return html`<button
          part="cluster"
          type="button"
          aria-label=${this.clusterPresentation.accessibleLabel}
          @click=${this.clusterPresentation.activate}
        ><span part="cluster-count" aria-hidden="true"
            >${this.clusterPresentation.countText}</span
          ></button>`;
    }
    if (this.clusterHidden) return html``;
    const ts = this.normalizedTimestamp;
    // `has()` keeps authored slot content visible before the browser resolves it; fallback markup
    // and the server-render hints read `hasResolved()` so they stay in the server output.
    const showTimestampFallback =
      !this.deferTimestamp && !this.slotPresence.hasResolved('timestamp') && ts !== undefined;
    const showTimestamp = this.slotPresence.has('timestamp') || ts !== undefined;
    // Intl-formatted absolute date/time -- caller/data formatting exempt from localize() routing per
    // AGENTS.md's i18n carve-out for Intl-formatted dates. Never hand-rolled.
    const absolute = showTimestampFallback
      ? getDateTimeFormat(this.effectiveLocale, {
          dateStyle: 'long',
          timeStyle: 'short',
        }).format(ts!)
      : '';

    const hasIcon =
      this.slotPresence.hasResolved('marker-icon') || this.slotPresence.hasResolved('icon') || this.withIcon;
    const hasOpposite = this.slotPresence.hasResolved('opposite') || this.withOpposite;
    const variantKey = VARIANT_NAME_KEYS[this._variant];
    const servedMarker = this.hydratingRender
      ? this.renderRoot.querySelector('[part="marker"][data-ordered]')
      : null;
    const servedOrdered = servedMarker !== null;
    const showOrdered = this.hydratingRender ? servedOrdered : this.ordinal !== undefined;
    if (this.hydratingRender && servedOrdered !== (this.ordinal !== undefined)) {
      this.updateBrowserDerivedState(() => this.requestUpdate());
    }
    const orderedNumber = this.hydratingRender
      ? (servedMarker?.querySelector('[part="marker-number"]')?.textContent ?? '')
      : showOrdered
        ? getNumberFormat(this.effectiveLocale, { useGrouping: false }).format(this.ordinal!)
        : '';
    // Bound flush, so no template whitespace renders under an inherited white-space: pre*.
    return html`<div part="base timeline-item">
        <span part="opposite" ?hidden=${!hasOpposite}
          ><slot name="opposite"></slot
        ></span>
        <div part="track" ?data-has-icon=${hasIcon && !showOrdered} ?data-ordered=${showOrdered}>
          ${showOrdered
            ? html`<span part="marker" data-ordered
                ><span part="marker-number"
                  >${orderedNumber}</span
                ></span
              >`
            : html`<span
                part="marker"
                aria-hidden="true"
                ?data-has-icon=${hasIcon}
              >
                <slot
                  name="marker-icon"
                ></slot>
                <slot name="icon"></slot>
              </span>`}
          <span part="rail connector"></span>
        </div>
        <div part="content">
          <div part="header">
            <span part="title"
              >${variantKey
                ? html`<span class="sr-only" data-variant-name>${this.localize('chartValueLabel', undefined, { label: this.localize(variantKey), value: '' })}</span>`
                : nothing}<slot></slot
            ></span>
            <span part="timestamp" ?hidden=${!showTimestamp}
              ><slot name="timestamp"></slot
              >${showTimestampFallback
                ? html`<time datetime=${ts!.toISOString()} title=${absolute}
                    ><lr-relative-time
                      .date=${ts!}
                      .sync=${this.sync}
                      .locale=${this.renderMessageLocale}
                    ></lr-relative-time
                  ></time>`
                : nothing}</span
            >
          </div>
          <span part="description" ?hidden=${!this.slotPresence.has('description')}
            ><slot name="description"></slot
          ></span>
        </div>
      </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-timeline-item': LyraTimelineItem;
  }
}

import { isRuntimeArray } from '../../../internal/object-guards.js';
import { attributeOf } from '../../../internal/safe-dom-read.js';
import { readOwnArrayLength } from '../../../internal/data-descriptors.js';
import { NativeModalCarrier } from '../../../internal/native-modal-carrier.js';
import { ModalSurfaceController } from '../../../internal/modal-surface-controller.js';
import { modalHostStyles } from '../../../internal/modal-host.styles.js';
import { nativeModalCarrierStyles } from '../../../internal/native-modal-carrier.styles.js';
import { AccessibleTextController } from '../../../internal/accessible-text-controller.js';
import { SnapshotProperty } from '../../../internal/collection-source-tracker.js';
import { html, nothing, type TemplateResult, type PropertyValues, type ReactiveControllerHost } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { LYRA_SIZE_VALUES, type LyraSize } from '../../../internal/variants.js';
import { literalSetConverter, optionalLiteralSetConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { renderInertPresentation } from '../../../internal/inert-presentation.js';
import { cancelDeferredFocusReturn, captureFocusReturnOpener } from '../../../internal/deferred-focus-return.js';
import {
  activateOverlay,
  type OverlayHandle,
} from '../../../internal/overlay-manager.js';
import { collectFocusableElements } from '../../../internal/focus-navigation.js';
import {
  readPersistedState,
  writePersistedState,
} from '../../../internal/persisted-state.js';
import {
  definePersistedProperty,
  isPersistedPropertyExplicitlySet,
} from '../../../internal/persisted-restore.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { LYRA_HEADING_LEVEL_VALUES, resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import { hasHeadingSemantics } from '../../../internal/heading-semantics.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { activeFocusFromHost, composedParentElement } from '../../../internal/active-element.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import {
  composedAccessibilityText,
} from '../../../internal/accessibility-visibility.js';
import { observeScrollOverflow } from '../../../internal/scroll-overflow.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import { scrollOverflowFadeStyles } from '../../../internal/scroll-overflow.styles.js';
import { chevronIcon, closeIcon, expandIcon } from '../../../internal/icons.js';
import { styles } from './widget.styles.js';
import { sanitizeCssInset } from '../../../internal/safe-css.js';
import { hasSlotContent } from '../../../internal/slot-content.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_appRailItemToggle, LYRA_DEFAULT_panelToggle, LYRA_DEFAULT_widgetExitFullscreen, LYRA_DEFAULT_widgetExitFullscreenWithLabel, LYRA_DEFAULT_widgetExpandToFullscreen, LYRA_DEFAULT_widgetExpandToFullscreenWithLabel, LYRA_DEFAULT_widgetFullscreenPanel, LYRA_DEFAULT_widgetViewGroup } from '../../../internal/default-strings/layout.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface LyraWidgetView {
  /** Stable, unique business identity for this view. */
  viewId: string;
  /** Visible label text. Optional so a toggle can be icon-only (`icon` set, `label` omitted) --
   *  set `ariaLabel` too in that case so the button keeps a real accessible name; see `ariaLabel`'s
   *  own doc for what happens if both are left unset. */
  label?: string;
  /** Optional decorative leading visual rendered before the label. This is intentionally general
   *  content, not a square-icon-only field: SVG icons, flag glyphs, badges, and other
   *  natural-aspect-ratio Lit content are supported, matching `LyraSegmentedItem`/`LyraStepItem`'s
   *  own `icon` field. It is rendered in inert, aria-hidden chrome, so it cannot provide an
   *  independent action or accessible name. */
  icon?: unknown;
  /** Accessible name for the toggle button, used only when `label` is omitted -- ignored otherwise,
   *  since the visible label text already supplies the accessible name. If both `label` and
   *  `ariaLabel` are omitted, the button falls back to its own `viewId` as a last-resort accessible name:
   *  not silently unlabeled, but not a good name either, so set one of the two for any icon-only view. */
  ariaLabel?: string;
}

const MAX_WIDGET_VIEWS = 256;
const WIDGET_SIZE = literalSetConverter<LyraSize>(LYRA_SIZE_VALUES, 'm');
const WIDGET_HEADING_LEVEL_SET = optionalLiteralSetConverter(LYRA_HEADING_LEVEL_VALUES);
const WIDGET_HEADING_LEVEL = {
  fromAttribute: (value: string | null): LyraHeadingLevel | null =>
    WIDGET_HEADING_LEVEL_SET.normalize(value) ?? null,
  toAttribute: (value: LyraHeadingLevel | null): string | null =>
    WIDGET_HEADING_LEVEL_SET.normalize(value) ?? null,
};

/** Input positions beyond `MAX_WIDGET_VIEWS`, keyed by the frozen snapshot they describe, so a
 *  re-entrant `views` write during normalization can never pair one assignment's views with
 *  another assignment's count. A snapshot absent from the map omitted nothing. */
const omittedWidgetViews = new WeakMap<readonly Readonly<LyraWidgetView>[], number>();
const EMPTY_WIDGET_VIEWS: readonly Readonly<LyraWidgetView>[] = Object.freeze([]);
const EMPTY_STYLE_MAP: Readonly<Record<string, never>> = Object.freeze({});
const NOOP_CONTROLLER_METHOD = (): void => {};

const widgetHeaderOverflowMicrotasks = new WeakMap<Window, Set<() => void>>();
function scheduleWidgetMicrotask(host: HTMLElement, task: () => void): (() => void) | undefined {
  const view = host.ownerDocument.defaultView;
  if (!view) return undefined;
  let tasks = widgetHeaderOverflowMicrotasks.get(view);
  if (!tasks) {
    const queued = (tasks = new Set());
    widgetHeaderOverflowMicrotasks.set(view, queued);
    view.queueMicrotask(() => {
      // Only this callback removes the entry, so `queued` is still the view's current set.
      widgetHeaderOverflowMicrotasks.delete(view);
      for (const run of queued) run();
    });
  }
  tasks.add(task);
  return () => {
    widgetHeaderOverflowMicrotasks.get(view)?.delete(task);
  };
}

const widgetScrollRegionFrames = new WeakMap<Window, Set<() => void>>();
function scheduleWidgetFrame(host: HTMLElement, task: () => void): (() => void) | undefined {
  const view = host.ownerDocument.defaultView;
  if (!view) return undefined;
  let tasks = widgetScrollRegionFrames.get(view);
  if (!tasks) {
    const queued = (tasks = new Set());
    widgetScrollRegionFrames.set(view, queued);
    view.requestAnimationFrame(() => {
      // Only this callback removes the entry, so `queued` is still the view's current set.
      widgetScrollRegionFrames.delete(view);
      for (const run of queued) run();
    });
  }
  tasks.add(task);
  return () => {
    widgetScrollRegionFrames.get(view)?.delete(task);
  };
}

const WIDGET_HEADER_OVERFLOW_PROPS: ReadonlySet<PropertyKey> = new Set([
  'views',
  'collapsible',
  'expandable',
  'size',
  'label',
  'sublabel',
  'fullscreen',
  'labelSlotText',
]);

const WIDGET_BODY_REGION_PROPS: ReadonlySet<PropertyKey> = new Set([
  'collapsed',
  'fillBody',
  'fullscreen',
  'size',
  'views',
  'activeViewId',
  'collapsible',
  'expandable',
  'label',
  'sublabel',
  'accessibleLabel',
  'labelSlotText',
]);

/** Duplicate view IDs cannot identify distinct slots or public active states. Keep the first
 * occurrence so the rendered controls and body expose one deterministic target per view ID.
 *
 * `icon` is deliberately preserved by reference, never deep-cloned. It commonly carries a Lit
 * `TemplateResult` (see `LyraWidgetView.icon`'s own doc), whose `strings` is the exact array the
 * JS engine attaches to a tagged-template-literal call, including its non-enumerable `raw`
 * field. A generic recursive collection snapshot (as `LyraElement`'s `ownedCollectionProperties`
 * machinery applies) would rebuild that array as an ordinary `Array`, silently dropping `raw` --
 * lit-html's `trustFromTemplateString` then rejects the clone as a faked template-strings array.
 * Shallow-copying each view record here, the same way `LyraSegmentedItem`/`LyraStepItem` handle
 * their own `icon` field, keeps `viewId`/`label`/`ariaLabel` bounded and frozen while passing
 * `icon` through untouched.
 *
 * The length is read from the own data descriptor and each position inside its own guard, so a
 * throwing `length`, index getter, `slice` or reflection trap costs only that position (or yields
 * an empty snapshot), never the assignment; at most `MAX_WIDGET_VIEWS` positions are visited. */
function snapshotWidgetViews(value: unknown): readonly Readonly<LyraWidgetView>[] {
  if (!isRuntimeArray(value)) return EMPTY_WIDGET_VIEWS;
  const length = readOwnArrayLength(value) ?? 0;
  const seen = new Set<string>();
  const normalized: Readonly<LyraWidgetView>[] = [];
  for (let index = 0; index < Math.min(length, MAX_WIDGET_VIEWS); index += 1) {
    try {
      const candidate: unknown = value[index];
      if (!candidate || typeof candidate !== 'object') continue;
      const record = candidate as Record<string, unknown>;
      const viewId = record['viewId'];
      if (
        typeof viewId !== 'string' ||
        viewId.length === 0 ||
        viewId !== viewId.trim() ||
        seen.has(viewId)
      ) {
        continue;
      }
      const label = record['label'];
      const ariaLabel = record['ariaLabel'];
      const icon = record['icon'];
      if (label !== undefined && typeof label !== 'string') continue;
      if (ariaLabel !== undefined && typeof ariaLabel !== 'string') continue;
      seen.add(viewId);
      normalized.push(
        Object.freeze({
          viewId,
          ...(label !== undefined ? { label } : {}),
          ...(icon !== undefined ? { icon } : {}),
          ...(ariaLabel !== undefined ? { ariaLabel } : {}),
        })
      );
    } catch {
      // Hostile accessors are malformed input, not an update failure.
    }
  }
  const snapshot = Object.freeze(normalized);
  if (length > MAX_WIDGET_VIEWS) omittedWidgetViews.set(snapshot, length - MAX_WIDGET_VIEWS);
  return snapshot;
}

const collapseWriteGuards = new WeakMap<LyraWidget, VetoWriteGuard>();
function collapseWriteGuardFor(widget: LyraWidget): VetoWriteGuard {
  let guard = collapseWriteGuards.get(widget);
  if (!guard) {
    guard = new VetoWriteGuard();
    collapseWriteGuards.set(widget, guard);
  }
  return guard;
}

/**
 * Puts back, over `definePersistedProperty()`'s accessor for `collapsed`, the synchronous
 * attribute write the hand-written setter it replaced performed on every assignment.
 *
 * Lit's own `reflect: true` writes the attribute during `update()`, not during the assignment.
 * That timing is right for every other reflected property here -- but `requestCollapse()` assigns
 * `collapsed` and emits `lr-toggle` in the same synchronous turn, so a listener reading
 * the reflected `[collapsed]` attribute (the ordinary way to observe a reflecting boolean) would
 * read the pre-toggle value and leave whatever it syncs one state behind until some unrelated
 * render happened to catch it up.
 *
 * Wraps the installed setter instead of replacing it, so the explicitly-set tracking the
 * `storage-key` restore depends on stays exactly as `definePersistedProperty()` installed it. The
 * manual `toggleAttribute()` re-enters `attributeChangedCallback` precisely as the old setter's
 * did, and converges immediately: the re-entrant write is value-identical, so it mutates no
 * attribute and fires no second callback.
 */
function installSynchronousCollapsedReflection(prototype: LyraWidget): void {
  // Non-null: the only caller is the static block below, immediately after
  // `definePersistedProperty()` installed this exact accessor pair. A `TypeError` at class
  // evaluation is the correct outcome if that ever stops being true.
  const installed = Object.getOwnPropertyDescriptor(prototype, 'collapsed')!;
  const installedSet = installed.set!;
  Object.defineProperty(prototype, 'collapsed', {
    ...installed,
    set(this: LyraWidget, next: boolean): void {
      installedSet.call(this, next);
      markVetoGuardWrite(collapseWriteGuardFor(this));
      // Reads back through the getter so the attribute follows the coerced value, not the raw
      // argument -- `collapsed` accepts any truthy value (see the `coerce` option below).
      this.toggleAttribute('collapsed', this.collapsed);
    },
  });
}

export interface LyraWidgetEventMap {
  'lr-toggle-request': CustomEvent<{ expanded: boolean }>;
  'lr-toggle': CustomEvent<{ expanded: boolean }>;
  'lr-fullscreen-request': CustomEvent<{ fullscreen: boolean }>;
  'lr-fullscreen-change': CustomEvent<{ fullscreen: boolean }>;
  'lr-widget-view-change-request': CustomEvent<{ viewId: string }>;
  'lr-widget-view-change': CustomEvent<{ viewId: string }>;
  'lr-activate': CustomEvent<{ value: string }>;
}
type ScrollSnapshot = { doc: [number, number]; elements: Array<[Element, number, number]> };

/**
 * `<lr-widget>` — a titled panel shell with an optional collapse toggle and
 * an optional fullscreen-expand toggle. Fullscreen promotes the same host
 * element in place (a CSS state, not a clone/portal), so slotted content
 * (a chart, a running simulation, scroll position) survives the transition.
 * A header without slotted actions or views stays one row: a long label truncates (its full text
 * is the tooltip) beside the buttons. While fullscreen, charts, tables, heatmaps, treemaps, Sankey
 * diagrams, funnels and gauges in the body fill its height as well as its width.
 * Set `heading-level` to `1`–`6` to expose the header label as a heading in both layouts.
 * A slotted heading keeps its own level.
 *
 * @customElement lr-widget
 * @slot - The panel body.
 * @slot start - Optional decorative leading icon in the title row. Its flattened subtree is inert
 *   and hidden from assistive technology.
 * @slot label - Rich label content (overrides the `label` attribute).
 * @slot label-end - Inline content right after the label text (a help icon or a badge), outside the
 *   truncated label so a long title still ellipsizes on one row while this content stays whole.
 * @slot sublabel - Rich sublabel content (overrides the `sublabel` attribute).
 * @slot actions - Header action controls, rendered before the collapse/expand buttons.
 * @slot collapse-icon - Overrides the built-in chevron glyph inside the collapse/expand toggle
 *   button entirely, via the platform's own slot-fallback-content mechanism (same convention as
 *   `<lr-tool-call-chip>`'s `status-icon` slot): whatever is assigned wins, otherwise the default chevron
 *   renders. Assigned content is decorative, inert, and aria-hidden so the outer toggle remains the
 *   sole action. Only meaningful while `collapsible`.
 * @slot fullscreen-icon - Overrides the built-in expand/close glyph inside the fullscreen toggle
 *   button entirely, using the same mechanism -- the override replaces *both* the "expand" and
 *   "exit fullscreen" default icons, so a consumer supplying one is responsible for its own
 *   expand/exit distinction (e.g. by reading the `fullscreen` attribute). Assigned content is
 *   decorative, inert, and aria-hidden so the outer toggle remains the sole action. Only meaningful
 *   while `expandable`.
 * @slot view-{viewId} - Content for the view whose `LyraWidgetView.viewId` matches `{viewId}`, rendered when
 *   `views` is non-empty.
 * @event lr-toggle-request - Cancelable proposed `detail: { expanded }` before the built-in toggle commits.
 *   Call `preventDefault()` to keep `collapsed` and persistence unchanged. Not fired when a consumer
 *   sets `collapsed` directly.
 * @event lr-toggle - Accepted built-in disclosure change with `detail: { expanded }`. Not fired when a
 *   consumer sets `collapsed` directly.
 * @event lr-fullscreen-request - A cancelable proposed `fullscreen` state from the fullscreen
 *   toggle, Escape, or a backdrop click. Call `preventDefault()` to leave `fullscreen` unchanged.
 *   Not fired when a consumer sets `fullscreen` directly. `detail: { fullscreen }`.
 * @event lr-fullscreen-change - Non-cancelable post-commit notification, fired after the
 *   fullscreen toggle, Escape, or a backdrop click accepts the change. Not fired when a consumer
 *   sets `fullscreen` directly. `detail: { fullscreen }` (the new `fullscreen` state).
 * @event lr-widget-view-change-request - A cancelable proposed `activeViewId` from a header view-toggle click.
 *   Call `preventDefault()` to leave `activeViewId` unchanged. Not fired when a consumer sets
 *   `activeViewId` directly. `detail: { viewId }`.
 * @event lr-widget-view-change - Non-cancelable post-commit notification, fired after a header
 *   view-toggle click accepts the change. Also fires when a `views` reassignment drops the
 *   currently-active view, forcing a fallback to the first remaining view. Not fired when a
 *   consumer sets `activeViewId` directly, even to a now-invalid id. `detail: { viewId }`.
 * @event lr-activate - Fired on every accepted header view-toggle activation, whether or not
 *   `activeViewId` actually moved. `detail: { value }` carries the activated view's `viewId`.
 *   Bubbling and composed, so a host outside the shadow tree receives it. Not cancelable:
 *   `lr-widget-view-change-request` is this component's veto point, and a vetoed activation emits no activation
 *   at all. Re-picking the active view is the case `lr-widget-view-change` deliberately stays silent for
 *   -- "rebuild that view" is a real intent -- and it is otherwise unobservable, because the
 *   toggles live in this shadow root, so a retargeted `click` names no view. When an activation
 *   does move the view, `lr-widget-view-change-request` and `lr-widget-view-change` are emitted first. Not fired when a
 *   consumer sets `activeViewId` directly.
 * @csspart base - The panel root. Carries the dialog role while fullscreen, unless an internal native
 * modal presents the widget.
 * @csspart header - The header row containing the title, actions, and toggle buttons.
 * @csspart title - The wrapper around the `start` icon and the label/sublabel.
 * @csspart icon - Wrapper around the `start` slot. Hidden entirely when empty.
 * @csspart label-group - Wrapper around the label and sublabel.
 * @csspart label-row - Row holding the label and the `label-end` slot.
 * @csspart label - The panel title text.
 * @csspart label-end - Wrapper around the `label-end` slot. Hidden entirely when empty.
 * @csspart sublabel - The panel subtitle text.
 * @csspart actions - The wrapper around the `actions` slot.
 * @csspart view-toggles - The header toggle-button group, only rendered when `views` is non-empty.
 * @csspart view-toggle - A single view toggle button.
 * @csspart view-icon - Decorative icon content inside a view toggle; its subtree is inert and
 *   hidden from assistive technology.
 * @csspart view-label - Visible label text inside a view toggle.
 * @csspart collapse-button - The collapse/expand toggle button. One constant name in both states
 *   (`Toggle {label}` with the widget's name, else `Toggle panel`); `aria-expanded` carries the state.
 * @csspart fullscreen-button - The fullscreen toggle button, qualified by the widget's name when it
 *   has one.
 * @csspart body - The wrapper around the default slot (the panel body).
 * @csspart backdrop - The fullscreen scrim behind the panel.
 * @cssprop [--lr-widget-bg=var(--lr-color-surface)] - Background. Fullscreen falls back to the shared
 *   modal surface `--lr-overlay-surface` instead of the page surface.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-highest)] - Shared modal surface
 *   fill of the fullscreen panel behind `--lr-widget-bg`, so one declaration retints it with lr-dialog.
 * @cssprop [--lr-overlay-shadow-modal=var(--lr-shadow-xl)] - Shared modal elevation of the
 *   fullscreen panel.
 * @cssprop [--lr-widget-border-color=var(--lr-color-border-subtle)] - Docked border color.
 * @cssprop [--lr-widget-radius=var(--lr-radius)] - Docked corner radius.
 * @cssprop [--lr-widget-header-divider=var(--lr-border-width-thin) solid var(--lr-color-border-subtle)] - Border shorthand of the rule under the header; set `none` to remove it.
 * @cssprop [--lr-widget-gap=var(--lr-space-s)] - Gap between header contents, defaulting to the size tier.
 * @cssprop [--lr-widget-header-align-items=center] - Alignment of the header's title and controls across its flex line.
 * @cssprop [--lr-widget-title-min-inline-size=min(50%, var(--lr-size-8rem))] - Minimum inline size of `[part="title"]` (defaults to `0` when header actions or view toggles wrap); set an explicit minimum so narrow headers wrap the controls row below the title cleanly.
 * @cssprop [--lr-widget-label-font-size=inherit] - Header label font size.
 * @cssprop [--lr-widget-label-font-weight=var(--lr-font-weight-semibold)] - Header label font weight.
 * @cssprop [--lr-widget-label-line-height=inherit] - Header label line height.
 * @cssprop [--lr-widget-label-end-gap=var(--lr-space-xs)] - Gap between the label text and the `label-end` slot.
 * @cssprop [--lr-widget-label-white-space=nowrap] - Header label wrapping. Set to `normal` to allow multiple lines.
 * @cssprop [--lr-widget-header-padding=var(--lr-space-s) var(--lr-space-m)] - Header padding, defaulting to the size tier.
 * @cssprop [--lr-widget-body-padding=var(--lr-space-m)] - Body padding, defaulting to the size tier.
 * @cssprop [--lr-widget-body-gap=normal] - Gap between the elements of the body under `fill-body`.
 * @cssprop [--lr-widget-overlay-color=var(--lr-color-overlay)] - The fullscreen scrim's color,
 *   applied to `[part="backdrop"]`.
 * @cssprop [--lr-widget-view-toggle-active-bg=var(--lr-color-brand-quiet)] - Background of the
 *   pressed (`aria-pressed="true"`) view toggle. Declared as an inline `var()` fallback (never on
 *   `:host`), so setting it on the element or an ancestor recolors only the active toggle without
 *   hijacking the library-wide `--lr-color-brand-quiet` token.
 * @cssprop [--lr-widget-view-toggle-hover-bg=var(--lr-color-brand-quiet)] - Background of a hovered
 *   `[part="view-toggle"]`.
 * @cssprop [--lr-widget-view-toggle-hover-color=var(--lr-color-text)] - Text color of a hovered
 *   `[part="view-toggle"]`.
 * @cssprop [--lr-widget-view-toggle-active-color=var(--lr-color-brand)] - Text color of the pressed
 *   view toggle.
 * @cssprop [--lr-widget-view-toggle-active-border-color=transparent] - Border color of the pressed
 *   view toggle. Like the active background and text hooks, it is an inline inherited fallback.
 * @cssprop [--lr-widget-collapse-button-hover-bg=var(--lr-color-brand-quiet)] - Background of a
 *   hovered `[part="collapse-button"]`. The pressed state mixes from this same token, mirroring
 *   `--lr-widget-view-toggle-hover-bg`, so retinting it alone does not hijack the library-wide
 *   `--lr-color-brand-quiet` token.
 * @cssprop [--lr-widget-collapse-button-hover-color=var(--lr-color-brand)] - Text color of a
 *   hovered or pressed `[part="collapse-button"]`.
 * @cssprop [--lr-widget-fullscreen-button-hover-bg=var(--lr-color-brand-quiet)] - Background of a
 *   hovered `[part="fullscreen-button"]`. The pressed state mixes from this same token, mirroring
 *   `--lr-widget-view-toggle-hover-bg`, so retinting it alone does not hijack the library-wide
 *   `--lr-color-brand-quiet` token.
 * @cssprop [--lr-widget-fullscreen-button-hover-color=var(--lr-color-brand)] - Text color of a
 *   hovered or pressed `[part="fullscreen-button"]`.
 * @cssprop --lr-widget-fullscreen-inset - Physical fullscreen panel inset, overriding logical insets. Also set by the fullscreen-inset attribute.
 * @cssprop --lr-widget-fullscreen-inset-block - Fullscreen block insets (one or two values); defaults to safe-area-aware spacing.
 * @cssprop --lr-widget-fullscreen-inset-inline - Fullscreen inline insets (one or two values); defaults to safe-area-aware spacing.
 * @cssprop --lr-widget-fullscreen-inset-block-start - Overrides the starting block inset.
 * @cssprop --lr-widget-fullscreen-inset-block-end - Overrides the ending block inset.
 * @cssprop --lr-widget-fullscreen-inset-inline-start - Overrides the starting inline inset.
 * @cssprop --lr-widget-fullscreen-inset-inline-end - Overrides the ending inline inset.
 * @cssprop [--lr-widget-backdrop-inset=0] - The `inset` applied to
 *   `[part="backdrop"]`, so the scrim can be pulled back independently of the panel. Also set
 *   inline from the `backdrop-inset` attribute.
 * @cssprop [--lr-scroll-fade-size=2rem] - Width of the fade at each horizontal scroll edge of the
 *   `actions`/`view-toggles` header rows. The fade is applied only while a row actually overflows,
 *   so a row that fits is never dimmed.
 *
 * `fullscreen-inset` overrides the safe-area panel inset while the viewport-filling backdrop stays
 * at zero by default. `size="s"` (or smaller) tightens header/body padding.
 * @status stable
 * @since 4.0.0
 */
export class LyraWidget extends LyraElement<LyraWidgetEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    appRailItemToggle: LYRA_DEFAULT_appRailItemToggle,
    panelToggle: LYRA_DEFAULT_panelToggle,
    widgetExitFullscreen: LYRA_DEFAULT_widgetExitFullscreen,
    widgetExitFullscreenWithLabel: LYRA_DEFAULT_widgetExitFullscreenWithLabel,
    widgetExpandToFullscreen: LYRA_DEFAULT_widgetExpandToFullscreen,
    widgetExpandToFullscreenWithLabel: LYRA_DEFAULT_widgetExpandToFullscreenWithLabel,
    widgetFullscreenPanel: LYRA_DEFAULT_widgetFullscreenPanel,
    widgetViewGroup: LYRA_DEFAULT_widgetViewGroup,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  private readonly fullscreenGuard = new VetoWriteGuard();
  private _fullscreen = false;
  private requestingFullscreen = false;

  static override styles = [LyraElement.styles, nativeModalCarrierStyles, modalHostStyles, scrollOverflowFadeStyles, styles];

  // `collapsed` is installed by `definePersistedProperty()` (the static block below), whose
  // accessor records whether the property was ever assigned -- Lit's own dirty-tracking can't
  // distinguish that from a declared default landing during construction: both land in the very
  // same first-update batch. This entry keeps the public attribute/reflection contract declared in
  // one readable place (and is the shape the manifest generator reads); `noAccessor: true` stops
  // Lit replacing that accessor with its own. See `collapsed`'s own doc.
  static override properties = {
    collapsed: { type: Boolean, reflect: true, noAccessor: true },
  };

  static {
    definePersistedProperty(this.prototype, 'collapsed', {
      initial: false,
      attribute: true,
      type: Boolean,
      reflect: true,
      // Historically settable to any truthy value, so the readback is normalized on the way in
      // rather than at every read site.
      coerce: (next: boolean) => Boolean(next),
    });
    // Keeps the attribute in step with the synchronous `lr-toggle` emit -- see the
    // function's own doc for why Lit's update-time reflection is too late for this one property.
    installSynchronousCollapsedReflection(this.prototype);
  }

  private readonly manualControllerHost: ReactiveControllerHost = {
    addController: NOOP_CONTROLLER_METHOD,
    removeController: NOOP_CONTROLLER_METHOD,
    requestUpdate: NOOP_CONTROLLER_METHOD,
    updateComplete: Promise.resolve(true),
  };

  // Two independent observers: either header row can overflow on its own, and each one gates its
  // own edge fade. Driven through the manual proxy host and a shared per-window microtask batch so
  // empty/hidden rows never touch layout, unrelated toggles (`collapsed`, `fill-body`) never force
  // measurements, and sibling updates coalesce reads after all DOM writes complete.
  private actionsScrollOverflow = observeScrollOverflow(this.manualControllerHost, () =>
    this.slotPresence.has('actions') ? this.renderRoot.querySelector('[part="actions"]') : null
  );
  private viewTogglesScrollOverflow = observeScrollOverflow(this.manualControllerHost, () =>
    this.views.length > 0 ? this.renderRoot.querySelector('[part="view-toggles"]') : null
  );
  private readonly scrollRegions: ReturnType<typeof trackScrollRegions>;
  private actionsOverflowActive = false;
  private viewTogglesOverflowActive = false;
  private scrollRegionsActive = false;
  private cancelActionsOverflow?: () => void;
  private cancelViewTogglesOverflow?: () => void;
  private cancelScrollRegions?: () => void;

  /** Header title. Removing the attribute omits the copy and restores the empty default. */
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /** Semantic level of the header label. Null and `none` leave the label as plain text, as does a
   *  label with no accessible text (blank `label`, or label-slot content that is blank or hidden).
   *  Unsupported values normalize to `null` and remove the reflected attribute.
   *  A heading assigned to the label slot retains its own semantics. */
  @property({ attribute: 'heading-level', reflect: true, converter: WIDGET_HEADING_LEVEL })
  get headingLevel(): LyraHeadingLevel | null {
    return this._headingLevel;
  }
  set headingLevel(next: LyraHeadingLevel | null) {
    const normalized = WIDGET_HEADING_LEVEL_SET.normalizeReflected(this, 'heading-level', next) ?? null;
    const previous = this._headingLevel;
    if (previous === normalized) return;
    this._headingLevel = normalized;
    this.requestUpdate('headingLevel', previous);
  }
  private _headingLevel: LyraHeadingLevel | null = null;
  /** Lays `[part="body"]` out as a flex column with `min-block-size: 0` so slotted full-height
   *  content (such as a table, chart, or scroll container) fills the widget's remaining height.
   *  Reflects as `fill-body`.
   *  @default false */
  @property({ type: Boolean, attribute: 'fill-body', reflect: true }) fillBody = false;
  /** Overrides the fullscreen dialog's accessible name, taking precedence over both `label` and a
   *  slotted `label`. An explicitly empty value remains an explicit name; fallbacks apply only when
   *  the value is absent. Fed only by a host `aria-label`, matching `lr-scroller`'s/`lr-carousel`'s
   *  own host-override pattern. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  /** Secondary header copy. Removed or empty attributes render no fallback text. */
  @property({ converter: declaredDefaultConverter('') }) sublabel = '';
  /** Renders a header button that collapses and expands the widget body. */
  @property({ type: Boolean, reflect: true }) collapsible = false;
  /** Whether the body is collapsed. Reflects to the `collapsed` attribute. Also settable from
   *  outside (attribute or property) to restore a previously-persisted `storageKey` preference --
   *  see `storageKey`'s own doc for the explicit-assignment-beats-persisted-value precedence.
   *  @default false */
  declare collapsed: boolean;
  /** Persists `collapsed` to `localStorage` across reloads when set. Namespaced as
   *  `lr-widget:${storageKey}`. Restoration never overwrites a `collapsed` the consumer already
   *  assigned on the same mount (`collapsed` attribute present, or a `.collapsed=${...}` binding)
   *  -- including a binding that pins it to `false`, its own default. The same "explicit beats
   *  persisted" guarantee as `lr-app-rail`'s and `lr-table`'s `storage-key` restores, which share
   *  this one's write-tracking mechanism. Unset (the default) touches storage not at all. */
  @property({ attribute: 'storage-key', converter: optionalStringConverter }) storageKey?: string;
  /** Renders a header button that toggles the widget's fullscreen presentation. */
  @property({ type: Boolean, reflect: true }) expandable = false;
  /** Displays the widget as a fullscreen dialog.
   * @default false */
  @property({ type: Boolean, reflect: true })
  get fullscreen(): boolean {
    return this._fullscreen;
  }
  set fullscreen(value: boolean) {
    markVetoGuardWrite(this.fullscreenGuard);
    this._fullscreen = value;
  }
  /** CSS `inset` shorthand applied to the fullscreen panel instead of its safe-area default.
   * The backdrop remains viewport-filling unless `backdropInset` is also set. */
  @property({ attribute: 'fullscreen-inset', converter: declaredDefaultConverter('') }) fullscreenInset = '';
  /** Overrides the fullscreen backdrop's viewport-filling inset independently of
   * `fullscreenInset`. Invalid values retain the default `0`. */
  @property({ attribute: 'backdrop-inset', converter: declaredDefaultConverter('') }) backdropInset = '';
  /**
   * Density on the shared size scale. `s` (and the smaller `xs`/`2xs`) tightens header/body
   * padding for constrained spaces; `m` (the default) and larger keep the regular padding.
   * Removing the attribute reads back `m`; an unsupported attribute value or property write reads
   * back, and reflects, `m`.
   * @default 'm'
   */
  @property({ reflect: true, converter: WIDGET_SIZE })
  size: LyraSize = 'm';

  private readonly viewSnapshot = new SnapshotProperty<readonly Readonly<LyraWidgetView>[]>(EMPTY_WIDGET_VIEWS, snapshotWidgetViews);

  /** Input positions beyond the 256-position `views` limit on the latest assignment. */
  get omittedViews(): number { return omittedWidgetViews.get(this.viewSnapshot.read()) ?? 0; }

  /** Named alternate views for the panel body. Assignment takes a bounded, recursively frozen
   *  snapshot (except `icon`, preserved by reference -- see `snapshotWidgetViews`'s doc); mutate a
   *  copy and reassign it to update. For example, a chart/table toggle inside the same card
   *  chrome. Each entry gets a header toggle button and a `<slot name="view-${viewId}">`. Empty (the
   *  default) renders the single unnamed default slot as the sole view. An entry's
   *  `label` is optional -- see `LyraWidgetView`'s own doc for the icon-only (`ariaLabel`) case. */
  @property({ attribute: false })
  get views(): readonly LyraWidgetView[] {
    return this.viewSnapshot.read();
  }
  set views(value: readonly LyraWidgetView[]) {
    this.viewSnapshot.assign(this, 'views', value);
  }

  /** The currently active view's `viewId` -- defaults to the first entry of `views` (or `''` when
   *  `views` is empty). Settable directly by a consumer wanting to control the active view
   *  externally; also updated internally when a view toggle is clicked. */
  @property({ attribute: false }) activeViewId = '';

  private readonly slotPresence = new SlotPresenceController(this);
  /** Text content of a slotted `label`, so the fullscreen dialog's accessible name can see rich
   *  slotted label content the same way it already sees the plain `label` property. */
  @state() private labelSlotText?: string;
  @state() private labelSlotHasHeading = false;

  private overlayHandle?: OverlayHandle;
  private readonly nativeModal = new NativeModalCarrier(this, {
    onCancel: () => { if (this.overlayHandle?.isTopmost()) this.dismissFullscreen(); },
    onUnexpectedClose: () => {
      if (this.overlayHandle?.isTopmost()) this.dismissFullscreen();
      if (this.fullscreen) this.modalSurface.show();
    },
  });
  private readonly modalSurface = new ModalSurfaceController(this, this.nativeModal);
  private explicitTrigger?: HTMLElement;
  private fullscreenOpener?: HTMLElement | null;
  private readonly labelTextObserver = new AccessibleTextController(this, [], () => {
    const slot = this.shadowRoot?.querySelector<HTMLSlotElement>('slot[name="label"]');
    if (slot) this.syncLabelSlot(slot);
  }, ['alt', 'aria-labelledby', 'role', 'slot'], false);
  private ownerRealmGeneration = 0;
  private readonly bodyId = nextId('widget-body');
  private focusedViewIdBeforeUpdate?: string;
  /** Focus was inside the widget when `views` or `activeViewId` changed; a hidden or removed
   *  target is repaired after the render. */
  private viewChangeHadFocus = false;
  private collapseHadFocus = false;
  /** The second, post-layout pass of a fullscreen exit's scroll restoration. */
  private readonly scrollRestoreFrame = new OwnedFrame(this);
  /** Space-separated ids that describe the widget; forwarded to the fullscreen dialog only while it is fullscreen. */
  @property({ attribute: 'aria-describedby' }) private hostDescribedBy: string | null = null;
  /** Installed only while the host names description targets, so a widget without one stays
   *  observer-free. It follows late and changed targets onto the one element that owns the
   *  fullscreen dialog role: the native carrier when one presents the widget, else the panel. */
  private hostDescription?: HostDescriptionController;

  private syncHostDescription(): void {
    if (this.hostDescribedBy === null) {
      if (!this.hostDescription) return;
      this.hostDescription.hostDisconnected();
      this.removeController(this.hostDescription);
      this.hostDescription = undefined;
      return;
    }
    this.hostDescription ??= new HostDescriptionController(this, () => {
      if (!this.fullscreen) return null;
      return this.renderRoot?.querySelector<HTMLElement>(
        this.nativeModal.requested ? '[data-native-modal-carrier]' : '[part="base"]'
      ) ?? null;
    });
  }

  private get storageFullKey(): string | undefined {
    return this.storageKey ? `lr-widget:${this.storageKey}` : undefined;
  }

  /** Skips the very first `updated()` pass so mounting never writes to storage -- `willUpdate()`
   *  restored `collapsed` on that first pass, and Lit has already flipped `hasUpdated` to true by
   *  the time `updated()` runs, so a dedicated flag is needed. */
  private persistReady = false;

  /** Reads the slotted label text and restores a persisted `collapsed` preference, once: before the
   *  first render of a browser-only mount, or right after a hydrating first render. */
  private readonly restoreFirstRenderState = (): void => {
    const labelChildren = Array.from(this.children).filter(
      (el) => attributeOf(el, 'slot') === 'label'
    );
    this.labelSlotText = this.readLabelSlotText(labelChildren);
    this.labelSlotHasHeading = labelChildren.some(hasHeadingSemantics);
    // Restore a persisted `collapsed` preference once, before the first render, so the restored
    // value folds into the first paint with no follow-up update -- doing this in firstUpdated()
    // (after the first render) would schedule a second update and trip Lit's dev warning. The `persistReady` gate in
    // updated() keeps this restored value from being written straight back.
    // The guard reports whether the property's setter
    // ever ran, which `changed.has('collapsed')` cannot: a declared default lands in the same
    // first-update batch as a consumer's binding.
    const parsed = readPersistedState(
      this.storageFullKey,
      (v): v is { collapsed?: unknown } => typeof v === 'object' && v !== null,
      this
    );
    if (
      parsed &&
      typeof parsed.collapsed === 'boolean' &&
      !isPersistedPropertyExplicitlySet(this, 'collapsed') &&
      parsed.collapsed !== this.collapsed
    ) {
      this.collapsed = parsed.collapsed;
      // A restore deferred past hydration lands in a later update; it is not a change to persist.
      if (this.hasUpdated) this.persistReady = false;
    }
  };

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // Both reads are browser-only (light DOM, localStorage), so they are deferred past a hydrating
    // first render, which must reproduce the server markup; see `restoreFirstRenderState`.
    this.seedFirstRenderState(this.restoreFirstRenderState);
    if (changed.has('collapsed') && this.hasUpdated && this.collapsed) {
      const active = activeFocusFromHost(this);
      this.collapseHadFocus = active !== null && composedContains(this, active);
    }
    if (changed.has('fullscreen')) {
      if (this.fullscreen) {
        // A restore still queued from an exit in the same frame belongs to the docked state.
        this.scrollRestoreFrame.cancel();
        // Reopened by a listener of its own exit, the widget still covers the page and keeps what it saved.
        if (this.hasUpdated && !this.overlayHandle) this.savedScroll = this.captureScrollPositions();
        this.activateFullscreenOverlay();
      } else {
        this.deactivateFullscreenOverlay();
      }
    }
    if (changed.has('views') || changed.has('activeViewId')) {
      const focused = this.renderRoot?.querySelector<HTMLElement>(
        '[part="view-toggle"]:focus'
      );
      this.focusedViewIdBeforeUpdate = focused?.dataset['viewId'];
      if (this.hasUpdated) {
        const active = activeFocusFromHost(this);
        this.viewChangeHadFocus = active !== null && composedContains(this, active);
      }
      const views = this.views;
      if (!views.some((view) => view.viewId === this.activeViewId)) {
        // A `views` reassignment dropping the currently-active id is a self-mutation of public
        // state (`activeViewId`), not a consumer setting `activeViewId` directly -- the
        // "not fired when a consumer sets activeViewId directly" carve-out above does not cover
        // this path, so emit here to keep an external copy of `activeViewId` in sync. Skipped on
        // the very first update (nothing to resync yet) and when `activeViewId` was itself set in
        // the same batch (that IS the direct-set case the carve-out covers).
        const forcedBySibling =
          this.hasUpdated && changed.has('views') && !changed.has('activeViewId');
        this.activeViewId = views[0]?.viewId ?? '';
        if (forcedBySibling) {
          this.emit('lr-widget-view-change', { viewId: this.activeViewId });
        }
      }
    }
  }

  // Runs after render (not willUpdate) so `[part="base"]`'s fullscreen-only
  // tabindex has already landed in the DOM before the fallback .focus() call
  // below can rely on it. WAI-ARIA APG's dialog pattern requires opening a
  // modal to move focus inside it.
  //
  // The `collapsed` branch covers the same modal-focus-trap requirement for
  // a second case: collapsing the body while fullscreen hides (display:none)
  // whatever was focused inside it, which the browser resolves by silently
  // moving focus outside the panel. The shared manager then reclaims it while
  // preserving focus that is still on one of the visible header controls.
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.fullscreen) {
      // Resuming checks that the panel is rendered; reconnecting and a panel that reappears resume
      // on their own, so only the transition needs it.
      if (changed.has('fullscreen')) this.overlayHandle?.resume();
      this.modalSurface.show();
    }
    // Not gated on `changed`: an engine may deliver the attribute callback for an element-reference
    // write while the first update is already rendering, and Lit drops that change record.
    this.syncHostDescription();
    // Gate header overflow observers on actual presence and header-affecting updates, and coalesce
    // them so sibling renders never interleave writes with synchronous scrollWidth reads.
    const headerChanged = [...changed.keys()].some((key) => WIDGET_HEADER_OVERFLOW_PROPS.has(key));
    if (!this.slotPresence.has('actions')) {
      this.cancelActionsOverflow?.();
      this.cancelActionsOverflow = undefined;
      if (this.actionsOverflowActive) {
        this.actionsScrollOverflow.hostDisconnected();
        this.actionsOverflowActive = false;
      }
    } else if (!this.actionsOverflowActive || headerChanged) {
      this.scheduleActionsOverflowSync();
    }
    if (this.views.length === 0) {
      this.cancelViewTogglesOverflow?.();
      this.cancelViewTogglesOverflow = undefined;
      if (this.viewTogglesOverflowActive) {
        this.viewTogglesScrollOverflow.hostDisconnected();
        this.viewTogglesOverflowActive = false;
      }
    } else if (!this.viewTogglesOverflowActive || headerChanged) {
      this.scheduleViewTogglesOverflowSync();
    }
    // Track the scrollable body only while expanded and populated, coalesced per animation frame.
    const hasBodyContent = this.views.length > 0 || this.slotPresence.has('');
    if (this.collapsed || !hasBodyContent) {
      this.cancelScrollRegions?.();
      this.cancelScrollRegions = undefined;
      if (this.scrollRegionsActive) {
        this.scrollRegions.hostDisconnected();
        this.scrollRegionsActive = false;
      }
    } else if (
      !this.scrollRegionsActive ||
      [...changed.keys()].some((key) => WIDGET_BODY_REGION_PROPS.has(key))
    ) {
      this.scheduleScrollRegionsSync();
    }
    // Persist `collapsed` whenever it changes, but never on the initial update -- willUpdate()
    // restored it on that pass, so writing it back would be redundant, and with no `storage-key`
    // set `writePersistedState(undefined, ...)` is a silent no-op regardless.
    if (this.persistReady && changed.has('collapsed')) {
      writePersistedState(this.storageFullKey, { collapsed: this.collapsed }, this);
    }
    this.persistReady = true;
    const collapseHadFocus = this.collapseHadFocus;
    this.collapseHadFocus = false;
    if (collapseHadFocus && !this.fullscreen) {
      restoreComposedFocus(this, true, this.renderRoot.querySelector<HTMLElement>('[part="collapse-button"]'));
    }
    if (changed.has('fullscreen') && this.fullscreen) {
      this.overlayHandle?.focusInitial();
    } else if (
      changed.has('collapsed') &&
      this.collapsed &&
      this.fullscreen &&
      collapseHadFocus &&
      this.overlayHandle?.isTopmost()
    ) {
      // Only a collapse can hide what held focus, and only focus this widget held is its to
      // repair: focus in a stacked overlay above it, or anywhere while it is not topmost, stays put.
      const panel =
        this.shadowRoot?.querySelector<HTMLElement>('[part="base"]');
      const active = activeFocusFromHost(this);
      if (
        panel &&
        !collectFocusableElements(panel).includes(active as HTMLElement)
      ) {
        if (active && composedContains(this, active) && typeof (active as HTMLElement).blur === 'function')
          (active as HTMLElement).blur();
        this.overlayHandle?.focusInitial();
      }
    }
    if (changed.has('fullscreen') && !this.fullscreen && this.savedScroll) {
      const saved = this.savedScroll;
      this.savedScroll = undefined;
      this.restoreScrollPositions(saved);
      this.scrollRestoreFrame.schedule(() => {
        if (!this.fullscreen) this.restoreScrollPositions(saved);
      });
    }
    if (changed.has('views') || changed.has('activeViewId')) {
      const focusedId = this.focusedViewIdBeforeUpdate;
      this.focusedViewIdBeforeUpdate = undefined;
      const activeToggle = Array.from(
        this.renderRoot.querySelectorAll<HTMLElement>('[part="view-toggle"]')
      ).find((toggle) => toggle.dataset['viewId'] === this.activeViewId);
      if (
        focusedId &&
        !this.views.some((view) => view.viewId === focusedId)
      ) {
        activeToggle?.focus();
      }
      // Focus inside a view pane that is now hidden, or on a toggle that no longer exists, would
      // otherwise fall to the document -- outside the modal while fullscreen. The new active
      // view's toggle takes it, else the first control left in the widget.
      if (this.viewChangeHadFocus) {
        this.viewChangeHadFocus = false;
        restoreComposedFocus(this, true, activeToggle);
      }
    }
  }

  private connectionSerial = 0;

  override connectedCallback(): void {
    this.connectionSerial += 1;
    super.connectedCallback();
    // A reconnect (e.g. a drag-and-drop reparent that keeps this same
    // element instance) fires disconnectedCallback then connectedCallback
    // synchronously with no update in between, so willUpdate never reruns
    // to notice `fullscreen` is still true. Restore the shared overlay
    // registration and scroll lock it dropped. The shared modal-surface reconnect also re-decides
    // the native carrier for the new position and renders that choice before presenting again.
    this.modalSurface.reconnect({
      isOpen: () => this.fullscreen,
      overlay: () => this.overlayHandle,
      activate: () => this.activateFullscreenOverlay(),
    });
    if (this.hasUpdated) {
      if (this.slotPresence.has('actions')) this.scheduleActionsOverflowSync();
      if (this.views.length > 0) this.scheduleViewTogglesOverflowSync();
      if (!this.collapsed && (this.views.length > 0 || this.slotPresence.has(''))) {
        this.scheduleScrollRegionsSync();
      }
      this.queueOwnerMicrotask(() => {
        const slot =
          this.shadowRoot?.querySelector<HTMLSlotElement>('slot[name="label"]');
        if (slot) this.syncLabelSlot(slot);
      });
    }
  }

  override disconnectedCallback(): void {
    const serial = this.connectionSerial;
    // Finish connection cleanup and suspend the overlay before modal teardown can flush a queued reconnect.
    this.resetOwnerRealmWork();
    cancelDeferredFocusReturn(this);
    this.overlayHandle?.suspend();
    this.modalSurface.disconnect();
    super.disconnectedCallback();
    if (this.isConnected && this.connectionSerial !== serial) this.connectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.resetOwnerRealmWork();
    // Drop snapshots and openers captured in the previous document so exiting fullscreen after
    // adoption never scrolls or focuses elements across documents.
    this.savedScroll = undefined;
    this.fullscreenOpener = undefined;
    this.explicitTrigger = undefined;
    const slot = this.shadowRoot?.querySelector<HTMLSlotElement>('slot[name="label"]');
    if (this.isConnected && slot) this.syncLabelSlot(slot);
    this.labelTextObserver.adopted();
    this.hostDescription?.adopted();
    if (this.isConnected && this.hasUpdated) {
      if (this.slotPresence.has('actions')) this.scheduleActionsOverflowSync();
      if (this.views.length > 0) this.scheduleViewTogglesOverflowSync();
      if (!this.collapsed && (this.views.length > 0 || this.slotPresence.has(''))) {
        this.scheduleScrollRegionsSync();
      }
    }
  }

  private resetOwnerRealmWork(): void {
    this.ownerRealmGeneration += 1;
    this.scrollRestoreFrame.cancel();
    this.labelTextObserver.setEnabled(false);
    this.cancelActionsOverflow?.();
    this.cancelActionsOverflow = undefined;
    if (this.actionsOverflowActive) {
      this.actionsScrollOverflow.hostDisconnected();
      this.actionsOverflowActive = false;
    }
    this.cancelViewTogglesOverflow?.();
    this.cancelViewTogglesOverflow = undefined;
    if (this.viewTogglesOverflowActive) {
      this.viewTogglesScrollOverflow.hostDisconnected();
      this.viewTogglesOverflowActive = false;
    }
    this.cancelScrollRegions?.();
    this.cancelScrollRegions = undefined;
    if (this.scrollRegionsActive) {
      this.scrollRegions.hostDisconnected();
      this.scrollRegionsActive = false;
    }
  }

  private readonly flushActionsOverflow = (): void => {
    this.cancelActionsOverflow = undefined;
    if (!this.isConnected || !this.slotPresence.has('actions')) return;
    this.actionsScrollOverflow.hostUpdated();
    this.syncActionExtras();
    this.actionsOverflowActive = true;
  };

  private scheduleActionsOverflowSync(): void {
    this.cancelActionsOverflow?.();
    this.cancelActionsOverflow = scheduleWidgetMicrotask(this, this.flushActionsOverflow);
  }

  private readonly flushViewTogglesOverflow = (): void => {
    this.cancelViewTogglesOverflow = undefined;
    if (!this.isConnected || this.views.length === 0) return;
    this.viewTogglesScrollOverflow.hostUpdated();
    this.viewTogglesScrollOverflow.observeExtra(
      this.renderRoot.querySelectorAll('[part="view-toggle"]')
    );
    this.viewTogglesOverflowActive = true;
  };

  private scheduleViewTogglesOverflowSync(): void {
    this.cancelViewTogglesOverflow?.();
    this.cancelViewTogglesOverflow = scheduleWidgetMicrotask(this, this.flushViewTogglesOverflow);
  }

  private readonly flushScrollRegions = (): void => {
    this.cancelScrollRegions = undefined;
    if (!this.isConnected || this.collapsed) return;
    this.scrollRegions.sync();
    this.scrollRegionsActive = true;
  };

  private scheduleScrollRegionsSync(): void {
    this.cancelScrollRegions?.();
    this.cancelScrollRegions = scheduleWidgetFrame(this, this.flushScrollRegions);
  }

  private queueOwnerMicrotask(callback: VoidFunction): void {
    const ownerDocument = this.ownerDocument;
    const ownerWindow = ownerDocument.defaultView;
    if (!ownerWindow || !this.isConnected) return;
    const generation = this.ownerRealmGeneration;
    ownerWindow.queueMicrotask(() => {
      if (
        this.ownerRealmGeneration !== generation ||
        !this.isConnected ||
        this.ownerDocument !== ownerDocument
      ) {
        return;
      }
      callback();
    });
  }

  /** Document and scrolling-ancestor positions recorded when fullscreen was entered. */
  private savedScroll?: ScrollSnapshot;

  private captureScrollPositions(): ScrollSnapshot {
    const view = this.ownerDocument.defaultView;
    const elements: Array<[Element, number, number]> = [];
    // The flattened ancestry: a scroller inside the shadow root that slots this widget counts, and
    // no realm-bound instanceof check misses the nodes of a widget adopted into another window.
    for (let node = composedParentElement(this); node; node = composedParentElement(node)) {
      if (node.scrollTop !== 0 || node.scrollLeft !== 0) {
        elements.push([node, node.scrollTop, node.scrollLeft]);
      }
    }
    return { doc: [view?.scrollX ?? 0, view?.scrollY ?? 0], elements };
  }

  private restoreScrollPositions(saved: ScrollSnapshot): void {
    for (const [element, top, left] of saved.elements) {
      if (element.isConnected && element.ownerDocument === this.ownerDocument) {
        element.scrollTo({ top, left, behavior: 'instant' });
      }
    }
    const view = this.ownerDocument.defaultView;
    if (view && (view.scrollX !== saved.doc[0] || view.scrollY !== saved.doc[1])) {
      view.scrollTo({ left: saved.doc[0], top: saved.doc[1], behavior: 'instant' });
    }
  }

  private activateFullscreenOverlay(): void {
    this.modalSurface.prepare();
    this.fullscreenOpener = this.explicitTrigger ?? captureFocusReturnOpener(this) ?? this.fullscreenOpener;
    this.overlayHandle = activateOverlay({
      host: this,
      panel: () =>
        this.shadowRoot?.querySelector<HTMLElement>('[part="base"]') ?? null,
      onEscape: this.dismissFullscreen,
      onBackdrop: this.dismissFullscreen,
      restoreFocusTo: this.explicitTrigger,
      lockScroll: true,
      suspendWhenUnrendered: true,
      // Covers an opener the host only re-shows after the exit.
      deferredReturn: () => {
        const opener = this.fullscreenOpener;
        return opener ? { candidates: () => [opener], isCurrent: () => !this.fullscreen } : undefined;
      },
    });
    this.explicitTrigger = undefined;
  }

  private deactivateFullscreenOverlay(): void {
    this.modalSurface.hide();
    this.nativeModal.prepare(false);
    this.overlayHandle?.deactivate();
    this.overlayHandle = undefined;
    this.fullscreenOpener = undefined;
  }

  /** Exactly the currently assigned actions ride on the actions row's observer: an action
   *  re-slotted elsewhere stops being observed even though it stays connected. */
  private syncActionExtras(): void {
    const actionsSlot = this.renderRoot.querySelector<HTMLSlotElement>('slot[name="actions"]');
    this.actionsScrollOverflow.replaceExtras(actionsSlot?.assignedElements({ flatten: true }) ?? []);
  }

  /** Adding or removing an action while the row stays populated schedules no update (slot
   *  presence is unchanged), yet can change whether the row overflows. */
  private onActionsSlotChange = (): void => {
    const actionsSlot = this.renderRoot.querySelector<HTMLSlotElement>('slot[name="actions"]');
    const assigned = actionsSlot?.assignedElements({ flatten: true }) ?? [];
    if (assigned.length === 0) {
      this.actionsScrollOverflow.replaceExtras([]);
      this.cancelActionsOverflow?.();
      this.cancelActionsOverflow = undefined;
      if (this.actionsOverflowActive) {
        this.actionsScrollOverflow.hostDisconnected();
        this.actionsOverflowActive = false;
      }
      return;
    }
    this.scheduleActionsOverflowSync();
  };

  private onLabelSlotChange = (e: Event): void => {
    this.syncLabelSlot(e.currentTarget as HTMLSlotElement);
  };

  private syncLabelSlot(slot: HTMLSlotElement): void {
    // Not flattened: a wrapper's forwarding slot can itself be hidden, and can hold bare text.
    const assigned = slot.assignedNodes();
    this.labelSlotText = this.readLabelSlotText(assigned);
    this.labelSlotHasHeading = slot.assignedElements({ flatten: true }).some(hasHeadingSemantics);
    this.labelTextObserver.setEnabled(assigned.length > 0);
    this.labelTextObserver.bind();
  }

  private readLabelSlotText(assigned: readonly Node[]): string | undefined {
    // The label part stays hidden for the mere fallback of a wrapper's empty forwarding slot.
    if (!hasSlotContent(this, 'label')) return undefined;
    // The label part is still hidden when its first content arrives, so nothing outside the
    // assigned nodes counts.
    return composedAccessibilityText(assigned, {
      ancestorBoundary: this.shadowRoot?.querySelector('slot[name="label"]') ?? this,
      skipRootAncestorValidation: true,
      requireRendered: false,
    })
      .replace(/\s+/g, ' ').trim() || undefined;
  }

  private setActiveView = (viewId: string, views: readonly LyraWidgetView[]): void => {
    const current = () => this.isConnected && this.views === views;
    if (!current()) return;
    const previous = this.activeViewId;
    if (viewId !== previous) {
      const request = this.emit('lr-widget-view-change-request', { viewId }, { cancelable: true });
      if (request.defaultPrevented || !current() || this.activeViewId !== previous) return;
      this.activeViewId = viewId;
      this.emit('lr-widget-view-change', { viewId });
      if (!current() || this.activeViewId !== viewId) return;
    }
    // Every accepted toggle activation reports, including the re-pick of the active view that
    // `lr-widget-view-change` is defined to stay silent for. See the class doc's `lr-activate` entry.
    this.emit('lr-activate', { value: viewId });
  };

  private dispatchingCollapse = false;
  /** Emits the cancelable interaction proposal before touching the persisted
   *  property, while emitting lr-toggle as the post-commit
   *  notification. */
  private requestCollapse(next: boolean): void {
    if (this.dispatchingCollapse) return;
    const previous = this.collapsed;
    const parent = this.parentNode;
    const document = this.ownerDocument;
    const connected = this.isConnected;
    this.dispatchingCollapse = true;
    try {
      requestThenCommit({
        requestDetail: { expanded: !next },
        emitRequest: (proposal, init: { cancelable: true }) =>
          this.emit('lr-toggle-request', proposal, init),
        guard: collapseWriteGuardFor(this),
        commit: () => {
          // A request listener that detached, reparented or adopted the widget ended this
          // interaction: commit nothing, emit no lr-toggle and persist nothing.
          if (
            this.collapsed !== previous ||
            this.isConnected !== connected ||
            this.parentNode !== parent ||
            this.ownerDocument !== document
          ) return;
          this.collapsed = next;
          this.emit('lr-toggle', { expanded: !next });
        },
      });
    } finally {
      this.dispatchingCollapse = false;
    }
  }

  private toggleCollapsed = (): void => {
    this.requestCollapse(!this.collapsed);
  };

  /** Emits the cancelable lr-fullscreen-request proposal before touching the persisted property,
   *  while retaining lr-fullscreen-change as the existing post-commit notification. Returns
   *  whether the change was accepted, mirroring requestCollapse() above. */
  private requestFullscreenChange(next: boolean): boolean {
    if (this.requestingFullscreen) return false;
    const parent = this.parentNode;
    const document = this.ownerDocument;
    const connected = this.isConnected;
    this.requestingFullscreen = true;
    let committed = false;
    try {
      requestThenCommit({
        requestDetail: { fullscreen: next },
        emitRequest: (proposal, init: { cancelable: true }) => this.emit('lr-fullscreen-request', proposal, init),
        guard: this.fullscreenGuard,
        commit: () => {
          if (this.isConnected !== connected || this.parentNode !== parent || this.ownerDocument !== document) return;
          this.fullscreen = next;
          this.emit('lr-fullscreen-change', { fullscreen: next });
          committed = true;
        },
      });
    } finally {
      this.requestingFullscreen = false;
    }
    return committed;
  }

  private toggleFullscreen = (e: MouseEvent): void => {
    const next = !this.fullscreen;
    // Recorded before the request: a listener may commit `fullscreen` itself during it, and the
    // overlay that opens must still return focus to this button (which a click does not focus in
    // every engine).
    if (next) this.explicitTrigger = e.currentTarget as HTMLElement;
    this.requestFullscreenChange(next);
    if (!this.fullscreen) this.explicitTrigger = undefined;
  };

  private dismissFullscreen = (): void => {
    if (!this.fullscreen) return;
    this.requestFullscreenChange(false);
  };

  private onBackdropClick = (): void => {
    this.overlayHandle?.dismissBackdrop();
  };

  constructor() {
    super();
    // A body taller than its box (a short dashboard row, a capped host) scrolls; with only text or
    // a stat inside it has nothing tabbable, so it takes its own tab stop while it overflows.
    const widget = this;
    this.scrollRegions = trackScrollRegions(
      {
        addController: NOOP_CONTROLLER_METHOD,
        removeController: NOOP_CONTROLLER_METHOD,
        requestUpdate: NOOP_CONTROLLER_METHOD,
        updateComplete: Promise.resolve(true),
        get isConnected() { return widget.isConnected; },
      } as unknown as Parameters<typeof trackScrollRegions>[0],
      () => {
        if (this.collapsed) return [];
        const el = this.renderRoot.querySelector<HTMLElement>('[part="body"]');
        return [el && { el, name: this.controlContext() }];
      },
    );
  }

  /** The widget's own name for qualifying its header controls, so every widget on a dashboard
   *  exposes distinguishable buttons. */
  private controlContext(): string | undefined {
    return normalizeLabel(hostAriaLabel(this)) ?? normalizeLabel(this.label) ?? normalizeLabel(this.labelSlotText);
  }

  /** The fullscreen dialog's name. An explicitly empty `aria-label` is kept; otherwise the first
   *  label source with real text wins, then the localized fallback. */
  private fullscreenDialogLabel(): string {
    const authored = hostAriaLabel(this);
    if (authored === '' || (authored === null && this.accessibleLabel === '')) return '';
    return this.controlContext() ?? this.localize('widgetFullscreenPanel');
  }

  /** One constant name for both states; `aria-expanded` carries the state. */
  private collapseButtonName(): string {
    const label = this.controlContext();
    return label === undefined
      ? this.localize('panelToggle')
      : this.localize('appRailItemToggle', undefined, { label });
  }

  private fullscreenButtonName(): string {
    const label = this.controlContext();
    if (this.fullscreen) {
      return label === undefined
        ? this.localize('widgetExitFullscreen')
        : this.localize('widgetExitFullscreenWithLabel', undefined, { label });
    }
    return label === undefined
      ? this.localize('widgetExpandToFullscreen')
      : this.localize('widgetExpandToFullscreenWithLabel', undefined, { label });
  }

  override render(): TemplateResult {
    const hasLabel = normalizeLabel(this.label) !== undefined;
    const showLabel = hasLabel || this.slotPresence.has('label');
    // A heading needs a name: blank `label` text, or slotted label content exposing no accessible
    // text (whitespace, aria-hidden), stays plain rather than rendering an empty heading.
    // `hasResolved`: server markup cannot see slotted content, so it names the heading from `label`.
    const headingText = this.slotPresence.hasResolved('label') ? this.labelSlotText : normalizeLabel(this.label);
    const headingLevel = headingText !== undefined && !this.labelSlotHasHeading
      ? resolveHeadingLevel(this.headingLevel, 'none')
      : undefined;
    const hasSublabel = (this.sublabel ?? '').length > 0;
    const hasTitle = showLabel || hasSublabel ||
      this.slotPresence.has('sublabel') || this.slotPresence.has('start') ||
      this.slotPresence.has('label-end');
    const views = this.views;
    const hasActions = this.slotPresence.has('actions') || views.length > 0;
    const fullscreenInset = sanitizeCssInset(this.fullscreenInset);
    const backdropInset = sanitizeCssInset(this.backdropInset);
    return this.nativeModal.render(html`${this.fullscreen
        ? html`<div
            part="backdrop"
            style=${styleMap(backdropInset ? { '--lr-widget-backdrop-inset': backdropInset } : EMPTY_STYLE_MAP)}
            @click=${this.onBackdropClick}
          ></div>`
        : nothing}<div
        part="base"
        role=${this.fullscreen && !this.nativeModal.requested ? 'dialog' : nothing}
        aria-modal=${this.fullscreen && !this.nativeModal.requested ? 'true' : nothing}
        aria-label=${this.fullscreen && !this.nativeModal.requested
          ? this.fullscreenDialogLabel()
          : nothing}
        tabindex=${this.fullscreen ? '-1' : nothing}
        style=${styleMap(fullscreenInset ? { '--lr-widget-fullscreen-inset': fullscreenInset } : EMPTY_STYLE_MAP)}
      >
        <div
          part="header"
          ?data-wraps=${hasActions}
          ?hidden=${!(hasTitle || hasActions || this.collapsible || this.expandable)}
        >
          <div part="title" ?hidden=${!hasTitle}>
            ${renderInertPresentation(
              html`<slot name="start"></slot>`,
              { part: 'icon', hidden: !this.slotPresence.has('start') },
            )}
            <div part="label-group">
              <div part="label-row">
                <span
                  part="label"
                  role=${headingLevel ? 'heading' : nothing}
                  aria-level=${headingLevel ?? nothing}
                  title=${this.slotPresence.has('label') ? nothing : normalizeLabel(this.label) ?? nothing}
                  ?hidden=${!showLabel}
                  ><slot name="label" @slotchange=${this.onLabelSlotChange}
                    >${this.label}</slot
                  ></span
                >
                <span part="label-end" ?hidden=${!this.slotPresence.has('label-end')}
                  ><slot name="label-end"></slot
                ></span>
              </div>
              <span
                part="sublabel"
                ?hidden=${!hasSublabel && !this.slotPresence.has('sublabel')}
                ><slot name="sublabel"
                  >${this.sublabel}</slot
                ></span
              >
            </div>
          </div>
          <div class="header-controls" ?hidden=${!(hasActions || this.collapsible || this.expandable)}><div part="actions" ?hidden=${!this.slotPresence.has('actions')}
            ><slot name="actions" @slotchange=${this.onActionsSlotChange}></slot
          ></div>${views.length > 0
            ? html`<div
                part="view-toggles"
                role="group"
                aria-label=${this.localize('widgetViewGroup')}
              >
                ${repeat(views, (view) => view.viewId, (view) => {
                  const visibleLabel = normalizeLabel(view.label);
                  return html`<button
                    part="view-toggle"
                    type="button"
                    data-view-id=${view.viewId}
                    aria-pressed=${view.viewId === this.activeViewId ? 'true' : 'false'}
                    aria-label=${visibleLabel ? nothing : normalizeLabel(view.ariaLabel) ?? view.viewId}
                    @click=${() => this.setActiveView(view.viewId, views)}
                  >
                    ${view.icon
                      ? renderInertPresentation(view.icon, { part: 'view-icon' })
                      : nothing}${visibleLabel
                      ? html`<span part="view-label">${view.label}</span>`
                      : nothing}
                  </button>`;
                })}
              </div>`
            : nothing}${this.collapsible
            ? html`<button
                part="collapse-button"
                type="button"
                aria-expanded=${this.collapsed ? 'false' : 'true'}
                aria-label=${this.collapseButtonName()}
                aria-controls=${this.bodyId}
                @click=${this.toggleCollapsed}
              >
                ${renderInertPresentation(
                  html`<slot name="collapse-icon">${chevronIcon()}</slot>`,
                )}
              </button>`
            : nothing}${this.expandable
            ? html`<button
                part="fullscreen-button"
                type="button"
                aria-label=${this.fullscreenButtonName()}
                @click=${this.toggleFullscreen}
              >
                ${renderInertPresentation(html`
                  <slot name="fullscreen-icon"
                    >${this.fullscreen ? closeIcon() : expandIcon()}</slot
                  >
                `)}
              </button>`
            : nothing}</div>
        </div>
        <div part="body" id=${this.bodyId} ?hidden=${this.collapsed}
          >${views.length === 0
            ? html`<slot></slot>`
            : repeat(
                views,
                (view) => view.viewId,
                (view) =>
                  html`<div
                    data-view-id=${view.viewId}
                    ?hidden=${view.viewId !== this.activeViewId}
                  ><slot name="view-${view.viewId}"></slot></div>`
              )}</div
        >
        ${this.nativeModal.renderHelperSlot()}
      </div
    >`, { label: this.fullscreenDialogLabel() });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-widget': LyraWidget;
  }
}

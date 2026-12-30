export type {} from '../../forms/checkbox/checkbox.class.js';
export type {} from '../../forms/switch/switch.class.js';
import { installServerControlSupport } from '../../../internal/server-control-gate.js';
import { REQUEST_OWNED_CHANGE, requestThenCommit } from '../../../internal/request-commit.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { AnnouncementSinkController, Announcer } from '../../../internal/announcer.js';
import { resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import { createHaystackMemo, foldSearchText, prepareNeedle } from '../../../internal/search-haystack.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import { requestLayoutPass } from '../../../internal/layout-pass.js';
import { scheduleFrameOrHidden } from '../../../internal/owner-animation-frame.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { NativeModalCarrier } from '../../../internal/native-modal-carrier.js';
import { ModalSurfaceController } from '../../../internal/modal-surface-controller.js';
import { nativeModalCarrierStyles } from '../../../internal/native-modal-carrier.styles.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { renderInputLimit } from '../../../internal/input-limit-notice.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { activateOverlay, type OverlayHandle } from '../../../internal/overlay-manager.js';
import { nextId } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getOwnDataDescriptor,
  projectFrozenRows,
  isPlainDataRecord,
} from '../../../internal/data-descriptors.js';
import { styles } from './tool-select-dialog.styles.js';
import { AutocorrectHint } from '../../../internal/autocorrect-hint.js';
import { warnDeprecatedUsage } from '../../../internal/dev-mode-attribute-warning.js';
import { trueDefaultSpellcheckConverter as spellcheckConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { getPlainNumberFormat, resolveIntlLocale } from '../../../internal/intl-cache.js';
import { closeIcon } from '../../../internal/icons.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_noMatchesQuery, LYRA_DEFAULT_searchToolsPlaceholder, LYRA_DEFAULT_selectTools, LYRA_DEFAULT_toolCount, LYRA_DEFAULT_toolSelectCustomizeHint, LYRA_DEFAULT_toolSelectLimit, LYRA_DEFAULT_toolSelectNoneAvailable, LYRA_DEFAULT_toolSelectSummary, LYRA_DEFAULT_useDefaultTools } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_agentWorkspaceTools, LYRA_DEFAULT_clear, LYRA_DEFAULT_knowledgeBaseAdminInputLimit, LYRA_DEFAULT_loadMore, LYRA_DEFAULT_otherCategory, LYRA_DEFAULT_viewerSearchMatchCount } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/** One selectable agent tool. `id` is the stable, nonempty selection identity; canonicalization
 *  inspects at most the first 10,000 input positions, omits empty ids, and lets the first valid
 *  admitted occurrence of a repeated id win before grouping, searching, counting, or rendering.
 *  `category` groups the row; tools with no `category` (or an empty one) fall into the trailing
 *  localized "Other" bucket. A literal caller category named "Other" remains a separate ordinary
 *  category. */
export interface ToolSelectDialogTool {
  id: string;
  name: string;
  description?: string;
  category?: string;
  /** Literal icon hint (e.g. an emoji), rendered next to `name` -- same
   *  "opaque string, not a registry lookup" convention as `<lr-tool-call-chip>`'s `icon`. */
  icon?: string;
  /** Individually gates this tool regardless of `useDefaults`/`selectedToolIds` -- e.g. a tool that
   *  requires admin approval before it can ever be enabled. */
  disabled?: boolean;
  /** Supporting text shown under a `disabled` row (e.g. "requires admin approval"). Ignored when `disabled` is falsy. */
  disabledReason?: string;
}

/** Predicate deciding whether `tool` matches a (already-trimmed, already-lowercased) `query`.
 *  Mirrors `<lr-combobox>`'s `OptionFilter` convention -- override `filter` to replace the
 *  built-in case-insensitive name/description substring match entirely. */
export type ToolSelectFilter = (tool: ToolSelectDialogTool, query: string) => boolean;

/** The state carried by `lr-change-request` and the accepted `lr-change` notification. */
export interface ToolSelectionChangeDetail {
  readonly selectedToolIds: readonly string[];
  readonly useDefaults: boolean;
}

/**
 * Reason the dialog was dismissed, forwarded as `lr-close` detail.reason
 * -- mirrors `<lr-dialog>`'s own `DialogCloseReason` shape. `'escape'`/
 * `'backdrop'` come from the dialog's own built-in dismiss triggers (the latter only while
 * `lightDismiss` is enabled); any
 * other string is whatever a caller passes to `close()` directly (e.g. a
 * consumer's own footer Done button).
 */
export type ToolSelectDialogCloseReason = 'escape' | 'backdrop' | 'api' | (string & Record<never, never>);

/** The accepted dismissal reason. */
export interface LyraToolSelectDialogCloseDetail {
  reason: ToolSelectDialogCloseReason;
}

export interface LyraToolSelectDialogEventMap {
  'lr-change-request': CustomEvent<LyraEventDetailSnapshot<ToolSelectionChangeDetail>>;
  'lr-change': CustomEvent<LyraEventDetailSnapshot<ToolSelectionChangeDetail>>;
  'lr-close-request': CustomEvent<{ reason: 'escape' | 'backdrop' }>;
  'lr-close': CustomEvent<LyraToolSelectDialogCloseDetail>;
  blur: FocusEvent;
  focus: FocusEvent;
}

const UNCATEGORIZED = null;
type ToolCategoryKey = string | null;
const MAX_RENDERED_TOOLS = 200;
const MAX_NORMALIZED_TOOL_ENTRIES = 10_000;
const EMPTY_ROWS = Object.freeze([]);

interface CanonicalTool {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly category?: string;
  readonly icon?: string;
  readonly disabled?: boolean;
  readonly disabledReason?: string;
}

function toolCategory(tool: CanonicalTool): ToolCategoryKey {
  return tool.category?.trim() || UNCATEGORIZED;
}

function requiredToolString(record: object, key: string): string | undefined {
  const value = getOwnDataDescriptor(record, key);
  if (
    value === MISSING_OWN_DATA_DESCRIPTOR ||
    value === UNSAFE_OWN_DATA_DESCRIPTOR ||
    typeof value.value !== 'string' ||
    value.value.trim().length === 0
  )
    return undefined;
  return value.value;
}

function optionalToolString(record: object, key: string): string | null | undefined {
  const value = getOwnDataDescriptor(record, key);
  if (value === MISSING_OWN_DATA_DESCRIPTOR) return undefined;
  if (value === UNSAFE_OWN_DATA_DESCRIPTOR || typeof value.value !== 'string') return null;
  return value.value;
}

function optionalToolBoolean(record: object, key: string): boolean | null | undefined {
  const value = getOwnDataDescriptor(record, key);
  if (value === MISSING_OWN_DATA_DESCRIPTOR) return undefined;
  if (value === UNSAFE_OWN_DATA_DESCRIPTOR || typeof value.value !== 'boolean') return null;
  return value.value;
}

function canonicalTool(value: unknown): CanonicalTool | undefined {
  if (!isPlainDataRecord(value)) return undefined;
  const id = requiredToolString(value, 'id');
  const name = requiredToolString(value, 'name');
  const description = optionalToolString(value, 'description');
  const category = optionalToolString(value, 'category');
  const icon = optionalToolString(value, 'icon');
  const disabled = optionalToolBoolean(value, 'disabled');
  const disabledReason = optionalToolString(value, 'disabledReason');
  if (
    id === undefined ||
    name === undefined ||
    description === null ||
    category === null ||
    icon === null ||
    disabled === null ||
    disabledReason === null
  )
    return undefined;
  return Object.freeze({
    id,
    name,
    ...(description === undefined ? {} : { description }),
    ...(category === undefined ? {} : { category }),
    ...(icon === undefined ? {} : { icon }),
    ...(disabled === undefined ? {} : { disabled }),
    ...(disabledReason === undefined ? {} : { disabledReason }),
  });
}

function projectCanonicalTools(input: unknown): readonly CanonicalTool[] {
  return projectFrozenRows(input, canonicalTool, MAX_NORMALIZED_TOOL_ENTRIES, EMPTY_ROWS, tool => tool.id);
}

function projectCanonicalSelectedToolIds(input: unknown): readonly string[] {
  return projectFrozenRows(input, value => typeof value === 'string' && value.trim() ? value : undefined,
    MAX_NORMALIZED_TOOL_ENTRIES, EMPTY_ROWS, id => id);
}

interface ToolGroup {
  category: ToolCategoryKey;
  tools: CanonicalTool[];
}

interface ToolProjection {
  groups: ToolGroup[];
  renderedCount: number;
  totalMatches: number;
  truncated: boolean;
}

/**
 * `<lr-tool-select-dialog>` — a category-grouped, filterable, searchable
 * tool-enablement dialog for picking which agent tools are available in a
 * conversation.
 *
 * This renders its own dialog panel rather than nesting a `<lr-dialog>` in
 * its shadow template. Shared overlay infrastructure coordinates stacking,
 * focus trapping, Escape dismissal, optional backdrop dismissal, and focus
 * return with every other overlay in the same document.
 *
 * `useDefaults` is a single top-level switch: while `true`, every per-tool
 * checkbox below renders disabled (still reflecting whatever `selectedToolIds`
 * holds — a consumer should populate that with its own default tool set
 * whenever `useDefaults` is true) and a hint explains that turning the
 * switch off is how to customize. Turning it off is the "customize"
 * affordance — it's the only thing that both flips `useDefaults` to `false`
 * *and* unlocks the per-tool checkboxes for editing, so there's exactly one
 * control for that transition rather than a separate button duplicating it.
 *
 * There is no built-in footer/close button — like `<lr-dialog>`, dismissal
 * happens via Escape, an opted-in `lightDismiss` backdrop click, or a
 * consumer's own `footer`-slotted action calling `close()`. This also means the search input is the very
 * first focusable element in the panel with no special-casing needed, so
 * it's what receives focus on open (see `updated()`).
 *
 * Matching tools mount in user-driven batches of 200. Matching selected identities reserve batch
 * positions before ordinary input-order matches, so the checked rows behind the controlled
 * `selectedToolIds` summary remain available without first loading every preceding tool. When more
 * matches remain, a localized limit notice and Load more button make the bounded projection
 * explicit and provide a keyboard-reachable continuation; search can independently narrow the
 * catalog. Rows are keyed by tool id and a toggle never removes a shown row. Both canonical
 * projections inspect at most their first 10,000 input positions. Within
 * that prefix, a repeated tool id's first valid admitted occurrence wins; selected ids retain
 * their first nonblank occurrence. Selected ids absent from `tools` remain in that canonical
 * selection and in `lr-change-request` proposals, preserving independently managed selection state.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 * Native/prefixed input, change, invalid, focus and blur events from the composed checkbox and
 * switch controls stop at this dialog's boundary. These controls raise no `lr-change-request` of
 * their own: capturing and bubbling listeners receive only the aggregate proposal above and the search field's
 * relayed `focus`/`blur` events.
 *
 * When opened above a native modal, the dialog remains interactive without moving its host or slots.
 * Closing returns focus to the element that held it when the dialog opened, including an opener
 * the host re-shows only after the close.
 *
 * @customElement lr-tool-select-dialog
 * @slot footer - Optional action buttons (e.g. a "Done" button), rendered in a bottom row.
 * Changes already apply live via `lr-change`, so this is optional.
 * @event lr-change-request - A proposed enabled-tool selection or `useDefaults` toggle.
 * `detail: { selectedToolIds: string[], useDefaults: boolean }`, with `selectedToolIds` from the
 * canonical first-10,000-input-position selection. Cancelable; preventing it preserves both
 * properties, and the built-in checkbox or switch never flips at all -- the proposal is raised
 * before that control writes its `checked` state, so a refused change shows no flip-and-snap-back.
 * @event lr-change - Noncancelable notification after an accepted selection or defaults change.
 * Carries the same complete selection detail as `lr-change-request`.
 * @event lr-close-request - Cancelable before user dismissal; `detail: { reason: 'escape' | 'backdrop' }`.
 * Not fired by `close()` or `hide()`.
 * @event lr-close - `detail: { reason: ToolSelectDialogCloseReason }`. Fired exactly once per dismissal,
 * via Escape, an opted-in backdrop click, or a `close()` call. The name is not dialog-scoped in
 * this library: nesting this dialog inside a consumer's own `<lr-dialog>` means that dialog's
 * `lr-close` listener also observes this event. See `<lr-dialog>`'s own `lr-close` docs for the
 * full list of emitters and the `event.target !== event.currentTarget` guard.
 * @event {FocusEvent} focus - Re-dispatched when the internal search input receives focus.
 * @event {FocusEvent} blur - Re-dispatched when the internal search input loses focus.
 * @csspart backdrop - The full-viewport scrim behind the panel.
 * @csspart panel - The dialog panel itself.
 * @csspart header - The wrapper around the title/subtitle.
 * @csspart title - The dialog's heading.
 * @csspart subtitle - The "Tools enabled: N of M" summary line.
 * @csspart search-row - The wrapper around the search input.
 * @csspart search-input - The filter text input.
 * @csspart defaults-row - The wrapper around the use-defaults switch and its hint.
 * @csspart defaults-toggle - The built-in `<lr-switch>` bound to `useDefaults`.
 * @csspart defaults-hint - The "turn off to customize" hint, shown only while `useDefaults` is true.
 * @csspart body - The keyboard-focusable scrollable wrapper around the grouped tool list.
 * @csspart empty - The "no tools" / "no matches" message.
 * @csspart limit - Localized notice shown while additional matching tools remain unmounted, or when an input limit cut `tools` or `selectedToolIds`.
 * @csspart load-more - Button that mounts the next bounded batch of matching tools.
 * @csspart category - A single category's wrapper (`role="group"`).
 * @csspart category-heading - A category's heading.
 * @csspart category-count - The terse, `aria-hidden` tool count next to a category heading
 * (the heading's accessible name gets the full sentence from an sr-only sibling instead).
 * @csspart category-list - The `<ul>` of tool rows within a category.
 * @csspart tool-row - A single tool's `<li>` row.
 * @csspart tool-checkbox - A row's `<lr-checkbox>`.
 * @csspart tool-name - A row's name text (plus its `icon`, if set).
 * @csspart tool-icon - A row's leading icon glyph, when `icon` is set.
 * @csspart tool-description - A row's optional description text.
 * @csspart tool-disabled-reason - A disabled row's `disabledReason` text, slotted inside
 * `tool-checkbox` (alongside `tool-name`/`tool-description`) so it contributes to the
 * checkbox's accessible description instead of going unannounced.
 * @csspart search-clear - The clear-search button, replacing the native search-cancel glyph the
 *   component resets. Only rendered while the field has text.
 * @csspart footer - The wrapper around the `footer` slot.
 * @cssprop [--lr-tool-select-dialog-overlay-color=var(--lr-color-overlay)] - Backdrop scrim color.
 * @cssprop [--lr-tool-select-dialog-search-min-height=var(--lr-form-control-height)] - Minimum
 *   row height of the search field. Defaults to the shared form-control height, so it lines up with
 *   the application's other controls; point it at another `--lr-form-control-height-*` tier to
 *   pick a different density.
 * @cssprop [--lr-tool-select-dialog-search-font-size=var(--lr-form-control-font-size)] - Text size
 *   of the search field.
 * @cssprop [--lr-tool-select-dialog-search-padding-inline=var(--lr-form-control-padding-inline)] -
 *   Leading gutter of the search field. The trailing gutter is reserved for the overlaid clear
 *   button.
 * @cssprop [--lr-tool-select-dialog-search-padding-block=var(--lr-form-control-padding-block)] -
 *   Block gutter of the search field.
 * @cssprop [--lr-tool-select-dialog-search-radius=var(--lr-form-control-radius)] - Corner radius
 *   of the search field.
 * @cssprop [--lr-tool-select-dialog-body-hover-outline-width=var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))] -
 *   Outline width of the mouse-hover preview on `[part="body"]`.
 * @cssprop [--lr-tool-select-dialog-body-hover-outline-style=solid] - Outline style of the
 *   mouse-hover preview on `[part="body"]`.
 * @cssprop [--lr-tool-select-dialog-body-hover-outline-color=var(--lr-theme-scroll-region-hover-outline-color, var(--lr-color-border))] - Outline
 *   color of the mouse-hover preview on `[part="body"]`. Set to `transparent` to opt out of the
 *   hover treatment entirely.
 * @cssprop [--lr-tool-select-dialog-body-hover-outline-offset=calc(-1 * var(--lr-border-width-thin))] -
 *   Inward offset of the mouse-hover preview on `[part="body"]`, keeping the outline inside its
 *   own scrollport so it is not clipped at the edge.
 * @cssprop --lr-icon-button-bg - Resting background of the icon-only action buttons.
 * @cssprop --lr-icon-button-active-bg - Pressed background of the icon-only action buttons.
 * @cssprop --lr-icon-button-hover-bg - Hover background of the icon-only action buttons.
 * @cssprop --lr-icon-button-border - Resting border of the icon-only action buttons.
 * @cssprop --lr-icon-button-active-border - Pressed border of the icon-only action buttons.
 * @cssprop --lr-icon-button-hover-border - Hover border of the icon-only action buttons.
 * @cssprop --lr-icon-button-color - Resting foreground of the icon-only action buttons.
 * @cssprop --lr-icon-button-active-color - Pressed foreground of the icon-only action buttons.
 * @cssprop --lr-icon-button-hover-color - Hover foreground of the icon-only action buttons.
 * @cssprop --lr-icon-button-radius - Corner radius of the icon-only action buttons.
 * @cssprop --lr-overlay-border - Shared floating-surface edge colour of the panel.
 * @cssprop --lr-overlay-radius - Shared floating-surface corner radius of the panel.
 * @cssprop --lr-overlay-surface - Shared floating-surface fill of the panel.
 * @cssprop [--lr-tool-select-dialog-search-hover-border-color=var(--lr-color-brand)] - Border color of the hovered `[part="search-input"]`.
 * @status stable
 * @since 4.0.0
 */
export class LyraToolSelectDialog extends LyraElement<LyraToolSelectDialogEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentWorkspaceTools: LYRA_DEFAULT_agentWorkspaceTools,
    clear: LYRA_DEFAULT_clear,
    knowledgeBaseAdminInputLimit: LYRA_DEFAULT_knowledgeBaseAdminInputLimit,
    loadMore: LYRA_DEFAULT_loadMore,
    noMatchesQuery: LYRA_DEFAULT_noMatchesQuery,
    otherCategory: LYRA_DEFAULT_otherCategory,
    searchToolsPlaceholder: LYRA_DEFAULT_searchToolsPlaceholder,
    selectTools: LYRA_DEFAULT_selectTools,
    toolCount: LYRA_DEFAULT_toolCount,
    toolSelectCustomizeHint: LYRA_DEFAULT_toolSelectCustomizeHint,
    toolSelectLimit: LYRA_DEFAULT_toolSelectLimit,
    toolSelectNoneAvailable: LYRA_DEFAULT_toolSelectNoneAvailable,
    toolSelectSummary: LYRA_DEFAULT_toolSelectSummary,
    useDefaultTools: LYRA_DEFAULT_useDefaultTools,
    viewerSearchMatchCount: LYRA_DEFAULT_viewerSearchMatchCount,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static {
    installServerControlSupport();
  }
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['tools', 'selectedToolIds']);

  static override styles = [LyraElement.styles, sizes, nativeModalCarrierStyles, styles, srOnly];
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-change-request',
    'lr-change',
  ]);

  private readonly autocorrectHint = new AutocorrectHint(this, '');

  /** Outline level of the title. `none` preserves its text without a heading role. */
  @property({ attribute: 'heading-level', converter: declaredDefaultConverter('2') }) headingLevel: LyraHeadingLevel = '2';

  /** Whether the dialog is open. Set this directly or use `show()`/`hide()`/`close()`. */
  @property({ type: Boolean, reflect: true }) open = false;

  /** Dismisses the dialog on a backdrop click. Opt-in and `false` by default, matching
   *  `<lr-dialog>`, `<lr-drawer>`, and `<lr-lightbox>`. */
  @property({ type: Boolean, attribute: 'light-dismiss' }) lightDismiss = false;

  /** The full set of tools a consumer offers, across all categories. The first 10,000 input
   *  positions are inspected; empty ids are omitted and duplicate ids use a deterministic
   *  first-valid-admitted-occurrence projection. */
  @property({ attribute: false }) tools: readonly ToolSelectDialogTool[] = [];

  /** The currently-enabled tool ids. The first 10,000 input positions form the canonicalization
   *  prefix; empty ids are omitted and duplicates are treated as one selection. Ids absent from
   *  `tools` remain independently selected. */
  @property({ attribute: false }) selectedToolIds: readonly string[] = [];

  /** Whether the conversation is using the default tool set (`true`) or a custom selection (`false`) — see the class doc for the exact interaction with `selectedToolIds`/per-tool editing. */
  @property({ type: Boolean, reflect: true, attribute: 'use-defaults' }) useDefaults = false;

  /** The dialog's visible heading and accessible name. Omission uses the localized default; any
   *  supplied string, including `"Select tools"` or an empty string, remains literal; a blank one
   *  still names the dialog with the localized default. */
  @property({ converter: optionalStringConverter }) label?: string | undefined;

  /** Accessible name for the dialog. A non-empty host `aria-label` takes precedence over a
   *  direct property value; without either, the visible heading names the dialog. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  /** Search placeholder. Omission uses the localized default; supplied text remains literal even
   *  when it matches the former English default or is empty. An empty/whitespace-only placeholder
   *  leaves the field visually empty while its accessible name falls back to the localized default. */
  @property({ attribute: 'search-placeholder', converter: optionalStringConverter }) searchPlaceholder?: string | undefined;
  /** Native editing-assistance and virtual-keyboard hints forwarded to the search input. */
  @property({ converter: declaredDefaultConverter('') }) autocomplete = '';
  @property({ converter: spellcheckConverter }) override spellcheck = true;
  @property({ converter: declaredDefaultConverter('') }) override autocapitalize = '';
  /** Native autocorrection of the search input. Unset (`null`) by default, which leaves it to the
   *  browser and reads back as `true`.
   *  @default true */
  @property()
  override get autocorrect(): boolean { return this.autocorrectHint.enabled; }
  override set autocorrect(next: boolean | 'on' | 'off' | null) { this.autocorrectHint.set(next); }
  /** @deprecated Use the boolean `autocorrect` property. The `autocorrect` attribute is unchanged. */
  @property({ attribute: false })
  get autoCorrect(): string { return this.autocorrectHint.text; }
  set autoCorrect(next: string) {
    warnDeprecatedUsage(this, 'property', 'autoCorrect', 'autocorrect');
    this.autocorrectHint.set(next);
  }
  @property({ attribute: 'inputmode', converter: declaredDefaultConverter('') }) override inputMode = '';
  @property({ attribute: 'enterkeyhint', converter: declaredDefaultConverter('') }) override enterKeyHint = '';

  /** Overrides the built-in case-insensitive name/description substring match. */
  @property({ attribute: false }) filter: ToolSelectFilter | null = null;

  @state() private query = '';
  @state() private renderedToolLimit = MAX_RENDERED_TOOLS;

  private readonly slotPresence = new SlotPresenceController(this);

  private readonly nativeModal = new NativeModalCarrier(this, {
    onCancel: () => {
      if (!this.open || !this.overlay?.isTopmost()) return;
      this.requestClose('escape');
    },
    onUnexpectedClose: () => {
      if (!this.open) return;
      this.nativeModal.hide();
      this.close('api');
    },
  });
  private readonly modalSurface = new ModalSurfaceController(this, this.nativeModal);
  private overlay?: OverlayHandle;
  private hasOpened = false;
  private canonicalToolsCache?: readonly CanonicalTool[];
  private canonicalToolsSource?: readonly ToolSelectDialogTool[];
  private canonicalSelectedToolIdsCache?: readonly string[];
  private canonicalSelectedToolIdsSource?: readonly string[];
  private readonly titleId = nextId('tool-select-dialog-title');
  // Stable per-category heading ids, keyed by category name (or the null
  // uncategorized sentinel) -- generated once (not regenerated every
  // render/keystroke) so a category's
  // aria-labelledby target keeps the same id across re-renders.
  private readonly categoryIds = new Map<ToolCategoryKey, string>();
  /** Shown rows for the current catalog, query, and filter, kept across selection changes. */
  private renderedWindow?: {
    readonly tools: readonly CanonicalTool[];
    readonly query: string;
    readonly filter: ToolSelectFilter | null;
    readonly ids: ReadonlySet<string>;
  };

  constructor() {
    super();
    trackScrollRegions(this, () => {
      const body = this.open ? this.renderRoot.querySelector<HTMLElement>('[part="body"]') : null;
      if (!body) return [];
      return [{
        el: body,
        name: resolveAccessibleName(this, this.accessibleLabel, this.label, this.localize('selectTools')),
      }];
    });
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.open) this.hasOpened = true;
    if (changed.has('tools')) {
      this.canonicalToolsCache = undefined;
      this.renderedToolLimit = MAX_RENDERED_TOOLS;
      if (this.categoryIds.size > 0) {
        const categories = new Set(this.canonicalTools.map(toolCategory));
        for (const category of this.categoryIds.keys()) if (!categories.has(category)) this.categoryIds.delete(category);
      }
    }
    if (changed.has('selectedToolIds')) {
      this.canonicalSelectedToolIdsCache = undefined;
      this.canonicalSelectedToolIdsSource = undefined;
    }
    if (changed.has('open')) {
      this.loadMoreGeneration++;
      if (this.open) {
        this.query = '';
        this.renderedToolLimit = MAX_RENDERED_TOOLS;
        this.renderedWindow = undefined;
        this.searchAnnouncer.cancel();
        this.lastSearchAnnouncement = undefined;
        this.modalSurface.open(() => this.activateOverlay());
      } else {
        const hadOverlay = this.overlay !== undefined;
        this.modalSurface.close(hadOverlay, () => {
          this.overlay?.deactivate();
          this.overlay = undefined;
        }, () => !this.open);
        this.query = '';
        this.renderedToolLimit = MAX_RENDERED_TOOLS;
        this.searchAnnouncer.cancel();
        this.lastSearchAnnouncement = undefined;
      }
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('open') && this.open) {
      const { q, total } = this.filteredGroups();
      this.lastSearchAnnouncement = { q, count: total };
      this.modalSurface.show();
      this.overlay?.focusInitial();
    } else if (changed.has('query') && changed.get('query') !== undefined && this.open) {
      const { q, total } = this.filteredGroups();
      const previous = this.lastSearchAnnouncement;
      if (!previous || previous.q !== q || previous.count !== total) {
        this.lastSearchAnnouncement = { q, count: total };
        this.searchAnnouncer.announce(this.localize('viewerSearchMatchCount', undefined, {
          count: this.formatLocaleNumber(total),
          pluralCount: total,
        }));
      }
    } else if (!this.open) {
      this.searchAnnouncer.cancel();
    } else if (
      (changed.has('tools') || changed.has('filter')) &&
      this.lastSearchAnnouncement?.q === '' &&
      !this.searchAnnouncer.isPending &&
      this.filteredGroups().q === ''
    ) {
      this.lastSearchAnnouncement = { q: '', count: this.filteredGroups().total };
    }
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
    this.searchAnnouncer.setTimerHost(this.ownerDocument.defaultView ?? undefined);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.searchAnnouncer.setTimerHost(this.ownerDocument.defaultView ?? undefined);
    this.modalSurface.reconnect({
      isOpen: () => this.open,
      overlay: () => this.overlay,
      activate: () => this.activateOverlay(),
    });
  }

  override disconnectedCallback(): void {
    this.loadMoreGeneration++;
    this.searchAnnouncer.setTimerHost(undefined);
    super.disconnectedCallback();
    this.modalSurface.disconnect();
    this.overlay?.suspend();
  }

  private activateOverlay(): void {
    if (this.overlay?.isActive()) {
      this.overlay.resume();
      return;
    }
    this.overlay = activateOverlay({
      host: this,
      panel: () => this.shadowRoot?.querySelector<HTMLElement>('[part="panel"]') ?? null,
      onEscape: () => this.requestClose('escape'),
      onBackdrop: () => {
        if (this.lightDismiss) this.requestClose('backdrop');
      },
      lockScroll: true,
      suspendWhenUnrendered: true,
    });
  }

  /**
   * Close the dialog and return focus to whatever had it before the dialog
   * opened. `reason` is forwarded as `lr-close` detail.reason — built-in
   * triggers pass `'escape'`/`'backdrop'` (the latter only when `lightDismiss` is enabled); a
   * consumer's own close affordance (e.g. a footer Done button) should call this directly with its own
   * reason string, so every dismissal path funnels through the same event
   * instead of the consumer having to also toggle `open` itself.
   */
  close(reason: ToolSelectDialogCloseReason = 'api'): void {
    if (!this.open) return;
    this.open = false;
    this.emit('lr-close', { reason });
  }

  /** Opens the dialog. No-op when already open. */
  show(): void {
    if (this.open) return;
    this.open = true;
  }

  /** Closes the dialog through the same reasoned lifecycle as `close()`. */
  hide(reason: ToolSelectDialogCloseReason = 'api'): void {
    this.close(reason);
  }

  private requestClose(reason: 'escape' | 'backdrop'): void {
    requestThenCommit({
      requestDetail: { reason },
      emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-close-request', detail, init),
      commit: () => this.close(reason),
    });
  }

  private onBackdropClick = (): void => {
    this.overlay?.dismissBackdrop();
  };

  private changeRequestPending = false;

  private requestChange(next: ToolSelectionChangeDetail): boolean {
    if (this.changeRequestPending) return false;
    const selected = this.selectedToolIds;
    const defaults = this.useDefaults;
    const tools = this.tools;
    this.changeRequestPending = true;
    try {
      const event = this.emit(
        'lr-change-request',
        { selectedToolIds: [...next.selectedToolIds], useDefaults: next.useDefaults },
        { cancelable: true },
      );
      // A listener may replace the catalog or selection synchronously. Its accepted state owns
      // the next render; do not overwrite it with the proposal computed from the previous state.
      return !event.defaultPrevented && this.selectedToolIds === selected &&
        this.useDefaults === defaults && this.tools === tools;
    } finally {
      this.changeRequestPending = false;
    }
  }

  private onSearchInput = (e: Event): void => {
    this.query = (e.target as HTMLInputElement).value;
    this.renderedToolLimit = MAX_RENDERED_TOOLS;
    e.stopPropagation();
  };
  private onSearchFocus = (event: FocusEvent): void => { relayNativeEvent(this, event); };
  private onSearchBlur = (event: FocusEvent): void => { relayNativeEvent(this, event); };

  // The native `::-webkit-search-cancel-button` reset below removes the browser's own clear
  // affordance with no replacement -- this button, and the search input's refocus afterward,
  // restore a real one-click way to reset the filter.
  private onClearSearch = (): void => {
    this.query = '';
    this.renderedToolLimit = MAX_RENDERED_TOOLS;
    this.renderRoot.querySelector<HTMLInputElement>('[part="search-input"]')?.focus();
  };

  private stopNestedControlEvent = (event: Event): void => {
    event.stopPropagation();
  };

  /** @internal The built-in switch and checkboxes ask here before they write `checked`, so the
   *  dialog raises the only request and a refused control never moves at all. */
  [REQUEST_OWNED_CHANGE](control: Element, proposed: unknown): boolean | undefined {
    const checked = proposed === true;
    if (control.matches('[part="defaults-toggle"]')) return this.requestDefaults(checked);
    if (!control.matches('[part="tool-checkbox"]')) return undefined;
    const id = (control as HTMLElement & { value: string }).value;
    const tool = this.canonicalTools.find((candidate) => candidate.id === id);
    return tool !== undefined && this.requestTool(tool, checked);
  }

  /** Answers a request event of the switch, for a control that does not ask the dialog first. */
  private onDefaultsToggleRequest = (e: CustomEvent<{ checked: boolean }>): void => {
    e.stopPropagation();
    if (!this.requestDefaults(e.detail.checked)) e.preventDefault();
  };

  private requestDefaults(checked: boolean): boolean {
    const next: ToolSelectionChangeDetail = {
      selectedToolIds: this.canonicalSelectedToolIds,
      useDefaults: checked,
    };
    if (!this.requestChange(next)) return false;
    this.useDefaults = next.useDefaults;
    this.emit('lr-change', next);
    return true;
  }

  /** Same request/veto path as {@link onDefaultsToggleRequest}, for one tool row's checkbox. */
  private onToolToggleRequest(tool: CanonicalTool, e: CustomEvent<{ checked: boolean }>): void {
    e.stopPropagation();
    if (!this.requestTool(tool, e.detail.checked)) e.preventDefault();
  }

  private requestTool(tool: CanonicalTool, checked: boolean): boolean {
    // Defensive: a row in either state renders its checkbox `disabled`, which asks nothing at all.
    // Until the next render the rows belong to a catalog that `tools` has already replaced.
    if (tool.disabled || this.useDefaults || this.canonicalToolsSource !== this.tools) return false;
    const selected = this.canonicalSelectedToolIds;
    const index = selected.indexOf(tool.id);
    // A change detail is itself an immutable, bounded public collection. Keep the existing
    // canonical order and reserve the final slot for a just-enabled tool, rather than briefly
    // building an over-limit selection that the event snapshot must reject. Unknown ids are
    // ordinary canonical entries here: they are independently managed state, not invalid tools.
    const selectedToolIds = checked
      ? index >= 0
        ? selected
        : [...selected.slice(0, MAX_NORMALIZED_TOOL_ENTRIES - 1), tool.id]
      : index < 0
        ? selected
        : [...selected.slice(0, index), ...selected.slice(index + 1)];
    const next: ToolSelectionChangeDetail = {
      selectedToolIds,
      useDefaults: this.useDefaults,
    };
    if (!this.requestChange(next)) return false;
    this.selectedToolIds = next.selectedToolIds;
    // A listener can synchronously trigger another checkbox change before the scheduled
    // `willUpdate()` invalidates this cache. Keep that same-turn read aligned with the just
    // accepted, already-bounded proposal so the second toggle extends rather than replaces it.
    this.canonicalSelectedToolIdsCache = next.selectedToolIds;
    this.canonicalSelectedToolIdsSource = this.selectedToolIds;
    this.emit('lr-change', next);
    return true;
  }

  private categoryId(category: ToolCategoryKey): string {
    let id = this.categoryIds.get(category);
    if (!id) {
      id = nextId('tool-select-dialog-category');
      this.categoryIds.set(category, id);
    }
    return id;
  }

  private get canonicalTools(): readonly CanonicalTool[] {
    if (!this.canonicalToolsCache) {
      this.canonicalToolsSource = this.tools;
      this.canonicalToolsCache = projectCanonicalTools(this.canonicalToolsSource);
    }
    return this.canonicalToolsCache;
  }

  private get canonicalSelectedToolIds(): readonly string[] {
    const source = this.selectedToolIds;
    if (
      this.canonicalSelectedToolIdsCache === undefined ||
      this.canonicalSelectedToolIdsSource !== source
    ) {
      this.canonicalSelectedToolIdsCache = projectCanonicalSelectedToolIds(source);
      this.canonicalSelectedToolIdsSource = source;
    }
    return this.canonicalSelectedToolIdsCache;
  }

  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly searchAnnouncer = new Announcer({
    onFlush: (text) => { this.announcements.announcePolite(text); },
  });
  private lastSearchAnnouncement?: { readonly q: string; readonly count: number };
  private readonly searchNames = createHaystackMemo<CanonicalTool>((tool, locale) => foldSearchText(tool.name, locale));
  private readonly searchDescriptions = createHaystackMemo<CanonicalTool>((tool, locale) => foldSearchText(tool.description ?? '', locale));
  private filteredCache?: {
    tools: readonly CanonicalTool[];
    locale: string;
    q: string;
    filter: ToolSelectFilter | null;
    groups: ToolGroup[];
    total: number;
  };

  private filteredGroups() {
    const tools = this.canonicalTools;
    const locale = this.effectiveLocale;
    const filter = typeof this.filter === 'function' ? this.filter : null;
    const q = filter ? this.query.trim().toLocaleLowerCase(resolveIntlLocale(locale)) : prepareNeedle(this.query, locale);
    const cached = this.filteredCache;
    if (cached && cached.tools === tools && cached.q === q && cached.locale === locale && cached.filter === filter) return cached;
    const order: ToolCategoryKey[] = [];
    const byCategory = new Map<ToolCategoryKey, CanonicalTool[]>();
    const names = q && !filter ? this.searchNames(tools, locale) : [];
    const descriptions = q && !filter ? this.searchDescriptions(tools, locale) : [];
    for (const [index, tool] of tools.entries()) {
      const category = toolCategory(tool);
      let bucket = byCategory.get(category);
      if (!bucket) {
        bucket = [];
        byCategory.set(category, bucket);
        if (category !== UNCATEGORIZED) order.push(category);
      }
      if (q && filter) {
        try {
          if (!filter(tool, q)) continue;
        } catch {
          continue;
        }
      } else if (q && !names[index]!.includes(q) && !descriptions[index]!.includes(q)) {
        continue;
      }
      bucket.push(tool);
    }
    if (byCategory.has(UNCATEGORIZED)) order.push(UNCATEGORIZED);
    const matchingGroups = order.map(category => ({ category, tools: byCategory.get(category)! })).filter(group => group.tools.length > 0);
    const totalMatches = matchingGroups.reduce((total, group) => total + group.tools.length, 0);
    return this.filteredCache = { tools, locale, q, filter, groups: matchingGroups, total: totalMatches };
  }

  private selectionSummaryCache?: {
    readonly tools: readonly CanonicalTool[];
    readonly selectedToolIds: readonly string[];
    readonly selectedIds: ReadonlySet<string>;
    readonly selectedCount: number;
  };

  private selectionSummary(): {
    readonly selectedIds: ReadonlySet<string>;
    readonly selectedCount: number;
  } {
    const tools = this.canonicalTools;
    const selectedToolIds = this.canonicalSelectedToolIds;
    const cached = this.selectionSummaryCache;
    if (cached && cached.tools === tools && cached.selectedToolIds === selectedToolIds) return cached;
    const selectedIds = new Set(selectedToolIds);
    let selectedCount = 0;
    for (const tool of tools) {
      if (selectedIds.has(tool.id)) selectedCount += 1;
    }
    const summary = { tools, selectedToolIds, selectedIds, selectedCount };
    this.selectionSummaryCache = summary;
    return summary;
  }

  private projectTools(selectedIds: ReadonlySet<string>): ToolProjection {
    const { groups: matchingGroups, total: totalMatches, q, filter } = this.filteredGroups();
    const chosenIds = new Set<string>();
    const previous = this.renderedWindow;
    const kept = previous &&
      previous.tools === this.canonicalTools &&
      previous.query === q &&
      previous.filter === filter
      ? previous.ids
      : null;
    if (kept) {
      for (const group of matchingGroups) {
        for (const tool of group.tools) {
          if (chosenIds.size >= this.renderedToolLimit) break;
          if (kept.has(tool.id)) chosenIds.add(tool.id);
        }
        if (chosenIds.size >= this.renderedToolLimit) break;
      }
    }
    for (const group of matchingGroups) {
      for (const tool of group.tools) {
        if (chosenIds.size >= this.renderedToolLimit) break;
        if (selectedIds.has(tool.id)) chosenIds.add(tool.id);
      }
      if (chosenIds.size >= this.renderedToolLimit) break;
    }
    for (const group of matchingGroups) {
      for (const tool of group.tools) {
        if (chosenIds.size >= this.renderedToolLimit) break;
        chosenIds.add(tool.id);
      }
      if (chosenIds.size >= this.renderedToolLimit) break;
    }
    this.renderedWindow = { tools: this.canonicalTools, query: q, filter, ids: chosenIds };
    const groups = matchingGroups
      .map((group) => ({ category: group.category, tools: group.tools.filter((tool) => chosenIds.has(tool.id)) }))
      .filter((group) => group.tools.length > 0);
    const renderedCount = chosenIds.size;
    return {
      groups,
      renderedCount,
      totalMatches,
      truncated: renderedCount < totalMatches,
    };
  }

  private loadMoreGeneration = 0;
  private readonly loadMoreFocusPassKey = {};

  private onLoadMore = (): void => {
    const generation = ++this.loadMoreGeneration;
    this.renderedToolLimit += MAX_RENDERED_TOOLS;
    void this.updateComplete.then(() => {
      if (generation !== this.loadMoreGeneration || !this.isConnected || !this.open) return;
      const loadMore = this.renderRoot.querySelector<HTMLElement>('[part="load-more"]');
      if (loadMore) {
        loadMore.focus();
        return;
      }
      const body = this.renderRoot.querySelector<HTMLElement>('[part="body"][tabindex="0"]');
      if (body) {
        body.focus();
        return;
      }
      const panel = this.renderRoot.querySelector<HTMLElement>('[part="panel"]');
      if (!panel) return;
      panel.focus();
      // ScrollRegionController assigns `tabindex="0"` asynchronously in the shared layout pass (or
      // after a ResizeObserver frame). Promote panel fallback focus onto the scrollable body once
      // that attribute lands, unless focus moved elsewhere or the catalog/dialog state changed.
      const doc = this.ownerDocument;
      const promoteIfReady = (): boolean => {
        if (generation !== this.loadMoreGeneration || !this.isConnected || !this.open || this.ownerDocument !== doc) {
          return true;
        }
        if (this.shadowRoot?.activeElement !== panel) return true;
        const focusableBody = this.renderRoot.querySelector<HTMLElement>('[part="body"][tabindex="0"]');
        if (!focusableBody) return false;
        focusableBody.focus();
        return true;
      };
      requestLayoutPass(doc, this.loadMoreFocusPassKey, () => () => {
        if (!promoteIfReady()) {
          scheduleFrameOrHidden(doc, () => {
            promoteIfReady();
          });
        }
      });
    });
  };

  private renderTool(tool: CanonicalTool, selectedIds: ReadonlySet<string>): TemplateResult {
    const rowDisabled = Boolean(tool.disabled) || this.useDefaults;
    return html`
      <li part="tool-row" ?data-disabled=${rowDisabled}>
        <lr-checkbox .strings=${this.strings}
          part="tool-checkbox"
          value=${tool.id}
          .checked=${live(selectedIds.has(tool.id))}
          ?disabled=${rowDisabled}
          @input=${this.stopNestedControlEvent}
          @lr-input=${this.stopNestedControlEvent}
          @change=${this.stopNestedControlEvent}
          @lr-change=${this.stopNestedControlEvent}
          @lr-invalid=${this.stopNestedControlEvent}
          @focus=${this.stopNestedControlEvent}
          @blur=${this.stopNestedControlEvent}
          @lr-change-request=${(e: CustomEvent<{ checked: boolean }>) =>
            this.onToolToggleRequest(tool, e)}
        >
          <span part="tool-name">
            ${tool.icon ? html`<span part="tool-icon" aria-hidden="true">${tool.icon}</span>` : nothing}${tool.name}
          </span>
          ${tool.description ? html`<span slot="hint" part="tool-description">${tool.description}</span>` : nothing}
          ${tool.disabled && tool.disabledReason
            ? html`<span slot="hint" part="tool-disabled-reason">${tool.disabledReason}</span>`
            : nothing}
        </lr-checkbox>
      </li>
    `;
  }

  private renderCategory(
    group: ToolGroup,
    selectedIds: ReadonlySet<string>,
    number: Intl.NumberFormat,
  ): TemplateResult {
    const level = resolveHeadingLevel(this.headingLevel, '2');
    const headingId = this.categoryId(group.category);
    const formattedCount = number.format(group.tools.length);
    return html`
      <div part="category" role="group" aria-labelledby=${headingId}>
        <div role=${level ? 'heading' : nothing} aria-level=${level ? Math.min(6, Number(level) + 1) : nothing} part="category-heading" id=${headingId}>
          ${group.category === UNCATEGORIZED ? this.localize('otherCategory') : group.category}<span
            part="category-count"
            aria-hidden="true"
            >${formattedCount}</span
          ><span class="sr-only"
            >${this.localize('toolCount', undefined, {
              count: formattedCount,
              pluralCount: group.tools.length,
            })}</span
          >
        </div>
        <ul part="category-list">
          ${repeat(group.tools, (tool) => tool.id, (tool) => this.renderTool(tool, selectedIds))}
        </ul>
      </div>
    `;
  }

  override render(): TemplateResult {
    if (!this.open && !this.hasOpened) return html``;
    const level = resolveHeadingLevel(this.headingLevel, '2');
    const tools = this.canonicalTools;
    const { selectedIds, selectedCount } = this.selectionSummary();
    const projection = this.projectTools(selectedIds);
    const groups = projection.groups;
    const hasTools = tools.length > 0;
    const label = this.label == null ? this.localize('selectTools') : this.label;
    const searchPlaceholder = this.searchPlaceholder == null
      ? this.localize('searchToolsPlaceholder')
      : this.searchPlaceholder;
    const searchAccessibleName = searchPlaceholder.trim().length > 0
      ? searchPlaceholder
      : this.localize('searchToolsPlaceholder');
    const number = getPlainNumberFormat(this.effectiveLocale);
    const hostLabel = this.getAttribute('aria-label');
    const explicitLabel = hostLabel?.trim()
      ? hostLabel
      : typeof this.accessibleLabel === 'string' && this.accessibleLabel.trim()
        ? this.accessibleLabel
        : null;
    // A blank heading still names the dialog, as a blank placeholder names the search field.
    const panelLabel = explicitLabel ?? (label.trim().length > 0 ? null : this.localize('selectTools'));
    const panelSemantics = this.nativeModal.panelSemantics(this.open, panelLabel, this.titleId);
    return this.nativeModal.render(html`
      <div part="backdrop" @click=${this.onBackdropClick}></div>
      <div
        part="panel"
        data-lr-glass-surface
        role=${panelSemantics.role}
        aria-modal=${panelSemantics.modal}
        aria-label=${panelSemantics.label}
        aria-labelledby=${panelSemantics.labelledBy}
        tabindex="-1"
      >
        <div part="header">
          <div role=${level && label.trim() ? 'heading' : nothing} aria-level=${label.trim() ? level ?? nothing : nothing} part="title" id=${this.titleId} ?hidden=${label.trim().length === 0}>${label}</div>
          <p
            part="subtitle"
            ?hidden=${!hasTools}
            >${this.localize('toolSelectSummary', undefined, {
              selected: number.format(selectedCount),
              total: number.format(tools.length),
            })}</p
          >
        </div>
        <div part="search-row">
          <input
            part="search-input"
            type="search"
            .value=${live(this.query)}
            placeholder=${searchPlaceholder}
            aria-label=${searchAccessibleName}
            autocomplete=${this.autocomplete || nothing}
            .spellcheck=${this.spellcheck}
            autocapitalize=${this.autocapitalize || nothing}
            autocorrect=${this.autocorrectHint.text || nothing}
            inputmode=${this.inputMode || nothing}
            enterkeyhint=${this.enterKeyHint || nothing}
            @input=${this.onSearchInput}
            @focus=${this.onSearchFocus}
            @blur=${this.onSearchBlur}
          />
          ${this.query
            ? html`<button
                part="search-clear"
                type="button"
                aria-label=${this.localize('clear')}
                @click=${this.onClearSearch}
              >
                <span aria-hidden="true" inert>${closeIcon()}</span>
              </button>`
            : nothing}
        </div>
        <div part="defaults-row">
          <lr-switch
            part="defaults-toggle"
            .strings=${this.strings}
            .checked=${live(this.useDefaults)}
            @input=${this.stopNestedControlEvent}
            @lr-input=${this.stopNestedControlEvent}
            @change=${this.stopNestedControlEvent}
            @lr-change=${this.stopNestedControlEvent}
            @lr-invalid=${this.stopNestedControlEvent}
            @focus=${this.stopNestedControlEvent}
            @blur=${this.stopNestedControlEvent}
            @lr-change-request=${this.onDefaultsToggleRequest}
          >
            ${this.localize('useDefaultTools')}
          </lr-switch>
          ${this.useDefaults
            ? html`<p part="defaults-hint">${this.localize('toolSelectCustomizeHint')}</p>`
            : nothing}
        </div>
        <div part="body">
          ${groups.length === 0
            ? html`<p part="empty">
                ${hasTools
                  ? this.localize('noMatchesQuery', undefined, { query: this.query })
                  : this.localize('toolSelectNoneAvailable')}
              </p>`
            : repeat(groups, (group) => group.category, (group) => this.renderCategory(group, selectedIds, number))}
          ${projection.truncated
            ? html`<div part="limit">
                <span>${this.localize('toolSelectLimit', undefined, {
                  count: number.format(projection.renderedCount),
                })}</span>
                <button part="load-more" type="button" @click=${this.onLoadMore}>
                  ${this.localize('loadMore')}
                </button>
              </div>`
            : nothing}
          ${renderInputLimit(this, ['tools', 'selectedToolIds'], (property) =>
            this.localize(property === 'tools' ? 'agentWorkspaceTools' : 'selectTools'))}
        </div>
        <div part="footer" ?hidden=${!this.slotPresence.has('footer')}>
          <slot name="footer"></slot>
        </div>
        ${this.nativeModal.renderHelperSlot()}
      </div>
    `, { label: panelLabel, labelledBy: panelLabel === null ? this.titleId : null });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-tool-select-dialog': LyraToolSelectDialog;
  }
}

import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { placedAttribute } from '../../../internal/placed-attribute.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { activeFocusFromHost, captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { observeAdornments, scheduleAdornmentInsetPass } from '../../../internal/adornment-insets.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { composedContains } from '../../../internal/composed-tree.js';
import {
  blankNumberConverter,
  literalSetConverter,
  declaredDefaultConverter,
} from '../../../internal/converters.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { isElementNode, isHtmlElement } from '../../../internal/dom-guards.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import {
  FormAssociated,
  isBarredFromValidation,
  isLiveDisabled,
  type FormSubmissionValue,
  type FormValueAdapter,
} from '../../../internal/form-associated.js';
import {
  formControlSupportingState,
  renderFormControlHintError,
} from '../../../internal/form-control-template.js';
import { createInputMemo } from '../../../internal/input-memo.js';
import { formatPlainList } from '../../../internal/intl-cache.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { noteWrite } from '../../../internal/early-property-writes.js';
import {
  acquireNativeControlDescription,
  type NativeControlDescriptionLease,
} from '../../../internal/native-control-description.js';
import {
  dispatchNativeEvent,
  dispatchNativeInputEvent,
  relayNativeEvent,
} from '../../../internal/native-event-relay.js';
import { finiteCount } from '../../../internal/numbers.js';
import { activateOverlay, type OverlayHandle } from '../../../internal/overlay-manager.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import {
  deferredPlaceReady,
  waitForDeferredPlacement,
  type DeferredOperationHandle,
} from '../../../internal/anchored-overlay-runtime.js';
import { PopupController, emitPopupEvent } from '../../../internal/popup-controller.js';
import { rtlAwarePlacement } from '../../../internal/rtl.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import {
  appearanceConverter,
  labelDisplayConverter,
  labelPlacementConverter,
  requiredSizeConverter,
  type LyraAppearance,
  type LyraLabelDisplay,
  type LyraLabelPlacement,
  type LyraSize,
} from '../../../internal/variants.js';
import { currentValidityValidator, type LyraFormValidator } from '../form-validator.js';
import {
  EMPTY_TREE_SELECT_INDEX,
  EMPTY_TREE_SELECT_VALUES,
  LYRA_TREE_SELECT_CASCADE_VALUES,
  computeTreeSelectCheckStates,
  isNodeSelectable,
  normalizeTreeSelectNodes,
  normalizeTreeSelectValues,
  projectVisibleRows,
  readTreeSelectSelection,
  toggleTreeSelectNode,
  type LyraTreeSelectBranchDetail,
  type LyraTreeSelectCascade,
  type LyraTreeSelectChildLoader,
  type LyraTreeSelectEventMap,
  type LyraTreeSelectNode,
  type LyraTreeSelectValueDetail,
  type NormalizedTreeSelectNode,
  type TreeSelectIndex,
  type VisibleTreeSelectRow,
} from './tree-select-model.js';
import { renderItemLimit } from '../../../internal/item-limit-notice.js';
import {
  TREE_SELECT_ADORNMENT_INSET_CONFIG,
  TreeSelectLazyLoader,
  commitTreeSelectFormValue,
  handleTreeSelectKeyDown,
  restoreTreeSelectMultipleState,
  revealTreeSelectActiveRow,
} from './tree-select-overlay.js';
import {
  renderTreeSelectClearButton,
  renderTreeSelectPopup,
  renderTreeSelectTags,
  renderTreeSelectTrigger,
  type TreeSelectTagEntry,
} from './tree-select-render.js';
import { styles } from './tree-select.styles.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_selectSelectedOverflow, LYRA_DEFAULT_selectValueMissing, LYRA_DEFAULT_treeSelectLoadChildrenError, LYRA_DEFAULT_treeSelectSearchLabel, LYRA_DEFAULT_treeSelectSearchPlaceholder, LYRA_DEFAULT_treeSelectSelectionCleared, LYRA_DEFAULT_treeSelectTreeLabel } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_noMatches, LYRA_DEFAULT_removeWithContext, LYRA_DEFAULT_retry, LYRA_DEFAULT_select, LYRA_DEFAULT_treeLimit, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type {
  LyraTreeSelectBranchDetail,
  LyraTreeSelectCascade,
  LyraTreeSelectChildLoader,
  LyraTreeSelectEventMap,
  LyraTreeSelectNode,
  LyraTreeSelectValueDetail,
};
export { LYRA_TREE_SELECT_CASCADE_VALUES };

const TREE_SELECT_CASCADE = literalSetConverter<LyraTreeSelectCascade>(
  LYRA_TREE_SELECT_CASCADE_VALUES,
  'none',
);
const TREE_SELECT_APPEARANCE = appearanceConverter('outlined');

const NO_ROWS: { readonly rows: readonly VisibleTreeSelectRow[] } = { rows: [] };
const NO_CHECK_STATES: ReturnType<typeof computeTreeSelectCheckStates> = new Map();

class LyraTreeSelectBase extends LyraElement<LyraTreeSelectEventMap> {}

const treeSelectFormValueAdapter: FormValueAdapter<string | string[]> = {
  empty: '',
  // The control commits `values` itself, see `commitFormValue()`.
  toFormValue: () => null,
  // The attribute can name one value only.
  toAttribute: (value) => (typeof value === 'string' ? value : value.length === 1 ? value[0]! : null),
};

/**
 * `<lr-tree-select>` — a form-associated hierarchical tree selector supporting single and
 * multiple selection, optional descendant/ancestor cascade with tri-state checks, leaf-only
 * selection, ancestor-preserving search filtering, async lazy branch loading, and full WAI-ARIA
 * combobox + tree keyboard navigation.
 *
 * @customElement lr-tree-select
 * @summary Hierarchical form-associated tree selector with search, cascade, and lazy loading.
 * @slot label - Custom label content.
 * @slot hint - Supporting hint text.
 * @slot error - Custom validation error content.
 * @slot error-text - Deprecated. Use the `error` slot, which is shown instead when both have content.
 * @slot start - Decorative adornment at the inline-start of the trigger.
 * @slot end - Decorative adornment at the inline-end of the trigger, before the expand icon.
 * @event lr-input - Fired on user selection changes with `{ value, values }`.
 * @event lr-change - Fired after `lr-input` on user selection changes with `{ value, values }`.
 * @event lr-clear - Fired after the clear button empties the selection.
 * @event lr-show - Cancelable event fired before the popup opens.
 * @event lr-hide - Fired before the popup closes. Cancelable, except when disabling, `readonly`, removal
 *   or a popup that could not be placed forces the close.
 * @event lr-after-show - Fired once the popup has opened and positioned.
 * @event lr-after-hide - Fired once the popup has closed. Not fired after removal.
 * @event lr-expand - Fired when a branch node expands with `{ id, node }`.
 * @event lr-collapse - Fired when a branch node collapses with `{ id, node }`.
 * @event lr-invalid - Cancelable event fired when constraint validation fails.
 * @event input - Native `input` event dispatched on user selection changes.
 * @event change - Native `change` event dispatched on user selection changes.
 * @event focus - Re-dispatched from the trigger button.
 * @event blur - Re-dispatched from the trigger button.
 * @cssstate disabled - Matches while disabled directly or via an ancestor `<fieldset disabled>`.
 * @cssstate required - Matches while `required` is set.
 * @cssstate optional - Matches while `required` is not set.
 * @cssstate valid - Matches while constraint validation succeeds.
 * @cssstate invalid - Matches while constraint validation fails.
 * @cssstate user-valid - Matches `valid` after user interaction.
 * @cssstate user-invalid - Matches `invalid` after user interaction.
 * @cssstate blank - Matches while nothing is selected.
 * @csspart form-control - Outer wrapper containing label, field control, popup, error, and hint.
 * @csspart form-control-label - The `<label>` element associated with the trigger.
 * @csspart label - Alias token on the `<label>` element.
 * @csspart trigger - The combobox trigger button.
 * @csspart display-input - Selected label or placeholder text inside the trigger.
 * @csspart start - Inert wrapper around the `start` slot.
 * @csspart end - Inert wrapper around the `end` slot.
 * @csspart expand-icon - Dropdown chevron indicator.
 * @csspart tags - Multi-select chip container overlaid on the trigger.
 * @csspart tag - A multi-select value chip (and overflow chip).
 * @csspart tag-label - Ellipsis-safe label wrapper inside a chip.
 * @csspart tag-remove - Remove button inside a chip.
 * @csspart tag-overflow - The `+N more` overflow chip.
 * @csspart clear-button - Button that clears the current selection.
 * @csspart popup - Positioned floating popup surface.
 * @csspart search - Search bar wrapper when `searchable` is set.
 * @csspart search-input - Native search `<input>` inside the popup.
 * @csspart search-clear - Button that clears the active search query.
 * @csspart load-error - Visible error banner when lazy child loading fails.
 * @csspart retry-button - Button that retries a failed lazy branch load.
 * @csspart tree - The `role="tree"` scroll container.
 * @csspart node - One `role="treeitem"` row.
 * @csspart toggle - Clickable disclosure chevron container on branch nodes.
 * @csspart checkbox - Decorative checkbox box in `multiple` mode.
 * @csspart node-label - Primary text of a tree node.
 * @csspart node-description - Optional secondary description of a tree node.
 * @csspart empty - Empty or no-matches state inside the tree container.
 * @csspart limit - Localized notice shown when `nodes` has more than 10,000 entries.
 * @csspart hint - Hint text container.
 * @csspart error - Error text container.
 * @cssprop [--lr-tree-select-trigger-fill=var(--lr-color-surface)] - Resting trigger background.
 * @cssprop [--lr-tree-select-trigger-border-color=var(--lr-color-border)] - Resting trigger border color.
 * @cssprop [--lr-tree-select-trigger-hover-bg=var(--lr-color-brand-quiet)] - Hovered trigger background.
 * @cssprop [--lr-tree-select-trigger-active-bg] - Pressed trigger background.
 * @cssprop [--lr-tree-select-open-border-color=var(--lr-color-brand)] - Trigger border while open.
 * @cssprop [--lr-tree-select-radius=var(--lr-form-control-radius)] - Trigger corner radius.
 * @cssprop [--lr-tree-select-popup-max-height=var(--lr-size-20rem)] - Maximum block size of the popup.
 * @cssprop [--lr-tree-select-indent=var(--lr-size-1-25rem)] - Per-level indentation width.
 * @cssprop [--lr-tree-select-node-active-bg=var(--lr-color-brand-quiet)] - Active/hovered tree row background.
 * @cssprop [--lr-tree-select-node-selected-border-color=var(--lr-color-brand)] - Selected tree row border color.
 * @cssprop [--lr-tree-select-node-selected-color=var(--lr-color-brand)] - Selected tree row text color.
 * @cssprop [--lr-tree-select-tag-bg=var(--lr-color-brand-quiet)] - Multi-select chip background.
 * @cssprop [--lr-tree-select-tag-color=var(--lr-color-text)] - Multi-select chip text color.
 * @cssprop [--lr-tree-select-tag-max-size=var(--lr-size-12rem)] - Maximum inline size of one chip.
 * @cssprop [--lr-form-control-required-content=' *'] - Marker appended to required field labels.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Required marker color.
 * @cssprop [--lr-form-control-required-offset=0] - Inline offset before the required marker.
 * @cssprop [--lr-form-control-invalid-border-color=var(--lr-color-danger)] - Invalid resting border color.
 * @cssprop [--lr-form-control-height=var(--lr-size-2-5rem)] - Shared form-control minimum block size.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-font-size-md-sm)] - Field label font size.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Field label font weight.
 * @cssprop [--lr-form-control-label-color=inherit] - Field label text color.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Field label line height.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Field label text alignment.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Field label text transform.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width under `label-placement="start"`.
 * @cssprop [--lr-form-control-label-gap] - Space between label and field.
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Width below which start-placed labels stack above the field.
 * @cssprop [--lr-form-control-touch-font-size-min=16px] - Touch-pointer minimum font size preventing mobile zoom on focus.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-high)] - Shared overlay popup surface background.
 * @cssprop [--lr-overlay-border=var(--lr-color-border)] - Shared overlay popup border color.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Shared overlay popup border radius.
 * @cssprop [--lr-tree-select-gap=var(--lr-space-xs)] - Gap between trigger contents.
 * @cssprop [--lr-tree-select-font-size=var(--lr-form-control-font-size)] - Trigger text font size.
 * @cssprop [--lr-tree-select-trigger-min-height=var(--lr-form-control-height)] - Minimum trigger block size.
 * @cssprop [--lr-tree-select-trigger-padding] - Trigger internal padding.
 * @cssprop [--lr-tree-select-trigger-hover-border-color=var(--lr-tree-select-trigger-border-color)] - Hovered trigger border color.
 * @cssprop [--lr-tree-select-open-shadow=var(--lr-form-control-focus-shadow, none)] - Trigger shadow while popup is open.
 * @cssprop [--lr-tree-select-popup-padding=var(--lr-space-xs)] - Inner padding of the tree popup.
 * @cssprop [--lr-tree-select-node-selected-bg=transparent] - Selected tree row background.
 * @cssprop [--lr-tree-select-tag-padding] - Padding inside multi-select chips.
 * @cssprop [--lr-tree-select-tag-radius=var(--lr-radius)] - Corner radius of multi-select chips.
 * @cssprop [--lr-tree-select-tag-font-size=var(--lr-font-size-sm)] - Font size of multi-select chips; the default follows `size`.
 * @cssprop [--lr-tree-select-tag-remove-hover-bg=color-mix(in srgb, currentColor 16%, transparent)] - Hover fill of chip remove buttons.
 * @cssprop [--lr-tree-select-clear-hover-bg=var(--lr-color-brand-quiet)] - Hover fill of the clear button.
 * @cssprop [--lr-tree-select-search-clear-hover-bg=var(--lr-color-brand-quiet)] - Hover fill of the popup search clear button.
 * @cssprop [--lr-tree-select-retry-hover-bg=color-mix(in srgb, currentColor 12%, transparent)] - Hover fill of the lazy-load retry button.
 * @cssprop [--lr-tree-select-toggle-hover-bg=color-mix(in srgb, currentColor 12%, transparent)] - Hover fill of branch expand/collapse toggles.
 * @status experimental
 * @since 38.3.0
 */
export class LyraTreeSelect extends FormAssociated<typeof LyraTreeSelectBase, string | string[]>(
  LyraTreeSelectBase,
  treeSelectFormValueAdapter,
) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    clear: LYRA_DEFAULT_clear,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    loading: LYRA_DEFAULT_loading,
    noData: LYRA_DEFAULT_noData,
    noMatches: LYRA_DEFAULT_noMatches,
    removeWithContext: LYRA_DEFAULT_removeWithContext,
    retry: LYRA_DEFAULT_retry,
    select: LYRA_DEFAULT_select,
    selectSelectedOverflow: LYRA_DEFAULT_selectSelectedOverflow,
    selectValueMissing: LYRA_DEFAULT_selectValueMissing,
    treeLimit: LYRA_DEFAULT_treeLimit,
    treeSelectLoadChildrenError: LYRA_DEFAULT_treeSelectLoadChildrenError,
    treeSelectSearchLabel: LYRA_DEFAULT_treeSelectSearchLabel,
    treeSelectSearchPlaceholder: LYRA_DEFAULT_treeSelectSearchPlaceholder,
    treeSelectSelectionCleared: LYRA_DEFAULT_treeSelectSelectionCleared,
    treeSelectTreeLabel: LYRA_DEFAULT_treeSelectTreeLabel,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = collectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-input',
    'lr-change',
    'lr-expand',
    'lr-collapse',
  ]);

  /** Intrinsic validator catalog for `<lr-form>` integration. */
  static get validators(): LyraFormValidator<LyraTreeSelect>[] {
    return [currentValidityValidator('required', 'disabled', 'readonly', 'value', 'multiple')];
  }

  static override styles = [LyraElement.styles, sizes, styles, srOnly];

  private _index: TreeSelectIndex = EMPTY_TREE_SELECT_INDEX;
  private _values: readonly string[] = EMPTY_TREE_SELECT_VALUES;
  private _defaultValues?: readonly string[];
  private _multiple = false;
  private _open = false;
  private _readonly = false;
  private _loadChildren?: LyraTreeSelectChildLoader;

  private readonly lazyLoader = new TreeSelectLazyLoader();

  @state() private _expandedIds: ReadonlySet<string> = new Set();
  @state() private _searchQuery = '';
  @state() private _activeIndex = -1;
  @state() private _popupHidden = true;
  @placedAttribute('[part="popup"]', 'data-positioned') private _popupPositioned = false;
  @state() private _loadErrorNodeId: string | null = null;
  @state() private _treeRevision = 0;
  /** The active row moves with every arrow key; the rows and their check states do not. */
  private readonly projectRows = createInputMemo(
    (_loaderState: string, ...inputs: Parameters<typeof projectVisibleRows>) => projectVisibleRows(...inputs),
  );
  private readonly checkStates = createInputMemo(computeTreeSelectCheckStates);

  private readonly triggerId = 'tree-select-trigger';
  private readonly popupId = 'tree-select-popup';
  private readonly treeId = 'tree-select-tree';
  private readonly rowIdPrefix = 'tree-select-row';
  private readonly idPrefix = 'tree-select';

  private readonly slotPresence = new SlotPresenceController(this);
  private readonly announcer = new AnnouncementSinkController(this);
  private readonly adornmentObserver = new OwnedResizeObserver(this, (entries) =>
    this.scheduleAdornmentInsets(entries),
  );

  private overlayHandle?: OverlayHandle;
  private stopPlacement?: DeferredOperationHandle;
  private restoreFocusOnClose = true;
  private localDescriptionIds = '';
  private externalDescriptionLease?: NativeControlDescriptionLease;
  private _isFirstUpdate = true;
  private openVetoed = false;
  /** The open or close transition whose after-event is still due. */
  private settling?: Promise<void>;
  private openStateGeneration = 0;
  private pendingOpenTransitionStart?: boolean;
  private suppressedOpenLifecycleGeneration?: number;
  /** Whether listeners last heard `lr-show` rather than `lr-hide`. */
  private openAnnounced = false;

  private readonly popupController = new PopupController({
    host: this,
    popup: () => this.renderRoot.querySelector<HTMLElement>('[part="popup"]'),
    emit: (name, cancelable) => {
      if (name === 'lr-after-show' || name === 'lr-after-hide') this.settling = undefined;
      return emitPopupEvent(this, name, cancelable);
    },
    onPointer: (event: PointerEvent) => {
      if (event.composedPath().includes(this)) return;
      this.overlayHandle?.dismissBackdrop();
    },
  });

  @query('[part="trigger"]') private triggerElement?: HTMLButtonElement;
  @query('[part="popup"]') private popupElement?: HTMLElement;
  @query('[part="search-input"]') private searchInputElement?: HTMLInputElement;
  @query('[part="tree"]') private treeElement?: HTMLElement;

  /** Hierarchical tree nodes rendered inside the popup. Detached, cycle-safe, and frozen on write. */
  @property({ attribute: false })
  get nodes(): readonly LyraTreeSelectNode[] {
    return this._index.publicRoots;
  }
  set nodes(next: readonly LyraTreeSelectNode[]) {
    const previous = this._index.publicRoots;
    this.changeRows(() => {
      this.lazyLoader.resetAll();
      this._loadErrorNodeId = null;
      this.replaceIndex(normalizeTreeSelectNodes(next), this._expandedIds);
    });
    this.requestUpdate('nodes', previous);
  }

  /** Children loaded earlier went with the old nodes: their branch closes, so that it can load again,
   *  also where it returns only later with the children of its own parent. */
  private replaceIndex(index: TreeSelectIndex, expandedIds: ReadonlySet<string>): void {
    this._index = index;
    this._expandedIds = new Set([...expandedIds].filter((id) => {
      const node = index.byId.get(id);
      return !node?.hasChildren || node.children.length > 0;
    }));
    this._treeRevision += 1;
  }

  /** Selected values array. In `multiple` mode, each entry submits under `name` in `FormData`. */
  @property({ attribute: false })
  get values(): readonly string[] {
    return this._values;
  }
  set values(next: readonly string[]) {
    this.applySelection(normalizeTreeSelectValues(next));
  }

  /** Optional multi-select reset default used by `formResetCallback()`. While set, it takes
   *  precedence over the `value` attribute; a later `defaultValue` assignment replaces it. */
  @property({ attribute: false })
  get defaultValues(): readonly string[] | undefined {
    return this._defaultValues;
  }
  set defaultValues(next: readonly string[] | undefined) {
    const old = this._defaultValues;
    this._defaultValues = next === undefined ? undefined : normalizeTreeSelectValues(next);
    this.requestUpdate('defaultValues', old);
  }

  /**
   * The selection: a string in single mode, an array of every selected value in `multiple` mode.
   * Either mode accepts a string or an array; `null` clears the selection.
   * @type {string | string[]}
   */
  override get value(): string | string[] {
    return this.shapeSelection(this._values);
  }
  override set value(next: string | readonly string[] | null) {
    this.applySelection(readTreeSelectSelection(next));
  }

  /**
   * The selection a form reset restores, in the shape of `value`. The `value` attribute sets it to
   * one value; assign an array for several. A pristine control follows it.
   * @type {string | string[]}
   * @default ''
   */
  override get defaultValue(): string | string[] {
    return this.shapeSelection(
      this._defaultValues ?? readTreeSelectSelection(super.defaultValue),
    );
  }
  override set defaultValue(next: string | readonly string[] | null) {
    if (this._defaultValues !== undefined && !this.readingAttribute) this.defaultValues = readTreeSelectSelection(next);
    super.defaultValue = typeof next === 'string' || next == null ? next : [...normalizeTreeSelectValues(next)];
  }

  /** Set while an attribute is applied: the `value` attribute never replaces `defaultValues`. */
  private readingAttribute = false;

  override attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    const outer = this.readingAttribute;
    this.readingAttribute = true;
    try {
      super.attributeChangedCallback(name, old, value);
    } finally {
      this.readingAttribute = outer;
    }
  }

  /** The public shape of a selection in the current mode. */
  private shapeSelection(values: readonly string[]): string | string[] {
    return this._multiple ? [...values] : values[0] ?? '';
  }

  /** Several values stay held until the first update, which may still turn on `multiple`. */
  private clampSelection(values: readonly string[]): readonly string[] {
    return !this._multiple && this.hasUpdated && values.length > 1 ? Object.freeze([values[0]!]) : values;
  }

  /** Every selection write: the base setter commits the form value and the validity. */
  private applySelection(values: readonly string[]): void {
    const old = this._values;
    this._values = this.clampSelection(values);
    super.value = this.shapeSelection(this._values);
    this.requestUpdate('values', old);
  }

  /** Submission name. Rebuilds multi-value `FormData` synchronously when changed. */
  override get name(): string {
    return super.name;
  }
  override set name(next: string | null) {
    super.name = next;
    this.commitFormValue();
  }

  /** Disabling the control synchronously closes any open popup. */
  override get disabled(): boolean {
    return super.disabled;
  }
  override set disabled(next: boolean) {
    super.disabled = next;
    if (super.disabled) this.forceCloseOpenState();
  }

  /** Enables multi-selection with checkboxes, chips, and multi-entry `FormData` submission. */
  @property({ type: Boolean, reflect: true })
  get multiple(): boolean {
    return this._multiple;
  }
  set multiple(next: boolean) {
    const old = this._multiple;
    const resolved = Boolean(next);
    if (old === resolved) return;
    this._multiple = resolved;
    if (!resolved && this._values.length > 1) {
      // Narrow the live value without marking an untouched control as edited.
      this._values = Object.freeze([this._values[0]!]);
      this.restoreLiveValueCheckpoint({ value: this.value, dirty: this.captureLiveValueCheckpoint().dirty });
    } else {
      this.commitFormValue();
      this.updateValidity();
    }
    this.requestUpdate('multiple', old);
  }

  /** Selection cascade behavior in `multiple` mode (`'none'`, `'down'`, or `'both'`). */
  @property({ reflect: true, converter: TREE_SELECT_CASCADE })
  cascade: LyraTreeSelectCascade = 'none';

  /** When set, activating branch nodes toggles expand/collapse instead of selecting them. */
  @property({ type: Boolean, attribute: 'leaf-only', reflect: true }) leafOnly = false;

  /** Renders a filter input inside the popup that preserves and auto-expands ancestor paths. */
  @property({ type: Boolean, reflect: true }) searchable = false;

  /** Shows a clear button while a selection is present. */
  @property({ type: Boolean, attribute: 'with-clear', reflect: true }) withClear = false;

  /** Synced non-reflected alias for {@link withClear}.
   *  @default false */
  @property({ type: Boolean })
  get clearable(): boolean {
    return this.withClear;
  }
  set clearable(next: boolean) {
    this.withClear = Boolean(next);
  }

  /** Placeholder text shown when nothing is selected. */
  @property({ converter: declaredDefaultConverter('') }) placeholder = '';

  /** Whether the tree popup is open. */
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    return this._open;
  }
  set open(next: boolean) {
    const requested = Boolean(next);
    const normalized = requested && !this.isInteractionBlocked();
    if (normalized === this._open) {
      if (requested !== normalized && this.hasAttribute('open')) {
        this.removeAttribute('open');
      }
      return;
    }
    this.applyOpenState(normalized);
  }

  /** Maximum number of chips shown in `multiple` mode before collapsing into `+N more` (`0` = unlimited). */
  @property({ attribute: 'max-tag-count', converter: blankNumberConverter(3) }) maxTagCount = 3;

  /** Visual size on the shared Lyra control ladder. */
  @property({ reflect: true, converter: requiredSizeConverter })
  size: LyraSize = 'm';

  /** Visual fill/border treatment of the trigger surface. */
  @property({ reflect: true, converter: TREE_SELECT_APPEARANCE })
  appearance: LyraAppearance = 'outlined';

  /** Fully rounded trigger corners. */
  @property({ type: Boolean, reflect: true }) pill = false;

  /** Prevents interactive changes while keeping the trigger focusable and readable. */
  @property({ type: Boolean, reflect: true })
  get readonly(): boolean {
    return this._readonly;
  }
  set readonly(next: boolean) {
    const old = this._readonly;
    const resolved = Boolean(next);
    if (old === resolved) return;
    this._readonly = resolved;
    if (resolved) this.forceCloseOpenState();
    this.requestUpdate('readonly', old);
  }

  /** Async lazy branch loader invoked when expanding a node with `hasChildren: true`. */
  @property({ attribute: false })
  get loadChildren(): LyraTreeSelectChildLoader | undefined {
    return this._loadChildren;
  }
  set loadChildren(next: LyraTreeSelectChildLoader | undefined) {
    const old = this._loadChildren;
    const loader = typeof next === 'function' ? next : undefined;
    if (loader === old) return;
    this._loadChildren = loader;
    this.lazyLoader.cancelInFlight();
    this.requestUpdate('loadChildren', old);
  }

  /** Visible label rendered above or beside the field. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** Supporting hint text rendered below the field. */
  @property({ converter: declaredDefaultConverter('') }) hint = '';

  /** Author-supplied error guidance rendered below the field. */
  @property({ attribute: 'error-text', converter: declaredDefaultConverter('') }) errorText = '';

  /** Explicit accessible name forwarded from host `aria-label`. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  /** Controls whether the label renders visibly or as screen-reader-only text. */
  @property({ attribute: 'label-display', reflect: true, converter: labelDisplayConverter })
  labelDisplay: LyraLabelDisplay = 'visible';

  /** Controls whether the label sits above (`top`) or inline-start beside (`start`) the field. */
  @property({ attribute: 'label-placement', reflect: true, converter: labelPlacementConverter })
  labelPlacement: LyraLabelPlacement = 'top';

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.renderRoot?.querySelector<HTMLElement>('[part="trigger"]') ?? null;
  }

  /** Opens the popup and resolves once it has settled. */
  show(): Promise<void> {
    if (this.open || this.isInteractionBlocked()) return Promise.resolve();
    const settled = this.popupController.wait(true);
    this.open = true;
    return settled;
  }

  /** Closes the popup and resolves once it has settled. */
  hide(): Promise<void> {
    if (!this.open) return Promise.resolve();
    const settled = this.popupController.wait(false);
    this.open = false;
    return settled;
  }

  /** Focuses the internal combobox trigger unless disabled. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!isLiveDisabled(this)) this.triggerElement?.focus(options);
  }

  /** Blurs the active shadow control. */
  override blur(): void {
    const active = shadowFocusTarget(this);
    if (isHtmlElement(active)) active.blur();
    else this.triggerElement?.blur();
  }

  /** Forwards host clicks to the internal trigger unless disabled. */
  override click(): void {
    if (!isLiveDisabled(this) && !deferClick(this, this, true)) this.triggerElement?.click();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.syncExternalDescription();
    if (this.hasUpdated && this._multiple) {
      this.adornmentObserver.resume();
      this.scheduleAdornmentInsets();
    }
    if (this.hasUpdated && this._open) {
      this.activatePopup();
    }
  }

  override disconnectedCallback(): void {
    this.lazyLoader.cancelInFlight();
    this.adornmentObserver.disconnect();
    this.releaseExternalDescription();
    this.teardownPopup(false);
    this.cancelTransition();
    this._popupHidden = true;
    this._popupPositioned = false;
    if (this._open) {
      this._open = false;
      this.removeAttribute('open');
      if (this.openAnnounced) emitPopupEvent(this, 'lr-hide', false);
    }
    this.openAnnounced = false;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.releaseExternalDescription();
    if (this.hasUpdated) this.syncExternalDescription();
    this.teardownPopup(false);
    this.cancelTransition();
    this._popupPositioned = false;
  }

  override formDisabledCallback(disabled: boolean): void {
    super.formDisabledCallback(disabled);
    if (this.effectiveDisabled) this.forceCloseOpenState();
  }

  override formResetCallback(): void {
    this.resetSelection();
    noteWrite(this, 'values', () => this.resetSelection());
  }

  private resetSelection(): void {
    this._searchQuery = '';
    this.forceCloseOpenState();
    if (this._defaultValues !== undefined) {
      this._values = this.clampSelection(this._defaultValues);
      this.restoreLiveValueCheckpoint({ value: this.value, dirty: false });
      this.setInteracted(false);
      this.syncValidityStates();
      this.requestUpdate('values');
      return;
    }
    super.formResetCallback();
  }

  override formStateRestoreCallback(
    state: FormSubmissionValue,
    reason: 'autocomplete' | 'restore',
  ): void {
    void reason;
    if (!this._multiple) {
      this.value = typeof state === 'string' ? state : '';
      return;
    }
    this.values = restoreTreeSelectMultipleState(state);
  }

  protected override commitFormValue(): void {
    // The base constructor runs this before the fields of this class exist.
    commitTreeSelectFormValue(this.internals, this._multiple, this.name, this._values ?? EMPTY_TREE_SELECT_VALUES);
  }

  protected override isMissingValue(): boolean {
    return !this._values?.length;
  }

  protected requiredMessage(): string {
    return this.localize('selectValueMissing');
  }

  protected override publishCustomStates(): void {
    super.publishCustomStates();
    setCustomState(this.internals, 'blank', this.isMissingValue());
  }

  protected override countsAsInteraction(event: Event): boolean {
    const path = event.composedPath();
    if (this.searchInputElement && path.includes(this.searchInputElement)) {
      return event.type === 'focusout';
    }
    return true;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this._isFirstUpdate = !this.hasUpdated;

    if (this._isFirstUpdate && !this._multiple && this._values.length > 1) {
      // The single value is already committed. Discard only the deferred extra entries.
      this._values = Object.freeze([this._values[0]!]);
    }

    this.announceOpenTransition(changed);
    if (changed.has('open') && !this.openVetoed) {
      this._popupPositioned = false;
      if (this._open && this.isConnected) {
        this._popupHidden = false;
        this.syncInitialActiveRow();
      } else {
        this._activeIndex = -1;
        this._searchQuery = '';
      }
    }
  }

  protected override update(changed: PropertyValues): void {
    const activeBefore = shadowFocusTarget(this);
    const hadFocus = activeBefore !== null && composedContains(this, activeBefore);
    const wasInSearchClear = activeBefore?.getAttribute('part') === 'search-clear';
    super.update(changed);
    // Rows are reused by position, so a focused one can now stand for another node.
    if (changed.has('_activeIndex') && activeBefore?.matches('[part~="node"]')) this.focusActiveRowElement();
    if (hadFocus && !isLiveDisabled(this)) {
      const fallback = this._open && wasInSearchClear
        ? (this.searchInputElement ?? this.triggerElement)
        : this.triggerElement;
      restoreComposedFocus(this, true, fallback);
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.syncExternalDescription();

    if (changed.has('multiple') || this._isFirstUpdate) {
      this.syncAdornmentObservation();
    }

    const suppressOpenLifecycle =
      changed.has('open') && this.suppressedOpenLifecycleGeneration === this.openStateGeneration;
    if (changed.has('open') && !this.openVetoed) {
      if (this._open && this.isConnected) {
        this.activatePopup();
        if (!suppressOpenLifecycle) {
          this.trackSettling(this.popupController.settle('lr-after-show', {
            waitForPosition: () => waitForDeferredPlacement(() => this.stopPlacement),
          }));
        }
      } else if (!this._open && !this._isFirstUpdate) {
        const shouldRestore =
          this.restoreFocusOnClose && this.hasFocusInside() && !isLiveDisabled(this);
        this.restoreFocusOnClose = true;
        this.teardownPopup(this.isConnected && shouldRestore);
        if (this.isConnected && !suppressOpenLifecycle) {
          this.trackSettling(this.popupController.settle('lr-after-hide', {
            conceal: () => {
              if (!this._open) this._popupHidden = true;
            },
          }));
        } else {
          this._popupHidden = true;
        }
      } else {
        this.teardownPopup(false);
        this._popupHidden = true;
      }
    } else if (changed.has('open') && this.openVetoed) {
      this.restoreFocusOnClose = true;
    }

    if (changed.has('open')) {
      this.pendingOpenTransitionStart = undefined;
      this.suppressedOpenLifecycleGeneration = undefined;
    }

    if (this._open && changed.has('_activeIndex')) {
      this.revealActiveRow();
    }
  }

  private trackSettling(settling: Promise<void>): void {
    this.settling = settling;
    void settling.finally(() => {
      if (this.settling === settling) this.settling = undefined;
    });
  }

  /** Stops a running transition and releases every show() and hide() caller. */
  private cancelTransition(): void {
    this.settling = undefined;
    this.popupController.cancel();
  }

  private hasFocusInside(): boolean {
    const active = activeFocusFromHost(this);
    return active !== null && composedContains(this, active);
  }

  private isInteractionBlocked(): boolean {
    return isLiveDisabled(this) || this._readonly;
  }

  private applyOpenState(next: boolean): void {
    const old = this._open;
    if (this.pendingOpenTransitionStart === undefined) this.pendingOpenTransitionStart = old;
    this.openStateGeneration += 1;
    this._open = next;
    this.requestUpdate('open', old);
  }

  private forceCloseOpenState(): void {
    const shouldRestore = this.hasFocusInside() && !isLiveDisabled(this);
    const isClosing = this._open || this.pendingOpenTransitionStart === true;
    this._popupHidden = true;
    this._popupPositioned = false;
    this.teardownPopup(shouldRestore);
    this.cancelTransition();
    if (!this._open) {
      if (isClosing) this.suppressedOpenLifecycleGeneration = this.openStateGeneration;
      if (this.hasAttribute('open')) this.removeAttribute('open');
      return;
    }
    this.applyOpenState(false);
    const generation = this.openStateGeneration;
    this.suppressedOpenLifecycleGeneration = generation;
    if (!this.openAnnounced) return;
    // `lr-show` announced this opening, so its end is reported too. It cannot be vetoed.
    this.openAnnounced = false;
    emitPopupEvent(this, 'lr-hide', false);
    void this.updateComplete.then(() => {
      if (!this._open && this.isConnected && this.openStateGeneration === generation) emitPopupEvent(this, 'lr-after-hide', false);
    });
  }

  private announceOpenTransition(changed: PropertyValues): void {
    this.openVetoed = false;
    if (
      !changed.has('open') ||
      this._isFirstUpdate ||
      this.suppressedOpenLifecycleGeneration === this.openStateGeneration
    ) {
      return;
    }
    if (changed.get('open') === this._open) {
      // show() and hide() in one task: nothing is announced, so nothing settles. A transition still
      // running in this direction releases the callers itself.
      this.openVetoed = true;
      if (!this.settling) this.cancelTransition();
      return;
    }
    const opening = this._open;
    if (!this.isConnected) {
      this.openAnnounced = false;
      if (!opening) emitPopupEvent(this, 'lr-hide', false);
      else this.openVetoed = true;
      return;
    }
    const generation = this.openStateGeneration;
    this.openVetoed = this.popupController.announce(opening, () => {
      // Newer writes, disablement, readonly, and removal own the result even if the request is vetoed.
      if (
        this.isConnected &&
        this.openStateGeneration === generation &&
        (opening || !this.isInteractionBlocked())
      ) {
        this._open = !opening;
        this.toggleAttribute('open', !opening);
      }
    });
    if (this._open && (!this.isConnected || this.isInteractionBlocked())) {
      this.forceCloseOpenState();
    }
    if (!this.isConnected || this.openStateGeneration !== generation || opening !== this._open) {
      this.openVetoed = this._open === changed.get('open');
      if (!this.openVetoed) return;
      // A listener reversed the request. A transition still running the other way is the result, so
      // it finishes and releases its callers itself.
      if (this.settling) this.popupController.release(opening ? 'lr-after-show' : 'lr-after-hide');
      else this.cancelTransition();
      return;
    }
    if (this.openVetoed && this.isInteractionBlocked() && !this._open) {
      this.openVetoed = false;
    }
    if (!this.openVetoed) this.openAnnounced = opening;
  }

  private activatePopup(): void {
    this.teardownPopup(false);
    this.restoreFocusOnClose = true;
    this.overlayHandle = activateOverlay({
      host: this,
      panel: () => this.popupElement!,
      modal: false,
      trapFocus: false,
      onEscape: () => {
        this.restoreFocusOnClose = true;
        void this.hide();
      },
      onBackdrop: () => {
        this.restoreFocusOnClose = false;
        void this.hide();
      },
      restoreFocusTo: () => this.triggerElement!,
    });
    this.popupController.bindPointer();
    const anchor = this.triggerElement;
    const popup = this.popupElement;
    if (anchor && popup) {
      const operation = deferredPlaceReady(anchor, popup, {
        placement: rtlAwarePlacement('bottom-start', this),
        strategy: 'fixed',
        sync: 'width',
        onPlaced: () => {
          const firstPlace = this._open && !this._popupPositioned;
          if (firstPlace) {
            this._popupPositioned = true;
            if (this.searchable && !this.isInteractionBlocked()) {
              this.searchInputElement?.focus();
            }
          }
        },
      });
      this.stopPlacement = operation;
      void operation.ready.then((positioned) => {
        if (positioned || this.stopPlacement !== operation || !this._open || !this.isConnected) return;
        // The popup stays concealed without a position, so it closes instead of staying open unseen.
        this.forceCloseOpenState();
      });
    }
  }

  private teardownPopup(restoreFocus: boolean): void {
    this.stopPlacement?.();
    this.stopPlacement = undefined;
    this.popupController.unbindPointer();
    const handle = this.overlayHandle;
    this.overlayHandle = undefined;
    handle?.deactivate({ restoreFocus });
  }

  private syncExternalDescription(): void {
    if (!this.isConnected) return;
    const target = this.triggerElement!;
    if (this.externalDescriptionLease) {
      this.externalDescriptionLease.update(target);
    } else {
      this.externalDescriptionLease = acquireNativeControlDescription(
        this,
        target,
        () => this.localDescriptionIds,
      );
    }
  }

  private releaseExternalDescription(): void {
    this.externalDescriptionLease?.release();
    this.externalDescriptionLease = undefined;
  }

  private syncAdornmentObservation(): void {
    if (!this._multiple) {
      this.adornmentObserver.clear();
      return;
    }
    observeAdornments(this.renderRoot, this.adornmentObserver);
    this.scheduleAdornmentInsets();
  }

  private scheduleAdornmentInsets(entries?: readonly ResizeObserverEntry[]): void {
    scheduleAdornmentInsetPass(
      this,
      this.adornmentObserver,
      TREE_SELECT_ADORNMENT_INSET_CONFIG,
      entries,
    );
  }

  private currentVisibleProjection(): {
    readonly rows: readonly VisibleTreeSelectRow[];
    readonly autoExpandedIds: ReadonlySet<string>;
  } {
    const { loadingIds, errorIds } = this.lazyLoader;
    return this.projectRows(
      // The loader changes its two sets in place.
      `${this._treeRevision}/${loadingIds.size}/${errorIds.size}`,
      this._index,
      this._expandedIds,
      this._searchQuery,
      this.effectiveLocale,
      loadingIds,
      errorIds,
    );
  }

  /** Changes which rows are visible. The active mark stays on its node, or moves to the nearest
   *  visible branch above a node that is gone. */
  private changeRows(change: () => void): void {
    const { rows } = this._open ? this.currentVisibleProjection() : NO_ROWS;
    const { byId } = this._index;
    let node = rows[Math.min(this._activeIndex, rows.length - 1)]?.node;
    change();
    if (!node) return;
    const positions = new Map(this.currentVisibleProjection().rows.map((row, index) => [row.node.id, index]));
    while (node && !positions.has(node.id)) node = node.parentId === null ? undefined : byId.get(node.parentId);
    if (node) this._activeIndex = positions.get(node.id)!;
  }

  private syncInitialActiveRow(): void {
    const { rows } = this.currentVisibleProjection();
    if (rows.length === 0) {
      this._activeIndex = -1;
      return;
    }
    const selectedSet = new Set(this._values);
    const match = rows.findIndex((row) => selectedSet.has(row.node.value));
    this._activeIndex = match >= 0 ? match : 0;
  }

  private revealActiveRow(): void {
    revealTreeSelectActiveRow(this.treeElement, this._activeIndex);
  }

  private commitUserValues(nextValues: readonly string[]): void {
    const oldValues = this._values;
    const changed =
      nextValues.length !== oldValues.length ||
      nextValues.some((entry, idx) => entry !== oldValues[idx]);
    if (!changed) return;

    this.applySelection(nextValues);
    this.setInteracted(true);

    const detail: LyraTreeSelectValueDetail = Object.freeze({
      value: this.value,
      values: this._values,
    });
    dispatchNativeInputEvent(this);
    this.emit('lr-input', detail);
    dispatchNativeEvent(this, 'change');
    this.emit('lr-change', detail);
  }

  private activateNode(row: VisibleTreeSelectRow): void {
    if (this.isInteractionBlocked() || row.node.disabled) return;
    if (this.leafOnly && row.node.isBranch) {
      this.toggleBranch(row.node);
      return;
    }
    if (!isNodeSelectable(row.node, this.leafOnly)) return;

    const result = toggleTreeSelectNode(this._index, row.node.id, this._values, {
      multiple: this._multiple,
      cascade: this.cascade,
      leafOnly: this.leafOnly,
    });
    if (result.changed) {
      this.commitUserValues(result.values);
    }
    if (!this._multiple) {
      this.restoreFocusOnClose = true;
      void this.hide();
    }
  }

  private toggleBranch(node: NormalizedTreeSelectNode): void {
    if (node.disabled || !node.isBranch) return;
    if (this._expandedIds.has(node.id)) {
      this.collapseBranch(node);
    } else {
      this.expandBranch(node);
    }
  }

  private expandBranch(node: NormalizedTreeSelectNode): void {
    if (node.disabled || !node.isBranch) return;
    const needsLazyLoad =
      node.hasChildren &&
      node.children.length === 0 &&
      typeof this._loadChildren === 'function';

    if (needsLazyLoad) {
      void this.loadBranchChildren(node);
      return;
    }

    const next = new Set(this._expandedIds);
    next.add(node.id);
    this.changeRows(() => { this._expandedIds = next; });
    this.emit('lr-expand', Object.freeze({ id: node.id, node: node.snapshot }));
  }

  private collapseBranch(node: NormalizedTreeSelectNode): void {
    if (!this._expandedIds.has(node.id)) return;
    const next = new Set(this._expandedIds);
    next.delete(node.id);
    this.changeRows(() => { this._expandedIds = next; });
    this.emit('lr-collapse', Object.freeze({ id: node.id, node: node.snapshot }));
  }

  private async loadBranchChildren(node: NormalizedTreeSelectNode): Promise<void> {
    const loader = this._loadChildren;
    if (!loader) return;
    await this.lazyLoader.load(node, loader, {
      isConnected: () => this.isConnected,
      onStart: () => {
        if (this._loadErrorNodeId === node.id) this._loadErrorNodeId = null;
        this._treeRevision += 1;
        this.announcer.announcePolite(this.localize('loading'));
      },
      roots: () => this._index.publicRoots,
      onSuccess: index => {
        this.changeRows(() => this.replaceIndex(index, new Set(this._expandedIds).add(node.id)));
        const updatedNode = this._index.byId.get(node.id)!;
        this.emit('lr-expand', Object.freeze({ id: updatedNode.id, node: updatedNode.snapshot }));
      },
      onError: () => {
        this._loadErrorNodeId = node.id;
        this._treeRevision += 1;
        this.announcer.announceAssertive(this.localize('treeSelectLoadChildrenError'));
      },
    });
  }

  private handleTriggerClick = (): void => {
    if (this.isInteractionBlocked()) return;
    if (this._open) {
      this.restoreFocusOnClose = true;
      void this.hide();
    } else {
      void this.show();
    }
  };

  private isRelatedInside(event: FocusEvent): boolean {
    const related = event.relatedTarget;
    return isElementNode(related) && composedContains(this, related);
  }

  private handleInternalFocus = (event: FocusEvent): void => {
    if (isLiveDisabled(this) || this.isRelatedInside(event)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  private handleInternalBlur = (event: FocusEvent): void => {
    if (this.isRelatedInside(event)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  private handleClearClick = (event: Event): void => {
    event.stopPropagation();
    if (this.isInteractionBlocked() || this._values.length === 0) return;
    const retainsFocus = captureFocusContinuity(this);
    this.commitUserValues(EMPTY_TREE_SELECT_VALUES);
    this.emit('lr-clear', null);
    this.announcer.announcePolite(this.localize('treeSelectSelectionCleared'));
    if (retainsFocus()) this.triggerElement?.focus();
  };

  private removeSelectionValue(value: string): void {
    const matchedNode = this._index.primaryByValue.get(value);
    if (matchedNode && this._multiple && this.cascade !== 'none') {
      const checkState = this.checkStates(this._index, this._values, this.cascade, true).get(matchedNode.id);
      if (checkState === 'true') {
        const toggled = toggleTreeSelectNode(this._index, matchedNode.id, this._values, {
          multiple: true,
          cascade: this.cascade,
          leafOnly: this.leafOnly,
        });
        if (toggled.changed) {
          this.commitUserValues(toggled.values);
          return;
        }
      }
    }
    const next = this._values.filter((entry) => entry !== value);
    this.commitUserValues(next.length === 0 ? EMPTY_TREE_SELECT_VALUES : Object.freeze(next));
  }

  private handleRemoveTag = (value: string, event: Event): void => {
    event.stopPropagation();
    if (this.isInteractionBlocked()) return;
    this.removeSelectionValue(value);
    this.triggerElement?.focus();
  };

  private handleSearchInput = (event: Event): void => {
    event.stopPropagation();
    const input = event.target as HTMLInputElement;
    this._searchQuery = input.value;
    const { rows } = this.currentVisibleProjection();
    this._activeIndex = rows.length > 0 ? 0 : -1;
  };

  private handleSearchClear = (event: Event): void => {
    event.stopPropagation();
    this._searchQuery = '';
    const { rows } = this.currentVisibleProjection();
    this._activeIndex = rows.length > 0 ? 0 : -1;
    this.searchInputElement?.focus();
  };

  private handleRetryLoad = (nodeId: string, event: Event): void => {
    event.stopPropagation();
    const node = this._index.byId.get(nodeId);
    if (node) void this.loadBranchChildren(node);
  };

  private handleRowClick = (row: VisibleTreeSelectRow, event: Event): void => {
    event.stopPropagation();
    if (this.isInteractionBlocked()) return;
    const { rows } = this.currentVisibleProjection();
    const idx = rows.findIndex((candidate) => candidate.node.id === row.node.id);
    if (idx >= 0) this._activeIndex = idx;
    this.activateNode(row);
  };

  private handleToggleClick = (row: VisibleTreeSelectRow, event: Event): void => {
    event.stopPropagation();
    if (this.isInteractionBlocked()) return;
    this.toggleBranch(row.node);
  };

  private handleNavigationKey(event: KeyboardEvent, source: 'trigger' | 'search' | 'tree'): void {
    if (this.isInteractionBlocked()) return;
    const { rows } = this._open ? this.currentVisibleProjection() : { rows: [] as readonly VisibleTreeSelectRow[] };
    handleTreeSelectKeyDown(event, {
      source,
      open: this._open,
      multiple: this._multiple,
      isRtl: this.effectiveDirection === 'rtl',
      searchQuery: this._searchQuery,
      hasSelection: this._values.length > 0,
      // The row the last render marked: the stored index can lie past the end of rows that shrank.
      activeIndex: Math.min(this._activeIndex, rows.length - 1),
      rows,
      show: () => void this.show(),
      hide: () => {
        this.restoreFocusOnClose = true;
        void this.hide();
      },
      setActiveIndex: (next, focusRow) => {
        this._activeIndex = next;
        if (focusRow) this.focusActiveRowElement();
      },
      expandBranch: (node) => this.expandBranch(node),
      collapseBranch: (node) => this.collapseBranch(node),
      activateNode: (row) => this.activateNode(row),
      removeLastSelection: () => {
        const lastValue = this._values[this._values.length - 1];
        if (lastValue !== undefined) this.removeSelectionValue(lastValue);
      },
    });
  }

  private focusActiveRowElement(): void {
    const row = this.treeElement?.querySelector<HTMLElement>(
      `[part~="node"][data-index="${this._activeIndex}"]`,
    );
    row?.focus();
  }

  private handleTriggerKeyDown = (event: KeyboardEvent): void => {
    this.handleNavigationKey(event, 'trigger');
  };

  private handleSearchKeyDown = (event: KeyboardEvent): void => {
    this.handleNavigationKey(event, 'search');
  };

  private handleTreeKeyDown = (event: KeyboardEvent): void => {
    this.handleNavigationKey(event, 'tree');
  };

  private labelForValue(value: string): string {
    return this._index.primaryByValue.get(value)?.label ?? value;
  }

  private selectedTagEntries(): TreeSelectTagEntry[] {
    return this._values.map((value) => ({
      value,
      label: this.labelForValue(value),
    }));
  }

  override render(): TemplateResult {
    const labelText = typeof this.label === 'string' ? this.label : '';
    const placeholderText = typeof this.placeholder === 'string' ? this.placeholder : '';
    const hintText = typeof this.hint === 'string' ? this.hint : '';
    const errorText = typeof this.errorText === 'string' ? this.errorText : '';
    const hasLabel = labelText.length > 0 || this.slotPresence.has('label');
    const hasStart = this.slotPresence.has('start');
    const hasEnd = this.slotPresence.has('end');
    const supporting = formControlSupportingState({
      errorTextSlot: true,
      presence: this.slotPresence,
      idPrefix: this.idPrefix,
      hint: hintText,
      errorText,
      helpTextSlot: false,
    });
    this.localDescriptionIds = supporting.describedBy ?? '';
    const describedBy = supporting.describedBy;

    const labelId = `${this.idPrefix}-label`;
    const explicitAriaLabel =
      this.accessibleLabel === '' ? '' : normalizeLabel(this.accessibleLabel);
    const triggerAriaLabel =
      explicitAriaLabel !== undefined
        ? explicitAriaLabel
        : hasLabel
        ? undefined
        : placeholderText || this.localize('select');
    const triggerAriaLabelledBy =
      explicitAriaLabel === undefined && hasLabel ? labelId : undefined;
    const treeAriaLabel =
      explicitAriaLabel || labelText || this.localize('treeSelectTreeLabel');

    const hasSelection = this._values.length > 0;
    const entries = this.selectedTagEntries();
    const joinedSelectedLabels = formatPlainList(this.effectiveLocale, entries.map((entry) => entry.label), { type: 'unit' });
    const displayText = hasSelection
      ? this.labelForValue(this._values[0]!)
      : placeholderText || this.localize('select');

    const maxTags = finiteCount(this.maxTagCount, 3);
    const visibleTags = maxTags > 0 ? entries.slice(0, maxTags) : entries;
    const overflowCount = maxTags > 0 ? Math.max(0, entries.length - maxTags) : 0;
    const overflowText =
      overflowCount > 0
        ? this.localize('selectSelectedOverflow', undefined, {
            n: this.formatLocaleNumber(overflowCount),
          })
        : '';

    const showClear =
      this.withClear &&
      hasSelection &&
      !this.effectiveDisabled &&
      !this._readonly;

    // A closed popup renders no rows, so a large tree costs nothing until it opens.
    const showsRows = this._open || !this._popupHidden;
    const { rows } = showsRows ? this.currentVisibleProjection() : NO_ROWS;
    const clampedActive =
      rows.length === 0 ? -1 : this._activeIndex >= rows.length ? rows.length - 1 : this._activeIndex;
    const activeRowId = clampedActive >= 0 ? `${this.rowIdPrefix}-${clampedActive}` : undefined;
    const checkStates = showsRows
      ? this.checkStates(this._index, this._values, this.cascade, this._multiple)
      : NO_CHECK_STATES;

    const invalid =
      supporting.hasResolvedError ||
      (!isBarredFromValidation(this, this.internals) && this.hasInteracted && !this.validity.valid);
    const emptyText =
      this._searchQuery.trim().length > 0 ? this.localize('noMatches') : this.localize('noData');

    return html`<div part="form-control">
      <label
        id=${labelId}
        part="label form-control-label"
        for=${this.triggerId}
        ?hidden=${!hasLabel}
      >${labelText}<slot name="label"></slot></label>
      <div class="control" ?data-clearable=${showClear}>
        ${renderTreeSelectTrigger({
          triggerId: this.triggerId,
          popupId: this.popupId,
          treeId: this.treeId,
          activeRowId: this.searchable ? undefined : activeRowId,
          open: this._open,
          multiple: this._multiple,
          required: this.required,
          invalid,
          disabled: this.effectiveDisabled,
          readonly: this._readonly,
          hasSelection,
          hasStart,
          hasEnd,
          ariaLabel: triggerAriaLabel,
          ariaLabelledBy: triggerAriaLabelledBy,
          describedBy,
          displayText,
          joinedSelectedLabels,
          onClick: this.handleTriggerClick,
          onKeyDown: this.handleTriggerKeyDown,
          onFocus: this.handleInternalFocus,
          onBlur: this.handleInternalBlur,
        })}
        ${this._multiple && hasSelection
          ? renderTreeSelectTags({
              visibleTags,
              overflowCount,
              overflowText,
              interactive: !this.effectiveDisabled && !this._readonly,
              removeLabel: (label) =>
                this.localize('removeWithContext', undefined, { label }),
              onRemove: this.handleRemoveTag,
              onFocus: this.handleInternalFocus,
              onBlur: this.handleInternalBlur,
            })
          : nothing}
        ${showClear
          ? renderTreeSelectClearButton(
              this.localize('clear'),
              this.effectiveDisabled,
              this.handleClearClick,
              this.handleInternalFocus,
              this.handleInternalBlur,
            )
          : nothing}
      </div>
      ${renderTreeSelectPopup({
        disabled: this.effectiveDisabled,
        popupId: this.popupId,
        treeId: this.treeId,
        rowIdPrefix: this.rowIdPrefix,
        open: this._open,
        activeRowId,
        hidden: this._popupHidden,
        positioned: this._popupPositioned,
        searchable: this.searchable,
        searchQuery: this._searchQuery,
        searchPlaceholder: this.localize('treeSelectSearchPlaceholder'),
        searchAriaLabel: this.localize('treeSelectSearchLabel'),
        clearLabel: this.localize('clear'),
        multiple: this._multiple,
        treeAriaLabel,
        rows,
        activeIndex: clampedActive,
        checkStates,
        emptyText,
        loadingLabel: this.localize('loading'),
        loadErrorNodeId: this._loadErrorNodeId,
        loadErrorText: this.localize('treeSelectLoadChildrenError'),
        retryLabel: this.localize('retry'),
        onSearchInput: this.handleSearchInput,
        onSearchKeyDown: this.handleSearchKeyDown,
        onSearchClear: this.handleSearchClear,
        onTreeKeyDown: this.handleTreeKeyDown,
        onRowClick: this.handleRowClick,
        onToggleClick: this.handleToggleClick,
        onRetryLoad: this.handleRetryLoad,
        onFocus: this.handleInternalFocus,
        onBlur: this.handleInternalBlur,
      })}
      ${this._index.limitReached ? renderItemLimit(this, this._index.byId.size) : nothing}
      ${renderFormControlHintError({
        errorTextSlot: !this.slotPresence.hasResolved('error'),
        idPrefix: this.idPrefix,
        hint: hintText,
        errorText,
        hasHint: supporting.hasHint,
        hasError: supporting.hasError,
        helpTextSlot: false,
      })}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-tree-select': LyraTreeSelect;
  }
}

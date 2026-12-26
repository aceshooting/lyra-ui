import { html, nothing, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import {
  describesUnexposedRequired,
  formControlSupportingState,
  renderFormControlHintError,
} from '../../../internal/form-control-template.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { resolveCatalogListboxRenderState } from '../../../internal/list-navigation.js';
import type { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { styleMap } from '../../../internal/style-map.js';
import { bdi } from '../../../internal/bidi.js';
import { chevronIcon, closeIcon } from '../../../internal/icons.js';
import { renderInertPresentation } from '../../../internal/inert-presentation.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import type { OptionAdornmentCache } from '../../../internal/option-catalog-host.js';
import type { LyraOption } from '../combobox/option.class.js';
import {
  computeVirtualSelectWindow,
  type VirtualSelectProjection,
  type VirtualSelectWindow,
} from './select-catalog.js';
import type { SelectLifecycleController } from './select-lifecycle.js';
import type { SelectSelectionController } from './select-selection.js';
import { NO_CUSTOM_TAG } from './select-types.js';

const SELECT_LIST_ID = 'select-list';
const SELECT_TRIGGER_ID = 'select-trigger';
const SELECT_VALUE_TEXT_ID = 'select-value';

/** Context shared when rendering listbox option rows. */
export interface SelectRowRenderContext {
  readonly listId: string;
  readonly activeId: string;
  readonly chosen: ReadonlySet<LyraOption>;
  readonly isAvailable: (option: LyraOption) => boolean;
  readonly unknownOptionCache: ReadonlyMap<string, LyraOption>;
  readonly adornments: OptionAdornmentCache<LyraOption>;
  readonly notInCatalogLabel: () => string;
}

/** Renders one `[part="option"]` row (used by both standard and virtualized listboxes). */
function renderSelectOptionRow(
  option: LyraOption,
  rawIndex: number,
  ctx: SelectRowRenderContext,
  setSize?: number,
): TemplateResult {
  const id = `${ctx.listId}-opt-${rawIndex}`;
  const unknown = ctx.unknownOptionCache.get(option.value) === option;
  // Synthetic rows announce committed values as selected but are excluded from selectedOptions.
  const selected = unknown || ctx.chosen.has(option);
  const adornments = ctx.adornments.get(option);
  return html`<div
    part="option"
    id=${id}
    role="option"
    data-index=${rawIndex}
    data-value=${option.value}
    ?data-unknown-value=${unknown}
    title=${option.title || nothing}
    aria-selected=${selected ? 'true' : 'false'}
    aria-disabled=${ctx.isAvailable(option) ? 'false' : 'true'}
    aria-setsize=${setSize ?? nothing}
    aria-posinset=${setSize !== undefined ? rawIndex + 1 : nothing}
    ?data-active=${id === ctx.activeId}
  >
    ${adornments.start ? renderInertPresentation(adornments.start, { part: 'option-start' }) : ''}
    ${option.dotColor
      ? html`<span
          part="option-dot"
          style=${styleMap({ background: sanitizeCssColor(option.dotColor) ?? 'transparent' })}
        ></span>`
      : ''}
    <span part="option-label">
      <span>${bdi(option.label || option.value)}</span>
      ${option.sub ? html`<span part="option-sub">${bdi(option.sub)}</span>` : ''}
    </span>
    ${unknown ? html`<span part="option-badge">${ctx.notInCatalogLabel()}</span>` : ''}
    ${adornments.end ? renderInertPresentation(adornments.end, { part: 'option-end' }) : ''}
  </div>`;
}

/** Renders grouped option rows for the standard (non-virtualized) listbox. */
export function renderSelectRows(
  options: readonly LyraOption[],
  ctx: SelectRowRenderContext,
): TemplateResult[] {
  const out: TemplateResult[] = [];
  let currentGroup: string | undefined;
  let groupRows: TemplateResult[] = [];
  let groupIndex = 0;
  const flushGroup = (): void => {
    if (groupRows.length === 0) return;
    if (currentGroup) {
      const labelId = `${ctx.listId}-group-${groupIndex++}`;
      out.push(html`<div role="group" aria-labelledby=${labelId}>
        <div id=${labelId} class="group-label" part="group-label">${currentGroup}</div>
        ${groupRows}
      </div>`);
    } else {
      out.push(...groupRows);
    }
    groupRows = [];
  };
  options.forEach((option, index) => {
    if (option.group !== currentGroup) {
      flushGroup();
      currentGroup = option.group;
    }
    groupRows.push(renderSelectOptionRow(option, index, ctx));
  });
  flushGroup();
  return out;
}

/** Renders a bounded virtualized slice of options with CSP-safe spacer blocks and `aria-setsize`/`aria-posinset`. */
export function renderSelectVirtualRows(
  projection: VirtualSelectProjection,
  window: VirtualSelectWindow,
  totalOptionCount: number,
  activeEntryIndex: number,
  ctx: SelectRowRenderContext,
): TemplateResult {
  const { entries } = projection;
  const out: TemplateResult[] = [];
  const activeBefore = activeEntryIndex >= 0 && activeEntryIndex < window.start;
  const activeAfter = activeEntryIndex >= window.end && activeEntryIndex < entries.length;

  const renderEntry = (entryIndex: number): TemplateResult => {
    const entry = entries[entryIndex]!;
    if (entry.kind === 'group') {
      return html`<div
        id=${`${ctx.listId}-group-${entry.groupIndex}`}
        class="group-label"
        part="group-label"
        role="presentation"
      >${entry.label}</div>`;
    }
    return renderSelectOptionRow(entry.option, entry.rawIndex, ctx, totalOptionCount);
  };

  if (activeBefore) out.push(renderEntry(activeEntryIndex));
  if (window.topSpacerPx > 0) {
    out.push(html`<div class="virtual-spacer" aria-hidden="true" style=${styleMap({ blockSize: `${window.topSpacerPx}px` })}></div>`);
  }
  for (let i = window.start; i < window.end; i++) {
    out.push(renderEntry(i));
  }
  if (window.bottomSpacerPx > 0) {
    out.push(html`<div class="virtual-spacer" aria-hidden="true" style=${styleMap({ blockSize: `${window.bottomSpacerPx}px` })}></div>`);
  }
  if (activeAfter) out.push(renderEntry(activeEntryIndex));

  return html`${out}`;
}

/** Props for rendering one built-in multi-select tag chip. */
export interface SelectBuiltInTagProps {
  readonly title: string | undefined;
  readonly label: string;
  readonly unknown: boolean;
  readonly notInCatalogLabel: string;
  readonly removeLabel: string;
  readonly disabled: boolean;
  readonly onRemove: (event: Event) => void;
}

/** Renders one built-in `[part="tag"]` chip in `multiple` mode. */
export function renderSelectBuiltInTag(props: SelectBuiltInTagProps): TemplateResult {
  return html`<span part="tag tag__base" title=${props.title || nothing} ?data-unknown-value=${props.unknown}>
    <span part="tag-label"
      ><span part="tag__content" aria-hidden="true">${props.label}</span
      >${props.unknown
        ? html`<span part="unknown-value" aria-hidden="true">${props.notInCatalogLabel}</span>`
        : ''}</span
    >
    <button
      part="tag__remove-button tag__remove-button__base tag__remove-button__button"
      type="button"
      ?disabled=${props.disabled}
      aria-label=${props.removeLabel}
      @click=${props.onRemove}
    >
      ${closeIcon()}
    </button>
  </span>`;
}

/** Resolves the hidden required-description ID for single-option `<lr-select>`, suppressing it
 *  when `errorText` already carries either the select's own required message or the generic
 *  `fieldRequired` wording forwarded by a composing catalog picker. */
export function selectRequiredTextId(
  triggerId: string,
  requiredCue: string | false,
  errorText: string,
  fallbackRequired: () => string,
): string {
  if (!describesUnexposedRequired(requiredCue, errorText)) return '';
  if (errorText && !describesUnexposedRequired(fallbackRequired(), errorText)) return '';
  return `${triggerId}-required`;
}

/** Props for rendering the trigger button of `<lr-select>`. */
export interface SelectTriggerRenderProps {
  readonly triggerId: string;
  readonly valueTextId: string;
  readonly listId: string;
  readonly title: string;
  readonly isSingleOption: boolean;
  readonly open: boolean;
  readonly activeId: string;
  readonly ariaLabel: string | typeof nothing;
  readonly describedBy: string;
  readonly required: boolean;
  readonly invalid: boolean;
  readonly disabled: boolean;
  readonly autofocus: boolean;
  readonly hasStartAdornment: boolean;
  readonly hasEndAdornment: boolean;
  readonly multiple: boolean;
  readonly hasValue: boolean;
  readonly singleValueUnknown: boolean;
  readonly selectedLabel: string;
  readonly selectedLabels: string;
  readonly emptyDisplayText: string;
  readonly notInCatalogLabel: string;
  readonly onClick: () => void;
  readonly onKeyDown: (event: KeyboardEvent) => void;
  readonly onFocus: (event: FocusEvent) => void;
  readonly onBlur: (event: FocusEvent) => void;
}

/** Renders the `[part="trigger"]` button, its inert adornments, display value, and expand icon. */
export function renderSelectTrigger(props: SelectTriggerRenderProps): TemplateResult {
  return html`<button
    id=${props.triggerId}
    part="trigger"
    type="button"
    title=${props.title || nothing}
    role=${props.isSingleOption ? 'button' : 'combobox'}
    aria-haspopup=${props.isSingleOption ? nothing : 'listbox'}
    aria-expanded=${props.isSingleOption ? nothing : props.open ? 'true' : 'false'}
    aria-controls=${props.isSingleOption ? nothing : props.listId}
    aria-activedescendant=${props.isSingleOption ? nothing : props.activeId || nothing}
    aria-label=${props.ariaLabel}
    aria-describedby=${props.describedBy || nothing}
    aria-required=${props.isSingleOption ? nothing : props.required ? 'true' : 'false'}
    aria-invalid=${props.invalid ? 'true' : 'false'}
    ?disabled=${props.disabled}
    ?autofocus=${props.autofocus}
    @click=${props.onClick}
    @keydown=${props.onKeyDown}
    @focus=${props.onFocus}
    @blur=${props.onBlur}
    ><span
      part="start"
      aria-hidden="true"
      inert
      ?hidden=${!props.hasStartAdornment}
      ><slot name="start"></slot
      ><slot part="prefix" name="prefix"></slot
    ></span
    ><span
      id=${props.valueTextId}
      class=${props.multiple && props.hasValue ? 'trigger-label sr-only' : 'trigger-label'}
      part="display-input"
      ?data-placeholder=${!props.hasValue}
      ?data-unknown-value=${props.singleValueUnknown}
      >${props.hasValue && !props.multiple
        ? bdi(props.selectedLabel)
        : props.multiple && props.hasValue
        ? props.selectedLabels
        : props.emptyDisplayText}${props.singleValueUnknown
        ? html`<span part="unknown-value">${props.notInCatalogLabel}</span>`
        : ''}</span
    ><span
      part="end"
      aria-hidden="true"
      inert
      ?hidden=${!props.hasEndAdornment}
      ><slot name="end"></slot
      ><slot part="suffix" name="suffix"></slot
    ></span
    >${props.isSingleOption
      ? nothing
      : html`<span part="expand-icon" aria-hidden="true" inert
          ><slot name="expand-icon">${chevronIcon()}</slot></span
        >`
  }</button>`;
}

/** Renders the `[part="clear-button"]` sibling control when `with-clear`/`clearable` is active. */
export function renderSelectClearButton(
  disabled: boolean,
  label: string,
  onClick: (event: Event) => void,
): TemplateResult {
  return html`<button
    part="clear-button"
    type="button"
    ?disabled=${disabled}
    aria-label=${label}
    @click=${onClick}
  >
    <span aria-hidden="true" inert><slot name="clear-icon">${closeIcon()}</slot></span>
  </button>`;
}

export interface SelectRenderHost extends HTMLElement {
  readonly title: string;
  readonly label: string;
  readonly placeholder: string;
  readonly hint: string;
  readonly helpText: string;
  readonly errorText: string;
  readonly withLabel: boolean;
  readonly withHint: boolean;
  readonly withClear: boolean;
  readonly clearable: boolean;
  readonly loading: boolean;
  readonly open: boolean;
  readonly multiple: boolean;
  readonly required: boolean;
  readonly autofocus: boolean;
  readonly virtualize: boolean;
  readonly maxOptionsVisible: number;
  readonly effectiveDisabled: boolean;
}

export interface SelectRenderState {
  readonly effectiveLocale: string;
  readonly activeIndex: number;
  readonly listboxHidden: boolean;
  readonly listboxRendered: boolean;
  readonly listboxPositioned: boolean;
  readonly invalidState: boolean;
  readonly virtualScrollTop: number;
  readonly slotPresence: SlotPresenceController;
  readonly labelFor: (value: string, occurrenceIndex?: number) => string;
  readonly onClear: (button?: HTMLElement) => void;
  readonly localize: (
    key: 'clear' | 'fieldRequired' | 'loading' | 'notInCatalog' | 'removeWithContext' | 'select' | 'selectSelectedOverflow' | 'selectValueMissing',
    fallback?: string,
    values?: Record<string, string | number>,
  ) => string;
  readonly onTriggerClick: () => void;
  readonly onKeyDown: (event: KeyboardEvent) => void;
  readonly onTriggerFocus: (event: FocusEvent) => void;
  readonly onTriggerBlur: (event: FocusEvent) => void;
  readonly onListboxMouseDown: (event: MouseEvent) => void;
  readonly onListboxClick: (event: MouseEvent) => void;
  readonly onSlotChange: (event: Event) => void;
}

function renderSelectListboxContent(
  host: SelectRenderHost,
  sel: SelectSelectionController,
  life: SelectLifecycleController,
  view: SelectRenderState,
  options: readonly LyraOption[],
  active: LyraOption | undefined,
  activeId: string,
  isAvailable: (option: LyraOption) => boolean,
): TemplateResult {
  const ctx: SelectRowRenderContext = {
    listId: SELECT_LIST_ID,
    activeId,
    chosen: new Set(sel.selectedOptions),
    isAvailable,
    unknownOptionCache: sel.unknownOptionCache,
    adornments: sel.adornments,
    notInCatalogLabel: () => view.localize('notInCatalog'),
  };
  if (host.virtualize) {
    const projection = sel.virtualProjection;
    const win = computeVirtualSelectWindow(
      projection.entries.length,
      view.virtualScrollTop,
      life.virtualViewportHeight,
      life.virtualRowHeight,
    );
    life.lastVirtualSliceKey = `${win.start}:${win.end}`;
    const activeEntryIndex = active ? (projection.optionEntryIndex.get(active) ?? -1) : -1;
    return renderSelectVirtualRows(projection, win, options.length, activeEntryIndex, ctx);
  }
  const overflow = sel.optionWindow.overflow;
  return html`${renderSelectRows(options, ctx)}${overflow > 0
    ? html`<div part="option-overflow">${view.localize('selectSelectedOverflow', undefined, { n: getNumberFormat(view.effectiveLocale).format(overflow) })}</div>`
    : nothing}`;
}

function renderSelectTagItem(
  host: SelectRenderHost,
  sel: SelectSelectionController,
  view: SelectRenderState,
  value: string,
  index: number,
  position: number,
): unknown {
  const slot = sel.selectedSlots[index];
  const option = (slot?.value === value ? slot : undefined) ?? sel.optionIndex.values.get(value);
  if (option) {
    const custom = sel.customTag(option, position);
    if (custom !== NO_CUSTOM_TAG) return custom;
  }
  const label = view.labelFor(value, index);
  const unknown = sel.isUnknownValue(value, index);
  return renderSelectBuiltInTag({
    title: option?.title,
    label,
    unknown,
    notInCatalogLabel: unknown ? view.localize('notInCatalog') : '',
    removeLabel: view.localize('removeWithContext', undefined, { label }),
    disabled: host.effectiveDisabled,
    onRemove: (event: Event) => sel.removeTag(value, index, position, event),
  });
}

/** Renders the full `<lr-select>` shadow DOM template. */
export function renderSelectTemplate(
  host: SelectRenderHost,
  sel: SelectSelectionController,
  life: SelectLifecycleController,
  view: SelectRenderState,
): TemplateResult {
  const options = sel.listboxOptions;
  const renderState = resolveCatalogListboxRenderState({
    owner: host,
    options,
    listId: SELECT_LIST_ID,
    virtualize: host.virtualize,
    needsListboxState: host.open || view.activeIndex >= 0 || view.listboxRendered,
    activeIndex: view.activeIndex,
    activeOption: sel.activeOption,
    getNavigable: () => sel.navigableOptions(options),
  });
  const active = renderState.active;
  const activeId = renderState.activeId;
  const selected = sel.effectiveSelected;
  const selectedLabel = selected.length > 0 ? view.labelFor(selected[0]!) : '';
  const hasValue = selected.length > 0;
  const emptyDisplayText = host.loading ? view.localize('loading') : host.placeholder;
  const singleValueUnknown = hasValue && !host.multiple && sel.isUnknownValue(selected[0]!);
  const entries = host.multiple && hasValue ? sel.selectionEntries() : [];
  const shownEntries = host.maxOptionsVisible > 0 ? entries.slice(0, host.maxOptionsVisible) : entries;
  const overflow = entries.length - shownEntries.length;
  const showClear = (host.withClear || host.clearable) && hasValue;
  const isSingleOption = Boolean(sel.onlyOption);
  const supporting = formControlSupportingState({
    presence: view.slotPresence,
    idPrefix: 'select',
    hint: host.hint,
    errorText: host.errorText,
    withHint: host.withHint,
    helpText: host.helpText,
  });
  const hasNamedLabel = view.slotPresence.has('label') || Boolean(normalizeLabel(host.label));
  const hasLabel = hasNamedLabel || host.withLabel;
  const requiredCue = host.required && isSingleOption && view.localize('selectValueMissing');
  const requiredTextId = selectRequiredTextId(
    SELECT_TRIGGER_ID,
    requiredCue,
    host.errorText,
    () => view.localize('fieldRequired'),
  );
  const describedBy = [
    requiredTextId,
    host.multiple && hasValue ? SELECT_VALUE_TEXT_ID : '',
    supporting.describedBy,
  ].filter(Boolean).join(' ');
  life.localDescriptionIds = describedBy;

  return html`<div part="form-control"
      ><label part="form-control-label" for=${SELECT_TRIGGER_ID} ?hidden=${!hasLabel}
        ><span part="label">${host.label}<slot name="label"></slot></span
      ></label
      >${requiredTextId
        ? html`<span id=${requiredTextId} class="sr-only">${requiredCue}</span>`
        : nothing
      }<div
        class="control"
        part="combobox form-control-input"
        ?data-clearable=${showClear}
        >${renderSelectTrigger({
          triggerId: SELECT_TRIGGER_ID,
          valueTextId: SELECT_VALUE_TEXT_ID,
          listId: SELECT_LIST_ID,
          title: host.title,
          isSingleOption,
          open: host.open,
          activeId,
          ariaLabel: hostAriaLabel(host) ??
            (hasNamedLabel ? nothing : normalizeLabel(host.placeholder) ?? view.localize('select')),
          describedBy,
          required: host.required,
          invalid: supporting.hasError || view.invalidState,
          disabled: host.effectiveDisabled,
          autofocus: host.autofocus,
          hasStartAdornment: view.slotPresence.has('start') || view.slotPresence.has('prefix'),
          hasEndAdornment: view.slotPresence.has('end') || view.slotPresence.has('suffix'),
          multiple: host.multiple,
          hasValue,
          singleValueUnknown,
          selectedLabel,
          selectedLabels: sel.selectedLabels,
          emptyDisplayText,
          notInCatalogLabel: singleValueUnknown ? view.localize('notInCatalog') : '',
          onClick: view.onTriggerClick,
          onKeyDown: view.onKeyDown,
          onFocus: view.onTriggerFocus,
          onBlur: view.onTriggerBlur,
        })
        }${host.multiple && hasValue
          ? html`<span part="tags"
              >${shownEntries.map(({ value, index }, position) =>
                renderSelectTagItem(host, sel, view, value, index, position)
              )}${overflow > 0
                ? html`<span
                    part="tag tag-overflow tag__base"
                    aria-hidden="true"
                    ><span part="tag__content" aria-hidden="true"
                      >${view.localize('selectSelectedOverflow', undefined, {
                        n: getNumberFormat(view.effectiveLocale).format(overflow),
                      })}</span
                    ></span
                  >`
                : ''}</span
            >`
          : nothing
        }${showClear
          ? renderSelectClearButton(host.effectiveDisabled, view.localize('clear'), (e: Event) => {
              e.stopPropagation();
              view.onClear(e.currentTarget as HTMLButtonElement);
            })
          : ''
      }</div
      ><div
        part="listbox"
        ?hidden=${view.listboxHidden}
        ?data-positioned=${live(view.listboxPositioned)}
        id=${SELECT_LIST_ID}
        role="listbox"
        aria-multiselectable=${host.multiple ? 'true' : 'false'}
        @mousedown=${view.onListboxMouseDown}
        @click=${view.onListboxClick}
        @scroll=${life.onListboxScroll}
        ><span class="glass-scroll-layer" aria-hidden="true"></span
        >${view.listboxRendered
          ? renderSelectListboxContent(host, sel, life, view, options, active, activeId, renderState.isAvailable)
          : nothing
      }</div
      >${renderFormControlHintError({
        ...supporting,
        idPrefix: 'select',
        hint: host.hint || host.helpText,
        errorText: host.errorText,
        helpTextSlot: true,
      })
    }</div
    ><slot
      @slotchange=${view.onSlotChange}
      @lr-option-change=${sel.onOptionChange}
      hidden
    ></slot>`;
}

import { html, nothing, type TemplateResult } from 'lit';
import { composedContains } from '../../../internal/composed-tree.js';
import { bdi } from '../../../internal/bidi.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import {
  EMPTY_DATE_PRESETS,
  formatFilterDisplayValue,
  isFilterValueEmpty,
  type LyraFilterBarControlDefinition,
} from './filter-bar-value.js';
import type {
  LyraFilterBarCheckboxMenuDefinition,
  LyraFilterBarCustomControlContext,
  LyraFilterBarCustomDefinition,
  LyraFilterBarFieldValue,
  LyraFilterBarFilterDefinition,
  LyraFilterBarOption,
  LyraFilterBarTextDefinition,
} from './filter-bar-types.js';

const SELECT_EXPORT_PARTS = [
  'form-control-label: filter-control-label',
  'trigger: filter-control-field',
  'display-input: filter-control-input',
  'start: filter-control-start',
  'end: filter-control-end',
  'listbox: filter-control-listbox',
  'option: filter-control-option',
  'clear-button: filter-control-clear-button',
  'expand-icon: filter-control-expand-icon',
  'error: filter-control-error',
  'hint: filter-control-hint',
].join(', ');

const COMBOBOX_EXPORT_PARTS = [
  'form-control-label: filter-control-label',
  'combobox: filter-control-field',
  'combobox-input: filter-control-input',
  'start: filter-control-start',
  'end: filter-control-end',
  'listbox: filter-control-listbox',
  'option: filter-control-option',
  'tags: filter-control-tags',
  'tag: filter-control-tag',
  'tag-overflow: filter-control-tag-overflow',
  'tag-label: filter-control-tag-label',
  'tag__remove-button: filter-control-tag-remove-button',
  'tag__remove-button__base: filter-control-tag-remove-button-base',
  'clear-button: filter-control-clear-button',
  'expand-icon: filter-control-expand-icon',
  'error: filter-control-error',
  'hint: filter-control-hint',
].join(', ');

const INPUT_EXPORT_PARTS = [
  'form-control-label: filter-control-label',
  'input-wrapper: filter-control-field',
  'input: filter-control-input',
  'start: filter-control-start',
  'end: filter-control-end',
  'clear-button: filter-control-clear-button',
  'error: filter-control-error',
  'hint: filter-control-hint',
].join(', ');

const CHECKBOX_MENU_EXPORT_PARTS = ['base: filter-control-listbox'].join(', ');

const CHECKBOX_MENU_TRIGGER_EXPORT_PARTS = [
  'base: filter-control-field',
  'start: filter-control-start',
  'label: filter-control-label-group',
  'caret: filter-control-expand-icon',
].join(', ');

const DATE_INPUT_EXPORT_PARTS = [
  'form-control-label: filter-control-label',
  'input-wrapper: filter-control-field',
  'input: filter-control-input',
  'start: filter-control-start',
  'end: filter-control-end',
  'clear-button: filter-control-clear-button',
  'expand-button: filter-control-expand-button',
  'expand-icon: filter-control-expand-icon',
  'popup: filter-control-popup',
  'error: filter-control-error',
  'hint: filter-control-hint',
].join(', ');

export const SAFE_FILTER_ID_PART = /^[a-zA-Z][a-zA-Z0-9_-]*$/;

const CHIP_KEY_SENTINEL = '\uFDD0';
const CHIP_VALUE_SENTINEL = '\uFDD1';
const CHIP_SENTINEL_SPLIT = /(\uFDD0|\uFDD1)/;

/** Whether a focusout only moved focus between two parts of the same composed control. */
export function focusStaysInside(event: Event): boolean {
  const field = event.currentTarget as Partial<Element> | null;
  const next = (event as FocusEvent).relatedTarget as Partial<Element> | null;
  return (
    field?.nodeType === 1 &&
    next?.nodeType === 1 &&
    composedContains(field as Element, next as Element)
  );
}

function labelRouting(
  def: Pick<LyraFilterBarCheckboxMenuDefinition, 'label' | 'placeholder' | 'labelVisibility'>,
): {
  readonly label: string;
  readonly placeholder: string;
  readonly accessibleLabel: string | typeof nothing;
} {
  const hidden = def.labelVisibility === 'hidden';
  return {
    label: hidden ? '' : def.label,
    placeholder: def.placeholder || (hidden ? def.label : ''),
    accessibleLabel: hidden ? def.label : nothing,
  };
}

function labelAutoAttribute(
  def: Pick<LyraFilterBarCheckboxMenuDefinition, 'labelVisibility'>,
): boolean {
  return def.labelVisibility === 'auto';
}

function renderStartAdornment(
  icon: unknown,
  slotName = 'start',
): TemplateResult | typeof nothing {
  return icon === undefined || icon === null
    ? nothing
    : html`<span slot=${slotName} aria-hidden="true" inert>${icon}</span>`;
}

function renderOption(option: LyraFilterBarOption): TemplateResult {
  return html`<lr-option
    value=${option.value}
    search-text=${option.searchText ?? nothing}
    ?disabled=${option.disabled === true}
    >${renderStartAdornment(option.icon)}${option.label}</lr-option
  >`;
}

/**
 * Formats an active-filter chip using a localized `{key}` / `{value}` template while preserving
 * `<bdi>` isolation around both caller strings in any word order.
 */
export function renderActiveFilterChipContent(
  localizeChipLabel: (values: { key: string; value: string }) => string,
  label: string,
  display: string,
): Array<TemplateResult | string> {
  const formatted = localizeChipLabel({ key: CHIP_KEY_SENTINEL, value: CHIP_VALUE_SENTINEL });
  return formatted.split(CHIP_SENTINEL_SPLIT).map((part) => {
    if (part === CHIP_KEY_SENTINEL) return bdi(label);
    if (part === CHIP_VALUE_SENTINEL) return bdi(display);
    return part;
  });
}

export interface FilterBarControlHost {
  readonly strings?: Partial<LyraLocaleStrings>;
  readonly disabled: boolean;
  readonly effectiveLocale: string;
  readonly touchedFilters: ReadonlySet<string>;
  readonly schemaGeneration: number;
  readonly schemaSignal: AbortSignal;
  hasFilterDefinition(def: LyraFilterBarFilterDefinition): boolean;
  valueFor(def: LyraFilterBarFilterDefinition): LyraFilterBarFieldValue;
  renderedValue(id: string, committed: LyraFilterBarFieldValue): LyraFilterBarFieldValue;
  localizeFieldRequired(): string;
  markTouched(id: string): void;
  onFieldFocusout(id: string, event?: Event): void;
  onControlChange(def: LyraFilterBarFilterDefinition, e: Event): void;
  onCustomControlChange(def: LyraFilterBarCustomDefinition, generation: number, e: Event): void;
  setCustomContextValue(
    def: LyraFilterBarCustomDefinition,
    generation: number,
    value: LyraFilterBarFieldValue,
    supersedePending?: boolean,
  ): void;
  onTextInput(def: LyraFilterBarTextDefinition, e: Event): void;
  flushDebounce(id: string): void;
  onCheckboxMenuToggle(def: LyraFilterBarCheckboxMenuDefinition, event: Event): void;
}

export function renderCheckboxMenu(
  host: FilterBarControlHost,
  def: LyraFilterBarCheckboxMenuDefinition,
  value: LyraFilterBarFieldValue,
  errorText: string,
  precomputedDisplay?: string,
): TemplateResult {
  const selected = Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];
  const selectedValues = new Set(selected);
  const size = def.size ?? 'm';
  const routing = labelRouting(def);
  const summary =
    selected.length > 0
      ? (precomputedDisplay ?? formatFilterDisplayValue(def, value, host.effectiveLocale))
      : routing.placeholder;
  const showLabel = def.labelVisibility !== 'hidden' || summary !== def.label;
  return html`<div
    part="filter-control"
    class="checkbox-menu"
    ?data-label-auto=${labelAutoAttribute(def)}
  ><lr-dropdown
      .strings=${host.strings}
      without-arrow
      exportparts=${CHECKBOX_MENU_EXPORT_PARTS}
      data-filter-id=${def.filterId}
      aria-label=${def.label}
      stay-open-on-select
      .size=${size}
      ?disabled=${host.disabled}
      @focusout=${(e: Event) => host.onFieldFocusout(def.filterId, e)}
    ><lr-button
        .strings=${host.strings}
        slot="trigger"
        exportparts=${CHECKBOX_MENU_TRIGGER_EXPORT_PARTS}
        appearance="outlined"
        with-caret
        .size=${size}
        ?disabled=${host.disabled}
        >${renderStartAdornment(def.icon)}${showLabel
          ? html`<span
              part="filter-control-label"
              class=${def.labelVisibility === 'hidden' ? 'sr-only' : ''}
              >${def.label}</span
            >`
          : nothing}${summary
          ? html`<span part="filter-control-input">${summary}</span>`
          : nothing}${errorText
          ? html`<span class="sr-only">${errorText}</span>`
          : nothing}</lr-button
      >${def.options.map(
        (option) => html`<lr-dropdown-item
          .strings=${host.strings}
          part="filter-control-option"
          type="checkbox"
          value=${option.value}
          ?checked=${selectedValues.has(option.value)}
          ?disabled=${option.disabled === true}
          @lr-menu-item-change-request=${(event: Event) => host.onCheckboxMenuToggle(def, event)}
          >${renderStartAdornment(option.icon, 'icon')}${option.label}</lr-dropdown-item
        >`,
      )}</lr-dropdown
    >${errorText
      ? html`<span part="filter-control-error" aria-hidden="true">${errorText}</span>`
      : nothing}</div>`;
}

export function renderFilterControl(
  host: FilterBarControlHost,
  def: LyraFilterBarControlDefinition,
  precomputedDisplay?: string,
): TemplateResult {
  const value = host.valueFor(def);
  const missing = Boolean(def.required) && isFilterValueEmpty(def, value);
  const errorText =
    host.touchedFilters.has(def.filterId) && missing ? host.localizeFieldRequired() : '';
  const onChange = (e: Event) => host.onControlChange(def, e);
  const onFocusout = (e: Event) => {
    if (!focusStaysInside(e)) host.markTouched(def.filterId);
  };

  if (def.type === 'custom') {
    const custom = def.custom;
    const generation = host.schemaGeneration;
    const signal = host.schemaSignal;
    const onCustomValueChange = (e: Event) => host.onCustomControlChange(def, generation, e);
    const effectiveValue = host.renderedValue(def.filterId, value);
    const context: LyraFilterBarCustomControlContext = {
      filterId: def.filterId,
      label: def.label,
      definition: def,
      value: effectiveValue,
      disabled: host.disabled,
      required: Boolean(def.required),
      errorText,
      signal,
      generation,
      setValue: (next) => host.setCustomContextValue(def, generation, next, true),
      onValueChange: onCustomValueChange,
      onInput: onCustomValueChange,
      onChange: onCustomValueChange,
      onFocusout: () => {
        if (
          generation === host.schemaGeneration &&
          !signal.aborted &&
          host.hasFilterDefinition(def)
        ) {
          host.onFieldFocusout(def.filterId);
        }
      },
    };
    return html`<div part="filter-control" data-filter-id=${def.filterId}>${custom.render(context)}</div>`;
  }

  if (def.type === 'checkbox-menu') {
    return renderCheckboxMenu(host, def, value, errorText, precomputedDisplay);
  }

  const routing = labelRouting(def);

  if (def.type === 'combobox') {
    const multiple = Boolean(def.multiple);
    const effectiveValue = host.renderedValue(def.filterId, value);
    const comboValue = multiple
      ? Array.isArray(effectiveValue)
        ? effectiveValue
        : []
      : typeof effectiveValue === 'string'
        ? effectiveValue
        : undefined;
    return html`<lr-combobox
      .strings=${host.strings}
      part="filter-control"
      exportparts=${COMBOBOX_EXPORT_PARTS}
      data-filter-id=${def.filterId}
      ?data-label-auto=${labelAutoAttribute(def)}
      .label=${routing.label}
      aria-label=${routing.accessibleLabel}
      placeholder=${routing.placeholder}
      ?multiple=${multiple}
      ?required=${Boolean(def.required)}
      ?clearable=${Boolean(def.clearable)}
      .size=${def.size ?? 'm'}
      .emptyText=${def.emptyText}
      .errorText=${errorText}
      .value=${comboValue}
      ?disabled=${host.disabled}
      @change=${onChange}
      @focusout=${(e: Event) => host.onFieldFocusout(def.filterId, e)}
      >${renderStartAdornment(def.icon)}${(def.options ?? []).map((o) => renderOption(o))}</lr-combobox
    >`;
  }

  if (def.type === 'text') {
    return html`<lr-input
      .strings=${host.strings}
      part="filter-control"
      exportparts=${INPUT_EXPORT_PARTS}
      data-filter-id=${def.filterId}
      ?data-label-auto=${labelAutoAttribute(def)}
      type=${def.inputType ?? 'text'}
      .label=${routing.label}
      aria-label=${routing.accessibleLabel}
      placeholder=${routing.placeholder}
      ?required=${Boolean(def.required)}
      ?clearable=${Boolean(def.clearable)}
      .size=${def.size ?? 'm'}
      .errorText=${errorText}
      ?disabled=${host.disabled}
      @lr-input=${(e: Event) => {
        e.stopPropagation();
        host.onTextInput(def, e);
      }}
      @lr-change=${(e: Event) => {
        e.stopPropagation();
        host.flushDebounce(def.filterId);
      }}
      @focusout=${(e: Event) => host.onFieldFocusout(def.filterId, e)}
      >${renderStartAdornment(def.icon)}</lr-input
    >`;
  }

  if (def.type === 'date' || def.type === 'date-range') {
    return html`<lr-date-input
      .strings=${host.strings}
      part="filter-control"
      exportparts=${DATE_INPUT_EXPORT_PARTS}
      data-filter-id=${def.filterId}
      ?data-label-auto=${labelAutoAttribute(def)}
      .label=${routing.label}
      aria-label=${routing.accessibleLabel}
      placeholder=${routing.placeholder}
      .mode=${def.type === 'date-range' ? 'range' : 'single'}
      .min=${def.min || ''}
      .max=${def.max || ''}
      ?with-clear=${Boolean(def.clearable)}
      .size=${def.size ?? 'm'}
      .presets=${def.type === 'date-range' ? (def.presets ?? EMPTY_DATE_PRESETS) : EMPTY_DATE_PRESETS}
      ?required=${Boolean(def.required)}
      .errorText=${errorText}
      .value=${typeof value === 'string' ? value : ''}
      ?disabled=${host.disabled}
      @change=${onChange}
      @focusout=${onFocusout}
      >${renderStartAdornment(def.icon)}</lr-date-input
    >`;
  }

  return html`<lr-select
    .strings=${host.strings}
    part="filter-control"
    exportparts=${SELECT_EXPORT_PARTS}
    data-filter-id=${def.filterId}
    ?data-label-auto=${labelAutoAttribute(def)}
    .label=${routing.label}
    aria-label=${routing.accessibleLabel}
    placeholder=${routing.placeholder}
    ?required=${Boolean(def.required)}
    ?clearable=${Boolean(def.clearable)}
    .size=${def.size ?? 'm'}
    .errorText=${errorText}
    .value=${typeof value === 'string' ? value : undefined}
    ?disabled=${host.disabled}
    @change=${onChange}
    @focusout=${onFocusout}
    >${renderStartAdornment(def.icon)}${(def.options ?? []).map((o) => renderOption(o))}</lr-select
  >`;
}

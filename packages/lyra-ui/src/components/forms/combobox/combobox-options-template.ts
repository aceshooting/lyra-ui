import { html, nothing, type TemplateResult } from 'lit';
import { closeIcon } from '../../../internal/icons.js';
import { isOptionElement as isLyraOptionElement } from '../../../internal/option-selection.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { styleMap } from '../../../internal/style-map.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { renderInertPresentation } from '../../../internal/inert-presentation.js';
import { bdi } from '../../../internal/bidi.js';
import type { ComboboxSourceRow } from './combobox-types.js';
import type { ComboboxOptionCatalog } from './combobox-option-catalog.js';

/**
 * Wraps a string or number row adornment in its own span. The `option-start`/`option-end` parts are
 * centred flex containers, so a bare text node there is an anonymous flex item that is clipped on
 * both sides; an element child gets the part's `> *` ellipsis rule. Nodes and templates pass
 * through unchanged, so icon adornments gain no extra box.
 */
function adornmentContent(value: unknown): unknown {
  return typeof value === 'string' || typeof value === 'number' ? html`<span>${value}</span>` : value;
}

export function renderComboboxRows(
  catalog: ComboboxOptionCatalog,
  listId: string,
  rowHtml: ReadonlyMap<ComboboxSourceRow, string>,
  rows: readonly ComboboxSourceRow[],
  activeId: string
): TemplateResult[] {
  const out: TemplateResult[] = [];
  let currentGroup: string | undefined;
  let currentGroupRows: TemplateResult[] = [];
  let groupIndex = 0;
  const selectedSet = new Set(catalog.committed);
  const flushGroup = (): void => {
    if (!currentGroupRows.length) return;
    if (currentGroup) {
      const labelId = `${listId}-group-${groupIndex++}`;
      out.push(html`<div role="group" aria-labelledby=${labelId}>
          <div id=${labelId} part="group-label" class="group-label">${currentGroup}</div>
          ${currentGroupRows}
        </div>`);
    } else {
      out.push(...currentGroupRows);
    }
    currentGroupRows = [];
  };
  rows.forEach((o, i) => {
    if (o.group !== currentGroup) {
      flushGroup();
      currentGroup = o.group;
    }
    const id = `${listId}-opt-${i}`;
    const sourceOption = catalog.optionByRow.get(o);
    const richHtml = rowHtml.get(o);
    const selected = catalog.host.multiple || catalog.host.source || o.unknownValue !== undefined
      ? selectedSet.has(o.value)
      : catalog.singleOption !== undefined && sourceOption === catalog.singleOption;
    if (selected && !catalog.host.multiple) selectedSet.delete(o.value);
    currentGroupRows.push(
      html`<div
          part="option"
          id=${id}
          role="option"
          data-index=${i}
          data-value=${o.value}
          ?data-create=${o.createInput !== undefined}
          ?data-unknown-value=${o.unknownValue !== undefined}
          title=${o.title || nothing}
          aria-selected=${selected ? 'true' : 'false'}
          aria-disabled=${o.disabled ? 'true' : 'false'}
          aria-label=${o.accessibleLabel || nothing}
          ?data-active=${id === activeId}
        >
          ${o.start
            ? renderInertPresentation(adornmentContent(o.start), { part: 'option-start' })
            : ''}
          ${o.icon
            ? renderInertPresentation(o.icon, { part: 'option-icon' })
            : ''}
          ${o.dotColor
            ? html`<span
                part="option-dot"
                style=${styleMap({ background: sanitizeCssColor(o.dotColor) ?? 'transparent' })}
              ></span>`
            : ''}
          <span part="option-label">
            ${richHtml === undefined
              ? html`<span>${bdi(o.label)}</span>`
              : html`<span class="sr-only">${bdi(o.label)}</span
                ><span part="option-html" aria-hidden="true" dir="auto">${unsafeHTML(richHtml)}</span>`}
            ${o.sub ? html`<span part="option-sub">${bdi(o.sub)}</span>` : ''}
          </span>
          ${o.badge != null
            ? html`<span part="option-badge">${o.badge}</span>`
            : ''}
          ${o.end
            ? renderInertPresentation(adornmentContent(o.end), { part: 'option-end' })
            : ''}
        </div>`
      );
  });
  flushGroup();
  return out;
}

/** One built-in selected chip, or the consumer's safe Lit/DOM/text replacement. */
export function renderComboboxTag(
  catalog: ComboboxOptionCatalog,
  value: string,
  index: number,
  removeValueAt: (index: number) => void,
  focusInputSilently: () => void,
): unknown {
  const occurrence = catalog.occurrences[index];
  const option = isLyraOptionElement(occurrence) ? occurrence : catalog.optionIndex.values.get(value);
  if (catalog.host.getTag && option) return catalog.host.getTag(option, index);
  const label = catalog.labelFor(value, index);
  const unknown = catalog.isUnknownValue(value);
  return html`<span part="tag" title=${option?.title || nothing} ?data-unknown-value=${unknown}>
      <span part="tag-label"
        ><span part="tag__content" aria-hidden="true">${label}</span
        >${unknown
          ? html`<span part="unknown-value">${catalog.localize('notInCatalog')}</span>`
          : ''}</span
      >
      <button
        part="tag__remove-button tag__remove-button__button"
        type="button"
        ?disabled=${catalog.host.effectiveDisabled || catalog.host.readonly}
        aria-label=${catalog.localize('removeWithContext', undefined, { label })}
        @click=${(event: Event) => {
          event.stopPropagation();
          // A second click before Lit rerenders could remove the next tag at this index.
          if (catalog.selected[index] !== value) return;
          const button = event.currentTarget as HTMLButtonElement;
          const retainsFocus = button.matches(':focus') ? captureFocusContinuity(catalog.host) : undefined;
          removeValueAt(index);
          if (retainsFocus) {
            // If removal drops the focused button, move to its replacement or the input.
            void catalog.host.updateComplete.then(() => {
              if (!retainsFocus() || (button.isConnected && shadowFocusTarget(catalog.host) === button)) return;
              const buttons = catalog.host.renderRoot.querySelectorAll<HTMLButtonElement>('[part~="tag__remove-button"]');
              const next = buttons[Math.min(index, buttons.length - 1)];
              // Falling back to the input must not open a listbox the removal left closed.
              if (next) next.focus();
              else focusInputSilently();
            });
          }
        }}
      >
        <span part="tag__remove-button__base">${closeIcon()}</span>
      </button>
    </span>`;
}

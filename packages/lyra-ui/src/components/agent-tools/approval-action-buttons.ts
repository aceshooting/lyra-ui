import { html, nothing, type TemplateResult } from 'lit';
import { preventHeldPress } from '../../internal/key-guards.js';
import type { LyraLocaleStrings } from '../../internal/localization.js';
import type { ButtonAppearance } from '../forms/button/button.class.js';

interface ApprovalButtonOptions {
  label: string;
  appearance?: ButtonAppearance;
  loading: boolean;
  disabled: boolean;
  strings?: LyraLocaleStrings;
  onClick: () => void;
}

/** Shared action chrome; each owner keeps its own decision and disabled-state policy. */
export function renderDenyAction(options: ApprovalButtonOptions): TemplateResult {
  return html`<lr-button
    .strings=${options.strings}
    part="deny-button"
    variant="neutral"
    appearance=${options.appearance ?? 'outlined'}
    type="button"
    ?loading=${options.loading}
    ?disabled=${options.disabled}
    exportparts="base:deny-button-base, button:deny-button-base, label:deny-button-label, start:deny-button-start, end:deny-button-end, spinner:deny-button-spinner"
    @keydown=${preventHeldPress}
    @click=${options.onClick}
  >${options.label}</lr-button>`;
}

export function renderApproveAction(
  options: ApprovalButtonOptions & { variant: 'brand' | 'danger' },
): TemplateResult {
  return html`<lr-button
    .strings=${options.strings}
    part="approve-button"
    variant=${options.variant}
    appearance=${options.appearance ?? nothing}
    type="button"
    ?loading=${options.loading}
    ?disabled=${options.disabled}
    exportparts="base:approve-button-base, button:approve-button-base, label:approve-button-label, start:approve-button-start, end:approve-button-end, spinner:approve-button-spinner"
    @keydown=${preventHeldPress}
    @click=${options.onClick}
  >${options.label}</lr-button>`;
}

/**
 * Provider, model, effort and mode pickers plus the bring-your-own-key controls of `<lr-live-chat>`.
 * The key field is a password input stored on Enter (`change`) or with "Save key", then emptied at
 * once, so the key is never kept in the element's DOM; afterwards only "forget key" and the
 * remember checkbox remain.
 */
import { html, nothing, type TemplateResult } from 'lit';
import type { LiveModelInfo } from './connector.js';
import type { LyraLiveStringKey } from './localization.js';
import type { LiveTranslate } from './live-chat-turns.js';
import type { LiveProviderConfig, LiveTransportConfig } from './transports.js';
import type { LiveEffort } from './types.js';

/** Where `<lr-live-chat>` sends turns. */
export type LiveChatMode = 'scripted' | 'browser' | 'server';

/** Efforts the pickers offer, lowest first; others a model may report are not shown. */
const EFFORT_KEYS: Partial<Record<LiveEffort, LyraLiveStringKey>> = {
  low: 'liveEffortLow',
  medium: 'liveEffortMedium',
  high: 'liveEffortHigh',
  xhigh: 'liveEffortXhigh',
  max: 'liveEffortMax',
};

const MODE_KEYS: Record<LiveChatMode, LyraLiveStringKey> = {
  scripted: 'liveModeScripted',
  browser: 'liveModeBrowser',
  server: 'liveModeServer',
};

const EFFORT_ORDER = Object.keys(EFFORT_KEYS) as LiveEffort[];

/** Model tags the pickers localize; others are not shown. */
const TAG_KEYS: Readonly<Record<string, LyraLiveStringKey>> = {
  recommended: 'liveTagRecommended',
  fast: 'liveTagFast',
  vision: 'liveTagVision',
};

/** The efforts of a model the effort picker can show, lowest first, without duplicates. */
function offeredEfforts(model: LiveModelInfo | undefined): LiveEffort[] {
  const reported = new Set(model?.efforts ?? []);
  return EFFORT_ORDER.filter(effort => reported.has(effort));
}

/** The pickers' selection. */
export interface LiveSelection {
  providerId: string;
  modelId: string;
  effort: LiveEffort | '';
}

/** Keep the picked provider, model and effort while still offered; a newly picked provider preselects its defaults. */
export function pickSelection(config: LiveTransportConfig | undefined, providerId: string, modelId: string, effort: LiveEffort | ''): LiveSelection {
  const providers = config?.providers ?? [];
  const provider = providers.find(p => p.id === providerId) ?? providers.find(p => p.id === config?.defaultProvider) ?? providers[0];
  const model = provider?.models.find(m => m.id === modelId) ?? provider?.models.find(m => m.id === provider.defaultModel) ?? provider?.models[0];
  const offered = offeredEfforts(model);
  const fresh = provider?.id !== providerId || !modelId;
  const preset = provider?.defaultEffort && offered.includes(provider.defaultEffort) ? provider.defaultEffort : '';
  return { providerId: provider?.id ?? '', modelId: model?.id ?? '', effort: fresh ? preset : offered.includes(effort as LiveEffort) ? effort : '' };
}

/** The key controls' state for the selected provider in browser mode. */
export interface LiveKeyState {
  stored: boolean;
  remembered: boolean;
  /** Offer the "remember on this device" checkbox (the element's `remember-key`). */
  offerRemember: boolean;
}

/** What the controls need from the element. */
export interface ControlsOptions {
  t: LiveTranslate;
  mode: LiveChatMode;
  modes: readonly LiveChatMode[];
  config: LiveTransportConfig | undefined;
  provider: LiveProviderConfig | undefined;
  model: LiveModelInfo | undefined;
  effort: LiveEffort | '';
  disabled: boolean;
  /** Present in browser mode when the provider needs a key. */
  key: LiveKeyState | undefined;
  /** Show the "this site stores this conversation" notice. */
  stored: boolean;
  /** Why the latest turn was not stored (`liveNotSaved` or `liveErrorConflict`), if it was not. */
  notSaved: LyraLiveStringKey | undefined;
  onMode(mode: LiveChatMode): void;
  onProvider(id: string): void;
  onModel(id: string): void;
  onEffort(effort: LiveEffort | ''): void;
  onKey(value: string, remember: boolean): void;
  onRemember(remember: boolean): void;
  onForget(): void;
}

/** The `value` of an event's control, as a string. */
export const valueOf = (event: Event): string => String((event.currentTarget as { value?: unknown }).value ?? '');
const checkedOf = (event: Event): boolean => (event.currentTarget as { checked?: unknown }).checked === true;

function renderPickers(o: ControlsOptions): TemplateResult {
  const providers = o.config?.providers ?? [];
  const models = o.provider?.models ?? [];
  const efforts = offeredEfforts(o.model);
  return html`<div part="pickers" class="pickers">
    ${o.modes.length > 1
      ? html`<lr-select size="s" data-control="mode" label=${o.t('liveMode')} .value=${o.mode} ?disabled=${o.disabled} @lr-change=${(e: Event) => o.onMode(valueOf(e) as LiveChatMode)}>
          ${o.modes.map(mode => html`<lr-option value=${mode}>${o.t(MODE_KEYS[mode])}</lr-option>`)}
        </lr-select>`
      : nothing}
    ${providers.length > 1
      ? html`<lr-select size="s" data-control="provider" label=${o.t('liveProvider')} .value=${o.provider?.id ?? ''} ?disabled=${o.disabled} @lr-change=${(e: Event) => o.onProvider(valueOf(e))}>
          ${providers.map(p => html`<lr-option value=${p.id} data-provider=${p.id}>${p.label}</lr-option>`)}
        </lr-select>`
      : nothing}
    ${models.length
      ? html`<lr-select size="s" data-control="model" label=${o.t('liveModel')} .value=${o.model?.id ?? ''} ?disabled=${o.disabled} @lr-change=${(e: Event) => o.onModel(valueOf(e))}>
          ${models.map(m => html`<lr-option value=${m.id} data-model=${m.id}>${m.label}${(m.tags ?? []).filter(tag => Object.hasOwn(TAG_KEYS, tag)).map(tag => html` <span class="model-tag" data-tag=${tag}>${o.t(TAG_KEYS[tag]!)}</span>`)}</lr-option>`)}
        </lr-select>`
      : nothing}
    ${efforts.length
      ? html`<lr-select size="s" data-control="effort" label=${o.t('liveEffort')} .value=${o.effort || 'default'} ?disabled=${o.disabled}
          @lr-change=${(e: Event) => { const v = valueOf(e); o.onEffort(v === 'default' ? '' : (v as LiveEffort)); }}>
          <lr-option value="default">${o.t('liveEffortDefault')}</lr-option>
          ${efforts.map(effort => html`<lr-option value=${effort}>${o.t(EFFORT_KEYS[effort]!)}</lr-option>`)}
        </lr-select>`
      : nothing}
  </div>`;
}

function renderKey(o: ControlsOptions, key: LiveKeyState): TemplateResult {
  const remember = key.offerRemember
    ? html`<lr-checkbox data-control="remember" .checked=${key.remembered} ?disabled=${o.disabled} @change=${(e: Event) => o.onRemember(checkedOf(e))}>${o.t('liveRememberKey')}</lr-checkbox>`
    : nothing;
  const save = (input: { value: string } | null | undefined): void => {
    const value = input?.value ?? '';
    // Drop the key from the control before anything re-renders; storage is its only home now.
    if (input) input.value = '';
    if (value.trim()) o.onKey(value, key.remembered);
  };
  const field = (event: Event): { value: string } | null => (event.currentTarget as Element).parentNode?.querySelector<HTMLElement & { value: string }>('[data-control="key"]') ?? null;
  return html`<div part="key" class="key">
    ${key.stored
      ? html`<lr-button size="s" data-control="forget" ?disabled=${o.disabled} @click=${() => o.onForget()}>${o.t('liveForgetKey')}</lr-button>`
      : html`<lr-input type="password" size="s" password-toggle autocomplete="off" spellcheck="false" data-control="key" label=${o.t('liveApiKey')} ?disabled=${o.disabled} @change=${(e: Event) => save(field(e))}></lr-input>
          <lr-button size="s" data-control="save-key" ?disabled=${o.disabled} @click=${(e: Event) => save(field(e))}>${o.t('liveSaveKey')}</lr-button>`}
    ${remember}
  </div>`;
}

function renderNotices(o: ControlsOptions): TemplateResult {
  const provider = o.provider;
  return html`<div part="notices" class="notices">
    ${o.key && provider ? html`<p data-notice="key">${o.t('liveKeyNotice', { provider: provider.label })}</p>` : nothing}
    ${o.mode !== 'scripted' && provider?.dataLeavesHost ? html`<p data-notice="data">${o.t('liveProviderDataNotice', { provider: provider.label })}</p>` : nothing}
    ${o.stored ? html`<p data-notice="stored">${o.t('liveStoredNotice')}</p>` : nothing}
    ${o.notSaved ? html`<p data-notice="not-saved">${o.t(o.notSaved)}</p>` : nothing}
    <slot name="notice"></slot>
  </div>`;
}

/** The settings strip above the composer: pickers, key controls and notices. */
export function renderControls(o: ControlsOptions): TemplateResult {
  return html`<div part="settings" class="settings">
    ${renderPickers(o)}
    ${o.key ? renderKey(o, o.key) : nothing}
    ${renderNotices(o)}
  </div>`;
}

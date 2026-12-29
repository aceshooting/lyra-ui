/**
 * The mode switch of `<lr-live-chat>`'s top row, the compact provider, model and effort pickers of
 * the composer's toolbar, the bring-your-own-key controls of its settings dialog, the notices above
 * the composer and the data note under it.
 * The key field is a password input stored on Enter (`change`) or with "Save key", then emptied at
 * once, so the key is never kept in the element's DOM; afterwards only "forget key" and the
 * remember checkbox remain.
 */
import { html, nothing, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { guard } from 'lit/directives/guard.js';
import type { LiveModelInfo } from './connector.js';
import type { KeepList } from './live-chat-stream.js';
import { buttonTag, chatComposerTag, checkboxTag, inputTag, optionTag, segmentedTag, selectTag } from './live-chat-tags.js';
import type { LyraLiveStringKey } from './localization.js';
import type { LiveStrings, LiveTranslate } from './live-chat-turns.js';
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

export const MODE_KEYS: Record<LiveChatMode, LyraLiveStringKey> = {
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
  strings: LiveStrings;
  mode: LiveChatMode;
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
  onProvider(id: string): void;
  onModel(id: string): void;
  onEffort(effort: LiveEffort | ''): void;
  onKey(value: string, remember: boolean): void;
  onRemember(remember: boolean): void;
  onForget(): void;
}

/** Events that carry what the reader types, pastes, drops, sends or copies. */
const TEXT_EVENTS = [
  'beforeinput', 'input', 'change', 'paste', 'copy', 'cut', 'drop', 'compositionstart', 'compositionupdate', 'compositionend', 'keydown', 'keypress', 'keyup',
  'lr-input', 'lr-input-settled', 'lr-change-request', 'lr-change', 'lr-submit', 'lr-copy', 'lr-copy-error', 'lr-error',
] as const;

/** Whether a key event types a character; other keys and shortcuts carry no text. */
const typesText = (event: KeyboardEvent): boolean => [...event.key].length === 1 && !event.metaKey && (!event.ctrlKey || event.altKey);

/**
 * Keep the reader's text inside the element: events of the key field, the composer and the message
 * copy buttons that carry it end at `root`, after every handler inside ran. Keys without text, page
 * shortcuts, dropped files, the pickers and slotted host content still reach the page.
 */
export function containTypedText(root: Element | DocumentFragment): void {
  const contain = (event: Event): void => {
    const target = event.target as Partial<Element> | null;
    if (!target?.matches?.('[data-control="key"], [part~="composer"], .copy')) return;
    if (event.type.startsWith('key') && !typesText(event as KeyboardEvent)) return;
    if (event.type === 'drop' && !(event as DragEvent).dataTransfer?.types.includes('text/plain')) return;
    event.stopPropagation();
  };
  for (const type of TEXT_EVENTS) root.addEventListener(type, contain);
}

/** The `value` of an event's control, as a string. */
export const valueOf = (event: Event): string => String((event.currentTarget as { value?: unknown }).value ?? '');
const checkedOf = (event: Event): boolean => (event.currentTarget as { checked?: unknown }).checked === true;

/** Return an own non-empty string override from `strings`, if present. */
export function ownString(strings: LiveStrings | undefined, key: string): string | undefined {
  if (!strings || !Object.hasOwn(strings, key)) return undefined;
  const value = (strings as Record<string, unknown>)[key];
  return typeof value === 'string' && value.trim() ? value : undefined;
}

/** Merge `defaults` into `strings` without overwriting explicit caller overrides; memoized per base object. */
export function withFallbackStrings(
  cache: WeakMap<object, { key: string; value: LiveStrings }>,
  strings: LiveStrings,
  defaults: Readonly<Record<string, string>>,
): LiveStrings {
  const key = JSON.stringify(defaults);
  const hit = cache.get(strings);
  if (hit && hit.key === key) return hit.value;
  const merged: Record<string, unknown> = { ...strings };
  for (const [name, fallback] of Object.entries(defaults)) {
    if (!Object.hasOwn(merged, name) || merged[name] === undefined) merged[name] = fallback;
  }
  const value = merged as LiveStrings;
  cache.set(strings, { key, value });
  return value;
}

const COMPOSER_STRINGS = new WeakMap<object, { key: string; value: LiveStrings }>();

/** The compact provider, model and effort pickers of the composer's toolbar; their labels stay accessible names. */
function renderPickers(o: ControlsOptions): TemplateResult | typeof nothing {
  if (o.mode === 'scripted') return nothing;
  const providers = o.config?.providers ?? [];
  const models = o.provider?.models ?? [];
  const efforts = offeredEfforts(o.model);
  if (providers.length < 2 && !models.length && !efforts.length) return nothing;
  return staticHtml`<div slot="toolbar" part="pickers" class="pickers">
    ${providers.length > 1
      ? staticHtml`<${selectTag} class="live-select" size="s" appearance="plain" label-display="hidden" data-control="provider" label=${o.t('liveProvider')} .value=${o.provider?.id ?? ''} .strings=${o.strings} ?disabled=${o.disabled} @lr-change=${(e: Event) => o.onProvider(valueOf(e))}>
          ${providers.map(p => staticHtml`<${optionTag} value=${p.id} data-provider=${p.id}>${p.label}</${optionTag}>`)}
        </${selectTag}>`
      : nothing}
    ${models.length
      ? staticHtml`<${selectTag} class="live-select" size="s" appearance="plain" label-display="hidden" data-control="model" label=${o.t('liveModel')} .value=${o.model?.id ?? ''} .strings=${o.strings} ?disabled=${o.disabled} @lr-change=${(e: Event) => o.onModel(valueOf(e))}>
          ${guard([models, ...Object.values(TAG_KEYS).map(key => o.t(key))], () => models.map(m => staticHtml`<${optionTag} value=${m.id} data-model=${m.id}>${m.label}${(m.tags ?? []).filter(tag => Object.hasOwn(TAG_KEYS, tag)).map(tag => html` <span class="model-tag" data-tag=${tag}>${o.t(TAG_KEYS[tag]!)}</span>`)}</${optionTag}>`))}
        </${selectTag}>`
      : nothing}
    ${efforts.length
      ? staticHtml`<${selectTag} class="live-select" size="s" appearance="plain" label-display="hidden" data-control="effort" label=${o.t('liveEffort')} .value=${o.effort || 'default'} .strings=${o.strings} ?disabled=${o.disabled}
          @lr-change=${(e: Event) => { const v = valueOf(e); o.onEffort(v === 'default' ? '' : (v as LiveEffort)); }}>
          <span slot="start" class="picker-label" aria-hidden="true">${o.t('liveEffort')}</span>
          <${optionTag} value="default">${o.t('liveEffortDefault')}</${optionTag}>
          ${efforts.map(effort => staticHtml`<${optionTag} value=${effort}>${o.t(EFFORT_KEYS[effort]!)}</${optionTag}>`)}
        </${selectTag}>`
      : nothing}
  </div>`;
}

function renderKey(o: ControlsOptions, key: LiveKeyState): TemplateResult {
  const remember = key.offerRemember
    ? staticHtml`<${checkboxTag} class="live-checkbox" data-control="remember" .checked=${key.remembered} .strings=${o.strings} ?disabled=${o.disabled} @change=${(e: Event) => o.onRemember(checkedOf(e))}>${o.t('liveRememberKey')}</${checkboxTag}>`
    : nothing;
  const save = (input: { value: string } | null | undefined): void => {
    const value = input?.value ?? '';
    // Drop the key from the control before anything re-renders; storage is its only home now.
    if (input) input.value = '';
    if (value.trim()) o.onKey(value, key.remembered);
  };
  const field = (event: Event): { value: string } | null => (event.currentTarget as Element).parentNode?.querySelector<HTMLElement & { value: string }>('[data-control="key"]') ?? null;
  return staticHtml`<div part="key" class="key">
    ${key.stored
      ? staticHtml`<${buttonTag} class="live-button" size="s" appearance="outlined" data-control="forget" .strings=${o.strings} ?disabled=${o.disabled} @click=${() => o.onForget()}>${o.t('liveForgetKey')}</${buttonTag}>`
      : staticHtml`<${inputTag} class="live-input" autofocus type="password" size="s" password-toggle autocomplete="off" spellcheck="false" data-control="key" label=${o.t('liveApiKey')} .strings=${o.strings} ?disabled=${o.disabled} @change=${(e: Event) => save(field(e))}></${inputTag}>
          <${buttonTag} class="live-button" size="s" appearance="outlined" data-control="save-key" .strings=${o.strings} ?disabled=${o.disabled} @click=${(e: Event) => save(field(e))}>${o.t('liveSaveKey')}</${buttonTag}>`}
    ${remember}
  </div>`;
}


/** The notices above the composer: a missing key, storage, an unsaved answer and the host's own. */
export function renderNotices(o: ControlsOptions): TemplateResult {
  return html`<div part="notices" class="notices">
    ${o.key && !o.key.stored ? html`<p data-notice="key-needed">${o.t('liveKeyNeeded')}</p>` : nothing}
    ${o.stored ? html`<p data-notice="stored">${o.t('liveStoredNotice')}</p>` : nothing}
    ${o.notSaved ? html`<p data-notice="not-saved">${o.t(o.notSaved)}</p>` : nothing}
    <slot name="notice"></slot>
  </div>`;
}

/** The small muted line under the composer when questions and tool results leave the host. */
function renderDataNote(o: ControlsOptions): TemplateResult | typeof nothing {
  const provider = o.provider;
  return o.mode !== 'scripted' && provider?.dataLeavesHost
    ? html`<p part="data-note" class="data-note" data-notice="data">${o.t('liveProviderDataNotice', { provider: provider.label })}</p>`
    : nothing;
}

/** The composer as one card: the textarea, then the pickers in its toolbar beside Send; the data note under it. */
export function renderComposer(o: ControlsOptions, blocked: boolean, onSubmit: (event: CustomEvent<{ value: string }>) => void, onStop: () => void, onInput: () => void): TemplateResult {
  const composerStrings = withFallbackStrings(COMPOSER_STRINGS, o.strings, {
    sendMessage: o.t('liveSend'),
    stopGenerating: o.t('liveStop'),
  });
  return staticHtml`<${chatComposerTag} part="composer" placeholder=${o.t('liveComposerPlaceholder')} status=${o.disabled ? 'streaming' : 'idle'}
    toolbar-placement="actions" actions-layout="below" .strings=${composerStrings} ?submit-disabled=${blocked} @lr-submit=${onSubmit} @lr-stop=${onStop} @lr-input=${onInput}>${renderPickers(o)}</${chatComposerTag}>
    ${renderDataNote(o)}`;
}

/** The settings dialog's body: the key controls and where the key goes. */
export function renderSettings(o: ControlsOptions): TemplateResult {
  return html`<div part="settings" class="settings">
    ${o.key ? renderKey(o, o.key) : nothing}
    ${o.key && o.provider ? html`<p class="notice" data-notice="key">${o.t('liveKeyNotice', { provider: o.provider.label })}</p>` : nothing}
  </div>`;
}

/** What the mode switch needs from the element. */
export interface ModeSwitchOptions {
  t: LiveTranslate;
  strings: LiveStrings;
  mode: LiveChatMode;
  modes: readonly LiveChatMode[];
  disabled: boolean;
  keep: KeepList;
  /** Narrow top bar: short visible labels, the full ones as names and tooltips. */
  compact?: boolean;
  onMode(mode: LiveChatMode): void;
}

/** The compact mode switch of the top row; nothing unless two or more modes are offered. */
export function renderModeSwitch(o: ModeSwitchOptions): TemplateResult | typeof nothing {
  if (o.modes.length < 2) return nothing;
  return staticHtml`<${segmentedTag} part="modes" class="modes" size="s" data-control="mode" label=${o.t('liveMode')} .value=${o.mode} .strings=${o.strings} ?disabled=${o.disabled}
    .items=${o.keep('modes', o.modes.map(mode => {
      const label = o.t(MODE_KEYS[mode]);
      return o.compact && mode === 'browser' ? { value: mode, label: o.t('liveApiKey'), ariaLabel: label, title: label } : { value: mode, label };
    }))}
    @lr-change=${(e: CustomEvent<{ value: string }>) => o.onMode(e.detail.value as LiveChatMode)}></${segmentedTag}>`;
}

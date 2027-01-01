/**
 * The single top bar of `<lr-live-chat>`: the `header-start` slot, Back and Start over (scripted
 * mode) and the mode switch at the start; New conversation, Save dashboard, Export data, Settings,
 * History and the `header-end` slot at the end. Every action is an icon button whose localized label
 * is its accessible name, with a visual tooltip. Below 32rem the bar turns compact so it keeps one
 * row: the mode switch shows short labels and Save, Export and History move into a More menu. In a
 * narrow chat it also holds the switch between conversation and dashboard, and more moves into the menu.
 */
import { html, nothing, type ReactiveController, type ReactiveControllerHost, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import type { LiveExportFormat } from './live-chat-canvas.js';
import { MODE_KEYS, renderModeSwitch, type LiveChatMode, type ModeSwitchOptions } from './live-chat-controls.js';
import { dropdownItemTag, dropdownTag, exportButtonTag, iconButtonTag, tooltipTag } from './live-chat-tags.js';
import type { LyraLiveStringKey } from './localization.js';

/** A floppy disk: Save dashboard (the export button keeps its own download glyph). */
const SAVE_PATH = 'M5 4h11l3 3v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM8 4v5h7V4M8 20v-6h8v6';
/** A clock: History. */
const HISTORY_PATH = 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z';

/** Inline size, in root ems, below which the top bar turns compact. */
const COMPACT_REM = 32;
/** Inline size, in root ems, below which the panes no longer fit beside each other; the split panel stacks there. */
const NARROW_REM = 45;

/** Tracks the host's inline size and turns the top bar compact below 32rem and the chat narrow below 45rem (resolved live). */
export class HeaderSize implements ReactiveController {
  compact = false;
  narrow = false;
  private observer?: ResizeObserver;

  constructor(private readonly host: ReactiveControllerHost & HTMLElement) {
    host.addController(this);
  }

  hostConnected(): void {
    const doc = this.host.ownerDocument;
    const view = doc.defaultView;
    if (!view?.ResizeObserver) return;
    const observer = this.observer = new view.ResizeObserver(entries => {
      const width = entries[0]?.contentRect.width ?? 0;
      const rem = Number.parseFloat(view.getComputedStyle(doc.documentElement).fontSize);
      const em = width > 0 && rem > 0 && rem < Infinity ? width / rem : Infinity;
      const compact = em < COMPACT_REM;
      const narrow = em < NARROW_REM;
      if (compact === this.compact && narrow === this.narrow) return;
      this.compact = compact;
      this.narrow = narrow;
      // Defer past the current ResizeObserver delivery so an automatic-height host can resize cleanly.
      const update = (): void => { if (this.observer === observer) this.host.requestUpdate(); };
      const raf = view.requestAnimationFrame;
      if (raf) raf.call(view, update);
      else update();
    });
    observer.observe(this.host);
  }

  hostDisconnected(): void {
    this.observer?.disconnect();
    this.observer = undefined;
  }
}

/** What the top bar needs from the element. */
export interface HeaderOptions extends ModeSwitchOptions {
  /** Scripted mode with a navigable transport: whether Back and Start over apply. */
  nav: { canGoBack: boolean; canRestart: boolean } | undefined;
  /** A dashboard is shown (Save dashboard applies). */
  hasView: boolean;
  /** A dashboard or a data table is shown (Export data applies). */
  hasData: boolean;
  formats: readonly LiveExportFormat[];
  /** Show Settings; `attention` while a key is missing. */
  settings: { attention: boolean } | undefined;
  /** Show History. */
  history: boolean;
  /** The switch between conversation and dashboard, in a narrow chat with a dashboard. */
  panes: TemplateResult | undefined;
  /** How much of the bar is in the More menu; see `BarFit`. */
  step: number;
  onNavigate(kind: 'back' | 'restart'): void;
  onReset(): void;
  onSave(): void;
  onExport(event: Event): void;
  onSettings(): void;
  onHistory(): void;
}

interface ActionOptions {
  name: string;
  label: LyraLiveStringKey;
  icon?: string;
  path?: string;
  flip?: 'rtl';
  part?: string;
  disabled?: boolean;
  attention?: boolean;
  onClick(): void;
}

function action(o: HeaderOptions, a: ActionOptions): TemplateResult {
  const id = `live-action-${a.name}`;
  const label = o.t(a.label);
  return staticHtml`<${iconButtonTag} class="live-icon-btn" id=${id} part=${a.part ?? nothing} data-action=${a.name} label=${label} icon=${a.icon ?? nothing} path=${a.path ?? nothing}
      flip=${a.flip ?? nothing} .strings=${o.strings} ?data-attention=${a.attention === true} ?disabled=${a.disabled === true} @click=${a.onClick}></${iconButtonTag}>
    <${tooltipTag} class="live-tooltip" for=${id} label-mode="none" .strings=${o.strings}>${label}</${tooltipTag}>`;
}

/** What has no room in the bar as a More menu (the export formats and the modes as submenus); nothing when none apply. */
function renderMore(o: HeaderOptions): TemplateResult | typeof nothing {
  const { nav, step } = o;
  if (!o.hasView && !o.hasData && !o.history && step < 4) return nothing;
  const onSelect = (event: CustomEvent<{ item: { value: string } }>): void => {
    const value = event.detail.item.value;
    if (value === 'save') o.onSave();
    else if (value === 'history') o.onHistory();
    else if (value === 'reset') o.onReset();
    else if (value === 'settings') o.onSettings();
    else if (value === 'back' || value === 'restart') o.onNavigate(value);
    else if (value.startsWith('mode:') && value !== `mode:${o.mode}`) o.onMode(value.slice(5) as LiveChatMode);
    else if (value.startsWith('export:')) o.onExport(new CustomEvent('lr-export-request', { detail: { format: value.slice(7) }, cancelable: true }));
  };
  const item = (value: string, label: LyraLiveStringKey, disabled = false): TemplateResult =>
    staticHtml`<${dropdownItemTag} class="live-dropdown-item" value=${value} ?disabled=${disabled} .strings=${o.strings}>${o.t(label)}</${dropdownItemTag}>`;
  return staticHtml`<${dropdownTag} part="more" class="more" placement="bottom-end" .strings=${o.strings} @lr-select=${onSelect}>
    <${iconButtonTag} class="live-icon-btn" slot="trigger" data-action="more" label=${o.t('liveMore')} icon="menu" ?data-attention=${step > 3 && o.settings?.attention === true} .strings=${o.strings}></${iconButtonTag}>
    ${step > 3 ? item('reset', 'liveReset') : nothing}
    ${step > 2 && nav ? html`${item('back', 'liveScriptedBack', o.disabled || !nav.canGoBack)}${nav.canRestart ? item('restart', 'liveScriptedRestart', o.disabled) : nothing}` : nothing}
    ${o.hasView ? item('save', 'liveSaveDashboard') : nothing}
    ${o.hasData
      ? staticHtml`<${dropdownItemTag} class="live-dropdown-item" value="export" .strings=${o.strings}>${o.t('liveExport')}${o.formats.map(format => staticHtml`<${dropdownItemTag} class="live-dropdown-item" slot="submenu" value=${`export:${format}`} .strings=${o.strings}>${format.toUpperCase()}</${dropdownItemTag}>`)}</${dropdownItemTag}>`
      : nothing}
    ${step > 3 && o.settings ? item('settings', 'liveSettings') : nothing}
    ${o.history ? item('history', 'liveHistory') : nothing}
    ${step > 1 && o.modes.length > 1
      ? staticHtml`<${dropdownItemTag} class="live-dropdown-item" value="mode" ?disabled=${o.disabled} .strings=${o.strings}>${o.t('liveMode')}${o.modes.map(mode => staticHtml`<${dropdownItemTag} class="live-dropdown-item" slot="submenu" type="radio" value=${`mode:${mode}`} .checked=${mode === o.mode} .strings=${o.strings}>${o.t(MODE_KEYS[mode])}</${dropdownItemTag}>`)}</${dropdownItemTag}>`
      : nothing}
  </${dropdownTag}>`;
}

/** The top bar. */
export function renderHeader(o: HeaderOptions): TemplateResult {
  const { nav, step } = o;
  const full = step === 0;
  return html`<div part="header" class="header" ?data-compact=${!full} ?data-panes=${o.panes !== undefined}>
    <div class="header-start">
      <slot name="header-start"></slot>
      ${o.panes ?? nothing}
      ${nav && step < 3
        ? html`<div part="scripted-nav" class="scripted-nav">
            ${action(o, { name: 'back', label: 'liveScriptedBack', icon: 'chevron-left', flip: 'rtl', disabled: o.disabled || !nav.canGoBack, onClick: () => o.onNavigate('back') })}
            ${nav.canRestart ? action(o, { name: 'restart', label: 'liveScriptedRestart', icon: 'refresh', disabled: o.disabled, onClick: () => o.onNavigate('restart') }) : nothing}
          </div>`
        : nothing}
      ${step < 2 ? renderModeSwitch({ ...o, compact: !full }) : nothing}
    </div>
    <div class="header-end">
      ${step < 4 ? action(o, { name: 'reset', label: 'liveReset', icon: 'add', onClick: o.onReset }) : nothing}
      ${full && o.hasView ? action(o, { name: 'save', label: 'liveSaveDashboard', path: SAVE_PATH, part: 'save', onClick: o.onSave }) : nothing}
      ${full && o.hasData
        ? staticHtml`<${exportButtonTag} class="live-export" id="live-action-export" icon-only appearance="plain" label=${o.t('liveExport')} .strings=${o.strings}
              .formats=${o.keep('formats', o.formats.map(format => (format === 'png' ? { formatId: 'png', label: 'PNG' } : format)))} @lr-export-request=${o.onExport}></${exportButtonTag}>
            <${tooltipTag} class="live-tooltip" for="live-action-export" label-mode="none" .strings=${o.strings}>${o.t('liveExport')}</${tooltipTag}>`
        : nothing}
      ${o.settings && step < 4 ? action(o, { name: 'settings', label: 'liveSettings', icon: 'sliders-horizontal', attention: o.settings.attention, onClick: o.onSettings }) : nothing}
      ${full && o.history ? action(o, { name: 'history', label: 'liveHistory', path: HISTORY_PATH, onClick: o.onHistory }) : nothing}
      ${full ? nothing : renderMore(o)}
      <slot name="header-end"></slot>
    </div>
  </div>`;
}

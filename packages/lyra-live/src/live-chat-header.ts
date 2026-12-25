/**
 * The single top bar of `<lr-live-chat>`: the `header-start` slot, Back and Start over (scripted
 * mode) and the mode switch at the start; New conversation, Save dashboard, Export data, Settings,
 * History and the `header-end` slot at the end. Every action is an icon button whose localized label
 * is its accessible name, with a visual tooltip. Below 32rem the bar turns compact so it keeps one
 * row: the mode switch shows short labels and Save, Export and History move into a More menu.
 */
import { html, nothing, type ReactiveController, type ReactiveControllerHost, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import type { LiveExportFormat } from './live-chat-canvas.js';
import { renderModeSwitch, type ModeSwitchOptions } from './live-chat-controls.js';
import { dropdownItemTag, dropdownTag, exportButtonTag, iconButtonTag, tooltipTag } from './live-chat-tags.js';
import type { LyraLiveStringKey } from './localization.js';

/** A floppy disk: Save dashboard (the export button keeps its own download glyph). */
const SAVE_PATH = 'M5 4h11l3 3v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM8 4v5h7V4M8 20v-6h8v6';
/** A clock: History. */
const HISTORY_PATH = 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z';

/** Inline size, in root ems, below which the top bar turns compact. */
const COMPACT_REM = 32;

/** Tracks the host's inline size and turns the top bar compact below 32rem (resolved live). */
export class HeaderSize implements ReactiveController {
  compact = false;
  private observer?: ResizeObserver;

  constructor(private readonly host: ReactiveControllerHost & HTMLElement) {
    host.addController(this);
  }

  hostConnected(): void {
    const view = this.host.ownerDocument.defaultView;
    if (!view?.ResizeObserver) return;
    this.observer = new view.ResizeObserver(entries => {
      const width = entries[0]?.contentRect.width ?? 0;
      const rem = Number.parseFloat(view.getComputedStyle(this.host.ownerDocument.documentElement).fontSize);
      const compact = width > 0 && Number.isFinite(rem) && width < COMPACT_REM * rem;
      if (compact === this.compact) return;
      this.compact = compact;
      this.host.requestUpdate();
    });
    this.observer.observe(this.host);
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

/** Compact: Save, Export data (its formats in a submenu) and History as a More menu; nothing when none apply. */
function renderMore(o: HeaderOptions): TemplateResult | typeof nothing {
  if (!o.hasView && !o.hasData && !o.history) return nothing;
  const onSelect = (event: CustomEvent<{ item: { value: string } }>): void => {
    const value = event.detail.item.value;
    if (value === 'save') o.onSave();
    else if (value === 'history') o.onHistory();
    else if (value.startsWith('export:')) o.onExport(new CustomEvent('lr-export-request', { detail: { format: value.slice(7) }, cancelable: true }));
  };
  return staticHtml`<${dropdownTag} part="more" class="more" placement="bottom-end" .strings=${o.strings} @lr-select=${onSelect}>
    <${iconButtonTag} class="live-icon-btn" slot="trigger" data-action="more" label=${o.t('liveMore')} icon="menu" .strings=${o.strings}></${iconButtonTag}>
    ${o.hasView ? staticHtml`<${dropdownItemTag} class="live-dropdown-item" value="save" .strings=${o.strings}>${o.t('liveSaveDashboard')}</${dropdownItemTag}>` : nothing}
    ${o.hasData
      ? staticHtml`<${dropdownItemTag} class="live-dropdown-item" value="export" .strings=${o.strings}>${o.t('liveExport')}${o.formats.map(format => staticHtml`<${dropdownItemTag} class="live-dropdown-item" slot="submenu" value=${`export:${format}`} .strings=${o.strings}>${format.toUpperCase()}</${dropdownItemTag}>`)}</${dropdownItemTag}>`
      : nothing}
    ${o.history ? staticHtml`<${dropdownItemTag} class="live-dropdown-item" value="history" .strings=${o.strings}>${o.t('liveHistory')}</${dropdownItemTag}>` : nothing}
  </${dropdownTag}>`;
}

/** The top bar. */
export function renderHeader(o: HeaderOptions): TemplateResult {
  const nav = o.nav;
  const full = !o.compact;
  return html`<div part="header" class="header" ?data-compact=${o.compact === true}>
    <div class="header-start">
      <slot name="header-start"></slot>
      ${nav
        ? html`<div part="scripted-nav" class="scripted-nav">
            ${action(o, { name: 'back', label: 'liveScriptedBack', icon: 'chevron-left', flip: 'rtl', disabled: o.disabled || !nav.canGoBack, onClick: () => o.onNavigate('back') })}
            ${nav.canRestart ? action(o, { name: 'restart', label: 'liveScriptedRestart', icon: 'refresh', disabled: o.disabled, onClick: () => o.onNavigate('restart') }) : nothing}
          </div>`
        : nothing}
      ${renderModeSwitch(o)}
    </div>
    <div class="header-end">
      ${action(o, { name: 'reset', label: 'liveReset', icon: 'add', onClick: o.onReset })}
      ${full && o.hasView ? action(o, { name: 'save', label: 'liveSaveDashboard', path: SAVE_PATH, part: 'save', onClick: o.onSave }) : nothing}
      ${full && o.hasData
        ? staticHtml`<${exportButtonTag} class="live-export" id="live-action-export" icon-only appearance="plain" label=${o.t('liveExport')} .strings=${o.strings}
              .formats=${o.keep('formats', o.formats.map(format => (format === 'png' ? { formatId: 'png', label: 'PNG' } : format)))} @lr-export-request=${o.onExport}></${exportButtonTag}>
            <${tooltipTag} class="live-tooltip" for="live-action-export" label-mode="none" .strings=${o.strings}>${o.t('liveExport')}</${tooltipTag}>`
        : nothing}
      ${o.settings ? action(o, { name: 'settings', label: 'liveSettings', icon: 'sliders-horizontal', attention: o.settings.attention, onClick: o.onSettings }) : nothing}
      ${full && o.history ? action(o, { name: 'history', label: 'liveHistory', path: HISTORY_PATH, onClick: o.onHistory }) : nothing}
      ${full ? nothing : renderMore(o)}
      <slot name="header-end"></slot>
    </div>
  </div>`;
}

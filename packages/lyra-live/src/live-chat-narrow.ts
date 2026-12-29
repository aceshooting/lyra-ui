/**
 * The narrow layout of `<lr-live-chat>`: the conversation or the dashboard fills the area above the
 * composer. A switch in the top bar changes between them, and the answer that drew the dashboard opens it.
 */
import { html, svg, type ReactiveController, type ReactiveControllerHost, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { styleMap } from '@aceshooting/lyra-ui/utilities/style-map.js';
import type { KeepList } from './live-chat-stream.js';
import { buttonTag, segmentedTag } from './live-chat-tags.js';
import type { LiveStrings, LiveTranslate } from './live-chat-turns.js';

/** What a chat too narrow for two columns does: one pane at a time with the composer at the bottom, or both below each other. */
export type LiveNarrowLayout = 'switch' | 'stacked';
export const NARROW_LAYOUTS: readonly LiveNarrowLayout[] = ['switch', 'stacked'];

/** The pane a narrow chat shows. */
export type LivePane = 'chat' | 'dashboard';

interface PaneSwitchOptions {
  t: LiveTranslate;
  strings: LiveStrings;
  keep: KeepList;
  pane: LivePane;
  /** What the canvas shows, while the reader has not seen it. */
  unseen: string | undefined;
  /** No room for the labels: icons, with the labels as names and tooltips. */
  icons: boolean;
  onPane(pane: LivePane): void;
}

/** A dot drawn as a border, which forced colors keep. It always has its room, so that nothing moves when it goes; on an icon it sits at the corner. */
const dot = (shown: boolean, corner = false): TemplateResult => html`<span style=${styleMap({
  display: 'inline-block', border: 'var(--lr-size-4px) solid var(--lr-color-brand)', 'border-radius': 'var(--lr-radius-pill)', visibility: shown ? 'inherit' : 'hidden',
  ...(corner ? { position: 'absolute', 'inset-block-start': 'calc(-1 * var(--lr-size-4px))', 'inset-inline-end': 'calc(-1 * var(--lr-size-4px))' } : {}),
})}></span>`;
const glyph = (path: string, mark?: TemplateResult): TemplateResult => html`<span style=${styleMap({ display: 'inline-flex', position: 'relative' })}>
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${svg`<path d=${path}></path>`}</svg>${mark}</span>`;
/** A speech bubble, and tiles of different sizes. */
const CHAT_PATH = 'M20 4H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h3v4l5-4h8a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1Z';
const BOARD_PATH = 'M4 4h6v9H4ZM14 4h6v5h-6ZM14 13h6v7h-6ZM4 17h6v3H4Z';

/** Conversation or dashboard; a dashboard the reader has not seen is marked. */
export function renderPaneSwitch({ t, strings, keep, pane, unseen, icons, onPane }: PaneSwitchOptions): TemplateResult {
  const [chat, dashboard] = [t('liveConversation'), t('liveCanvas')];
  const news = unseen === undefined ? undefined : t('liveReplyWithNotice', { reply: dashboard, notice: t('liveDashboardReady', { title: unseen }) });
  return staticHtml`<${segmentedTag} part="panes" class="panes" size="s" data-control="pane" label=${t('liveChatLabel')} ?icon-only=${icons} .value=${pane} .strings=${strings}
    .items=${keep('panes', [
      { value: 'chat', label: chat, ...(icons ? { icon: glyph(CHAT_PATH), title: chat } : {}) },
      { value: 'dashboard', label: dashboard, icon: icons ? glyph(BOARD_PATH, dot(!!news, true)) : dot(!!news), ...(news ? { ariaLabel: news, title: news } : icons ? { title: dashboard } : {}) },
    ])}
    @lr-change=${(event: CustomEvent<{ value: string }>) => onPane(event.detail.value === 'dashboard' ? 'dashboard' : 'chat')}></${segmentedTag}>`;
}

/** Below the answer that drew the dashboard: its title and the way to it. */
export function renderDashboardCard(title: string, t: LiveTranslate, strings: LiveStrings, onOpen: () => void): TemplateResult {
  return staticHtml`<div part="dashboard-card" class="dashboard-card"><span class="dashboard-title" dir="auto">${title}</span>
    <${buttonTag} class="live-button" size="s" appearance="outlined" data-action="open-dashboard" .strings=${strings} @click=${onOpen}>${t('backgroundRunsOpenFor', { label: t('liveCanvas') })}</${buttonTag}></div>`;
}

type Updating = Element & { updateComplete?: Promise<unknown> };

/** The step at which the pane switch shows icons; the bar has nothing more to give then. */
export const ICON_STEP = 5;

/**
 * Keeps the top bar of a narrow chat in one row. What has no room moves into its menu, one step after the
 * other: Save, Export and History (1), the mode switch (2), Back and Start over (3), New conversation and
 * Settings (4); at last the pane switch shows icons (5). Every step is measured before the page is painted.
 */
export class BarFit implements ReactiveController {
  private wanted = 0;
  /** The width the bar needs at each step, once measured. */
  private needs: number[] = [];
  private holds: string | undefined;
  private fitting = false;
  /** Something changed since the last measurement began. */
  private stale = false;
  private observer?: ResizeObserver | undefined;

  /** `holds` names what the bar offers and its labels, or is undefined without a pane switch; `first` is the step to begin with. */
  constructor(private readonly host: ReactiveControllerHost & HTMLElement, private readonly view: { holds(): string | undefined; first(): number }) {}

  get step(): number {
    return Math.max(this.view.first(), this.view.holds() === undefined ? 0 : this.wanted);
  }

  hostConnected(): void {
    const Observer = this.host.ownerDocument.defaultView?.ResizeObserver;
    this.observer = Observer && new Observer(() => void this.fit());
    this.host.shadowRoot?.addEventListener('focusout', this.onFocusOut);
    // A chat that moved in the page is measured again.
    this.host.requestUpdate();
  }

  hostDisconnected(): void {
    this.observer?.disconnect();
    this.host.shadowRoot?.removeEventListener('focusout', this.onFocusOut);
    this.observer = this.holds = undefined;
  }

  hostUpdated(): void {
    const holds = this.view.holds();
    if (holds === this.holds || !this.host.isConnected) return;
    this.needs = [];
    if (holds !== undefined && this.holds === undefined) {
      this.wanted = 0;
      for (const part of this.host.shadowRoot?.querySelectorAll('.header, .header-start, .header-end') ?? []) this.observer?.observe(part);
    } else if (holds === undefined) this.observer?.disconnect();
    this.holds = holds;
    void this.fit();
  }

  /** The menu stays while it has the focus, although the bar could do without it. */
  private readonly onFocusOut = (event: Event): void => {
    // Only a finished focus change shows whether the focus is still in the menu.
    if ((event.target as Element).closest('.more')) setTimeout(() => void this.fit());
  };

  private async fit(): Promise<void> {
    this.stale = true;
    if (this.fitting) return;
    this.fitting = true;
    try {
      while (this.stale) {
        this.stale = false;
        await this.measure();
      }
    } finally {
      this.fitting = false;
    }
  }

  private async measure(): Promise<void> {
    // All steps are tried in one go; the bound ends a content that never comes to rest.
    for (let round = 0; round <= ICON_STEP * 2; round += 1) {
      await this.host.updateComplete;
      const header = this.host.shadowRoot?.querySelector<HTMLElement>('.header');
      if (!header) return;
      await Promise.all(Array.from(header.querySelectorAll('*'), async part => (part as Updating).updateComplete));
      const view = this.host.ownerDocument.defaultView;
      const { width } = header.getBoundingClientRect();
      // Removed, without a pane switch, or not displayed: the observer or an update calls again.
      if (!view || !this.host.isConnected || this.holds === undefined || width <= 0) return;
      const { step } = this;
      // Without room even at the last step, content of the page shrinks or wraps.
      header.removeAttribute('data-tight');
      const [start, end] = Array.from(header.children, part => part.getBoundingClientRect().width);
      const need = start! + end! + (Number.parseFloat(view.getComputedStyle(header).columnGap) || 0);
      const room = width + 0.5;
      header.toggleAttribute('data-tight', step === ICON_STEP && need > room);
      if (Math.abs((this.needs[step] ?? need) - need) > 1) this.needs = [];
      this.needs[step] = need;
      let next = this.view.first();
      while (next < ICON_STEP && (this.needs[next] ?? 0) > room) next += 1;
      if (next === 0 && step > 0 && header.querySelector('.more:focus-within')) next = 1;
      if (next === step) return;
      this.wanted = next;
      this.host.requestUpdate();
    }
  }
}

/** Any part of the page that scrolls moves the chat under the keyboard. */
const SCROLL = { capture: true, passive: true } as const;

/**
 * Keeps the composer above an on-screen keyboard that covers the page instead of resizing it. It listens
 * from the moment the composer has focus until the keyboard has closed: a tap on Send first takes the
 * focus, and the button must not move away under the finger.
 */
export class KeyboardInset implements ReactiveController {
  private watched?: VisualViewport | undefined;
  private focused = false;

  constructor(private readonly host: HTMLElement, private readonly narrow: () => boolean) {}

  hostConnected(): void {
    this.host.shadowRoot?.addEventListener('focusin', this.onFocus);
    this.host.shadowRoot?.addEventListener('focusout', this.onFocus);
  }

  hostDisconnected(): void {
    this.host.shadowRoot?.removeEventListener('focusin', this.onFocus);
    this.host.shadowRoot?.removeEventListener('focusout', this.onFocus);
    this.focused = false;
    this.release();
  }

  private readonly onFocus = (event: Event): void => {
    this.focused = event.type === 'focusin' && (event.target as Element).closest('[part~="composer"]') !== null;
    const viewport = this.host.ownerDocument.defaultView?.visualViewport;
    if (this.focused && !this.watched && viewport && this.narrow()) {
      this.watched = viewport;
      this.host.ownerDocument.defaultView?.addEventListener('scroll', this.measure, SCROLL);
      viewport.addEventListener('resize', this.measure);
      viewport.addEventListener('scroll', this.measure);
    }
    if (this.watched) this.measure();
  };

  private readonly measure = (): void => {
    const viewport = this.watched!;
    const { host } = this;
    const { scale } = viewport;
    if (!this.narrow() || host.ownerDocument.documentElement.clientHeight - viewport.height * scale <= scale) {
      this.cover(0);
      if (!this.focused) this.release();
      return;
    }
    // Zoomed in, the reader moves the visible part over the page.
    if (Math.abs(scale - 1) > 0.01) return;
    const { bottom, height } = host.getBoundingClientRect();
    this.cover(Math.min(height, Math.max(0, bottom - viewport.offsetTop - viewport.height)));
  };

  private cover(covered: number): void {
    const base = this.host.shadowRoot?.querySelector<HTMLElement>('.base');
    if (covered) base?.style.setProperty('--_lr-covered', `${covered}px`);
    else base?.style.removeProperty('--_lr-covered');
  }

  private release(): void {
    this.host.ownerDocument.defaultView?.removeEventListener('scroll', this.measure, SCROLL);
    this.watched?.removeEventListener('resize', this.measure);
    this.watched?.removeEventListener('scroll', this.measure);
    this.watched = undefined;
    this.cover(0);
  }
}

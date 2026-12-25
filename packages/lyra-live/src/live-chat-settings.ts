/**
 * The settings dialog of `<lr-live-chat>`: the bring-your-own-key controls, opened from the Settings button of the top row and once on its own
 * for each provider whose key is missing. Escape and focus return come from `lr-dialog`, which
 * (like the key input inside it) loads when the dialog first renders.
 */
import { nothing, type ReactiveController, type ReactiveControllerHost, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import type { LiveKeyStorage } from './key-storage.js';
import type { LiveKeyState } from './live-chat-controls.js';
import { buttonTag, dialogTag } from './live-chat-tags.js';
import type { LiveStrings, LiveTranslate } from './live-chat-turns.js';

/** Hooks the element gives the settings controller. */
export interface LiveSettingsOptions {
  t: LiveTranslate;
  strings(): LiveStrings;
  /** The key storage of browser mode, once built. */
  keys(): LiveKeyStorage | undefined;
  /** The selected provider's id and whether it needs a key in the current mode. */
  provider(): { id: string; keyRequired: boolean };
  /** The element's `remember-key`. */
  offerRemember(): boolean;
  /** Re-read the configuration (the models a new key unlocks). */
  reload(): void;
}

/** The settings dialog's state, the key actions and the dialog itself. */
export class LiveSettingsController implements ReactiveController {
  private open = false;
  /** The dialog renders from its first opening on, so it loads only once wanted. */
  private shown = false;
  /** "Remember on this device" ticked before a key was saved. */
  private rememberChoice = false;
  /** The provider the dialog last opened itself for, so a dismissal is not undone on every render. */
  private prompted = '';

  constructor(private readonly host: ReactiveControllerHost & HTMLElement, private readonly o: LiveSettingsOptions) {
    host.addController(this);
  }

  hostDisconnected(): void {
    this.open = false;
  }

  /** Open the dialog. */
  show(): void {
    this.shown = this.open = true;
    this.host.requestUpdate();
  }

  private close(): void {
    // The dialog reports its own close too, also the one this element's render asked for.
    if (!this.open) return;
    this.open = false;
    this.host.requestUpdate();
  }

  /** The key controls' state for the selected provider, when it needs a key. */
  keyState(): LiveKeyState | undefined {
    const keys = this.o.keys();
    const { id, keyRequired } = this.o.provider();
    if (!keys || !id || !keyRequired) return undefined;
    const stored = keys.get(id) !== null;
    return { stored, remembered: stored ? keys.remembered(id) : this.rememberChoice, offerRemember: this.o.offerRemember() };
  }

  /**
   * Called before each render: open the dialog once for a provider whose key is missing. Sets state
   * without requesting another update, since the render this precedes already reads it.
   */
  promptForKey(key: LiveKeyState | undefined): void {
    const { id } = this.o.provider();
    if (!key || key.stored || this.prompted === id) return;
    this.prompted = id;
    this.shown = this.open = true;
  }

  /** Store `value` as the selected provider's key, or forget it (null), then re-read the models. */
  setKey(value: string | null, remember = false): void {
    const keys = this.o.keys();
    const { id } = this.o.provider();
    if (!keys || !id) return;
    if (value === null) {
      keys.forget(id);
      this.rememberChoice = false;
    } else keys.set(id, value, remember && this.o.offerRemember());
    this.host.requestUpdate();
    this.o.reload();
  }

  /** Tick or untick "remember on this device", moving a stored key between session and local storage. */
  remember(remember: boolean): void {
    const keys = this.o.keys();
    const { id } = this.o.provider();
    this.rememberChoice = remember;
    const key = keys && id ? keys.get(id) : null;
    if (key !== null && keys) keys.set(id, key, remember && this.o.offerRemember());
    this.host.requestUpdate();
  }

  /**
   * Move focus to the key field once it has upgraded. The dialog's own initial focus can run before
   * the lazily loaded input is defined and then falls back to the panel or Save key; focus anywhere
   * else was moved on purpose and stays put.
   */
  private async focusKey(dialog: HTMLElement): Promise<void> {
    const field = dialog.querySelector<HTMLElement & { updateComplete?: Promise<unknown> }>('[data-control="key"]');
    const root = this.host.shadowRoot;
    const view = this.host.ownerDocument.defaultView;
    if (!field || !root || !view) return;
    await view.customElements.whenDefined(field.localName);
    await field.updateComplete;
    await new Promise(resolve => view.requestAnimationFrame(resolve));
    const active = root.activeElement;
    if (this.open && field.isConnected && (active === null || active === dialog || active.matches('[data-control="save-key"]'))) field.focus();
  }

  /** The dialog around `body`, once first opened. */
  renderDialog(body: TemplateResult): TemplateResult | typeof nothing {
    if (!this.shown) return nothing;
    const onClose = (event: Event): void => {
      // Only the dialog's own close counts, not one bubbling out of a nested picker.
      if (event.target === event.currentTarget) this.close();
    };
    const onShown = (event: Event): void => {
      if (event.target === event.currentTarget) void this.focusKey(event.currentTarget as HTMLElement);
    };
    const strings = this.o.strings();
    return staticHtml`<${dialogTag} part="settings-dialog" class="live-dialog settings-dialog" label=${this.o.t('liveSettings')} .open=${this.open} .strings=${strings} @lr-close=${onClose} @lr-initial-focus=${onShown} @lr-after-show=${onShown}>
      ${body}
      <${buttonTag} class="live-button" slot="footer" size="s" variant="brand" appearance="accent" data-action="settings-done" .strings=${strings} @click=${() => this.close()}>${this.o.t('liveSettingsDone')}</${buttonTag}>
    </${dialogTag}>`;
  }
}

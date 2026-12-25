/**
 * The sign-in dialog of `<lr-live-chat>`: while the server requires sign-in, a modal `lr-dialog`
 * holds the host's `auth` slot, so the chat cannot be used around it. Cancel (or Escape) switches
 * to scripted mode when the host offers it; otherwise the dialog closes, the composer stays
 * disabled and a Sign in button reopens it. Closing hands focus to that button while sign-in is
 * still required, else to the composer. Until `lr-dialog` loads, its content shows in place.
 */
import { html, nothing, type ReactiveController, type ReactiveControllerHost, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { buttonTag, dialogTag } from './live-chat-tags.js';
import type { LiveStrings, LiveTranslate } from './live-chat-turns.js';

/** Hooks the element gives the sign-in controller. */
export interface LiveAuthOptions {
  t: LiveTranslate;
  strings(): LiveStrings;
  /** Whether the server still requires sign-in. */
  required(): boolean;
  /** Leave for scripted mode, when the host offers it; false when it does not. */
  fallBack(): boolean;
  /** The rendered element matching `selector`. */
  find(selector: string): HTMLElement | null;
}

/** The sign-in dialog's state and the prompt that reopens it. */
export class LiveAuthController implements ReactiveController {
  private dismissed = false;
  /** The dialog renders from the first sign-in request on. */
  private shown = false;

  constructor(private readonly host: ReactiveControllerHost, private readonly o: LiveAuthOptions) {
    host.addController(this);
  }

  hostDisconnected(): void {
    this.dismissed = false;
  }

  /** The server asked for sign-in: show the dialog, again if it was dismissed. */
  request(): void {
    this.shown = true;
    this.dismissed = false;
    this.host.requestUpdate();
  }

  /** Where focus goes when the dialog closes; the button that opened it left the page with the opening. */
  private readonly returnFocus = (): HTMLElement | null => this.o.find(this.o.required() ? '[data-action="sign-in"]' : '[part~="composer"]');

  /** Cancel sign-in: scripted mode when offered, else close and keep the chat locked. */
  private cancel(): void {
    if (!this.o.required() || this.dismissed || this.o.fallBack()) return;
    this.dismissed = true;
    this.host.requestUpdate();
  }

  /** The inline prompt shown after a dismissal, with the button that reopens the dialog. */
  renderPrompt(): TemplateResult | typeof nothing {
    if (!this.o.required() || !this.dismissed) return nothing;
    return staticHtml`<div part="auth-prompt" class="auth">
      <p>${this.o.t('liveUnauthorized')}</p>
      <${buttonTag} class="live-button" size="s" variant="brand" appearance="accent" data-action="sign-in" .strings=${this.o.strings()} @click=${() => this.request()}>${this.o.t('liveSignIn')}</${buttonTag}>
    </div>`;
  }

  /** The modal dialog around the `auth` slot, once first requested. */
  renderDialog(): TemplateResult | typeof nothing {
    if (!this.shown) return nothing;
    const required = this.o.required();
    const open = required && !this.dismissed;
    const strings = this.o.strings();
    const onClose = (event: Event): void => {
      // Escape, the close button or Cancel; a close after signing in finds sign-in no longer required.
      if (event.target === event.currentTarget) this.cancel();
    };
    return staticHtml`<${dialogTag} part="auth-dialog" class="live-dialog auth-dialog" label=${this.o.t('liveSignIn')} .open=${open} .strings=${strings} ?data-open=${open} .returnFocusTo=${this.returnFocus} @lr-close=${onClose}>
      ${required ? html`<div part="auth" class="auth"><p>${this.o.t('liveUnauthorized')}</p><slot name="auth"></slot></div>` : nothing}
      <${buttonTag} class="live-button" slot="footer" size="s" appearance="outlined" data-action="sign-in-cancel" .strings=${strings} @click=${() => this.cancel()}>${this.o.t('liveSignInCancel')}</${buttonTag}>
    </${dialogTag}>`;
  }
}

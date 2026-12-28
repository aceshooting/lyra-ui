import { declaredDefaultConverter } from '../../../internal/converters.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { preventHeldPress, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { html, svg, nothing, type PropertyValues, type TemplateResult, type SVGTemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { iconFrame, spinnerIcon } from '../../../internal/icons.js';
import { styles } from './checkpoint.styles.js';
import { normalizeLyraTimestamp, renderTimestamp, type LyraTimestamp } from '../timestamp.js';
import { nextId } from '../../../internal/a11y.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_checkpointConfirmPrompt, LYRA_DEFAULT_checkpointLabel, LYRA_DEFAULT_checkpointRestore, LYRA_DEFAULT_checkpointRestoreWithContext, LYRA_DEFAULT_checkpointRestoring } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_cancel, LYRA_DEFAULT_confirm } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface CheckpointRestoreDetail {
  checkpointId: string;
  label: string;
}

export interface LyraCheckpointEventMap {
  'lr-restore': CustomEvent<CheckpointRestoreDetail>;
}

function bookmarkIcon(): SVGTemplateResult {
  return iconFrame(svg`<path d="M6 3h12a1 1 0 0 1 1 1v16l-7-4-7 4V4a1 1 0 0 1 1-1Z"></path>`);
}

/**
 * `<lr-checkpoint>` — an inline conversation restore point: a labeled marker between messages
 * whose Restore affordance confirms inline, then hands the host a `lr-restore` event. This
 * component persists and restores nothing itself — host state in, events out.
 *
 * @customElement lr-checkpoint
 * @slot - Optional supplemental content under the marker row (e.g. what changed since this
 *   point).
 * @event lr-restore - Restore was activated (after the inline confirm step, unless
 *   `without-restore-confirmation` is set). `detail: { checkpointId, label }`. Not cancelable — a request; this
 *   component performs no default action and stores nothing.
 * @csspart base - The marker root (`role="group"`).
 * @csspart line - Each of the two flanking rules.
 * @csspart icon - The bookmark glyph.
 * @csspart label - The computed label text.
 * @csspart timestamp - The formatted `timestamp`, when set.
 * @csspart restore-button - The Restore button. Not rendered while `without-restore`.
 * @csspart confirm-group - The inline confirm prompt, swapped in for `restore-button` while
 *   confirming.
 * @csspart confirm-prompt - The confirm prompt text.
 * @csspart confirm-button - Confirms the restore, firing `lr-restore`.
 * @csspart cancel-button - Cancels, reverting to `restore-button`.
 * @cssprop [--lr-checkpoint-spin-duration=var(--lr-transition-ambient)] - Restoring-spinner
 *   timing, inheriting the shared ambient-motion token by default (stopped under reduced motion).
 * @cssprop [--lr-checkpoint-gap=var(--lr-space-s)] - Gap between the rules and controls.
 * @cssprop [--lr-checkpoint-button-bg=var(--lr-color-surface)] - Resting background.
 * @cssprop [--lr-checkpoint-button-color=var(--lr-color-text)] - Resting text color.
 * @cssprop [--lr-checkpoint-button-border-color=var(--lr-color-border)] - Resting border color.
 * @cssprop [--lr-checkpoint-button-radius=var(--lr-radius-pill)] - Corner radius.
 * @cssprop [--lr-checkpoint-button-padding-inline=var(--lr-space-s)] - Inline padding.
 * @cssprop [--lr-checkpoint-button-hover-border-color=var(--lr-color-brand)] - Restore button
 *   border color while hovered or pressed.
 * @cssprop [--lr-checkpoint-button-hover-color=var(--lr-color-brand)] - Restore button text color
 *   while hovered or pressed.
 * @cssprop [--lr-checkpoint-button-active-bg=color-mix(in oklab, var(--lr-checkpoint-button-bg, var(--lr-color-surface)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Restore button background while pressed.
 * @cssprop [--lr-checkpoint-confirm-bg=var(--lr-color-brand-quiet)] - Confirm button background.
 * @cssprop [--lr-checkpoint-confirm-color=var(--lr-color-brand)] - Confirm button text color.
 * @cssprop [--lr-checkpoint-confirm-border-color=var(--lr-color-brand)] - Confirm button border color.
 * @cssprop --lr-checkpoint-confirm-hover-bg - Confirm button hover background. Defaults to its own
 *   fill mixed toward `--lr-color-mix-partner` by the hover step.
 * @cssprop --lr-checkpoint-confirm-active-bg - Confirm button pressed background. Defaults to its
 *   own fill mixed by the press step.
 * @cssprop [--lr-checkpoint-cancel-bg=var(--lr-color-surface)] - Cancel button background.
 * @cssprop [--lr-checkpoint-cancel-color=var(--lr-color-text)] - Cancel button text color.
 * @cssprop [--lr-checkpoint-cancel-hover-bg=var(--lr-color-surface-raised)] - Cancel button hover
 *   background.
 * @cssprop --lr-checkpoint-cancel-active-bg - Cancel button pressed background. Defaults to the
 *   hover background mixed by the press step.
 * @status stable
 * @since 4.0.0
 */
export class LyraCheckpoint extends LyraElement<LyraCheckpointEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    cancel: LYRA_DEFAULT_cancel,
    checkpointConfirmPrompt: LYRA_DEFAULT_checkpointConfirmPrompt,
    checkpointLabel: LYRA_DEFAULT_checkpointLabel,
    checkpointRestore: LYRA_DEFAULT_checkpointRestore,
    checkpointRestoreWithContext: LYRA_DEFAULT_checkpointRestoreWithContext,
    checkpointRestoring: LYRA_DEFAULT_checkpointRestoring,
    confirm: LYRA_DEFAULT_confirm,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** Opaque id echoed in the `lr-restore` event detail. */
  @property({ attribute: 'checkpoint-id', converter: declaredDefaultConverter('') }) checkpointId = '';

  /** Checkpoint name. The generic `'Checkpoint'` fallback renders while empty. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  /** Optional creation time, rendered as `<time datetime>`, default `hour:minute` in
   *  `effectiveLocale`. Invalid strings are treated as unset. */
  @property({ attribute: false }) timestamp?: LyraTimestamp;

  /** Overrides the default `hour:minute` rendering of `timestamp`.
   * A formatter that throws, or returns `null`/`undefined`, falls back to the default. */
  @property({ attribute: false }) formatTimestamp?: (date: Date) => string;

  /** Renders a plain marker with no button — for read-only views, or the currently-restored
   *  checkpoint. */
  @property({ type: Boolean, attribute: 'without-restore' }) withoutRestore = false;

  /** Skips the inline confirm step: Restore fires `lr-restore` immediately. */
  @property({ type: Boolean, attribute: 'without-restore-confirmation' })
  withoutRestoreConfirmation = false;

  /** Host-set busy state: the Restore button becomes `aria-disabled="true"` with a spinner beside
   *  the localized "Restoring…" text. */
  @property({ type: Boolean, reflect: true }) restoring = false;

  @state() private confirming = false;

  private readonly confirmPromptId = nextId('checkpoint-confirm-prompt');
  private focusGeneration = 0;
  private confirmingCheckpointId = '';
  private forwardedCheckpointId: string | undefined;

  private get computedLabel(): string {
    return normalizeLabel(this.label) ?? this.localize('checkpointLabel');
  }

  private get normalizedTimestamp(): Date | undefined {
    return normalizeLyraTimestamp(this.timestamp);
  }

  private fireRestore(): void {
    this.emit('lr-restore', {
      checkpointId: this.checkpointId,
      label: this.computedLabel,
    });
  }

  constructor() {
    super();
    repairControlFocusOnUpdate(this);
  }

  private onRestoreClick(renderedId: string): void {
    // A host click targets the current checkpoint. A press on the button targets the rendered one.
    if ((this.forwardedCheckpointId ?? renderedId) !== this.checkpointId) return;
    if (this.withoutRestore || this.restoring || this.confirming) return;
    if (this.withoutRestoreConfirmation) {
      this.fireRestore();
      return;
    }
    const retainsFocus = captureFocusContinuity(this);
    this.confirmingCheckpointId = this.checkpointId;
    this.confirming = true;
    const generation = ++this.focusGeneration;
    void this.updateComplete.then(() => {
      if (generation !== this.focusGeneration || !this.isConnected || !this.confirming || !retainsFocus()) return;
      (this.renderRoot.querySelector('[part="confirm-button"]') as HTMLButtonElement | null)?.focus();
    });
  }

  private revertToRestore(refocus: boolean): void {
    if (!this.confirming) return;
    const retainsFocus = refocus ? captureFocusContinuity(this) : undefined;
    this.confirming = false;
    const generation = ++this.focusGeneration;
    if (retainsFocus) {
      void this.updateComplete.then(() => {
        if (
          generation !== this.focusGeneration ||
          !this.isConnected ||
          this.confirming ||
          this.withoutRestore ||
          !retainsFocus()
        ) return;
        // Deliberately NOT gated on `restoring`. Confirming is the terminal action here: it destroys
        // the confirm group -- and with it the Confirm button holding focus -- and a host that
        // reacts to `lr-restore` by setting `restoring` does so synchronously, before this settle
        // runs. The restore button is still rendered in that state (`aria-disabled`, not `disabled`,
        // so still focusable) and is the component's only remaining stop, so declining the refocus
        // drops a keyboard user onto <body> at the moment the restore they authorised begins. The
        // `withoutRestore` check above stays because that branch renders no button at all, and the
        // optional call then covers every remaining "nothing to focus" case on its own.
        (this.renderRoot.querySelector('[part="restore-button"]') as HTMLButtonElement | null)?.focus();
      });
    }
  }

  private cancelStaleConfirmation(): boolean {
    if (!this.confirming || this.confirmingCheckpointId === this.checkpointId) return false;
    const focused = shadowFocusTarget(this)?.closest('[part="confirm-group"]');
    this.revertToRestore(Boolean(focused));
    return true;
  }

  private onConfirmClick = (event: Event): void => {
    if (!(event.currentTarget as HTMLElement).isConnected || this.cancelStaleConfirmation()) return;
    if (!this.confirming || this.withoutRestore || this.withoutRestoreConfirmation || this.restoring) {
      this.revertToRestore(false);
      return;
    }
    this.revertToRestore(true);
    this.fireRestore();
  };

  private onCancelClick = (): void => this.revertToRestore(true);

  private onConfirmGroupMouseDown = (e: MouseEvent): void => {
    if (e.button === 0) e.preventDefault();
  };

  private onConfirmGroupKeyDown = (e: KeyboardEvent): void => {
    // The key that opened the question must not answer it too.
    preventHeldPress(e);
    if (shouldIgnoreNavigationKey(e)) return;
    if (e.key === 'Escape' && this.confirming) {
      e.preventDefault();
      e.stopPropagation();
      this.revertToRestore(true);
    }
  };

  private onConfirmGroupFocusOut = (e: FocusEvent): void => {
    const next = e.relatedTarget as Node | null;
    const group = this.renderRoot.querySelector('[part="confirm-group"]');
    if (group && (!next || !group.contains(next))) this.revertToRestore(false);
  };

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (changed.has('checkpointId')) this.cancelStaleConfirmation();
    if (
      this.confirming &&
      (changed.has('withoutRestore') ||
        changed.has('withoutRestoreConfirmation') ||
        changed.has('restoring')) &&
      (this.withoutRestore || this.withoutRestoreConfirmation || this.restoring)
    ) {
      this.revertToRestore(
        !this.withoutRestore && Boolean(shadowFocusTarget(this)?.closest('[part="confirm-group"]'))
      );
    }
  }

  override disconnectedCallback(): void {
    this.confirming = false;
    this.focusGeneration++;
    super.disconnectedCallback();
  }

  override click(): void {
    if (!this.isConnected || this.withoutRestore || this.restoring || this.confirming ||
      this.forwardedCheckpointId !== undefined || deferClick(this)) return;
    this.forwardedCheckpointId = this.checkpointId;
    try {
      this.renderRoot.querySelector<HTMLButtonElement>('[part="restore-button"]')?.click();
    } finally {
      this.forwardedCheckpointId = undefined;
    }
  }

  /** Focuses the current action: the Confirm button while confirming, otherwise the restore button. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    const part = this.confirming ? 'confirm-button' : 'restore-button';
    this.renderRoot?.querySelector<HTMLButtonElement>(`[part="${part}"]`)?.focus(options);
  }

  /** Removes focus from whichever of this checkpoint's buttons holds it. */
  override blur(): void {
    (shadowFocusTarget(this) as HTMLElement | null)?.blur();
  }

  override render(): TemplateResult {
    const { checkpointId } = this;
    const label = this.computedLabel;
    const authored = this.getAttribute('aria-label');
    const ariaLabel = authored === '' ? '' : normalizeLabel(authored) ?? label;
    const ts = this.normalizedTimestamp;

    return html`<div part="base" role="group" aria-label=${ariaLabel}>
        <span part="line" aria-hidden="true"></span>
        <div class="checkpoint-controls">
          <span part="icon" aria-hidden="true">${bookmarkIcon()}</span>
          <span part="label">${label}</span>
          ${renderTimestamp(ts, this.effectiveLocale, this.formatTimestamp)}
          ${!this.withoutRestore
            ? this.confirming
              ? html`<span
                    part="confirm-group"
                    @mousedown=${this.onConfirmGroupMouseDown}
                    @keydown=${this.onConfirmGroupKeyDown}
                    @focusout=${this.onConfirmGroupFocusOut}
                  >
                    <span id=${this.confirmPromptId} part="confirm-prompt">${this.localize('checkpointConfirmPrompt')}</span>
                    <button
                      part="confirm-button"
                      type="button"
                      aria-describedby=${this.confirmPromptId}
                      @click=${this.onConfirmClick}
                    >${this.localize('confirm')}</button>
                    <button
                      part="cancel-button"
                      type="button"
                      aria-describedby=${this.confirmPromptId}
                      @click=${this.onCancelClick}
                    >${this.localize('cancel')}</button>
                  </span>`
              : keyed(checkpointId, html`<button
                    part="restore-button"
                    type="button"
                    aria-label=${this.restoring
                      ? nothing
                      : this.localize('checkpointRestoreWithContext', undefined, { label })}
                    aria-disabled=${this.restoring ? 'true' : 'false'}
                    @keydown=${preventHeldPress}
                    @click=${() => this.onRestoreClick(checkpointId)}
                  >${this.restoring
                      ? html`<span class="restore-spinner" aria-hidden="true">${spinnerIcon()}</span>`
                      : nothing}${this.restoring ? this.localize('checkpointRestoring') : this.localize('checkpointRestore')}</button>`)
            : nothing}
        </div>
        <span part="line" aria-hidden="true"></span>
      </div><slot></slot>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-checkpoint': LyraCheckpoint;
  }
}

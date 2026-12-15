import type { ReactiveController, ReactiveControllerHost } from 'lit';
import {
  observeExternalLabelAssociations,
  resolveExternalLabels,
  resolveExternalLabelText,
  type ExternalLabelHost,
} from './form-control-labels.js';

/** The host surface {@linkcode ExternalLabelPresenceController} needs. */
export interface ExternalLabelPresenceHost extends ExternalLabelHost, ReactiveControllerHost {
  readonly hasUpdated: boolean;
}

/** Callbacks a control supplies to {@linkcode ExternalLabelPresenceController}. */
export interface ExternalLabelPresenceOptions {
  /** Receives every resolved presence; the control stores it in reactive state. */
  changed(present: boolean): void;
  /** Defers the first browser-only read until hydration completes (`seedFirstRenderState`). */
  seed(read: () => void): void;
}

/**
 * Tracks whether an external `<label>` (a `<label for>` or a wrapping `<label>`) currently names a
 * control with non-empty text.
 *
 * A control whose semantic owner normally points `aria-labelledby` at its own slotted label must
 * drop that reference while an external label names it: `ExternalLabelController` writes the
 * external name as `aria-label` on the same owner, and `aria-labelledby` outranks `aria-label` in
 * accessible-name computation, so the external name would otherwise never be announced.
 *
 * The presence is re-read on connect (deferred past hydration before the first render), before
 * every update, when the root's label associations change, and on document adoption.
 */
export class ExternalLabelPresenceController implements ReactiveController {
  private subscription?: ReturnType<typeof observeExternalLabelAssociations>;

  constructor(
    private readonly host: ExternalLabelPresenceHost,
    private readonly options: ExternalLabelPresenceOptions,
  ) {
    host.addController(this);
  }

  hostConnected(): void {
    this.subscription?.disconnect();
    this.subscription = observeExternalLabelAssociations(this.host, () => this.sync());
    if (this.host.hasUpdated) this.sync();
    else this.options.seed(() => this.sync());
  }

  hostDisconnected(): void {
    this.subscription?.disconnect();
    this.subscription = undefined;
    this.options.changed(false);
  }

  hostUpdate(): void {
    if (this.host.hasUpdated && this.host.isConnected) this.sync();
  }

  /** Re-subscribes against the new document's association root. Call from `adoptedCallback()`. */
  adopted(): void {
    this.subscription?.disconnect();
    this.subscription = this.host.isConnected
      ? observeExternalLabelAssociations(this.host, () => this.sync())
      : undefined;
    this.sync();
  }

  private sync(): void {
    if (!this.host.isConnected) {
      this.options.changed(false);
      return;
    }
    const labels = resolveExternalLabels(this.host);
    this.subscription?.update(labels);
    this.options.changed(resolveExternalLabelText(labels, this.host) !== '');
  }
}

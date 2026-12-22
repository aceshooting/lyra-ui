import type { ReactiveController, ReactiveControllerHost } from 'lit';
import {
  observeExternalLabelAssociations,
  resolveExternalLabels,
  resolveExternalLabelText,
  subscribeHostExternalLabels,
  type ExternalLabelHost,
} from './form-control-label-core.js';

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
 * Reuses the resolved labels published by `ExternalLabelController` when present on the same host
 * so connecting and updating avoid duplicate `ElementInternals.labels` reads and root subscriptions.
 */
export class ExternalLabelPresenceController implements ReactiveController {
  private subscription?: ReturnType<typeof observeExternalLabelAssociations>;
  private hostSubscription?: ReturnType<typeof subscribeHostExternalLabels>;

  constructor(
    private readonly host: ExternalLabelPresenceHost,
    private readonly options: ExternalLabelPresenceOptions,
  ) {
    host.addController(this);
  }

  hostConnected(): void {
    this.teardownSubscriptions();
    this.hostSubscription = subscribeHostExternalLabels(this.host, (labels, text) => {
      if (!this.host.isConnected) return;
      const publish = (): void => this.applyPresence(labels, text);
      if (this.host.hasUpdated) publish();
      else this.options.seed(publish);
    });
    if (!this.hostSubscription.hasPublisher()) {
      this.subscription = observeExternalLabelAssociations(this.host, () => this.sync());
    }
    if (this.host.hasUpdated) this.sync(true);
    else this.options.seed(() => this.sync(true));
  }

  hostDisconnected(): void {
    this.teardownSubscriptions();
    this.options.changed(false);
  }

  hostUpdate(): void {
    if (this.host.hasUpdated && this.host.isConnected) this.sync(false);
  }

  /** Re-subscribes against the new document's association root. Call from `adoptedCallback()`. */
  adopted(): void {
    this.teardownSubscriptions();
    if (this.host.isConnected) {
      this.subscription = observeExternalLabelAssociations(this.host, () => this.sync());
    }
    this.sync(false);
  }

  private teardownSubscriptions(): void {
    this.subscription?.disconnect();
    this.subscription = undefined;
    this.hostSubscription?.unsubscribe();
    this.hostSubscription = undefined;
  }

  private applyPresence(labels: readonly HTMLLabelElement[], text?: string): void {
    const present = labels.length > 0 && (
      text !== undefined ? text !== '' : resolveExternalLabelText(labels, this.host) !== ''
    );
    this.options.changed(present);
  }

  private sync(preferPublished = false): void {
    if (!this.host.isConnected) {
      this.options.changed(false);
      return;
    }
    if (preferPublished) {
      const published = this.hostSubscription?.current();
      if (published) {
        this.applyPresence(published.labels, published.text);
        return;
      }
    }
    const labels = resolveExternalLabels(this.host);
    this.subscription?.update(labels);
    this.applyPresence(labels);
  }
}

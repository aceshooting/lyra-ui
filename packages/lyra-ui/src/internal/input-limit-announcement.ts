import type { ReactiveController, ReactiveControllerHost } from 'lit';
import type { AnnouncementPoliteness, AnnouncementSinkController } from './announcer.js';
import type { CollectionTruncation } from './collection-snapshot.js';

/** The announcement state of one collection's loss: `''` while nothing was lost. */
export function inputLossKey(loss: CollectionTruncation | undefined): string {
  return loss ? `${loss.source}:${loss.retained}:${loss.kept}` : '';
}

/** Announces `message` when the input-limit state (`loss`, or a composite key) changes;
 *  `politeness: false` records it silently. */
export function syncInputLimit(
  sink: AnnouncementSinkController,
  loss: CollectionTruncation | string | undefined,
  message: string,
  politeness: AnnouncementPoliteness | false = 'polite',
  stateOnly = false,
): void {
  sink.transition('input-limit', typeof loss === 'string' ? loss : inputLossKey(loss), message,
    politeness || undefined, stateOnly);
}

/**
 * Announces each rendered transition into a truncated input (an assigned collection over its
 * limit), never the state the host mounted with and never a render that stays truncated.
 */
export class InputLimitAnnouncement implements ReactiveController {
  private mounted = false;
  private wasLimited = false;

  constructor(
    host: ReactiveControllerHost,
    private readonly options: { limited(): boolean; announce(): void },
  ) {
    host.addController(this);
  }

  hostUpdated(): void {
    const limited = this.options.limited();
    if (this.mounted && limited && !this.wasLimited) this.options.announce();
    this.wasLimited = limited;
    this.mounted = true;
  }
}

import type { AnnouncementPoliteness, AnnouncementSinkController } from './announcer.js';

/** The part of `<lr-live-region>` that an announcement uses. */
interface AnnouncingRegion {
  mode: AnnouncementPoliteness;
  announce(text: string, options?: { force?: boolean }): void;
}

/**
 * Announces `text` through a component's own `<lr-live-region>`. A scoped registry can leave that
 * element without its class; the host's shared sink speaks then, so a missing part never breaks the
 * update that wanted to announce. Without a rendered region there is nothing to announce for.
 */
export function announceVia(
  region: AnnouncingRegion | null | undefined,
  sink: AnnouncementSinkController,
  text: string,
  politeness: AnnouncementPoliteness = 'polite',
  options: { force?: boolean } = { force: true },
): void {
  if (!region) return;
  if (typeof region.announce !== 'function') {
    sink.announce(text, politeness);
    return;
  }
  region.mode = politeness;
  region.announce(text, options);
}

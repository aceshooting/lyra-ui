/**
 * The throttling/coalescing ARIA live-region engine behind `<lr-live-region>`.
 */
export {
  acquireAnnouncementSink,
  ANNOUNCEMENT_SINK_ATTRIBUTE,
  Announcer,
} from '../internal/announcer.js';
export type {
  AnnounceOptions,
  AnnouncementPoliteness,
  AnnouncementSink,
  AnnouncementSinkOptions,
  AnnouncerOptions,
  AnnouncerTimerHost,
} from '../internal/announcer.js';

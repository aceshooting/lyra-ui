/**
 * The throttling/coalescing ARIA live-region engine behind `<lr-live-region>`, plus
 * `AnnouncementSinkController`, the reactive controller a component uses to own shared live-region handles.
 */
export {
  acquireAnnouncementSink,
  ANNOUNCEMENT_SINK_ATTRIBUTE,
  Announcer,
  AnnouncementSinkController,
} from '../internal/announcer.js';
export type {
  AnnounceOptions,
  AnnouncementPoliteness,
  AnnouncementSink,
  AnnouncementSinkOptions,
  AnnouncerOptions,
  AnnouncerTimerHost,
} from '../internal/announcer.js';

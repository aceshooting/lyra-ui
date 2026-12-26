import { html } from '@open-wc/testing';
import { describeViewerFetchAbortOwnership } from '../../../../test/contracts/viewer-transport-ownership.js';
import type { LyraCalendarViewer } from '../../lr-calendar-viewer.js';
import '../../lr-calendar-viewer.js';

describeViewerFetchAbortOwnership<LyraCalendarViewer>({
  tag: 'lr-calendar-viewer',
  extension: 'ics',
  readySelector: '[part~="event"]',
  documentText: [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//lyra-ui//test//EN',
    'BEGIN:VEVENT',
    'UID:resume@example.test',
    'DTSTAMP:20260701T090000Z',
    'DTSTART:20260714T140000Z',
    'DTEND:20260714T150000Z',
    'SUMMARY:Resumed document',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n'),
  render: strings => strings
    ? html`<lr-calendar-viewer .strings=${strings}></lr-calendar-viewer>`
    : html`<lr-calendar-viewer></lr-calendar-viewer>`,
});

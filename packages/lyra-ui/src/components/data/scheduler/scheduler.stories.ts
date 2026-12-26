import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-scheduler.js';
import type { LyraScheduler, SchedulerChangeDetail, SchedulerCreateDetail, SchedulerEvent } from './scheduler.class.js';

const meta: Meta = {
  title: 'Data Display/Scheduler',
  component: 'lr-scheduler',
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

const EVENTS: SchedulerEvent[] = [
  { id: 'standup', date: '2026-03-10T09:00', end: '2026-03-10T09:30', title: 'Standup' },
  { id: 'review', date: '2026-03-10T09:00', end: '2026-03-10T10:30', title: 'Design review', color: 'var(--lr-color-brand)' },
  { id: 'pairing', date: '2026-03-10T09:15', end: '2026-03-10T10:00', title: 'Pairing' },
  { id: 'offsite', date: '2026-03-11', end: '2026-03-13', title: 'Team offsite' },
  { id: 'planning', date: '2026-03-12T14:00', end: '2026-03-12T15:00', title: 'Sprint planning', color: 'var(--lr-color-success)' },
  { id: 'release', date: '2026-03-13T16:00', end: '2026-03-13T17:30', title: 'Release window' },
];

/** A read-only week: overlapping events share their cluster's width, all-day events sit on top. */
export const Week: Story = {
  render: () => html`<lr-scheduler time-zone="UTC" view-date="2026-03-11" first-day-of-week="mon" .events=${EVENTS}></lr-scheduler>`,
};

export const WorkWeek: Story = {
  render: () => html`<lr-scheduler view="work-week" time-zone="UTC" view-date="2026-03-11" day-start-hour="7" day-end-hour="20" .events=${EVENTS}></lr-scheduler>`,
};

export const Day: Story = {
  render: () => html`<lr-scheduler view="day" time-zone="UTC" view-date="2026-03-10" slot-duration="15" .events=${EVENTS}></lr-scheduler>`,
};

/** The host applies every request by assigning a new array; the component never edits `events`. */
export const HostAppliedEditing: Story = {
  render: () => {
    const apply = (event: Event) => {
      const scheduler = event.currentTarget as LyraScheduler;
      if (event.type === 'lr-event-create-request') {
        const { start, end, allDay, startDay, endDay } = (event as CustomEvent<SchedulerCreateDetail>).detail;
        const placement = allDay ? { date: startDay!, end: endDay, allDay } : { date: start, end, allDay };
        scheduler.events = [...scheduler.events, { id: `new-${start.getTime()}`, title: 'New meeting', ...placement }];
        return;
      }
      const { event: record, start, end, allDay, startDay, endDay } = (event as CustomEvent<SchedulerChangeDetail>).detail;
      // Store ISO days for all-day proposals so the record stays all-day on the same days.
      const placement = allDay ? { date: startDay!, end: endDay, allDay } : { date: start, end, allDay };
      scheduler.events = scheduler.events.map(item => item === record ? { ...item, ...placement } : item);
    };
    return html`<lr-scheduler editable time-zone="UTC" view-date="2026-03-11" first-day-of-week="mon" .events=${EVENTS}
      @lr-event-create-request=${apply} @lr-event-move-request=${apply} @lr-event-resize-request=${apply}></lr-scheduler>`;
  },
};

/** A listener vetoes moves on weekends; the event returns to its original placement. */
export const Veto: Story = {
  render: () => html`<lr-scheduler editable time-zone="UTC" view-date="2026-03-11" first-day-of-week="mon" .events=${EVENTS}
    @lr-event-move-request=${(event: CustomEvent<SchedulerChangeDetail>) => {
      const day = event.detail.start.getUTCDay();
      if (day === 0 || day === 6) event.preventDefault();
    }}></lr-scheduler>`,
};

/** Positions and labels follow `time-zone`, including across the daylight-saving change. */
export const TimeZone: Story = {
  render: () => html`<lr-scheduler view="day" time-zone="America/New_York" view-date="2026-03-08" .events=${[
    { id: 'night', date: '2026-03-08T06:00:00Z', end: '2026-03-08T08:00:00Z', title: 'Night shift (spans the clock change)' },
    { id: 'brunch', date: '2026-03-08T15:00:00Z', end: '2026-03-08T16:30:00Z', title: 'Brunch' },
  ]}></lr-scheduler>`,
};

/** 320px, right-to-left, long and unbroken titles, with every header control and editing on. */
export const NarrowRtl: Story = {
  name: 'Narrow RTL (320px) with long content',
  render: () => html`<div dir="rtl" lang="ar" style="inline-size: 320px; max-inline-size: 100%;">
    <lr-scheduler editable time-zone="UTC" view-date="2026-03-10" first-day-of-week="mon"
      aria-label="جدول الاجتماعات الأسبوعية لفريق الإصدار"
      .events=${[
        ...EVENTS,
        { id: 'long', date: '2026-03-10T11:00', end: '2026-03-10T12:00', title: 'مراجعة تخطيط الإصدار لجميع مناطق النشر والإنتاج' },
        { id: 'unbroken', date: '2026-03-10T11:00', end: '2026-03-10T11:30', title: 'release-approval-with-an-intentionally-unbroken-identifier' },
      ]}></lr-scheduler>
  </div>`,
};

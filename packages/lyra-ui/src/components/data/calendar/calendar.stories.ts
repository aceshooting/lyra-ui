import type { Meta, StoryObj } from '@storybook/web-components-vite'; import { html } from 'lit'; import '../../lr-calendar.js';
const meta: Meta = { title: 'Calendar', component: 'lr-calendar', tags: ['autodocs'] }; export default meta; type Story = StoryObj;
export const WeekNumbers: Story = {
  render: () => html`<lr-calendar show-week-numbers first-day-of-week="mon" view-date="2021-01-01"></lr-calendar>`,
};
export const Month: Story = { render: () => html`<lr-calendar view-date="2026-07-01" .events=${[{ date: '2026-07-15', title: 'Planning review' }, { date: '2026-07-22', title: 'Release' }]}></lr-calendar>` };

/** Agenda is a closed display mode; invalid values normalize back to the month view. */
export const Agenda: Story = {
  render: () => html`
    <lr-calendar
      view="agenda"
      view-date="2026-07-01"
      .events=${[
        { date: '2026-07-15', title: 'Planning review', color: 'var(--lr-color-brand)' },
        { date: '2026-07-22', title: 'Release' },
      ]}
    ></lr-calendar>
  `,
};

/** The two navigation controls have symmetric, purpose-specific styling hooks. */
export const NavigationParts: Story = {
  render: () => html`
    <style>
      .navigation-parts::part(previous-button),
      .navigation-parts::part(next-button) {
        border-style: dashed;
      }
    </style>
    <lr-calendar class="navigation-parts" view-date="2026-07-01"></lr-calendar>
  `,
};
// Exact narrow RTL allocation with long localized and unbroken event content. This is below the
// 28rem @container threshold, so it also exercises the calendar host's own containment context.
export const NarrowAllocation: Story = {
  name: 'Narrow RTL (320px) with long content',
  render: () => html`
    <div dir="rtl" style="inline-size: 320px; max-inline-size: 100%;">
      <lr-calendar
        aria-label="جدول الإصدارات والمراجعات الشهرية"
        view-date="2026-07-01"
        .events=${[
          { date: '2026-07-15', title: 'مراجعة تخطيط الإصدار لجميع مناطق النشر والإنتاج' },
          { date: '2026-07-22', title: 'release-approval-with-an-intentionally-unbroken-identifier' },
        ]}
      ></lr-calendar>
    </div>
  `,
};

/** `firstDayOfWeek` defaults to `'auto'`, deriving the week start from the effective locale (a
 * French locale is Monday-first) -- and still accepts an explicit override, either a bare `0`-`6`
 * index or one of the shared weekday-name tokens (`'auto'`, then `'sun'` through `'sat'`) that
 * `lr-date-picker`/`lr-date-input` already accept, to pin the week start independent of locale. */
export const LocalizedWeekStart: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`firstDayOfWeek` defaults to `\'auto\'` and derives the week start from `locale` (French is Monday-first); an explicit `first-day-of-week="sun"` overrides that regardless of locale.',
      },
    },
  },
  render: () => html`
    <div style="display: flex; gap: 1.5rem; flex-wrap: wrap;">
      <div>
        <p>Auto (locale-derived, French = Monday-first)</p>
        <lr-calendar locale="fr-FR" view-date="2026-07-01"></lr-calendar>
      </div>
      <div>
        <p>Explicit override: Sunday-first regardless of locale</p>
        <lr-calendar locale="fr-FR" first-day-of-week="sun" view-date="2026-07-01"></lr-calendar>
      </div>
    </div>
  `,
};

/** Navigation, day, and agenda state paint hooks inherit from an application theme ancestor and remain independently adjustable. */
export const StateThemeHooks: Story = {
  render: () => html`
    <div
      style="
        --lr-calendar-nav-hover-bg: var(--lr-color-warning-quiet);
        --lr-calendar-nav-active-bg: var(--lr-color-warning);
        --lr-calendar-day-hover-bg: var(--lr-color-success-quiet);
        --lr-calendar-day-active-bg: var(--lr-color-success);
        --lr-calendar-event-hover-tint: color-mix(in srgb, var(--lr-color-warning) 30%, transparent);
        --lr-calendar-agenda-event-hover-bg: var(--lr-color-danger-quiet);
        --lr-calendar-agenda-event-active-bg: var(--lr-color-danger);
        --lr-calendar-day-selected-bg: var(--lr-color-success-quiet);
        --lr-calendar-day-outside-color: var(--lr-color-warning);
        --lr-calendar-day-outside-bg: var(--lr-color-warning-quiet);
        --lr-calendar-day-today-outline-color: var(--lr-color-danger);
      "
    >
      <output aria-label="Visible month">2026-07-01</output>
      <lr-calendar
        view-date="2026-07-01"
        value="2026-07-15"
        .events=${[{ date: '2026-07-15', title: 'Planning review' }]}
        @lr-month-change=${(event: CustomEvent<{ viewDate: string }>) => {
          const output = (event.currentTarget as HTMLElement).previousElementSibling;
          if (output) output.textContent = event.detail.viewDate;
        }}
      ></lr-calendar>
      <lr-calendar
        view="agenda"
        view-date="2026-07-01"
        .events=${[{ date: '2026-07-15', title: 'Agenda state hook' }]}
      ></lr-calendar>
    </div>
  `,
};


/** Early ISO years remain in the authored month while navigating. */
export const EarlyYear: Story = {
  render: () => html`<lr-calendar view-date="0099-07-01" .events=${[{ date: '0099-07-15', title: 'Historical event' }]}></lr-calendar>`,
};

export const InputLimit: Story = {
  render: () => html`<lr-calendar view="agenda" view-date="2026-07-01" .events=${Array.from({ length: 10001 }, (_, index) => ({
    date: `2026-07-${String(1 + index % 28).padStart(2, '0')}`, title: `Event ${index + 1}`,
  }))}></lr-calendar>`,
};

/** Light custom fills get a derived readable foreground; `textColor` pins one explicitly. */
export const EventTextColor: Story = {
  render: () => html`
    <lr-calendar
      view-date="2026-07-01"
      .events=${[
        { date: '2026-07-14', title: 'Quiet fill', color: 'var(--lr-color-brand-quiet)' },
        { date: '2026-07-15', title: 'Warning fill', color: 'var(--lr-color-warning-quiet)' },
        { date: '2026-07-16', title: 'Pinned text', color: 'var(--lr-color-danger-quiet)', textColor: 'var(--lr-color-danger)' },
      ]}
    ></lr-calendar>
  `,
};

/** `dayContent` renders extra per-day content under the day number, described on the cell. */
export const DayContent: Story = {
  render: () => html`
    <lr-calendar
      view-date="2026-07-01"
      .dayContent=${(date: Date, { outside }: { outside: boolean }) =>
        outside || date.getDay() === 0 || date.getDay() === 6 ? null : html`<span>${90 + date.getDate()} EUR</span>`}
    ></lr-calendar>
  `,
};

/** A shared month control drives the calendar through view-date. */
export const ExternalMonthControl: Story = {
  render: () => html`
    <label>Month <input type="month" value="2026-07" @change=${(event: Event) => {
      const input = event.currentTarget as HTMLInputElement;
      if (input.value) input.closest('label')?.nextElementSibling?.setAttribute('view-date', input.value + '-01');
    }}></label>
    <lr-calendar without-navigation view-date="2026-07-01" @lr-month-change=${(event: CustomEvent<{ viewDate: string }>) => {
      const input = (event.currentTarget as HTMLElement).previousElementSibling?.querySelector('input');
      if (input) input.value = event.detail.viewDate.slice(0, 7);
    }}></lr-calendar>
  `,
};

export const DayParts: Story = {
  render: () => {
    const restDates = new Set(['2026-07-12', '2026-07-19', '2026-07-26']);
    return html`
      <style>
        lr-calendar[data-rest-days]::part(day-rest) {
          border-inline-end-style: dashed;
          border-inline-end-color: var(--lr-color-brand);
        }
        @media (forced-colors: active) {
          lr-calendar[data-rest-days]::part(day-rest) {
            border-inline-end-color: CanvasText;
          }
        }
      </style>
      <lr-calendar
        data-rest-days
        view-date="2026-07-01"
        .dayParts=${(_date: Date, context: { date: string }) => restDates.has(context.date) ? ['day-rest'] : undefined}
        .dayContent=${(_date: Date, context: { date: string }) => restDates.has(context.date) ? 'Rest day' : undefined}
      ></lr-calendar>
    `;
  },
};

export const YearOverview: Story = {
  render: () => html`
    <lr-calendar view="year" year="2026" first-day-of-week="mon"
      .dayParts=${(_day: Date, context: { date: string }) =>
        context.date === '2026-03-16' ? ['day-training'] : []}
      .dayContent=${(_day: Date, context: { date: string }) =>
        context.date === '2026-03-16' ? 'Training' : undefined}>
      <p slot="legend">Training marks a scheduled session. Select a month to open its details.</p>
    </lr-calendar>
  `,
};

/** `monthContent` adds a summary line under each mini-month heading, which also describes the
 *  heading button. `without-header` hides the calendar's own year title for an application header. */
export const YearMonthSummaries: Story = {
  render: () => html`
    <h2>Training year 2026</h2>
    <lr-calendar view="year" year="2026" first-day-of-week="mon" without-header aria-label="Training year 2026"
      .events=${[
        { date: '2026-03-16', title: 'Training' },
        { date: '2026-03-23', title: 'Training' },
        { date: '2026-09-07', title: 'Assessment' },
      ]}
      .monthContent=${(_month: Date, context: { events: readonly unknown[] }) =>
        context.events.length ? `${context.events.length} sessions` : 'No sessions'}>
    </lr-calendar>
  `,
};

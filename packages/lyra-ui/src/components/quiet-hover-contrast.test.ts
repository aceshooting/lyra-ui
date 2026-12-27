import { expect, fixture, fixtureCleanup, html } from '@open-wc/testing';
import { resolvedColorToken } from '../../test/color-contrast.js';
import {
  compositeOver,
  opaqueBackgroundRgb,
  probePointerContrast,
  type ColorScheme,
  type ProbePointerContrastOptions,
} from '../../test/contrast-probe.js';
import { twoFrames } from '../../test/frames.js';
import { settle as settleVideoPlaylist, stubPlayback } from '../../test/video-playlist-fixtures.js';
import { wav } from '../../test/wav-fixture.js';
import { setReducedMotion } from '../../test/wtr-media.js';
import { resetMouse } from '../../test/wtr-mouse.js';
import './lr-audio-player.js';
import './lr-calendar.js';
import './lr-graph-legend.js';
import './lr-map.js';
import './lr-notification-list.js';
import './lr-video-playlist.js';
import type { LyraAudioPlayer, LyraAudioPlayerItem } from './media/audio-player/audio-player.class.js';
import type { CalendarEvent, LyraCalendar } from './data/calendar/calendar.class.js';
import type { LyraGraphLegend } from './retrieval/graph-legend/graph-legend.class.js';
import type { LyraMap } from './media/map/map.class.js';
import type { LyraNotificationList, LyraNotificationListItem } from './overlays/notification-list/notification-list.class.js';
import type { LyraVideoPlaylist } from './media/video-playlist/video-playlist.class.js';
import type { LyraVideo } from './media/video/video.class.js';

interface ContrastProbe {
  readonly probe: ProbePointerContrastOptions;
  readonly prepare?: () => Promise<void> | void;
}

interface ContrastCase {
  readonly name: string;
  readonly mount: (scheme: ColorScheme) => Promise<{
    readonly probes: readonly ContrastProbe[];
    readonly teardown?: () => void;
  }>;
}

function centerOf(element: Element): () => [number, number] {
  return () => {
    const rect = element.getBoundingClientRect();
    return [rect.left + rect.width / 2, rect.top + rect.height / 2];
  };
}

function requireElement<T extends Element = HTMLElement>(root: ParentNode, selector: string, context: string): T {
  const node = root.querySelector<T>(selector);
  expect(node !== null, `${context}: missing ${selector}`).to.equal(true);
  return node!;
}

const OVERFLOW_EVENTS: readonly CalendarEvent[] = [
  ...Array.from({ length: 5 }, (_, index) => ({ date: '2026-07-15', title: `Event ${index + 1}` })),
  ...Array.from({ length: 5 }, (_, index) => ({ date: '2026-07-16', title: `Selected ${index + 1}` })),
  ...Array.from({ length: 5 }, (_, index) => ({ date: '2026-06-29', title: `Outside ${index + 1}` })),
];

const CASES: readonly ContrastCase[] = [
  {
    name: 'lr-calendar',
    async mount(scheme) {
      const wrapper = await fixture<HTMLElement>(html`
        <div>
          <lr-calendar
            data-lr-theme=${scheme}
            view-date="2026-07-01"
            value="2026-07-16"
            .events=${OVERFLOW_EVENTS}
          ></lr-calendar>
        </div>
      `);
      const el = requireElement<LyraCalendar>(wrapper, 'lr-calendar', `${scheme}/lr-calendar`);
      await el.updateComplete;
      await twoFrames();
      wrapper.style.backgroundColor = resolvedColorToken(el.shadowRoot!, '--lr-color-surface');
      const backdrop = opaqueBackgroundRgb(wrapper, `${scheme}/lr-calendar`);

      const root = el.shadowRoot!;
      const outsideDay = requireElement<HTMLElement>(root, '[part~="day"][data-date="2026-06-29"][data-outside="true"]', `${scheme}/lr-calendar/outside`);
      const outsideDate = requireElement<HTMLElement>(outsideDay, '[part="date"]', `${scheme}/lr-calendar/outside/date`);
      const outsideLimit = requireElement<HTMLElement>(outsideDay, '[part="event-limit"]', `${scheme}/lr-calendar/outside/event-limit`);
      const plainDay = requireElement<HTMLElement>(root, '[part~="day"][data-date="2026-07-15"]', `${scheme}/lr-calendar/plain`);
      const plainLimit = requireElement<HTMLElement>(plainDay, '[part="event-limit"]', `${scheme}/lr-calendar/plain/event-limit`);
      const selectedDay = requireElement<HTMLElement>(root, '[part~="day"][data-date="2026-07-16"][data-selected="true"]', `${scheme}/lr-calendar/selected`);
      const selectedLimit = requireElement<HTMLElement>(selectedDay, '[part="event-limit"]', `${scheme}/lr-calendar/selected/event-limit`);

      const outsideSelectedWrapper = await fixture<HTMLElement>(html`
        <div>
          <lr-calendar
            data-lr-theme=${scheme}
            view-date="2026-07-01"
            value="2026-06-29"
          ></lr-calendar>
        </div>
      `);
      const outsideSelectedEl = requireElement<LyraCalendar>(outsideSelectedWrapper, 'lr-calendar', `${scheme}/lr-calendar/outside-selected`);
      await outsideSelectedEl.updateComplete;
      await twoFrames();
      outsideSelectedWrapper.style.backgroundColor = resolvedColorToken(outsideSelectedEl.shadowRoot!, '--lr-color-surface');
      const outsideSelectedBackdrop = opaqueBackgroundRgb(outsideSelectedWrapper, `${scheme}/lr-calendar/outside-selected`);
      const outsideSelectedDay = requireElement<HTMLElement>(
        outsideSelectedEl.shadowRoot!,
        '[part~="day"][data-date="2026-06-29"][data-outside="true"][data-selected="true"]',
        `${scheme}/lr-calendar/outside-selected`,
      );
      const outsideSelectedDate = requireElement<HTMLElement>(outsideSelectedDay, '[part="date"]', `${scheme}/lr-calendar/outside-selected/date`);

      const yearWrapper = await fixture<HTMLElement>(html`
        <div>
          <lr-calendar
            data-lr-theme=${scheme}
            view="year"
            view-date="2026-07-01"
            value="2026-07-16"
            .events=${OVERFLOW_EVENTS}
          ></lr-calendar>
        </div>
      `);
      const yearEl = requireElement<LyraCalendar>(yearWrapper, 'lr-calendar', `${scheme}/lr-calendar/year`);
      await yearEl.updateComplete;
      await twoFrames();
      yearWrapper.style.backgroundColor = resolvedColorToken(yearEl.shadowRoot!, '--lr-color-surface');
      const yearBackdrop = opaqueBackgroundRgb(yearWrapper, `${scheme}/lr-calendar/year`);
      const yearPlainDay = requireElement<HTMLElement>(yearEl.shadowRoot!, '[part~="day"][data-date="2026-07-15"]', `${scheme}/lr-calendar/year-plain`);
      const yearPlainCount = requireElement<HTMLElement>(yearPlainDay, '[part="year-event-count"]', `${scheme}/lr-calendar/year-plain/count`);
      const yearSelectedDay = requireElement<HTMLElement>(yearEl.shadowRoot!, '[part~="day"][data-date="2026-07-16"][data-selected="true"]', `${scheme}/lr-calendar/year-selected`);
      const yearSelectedCount = requireElement<HTMLElement>(yearSelectedDay, '[part="year-event-count"]', `${scheme}/lr-calendar/year-selected/count`);

      return {
        probes: [
          {
            prepare: async () => { el.value = '2026-07-16'; await el.updateComplete; await twoFrames(); },
            probe: {
              surface: outsideDay,
              backdrop,
              targets: [
                { label: 'date', node: outsideDate },
                { label: 'event-limit', node: outsideLimit },
              ],
              context: `${scheme}/lr-calendar/outside`,
              point: centerOf(outsideDate),
            },
          },
          {
            prepare: async () => { outsideSelectedEl.value = '2026-06-29'; await outsideSelectedEl.updateComplete; await twoFrames(); },
            probe: {
              surface: outsideSelectedDay,
              backdrop: outsideSelectedBackdrop,
              targets: [{ label: 'date', node: outsideSelectedDate }],
              context: `${scheme}/lr-calendar/outside-selected`,
              point: centerOf(outsideSelectedDate),
            },
          },
          {
            prepare: async () => { el.value = '2026-07-16'; await el.updateComplete; await twoFrames(); },
            probe: {
              surface: plainDay,
              backdrop,
              targets: [{ label: 'event-limit', node: plainLimit }],
              context: `${scheme}/lr-calendar/plain`,
              point: centerOf(plainLimit),
            },
          },
          {
            prepare: async () => { el.value = '2026-07-16'; await el.updateComplete; await twoFrames(); },
            probe: {
              surface: selectedDay,
              backdrop,
              targets: [{ label: 'event-limit', node: selectedLimit }],
              context: `${scheme}/lr-calendar/selected`,
              point: centerOf(selectedLimit),
            },
          },
          {
            prepare: async () => { yearEl.value = '2026-07-16'; await yearEl.updateComplete; await twoFrames(); },
            probe: {
              surface: yearPlainDay,
              backdrop: yearBackdrop,
              targets: [{ label: 'year-event-count', node: yearPlainCount }],
              context: `${scheme}/lr-calendar/year-plain`,
              point: centerOf(yearPlainDay),
            },
          },
          {
            prepare: async () => { yearEl.value = '2026-07-16'; await yearEl.updateComplete; await twoFrames(); },
            probe: {
              surface: yearSelectedDay,
              backdrop: yearBackdrop,
              targets: [{ label: 'year-event-count', node: yearSelectedCount }],
              context: `${scheme}/lr-calendar/year-selected`,
              point: centerOf(yearSelectedDay),
            },
          },
        ],
      };
    },
  },
  {
    name: 'lr-audio-player',
    async mount(scheme) {
      const urls = [URL.createObjectURL(wav(1)), URL.createObjectURL(wav(1))];
      const items: readonly LyraAudioPlayerItem[] = [
        { id: 't1', src: urls[0]!, title: 'Opening Theme', artist: 'Composer A', album: 'Suite 1', duration: 95 },
        { id: 't2', src: urls[1]!, title: 'Second Movement', artist: 'Composer B', album: 'Suite 1', duration: 142 },
      ];
      const el = await fixture<LyraAudioPlayer>(html`
        <lr-audio-player data-lr-theme=${scheme} active-index="0" .items=${items}></lr-audio-player>
      `);
      await el.updateComplete;
      await twoFrames();

      const root = el.shadowRoot!;
      const playlist = requireElement<HTMLElement>(root, '[part="playlist"]', `${scheme}/lr-audio-player/playlist`);
      const backdrop = opaqueBackgroundRgb(playlist, `${scheme}/lr-audio-player/playlist`);
      const rows = [...root.querySelectorAll<HTMLButtonElement>('[part="playlist-item"]')];
      expect(rows.length, `${scheme}/lr-audio-player: expected 2 playlist rows`).to.equal(2);
      const currentRow = rows[0]!;
      const inactiveRow = rows[1]!;
      expect(currentRow.getAttribute('aria-current'), `${scheme}/lr-audio-player: row 0 current`).to.equal('true');
      expect(inactiveRow.hasAttribute('aria-current'), `${scheme}/lr-audio-player: row 1 inactive`).to.equal(false);

      const rowTargets = (row: HTMLElement, state: string) => [
        { label: 'playlist-index', node: requireElement(row, '[part="playlist-index"]', `${scheme}/lr-audio-player/${state}`) },
        { label: 'playlist-meta', node: requireElement(row, '[part="playlist-meta"]', `${scheme}/lr-audio-player/${state}`) },
        { label: 'playlist-duration', node: requireElement(row, '[part="playlist-duration"]', `${scheme}/lr-audio-player/${state}`) },
      ];

      return {
        probes: [
          {
            prepare: async () => { el.activeIndex = 0; await el.updateComplete; await twoFrames(); },
            probe: {
              surface: currentRow,
              backdrop,
              targets: rowTargets(currentRow, 'current'),
              context: `${scheme}/lr-audio-player/current`,
            },
          },
          {
            prepare: async () => { el.activeIndex = 0; await el.updateComplete; await twoFrames(); },
            probe: {
              surface: inactiveRow,
              backdrop,
              targets: rowTargets(inactiveRow, 'inactive'),
              context: `${scheme}/lr-audio-player/inactive`,
            },
          },
        ],
        teardown: () => {
          for (const url of urls) URL.revokeObjectURL(url);
        },
      };
    },
  },
  {
    name: 'lr-video-playlist',
    async mount(scheme) {
      const el = await fixture<LyraVideoPlaylist>(html`
        <lr-video-playlist data-lr-theme=${scheme}>
          <lr-video title="Lesson 1" duration="125"></lr-video>
          <lr-video title="Lesson 2" duration="240"></lr-video>
        </lr-video-playlist>
      `);
      await settleVideoPlaylist(el);
      for (const child of el.querySelectorAll<LyraVideo>('lr-video')) stubPlayback(child);
      await twoFrames();

      const root = el.shadowRoot!;
      const playlist = requireElement<HTMLElement>(root, '[part="playlist"]', `${scheme}/lr-video-playlist/playlist`);
      const backdrop = opaqueBackgroundRgb(playlist, `${scheme}/lr-video-playlist/playlist`);
      const rows = [...root.querySelectorAll<HTMLButtonElement>('[part="playlist-item"]')];
      expect(rows.length, `${scheme}/lr-video-playlist: expected 2 playlist rows`).to.equal(2);
      const currentRow = rows[0]!;
      const inactiveRow = rows[1]!;
      expect(currentRow.getAttribute('aria-current'), `${scheme}/lr-video-playlist: row 0 current`).to.equal('true');
      expect(inactiveRow.getAttribute('aria-current'), `${scheme}/lr-video-playlist: row 1 inactive`).to.equal('false');

      return {
        probes: [
          {
            prepare: async () => { el.goTo(0); await settleVideoPlaylist(el); await twoFrames(); },
            probe: {
              surface: currentRow,
              backdrop,
              targets: [{ label: 'playlist-duration', node: requireElement(currentRow, '[part="playlist-duration"]', `${scheme}/lr-video-playlist/current`) }],
              context: `${scheme}/lr-video-playlist/current`,
            },
          },
          {
            prepare: async () => { el.goTo(0); await settleVideoPlaylist(el); await twoFrames(); },
            probe: {
              surface: inactiveRow,
              backdrop,
              targets: [{ label: 'playlist-duration', node: requireElement(inactiveRow, '[part="playlist-duration"]', `${scheme}/lr-video-playlist/inactive`) }],
              context: `${scheme}/lr-video-playlist/inactive`,
            },
          },
        ],
      };
    },
  },
  {
    name: 'lr-notification-list',
    async mount(scheme) {
      const createdAt = new Date('2025-01-02T03:04:05Z');
      const items: readonly LyraNotificationListItem[] = [
        {
          id: 'unread',
          title: 'Deployment ready',
          actor: 'Riley',
          excerpt: 'Build checks passed on the release candidate.',
          createdAt,
          read: false,
          href: '#deploy',
        },
        {
          id: 'read',
          title: 'Archive complete',
          actor: 'Morgan',
          excerpt: 'Monthly snapshot stored without errors.',
          createdAt,
          read: true,
        },
      ];
      const el = await fixture<LyraNotificationList>(html`
        <lr-notification-list data-lr-theme=${scheme} row-activation .items=${items}></lr-notification-list>
      `);
      el.addEventListener('lr-notification-open', (event) => event.preventDefault());
      await el.updateComplete;
      await twoFrames();

      const root = el.shadowRoot!;
      const base = requireElement<HTMLElement>(root, '[part="base"]', `${scheme}/lr-notification-list/base`);
      const backdrop = opaqueBackgroundRgb(base, `${scheme}/lr-notification-list/base`);

      const rowProbe = (id: string): ContrastProbe => {
        const row = requireElement<HTMLElement>(root, `[data-notification-id="${id}"]`, `${scheme}/lr-notification-list/${id}`);
        const action = requireElement<HTMLElement>(row, '[part="item-action"]', `${scheme}/lr-notification-list/${id}/action`);
        const metadata = requireElement<HTMLElement>(row, '[part="metadata"]', `${scheme}/lr-notification-list/${id}/metadata`);
        const excerpt = requireElement<HTMLElement>(row, '[part="excerpt"]', `${scheme}/lr-notification-list/${id}/excerpt`);
        const relativeTime = requireElement<HTMLElement>(metadata, 'lr-relative-time', `${scheme}/lr-notification-list/${id}/time`);
        return {
          probe: {
            surface: row,
            hoverTarget: action,
            backdrop,
            targets: [
              { label: 'metadata', node: metadata },
              { label: 'relative-time', node: relativeTime },
              { label: 'excerpt', node: excerpt },
            ],
            context: `${scheme}/lr-notification-list/${id}`,
            point: centerOf(excerpt),
          },
        };
      };

      return {
        probes: [rowProbe('unread'), rowProbe('read')],
      };
    },
  },
  {
    name: 'lr-graph-legend',
    async mount(scheme) {
      const wrapper = await fixture<HTMLElement>(html`
        <div>
          <lr-graph-legend data-lr-theme=${scheme}></lr-graph-legend>
        </div>
      `);
      const el = requireElement<LyraGraphLegend>(wrapper, 'lr-graph-legend', `${scheme}/lr-graph-legend`);
      el.types = [
        { id: 'service', label: 'Service', shape: 'circle' },
        { id: 'queue', label: 'Queue', shape: 'square' },
      ];
      el.counts = { service: 12, queue: 4 };
      el.hiddenTypes = ['queue'];
      el.addEventListener('lr-visibility-change-request', (event) => event.preventDefault());
      await el.updateComplete;
      await twoFrames();

      wrapper.style.backgroundColor = resolvedColorToken(el.shadowRoot!, '--lr-color-surface');
      const backdrop = opaqueBackgroundRgb(wrapper, `${scheme}/lr-graph-legend`);
      const root = el.shadowRoot!;
      const visibleItem = requireElement<HTMLButtonElement>(root, 'button[part~="item"]:not([data-hidden])', `${scheme}/lr-graph-legend/visible`);
      const hiddenItem = requireElement<HTMLButtonElement>(root, 'button[part~="item"][data-hidden]', `${scheme}/lr-graph-legend/hidden`);

      return {
        probes: [
          {
            probe: {
              surface: visibleItem,
              backdrop,
              targets: [
                { label: 'label', node: requireElement(visibleItem, '[part="label"]', `${scheme}/lr-graph-legend/visible/label`) },
                { label: 'count', node: requireElement(visibleItem, '[part="count"]', `${scheme}/lr-graph-legend/visible/count`) },
              ],
              context: `${scheme}/lr-graph-legend/visible`,
            },
          },
          {
            probe: {
              surface: hiddenItem,
              backdrop,
              targets: [
                { label: 'label', node: requireElement(hiddenItem, '[part="label"]', `${scheme}/lr-graph-legend/hidden/label`) },
                { label: 'count', node: requireElement(hiddenItem, '[part="count"]', `${scheme}/lr-graph-legend/hidden/count`) },
              ],
              context: `${scheme}/lr-graph-legend/hidden`,
            },
          },
        ],
      };
    },
  },
  {
    name: 'lr-map',
    async mount(scheme) {
      const solidEl = await fixture<LyraMap>(html`
        <lr-map
          data-lr-theme=${scheme}
          data-lr-surface="solid"
          engine="maplibre"
          initialization="interaction"
          legend-interactive
        ></lr-map>
      `);
      const legendItems = [
        { color: '#2563eb', label: 'Active routes', pattern: 'solid' as const, value: 'active' },
        { color: '#64748b', label: 'Archived routes', pattern: 'dots' as const, value: 'archived' },
      ];
      solidEl.legend = legendItems;
      solidEl.hiddenCategories = ['archived'];
      solidEl.addEventListener('lr-map-legend-toggle-request', (event) => event.preventDefault());
      await solidEl.updateComplete;
      await twoFrames();

      const solidRoot = solidEl.shadowRoot!;
      const solidLegend = requireElement<HTMLElement>(solidRoot, '[part="legend"]', `${scheme}/lr-map/solid/legend`);
      const solidBackdrop = opaqueBackgroundRgb(solidLegend, `${scheme}/lr-map/solid/legend`);
      const solidVisible = requireElement<HTMLButtonElement>(
        solidRoot,
        'button[part~="legend-toggle"]:not([part~="legend-toggle-hidden"])',
        `${scheme}/lr-map/solid/visible`,
      );
      const solidHidden = requireElement<HTMLButtonElement>(
        solidRoot,
        'button[part~="legend-toggle-hidden"]',
        `${scheme}/lr-map/solid/hidden`,
      );

      const glassEl = await fixture<LyraMap>(html`
        <lr-map
          data-lr-theme=${scheme}
          data-lr-surface="glass"
          engine="maplibre"
          initialization="interaction"
          legend-interactive
        ></lr-map>
      `);
      glassEl.legend = legendItems;
      glassEl.hiddenCategories = ['archived'];
      glassEl.addEventListener('lr-map-legend-toggle-request', (event) => event.preventDefault());
      await glassEl.updateComplete;
      await twoFrames();

      const glassRoot = glassEl.shadowRoot!;
      const glassLegend = requireElement<HTMLElement>(glassRoot, '[part="legend"]', `${scheme}/lr-map/glass/legend`);
      const glassPaint = getComputedStyle(glassLegend).backgroundColor;
      const glassOverWhite = compositeOver(glassPaint, [255, 255, 255]);
      const glassOverBlack = compositeOver(glassPaint, [0, 0, 0]);
      const glassHidden = requireElement<HTMLButtonElement>(
        glassRoot,
        'button[part~="legend-toggle-hidden"]',
        `${scheme}/lr-map/glass/hidden`,
      );

      return {
        probes: [
          {
            probe: {
              surface: solidVisible,
              backdrop: solidBackdrop,
              targets: [{ label: 'label', node: requireElement(solidVisible, ':scope > span:last-child', `${scheme}/lr-map/solid-visible/label`) }],
              context: `${scheme}/lr-map/solid-visible`,
            },
          },
          {
            probe: {
              surface: solidHidden,
              backdrop: solidBackdrop,
              targets: [{ label: 'label', node: requireElement(solidHidden, ':scope > span:last-child', `${scheme}/lr-map/solid-hidden/label`) }],
              context: `${scheme}/lr-map/solid-hidden`,
            },
          },
          {
            probe: {
              surface: glassHidden,
              backdrop: glassOverWhite,
              targets: [{ label: 'label', node: requireElement(glassHidden, ':scope > span:last-child', `${scheme}/lr-map/glass-white-hidden/label`) }],
              context: `${scheme}/lr-map/glass-white-hidden`,
            },
          },
          {
            probe: {
              surface: glassHidden,
              backdrop: glassOverBlack,
              targets: [{ label: 'label', node: requireElement(glassHidden, ':scope > span:last-child', `${scheme}/lr-map/glass-black-hidden/label`) }],
              context: `${scheme}/lr-map/glass-black-hidden`,
            },
          },
        ],
      };
    },
  },
];

describe('quiet text contrast under interactive pointer states', () => {
  afterEach(async () => {
    await resetMouse();
    fixtureCleanup();
  });

  for (const scheme of ['light', 'dark'] as const) {
    it(`maintains >= 4.5:1 WCAG AA contrast across rest, hover, and press (${scheme})`, async () => {
      await setReducedMotion('reduce');
      try {
        const failures: string[] = [];

        for (const entry of CASES) {
          const { probes, teardown } = await entry.mount(scheme);
          try {
            for (const { probe, prepare } of probes) {
              await resetMouse();
              if (prepare) await prepare();
              const phases = await probePointerContrast(probe);
              for (const { phase, measurements } of phases) {
                for (const { label, ratio } of measurements) {
                  if (ratio < 4.5) {
                    failures.push(`${probe.context}/${phase}/${label}=${ratio.toFixed(3)}`);
                  }
                }
              }
            }
          } finally {
            await resetMouse();
            fixtureCleanup();
            teardown?.();
          }
        }

        expect(failures, `${scheme} contrast failures`).to.deep.equal([]);
      } finally {
        await resetMouse();
        await setReducedMotion('no-preference');
      }
    });
  }
});

import { REVIEWED_TYPE_EQUIVALENCE_GROUPS } from './local-type-aliases.mjs';

const reviewedTypeEquivalence = (memberKind, member, upstream, target) => ({
  memberKind,
  member,
  upstream,
  target,
});

// These pairs cannot be expanded as plain local aliases. They cover reviewed TypeScript utility
// types, dependency-owned names, generic/default projections, and CEM spellings that differ while
// preserving the upstream assignment shape. They remain exact per tag and member for the same
// stale-rule guarantees as the local-alias table.
const REVIEWED_OPAQUE_TYPE_EQUIVALENCE_GROUPS = new Map([
  [
    'wa-counter',
    [
      ['attribute', ['date'], 'Date | string', 'LyraCounterDateSource | undefined'],
      [
        'property',
        ['valueFormatter'],
        '(value: number, unit: CounterUnit) => string',
        '(value: number, unit: LyraCounterUnit) => string | undefined',
      ],
    ],
  ],
  [
    'sl-alert',
    [
      [
        'attribute',
        ['variant'],
        "'primary' | 'success' | 'neutral' | 'warning' | 'danger'",
        'AlertVariant',
      ],
    ],
  ],
  [
    'sl-carousel',
    [
      [
        'attribute',
        ['orientation'],
        "'horizontal' | 'vertical'",
        'LyraCarouselOrientation',
      ],
    ],
  ],
  [
    'sl-dropdown',
    [
      [
        'attribute',
        ['placement'],
        "| 'top' | 'top-start' | 'top-end' | 'bottom' | 'bottom-start' | 'bottom-end' | 'right' | 'right-start' | 'right-end' | 'left' | 'left-start' | 'left-end'",
        'Placement',
      ],
    ],
  ],
  [
    'sl-format-date',
    [
      [
        'attribute',
        ['time-zone'],
        'string',
        "Intl.DateTimeFormatOptions['timeZone'] | undefined",
      ],
    ],
  ],
  [
    'sl-popup',
    [
      [
        'attribute',
        ['anchor'],
        'Element | string | VirtualElement',
        'LyraPopupAnchor | null',
      ],
      [
        'attribute',
        ['placement'],
        "| 'top' | 'top-start' | 'top-end' | 'bottom' | 'bottom-start' | 'bottom-end' | 'right' | 'right-start' | 'right-end' | 'left' | 'left-start' | 'left-end'",
        'Placement',
      ],
    ],
  ],
  [
    'sl-select',
    [['attribute', ['placement'], "'top' | 'bottom'", 'Placement']],
  ],
  [
    'sl-tooltip',
    [
      [
        'attribute',
        ['placement'],
        "| 'top' | 'top-start' | 'top-end' | 'right' | 'right-start' | 'right-end' | 'bottom' | 'bottom-start' | 'bottom-end' | 'left' | 'left-start' | 'left-end'",
        'Placement',
      ],
    ],
  ],
  [
    'wa-accordion',
    [
      [
        'attribute',
        ['appearance'],
        "'filled' | 'outlined' | 'filled-outlined' | 'plain'",
        'LyraAccordionAppearance',
      ],
    ],
  ],
  [
    'wa-bar-chart',
    [
      [
        'attribute',
        ['legend-position'],
        "LayoutPosition | 'start' | 'end'",
        'LyraChartLegendPosition',
      ],
    ],
  ],
  [
    'wa-card',
    [
      [
        'attribute',
        ['orientation'],
        "'horizontal' | 'vertical'",
        'LyraOrientation',
      ],
    ],
  ],
  [
    'wa-carousel',
    [
      [
        'attribute',
        ['orientation'],
        "'horizontal' | 'vertical'",
        'LyraCarouselOrientation',
      ],
    ],
  ],
  [
    'wa-bubble-chart',
    [
      [
        'attribute',
        ['legend-position'],
        "LayoutPosition | 'start' | 'end'",
        'LyraChartLegendPosition',
      ],
    ],
  ],
  [
    'wa-chart',
    [
      [
        'attribute',
        ['legend-position'],
        "LayoutPosition | 'start' | 'end'",
        'LyraChartLegendPosition',
      ],
    ],
  ],
  [
    'wa-color-picker',
    [
      [
        'attribute',
        ['placement'],
        "'top' | 'top-start' | 'top-end' | 'bottom' | 'bottom-start' | 'bottom-end' | 'right' | 'right-start' | 'right-end' | 'left' | 'left-start' | 'left-end'",
        'Placement',
      ],
    ],
  ],
  [
    'wa-combobox',
    [
      [
        'property',
        ['filter'],
        '((option: WaOption, query: string) => boolean) | null',
        'OptionFilter | null',
      ],
      [
        'property',
        ['getTag'],
        '(option: WaOption, index: number) => TemplateResult | string | HTMLElement',
        'LyraComboboxTagRenderer | undefined',
      ],
      ['property', ['validators'], 'Validator[]', 'LyraComboboxValidator[]'],
    ],
  ],
  [
    'wa-data-grid',
    [
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl' | 'small' | 'medium' | 'large'",
        'DataGridSize',
      ],
      [
        'property',
        ['dataSource'],
        '((request: DataGridRequest) => Promise<DataGridResponse>) | null',
        '| ((request: DataGridRequest) => Promise<DataGridResponse<Row>>) | null',
      ],
      [
        'property',
        ['searchFn'],
        '((value: unknown, searchTerm: string, row: Row) => boolean) | null',
        '| ((value: unknown, term: string, row: Row) => boolean) | null',
      ],
    ],
  ],
  [
    'wa-date-input',
    [
      ['attribute', ['mode'], 'WaDateInputMode', "'single' | 'range'"],
      [
        'property',
        ['dayContent'],
        'WaDateInputDayContent | undefined',
        'LyraDatePickerDayContent | undefined',
      ],
      ['property', ['validators'], 'Validator[]', 'LyraDateInputValidator[]'],
      [
        'property',
        ['valueAsRange'],
        '{ from: Date | null; to: Date | null }',
        'DateRange',
      ],
    ],
  ],
  [
    'wa-date-picker',
    [
      ['attribute', ['mode'], 'WaDatePickerMode', 'CalendarMode'],
      [
        'attribute',
        ['weekday-format'],
        'WaDatePickerWeekdayFormat',
        'WeekdayFormat',
      ],
      ['property', ['valueAsRange'], 'WaDatePickerRange', 'DateRange'],
    ],
  ],
  [
    'wa-details',
    [
      [
        'attribute',
        ['appearance'],
        "'filled' | 'outlined' | 'filled-outlined' | 'plain'",
        'LyraDetailsAppearance',
      ],
    ],
  ],
  [
    'wa-doughnut-chart',
    [
      [
        'attribute',
        ['legend-position'],
        "LayoutPosition | 'start' | 'end'",
        'LyraChartLegendPosition',
      ],
    ],
  ],
  [
    'wa-dropdown',
    [
      [
        'attribute',
        ['placement'],
        "'top' | 'top-start' | 'top-end' | 'bottom' | 'bottom-start' | 'bottom-end' | 'right' | 'right-start' | 'right-end' | 'left' | 'left-start' | 'left-end'",
        'Placement',
      ],
    ],
  ],
  [
    'wa-file-input',
    [['property', ['validators'], 'Validator[]', 'LyraFileInputValidator[]']],
  ],
  [
    'wa-format-date',
    [
      [
        'attribute',
        ['time-zone'],
        'string',
        "Intl.DateTimeFormatOptions['timeZone'] | undefined",
      ],
    ],
  ],
  [
    'wa-known-date',
    [
      [
        'attribute',
        ['appearance'],
        "'filled' | 'outlined' | 'filled-outlined'",
        'LyraKnownDateAppearance',
      ],
    ],
  ],
  [
    'wa-line-chart',
    [
      [
        'attribute',
        ['legend-position'],
        "LayoutPosition | 'start' | 'end'",
        'LyraChartLegendPosition',
      ],
    ],
  ],
  [
    'wa-otp-input',
    [
      [
        'attribute',
        ['appearance'],
        "'outlined' | 'filled' | 'filled-outlined' | 'contained'",
        'OtpInputAppearance',
      ],
    ],
  ],
  [
    'wa-pie-chart',
    [
      [
        'attribute',
        ['legend-position'],
        "LayoutPosition | 'start' | 'end'",
        'LyraChartLegendPosition',
      ],
    ],
  ],
  [
    'wa-polar-area-chart',
    [
      [
        'attribute',
        ['legend-position'],
        "LayoutPosition | 'start' | 'end'",
        'LyraChartLegendPosition',
      ],
    ],
  ],
  [
    'wa-popover',
    [
      // Reviewed: anchor keeps its published `Element | null` contract; a virtual element is
      // accepted through the separate `virtualElement` property instead.
      ['property', ['anchor'], 'null | Element | VirtualElement', 'Element | null'],
      [
        'attribute',
        ['placement'],
        "'top' | 'top-start' | 'top-end' | 'right' | 'right-start' | 'right-end' | 'bottom' | 'bottom-start' | 'bottom-end' | 'left' | 'left-start' | 'left-end'",
        'Placement',
      ],
    ],
  ],
  [
    'wa-popup',
    [
      [
        'attribute',
        ['anchor'],
        'Element | string | VirtualElement',
        'LyraPopupAnchor | null',
      ],
      [
        'attribute',
        ['placement'],
        "'top' | 'top-start' | 'top-end' | 'bottom' | 'bottom-start' | 'bottom-end' | 'right' | 'right-start' | 'right-end' | 'left' | 'left-start' | 'left-end'",
        'Placement',
      ],
    ],
  ],
  [
    'wa-radar-chart',
    [
      [
        'attribute',
        ['legend-position'],
        "LayoutPosition | 'start' | 'end'",
        'LyraChartLegendPosition',
      ],
    ],
  ],
  [
    'wa-scatter-chart',
    [
      [
        'attribute',
        ['legend-position'],
        "LayoutPosition | 'start' | 'end'",
        'LyraChartLegendPosition',
      ],
    ],
  ],
  [
    'wa-select',
    [
      ['attribute', ['placement'], "'top' | 'bottom'", 'Placement'],
      [
        'property',
        ['getTag'],
        '(option: WaOption, index: number) => TemplateResult | string | HTMLElement',
        'LyraSelectTagRenderer | undefined',
      ],
    ],
  ],
  [
    'wa-slider',
    [
      [
        'property',
        ['valueFormatter'],
        '(value: number) => string',
        'SliderValueFormatter | undefined',
      ],
    ],
  ],
  [
    'wa-sparkline',
    [
      [
        'attribute',
        ['appearance'],
        "'gradient' | 'line' | 'solid'",
        'LyraSparklineAppearance',
      ],
      [
        'attribute',
        ['curve'],
        "'linear' | 'natural' | 'step'",
        'LyraSparklineCurve',
      ],
      [
        'attribute',
        ['trend'],
        "'positive' | 'negative' | 'neutral'",
        'LyraSparklineTrend | undefined',
      ],
    ],
  ],
  [
    'wa-scroller',
    [
      [
        'attribute',
        ['orientation'],
        "'horizontal' | 'vertical'",
        'LyraOrientation',
      ],
    ],
  ],
  [
    'wa-tooltip',
    [
      [
        'attribute',
        ['placement'],
        "'top' | 'top-start' | 'top-end' | 'right' | 'right-start' | 'right-end' | 'bottom' | 'bottom-start' | 'bottom-end' | 'left' | 'left-start' | 'left-end'",
        'Placement',
      ],
    ],
  ],
]);

// EventMap projection intentionally publishes Lyra's concrete runtime event classes and detail
// aliases. Some pinned upstream manifests expose only a detail object, an unparameterized
// `Event`/`CustomEvent`, or a narrower public alias. These exact per-tag/member pairs are the
// review boundary: event types are otherwise compared literally after prefix normalization, so a
// changed alias, newly broad `unknown`, or unrelated event cannot inherit an exception.
const REVIEWED_EVENT_TYPE_EQUIVALENCE_GROUPS = new Map([
  [
    'sl-dialog',
    [
      [
        'event',
        ['sl-request-close'],
        "{ source: 'close-button' | 'keyboard' | 'overlay' }",
        'CustomEvent<LyraDialogRequestCloseDetail>',
      ],
    ],
  ],
  [
    'sl-drawer',
    [
      [
        'event',
        ['sl-request-close'],
        "{ source: 'close-button' | 'keyboard' | 'overlay' }",
        'CustomEvent<LyraDialogRequestCloseDetail>',
      ],
    ],
  ],
  [
    'sl-include',
    [
      [
        'event',
        ['sl-error'],
        '{ status: number }',
        'CustomEvent<LyraIncludeErrorDetail>',
      ],
    ],
  ],
  [
    'sl-menu',
    [
      [
        'event',
        ['sl-select'],
        '{ item: SlMenuItem }',
        'CustomEvent<LyraEventDetailSnapshot<MenuItemSelectDetail>>',
      ],
    ],
  ],
  [
    'sl-mutation-observer',
    [
      [
        'event',
        ['sl-mutation'],
        '{ mutationList: MutationRecord[] }',
        'CustomEvent< Readonly<{ records: readonly MutationRecord[]; mutationList: readonly MutationRecord[]; }> >',
      ],
    ],
  ],
  [
    'sl-rating',
    [
      [
        'event',
        ['sl-hover'],
        "{ phase: 'start' | 'move' | 'end', value: number }",
        'CustomEvent<{ phase: LyraRatingHoverPhase; value: number }>',
      ],
    ],
  ],
  [
    'sl-tab-group',
    [
      [
        'event',
        ['sl-tab-hide', 'sl-tab-show'],
        '{ name: String }',
        'CustomEvent<{ name: string }>',
      ],
    ],
  ],
  [
    'wa-color-picker',
    [
      [
        'event',
        ['wa-after-hide', 'wa-after-show', 'wa-hide', 'wa-show'],
        'CustomEvent',
        'CustomEvent<null>',
      ],
    ],
  ],
  [
    'wa-combobox',
    [
      [
        'event',
        [
          'wa-after-hide',
          'wa-after-show',
          'wa-clear',
          'wa-hide',
          'wa-invalid',
          'wa-show',
        ],
        'Event',
        'CustomEvent<null>',
      ],
    ],
  ],
  [
    'wa-data-grid',
    [
      [
        'event',
        ['wa-cell-click'],
        'Event',
        'CustomEvent<DataGridCellDetail<Row>>',
      ],
      [
        'event',
        ['wa-cell-contextmenu'],
        'CustomEvent',
        'CustomEvent<DataGridCellContextMenuDetail<Row>>',
      ],
      [
        'event',
        ['wa-column-pin'],
        'Event',
        'CustomEvent<DataGridColumnPinDetail>',
      ],
      [
        'event',
        ['wa-column-resize'],
        'Event',
        'CustomEvent<DataGridColumnResizeDetail>',
      ],
      [
        'event',
        ['wa-column-visibility-change'],
        'Event',
        'CustomEvent<DataGridColumnVisibilityDetail>',
      ],
      ['event', ['wa-page-change'], 'Event', 'CustomEvent<DataGridPageDetail>'],
      [
        'event',
        ['wa-row-collapse', 'wa-row-expand'],
        'Event',
        'CustomEvent<DataGridRowDetail<Row>>',
      ],
    ],
  ],
  [
    'wa-date-input',
    [
      [
        'event',
        ['wa-after-hide', 'wa-after-show', 'wa-clear', 'wa-invalid'],
        'Event',
        'CustomEvent<null>',
      ],
      [
        'event',
        ['wa-hide', 'wa-show'],
        'CustomEvent<void>',
        'CustomEvent<null>',
      ],
    ],
  ],
  [
    'wa-dialog',
    [
      [
        'event',
        ['wa-hide'],
        '{ source: Element }',
        'CustomEvent<LyraDialogHideDetail>',
      ],
    ],
  ],
  [
    'wa-drawer',
    [
      [
        'event',
        ['wa-hide'],
        '{ source: Element }',
        'CustomEvent<LyraDialogHideDetail>',
      ],
    ],
  ],
  [
    'wa-file-input',
    [['event', ['wa-invalid'], 'Event', 'CustomEvent<null>']],
  ],
  [
    'wa-include',
    [
      [
        'event',
        ['wa-include-error'],
        '{ status: number }',
        'CustomEvent<LyraIncludeErrorDetail>',
      ],
    ],
  ],
  [
    'wa-known-date',
    [
      [
        'event',
        ['change'],
        'Event',
        'Event & { readonly detail: LyraKnownDateEventDetail }',
      ],
      [
        'event',
        ['input'],
        'InputEvent',
        'InputEvent & { readonly detail: LyraKnownDateEventDetail }',
      ],
    ],
  ],
  [
    'wa-lightbox',
    [
      [
        'event',
        ['wa-hide'],
        '{ source: Element }',
        'CustomEvent<LyraLightboxHideDetail>',
      ],
      [
        'event',
        ['wa-item-change'],
        '{ index: number, previousIndex: number, item: WaLightboxItem, previousItem: WaLightboxItem | null }',
        'CustomEvent<LyraLightboxItemChangeDetail>',
      ],
    ],
  ],
  [
    'wa-mutation-observer',
    [
      [
        'event',
        ['wa-mutation'],
        '{ mutationList: MutationRecord[] }',
        'CustomEvent< Readonly<{ records: readonly MutationRecord[]; mutationList: readonly MutationRecord[]; }> >',
      ],
    ],
  ],
  [
    'wa-rating',
    [
      [
        'event',
        ['wa-hover'],
        "{ phase: 'start' | 'move' | 'end', value: number }",
        'CustomEvent<{ phase: LyraRatingHoverPhase; value: number }>',
      ],
    ],
  ],
  [
    'wa-stepper',
    [
      [
        'event',
        ['wa-before-step-change', 'wa-step-change'],
        '{ name: string, previousName: string | null, step: WaStep, previousStep: WaStep | null }',
        'CustomEvent<LyraStepChangeDetail>',
      ],
    ],
  ],
  [
    'wa-tab-group',
    [
      [
        'event',
        ['wa-tab-hide', 'wa-tab-show'],
        '{ name: String }',
        'CustomEvent<{ name: string }>',
      ],
    ],
  ],
  [
    'wa-video-playlist',
    [
      [
        'event',
        ['wa-video-change'],
        'CustomEvent<{ previousIndex: number; currentIndex: number; video: { title: string; poster: string; sources: unknown[]; tracks: unknown[] } }>',
        'CustomEvent<LyraEventDetailSnapshot<LyraVideoPlaylistChangeDetail>>',
      ],
    ],
  ],
]);

// Web Awesome publishes nullable write types for string-backed form attributes. Lyra accepts the
// same null writes as attribute removal while preserving a canonical string read type, so record
// each affected tag/member pair instead of widening editor read metadata or applying a global
// nullable-string rule.
const NULLABLE_STRING_ATTRIBUTE_TYPE_EQUIVALENCE_MEMBERS = new Map([
  ['wa-button', ['name']],
  ['wa-checkbox', ['name', 'value']],
  ['wa-color-picker', ['name', 'value']],
  ['wa-combobox', ['name']],
  ['wa-date-input', ['name']],
  ['wa-input', ['name', 'value']],
  ['wa-known-date', ['name']],
  ['wa-number-input', ['name', 'value']],
  ['wa-otp-input', ['name', 'value']],
  ['wa-popover', ['for']],
  ['wa-radio', ['name']],
  ['wa-radio-group', ['name', 'value']],
  ['wa-rating', ['name']],
  ['wa-select', ['name']],
  ['wa-switch', ['name', 'value']],
  ['wa-tag-input', ['name']],
  ['wa-textarea', ['name']],
  ['wa-time-input', ['name']],
  ['wa-tooltip', ['for']],
]);

// Web Awesome's shared constructor catalog is published as `Validator[]`. Lyra's clean-room
// equivalent preserves that callable shape while naming the concrete element type in its public
// generic. Keep every mirrored constructor explicit: a newly static member or a changed control
// type must earn its own review instead of inheriting a blanket `Validator` spelling exception.
// Web Awesome 3.16 types the static only on wa-slider and wa-tag-input; the others publish it untyped.
const STATIC_VALIDATOR_TYPE_EQUIVALENCE_TARGETS = new Map([
  ['wa-slider', 'LyraFormValidator<LyraSlider>[]'],
  ['wa-tag-input', 'LyraFormValidator<LyraTokenInput>[]'],
]);

// Chart.js 4.5.1's `ChartType = keyof ChartTypeRegistry` is the same eight built-in controller
// names exposed by `LyraChartType`. Mirrored typed wrappers keep that writable vocabulary while
// supplying a tag-specific default; only the Lyra-original histogram locks its controller, and it
// has no upstream mapping here. Keep every mirrored tag explicit so new chart families never
// inherit this review.
const CHART_TYPE_EQUIVALENCE_TARGETS = new Map([
  ['wa-bar-chart', 'LyraChartType'],
  ['wa-bubble-chart', 'LyraChartType'],
  ['wa-chart', 'LyraChartType'],
  ['wa-doughnut-chart', 'LyraChartType'],
  ['wa-line-chart', 'LyraChartType'],
  ['wa-pie-chart', 'LyraChartType'],
  ['wa-polar-area-chart', 'LyraChartType'],
  ['wa-radar-chart', 'LyraChartType'],
  ['wa-scatter-chart', 'LyraChartType'],
]);

export function reviewedTypeEquivalences(upstreamTag) {
  const groups = [
    ...(REVIEWED_TYPE_EQUIVALENCE_GROUPS.get(upstreamTag) ?? []),
    ...(REVIEWED_OPAQUE_TYPE_EQUIVALENCE_GROUPS.get(upstreamTag) ?? []),
    ...(REVIEWED_EVENT_TYPE_EQUIVALENCE_GROUPS.get(upstreamTag) ?? []),
  ];
  const nullableStringMembers =
    NULLABLE_STRING_ATTRIBUTE_TYPE_EQUIVALENCE_MEMBERS.get(upstreamTag);
  if (nullableStringMembers) {
    groups.push([
      'attribute',
      nullableStringMembers,
      'string | null',
      'string',
    ]);
  }
  const staticValidatorTarget =
    STATIC_VALIDATOR_TYPE_EQUIVALENCE_TARGETS.get(upstreamTag);
  if (staticValidatorTarget) {
    groups.push([
      'staticProperty',
      ['validators'],
      'Validator[]',
      staticValidatorTarget,
    ]);
  }
  const chartTypeTarget = CHART_TYPE_EQUIVALENCE_TARGETS.get(upstreamTag);
  if (chartTypeTarget) {
    groups.push(['attribute', ['type'], 'ChartType', chartTypeTarget]);
    groups.push([
      'property',
      ['chart'],
      'ChartJS | undefined',
      'LyraChartInstance | undefined',
    ]);
  }
  return groups.flatMap(([memberKind, members, upstream, target]) =>
    members.map((member) =>
      reviewedTypeEquivalence(memberKind, member, upstream, target)
    )
  );
}

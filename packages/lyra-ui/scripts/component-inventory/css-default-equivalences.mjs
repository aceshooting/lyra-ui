import { CHART_REVIEW_EVIDENCE } from './upstream-definitions.mjs';

// Catalog tuples use `null` for an absent manifest default. The generated normalization records
// presence separately so an explicitly authored `default: null` can never collapse into absence.
const reviewedCssDefaultEquivalence = (member, upstream, target) => ({
  member,
  upstreamHasDefault: upstream !== null,
  ...(upstream !== null ? { upstream } : {}),
  targetHasDefault: target !== null,
  ...(target !== null ? { target } : {}),
});

// Token names cannot be prefix-rewritten mechanically. These exact pairs record the reviewed
// Lyra token/fallback that supplies the same hook; `null` means the runtime stylesheet owns the
// effective fallback while the target manifest deliberately does not claim a literal default.
const REVIEWED_CSS_DEFAULT_EQUIVALENCE_GROUPS = new Map([
  // The connector and gap defaults are the same tokens under Lyra names.
  [
    'wa-timeline',
    [
      ['--gap', 'var(--wa-space-l)', 'var(--lr-space-l)'],
      ['--connector-color', 'var(--wa-color-neutral-fill-normal)', 'var(--lr-timeline-rail-color)'],
      ['--connector-width', 'var(--wa-border-width-m)', 'var(--lr-timeline-rail-width)'],
    ],
  ],
  // Upstream's item inherits these from its timeline; Lyra's item declares the same values.
  [
    'wa-timeline-item',
    [
      ['--connector-gap', null, '0.35em'],
      ['--icon-marker-size', null, '2em'],
      ['--marker-size', null, '1em'],
    ],
  ],
  [
    'sl-popup',
    [
      [
        '--arrow-color',
        'var(--sl-color-neutral-0)',
        'var(--lr-color-surface-raised)',
      ],
      [
        '--arrow-size',
        '6px',
        'var(--lr-popup-arrow-size,var(--lr-size-0-375rem))',
      ],
    ],
  ],
  [
    'sl-tree',
    [
      [
        '--indent-guide-color',
        'var(--sl-color-neutral-200)',
        'var(--lr-color-border-subtle)',
      ],
      ['--indent-size', 'var(--sl-spacing-medium)', 'var(--lr-space-l)'],
    ],
  ],
  [
    'wa-accordion-item',
    [
      ['--easing', 'var(--wa-transition-easing)', null],
      ['--spacing', 'var(--wa-space-m)', null],
      ['--hide-duration', 'var(--wa-transition-normal)', null],
      ['--show-duration', 'var(--wa-transition-normal)', null],
    ],
  ],
  ['wa-card', [['--spacing', 'var(--wa-space-l)', 'var(--padding,var(--lr-space-m))']]],
  ['wa-carousel', [['--slide-gap', 'var(--wa-space-m)', 'var(--lr-space-m)']]],
  [
    'wa-checkbox-group',
    [['--gap', '0.75em', 'var(--lr-checkbox-group-option-gap)']],
  ],
  [
    'wa-details',
    [
      [
        '--hide-duration',
        'var(--wa-transition-normal)',
        'var(--lr-duration-base)',
      ],
      [
        '--show-duration',
        'var(--wa-transition-normal)',
        'var(--lr-duration-base)',
      ],
    ],
  ],
  [
    'wa-dialog',
    [
      [
        '--backdrop-color',
        'var(--wa-color-overlay-modal)',
        'var(--lr-color-overlay)',
      ],
      ['--backdrop-filter', 'none', 'var(--lr-dialog-backdrop-filter,none)'],
      ['--hide-duration', 'var(--wa-transition-normal)', null],
      ['--show-duration', 'var(--wa-transition-normal)', null],
    ],
  ],
  [
    'wa-drawer',
    [
      [
        '--backdrop-color',
        'var(--wa-color-overlay-modal)',
        'var(--lr-color-overlay)',
      ],
      ['--backdrop-filter', 'none', 'var(--lr-dialog-backdrop-filter,none)'],
      ['--hide-duration', 'var(--wa-transition-normal)', null],
      ['--show-duration', 'var(--wa-transition-normal)', null],
    ],
  ],
  [
    'wa-icon',
    [
      ['--animation-delay', 0, '0s'],
      ['--animation-duration', '1s', 'var(--lr-duration-icon)'],
    ],
  ],
  // Lyra paints tokens from its Shiki light/dark themes; each syntax color property is an
  // override hook with no literal default, and an unset one keeps the theme's color.
  [
    'wa-code-highlighter',
    [
      ['--comment-color', 'light-dark(var(--wa-color-gray-40), var(--wa-color-gray-60))', null],
      ['--constant-color', 'light-dark(var(--wa-color-orange-40), var(--wa-color-orange-60))', null],
      ['--deleted-color', 'light-dark(var(--wa-color-red-40), var(--wa-color-red-60))', null],
      ['--function-color', 'light-dark(var(--wa-color-blue-40), var(--wa-color-blue-60))', null],
      ['--inserted-color', 'light-dark(var(--wa-color-green-40), var(--wa-color-green-60))', null],
      ['--keyword-color', 'light-dark(var(--wa-color-purple-40), var(--wa-color-purple-60))', null],
      ['--operator-color', 'light-dark(var(--wa-color-gray-30), var(--wa-color-gray-80))', null],
      ['--property-color', 'light-dark(var(--wa-color-blue-40), var(--wa-color-blue-60))', null],
      ['--selector-color', 'light-dark(var(--wa-color-purple-40), var(--wa-color-purple-60))', null],
      ['--string-color', 'light-dark(var(--wa-color-green-40), var(--wa-color-green-60))', null],
      ['--tag-color', 'light-dark(var(--wa-color-purple-40), var(--wa-color-purple-60))', null],
      ['--type-color', 'light-dark(var(--wa-color-blue-40), var(--wa-color-blue-60))', null],
      ['--variable-color', 'light-dark(var(--wa-color-blue-40), var(--wa-color-blue-60))', null],
    ],
  ],
  [
    // The aliases resolve to Lyra's existing lightbox tokens, so a page that sets none of them
    // keeps the same rendering it had before the upstream names existed.
    'wa-lightbox',
    [
      [
        '--backdrop-color',
        'var(--wa-color-overlay-media)',
        'var(--lr-color-overlay-strong)',
      ],
      ['--backdrop-filter', 'blur(1rem)', 'none'],
      ['--controls-background', 'rgb(0 0 0 / 0.5)', 'var(--lr-color-neutral)'],
      [
        '--controls-color',
        'var(--wa-color-neutral-95)',
        'var(--lr-color-on-neutral)',
      ],
      [
        '--hide-duration',
        'var(--wa-transition-slow)',
        'var(--lr-lightbox-panel-duration)',
      ],
      ['--media-border-radius', '0px', 'var(--lr-lightbox-media-radius)'],
      [
        '--show-duration',
        'var(--wa-transition-slow)',
        'var(--lr-lightbox-panel-duration)',
      ],
      ['--slide-gap', 'var(--wa-space-xl)', 'var(--lr-lightbox-slide-gap)'],
      [
        '--spacing',
        'clamp(var(--wa-space-m), 3vw, var(--wa-space-2xl))',
        'var(--lr-space-s)',
      ],
      ['--thumbnail-size', '3.5rem', 'var(--lr-lightbox-thumbnail-size)'],
    ],
  ],
  [
    'wa-otp-input',
    [
      [
        '--segment-border-radius',
        'var(--wa-form-control-border-radius)',
        'var(--lr-form-control-radius,var(--lr-radius))',
      ],
      ['--segment-gap', 'var(--wa-space-xs)', 'var(--lr-space-xs)'],
    ],
  ],
  [
    'wa-page',
    [
      ['--aside-width', 'auto', null],
      ['--banner-height', '0px', null],
      ['--header-height', '0px', null],
      ['--main-width', '1fr', null],
      ['--menu-width', 'auto', null],
      ['--subheader-height', '0px', null],
    ],
  ],
  [
    'wa-popover',
    [
      [
        '--arrow-size',
        '0.375rem',
        'var(--lr-overlay-arrow-size,var(--lr-size-0-375rem))',
      ],
      [
        '--hide-duration',
        'var(--wa-transition-fast)',
        'var(--lr-duration-fast)',
      ],
      [
        '--max-width',
        '25rem',
        'var(--lr-overlay-max-inline-size,var(--lr-size-20rem))',
      ],
      [
        '--show-duration',
        'var(--wa-transition-fast)',
        'var(--lr-duration-fast)',
      ],
    ],
  ],
  [
    'wa-popup',
    [
      ['--arrow-color', 'black', 'var(--lr-color-surface-raised)'],
      [
        '--arrow-size',
        '6px',
        'var(--lr-popup-arrow-size,var(--lr-size-0-375rem))',
      ],
      [
        '--hide-duration',
        'var(--wa-transition-fast)',
        'var(--lr-duration-fast)',
      ],
      [
        '--show-duration',
        'var(--wa-transition-fast)',
        'var(--lr-duration-fast)',
      ],
    ],
  ],
  [
    'wa-progress-bar',
    [
      [
        '--indicator-color',
        'var(--wa-color-brand-fill-loud)',
        'var(--lr-progress-indicator-color)',
      ],
      [
        '--track-color',
        'var(--wa-color-neutral-fill-normal)',
        'var(--lr-progress-track-color)',
      ],
      ['--track-height', '1rem', 'var(--lr-progress-track-height)'],
    ],
  ],
  [
    'wa-scroller',
    [
      [
        '--shadow-color',
        'var(--wa-color-surface-default)',
        'var(--lr-color-surface)',
      ],
      ['--shadow-size', '2rem', 'var(--lr-size-2rem)'],
    ],
  ],
  [
    'wa-select',
    [
      [
        '--hide-duration',
        'var(--wa-transition-fast)',
        'var(--lr-transition-fast)',
      ],
      [
        '--show-duration',
        'var(--wa-transition-fast)',
        'var(--lr-transition-fast)',
      ],
      ['--tag-max-size', '10ch', 'var(--lr-size-12rem)'],
    ],
  ],
  [
    'wa-slider',
    [
      ['--marker-height', '0.1875em', null],
      ['--marker-width', '0.1875em', null],
      ['--thumb-height', '1.25em', null],
      ['--thumb-width', '1.25em', null],
      ['--track-size', '0.75em', null],
    ],
  ],
  [
    'wa-stepper',
    [
      [
        '--connector-color',
        'var(--wa-color-neutral-fill-normal)',
        'var(--lr-stepper-connector-color,var(--lr-color-neutral-fill-normal))',
      ],
      ['--connector-gap', '0.35em', 'var(--lr-stepper-connector-gap,var(--lr-size-0-35em))'],
      [
        '--connector-width',
        'var(--wa-border-width-m)',
        'var(--lr-stepper-connector-width,var(--lr-border-width-medium))',
      ],
      ['--gap', 'var(--wa-space-l)', 'var(--lr-stepper-step-gap,var(--lr-space-m))'],
      ['--marker-size', '2em', 'var(--lr-stepper-marker-size,var(--lr-size-2rem))'],
    ],
  ],
  [
    'wa-time-input',
    [
      [
        '--column-item-height',
        '2.25em',
        'calc(var(--lr-size-1em)*2.25)',
      ],
      ['--column-width', '3em', 'calc(var(--lr-size-1em)*3)'],
      [
        '--hide-duration',
        'var(--wa-transition-fast)',
        'var(--lr-duration-fast)',
      ],
      [
        '--show-duration',
        'var(--wa-transition-fast)',
        'var(--lr-duration-fast)',
      ],
    ],
  ],
  [
    'wa-toast',
    [
      ['--gap', 'var(--wa-space-s)', null],
      ['--width', '28rem', null],
    ],
  ],
  [
    'wa-toast-item',
    [
      ['--hide-duration', 'var(--wa-transition-normal)', null],
      ['--show-duration', 'var(--wa-transition-normal)', null],
    ],
  ],
  [
    'wa-tree',
    [
      [
        '--indent-guide-color',
        'var(--wa-color-surface-border)',
        'var(--lr-color-border-subtle)',
      ],
      ['--indent-size', 'var(--wa-space-m)', 'var(--lr-space-l)'],
    ],
  ],
  [
    'wa-tree-item',
    [
      [
        '--hide-duration',
        'var(--wa-transition-normal)',
        'var(--lr-duration-base)',
      ],
      [
        '--show-duration',
        'var(--wa-transition-normal)',
        'var(--lr-duration-base)',
      ],
    ],
  ],
]);

// Some pinned upstream manifests expose a CSS custom property without recording its effective
// default, while Lyra deliberately publishes the fallback in CEM/editor data. Presence is still
// observable metadata, so every target-only default is reviewed here by exact tag, member, and
// value instead of being treated as a generally additive difference.
const CHART_TARGET_CSS_DEFAULT_ADDITIONS = [
  ...Array.from({ length: 6 }, (_, index) => [
    `--border-color-${index + 1}`,
    `var(--lr-color-chart-${index + 1})`,
  ]),
  ['--border-radius', 'var(--lr-radius)'],
  ['--border-width', 'var(--lr-border-width-thin)'],
  ...Array.from({ length: 6 }, (_, index) => [
    `--fill-color-${index + 1}`,
    `var(--lr-color-chart-${index + 1})`,
  ]),
  ['--grid-border-width', 'var(--lr-border-width-thin)'],
  ['--grid-color', 'var(--lr-chart-grid-color)'],
  ['--line-border-width', 'var(--lr-border-width-medium)'],
  ['--point-radius', 'var(--lr-space-2xs)'],
];

const REVIEWED_TARGET_CSS_DEFAULT_ADDITION_GROUPS = [
  [['sl-avatar', 'wa-avatar'], [['--size', 'var(--lr-avatar-size)']]],
  [
    ['sl-card'],
    [
      ['--border-color', 'var(--lr-color-border-subtle)'],
      // The optional container hook falls back to the existing generic radius when unset.
      ['--border-radius', 'var(--lr-radius-container)'],
      ['--border-width', 'var(--lr-border-width-thin)'],
      ['--padding', 'var(--lr-space-m)'],
    ],
  ],
  [['sl-carousel'], [['--slide-gap', 'var(--lr-space-m)']]],
  [
    ['sl-copy-button'],
    [
      ['--error-color', 'var(--lr-color-danger)'],
      ['--success-color', 'var(--lr-color-success)'],
    ],
  ],
  [['sl-dialog'], [['--width', 'var(--lr-dialog-width,auto)']]],
  [
    ['wa-dialog'],
    [
      ['--spacing', 'var(--lr-dialog-spacing,var(--lr-space-l))'],
      ['--width', 'var(--lr-dialog-width,auto)'],
    ],
  ],
  [
    ['sl-divider', 'wa-divider'],
    [
      ['--color', 'var(--lr-color-border-subtle)'],
      ['--spacing', 0],
      ['--width', 'var(--lr-border-width-thin)'],
    ],
  ],
  [
    ['wa-divider'],
    [
      ['--label-offset', '2em'],
      ['--label-spacing', 'var(--lr-space-s)'],
    ],
  ],
  [
    ['sl-image-comparer', 'wa-comparison'],
    [
      ['--divider-width', 'var(--lr-size-1px)'],
      ['--handle-size', 'var(--lr-icon-button-size)'],
    ],
  ],
  [
    ['sl-progress-bar'],
    [
      ['--height', 'var(--lr-progress-track-height)'],
      ['--indicator-color', 'var(--lr-progress-indicator-color)'],
      ['--label-color', 'var(--lr-progress-label-color)'],
      ['--track-color', 'var(--lr-progress-track-color)'],
    ],
  ],
  [
    ['sl-progress-ring', 'wa-progress-ring'],
    [
      ['--indicator-color', 'var(--lr-progress-ring-indicator-color)'],
      [
        '--indicator-transition-duration',
        'var(--lr-progress-ring-indicator-transition-duration)',
      ],
      ['--indicator-width', 'var(--lr-progress-ring-indicator-width)'],
      ['--size', 'var(--lr-progress-ring-size)'],
      ['--track-color', 'var(--lr-progress-ring-track-color)'],
      ['--track-width', 'var(--lr-progress-ring-track-width)'],
    ],
  ],
  [
    ['sl-rating', 'wa-rating'],
    [
      [
        '--symbol-color-active',
        'var(--lr-rating-fill,var(--lr-color-warning))',
      ],
      ['--symbol-color', 'var(--lr-rating-empty-color,var(--lr-color-border))'],
      ['--symbol-spacing', 'var(--lr-space-xs)'],
    ],
  ],
  [['sl-skeleton'], [['--border-radius', 'var(--lr-skeleton-border-radius)']]],
  [
    ['sl-skeleton', 'wa-skeleton'],
    [
      ['--color', 'var(--lr-skeleton-color)'],
      ['--sheen-color', 'var(--lr-skeleton-sheen-color)'],
    ],
  ],
  [
    ['sl-spinner', 'wa-spinner'],
    [
      ['--indicator-color', 'var(--lr-color-brand)'],
      ['--speed', 'var(--lr-spinner-duration)'],
      ['--track-color', 'var(--lr-color-brand-quiet)'],
      ['--track-width', 'var(--lr-spinner-track-width)'],
    ],
  ],
  [
    ['sl-switch', 'wa-switch'],
    [
      ['--height', 'var(--lr-switch-track-block-size)'],
      [
        '--thumb-size',
        'calc(var(--height, var(--lr-switch-track-block-size)) - (var(--lr-switch-thumb-offset) * 2))',
      ],
      ['--width', 'var(--lr-switch-track-inline-size)'],
    ],
  ],
  [['sl-tab-panel', 'wa-tab-panel'], [['--padding', 0]]],
  [
    ['sl-tooltip'],
    [
      ['--hide-delay', '0ms'],
      ['--show-delay', '150ms'],
    ],
  ],
  [
    ['sl-tooltip', 'wa-tooltip'],
    [['--max-width', 'var(--lr-tooltip-max-inline-size,var(--lr-size-20rem))']],
  ],
  [['wa-badge'], [['--pulse-color', 'var(--lr-badge-pulse-color)']]],
  [[...CHART_REVIEW_EVIDENCE.keys()], CHART_TARGET_CSS_DEFAULT_ADDITIONS],
  [
    ['wa-checkbox'],
    [
      ['--checked-icon-color', 'currentColor'],
      ['--checked-icon-scale', 1],
    ],
  ],
  [
    ['wa-combobox'],
    [
      ['--hide-duration', 'var(--lr-transition-fast)'],
      ['--show-duration', 'var(--lr-transition-fast)'],
      ['--tag-max-size', 'var(--lr-size-12rem)'],
    ],
  ],
  [
    ['wa-data-grid'],
    [
      ['--accent-color', 'var(--lr-color-brand)'],
      ['--background-color', 'var(--lr-color-surface)'],
      ['--border-color', 'var(--lr-color-border)'],
      ['--border-radius', 'var(--lr-radius)'],
      ['--border-width', 'var(--lr-border-width-thin)'],
      ['--cell-padding', 'var(--lr-space-m)'],
      [
        '--focus-ring',
        'var(--lr-focus-ring-width) solid var(--lr-focus-ring-color)',
      ],
      ['--header-background', 'var(--lr-color-surface-raised)'],
      ['--header-row-height', 'var(--lr-size-3-5rem)'],
      ['--header-text-color', 'var(--lr-color-text)'],
      ['--indent-size', 'var(--lr-size-1-25rem)'],
      ['--max-height', 'var(--lr-size-30rem)'],
      ['--row-height', 'var(--lr-size-3-5rem)'],
      ['--selected-background', 'var(--lr-color-brand-quiet)'],
      ['--stripe-background', 'var(--lr-color-surface-raised)'],
      ['--text-color', 'var(--lr-color-text)'],
      ['--transition-duration', 'var(--lr-duration-fast)'],
    ],
  ],
  [
    ['wa-date-input'],
    [
      ['--hide-duration', 'var(--lr-duration-fast)'],
      ['--show-duration', 'var(--lr-duration-fast)'],
    ],
  ],
  [
    ['wa-dropdown'],
    [
      ['--hide-duration', 'var(--lr-transition-fast)'],
      ['--show-duration', 'var(--lr-transition-fast)'],
    ],
  ],
  [
    ['wa-drawer'],
    [['--spacing', 'var(--lr-dialog-spacing,var(--lr-space-l))']],
  ],
  [
    ['wa-icon'],
    [
      ['--animation-timing', 'var(--lr-easing-emphasized)'],
      ['--beat-fade-opacity', 0.4],
      ['--beat-fade-scale', 1.25],
      ['--beat-scale', 1.25],
      ['--bounce-anticipation', 0],
      ['--bounce-height', 'calc(var(--lr-size-0-5em)*-1)'],
      ['--bounce-jump-scale-x', 0.95],
      ['--bounce-jump-scale-y', 1.05],
      ['--bounce-land-scale-x', 1.08],
      ['--bounce-land-scale-y', 0.92],
      ['--bounce-rebound', 'calc(var(--lr-size-1em)*-0.1)'],
      ['--bounce-start-scale-x', 1],
      ['--bounce-start-scale-y', 1],
      ['--buzz-distance', 'calc(var(--lr-size-1em)*0.12)'],
      ['--fade-opacity', 0.4],
      ['--flip-angle', '180deg'],
      ['--flip-anticipation-scale', 0.9],
      ['--flip-overshoot', '0deg'],
      ['--flip-x', 0],
      ['--flip-y', 1],
      ['--flip-z', 0],
      ['--float-drift', 0],
      ['--float-height', 'calc(var(--lr-size-0-5em)*-1)'],
      ['--float-squash-x', 1.04],
      ['--float-squash-y', 0.96],
      ['--float-stretch-x', 0.96],
      ['--float-stretch-y', 1.04],
      ['--float-tilt', '4deg'],
      ['--jello-scale-x', 1.18],
      ['--jello-scale-y', 0.82],
      ['--swing-angle', '15deg'],
      ['--wag-angle', '12deg'],
    ],
  ],
  [['wa-option'], [['--current-text-color', 'var(--lr-color-text)']]],
  [['wa-popup'], [['--popup-border-width', 'var(--lr-border-width-thin)']]],
  [
    ['wa-radio'],
    [
      ['--checked-icon-color', 'var(--lr-radio-checked-dot-color)'],
      ['--checked-icon-scale', 1],
    ],
  ],
  [
    ['wa-random-content'],
    [
      ['--animation-duration', '300ms'],
      ['--animation-easing', 'ease'],
      ['--animation-translate', 'var(--lr-size-0-5em)'],
    ],
  ],
  [
    ['wa-sparkline'],
    [
      ['--fill-color', 'var(--lr-color-brand-quiet)'],
      ['--line-color', 'var(--lr-color-brand)'],
      ['--line-width', 'var(--lr-border-width-medium)'],
    ],
  ],
  [
    ['wa-video'],
    [
      ['--controls-background', 'var(--lr-color-overlay-strong)'],
      ['--controls-color', 'var(--lr-color-on-strong-overlay)'],
      ['--poster-play-button-background', 'var(--lr-color-surface-overlay)'],
    ],
  ],
];

const REVIEWED_TARGET_CSS_DEFAULT_ADDITIONS = new Map();
for (const [tags, defaults] of REVIEWED_TARGET_CSS_DEFAULT_ADDITION_GROUPS) {
  for (const tag of tags) {
    REVIEWED_TARGET_CSS_DEFAULT_ADDITIONS.set(tag, [
      ...(REVIEWED_TARGET_CSS_DEFAULT_ADDITIONS.get(tag) ?? []),
      ...defaults,
    ]);
  }
}

export function hasReviewedCssDefaults(upstreamTag) {
  return (
    REVIEWED_CSS_DEFAULT_EQUIVALENCE_GROUPS.has(upstreamTag) ||
    REVIEWED_TARGET_CSS_DEFAULT_ADDITIONS.has(upstreamTag)
  );
}

export function appendReviewedCssDefaults(upstreamTag, equivalences) {
  equivalences.push(
    ...(REVIEWED_CSS_DEFAULT_EQUIVALENCE_GROUPS.get(upstreamTag) ?? []).map(
      ([member, upstream, target]) =>
        reviewedCssDefaultEquivalence(member, upstream, target)
    ),
    ...(REVIEWED_TARGET_CSS_DEFAULT_ADDITIONS.get(upstreamTag) ?? []).map(
      ([member, target]) => reviewedCssDefaultEquivalence(member, null, target)
    )
  );
}

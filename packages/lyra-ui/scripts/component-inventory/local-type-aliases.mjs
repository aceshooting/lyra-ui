// Type tuples are `[member kind, exact upstream members, exact upstream type, exact Lyra CEM
// type]`. They enumerate target aliases whose source declarations were reviewed to accept the
// complete upstream type. Keeping both strings and every member explicit makes analyzer or API
// changes fail validation instead of silently broadening a global alias rule.
export const REVIEWED_TYPE_EQUIVALENCE_GROUPS = new Map([
  [
    'wa-timeline',
    [
      ['attribute', ['orientation'], "'horizontal' | 'vertical' | 'auto'", 'LyraTimelineOrientation'],
      ['attribute', ['marker-placement'], "'start' | 'end' | 'alternate'", 'LyraTimelineMarkerPlacement'],
      ['attribute', ['marker-alignment'], "'start' | 'center'", 'LyraTimelineMarkerAlignment'],
    ],
  ],
  [
    'wa-timeline-item',
    [['attribute', ['variant'], "'neutral' | 'brand' | 'success' | 'warning' | 'danger'", 'LyraVariant']],
  ],
  [
    'wa-counter',
    [
      ['attribute', ['direction'], "'down' | 'up'", 'LyraCounterDirection'],
      ['attribute', ['format'], "'long' | 'short' | 'narrow'", 'LyraCounterFormat'],
      [
        'attribute',
        ['largest-unit', 'smallest-unit'],
        "'years' | 'months' | 'days' | 'hours' | 'minutes' | 'seconds'",
        'LyraCounterUnit',
      ],
    ],
  ],
  [
    'wa-lightbox-item',
    [['attribute', ['type'], "'image' | 'video'", 'LyraLightboxItemType']],
  ],
  [
    'wa-number-ticker',
    [
      [
        'attribute',
        ['currency-display'],
        "'symbol' | 'narrowSymbol' | 'code' | 'name'",
        'LyraNumberTickerCurrencyDisplay',
      ],
      [
        'attribute',
        ['type'],
        "'currency' | 'decimal' | 'percent'",
        'LyraNumberTickerType',
      ],
    ],
  ],
  [
    'wa-step',
    [
      ['attribute', ['attention'], "'none' | 'pulse' | 'bounce'", 'LyraStepAttention'],
      [
        'attribute',
        ['variant'],
        "'neutral' | 'brand' | 'success' | 'warning' | 'danger'",
        'LyraVariant',
      ],
    ],
  ],
  [
    'wa-stepper',
    [
      [
        'attribute',
        ['orientation'],
        "'horizontal' | 'vertical' | 'auto'",
        'LyraStepperOrientation',
      ],
    ],
  ],
  [
    'wa-tag-input',
    [
      [
        'attribute',
        ['appearance'],
        "'filled' | 'outlined' | 'filled-outlined'",
        'LyraAppearance',
      ],
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'LyraSize',
      ],
      // Intentional difference: the `value` attribute accepts the upstream delimiter-separated
      // text and a JSON array, and its `defaultValue` field reads back the parsed frozen token
      // list rather than the raw string.
      ['attribute', ['value'], 'string | null', 'readonly string[]'],
      // Intentional difference: the live `value` setter accepts every upstream `string[]` write
      // (and a delimiter-separated string), but reads return a frozen `readonly string[]` so an
      // in-place mutation can never bypass validation, form data and change events.
      ['property', ['value'], 'string[]', 'readonly string[]'],
    ],
  ],
  [
    'sl-alert',
    [
      [
        'attribute',
        ['countdown'],
        "'rtl' | 'ltr' | undefined",
        'AlertCountdown',
      ],
    ],
  ],
  [
    'sl-badge',
    [
      [
        'attribute',
        ['variant'],
        "'primary' | 'success' | 'neutral' | 'warning' | 'danger'",
        'BadgeVariant',
      ],
    ],
  ],
  [
    'sl-avatar',
    [
      ['attribute', ['loading'], "'eager' | 'lazy'", 'LyraAvatarLoading'],
      [
        'attribute',
        ['shape'],
        "'circle' | 'square' | 'rounded'",
        'LyraAvatarShape',
      ],
    ],
  ],
  [
    'sl-breadcrumb-item',
    [
      [
        'attribute',
        ['target'],
        "'_blank' | '_parent' | '_self' | '_top' | undefined",
        'LyraBreadcrumbItemTarget | undefined',
      ],
    ],
  ],
  [
    'sl-button',
    [
      [
        'attribute',
        ['formenctype'],
        "'application/x-www-form-urlencoded' | 'multipart/form-data' | 'text/plain'",
        'ButtonFormEnctype | undefined',
      ],
      [
        'attribute',
        ['formmethod'],
        "'post' | 'get'",
        'ButtonFormMethod | undefined',
      ],
      ['attribute', ['size'], "'small' | 'medium' | 'large'", 'LyraSize'],
      ['attribute', ['type'], "'button' | 'submit' | 'reset'", 'ButtonType'],
      [
        'attribute',
        ['variant'],
        "'default' | 'primary' | 'success' | 'neutral' | 'warning' | 'danger' | 'text'",
        'ButtonVariant',
      ],
    ],
  ],
  [
    'sl-checkbox',
    [['attribute', ['size'], "'small' | 'medium' | 'large'", 'LyraSize']],
  ],
  [
    'sl-color-picker',
    [
      [
        'attribute',
        ['format'],
        "'hex' | 'rgb' | 'hsl' | 'hsv'",
        'LyraColorPickerFormat',
      ],
      ['attribute', ['size'], "'small' | 'medium' | 'large'", 'LyraSize'],
    ],
  ],
  [
    'sl-copy-button',
    [
      [
        'attribute',
        ['tooltip-placement'],
        "'top' | 'right' | 'bottom' | 'left'",
        'LyraCopyButtonTooltipPlacement',
      ],
    ],
  ],
  [
    'sl-drawer',
    [
      [
        'attribute',
        ['placement'],
        "'top' | 'end' | 'bottom' | 'start'",
        'LyraDrawerPlacement',
      ],
    ],
  ],
  [
    'sl-dropdown',
    [
      [
        'attribute',
        ['sync'],
        "'width' | 'height' | 'both' | undefined",
        'PlaceSync | undefined',
      ],
    ],
  ],
  [
    'sl-format-bytes',
    [
      [
        'attribute',
        ['display'],
        "'long' | 'short' | 'narrow'",
        'LyraFormatDisplay',
      ],
      ['attribute', ['unit'], '\'byte\' | \'bit\'', 'LyraFormatBytesUnit'],
    ],
  ],
  [
    'sl-format-date',
    [
      [
        'attribute',
        ['day', 'hour', 'minute', 'second', 'year'],
        "'numeric' | '2-digit'",
        'LyraFormatDateNumeric | undefined',
      ],
      [
        'attribute',
        ['era', 'weekday'],
        "'narrow' | 'short' | 'long'",
        'LyraFormatDateText | undefined',
      ],
      ['attribute', ['hour-format'], '\'auto\' | \'12\' | \'24\'', 'LyraFormatDateHour'],
      [
        'attribute',
        ['month'],
        "'numeric' | '2-digit' | 'narrow' | 'short' | 'long'",
        'LyraFormatDateMonth | undefined',
      ],
      [
        'attribute',
        ['time-zone-name'],
        "'short' | 'long'",
        'LyraFormatDateTimeZoneName | undefined',
      ],
    ],
  ],
  [
    'sl-format-number',
    [
      [
        'attribute',
        ['currency-display'],
        "'symbol' | 'narrowSymbol' | 'code' | 'name'",
        'LyraFormatCurrencyDisplay',
      ],
      [
        'attribute',
        ['type'],
        "'currency' | 'decimal' | 'percent'",
        'LyraFormatNumberType',
      ],
    ],
  ],
  [
    'sl-include',
    [
      [
        'attribute',
        ['mode'],
        "'cors' | 'no-cors' | 'same-origin'",
        'LyraIncludeMode',
      ],
    ],
  ],
  [
    'sl-input',
    [
      ['attribute', ['size'], "'small' | 'medium' | 'large'", 'LyraSize'],
      [
        'attribute',
        ['type'],
        "| 'date' | 'datetime-local' | 'email' | 'number' | 'password' | 'search' | 'tel' | 'text' | 'time' | 'url'",
        'LyraInputType',
      ],
    ],
  ],
  [
    'sl-menu-item',
    [['attribute', ['type'], "'normal' | 'checkbox'", 'MenuItemType']],
  ],
  [
    'sl-popup',
    [
      [
        'attribute',
        ['arrow-placement'],
        "'start' | 'end' | 'center' | 'anchor'",
        'LyraArrowPlacement',
      ],
      [
        'attribute',
        ['auto-size'],
        "'horizontal' | 'vertical' | 'both'",
        'PlaceAutoSize | null',
      ],
      [
        'attribute',
        ['flip-fallback-strategy'],
        "'best-fit' | 'initial'",
        'LyraPopupFlipFallbackStrategy',
      ],
      ['attribute', ['strategy'], "'absolute' | 'fixed'", 'PlaceStrategy'],
      [
        'attribute',
        ['sync'],
        "'width' | 'height' | 'both'",
        'PlaceSync | null',
      ],
    ],
  ],
  [
    'sl-qr-code',
    [
      [
        'attribute',
        ['error-correction'],
        "'L' | 'M' | 'Q' | 'H'",
        'LyraQrCodeErrorCorrection',
      ],
    ],
  ],
  [
    'sl-radio',
    [['attribute', ['size'], "'small' | 'medium' | 'large'", 'LyraSize']],
  ],
  [
    'sl-radio-button',
    [['attribute', ['size'], "'small' | 'medium' | 'large'", 'LyraSize']],
  ],
  [
    'sl-radio-group',
    [['attribute', ['size'], "'small' | 'medium' | 'large'", 'LyraSize']],
  ],
  [
    'sl-relative-time',
    [
      ['attribute', ['format'], '\'long\' | \'short\' | \'narrow\'', 'LyraFormatDisplay'],
      ['attribute', ['numeric'], '\'always\' | \'auto\'', 'LyraRelativeTimeNumeric'],
    ],
  ],
  [
    'sl-select',
    [['attribute', ['size'], "'small' | 'medium' | 'large'", 'LyraSize']],
  ],
  [
    'sl-skeleton',
    [['attribute', ['effect'], '\'pulse\' | \'sheen\' | \'none\'', 'LyraSkeletonEffect']],
  ],
  [
    'sl-split-panel',
    [
      [
        'attribute',
        ['primary'],
        "'start' | 'end' | undefined",
        'LyraSplitPanelPrimary | undefined',
      ],
    ],
  ],
  [
    'sl-switch',
    [['attribute', ['size'], "'small' | 'medium' | 'large'", 'LyraSize']],
  ],
  [
    'sl-tab-group',
    [
      ['attribute', ['activation'], '\'auto\' | \'manual\'', 'LyraTabGroupActivation'],
      [
        'attribute',
        ['placement'],
        "'top' | 'bottom' | 'start' | 'end'",
        'LyraTabGroupPlacement',
      ],
    ],
  ],
  [
    'sl-tag',
    [
      ['attribute', ['size'], "'small' | 'medium' | 'large'", 'BadgeSize'],
      [
        'attribute',
        ['variant'],
        "'primary' | 'success' | 'neutral' | 'warning' | 'danger' | 'text'",
        'TagVariant',
      ],
    ],
  ],
  [
    'sl-textarea',
    [
      [
        'attribute',
        ['resize'],
        "'none' | 'vertical' | 'auto'",
        'TextareaResize',
      ],
      ['attribute', ['size'], "'small' | 'medium' | 'large'", 'LyraSize'],
    ],
  ],
  [
    'sl-tree',
    [
      [
        'attribute',
        ['selection'],
        "'single' | 'multiple' | 'leaf'",
        'TreeSelection',
      ],
    ],
  ],
  [
    'wa-accordion',
    [
      ['attribute', ['heading-level'], 'string', 'LyraAccordionHeadingLevel'],
      [
        'attribute',
        ['icon-placement'],
        "'start' | 'end'",
        'LyraAccordionIconPlacement',
      ],
      [
        'attribute',
        ['mode'],
        "'single' | 'single-collapsible' | 'multiple'",
        'LyraAccordionMode',
      ],
    ],
  ],
  [
    'wa-avatar',
    [
      ['attribute', ['loading'], "'eager' | 'lazy'", 'LyraAvatarLoading'],
      [
        'attribute',
        ['shape'],
        "'circle' | 'square' | 'rounded'",
        'LyraAvatarShape',
      ],
    ],
  ],
  [
    'wa-badge',
    [
      [
        'attribute',
        ['appearance'],
        "'accent' | 'filled' | 'outlined' | 'filled-outlined'",
        'BadgeAppearance',
      ],
      [
        'attribute',
        ['attention'],
        "'none' | 'pulse' | 'bounce'",
        'BadgeAttention',
      ],
      [
        'attribute',
        ['variant'],
        "'brand' | 'neutral' | 'success' | 'warning' | 'danger'",
        'BadgeVariant',
      ],
    ],
  ],
  [
    'wa-bar-chart',
    [
      ['attribute', ['grid'], "'x' | 'y' | 'both' | 'none'", 'LyraChartGrid'],
      ['attribute', ['index-axis'], "'x' | 'y'", 'LyraChartIndexAxis'],
      [
        'property',
        ['config'],
        "ChartJS['config']",
        'LyraChartConfiguration | undefined',
      ],
    ],
  ],
  [
    'wa-breadcrumb-item',
    [
      [
        'attribute',
        ['target'],
        "'_blank' | '_parent' | '_self' | '_top' | undefined",
        'LyraBreadcrumbItemTarget | undefined',
      ],
    ],
  ],
  [
    'wa-bubble-chart',
    [
      ['attribute', ['grid'], "'x' | 'y' | 'both' | 'none'", 'LyraChartGrid'],
      ['attribute', ['index-axis'], "'x' | 'y'", 'LyraChartIndexAxis'],
      [
        'property',
        ['config'],
        "ChartJS['config']",
        'LyraChartConfiguration | undefined',
      ],
    ],
  ],
  [
    'wa-button',
    [
      [
        'attribute',
        ['appearance'],
        "'accent' | 'filled' | 'outlined' | 'filled-outlined' | 'plain'",
        'ButtonAppearance',
      ],
      [
        'attribute',
        ['formenctype'],
        "'application/x-www-form-urlencoded' | 'multipart/form-data' | 'text/plain'",
        'ButtonFormEnctype | undefined',
      ],
      [
        'attribute',
        ['formmethod'],
        "'post' | 'get'",
        'ButtonFormMethod | undefined',
      ],
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'LyraSize',
      ],
      ['attribute', ['type'], "'button' | 'submit' | 'reset'", 'ButtonType'],
      [
        'attribute',
        ['variant'],
        "'neutral' | 'brand' | 'success' | 'warning' | 'danger'",
        'ButtonVariant',
      ],
    ],
  ],
  [
    'wa-button-group',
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
    'wa-callout',
    [
      [
        'attribute',
        ['appearance'],
        "'accent' | 'filled' | 'outlined' | 'plain' | 'filled-outlined'",
        'CalloutAppearance | undefined',
      ],
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'CalloutSize',
      ],
      [
        'attribute',
        ['variant'],
        "'brand' | 'neutral' | 'success' | 'warning' | 'danger'",
        'CalloutVariant',
      ],
    ],
  ],
  [
    'wa-card',
    [
      [
        'attribute',
        ['appearance'],
        "'accent' | 'filled' | 'outlined' | 'filled-outlined' | 'plain'",
        'LyraAppearance',
      ],
    ],
  ],
  [
    'wa-chart',
    [
      ['attribute', ['grid'], "'x' | 'y' | 'both' | 'none'", 'LyraChartGrid'],
      ['attribute', ['index-axis'], "'x' | 'y'", 'LyraChartIndexAxis'],
      [
        'property',
        ['config'],
        "ChartJS['config']",
        'LyraChartConfiguration | undefined',
      ],
    ],
  ],
  [
    'wa-checkbox',
    [
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'LyraSize',
      ],
    ],
  ],
  [
    'wa-checkbox-group',
    [
      [
        'attribute',
        ['orientation'],
        "'horizontal' | 'vertical'",
        'CheckboxGroupOrientation',
      ],
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'LyraSize | undefined',
      ],
    ],
  ],
  [
    'wa-color-picker',
    [
      [
        'attribute',
        ['format'],
        "'hex' | 'rgb' | 'hsl' | 'hsv'",
        'LyraColorPickerFormat',
      ],
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'LyraSize',
      ],
    ],
  ],
  [
    'wa-combobox',
    [
      ['attribute', ['placement'], "'top' | 'bottom'", 'LyraComboboxPlacement'],
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl' | 'small' | 'medium' | 'large'",
        'LyraSize',
      ],
    ],
  ],
  [
    'wa-copy-button',
    [
      [
        'attribute',
        ['tooltip-placement'],
        "'top' | 'right' | 'bottom' | 'left'",
        'LyraCopyButtonTooltipPlacement',
      ],
      [
        'attribute',
        ['tooltip'],
        "'full' | 'copy' | 'none'",
        'LyraCopyButtonTooltip',
      ],
    ],
  ],
  [
    'wa-data-grid',
    [
      [
        'attribute',
        ['appearance'],
        "'outlined' | 'plain'",
        'DataGridAppearance',
      ],
      [
        'attribute',
        ['selectable'],
        "'' | 'single' | 'multiple' | 'none'",
        'DataGridSelectable',
      ],
    ],
  ],
  [
    'wa-date-input',
    [
      [
        'attribute',
        ['disabled-dates'],
        'string | string[] | Date[]',
        'LyraDatePickerDisabledDates',
      ],
      ['attribute', ['page-by'], "'months' | 'single'", 'LyraDatePickerPageBy'],
      [
        'attribute',
        ['size'],
        "WaDateInputSize | 'small' | 'medium' | 'large'",
        'LyraSize',
      ],
      [
        'attribute',
        ['weekday-format'],
        "'narrow' | 'short' | 'long'",
        'WeekdayFormat',
      ],
    ],
  ],
  [
    'wa-date-picker',
    [
      [
        'attribute',
        ['disabled-dates'],
        'string | string[] | Date[]',
        'LyraDatePickerDisabledDates',
      ],
      [
        'attribute',
        ['size'],
        "WaDatePickerSize | 'small' | 'medium' | 'large'",
        'LyraSize',
      ],
    ],
  ],
  [
    'wa-details',
    [
      [
        'attribute',
        ['icon-placement'],
        "'start' | 'end'",
        'LyraDetailsIconPlacement',
      ],
    ],
  ],
  [
    'wa-divider',
    [
      [
        'attribute',
        ['label-placement'],
        "'start' | 'center' | 'end'",
        'LyraDividerLabelPlacement',
      ],
      [
        'attribute',
        ['orientation'],
        "'horizontal' | 'vertical'",
        'LyraDividerOrientation',
      ],
    ],
  ],
  [
    'wa-doughnut-chart',
    [
      ['attribute', ['grid'], "'x' | 'y' | 'both' | 'none'", 'LyraChartGrid'],
      ['attribute', ['index-axis'], "'x' | 'y'", 'LyraChartIndexAxis'],
      [
        'property',
        ['config'],
        "ChartJS['config']",
        'LyraChartConfiguration | undefined',
      ],
    ],
  ],
  [
    'wa-drawer',
    [
      [
        'attribute',
        ['placement'],
        "'top' | 'end' | 'bottom' | 'start'",
        'LyraDrawerPlacement',
      ],
    ],
  ],
  [
    'wa-dropdown',
    [
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'LyraSize',
      ],
    ],
  ],
  [
    'wa-dropdown-item',
    [
      ['attribute', ['type'], "'normal' | 'checkbox'", 'MenuItemType'],
      ['attribute', ['variant'], "'danger' | 'default'", 'MenuItemVariant'],
    ],
  ],
  [
    'wa-file-input',
    [
      [
        'attribute',
        ['capture'],
        "'user' | 'environment'",
        'LyraFileInputCapture',
      ],
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl' | 'small' | 'medium' | 'large'",
        'LyraSize',
      ],
    ],
  ],
  [
    'wa-format-bytes',
    [
      [
        'attribute',
        ['display'],
        "'long' | 'short' | 'narrow'",
        'LyraFormatDisplay',
      ],
      ['attribute', ['unit'], '\'byte\' | \'bit\'', 'LyraFormatBytesUnit'],
    ],
  ],
  [
    'wa-format-date',
    [
      [
        'attribute',
        ['day', 'hour', 'minute', 'second', 'year'],
        "'numeric' | '2-digit'",
        'LyraFormatDateNumeric | undefined',
      ],
      [
        'attribute',
        ['era', 'weekday'],
        "'narrow' | 'short' | 'long'",
        'LyraFormatDateText | undefined',
      ],
      ['attribute', ['hour-format'], '\'auto\' | \'12\' | \'24\'', 'LyraFormatDateHour'],
      [
        'attribute',
        ['month'],
        "'numeric' | '2-digit' | 'narrow' | 'short' | 'long'",
        'LyraFormatDateMonth | undefined',
      ],
      [
        'attribute',
        ['time-zone-name'],
        "'short' | 'long'",
        'LyraFormatDateTimeZoneName | undefined',
      ],
    ],
  ],
  [
    'wa-format-number',
    [
      [
        'attribute',
        ['currency-display'],
        "'symbol' | 'narrowSymbol' | 'code' | 'name'",
        'LyraFormatCurrencyDisplay',
      ],
      [
        'attribute',
        ['type'],
        "'currency' | 'decimal' | 'percent'",
        'LyraFormatNumberType',
      ],
    ],
  ],
  [
    'wa-icon',
    [
      [
        'attribute',
        ['animation'],
        "'beat' | 'fade' | 'beat-fade' | 'bounce' | 'flip' | 'flip-360' | 'shake' | 'spin' | 'spin-pulse' | 'spin-reverse' | 'spin-snap' | 'spin-snap-4' | 'spin-snap-8' | 'buzz' | 'wag' | 'float' | 'swing' | 'jello' | undefined",
        'LyraIconAnimation | undefined',
      ],
      [
        'attribute',
        ['canvas'],
        "'fixed' | 'auto' | 'square' | 'roomy' | undefined",
        'LyraIconCanvas | undefined',
      ],
      [
        'attribute',
        ['flip'],
        "'x' | 'y' | 'both' | undefined",
        'LyraIconFlip | undefined',
      ],
    ],
  ],
  [
    'wa-include',
    [
      [
        'attribute',
        ['mode'],
        "'cors' | 'no-cors' | 'same-origin'",
        'LyraIncludeMode',
      ],
    ],
  ],
  [
    'wa-input',
    [
      [
        'attribute',
        ['appearance'],
        "'filled' | 'outlined' | 'filled-outlined'",
        'LyraAppearance',
      ],
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'LyraSize',
      ],
      [
        'attribute',
        ['type'],
        "'date' | 'datetime-local' | 'email' | 'number' | 'password' | 'search' | 'tel' | 'text' | 'time' | 'url'",
        'LyraInputType',
      ],
    ],
  ],
  [
    'wa-known-date',
    [
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'LyraSize',
      ],
    ],
  ],
  [
    'wa-line-chart',
    [
      ['attribute', ['grid'], "'x' | 'y' | 'both' | 'none'", 'LyraChartGrid'],
      ['attribute', ['index-axis'], "'x' | 'y'", 'LyraChartIndexAxis'],
      [
        'property',
        ['config'],
        "ChartJS['config']",
        'LyraChartConfiguration | undefined',
      ],
    ],
  ],
  [
    'wa-markdown',
    [['property', ['marked'], 'Marked', 'LyraMarkedParser | undefined']],
  ],
  [
    'wa-number-input',
    [
      [
        'attribute',
        ['appearance'],
        "'filled' | 'outlined' | 'filled-outlined'",
        'LyraAppearance',
      ],
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'LyraSize',
      ],
    ],
  ],
  [
    'wa-otp-input',
    [
      ['attribute', ['case'], "'preserve' | 'upper' | 'lower'", 'OtpInputCase'],
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'LyraSize',
      ],
      [
        'attribute',
        ['type'],
        "'numeric' | 'alpha' | 'alphanumeric'",
        'OtpInputType',
      ],
    ],
  ],
  [
    'wa-page',
    [
      [
        'attribute',
        ['navigation-placement'],
        "'start' | 'end'",
        'PageNavigationPlacement',
      ],
      ['attribute', ['view'], "'mobile' | 'desktop'", 'PageView'],
      // An unset `nonce` reads `undefined` on both; the DOM typings declare HTMLElement#nonce as
      // `string`, so the override cannot spell the `undefined` half.
      ['attribute', ['nonce'], 'string | undefined', 'string'],
      // lr-page keeps the 32.0.0-published `disable-sticky` attribute record (a whitespace
      // token list typed `string`). A null write through `disableSticky` removes the attribute,
      // so the attribute itself is only ever a string or absent.
      ['attribute', ['disable-sticky'], 'undefined | null | string', 'string'],
    ],
  ],
  [
    'wa-pagination',
    [
      [
        'attribute',
        ['appearance'],
        "'outlined' | 'filled' | 'plain'",
        'LyraAppearance',
      ],
      [
        'attribute',
        ['format'],
        "'standard' | 'compact'",
        'LyraPaginationFormat',
      ],
    ],
  ],
  [
    'wa-pie-chart',
    [
      ['attribute', ['grid'], "'x' | 'y' | 'both' | 'none'", 'LyraChartGrid'],
      ['attribute', ['index-axis'], "'x' | 'y'", 'LyraChartIndexAxis'],
      [
        'property',
        ['config'],
        "ChartJS['config']",
        'LyraChartConfiguration | undefined',
      ],
    ],
  ],
  [
    'wa-polar-area-chart',
    [
      ['attribute', ['grid'], "'x' | 'y' | 'both' | 'none'", 'LyraChartGrid'],
      ['attribute', ['index-axis'], "'x' | 'y'", 'LyraChartIndexAxis'],
      [
        'property',
        ['config'],
        "ChartJS['config']",
        'LyraChartConfiguration | undefined',
      ],
    ],
  ],
  [
    'wa-popup',
    [
      [
        'attribute',
        ['arrow-placement'],
        "'start' | 'end' | 'center' | 'anchor'",
        'LyraArrowPlacement',
      ],
      [
        'attribute',
        ['auto-size'],
        "'horizontal' | 'vertical' | 'both'",
        'PlaceAutoSize | null',
      ],
      ['attribute', ['boundary'], "'viewport' | 'scroll'", 'LyraPopupBoundary'],
      [
        'attribute',
        ['flip-fallback-strategy'],
        "'best-fit' | 'initial'",
        'LyraPopupFlipFallbackStrategy',
      ],
      [
        'attribute',
        ['sync'],
        "'width' | 'height' | 'both'",
        'PlaceSync | null',
      ],
    ],
  ],
  [
    'wa-qr-code',
    [
      [
        'attribute',
        ['error-correction'],
        "'L' | 'M' | 'Q' | 'H'",
        'LyraQrCodeErrorCorrection',
      ],
    ],
  ],
  [
    'wa-radar-chart',
    [
      ['attribute', ['grid'], "'x' | 'y' | 'both' | 'none'", 'LyraChartGrid'],
      ['attribute', ['index-axis'], "'x' | 'y'", 'LyraChartIndexAxis'],
      [
        'property',
        ['config'],
        "ChartJS['config']",
        'LyraChartConfiguration | undefined',
      ],
    ],
  ],
  [
    'wa-radio',
    [
      ['attribute', ['appearance'], "'default' | 'button'", 'RadioAppearance'],
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'LyraSize',
      ],
    ],
  ],
  [
    'wa-radio-group',
    [
      [
        'attribute',
        ['orientation'],
        "'horizontal' | 'vertical'",
        'RadioGroupOrientation',
      ],
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'LyraSize',
      ],
    ],
  ],
  [
    'wa-random-content',
    [
      [
        'attribute',
        ['animation'],
        "'none' | 'fade' | 'fade-up' | 'fade-down' | 'fade-left' | 'fade-right'",
        'LyraRandomContentAnimation',
      ],
      [
        'attribute',
        ['mode'],
        "'random' | 'unique' | 'sequence'",
        'LyraRandomContentMode',
      ],
    ],
  ],
  [
    'wa-relative-time',
    [
      ['attribute', ['format'], '\'long\' | \'short\' | \'narrow\'', 'LyraFormatDisplay'],
      ['attribute', ['numeric'], '\'always\' | \'auto\'', 'LyraRelativeTimeNumeric'],
    ],
  ],
  [
    'wa-scatter-chart',
    [
      ['attribute', ['grid'], "'x' | 'y' | 'both' | 'none'", 'LyraChartGrid'],
      ['attribute', ['index-axis'], "'x' | 'y'", 'LyraChartIndexAxis'],
      [
        'property',
        ['config'],
        "ChartJS['config']",
        'LyraChartConfiguration | undefined',
      ],
    ],
  ],
  [
    'wa-select',
    [
      [
        'attribute',
        ['appearance'],
        "'filled' | 'outlined' | 'filled-outlined'",
        'LyraAppearance',
      ],
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'LyraSize',
      ],
    ],
  ],
  [
    'wa-rating',
    [
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'LyraRatingSize',
      ],
    ],
  ],
  [
    'wa-skeleton',
    [['attribute', ['effect'], '\'pulse\' | \'sheen\' | \'none\'', 'LyraSkeletonEffect']],
  ],
  [
    'wa-slider',
    [
      [
        'attribute',
        ['orientation'],
        "'horizontal' | 'vertical'",
        'SliderOrientation',
      ],
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'LyraSize',
      ],
      [
        'attribute',
        ['tooltip-placement'],
        "'top' | 'right' | 'bottom' | 'left'",
        'SliderTooltipPlacement',
      ],
    ],
  ],
  [
    'wa-split-panel',
    [
      [
        'attribute',
        ['orientation'],
        "'horizontal' | 'vertical'",
        'LyraSplitPanelOrientation',
      ],
      [
        'attribute',
        ['primary'],
        "'start' | 'end' | undefined",
        'LyraSplitPanelPrimary | undefined',
      ],
    ],
  ],
  [
    'wa-switch',
    [
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'LyraSize',
      ],
    ],
  ],
  [
    'wa-tab-group',
    [
      ['attribute', ['activation'], '\'auto\' | \'manual\'', 'LyraTabGroupActivation'],
      [
        'attribute',
        ['placement'],
        "'top' | 'bottom' | 'start' | 'end'",
        'LyraTabGroupPlacement',
      ],
    ],
  ],
  [
    'wa-tag',
    [
      [
        'attribute',
        ['appearance'],
        "'accent' | 'filled' | 'outlined' | 'filled-outlined'",
        'BadgeAppearance',
      ],
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'BadgeSize',
      ],
      [
        'attribute',
        ['variant'],
        "'brand' | 'neutral' | 'success' | 'warning' | 'danger'",
        'TagVariant',
      ],
    ],
  ],
  [
    'wa-textarea',
    [
      [
        'attribute',
        ['appearance'],
        "'filled' | 'outlined' | 'filled-outlined'",
        'LyraAppearance',
      ],
      [
        'attribute',
        ['resize'],
        "'none' | 'vertical' | 'horizontal' | 'both' | 'auto'",
        'TextareaResize',
      ],
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'LyraSize',
      ],
    ],
  ],
  [
    'wa-time-input',
    [
      [
        'attribute',
        ['appearance'],
        "'filled' | 'outlined' | 'filled-outlined'",
        'LyraAppearance',
      ],
      [
        'attribute',
        ['hour-format'],
        "'auto' | '12' | '24'",
        'LyraTimeInputHourFormat',
      ],
      [
        'attribute',
        ['placement'],
        "'top' | 'top-start' | 'top-end' | 'bottom' | 'bottom-start' | 'bottom-end'",
        'LyraTimeInputPlacement',
      ],
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'LyraSize',
      ],
      ['attribute', ['step'], "number | 'any'", 'LyraTimeInputStep'],
    ],
  ],
  [
    'wa-toast',
    [
      [
        'attribute',
        ['placement'],
        "'top-start' | 'top-center' | 'top-end' | 'bottom-start' | 'bottom-center' | 'bottom-end'",
        'LyraToastPlacement',
      ],
    ],
  ],
  [
    'wa-toast-item',
    [
      [
        'attribute',
        ['size'],
        "'xs' | 's' | 'm' | 'l' | 'xl'",
        'LyraToastSize',
      ],
      [
        'attribute',
        ['variant'],
        "'brand' | 'success' | 'warning' | 'danger' | 'neutral'",
        'LyraToastVariant',
      ],
    ],
  ],
  [
    'wa-tree',
    [
      [
        'attribute',
        ['selection'],
        "'single' | 'multiple' | 'leaf' | 'leaf-multiple'",
        'TreeSelection',
      ],
    ],
  ],
  [
    'wa-video',
    [
      [
        'attribute',
        ['controls'],
        "'none' | 'standard' | 'full'",
        'LyraVideoControls',
      ],
      [
        'attribute',
        ['preload'],
        "'auto' | 'metadata' | 'none'",
        'LyraVideoPreload',
      ],
    ],
  ],
  [
    'wa-video-playlist',
    [
      [
        'attribute',
        ['controls'],
        "'none' | 'standard' | 'full'",
        'LyraVideoControls',
      ],
    ],
  ],
  [
    'wa-zoomable-frame',
    [
      [
        'attribute',
        ['loading'],
        "'eager' | 'lazy'",
        'LyraZoomableFrameLoading',
      ],
    ],
  ],
]);

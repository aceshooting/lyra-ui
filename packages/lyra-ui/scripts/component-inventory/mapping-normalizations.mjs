import {
  DATA_GRID_OPTION_TYPE,
  DATA_GRID_CSV_OPTION_TYPE,
  DATA_GRID_GET_CSV_OPTION_TYPE,
  DATA_GRID_SCROLL_OPTION_TYPE,
} from './upstream-definitions.mjs';
import { emptyNormalizations } from './schema.mjs';
import { reviewedTypeEquivalences } from './type-equivalences.mjs';
import { appendReviewedCssDefaults, hasReviewedCssDefaults } from './css-default-equivalences.mjs';

export { reviewedTypeEquivalences };

export function normalizedNormalizations(normalizations = {}) {
  const normalized = emptyNormalizations();
  for (const section of Object.keys(normalized)) {
    normalized[section] = Array.isArray(normalizations[section])
      ? structuredClone(normalizations[section])
      : [];
  }
  return normalized;
}

const reviewedDefaultEquivalence = (member, upstream, target) => ({
  memberKind: 'attribute',
  member,
  upstream,
  target,
});

const reviewedPropertyDefaultEquivalence = (member, upstream, target) => ({
  memberKind: 'property',
  member,
  upstream,
  target,
});

const reviewedAttributePropertyEquivalence = (attribute, upstream, target) => ({
  attribute,
  upstream,
  target,
});

const reviewedReflectionEquivalence = (
  memberKind,
  member,
  upstream,
  target
) => ({
  memberKind,
  member,
  upstream,
  target,
});

const reviewedDeprecationEquivalence = (
  section,
  member,
  upstreamDeprecated,
  upstreamReplacement,
  targetDeprecated,
  targetReplacement
) => ({
  section,
  member,
  upstreamDeprecated,
  upstreamReplacement,
  targetDeprecated,
  targetReplacement,
});

const reviewedMethodParameterTypeEquivalence = (
  method,
  parameter,
  upstream,
  target
) => ({
  method,
  parameter,
  upstream,
  target,
});


// Widening an event's cancelability is a superset of the contract it replaces: `preventDefault()`
// on an event that was never cancelable is a silent no-op, and no shipped consumer writes code that
// depends on that no-op happening. A migrated listener that vetoes therefore cannot start behaving
// worse, only start working. Narrowing is the opposite and stays a blocking mismatch, so each rule
// below pins both observed labels per tag and per event rather than blanket-suppressing the code.
const reviewedCancelabilityEquivalence = (event, upstream, target) => ({
  event,
  upstream,
  target,
});

// The one reviewable narrowing: Lyra keeps the event cancelable on every path the upstream tag
// documents and adds a path of its own that announces itself non-cancelable, which drops the
// summary label from `always` to `conditional` without taking any documented veto away. `addedPath`
// records which Lyra-only path that is, so the claim survives in the generated inventory instead of
// living only in a reviewer's head.
const reviewedCancelabilityPathAddition = (event, addedPath) => ({
  event,
  upstream: 'always',
  target: 'conditional',
  addedPath,
});

// Both upstream and Lyra create one modal-coordination controller per instance. Their published
// manifests serialize the two original implementations differently (`new Modal(this)` versus the
// structurally equivalent object literal), so compare the exact reviewed runtime representations
// here instead of pretending either implementation spelling is a codemod rewrite.
const LYRA_MODAL_CONTROLLER_DEFAULT =
  '{ activateExternal: () => { this.externalModalDepth++; if (this.externalModalDepth === 1) ' +
  'this.overlay?.suspend(); }, deactivateExternal: () => { if (this.externalModalDepth === 0) return; ' +
  'this.externalModalDepth--; if (this.externalModalDepth === 0 && this.open && this.modalSurface) { ' +
  'this.overlay?.resume(); queueMicrotask(() => this.focusInitial()); } }, }';

// Attribute ownership is observable independently from the member names themselves. The casing
// pairs are analyzer spellings for the same platform IDL member; the live/default pairs preserve
// each form control's already-tested reset authority. Keeping every tag/member triple explicit
// makes a future analyzer or runtime change invalidate the review instead of broadening a rule.
const REVIEWED_ATTRIBUTE_PROPERTY_EQUIVALENCE_GROUPS = new Map([
  ['sl-checkbox', [['checked', 'checked', 'defaultChecked']]],
  ['sl-color-picker', [['value', 'value', 'defaultValue']]],
  [
    'sl-input',
    [
      ['enterkeyhint', 'enterkeyhint', 'enterKeyHint'],
      ['inputmode', 'inputmode', 'inputMode'],
      ['value', 'value', 'defaultValue'],
    ],
  ],
  ['sl-radio-group', [['value', 'value', 'defaultValue']]],
  ['sl-range', [['value', 'value', 'defaultValue']]],
  ['sl-select', [['value', 'defaultValue', 'value']]],
  ['sl-switch', [['checked', 'checked', 'defaultChecked']]],
  [
    'sl-textarea',
    [
      ['enterkeyhint', 'enterkeyhint', 'enterKeyHint'],
      ['inputmode', 'inputmode', 'inputMode'],
      ['value', 'value', 'defaultValue'],
    ],
  ],
  ...['wa-combobox', 'wa-input', 'wa-number-input', 'wa-tag-input', 'wa-textarea'].map(
    (tag) => [
      tag,
      [
        ['enterkeyhint', 'enterkeyhint', 'enterKeyHint'],
        ['inputmode', 'inputmode', 'inputMode'],
      ],
    ]
  ),
  // lr-page keeps the 32.0.0-published class-level `disable-sticky` record, which has no
  // `fieldName`; adding one now is a breaking manifest change. The `disableSticky` accessor reads
  // and writes that attribute directly, so both spellings name the same member.
  ['wa-page', [['disable-sticky', 'disableSticky', 'disable-sticky']]],
]);

// Reflection differences are serialized-DOM differences even when the target only adds a mirror.
// These entries are the exact reviewed compatibility set; popup, rating-max, and Shoelace
// skeleton-effect mismatches were fixed at runtime and therefore do not appear.
const REVIEWED_REFLECTION_EQUIVALENCE_GROUPS = new Map([
  [
    'sl-button',
    [
      ['attribute', ['href', 'name', 'value'], false, true],
      ['attribute', ['form'], false, true],
      ['property', ['form'], false, true],
    ],
  ],
  [
    'sl-checkbox',
    [
      ['attribute', ['name', 'value'], false, true],
      ['property', ['defaultChecked'], false, true],
    ],
  ],
  [
    'sl-color-picker',
    [
      [
        'attribute',
        ['hoist', 'name', 'no-format-toggle', 'value'],
        false,
        true,
      ],
      ['property', ['defaultValue'], false, true],
    ],
  ],
  [
    'sl-copy-button',
    [['attribute', ['hoist', 'tooltip-placement'], false, true]],
  ],
  ['sl-dropdown', [['attribute', ['hoist'], false, true]]],
  ['sl-include', [['attribute', ['mode', 'src'], false, true]]],
  [
    'sl-input',
    [
      [
        'attribute',
        ['clearable', 'name', 'password-toggle', 'value'],
        false,
        true,
      ],
      ['property', ['defaultValue'], false, true],
    ],
  ],
  ['sl-menu-item', [['attribute', ['type'], false, true]]],
  ['sl-radio', [['attribute', ['value'], false, true]]],
  ['sl-radio-button', [['attribute', ['value'], false, true]]],
  [
    'sl-radio-group',
    [
      ['attribute', ['name'], false, true],
      ['property', ['defaultValue'], false, true],
    ],
  ],
  [
    'sl-range',
    [
      ['attribute', ['name', 'value'], false, true],
      ['property', ['defaultValue'], false, true],
    ],
  ],
  ['sl-select', [['attribute', ['hoist', 'name'], false, true]]],
  ['sl-split-panel', [['attribute', ['primary'], false, true]]],
  [
    'sl-switch',
    [
      ['attribute', ['name', 'value'], false, true],
      ['property', ['defaultChecked'], false, true],
    ],
  ],
  [
    'sl-tab-group',
    [
      [
        'attribute',
        [
          'activation',
          'fixed-scroll-controls',
          'no-scroll-controls',
          'placement',
        ],
        false,
        true,
      ],
    ],
  ],
  ['sl-tag', [['attribute', ['removable'], false, true]]],
  [
    'sl-textarea',
    [
      ['attribute', ['name', 'resize', 'value'], false, true],
      ['property', ['defaultValue'], false, true],
    ],
  ],
  ['sl-tooltip', [['attribute', ['hoist', 'placement'], false, true]]],
  [
    'wa-button',
    [
      ['attribute', ['disabled'], false, true],
      ['property', ['form', 'required'], false, true],
    ],
  ],
  [
    'wa-checkbox',
    [
      ['attribute', ['disabled'], false, true],
      ['property', ['form'], false, true],
    ],
  ],
  [
    'wa-color-picker',
    [
      ['attribute', ['disabled'], false, true],
      ['property', ['form'], false, true],
    ],
  ],
  [
    'wa-combobox',
    [
      ['attribute', ['disabled'], false, true],
      ['property', ['form'], false, true],
    ],
  ],
  [
    'wa-date-input',
    [
      ['attribute', ['disabled'], false, true],
      ['property', ['form'], false, true],
    ],
  ],
  ['wa-dialog', [['attribute', ['with-footer'], false, true]]],
  ['wa-drawer', [['attribute', ['with-footer'], false, true]]],
  ['wa-dropdown-item', [['attribute', ['checked'], false, true]]],
  [
    'wa-file-input',
    [
      ['attribute', ['disabled'], false, true],
      ['property', ['form'], false, true],
    ],
  ],
  ['wa-include', [['attribute', ['mode', 'src'], false, true]]],
  [
    'wa-input',
    [
      ['attribute', ['disabled', 'password-toggle'], false, true],
      ['property', ['form'], false, true],
    ],
  ],
  [
    'wa-known-date',
    [
      ['attribute', ['disabled'], false, true],
      ['property', ['form'], false, true],
    ],
  ],
  [
    'wa-number-input',
    [
      ['attribute', ['disabled'], false, true],
      ['property', ['form'], false, true],
    ],
  ],
  ['wa-option', [['attribute', ['disabled'], false, true]]],
  [
    'wa-otp-input',
    [
      ['attribute', ['disabled'], false, true],
      ['property', ['form'], false, true],
    ],
  ],
  // The `disableSticky` accessor has no manifest attribute link (see the attribute-property entry),
  // so the analyzer cannot see the mirror; at runtime the accessor is the attribute, which the
  // page tests pin, so serialized DOM matches upstream's reflected property.
  ['wa-page', [['attribute', ['disable-sticky'], true, false]]],
  [
    'wa-pagination',
    [
      [
        'attribute',
        ['hide-single-page', 'with-edges', 'with-summary', 'without-nav'],
        false,
        true,
      ],
    ],
  ],
  ['wa-popover', [['attribute', ['for', 'placement'], false, true]]],
  [
    'wa-radio',
    [
      ['attribute', ['disabled'], false, true],
      ['property', ['form', 'required'], false, true],
    ],
  ],
  [
    'wa-radio-group',
    [
      ['attribute', ['disabled'], false, true],
      ['property', ['form'], false, true],
    ],
  ],
  [
    'wa-rating',
    [
      ['attribute', ['disabled'], false, true],
      ['property', ['form'], false, true],
    ],
  ],
  [
    'wa-select',
    [
      ['attribute', ['disabled', 'with-clear'], false, true],
      ['property', ['form'], false, true],
    ],
  ],
  ['wa-skeleton', [['attribute', ['effect'], true, false]]],
  [
    'wa-slider',
    [
      ['attribute', ['disabled'], false, true],
      ['property', ['form', 'required'], false, true],
    ],
  ],
  ['wa-split-panel', [['attribute', ['primary', 'snap'], false, true]]],
  [
    'wa-switch',
    [
      ['attribute', ['disabled'], false, true],
      ['property', ['form'], false, true],
    ],
  ],
  [
    'wa-tab-group',
    [
      [
        'attribute',
        ['activation', 'placement', 'without-scroll-controls'],
        false,
        true,
      ],
    ],
  ],
  // The published lr-lightbox contract never reflected without-counter; reflecting it now would
  // change the serialized DOM of existing pages, so the upstream mirror stays a property only.
  ['wa-lightbox', [['attribute', ['without-counter'], true, false]]],
  ['wa-tag', [['attribute', ['with-remove'], false, true]]],
  [
    'wa-tag-input',
    [
      // The published lr-token-input contract never reflected allow-duplicates.
      ['attribute', ['allow-duplicates'], true, false],
      ['attribute', ['disabled', 'with-clear'], false, true],
      ['property', ['form'], false, true],
    ],
  ],
  [
    'wa-textarea',
    [
      ['attribute', ['disabled'], false, true],
      ['property', ['form'], false, true],
    ],
  ],
  [
    'wa-time-input',
    [
      ['attribute', ['disabled', 'step'], false, true],
      ['property', ['form'], false, true],
    ],
  ],
  ['wa-tooltip', [['attribute', ['for', 'placement'], false, true]]],
]);

// The target-side records added for file-input and QR are centralized component-metadata policy.
// Other upstream-only compatibility notices remain explicit comparison reviews until the target
// adopts the same removal policy; generic "part named after the component" prose intentionally
// has no guessed replacement. Shoelace does not deprecate QR aliases, so its target additions are
// recorded separately from Web Awesome. Web Awesome's generic "part named after the component"
// prose intentionally does not guess a replacement, so the QR base-part replacement remains an
// exact reviewed equivalence even though both sides describe the same migration.
const REVIEWED_DEPRECATION_EQUIVALENCE_GROUPS = new Map([
  ['sl-qr-code', []],
  [
    'wa-qr-code',
    [
      ['parts', ['base'], true, null, false, null],
      ['attributes', ['background'], true, 'background', false, null],
      ['attributes', ['fill'], true, 'color', false, null],
      ['properties', ['background'], true, 'background', false, null],
      ['properties', ['fill'], true, 'color', false, null],
    ],
  ],
  ...[
    'wa-badge',
    'wa-breadcrumb',
    'wa-button',
    'wa-button-group',
    'wa-carousel',
    'wa-checkbox',
    'wa-comparison',
    'wa-details',
    'wa-dropdown',
    'wa-known-date',
    'wa-page',
    'wa-pagination',
    'wa-progress-bar',
    'wa-progress-ring',
    'wa-rating',
    'wa-spinner',
    'wa-switch',
    'wa-tab',
    'wa-tab-panel',
    'wa-tree',
  ].map((tag) => [tag, [['parts', ['base'], true, null, false, null]]]),
  // Exported parts upstream deprecated in favor of component-named exports; the target keeps
  // them undeprecated beside the replacement where it publishes one.
  ...[
    ['wa-color-picker', ['base', 'eyedropper-button__base', 'format-button__base']],
    ['wa-dialog', ['close-button__base']],
    ['wa-drawer', ['close-button__base']],
    ['wa-slider', ['tooltip__base']],
    ['wa-tab-group', ['base', 'scroll-button__base']],
    ['wa-tag', ['base', 'remove-button__base']],
    ['wa-toast-item', ['progress-ring__base']],
    ['wa-tooltip', ['base', 'base__arrow', 'base__popup']],
    ['wa-tree-item', ['base', 'checkbox__base', 'spinner__base']],
  ].map(([tag, parts]) => [tag, [['parts', parts, true, null, false, null]]]),
  ['wa-accordion-item', [['parts', ['base'], true, null, false, null]]],
  [
    'wa-file-input',
    [
      ['parts', ['base'], true, 'file-input', false, null],
      ['parts', ['label'], true, 'form-control-label', false, null],
      ['parts', ['remove-button__base'], true, null, false, null],
    ],
  ],
  ['wa-sparkline', [['parts', ['base'], true, 'sparkline', false, null]]],
  ['wa-video-playlist', [['parts', ['base'], true, 'video-playlist', false, null]]],
  ...['wa-input', 'wa-number-input', 'wa-textarea', 'wa-time-input'].map(
    (tag) => [
      tag,
      [
        ['parts', ['base'], true, null, false, null],
        ['parts', ['label'], true, 'form-control-label', false, null],
      ],
    ]
  ),
  [
    'wa-combobox',
    [
      ['parts', ['label'], true, 'form-control-label', false, null],
      ['parts', ['tag__remove-button__base'], true, null, false, null],
    ],
  ],
  [
    'wa-select',
    [
      ['parts', ['label'], true, 'form-control-label', false, null],
      ['parts', ['tag__remove-button__base'], true, null, false, null],
    ],
  ],
  [
    'wa-tag-input',
    [['parts', ['tag__remove-button__base'], true, null, false, null]],
  ],
  [
    'wa-known-date',
    [
      ['parts', ['base'], true, null, false, null],
      ['parts', ['label'], true, 'form-control-label', false, null],
    ],
  ],
  ['wa-video', [['parts', ['base'], true, 'video-wrapper', false, null]]],
  [
    'wa-date-input',
    [
      ['parts', ['base'], true, 'date-input', false, null],
      ['parts', ['label'], true, 'form-control-label', false, null],
      ['parts', ['date-picker__base'], true, null, false, null],
    ],
  ],
  ['wa-date-picker', [['parts', ['base'], true, 'date-picker', false, null]]],
]);

// These are public-surface comparison normalizations, not executable source rewrites. The default
// pairs are semantic aliases/absence representations, and Shoelace's `get-tag` is an analyzer-
// inferred attribute for the documented property-only getTag callback. They affect comparison
// only and are never executable codemod rewrites.
const REVIEWED_MAPPING_NORMALIZATIONS = new Map([
  [
    'sl-copy-button',
    {
      derivedDefaultEquivalences: [
        { memberKind: 'attribute', member: 'copy-label', upstream: '', target: 'localized copy label' },
        { memberKind: 'attribute', member: 'success-label', upstream: '', target: 'localized success label' },
        { memberKind: 'attribute', member: 'error-label', upstream: '', target: 'localized error label' },
        { memberKind: 'property', member: 'copyLabel', upstream: '', target: 'localized copy label' },
        { memberKind: 'property', member: 'successLabel', upstream: '', target: 'localized success label' },
        { memberKind: 'property', member: 'errorLabel', upstream: '', target: 'localized error label' },
      ],
    },
  ],
  [
    'sl-button',
    {
      defaultEquivalences: [
        reviewedDefaultEquivalence('href', '', 'undefined'),
        reviewedDefaultEquivalence('size', 'medium', 'm'),
        reviewedDefaultEquivalence('variant', 'default', 'neutral'),
      ],
      derivedDefaultEquivalences: [
        {
          memberKind: 'attribute',
          member: 'rel',
          upstream: 'noreferrer noopener',
          target: 'noopener noreferrer',
        },
      ],
    },
  ],
  [
    'sl-checkbox',
    {
      defaultEquivalences: [
        reviewedDefaultEquivalence('form', '', null),
        reviewedDefaultEquivalence('size', 'medium', 'm'),
      ],
    },
  ],
  [
    'sl-color-picker',
    {
      defaultEquivalences: [
        reviewedDefaultEquivalence('form', '', null),
        reviewedDefaultEquivalence('size', 'medium', 'm'),
      ],
      unknownMethodReturnTypes: [
        { method: 'blur' },
        { method: 'checkValidity' },
        { method: 'focus' },
        { method: 'getFormattedValue' },
        { method: 'reportValidity' },
        { method: 'setCustomValidity' },
      ],
    },
  ],
  [
    'sl-dialog',
    {
      defaultEquivalences: [
        reviewedPropertyDefaultEquivalence(
          'modal',
          'new Modal(this)',
          LYRA_MODAL_CONTROLLER_DEFAULT
        ),
      ],
    },
  ],
  [
    'sl-drawer',
    {
      defaultEquivalences: [
        reviewedPropertyDefaultEquivalence(
          'modal',
          'new Modal(this)',
          LYRA_MODAL_CONTROLLER_DEFAULT
        ),
      ],
    },
  ],
  [
    'sl-input',
    {
      defaultEquivalences: [
        reviewedDefaultEquivalence('form', '', null),
        reviewedDefaultEquivalence('size', 'medium', 'm'),
      ],
    },
  ],
  [
    'sl-radio',
    {
      defaultEquivalences: [reviewedDefaultEquivalence('size', 'medium', 'm')],
    },
  ],
  [
    'sl-radio-button',
    {
      defaultEquivalences: [reviewedDefaultEquivalence('size', 'medium', 'm')],
    },
  ],
  [
    'sl-radio-group',
    {
      defaultEquivalences: [
        reviewedDefaultEquivalence('form', '', null),
        reviewedDefaultEquivalence('size', 'medium', 'm'),
      ],
    },
  ],
  [
    'sl-popup',
    {
      inferredAttributeSuppressions: [
        {
          attribute: 'autoSizeBoundary',
          property: 'autoSizeBoundary',
          explicit: true,
        },
        { attribute: 'flipBoundary', property: 'flipBoundary', explicit: true },
        {
          attribute: 'shiftBoundary',
          property: 'shiftBoundary',
          explicit: true,
        },
      ],
    },
  ],
  [
    'sl-range',
    {
      defaultEquivalences: [
        reviewedDefaultEquivalence('form', '', null),
        reviewedDefaultEquivalence('name', '', null),
      ],
    },
  ],
  [
    'sl-rating',
    {
      inferredAttributeSuppressions: [
        { attribute: 'getSymbol', property: 'getSymbol', explicit: true },
      ],
    },
  ],
  [
    'sl-select',
    {
      defaultEquivalences: [
        reviewedDefaultEquivalence('form', '', null),
        reviewedDefaultEquivalence('size', 'medium', 'm'),
      ],
      inferredAttributeSuppressions: [
        { attribute: 'getTag', property: 'getTag', explicit: true },
      ],
    },
  ],
  [
    'sl-switch',
    {
      defaultEquivalences: [
        reviewedDefaultEquivalence('form', '', null),
        reviewedDefaultEquivalence('size', 'medium', 'm'),
      ],
    },
  ],
  [
    'sl-tag',
    {
      defaultEquivalences: [reviewedDefaultEquivalence('size', 'medium', 'm')],
    },
  ],
  [
    'sl-textarea',
    {
      defaultEquivalences: [
        reviewedDefaultEquivalence('form', '', null),
        reviewedDefaultEquivalence('size', 'medium', 'm'),
      ],
    },
  ],
  [
    'wa-button',
    { defaultEquivalences: [reviewedDefaultEquivalence('name', null, '')] },
  ],
  [
    'wa-checkbox',
    { defaultEquivalences: [reviewedDefaultEquivalence('name', null, '')] },
  ],
  [
    'wa-color-picker',
    { defaultEquivalences: [reviewedDefaultEquivalence('name', null, '')] },
  ],
  [
    'wa-combobox',
    {
      // `wa-invalid` is `preventDefault()`-able on `<lr-combobox>` because vetoing it also cancels
      // the native `invalid` event behind it, which is what suppresses the browser's own validation
      // bubble. `lr-show` is cancelable on every path. `lr-hide` is cancelable while connected, but
      // the disconnection cleanup path is not because the already-removed popup cannot stay open.
      cancelabilityEquivalences: [
        reviewedCancelabilityEquivalence('wa-hide', 'never', 'conditional'),
        reviewedCancelabilityEquivalence('wa-invalid', 'never', 'always'),
        reviewedCancelabilityEquivalence('wa-show', 'never', 'always'),
      ],
      // The typing debounce keeps Lyra's established 200ms default (the `source-delay` it aliases)
      // rather than upstream's 250ms; `filter-debounce="250"` restores the upstream timing.
      defaultEquivalences: [
        reviewedDefaultEquivalence('filter-debounce', 250, 200),
        reviewedPropertyDefaultEquivalence('filterDebounce', 250, 200),
      ],
    },
  ],
  [
    'wa-copy-button',
    {
      derivedDefaultEquivalences: [
        { memberKind: 'attribute', member: 'copy-label', upstream: '', target: 'localized copy label' },
        { memberKind: 'attribute', member: 'success-label', upstream: '', target: 'localized success label' },
        { memberKind: 'attribute', member: 'error-label', upstream: '', target: 'localized error label' },
        { memberKind: 'property', member: 'copyLabel', upstream: '', target: 'localized copy label' },
        { memberKind: 'property', member: 'successLabel', upstream: '', target: 'localized success label' },
        { memberKind: 'property', member: 'errorLabel', upstream: '', target: 'localized error label' },
      ],
    },
  ],
  [
    'wa-date-input',
    {
      cancelabilityEquivalences: [
        reviewedCancelabilityEquivalence('wa-invalid', 'never', 'always'),
      ],
    },
  ],
  [
    'wa-data-grid',
    {
      methodParameterTypeEquivalences: [
        // `DataGridPinSide` is `'left' | 'right' | 'start' | 'end' | false` -- a strict SUPERSET of
        // upstream's `'left' | 'right' | false`. `'start'`/`'end'` are additive spelling aliases for
        // the two directions `'left'`/`'right'` already name (the pinning CSS is logical, so both
        // spellings mirror identically under `dir="rtl"`), so every call a `wa-data-grid` consumer
        // can write today remains valid verbatim after the prefix substitution. Reviewed as
        // parameter widening, which is safe for callers; a narrowing would not be.
        reviewedMethodParameterTypeEquivalence(
          'pinColumn',
          'side',
          "'left' | 'right' | false",
          'DataGridPinSide'
        ),
        reviewedMethodParameterTypeEquivalence(
          'copySelectedRows',
          'options',
          DATA_GRID_OPTION_TYPE,
          'DataGridCopyOptions'
        ),
        reviewedMethodParameterTypeEquivalence(
          'exportDataAsCsv',
          'options',
          DATA_GRID_CSV_OPTION_TYPE,
          'DataGridExportOptions'
        ),
        reviewedMethodParameterTypeEquivalence(
          'getDataAsCsv',
          'options',
          DATA_GRID_GET_CSV_OPTION_TYPE,
          'DataGridCsvOptions'
        ),
        reviewedMethodParameterTypeEquivalence(
          'scrollToIndex',
          'options',
          DATA_GRID_SCROLL_OPTION_TYPE,
          'DataGridScrollOptions'
        ),
      ],
    },
  ],
  [
    'wa-dialog',
    {
      cancelabilityPathAdditions: [
        reviewedCancelabilityPathAddition(
          'wa-hide',
          'an open dialog removed from the document, where the close has already happened and no ' +
            'veto could undo it; every dismissal path the upstream tag documents stays cancelable'
        ),
      ],
    },
  ],
  [
    'wa-file-input',
    {
      derivedDefaultEquivalences: [
        {
          memberKind: 'attribute',
          member: 'label',
          upstream: '',
          target: 'unset: no form-control label, rendered identically to the empty upstream default',
        },
        {
          memberKind: 'property',
          member: 'label',
          upstream: '',
          target: 'unset: no form-control label, rendered identically to the empty upstream default',
        },
      ],
      cancelabilityEquivalences: [
        reviewedCancelabilityEquivalence('wa-invalid', 'never', 'always'),
      ],
    },
  ],
  [
    'wa-lightbox',
    {
      cancelabilityPathAdditions: [
        reviewedCancelabilityPathAddition(
          'wa-hide',
          'an open lightbox removed from the document, where the close has already happened and no ' +
            'veto could undo it; every dismissal path the upstream tag documents stays cancelable'
        ),
      ],
    },
  ],
  [
    'wa-input',
    { defaultEquivalences: [reviewedDefaultEquivalence('name', null, '')] },
  ],
  [
    'wa-number-input',
    { defaultEquivalences: [reviewedDefaultEquivalence('name', null, '')] },
  ],
  [
    'wa-otp-input',
    { defaultEquivalences: [reviewedDefaultEquivalence('name', null, '')] },
  ],
  [
    'wa-page',
    {
      // Unset `disable-sticky` is absence (`null`) on both; the 32.0.0-published attribute
      // record carries no default and adding one is a breaking manifest change.
      derivedDefaultEquivalences: [
        { memberKind: 'attribute', member: 'disable-sticky', upstream: null, target: 'absent attribute' },
      ],
    },
  ],
  [
    'wa-popover',
    {
      defaultEquivalences: [reviewedDefaultEquivalence('for', null, '')],
    },
  ],
  [
    'wa-popup',
    {
      inferredAttributeSuppressions: [
        {
          attribute: 'autoSizeBoundary',
          property: 'autoSizeBoundary',
          explicit: true,
        },
        { attribute: 'flipBoundary', property: 'flipBoundary', explicit: true },
        {
          attribute: 'shiftBoundary',
          property: 'shiftBoundary',
          explicit: true,
        },
      ],
    },
  ],
  [
    'wa-number-ticker',
    {
      defaultEquivalences: [
        reviewedDefaultEquivalence(
          'easing',
          'DEFAULT_EASING',
          'cubic-bezier(0.16, 1, 0.3, 1)'
        ),
      ],
    },
  ],
  [
    'wa-radio',
    { defaultEquivalences: [reviewedDefaultEquivalence('name', null, '')] },
  ],
  [
    'wa-stepper',
    {
      derivedDefaultEquivalences: [
        {
          memberKind: 'attribute',
          member: 'label',
          upstream: '',
          target: 'unnamed step list',
        },
      ],
    },
  ],
  [
    'wa-radio-group',
    { defaultEquivalences: [reviewedDefaultEquivalence('name', null, '')] },
  ],
  [
    'wa-rating',
    {
      defaultEquivalences: [reviewedDefaultEquivalence('name', null, '')],
      inferredAttributeSuppressions: [
        { attribute: 'getSymbol', property: 'getSymbol', explicit: true },
      ],
    },
  ],
  [
    'wa-switch',
    { defaultEquivalences: [reviewedDefaultEquivalence('name', null, '')] },
  ],
  [
    // The published lr-token-input manifest documents these runtime defaults only in prose; adding
    // manifest defaults would change the published contract, and the runtime values already match.
    'wa-tag-input',
    {
      derivedDefaultEquivalences: [
        { memberKind: 'attribute', member: 'custom-error', upstream: null, target: 'null (no custom error)' },
        { memberKind: 'attribute', member: 'disabled', upstream: false, target: 'false (boolean attribute absent)' },
        { memberKind: 'attribute', member: 'name', upstream: null, target: 'empty name (unnamed control)' },
        { memberKind: 'attribute', member: 'readonly', upstream: false, target: 'false (boolean attribute absent)' },
        { memberKind: 'attribute', member: 'required', upstream: false, target: 'false (boolean attribute absent)' },
      ],
    },
  ],
  [
    'wa-textarea',
    { defaultEquivalences: [reviewedDefaultEquivalence('name', null, '')] },
  ],
  [
    'wa-tooltip',
    { defaultEquivalences: [reviewedDefaultEquivalence('for', null, '')] },
  ],
]);

// Reviewed event-semantics differences: a mapped event whose name and payload type match but whose
// trigger set differs. The comparison only sees names and types, so each difference is recorded
// here with its reason and surfaced as a migration note on the mapping.
export const REVIEWED_EVENT_SEMANTICS_DIFFERENCES = new Map([
  [
    'wa-code-highlighter',
    'wa-error, mapped to lr-error, fires when no grammar exists for the language. lr-error keeps its established meaning, a clipboard-write failure, so a missing grammar is reported through :state(error) and an lr-load whose detail.highlighted is false; migrated wa-error listeners that handle a missing grammar should listen for that lr-load instead.',
  ],
]);

export function reviewedMappingNormalizations(upstreamTag) {
  const normalizations = normalizedNormalizations(
    REVIEWED_MAPPING_NORMALIZATIONS.get(upstreamTag)
  );
  normalizations.typeEquivalences.push(
    ...reviewedTypeEquivalences(upstreamTag)
  );
  normalizations.attributePropertyEquivalences.push(
    ...(
      REVIEWED_ATTRIBUTE_PROPERTY_EQUIVALENCE_GROUPS.get(upstreamTag) ?? []
    ).map(([attribute, upstream, target]) =>
      reviewedAttributePropertyEquivalence(attribute, upstream, target)
    )
  );
  normalizations.reflectionEquivalences.push(
    ...(REVIEWED_REFLECTION_EQUIVALENCE_GROUPS.get(upstreamTag) ?? []).flatMap(
      ([memberKind, members, upstream, target]) =>
        members.map((member) =>
          reviewedReflectionEquivalence(memberKind, member, upstream, target)
        )
    )
  );
  appendReviewedCssDefaults(upstreamTag, normalizations.cssDefaultEquivalences);
  normalizations.deprecationEquivalences.push(
    ...(REVIEWED_DEPRECATION_EQUIVALENCE_GROUPS.get(upstreamTag) ?? []).flatMap(
      ([
        section,
        members,
        upstreamDeprecated,
        upstreamReplacement,
        targetDeprecated,
        targetReplacement,
      ]) =>
        members.map((member) =>
          reviewedDeprecationEquivalence(
            section,
            member,
            upstreamDeprecated,
            upstreamReplacement,
            targetDeprecated,
            targetReplacement
          )
        )
    )
  );
  return normalizations;
}

export function hasReviewedMappingNormalizations(upstreamTag) {
  return (
    REVIEWED_MAPPING_NORMALIZATIONS.has(upstreamTag) ||
    REVIEWED_ATTRIBUTE_PROPERTY_EQUIVALENCE_GROUPS.has(upstreamTag) ||
    REVIEWED_REFLECTION_EQUIVALENCE_GROUPS.has(upstreamTag) ||
    hasReviewedCssDefaults(upstreamTag) ||
    REVIEWED_DEPRECATION_EQUIVALENCE_GROUPS.has(upstreamTag)
  );
}

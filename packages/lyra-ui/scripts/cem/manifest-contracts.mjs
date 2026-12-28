// Explicit defaults cover backing fields and constants the CEM analyzer cannot resolve.
export const ACCESSOR_RUNTIME_CONTRACTS = new Map([
  ...['lr-country-picker', 'lr-currency-picker', 'lr-locale-picker', 'lr-time-zone-picker', 'lr-unit-picker'].map((tag) => [
    tag,
    { autocorrect: { default: 'true', attribute: 'autocorrect' } },
  ]),
  [
    'lr-avatar',
    {
      image: { default: "''", attribute: 'image' },
    },
  ],
  [
    'lr-button',
    {
      disabled: { default: 'false', attribute: 'disabled' },
      href: { default: 'undefined', attribute: 'href' },
      name: { default: "''", attribute: 'name' },
      variant: { default: "'neutral'", attribute: 'variant' },
    },
  ],
  [
    'lr-callout',
    {
      size: { default: "'m'", attribute: 'size' },
      variant: { default: "'brand'", attribute: 'variant' },
    },
  ],
  [
    'lr-breadcrumb-item',
    {
      href: { default: "''", attribute: 'href' },
    },
  ],
  [
    'lr-checkbox',
    {
      checked: { default: 'false', attribute: 'checked' },
      defaultChecked: {
        default: 'false',
        attribute: 'checked',
        reflects: true,
      },
      customError: { default: 'null', attribute: 'custom-error' },
      disabled: { default: 'false', attribute: 'disabled' },
      form: {
        default: 'null',
        attribute: 'form',
        createAttribute: true,
        reflects: true,
      },
      indeterminate: { default: 'false', attribute: 'indeterminate' },
      name: { default: "''", attribute: 'name' },
      required: { default: 'false', attribute: 'required' },
    },
  ],
  [
    'lr-checkbox-group',
    {
      required: { default: 'false', attribute: 'required' },
    },
  ],
  [
    'lr-color-picker',
    {
      form: { default: 'null', attribute: 'form' },
      open: { default: 'false', attribute: 'open' },
    },
  ],
  [
    'lr-combobox',
    {
      autocorrect: { default: 'true', attribute: 'autocorrect' },
      disabled: { default: 'false', attribute: 'disabled' },
      inputValue: { default: "''" },
      maxOptionsVisible: { default: '3', attribute: 'max-options-visible' },
      multiple: { default: 'false', attribute: 'multiple' },
      name: { default: "''", attribute: 'name' },
      open: { default: 'false', attribute: 'open' },
      required: { default: 'false', attribute: 'required' },
    },
  ],
  [
    'lr-copy-button',
    {
      feedbackDuration: { default: '1000', attribute: 'feedback-duration' },
    },
  ],
  [
    'lr-date-input',
    {
      disableFuture: { default: 'false', attribute: 'disable-future' },
      disablePast: { default: 'false', attribute: 'disable-past' },
      max: { default: "''", attribute: 'max' },
      min: { default: "''", attribute: 'min' },
      mode: { default: "'single'", attribute: 'mode' },
      open: { default: 'false', attribute: 'open' },
      readonly: { default: 'false', attribute: 'readonly' },
    },
  ],
  [
    'lr-details',
    {
      open: { default: 'false', attribute: 'open' },
    },
  ],
  [
    'lr-dropdown',
    {
      disabled: { default: 'false', attribute: 'disabled' },
      distance: { default: '0', attribute: 'distance' },
      placement: { default: "'bottom-start'", attribute: 'placement' },
      popupRole: { default: "'menu'", attribute: 'popup-role' },
      sync: { default: 'undefined', attribute: 'sync' },
    },
  ],
  [
    'lr-dropdown-item',
    {
      submenuOpen: {
        default: 'false',
        attribute: 'submenu-open',
        reflects: true,
      },
    },
  ],
  [
    'lr-file-input',
    {
      disabled: { default: 'false', attribute: 'disabled' },
      // Its setter only ignores assignments, so that a spread binding cannot throw.
      dragging: { default: 'false', readonly: true },
      files: { default: '[]' },
      name: { default: 'null', attribute: 'name' },
      required: { default: 'false', attribute: 'required' },
    },
  ],
  [
    'lr-icon',
    {
      name: { default: "''", attribute: 'name' },
      src: { default: "''", attribute: 'src' },
    },
  ],
  [
    'lr-include',
    {
      mode: { default: "'same-origin'", attribute: 'mode' },
    },
  ],
  [
    'lr-icon-button',
    {
      disabled: { default: 'false', attribute: 'disabled' },
      name: { default: "''", attribute: 'name' },
    },
  ],
  [
    'lr-image-comparer',
    {
      position: { default: '50', attribute: 'position' },
    },
  ],
  [
    'lr-input',
    {
      autocorrect: { default: 'true', attribute: 'autocorrect' },
      type: { default: "'text'", attribute: 'type' },
    },
  ],
  [
    'lr-known-date',
    {
      max: { default: "''", attribute: 'max', reflects: true },
      min: { default: "''", attribute: 'min', reflects: true },
      parts: { default: '{ ...EMPTY_PARTS }' },
      readonly: { default: 'false', attribute: 'readonly', reflects: true },
    },
  ],
  [
    'lr-otp-input',
    {
      length: { default: '6', attribute: 'length' },
    },
  ],
  [
    'lr-number-input',
    {
      inputMode: { default: "'numeric'", attribute: 'inputmode' },
      step: { default: '1', attribute: 'step' },
      type: { default: "'number'" },
    },
  ],
  [
    'lr-pagination',
    {
      format: { default: "'standard'", attribute: 'format' },
    },
  ],
  [
    'lr-popover',
    {
      for: { default: "''", attribute: 'for' },
    },
  ],
  [
    'lr-qr-code',
    {
      errorCorrection: { default: "'H'", attribute: 'error-correction' },
      radius: { default: '0', attribute: 'radius' },
      size: { default: '128', attribute: 'size' },
    },
  ],
  [
    'lr-random-content',
    {
      mode: { default: "'unique'", attribute: 'mode' },
    },
  ],
  [
    'lr-radio',
    {
      checked: { default: 'false', attribute: 'checked' },
      customError: { default: 'null', attribute: 'custom-error' },
      disabled: { default: 'false', attribute: 'disabled' },
      name: { default: "''", attribute: 'name' },
      required: { default: 'false', attribute: 'required' },
    },
  ],
  [
    'lr-radio-button',
    {
      checked: { default: 'false', attribute: 'checked' },
      customError: { default: 'null', attribute: 'custom-error' },
      disabled: { default: 'false', attribute: 'disabled' },
      name: { default: "''", attribute: 'name' },
      required: { default: 'false', attribute: 'required' },
    },
  ],
  [
    'lr-radio-group',
    {
      customError: { default: 'null', attribute: 'custom-error' },
      defaultValue: { default: "''", attribute: 'value', reflects: true },
      disabled: { default: 'false', attribute: 'disabled' },
      form: { default: 'null', attribute: 'form', reflects: true },
      name: { default: "''", attribute: 'name' },
      required: { default: 'false', attribute: 'required' },
      value: { default: "''", attribute: 'value' },
    },
  ],
  [
    'lr-rating',
    {
      customError: { default: 'null', attribute: 'custom-error' },
      disabled: { default: 'false', attribute: 'disabled' },
      max: { default: '5', attribute: 'max' },
      name: { default: "''", attribute: 'name' },
      required: { default: 'false', attribute: 'required' },
      value: { default: '0', attribute: 'value' },
    },
  ],
  [
    'lr-select',
    {
      form: { default: 'null', attribute: 'form', reflects: true },
      open: { default: 'false', attribute: 'open' },
      selectedOptions: { default: '[]', readonly: false },
      value: { default: "''", attribute: 'value' },
    },
  ],
  [
    'lr-slider',
    {
      form: {
        default: 'null',
        attribute: 'form',
        createAttribute: true,
        reflects: true,
      },
      name: { default: 'null', attribute: 'name' },
    },
  ],
  [
    'lr-split-panel',
    {
      snap: { default: "''", attribute: 'snap' },
    },
  ],
  [
    'lr-switch',
    {
      checked: { default: 'false', attribute: 'checked' },
      defaultChecked: {
        default: 'false',
        attribute: 'checked',
        reflects: true,
      },
      customError: { default: 'null', attribute: 'custom-error' },
      disabled: { default: 'false', attribute: 'disabled' },
      form: {
        default: 'null',
        attribute: 'form',
        createAttribute: true,
        reflects: true,
      },
      name: { default: "''", attribute: 'name' },
      required: { default: 'false', attribute: 'required' },
    },
  ],
  [
    'lr-tag',
    {
      removable: { default: 'false', attribute: 'removable', reflects: true },
      withRemove: {
        default: 'false',
        attribute: 'with-remove',
        reflects: true,
      },
    },
  ],
  [
    'lr-textarea',
    {
      autocorrect: { default: 'true', attribute: 'autocorrect' },
    },
  ],
  [
    'lr-toggle',
    {
      appearance: { default: "'plain'", attribute: 'appearance' },
      pressed: { default: 'false', attribute: 'pressed' },
      size: { default: "'m'", attribute: 'size' },
      variant: { default: "'neutral'", attribute: 'variant' },
    },
  ],
  [
    'lr-toggle-group',
    {
      disabled: { default: 'false', attribute: 'disabled' },
      orientation: { default: "'horizontal'", attribute: 'orientation' },
      selectionMode: { default: "'multiple'", attribute: 'selection-mode' },
    },
  ],
  [
    'lr-tooltip',
    {
      for: { default: "''", attribute: 'for' },
    },
  ],
  [
    'lr-chart-3d',
    {
      selectedKey: { default: "''", attribute: 'selected-key', reflects: true },
      selectedId: { default: "''", attribute: 'selected-id' },
    },
  ],
  [
    'lr-commit-card',
    {
      filesExpanded: { default: 'false', attribute: 'files-expanded', reflects: true },
    },
  ],
  [
    'lr-context-meter',
    {
      selectedIndices: { default: '[]' },
    },
  ],
  [
    'lr-map',
    {
      legendOpen: { default: 'true', attribute: 'legend-open', reflects: true },
      pickMode: { default: 'false', attribute: 'pick-mode' },
    },
  ],
  [
    'lr-markdown',
    {
      content: { default: "''", attribute: 'content' },
    },
  ],
  [
    'lr-rubric-form',
    {
      defaultValue: { default: '{}' },
    },
  ],
  ...['lr-token-input', 'lr-transfer-list'].map((tag) => [
    tag,
    { defaultValue: { default: '[]', attribute: 'value' } },
  ]),
  [
    'lr-tool-result-view',
    {
      status: { default: "'success'", attribute: 'status', reflects: true },
    },
  ],
  [
    'lr-tour',
    {
      activeIndex: { default: '0', attribute: 'active-index', reflects: true },
    },
  ],
]);

// CEM has one type for both accessors. Use the wider setter type to expose migration aliases.
export const ACCESSOR_WRITE_TYPE_CONTRACTS = new Map([
  [
    'lr-avatar-group',
    {
      max: { readType: 'number | undefined', writeType: 'number | null | undefined' },
    },
  ],
  [
    'lr-breadcrumb-item',
    {
      href: {
        readType: 'string',
        writeType: 'string | undefined',
      },
    },
  ],
  [
    'lr-country-picker',
    {
      countries: {
        readType: 'LyraCountryCatalog | undefined',
        writeType: 'LyraCountryCatalog | null | undefined',
        attribute: false,
      },
      defaultValue: { readType: 'string', writeType: 'string | null' },
    },
  ],
  [
    'lr-currency-picker',
    {
      currencies: {
        readType: 'LyraCurrencyCatalog | undefined',
        writeType: 'LyraCurrencyCatalog | null | undefined',
        attribute: false,
      },
    },
  ],
  [
    'lr-document-viewer',
    {
      payload: {
        readType: 'LyraDocumentRendererPayload | undefined',
        writeType: 'LyraDocumentRendererPayload | LyraDocumentRendererPayloadInput | undefined',
        attribute: false,
      },
    },
  ],
  [
    'lr-heatmap',
    {
      cellSize: { readType: 'number', writeType: 'number | null | undefined' },
      rowHeight: { readType: 'number | undefined', writeType: 'number | null | undefined' },
    },
  ],
  [
    'lr-image-editor',
    {
      cropBox: { readType: 'boolean', writeType: 'boolean | undefined' },
    },
  ],
  [
    'lr-model-viewer',
    {
      camera: {
        readType: 'LyraModelCamera | undefined',
        writeType: 'LyraModelCamera | null | undefined',
        attribute: false,
      },
    },
  ],
  [
    'lr-icon',
    {
      name: {
        readType: 'string',
        writeType: 'string | undefined',
      },
      src: {
        readType: 'string',
        writeType: 'string | undefined',
      },
    },
  ],
  [
    'lr-icon-button',
    {
      name: {
        readType: 'string',
        writeType: 'string | undefined',
      },
    },
  ],
  [
    'lr-filter-bar',
    {
      filters: {
        readType: 'readonly LyraFilterBarFilterDefinition[]',
        writeType:
          'readonly LyraFilterBarFilterDefinition[] | null | undefined',
        attribute: false,
      },
      value: {
        readType: 'LyraFilterBarValue',
        writeType: 'LyraFilterBarValue | null | undefined',
        attribute: false,
      },
    },
  ],
  [
    'lr-input',
    {
      autocorrect: {
        readType: 'boolean',
        writeType: "boolean | 'off' | 'on'",
      },
    },
  ],
  [
    'lr-split-panel',
    {
      snap: {
        readType: 'string | LyraSplitPanelSnapFunction',
        writeType: 'string | LyraSplitPanelSnapFunction | undefined',
      },
    },
  ],
  [
    'lr-textarea',
    {
      autocorrect: {
        readType: 'boolean',
        writeType: 'boolean | string',
      },
    },
  ],
  [
    'lr-time-zone-picker',
    {
      timeZones: {
        readType: 'LyraTimeZoneCatalog | undefined',
        writeType: 'LyraTimeZoneCatalog | null | undefined',
        attribute: false,
      },
      defaultValue: { readType: 'string', writeType: 'string | null' },
    },
  ],
  [
    'lr-unit-picker',
    {
      units: {
        readType: 'LyraUnitCatalog | undefined',
        writeType: 'LyraUnitCatalog | null | undefined',
        attribute: false,
      },
      defaultValue: { readType: 'string', writeType: 'string | null' },
    },
  ],
]);

// Restore inherited fields and alias events that CEM drops. Check each against its declaring class.
export const INHERITED_PUBLIC_MEMBER_CONTRACTS = new Map([
  [
    'lr-archive-viewer',
    { sourceClass: 'LyraElement', members: ['locale', 'strings'] },
  ],
  ['lr-drawer', { sourceTag: 'lr-dialog', members: ['modal'] }],
  [
    'lr-tag',
    {
      sourceTag: 'lr-badge',
      members: ['size', 'variant'],
      memberTypes: { variant: 'TagVariant' },
    },
  ],
  // The analyzer keeps the type of the base class for a property that a subclass narrows.
  [
    'lr-native-time-input',
    {
      sourceTag: 'lr-input',
      members: ['min', 'max'],
      memberTypes: { min: 'string | undefined', max: 'string | undefined' },
    },
  ],
]);

/** Follow abstract bases too. They can apply document-anchor mixins outside the registered class. */
export function documentAnchorTargetClassNames(sources) {
  const inheritance = [];
  const classPattern =
    /\b(?:export\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)\s+extends\s+([A-Za-z_$][\w$]*)/gu;
  const composedBasePattern =
    /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(DocumentAnchorTarget|DocumentAnchorTargetBase|TextViewerTarget)\s*\(/gu;
  for (const source of sources) {
    for (const match of source.matchAll(classPattern)) {
      inheritance.push([match[1], match[2]]);
    }
    for (const match of source.matchAll(composedBasePattern)) {
      inheritance.push([match[1], match[2]]);
    }
  }

  const adopters = new Set();
  let changed = true;
  while (changed) {
    changed = false;
    for (const [derived, base] of inheritance) {
      if (
        base !== 'DocumentAnchorTarget' &&
        base !== 'DocumentAnchorTargetBase' &&
        base !== 'TextViewerTarget' &&
        !adopters.has(base)
      ) {
        continue;
      }
      if (adopters.has(derived)) continue;
      adopters.add(derived);
      changed = true;
    }
  }
  return adopters;
}

/** Every concrete element that adopts the source-only `DocumentAnchorTarget` mixin, directly or
 * through the source-only `TextViewerTarget` mixin. */
export const DOCUMENT_ANCHOR_TARGET_TAGS = Object.freeze([
  'lr-archive-viewer',
  'lr-av-player',
  'lr-calendar-viewer',
  'lr-contact-viewer',
  'lr-csv-viewer',
  'lr-dataset-viewer',
  'lr-diff-view',
  'lr-docx-viewer',
  'lr-ebook-viewer',
  'lr-email-viewer',
  'lr-geojson-viewer',
  'lr-html-viewer',
  'lr-image-viewer',
  'lr-include',
  'lr-markdown',
  'lr-markdown-core',
  'lr-notebook-viewer',
  'lr-pdf-viewer',
  'lr-pptx-viewer',
  'lr-spreadsheet-viewer',
  'lr-svg-viewer',
  'lr-xml-viewer',
]);

// Share the mixin contract with source checks without registering the mixin as an element.
export const DOCUMENT_ANCHOR_TARGET_CONTRACT = Object.freeze({
  fields: Object.freeze({
    highlights: Object.freeze({
      type: 'LyraHighlight[]',
      default: '[]',
      description:
        'Highlights rendered by the document target. Reassign after mutation.',
    }),
    activeHighlightId: Object.freeze({
      type: 'string | null',
      attribute: 'active-highlight-id',
      default: 'null',
      description:
        'Id of the currently active highlight, or null when none is active.',
    }),
    anchor: Object.freeze({
      type: 'LyraAnchor | string | null',
      default: 'null',
      description: 'Anchor or highlight id to resolve and scroll into view.',
    }),
    anchorKinds: Object.freeze({
      type: 'readonly LyraAnchorKind[]',
      default: '[]',
      readonly: true,
      description: 'Anchor kinds supported by this viewer instance.',
    }),
  }),
  methods: Object.freeze({
    scrollToAnchor: Object.freeze({
      parameters: Object.freeze([
        { name: 'target', type: { text: 'LyraAnchor | string' } },
      ]),
      returnType: 'Promise<boolean>',
      description:
        'Resolves an anchor or highlight id, scrolls it into view, and reports whether it was found.',
    }),
  }),
  cssParts: Object.freeze([
    Object.freeze({
      name: 'anchor-live-region',
      description:
        'The aria-hidden, non-live shadow mirror of the latest anchor-jump message.',
    }),
  ]),
});

/** Content attributes deliberately owned without a same-named public JavaScript property. */
export const ATTRIBUTE_ONLY_CONTRACTS = new Map([
  ['lr-app-rail-item', { 'icon-only': { type: 'boolean' } }],
  // The owning rail writes this onto a slotted group exactly as it does onto a slotted item, and
  // the group mirrors it down its own subtree; there is no same-named JavaScript property on
  // either, so both belong here rather than carrying a public reactive field nobody sets.
  ['lr-app-rail-group', { 'icon-only': { type: 'boolean' } }],
  // IDREFs cannot cross shadow roots. Both controls resolve them onto ariaLabelledByElements.
  ['lr-icon-button', { 'aria-labelledby': { type: 'string | null' } }],
  ['lr-toggle', { 'aria-labelledby': { type: 'string | null' } }],
  ['lr-message-parts', { 'aria-label': { type: 'string | null' } }],
]);

/** Private hydration attributes are consumed by Lit and omitted from the public manifest. */
export const INTERNAL_ATTRIBUTE_CONTRACTS = new Map([
  ['lr-multi-split', { 'data-lr-panel-count': { fieldName: 'panelCount' } }],
]);

// Replace CEM's generic parameter with the concrete default before applying subclass refinements.
export const CONCRETE_GENERIC_MEMBER_CONTRACTS = new Map([
  ['lr-badge', { variant: { genericType: 'Variant', type: 'BadgeVariant' } }],
]);

// CEM misses LyraElement<TEventMap>. Merge these native events with source schemas at link time.
export const EVENT_RUNTIME_CONTRACTS = new Map([
  ['lr-checkbox', { change: 'Event' }],
  [
    'lr-color-picker',
    {
      change: 'Event',
      input: 'InputEvent',
      'lr-hide': 'CustomEvent<null>',
      'lr-show': 'CustomEvent<null>',
    },
  ],
  ['lr-drawer', { 'lr-hide': 'CustomEvent<LyraDialogHideDetail>' }],
  ['lr-input', { change: 'Event', input: 'InputEvent' }],
  ['lr-number-input', { change: 'Event', input: 'InputEvent' }],
  ['lr-otp-input', { change: 'Event', input: 'InputEvent' }],
  ['lr-radio-group', { change: 'Event', input: 'Event' }],
  ['lr-select', { change: 'Event', input: 'InputEvent' }],
  [
    'lr-slider',
    {
      blur: 'FocusEvent',
      change: 'Event',
      focus: 'FocusEvent',
      input: 'InputEvent',
    },
  ],
  ['lr-switch', { change: 'Event', input: 'Event' }],
  ['lr-time-input', { change: 'Event', input: 'InputEvent' }],
  ['lr-zoomable-frame', { error: 'Event', load: 'Event' }],
]);

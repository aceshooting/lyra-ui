## Exported TypeScript contracts

These named interfaces and helper signatures are available to typed integrations. They are grouped by capability so the component sections above can stay focused.

- **`components-layout-app-rail-app-rail-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/app-rail/app-rail.class.js`.
  `LyraAppRailModeChangeDetail {
    mode: LyraAppRailMode;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/app-rail/app-rail.class.js`.
  `LyraAppRailPeekChangeDetail {
    peeking: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/app-rail/app-rail.class.js`.
  `LyraAppRailResizeDetail {
    widthPx: number;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/app-rail/app-rail.class.js`.
  `LyraAppRailToggleDetail {
    expanded: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/app-rail/app-rail.class.js`.
  `computeAppRailMode(iconOnlyMatches: boolean, mobileMatches: boolean, preferredMode?: LyraAppRailPreferredMode | null): LyraAppRailMode`

- **`components-layout-app-rail-group-app-rail-group-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/app-rail-group/app-rail-group.class.js`.
  `LyraAppRailGroupToggleDetail {
    expanded: boolean;
  }`

- **`components-layout-app-rail-item-app-rail-item-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/app-rail/app-rail-item.class.js`.
  `LyraAppRailItemToggleDetail {
    expanded: boolean;
  }`

- **`components-layout-command-palette-command-palette-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/command-palette/command-palette.class.js`.
  `LyraCommand {
    commandId: string;
    label: string;
    description?: string;
    group?: string;
    href?: string;
    target?: string;
    rel?: string;
    shortcut?: string;
    keywords?: readonly string[];
    disabled?: boolean;
    icon?: unknown;
    onSelect?: () => void;
  }`

- **`components-layout-dashboard-grid-dashboard-grid-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/dashboard-grid/dashboard-grid.class.js`.
  `LyraDashboardCellMoveDetail {
    readonly cellId: string;
    readonly position: Readonly<{
      x: number;
      y: number;
    }>;
    readonly previous: Readonly<{
      x: number;
      y: number;
    }>;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/dashboard-grid/dashboard-grid.class.js`.
  `LyraDashboardCellResizeDetail {
    readonly cellId: string;
    readonly size: Readonly<{
      w: number;
      h: number;
    }>;
    readonly previous: Readonly<{
      w: number;
      h: number;
    }>;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/dashboard-grid/dashboard-grid.class.js`.
  `LyraDashboardCollisionDetail {
    readonly cellId: string;
    readonly collidedCellIds: readonly string[];
    readonly policy: LyraDashboardCollisionPolicy;
    readonly accepted: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/dashboard-grid/dashboard-grid.class.js`.
  `LyraDashboardLayoutChangeDetail {
    readonly layout: readonly LyraDashboardCell[];
  }`

- **`components-layout-dashboard-grid-layout-types-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-dashboard-grid.js`.
  `LyraDashboardCell {
    readonly cellId: string;
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
    readonly minW?: number;
    readonly minH?: number;
    readonly maxW?: number;
    readonly maxH?: number;
    readonly locked?: boolean;
    readonly widget?: LyraWidgetNode | null;
    readonly label?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-dashboard-grid.js`.
  `LyraDashboardPlacementResult {
    readonly accepted: boolean;
    readonly layout: readonly LyraDashboardCell[];
    readonly collidedCellIds: readonly string[];
  }`

- **`components-layout-dashboard-grid-layout-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-dashboard-grid.js`.
  `resolveLyraDashboardPlacement(layout: readonly LyraDashboardCell[], candidateCellId: string, requested: Readonly<{
    x: number;
    y: number;
    w: number;
    h: number;
  }>, columns: number, policy: LyraDashboardCollisionPolicy): LyraDashboardPlacementResult`

- **`components-layout-details-accordion-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/details/accordion.class.js`.
  `LyraAccordionEventDetail {
    readonly item: LyraAccordionItem;
  }`

- **`components-layout-details-details-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/details/details.class.js`.
  `LyraDetailsToggleDetail {
    expanded: boolean;
    source: LyraDetailsToggleSource;
  }`

- **`components-layout-dock-panel-dock-panel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/dock-panel/dock-panel.class.js`.
  `LyraDockPanelCollapseChangeDetail {
    readonly expanded: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/dock-panel/dock-panel.class.js`.
  `LyraDockPanelResizeDetail {
    readonly extent: string;
  }`

- **`components-layout-drilldown-panel-drilldown-panel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownCategoryChangeDetail {
    readonly nodeId: string;
    readonly category: LyraDrilldownCategory;
    readonly previousCategory: LyraDrilldownCategory;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownDocumentDownloadDetail {
    readonly nodeId: string;
    readonly documentId: string;
    readonly src: string;
    readonly filename: string;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownDocumentHighlightActivateDetail {
    readonly nodeId: string;
    readonly documentId: string;
    readonly highlightId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownDocument {
    readonly documentId: string;
    readonly name: string;
    readonly mimeType?: string;
    readonly uri?: string;
    readonly version?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownDocumentRenderErrorDetail {
    readonly nodeId: string;
    readonly documentId: string;
    readonly error: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownEntityActivateDetail {
    readonly nodeId: string;
    readonly entityId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownEntity {
    readonly entityId: string;
    readonly label: string;
    readonly type?: string;
    readonly description?: string;
    readonly properties?: Readonly<Record<string, string | number>>;
    readonly degree?: number;
    readonly communityId?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownEvidenceExpandDetail {
    readonly nodeId: string;
    readonly evidenceId: string;
    readonly expanded: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownEvidenceItem {
    readonly evidenceId: string;
    readonly title: string;
    readonly page?: string | number;
    readonly href?: string;
    readonly excerpt?: string;
    readonly full?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownEvidenceOpenDetail {
    readonly nodeId: string;
    readonly evidenceId: string;
    readonly href?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownNavigateDetail {
    readonly nodeId: string;
    readonly index: number;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/drilldown-panel/drilldown-panel.class.js`.
  `LyraDrilldownNode {
    readonly nodeId: string;
    readonly label: string;
    readonly evidence?: readonly LyraDrilldownEvidenceItem[];
    readonly documents?: readonly LyraDrilldownDocument[];
    readonly entities?: readonly LyraDrilldownEntity[];
  }`

- **`components-layout-filter-bar-filter-bar-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarComboboxDefinition = {
    readonly type: 'combobox';
    readonly options: readonly LyraFilterBarOption[];
    readonly debounce?: number;
    readonly emptyText?: string;
    // Inherited from LyraFilterBarClearableDefinitionBase.
    readonly clearable?: boolean;
    // Inherited from LyraFilterBarComposedDefinitionBase.
    readonly size?: LyraSize;
    readonly icon?: unknown;
    readonly labelVisibility?: LyraFilterBarLabelVisibility;
    // Inherited from LyraFilterBarDefinitionBase.
    readonly filterId: string;
    readonly label: string;
    readonly placeholder?: string;
    readonly required?: boolean;
  } & (
    | { readonly multiple?: false; readonly defaultValue?: string }
    | { readonly multiple: true; readonly defaultValue?: readonly string[] }
  )`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarCheckboxMenuDefinition extends LyraFilterBarComposedDefinitionBase {
    readonly type: 'checkbox-menu';
    readonly defaultValue?: readonly string[];
    readonly options: readonly LyraFilterBarOption[];
    // Inherited from LyraFilterBarComposedDefinitionBase.
    readonly size?: LyraSize;
    readonly icon?: unknown;
    readonly labelVisibility?: LyraFilterBarLabelVisibility;
    // Inherited from LyraFilterBarDefinitionBase.
    readonly filterId: string;
    readonly label: string;
    readonly placeholder?: string;
    readonly required?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarChipDefinition extends LyraFilterBarDefinitionBase {
    readonly type: 'chip';
    readonly formatValue?: (value: LyraFilterBarFieldValue, locale: string) => string;
    readonly clearValue?: LyraFilterBarFieldValue;
    readonly isEmpty?: (value: LyraFilterBarFieldValue) => boolean;
    // Inherited from LyraFilterBarDefinitionBase.
    readonly filterId: string;
    readonly label: string;
    readonly placeholder?: string;
    readonly required?: boolean;
    readonly defaultValue?: string | readonly string[] | boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarCustomControlAdapter {
    readonly valueFromEvent: (event: Event) => LyraFilterBarFieldValue;
    readonly clearValue: LyraFilterBarFieldValue;
    readonly isEmpty?: (value: LyraFilterBarFieldValue) => boolean;
    readonly formatValue?: (value: LyraFilterBarFieldValue, locale: string) => string;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarCustomControlContext {
    readonly filterId: string;
    readonly label: string;
    readonly definition: LyraFilterBarCustomDefinition;
    readonly value: LyraFilterBarFieldValue;
    readonly disabled: boolean;
    readonly required: boolean;
    readonly errorText: string;
    readonly signal: AbortSignal;
    readonly generation: number;
    readonly setValue: (value: LyraFilterBarFieldValue) => void;
    readonly onValueChange: (event: Event) => void;
    readonly onInput: (event: Event) => void;
    readonly onChange: (event: Event) => void;
    readonly onFocusout: () => void;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarCustomControl {
    readonly render: (context: LyraFilterBarCustomControlContext) => TemplateResult;
    readonly adapter: LyraFilterBarCustomControlAdapter;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarCustomDefinition extends LyraFilterBarDefinitionBase {
    readonly type: 'custom';
    readonly custom: LyraFilterBarCustomControl;
    readonly debounce?: number;
    // Inherited from LyraFilterBarDefinitionBase.
    readonly filterId: string;
    readonly label: string;
    readonly placeholder?: string;
    readonly required?: boolean;
    readonly defaultValue?: string | readonly string[] | boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarDateDefinition extends LyraFilterBarDateDefinitionBase {
    readonly type: 'date';
    // Inherited from LyraFilterBarDateDefinitionBase.
    readonly min?: string;
    readonly max?: string;
    readonly clearable?: boolean;
    readonly size?: LyraSize;
    readonly icon?: unknown;
    readonly labelVisibility?: LyraFilterBarLabelVisibility;
    readonly filterId: string;
    readonly label: string;
    readonly placeholder?: string;
    readonly required?: boolean;
    readonly defaultValue?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarDateRangeDefinition extends LyraFilterBarDateDefinitionBase {
    readonly type: 'date-range';
    readonly presets?: readonly LyraDateRangePreset[];
    // Inherited from LyraFilterBarDateDefinitionBase.
    readonly min?: string;
    readonly max?: string;
    readonly clearable?: boolean;
    readonly size?: LyraSize;
    readonly icon?: unknown;
    readonly labelVisibility?: LyraFilterBarLabelVisibility;
    readonly filterId: string;
    readonly label: string;
    readonly placeholder?: string;
    readonly required?: boolean;
    readonly defaultValue?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarInputDetail<Defs extends readonly LyraFilterBarFilterDefinition[] = readonly LyraFilterBarFilterDefinition[]> {
    readonly value: LyraFilterBarValueFor<Defs>;
    readonly filterId?: string;
    readonly appliedPreset?: LyraDateRangePreset;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarOption {
    readonly value: string;
    readonly label: string;
    readonly icon?: unknown;
    readonly searchText?: string;
    readonly disabled?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarResetDetail<Defs extends readonly LyraFilterBarFilterDefinition[] = readonly LyraFilterBarFilterDefinition[]> {
    readonly value: LyraFilterBarValueFor<Defs>;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarSelectDefinition extends LyraFilterBarClearableDefinitionBase {
    readonly type: 'select';
    readonly defaultValue?: string;
    readonly options: readonly LyraFilterBarOption[];
    // Inherited from LyraFilterBarClearableDefinitionBase.
    readonly clearable?: boolean;
    // Inherited from LyraFilterBarComposedDefinitionBase.
    readonly size?: LyraSize;
    readonly icon?: unknown;
    readonly labelVisibility?: LyraFilterBarLabelVisibility;
    // Inherited from LyraFilterBarDefinitionBase.
    readonly filterId: string;
    readonly label: string;
    readonly placeholder?: string;
    readonly required?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarTextDefinition extends LyraFilterBarClearableDefinitionBase {
    readonly type: 'text';
    readonly defaultValue?: string;
    readonly debounce?: number;
    readonly inputType?: LyraInputType;
    // Inherited from LyraFilterBarClearableDefinitionBase.
    readonly clearable?: boolean;
    // Inherited from LyraFilterBarComposedDefinitionBase.
    readonly size?: LyraSize;
    readonly icon?: unknown;
    readonly labelVisibility?: LyraFilterBarLabelVisibility;
    // Inherited from LyraFilterBarDefinitionBase.
    readonly filterId: string;
    readonly label: string;
    readonly placeholder?: string;
    readonly required?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/filter-bar/filter-bar.class.js`.
  `LyraFilterBarValidityDetail {
    readonly valid: boolean;
    readonly invalidFilterIds: readonly string[];
  }`

- **`components-layout-menu-menu-item-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/menu/menu-item.class.js`.
  `MenuItemChangeDetail {
    value: string;
    checked: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/menu/menu-item.class.js`.
  `MenuItemStateChangeDetail {
    disabled: boolean;
    hidden: boolean;
    inert: boolean;
  }`

- **`components-layout-menu-menu-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/menu/menu.class.js`.
  `MenuItemSelectDetail {
    readonly item: LyraMenuItem;
  }`

- **`components-layout-menubar-contracts`** — Typed pass-through menu selection.
  Import: `@aceshooting/lyra-ui/components/layout/menubar/menubar.class.js`.
  `LyraMenubarEventMap { 'lr-select': CustomEvent<MenuItemSelectDetail>; }`

- **`components-layout-multi-split-multi-split-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/multi-split/multi-split.class.js`.
  `LyraMultiSplitCollapseChangeDetail {
    readonly state: LyraMultiSplitCollapseState;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/multi-split/multi-split.class.js`.
  `LyraMultiSplitCollapsePaneOptions {
    readonly restoreFocus?: boolean | undefined;
    readonly returnFocusTo?: HTMLElement | null | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/multi-split/multi-split.class.js`.
  `LyraMultiSplitToggleDetail {
    readonly expanded: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/multi-split/multi-split.class.js`.
  `LyraMultiSplitConstraintIssueDetail {
    readonly reason: LyraMultiSplitConstraintIssueReason;
    readonly panelCount: number;
    readonly minimumTotal: number;
    readonly maximumTotal: number | null;
    readonly containerSize: number;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/multi-split/multi-split.class.js`.
  `LyraMultiSplitOrientationChangeDetail {
    readonly orientation: LyraOrientation;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/multi-split/multi-split.class.js`.
  `LyraMultiSplitPanelCollapseChangeDetail {
    readonly panelId: string;
    readonly collapsed: boolean;
    readonly collapsedPanels: readonly string[];
    readonly sizes: readonly number[];
  }`
  Import: `@aceshooting/lyra-ui/components/layout/multi-split/multi-split.class.js`.
  `LyraMultiSplitPanelConstraint {
    readonly minPx?: number;
    readonly maxPx?: number;
    readonly minPercent?: number;
    readonly maxPercent?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/multi-split/multi-split.class.js`.
  `LyraMultiSplitResizeDetail {
    readonly sizes: readonly number[];
  }`

- **`components-layout-navigation-menu-item-navigation-menu-item-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/navigation-menu-item/navigation-menu-item.class.js`.
  `LyraNavigationMenuToggleDetail {
    expanded: boolean;
    source: LyraDetailsToggleSource;
  }`

- **`components-layout-navigation-menu-navigation-menu-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/navigation-menu/navigation-menu.class.js`.
  `LyraNavigationMenuExpandedChangeDetail {
    expanded: boolean;
    source: LyraNavigationMenuExpandedChangeSource;
  }`

- **`components-layout-reorder-list-reorder-list-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/reorder-list/reorder-list.class.js`.
  `LyraReorderDetail {
    readonly order: readonly string[];
    readonly fromIndex: number;
    readonly toIndex: number;
    readonly value?: string;
    readonly crossWindow?: LyraReorderCrossWindow;
  }`
  `LyraReorderCrossWindow = 'previous' | 'next'` — the side of a `controlled` list's mounted window
  a cross-window move leaves through.

- **`components-layout-responsive-panel-responsive-panel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/responsive-panel/responsive-panel.class.js`.
  `LyraResponsivePanelModeChangeDetail {
    mode: LyraResponsivePanelEffectiveMode;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/responsive-panel/responsive-panel.class.js`.
  `resolveResponsivePanelEffectiveMode(mode: LyraResponsivePanelMode, belowBreakpoint: boolean): LyraResponsivePanelEffectiveMode`

- **`components-layout-segmented-segmented-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/segmented/segmented.class.js`.
  `LyraSegmentedItem {
    value: string;
    label: string;
    icon?: unknown;
    disabled?: boolean | undefined;
    ariaLabel?: string | undefined;
    lang?: string | undefined;
    title?: string | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/segmented/segmented.class.js`.
  `LyraSegmentedChangeRequestDetail {
    readonly value: string;
    readonly previousValue: string;
  }`

- **`components-layout-split-panel-split-panel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/split-panel/split-panel.class.js`.
  `SNAP_NONE(options: { pos: number; size: number; snapThreshold: number; }): number`
  Import: `@aceshooting/lyra-ui/components/layout/split-panel/split-panel.class.js`.
  `LyraSplitPanelSnapFunctionParams {
    pos: number;
    size: number;
    snapThreshold: number;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/split-panel/split-panel.class.js`.
  `LyraSplitPanelRepositionDetail {
    position: number;
    positionInPixels: number;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/split-panel/split-panel.class.js`.
  `LyraSplitPanelStackChangeDetail {
    stacked: boolean;
  }`

- **`components-layout-stepper-stepper-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/stepper/stepper.class.js`.
  `LyraStepItem {
    stepId: string;
    label: string;
    state: LyraStepState;
    disabled?: boolean | undefined;
    title?: string | undefined;
    icon?: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/stepper/stepper.class.js`.
  `LyraStepperOrientationChangeDetail {
    orientation: LyraOrientation;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/stepper/stepper.class.js`.
  `LyraStepChangeDetail {
    name: string;
    previousName: string | null;
    step: LyraStep;
    previousStep: LyraStep | null;
  }`

- **`components-layout-tab-group-tab-group-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/tab-group/tab-group.class.js`.
  `LyraTabGroupSelectRequestDetail {
    readonly value: string;
    readonly previousValue: string;
  }`

- **`components-layout-virtual-list-virtual-list-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/virtual-list/virtual-list.class.js`.
  `LyraVirtualListGroup {
    key: string | number;
    label?: string | undefined;
    startIndex: number;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/virtual-list/virtual-list.class.js`.
  `LyraVirtualListIndexedSource<T = unknown> {
    readonly count: number;
    itemAt(index: number): T;
    keyAt?(index: number): string | number;
    indexOfKey?(key: string | number): number;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/virtual-list/virtual-list.class.js`.
  `LyraVirtualListRange {
    start: number;
    end: number;
  }`
  Import: `@aceshooting/lyra-ui/components/layout/virtual-list/virtual-list.class.js`.
  `LyraVirtualListScroll {
    scrollTop: number;
    viewportHeight: number;
  }`

- **`components-layout-widget-widget-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/layout/widget/widget.class.js`.
  `LyraWidgetView {
    viewId: string;
    label?: string;
    icon?: unknown;
    ariaLabel?: string;
  }`

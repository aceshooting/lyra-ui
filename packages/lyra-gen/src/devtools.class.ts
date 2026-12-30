import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { resolveLyraScopedString } from '@aceshooting/lyra-ui/localization.js';
import { LyraElement } from '@aceshooting/lyra-ui/utilities/lyra-element.js';
import { LYRA_GEN_DEVTOOLS_STRINGS, type LyraGenDevtoolsStringKey } from './devtools-strings.js';
import { DevtoolsEventLog, DEVTOOLS_EVENT_CAPACITY, branchIds, catalogRoles, flattenTree, formatJson, inspectableDocument, isSensitiveNode, nodeById, redactJson, sensitivePointers, captureDetail, displayDetail, type DevtoolsEventType, type DevtoolsTreeRow } from './devtools-model.js';
import { HARD_LIMIT_VALUES } from './json-admission.js';
import { snapshotJson } from './schema.js';
import { styles } from './devtools.styles.js';
import { formattingLocale } from './catalogs/number-format.js';
import { chevronIcon } from '@aceshooting/lyra-ui/utilities/icons.js';
import { styleMap } from '@aceshooting/lyra-ui/utilities/style-map.js';
import type { LyraGenReady, LyraGenStateChange, LyraGenViewElement } from './gen-view.class.js';
import type { JsonValue, LyraGenNode } from './types.js';

/** Inspector tabs, in display order. */
export type LyraGenDevtoolsTab = 'tree' | 'revision' | 'state' | 'live' | 'events' | 'catalog';
// Keep the exported string catalog compatible with callers using its flat templates.
const EVENT_COUNT = Object.freeze({
  genDevtoolsEventCount: Object.freeze({ one: '{count} of {capacity} entry', other: LYRA_GEN_DEVTOOLS_STRINGS.genDevtoolsEventCount }),
});
const TABS: readonly LyraGenDevtoolsTab[] = ['tree', 'revision', 'state', 'live', 'events', 'catalog'];
const TAB_LABELS: Readonly<Record<LyraGenDevtoolsTab, LyraGenDevtoolsStringKey>> = {
  tree: 'genDevtoolsTabTree',
  revision: 'genDevtoolsTabRevision',
  state: 'genDevtoolsTabState',
  live: 'genDevtoolsTabLive',
  events: 'genDevtoolsTabEvents',
  catalog: 'genDevtoolsTabCatalog',
};
const EVENTS: readonly DevtoolsEventType[] = ['lr-gen-ready', 'lr-gen-state-change', 'lr-gen-action', 'lr-gen-error', 'lr-gen-warning'];
/** Temporary attribute on the inspected generated element; removed on deselect and disconnect. */
export const LYRA_GEN_INSPECTED_ATTRIBUTE = 'data-gen-inspected';

type InspectedDocument = ReturnType<typeof inspectableDocument>;
/** One bounded snapshot per document object, shared by every inspector and released with it. */
const inspectedDocuments = new WeakMap<object, InspectedDocument>();
/** Keys the tree and log handle themselves; modified or composing presses stay with the page. */
const plainKey = (event: KeyboardEvent): boolean => !event.defaultPrevented && !event.isComposing && !event.altKey && !event.ctrlKey && !event.metaKey;

interface Highlight { readonly top: number; readonly left: number; readonly width: number; readonly height: number }

/** The state paths an unverified list names; anything else in it is left out. */
const pointerList = (value: unknown): readonly string[] => (Array.isArray(value) ? value.filter((pointer): pointer is string => typeof pointer === 'string') : []);

/** The focused element in the nearest tree around `element` that has one. */
function activeAround(element: Element): Element | null {
  const root = element.getRootNode() as Document | ShadowRoot;
  return root.activeElement ?? ('host' in root ? activeAround(root.host) : null);
}

/**
 * A read-only developer inspector for one `lr-gen-view`: its view tree, current and last ready
 * revision, binding state with dirty pointers, live data, a bounded event log and the catalog
 * roles. It never dispatches actions, edits state or sets generated properties; selecting a node
 * draws an outline over it and marks it with a temporary `data-gen-inspected` attribute. Values
 * bound by password, one-time code, payment card and secret fields are always masked, including
 * string or number copies of them in event details and submit payloads.
 *
 * The inspector reads the target's `document`, `bindingState` and event details as bounded JSON
 * snapshots, so a rejected, cyclic or accessor-bearing input shows as unreadable instead of
 * throwing. Clearing `target` drops every record of the previous view; switching to another view
 * also clears the selection.
 *
 * Load it from its own entry point (`@aceshooting/lyra-gen/devtools.js`) in development builds
 * only; nothing else in the package imports it, so production bundles leave it out.
 *
 * @tag lr-gen-devtools
 * @csspart base - The inspector container.
 * @csspart header - Title row with the refresh control.
 * @csspart title - The inspector heading.
 * @csspart action - Header and panel buttons.
 * @csspart tabs - The tab list.
 * @csspart tab - Each tab; the selected one also has `tab-selected`.
 * @csspart panel - The active tab panel.
 * @csspart tree-row - A view tree row; the selected one also has `tree-row-selected`.
 * @csspart twisty - A tree row's expansion glyph.
 * @csspart node-type - A tree row's catalog type.
 * @csspart highlight - The outline drawn over the selected generated element.
 * @cssprop [--lr-gen-devtools-panel-max-block-size=28rem] - Panel height before it scrolls.
 * @cssprop [--lr-gen-devtools-intrinsic-inline-size=20rem] - Intrinsic inline size for container sizing.
 */
export class LyraGenDevtoolsElement extends LyraElement {
  static override styles = [LyraElement.styles, styles];
  protected static readonly defaultStrings = LYRA_GEN_DEVTOOLS_STRINGS;

  /** The generated view to inspect. */
  @property({ attribute: false }) target?: LyraGenViewElement;
  /** Event log capacity, at most 100,000; older entries are evicted first. */
  @property({ attribute: false }) logCapacity = DEVTOOLS_EVENT_CAPACITY;
  private _tab: LyraGenDevtoolsTab = 'tree';
  /** The visible tab. */
  @property({
    reflect: true,
    converter: {
      fromAttribute: (value: string | null): LyraGenDevtoolsTab => value !== null && TABS.includes(value as LyraGenDevtoolsTab) ? value as LyraGenDevtoolsTab : 'tree',
      toAttribute: (value: LyraGenDevtoolsTab): string => value,
    },
  })
  get tab(): LyraGenDevtoolsTab { return this._tab; }
  set tab(value: LyraGenDevtoolsTab) {
    const previous = this._tab;
    const normalized: LyraGenDevtoolsTab = TABS.includes(value) ? value : 'tree';
    this._tab = normalized;
    this.requestUpdate('tab', previous);
  }
  /** Id of the selected generated node, if any. */
  @property({ attribute: false }) selectedNodeId?: string;

  @state() private expanded = new Set<string>();
  @state() private focusedNodeId?: string;
  @state() private highlight?: Highlight;

  private log = new DevtoolsEventLog(DEVTOOLS_EVENT_CAPACITY);
  private lastReady?: LyraGenReady;
  private lastState?: { readonly change: LyraGenStateChange; readonly bindingState: JsonValue };
  private observed?: LyraGenViewElement;
  private recordsFor?: LyraGenViewElement;
  private recordsSurface?: string;
  private inspected?: HTMLElement;
  private expandedFor?: LyraGenNode;
  private frame = 0;
  private viewWindow?: Window;
  private timeFormat?: { readonly locale: string; readonly format: Intl.DateTimeFormat };

  private readonly onTargetEvent = (event: Event): void => {
    const type = event.type as DevtoolsEventType;
    const detail = (event as CustomEvent<unknown>).detail;
    const target = this.observed;
    // Only the observed view's own events count; a nested view's bubbling events are not its state.
    if (!target || event.target !== target) return;
    this.syncSurface();
    if (type === 'lr-gen-ready') this.lastReady = detail as LyraGenReady;
    if (type === 'lr-gen-state-change') this.lastState = { change: detail as LyraGenStateChange, bindingState: target.bindingState };
    const state = (type === 'lr-gen-state-change' ? this.admit((detail as LyraGenStateChange | null)?.values) : this.currentState()) ?? {};
    this.log.push({ type, time: Date.now(), summary: captureDetail(detail, state, this.pointers(), target.limits) });
    this.requestUpdate('revisionTick', null);
    // A state change or error can show, hide or replace the inspected element, not only a new revision.
    this.applyHighlight();
    // The view announces before it commits, and may only request that update after this listener returns.
    const commit = (): void => { if (this.isConnected && this.observed === target) this.applyHighlight(); };
    void Promise.resolve().then(() => target.updateComplete).then(commit, commit);
  };
  private readonly onViewportChange = (): void => { this.scheduleHighlight(); };

  override attributeChangedCallback(name: string, _old: string | null, value: string | null): void {
    super.attributeChangedCallback(name, _old, value);
    if (name === 'tab' && value !== null && !TABS.includes(value as LyraGenDevtoolsTab)) {
      this.requestUpdate('tab', null);
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // The window of the document this panel is connected in, which an iframe or a popup does not share.
    this.viewWindow = this.ownerDocument.defaultView ?? undefined;
    this.viewWindow?.addEventListener('scroll', this.onViewportChange, { capture: true, passive: true });
    this.viewWindow?.addEventListener('resize', this.onViewportChange, { passive: true });
    this.observe(this.target);
    if (this.hasUpdated) this.applyHighlight();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.observe(undefined);
    this.viewWindow?.removeEventListener('scroll', this.onViewportChange, { capture: true });
    this.viewWindow?.removeEventListener('resize', this.onViewportChange);
    if (this.frame) this.viewWindow?.cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.viewWindow = undefined;
    this.clearInspected();
    this.highlight = undefined;
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('logCapacity')) {
      const previous = this.log.entries();
      this.log = new DevtoolsEventLog(this.logCapacity);
      for (const entry of previous) this.log.push(entry);
    }
    if (changed.has('target')) {
      const previous = changed.get('target');
      // Records and the selection belong to one view; a cleared target keeps no reference to the old one.
      if (previous !== undefined && previous !== this.target && !changed.has('selectedNodeId')) this.selectedNodeId = undefined;
      // A panel outside the document observes nothing, so it forgets the old view here.
      if (this.target !== this.recordsFor) { this.forgetRecords(); this.recordsFor = this.target; }
      if (this.isConnected) this.observe(this.target);
    }
    this.syncSurface(changed.has('selectedNodeId'));
    const root = this.snapshotDocument()?.root;
    if (root && root !== this.expandedFor) {
      // A new document starts fully expanded; ids kept from a previous revision stay as chosen.
      if (!this.expandedFor) this.expanded = new Set(branchIds(root));
      this.expandedFor = root;
    }
  }

  /** An update can move, remove or disable the focused control. Focus then stays on its row, else goes
   *  to the nearest row left, the next one first, else to the panel, unless something else already has it. */
  protected override update(changed: PropertyValues<this>): void {
    const root = this.renderRoot as ShadowRoot;
    const focused = root.activeElement as HTMLElement | null;
    const rows = () => [...root.querySelectorAll<HTMLElement>('[role="treeitem"]')];
    const before = focused ? rows() : [];
    const index = focused ? before.indexOf(focused) : -1;
    super.update(changed);
    if (!focused) return;
    // The rows' focus handler requests an update, which must not start inside this one.
    queueMicrotask(() => {
      const outside = activeAround(this);
      if (!this.isConnected || (outside && outside !== this && outside !== this.ownerDocument.body)) return;
      if (root.activeElement && !root.activeElement.matches(':disabled')) return;
      const nearest = index < 0 ? [] : [...before.slice(index), ...before.slice(0, index).reverse()];
      const target = [focused, ...nearest, root.querySelector<HTMLElement>('[role="treeitem"][tabindex="0"]'),
        root.querySelector<HTMLElement>('[part="panel"]')].find(item => item?.isConnected && !item.matches(':disabled'));
      target?.focus();
    });
  }

  protected override updated(changed: PropertyValues<this>): void {
    if (changed.has('selectedNodeId') || changed.has('target')) this.applyHighlight();
  }

  /** Re-read the target, for values such as `liveData` that change without an event. */
  refresh(): void {
    this.requestUpdate('revisionTick', null);
    this.applyHighlight();
  }

  /** Remove every recorded event. */
  clearLog(): void {
    this.log.clear();
    this.requestUpdate('revisionTick', null);
  }

  private forgetRecords(): void {
    this.lastReady = undefined;
    this.lastState = undefined;
    this.expandedFor = undefined;
    this.expanded = new Set();
    this.log.clear();
    this.recordsFor = undefined;
    this.recordsSurface = undefined;
  }

  /** Records and the selection describe one surface; the same view showing another surface starts over. */
  private syncSurface(keepSelection = false): void {
    const surfaceId = this.snapshotDocument()?.surfaceId;
    if (typeof surfaceId !== 'string' || surfaceId === this.recordsSurface) return;
    if (this.recordsSurface !== undefined) {
      const records = this.recordsFor;
      this.forgetRecords();
      this.recordsFor = records;
      if (!keepSelection) this.selectedNodeId = undefined;
    }
    this.recordsSurface = surfaceId;
  }

  /** The target document as a bounded snapshot; rejected and hostile documents are inspected too. */
  private snapshotDocument(): InspectedDocument {
    const raw: unknown = this.target?.document;
    if (raw === null || typeof raw !== 'object') return undefined;
    if (!inspectedDocuments.has(raw)) inspectedDocuments.set(raw, inspectableDocument(raw));
    return inspectedDocuments.get(raw);
  }

  /** A value as bounded JSON under the target's limits, or `undefined` when it cannot be read. */
  private admit(value: unknown): JsonValue | undefined {
    const admitted = snapshotJson(value, this.target?.limits);
    return admitted.ok ? admitted.value : undefined;
  }

  private observe(target: LyraGenViewElement | undefined): void {
    if (this.observed === target) return;
    if (this.observed) for (const type of EVENTS) this.observed.removeEventListener(type, this.onTargetEvent);
    this.clearInspected();
    if (target && target !== this.recordsFor) {
      // Records belong to one target; reconnecting to the same view keeps them.
      this.lastReady = undefined;
      this.lastState = undefined;
      this.expandedFor = undefined;
      this.log.clear();
      this.recordsFor = target;
      this.recordsSurface = undefined;
    }
    this.observed = target;
    if (target) for (const type of EVENTS) target.addEventListener(type, this.onTargetEvent);
  }

  private pointers(): ReadonlySet<string> {
    const target = this.observed ?? this.target;
    return target && target === this.target && target.catalog ? sensitivePointers(this.snapshotDocument()?.root, target.catalog) : new Set();
  }

  /** The state to display, as bounded JSON; `undefined` when the target's state cannot be read. */
  private currentState(): JsonValue | undefined {
    const target = this.target;
    if (!target) return {};
    if (target.controlled) return this.admit(target.bindingState);
    const surfaceId = this.snapshotDocument()?.surfaceId;
    if (target.surfaceState && (surfaceId === undefined || target.surfaceState.surfaceId === surfaceId)) {
      return this.admit(target.surfaceState.values);
    }
    if (this.lastState && this.lastState.bindingState === target.bindingState && this.lastState.change.surfaceId === surfaceId) {
      return this.admit(this.lastState.change.values);
    }
    return this.admit(target.bindingState);
  }

  private dirtyPointers(): readonly string[] {
    const target = this.target;
    if (!target || target.controlled) return [];
    const surfaceId = this.snapshotDocument()?.surfaceId;
    if (target.surfaceState && (surfaceId === undefined || target.surfaceState.surfaceId === surfaceId)) {
      return pointerList(target.surfaceState.dirty);
    }
    if (!this.lastState || this.lastState.bindingState !== target.bindingState || this.lastState.change.surfaceId !== surfaceId) return [];
    return pointerList(this.lastState.change.dirty);
  }

  private clearInspected(): void {
    this.inspected?.removeAttribute(LYRA_GEN_INSPECTED_ATTRIBUTE);
    this.inspected = undefined;
  }

  /** Mark the selected element the target shows now, releasing a replaced or removed one. */
  private syncInspected(): void {
    const selected = this.selectedNodeId === undefined ? undefined : this.target?.elementForNode(this.selectedNodeId);
    const element = selected?.isConnected && this.isConnected ? selected : undefined;
    if (element === this.inspected) return;
    this.clearInspected();
    element?.setAttribute(LYRA_GEN_INSPECTED_ATTRIBUTE, '');
    this.inspected = element;
  }

  private applyHighlight(): void {
    this.syncInspected();
    // Measured in a frame, never during an update, so the outline cannot re-enter the update cycle.
    this.scheduleHighlight();
  }

  private scheduleHighlight(): void {
    if (this.frame || !this.isConnected || !this.viewWindow) return;
    this.frame = this.viewWindow.requestAnimationFrame(() => { this.frame = 0; this.measureHighlight(); });
  }

  private measureHighlight(): void {
    this.syncInspected();
    const box = this.inspected?.getBoundingClientRect();
    // A hidden element has no box to outline.
    if (!box || (box.width === 0 && box.height === 0)) { this.highlight = undefined; return; }
    const next = { top: box.top, left: box.left, width: box.width, height: box.height };
    const current = this.highlight;
    if (!current || current.top !== next.top || current.left !== next.left || current.width !== next.width || current.height !== next.height) this.highlight = next;
  }

  private select(id: string | undefined): void {
    this.selectedNodeId = id;
    if (id !== undefined) this.focusedNodeId = id;
  }

  private rows(): readonly DevtoolsTreeRow[] {
    const root = this.snapshotDocument()?.root;
    return root ? flattenTree(root, this.expanded) : [];
  }

  private toggle(id: string, open?: boolean): void {
    const next = new Set(this.expanded);
    if (open ?? !next.has(id)) next.add(id);
    else next.delete(id);
    this.expanded = next;
  }

  private focusRow(id: string): void {
    this.focusedNodeId = id;
    const target = this.target;
    void this.updateComplete.then(() => {
      // A later move, a disconnect or another target supersedes this focus request.
      if (!this.isConnected || this.target !== target || this.focusedNodeId !== id) return;
      this.renderRoot.querySelector<HTMLElement>(`[role="treeitem"][data-node-id="${CSS.escape(id)}"]`)?.focus();
    });
  }

  private onTreeKeydown(event: KeyboardEvent): void {
    if (!plainKey(event)) return;
    const rows = this.rows();
    if (!rows.length) return;
    const index = Math.max(0, rows.findIndex(row => row.id === (this.focusedNodeId ?? rows[0]!.id)));
    const row = rows[index]!;
    const rtl = this.effectiveDirection === 'rtl';
    const key = rtl && event.key === 'ArrowLeft' ? 'ArrowRight' : rtl && event.key === 'ArrowRight' ? 'ArrowLeft' : event.key;
    switch (key) {
      case 'ArrowDown': if (index < rows.length - 1) this.focusRow(rows[index + 1]!.id); break;
      case 'ArrowUp': if (index > 0) this.focusRow(rows[index - 1]!.id); break;
      case 'Home': this.focusRow(rows[0]!.id); break;
      case 'End': this.focusRow(rows[rows.length - 1]!.id); break;
      case 'ArrowRight':
        if (row.hasChildren && !row.expanded) this.toggle(row.id, true);
        else if (row.expanded && rows[index + 1]) this.focusRow(rows[index + 1]!.id);
        break;
      case 'ArrowLeft':
        if (row.expanded) this.toggle(row.id, false);
        else if (row.parentId !== undefined) this.focusRow(row.parentId);
        break;
      case 'Enter':
      case ' ': this.select(row.id); break;
      case 'Escape': if (this.selectedNodeId === undefined) return; this.select(undefined); break;
      default: return;
    }
    event.preventDefault();
  }

  private onTabKeydown(event: KeyboardEvent): void {
    if (!plainKey(event)) return;
    const rtl = this.effectiveDirection === 'rtl';
    const index = TABS.indexOf(this.tab);
    let next: number;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TABS.length - 1;
    else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') next = (index + ((event.key === 'ArrowRight') !== rtl ? 1 : -1) + TABS.length) % TABS.length;
    else return;
    event.preventDefault();
    const tab = TABS[next]!;
    this.tab = tab;
    void this.updateComplete.then(() => {
      if (!this.isConnected || this.tab !== tab) return;
      this.renderRoot.querySelector<HTMLElement>(`#tab-${tab}`)?.focus();
    });
  }

  private text(key: LyraGenDevtoolsStringKey, values?: Record<string, string | number>): string {
    return this.localize(key, undefined, values);
  }

  private get regionLabel(): string {
    if (this.hasAttribute('aria-label')) {
      const attribute = this.getAttribute('aria-label')!;
      if (attribute === '' || attribute.trim() !== '') return attribute;
    }
    return this.text('genDevtoolsLabel');
  }

  protected override render() {
    const target = this.target;
    return html`
      <div part="base" role="region" aria-label=${this.regionLabel}>
        <div part="header">
          <h2 part="title">${this.text('genDevtoolsLabel')}</h2>
          <button part="action" type="button" ?disabled=${!target} @click=${() => this.refresh()}>${this.text('genDevtoolsRefresh')}</button>
        </div>
        ${target ? this.renderTabs() : html`<p part="panel" class="quiet" tabindex="-1">${this.text('genDevtoolsNoTarget')}</p>`}
      </div>
      ${this.highlight ? html`<div part="highlight" aria-hidden="true" style=${styleMap({ top: `${this.highlight.top}px`, left: `${this.highlight.left}px`, width: `${this.highlight.width}px`, height: `${this.highlight.height}px` })}></div>` : nothing}
    `;
  }

  private renderTabs(): TemplateResult {
    const active = this.tab;
    return html`
      <div part="tabs" role="tablist" aria-label=${this.text('genDevtoolsLabel')} @keydown=${this.onTabKeydown}>
        ${TABS.map(tab => html`<button part=${tab === active ? 'tab tab-selected' : 'tab'} type="button" role="tab" id=${`tab-${tab}`} aria-controls="panel" aria-selected=${tab === active ? 'true' : 'false'} tabindex=${tab === active ? '0' : '-1'} @click=${() => { this.tab = tab; }}>${this.text(TAB_LABELS[tab])}</button>`)}
      </div>
      <div part="panel" id="panel" role="tabpanel" aria-labelledby=${`tab-${active}`} tabindex="0">${this.renderPanel()}</div>
    `;
  }

  private renderPanel(): TemplateResult {
    switch (this.tab) {
      case 'tree': return this.renderTree();
      case 'revision': return this.renderRevision();
      case 'state': return this.renderState();
      case 'live': return this.renderLiveData();
      case 'events': return this.renderEvents();
      case 'catalog': return this.renderCatalog();
    }
  }

  private renderLiveData(): TemplateResult {
    const admitted = snapshotJson(this.target!.liveData, HARD_LIMIT_VALUES);
    return html`<section><h3>${this.text('genDevtoolsLiveData')}</h3><pre>${admitted.ok ? formatJson(admitted.value, undefined, this.text('genDevtoolsUnreadable')) : this.text('genDevtoolsUnreadable')}</pre></section>`;
  }

  private renderTree(): TemplateResult {
    const rows = this.rows();
    if (!rows.length) return html`<p class="quiet">${this.text('genDevtoolsEmptyView')}</p>`;
    const focused = rows.some(row => row.id === this.focusedNodeId) ? this.focusedNodeId : (rows.find(row => row.id === this.selectedNodeId) ?? rows[0]!).id;
    return html`
      <section>
        <ul role="tree" aria-label=${this.text('genDevtoolsTreeLabel')} @keydown=${this.onTreeKeydown}>
          ${repeat(rows, row => row.id, row => this.renderRow(row, row.id === focused))}
        </ul>
      </section>
      <section>${this.renderSelection()}</section>
    `;
  }

  private renderRow(row: DevtoolsTreeRow, focusable: boolean): TemplateResult {
    const selected = row.id === this.selectedNodeId;
    return html`<li role="treeitem" data-node-id=${row.id} aria-level=${row.level} aria-posinset=${row.position} aria-setsize=${row.setSize} aria-selected=${selected ? 'true' : 'false'} aria-expanded=${row.hasChildren ? (row.expanded ? 'true' : 'false') : nothing} tabindex=${focusable ? '0' : '-1'} @focus=${() => { this.focusedNodeId = row.id; }} @click=${() => this.select(row.id)}><span part=${selected ? 'tree-row tree-row-selected' : 'tree-row'} style=${styleMap({ '--_level': String(row.level - 1) })}><span part="twisty" aria-hidden="true" ?data-collapsed=${row.hasChildren && !row.expanded} @click=${(event: Event) => { if (row.hasChildren) { event.stopPropagation(); this.toggle(row.id); this.focusedNodeId = row.id; } }}>${row.hasChildren ? html`<span>${chevronIcon()}</span>` : nothing}</span><code>${row.id}</code> <span part="node-type">${row.type}</span></span></li>`;
  }

  private renderSelection(): TemplateResult {
    const target = this.target!;
    const id = this.selectedNodeId;
    const root = this.snapshotDocument()?.root;
    const node = id === undefined || !root ? undefined : nodeById(root, id);
    if (!node) return html`<h3>${this.text('genDevtoolsSelected')}</h3><p class="quiet">${this.text('genDevtoolsNoSelection')}</p>`;
    const component = target.catalog && Object.hasOwn(target.catalog.components, node.type) ? target.catalog.components[node.type] : undefined;
    const mask = this.text('genDevtoolsRedacted');
    const rawProps: unknown = node.props;
    const rawBindings: unknown = node.bindings;
    const props: Record<string, JsonValue> = rawProps !== null && typeof rawProps === 'object' && !Array.isArray(rawProps) ? { ...(rawProps as Record<string, JsonValue>) } : {};
    const bindings = rawBindings !== null && typeof rawBindings === 'object' && !Array.isArray(rawBindings) ? rawBindings as Record<string, JsonValue> : undefined;
    if (isSensitiveNode({ ...node, props }, component)) for (const name of ['value', ...Object.keys(bindings ?? {})]) if (Object.hasOwn(props, name)) props[name] = mask;
    // Read straight from the view: the inspection mark is applied only after this render.
    const rendered = target.elementForNode(node.id) !== undefined;
    return html`
      <h3>${this.text('genDevtoolsSelected')}</h3>
      <dl>
        <dt>${this.text('genDevtoolsNodeId')}</dt><dd><code>${node.id}</code></dd>
        <dt>${this.text('genDevtoolsNodeType')}</dt><dd><code>${node.type}</code></dd>
        <dt>${this.text('genDevtoolsNodeProps')}</dt><dd><pre>${formatJson(props)}</pre></dd>
        ${bindings ? html`<dt>${this.text('genDevtoolsNodeBindings')}</dt><dd><pre>${formatJson(bindings)}</pre></dd>` : nothing}
      </dl>
      ${rendered ? nothing : html`<p class="quiet">${this.text('genDevtoolsNotRendered')}</p>`}
      <button part="action" type="button" @click=${() => this.select(undefined)}>${this.text('genDevtoolsClearSelection')}</button>
    `;
  }

  private renderList(items: readonly string[] | undefined): TemplateResult {
    return items?.length ? html`<ul>${items.map(item => html`<li><code>${item}</code></li>`)}</ul>` : html`<span class="quiet">${this.text('genDevtoolsNone')}</span>`;
  }

  private renderRevision(): TemplateResult {
    const target = this.target!;
    const snapshot = this.snapshotDocument();
    const ready = this.lastReady;
    return html`
      <section>
        <dl>
          <dt>${this.text('genDevtoolsStatus')}</dt><dd><code>${target.status}</code></dd>
          <dt>${this.text('genDevtoolsSurface')}</dt><dd><code>${snapshot?.surfaceId ?? '—'}</code></dd>
          <dt>${this.text('genDevtoolsRevisionNumber')}</dt><dd>${snapshot?.revision !== undefined ? this.formatNumber(snapshot.revision) : '—'}</dd>
        </dl>
      </section>
      <section>
        <h3>${this.text('genDevtoolsLastReady')}</h3>
        ${ready ? html`
          <dl>
            <dt>${this.text('genDevtoolsSurface')}</dt><dd><code>${ready.surfaceId}</code></dd>
            <dt>${this.text('genDevtoolsRevisionNumber')}</dt><dd>${this.formatNumber(ready.revision)}</dd>
            ${ready.changes ? html`
              <dt>${this.text('genDevtoolsAdded')}</dt><dd>${this.renderList(ready.changes.added)}</dd>
              <dt>${this.text('genDevtoolsChanged')}</dt><dd>${this.renderList(ready.changes.changed)}</dd>
              <dt>${this.text('genDevtoolsRemoved')}</dt><dd>${this.renderList(ready.changes.removed)}</dd>` : nothing}
          </dl>
          ${ready.changes ? nothing : html`<p class="quiet">${this.text('genDevtoolsNoChanges')}</p>`}` : html`<p class="quiet">${this.text('genDevtoolsNoReady')}</p>`}
      </section>
    `;
  }

  private renderState(): TemplateResult {
    const pointers = this.pointers();
    const state = this.currentState();
    return html`
      <section><h3>${this.text('genDevtoolsBindingState')}</h3><pre>${state === undefined ? this.text('genDevtoolsUnreadable') : formatJson(redactJson(state, pointers, this.text('genDevtoolsRedacted')))}</pre>
        ${pointers.size ? html`<p class="quiet">${this.text('genDevtoolsRedactionNote')}</p>` : nothing}</section>
      <section><h3>${this.text('genDevtoolsDirty')}</h3>${this.renderList(this.dirtyPointers())}</section>
    `;
  }

  private renderEvents(): TemplateResult {
    const entries = this.log.entries();
    const time = this.timeFormatter();
    const mask = this.text('genDevtoolsRedacted');
    const fallback = this.text('genDevtoolsUnreadable');
    const count = resolveLyraScopedString(this, 'genDevtoolsEventCount', EVENT_COUNT, this.strings, undefined, {
      count: this.formatNumber(entries.length), capacity: this.formatNumber(this.log.capacity), pluralCount: this.log.capacity,
    });
    return html`
      <section>
        <h3>${this.text('genDevtoolsEventLog')}</h3>
        <p class="quiet">${count}</p>
        <button part="action" type="button" ?disabled=${!entries.length} @click=${() => this.clearLog()}>${this.text('genDevtoolsClearLog')}</button>
      </section>
      <section>
        ${entries.length ? html`
          <table>
            <thead><tr><th scope="col">${this.text('genDevtoolsEventTime')}</th><th scope="col">${this.text('genDevtoolsEventType')}</th><th scope="col">${this.text('genDevtoolsEventDetail')}</th></tr></thead>
            <tbody>${[...entries].reverse().map(entry => html`<tr><td><time datetime=${new Date(entry.time).toISOString()}>${time.format(entry.time)}</time></td><td><code>${entry.type}</code></td><td><pre>${displayDetail(entry.summary, mask, fallback)}</pre></td></tr>`)}</tbody>
          </table>` : html`<p class="quiet">${this.text('genDevtoolsNoEvents')}</p>`}
      </section>
    `;
  }

  private renderCatalog(): TemplateResult {
    const catalog = this.target?.catalog;
    if (!catalog) return html`<p class="quiet">${this.text('genDevtoolsNoTarget')}</p>`;
    const roles = catalogRoles(catalog);
    const yes = this.text('genDevtoolsYes');
    const no = this.text('genDevtoolsNo');
    return html`
      <section><dl><dt>${this.text('genDevtoolsCatalogId')}</dt><dd><code>${roles.id}@${roles.version}</code></dd></dl></section>
      <section>
        <h3>${this.text('genDevtoolsRoles')}</h3>
        <table>
          <thead><tr><th scope="col">${this.text('genDevtoolsRoleName')}</th><th scope="col">${this.text('genDevtoolsRoleTag')}</th><th scope="col">${this.text('genDevtoolsRolePurpose')}</th><th scope="col">${this.text('genDevtoolsRoleInteractive')}</th></tr></thead>
          <tbody>${roles.components.map(role => html`<tr><td><code>${role.name}</code></td><td><code>${role.tag}</code></td><td>${role.fieldPurpose ?? '—'}</td><td>${role.interactive ? yes : no}</td></tr>`)}</tbody>
        </table>
      </section>
      <section>
        <h3>${this.text('genDevtoolsActions')}</h3>
        ${roles.actions.length ? html`
          <table>
            <thead><tr><th scope="col">${this.text('genDevtoolsActions')}</th><th scope="col">${this.text('genDevtoolsActionConfirm')}</th></tr></thead>
            <tbody>${roles.actions.map(action => html`<tr><td><code>${action.name}</code></td><td>${action.confirm ? yes : no}</td></tr>`)}</tbody>
          </table>` : html`<p class="quiet">${this.text('genDevtoolsNone')}</p>`}
      </section>
    `;
  }

  private formatNumber(value: number): string {
    return this.formatLocaleNumber(value);
  }

  /** The event-time formatter, rebuilt only when the effective locale changes. */
  private timeFormatter(): Intl.DateTimeFormat {
    const locale = formattingLocale(this.effectiveLocale);
    if (this.timeFormat?.locale !== locale) this.timeFormat = { locale, format: new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3 }) };
    return this.timeFormat.format;
  }
}

declare global {
  interface HTMLElementTagNameMap { 'lr-gen-devtools': LyraGenDevtoolsElement }
}

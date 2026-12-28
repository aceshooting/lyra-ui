import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { createCatalog, dashboardCatalog, initialCatalog } from '../../src/catalog.js';
import { mediaComponents } from '../../src/catalogs/answers-media.js';
import { liveDashboardCatalog } from '../../src/live-dashboard-catalog.js';
import {
  admitViewTransition,
  isActionAllowed,
  parseResetPointers,
  resetFormState,
  syncAdoptedViewStyles,
  type GenViewAdmissionHost,
  type GenViewResetHost,
} from '../../src/gen-view-admission.js';
import { PanelEditController, type GenViewEditContext } from '../../src/gen-view-edit.js';
import {
  RevisionSettlement,
  convertExportTree,
  formatComputed,
  liveNodeTextOf,
  nodePathIn,
  requestFrame,
  type LoadState,
  type PreparedNode,
} from '../../src/gen-view-helpers.js';
import {
  SurfaceEventContainment,
  captureSurfaceFocus,
  installNodeEvents,
  restoreOrRescueFocus,
  type GenViewInteractionHost,
} from '../../src/gen-view-interaction.js';
import {
  evaluateReadiness,
  nextRenderFrame,
  prepareNode,
  prepareTree,
  type GenViewPrepareContext,
  type GenViewReadinessHost,
} from '../../src/gen-view-render.js';
import { LyraGenDevtoolsElement } from '../../src/devtools.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import { LiveValues } from '../../src/live-values.js';
import { QueryRuns } from '../../src/query-runs.js';
import { assignProperties, type RenderedNode } from '../../src/rendered-node.js';
import { createSnapshot, createSurfaceState, type LyraGenSurfaceState } from '../../src/runtime.js';
import { resolveLimits } from '../../src/schema.js';
import { renderGenSnapshot, restoreGenSnapshotElement } from '../../src/ssr.js';
import type { JsonValue, LyraGenCatalog, LyraGenComponent, LyraGenDiagnostic, LyraGenNode, LyraGenView } from '../../src/types.js';

void LyraGenViewElement;
void LyraGenDevtoolsElement;

const limits = Object.freeze(resolveLimits());

function makeSimpleView(surfaceId = 'internals', revision = 1, root?: LyraGenNode): LyraGenView {
  return {
    version: '1',
    surfaceId,
    revision,
    catalog: { id: initialCatalog.id, version: initialCatalog.version },
    root: root ?? { id: 'root', type: 'text', text: 'hello' },
  };
}

describe('gen-view interaction, admission, edit, render, helpers, devtools, and SSR edges', () => {
  it('SurfaceEventContainment ignores empty and lr-gen-* names and attaches queued extra events', () => {
    const containment = new SurfaceEventContainment();
    containment.contain('');
    containment.contain('lr-gen-ready');
    containment.contain('custom-bubble');
    containment.contain('custom-bubble');

    const parent = document.createElement('div');
    const surface = document.createElement('div');
    const child = document.createElement('button');
    surface.append(child);
    parent.append(surface);
    document.body.append(parent);
    try {
      let leaked = 0;
      let genLeaked = 0;
      parent.addEventListener('custom-bubble', () => { leaked++; });
      parent.addEventListener('lr-gen-ready', () => { genLeaked++; });
      containment.attach(surface);
      containment.attach(surface);
      child.dispatchEvent(new CustomEvent('custom-bubble', { bubbles: true }));
      child.dispatchEvent(new CustomEvent('lr-gen-ready', { bubbles: true }));
      expect(leaked).to.equal(0);
      expect(genLeaked).to.equal(1);
    } finally {
      parent.remove();
    }
  });

  it('installNodeEvents enforces stillCurrent across binding errors, missing schemas, and limit failures', () => {
    const customDef: LyraGenComponent = {
      tag: 'input',
      properties: {
        first: { type: 'string', maxLength: 4 },
        second: { type: 'string', maxLength: 4 },
      },
      bindings: {
        first: { event: 'input', property: 'value', fromEvent: () => { throw new Error('boom'); } },
        missing: { event: 'input', property: 'value' },
        second: { event: 'input', property: 'value' },
      },
    };
    const customCatalog: LyraGenCatalog = {
      id: 'interaction-edges',
      version: '1',
      components: { field: customDef },
    };
    const view: LyraGenView = {
      version: '1',
      surfaceId: 'edge',
      revision: 0,
      catalog: { id: customCatalog.id, version: customCatalog.version },
      root: {
        id: 'f1',
        type: 'field',
        bindings: { first: '/first', missing: '/missing', second: '/second' },
      },
    };
    const state = createSurfaceState(view);

    const makeHost = (onReport: (code: string) => void, onEmitState: () => void, resolved = limits) => {
      const element = document.createElement('input');
      const record: RenderedNode = {
        node: view.root,
        definition: customDef,
        element,
        ready: true,
        defaults: new Map(),
        assigned: new Set(),
      };
      const nodes = new Map<string, RenderedNode>([['f1', record]]);
      let connected = true;
      let localState: LyraGenSurfaceState = state;
      const reported: string[] = [];
      const host: GenViewInteractionHost & { disconnect(): void; reported: string[] } = {
        get isConnected() { return connected; },
        invalid: false,
        generation: 1,
        showsAccepted: true,
        acceptedPreview: false,
        accepted: view,
        acceptedSource: view,
        acceptedCatalog: customCatalog,
        committedSource: view,
        viewSource: view,
        document: view,
        catalog: customCatalog,
        bindingState: {},
        processedBindingState: {},
        limits: undefined,
        processedLimits: undefined,
        resolvedLimits: resolved,
        controlled: false,
        enabledActions: undefined,
        confirmAction: undefined,
        get localState() { return localState; },
        nodes,
        confirmations: new Map(),
        formResets: undefined,
        containEvent: () => {},
        setLocalState: next => { localState = next; },
        clearFailedNodes: () => {},
        cancelConfirmations: () => {},
        emitState: () => { onEmitState(); },
        emitAction: () => {},
        emitError: () => {},
        report: (_key, code) => { reported.push(code); onReport(code); },
        resetForm: () => {},
        requestUpdate: () => {},
        disconnect: () => { connected = false; },
        reported,
      };
      installNodeEvents(host, record);
      return { host, element };
    };

    // 1) fromEvent throws and report listener disconnects host -> stops immediately.
    const firstCase = makeHost(() => { firstCase.host.disconnect(); }, () => {});
    firstCase.element.dispatchEvent(new Event('input'));
    expect(firstCase.host.reported).to.deep.equal(['state.schema']);

    // 2) Missing property schema fails schema validation; report listener disconnects host -> stops.
    const missingDef: LyraGenComponent = {
      tag: 'input',
      properties: { second: { type: 'string', maxLength: 4 } },
      bindings: {
        missing: { event: 'input', property: 'value' },
        second: { event: 'input', property: 'value' },
      },
    };
    const missingView: LyraGenView = {
      ...view,
      root: { id: 'f1', type: 'field', bindings: { missing: '/missing', second: '/second' } },
    };
    const missingState = createSurfaceState(missingView);
    const missingEl = document.createElement('input');
    const missingRecord: RenderedNode = { node: missingView.root, definition: missingDef, element: missingEl, ready: true, defaults: new Map(), assigned: new Set() };
    let missingConnected = true;
    const missingReported: string[] = [];
    const missingHost: GenViewInteractionHost = {
      get isConnected() { return missingConnected; },
      invalid: false, generation: 1, showsAccepted: true, acceptedPreview: false,
      accepted: missingView, acceptedSource: missingView, acceptedCatalog: customCatalog, committedSource: missingView,
      viewSource: missingView, document: missingView, catalog: customCatalog,
      bindingState: {}, processedBindingState: {}, limits: undefined, processedLimits: undefined,
      resolvedLimits: limits, controlled: false, enabledActions: undefined, confirmAction: undefined,
      localState: missingState, nodes: new Map([['f1', missingRecord]]), confirmations: new Map(), formResets: undefined,
      containEvent: () => {}, setLocalState: () => {}, clearFailedNodes: () => {}, cancelConfirmations: () => {},
      emitState: () => {}, emitAction: () => {}, emitError: () => {},
      report: (_key, code) => { missingReported.push(code); missingConnected = false; },
      resetForm: () => {}, requestUpdate: () => {},
    };
    installNodeEvents(missingHost, missingRecord);
    missingEl.dispatchEvent(new Event('input'));
    expect(missingReported).to.deep.equal(['state.schema']);

    // 3) First binding's fromEvent disconnects host and returns undefined -> loop continues and second iteration hits stillCurrent() at top of loop (L175).
    const disconnectDef: LyraGenComponent = {
      tag: 'input',
      properties: { first: { type: 'string', maxLength: 100 }, second: { type: 'string', maxLength: 100 } },
      bindings: {
        first: { event: 'input', property: 'value', fromEvent: () => { twoConnected = false; return undefined; } },
        second: { event: 'input', property: 'value' },
      },
    };
    const twoView: LyraGenView = { ...view, root: { id: 'f1', type: 'field', bindings: { first: '/first', second: '/second' } } };
    const twoState = createSurfaceState(twoView);
    const twoEl = document.createElement('input');
    twoEl.value = 'ok';
    const twoRec: RenderedNode = { node: twoView.root, definition: disconnectDef, element: twoEl, ready: true, defaults: new Map(), assigned: new Set() };
    let twoConnected = true;
    let emitted = 0;
    const twoHost: GenViewInteractionHost = {
      get isConnected() { return twoConnected; },
      invalid: false, generation: 1, showsAccepted: true, acceptedPreview: false,
      accepted: twoView, acceptedSource: twoView, acceptedCatalog: customCatalog, committedSource: twoView,
      viewSource: twoView, document: twoView, catalog: customCatalog,
      bindingState: {}, processedBindingState: {}, limits: undefined, processedLimits: undefined,
      resolvedLimits: limits, controlled: false, enabledActions: undefined, confirmAction: undefined,
      localState: twoState, nodes: new Map([['f1', twoRec]]), confirmations: new Map(), formResets: undefined,
      containEvent: () => {}, setLocalState: () => {}, clearFailedNodes: () => {}, cancelConfirmations: () => {},
      emitState: () => { emitted++; }, emitAction: () => {}, emitError: () => {},
      report: () => {}, resetForm: () => {}, requestUpdate: () => {},
    };
    installNodeEvents(twoHost, twoRec);
    twoEl.dispatchEvent(new Event('input'));
    expect(emitted).to.equal(0);

    // 4) state.limit failure (value and schema pass validateSchema, total state exceeds maxBytes) where report disconnects host (hits stillCurrent() after state.limit).
    const twoDef: LyraGenComponent = {
      tag: 'input',
      properties: { first: { type: 'string' }, second: { type: 'string' } },
      bindings: { first: { event: 'input', property: 'value' }, second: { event: 'input', property: 'value' } },
    };
    const limitState = createSurfaceState(twoView, { second: '0'.repeat(40) });
    const limitEl = document.createElement('input');
    limitEl.value = 'ok';
    const limitRec: RenderedNode = { node: twoView.root, definition: twoDef, element: limitEl, ready: true, defaults: new Map(), assigned: new Set() };
    let limitConnected = true;
    const limitReported: string[] = [];
    const tightLimits = Object.freeze({ ...limits, maxBytes: 40 });
    const limitHost: GenViewInteractionHost = {
      get isConnected() { return limitConnected; },
      invalid: false, generation: 1, showsAccepted: true, acceptedPreview: false,
      accepted: twoView, acceptedSource: twoView, acceptedCatalog: customCatalog, committedSource: twoView,
      viewSource: twoView, document: twoView, catalog: customCatalog,
      bindingState: {}, processedBindingState: {}, limits: tightLimits, processedLimits: tightLimits,
      resolvedLimits: tightLimits, controlled: false, enabledActions: undefined, confirmAction: undefined,
      localState: limitState, nodes: new Map([['f1', limitRec]]), confirmations: new Map(), formResets: undefined,
      containEvent: () => {}, setLocalState: () => {}, clearFailedNodes: () => {}, cancelConfirmations: () => {},
      emitState: () => {}, emitAction: () => {}, emitError: () => {},
      report: (_key, code) => { limitReported.push(code); limitConnected = false; },
      resetForm: () => {}, requestUpdate: () => {},
    };
    installNodeEvents(limitHost, limitRec);
    limitEl.dispatchEvent(new Event('input'));
    expect(limitReported).to.deep.equal(['state.limit']);
  });

  it('installNodeEvents guards disconnected hosts, submit payload failures, and disconnects inside eventPayload', async () => {
    let disconnectDuringPayload: (() => void) | undefined;
    const payloadCatalog = createCatalog({
      id: 'action-edges',
      version: '1',
      components: {
        form: { tag: 'form', properties: {}, events: ['submit'] },
        trigger: {
          tag: 'button',
          properties: {},
          events: ['click'],
          eventPayload: () => { disconnectDuringPayload?.(); return { ok: true }; },
        },
      },
      actions: {
        save: { payload: { type: 'object', properties: { ok: { type: 'boolean' } } } },
      },
    });
    const formView: LyraGenView = {
      version: '1', surfaceId: 'act', revision: 0,
      catalog: { id: payloadCatalog.id, version: payloadCatalog.version },
      root: { id: 'f', type: 'form', action: { name: 'save' } },
    };
    const triggerView: LyraGenView = {
      version: '1', surfaceId: 'act', revision: 0,
      catalog: { id: payloadCatalog.id, version: payloadCatalog.version },
      root: { id: 'b', type: 'trigger', action: { name: 'save' } },
    };
    const reported: string[] = [];
    let emitted = 0;

    // 1) Disconnected host ignores action events before reporting.
    const disconnectedRecord: RenderedNode = { node: formView.root, definition: payloadCatalog.components['form']!, element: document.createElement('form'), ready: true, defaults: new Map(), assigned: new Set() };
    const disconnectedHost: GenViewInteractionHost = {
      isConnected: false, invalid: false, generation: 1, showsAccepted: true, acceptedPreview: false,
      accepted: formView, acceptedSource: formView, acceptedCatalog: payloadCatalog, committedSource: formView,
      viewSource: formView, document: formView, catalog: payloadCatalog,
      bindingState: {}, processedBindingState: {}, limits: undefined, processedLimits: undefined,
      resolvedLimits: limits, controlled: false, enabledActions: ['save'], confirmAction: undefined,
      localState: createSurfaceState(formView), nodes: new Map([['f', disconnectedRecord]]), confirmations: new Map(), formResets: undefined,
      containEvent: () => {}, setLocalState: () => {}, clearFailedNodes: () => {}, cancelConfirmations: () => {},
      emitState: () => {}, emitAction: () => { emitted++; }, emitError: () => {},
      report: (_key, code) => { reported.push(code); }, resetForm: () => {}, requestUpdate: () => {},
    };
    installNodeEvents(disconnectedHost, disconnectedRecord);
    disconnectedRecord.element.dispatchEvent(new Event('submit', { cancelable: true }));
    await Promise.resolve();
    expect(reported).to.deep.equal([]);
    expect(emitted).to.equal(0);

    // 2) Submit where createSurfaceState throws (host localState values exceed tight maxBytes) reports action.payload.
    const formRecord: RenderedNode = { node: formView.root, definition: payloadCatalog.components['form']!, element: document.createElement('form'), ready: true, defaults: new Map(), assigned: new Set() };
    const oversizedState = { ...createSurfaceState(formView), values: { big: 'x'.repeat(200) } };
    const submitHost: GenViewInteractionHost = {
      ...disconnectedHost,
      isConnected: true,
      resolvedLimits: Object.freeze({ ...limits, maxBytes: 10 }),
      localState: oversizedState,
      nodes: new Map([['f', formRecord]]),
    };
    installNodeEvents(submitHost, formRecord);
    formRecord.element.dispatchEvent(new Event('submit', { cancelable: true }));
    await Promise.resolve();
    expect(reported).to.deep.equal(['action.payload']);

    // 3) eventPayload disconnects host before emitAction -> action is suppressed.
    const triggerRecord: RenderedNode = { node: triggerView.root, definition: payloadCatalog.components['trigger']!, element: document.createElement('button'), ready: true, defaults: new Map(), assigned: new Set() };
    let liveConnected = true;
    disconnectDuringPayload = () => { liveConnected = false; };
    const payloadHost: GenViewInteractionHost = {
      ...disconnectedHost,
      get isConnected() { return liveConnected; },
      accepted: triggerView, acceptedSource: triggerView, committedSource: triggerView, viewSource: triggerView, document: triggerView,
      localState: createSurfaceState(triggerView),
      nodes: new Map([['b', triggerRecord]]),
    };
    installNodeEvents(payloadHost, triggerRecord);
    triggerRecord.element.dispatchEvent(new Event('click'));
    await Promise.resolve();
    expect(emitted).to.equal(0);
  });

  it('restoreOrRescueFocus rescues into light-DOM children, non-gen-id focus, and direct surface buttons', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const surface = document.createElement('div');
    surface.setAttribute('part', 'surface');
    shadow.append(surface);

    // Case 1: focus on an element outside [data-gen-id] (previousIndex < 0), then removed -> rescues into light-DOM child inside surviving container.
    const orphanButton = document.createElement('button');
    orphanButton.textContent = 'Orphan';
    const container = document.createElement('div');
    container.dataset['genId'] = 'box';
    const innerBtn = document.createElement('button');
    innerBtn.textContent = 'Inside box';
    container.append(innerBtn);
    surface.append(orphanButton, container);
    orphanButton.focus();
    const capturedOrphan = captureSurfaceFocus(shadow, surface);
    expect(capturedOrphan.hadFocus).to.equal(true);
    expect(capturedOrphan.previousIndex).to.equal(-1);
    orphanButton.remove();
    restoreOrRescueFocus(capturedOrphan, shadow, surface);
    expect(shadow.activeElement).to.equal(innerBtn);

    // Case 2: surviving [data-gen-id] has an open shadowRoot with a focusable button -> rescues into shadowRoot child (lines 378-380).
    const shadowHost = document.createElement('div');
    shadowHost.dataset['genId'] = 'shadow-box';
    const innerShadow = shadowHost.attachShadow({ mode: 'open' });
    const shadowBtn = document.createElement('button');
    shadowBtn.textContent = 'Shadow child';
    innerShadow.append(shadowBtn);
    surface.append(shadowHost);
    const capturedForShadow = captureSurfaceFocus(shadow, surface);
    container.remove();
    restoreOrRescueFocus(capturedForShadow, shadow, surface);
    expect(innerShadow.activeElement).to.equal(shadowBtn);

    // Case 3: surviving [data-gen-id] has no focusable children, but surface holds a direct toolbar button -> rescues to surface button.
    const toolbarBtn = document.createElement('button');
    toolbarBtn.textContent = 'Surface toolbar';
    const deadNode = document.createElement('div');
    deadNode.dataset['genId'] = 'empty';
    surface.append(deadNode, toolbarBtn);
    const capturedShadow = captureSurfaceFocus(shadow, surface);
    shadowHost.remove();
    restoreOrRescueFocus(capturedShadow, shadow, surface);
    expect(shadow.activeElement).to.equal(toolbarBtn);
  });

  it('gen-view-admission handles missing adoptedStyleSheets, unexpected adoption errors, hostile actions, reset pointers, and admission catch paths', () => {
    // syncAdoptedViewStyles null / unsupported root & unexpected error rethrow
    const existing: CSSStyleSheet[] = [];
    expect(syncAdoptedViewStyles(null, [], existing)).to.equal(existing);
    expect(syncAdoptedViewStyles({} as ShadowRoot, [], existing)).to.equal(existing);
    const throwingRoot = {
      get adoptedStyleSheets() { return []; },
      set adoptedStyleSheets(_value: CSSStyleSheet[]) { throw new RangeError('unexpected'); },
    } as unknown as ShadowRoot;
    expect(() => syncAdoptedViewStyles(throwingRoot, [new CSSStyleSheet()], [])).to.throw(RangeError);
    const primitiveThrowRoot = {
      get adoptedStyleSheets() { return []; },
      set adoptedStyleSheets(_value: CSSStyleSheet[]) { throw 'string-error'; },
    } as unknown as ShadowRoot;
    expect(() => syncAdoptedViewStyles(primitiveThrowRoot, [new CSSStyleSheet()], [])).to.throw('string-error');

    // isActionAllowed non-array & revoked proxy
    expect(isActionAllowed('save', 'save')).to.equal(false);
    const { proxy: revokedActions, revoke } = Proxy.revocable(['save'], {});
    revoke();
    expect(isActionAllowed(revokedActions, 'save')).to.equal(false);

    // parseResetPointers non-iterable object
    expect(parseResetPointers({ notIterable: true })).to.equal('invalid');

    // resetFormState missing node id
    const resetHost: GenViewResetHost = {
      accepted: makeSimpleView(),
      isConnected: true,
      controlled: false,
      localState: undefined,
      bindingState: {},
      resolvedLimits: limits,
      nodes: new Map(),
      setLocalState: () => {},
      clearFailedNodes: () => {},
      cancelConfirmations: () => {},
      emitState: () => {},
      requestUpdate: () => {},
      reportInvalidState: () => {},
    };
    expect(resetFormState(resetHost, 'missing-form')).to.equal(undefined);

    // admitViewTransition: reconcileSurfaceState failure, fullAdmission catch, and stateAdmission catch
    const rev1 = makeSimpleView('s', 1);
    const rev2 = makeSimpleView('s', 2);
    const makeAdmissionHost = (overrides: Partial<GenViewAdmissionHost>) => {
      const rejected: (readonly LyraGenDiagnostic[])[] = [];
      const host: GenViewAdmissionHost & { rejected: (readonly LyraGenDiagnostic[])[] } = {
        document: rev2,
        partial: undefined,
        previewing: false,
        viewSource: rev2,
        catalog: initialCatalog,
        bindingState: {},
        controlled: false,
        recovery: 'strict',
        legacy: false,
        resolvedLimits: limits,
        settlement: new RevisionSettlement(),
        committed: undefined,
        loads: new Map(),
        nodes: new Map(),
        failedNodes: new Map(),
        generation: 0,
        invalid: false,
        accepted: undefined,
        acceptedSource: undefined,
        acceptedCatalog: undefined,
        acceptedPreview: false,
        committedBase: undefined,
        localState: undefined,
        admittedBindings: undefined,
        snapshotRestore: undefined,
        setPreviewNodes: () => {},
        clearReportedCut: () => {},
        clearFailedNodes: () => {},
        cancelConfirmations: () => {},
        forgetLiveRefusals: () => {},
        retryFailedQueries: () => {},
        definitionOf: node => initialCatalog.components[node.type]!,
        announceSettled: () => {},
        stillAdmitting: () => true,
        emitWarning: () => {},
        rejectView: diagnostics => { host.invalid = true; rejected.push(diagnostics); },
        rejected,
        ...overrides,
      };
      return host;
    };

    // 1) reconcileSurfaceState fails because committed.state has a mismatched revision.
    const badState = { ...createSurfaceState(rev1), revision: 99 };
    const reconcileHost = makeAdmissionHost({ committed: { view: rev1, state: badState } });
    admitViewTransition(reconcileHost, new Map([['document', rev1]]));
    expect(reconcileHost.rejected[0]?.[0]?.code).to.equal('revision.conflict');

    // 2) fullAdmission catch when definitionOf throws inside try block.
    const fullCatchHost = makeAdmissionHost({
      definitionOf: () => { throw new Error('catalog lookup failed'); },
    });
    admitViewTransition(fullCatchHost, new Map([['document', undefined]]));
    expect(fullCatchHost.rejected[0]?.[0]?.code).to.equal('state.invalid');

    // 3) stateAdmission catch when createSurfaceState throws on an invalid pointer in accepted bindings.
    const badPointerView: LyraGenView = {
      ...rev1,
      root: {
        id: 'a',
        type: 'input',
        props: { label: 'A', value: 'x' },
        bindings: { value: 'not-a-json-pointer' },
      },
    };
    const stateCatchHost = makeAdmissionHost({
      document: badPointerView,
      viewSource: badPointerView,
      accepted: badPointerView,
      acceptedSource: badPointerView,
      acceptedCatalog: initialCatalog,
      bindingState: { a: 'x' },
    });
    admitViewTransition(stateCatchHost, new Map([['bindingState', {}]]));
    expect(stateCatchHost.rejected[0]?.[0]?.code).to.equal('state.invalid');
  });

  it('PanelEditController handles last-panel focus rescue, disappearing title button, and disabled toolbars', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const controller = new PanelEditController();
    const noTitleCatalog = createCatalog({
      id: 'no-title-panels',
      version: '1',
      components: {
        board: { tag: 'div', properties: {}, children: ['panel'] },
        panel: { tag: 'section', properties: {} },
      },
    });
    const makePanelView = (catalog: LyraGenCatalog, revision: number, ids: string[]): LyraGenView => ({
      version: '1',
      surfaceId: 'edit-edge',
      revision,
      catalog: { id: catalog.id, version: catalog.version },
      root: {
        id: 'board',
        type: 'board',
        children: ids.map(id => ({ id, type: 'panel', ...(catalog === liveDashboardCatalog ? { props: { label: id } } : {}) })),
      },
    });
    const elements = new Map<string, HTMLElement>();
    const makeNodes = (view: LyraGenView, catalog: LyraGenCatalog): Map<string, RenderedNode> => {
      const map = new Map<string, RenderedNode>();
      const boardEl = elements.get('board') ?? document.createElement('div');
      elements.set('board', boardEl);
      if (!boardEl.isConnected) shadow.append(boardEl);
      map.set('board', { node: view.root, definition: catalog.components['board']!, element: boardEl, ready: true, defaults: new Map(), assigned: new Set() });
      for (const child of view.root.children ?? []) {
        let el = elements.get(child.id);
        if (!el) { el = document.createElement('div'); elements.set(child.id, el); boardEl.append(el); }
        map.set(child.id, { node: child, definition: catalog.components['panel']!, element: el, ready: true, defaults: new Map(), assigned: new Set() });
      }
      return map;
    };
    const makeCtx = (view: LyraGenView, catalog: LyraGenCatalog): GenViewEditContext => ({
      ownerDocument: document,
      editable: true,
      rtl: false,
      view,
      catalog,
      nodes: makeNodes(view, catalog),
      localize: key => key,
      activeElement: () => shadow.activeElement,
      canEmit: () => true,
      emitPatch: () => {},
    });

    // Start with 2 panels (a, b): focus a's edit-move-later, then reorder so a becomes last (laterDisabling with earlier enabled).
    const v1 = makePanelView(liveDashboardCatalog, 1, ['a', 'b']);
    controller.sync(makeCtx(v1, liveDashboardCatalog));
    const barA = controller.toolbarFor('a')!;
    const aLater = barA.querySelector<HTMLButtonElement>('[part~="edit-move-later"]')!;
    aLater.focus();
    const v2 = makePanelView(liveDashboardCatalog, 2, ['b', 'a']);
    controller.sync(makeCtx(v2, liveDashboardCatalog));
    expect(shadow.activeElement).to.equal(barA.querySelector('[part~="edit-move-earlier"]'));

    // Now focus a's edit-move-earlier, then drop b so a is the sole panel (earlierDisabling AND later disabled!).
    const aEarlier = barA.querySelector<HTMLButtonElement>('[part~="edit-move-earlier"]')!;
    aEarlier.focus();
    const v3 = makePanelView(liveDashboardCatalog, 3, ['a']);
    controller.sync(makeCtx(v3, liveDashboardCatalog));
    expect(shadow.activeElement).to.equal(barA.querySelector('[part~="edit-title"]'));

    // Also test laterDisabling when earlier is ALSO disabled (focus a's edit-move-later in [a, b], then drop b -> sole panel [a]).
    const v3b = makePanelView(liveDashboardCatalog, 3, ['a', 'b']);
    controller.sync(makeCtx(v3b, liveDashboardCatalog));
    barA.querySelector<HTMLButtonElement>('[part~="edit-move-later"]')!.focus();
    const v3c = makePanelView(liveDashboardCatalog, 4, ['a']);
    controller.sync(makeCtx(v3c, liveDashboardCatalog));
    expect(shadow.activeElement).to.equal(barA.querySelector('[part~="edit-title"]'));

    // Open title editor on a, focus input, then switch to noTitleCatalog so restoreButtonNodeId falls back to first focusable button.
    barA.querySelector<HTMLButtonElement>('[part~="edit-title"]')!.click();
    const input = barA.querySelector<HTMLInputElement>('[part="edit-title-input"]')!;
    input.focus();
    const v4 = makePanelView(noTitleCatalog, 5, ['a']);
    controller.sync(makeCtx(v4, noTitleCatalog));
    expect(shadow.activeElement).to.equal(barA.querySelector('[part~="edit-remove"]'));

    // Keydown without data-gen-edit-for still moves focus cleanly.
    const v5 = makePanelView(liveDashboardCatalog, 6, ['a', 'b']);
    controller.sync(makeCtx(v5, liveDashboardCatalog));
    const barB = controller.toolbarFor('b')!;
    delete barB.dataset['genEditFor'];
    const bEarlier = barB.querySelector<HTMLButtonElement>('[part~="edit-move-earlier"]')!;
    bEarlier.focus();
    bEarlier.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(shadow.activeElement).to.equal(barB.querySelector('[part~="edit-title"]'));

    // Toolbar where every button is disabled and one has no part attribute hits actionPartOf(undefined), empty part, and empty enabled list.
    const extraBtn = document.createElement('button');
    barB.append(extraBtn);
    for (const btn of barB.querySelectorAll('button')) btn.disabled = true;
    const v6 = makePanelView(liveDashboardCatalog, 7, ['a', 'b']);
    controller.sync(makeCtx(v6, liveDashboardCatalog));
    extraBtn.disabled = false;
    controller.sync(makeCtx(v6, liveDashboardCatalog));
    extraBtn.remove();
    // All buttons disabled on a non-title panel when syncing action mode:
    for (const btn of barB.querySelectorAll('button')) btn.disabled = true;
    barB.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    controller.clear();
  });

  it('gen-view-helpers, gen-view-render, and rendered-node cover fallback paths cleanly', async () => {
    // requestFrame ignores duplicate invocations from both timer and rAF.
    let calls = 0;
    const queued: (() => void)[] = [];
    const fakeWin = {
      document: { visibilityState: 'visible' },
      setTimeout: (cb: () => void) => { queued.push(cb); return 1; },
      requestAnimationFrame: (cb: () => void) => { queued.push(cb); return 2; },
      cancelAnimationFrame: () => {},
      clearTimeout: () => {},
    } as unknown as Window;
    const cancel = requestFrame(fakeWin, () => { calls++; });
    for (const cb of queued) cb();
    cancel();
    expect(calls).to.equal(1);

    // formatComputed returns undefined when numberFormatter throws on unsupported format options.
    expect(formatComputed({ style: 'unit', unit: 'not-a-valid-unit' } as never, 10, 'en')).to.equal(undefined);
    expect(nodePathIn(undefined, 'x')).to.equal('');

    // convertExportTree without preparedInputs/props and liveNodeTextOf without preparedInputs.
    const plainNode: LyraGenNode = { id: 'p', type: 'text' };
    const plainRec: RenderedNode = { node: plainNode, definition: initialCatalog.components['text']!, element: document.createElement('p'), ready: true, defaults: new Map(), assigned: new Set() };
    const prepared: PreparedNode = { record: plainRec, next: plainRec, loading: { status: 'ready', generation: 1 }, fresh: false, children: [], canAssemble: false };
    expect(convertExportTree(prepared, new Map())).to.deep.equal({ id: 'p', type: 'text' });
    for (const status of ['error', 'loading'] as const) {
      const unready: PreparedNode = { ...prepared, record: { ...plainRec, ready: false }, loading: { status, generation: 1 } };
      expect(convertExportTree(unready, new Map())?.id, status).to.equal(status === 'error' ? undefined : 'p');
    }
    expect(liveNodeTextOf(plainRec)).to.equal('');

    // assignProperties handles record.prepared === undefined.
    assignProperties(plainRec);

    // prepareTree reusePrepared skips reuse when definition changes, and prepareNode resolves item ref outside repeat as undefined.
    const altTextDef: LyraGenComponent = { ...initialCatalog.components['text']! };
    const itemRefNode: LyraGenNode = {
      id: 'n1',
      type: 'text',
      text: 'hi',
      visible: { source: 'item', pointer: '/flag', op: 'truthy' },
    };
    const oldRec: RenderedNode = { node: itemRefNode, definition: initialCatalog.components['text']!, element: document.createElement('p'), ready: true, defaults: new Map(), assigned: new Set() };
    let items = new Map<string, JsonValue>();
    const ctx: GenViewPrepareContext = {
      ownerDocument: document,
      nodes: new Map([['n1', oldRec]]),
      failedNodes: new Map(),
      conditionHidden: new WeakSet(),
      partialBusy: new WeakSet(),
      previewNodes: new Set(),
      stateValues: {},
      live: new LiveValues(() => false),
      liveData: {},
      queries: new QueryRuns(() => limits, () => {}),
      functions: undefined,
      locale: 'en',
      resolvedLimits: limits,
      setItemValues: next => { items = next; },
      getItemValue: id => items.get(id),
      setItemValue: (id, value) => { items.set(id, value); },
      definitionOf: () => altTextDef,
      load: (): LoadState => ({ status: 'ready', generation: 1 }),
      installEvents: () => {},
      fallbackPart: () => 'loading',
      message: key => key,
      failNode: () => { throw new Error('unexpected fail'); },
      forwardStrings: () => {},
    };
    const gen = prepareTree(ctx, itemRefNode, { state: false, live: false, queries: new Set(), items: new Map() });
    let step = gen.next();
    while (!step.done) step = gen.next();
    expect(step.value.root.next.hidden).to.equal(true);
    expect(prepareNode(ctx, itemRefNode).next.hidden).to.equal(true);

    // nextRenderFrame resolves immediately when aborted or document has no defaultView.
    const ac = new AbortController();
    ac.abort();
    await nextRenderFrame(document, ac.signal);
    const detachedDoc = document.implementation.createHTMLDocument('detached');
    await nextRenderFrame(detachedDoc, new AbortController().signal);

    // evaluateReadiness returns early when not accepted/invalid/disconnected.
    const readinessHost: GenViewReadinessHost = {
      accepted: undefined, invalid: false, isConnected: true, generation: 1,
      viewSource: undefined, catalog: initialCatalog, bindingState: {}, limits: undefined,
      recovery: 'strict', acceptedPreview: false, nodes: new Map(), loads: new Map(), failedNodes: new Map(),
      settlement: new RevisionSettlement(), readinessTask: undefined, readinessErrorGeneration: undefined,
      emittedReady: undefined, readyView: undefined,
      definitionOf: () => altTextDef, stopReadiness: () => {}, setReadiness: () => {},
      settle: () => {}, emitReady: () => {}, announceSettled: () => {}, report: () => {}, requestUpdate: () => {},
    };
    evaluateReadiness(readinessHost);
  });

  it('lr-gen-view handles missing catalog in restoreSnapshot, initial editable load failure, concurrent edit loads, and liveData on empty view', async () => {
    const view = await fixture<LyraGenViewElement>(html`<lr-gen-view></lr-gen-view>`);
    // restoreSnapshot without a catalog rejects with view.catalog.
    const snap = createSnapshot(makeSimpleView('s', 0));
    const missingCatalog = view.restoreSnapshot(snap);
    expect(missingCatalog.ok).to.equal(false);
    if (!missingCatalog.ok) expect(missingCatalog.diagnostics[0]?.code).to.equal('view.catalog');

    // liveData change on empty view exercises showsAllButLive() false path.
    view.liveData = { metric: 1 };
    await view.updateComplete;
    expect(view.status).to.equal('empty');

    // Initial render with editable=true and failing editModuleLoader hits renderInSlices catch and reports component.load.
    const view2 = await fixture<LyraGenViewElement>(html`<lr-gen-view></lr-gen-view>`);
    const errors: string[] = [];
    view2.addEventListener('lr-gen-error', event => errors.push(...event.detail.diagnostics.map(d => d.code)));
    const internal2 = view2 as unknown as {
      editModuleLoader: () => Promise<unknown>;
      ensureEditController: () => Promise<unknown>;
    };
    const originalLoader = internal2.editModuleLoader;
    internal2.editModuleLoader = () => Promise.reject(new Error('chunk unavailable'));
    view2.editable = true;
    view2.catalog = liveDashboardCatalog;
    view2.document = {
      version: '1', surfaceId: 'init-edit-fail', revision: 1,
      catalog: { id: liveDashboardCatalog.id, version: liveDashboardCatalog.version },
      root: { id: 'board', type: 'board', children: [{ id: 'p', type: 'panel', props: { label: 'P' } }] },
    };
    await waitUntil(() => view2.status === 'ready', 'view2 ready', { timeout: 5000 });
    expect(errors).to.include('component.load');

    // Concurrent ensureEditController calls share the in-flight promise, then resolve from cache.
    let resolveDeferred!: (mod: unknown) => void;
    let loadCalls = 0;
    internal2.editModuleLoader = () => {
      loadCalls++;
      return new Promise(resolve => { resolveDeferred = resolve; });
    };
    const p1 = internal2.ensureEditController();
    const p2 = internal2.ensureEditController();
    expect(p1).to.equal(p2);
    expect(loadCalls).to.equal(1);
    resolveDeferred(await originalLoader());
    const ctrl1 = await p1;
    const ctrl2 = await internal2.ensureEditController();
    expect(ctrl2).to.equal(ctrl1);

    // Disconnecting while initial editable load rejects suppresses stale component.load report.
    const view3 = await fixture<LyraGenViewElement>(html`<lr-gen-view></lr-gen-view>`);
    const staleErrors: string[] = [];
    view3.addEventListener('lr-gen-error', event => staleErrors.push(...event.detail.diagnostics.map(d => d.code)));
    const internal3 = view3 as unknown as { editModuleLoader: () => Promise<unknown> };
    let rejectStale!: (reason?: unknown) => void;
    internal3.editModuleLoader = () => new Promise((_resolve, reject) => { rejectStale = reject; });
    view3.editable = true;
    view3.catalog = liveDashboardCatalog;
    view3.document = {
      version: '1', surfaceId: 'init-edit-disconnect', revision: 1,
      catalog: { id: liveDashboardCatalog.id, version: liveDashboardCatalog.version },
      root: { id: 'board', type: 'board', children: [{ id: 'p', type: 'panel', props: { label: 'P' } }] },
    };
    await waitUntil(() => Boolean(rejectStale), 'loader started');
    view3.remove();
    rejectStale(new Error('late rejection'));
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(staleErrors).to.deep.equal([]);
  });

  it('lr-gen-devtools handles viewport resize/scroll updates, invalid tab attribute, and actionless catalogs', async () => {
    const view = await fixture<LyraGenViewElement>(
      html`<lr-gen-view .catalog=${initialCatalog} .document=${makeSimpleView('dev', 0)}></lr-gen-view>`,
    );
    await waitUntil(() => view.status === 'ready', 'dev view ready', { timeout: 5000 });
    const devtools = await fixture<LyraGenDevtoolsElement>(html`<lr-gen-devtools tab="catalog" .target=${view}></lr-gen-devtools>`);
    devtools.selectedNodeId = 'root';
    await devtools.updateComplete;
    expect(devtools.shadowRoot!.textContent).to.include(initialCatalog.id);
    // Viewport resize and scroll invoke onViewportChange -> scheduleHighlight.
    window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('scroll'));
    await new Promise(resolve => requestAnimationFrame(() => resolve(undefined)));
    // Invalid tab attribute triggers attributeChangedCallback fallback to View tree.
    devtools.setAttribute('tab', 'nonexistent-tab');
    await devtools.updateComplete;
    expect(devtools.shadowRoot!.textContent).to.include('View tree');
    // Switching target to undefined and a catalog-less target on catalog tab exercises both no-target branches.
    devtools.target = undefined;
    await devtools.updateComplete;
    const bareView = await fixture<LyraGenViewElement>(html`<lr-gen-view></lr-gen-view>`);
    devtools.target = bareView;
    devtools.setAttribute('tab', 'catalog');
    await devtools.updateComplete;
    expect(devtools.shadowRoot!.querySelector('.quiet')).to.not.equal(null);
    devtools.target = view;
    await devtools.updateComplete;
  });

  it('asset-mode media-card loads and renders through its catalog loader in the browser', async () => {
    const base = dashboardCatalog();
    const assetRoles = mediaComponents(base, {
      assets: { 'doc-1': { src: 'https://cdn.example.com/files/doc.pdf', kind: 'file', alt: 'Reviewed document', filename: 'doc.pdf' } },
    });
    const catalog = createCatalog({ ...base, id: `${base.id}+assets`, components: { ...base.components, ...assetRoles } });
    const view: LyraGenView = {
      version: '1', surfaceId: 'media-asset', revision: 0,
      catalog: { id: catalog.id, version: catalog.version },
      root: { id: 'card', type: 'media-card', props: { asset: 'doc-1' } },
    };
    const el = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${catalog} .document=${view}></lr-gen-view>`);
    await waitUntil(() => el.status === 'ready', 'asset media-card ready', { timeout: 5000 });
    expect(el.elementForNode('card')?.localName).to.equal('lr-media-card');
  });

  it('restoreGenSnapshotElement catches unexpected DOM append failures cleanly with ssr.restore', async () => {
    const plain = makeSimpleView('ssr-throw', 0);
    const rendered = renderGenSnapshot(createSnapshot(plain), initialCatalog);
    expect(rendered.ok).to.equal(true);
    const host = await fixture<HTMLElement>(html`<div>${rendered.ok ? rendered.value.template : ''}</div>`);
    const section = host.querySelector('section')!;
    const originalAppend = section.append;
    section.append = () => { throw new Error('DOM append blocked'); };
    try {
      const result = await restoreGenSnapshotElement(section, initialCatalog);
      expect(result.ok).to.equal(false);
      if (!result.ok) expect(result.diagnostics[0]?.code).to.equal('ssr.restore');
    } finally {
      section.append = originalAppend;
    }
  });
});

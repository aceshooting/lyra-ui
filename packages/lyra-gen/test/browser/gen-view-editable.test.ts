import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../lyra-ui/test/wtr-focus.js';
import { setForcedColors } from '../../../lyra-ui/test/wtr-media.js';
import { createCatalog } from '../../src/catalog.js';
import { liveDashboardCatalog } from '../../src/live-dashboard-catalog.js';
import { PanelEditController, type GenViewEditContext } from '../../src/gen-view-edit.js';
import { LyraGenViewElement, type LyraGenPatchRequest } from '../../src/gen-view.js';
import type { RenderedNode } from '../../src/rendered-node.js';
import { applyViewPatch } from '../../src/runtime.js';
import type { LyraGenView } from '../../src/types.js';

void LyraGenViewElement;

const dashboardView = (revision = 2): LyraGenView => ({
  version: '1',
  surfaceId: 'ops-board',
  revision,
  catalog: { id: liveDashboardCatalog.id, version: liveDashboardCatalog.version },
  root: {
    id: 'board',
    type: 'board',
    children: [
      {
        id: 'metrics',
        type: 'metric-row',
        children: [{ id: 'orders', type: 'stat', props: { label: 'Orders', value: 142 } }],
      },
      {
        id: 'panel-a',
        type: 'panel',
        props: { label: 'Revenue' },
        children: [{ id: 'rev-text', type: 'text', text: 'Up 12%' }],
      },
      {
        id: 'panel-b',
        type: 'panel',
        props: { label: 'Latency' },
        children: [{ id: 'lat-text', type: 'text', text: '18 ms' }],
      },
      {
        id: 'panel-c',
        type: 'panel',
        props: { label: 'Errors' },
        children: [{ id: 'err-text', type: 'text', text: '0.1%' }],
      },
    ],
  },
});

const controlsFor = (view: LyraGenViewElement, panelId: string): HTMLElement | null =>
  view.shadowRoot!.querySelector<HTMLElement>(`[part='edit-controls'][data-gen-edit-for='${panelId}']`);

describe('lr-gen-view editable mode', () => {
  it('leaves DOM and behavior unchanged when editable is unset (default false)', async () => {
    const view = await fixture<LyraGenViewElement>(
      html`<lr-gen-view .catalog=${liveDashboardCatalog} .document=${dashboardView()}></lr-gen-view>`,
    );
    await waitUntil(() => view.status === 'ready', 'dashboard ready', { timeout: 5000 });
    expect(view.editable).to.equal(false);
    expect(view.hasAttribute('editable')).to.equal(false);
    expect(view.shadowRoot!.querySelectorAll('[part="edit-controls"]').length).to.equal(0);
    expect(view.shadowRoot!.querySelectorAll('[part~="edit-action"]').length).to.equal(0);
    const panelA = view.elementForNode('panel-a')!;
    expect(panelA.children.length).to.equal(1);
    expect(panelA.children[0]!.getAttribute('data-gen-id')).to.equal('rev-text');
    // Enabling editable lazily attaches toolbars while preserving panel DOM identity.
    panelA.setAttribute('data-sentinel', 'kept-on-enable');
    view.editable = true;
    await view.updateComplete;
    expect(view.shadowRoot!.querySelectorAll('[part="edit-controls"]').length).to.equal(3);
    expect(view.elementForNode('panel-a')!.getAttribute('data-sentinel')).to.equal('kept-on-enable');
  });

  it('draws an icon in every action of the edit bar', async () => {
    const view = await fixture<LyraGenViewElement>(
      html`<lr-gen-view editable .catalog=${liveDashboardCatalog} .document=${dashboardView()}></lr-gen-view>`,
    );
    await waitUntil(() => controlsFor(view, 'panel-b') !== null, 'edit bar', { timeout: 5000 });
    const actions = [...controlsFor(view, 'panel-b')!.querySelectorAll<HTMLElement>('[part~="edit-action"]')];
    expect(actions.map(action => action.getAttribute('part')!.replace('edit-action ', ''))).to.include.members(['edit-move-earlier', 'edit-move-later', 'edit-title', 'edit-remove']);
    for (const action of actions) {
      const name = action.getAttribute('part')!;
      const icon = action.querySelector('svg')!.getBoundingClientRect();
      const box = action.getBoundingClientRect();
      expect(action.textContent!.trim(), name).to.equal('');
      expect(action.getAttribute('aria-label'), name).to.not.equal(null);
      expect(icon.width, name).to.be.greaterThan(5);
      expect(Math.abs(icon.x + icon.width / 2 - box.x - box.width / 2), name).to.be.at.most(0.75);
      expect(Math.abs(icon.y + icon.height / 2 - box.y - box.height / 2), name).to.be.at.most(0.75);
    }
  });

  it('emits revision-checked reorder and remove patches that validate with applyViewPatch', async () => {
    const view = await fixture<LyraGenViewElement>(
      html`<lr-gen-view editable .catalog=${liveDashboardCatalog} .document=${dashboardView(2)}></lr-gen-view>`,
    );
    await waitUntil(() => view.status === 'ready', 'editable dashboard ready', { timeout: 5000 });
    expect(view.editable).to.equal(true);
    expect(view.hasAttribute('editable')).to.equal(true);
    expect(view.shadowRoot!.querySelectorAll('[part="edit-controls"]').length).to.equal(3);

    const aBar = controlsFor(view, 'panel-a')!;
    const bBar = controlsFor(view, 'panel-b')!;
    const cBar = controlsFor(view, 'panel-c')!;
    expect(aBar.getAttribute('slot')).to.equal('actions');
    expect(aBar.getAttribute('role')).to.equal('toolbar');

    const aEarlier = aBar.querySelector<HTMLButtonElement>('[part~="edit-move-earlier"]')!;
    const aLater = aBar.querySelector<HTMLButtonElement>('[part~="edit-move-later"]')!;
    const cEarlier = cBar.querySelector<HTMLButtonElement>('[part~="edit-move-earlier"]')!;
    const cLater = cBar.querySelector<HTMLButtonElement>('[part~="edit-move-later"]')!;
    const bRemove = bBar.querySelector<HTMLButtonElement>('[part~="edit-remove"]')!;

    expect(aEarlier.disabled).to.equal(true);
    expect(aLater.disabled).to.equal(false);
    expect(cEarlier.disabled).to.equal(false);
    expect(cLater.disabled).to.equal(true);

    // Move panel-a later (after panel-b)
    const moveLaterEvent = oneEvent(view, 'lr-gen-patch-request');
    aLater.click();
    const moveLater = (await moveLaterEvent as CustomEvent<LyraGenPatchRequest>).detail;
    expect(moveLater).to.deep.equal({
      surfaceId: 'ops-board',
      revision: 2,
      patch: {
        surfaceId: 'ops-board',
        expectedRevision: 2,
        operations: [{ op: 'move', nodeId: 'panel-a', parentId: 'board', after: 'panel-b' }],
      },
    });
    const appliedLater = applyViewPatch(view.acceptedView!, moveLater.patch, liveDashboardCatalog);
    expect(appliedLater.ok).to.equal(true);
    if (appliedLater.ok) {
      expect(appliedLater.value.root.children!.map(child => child.id)).to.deep.equal(['metrics', 'panel-b', 'panel-a', 'panel-c']);
    }

    // Move panel-c earlier (before panel-b)
    const moveEarlierEvent = oneEvent(view, 'lr-gen-patch-request');
    cEarlier.click();
    const moveEarlier = (await moveEarlierEvent as CustomEvent<LyraGenPatchRequest>).detail;
    expect(moveEarlier.patch.operations).to.deep.equal([{ op: 'move', nodeId: 'panel-c', parentId: 'board', before: 'panel-b' }]);
    const appliedEarlier = applyViewPatch(view.acceptedView!, moveEarlier.patch, liveDashboardCatalog);
    expect(appliedEarlier.ok).to.equal(true);

    // Remove panel-b
    const removeEvent = oneEvent(view, 'lr-gen-patch-request');
    bRemove.click();
    const removed = (await removeEvent as CustomEvent<LyraGenPatchRequest>).detail;
    expect(removed.patch.operations).to.deep.equal([{ op: 'remove', nodeId: 'panel-b' }]);
    const appliedRemove = applyViewPatch(view.acceptedView!, removed.patch, liveDashboardCatalog);
    expect(appliedRemove.ok).to.equal(true);
    if (appliedRemove.ok) {
      expect(appliedRemove.value.root.children!.map(child => child.id)).to.deep.equal(['metrics', 'panel-a', 'panel-c']);
    }
  });

  it('supports inline title editing with Enter commit, Escape cancel, and focus return', async () => {
    const view = await fixture<LyraGenViewElement>(
      html`<lr-gen-view editable .catalog=${liveDashboardCatalog} .document=${dashboardView(4)}></lr-gen-view>`,
    );
    await waitUntil(() => view.status === 'ready', 'editable dashboard ready', { timeout: 5000 });
    const requests: LyraGenPatchRequest[] = [];
    view.addEventListener('lr-gen-patch-request', event => requests.push(event.detail));

    const aBar = controlsFor(view, 'panel-a')!;
    const editBtn = aBar.querySelector<HTMLButtonElement>('[part~="edit-title"]')!;
    editBtn.click();
    await waitUntil(() => aBar.querySelector('[part="edit-title-input"]') !== null, 'title input opened');

    const input = aBar.querySelector<HTMLInputElement>('[part="edit-title-input"]')!;
    expect(input.value).to.equal('Revenue');
    expect(view.shadowRoot!.activeElement?.getAttribute('part')).to.equal('edit-title-input');

    // Escape cancels without emitting and returns focus to edit button.
    input.value = 'Discarded';
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => aBar.querySelector('[part="edit-title-input"]') === null, 'title input closed on Escape');
    expect(requests.length).to.equal(0);
    expect(view.shadowRoot!.activeElement?.getAttribute('part')).to.include('edit-title');

    // Re-open, enter blank (ignored), then valid title and press Enter.
    aBar.querySelector<HTMLButtonElement>('[part~="edit-title"]')!.click();
    await waitUntil(() => aBar.querySelector('[part="edit-title-input"]') !== null, 'title input re-opened');
    const input2 = aBar.querySelector<HTMLInputElement>('[part="edit-title-input"]')!;
    // Arrow keys move the caret of the title, not the focus of the toolbar.
    expect(input2.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))).to.equal(true);
    input2.value = '   ';
    await sendKeys({ press: 'Enter' });
    expect(requests.length).to.equal(0);
    input2.value = 'Net revenue';
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => requests.length === 1, 'title patch emitted');
    expect(requests[0]).to.deep.equal({
      surfaceId: 'ops-board',
      revision: 4,
      patch: {
        surfaceId: 'ops-board',
        expectedRevision: 4,
        operations: [{ op: 'set', nodeId: 'panel-a', prop: 'label', value: 'Net revenue' }],
      },
    });
    const applied = applyViewPatch(view.acceptedView!, requests[0]!.patch, liveDashboardCatalog);
    expect(applied.ok).to.equal(true);
  });

  it('supports keyboard toolbar arrow navigation, RTL mirroring, localization overrides, and toggle off', async () => {
    const host = await fixture<HTMLElement>(
      html`<div dir="rtl"><lr-gen-view editable .catalog=${liveDashboardCatalog} .document=${dashboardView(1)}></lr-gen-view></div>`,
    );
    const view = host.querySelector<LyraGenViewElement>('lr-gen-view')!;
    await waitUntil(() => view.status === 'ready', 'rtl editable dashboard ready', { timeout: 5000 });
    const bBar = controlsFor(view, 'panel-b')!;
    const earlier = bBar.querySelector<HTMLButtonElement>('[part~="edit-move-earlier"]')!;
    await focusByKeyboard(earlier);
    expect(view.shadowRoot!.activeElement?.getAttribute('part')).to.include('edit-move-earlier');
    // Under RTL, ArrowLeft moves to the next logical button (edit-move-later).
    await sendKeys({ press: 'ArrowLeft' });
    expect(view.shadowRoot!.activeElement?.getAttribute('part')).to.include('edit-move-later');
    await sendKeys({ press: 'End' });
    expect(view.shadowRoot!.activeElement?.getAttribute('part')).to.include('edit-remove');
    await sendKeys({ press: 'Home' });
    expect(view.shadowRoot!.activeElement?.getAttribute('part')).to.include('edit-move-earlier');

    // Strings override reaches the DOM.
    view.strings = { genViewEditRemove: 'Delete card' };
    await view.updateComplete;
    expect(bBar.querySelector<HTMLButtonElement>('[part~="edit-remove"]')!.getAttribute('aria-label')).to.include('Delete card');

    // Panel element keeps identity when editable toggles off.
    const beforeId = view.elementForNode('panel-b')!;
    beforeId.setAttribute('data-sentinel', 'kept');
    view.editable = false;
    await view.updateComplete;
    expect(view.shadowRoot!.querySelectorAll('[part="edit-controls"]').length).to.equal(0);
    expect(view.elementForNode('panel-b')!.getAttribute('data-sentinel')).to.equal('kept');
  });

  it('skips getComputedStyle direction reads while non-editable, applies RTL when editable turns on, and tracks later dir changes', async () => {
    const origGetComputedStyle = window.getComputedStyle;
    let viewStyleReads = 0;
    let targetView: Element | null = null;
    window.getComputedStyle = function (element: Element, pseudoElt?: string | null): CSSStyleDeclaration {
      if (targetView !== null && element === targetView) viewStyleReads++;
      return origGetComputedStyle.call(window, element, pseudoElt);
    };
    try {
      const host = await fixture<HTMLElement>(html`<div dir="rtl"></div>`);
      const view = document.createElement('lr-gen-view') as LyraGenViewElement;
      targetView = view;
      view.catalog = liveDashboardCatalog;
      view.document = dashboardView(1);
      host.append(view);
      await waitUntil(() => view.status === 'ready', 'non-editable rtl view ready', { timeout: 5000 });
      view.document = dashboardView(2);
      await view.updateComplete;
      await waitUntil(() => view.status === 'ready' && view.acceptedView?.revision === 2, 'rev 2 ready', { timeout: 5000 });
      expect(viewStyleReads, 'non-editable view should not read getComputedStyle(view) for direction').to.equal(0);

      // Switching editable on later inside an RTL container immediately uses RTL arrow navigation.
      view.editable = true;
      await view.updateComplete;
      await waitUntil(() => controlsFor(view, 'panel-b') !== null, 'edit bar attached', { timeout: 5000 });
      const bBar = controlsFor(view, 'panel-b')!;
      const earlier = () => bBar.querySelector<HTMLButtonElement>('[part~="edit-move-earlier"]')!;
      await focusByKeyboard(earlier());
      await sendKeys({ press: 'ArrowLeft' });
      expect(view.shadowRoot!.activeElement?.getAttribute('part')).to.include('edit-move-later');

      // A later dir change rtl -> ltr is followed while editable.
      host.setAttribute('dir', 'ltr');
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await view.updateComplete;
      await focusByKeyboard(earlier());
      await sendKeys({ press: 'ArrowRight' });
      expect(view.shadowRoot!.activeElement?.getAttribute('part')).to.include('edit-move-later');

      // Switching back ltr -> rtl is followed cleanly too.
      host.setAttribute('dir', 'rtl');
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await view.updateComplete;
      await focusByKeyboard(earlier());
      await sendKeys({ press: 'ArrowLeft' });
      expect(view.shadowRoot!.activeElement?.getAttribute('part')).to.include('edit-move-later');
    } finally {
      window.getComputedStyle = origGetComputedStyle;
    }
  });

  it('passes axe accessibility checks and exposes forced-colors button borders and focus cues', async () => {
    const view = await fixture<LyraGenViewElement>(
      html`<lr-gen-view editable .catalog=${liveDashboardCatalog} .document=${dashboardView(1)}></lr-gen-view>`,
    );
    await waitUntil(() => view.status === 'ready', 'editable dashboard ready', { timeout: 5000 });
    await expect(view).to.be.accessible();
    const bBar = controlsFor(view, 'panel-b')!;
    const btn = bBar.querySelector<HTMLButtonElement>('[part~="edit-move-earlier"]')!;
    const rect = btn.getBoundingClientRect();
    expect(rect.width).to.be.at.least(32);
    expect(rect.height).to.be.at.least(32);

    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      await focusByKeyboard(btn);
      const style = getComputedStyle(btn);
      expect(style.borderTopStyle).to.not.equal('none');
      expect(style.outlineStyle).to.not.equal('none');
    } finally {
      await setForcedColors('none');
    }
  });

  it('suppresses edit controls while a streaming partial preview is displayed', async () => {
    const view = await fixture<LyraGenViewElement>(
      html`<lr-gen-view editable .catalog=${liveDashboardCatalog} .document=${dashboardView(1)}></lr-gen-view>`,
    );
    await waitUntil(() => view.status === 'ready', 'editable dashboard ready', { timeout: 5000 });
    expect(view.shadowRoot!.querySelectorAll('[part="edit-controls"]').length).to.equal(3);
    view.partial = { view: dashboardView(2), partialNodes: ['board'], sequence: 1, receivedCodeUnits: 120 };
    await waitUntil(() => view.acceptedView === undefined, 'partial preview active');
    expect(view.shadowRoot!.querySelectorAll('[part="edit-controls"]').length).to.equal(0);
  });

  it('relabels an open title editor, moves back with the arrow key and drops the editor of a removed panel', async () => {
    const view = await fixture<LyraGenViewElement>(
      html`<lr-gen-view editable .catalog=${liveDashboardCatalog} .document=${dashboardView(1)}></lr-gen-view>`,
    );
    await waitUntil(() => view.status === 'ready', 'editable dashboard ready', { timeout: 5000 });
    const bar = controlsFor(view, 'panel-b')!;
    await focusByKeyboard(bar.querySelector<HTMLButtonElement>('[part~="edit-move-later"]')!);
    await sendKeys({ press: 'ArrowLeft' });
    expect(view.shadowRoot!.activeElement?.getAttribute('part')).to.include('edit-move-earlier');
    bar.querySelector<HTMLButtonElement>('[part~="edit-title"]')!.click();
    await waitUntil(() => bar.querySelector('[part="edit-title-input"]') !== null);
    const input = bar.querySelector<HTMLInputElement>('[part="edit-title-input"]')!;
    input.value = 'Draft';
    view.strings = { genViewEditTitleInput: 'Card name', genViewEditTitleSave: 'Keep it', genViewEditTitleCancel: 'Forget it' };
    await view.updateComplete;
    expect(input.getAttribute('aria-label')).to.equal('Card name');
    expect(bar.querySelector('[part~="edit-title-save"]')!.textContent).to.contain('Keep it');
    expect(bar.querySelector('[part~="edit-title-cancel"]')!.textContent).to.contain('Forget it');
    expect(input.value).to.equal('Draft');
    const next = dashboardView(2);
    view.document = { ...next, root: { ...next.root, children: next.root.children!.filter(({ id }) => id !== 'panel-b') } };
    await waitUntil(() => view.elementForNode('panel-b') === null || view.elementForNode('panel-b') === undefined);
    await waitUntil(() => controlsFor(view, 'panel-b') === null, 'the bar of the removed panel is gone');
    expect(view.shadowRoot!.querySelectorAll('[part="edit-controls"]').length).to.equal(2);
  });

  it('closes a title editor when another catalog no longer shows its node as a panel', async () => {
    const withTag = (tag: string) => createCatalog({ id: 'tiles', version: '1', components: { board: { tag: 'div', properties: {}, children: true }, tile: { tag, properties: { label: { type: 'string' } } } } });
    const [panels, plain] = [withTag('lr-widget'), withTag('section')];
    const document: LyraGenView = { version: '1', surfaceId: 'tiles', revision: 1, catalog: { id: 'tiles', version: '1' }, root: { id: 'board', type: 'board', children: [{ id: 'tile', type: 'tile', props: { label: 'Sales' } }] } };
    const view = await fixture<LyraGenViewElement>(html`<lr-gen-view editable .catalog=${panels} .document=${document}></lr-gen-view>`);
    await waitUntil(() => controlsFor(view, 'tile') !== null, 'edit controls', { timeout: 5000 });
    controlsFor(view, 'tile')!.querySelector<HTMLButtonElement>('[part~="edit-title"]')!.click();
    await waitUntil(() => controlsFor(view, 'tile')?.querySelector('[part="edit-title-input"]') != null);
    view.catalog = plain;
    await waitUntil(() => controlsFor(view, 'tile') === null);
    view.catalog = panels;
    await waitUntil(() => controlsFor(view, 'tile') !== null);
    expect(controlsFor(view, 'tile')!.querySelector('[part="edit-title-input"]') === null).to.equal(true);
  });

  it('removes its toolbars when editing is no longer allowed', async () => {
    const element = await fixture<HTMLElement>(html`<div></div>`);
    const { root } = dashboardView();
    const nodes = new Map(root.children!.map(node => [node.id, { node, element, ready: true } as unknown as RenderedNode]));
    const context: GenViewEditContext = { ownerDocument: document, editable: true, rtl: false, view: dashboardView(), catalog: liveDashboardCatalog, nodes, localize: key => key, canEmit: () => true, emitPatch: () => undefined };
    const controller = new PanelEditController();
    for (const change of [{ editable: false }, { view: undefined }, { catalog: undefined }]) {
      controller.sync(context);
      expect(element.querySelectorAll('[role="toolbar"]').length).to.be.greaterThan(0);
      controller.sync({ ...context, ...change });
      expect(element.querySelectorAll('[role="toolbar"]').length).to.equal(0);
    }
  });

  it('implements toolbar roving tabindex and rescues focus across reorder-to-edge, removal, and revision closing title edit', async () => {
    const view = await fixture<LyraGenViewElement>(
      html`<lr-gen-view editable .catalog=${liveDashboardCatalog} .document=${dashboardView(1)}></lr-gen-view>`,
    );
    await waitUntil(() => view.status === 'ready', 'editable dashboard ready', { timeout: 5000 });

    // Roving tabindex: exactly one enabled button per toolbar has tabindex="0".
    const bBar = controlsFor(view, 'panel-b')!;
    const tabStops = (bar: HTMLElement) => [...bar.querySelectorAll<HTMLButtonElement>('button')].filter(b => b.tabIndex === 0);
    expect(tabStops(bBar).length).to.equal(1);
    expect(tabStops(bBar)[0]!.getAttribute('part')).to.include('edit-move-earlier');
    await focusByKeyboard(tabStops(bBar)[0]!);
    await sendKeys({ press: 'ArrowRight' });
    expect(tabStops(bBar).length).to.equal(1);
    expect(tabStops(bBar)[0]!.getAttribute('part')).to.include('edit-move-later');

    // Reorder panel-b to position 0 while edit-move-earlier has focus -> focus stays in panel-b toolbar (moves to edit-move-later).
    const bEarlier = bBar.querySelector<HTMLButtonElement>('[part~="edit-move-earlier"]')!;
    await focusByKeyboard(bEarlier);
    const d1 = dashboardView(1);
    const reordered: LyraGenView = {
      ...d1, revision: 2,
      root: { ...d1.root, children: [d1.root.children![0]!, d1.root.children![2]!, d1.root.children![1]!, d1.root.children![3]!] },
    };
    view.document = reordered;
    await waitUntil(() => view.acceptedView?.revision === 2 && view.status === 'ready', 'reordered');
    expect(bEarlier.disabled).to.equal(true);
    expect(view.shadowRoot!.activeElement?.getAttribute('part')).to.include('edit-move-later');
    expect(tabStops(controlsFor(view, 'panel-b')!).length).to.equal(1);

    // Revision arriving while inline title input has focus returns focus to edit-title button.
    const aBar = controlsFor(view, 'panel-a')!;
    aBar.querySelector<HTMLButtonElement>('[part~="edit-title"]')!.click();
    await waitUntil(() => aBar.querySelector('[part="edit-title-input"]') !== null);
    expect(view.shadowRoot!.activeElement?.getAttribute('part')).to.equal('edit-title-input');
    view.document = { ...reordered, revision: 3 };
    await waitUntil(() => view.acceptedView?.revision === 3 && view.status === 'ready', 'revision 3 ready');
    expect(aBar.querySelector('[part="edit-title-input"]')).to.equal(null);
    expect(view.shadowRoot!.activeElement?.getAttribute('part')).to.include('edit-title');

    // Removing the panel whose toolbar holds focus rescues focus to an adjacent panel toolbar.
    const aRemove = aBar.querySelector<HTMLButtonElement>('[part~="edit-remove"]')!;
    await focusByKeyboard(aRemove);
    view.document = { ...reordered, revision: 4, root: { ...reordered.root, children: reordered.root.children!.filter(c => c.id !== 'panel-a') } };
    await waitUntil(() => view.acceptedView?.revision === 4 && view.status === 'ready', 'revision 4 ready');
    expect(controlsFor(view, 'panel-a')).to.equal(null);
    expect(view.shadowRoot!.activeElement?.closest('[part="edit-controls"]')).to.not.equal(null);
  });

  it('leaves repeated, modified, composing and already handled keys alone on the panel toolbar', async () => {
    const view = await fixture<LyraGenViewElement>(
      html`<lr-gen-view editable .catalog=${liveDashboardCatalog} .document=${dashboardView(1)}></lr-gen-view>`,
    );
    await waitUntil(() => view.status === 'ready', 'editable dashboard ready', { timeout: 5000 });

    const bBar = controlsFor(view, 'panel-b')!;
    const earlier = bBar.querySelector<HTMLButtonElement>('[part~="edit-move-earlier"]')!;
    await focusByKeyboard(earlier);
    for (const init of [
      { key: 'ArrowRight', altKey: true },
      { key: 'ArrowRight', ctrlKey: true },
      { key: 'ArrowRight', metaKey: true },
      { key: 'ArrowRight', shiftKey: true },
      { key: 'End', ctrlKey: true },
      { key: 'End', keyCode: 229 },
      { key: 'ArrowRight', repeat: true },
      { key: 'ArrowRight', isComposing: true },
    ]) {
      const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
      earlier.dispatchEvent(event);
      expect(event.defaultPrevented, JSON.stringify(init)).to.equal(false);
      expect(view.shadowRoot!.activeElement === earlier).to.equal(true);
    }
    const handled = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    handled.preventDefault();
    earlier.dispatchEvent(handled);
    expect(view.shadowRoot!.activeElement === earlier).to.equal(true);
  });

  it('keeps the draft on repeated, modified, composing and already handled title keys', async () => {
    const view = await fixture<LyraGenViewElement>(
      html`<lr-gen-view editable .catalog=${liveDashboardCatalog} .document=${dashboardView(1)}></lr-gen-view>`,
    );
    await waitUntil(() => view.status === 'ready', 'editable dashboard ready', { timeout: 5000 });
    const requests: LyraGenPatchRequest[] = [];
    view.addEventListener('lr-gen-patch-request', event => requests.push(event.detail));

    const bBar = controlsFor(view, 'panel-b')!;
    bBar.querySelector<HTMLButtonElement>('[part~="edit-title"]')!.click();
    await waitUntil(() => bBar.querySelector('[part="edit-title-input"]') !== null);
    const input = bBar.querySelector<HTMLInputElement>('[part="edit-title-input"]')!;
    input.value = 'Draft';
    for (const key of ['Enter', 'Escape']) {
      for (const init of [
        { isComposing: true },
        { keyCode: 229 },
        { repeat: true },
        { altKey: true },
        { ctrlKey: true },
        { metaKey: true },
        { shiftKey: true },
      ]) {
        const event = new KeyboardEvent('keydown', { ...init, key, bubbles: true, cancelable: true });
        input.dispatchEvent(event);
        expect(event.defaultPrevented, JSON.stringify({ key, ...init })).to.equal(false);
      }
      const handled = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      handled.preventDefault();
      input.dispatchEvent(handled);
      expect(bBar.querySelector('[part="edit-title-input"]') === input).to.equal(true);
      expect(input.value).to.equal('Draft');
      expect(requests.length).to.equal(0);
    }
  });

  it('reacts to dynamic ancestor dir="rtl" changes and formats parameterized toolbar labels', async () => {
    const wrapper = await fixture<HTMLElement>(
      html`<div dir="ltr"><lr-gen-view editable .catalog=${liveDashboardCatalog} .document=${dashboardView(1)}></lr-gen-view></div>`,
    );
    const view = wrapper.querySelector<LyraGenViewElement>('lr-gen-view')!;
    await waitUntil(() => view.status === 'ready', 'editable dashboard ready', { timeout: 5000 });
    const bBar = controlsFor(view, 'panel-b')!;
    expect(bBar.getAttribute('aria-label')).to.equal('Panel actions: Latency');

    view.strings = { genViewEditToolbarNamed: '{title} ({label})' };
    await view.updateComplete;
    expect(bBar.getAttribute('aria-label')).to.equal('Latency (Panel actions)');

    // Dynamically flip ancestor direction to RTL after mount and verify ArrowLeft moves forward.
    wrapper.dir = 'rtl';
    await waitUntil(() => getComputedStyle(view).direction === 'rtl');
    await view.updateComplete;
    const earlier = bBar.querySelector<HTMLButtonElement>('[part~="edit-move-earlier"]')!;
    await focusByKeyboard(earlier);
    await sendKeys({ press: 'ArrowLeft' });
    expect(view.shadowRoot!.activeElement?.getAttribute('part')).to.include('edit-move-later');
  });

  it('recovers from transient gen-view-edit.js load failure on editable toggle without rejecting updateComplete', async () => {
    const view = await fixture<LyraGenViewElement>(
      html`<lr-gen-view .catalog=${liveDashboardCatalog} .document=${dashboardView(1)}></lr-gen-view>`,
    );
    await waitUntil(() => view.status === 'ready', 'dashboard ready', { timeout: 5000 });
    const errors: string[] = [];
    view.addEventListener('lr-gen-error', event => errors.push(...event.detail.diagnostics.map(d => d.code)));
    const internal = view as unknown as { editModuleLoader: () => Promise<unknown> };
    const originalLoader = internal.editModuleLoader;
    let attempts = 0;
    internal.editModuleLoader = () => {
      attempts++;
      if (attempts === 1) return Promise.reject(new Error('transient chunk error'));
      return originalLoader();
    };
    view.editable = true;
    await view.updateComplete;
    expect(attempts).to.equal(1);
    expect(errors).to.include('component.load');
    expect(view.shadowRoot!.querySelectorAll('[part="edit-controls"]').length).to.equal(0);

    // Toggling off and on retries and succeeds.
    view.editable = false;
    await view.updateComplete;
    view.editable = true;
    await view.updateComplete;
    expect(attempts).to.equal(2);
    expect(view.shadowRoot!.querySelectorAll('[part="edit-controls"]').length).to.equal(3);
  });
});

import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../lyra-ui/test/wtr-focus.js';
import { setForcedColors } from '../../../lyra-ui/test/wtr-media.js';
import { liveDashboardCatalog } from '../../src/live-dashboard-catalog.js';
import { LyraGenViewElement, type LyraGenPatchRequest } from '../../src/gen-view.js';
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
});

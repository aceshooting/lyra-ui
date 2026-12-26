import { expect, fixture, html } from '@open-wc/testing';
import { RESOURCES, TASKS, bar, mountGantt, root } from '../../../../test/gantt-fixtures.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraGantt } from './gantt.class.js';
import '../../lr-gantt.js';

const cell = (el: LyraGantt, row: number, col = 0) => root(el).querySelector<HTMLElement>(`[data-row="${row}"] [data-col="${col}"]`)!;
const bodyOf = (el: LyraGantt) => root(el).querySelector<HTMLElement>('[part="body"]')!;
const pointer = (target: Element, type: string, x: number, y: number, init: PointerEventInit = {}) =>
  target.dispatchEvent(new PointerEvent(type, {
    bubbles: true, composed: true, cancelable: true, pointerId: 19, button: 0, clientX: x, clientY: y, isPrimary: true, pointerType: 'mouse', ...init,
  }));

describe('<lr-gantt> boundary coverage paths', () => {
  it('exercises header today click, row toggle click, cell focus callbacks, and theme watcher branches', async () => {
    const el = await mountGantt(html`<lr-gantt editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
      .tasks=${TASKS} .resources=${RESOURCES}></lr-gantt>`);

    // Header today button click (onToday).
    root(el).querySelector<HTMLButtonElement>('[part~="today-button"]')!.click();
    await el.updateComplete;

    // Parent row toggle button click (onToggle) and task-row cell click/focus (onFocusCursor).
    const toggleBtn = root(el).querySelector<HTMLButtonElement>('[part="toggle"]')!;
    toggleBtn.click();
    await el.updateComplete;
    expect(toggleBtn.getAttribute('data-expanded')).to.equal('false');
    toggleBtn.click();
    await el.updateComplete;
    expect(toggleBtn.getAttribute('data-expanded')).to.equal('true');
    cell(el, 1, 0).click();
    await el.updateComplete;

    // Resource-row header click (onFocusCursor in renderResourceRow) + zoom from cell without bar (keyboardAnchor) + pointer drag in resource view (activeBarId).
    el.view = 'resources';
    await el.updateComplete;
    const resHeader = cell(el, 0, 0);
    resHeader.click();
    await el.updateComplete;
    await focusByKeyboard(resHeader);
    resHeader.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    expect(el.scale).to.equal('hour');
    el.scale = 'day';
    await el.updateComplete;

    const specBar = bar(el, 'spec')!;
    const rect = specBar.getBoundingClientRect();
    pointer(specBar, 'pointerdown', rect.left + rect.width / 2, rect.top + rect.height / 2);
    pointer(specBar, 'pointermove', rect.left + rect.width / 2 + 40, rect.top + rect.height / 2);
    await el.updateComplete;
    expect(bar(el, 'spec')?.dataset['preview']).to.equal('true');
    pointer(specBar, 'pointercancel', rect.left + rect.width / 2 + 40, rect.top + rect.height / 2);
    await el.updateComplete;

    // Theme watcher when foreground cache is empty vs populated.
    const prevTheme = document.documentElement.dataset['theme'];
    document.documentElement.dataset['theme'] = prevTheme === 'dark' ? 'light' : 'dark';
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    el.tasks = TASKS.map((t, i) => (i === 1 ? { ...t, color: 'rgb(10, 20, 30)' } : t));
    await el.updateComplete;
    document.documentElement.dataset['theme'] = prevTheme ?? '';
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await el.updateComplete;
  });

  it('handles scrollToTask on collapsed child, stale bar keydown, empty focusin, splitter drag after emptying, and zero-width bar drag', async () => {
    const el = await mountGantt(html`<lr-gantt editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
      .tasks=${TASKS} .resources=${RESOURCES}></lr-gantt>`);

    // scrollToTask expands parent then collapseAll hides child before updateComplete resolves (taskRowIndexById miss).
    el.scrollToTask('spec');
    el.collapseAll();
    await el.updateComplete;
    el.expandAll();
    await el.updateComplete;

    // Resource reassignment via keyboard: enter chart cell -> F2 into bar -> Space to grab -> ArrowDown reassigns row.
    // Once keeping focus inside (bar moves rows -> refocuses moved bar), once moving focus outside before rAF.
    el.view = 'resources';
    await el.updateComplete;
    const host = el.parentElement!;
    const outside = document.createElement('button');
    outside.textContent = 'Outside';
    host.append(outside);
    cell(el, 0, 0).click();
    await el.updateComplete;
    await focusByKeyboard(cell(el, 0, 0));
    cell(el, 0, 0).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    cell(el, 0, 1).dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    bar(el, 'spec')!.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    expect(bar(el, 'spec')!.dataset['preview']).to.equal('true');
    bar(el, 'spec')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    expect(root(el).activeElement === bar(el, 'spec')).to.equal(true);
    bar(el, 'spec')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
    outside.focus();
    await el.updateComplete;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    expect(document.activeElement === outside).to.equal(true);
    outside.remove();

    // Pointer down on a zero-width hidden bar hits readUntransformedInlineSize === 0 fallback.
    el.view = 'tasks';
    await el.updateComplete;
    const shipBar = bar(el, 'ship')!;
    const shipRect = shipBar.getBoundingClientRect();
    shipBar.style.display = 'none';
    pointer(shipBar, 'pointerdown', shipRect.left + 2, shipRect.top + 2);
    pointer(shipBar, 'pointercancel', shipRect.left + 2, shipRect.top + 2);
    shipBar.style.display = '';

    // focusCursor scheduled when tasks become empty before after-update frame hits ensureRowVisible !body,
    // and splitter move while body is unmounted hits this.body ?? this.
    const splitter = root(el).querySelector<HTMLElement>('[part="splitter"]')!;
    const splitRect = splitter.getBoundingClientRect();
    pointer(splitter, 'pointerdown', splitRect.left + 2, splitRect.top + 2);
    cell(el, 1, 0).click();
    el.tasks = [];
    await el.updateComplete;
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 19, clientX: splitRect.left + 20, clientY: splitRect.top }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 19, clientX: splitRect.left + 20, clientY: splitRect.top }));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    // Non-button focusin inside empty state (no [data-grid]) hits classifyShadowFocus return undefined.
    const emptyEl = root(el).querySelector<HTMLElement>('[part="empty"]')!;
    emptyEl.tabIndex = -1;
    emptyEl.focus();
    expect(root(el).activeElement === emptyEl).to.equal(true);
  });

  it('handles hydrating render without seeded clock and without-today-marker', async () => {
    const container = await fixture<HTMLDivElement>(html`<div style="inline-size: 640px"></div>`);
    const el = document.createElement('lr-gantt') as LyraGantt;
    (el as unknown as { hydratingServerShadow: boolean }).hydratingServerShadow = true;
    el.timeZone = 'UTC';
    el.withoutTodayMarker = true;
    el.tasks = TASKS;
    el.resources = RESOURCES;
    container.append(el);
    // Synchronous performUpdate + measure completes initialScroll before async hydration seed populates this.now.
    (el as unknown as { performUpdate(): void; measure(): void }).performUpdate();
    (el as unknown as { measure(): void }).measure();
    expect(root(el).querySelector('[part="today-marker"]') === null).to.equal(true);
    // Today button and 't' shortcut while this.now is still undefined fall back to Date.now().
    root(el).querySelector<HTMLButtonElement>('[part~="today-button"]')!.click();
    cell(el, 0, 0).dispatchEvent(new KeyboardEvent('keydown', { key: 't', bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    expect(bodyOf(el) !== null).to.equal(true);
  });
});

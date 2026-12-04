import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraTooltip } from './tooltip.class.js';
import '../../lr-tooltip.js';

interface Scene {
  root: HTMLElement;
  tooltip: LyraTooltip;
  trigger: HTMLButtonElement;
  target: HTMLButtonElement;
  inner: HTMLButtonElement;
}

async function scene(): Promise<Scene> {
  const root = await fixture<HTMLElement>(html`<div>
    <button id="target">Target</button>
    <lr-tooltip trigger="manual" style="--show-duration: 0ms; --hide-duration: 0ms">
      <button slot="trigger" id="trigger">Help</button>
      <button id="inner">Learn more</button>
    </lr-tooltip>
  </div>`);
  const tooltip = root.querySelector<LyraTooltip>('lr-tooltip')!;
  await tooltip.updateComplete;
  return {
    root,
    tooltip,
    trigger: root.querySelector<HTMLButtonElement>('#trigger')!,
    target: root.querySelector<HTMLButtonElement>('#target')!,
    inner: root.querySelector<HTMLButtonElement>('#inner')!,
  };
}

const activeId = (): string => document.activeElement?.id ?? '';

async function escapeFromContent(s: Scene): Promise<void> {
  await s.tooltip.updateComplete;
  await focusByKeyboard(s.inner, s.root);
  await sendKeys({ press: 'Escape' });
  await waitUntil(() => !s.tooltip.open, 'Escape closes');
}

describe('lr-tooltip returnFocusTo', () => {
  it('resolves a replacement for a virtual anchor only when closing', async () => {
    const s = await scene();
    let calls = 0;
    s.tooltip.showAt({ x: 40, y: 40 }, {
      returnFocusTo: () => {
        calls++;
        return s.root.querySelector<HTMLButtonElement>('#replacement');
      },
    });
    await s.tooltip.updateComplete;
    expect(calls).to.equal(0);
    const replacement = document.createElement('button');
    replacement.id = 'replacement';
    replacement.textContent = 'Replacement';
    s.target.replaceWith(replacement);
    await escapeFromContent(s);
    expect(activeId()).to.equal('replacement');
  });

  it('keeps returning Escape focus to the trigger when unset', async () => {
    const s = await scene();
    expect(s.tooltip.returnFocusTo === null, 'unset by default').to.equal(true);
    await s.tooltip.show();
    await escapeFromContent(s);
    expect(activeId()).to.equal('trigger');
  });

  it('returns focus to show({ returnFocusTo }) for that opening only', async () => {
    const s = await scene();
    await s.tooltip.show({ returnFocusTo: s.target });
    await escapeFromContent(s);
    expect(activeId()).to.equal('target');

    await s.tooltip.show();
    await escapeFromContent(s);
    expect(activeId(), 'a bare show() forgets the per-call target').to.equal('trigger');
  });

  it('retargets Escape focus while already open without replaying the opening lifecycle', async () => {
    const s = await scene();
    let openings = 0;
    s.tooltip.addEventListener('lr-show', () => { openings++; });
    await s.tooltip.show({ returnFocusTo: s.trigger });
    await focusByKeyboard(s.inner, s.root);
    await s.tooltip.show({ returnFocusTo: s.target });
    expect(activeId()).to.equal('inner');
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !s.tooltip.open, 'Escape closes');
    expect(activeId()).to.equal('target');
    expect(openings).to.equal(1);
  });

  it('returns focus to the property, falling back to the trigger when it cannot take focus', async () => {
    const s = await scene();
    s.tooltip.returnFocusTo = s.target;
    await s.tooltip.show();
    await escapeFromContent(s);
    expect(activeId()).to.equal('target');

    await s.tooltip.show();
    s.target.hidden = true;
    await escapeFromContent(s);
    expect(activeId(), 'a hidden target falls back to the trigger').to.equal('trigger');
  });

  it('falls back to the trigger when the focus-return target was removed before closing', async () => {
    const s = await scene();
    let resolutions = 0;
    await s.tooltip.show({ returnFocusTo: () => { resolutions++; return s.target; } });
    s.target.remove();
    await escapeFromContent(s);
    expect(resolutions).to.be.greaterThan(0);
    expect(activeId(), 'a disconnected target falls back to the trigger').to.equal('trigger');
  });

  it('uses the live focus-return property when a manual tooltip closes from its content', async () => {
    const s = await scene();
    await s.tooltip.show();
    await focusByKeyboard(s.inner, s.root);
    s.tooltip.returnFocusTo = s.target;
    await s.tooltip.updateComplete;
    expect(activeId()).to.equal('inner');
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !s.tooltip.open && activeId() === 'target');
  });

  it('discards the focus target of a vetoed opening before the trigger opens again', async () => {
    const s = await scene();
    s.tooltip.addEventListener('lr-show', event => event.preventDefault(), { once: true });
    await s.tooltip.show({ returnFocusTo: s.target });
    expect(s.tooltip.open).to.equal(false);
    await s.tooltip.show();
    await escapeFromContent(s);
    expect(activeId()).to.equal('trigger');
  });

  it('lets the property supply a showAt() focus-return target', async () => {
    const s = await scene();
    s.tooltip.returnFocusTo = s.target;
    s.tooltip.showAt({ x: 40, y: 40 });
    await s.tooltip.updateComplete;
    await focusByKeyboard(s.trigger, s.root);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !s.tooltip.open, 'Escape closes');
    expect(activeId()).to.equal('target');
  });
});

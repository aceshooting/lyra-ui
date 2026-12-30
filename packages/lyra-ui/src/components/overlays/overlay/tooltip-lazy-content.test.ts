import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import type { LyraTooltip } from './tooltip.class.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-icon-button.js';
import '../../lr-tooltip.js';

/** Counts the style reads the tooltip's content inspection performs while `run` executes. */
async function styleReadsDuring(run: () => Promise<void>, targets: string[] = []): Promise<number> {
  const original = window.getComputedStyle;
  let reads = 0;
  window.getComputedStyle = function (this: Window, ...args: Parameters<typeof original>) {
    reads++;
    targets.push(args[0].localName);
    return original.apply(this, args);
  } as typeof original;
  try {
    await run();
  } finally {
    window.getComputedStyle = original;
  }
  return reads;
}

const frame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()));

function proxyText(el: HTMLElement): string {
  return el.querySelector('[data-lyra-tooltip-description]')?.textContent ?? '';
}

it('does not inspect slotted content while a description-mode tooltip stays closed', async () => {
  const el = await fixture<LyraTooltip>(html`
    <lr-tooltip show-delay="0">
      <span id="body"><b>Deep</b> text</span>
      <button slot="trigger">Trigger</button>
    </lr-tooltip>
  `);
  await el.updateComplete;
  const body = el.querySelector('#body')!;
  const reads = await styleReadsDuring(async () => {
    body.querySelector('b')!.textContent = 'Changed';
    body.append(document.createElement('i'));
    await frame();
    await frame();
  });
  expect(reads, 'closed tooltip content mutations cause no style reads').to.equal(0);
});

it('describes a focused trigger from the content as it is when focus arrives', async () => {
  const el = await fixture<LyraTooltip>(html`
    <lr-tooltip show-delay="0" trigger="focus">
      <span id="body">First</span>
      <button slot="trigger">Trigger</button>
    </lr-tooltip>
  `);
  await el.updateComplete;
  el.querySelector('#body')!.textContent = 'Second';
  await frame();
  await focusByKeyboard(el.querySelector('button')!);
  await waitUntil(() => proxyText(el) === 'Second', 'the description follows the content on focus');
});

it('keeps a closed label-mode tooltip current as the trigger name', async () => {
  const el = await fixture<LyraTooltip>(html`
    <lr-tooltip label-mode="label" manual>
      <span id="body">Edit</span>
      <button slot="trigger">x</button>
    </lr-tooltip>
  `);
  await el.updateComplete;
  await waitUntil(() => proxyText(el) === 'Edit');
  el.querySelector('#body')!.textContent = 'Rename';
  await waitUntil(() => proxyText(el) === 'Rename', 'label-mode name follows content while closed');
});

it('resumes tracking content after switching a closed tooltip to label mode', async () => {
  const el = await fixture<LyraTooltip>(html`
    <lr-tooltip manual>
      <span id="body">One</span>
      <button slot="trigger">x</button>
    </lr-tooltip>
  `);
  await el.updateComplete;
  el.setAttribute('label-mode', 'label');
  await el.updateComplete;
  await waitUntil(() => proxyText(el) === 'One');
  el.querySelector('#body')!.textContent = 'Two';
  await waitUntil(() => proxyText(el) === 'Two');
});

it('gives a closed described trigger the content as it is at the moment it is hovered open', async () => {
  const el = await fixture<LyraTooltip>(html`
    <lr-tooltip show-delay="0">
      <span id="body">Before</span>
      <button slot="trigger">Trigger</button>
    </lr-tooltip>
  `);
  await el.updateComplete;
  el.querySelector('#body')!.textContent = 'After';
  el.open = true;
  await el.updateComplete;
  expect(proxyText(el), 'description read when the tooltip opens').to.equal('After');
  const trigger = el.querySelector('button')!;
  const describedBy = trigger.getAttribute('aria-describedby') ?? '';
  expect(describedBy.split(/\s+/), 'the trigger points at the description').to.include(
    el.querySelector('[data-lyra-tooltip-description]')!.id,
  );
});

it('mounts closed tooltips without reading styles, and still describes the control inside a focused trigger', async () => {
  // The tooltip of the test before this one may still be giving focus back.
  await frame();
  await frame();
  const originalVisibility = Element.prototype.checkVisibility;
  let visibilityReads = 0;
  Element.prototype.checkVisibility = function (this: Element, ...args) {
    visibilityReads++;
    return originalVisibility.apply(this, args);
  };
  let host!: HTMLElement;
  try {
    const targets: string[] = [];
    await styleReadsDuring(async () => {
      host = await fixture(html`<div>${[1, 2, 3].map(() => html`
        <lr-tooltip show-delay="0"><b>Help</b> text<lr-icon-button slot="trigger" label="Act"></lr-icon-button></lr-tooltip>
      `)}</div>`);
      await frame();
      await frame();
    }, targets);
    expect([targets, visibilityReads], 'getComputedStyle targets and checkVisibility calls').to.deep.equal([[], 0]);
  } finally {
    Element.prototype.checkVisibility = originalVisibility;
  }
  const el = host.querySelector<LyraTooltip>('lr-tooltip')!;
  const button = el.querySelector('lr-icon-button')!.shadowRoot!.querySelector('button')!;
  await focusByKeyboard(button);
  const proxy = el.querySelector('[data-lyra-tooltip-description]')!;
  await waitUntil(() => button.ariaDescribedByElements?.includes(proxy) === true, 'the inner button is described');
  expect(proxy.textContent).to.equal('Help text');
});

it('listens for presses only while click opens it, and to its popup only while that is shown', async () => {
  const bound = new Map<EventTarget, Set<string>>();
  const { addEventListener, removeEventListener } = EventTarget.prototype;
  EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [never]) {
    if (!bound.has(this)) bound.set(this, new Set());
    bound.get(this)!.add(type);
    addEventListener.call(this, type, ...rest);
  } as typeof addEventListener;
  EventTarget.prototype.removeEventListener = function (this: EventTarget, type: string, ...rest: [never]) {
    bound.get(this)?.delete(type);
    removeEventListener.call(this, type, ...rest);
  } as typeof removeEventListener;
  try {
    const el = await fixture<LyraTooltip>(html`
      <lr-tooltip show-delay="0" hide-delay="0" content="Help"><button slot="trigger">Act</button></lr-tooltip>
    `);
    await frame();
    const trigger = el.querySelector('button')!;
    const popup = el.shadowRoot!.querySelector('[part~="popup"]')!;
    const types = (target: EventTarget): string[] => [...bound.get(target) ?? []].sort();
    expect(types(trigger)).to.deep.equal(['focusin', 'focusout', 'mouseenter', 'mouseleave']);
    expect(types(popup)).to.deep.equal([]);
    el.trigger = 'click';
    await el.updateComplete;
    expect(types(trigger)).to.include.members(['click', 'contextmenu', 'pointercancel', 'pointerdown']);
    trigger.click();
    await waitUntil(() => el.open, 'a press opens it');
    await el.updateComplete;
    expect(types(popup)).to.deep.equal(['focusin', 'focusout', 'mouseenter', 'mouseleave']);
    el.trigger = 'hover focus';
    await el.updateComplete;
    expect(types(trigger)).to.not.include('click');
  } finally {
    Object.assign(EventTarget.prototype, { addEventListener, removeEventListener });
  }
});

/** Opens a tooltip for the second time and returns the description as it was before each content read. */
async function readsOfSecondOpening(el: LyraTooltip): Promise<string[]> {
  await el.show();
  await el.hide();
  const access = el as unknown as { inspectContent: () => unknown };
  const inspect = access.inspectContent.bind(el);
  const reads: string[] = [];
  access.inspectContent = () => {
    reads.push(proxyText(el) ?? '');
    return inspect();
  };
  await el.show();
  await frame();
  return reads;
}

it('reads unchanged content at most twice per opening', async () => {
  const el = await fixture<LyraTooltip>(html`
    <lr-tooltip trigger="manual"><button>Save</button><span slot="content">Saves</span></lr-tooltip>
  `);
  expect((await readsOfSecondOpening(el)).length).to.be.within(1, 2);
  expect(proxyText(el)).to.equal('Saves');
});

it('follows page styles that hide a part of the content while it is open', async () => {
  const wrap = await fixture<HTMLElement>(html`<div>
    <style>lr-tooltip[open] .closed-only { display: none; }</style>
    <lr-tooltip trigger="manual"><button>Save</button><span slot="content">Saves<b class="closed-only"> later</b></span></lr-tooltip>
  </div>`);
  const el = wrap.querySelector<LyraTooltip>('lr-tooltip')!;
  await readsOfSecondOpening(el);
  expect(proxyText(el)).to.equal('Saves');
});

it('updates the popup role before updateComplete when [open] CSS reveals an interactive control', async () => {
  const wrap = await fixture<HTMLElement>(html`<div>
    <style>lr-tooltip:not([open]) .open-action { display: none; }</style>
    <lr-tooltip trigger="manual">
      <button slot="trigger">Help</button>
      <button class="open-action">Confirm</button>
    </lr-tooltip>
  </div>`);
  const tip = wrap.querySelector<LyraTooltip>('lr-tooltip')!;
  await tip.updateComplete;
  tip.open = true;
  await tip.updateComplete;
  expect(tip.shadowRoot!.querySelector('[part~="popup"]')!.getAttribute('role')).to.equal('dialog');
});

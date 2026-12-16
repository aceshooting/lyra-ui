import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import '../../lr-context-menu.js';
import '../../lr-menu-item.js';
import type { LyraContextMenu, LyraContextMenuShowDetail } from './context-menu.class.js';

(customElements.get('lr-context-menu') as unknown as { longPressDelayMs: number }).longPressDelayMs = 100;

function touch(type: string, target: Element): void {
  const rect = target.getBoundingClientRect();
  target.dispatchEvent(new PointerEvent(type, {
    bubbles: true,
    composed: true,
    cancelable: true,
    pointerId: 9,
    pointerType: 'touch',
    isPrimary: true,
    button: type === 'pointerdown' ? 0 : -1,
    clientX: Math.round(rect.left + rect.width / 2),
    clientY: Math.round(rect.top + rect.height / 2),
  }));
}

function contextMenuAt(target: Element): boolean {
  const rect = target.getBoundingClientRect();
  return target.dispatchEvent(new MouseEvent('contextmenu', {
    bubbles: true,
    composed: true,
    cancelable: true,
    clientX: Math.round(rect.left + rect.width / 2),
    clientY: Math.round(rect.top + rect.height / 2),
  }));
}

function deepActiveId(): string {
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active?.id ?? '';
}

async function region(): Promise<{ wrapper: HTMLElement; el: LyraContextMenu }> {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="padding: 40px">
      <lr-context-menu style="--show-duration: 0ms; --hide-duration: 0ms" label="Row actions">
        <div slot="trigger" id="area" style="inline-size: 300px; block-size: 160px">
          <button id="btn">Row</button>
        </div>
        <lr-menu-item value="copy" id="copy">Copy</lr-menu-item>
      </lr-context-menu>
      <div id="elsewhere" tabindex="-1">Elsewhere</div>
      <div id="sink"></div>
    </div>
  `);
  const el = wrapper.querySelector('lr-context-menu') as LyraContextMenu;
  await el.updateComplete;
  return { wrapper, el };
}

describe('lr-context-menu press lifecycle', () => {
  it('forgets a vetoed long-press once its pointer ends, so a later request is asked again', async () => {
    const { el } = await region();
    const area = el.querySelector<HTMLElement>('#area')!;
    let shows = 0;
    el.addEventListener('lr-show', (event) => {
      if (event.target !== el) return;
      shows += 1;
      event.preventDefault();
    });
    const asked = oneEvent(el, 'lr-show');
    touch('pointerdown', area);
    await asked;
    touch('pointerup', area);
    // The platform's follow-up for the vetoed press is still absorbed...
    expect(contextMenuAt(area)).to.equal(true);
    expect(shows).to.equal(1);
    // ...but a later, unrelated request is no longer locked out by the finished press.
    contextMenuAt(area);
    expect(shows).to.equal(2);
  });
});

describe('lr-context-menu anchor watching', () => {
  it('keeps a menu opened at a detached context element open through unrelated DOM changes', async () => {
    const { wrapper, el } = await region();
    const shown = oneEvent(el, 'lr-after-show');
    el.showAt({ x: 60, y: 60, contextElement: document.createElement('div') });
    await shown;
    wrapper.querySelector('#sink')!.append(document.createElement('span'));
    await nextFrame();
    await nextFrame();
    expect(el.open).to.equal(true);
    const hidden = oneEvent(el, 'lr-after-hide');
    void el.hide();
    await hidden;
  });

  it('follows an anchor whose ancestor moves, then closes when the moved ancestor is removed', async () => {
    const { wrapper, el } = await region();
    const holder = document.createElement('div');
    const anchor = document.createElement('span');
    anchor.textContent = 'Anchor';
    holder.append(anchor);
    wrapper.append(holder);
    const shown = oneEvent(el, 'lr-after-show');
    el.showAt({ x: 60, y: 60, contextElement: anchor });
    await shown;
    wrapper.querySelector('#sink')!.append(holder);
    await nextFrame();
    expect(el.open, 'a connected anchor keeps the menu open').to.equal(true);
    const hidden = oneEvent(el, 'lr-after-hide');
    holder.remove();
    await hidden;
    expect(el.open).to.equal(false);
  });

  it('leaves focus where an lr-hide listener moved it when the anchor closes the menu', async () => {
    const { wrapper, el } = await region();
    const elsewhere = wrapper.querySelector<HTMLElement>('#elsewhere')!;
    await focusByKeyboard(el.querySelector<HTMLElement>('#btn')!);
    const holder = document.createElement('div');
    const anchor = document.createElement('span');
    anchor.textContent = 'Anchor';
    holder.append(anchor);
    wrapper.append(holder);
    const shown = oneEvent(el, 'lr-after-show');
    el.showAt({ x: 60, y: 60, contextElement: anchor }, { returnFocusTo: el.querySelector<HTMLElement>('#btn')! });
    await shown;
    await waitUntil(() => deepActiveId() === 'copy', 'focus starts in the menu');
    el.addEventListener('lr-hide', () => elsewhere.focus(), { once: true });
    const hidden = oneEvent(el, 'lr-after-hide');
    holder.remove();
    await hidden;
    expect(deepActiveId()).to.equal('elsewhere');
  });
});

it('ignores a missing showAt point and keeps lr-show paths inside the host', async () => {
  const { el } = await region();
  expect(() => (el as unknown as { showAt(point: unknown): void }).showAt(undefined)).not.to.throw();
  expect(el.open).to.equal(false);
  const trigger = el.shadowRoot!.querySelector<HTMLElement>('.trigger')!;
  const show = oneEvent(el, 'lr-show');
  trigger.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true }));
  const detail = (await show).detail as LyraContextMenuShowDetail;
  expect(detail.path.includes(el), 'the host is not part of its own region path').to.equal(false);
  expect(detail.path.includes(document.body)).to.equal(false);
  if (el.open) {
    const hidden = oneEvent(el, 'lr-after-hide');
    void el.hide();
    await hidden;
  }
});

it('renders no template indentation under an inherited preserving white-space', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre-wrap"
    ><lr-context-menu label="Row actions"
      ><button slot="trigger">Row</button><lr-menu-item value="copy">Copy</lr-menu-item></lr-context-menu
    ></div
  >`);
  const el = wrapper.querySelector('lr-context-menu') as LyraContextMenu;
  await el.updateComplete;
  expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
  const closedHeight = wrapper.getBoundingClientRect().height;
  wrapper.style.whiteSpace = 'normal';
  expect(closedHeight).to.be.closeTo(wrapper.getBoundingClientRect().height, 0.5);
  wrapper.style.whiteSpace = 'pre-wrap';

  const shown = oneEvent(el, 'lr-after-show');
  el.showAt({ x: 20, y: 20 });
  await shown;
  expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
  const hidden = oneEvent(el, 'lr-after-hide');
  void el.hide();
  await hidden;
});

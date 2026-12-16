import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-flow-canvas.js';
import type { LyraFlowCanvas } from './flow-canvas.class.js';

const part = (el: LyraFlowCanvas, selector: string): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>(selector)!;
const wrapper = (el: LyraFlowCanvas, id: string): HTMLElement => part(el, `[part="node"][data-node-id="${id}"]`);
const pointer = (target: EventTarget, type: string, init: PointerEventInit): boolean =>
  target.dispatchEvent(new PointerEvent(type, { pointerId: 31, bubbles: true, composed: true, cancelable: true, ...init }));
const noCapture = (element: Element): void => { element.setPointerCapture = () => {}; };

async function canvas(template: ReturnType<typeof html>): Promise<LyraFlowCanvas> {
  const el = await fixture<LyraFlowCanvas>(template);
  await el.updateComplete;
  el.setViewport({ x: 0, y: 0, zoom: 1 });
  await el.updateComplete;
  return el;
}

describe('lr-flow-canvas gesture boundaries', () => {
  it('pans only for the first finger and survives a blur that is not the window losing focus', async () => {
    const host = await fixture<HTMLElement>(html`<div><input aria-label="Other"></div>`);
    const el = await canvas(html`<lr-flow-canvas style="width:600px;height:400px" .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }]}></lr-flow-canvas>`);
    const background = part(el, '[part="background"]');
    noCapture(background);
    pointer(background, 'pointerdown', { pointerType: 'touch', isPrimary: false, clientX: 100, clientY: 100 });
    pointer(window, 'pointermove', { clientX: 140, clientY: 100 });
    expect(el.viewport.x).to.equal(0);

    const input = host.querySelector('input')!;
    input.focus();
    pointer(background, 'pointerdown', { pointerType: 'touch', isPrimary: true, clientX: 100, clientY: 100 });
    input.blur();
    input.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
    pointer(window, 'pointermove', { clientX: 140, clientY: 100 });
    expect(el.viewport.x).to.equal(40);
    pointer(window, 'pointerup', { clientX: 140, clientY: 100 });
    expect(part(el, '[part="viewport"]').hasAttribute('data-panning')).to.equal(false);
  });

  it('commits two drags in a row and still suppresses only the click of the last one', async () => {
    const el = await canvas(html`<lr-flow-canvas nodes-draggable style="width:600px;height:400px"
      .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }]}></lr-flow-canvas>`);
    const moves: Array<{ x: number; y: number }> = [];
    let activations = 0;
    el.addEventListener('lr-node-move', (event) => { moves.push((event as CustomEvent<{ position: { x: number; y: number } }>).detail.position); });
    el.addEventListener('lr-node-activate', () => { activations++; });
    const node = wrapper(el, 'a');
    noCapture(node);
    for (const distance of [48, 80]) {
      pointer(node, 'pointerdown', { clientX: 10, clientY: 10 });
      pointer(window, 'pointermove', { clientX: 10 + distance, clientY: 10 });
      pointer(window, 'pointerup', { clientX: 10 + distance, clientY: 10 });
    }
    expect(moves.map((position) => position.x)).to.deep.equal([48, 80]);
    const click = (): boolean => node.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true }));
    click();
    expect(activations).to.equal(0);
    click();
    expect(activations).to.equal(1);
  });

  it('keeps a pointer connection open for keys other than Escape', async () => {
    const el = await canvas(html`<lr-flow-canvas connectable style="width:600px;height:400px"
      .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 300, y: 0 } }]}></lr-flow-canvas>`);
    const handle = document.createElement('div');
    handle.dataset['handleKind'] = 'output';
    handle.dataset['handleId'] = 'out';
    wrapper(el, 'a').append(handle);
    pointer(handle, 'pointerdown', { clientX: 0, clientY: 0 });
    await el.updateComplete;
    await sendKeys({ press: 'Shift' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(1);
    await sendKeys({ press: 'Escape' });
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="connection-line"]').length).to.equal(0);
    pointer(window, 'pointercancel', {});
  });

  it('keeps Escape with a disabled node card and with an open dialog inside a card', async () => {
    const el = await canvas(html`<lr-flow-canvas style="width:600px;height:400px"
      .nodes=${[{ id: 'a', position: { x: 0, y: 0 }, disabled: true }, { id: 'b', position: { x: 300, y: 0 } }]}>
      <div node-id="a"><button id="in-disabled" type="button">Run</button></div>
      <div node-id="b"><button id="in-card" type="button">Open</button><dialog><button id="in-dialog" type="button">Close</button></dialog></div>
    </lr-flow-canvas>`);
    const control = (id: string): HTMLElement => wrapper(el, id).querySelector<HTMLElement>('[part="node-control"]')!;
    const disabledAction = el.querySelector<HTMLElement>('#in-disabled')!;
    await waitUntil(() => disabledAction.offsetWidth > 0);
    await focusByKeyboard(disabledAction);
    await sendKeys({ press: 'Escape' });
    expect(el.shadowRoot!.activeElement === control('a')).to.equal(false);

    const dialog = el.querySelector('dialog')!;
    dialog.showModal();
    await focusByKeyboard(el.querySelector<HTMLElement>('#in-dialog')!);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !dialog.open, 'the dialog keeps its own Escape');
    expect(el.shadowRoot!.activeElement === control('b')).to.equal(false);

    await focusByKeyboard(el.querySelector<HTMLElement>('#in-card')!);
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => el.shadowRoot!.activeElement === control('b'));
  });

  it('asks to delete the selection once, not for a held key', async () => {
    const el = await canvas(html`<lr-flow-canvas nodes-draggable style="width:600px;height:400px" .selectedNodeIds=${['a']}
      .nodes=${[{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 300, y: 0 } }]}></lr-flow-canvas>`);
    let deletes = 0;
    el.addEventListener('lr-selection-delete', () => { deletes++; });
    const control = wrapper(el, 'a').querySelector<HTMLElement>('[part="node-control"]')!;
    await focusByKeyboard(control);
    control.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', repeat: true, bubbles: true, composed: true, cancelable: true }));
    expect(deletes).to.equal(0);
    await sendKeys({ press: 'Delete' });
    expect(deletes).to.equal(1);
  });
});

import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-message-actions.js';
import type { LyraMessageActions } from '../../lr-message-actions.js';
import type { LyraToolbarAction } from '../../../internal/toolbar-actions.js';

const refresh = (target: Element): boolean =>
  target.dispatchEvent(new CustomEvent('lr-toolbar-actions-change', { bubbles: true, composed: true }));

const toolbarOf = (content: ReturnType<typeof html>): Promise<LyraMessageActions> =>
  fixture<LyraMessageActions>(html`<lr-message-actions .controls=${[]}>${content}</lr-message-actions>`);

function action(id: string, onTab: (next: number) => void): LyraToolbarAction {
  return { id, disabled: false, focus() {}, setTabIndex: onTab, matchesEventPath: () => false };
}

describe('message actions with hostile slotted children', () => {
  it('ignores provider results that are not a readable list', async () => {
    const managed: string[] = [];
    const listed = [action('hidden-by-length', () => { managed.push('hidden-by-length'); })];
    const results: unknown[] = [
      { 0: listed[0], length: 1 },
      null,
      new Proxy(listed, { getOwnPropertyDescriptor(target, key) {
        if (key === 'length') throw new Error('opaque length');
        return Reflect.getOwnPropertyDescriptor(target, key);
      } }),
    ];
    const toolbar = await toolbarOf(html`<div id="provider"></div><button id="survivor">Safe</button>`);
    const provider = toolbar.querySelector('#provider')!;
    let result: unknown = listed;
    Object.defineProperty(provider, 'getToolbarActions', { value: () => result });
    refresh(provider);
    await waitUntil(() => managed.length > 0, 'a readable list is managed');
    const survivor = toolbar.querySelector<HTMLElement>('#survivor')!;
    expect(survivor.tabIndex).to.equal(-1);
    for (result of results) {
      refresh(provider);
      await waitUntil(() => survivor.tabIndex === 0);
      managed.length = 0;
      await toolbar.updateComplete;
      expect(managed).to.deep.equal([]);
    }
  });

  it('reaches a provider and a wrapper without calling their own DOM methods that throw', async () => {
    const toolbar = await toolbarOf(html`<div id="provider"><button id="provided">Provided</button></div><div id="wrapper"><button id="inside">Inside</button></div><button id="survivor">Safe</button>`);
    const [provider, provided, inside, survivor] = ['provider', 'provided', 'inside', 'survivor']
      .map((id) => toolbar.querySelector<HTMLElement>(`#${id}`)!) as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
    Object.defineProperty(provider, 'getToolbarActions', { value: (): LyraToolbarAction[] => [{
      id: 'p',
      disabled: false,
      focus: () => provided.focus(),
      setTabIndex: (next) => { provided.tabIndex = next; },
      matchesEventPath: (path) => path.includes(provided),
    }] });
    let failedReads = 0;
    for (const element of [provider, toolbar.querySelector('#wrapper')!]) {
      for (const name of ['getAttribute', 'hasAttribute'] as const) {
        const native = element[name].bind(element);
        Object.defineProperty(element, name, { configurable: true, value: (attribute: string) => {
          if (['hidden', 'inert', 'aria-hidden'].includes(attribute)) {
            failedReads += 1;
            throw new Error('availability unreadable');
          }
          return native(attribute);
        } });
      }
    }
    const tabStops = () => [provided, inside, survivor].filter((button) => button.tabIndex === 0).map(({ id }) => id);
    refresh(provider);
    await waitUntil(() => tabStops().length === 1, 'one tab stop');
    await focusByKeyboard(survivor);
    const visited: Array<string | undefined> = [];
    for (const press of ['Home', 'ArrowRight', 'ArrowRight']) {
      await sendKeys({ press });
      visited.push(document.activeElement?.id);
      expect(tabStops()).to.deep.equal([document.activeElement?.id]);
    }
    expect(visited).to.deep.equal(['provided', 'inside', 'survivor']);
    expect(failedReads).to.equal(0);
  });

  it('leaves arrow keys alone when nothing is navigable or the key came from outside every action', async () => {
    const toolbar = await toolbarOf(html`<button id="first">One</button><button id="second">Two</button>`);
    const [first, second] = ['#first', '#second'].map((id) => toolbar.querySelector<HTMLElement>(id)!);
    const plain = document.createElement('i');
    plain.textContent = 'plain';
    toolbar.append(plain);
    await toolbar.updateComplete;
    const press = (target: Element): boolean => {
      const event = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };
    await focusByKeyboard(first!);
    expect(press(plain)).to.equal(false);
    expect(document.activeElement === first).to.equal(true);
    await sendKeys({ press: 'ArrowRight' });
    expect(document.activeElement === second).to.equal(true);
    toolbar.disabled = true;
    await toolbar.updateComplete;
    expect(press(second!)).to.equal(false);
  });

  it('reveals on hover of a host-less fragment parent without failing, then of its real parent', async () => {
    const toolbar = document.createElement('lr-message-actions') as LyraMessageActions;
    toolbar.revealOnInteraction = true;
    toolbar.controls = ['copy'];
    const fragment = document.createDocumentFragment();
    fragment.append(toolbar);
    toolbar.requestUpdate();
    const host = await fixture<HTMLElement>(html`<div></div>`);
    host.append(toolbar);
    await toolbar.updateComplete;
    expect(toolbar.hasAttribute('data-revealed')).to.equal(false);
    host.dispatchEvent(new PointerEvent('pointerenter'));
    expect(toolbar.hasAttribute('data-revealed')).to.equal(true);
    host.dispatchEvent(new PointerEvent('pointerleave'));
    await waitUntil(() => !toolbar.hasAttribute('data-revealed') || host.matches(':hover'));
  });
});

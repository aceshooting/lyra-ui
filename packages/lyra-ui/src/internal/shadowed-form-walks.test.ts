import { expect, waitUntil } from '@open-wc/testing';
import '../components/lr-context-menu.js';
import '../components/lr-details.js';
import '../components/lr-map-anchor.js';
import '../components/lr-menu-item.js';
import '../components/lr-option.js';
import '../components/lr-page-rail.js';
import '../components/lr-radio.js';
import '../components/lr-radio-group.js';
import '../components/lr-responsive-panel.js';
import '../components/lr-tab.js';
import '../components/lr-tab-group.js';
import '../components/lr-terminal.js';
import '../components/lr-toggle.js';
import '../components/lr-toggle-group.js';
import '../components/lr-tree.js';
import '../components/lr-tree-item.js';
import { MAP_ANCHOR_SEAM } from '../components/media/map/map-anchor-seam.js';
import { defaultLabelForwardingSlots } from './default-label-forwarding.js';
import { findFixedContainingBlockAncestor } from './fixed-containing-block.js';
import { collectFocusableElements } from './focus-navigation.js';
import { isCatalogOptionAvailableWithinOwner, isInertInComposedTree } from './list-navigation.js';
import { activateOverlay } from './overlay-manager.js';
import { revealInOwnScroller } from './reveal-row.js';
import { hasExpandedTextSelection } from './text-selection-observer.js';
import { watchThemeChanges } from './theme-watcher.js';

/**
 * `<form><input name="parentNode">` makes `form.parentNode` the input, whose own parent is the form:
 * a walk over plain properties never ends. The control's getter throws here, so such a walk fails the
 * test instead of hanging it.
 */
function inShadowingForm<T>(run: (outer: HTMLElement, target: HTMLElement) => T, outer = document.createElement('div') as HTMLElement): T {
  const form = document.createElement('form');
  for (const name of ['parentElement', 'parentNode', 'assignedSlot']) {
    const field = document.createElement('input');
    field.name = name;
    Object.defineProperty(field, name, { get() { throw new Error(`walked into the ${name} control`); } });
    form.append(field);
  }
  const target = document.createElement('p');
  target.textContent = 'target text';
  form.append(target);
  outer.append(form);
  document.body.append(outer);
  let result: T | undefined;
  try {
    return (result = run(outer, target));
  } finally {
    if (result instanceof Promise) void result.then(() => outer.remove(), () => outer.remove());
    else outer.remove();
  }
}

describe('ancestor walks from inside a form whose controls are named after DOM properties', () => {
  it('finds a text selection', () => inShadowingForm((outer, target) => {
    getSelection()!.selectAllChildren(target);
    expect(hasExpandedTextSelection(outer, [])).to.equal(true);
    getSelection()!.removeAllRanges();
  }));

  it('scrolls a row into view in the scroller around the form', () => inShadowingForm((outer, target) => {
    outer.style.cssText = 'block-size: 40px; overflow-y: auto;';
    target.style.marginBlockStart = '300px';
    revealInOwnScroller(target);
    expect(outer.scrollTop).to.be.greaterThan(0);
  }));

  it('reads the availability of a catalog option', () => inShadowingForm((outer, target) => {
    expect(isCatalogOptionAvailableWithinOwner(target, outer)).to.equal(true);
    outer.firstElementChild!.setAttribute('hidden', '');
    expect(isCatalogOptionAvailableWithinOwner(target, outer)).to.equal(false);
  }));

  it('finds a slot forwarded into the default label', () => inShadowingForm((outer, target) => {
    const slot = document.createElement('slot');
    target.append(slot);
    expect(defaultLabelForwardingSlots(outer).length).to.equal(1);
  }));

  it('finds the containing block of a fixed popup', () => inShadowingForm((outer, target) => {
    outer.style.transform = 'translateX(1px)';
    expect(findFixedContainingBlockAncestor(target) === outer).to.equal(true);
  }));

  for (const [groupName, itemName] of [['lr-radio-group', 'lr-radio'], ['lr-toggle-group', 'lr-toggle']] as const) {
    it(`gives an item inside the form to its ${groupName}`, () => inShadowingForm(async (group, target) => {
      const item = document.createElement(itemName) as HTMLElement & { value: string; checked?: boolean; pressed?: boolean };
      item.value = 'a';
      target.append(item);
      (group as HTMLElement & { value: unknown }).value = groupName === 'lr-toggle-group' ? ['a'] : 'a';
      await waitUntil(() => item.checked || item.pressed, 'the group selects its item');
      target.append(document.createElement('span'));
      // wait-reason: a walk into a control throws in a mutation observer, which nothing else reports.
      await new Promise((resolve) => setTimeout(resolve, 50));
    }, document.createElement(groupName)));
  }

  it('follows label text inside the form of an option', () => inShadowingForm(async (option, target) => {
    const label = () => (option as HTMLElement & { getTextLabel(): string }).getTextLabel();
    await waitUntil(() => label().includes('target text'));
    target.textContent = 'changed text';
    await waitUntil(() => label().includes('changed text'));
  }, document.createElement('lr-option')));

  /** Runs the walk of each component, which starts at `target` inside the form in its light DOM. */
  const walks: Record<string, (host: any, target: HTMLElement) => unknown> = {
    'lr-details': (host, target) => host.isDefaultContentTarget(target),
    'lr-tree': (host, target) => host.rootTreeItemAncestor(target) === null,
    'lr-tree-item': (host, target) => {
      target.append(document.createElement('slot'));
      return host.labelForwardingSlots().length === 1;
    },
    'lr-responsive-panel': (host, target) => {
      target.append(Object.assign(document.createElement('h2'), { textContent: 'Title' }));
      return host.headerText([host.firstElementChild]).text === 'Title';
    },
  };
  for (const [name, walk] of Object.entries(walks)) {
    it(`ends the walk of ${name}`, () => inShadowingForm((host, target) => {
      expect(walk(host, target)).to.equal(true);
    }, Object.assign(document.createElement(name), { label: 'Label' })));
  }

  it('observes text inside the form of a tab', async () => {
    const group = document.createElement('lr-tab-group');
    const tab = Object.assign(document.createElement('lr-tab'), { panel: 'a' });
    document.body.append(group);
    try {
      await inShadowingForm(async (_tab, target) => {
        group.append(tab);
        await group.updateComplete;
        target.firstChild!.nodeValue = 'changed text';
        // wait-reason: a walk into a control throws in a mutation observer, which nothing else reports.
        await new Promise((resolve) => setTimeout(resolve, 50));
      }, tab);
    } finally {
      group.remove();
    }
  });

  it('binds a page rail to a viewer inside the form', () => inShadowingForm(async (outer, target) => {
    target.id = 'shadowed-form-viewer';
    const rail = Object.assign(document.createElement('lr-page-rail'), { for: target.id });
    outer.append(rail);
    await rail.updateComplete;
    const bound = () => (rail as unknown as { boundViewer: Element | null }).boundViewer;
    expect(bound() === target).to.equal(true);
    outer.firstElementChild!.remove();
    await waitUntil(() => bound() === null, 'the rail sees the form leave');
  }));

  it('finds the map around a wrapped map anchor before the map has rendered', () => {
    const map = Object.assign(document.createElement('div'), { [MAP_ANCHOR_SEAM]: () => false });
    inShadowingForm((_outer, target) => {
      target.parentElement!.slot = 'anchors';
      const anchor = document.createElement('lr-map-anchor');
      target.append(anchor);
      expect((anchor as unknown as { connectionOwner?: Element }).connectionOwner === map).to.equal(true);
    }, map);
  });

  it('opens a context menu over the form', () => inShadowingForm(async (_outer, target) => {
    const menu = document.createElement('lr-context-menu');
    target.before(menu);
    target.slot = 'trigger';
    menu.append(target, Object.assign(document.createElement('lr-menu-item'), { textContent: 'Inspect' }));
    await menu.updateComplete;
    target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true, clientX: 5, clientY: 5 }));
    await waitUntil(() => menu.open);
    await menu.hide();
  }));

  it('reports terminal text outside a line', () => inShadowingForm(async (_outer, target) => {
    const terminal = document.createElement('lr-terminal');
    target.append(terminal);
    await terminal.updateComplete;
    const text = document.createElement('p');
    text.textContent = 'not a line';
    terminal.shadowRoot!.querySelector('[part="viewport"]')!.append(text);
    let anchor: unknown = 'none';
    terminal.addEventListener('lr-text-select', (event) => { anchor = event.detail.anchor; });
    getSelection()!.setBaseAndExtent(text.firstChild!, 0, text.firstChild!, 5);
    text.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true }));
    await waitUntil(() => anchor !== 'none');
    expect(anchor).to.equal(null);
    getSelection()!.removeAllRanges();
  }));

  it('opens a modal overlay', () => inShadowingForm((outer, target) => {
    const sibling = document.createElement('div');
    outer.append(sibling);
    const overlay = activateOverlay({ host: target, panel: () => target, onEscape: () => {} });
    expect(sibling.inert).to.equal(true);
    overlay.deactivate();
    expect(sibling.inert).to.equal(false);
  }));
});

/** A form with one control for each of `names`, followed by a button. */
function formNaming(...names: string[]): { form: HTMLFormElement; button: HTMLButtonElement } {
  const form = document.createElement('form');
  for (const name of names) form.append(Object.assign(document.createElement('input'), { name }));
  const button = form.appendChild(document.createElement('button'));
  return { form, button };
}

describe('reads of a form whose controls are named after DOM properties', () => {
  it('makes the controls around a modal overlay inert', () => {
    const { form, button } = formNaming('children');
    const panel = form.appendChild(document.createElement('div'));
    document.body.append(form);
    const overlay = activateOverlay({ host: panel, panel: () => panel, onEscape: () => {} });
    expect(button.inert).to.equal(true);
    overlay.deactivate();
    expect(button.inert).to.equal(false);
    form.remove();
  });

  it('names a responsive panel after the heading in such a form', async () => {
    const panel = Object.assign(document.createElement('lr-responsive-panel'), { mode: 'overlay', open: true });
    const { form } = formNaming('childNodes', 'matches', 'querySelectorAll');
    form.slot = 'header';
    form.append(Object.assign(document.createElement('h2'), { textContent: 'Title' }));
    panel.append(form);
    document.body.append(panel);
    try {
      await waitUntil(() => panel.shadowRoot!.querySelector('[aria-label="Title"]'), 'the heading names the panel');
    } finally {
      panel.remove();
    }
  });

  it('makes a form behind a modal overlay inert, and restores it', () => {
    const { form } = formNaming('inert');
    const panel = document.createElement('div');
    document.body.append(form, panel);
    try {
      const overlay = activateOverlay({ host: panel, panel: () => panel, onEscape: () => {} });
      expect(form.hasAttribute('inert')).to.equal(true);
      overlay.deactivate();
      expect(form.hasAttribute('inert')).to.equal(false);
    } finally {
      form.remove();
      panel.remove();
    }
  });

  it('finds the focusable controls', () => {
    const { form } = formNaming('children', 'matches');
    document.body.append(form);
    try {
      expect(collectFocusableElements(form).length).to.equal(3);
    } finally {
      form.remove();
    }
  });

  it('keeps the theme watcher running when such a form is added', async () => {
    const host = document.body.appendChild(document.createElement('div'));
    let changes = 0;
    const stop = watchThemeChanges(host, () => { changes += 1; });
    const { form } = formNaming('querySelector');
    const style = form.appendChild(document.createElement('style'));
    style.textContent = '.shadowed-form-probe { color: red; }';
    try {
      document.body.append(form);
      await waitUntil(() => changes > 0, 'the watcher sees the style in the form');
    } finally {
      stop();
      form.remove();
      host.remove();
    }
  });

  it('reads attributes of an ancestor form', () => {
    const { form, button } = formNaming('hasAttribute', 'getAttribute');
    form.toggleAttribute('inert', true);
    expect(isInertInComposedTree(button)).to.equal(true);
    form.removeAttribute('inert');
    expect(isInertInComposedTree(button)).to.equal(false);
  });

  it('associates a label that arrives in such a form', async () => {
    const group = document.createElement('lr-radio-group');
    group.id = 'shadowed-form-group';
    document.body.append(group);
    const { form } = formNaming('nodeType', 'querySelector', 'querySelectorAll', 'getAttribute', 'closest');
    const label = Object.assign(document.createElement('label'), { htmlFor: group.id, textContent: 'Outside label' });
    form.append(label);
    try {
      // wait-reason: the control's own first label refresh must be over, so only the mutation can add one.
      await new Promise((resolve) => setTimeout(resolve, 50));
      document.body.append(form);
      await waitUntil(() => group.shadowRoot!.querySelector('[role="radiogroup"]')?.getAttribute('aria-label')?.includes('Outside label'));
    } finally {
      form.remove();
      group.remove();
    }
  });
});

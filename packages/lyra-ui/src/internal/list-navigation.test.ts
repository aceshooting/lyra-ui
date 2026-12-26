import { expect } from '@open-wc/testing';
import {
  isHandledOrComposingKey,
  isModifiedLinkClick,
  isRepeatedActivationKey,
  shouldIgnoreActivationKey,
  shouldIgnoreNavigationKey,
} from './key-guards.js';
import {
  capIndexedOptionWindow,
  isCatalogOptionAvailable,
  isCatalogOptionAvailableWithinOwner,
  isCatalogOwnerInertOrHidden,
  isInertInComposedTree,
  isRovingTargetAvailable,
  resolveCatalogListboxRenderState,
  resolveListMove,
  syncReflectedOptionSelection,
} from './list-navigation.js';
import { MAX_RENDERED_OPTION_ROWS } from './option-selection.js';

describe('list navigation', () => {
  it('yields a key an earlier listener claimed, while a claiming caller can still resolve its move', () => {
    const claimed = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true });
    claimed.preventDefault();
    const composing = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true });
    const modified = new KeyboardEvent('keydown', { key: 'Backspace', ctrlKey: true });
    expect(shouldIgnoreNavigationKey(claimed)).to.equal(true);
    expect(shouldIgnoreActivationKey(claimed)).to.equal(true);
    expect(isHandledOrComposingKey(claimed)).to.equal(true);
    expect(isHandledOrComposingKey(composing)).to.equal(true);
    expect(isHandledOrComposingKey(modified)).to.equal(false);
    expect(shouldIgnoreNavigationKey(modified)).to.equal(true);
    expect(shouldIgnoreNavigationKey(new KeyboardEvent('keydown', { key: 'ArrowDown' }))).to.equal(false);
    expect(resolveListMove(claimed, { count: 3, current: 0, orientation: 'vertical' })).to.equal(1);
  });

  it('maps inline arrows through RTL and block arrows independently', () => {
    const options = { count: 3, current: 0, orientation: 'horizontal' as const, direction: 'rtl' as const };
    expect(resolveListMove('ArrowLeft', options)).to.equal(1);
    expect(resolveListMove('ArrowRight', options)).to.equal(2);
    expect(resolveListMove('ArrowDown', options)).to.equal(null);
    expect(resolveListMove('ArrowDown', { ...options, orientation: 'vertical' })).to.equal(1);
  });

  it('skips unavailable items, wraps only when requested, and preserves the missing-origin policy', () => {
    const options = { count: 4, current: 0, orientation: 'both' as const, isAvailable: (index: number) => index !== 1 };
    expect(resolveListMove('ArrowDown', options)).to.equal(2);
    expect(resolveListMove('Home', { ...options, isAvailable: (index: number) => index > 0 })).to.equal(1);
    expect(resolveListMove('ArrowUp', { ...options, current: -1 })).to.equal(3);
    expect(resolveListMove('ArrowUp', { ...options, current: -1, wrap: false, backwardFromMissing: 'first' })).to.equal(0);
    expect(resolveListMove('ArrowDown', { ...options, current: 3, wrap: false })).to.equal(null);
    expect(resolveListMove('ArrowDown', { ...options, current: 3, wrap: false, clamp: true })).to.equal(3);
    expect(resolveListMove('ArrowDown', {
      ...options, current: 2, wrap: false, clamp: true, isAvailable: index => index < 3,
    })).to.equal(2);
    expect(resolveListMove('ArrowUp', {
      ...options, current: -1, wrap: false, clamp: true, backwardFromMissing: 'first',
      isAvailable: index => index === 2,
    })).to.equal(2);
    expect(resolveListMove(new KeyboardEvent('keydown', { key: 'ArrowDown', ctrlKey: true }), options)).to.equal(null);
  });

  it('reports no target when a nonwrapping clamp finds no available edge to enter', () => {
    const options = {
      count: 3, current: -1, orientation: 'vertical' as const, wrap: false, clamp: true, backwardFromMissing: 'first' as const,
    };
    expect(resolveListMove('ArrowUp', { ...options, isAvailable: () => false })).to.equal(null);
    expect(resolveListMove('ArrowUp', { ...options, isAvailable: index => index === 1 })).to.equal(1);
    expect(resolveListMove('ArrowUp', options)).to.equal(0);
  });

  it('rejects disabled, hidden, and inert targets', () => {
    const wrapper = document.createElement('div');
    const item = document.createElement('button');
    wrapper.append(item);
    document.body.append(wrapper);
    try {
      expect(isRovingTargetAvailable(item)).to.equal(true);
      item.disabled = true;
      expect(isRovingTargetAvailable(item)).to.equal(false);
      item.disabled = false;
      wrapper.inert = true;
      expect(isRovingTargetAvailable(item)).to.equal(false);
    } finally {
      wrapper.remove();
    }
  });

  it('does not retain a newly disabled current item when a nonwrapping arrow reaches an edge', () => {
    const unavailable = new Set([0, 2]);
    const options = { count: 3, orientation: 'vertical' as const, wrap: false, clamp: true,
      isAvailable: (index: number) => !unavailable.has(index) };
    expect(resolveListMove('ArrowUp', { ...options, current: 0 })).to.equal(null);
    expect(resolveListMove('ArrowDown', { ...options, current: 2 })).to.equal(null);
    expect(resolveListMove('ArrowDown', { ...options, current: 0 })).to.equal(1);
    unavailable.clear();
    expect(resolveListMove('ArrowUp', { ...options, current: 0 })).to.equal(0);
    expect(resolveListMove('ArrowDown', { ...options, current: 2 })).to.equal(2);
  });
});

describe('activation key guard', () => {
  const key = (init: KeyboardEventInit) => new KeyboardEvent('keydown', { key: 'Enter', ...init });

  it('ignores auto-repeat, composition and every modifier, and passes plain keys', () => {
    expect(isRepeatedActivationKey(key({ repeat: true }))).to.equal(true);
    expect(isRepeatedActivationKey(key({}))).to.equal(false);
    expect(shouldIgnoreActivationKey(key({ repeat: true }))).to.equal(true);
    expect(shouldIgnoreActivationKey(key({ isComposing: true }))).to.equal(true);
    expect(shouldIgnoreActivationKey(key({ keyCode: 229 }))).to.equal(true);
    for (const modifier of ['altKey', 'ctrlKey', 'metaKey'] as const) {
      expect(shouldIgnoreActivationKey(key({ [modifier]: true }))).to.equal(true);
    }
    expect(shouldIgnoreActivationKey(key({}))).to.equal(false);
    expect(shouldIgnoreActivationKey(key({ key: ' ', shiftKey: true }))).to.equal(false);
  });

  it('detects modified and non-primary link clicks without flagging plain primary clicks', () => {
    expect(isModifiedLinkClick(new MouseEvent('click', { button: 0 }))).to.equal(false);
    expect(isModifiedLinkClick(new MouseEvent('click', { button: 1 }))).to.equal(true);
    for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey'] as const) {
      expect(isModifiedLinkClick(new MouseEvent('click', { button: 0, [modifier]: true }))).to.equal(true);
    }
  });
});

describe('roving target availability across shadow boundaries', () => {
  it('rejects disabled, aria-disabled and aria-hidden targets and accepts a plain one', () => {
    const button = document.body.appendChild(document.createElement('button'));
    expect(isRovingTargetAvailable(button)).to.equal(true);
    button.disabled = true;
    expect(isRovingTargetAvailable(button)).to.equal(false);
    button.disabled = false;
    button.setAttribute('aria-disabled', 'true');
    expect(isRovingTargetAvailable(button)).to.equal(false);
    button.removeAttribute('aria-disabled');
    button.setAttribute('aria-hidden', 'true');
    expect(isRovingTargetAvailable(button)).to.equal(false);
    button.remove();
  });

  it('rejects a target under a hidden or inert host that sits outside its shadow root', async () => {
    for (const attribute of ['hidden', 'inert']) {
      const host = document.body.appendChild(document.createElement('div'));
      const target = host.attachShadow({ mode: 'open' }).appendChild(document.createElement('button'));
      expect(isRovingTargetAvailable(target)).to.equal(true);
      host.setAttribute(attribute, '');
      expect(isRovingTargetAvailable(target)).to.equal(false);
      host.remove();
    }
  });

  it('stops the ancestor walk after the boundary but still honors the boundary itself', () => {
    const container = document.body.appendChild(document.createElement('div'));
    const widget = container.attachShadow({ mode: 'open' }).appendChild(document.createElement('div'));
    const target = widget.appendChild(document.createElement('button'));
    container.setAttribute('inert', '');
    expect(isRovingTargetAvailable(target)).to.equal(false);
    expect(isRovingTargetAvailable(target, widget)).to.equal(true);
    widget.setAttribute('hidden', '');
    expect(isRovingTargetAvailable(target, widget)).to.equal(false);
    container.remove();
  });

  it('detects inertness on the element itself and across shadow-host and slot boundaries', () => {
    const host = document.body.appendChild(document.createElement('div'));
    const shadow = host.attachShadow({ mode: 'open' });
    const wrapper = shadow.appendChild(document.createElement('section'));
    const slot = wrapper.appendChild(document.createElement('slot'));
    const slotted = host.appendChild(document.createElement('button'));
    const inner = shadow.appendChild(document.createElement('button'));
    try {
      expect(isInertInComposedTree(slotted)).to.equal(false);
      expect(isInertInComposedTree(inner)).to.equal(false);
      slotted.setAttribute('inert', '');
      expect(isInertInComposedTree(slotted)).to.equal(true);
      slotted.removeAttribute('inert');
      wrapper.setAttribute('inert', '');
      expect(isInertInComposedTree(slotted), 'slot ancestor inertness reaches slotted child').to.equal(true);
      expect(isInertInComposedTree(inner)).to.equal(false);
      wrapper.removeAttribute('inert');
      host.setAttribute('inert', '');
      expect(isInertInComposedTree(inner), 'shadow host inertness reaches shadow descendant').to.equal(true);
      expect(isInertInComposedTree(slot)).to.equal(true);
    } finally {
      host.remove();
    }
  });
});

describe('catalog option availability', () => {
  it('ignores the owner hidden data slot but honours authored hidden, inert and disabled states', () => {
    const outer = document.body.appendChild(document.createElement('div'));
    const owner = outer.appendChild(document.createElement('div'));
    const slot = owner.attachShadow({ mode: 'open' }).appendChild(document.createElement('div'));
    slot.hidden = true;
    slot.appendChild(document.createElement('slot'));
    const group = owner.appendChild(document.createElement('div'));
    const option = group.appendChild(document.createElement('button'));
    try {
      expect(isRovingTargetAvailable(option)).to.equal(false);
      expect(isCatalogOptionAvailable(option, owner)).to.equal(true);
      for (const attribute of ['hidden', 'inert']) {
        group.setAttribute(attribute, '');
        expect(isCatalogOptionAvailable(option, owner)).to.equal(false);
        group.removeAttribute(attribute);
      }
      option.disabled = true;
      expect(isCatalogOptionAvailable(option, owner)).to.equal(false);
      option.disabled = false;
      option.setAttribute('aria-disabled', 'true');
      expect(isCatalogOptionAvailable(option, owner)).to.equal(false);
      option.removeAttribute('aria-disabled');
      outer.setAttribute('inert', '');
      expect(isCatalogOptionAvailable(option, owner)).to.equal(false);
      outer.removeAttribute('inert');
      const detached = document.createElement('button');
      expect(isCatalogOptionAvailable(detached, owner)).to.equal(true);
      detached.hidden = true;
      expect(isCatalogOptionAvailable(detached, owner)).to.equal(false);
    } finally {
      outer.remove();
    }
  });

  it('treats fieldset-disabled, unupgraded disabled, aria-hidden subtrees and ASCII-case ARIA as unavailable', () => {
    const root = document.createElement('div');
    const fieldset = document.createElement('fieldset');
    fieldset.disabled = true;
    const inFieldset = fieldset.appendChild(document.createElement('button'));
    const pending = document.createElement('x-pending-roving-control');
    pending.setAttribute('disabled', '');
    const hiddenGroup = document.createElement('div');
    hiddenGroup.setAttribute('aria-hidden', ' TRUE ');
    const inHidden = hiddenGroup.appendChild(document.createElement('button'));
    const mixedCase = document.createElement('button');
    mixedCase.setAttribute('aria-disabled', 'TRUE');
    const available = document.createElement('button');
    root.append(fieldset, pending, hiddenGroup, mixedCase, available);
    document.body.append(root);
    try {
      expect([inFieldset, pending, inHidden, mixedCase, available].map((element) => isRovingTargetAvailable(element)))
        .to.deep.equal([false, false, false, false, true]);
      expect([inFieldset, inHidden, mixedCase, available].map((option) => isCatalogOptionAvailable(option, root)))
        .to.deep.equal([false, false, false, true]);

      root.setAttribute('aria-hidden', 'true');
      expect(isCatalogOptionAvailable(available, root)).to.equal(false);
      root.removeAttribute('aria-hidden');

      const hiddenOuter = document.createElement('div');
      hiddenOuter.setAttribute('aria-hidden', 'TRUE');
      root.replaceWith(hiddenOuter);
      hiddenOuter.append(root);
      try {
        expect(isCatalogOptionAvailable(available, root)).to.equal(false);
        expect(isCatalogOwnerInertOrHidden(root)).to.equal(true);
        expect(isCatalogOptionAvailableWithinOwner(available, root)).to.equal(true);
      } finally {
        hiddenOuter.remove();
      }
    } finally {
      root.remove();
    }
  });

  it('skips :disabled selector matching on non-form-associated custom elements', () => {
    const owner = document.createElement('div');
    const customOption = document.createElement('x-non-form-option');
    let matchesCalls = 0;
    const originalMatches = customOption.matches.bind(customOption);
    customOption.matches = ((selector: string): boolean => {
      matchesCalls += 1;
      return originalMatches(selector);
    }) as typeof customOption.matches;
    owner.append(customOption);
    document.body.append(owner);
    try {
      expect(isCatalogOptionAvailableWithinOwner(customOption, owner)).to.equal(true);
      expect(matchesCalls).to.equal(0);
      customOption.setAttribute('disabled', '');
      expect(isCatalogOptionAvailableWithinOwner(customOption, owner)).to.equal(false);
      expect(matchesCalls).to.equal(0);
    } finally {
      owner.remove();
    }
  });

  it('caps indexed option windows while retaining out-of-prefix entries and syncs reflected selection incrementally', () => {
    const items = ['a', 'b', 'c', 'd', 'e'];
    const positions = new Map(items.map((item, index) => [item, index]));
    expect(capIndexedOptionWindow(items, [], positions, 10, []).rows).to.deep.equal(items);
    expect(capIndexedOptionWindow(items, [], positions, 3, ['b'])).to.deep.equal({
      rows: ['a', 'b', 'c'],
      overflow: 2,
    });
    expect(capIndexedOptionWindow(items, ['u'], positions, 2, ['e', 'u', 'missing'])).to.deep.equal({
      rows: ['a', 'b', 'e', 'u'],
      overflow: 2,
    });

    const applied: Array<[string, boolean]> = [];
    const prev = new Map([['a', 'a']]);
    const next = new Map([['b', 'b']]);
    const touched = new Set(['c']);
    syncReflectedOptionSelection(items, prev, next, touched, true, (item, selected) => applied.push([item, selected]));
    expect(applied).to.deep.equal([['a', false], ['c', false], ['b', true]]);
    expect(touched.size).to.equal(0);

    applied.length = 0;
    syncReflectedOptionSelection(['a', 'b'], prev, next, new Set(['a']), false, (item, selected) => applied.push([item, selected]));
    expect(applied).to.deep.equal([['a', false], ['b', true]]);
  });

  it('resolves virtualized and standard catalog listbox render state without eager scans', () => {
    const owner = document.createElement('div');
    const a = document.createElement('x-non-form-option');
    const b = document.createElement('x-non-form-option');
    b.setAttribute('disabled', '');
    owner.append(a, b);
    document.body.append(owner);
    try {
      let navigableCalls = 0;
      const virtualState = resolveCatalogListboxRenderState({
        owner, options: [a, b], listId: 'list', virtualize: true, needsListboxState: true,
        activeIndex: 0, activeOption: a, getNavigable: () => { navigableCalls += 1; return [a]; },
      });
      expect(virtualState.active === a).to.equal(true);
      expect(virtualState.activeId).to.equal('list-opt-0');
      expect(virtualState.isAvailable(a)).to.equal(true);
      expect(virtualState.isAvailable(b)).to.equal(false);
      expect(navigableCalls).to.equal(0);

      const fallbackVirtual = resolveCatalogListboxRenderState({
        owner, options: [a, b], listId: 'list', virtualize: true, needsListboxState: false,
        activeIndex: 0, activeOption: b, getNavigable: () => { navigableCalls += 1; return [a]; },
      });
      expect(fallbackVirtual.active === a).to.equal(true);
      expect(fallbackVirtual.isAvailable(a)).to.equal(false);
      expect(navigableCalls).to.equal(1);

      const standard = resolveCatalogListboxRenderState({
        owner, options: [a, b], listId: 'list', virtualize: false, needsListboxState: true,
        activeIndex: -1, activeOption: undefined, getNavigable: () => [a],
      });
      expect(standard.active === undefined).to.equal(true);
      expect(standard.activeId).to.equal('');
      expect(standard.isAvailable(a)).to.equal(true);
      expect(standard.isAvailable(b)).to.equal(false);

      const standardActive = resolveCatalogListboxRenderState({
        owner, options: [a, b], listId: 'list', virtualize: false, needsListboxState: true,
        activeIndex: 0, activeOption: undefined, getNavigable: () => [a],
      });
      expect(standardActive.active === a).to.equal(true);
      expect(standardActive.activeId).to.equal('list-opt-0');

      const standardIdle = resolveCatalogListboxRenderState({
        owner, options: [a, b], listId: 'list', virtualize: false, needsListboxState: false,
        activeIndex: 0, activeOption: undefined, getNavigable: () => [a],
      });
      expect(standardIdle.active === undefined).to.equal(true);
      expect(standardIdle.isAvailable(a)).to.equal(false);
    } finally {
      owner.remove();
    }
  });

  it('enforces MAX_RENDERED_OPTION_ROWS when retained out-of-prefix items exceed the hard cap', () => {
    const total = MAX_RENDERED_OPTION_ROWS + 4;
    const items = Array.from({ length: total }, (_, index) => `opt-${index}`);
    const positions = new Map(items.map((item, index) => [item, index]));
    const retained = items.slice(1);
    const capped = capIndexedOptionWindow(items, [], positions, 10, retained);
    expect(capped.rows.length).to.equal(MAX_RENDERED_OPTION_ROWS);
    expect(capped.overflow).to.equal(total - MAX_RENDERED_OPTION_ROWS);
  });
});

it('clamps a move from no current item to the nearest available edge item', () => {
  const options = { count: 3, current: -1, orientation: 'vertical', wrap: false, clamp: true, backwardFromMissing: 'first' } as const;
  expect(resolveListMove('ArrowUp', { ...options, isAvailable: (index) => index === 2 })).to.equal(2);
  expect(resolveListMove('ArrowUp', { ...options, isAvailable: () => false })).to.equal(null);
  expect(resolveListMove('ArrowDown', { ...options, isAvailable: () => false })).to.equal(null);
});

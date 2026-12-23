import { expect } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { render } from 'lit';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { renderNativeSearch } from './native-search.js';

describe('renderNativeSearch', () => {
  let container: HTMLElement;
  let host: HTMLElement;
  beforeEach(() => {
    container = document.body.appendChild(document.createElement('div'));
    host = container.appendChild(document.createElement('section'));
  });
  afterEach(() => {
    render(undefined, container);
    container.remove();
  });

  const base = () => ({
    host, part: 'search', value: '', label: 'Search nodes', placeholder: 'Type to filter', clearLabel: 'Clear search',
    onValue: (_value: string) => {},
  });
  const input = (): HTMLInputElement => container.querySelector('input')!;

  it('renders a bare search input with no optional attribute and no clear button for an empty value', () => {
    render(renderNativeSearch(base()), container);
    const field = input();
    expect(field.type).to.equal('search');
    expect(field.getAttribute('part')).to.equal('search');
    expect(field.getAttribute('aria-label')).to.equal('Search nodes');
    expect(field.getAttribute('placeholder')).to.equal('Type to filter');
    for (const attribute of ['aria-controls', 'autocomplete', 'spellcheck', 'autocapitalize', 'autocorrect', 'inputmode', 'enterkeyhint']) {
      expect(field.hasAttribute(attribute), attribute).to.equal(false);
    }
    expect(field.disabled || field.readOnly).to.equal(false);
    expect(container.querySelector('button') === null).to.equal(true);
  });

  it('forwards every native passthrough option to the input', () => {
    render(renderNativeSearch({
      ...base(), controls: 'results', autocomplete: 'off', spellcheck: false, autocapitalize: 'none',
      autocorrect: 'off', inputmode: 'search', enterkeyhint: 'search', disabled: () => false,
    }), container);
    const field = input();
    expect(field.getAttribute('aria-controls')).to.equal('results');
    expect(field.getAttribute('autocomplete')).to.equal('off');
    expect(field.getAttribute('spellcheck')).to.equal('false');
    expect(field.getAttribute('autocapitalize')).to.equal('none');
    expect(field.getAttribute('autocorrect')).to.equal('off');
    expect(field.getAttribute('inputmode')).to.equal('search');
    expect(field.getAttribute('enterkeyhint')).to.equal('search');
    expect(field.disabled).to.equal(false);
    render(renderNativeSearch({ ...base(), spellcheck: true }), container);
    expect(input().getAttribute('spellcheck')).to.equal('true');
  });

  it('reports typed values and calls the keydown handler only when one is supplied', () => {
    const values: string[] = [];
    const keys: string[] = [];
    render(renderNativeSearch({ ...base(), onValue: (value) => values.push(value), onKeydown: (event) => keys.push(event.key) }), container);
    const field = input();
    field.value = 'abc';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(values).to.deep.equal(['abc']);
    expect(keys).to.deep.equal(['ArrowDown']);
    render(renderNativeSearch({ ...base(), onValue: (value) => values.push(value) }), container);
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(keys, 'no handler was bound this time').to.deep.equal(['ArrowDown']);
  });

  it('keeps a disabled or read-only field from reporting values and hides the clear button for read-only', () => {
    const values: string[] = [];
    render(renderNativeSearch({ ...base(), value: 'abc', disabled: () => true, onValue: (value) => values.push(value) }), container);
    expect(input().disabled).to.equal(true);
    input().dispatchEvent(new Event('input', { bubbles: true }));
    expect(values).to.deep.equal([]);
    expect(container.querySelector('button')!.disabled).to.equal(true);

    render(renderNativeSearch({ ...base(), value: 'abc', readOnly: true, onValue: (value) => values.push(value) }), container);
    expect(input().readOnly).to.equal(true);
    input().dispatchEvent(new Event('input', { bubbles: true }));
    expect(values).to.deep.equal([]);
    expect(container.querySelector('button') === null, 'a read-only field has nothing to clear').to.equal(true);
  });

  it('clears the field, reports the empty value and returns focus to the input', () => {
    const values: string[] = [];
    render(renderNativeSearch({ ...base(), value: 'abc', onValue: (value) => values.push(value) }), container);
    const button = container.querySelector('button')!;
    expect(button.getAttribute('aria-label')).to.equal('Clear search');
    expect(button.getAttribute('part')).to.equal('search-clear');
    input().value = 'abc';
    button.click();
    expect(values).to.deep.equal(['']);
    expect(input().value).to.equal('');
    expect(container.contains(document.activeElement) && document.activeElement === input()).to.equal(true);
  });

  it('contains input events inside the field only when asked', () => {
    const seen: string[] = [];
    container.addEventListener('input', () => seen.push('input'));
    render(renderNativeSearch({ ...base(), containInput: true }), container);
    input().dispatchEvent(new Event('input', { bubbles: true }));
    expect(seen).to.deep.equal([]);
    render(renderNativeSearch({ ...base(), containInput: false }), container);
    input().dispatchEvent(new Event('input', { bubbles: true }));
    expect(seen).to.deep.equal(['input']);
  });

  it('relays focus and blur from the host instead of the inner input', async () => {
    const seen: string[] = [];
    host.addEventListener('focus', () => seen.push('host-focus'));
    host.addEventListener('blur', () => seen.push('host-blur'));
    render(renderNativeSearch(base()), container);
    const sibling = container.appendChild(document.createElement('button'));
    await focusByKeyboard(input());
    expect(seen).to.deep.equal(['host-focus']);
    await focusByKeyboard(sibling);
    expect(seen).to.deep.equal(['host-focus', 'host-blur']);
  });

  it('treats the input and search-clear button as a single focus pair', async () => {
    const seen: string[] = [];
    host.addEventListener('focus', () => seen.push('host-focus'));
    host.addEventListener('blur', () => seen.push('host-blur'));
    render(renderNativeSearch({ ...base(), value: 'abc' }), container);
    const clearButton = container.querySelector<HTMLButtonElement>('[part="search-clear"]')!;
    const outside = container.appendChild(document.createElement('button'));
    outside.textContent = 'Outside';

    await focusByKeyboard(input());
    expect(seen).to.deep.equal(['host-focus']);

    await sendKeys({ press: 'Tab' });
    expect(document.activeElement === clearButton, 'Tab moves from input to search-clear').to.equal(true);
    expect(seen, 'moving between input and clear button stays inside the search pair').to.deep.equal(['host-focus']);

    await sendKeys({ press: 'Tab' });
    expect(document.activeElement === outside, 'Tab moves from search-clear to outside').to.equal(true);
    expect(seen, 'blurring from the clear button to outside relays host blur').to.deep.equal(['host-focus', 'host-blur']);

    await sendKeys({ press: 'Shift+Tab' });
    expect(document.activeElement === clearButton, 'Shift+Tab enters directly on search-clear').to.equal(true);
    expect(seen, 'entering directly on the clear button relays host focus').to.deep.equal(['host-focus', 'host-blur', 'host-focus']);

    await sendKeys({ press: 'Shift+Tab' });
    expect(document.activeElement === input(), 'Shift+Tab returns to input').to.equal(true);
    expect(seen, 'returning from the clear button to the input stays inside the search pair').to.deep.equal(['host-focus', 'host-blur', 'host-focus']);

    await focusByKeyboard(outside);
    expect(seen).to.deep.equal(['host-focus', 'host-blur', 'host-focus', 'host-blur']);
  });

  it('relays no host focus or blur while focus moves between a shadow sibling and the search pair', async () => {
    const shadowHost = container.appendChild(document.createElement('div'));
    const root = shadowHost.attachShadow({ mode: 'open' });
    const shadowSibling = root.appendChild(document.createElement('button'));
    shadowSibling.textContent = 'Shadow sibling';
    const searchSlot = root.appendChild(document.createElement('div'));
    const lightSibling = container.appendChild(document.createElement('button'));
    lightSibling.id = 'light-outside';
    lightSibling.textContent = 'Light sibling';
    render(renderNativeSearch({ ...base(), host: shadowHost, value: 'abc' }), searchSlot);

    const searchInput = searchSlot.querySelector<HTMLInputElement>('input')!;
    const clearButton = searchSlot.querySelector<HTMLButtonElement>('[part="search-clear"]')!;
    const events: Array<{ type: string; relatedId: string | null }> = [];
    const record = (event: FocusEvent) => {
      events.push({
        type: event.type,
        relatedId: event.relatedTarget instanceof Element ? event.relatedTarget.id || event.relatedTarget.localName : null,
      });
    };
    shadowHost.addEventListener('focus', record);
    shadowHost.addEventListener('blur', record);

    await focusByKeyboard(shadowSibling);
    events.length = 0;

    await sendKeys({ press: 'Tab' });
    expect(root.activeElement === searchInput, 'Tab moves from shadow sibling into search input').to.equal(true);
    expect(events, 'shadow sibling -> search input stays inside the host').to.deep.equal([]);

    await sendKeys({ press: 'Tab' });
    expect(root.activeElement === clearButton, 'Tab moves from search input to clear button').to.equal(true);
    expect(events, 'input to clear transition stays suppressed inside shadow root').to.deep.equal([]);

    await sendKeys({ press: 'Shift+Tab' });
    expect(root.activeElement === searchInput, 'Shift+Tab moves from clear button back to search input').to.equal(true);
    expect(events, 'clear to input transition stays suppressed inside shadow root').to.deep.equal([]);

    await sendKeys({ press: 'Shift+Tab' });
    expect(root.activeElement === shadowSibling, 'Shift+Tab moves back to shadow sibling').to.equal(true);
    expect(events, 'search input -> shadow sibling stays inside the host').to.deep.equal([]);

    await focusByKeyboard(lightSibling);
    events.length = 0;

    await sendKeys({ press: 'Shift+Tab' });
    expect(root.activeElement === clearButton, 'Shift+Tab enters search clear from light DOM').to.equal(true);
    await sendKeys({ press: 'Tab' });
    expect(document.activeElement === lightSibling, 'Tab leaves search clear back to light DOM').to.equal(true);
    expect(events, 'external relatedTarget outside shadowRoot is preserved').to.deep.equal([
      { type: 'focus', relatedId: 'light-outside' },
      { type: 'blur', relatedId: 'light-outside' },
    ]);
  });
});

it('ignores its clear button once the field stops being editable', () => {
  const container = document.body.appendChild(document.createElement('div'));
  try {
    let disabled = false;
    const values: string[] = [];
    render(renderNativeSearch({
      host: container, part: 'search', value: 'query', label: 'Search', placeholder: '', clearLabel: 'Clear',
      disabled: () => disabled, onValue: (value: string) => values.push(value),
    }), container);
    disabled = true;
    container.querySelector('button')!.click();
    expect(values).to.deep.equal([]);
    disabled = false;
    container.querySelector('button')!.click();
    expect(values).to.deep.equal(['']);
  } finally {
    render(undefined, container);
    container.remove();
  }
});

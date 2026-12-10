import { expect, html } from '@open-wc/testing';
import { render } from 'lit';
import { booleanProperty, liveBooleanProperty } from './native-boolean-property.js';

const select = (selected: string, live: boolean) => {
  const bind = live ? liveBooleanProperty : booleanProperty;
  return html`<select>${['a', 'b', 'c'].map((value) => html`<option value=${value}
    .selected=${bind(value === selected)}>${value}</option>`)}</select>`;
};

describe('booleanProperty', () => {
  let host: HTMLElement;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
  });
  afterEach(() => host.remove());

  it('assigns the property without writing a content attribute', () => {
    render(select('b', false), host);
    const control = host.querySelector('select')!;
    expect(control.value).to.equal('b');
    expect(Array.from(control.options, (option) => option.hasAttribute('selected'))).to.deep.equal([false, false, false]);
    render(select('c', false), host);
    expect(control.value).to.equal('c');
  });

  it('leaves a user edit alone until its value changes, like a plain property binding', () => {
    render(select('b', false), host);
    const control = host.querySelector('select')!;
    control.value = 'a';
    render(select('b', false), host);
    expect(control.value).to.equal('a');
    render(select('c', false), host);
    expect(control.value).to.equal('c');
  });

  it('re-asserts the bound value over a user edit in live mode', () => {
    render(select('b', true), host);
    const control = host.querySelector('select')!;
    control.value = 'a';
    render(select('b', true), host);
    expect(control.value).to.equal('b');
  });

  it('drops a served default-state attribute on its first update and keeps the bound state', () => {
    // A static attribute stands in for the one server rendering emitted before hydration.
    const box = (checked: boolean) => html`<input type="checkbox" checked .checked=${liveBooleanProperty(checked)}>`;
    render(box(true), host);
    const input = host.querySelector('input')!;
    expect(input.hasAttribute('checked')).to.equal(false);
    expect(input.checked).to.equal(true);

    const other = document.createElement('div');
    document.body.append(other);
    try {
      render(box(false), other);
      const unchecked = other.querySelector('input')!;
      expect(unchecked.hasAttribute('checked')).to.equal(false);
      expect(unchecked.checked).to.equal(false);
    } finally {
      other.remove();
    }
  });

  it('keeps a served selected option selected after dropping its attribute', () => {
    // Static attributes stand in for the ones server rendering emitted before hydration.
    render(html`<select><option value="a" .selected=${liveBooleanProperty(false)}>a</option><option value="b" selected
      .selected=${liveBooleanProperty(true)}>b</option></select>`, host);
    const control = host.querySelector('select')!;
    expect(control.value).to.equal('b');
    expect(Array.from(control.options, (option) => option.hasAttribute('selected'))).to.deep.equal([false, false]);
  });

  it('keeps a reflecting property in sync with its attribute', () => {
    const details = (open: boolean) => html`<details .open=${booleanProperty(open)}><summary>S</summary>Body</details>`;
    render(details(false), host);
    const element = host.querySelector('details')!;
    expect(element.hasAttribute('open')).to.equal(false);
    render(details(true), host);
    expect(element.hasAttribute('open')).to.equal(true);
  });

  it('rejects a binding that is not a property binding', () => {
    expect(() => render(html`<input checked=${booleanProperty(true)}>`, host)).to.throw(/property binding/);
  });
});

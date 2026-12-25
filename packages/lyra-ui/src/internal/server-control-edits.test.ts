import { expect } from '@open-wc/testing';
import { html, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { captureDevWarnings } from '../../test/expected-dev-warnings.js';
import { LyraElement } from './lyra-element.js';
import { liveBooleanProperty } from './native-boolean-property.js';
import { tag } from './prefix.js';
import { installServerControlSupport } from './server-control-edits.js';

// Lit is not patched for hydration here, so each host re-renders over the served markup. The edit
// then has to move to the control that replaced the visitor's; test/hydration covers adoption.
let count = 0;
installServerControlSupport();

async function upgrade(
  shadow: string,
  template: () => TemplateResult,
  edit: (root: ShadowRoot) => void,
): Promise<{ root: ShadowRoot; events: string[] }> {
  const name = tag(`demo-server-control-${++count}`);
  const container = document.createElement('div');
  document.body.append(container);
  after(() => container.remove());
  container.setHTMLUnsafe(`<${name}><template shadowrootmode="open">${shadow}</template></${name}>`);
  const host = container.firstElementChild!;
  edit(host.shadowRoot!);
  const events: string[] = [];
  for (const type of ['input', 'change', 'blur', 'focusout'])
    host.shadowRoot!.addEventListener(type, (event) => {
      const target = event.target as HTMLInputElement;
      events.push(`${type} ${target.type === 'checkbox' || target.type === 'radio' ? target.checked : target.value}`);
    }, true);
  // The unpatched re-render itself warns; another test owns that message.
  await captureDevWarnings(async () => {
    customElements.define(name, class extends LyraElement {
      override render(): TemplateResult { return template(); }
    });
    await (host as LyraElement).updateComplete;
  });
  return { root: host.shadowRoot!, events };
}

describe('server control edits', () => {
  it('moves typed text and its caret to the re-rendered control', async () => {
    const { root, events } = await upgrade(
      '<input id="a" value="server"><textarea id="b">server</textarea>',
      () => html`<input id="a" .value=${live('server')} /><textarea id="b" .value=${live('server')}></textarea>`,
      (served) => {
        const input = served.querySelector('input')!;
        input.focus();
        input.value = 'typed';
        input.setSelectionRange(1, 2);
      },
    );
    const input = root.querySelector('input')!;
    expect([input.value, input.selectionStart, input.selectionEnd]).to.deep.equal(['typed', 1, 2]);
    expect(root.activeElement === input).to.equal(true);
    expect(root.querySelector('textarea')!.value).to.equal('server');
    expect(events.filter((entry) => entry.startsWith('input'))).to.deep.equal(['input typed']);
    expect(events.some((entry) => entry.startsWith('change'))).to.equal(false);
  });

  it('reports a left text field, a checkbox, the picked radio, a range and a select as committed', async () => {
    const radio = (id: string) => html`<input id=${id} type="radio" name="r" .checked=${liveBooleanProperty(id === 'r1')} />`;
    const { events } = await upgrade(
      `<input id="t"><input id="c" type="checkbox"><input id="r1" type="radio" name="r" checked><input id="r2" type="radio" name="r">
       <input id="n" type="range" max="10" value="2"><select id="s"><option>x</option><option>y</option></select>`,
      () => html`<input id="t" /><input id="c" type="checkbox" />${radio('r1')}${radio('r2')}<input id="n" type="range" max="10" .value=${'2'} />
        <select id="s"><option>x</option><option>y</option></select>`,
      (served) => {
        served.querySelector<HTMLInputElement>('#t')!.value = 'left';
        served.querySelector<HTMLInputElement>('#c')!.checked = true;
        served.querySelector<HTMLInputElement>('#r2')!.checked = true;
        served.querySelector<HTMLInputElement>('#n')!.value = '7';
        served.querySelector<HTMLSelectElement>('#s')!.value = 'y';
      },
    );
    expect(events).to.deep.equal([
      'input left', 'change left', 'blur left', 'focusout left', 'input true', 'change true',
      'input true', 'change true', 'input 7', 'change 7', 'input y', 'change y',
    ]);
  });

  it('gives way to newer data, a disabled control and a control that is gone', async () => {
    const { root, events } = await upgrade(
      '<input id="a" value="server"><input id="b" value="server"><input id="c" value="server"><input type="hidden" value="h">',
      () => html`<input id="a" .value=${'application'} /><input id="b" disabled .value=${'server'} />`,
      (served) => { for (const input of served.querySelectorAll('input')) input.value = 'typed'; },
    );
    expect([...root.querySelectorAll('input')].map((input) => input.value)).to.deep.equal(['application', 'server']);
    expect(events).to.deep.equal([]);
  });
});

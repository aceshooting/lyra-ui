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

  it('keeps native radio group DOM and state synchronized when the application selects a third option pre-hydration', async () => {
    const radio = (id: string, checked: boolean) =>
      html`<input id=${id} type="radio" name="choice" .checked=${liveBooleanProperty(checked)} />`;
    const { root, events } = await upgrade(
      '<input id="r1" type="radio" name="choice" checked><input id="r2" type="radio" name="choice"><input id="r3" type="radio" name="choice">',
      () => html`${radio('r1', false)}${radio('r2', false)}${radio('r3', true)}`,
      (served) => {
        served.querySelector<HTMLInputElement>('#r2')!.checked = true;
      },
    );
    expect([...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')].map((r) => r.checked)).to.deep.equal([
      false,
      false,
      true,
    ]);
    expect(events).to.deep.equal([]);
  });

  it('maps pre-hydration edits onto matching duplicate textareas by occurrence index', async () => {
    const { root, events } = await upgrade(
      '<textarea>first</textarea><textarea>second</textarea>',
      () => html`<textarea .value=${live('first')}></textarea><textarea .value=${live('second')}></textarea>`,
      (served) => {
        const areas = served.querySelectorAll('textarea');
        areas[0]!.value = 'edited-1';
        areas[1]!.value = 'edited-2';
      },
    );
    expect([...root.querySelectorAll('textarea')].map((a) => a.value)).to.deep.equal(['edited-1', 'edited-2']);
    expect(events).to.deep.equal([
      'input edited-1', 'change edited-1', 'blur edited-1', 'focusout edited-1',
      'input edited-2', 'change edited-2', 'blur edited-2', 'focusout edited-2',
    ]);
  });

  it('restores the served radio selection when the visitor-picked radio becomes disabled pre-hydration', async () => {
    const { root, events } = await upgrade(
      '<input id="r1" type="radio" name="opt" checked><input id="r2" type="radio" name="opt">',
      () => html`<input id="r1" type="radio" name="opt" .checked=${liveBooleanProperty(true)} /><input id="r2" type="radio" name="opt" disabled .checked=${liveBooleanProperty(false)} />`,
      (served) => {
        served.querySelector<HTMLInputElement>('#r2')!.checked = true;
      },
    );
    expect([...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')].map((r) => r.checked)).to.deep.equal([
      true,
      false,
    ]);
    expect(events).to.deep.equal([]);
  });
});

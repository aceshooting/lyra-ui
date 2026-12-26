import { expect } from '@open-wc/testing';
import { html, LitElement, type PropertyValues, type TemplateResult } from 'lit';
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

  it('preserves edits, handles app overrides, file picks, selects, empty textareas, and viewless documents during in-place hydration', async () => {
    async function upgradeInPlace(
      shadow: string,
      applyDuringUpdate: (root: ShadowRoot) => void,
      edit: (root: ShadowRoot) => void,
      options: { hostValue?: string; shouldRender?: boolean; doc?: Document } = {},
    ): Promise<{ root: ShadowRoot; events: string[] }> {
      const name = tag(`demo-server-inplace-${++count}`);
      const targetDoc = options.doc ?? document;
      const container = targetDoc.createElement('div');
      targetDoc.body.append(container);
      if (targetDoc === document) after(() => container.remove());
      const valueAttr = options.hostValue !== undefined ? ` value="${options.hostValue}"` : '';
      (container as HTMLDivElement & { setHTMLUnsafe(html: string): void }).setHTMLUnsafe(
        `<${name}${valueAttr}><template shadowrootmode="open">${shadow}</template></${name}>`,
      );
      const host = container.firstElementChild!;
      edit(host.shadowRoot!);
      const events: string[] = [];
      for (const type of ['input', 'change', 'blur', 'focusout']) {
        host.shadowRoot!.addEventListener(type, (event) => {
          const target = event.target as HTMLInputElement;
          events.push(`${type} ${target.type === 'checkbox' || target.type === 'radio' ? target.checked : target.type === 'file' ? (target.files?.length ?? 0) : target.value}`);
        }, true);
      }
      class InPlaceProbe extends LyraElement {
        static override properties = {
          value: { type: String },
        };
        value = '';
        protected override shouldUpdate(): boolean {
          return options.shouldRender ?? true;
        }
        protected override update(changed: PropertyValues): void {
          applyDuringUpdate(this.shadowRoot!);
          const reactiveUpdate = (Object.getPrototypeOf(LitElement.prototype) as { update(this: LitElement, changed: PropertyValues): void }).update;
          reactiveUpdate.call(this, changed);
        }
      }
      customElements.define(name, InPlaceProbe);
      if (targetDoc !== document) customElements.upgrade(host);
      await (host as LyraElement).updateComplete;
      return { root: host.shadowRoot!, events };
    }

    // 1. In-place text/checkbox/textarea/select/file hydration:
    //    - visitor edit on kept input replays; app write (including nullish) overrides; disabled/readonly restores held;
    //    - checkbox setter accepts boolean; textarea inherits host value attr when empty;
    //    - select with defaultSelected untouched vs edited in-place vs empty select;
    //    - file input with picked file replays, empty file input stays silent.
    const { root: r1, events: e1 } = await upgradeInPlace(
      '<input id="kept" value="server"><input id="overridden" value="server"><input id="cleared" value="server">' +
      '<input id="untouched" value="server"><input id="dis" value="server"><input id="ro" value="server">' +
      '<input id="chk" type="checkbox"><textarea id="ta-host"></textarea><textarea id="ta-plain"></textarea>' +
      '<select id="sel-same"><option value="a">A</option><option value="b" selected>B</option></select>' +
      '<select id="sel-edit"><option value="x">X</option><option value="y">Y</option></select>' +
      '<select id="sel-empty"></select><input id="file-picked" type="file"><input id="file-empty" type="file">',
      (shadow) => {
        const kept = shadow.querySelector<HTMLInputElement>('#kept')!;
        expect(kept.value).to.equal('server');
        kept.value = 'server';
        shadow.querySelector<HTMLInputElement>('#overridden')!.value = 'app-wins';
        (shadow.querySelector<HTMLInputElement>('#cleared') as unknown as { value: unknown }).value = undefined;
        shadow.querySelector<HTMLInputElement>('#untouched')!.value = 'app-fresh';
        const dis = shadow.querySelector<HTMLInputElement>('#dis')!;
        dis.disabled = true;
        const ro = shadow.querySelector<HTMLInputElement>('#ro')!;
        ro.readOnly = true;
        shadow.querySelector<HTMLInputElement>('#chk')!.checked = true;
        shadow.querySelector<HTMLTextAreaElement>('#ta-host')!.value = 'from-host';
        shadow.querySelector<HTMLTextAreaElement>('#ta-plain')!.value = '';
        shadow.querySelector<HTMLSelectElement>('#sel-edit')!.value = 'x';
      },
      (shadow) => {
        shadow.querySelector<HTMLInputElement>('#kept')!.value = 'typed';
        shadow.querySelector<HTMLInputElement>('#overridden')!.value = 'stale';
        shadow.querySelector<HTMLInputElement>('#cleared')!.value = 'stale';
        shadow.querySelector<HTMLInputElement>('#dis')!.value = 'blocked';
        shadow.querySelector<HTMLInputElement>('#ro')!.value = 'blocked';
        shadow.querySelector<HTMLTextAreaElement>('#ta-host')!.value = 'visitor-ta';
        shadow.querySelector<HTMLSelectElement>('#sel-edit')!.value = 'y';
        const fileInput = shadow.querySelector<HTMLInputElement>('#file-picked')!;
        const dt = new DataTransfer();
        dt.items.add(new File(['hi'], 'note.txt', { type: 'text/plain' }));
        fileInput.files = dt.files;
      },
      { hostValue: 'from-host' },
    );
    expect(r1.querySelector<HTMLInputElement>('#kept')!.value).to.equal('typed');
    expect(r1.querySelector<HTMLInputElement>('#overridden')!.value).to.equal('app-wins');
    expect(r1.querySelector<HTMLInputElement>('#cleared')!.value).to.equal('');
    expect(r1.querySelector<HTMLInputElement>('#untouched')!.value).to.equal('app-fresh');
    expect(r1.querySelector<HTMLInputElement>('#dis')!.value).to.equal('server');
    expect(r1.querySelector<HTMLInputElement>('#ro')!.value).to.equal('server');
    expect(r1.querySelector<HTMLInputElement>('#chk')!.checked).to.equal(true);
    expect(r1.querySelector<HTMLTextAreaElement>('#ta-host')!.value).to.equal('visitor-ta');
    expect(r1.querySelector<HTMLSelectElement>('#sel-edit')!.value).to.equal('y');
    expect(e1).to.deep.equal([
      'input typed', 'change typed', 'blur typed', 'focusout typed',
      'input visitor-ta', 'change visitor-ta', 'blur visitor-ta', 'focusout visitor-ta',
      'input y', 'change y',
      'input 1', 'change 1',
    ]);

    // 2. In-place radio group: visitor picks sibling while app keeps server selection (a1 stays unchecked, a2 replays),
    //    plus untouched checked/unchecked radios, an unnamed cleared radio whose app state also turns false,
    //    and an empty textarea with no host value attribute.
    const { root: r2, events: e2 } = await upgradeInPlace(
      '<input id="a1" type="radio" name="grp" checked><input id="a2" type="radio" name="grp">' +
      '<input id="a3" type="radio" name="grp"><input id="solo-on" type="radio" name="solo" checked>' +
      '<input id="unnamed" type="radio" checked><textarea id="ta-nohost"></textarea>',
      (shadow) => {
        shadow.querySelector<HTMLInputElement>('#a1')!.checked = true;
        shadow.querySelector<HTMLInputElement>('#a2')!.checked = false;
        shadow.querySelector<HTMLInputElement>('#a3')!.checked = false;
        shadow.querySelector<HTMLInputElement>('#solo-on')!.checked = true;
        shadow.querySelector<HTMLInputElement>('#unnamed')!.checked = false;
      },
      (shadow) => {
        shadow.querySelector<HTMLInputElement>('#a2')!.checked = true;
        shadow.querySelector<HTMLInputElement>('#unnamed')!.checked = false;
      },
    );
    expect([
      r2.querySelector<HTMLInputElement>('#a1')!.checked,
      r2.querySelector<HTMLInputElement>('#a2')!.checked,
      r2.querySelector<HTMLInputElement>('#a3')!.checked,
      r2.querySelector<HTMLInputElement>('#solo-on')!.checked,
      r2.querySelector<HTMLInputElement>('#unnamed')!.checked,
    ]).to.deep.equal([false, true, false, true, false]);
    expect(e2).to.deep.equal(['input true', 'change true']);

    // 3. In-place radio group overridden by application restores held radio states and suppresses replay.
    const { root: r3, events: e3 } = await upgradeInPlace(
      '<input id="b1" type="radio" name="grp2" checked><input id="b2" type="radio" name="grp2"><input id="b3" type="radio" name="grp2">',
      (shadow) => {
        shadow.querySelector<HTMLInputElement>('#b1')!.checked = false;
        shadow.querySelector<HTMLInputElement>('#b2')!.checked = false;
        shadow.querySelector<HTMLInputElement>('#b3')!.checked = true;
      },
      (shadow) => {
        shadow.querySelector<HTMLInputElement>('#b2')!.checked = true;
      },
    );
    expect([
      r3.querySelector<HTMLInputElement>('#b1')!.checked,
      r3.querySelector<HTMLInputElement>('#b2')!.checked,
      r3.querySelector<HTMLInputElement>('#b3')!.checked,
    ]).to.deep.equal([false, false, true]);
    expect(e3).to.deep.equal([]);

    // 4. Skipped render (`shouldUpdate() === false`) suppresses select/input/file replay.
    const { events: e4 } = await upgradeInPlace(
      '<select id="s"><option value="1">1</option><option value="2">2</option></select><input id="i" value="a">',
      () => {},
      (shadow) => {
        shadow.querySelector<HTMLSelectElement>('#s')!.value = '2';
        shadow.querySelector<HTMLInputElement>('#i')!.value = 'b';
      },
      { shouldRender: false },
    );
    expect(e4).to.deep.equal([]);

    // 5. Viewless document (defaultView === null) at release time safely skips event dispatch in replay().
    const inertDoc = document.implementation.createHTMLDocument('inert');
    const { events: e5 } = await upgradeInPlace(
      '<input id="v" value="server">',
      (shadow) => {
        const input = shadow.querySelector<HTMLInputElement>('#v')!;
        input.value = 'server';
        inertDoc.body.append(input);
      },
      (shadow) => { shadow.querySelector<HTMLInputElement>('#v')!.value = 'edited'; },
    );
    expect(e5).to.deep.equal([]);
  });
});

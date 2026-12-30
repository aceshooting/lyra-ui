import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';
import type { LyraVirtualList } from '../../src/components/layout/virtual-list/virtual-list.class.js';

interface Host extends HTMLElement {
  value: string;
  checked: boolean;
  items: unknown[];
  updateComplete: Promise<boolean>;
}
type Template = Parameters<typeof ssrFixture>[0];

const settled = async (host: { updateComplete: Promise<boolean> }): Promise<void> => {
  await host.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 20));
  await host.updateComplete;
};

/**
 * Hydrates a page as its visitor finds it: the server markup is live first, `before` acts on it,
 * and only then do the hosts connect and hydrate. The registered definitions of this page upgrade
 * on connection, so the markup is edited in the inert parsed document and moved in afterwards.
 */
async function upgradeServed(
  template: Template,
  before: (form: HTMLFormElement) => void,
  during?: (form: HTMLFormElement) => void,
): Promise<HTMLFormElement> {
  // Loads the definitions and checks that the unedited page hydrates cleanly.
  await ssrFixture(template);
  const served = await ssrStaticDocument(template);
  const markup = served.body.getHTML({ serializableShadowRoots: true, shadowRoots: [...served.querySelectorAll('*')].flatMap((node) => node.shadowRoot ?? []) });
  const parse = (Document as unknown as { parseHTMLUnsafe(html: string): Document }).parseHTMLUnsafe;
  const form = parse(`<!doctype html><body>${markup}`).querySelector('form')!;
  before(form);
  const container = document.createElement('div');
  container.setAttribute('data-ssr-fixture', '');
  document.body.append(container);
  cleanups.push(container);
  container.append(form);
  during?.(form);
  for (const host of form.querySelectorAll<Host>('*')) if ('updateComplete' in host) await settled(host);
  return form;
}
const shadowText = (host: Element): string => [...host.shadowRoot!.children]
  .filter((node) => node.localName !== 'style').map((node) => node.textContent).join(' ');
const cleanups: Element[] = [];
afterEach(() => { for (const node of cleanups.splice(0)) node.remove(); });

const native = <T extends HTMLElement = HTMLInputElement>(form: ParentNode, tag: string, selector = 'input, textarea'): T =>
  form.querySelector(tag)!.shadowRoot!.querySelector<T>(selector)!;

describe('text entered before hydration', () => {
  const cases: [string, Template, string, string][] = [
    ['lr-input', html`<form><lr-input name="f" value="server" clearable></lr-input></form>`, 'typed', 'typed'],
    ['lr-textarea', html`<form><lr-textarea name="f" value="server"></lr-textarea></form>`, 'typed', 'typed'],
    ['lr-number-input', html`<form><lr-number-input name="f" value="5"></lr-number-input></form>`, '42', '42'],
    ['lr-chat-composer', html`<form><lr-chat-composer name="f"></lr-chat-composer></form>`, 'typed', 'typed'],
  ];
  for (const [tag, template, text, value] of cases) {
    it(`${tag} adopts it as its value, form value and interaction state`, async () => {
      let node!: HTMLInputElement;
      const form = await upgradeServed(template, (page) => {
        node = native(page, tag);
        node.value = text;
      });
      const host = form.querySelector<Host>(tag)!;
      expect(native(form, tag) === node, 'the served control is kept').to.equal(true);
      expect(node.value).to.equal(text);
      expect(host.value).to.equal(value);
      if (host.matches(':state(blank)') || 'form' in host) expect(new FormData(form).get('f') ?? value).to.equal(value);
    });
  }

  it('shows the clear action an empty served field did not have, on the same control', async () => {
    let node!: HTMLInputElement;
    const form = await upgradeServed(html`<form><lr-input name="f" clearable required></lr-input></form>`, (page) => {
      node = native(page, 'lr-input');
      node.value = 'typed';
    });
    const host = form.querySelector<Host & { checkValidity(): boolean }>('lr-input')!;
    expect(native(form, 'lr-input') === node).to.equal(true);
    expect(host.shadowRoot!.querySelector('[part="clear-button"]') !== null).to.equal(true);
    expect(host.checkValidity()).to.equal(true);
    expect(new FormData(form).get('f')).to.equal('typed');
    host.setAttribute('value', 'later default');
    expect(host.value).to.equal('typed', 'the value is dirty');
    form.reset();
    expect(host.value).to.equal('later default');
  });

  // The same edit made before and after hydration has to end in the same component state.
  const same: [string, Template, string, string?][] = [
    ['lr-phone-input', html`<form><lr-phone-input name="f" label="F" default-country="LU"></lr-phone-input></form>`, '621123456', 'input'],
    ['lr-duration-input', html`<form><lr-duration-input name="f" label="F"></lr-duration-input></form>`, '3'],
    ['lr-otp-input', html`<form><lr-otp-input name="f" label="F" length="4"></lr-otp-input></form>`, '1234'],
    ['lr-time-input', html`<form><lr-time-input name="f" label="F"></lr-time-input></form>`, '10:30'],
    ['lr-combobox', html`<form><lr-combobox name="f" label="F" allow-create><lr-option value="a">Alpha</lr-option></lr-combobox></form>`, 'Alp'],
    ['lr-markdown-editor', html`<form><lr-markdown-editor name="f" label="F" value="server"></lr-markdown-editor></form>`, 'typed'],
    ['lr-code-editor', html`<form><lr-code-editor name="f" label="F" value="server"></lr-code-editor></form>`, 'typed'],
  ];
  for (const [tag, template, text, selector] of same) {
    it(`${tag} ends where the same edit after hydration would`, async () => {
      const outcome = (form: HTMLFormElement): unknown[] =>
        [form.querySelector<Host>(tag)!.value, new FormData(form).get('f'), native(form, tag, selector).value];
      const early = await upgradeServed(template, (page) => { native(page, tag, selector).value = text; });
      const late = await upgradeServed(template, () => {});
      const node = native(late, tag, selector);
      node.value = text;
      node.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
      node.dispatchEvent(new Event('change', { bubbles: true }));
      node.dispatchEvent(new FocusEvent('blur', { composed: true }));
      node.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
      for (const form of [early, late]) await settled(form.querySelector<Host>(tag)!);
      expect(outcome(early)).to.deep.equal(outcome(late));
    });
  }

  for (const text of ['654321', '']) {
    it(`lr-input with a mask keeps ${text ? 'the text' : 'an emptied field'}, whose code loads later`, async () => {
      const form = await upgradeServed(
        html`<form><lr-input name="f" label="F" mask="999-999" value="123456"></lr-input></form>`,
        (page) => { native(page, 'lr-input').value = text; },
      );
      expect(form.querySelector<Host>('lr-input')!.value).to.equal(text);
      expect(new FormData(form).get('f')).to.equal(text);
      expect(native(form, 'lr-input').value.replace('-', '')).to.equal(text);
    });
  }

  for (const [tag, template, limit] of [
    ['lr-input', html`<form><lr-input name="f" label="F" value="abc"></lr-input></form>`, { pattern: '[0-9]+' }],
    ['lr-input', html`<form><lr-input name="f" label="F" value="abc" pattern="[0-9]+"></lr-input></form>`, { pattern: '[a-z]+' }],
    ['lr-number-input', html`<form><lr-number-input name="f" label="F" value="3"></lr-number-input></form>`, { min: 5 }],
    ['lr-textarea', html`<form><lr-textarea name="f" label="F" value="abc"></lr-textarea></form>`, { minlength: 5 }],
    ['lr-input', html`<form><lr-input name="f" label="F" value="abc"></lr-input></form>`, { type: 'email' }],
  ] as [string, Template, { pattern?: string }][]) {
    it(`${tag} applies ${JSON.stringify(limit)} set on the served page before it hydrates`, async () => {
      let early: boolean | undefined;
      let node!: HTMLInputElement;
      const form = await upgradeServed(template, (page) => { node = native(page, tag); }, (page) => {
        Object.assign(page.querySelector(tag)!, limit);
        early = page.matches(':valid');
      });
      const valid = limit.pattern === '[a-z]+';
      expect([early, form.matches(':valid')]).to.deep.equal([valid, valid]);
      expect(native(form, tag) === node, 'the served control is kept').to.equal(true);
    });
  }

  it('uses the length limits and pattern hint set before hydration', async () => {
    const form = await upgradeServed(
      html`<form><lr-input name="f" value="aa" title="old" pattern="[0-9]+" minlength="1" maxlength="2"></lr-input></form>`,
      () => {},
      (page) => { Object.assign(page.querySelector('lr-input')!, { title: 'digits only', minlength: 2.5, maxlength: 8 }); },
    );
    const control = native(form, 'lr-input');
    expect([control.minLength, control.maxLength, control.title]).to.deep.equal([2, 8, 'digits only']);
    expect(form.querySelector('lr-input')!.validationMessage).to.include('digits only');
  });

  it('removes native limits cleared before hydration', async () => {
    const form = await upgradeServed(
      html`<form><lr-input name="f" value="aa" title="old" minlength="1" maxlength="2"></lr-input></form>`,
      () => {},
      (page) => { Object.assign(page.querySelector('lr-input')!, { title: '', minlength: undefined, maxlength: undefined }); },
    );
    const control = native(form, 'lr-input');
    expect([control.minLength, control.maxLength, control.title]).to.deep.equal([-1, -1, '']);
  });

  for (const [tag, template] of [
    ['lr-textarea', html`<form><lr-textarea name="f" value="aa" minlength="1" maxlength="2"></lr-textarea></form>`],
    ['lr-chat-composer', html`<form><lr-chat-composer name="f" value="aa" minlength="1" maxlength="2"></lr-chat-composer></form>`],
    ['lr-markdown-editor', html`<form><lr-markdown-editor name="f" value="aa" minlength="1" maxlength="2"></lr-markdown-editor></form>`],
  ] as [string, Template][]) {
    it(`${tag} hands changed and removed length limits to its native field`, async () => {
      for (const [minlength, maxlength] of [[2.9, 8], [undefined, undefined]]) {
        const form = await upgradeServed(template, () => {}, (page) => {
          Object.assign(page.querySelector(tag)!, { minlength, maxlength });
        });
        const control = native(form, tag);
        expect([control.minLength, control.maxLength]).to.deep.equal(minlength === undefined ? [-1, -1] : [2, 8]);
      }
    });
  }

  it('leaves room for formatting added before hydration', async () => {
    const form = await upgradeServed(
      html`<form><lr-input name="f" value="aa" maxlength="2"></lr-input></form>`,
      () => {},
      (page) => { Object.assign(page.querySelector('lr-input')!, { formatValue: (text: string) => '[' + text + ']' }); },
    );
    const control = native(form, 'lr-input');
    expect([control.maxLength, control.value, new FormData(form).get('f')]).to.deep.equal([-1, '[aa]', 'aa']);
  });

  it('lr-phone-input keeps an edited number when its adapter is set before it hydrates', async () => {
    const adapter = {
      parse: (input: string) => ({ status: 'valid', e164: `+352${input.replace(/\D/g, '')}`, formatted: input }),
    };
    const form = await upgradeServed(
      html`<form><lr-phone-input name="f" label="F" default-country="LU" value="621000111"></lr-phone-input></form>`,
      (page) => { native(page, 'lr-phone-input', 'input').value = '621123456'; },
      (page) => { Object.assign(page.querySelector('lr-phone-input')!, { adapter }); },
    );
    expect(new FormData(form).get('f')).to.equal('+352621123456');
    expect(native(form, 'lr-phone-input', 'input').value.replace(/\D/g, '')).to.equal('621123456');
  });

  it('reports only the control that was edited', async () => {
    const events: string[] = [];
    const form = await upgradeServed(
      html`<form><lr-image-comparer></lr-image-comparer><lr-otp-input name="code" length="4"></lr-otp-input>
        <lr-phone-input name="phone" label="Phone"></lr-phone-input><lr-duration-input label="Length"></lr-duration-input></form>`,
      (page) => { native(page, 'lr-phone-input', 'input').value = '70123456'; },
      (page) => {
        page.addEventListener('input', (event) => events.push((event.target as Element).localName));
      },
    );
    expect([...new Set(events)]).to.deep.equal(['lr-phone-input']);
    expect(native(form, 'lr-phone-input', 'input').value.replace(/\D/g, '')).to.contain('70123456');
  });

  it('serves the text of a multi-line field, first line break and markup included', async () => {
    const text = '\n<b>one</b>\ntwo';
    const served = await ssrStaticDocument(html`<lr-textarea value=${text}></lr-textarea>`);
    expect(native(served, 'lr-textarea').value).to.equal(text);
    const servedEditable = await ssrStaticDocument(
      html`<lr-editable editing multiline value=${text}></lr-editable>`,
    );
    expect(native(servedEditable, 'lr-editable', 'textarea').value).to.equal(text);
  });

  it('preserves pre-hydration clear edits on multiline lr-editable', async () => {
    const form = await upgradeServed(
      html`<form><lr-editable name="f" editing multiline value="server"></lr-editable></form>`,
      (page) => {
        native(page, 'lr-editable', 'textarea').value = '';
      },
    );
    const host = form.querySelector<Host>('lr-editable')!;
    expect(host.value).to.equal('');
    expect(new FormData(form).get('f')).to.equal('');
  });

  it('serves every message textarea of lr-prompt-studio and preserves pre-hydration edits and clears', async () => {
    const servedMessages = [
      { id: 'm1', role: 'system' as const, content: '\nFirst prompt' },
      { id: 'm2', role: 'user' as const, content: 'Second prompt' },
    ];
    const served = await ssrStaticDocument(html`<form><lr-prompt-studio .messages=${servedMessages}></lr-prompt-studio></form>`);
    const servedAreas = [...served.querySelector('lr-prompt-studio')!.shadowRoot!.querySelectorAll('textarea')];
    expect(servedAreas.map((area) => area.value)).to.deep.equal(['\nFirst prompt', 'Second prompt']);

    const editMessages = [
      { id: 'm1', role: 'system' as const, content: 'First prompt\nline 2' },
      { id: 'm2', role: 'user' as const, content: 'Second prompt' },
    ];
    const form = await upgradeServed(
      html`<form><lr-prompt-studio .messages=${editMessages}></lr-prompt-studio></form>`,
      (page) => {
        const areas = [...page.querySelector('lr-prompt-studio')!.shadowRoot!.querySelectorAll('textarea')];
        areas[0]!.value = 'Edited first';
        areas[1]!.value = '';
      },
      (page) => {
        page.querySelector('lr-prompt-studio')!.messages = editMessages;
      },
    );
    const liveAreas = [...form.querySelector('lr-prompt-studio')!.shadowRoot!.querySelectorAll('textarea')];
    expect(liveAreas.map((area) => area.value)).to.deep.equal(['Edited first', '']);
  });

  it('counts text typed and then erased', async () => {
    const form = await upgradeServed(html`<form><lr-input name="f" value="server"></lr-input></form>`, (page) => {
      native(page, 'lr-input').value = '';
    });
    expect(form.querySelector<Host>('lr-input')!.value).to.equal('');
  });

  it('yields to a different value assigned before the first update', async () => {
    const form = await upgradeServed(
      html`<form><lr-input name="f" value="server"></lr-input></form>`,
      (page) => { native(page, 'lr-input').value = 'typed'; },
      (page) => { page.querySelector<Host>('lr-input')!.value = 'application'; },
    );
    expect(form.querySelector<Host>('lr-input')!.value).to.equal('application');
    expect(native(form, 'lr-input').value).to.equal('application');
    expect(new FormData(form).get('f')).to.equal('application');
  });

  it('keeps focus and the caret, and reports the change when the visitor leaves', async () => {
    const events: string[] = [];
    let node!: HTMLInputElement;
    const form = await upgradeServed(
      html`<form><lr-input name="f" value="server"></lr-input></form>`,
      () => {},
      (page) => {
        // Connected, first update still queued: the earliest moment this page can hold focus.
        node = native(page, 'lr-input');
        node.focus();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(node, 'typed');
        node.setSelectionRange(2, 3);
        for (const type of ['input', 'change', 'lr-change-request'])
          page.addEventListener(type, (event) => events.push(`${type}:${(event as CustomEvent<{ previousValue?: string }>).detail?.previousValue ?? ''}`));
      },
    );
    const host = form.querySelector<Host>('lr-input')!;
    expect(host.shadowRoot!.activeElement === node).to.equal(true);
    expect([node.selectionStart, node.selectionEnd]).to.deep.equal([2, 3]);
    expect(host.value).to.equal('typed');
    expect(events).to.deep.equal(['input:']);
    node.blur();
    expect(events.slice(1)).to.deep.equal(['lr-change-request:server', 'change:']);
  });

  it('leaves an untouched field pristine', async () => {
    const events: string[] = [];
    const form = await upgradeServed(html`<form><lr-input name="f" required></lr-input></form>`, () => {}, (page) => {
      page.addEventListener('input', () => events.push('input'));
    });
    expect(events).to.deep.equal([]);
    expect(form.querySelector('lr-input')!.matches(':state(user-invalid)')).to.equal(false);
  });
});

describe('data assigned before the hydrating update', () => {
  const items = [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }];
  it('lr-segmented shows items the server never had', async () => {
    const form = await upgradeServed(html`<form><lr-segmented></lr-segmented></form>`, () => {}, (page) => {
      page.querySelector<Host>('lr-segmented')!.items = items;
    });
    const root = form.querySelector('lr-segmented')!.shadowRoot!;
    expect([...root.querySelectorAll('[role="radio"]')].map((node) => node.textContent!.trim())).to.deep.equal(['Alpha', 'Beta']);
    form.querySelector<Host>('lr-segmented')!.items = items.slice(1);
    await settled(form.querySelector<Host>('lr-segmented')!);
    expect(root.querySelectorAll('[role="radio"]').length).to.equal(1);
  });

  it('lr-segmented still adopts the items a Lit server render bound', async () => {
    const host = await ssrFixture<Host>(html`<lr-segmented .items=${items}></lr-segmented>`);
    expect(host.shadowRoot!.querySelectorAll('[role="radio"]').length).to.equal(2);
  });

  for (const [tag, template] of [
    ['lr-bar-list', html`<form><lr-bar-list></lr-bar-list></form>`],
    ['lr-table', html`<form><lr-table aria-label="Data"></lr-table></form>`],
  ] as [string, Template][]) {
    it(`${tag} shows assigned data`, async () => {
      const data = [{ id: 'x', label: 'Needle', value: 3, title: 'Needle' }];
      const form = await upgradeServed(template, () => {}, (page) => {
        const host = page.querySelector<Host>(tag)!;
        host.items = data;
        Object.assign(host, { columns: [{ key: 'label', label: 'Label', cell: (row: { label: string }) => row.label }], rows: data });
      });
      expect(shadowText(form.querySelector(tag)!).includes('Needle')).to.equal(true);
    });
  }

  it('recovers when an application renderer throws during the first client render', async () => {
    let failing = true;
    let list!: LyraVirtualList;
    // Lit reports the failed update again once the next one is requested, and the test runner logs it.
    const error = console.error;
    const suppress = (event: PromiseRejectionEvent): void => event.preventDefault();
    console.error = () => {};
    window.addEventListener('unhandledrejection', suppress);
    try {
      let failure = '';
      await upgradeServed(html`<form><lr-virtual-list style="--lr-virtual-list-height:200px" row-height="40"></lr-virtual-list></form>`, () => {}, (page) => {
        list = page.querySelector('lr-virtual-list')!;
        list.renderItem = (item) => {
          if (failing) throw new Error('application renderer');
          return html`<b>${(item as { label: string }).label}</b>`;
        };
        list.items = items;
      }).catch((reason: Error) => { failure = reason.message; });
      expect(failure).to.equal('application renderer');
      failing = false;
      list.requestUpdate();
      await settled(list);
      expect([...list.shadowRoot!.querySelectorAll('b')].map((node) => node.textContent)).to.deep.equal(['Alpha', 'Beta']);
    } finally {
      console.error = error;
      window.removeEventListener('unhandledrejection', suppress);
    }
  });

  it('handles non-property lit-node markers, pre-connect writes, revoked proxies and empty collections cleanly', async () => {
    const form = await upgradeServed(
      html`<form><lr-segmented data-probe=${'x'}></lr-segmented></form>`,
      () => {},
      (page) => {
        page.querySelector<Host>('lr-segmented')!.items = items;
      },
    );
    const root = form.querySelector('lr-segmented')!.shadowRoot!;
    expect([...root.querySelectorAll('[role="radio"]')].map((node) => node.textContent!.trim())).to.deep.equal(['Alpha', 'Beta']);

    // Pre-connect object write on a served host still renders after connecting.
    const served = await ssrStaticDocument(html`<form><lr-segmented></lr-segmented></form>`);
    const markup = served.body.getHTML({
      serializableShadowRoots: true,
      shadowRoots: [...served.querySelectorAll('*')].flatMap((node) => node.shadowRoot ?? []),
    });
    const parse = (Document as unknown as { parseHTMLUnsafe(html: string): Document }).parseHTMLUnsafe;
    const preConnectForm = parse(`<!doctype html><body>${markup}`).querySelector('form')!;
    const seg = preConnectForm.querySelector<Host>('lr-segmented')!;
    document.adoptNode(preConnectForm);
    customElements.upgrade(seg);
    seg.items = items;
    const container = document.createElement('div');
    container.setAttribute('data-ssr-fixture', '');
    document.body.append(container);
    cleanups.push(container);
    container.append(preConnectForm);
    await settled(seg);
    expect(seg.shadowRoot!.querySelectorAll('[role="radio"]').length).to.equal(2);

    // Revoked Proxy assignment must not throw during hydration data inspection.
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    const proxyForm = await upgradeServed(html`<form><lr-segmented></lr-segmented></form>`, () => {}, (page) => {
      expect(() => {
        (page.querySelector<Host>('lr-segmented')! as unknown as { items: unknown }).items = revoked.proxy;
      }).to.not.throw();
    });
    expect(proxyForm.querySelector('lr-segmented')!.shadowRoot).to.not.equal(null);
  });

  it('falls back to a client render, with one development warning, when an attribute changes the structure', async () => {
    const warnings: string[] = [];
    const warn = console.warn;
    console.warn = (...args: unknown[]) => void warnings.push(String(args[0]));
    try {
      const form = await upgradeServed(html`<form><lr-input name="f" clearable></lr-input></form>`, (page) => {
        native(page, 'lr-input').value = 'typed';
      }, (page) => { page.querySelector('lr-input')!.setAttribute('value', 'application'); });
      expect(form.querySelector<Host>('lr-input')!.value).to.equal('application');
      expect(native(form, 'lr-input').value).to.equal('application');
      expect(form.querySelector('lr-input')!.shadowRoot!.querySelectorAll('input').length).to.equal(1);
      expect(warnings.filter((text) => text.includes('does not match the server markup')).length).to.equal(1);
    } finally {
      console.warn = warn;
    }
  });
});

describe('server-rendered radios', () => {
  const plan = html`<form><lr-radio-group name="plan" label="Plan" value="pro" size="l" required>
    <lr-radio value="basic">Basic</lr-radio><lr-radio value="pro">Pro</lr-radio>
  </lr-radio-group></form>`;
  const state = (root: ParentNode, tag = 'lr-radio') => [...root.querySelectorAll(tag)].map((radio) => {
    const base = radio.shadowRoot!.querySelector('[role="radio"]')!;
    return `${base.getAttribute('aria-checked')} ${base.getAttribute('tabindex')} ${base.getAttribute('aria-required')} ${radio.shadowRoot!.querySelectorAll('[part~="dot"]').length}`;
  });
  const groupRequired = (root: ParentNode) =>
    root.querySelector('lr-radio-group')!.shadowRoot!.querySelector('[role="radiogroup"]')!.getAttribute('aria-required');

  it('serves the selection of the group value and hydrates it without a mismatch', async () => {
    const served = await ssrStaticDocument(plan);
    expect(groupRequired(served)).to.equal('true');
    expect(state(served)).to.deep.equal(['false -1 null 0', 'true 0 null 1']);
    const form = await ssrFixture<HTMLFormElement>(plan);
    expect(groupRequired(form)).to.equal('true');
    expect(state(form)).to.deep.equal(['false -1 null 0', 'true 0 null 1']);
    expect(new FormData(form).get('plan')).to.equal('pro');
    form.querySelector<HTMLElement>('lr-radio')!.click();
    await settled(form.querySelector<Host>('lr-radio')!);
    expect(state(form)).to.deep.equal(['true 0 null 1', 'false -1 null 0']);
  });

  it('serves an authored checked radio, a disabled group and radio buttons', async () => {
    const template = html`<form><lr-radio-group label="A"><lr-radio value="x">X</lr-radio><lr-radio value="y" checked>Y</lr-radio></lr-radio-group>
      <lr-radio-group label="B" disabled value="1"><lr-radio-button value="1">One</lr-radio-button><lr-radio-button value="2">Two</lr-radio-button></lr-radio-group></form>`;
    const served = await ssrStaticDocument(template);
    expect(state(served)).to.deep.equal(['false 0 null 0', 'true 0 null 1']);
    expect(state(served, 'lr-radio-button')).to.deep.equal(['true -1 null 0', 'false -1 null 0']);
    const form = await ssrFixture(template);
    expect(state(form)).to.deep.equal(['false -1 null 0', 'true 0 null 1']);
    expect(state(form, 'lr-radio-button')).to.deep.equal(['true -1 null 0', 'false -1 null 0']);
  });
});

describe('server-rendered radios with a bound group value', () => {
  const checked = (root: ParentNode) => [...root.querySelectorAll('lr-radio')].map((radio) =>
    radio.shadowRoot!.querySelector('[role="radio"]')!.getAttribute('aria-checked'));

  for (const [name, value, expected, submitted] of [
    ['an empty string', '', ['true', 'false'], ''],
    ['null', null, ['false', 'false'], null],
  ] as const) {
    it(`serves the selection of ${name} instead of an authored checked radio`, async () => {
      const template = html`<form><lr-radio-group name="plan" label="Plan" .value=${value}>
        <lr-radio value="">None</lr-radio><lr-radio value="pro" checked>Pro</lr-radio>
      </lr-radio-group></form>`;
      expect(checked(await ssrStaticDocument(template))).to.deep.equal(expected);
      const form = await ssrFixture<HTMLFormElement>(template);
      expect(checked(form)).to.deep.equal(expected);
      expect(new FormData(form).get('plan')).to.equal(submitted);
    });
  }
});

describe('server-rendered parent-child hydration', () => {
  it('keeps lr-checkbox inside a disabled lr-checkbox-group disabled and untabbable through hydration', async () => {
    const template = html`<form><lr-checkbox-group disabled label="Flags">
      <lr-checkbox value="a">Alpha</lr-checkbox>
      <lr-checkbox value="b" checked>Beta</lr-checkbox>
    </lr-checkbox-group></form>`;
    const readBoxes = (root: ParentNode) => [...root.querySelectorAll('lr-checkbox')].map((box) => {
      const row = box.shadowRoot!.querySelector('[part="row"]')!;
      const owner = box.shadowRoot!.querySelector('[role="checkbox"]')!;
      return `${row.hasAttribute('data-disabled')} ${owner.getAttribute('tabindex')} ${owner.getAttribute('aria-disabled')}`;
    });
    const served = await ssrStaticDocument(template);
    expect(readBoxes(served)).to.deep.equal(['true -1 true', 'true -1 true']);
    const form = await ssrFixture<HTMLFormElement>(template);
    expect(readBoxes(form)).to.deep.equal(['true -1 true', 'true -1 true']);

    const group = form.querySelector<HTMLElement & { disabled: boolean; updateComplete: Promise<boolean> }>('lr-checkbox-group')!;
    group.disabled = false;
    await settled(group as unknown as Host);
    for (const box of form.querySelectorAll<Host>('lr-checkbox')) await settled(box);
    expect(readBoxes(form)).to.deep.equal(['false 0 false', 'false 0 false']);
  });

  it('serves lr-accordion presentation and roving tabindex and hydrates cleanly without mismatch', async () => {
    const template = html`<lr-accordion appearance="filled" icon-placement="start" heading-level="2">
      <lr-accordion-item label="First">Body one</lr-accordion-item>
      <lr-accordion-item><span slot="label">Second</span>Body two</lr-accordion-item>
    </lr-accordion>`;
    const readItems = (root: ParentNode) => [...root.querySelectorAll('lr-accordion-item')].map((item) => {
      const base = item.shadowRoot!.querySelector('[part="accordion-item"]')!;
      const heading = item.shadowRoot!.querySelector('[part="heading"]')!;
      const button = item.shadowRoot!.querySelector('[part~="button"]')!;
      return `${base.getAttribute('data-appearance')} ${base.getAttribute('data-icon-placement')} ${heading.localName} ${button.getAttribute('tabindex')}`;
    });
    const served = await ssrStaticDocument(template);
    expect(readItems(served)).to.deep.equal([
      'filled start h2 0',
      'filled start h2 -1',
    ]);
    const servedSecondLabel = served.querySelectorAll('lr-accordion-item')[1]!.shadowRoot!.querySelector('#label')!;
    expect(servedSecondLabel.hasAttribute('hidden')).to.equal(false);

    const accordion = await ssrFixture<HTMLElement>(template);
    for (const item of accordion.querySelectorAll<Host>('lr-accordion-item')) await settled(item);
    expect(readItems(accordion)).to.deep.equal([
      'filled start h2 0',
      'filled start h2 -1',
    ]);
  });

  it('serves the tab stop of an lr-accordion on its own first item, not on one inside a card', async () => {
    const template = html`<lr-accordion><lr-card><lr-accordion-item label="Own">Own</lr-accordion-item></lr-card>
      <lr-accordion-item label="First">One</lr-accordion-item><lr-accordion-item label="Second">Two</lr-accordion-item></lr-accordion>`;
    const stops = (root: ParentNode) => [...root.querySelectorAll('lr-accordion-item')].map((item) =>
      item.shadowRoot!.querySelector('[part~="button"]')!.getAttribute('tabindex'));
    expect(stops(await ssrStaticDocument(template))).to.deep.equal(['0', '0', '-1']);
    const accordion = await ssrFixture<HTMLElement>(template);
    for (const item of accordion.querySelectorAll<Host>('lr-accordion-item')) await settled(item);
    expect(stops(accordion)).to.deep.equal(['0', '0', '-1']);
  });

  it('serves step numbers on lr-timeline-item inside an ordered lr-timeline and hydrates without mismatch', async () => {
    const template = html`<lr-timeline ordered start="3">
      <lr-timeline-item>Collect<lr-card><lr-timeline-item>Own</lr-timeline-item></lr-card></lr-timeline-item>
      <lr-timeline-item>Verify</lr-timeline-item>
    </lr-timeline>`;
    const readNumbers = (root: ParentNode) => [...root.querySelectorAll('lr-timeline-item')].map((item) =>
      item.shadowRoot!.querySelector('[part="marker-number"]')?.textContent?.trim() ?? null,
    );
    const served = await ssrStaticDocument(template);
    expect(readNumbers(served)).to.deep.equal(['3', null, '4']);
    const timeline = await ssrFixture<HTMLElement>(template);
    for (const item of timeline.querySelectorAll<Host>('lr-timeline-item')) await settled(item);
    expect(readNumbers(timeline)).to.deep.equal(['3', null, '4']);
  });
});

describe('server-rendered lr-progress-bar', () => {
  it('serves its track, value and label, and keeps its height through hydration', async () => {
    const template = html`<div>
      <lr-progress-bar value="40"></lr-progress-bar>
      <lr-progress-bar value="40">Uploading</lr-progress-bar>
      <lr-progress-bar value="40" with-value></lr-progress-bar>
    </div>`;
    const heights = (root: ParentNode) => [...root.querySelectorAll('lr-progress-bar')].map((bar) => {
      const track = bar.shadowRoot!.querySelector('[part="track"]')!.getBoundingClientRect();
      return Math.round((track.top - bar.getBoundingClientRect().top) * 10) / 10;
    });
    const served = await ssrStaticDocument(template);
    const link = served.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/dist/styles/tokens-root.css';
    await new Promise((resolve, reject) => { link.onload = resolve; link.onerror = reject; served.head.append(link); });
    expect(served.querySelector('lr-progress-bar')!.shadowRoot!.querySelector<HTMLElement>('[part="indicator"]')!.style.inlineSize).to.equal('40%');
    const [empty, labelled, valued] = heights(served);
    expect(empty).to.equal(0);
    const live = await ssrFixture(template);
    const [liveEmpty, liveLabelled] = heights(live);
    expect(liveEmpty).to.equal(0);
    expect(labelled! > 10 && valued! > 10).to.equal(true);
    const label = live.querySelectorAll('lr-progress-bar')[1]!.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
    label.toggleAttribute('data-unresolved', true);
    expect(heights(live)[1]).to.equal(liveLabelled, 'a slotted label keeps its gap while unresolved');
  });
});

describe('render-and-hydrate native control preservation across standalone widgets', () => {
  it('preserves pre-hydration month select changes on lr-date-picker', async () => {
    const template = html`<form><lr-date-picker value="2026-06-15" caption-layout="dropdown"></lr-date-picker></form>`;
    const form = await upgradeServed(template, (page) => {
      const month = native<HTMLSelectElement>(page, 'lr-date-picker', '[part="month-select"]');
      month.value = '8';
    });
    const month = native<HTMLSelectElement>(form, 'lr-date-picker', '[part="month-select"]');
    expect(month.value).to.equal('8');
  });

  it('preserves pre-hydration search text on lr-command-palette', async () => {
    const template = html`<form><lr-command-palette open></lr-command-palette></form>`;
    const form = await upgradeServed(template, (page) => {
      native<HTMLInputElement>(page, 'lr-command-palette', '[part="input"]').value = 'billing';
    });
    const host = form.querySelector<HTMLElement & { query: string }>('lr-command-palette')!;
    expect(host.query).to.equal('billing');
    expect(native<HTMLInputElement>(form, 'lr-command-palette', '[part="input"]').value).to.equal('billing');
  });

  it('preserves pre-hydration search text on lr-org-chart', async () => {
    const nodes = [{ id: 'a', name: 'Ada' }, { id: 'b', name: 'Grace' }];
    const template = html`<form><lr-org-chart .nodes=${nodes}></lr-org-chart></form>`;
    const form = await upgradeServed(template, (page) => {
      native<HTMLInputElement>(page, 'lr-org-chart', '[part="search-input"]').value = 'gra';
    }, (page) => {
      Object.assign(page.querySelector('lr-org-chart')!, { nodes });
    });
    expect(form.querySelector<HTMLElement & { query: string }>('lr-org-chart')!.query).to.equal('gra');
    expect(native<HTMLInputElement>(form, 'lr-org-chart', '[part="search-input"]').value).to.equal('gra');
  });

  it('preserves pre-hydration slider and rate edits on lr-sequence-playback', async () => {
    const template = html`<form><lr-sequence-playback item-count="10" current-index="2" with-rate></lr-sequence-playback></form>`;
    const form = await upgradeServed(template, (page) => {
      native<HTMLInputElement>(page, 'lr-sequence-playback', '[part="slider"]').value = '7';
      native<HTMLSelectElement>(page, 'lr-sequence-playback', '[part="rate"]').value = '2';
    });
    const host = form.querySelector<HTMLElement & { currentIndex: number; playbackRate: number }>('lr-sequence-playback')!;
    expect(host.currentIndex).to.equal(6);
    expect(host.playbackRate).to.equal(2);
  });

  it('preserves pre-hydration aggregation selection on lr-pivot-table', async () => {
    const data = [{ region: 'North', sales: 10 }, { region: 'North', sales: 30 }];
    const fields = [{ id: 'region', label: 'Region' }, { id: 'sales', label: 'Sales', type: 'number' as const }];
    const rows = ['region'];
    const measures = [{ id: 'm1', field: 'sales', aggregation: 'sum' as const }];
    const template = html`<form><lr-pivot-table
      with-builder
      .data=${data}
      .fields=${fields}
      .rows=${rows}
      .measures=${measures}
    ></lr-pivot-table></form>`;
    const form = await upgradeServed(
      template,
      (page) => {
        native<HTMLSelectElement>(page, 'lr-pivot-table', '[part="aggregation"]').value = 'avg';
      },
      (page) => {
        Object.assign(page.querySelector('lr-pivot-table')!, { data, fields, rows, measures });
      },
    );
    expect(native<HTMLSelectElement>(form, 'lr-pivot-table', '[part="aggregation"]').value).to.equal('avg');
  });

  it('preserves pre-hydration search text on lr-tool-select-dialog', async () => {
    const tools = [{ id: 'search', name: 'Web search' }, { id: 'calc', name: 'Calculator' }];
    const template = html`<form><lr-tool-select-dialog open .tools=${tools}></lr-tool-select-dialog></form>`;
    const form = await upgradeServed(
      template,
      (page) => {
        native<HTMLInputElement>(page, 'lr-tool-select-dialog', '[part="search-input"]').value = 'calc';
      },
      (page) => {
        Object.assign(page.querySelector('lr-tool-select-dialog')!, { tools });
      },
    );
    expect(native<HTMLInputElement>(form, 'lr-tool-select-dialog', '[part="search-input"]').value).to.equal('calc');
  });

  it('preserves pre-hydration playback rate selection on lr-av-player', async () => {
    const src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
    const template = html`<form><lr-av-player preload="none" src=${src}></lr-av-player></form>`;
    const form = await upgradeServed(template, (page) => {
      native<HTMLSelectElement>(page, 'lr-av-player', '[part="rate-select"]').value = '1.5';
    });
    const host = form.querySelector<HTMLElement & { playbackRate: number }>('lr-av-player')!;
    expect(host.playbackRate).to.equal(1.5);
  });

  it('preserves pre-hydration volume edits on lr-audio-player and lr-video', async () => {
    const template = html`<form><lr-audio-player src="data:audio/wav;base64,AAAA" preload="none"></lr-audio-player><lr-video controls="full"></lr-video></form>`;
    const form = await upgradeServed(template, (page) => {
      native<HTMLInputElement>(page, 'lr-audio-player', '[part="volume"]').value = '0.25';
      native<HTMLInputElement>(page, 'lr-video', '[data-control="volume"]').value = '0.25';
    });
    for (const tag of ['lr-audio-player', 'lr-video']) {
      expect(form.querySelector<HTMLElement & { volume: number }>(tag)!.volume, tag).to.equal(0.25);
    }
  });

  it('serializes the served comment textarea on lr-message-feedback and hydrates without losing it', async () => {
    const detail = { commentable: true };
    const template = html`<form><lr-message-feedback rating="down" comment="Initial" .detail=${detail}></lr-message-feedback></form>`;
    const served = await ssrStaticDocument(template);
    expect(native<HTMLTextAreaElement>(served, 'lr-message-feedback', 'textarea').value).to.equal('Initial');

    const form = await upgradeServed(
      template,
      () => {},
      (page) => {
        Object.assign(page.querySelector('lr-message-feedback')!, { detail });
      },
    );
    expect(native<HTMLTextAreaElement>(form, 'lr-message-feedback', 'textarea').value).to.equal('Initial');
  });
});

describe('validity after hydration over a field that a visitor had edited', () => {
  for (const [tag, markup] of [
    ['lr-input', html`<form><lr-input name="f" value="123456" required></lr-input></form>`],
    ['lr-textarea', html`<form><lr-textarea name="f" value="123456" required></lr-textarea></form>`],
    ['lr-number-input', html`<form><lr-number-input name="f" value="123456" required></lr-number-input></form>`],
  ] as const) {
    it(`${tag} reports the value the application assigned, empty or not`, async () => {
      for (const [typed, assigned] of [['654321', ''], ['', '999999']] as const) {
        const form = await upgradeServed(markup, (page) => { native(page, tag).value = typed; }, (page) => {
          page.querySelector<Host>(tag)!.value = assigned;
        });
        expect(native(form, tag).value).to.equal(assigned);
        expect([form.checkValidity(), form.querySelector(tag)!.matches(':state(invalid)')]).to.deep.equal([assigned !== '', assigned === '']);
      }
    });
  }

  it('applies a constraint that a listener of the replayed edit writes before it submits', async () => {
    let submits = 0;
    const form = await upgradeServed(html`<form><lr-input name="f" value="server"></lr-input></form>`, (page) => {
      native(page, 'lr-input').value = 'typed';
      page.addEventListener('submit', (event) => { event.preventDefault(); submits += 1; });
      page.addEventListener('lr-input', () => {
        page.querySelector<Host & { pattern: string }>('lr-input')!.pattern = '[0-9]+';
        page.requestSubmit();
      });
    });
    expect([submits, form.checkValidity()]).to.deep.equal([0, false]);
  });
});

for (const [tag, template] of [
  ['lr-progress-bar', html`<form><lr-progress-bar value="40"></lr-progress-bar></form>`],
  ['lr-progress-ring', html`<form><lr-progress-ring value="40"></lr-progress-ring></form>`],
] as [string, Template][]) {
  it(`${tag} follows a label that was added between its connection and its hydration`, async () => {
    const label = document.createElement('span');
    label.textContent = 'Step 1';
    const form = await upgradeServed(template,
      (page) => page.querySelector(tag)!.setAttribute('defer-hydration', ''),
      (page) => {
        const host = page.querySelector(tag)!;
        host.append(label);
        setTimeout(() => host.removeAttribute('defer-hydration'), 20);
      });
    const name = () => form.querySelector(tag)!.shadowRoot!.querySelector('[role="progressbar"]')!.getAttribute('aria-label');
    await waitUntil(() => name() === 'Step 1', 'the first label');
    label.textContent = 'Step 2';
    await waitUntil(() => name() === 'Step 2', 'the changed label');
  });
}

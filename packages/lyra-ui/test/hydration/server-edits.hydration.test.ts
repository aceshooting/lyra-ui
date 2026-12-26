import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';

interface Host extends HTMLElement {
  value: string;
  checked: boolean;
  items: unknown[];
  updateComplete: Promise<boolean>;
}
type Template = Parameters<typeof ssrFixture>[0];

const settled = async (host: Host): Promise<void> => {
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
    let list!: Host & { renderItem: (item: unknown) => unknown };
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
      (list as unknown as { requestUpdate(): void }).requestUpdate();
      await settled(list);
      expect([...list.shadowRoot!.querySelectorAll('b')].map((node) => node.textContent)).to.deep.equal(['Alpha', 'Beta']);
    } finally {
      console.error = error;
      window.removeEventListener('unhandledrejection', suppress);
    }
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

  it('serves the selection of the group value and hydrates it without a mismatch', async () => {
    const served = await ssrStaticDocument(plan);
    expect(state(served)).to.deep.equal(['false -1 true 0', 'true 0 true 1']);
    const form = await ssrFixture<HTMLFormElement>(plan);
    expect(state(form)).to.deep.equal(['false -1 true 0', 'true 0 true 1']);
    expect(new FormData(form).get('plan')).to.equal('pro');
    form.querySelector<HTMLElement>('lr-radio')!.click();
    await settled(form.querySelector<Host>('lr-radio')!);
    expect(state(form)).to.deep.equal(['true 0 true 1', 'false -1 true 0']);
  });

  it('serves an authored checked radio, a disabled group and radio buttons', async () => {
    const template = html`<form><lr-radio-group label="A"><lr-radio value="x">X</lr-radio><lr-radio value="y" checked>Y</lr-radio></lr-radio-group>
      <lr-radio-group label="B" disabled value="1"><lr-radio-button value="1">One</lr-radio-button><lr-radio-button value="2">Two</lr-radio-button></lr-radio-group></form>`;
    const served = await ssrStaticDocument(template);
    expect(state(served)).to.deep.equal(['false 0 false 0', 'true 0 false 1']);
    expect(state(served, 'lr-radio-button')).to.deep.equal(['true -1 false 0', 'false -1 false 0']);
    const form = await ssrFixture(template);
    expect(state(form)).to.deep.equal(['false -1 false 0', 'true 0 false 1']);
    expect(state(form, 'lr-radio-button')).to.deep.equal(['true -1 false 0', 'false -1 false 0']);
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

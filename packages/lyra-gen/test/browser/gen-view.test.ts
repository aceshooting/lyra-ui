import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../lyra-ui/test/wtr-focus.js';
import { createCatalog, initialCatalog } from '../../src/catalog.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import type { LyraGenStateChange } from '../../src/gen-view.class.js';
import type { LyraGenCatalog, LyraGenNode, LyraGenView } from '../../src/types.js';

interface Control extends HTMLElement { value: string; updateComplete: Promise<boolean> }
const field = (id: string, value = ''): LyraGenNode => ({ id, type: 'input', props: { label: id, value, name: id }, bindings: { value: `/${id}` } });
function view(root: LyraGenNode, catalog = initialCatalog, revision = 0): LyraGenView {
  return { version: '1', surfaceId: 'forms', revision, catalog: { id: catalog.id, version: catalog.version }, root };
}
function node<T extends HTMLElement = HTMLElement>(element: LyraGenViewElement, id: string): T {
  const result = element.shadowRoot!.querySelector<T>(`[data-gen-id="${id}"]`);
  if (!result) throw new Error(`Missing node ${id}`);
  return result;
}
async function mounted(root: LyraGenNode, catalog = initialCatalog): Promise<LyraGenViewElement> {
  const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .document=${view(root, catalog)} .catalog=${catalog}></lr-gen-view>`);
  await waitUntil(() => [...element.shadowRoot!.querySelectorAll('[part="loading"]')].length === 0, 'Generated modules loaded', { timeout: 5000 });
  await element.updateComplete;
  return element;
}
async function edit(element: LyraGenViewElement, id: string, value: string): Promise<LyraGenStateChange> {
  const control = node<Control>(element, id);
  control.value = value;
  await control.updateComplete;
  const event = oneEvent(element, 'lr-gen-state-change');
  control.dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true, detail: { value } }));
  const changed = await event;
  await element.updateComplete;
  return (changed as CustomEvent<LyraGenStateChange>).detail;
}
function actionCatalog(confirm = false): LyraGenCatalog {
  return createCatalog({ ...initialCatalog, actions: { save: { payload: { type: 'null' }, confirm } } });
}

describe('generated view state and host actions', () => {
  it('retains dirty values and keyed controls when a sibling changes', async () => {
    const root: LyraGenNode = { id: 'root', type: 'stack', children: [field('name', 'Original'), { id: 'note', type: 'text', text: 'Before' }] };
    const element = await mounted(root);
    const original = node(element, 'name');
    const detail = await edit(element, 'name', 'User value');
    expect(detail.dirty).to.deep.equal(['/name']);
    element.document = view({ ...root, children: [field('name', 'Model changed'), { id: 'note', type: 'text', text: 'After' }] }, initialCatalog, 1);
    await element.updateComplete;
    expect(node(element, 'name') === original).to.equal(true);
    expect(node<Control>(element, 'name').value).to.equal('User value');
    expect(node(element, 'note').textContent).to.equal('After');
  });

  for (const placement of ['light', 'shadow'] as const) it(`preserves focused native selection on keyed reorder in consumer ${placement} DOM`, async () => {
    const note: LyraGenNode = { id: 'note', type: 'text', text: 'Note' };
    const consumer = await fixture<HTMLElement>(html`<div></div>`);
    const parent = placement === 'shadow' ? consumer.attachShadow({ mode: 'open' }) : consumer;
    const element = new LyraGenViewElement();
    element.catalog = initialCatalog;
    element.document = view({ id: 'root', type: 'stack', children: [note, field('name', 'Selection')] });
    parent.append(element);
    await waitUntil(() => Boolean(element.shadowRoot?.querySelector('lr-input')));
    const control = node<Control>(element, 'name');
    await control.updateComplete;
    const native = control.shadowRoot!.querySelector('input')!;
    await focusByKeyboard(native);
    native.setSelectionRange(1, 4, 'backward');
    element.document = view({ id: 'root', type: 'stack', children: [field('name', 'Selection'), note] }, initialCatalog, 1);
    await element.updateComplete;
    expect(node(element, 'name') === control).to.equal(true);
    expect(control.shadowRoot!.activeElement === native).to.equal(true);
    expect(native.selectionStart).to.equal(1);
    expect(native.selectionEnd).to.equal(4);
    expect(native.selectionDirection).to.equal('backward');
  });

  it('publishes controlled proposals and restores host values', async () => {
    const element = await mounted(field('name', 'Default'));
    element.controlled = true;
    element.bindingState = { name: 'Host' };
    await element.updateComplete;
    expect((await edit(element, 'name', 'Proposal')).values).to.deep.equal({ name: 'Proposal' });
    expect(node<Control>(element, 'name').value).to.equal('Host');
    element.bindingState = { name: 'Accepted' };
    await element.updateComplete;
    expect(node<Control>(element, 'name').value).to.equal('Accepted');
  });

  it('rejects bound state outside the catalog schema', async () => {
    const element = await mounted(field('name'));
    element.bindingState = { name: { html: '<script>no</script>' } };
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal('This generated view cannot be displayed.');
    expect(element.shadowRoot!.querySelector('[data-gen-id="name"]') === null).to.equal(true);
  });

  it('rejects conflicting documents that reuse a revision', async () => {
    const element = await mounted({ id: 'copy', type: 'text', text: 'First' });
    element.document = view({ id: 'copy', type: 'text', text: 'Conflict' });
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
  });

  it('resets only the requested form and restores initial values', async () => {
    const element = await mounted({ id: 'root', type: 'stack', children: [
      { id: 'first', type: 'form', props: { ariaLabel: 'First' }, children: [field('a', 'Default A')] },
      { id: 'second', type: 'form', props: { ariaLabel: 'Second' }, children: [field('b', 'Default B')] },
    ] });
    await edit(element, 'a', 'Edited A');
    await edit(element, 'b', 'Edited B');
    const pending = oneEvent(element, 'lr-gen-state-change');
    node<HTMLFormElement>(element, 'first').reset();
    const result = await pending as CustomEvent<LyraGenStateChange>;
    await element.updateComplete;
    expect(result.detail.values).to.deep.equal({ a: 'Default A', b: 'Edited B' });
    expect(result.detail.dirty).to.deep.equal(['/b']);
    expect(node<Control>(element, 'a').value).to.equal('Default A');
    expect(node<Control>(element, 'b').value).to.equal('Edited B');
  });

  for (const replaceDocument of [false, true]) it(`retires a queued native reset after ${replaceDocument ? 'document and bindings' : 'bindings'} change`, async () => {
    const root: LyraGenNode = { id: 'form', type: 'form', props: { ariaLabel: 'Entry' }, children: [field('name', 'Default')] };
    const element = await mounted(root);
    await edit(element, 'name', 'Edited');
    const changes: LyraGenStateChange[] = [];
    element.addEventListener('lr-gen-state-change', event => changes.push(event.detail));
    const form = node<HTMLFormElement>(element, 'form');
    form.addEventListener('reset', () => {
      if (replaceDocument) element.document = view(root, initialCatalog, 1);
      element.bindingState = { name: 'Replacement' };
    }, { once: true });
    form.reset();
    await element.updateComplete;
    expect(changes.length).to.equal(0);
    expect(node<Control>(element, 'name').value).to.equal('Replacement');
    const pending = oneEvent(element, 'lr-gen-state-change');
    form.reset();
    expect((await pending as CustomEvent<LyraGenStateChange>).detail.revision).to.equal(replaceDocument ? 1 : 0);
  });

  it('uses native form validity before emitting a bound submit payload', async () => {
    const catalog = createCatalog({ ...initialCatalog, actions: { save: { payload: { type: 'object', properties: { name: { type: 'string', minLength: 1 } }, required: ['name'] } } } });
    const element = await mounted({ id: 'form', type: 'form', props: { ariaLabel: 'Entry' }, action: { name: 'save' }, children: [{ ...field('name'), props: { label: 'Name', value: '', required: true, name: 'name' } }] }, catalog);
    const form = node<HTMLFormElement>(element, 'form');
    await node<Control>(element, 'name').updateComplete;
    expect(form.checkValidity()).to.equal(false);
    let actions = 0;
    element.addEventListener('lr-gen-action', () => actions++);
    form.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }));
    expect(actions).to.equal(0);
    await edit(element, 'name', 'Valid');
    expect(form.checkValidity()).to.equal(true);
    const requested = oneEvent(element, 'lr-gen-action');
    form.requestSubmit();
    const result = await requested as CustomEvent;
    expect(result.detail.payload).to.deep.equal({ name: 'Valid' });
    expect(result.detail.surfaceId).to.equal('forms');
    expect(result.detail.revision).to.equal(0);
    expect(actions).to.equal(1);
  });

  it('submits only enabled fields belonging to the submitting form', async () => {
    const catalog = createCatalog({ ...initialCatalog, actions: { save: { payload: { type: 'object', properties: { a: { type: 'string' } }, required: ['a'] } } } });
    const element = await mounted({ id: 'root', type: 'stack', children: [
      { id: 'first', type: 'form', props: { ariaLabel: 'First' }, action: { name: 'save' }, children: [field('a', 'Allowed'), { ...field('disabled', 'Excluded'), props: { label: 'Disabled', value: 'Excluded', disabled: true } }] },
      { id: 'second', type: 'form', props: { ariaLabel: 'Second' }, children: [field('b', 'Private to second form')] },
    ] }, catalog);
    const requested = oneEvent(element, 'lr-gen-action');
    node<HTMLFormElement>(element, 'first').requestSubmit();
    expect((await requested as CustomEvent).detail.payload).to.deep.equal({ a: 'Allowed' });
  });

  it('cancels a confirmation when uncontrolled bound values change', async () => {
    const catalog = actionCatalog(true);
    const element = await mounted({ id: 'root', type: 'stack', children: [field('name'), { id: 'save', type: 'button', text: 'Save', action: { name: 'save', payload: null } }] }, catalog);
    let approve: ((value: boolean) => void) | undefined;
    let signal: AbortSignal | undefined;
    let actions = 0;
    element.addEventListener('lr-gen-action', () => actions++);
    element.confirmAction = (_action, received) => { signal = received; return new Promise<boolean>(resolve => { approve = resolve; }); };
    await element.updateComplete;
    node(element, 'save').click();
    await waitUntil(() => approve !== undefined);
    await edit(element, 'name', 'Changed');
    expect(signal?.aborted).to.equal(true);
    approve!(true);
    await Promise.resolve();
    expect(actions).to.equal(0);
  });

  it('requires host confirmation and ignores an approval after a pending document change', async () => {
    const catalog = actionCatalog(true);
    const root: LyraGenNode = { id: 'save', type: 'button', text: 'Save', action: { name: 'save', payload: null } };
    const element = await mounted(root, catalog);
    let actions = 0;
    element.addEventListener('lr-gen-action', () => actions++);
    const denied = oneEvent(element, 'lr-gen-error');
    node(element, 'save').click();
    await denied;
    expect(actions).to.equal(0);
    let approve: ((value: boolean) => void) | undefined;
    let signal: AbortSignal | undefined;
    element.confirmAction = (_action, received) => { signal = received; return new Promise<boolean>(resolve => { approve = resolve; }); };
    await element.updateComplete;
    node(element, 'save').click();
    await waitUntil(() => approve !== undefined);
    element.document = view({ ...root, text: 'New revision' }, catalog, 1);
    approve!(true);
    await element.updateComplete;
    expect(actions).to.equal(0);
    expect(signal?.aborted).to.equal(true);
  });

  it('ignores a retired confirmation rejection and reports a current rejection', async () => {
    const catalog = actionCatalog(true);
    const root: LyraGenNode = { id: 'save', type: 'button', text: 'Save', action: { name: 'save', payload: null } };
    const element = await mounted(root, catalog);
    let reject!: () => void;
    element.confirmAction = () => new Promise<boolean>((_resolve, fail) => { reject = fail; });
    await element.updateComplete;
    const errors: string[] = [];
    element.addEventListener('lr-gen-error', event => errors.push(event.detail.diagnostics[0]!.code));
    node(element, 'save').click();
    // Queue the rejection continuation before Lit processes the synchronous replacement.
    reject();
    element.document = view({ ...root, text: 'New revision' }, catalog, 1);
    await element.updateComplete;
    expect(errors).to.deep.equal([]);
    node(element, 'save').click();
    reject();
    await Promise.resolve();
    expect(errors).to.deep.equal(['action.denied']);
  });

  it('emits a typed action only after affirmative host confirmation', async () => {
    const catalog = actionCatalog(true);
    const element = await mounted({ id: 'save', type: 'button', text: 'Save', action: { name: 'save', payload: null } }, catalog);
    element.confirmAction = () => true;
    await element.updateComplete;
    const requested = oneEvent(element, 'lr-gen-action');
    node(element, 'save').click();
    expect((await requested as CustomEvent).detail).to.deep.equal({ surfaceId: 'forms', nodeId: 'save', revision: 0, name: 'save', payload: null });
  });
});

describe('generated view typography and component styling', () => {
  it('applies host typography tokens and author sheets to generated component parts', async () => {
    const host = await mounted({ id: 'root', type: 'stack', children: [
      { id: 'title', type: 'heading', text: 'Title' },
      { id: 'body', type: 'text', text: 'Body' },
      { id: 'panel', type: 'card' }
    ] });
    const heading = node(host, 'title');
    const body = node(host, 'body');
    expect(getComputedStyle(heading).marginTop).to.equal('0px');
    expect(getComputedStyle(body).marginBottom).to.equal('0px');
    host.style.setProperty('--lr-gen-heading-font-size', '23px');
    host.style.setProperty('--lr-gen-heading-font-weight', '500');
    host.style.setProperty('--lr-gen-text-font-size', '17px');
    host.style.setProperty('--lr-gen-text-margin', '3px');
    expect(getComputedStyle(heading).fontSize).to.equal('23px');
    expect(getComputedStyle(heading).fontWeight).to.equal('500');
    expect(getComputedStyle(body).fontSize).to.equal('17px');
    expect(getComputedStyle(body).marginLeft).to.equal('3px');

    const theme = new CSSStyleSheet();
    theme.replaceSync('[data-gen-type="card"]::part(base) { border-radius: 31px; }');
    host.viewStyles = [theme];
    await host.updateComplete;
    const panel = node<Control>(host, 'panel');
    await panel.updateComplete;
    const base = panel.shadowRoot!.querySelector('[part~="base"]')!;
    expect(getComputedStyle(base).borderTopLeftRadius).to.equal('31px');
  });
});

describe('host-only adapter properties', () => {
  const formatter = (value: number): string => `#${value}`;
  const hostCatalog = createCatalog({ id: 'host-only', version: '1', components: {
    note: { tag: 'p', properties: { title: { type: 'string', maxLength: 64 } }, text: true, hostProperties: ['valueFormatter'],
      prepareProperties: props => ({ ...props, valueFormatter: formatter, undeclared: 'dropped' }) },
  } });
  const hostView = (props: Record<string, string>): LyraGenView => ({ version: '1', surfaceId: 'host', revision: 0, catalog: { id: hostCatalog.id, version: hostCatalog.version }, root: { id: 'note', type: 'note', props, text: 'Note' } });

  it('assigns declared host properties from the adapter but never undeclared output', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${hostCatalog} .document=${hostView({ title: 'Totals' })}></lr-gen-view>`);
    await element.updateComplete;
    const target = node(element, 'note') as HTMLElement & Record<string, unknown>;
    expect(target.title).to.equal('Totals');
    expect(target['valueFormatter'] === formatter).to.equal(true);
    expect('undeclared' in target).to.equal(false);
  });

  it('rejects generated content that tries to set a host-only property', async () => {
    const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${hostCatalog}></lr-gen-view>`);
    const errored = oneEvent(element, 'lr-gen-error');
    element.document = hostView({ title: 'Totals', valueFormatter: 'injected' });
    const codes = ((await errored) as CustomEvent<{ diagnostics: { code: string }[] }>).detail.diagnostics.map(item => item.code);
    expect(codes).to.include('props.unknown');
    expect(element.shadowRoot!.querySelector('[data-gen-id="note"]') === null).to.equal(true);
  });
});

it('recovers from a non-constructed host stylesheet and retains separately adopted sheets', async () => {
  const element = await mounted({ id: 'copy', type: 'text', text: 'Readable' });
  const unrelated = new CSSStyleSheet();
  const root = element.shadowRoot!;
  root.adoptedStyleSheets = [...root.adoptedStyleSheets, unrelated];
  const owned = new CSSStyleSheet();
  element.viewStyles = [owned];
  await element.updateComplete;
  const style = await fixture<HTMLStyleElement>(html`<style>p { color: inherit; }</style>`);
  expect(style.sheet !== null).to.equal(true);
  element.viewStyles = [style.sheet!];
  await element.updateComplete;
  expect(root.adoptedStyleSheets.includes(owned)).to.equal(false);
  expect(root.adoptedStyleSheets.includes(unrelated)).to.equal(true);
  const replacement = new CSSStyleSheet();
  element.viewStyles = [replacement];
  await element.updateComplete;
  expect(root.adoptedStyleSheets.includes(replacement)).to.equal(true);
  expect(element.elementForNode('copy')?.textContent).to.equal('Readable');
});

it('forwards per-instance strings to generated Lyra children, before and after they render', async () => {
  const strings = { inputClear: 'Vider' };
  const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .strings=${strings} .document=${view(field('name'))} .catalog=${initialCatalog}></lr-gen-view>`);
  await waitUntil(() => [...element.shadowRoot!.querySelectorAll('[part="loading"]')].length === 0, 'Generated modules loaded', { timeout: 5000 });
  await element.updateComplete;
  const child = node<Control & { strings?: unknown }>(element, 'name');
  expect(child.strings).to.deep.equal(strings);
  const next = { inputClear: 'Effacer' };
  element.strings = next;
  await element.updateComplete;
  expect(child.strings).to.deep.equal(next);
});

it('shows a node for each condition operator only when the live value meets it', async () => {
  const cases: [string, unknown, unknown, boolean][] = [
    ['falsy', 0, undefined, true], ['falsy', 'a', undefined, false], ['truthy', [], undefined, false], ['notEquals', 'a', 'b', true], ['notEquals', 'a', 'a', false], ['in', 'a', ['a', 'b'], true], ['in', 'c', ['a', 'b'], false],
    ['gt', 2, 1, true], ['gte', 1, 1, true], ['gte', 0, 1, false], ['lt', 0, 1, true], ['lt', 1, 1, false], ['lte', 1, 1, true], ['lte', 2, 1, false], ['lte', '0', 1, false],
  ];
  const root = { id: 'root', type: 'stack', children: cases.map(([op, , value], index) => ({ id: `n${index}`, type: 'text', text: op, visible: { source: 'live', pointer: `/${index}`, op, ...(value === undefined ? {} : { value }) } })) } as LyraGenNode;
  const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .document=${view(root)} .catalog=${initialCatalog} .liveData=${Object.fromEntries(cases.map(([, left], index) => [index, left]))}></lr-gen-view>`);
  await waitUntil(() => element.status === 'ready');
  const shown = (index: number) => (element.shadowRoot!.querySelector(`[data-gen-id="n${index}"]`)?.getClientRects().length ?? 0) > 0;
  for (const [index, [op, left, value, expected]] of cases.entries()) expect(shown(index), `${JSON.stringify(left)} ${op} ${JSON.stringify(value)}`).to.equal(expected);
});

it('rescues focus to a surviving sibling or surface when a focused node is hidden, disabled, or removed', async () => {
  const rescueCatalog = createCatalog({
    id: 'focus-rescue', version: '1',
    components: {
      stack: { tag: 'div', properties: {}, children: true },
      btn: { tag: 'button', properties: { disabled: { type: 'boolean' } }, text: true, interactive: true },
    },
  });
  const doc = (revision: number, children: LyraGenNode[]): LyraGenView => ({
    version: '1', surfaceId: 'rescue', revision, catalog: { id: 'focus-rescue', version: '1' },
    root: { id: 'root', type: 'stack', children },
  });
  const element = await fixture<LyraGenViewElement>(html`<lr-gen-view .catalog=${rescueCatalog} .liveData=${{ show: true, enabled: true }}
    .document=${doc(0, [
      { id: 'first', type: 'btn', text: 'First', visible: { source: 'live', pointer: '/show', op: 'truthy' } },
      { id: 'second', type: 'btn', text: 'Second', checks: [{ source: 'live', pointer: '/enabled', op: 'falsy' }] },
      { id: 'third', type: 'btn', text: 'Third' },
    ])}></lr-gen-view>`);
  await waitUntil(() => element.status === 'ready');

  // Hiding focused button rescues focus to surviving sibling (not document.body).
  const first = node<HTMLButtonElement>(element, 'first');
  await focusByKeyboard(first);
  expect(element.shadowRoot!.activeElement).to.equal(first);
  element.liveData = { show: false, enabled: true };
  await element.updateComplete;
  expect(element.shadowRoot!.activeElement).to.equal(node(element, 'third'));

  // Disabling focused button via checks rescues focus.
  element.liveData = { show: false, enabled: false };
  await element.updateComplete;
  const second = node<HTMLButtonElement>(element, 'second');
  await focusByKeyboard(second);
  expect(element.shadowRoot!.activeElement).to.equal(second);
  element.liveData = { show: false, enabled: true };
  await element.updateComplete;
  expect(element.shadowRoot!.activeElement).to.equal(node(element, 'third'));

  // Removing the last focusable button rescues focus to [part="surface"] rather than document.body.
  const third = node<HTMLButtonElement>(element, 'third');
  await focusByKeyboard(third);
  element.document = doc(1, []);
  await waitUntil(() => element.acceptedView?.revision === 1 && element.status === 'ready');
  expect(element.shadowRoot!.activeElement?.getAttribute('part')).to.equal('surface');
});

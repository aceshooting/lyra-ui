import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-tool-select-dialog.js';
import type { LyraToolSelectDialog } from '../../lr-tool-select-dialog.js';
import type { LyraCheckbox } from '../../lr-checkbox.js';
import type { LyraSwitch } from '../../lr-switch.js';

it('synchronizes a checked child after a user edit and parent selection replacement', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`<lr-tool-select-dialog open .tools=${[{ id: 'tool', name: 'Tool' }]}></lr-tool-select-dialog>`);
  const child = el.shadowRoot!.querySelector<LyraCheckbox>('lr-checkbox')!;
  await child.updateComplete;
  child.click();
  await child.updateComplete;
  await el.updateComplete;
  expect(child.checked).to.equal(true);
  expect(el.selectedToolIds).to.deep.equal(['tool']);
  let changes = 0;
  el.addEventListener('lr-change', () => { changes += 1; });
  el.selectedToolIds = [];
  await el.updateComplete;
  await child.updateComplete;
  expect(child.checked).to.equal(false);
  expect(el.selectedToolIds).to.deep.equal([]);
  expect(changes).to.equal(0);
  child.click();
  el.selectedToolIds = [];
  await el.updateComplete;
  await child.updateComplete;
  expect(child.checked).to.equal(false);
});

it('synchronizes a dirty defaults switch after a parent override', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`<lr-tool-select-dialog open></lr-tool-select-dialog>`);
  const child = el.shadowRoot!.querySelector<LyraSwitch>('lr-switch')!;
  await child.updateComplete;
  child.click();
  await child.updateComplete;
  await el.updateComplete;
  expect(child.checked).to.equal(true);
  expect(el.useDefaults).to.equal(true);
  let changes = 0;
  el.addEventListener('lr-change', () => { changes += 1; });
  el.useDefaults = false;
  await el.updateComplete;
  await child.updateComplete;
  expect(child.checked).to.equal(false);
  expect(el.useDefaults).to.equal(false);
  expect(changes).to.equal(0);
  child.click();
  el.useDefaults = false;
  await el.updateComplete;
  await child.updateComplete;
  expect(child.checked).to.equal(false);
});

it('localizes removed search-placeholder while preserving an explicitly empty placeholder', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`<lr-tool-select-dialog open search-placeholder="Custom" .strings=${{ searchToolsPlaceholder: 'Find tools' }}></lr-tool-select-dialog>`);
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
  el.removeAttribute('search-placeholder');
  await el.updateComplete;
  expect(el.searchPlaceholder).to.equal(undefined);
  expect(input.placeholder).to.equal('Find tools');
  el.setAttribute('search-placeholder', '');
  await el.updateComplete;
  expect(input.placeholder).to.equal('');
  expect(input.getAttribute('aria-label')).to.equal('Find tools');
  el.setAttribute('search-placeholder', 'Again');
  await el.updateComplete;
  expect(input.placeholder).to.equal('Again');
});

it('renders the clear and load-more actions as named native buttons on the shared action recipes', async () => {
  const tools = Array.from({ length: 205 }, (_, index) => ({ id: `tool-${index}`, name: `Tool ${index}` }));
  const el = await fixture<LyraToolSelectDialog>(html`<lr-tool-select-dialog open .tools=${tools} style="--lr-icon-button-bg: rgb(10, 20, 30)"></lr-tool-select-dialog>`);
  const loadMore = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="load-more"]')!;
  expect(loadMore.localName).to.equal('button');
  expect(loadMore.textContent!.trim().length).to.be.greaterThan(0);
  expect(getComputedStyle(loadMore).borderTopStyle).to.equal('solid');
  expect(getComputedStyle(loadMore).cursor).to.equal('pointer');
  (el as unknown as { query: string }).query = 'Tool';
  await el.updateComplete;
  const clear = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]')!;
  expect(clear.getAttribute('aria-label')!.length).to.be.greaterThan(0);
  expect(getComputedStyle(clear).backgroundColor).to.equal('rgb(10, 20, 30)');
});

it('keeps the footer hidden for an empty forwarding slot and reveals it when content is assigned', async () => {
  const tag = 'test-tool-select-footer-forwarder';
  if (!customElements.get(tag)) {
    customElements.define(
      tag,
      class extends HTMLElement {
        constructor() {
          super();
          const shadow = this.attachShadow({ mode: 'open' });
          shadow.innerHTML = '<lr-tool-select-dialog open><slot name="footer" slot="footer"></slot></lr-tool-select-dialog>';
        }
      },
    );
  }
  const host = await fixture<HTMLElement>(html`<test-tool-select-footer-forwarder></test-tool-select-footer-forwarder>`);
  const dialog = host.shadowRoot!.querySelector<LyraToolSelectDialog>('lr-tool-select-dialog')!;
  await dialog.updateComplete;
  const footer = dialog.shadowRoot!.querySelector<HTMLElement>('[part="footer"]')!;
  await waitUntil(() => footer.hasAttribute('hidden'), 'empty forwarding footer slot should stay hidden');
  expect(footer.hasAttribute('hidden')).to.equal(true);

  const action = document.createElement('button');
  action.slot = 'footer';
  action.textContent = 'Done';
  host.appendChild(action);
  await waitUntil(() => !footer.hasAttribute('hidden'), 'assigned content through forwarding slot should reveal footer');
  expect(footer.hasAttribute('hidden')).to.equal(false);
});

it('preserves keyboard focus on the overflowing body when tools update', async () => {
  const initial = Array.from({ length: 40 }, (_, index) => ({
    id: `tool-${index}`,
    name: `Tool ${index}`,
    description: `Description for ${index}`,
  }));
  const el = await fixture<LyraToolSelectDialog>(html`<lr-tool-select-dialog open .tools=${initial}></lr-tool-select-dialog>`);
  const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  await waitUntil(() => body.getAttribute('tabindex') === '0', 'overflowing body becomes keyboard-focusable');
  body.focus();
  expect(el.shadowRoot!.activeElement === body).to.equal(true);

  el.tools = [...initial, { id: 'tool-40', name: 'Tool 40', description: 'Added tool' }];
  await el.updateComplete;
  expect(body.getAttribute('tabindex')).to.equal('0');
  expect(el.shadowRoot!.activeElement === body).to.equal(true);
});

it('reserves newly matching selected tools when filter is replaced without changing tools or query', async () => {
  const many = Array.from({ length: 260 }, (_, index) => ({ id: `t${index}`, name: `Tool ${index}` }));
  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog open .tools=${many} .selectedToolIds=${['t250']}></lr-tool-select-dialog>
  `);
  el.filter = (tool) => Number(tool.id.slice(1)) < 250;
  const search = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
  search.value = 'tool';
  search.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('lr-checkbox[value="t250"]') === null).to.equal(true);

  el.filter = (tool) => Number(tool.id.slice(1)) < 200 || tool.id === 't250';
  await el.updateComplete;
  const selected = el.shadowRoot!.querySelector<LyraCheckbox>('lr-checkbox[value="t250"]');
  expect(selected === null).to.equal(false);
  expect(selected!.checked).to.equal(true);
});

it('wraps an unbroken empty-state query without horizontal overflow at 320px', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="inline-size:320px;block-size:480px">
      <lr-tool-select-dialog
        open
        style="position:relative;inset:auto;display:flex;inline-size:320px;block-size:480px;box-sizing:border-box"
        .tools=${[{ id: 'search', name: 'Search' }]}
      ></lr-tool-select-dialog>
    </div>
  `);
  const el = wrapper.querySelector<LyraToolSelectDialog>('lr-tool-select-dialog')!;
  const search = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
  search.value = 'unbrokenmissingtoolidentifier'.repeat(4);
  search.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  const empty = el.shadowRoot!.querySelector<HTMLElement>('[part="empty"]')!;
  expect(getComputedStyle(empty).overflowWrap).to.equal('anywhere');
  expect(body.scrollWidth).to.be.at.most(body.clientWidth + 1);
});

it('contains focus, blur, and lr-invalid from internal switch and checkbox controls while relaying search focus', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog
      open
      .useDefaults=${false}
      .tools=${[{ id: 'search', name: 'Search' }]}
    ></lr-tool-select-dialog>
  `);
  await el.updateComplete;

  const toggle = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('[part="defaults-toggle"]')!;
  const checkbox = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('[part="tool-checkbox"]')!;
  const search = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
  await Promise.all([toggle.updateComplete, checkbox.updateComplete]);
  search.blur();

  const observed: string[] = [];
  for (const type of ['focus', 'blur', 'lr-invalid'] as const) {
    el.addEventListener(type, () => observed.push(type));
  }

  toggle.focus();
  expect(el.shadowRoot!.activeElement === toggle).to.equal(true);
  checkbox.focus();
  expect(el.shadowRoot!.activeElement === checkbox).to.equal(true);
  checkbox.blur();
  toggle.dispatchEvent(new CustomEvent('lr-invalid', { bubbles: true, composed: true }));
  checkbox.dispatchEvent(new CustomEvent('lr-invalid', { bubbles: true, composed: true }));
  expect(observed).to.deep.equal([]);

  search.focus();
  search.blur();
  expect(observed).to.deep.equal(['focus', 'blur']);
});

it('does not select a tool that a new catalog has just disabled', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`<lr-tool-select-dialog open .tools=${[{ id: 'tool', name: 'Tool' }]}></lr-tool-select-dialog>`);
  const child = el.shadowRoot!.querySelector<LyraCheckbox>('lr-checkbox')!;
  await child.updateComplete;
  const events: string[] = [];
  for (const type of ['lr-change-request', 'lr-change']) el.addEventListener(type, () => events.push(type));
  el.tools = [{ id: 'tool', name: 'Tool', disabled: true }];
  child.click();
  expect([events, el.selectedToolIds]).to.deep.equal([[], []]);
  el.tools = [{ id: 'tool', name: 'Tool' }];
  await el.updateComplete;
  await child.updateComplete;
  child.click();
  expect(el.selectedToolIds).to.deep.equal(['tool']);
});

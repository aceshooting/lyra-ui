import { expect, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { trustedTypesFrame } from '../../test/trusted-types-frame.js';
import { captureConsoleWarnings } from '../../test/expected-dev-warnings.js';
import { createScopedRegistry, supportsScopedRegistries, type LyraScopedAcceptedConstructor } from '../utilities/scoped-registry.js';
import { LyraMarkdown } from '../components/conversation/markdown/markdown.class.js';
import { LyraMessageParts } from '../components/conversation/message-parts/message-parts.class.js';
import { LyraButton } from '../components/forms/button/button.class.js';
import { LyraIconButton } from '../components/forms/icon-button/icon-button.class.js';
import { LyraMenuItem } from '../components/layout/menu/menu-item.class.js';
import { LyraMenu } from '../components/layout/menu/menu.class.js';
import { LyraVirtualList } from '../components/layout/virtual-list/virtual-list.class.js';
import { LyraAttachmentTrigger } from '../components/media/attachment-trigger/attachment-trigger.class.js';
import { LyraDropdown } from '../components/overlays/overlay/dropdown.class.js';
import { LyraThinkingPanel } from '../components/agent-tools/thinking-panel/thinking-panel.class.js';
import { LyraCountryPicker } from '../components/forms/country-picker/country-picker.class.js';
import { LyraCombobox } from '../components/forms/combobox/combobox.class.js';
import { LyraOption } from '../components/forms/combobox/option.class.js';
import { LyraEmpty } from '../components/overlays/empty/empty.class.js';
import { LyraSelect } from '../components/forms/select/select.class.js';
import { LyraTable } from '../components/data/table/table.class.js';
import { LyraTree } from '../components/data/tree/tree.class.js';
import { LyraTreeItem } from '../components/data/tree/tree-item.class.js';
import { LyraToast } from '../components/overlays/toast/toast.class.js';
import { LyraToastItem } from '../components/overlays/toast/toast-item.class.js';
import { LyraDiffView } from '../components/utility/diff-view/diff-view.class.js';
import { LyraSegmented } from '../components/layout/segmented/segmented.class.js';
import { LyraStylePanel } from '../components/utility/style-panel/style-panel.class.js';
import { LyraJsonViewer } from '../components/utility/json-viewer/json-viewer.class.js';

type Definitions = Readonly<Record<string, LyraScopedAcceptedConstructor>>;

/** Mounts `name` in a scope of its own, with nothing registered for the page. */
async function inScope<T extends HTMLElement>(definitions: Definitions, name: string, props: Partial<T>, check: (el: T) => Promise<void>): Promise<void> {
  const el = createScopedRegistry(definitions).createElement(name) as unknown as T;
  try {
    Object.assign(el, props);
    document.body.append(el);
    await check(el);
    for (const tagName of Object.keys(definitions)) expect(customElements.get(tagName) === undefined, `${tagName} stays in the scope`).to.equal(true);
  } finally { el.remove(); }
}

describe('parts that load on first use, in a scoped registry', () => {
  before(function () { if (!supportsScopedRegistries()) this.skip(); });

  it('opens the attachment menu', () => inScope<LyraAttachmentTrigger>({
    'lr-attachment-trigger': LyraAttachmentTrigger, 'lr-dropdown': LyraDropdown, 'lr-icon-button': LyraIconButton,
    'lr-menu': LyraMenu, 'lr-menu-item': LyraMenuItem,
  }, 'lr-attachment-trigger', { capabilities: ['files', 'camera'] }, async (el) => {
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLElement>('[part="menu-trigger"]')!.click();
    await waitUntil(() => el.shadowRoot!.querySelector<LyraDropdown>('lr-dropdown')?.open === true, 'the menu opens');
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  }));

  it('renders message parts with the elements of the scope', () => inScope<LyraMessageParts>({
    'lr-message-parts': LyraMessageParts, 'lr-thinking-panel': LyraThinkingPanel, 'lr-markdown': LyraMarkdown,
  }, 'lr-message-parts', { parts: [
    { id: 'thought', type: 'reasoning', text: 'Checking', collapsed: false },
    { id: 'answer', type: 'text', text: 'A **bold** answer' },
  ] }, async (el) => {
    const errors: unknown[] = [];
    el.addEventListener('lr-render-error', (event) => errors.push(event.detail));
    await waitUntil(() => el.shadowRoot!.querySelector('lr-markdown')?.shadowRoot, 'Markdown renders');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('lr-thinking-panel').length).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('span[aria-busy], .source').length).to.equal(0);
    expect(errors.length).to.equal(0);
  }));

  it('focuses the first control of the style panel at once', () => inScope<LyraStylePanel>({
    'lr-style-panel': LyraStylePanel, 'lr-segmented': LyraSegmented, 'lr-button': LyraButton,
  }, 'lr-style-panel', { axes: 'mode' }, async (el) => {
    await waitUntil(() => el.shadowRoot!.querySelector('[part="mode"]')?.shadowRoot?.querySelector('[role="radio"], button'), 'the mode control');
    el.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('mode');
  }));

  it('windows a long JSON document with the list of the scope', () => inScope<LyraJsonViewer>({
    'lr-json-viewer': LyraJsonViewer, 'lr-virtual-list': LyraVirtualList,
  }, 'lr-json-viewer', { data: Array.from({ length: 400 }, (_, i) => i), expandDepth: 2, maxHeight: '200px' } as Partial<LyraJsonViewer>, async (el) => {
    await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot, 'rows are windowed');
    await el.updateComplete;
  }));

  for (const count of [1, 500, 501]) {
    it(`builds the rows of ${count} data items with the scope`, () => inScope<LyraTree>({
      'lr-tree': LyraTree, 'lr-tree-item': LyraTreeItem, 'lr-virtual-list': LyraVirtualList, 'lr-empty': LyraEmpty,
    }, 'lr-tree', { label: 'Files', data: Array.from({ length: count }, (_, i) => ({ id: `n${i}`, label: `Node ${i}` })) }, async (el) => {
      await waitUntil(() => el.querySelector('lr-tree-item')?.shadowRoot, 'the first row renders');
      expect(el.querySelector('lr-tree-item') instanceof LyraTreeItem).to.equal(true);
    }));
  }

  it('shows a hierarchy source with the list of the scope', () => inScope<LyraTree>({
    'lr-tree': LyraTree, 'lr-tree-item': LyraTreeItem, 'lr-virtual-list': LyraVirtualList, 'lr-empty': LyraEmpty,
  }, 'lr-tree', { label: 'Files', treeSource: {
    revision: 1,
    project: async () => ({ state: 'one', total: 1, rows: { count: 1, keyAt: () => 'a', indexOfKey: () => 0, itemAt: () => ({
      key: 'a', value: { id: 'a', label: 'First' }, parentKey: null, level: 1, position: 1, setSize: 1, childCount: 0, expanded: false, selected: false,
    }) } }),
  } } as unknown as Partial<LyraTree>, async (el) => {
    await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot, 'the source renders');
  }));

  it('keeps an unknown value and a toast in the scope', async () => {
    await inScope<LyraSelect>({ 'lr-select': LyraSelect, 'lr-option': LyraOption }, 'lr-select',
      { value: 'gone', withUnknownOption: true } as Partial<LyraSelect>, async (el) => { await el.updateComplete; });
    await inScope<LyraToast>({ 'lr-toast': LyraToast, 'lr-toast-item': LyraToastItem }, 'lr-toast', {}, async (el) => {
      await el.updateComplete;
      void el.create('Saved');
      await waitUntil(() => el.querySelector('lr-toast-item')?.shadowRoot, 'the toast renders');
    });
  });

  it('uses the combobox of the scope in a searchable picker', () => inScope<LyraCountryPicker>({
    'lr-country-picker': LyraCountryPicker, 'lr-select': LyraSelect, 'lr-combobox': LyraCombobox, 'lr-option': LyraOption, 'lr-empty': LyraEmpty,
  }, 'lr-country-picker', { searchable: true }, async (el) => {
    await waitUntil(() => el.shadowRoot!.querySelector('lr-combobox')?.shadowRoot, 'the filter control renders');
  }));

  it('creates the option of a combobox in the scope', () => inScope<LyraCombobox>({
    'lr-combobox': LyraCombobox, 'lr-option': LyraOption, 'lr-empty': LyraEmpty,
  }, 'lr-combobox', { allowCreate: true }, async (el) => {
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part~="combobox-input"], input')!;
    input.value = 'New tag';
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await waitUntil(() => el.shadowRoot!.querySelector('[data-create]'), 'the create row');
    el.shadowRoot!.querySelector<HTMLElement>('[data-create]')!.click();
    expect(el.querySelector('lr-option') instanceof LyraOption, 'an option of the scope').to.equal(true);
    expect(el.value).to.equal('New tag');
  }));

  describe('that the scope does not define', () => {
    const missing = (...names: string[]) => { for (const name of names) expect(customElements.get(name) === undefined, `${name} is not registered for the page`).to.equal(true); };
    const treeSource = {
      revision: 1,
      project: async () => ({ state: 'one', total: 0, rows: { count: 0, keyAt: () => '', indexOfKey: () => -1, itemAt: () => undefined } }),
    };

    it('reports a hierarchy source whose list is missing, and uses the list once it is added', async () => {
      const scope = createScopedRegistry({ 'lr-tree': LyraTree, 'lr-tree-item': LyraTreeItem, 'lr-empty': LyraEmpty });
      const el = scope.createElement('lr-tree');
      Object.assign(el, { label: 'Files', treeSource });
      try {
        const warnings = await captureConsoleWarnings(async () => {
          document.body.append(el);
          await waitUntil(() => el.shadowRoot!.querySelector('[part="source-error"]'), 'the failure is shown');
        });
        expect(warnings.flat().map(String).join(' ')).to.include('lr-virtual-list');
        await el.updateComplete;
        missing('lr-virtual-list');
        scope.define('lr-virtual-list', LyraVirtualList);
        el.shadowRoot!.querySelector<HTMLElement>('[part="source-toggle"]')!.click();
        await waitUntil(() => !el.shadowRoot!.querySelector('[part="source-error"]'), 'the retry succeeds');
        missing('lr-virtual-list');
      } finally { el.remove(); }
    });

    for (const [count, trusted] of [[3, false], [400, false], [3, true]] as const) {
      it(`keeps a tree of ${count} rows without its item${trusted ? ', on a page that requires Trusted Types' : ''}, and shows the rows once it is added`, async function () {
        const frame = trusted ? await trustedTypesFrame() : undefined;
        const report = console.error;
        const errors: string[] = [];
        try {
          if (frame && !frame.enforced) this.skip();
          const page = frame?.page ?? document;
          console.error = (...args: unknown[]) => void errors.push(args.map(String).join(' '));
          const scope = createScopedRegistry({ 'lr-tree': LyraTree, 'lr-virtual-list': LyraVirtualList, 'lr-empty': LyraEmpty }, { document: page });
          const el = scope.createElement('lr-tree') as unknown as LyraTree;
          const data = Array.from({ length: count }, (_, i) => ({ id: `n${i}`, label: `Node ${i}`, children: [{ id: `c${i}`, label: `Child ${i}` }] }));
          Object.assign(el, { label: 'Files', selection: 'multiple', data });
          page.body.append(el);
          await el.updateComplete;
          expect(el.querySelectorAll('lr-tree-item:not(:defined)').length).to.equal(count);
          el.data = [...data].reverse();
          await el.updateComplete;
          await el.expandAll();
          await el.collapseAll();
          await waitUntil(() => errors.length > 0, 'the missing item is reported');
          expect(errors.filter((text) => text.includes('<lr-tree> needs <lr-tree-item>')).length, errors.join('; ')).to.equal(1);
          expect(errors.length).to.equal(1);
          missing('lr-tree-item');
          scope.define('lr-tree-item', LyraTreeItem);
          await waitUntil(() => el.querySelector('lr-tree-item')?.shadowRoot?.textContent!.includes(`Node ${count - 1}`), 'the first row renders');
          expect(el.querySelectorAll('lr-tree-item:not(:defined)').length).to.equal(0);
          await waitUntil(() => el.querySelectorAll('lr-tree-item[tabindex="0"]').length === 1, 'one row takes the focus');
          await el.expandAll();
          await waitUntil(() => [...el.querySelectorAll('lr-tree-item')].some((row) => row.shadowRoot!.textContent!.includes('Child') || row.querySelector('lr-tree-item')) || el.shadowRoot!.textContent!.includes('Child')
            || [...el.querySelectorAll('lr-tree-item')].some((row) => row.shadowRoot!.querySelector('lr-tree-item')), 'a branch opens');
          el.remove();
        } finally {
          console.error = report;
          frame?.remove();
        }
      });
    }

    it('renders a long JSON document and a long comparison without the list', async () => {
      await inScope<LyraJsonViewer>({ 'lr-json-viewer': LyraJsonViewer }, 'lr-json-viewer',
        { data: Array.from({ length: 400 }, (_, i) => i), expandDepth: 2, maxHeight: '200px' } as Partial<LyraJsonViewer>, async (el) => {
          await el.updateComplete;
          await el.updateComplete;
          expect(el.shadowRoot!.querySelector('lr-virtual-list') === null).to.equal(true);
          expect(el.shadowRoot!.textContent).to.include('399');
        });
      await inScope<LyraDiffView>({ 'lr-diff-view': LyraDiffView }, 'lr-diff-view',
        { oldText: '', newText: Array.from({ length: 1500 }, (_, i) => `line ${i}`).join('\n') } as Partial<LyraDiffView>, async (el) => {
          await el.updateComplete;
          await el.updateComplete;
          expect(el.shadowRoot!.textContent).to.include('line 1499');
        });
      missing('lr-virtual-list');
    });

    it('keeps the working attachment trigger and says that its menu is missing', () => inScope<LyraAttachmentTrigger>({
      'lr-attachment-trigger': LyraAttachmentTrigger, 'lr-icon-button': LyraIconButton,
    }, 'lr-attachment-trigger', { capabilities: ['files', 'camera'] }, async (el) => {
      await el.updateComplete;
      el.shadowRoot!.querySelector<HTMLElement>('[part="menu-trigger"]')!.click();
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]'), 'the notice is shown');
      expect(el.shadowRoot!.querySelectorAll('[part="menu-trigger"]').length).to.equal(1);
      missing('lr-dropdown', 'lr-menu-item');
    }));

    it('says that the attachment menu is missing when only its list is', () => inScope<LyraAttachmentTrigger>({
      'lr-attachment-trigger': LyraAttachmentTrigger, 'lr-dropdown': LyraDropdown, 'lr-icon-button': LyraIconButton, 'lr-menu-item': LyraMenuItem,
    }, 'lr-attachment-trigger', { capabilities: ['files', 'camera'] }, async (el) => {
      await el.updateComplete;
      el.shadowRoot!.querySelector<HTMLElement>('[part="menu-trigger"]')!.click();
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]'), 'the notice is shown');
      missing('lr-menu');
    }));

    it('shows the text of a message part without the Markdown element', async () => {
      const report = console.error;
      const errors: string[] = [];
      console.error = (...args: unknown[]) => void errors.push(args.map(String).join(' '));
      try {
        await inScope<LyraMessageParts>({ 'lr-message-parts': LyraMessageParts }, 'lr-message-parts', {
          parts: [{ id: 'answer', type: 'text', text: 'Hello **world**' }],
        }, async (el) => {
          await waitUntil(() => el.shadowRoot!.textContent!.includes('Hello **world**'), 'the text is shown');
          await waitUntil(() => errors.length > 0, 'the element is named');
          expect(errors.join()).to.include('<lr-message-parts> needs <lr-markdown>');
          missing('lr-markdown');
        });
      } finally { console.error = report; }
    });

    it('reports a message part whose renderer is missing', async () => {
      const el = createScopedRegistry({ 'lr-message-parts': LyraMessageParts, 'lr-markdown': LyraMarkdown }).createElement('lr-message-parts');
      const errors: string[] = [];
      el.addEventListener('lr-render-error', (event) => errors.push(String((event as CustomEvent<{ error: unknown }>).detail.error)));
      el.parts = [{ id: 'thought', type: 'reasoning', text: 'Checking' }, { id: 'answer', type: 'text', text: 'Answer' }];
      document.body.append(el);
      try {
        await waitUntil(() => errors.length > 0, 'the failure is reported');
        await el.updateComplete;
        expect(errors.length).to.equal(1);
        expect(errors[0]).to.include('lr-thinking-panel');
        missing('lr-thinking-panel');
      } finally { el.remove(); }
    });

    it('shows the notice of an empty table until its message element is added', async () => {
      const scope = createScopedRegistry({ 'lr-table': LyraTable });
      const el = scope.createElement('lr-table');
      Object.assign(el, { caption: 'Names', columns: [{ key: 'name', label: 'Name', cell: (row: { name: string }) => row.name }], rows: [{ name: 'Ada' }] });
      const report = console.error;
      const errors: string[] = [];
      console.error = (...args: unknown[]) => void errors.push(args.map(String).join(' '));
      try {
        document.body.append(el);
        await el.updateComplete;
        await focusByKeyboard(el.shadowRoot!.querySelector<HTMLElement>('tbody tr[data-row-key]')!);
        el.rows = [];
        await waitUntil(() => el.shadowRoot!.querySelector('[part="load-error"]'), 'the notice is shown');
        await waitUntil(() => errors.length > 0, 'the element is named');
        expect(errors.join()).to.include('<lr-table> needs <lr-empty>');
        scope.define('lr-empty', LyraEmpty);
        await waitUntil(() => !el.shadowRoot!.querySelector('[part="load-error"]'), 'the notice goes');
        const empty = el.shadowRoot!.querySelector('lr-empty')!;
        expect(empty instanceof LyraEmpty).to.equal(true);
        await waitUntil(() => empty.shadowRoot?.activeElement?.getAttribute('part') === 'heading', 'the empty heading gets focus');
        missing('lr-table', 'lr-empty');
      } finally {
        console.error = report;
        el.remove();
      }
    });
  });
});

describe('rows in the markup of lr-tree whose class is defined after the tree', () => {
  /** A place for markup whose registry has the tree and lacks its row. */
  interface Setup { root: HTMLElement | ShadowRoot; define(): void }
  const parts = { 'lr-tree': LyraTree, 'lr-virtual-list': LyraVirtualList, 'lr-empty': LyraEmpty };
  const setups: Record<string, (host: HTMLElement) => Setup> = {
    'createScopedRegistry()': (host) => {
      const scope = createScopedRegistry(parts);
      return { root: scope.attachShadow(host), define: () => scope.define('lr-tree-item', LyraTreeItem) };
    },
    'new CustomElementRegistry()': (host) => {
      const customElementRegistry = new CustomElementRegistry();
      for (const [name, type] of Object.entries(parts)) customElementRegistry.define(name, type);
      return {
        root: host.attachShadow({ mode: 'open', customElementRegistry } as ShadowRootInit),
        define: () => customElementRegistry.define('lr-tree-item', LyraTreeItem),
      };
    },
    // The last one: from here on the page has these elements.
    'the page': (host) => {
      for (const [name, type] of Object.entries(parts)) customElements.define(name, type);
      return { root: host, define: () => customElements.define('lr-tree-item', LyraTreeItem) };
    },
  };

  for (const [name, setup] of Object.entries(setups)) {
    it(`get their positions and one tab stop in ${name}`, async function () {
      if (name !== 'the page' && !supportsScopedRegistries()) this.skip();
      const host = document.createElement('div');
      document.body.append(host);
      const { root, define } = setup(host);
      root.innerHTML = '<lr-tree label="Files"><lr-tree-item label="One"></lr-tree-item><lr-tree-item label="Two"></lr-tree-item><lr-tree-item label="Three"></lr-tree-item></lr-tree>'.repeat(3);
      const [kept, returning, removed] = root.querySelectorAll<LyraTree>('lr-tree') as unknown as [LyraTree, LyraTree, LyraTree];
      try {
        await Promise.all([kept, returning, removed].map((tree) => tree.updateComplete));
        expect(kept.querySelectorAll('lr-tree-item:not(:defined)').length).to.equal(3);
        removed.remove();
        returning.remove();
        root.append(returning);
        await returning.updateComplete;
        let updates = 0;
        const requestUpdate = removed.requestUpdate.bind(removed);
        removed.requestUpdate = (...args) => { updates++; requestUpdate(...args); };
        define();
        for (const tree of [kept, returning]) {
          const state = () => [...tree.querySelectorAll('lr-tree-item')]
            .map((row) => ['aria-posinset', 'aria-setsize', 'tabindex'].map((attr) => row.getAttribute(attr)).join(' ')).join(', ');
          await waitUntil(() => tree.querySelectorAll('lr-tree-item[tabindex="0"]').length === 1, 'one row takes the focus');
          await tree.updateComplete;
          expect(state()).to.equal('1 3 0, 2 3 -1, 3 3 -1');
        }
        expect(updates, 'a removed tree is left alone').to.equal(0);
        root.append(removed);
        await waitUntil(() => removed.querySelectorAll('lr-tree-item[tabindex="0"]').length === 1, 'a tree that returns later has a tab stop');
      } finally { host.remove(); }
    });
  }
});

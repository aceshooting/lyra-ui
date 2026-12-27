import { expect, waitUntil } from '@open-wc/testing';
import { createScopedRegistry, supportsScopedRegistries, type LyraScopedDefinitions } from '../utilities/scoped-registry.js';
import { LyraMarkdown } from '../components/conversation/markdown/markdown.class.js';
import { LyraMessageParts } from '../components/conversation/message-parts/message-parts.class.js';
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
import { LyraTree } from '../components/data/tree/tree.class.js';
import { LyraTreeItem } from '../components/data/tree/tree-item.class.js';
import { LyraToast } from '../components/overlays/toast/toast.class.js';
import { LyraToastItem } from '../components/overlays/toast/toast-item.class.js';
import { LyraJsonViewer } from '../components/utility/json-viewer/json-viewer.class.js';

/** Mounts `name` in a scope of its own, with nothing registered for the page. */
async function inScope<T extends HTMLElement>(definitions: LyraScopedDefinitions, name: string, props: Partial<T>, check: (el: T) => Promise<void>): Promise<void> {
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
});

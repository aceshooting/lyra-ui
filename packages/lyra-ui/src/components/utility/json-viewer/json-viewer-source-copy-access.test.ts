import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraHierarchyQuery, LyraHierarchyRow, LyraHierarchySource, LyraInspectionNode } from '../../../data-sources.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraJsonViewer } from './json-viewer.class.js';
import '../../lr-json-viewer.js';
import { withClipboard } from '../../../../test/clipboard.js';

type Source = LyraHierarchySource<LyraInspectionNode, LyraHierarchyQuery>;

const row: LyraHierarchyRow<LyraInspectionNode> = {
  key: 'k0', value: { name: 'Key 0', path: 'k0', kind: 'scalar', value: 'Value 0' }, parentKey: null,
  level: 1, position: 1, setSize: 1, childCount: 0, expanded: false, selected: false,
};

function sourceWith(copyAccess: 'throws' | 'function'): Source {
  const source: Source = {
    revision: 1,
    async project() {
      return { state: 'one', total: 1, rows: { count: 1, keyAt: () => 'k0', indexOfKey: () => 0, itemAt: () => row } };
    },
  };
  Object.defineProperty(source, 'copy', {
    enumerable: true,
    get() {
      if (copyAccess === 'throws') throw new Error('hostile accessor');
      return async () => ({ text: 'x', truncated: false });
    },
  });
  return source;
}

describe('lr-json-viewer copy affordance over a provider source', () => {
  it('offers no copy buttons when reading the provider copy capability throws', async () => {
    const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer copyable .treeSource=${sourceWith('throws')}></lr-json-viewer>`);
    await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part~="source-row"]')), 'source row mounts');
    expect(el.shadowRoot!.querySelectorAll('[part="copy-button"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="toolbar"]').length).to.equal(0);
  });

  it('offers the toolbar copy button when the provider exposes a copy function', async () => {
    const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer copyable .treeSource=${sourceWith('function')}></lr-json-viewer>`);
    await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part~="source-row"]')), 'source row mounts');
    expect(el.shadowRoot!.querySelectorAll('[part="toolbar"] [part="copy-button"]').length).to.equal(1);
  });

  it('lets toolbar keys propagate, keeps row copy buttons out of tab order with roving keyboard routing, and names the source tree JSON', async () => {
    const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer copyable .treeSource=${sourceWith('function')}></lr-json-viewer>`);
    await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part="toolbar"] [part="copy-button"]')), 'toolbar copy mounts');
    await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part~="source-row"] [part="copy-button"]')), 'row copy mounts');
    const toolbarButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toolbar"] [part="copy-button"]')!;
    const rowEl = el.shadowRoot!.querySelector<HTMLElement>('[part~="source-row"]')!;
    const rowButton = rowEl.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
    expect(toolbarButton.hasAttribute('tabindex')).to.equal(false);
    expect(rowButton.getAttribute('tabindex')).to.equal('-1');

    const toolbarKeys: string[] = [];
    const rowKeys: string[] = [];
    const onDocKey = (event: Event) => {
      const key = (event as KeyboardEvent).key;
      const target = event.composedPath()[0];
      if (target === toolbarButton) toolbarKeys.push(key);
      if (target === rowButton) rowKeys.push(key);
    };
    document.addEventListener('keydown', onDocKey);
    try {
      toolbarButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
      toolbarButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
      rowButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
      rowButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
      rowButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true }));
    } finally {
      document.removeEventListener('keydown', onDocKey);
    }
    expect(toolbarKeys).to.deep.equal(['Escape', 'Enter']);
    expect(rowKeys).to.deep.equal(['Escape']);
    expect(el.shadowRoot!.querySelector('[role="tree"]')?.getAttribute('aria-label')).to.equal('JSON');

    rowEl.focus();
    rowEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true }));
    expect(el.shadowRoot!.activeElement === rowButton).to.equal(true);
    rowButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, composed: true }));
    expect(el.shadowRoot!.activeElement === rowEl).to.equal(true);
  });

  it('keeps active copy feedback across a same-task DOM move and clears it on real disconnect', async () => {
    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => undefined },
    });
    const hostA = document.createElement('div');
    const hostB = document.createElement('div');
    document.body.append(hostA, hostB);
    const el = document.createElement(tag('json-viewer')) as LyraJsonViewer;
    el.copyable = true;
    el.data = { greeting: 'hello' };
    hostA.append(el);
    try {
      await el.updateComplete;
      const copyButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
      copyButton.click();
      await waitUntil(() => el.shadowRoot!.querySelector('[part="copy-button"]')?.getAttribute('data-copied') === 'true'
        || (el.shadowRoot!.querySelector('[part="copy-button"]')?.textContent?.includes('Copied') ?? false),
      'copy feedback activates');

      // Same-task DOM move must keep copy feedback intact.
      hostB.append(el);
      await el.updateComplete;
      const movedButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
      expect(movedButton.textContent).to.include('Copied');

      // Real disconnect flushes deferred teardown and clears copy feedback.
      el.remove();
      await new Promise((resolve) => setTimeout(resolve, 0));
      hostA.append(el);
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="copy-button"]')!.textContent).to.not.include('Copied');
    } finally {
      el.remove();
      hostA.remove();
      hostB.remove();
      if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });
});

it('lr-json-viewer leaves the forward arrow and F2 alone when the page has taken them', async () => {
  for (const [dir, forward] of [['ltr', 'ArrowRight'], ['rtl', 'ArrowLeft']] as const) {
    const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer dir=${dir} copyable .treeSource=${sourceWith('function')}></lr-json-viewer>`);
    await waitUntil(() => Boolean(el.shadowRoot!.querySelector('[part~="source-row"] [part="copy-button"]')), 'row copy mounts');
    const rowEl = el.shadowRoot!.querySelector<HTMLElement>('[part~="source-row"]')!;
    const copy = rowEl.querySelector('[part="copy-button"]')!;
    const press = (key: string): boolean => {
      rowEl.focus();
      rowEl.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
      return el.shadowRoot!.activeElement === copy;
    };
    const claim = (event: Event): void => { event.preventDefault(); };
    document.addEventListener('keydown', claim, true);
    try {
      expect(press(forward), `${dir} ${forward} taken`).to.equal(false);
      expect(press('F2'), `${dir} F2 taken`).to.equal(false);
    } finally {
      document.removeEventListener('keydown', claim, true);
    }
    expect(press(forward), `${dir} ${forward}`).to.equal(true);
    expect(press('F2'), `${dir} F2`).to.equal(true);
  }
});

it('shows copy feedback of a row called toolbar on that row only', async () => {
  const named = { ...row, key: 'toolbar', value: { ...row.value, name: 'toolbar', path: 'toolbar' } };
  const source: Source = {
    revision: 1,
    project: async () => ({ state: 'one', total: 1, rows: { count: 1, keyAt: () => 'toolbar', indexOfKey: () => 0, itemAt: () => named } }),
    copy: async () => 'text',
  };
  await withClipboard({ writeText: async () => {} }, async () => {
    const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer copyable .treeSource=${source}></lr-json-viewer>`);
    const button = (scope: string) => el.shadowRoot!.querySelector<HTMLButtonElement>(`${scope} [part="copy-button"]`)!;
    await waitUntil(() => Boolean(button('[part~="source-row"]')) && Boolean(button('[part="toolbar"]')), 'both buttons mount');
    const texts = () => ['[part="toolbar"]', '[part~="source-row"]'].map((scope) => button(scope).textContent!.trim());
    button('[part~="source-row"]').click();
    await waitUntil(() => texts()[1] === 'Copied!', 'the row reports its copy');
    expect(texts()).to.deep.equal(['Copy', 'Copied!']);
  });
});

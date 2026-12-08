import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-table.js';
import '../../lr-tree.js';
import '../../lr-tree-item.js';
import '../../lr-chat-message.js';
import '../../lr-file-input.js';
import '../../lr-conversation-item.js';
import type { LyraTable } from '../../lr-table.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';
import type { LyraChatMessage } from '../../lr-chat-message.js';
import type { LyraFileInput } from '../../lr-file-input.js';
import type { LyraConversationItem } from '../../lr-conversation-item.js';

// Each action used to move focus back to its own control after emitting, overriding a
// destination a synchronous listener had chosen.
async function withDestination<T extends HTMLElement>(template: unknown) {
  const row = await fixture<HTMLElement>(html`<div>${template}<button id="destination">Next</button></div>`);
  const owner = row.firstElementChild as T;
  await (owner as unknown as { updateComplete: Promise<unknown> }).updateComplete;
  return { owner, destination: row.querySelector<HTMLButtonElement>('#destination')! };
}

const columns = [{ key: 'name', label: 'Name', cell: (row: { name: string }) => row.name }];

async function settle(owner: HTMLElement) {
  await (owner as unknown as { updateComplete: Promise<unknown> }).updateComplete;
  await new Promise(resolve => requestAnimationFrame(resolve));
}

describe('listener-chosen focus destinations', () => {
  it('table filter clear keeps a destination chosen by lr-filter-change', async () => {
    const { owner, destination } = await withDestination<LyraTable>(html`<lr-table caption="Rows" filterable filter-text="abc"
      .columns=${columns} .rows=${[{ name: 'Row' }]}></lr-table>`);
    const clear = owner.shadowRoot!.querySelector<HTMLButtonElement>('[part="filter-clear"]')!;
    await focusByKeyboard(clear);
    owner.addEventListener('lr-filter-change', () => destination.focus(), { once: true });
    clear.click();
    await settle(owner);
    expect(document.activeElement === destination).to.equal(true);
  });

  it('table cell edit keeps a destination chosen by lr-cell-edit', async () => {
    const editable = [{ key: 'name', label: 'Name', editTrigger: 'double-click' as const, cell: (row: { name: string }) => row.name }];
    const { owner, destination } = await withDestination<LyraTable>(html`<lr-table caption="Rows"
      .columns=${editable} .rows=${[{ name: 'Row' }]}></lr-table>`);
    const cell = owner.shadowRoot!.querySelector<HTMLElement>('td[data-col-key="name"]')!;
    await focusByKeyboard(cell);
    await sendKeys({ press: 'F2' });
    await settle(owner);
    expect(owner.shadowRoot!.activeElement?.getAttribute('part')).to.equal('cell-editor');
    owner.addEventListener('lr-cell-edit', () => destination.focus(), { once: true });
    await sendKeys({ press: 'Enter' });
    await settle(owner);
    expect(owner.shadowRoot!.querySelectorAll('[part="cell-editor"]').length).to.equal(0);
    expect(document.activeElement === destination).to.equal(true);
  });

  it('table filter clear still refocuses the field without a listener move', async () => {
    const { owner } = await withDestination<LyraTable>(html`<lr-table caption="Rows" filterable filter-text="abc"
      .columns=${columns} .rows=${[{ name: 'Row' }]}></lr-table>`);
    const clear = owner.shadowRoot!.querySelector<HTMLButtonElement>('[part="filter-clear"]')!;
    await focusByKeyboard(clear);
    clear.click();
    await settle(owner);
    expect(owner.shadowRoot!.activeElement?.getAttribute('part')).to.equal('filter');
  });

  it('tree item selection keeps a destination chosen by lr-node-select', async () => {
    const { owner, destination } = await withDestination<HTMLElement>(html`<lr-tree label="Items">
      <lr-tree-item label="Alpha"></lr-tree-item>
      <lr-tree-item label="Beta"></lr-tree-item>
    </lr-tree>`);
    const items = owner.querySelectorAll<LyraTreeItem>('lr-tree-item');
    await Promise.all([...items].map(item => item.updateComplete));
    await focusByKeyboard(items[0]!);
    owner.addEventListener('lr-node-select', () => destination.focus(), { once: true });
    items[1]!.select();
    await settle(owner);
    expect(document.activeElement === destination).to.equal(true);
  });

  it('chat message retry keeps a destination chosen by lr-message-retry', async () => {
    const { owner, destination } = await withDestination<LyraChatMessage>(
      html`<lr-chat-message status="failed">hi</lr-chat-message>`);
    const retry = owner.shadowRoot!.querySelector<HTMLButtonElement>('[part="retry-button"]')!;
    await focusByKeyboard(retry);
    owner.addEventListener('lr-message-retry', () => {
      owner.status = 'sent';
      destination.focus();
    }, { once: true });
    retry.click();
    await settle(owner);
    expect(document.activeElement === destination).to.equal(true);
  });

  it('file removal keeps a destination chosen by lr-change', async () => {
    const { owner, destination } = await withDestination<LyraFileInput>(html`<lr-file-input multiple></lr-file-input>`);
    owner.files = [new File(['a'], 'a.csv', { type: 'text/csv' }), new File(['b'], 'b.csv', { type: 'text/csv' })];
    await owner.updateComplete;
    const remove = owner.shadowRoot!.querySelector<HTMLButtonElement>('[part~="remove-button"]')!;
    await focusByKeyboard(remove);
    owner.addEventListener('lr-change', () => destination.focus(), { once: true });
    remove.click();
    await settle(owner);
    expect(owner.files.length).to.equal(1);
    expect(document.activeElement === destination).to.equal(true);
  });

  it('conversation rename keeps a destination chosen by lr-rename', async () => {
    const { owner, destination } = await withDestination<LyraConversationItem>(
      html`<lr-conversation-item label="Old name"></lr-conversation-item>`);
    owner.shadowRoot!.querySelector<HTMLButtonElement>('[part="rename-button"]')!.click();
    await owner.updateComplete;
    const input = owner.shadowRoot!.querySelector<HTMLInputElement>('[part="label-input"]')!;
    input.value = 'New name';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    let renamed = 0;
    owner.addEventListener('lr-rename', () => {
      renamed++;
      destination.focus();
    }, { once: true });
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    await settle(owner);
    expect(renamed).to.equal(1);
    expect(document.activeElement === destination).to.equal(true);
  });
});

import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-thread-list.js';
import type { LyraThreadList, ThreadListSource } from './thread-list.class.js';

const threads = [{ id: 'release:one', title: 'Release notes', timestamp: 0 }];

async function item(list: LyraThreadList) {
  await waitUntil(() => list.itemElement('release:one') !== null);
  return list.itemElement('release:one')!;
}

function drag(row: Element, type: 'dragstart' | 'dragend', dataTransfer: DataTransfer): DragEvent {
  const event = new DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer });
  row.dispatchEvent(event);
  return event;
}

it('leaves managed rows non-draggable by default and preserves keyboard selection and row actions', async () => {
  const list = await fixture<LyraThreadList>(html`
    <lr-thread-list grouping="none" .threads=${threads} .rowActions=${['pin']}></lr-thread-list>
  `);
  const row = await item(list);
  expect(row.draggable).to.equal(false);
  const transfer = new DataTransfer();
  let starts = 0;
  list.addEventListener('lr-thread-drag-start', () => { starts++; });
  drag(row, 'dragstart', transfer);
  expect(transfer.types).to.have.length(0);
  expect(starts).to.equal(0);

  const selected = oneEvent(list, 'lr-select');
  await focusByKeyboard(row.shadowRoot!.querySelector<HTMLElement>('[part="select-button"]')!);
  await sendKeys({ press: 'Enter' });
  expect((await selected).detail).to.deep.equal({ conversationId: 'release:one' });

  const pinned = oneEvent(list, 'lr-thread-pin');
  row.querySelector<HTMLButtonElement>('[part="row-action"]')!.click();
  expect((await pinned).detail).to.deep.equal({ conversationId: 'release:one', pinned: true });
});

it('sets native transfer data and reports start and end for the same thread', async () => {
  const list = await fixture<LyraThreadList>(html`
    <lr-thread-list grouping="none" rows-draggable .threads=${threads}></lr-thread-list>
  `);
  const row = await item(list);
  expect(row.draggable).to.equal(true);
  const transfer = new DataTransfer();
  const started = oneEvent(list, 'lr-thread-drag-start');
  drag(row, 'dragstart', transfer);
  const start = await started;
  expect(start.detail.conversationId).to.equal('release:one');
  expect(start.detail.dataTransfer === transfer).to.equal(true);
  expect(transfer.getData('application/x-lyra-thread-id')).to.equal('release:one');
  expect(transfer.getData('text/plain')).to.equal('release:one');
  expect(start.bubbles && start.composed && start.cancelable).to.equal(true);
  const ended = oneEvent(list, 'lr-thread-drag-end');
  drag(row, 'dragend', transfer);
  expect((await ended).detail.conversationId).to.equal('release:one');

  list.rowsDraggable = false;
  await waitUntil(() => !row.draggable);
});

it('does not report a descendant drag or finish a vetoed row drag', async () => {
  const list = await fixture<LyraThreadList>(html`
    <lr-thread-list grouping="none" rows-draggable .threads=${threads} .rowActions=${['pin']}></lr-thread-list>
  `);
  const row = await item(list);
  const action = row.querySelector('[part="row-action"]')!;
  const transfer = new DataTransfer();
  let starts = 0;
  let ends = 0;
  list.addEventListener('lr-thread-drag-start', event => { starts++; event.preventDefault(); });
  list.addEventListener('lr-thread-drag-end', () => { ends++; });
  drag(action, 'dragstart', transfer);
  expect(starts).to.equal(0);
  expect(drag(row, 'dragstart', transfer).defaultPrevented).to.equal(true);
  drag(row, 'dragend', transfer);
  expect(starts).to.equal(1);
  expect(ends).to.equal(0);
});

it('leaves authored slotted rows under the caller’s drag control', async () => {
  const list = await fixture<LyraThreadList>(html`
    <lr-thread-list rows-draggable><lr-conversation-item conversation-id="custom" label="Custom"></lr-conversation-item></lr-thread-list>
  `);
  expect(list.querySelector('lr-conversation-item')!.draggable).to.equal(false);
});

it('uses the admitted identity of a provider-backed row', async () => {
  const thread = threads[0]!;
  const provider: ThreadListSource = {
    revision: 1,
    query: async () => ({ total: 1, rows: [{ key: thread.id, order: 0, value: thread }] }),
    lookup: async () => [],
    locate: async () => null,
  };
  const list = await fixture<LyraThreadList>(html`
    <lr-thread-list grouping="none" rows-draggable .dataSource=${provider}></lr-thread-list>
  `);
  const row = await item(list);
  const started = oneEvent(list, 'lr-thread-drag-start');
  const transfer = new DataTransfer();
  drag(row, 'dragstart', transfer);
  expect((await started).detail.conversationId).to.equal(thread.id);

  list.rowsDraggable = false;
  await waitUntil(() => !row.draggable);
  const ended = oneEvent(list, 'lr-thread-drag-end');
  drag(row, 'dragend', transfer);
  expect((await ended).detail.conversationId).to.equal(thread.id);
});


it('drops the managed row ID on an application-owned target through a native mouse gesture', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="display:grid;grid-template-columns:220px 140px;gap:12px">
      <lr-thread-list grouping="none" rows-draggable .threads=${threads}></lr-thread-list>
      <div data-drop>Drop thread</div>
    </div>
  `);
  const list = wrapper.querySelector('lr-thread-list')!;
  const row = await item(list);
  const target = wrapper.querySelector<HTMLElement>('[data-drop]')!;
  let dropped = '';
  let observedEnd = '';
  target.addEventListener('dragover', (event) => {
    if (event.dataTransfer?.types.includes('application/x-lyra-thread-id')) event.preventDefault();
  });
  target.addEventListener('drop', (event) => {
    event.preventDefault();
    dropped = event.dataTransfer?.getData('application/x-lyra-thread-id') ?? '';
  });
  list.addEventListener('lr-thread-drag-end', (event) => {
    observedEnd = (event as CustomEvent<{ conversationId: string }>).detail.conversationId;
  });
  try {
    await hoverUntilMatched(row, 'pointer reaches the managed row');
    const { left, top, width, height } = row.getBoundingClientRect();
    const x = Math.round(left + width / 2);
    const y = Math.round(top + height / 2);
    const drop = target.getBoundingClientRect();
    const dropX = Math.round(drop.left + drop.width / 2);
    const dropY = Math.round(drop.top + Math.min(height / 2, drop.height / 2));
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [x + 12, y] });
    await sendMouse({ type: 'move', position: [dropX, dropY] });
    await sendMouse({ type: 'move', position: [dropX + 1, dropY] });
    await sendMouse({ type: 'up' });
    await waitUntil(() => dropped !== '' && observedEnd !== '', 'the browser performs the drop and ends the drag');
    expect(dropped).to.equal('release:one');
    expect(observedEnd).to.equal(dropped);
  } finally {
    await resetMouse();
  }
});

it('drops a row drag canceled by an ancestor handling the original native event', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div><lr-thread-list grouping="none" rows-draggable .threads=${threads}></lr-thread-list></div>
  `);
  const list = wrapper.querySelector('lr-thread-list')!;
  const row = await item(list);
  const started = oneEvent(list, 'lr-thread-drag-start');
  let ends = 0;
  list.addEventListener('lr-thread-drag-end', () => { ends++; });
  wrapper.addEventListener('dragstart', event => event.preventDefault(), { once: true });
  const transfer = new DataTransfer();
  expect(drag(row, 'dragstart', transfer).defaultPrevented).to.equal(true);
  expect((await started).detail.conversationId).to.equal('release:one');
  drag(row, 'dragend', transfer);
  expect(ends).to.equal(0);

  const next = new DataTransfer();
  const nextStart = oneEvent(list, 'lr-thread-drag-start');
  expect(drag(row, 'dragstart', next).defaultPrevented).to.equal(false);
  expect((await nextStart).detail.dataTransfer === next).to.equal(true);
  const ended = oneEvent(list, 'lr-thread-drag-end');
  drag(row, 'dragend', next);
  expect((await ended).detail.dataTransfer === next).to.equal(true);
});

it('does not retain an active row drag when a consumer disconnects the list on start', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div><lr-thread-list grouping="none" rows-draggable .threads=${threads}></lr-thread-list></div>
  `);
  const list = wrapper.querySelector('lr-thread-list')!;
  const row = await item(list);
  let ends = 0;
  list.addEventListener('lr-thread-drag-end', () => { ends++; });
  list.addEventListener('lr-thread-drag-start', () => list.remove(), { once: true });
  const transfer = new DataTransfer();
  drag(row, 'dragstart', transfer);
  expect(list.isConnected).to.equal(false);
  wrapper.append(list);
  expect(list.isConnected).to.equal(true);
  drag(row, 'dragend', transfer);
  expect(ends).to.equal(0);
});

it('does not retain an active row drag when lr-thread-drag-start detaches and reattaches the list in the same task', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div><lr-thread-list grouping="none" rows-draggable .threads=${threads}></lr-thread-list></div>
  `);
  const list = wrapper.querySelector('lr-thread-list')!;
  const row = await item(list);
  let ends = 0;
  list.addEventListener('lr-thread-drag-end', () => { ends++; });
  list.addEventListener('lr-thread-drag-start', () => {
    list.remove();
    wrapper.append(list);
  }, { once: true });
  const transfer = new DataTransfer();
  drag(row, 'dragstart', transfer);
  expect(list.isConnected).to.equal(true);
  drag(row, 'dragend', transfer);
  expect(ends).to.equal(0);
});

it('does not retain an active row drag when lr-thread-drag-start adopts the list into another document', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div><lr-thread-list grouping="none" rows-draggable .threads=${threads}></lr-thread-list></div>
  `);
  const list = wrapper.querySelector('lr-thread-list')!;
  const row = await item(list);
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const frameDoc = frame.contentDocument!;
    let ends = 0;
    list.addEventListener('lr-thread-drag-end', () => { ends++; });
    list.addEventListener('lr-thread-drag-start', () => {
      frameDoc.body.append(frameDoc.adoptNode(list));
    }, { once: true });
    const transfer = new DataTransfer();
    drag(row, 'dragstart', transfer);
    expect(list.ownerDocument === frameDoc).to.equal(true);
    expect(list.isConnected).to.equal(true);
    drag(row, 'dragend', transfer);
    expect(ends).to.equal(0);
  } finally {
    list.remove();
    frame.remove();
  }
});

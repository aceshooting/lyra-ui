import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-tree.js';
import type { LyraTree, LyraTreeNodeData } from '../../lr-tree.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';

type PointerPoint = readonly [x: number, y: number];

const data: readonly LyraTreeNodeData[] = [
  { id: 'a', label: 'Alpha', children: [{ id: 'a1', label: 'Nested' }] },
  { id: 'b', label: 'Bravo' },
  { id: 'c', label: 'Charlie' },
];

function part(owner: HTMLElement, name: string): HTMLElement {
  return owner.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;
}

function point(element: HTMLElement, fraction = 0.5): PointerPoint {
  const rect = element.getBoundingClientRect();
  return [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height * fraction)];
}

function pointer(
  target: EventTarget,
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  [clientX, clientY]: PointerPoint,
  pointerType: 'mouse' | 'touch' = 'mouse',
): void {
  target.dispatchEvent(new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
    isPrimary: true,
    pointerId: 37,
    pointerType,
    clientX,
    clientY,
    button: 0,
    buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1,
  }));
}

function requests(tree: LyraTree): { targetNodeId: string; position: string }[] {
  const results: { targetNodeId: string; position: string }[] = [];
  tree.addEventListener('lr-pointer-reorder', event => {
    results.push((event as CustomEvent<{ targetNodeId: string; position: string }>).detail);
  });
  return results;
}

function visibleIndicator(tree: LyraTree): HTMLElement | null {
  return tree.shadowRoot!.querySelector<HTMLElement>('[part="drop-indicator"]:not([hidden])');
}

function roots(tree: LyraTree): LyraTreeItem[] {
  return [...tree.querySelectorAll<LyraTreeItem>(':scope > lr-tree-item')];
}

function drag(from: HTMLElement, to: PointerPoint, pointerType: 'mouse' | 'touch' = 'mouse'): void {
  pointer(from, 'pointerdown', point(from), pointerType);
  pointer(window, 'pointermove', to, pointerType);
}

describe('pointer reorder gesture edges', () => {
  it('ignores a second pointer and cancels only when the tree loses capture', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree pointer-reorderable label="Outline" .data=${data}></lr-tree>`);
    const [first, , last] = roots(tree);
    const row = part(first!, 'row');
    const target = point(part(last!, 'row'), 0.75);
    const emitted = requests(tree);
    const dispatch = (type: string, receiver: EventTarget, pointerId: number) => receiver.dispatchEvent(new PointerEvent(type, {
      pointerId, bubbles: true, composed: true, cancelable: true, clientX: target[0], clientY: target[1],
    }));

    pointer(row, 'pointerdown', point(row));
    pointer(window, 'pointermove', point(row));
    expect(Boolean(visibleIndicator(tree))).to.equal(false);
    dispatch('pointermove', window, 38);
    expect(Boolean(visibleIndicator(tree))).to.equal(false);
    pointer(window, 'pointermove', target);
    expect(Boolean(visibleIndicator(tree))).to.equal(true);

    dispatch('pointerup', window, 38);
    dispatch('lostpointercapture', row, 37);
    expect(Boolean(visibleIndicator(tree))).to.equal(true);
    expect(emitted).to.have.length(0);

    dispatch('lostpointercapture', tree, 37);
    expect(Boolean(visibleIndicator(tree))).to.equal(false);
    pointer(window, 'pointerup', target);
    expect(emitted).to.have.length(0);

    drag(row, target);
    pointer(window, 'pointerup', target);
    expect(emitted.map(result => result.targetNodeId)).to.deep.equal(['c']);
  });

  it('clears the painted target over a nested tree or outside the outline', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <lr-tree pointer-reorderable label="Outer outline">
          <lr-tree-item>Source</lr-tree-item>
          <lr-tree-item>Target</lr-tree-item>
          <lr-tree-item>
            <lr-tree label="Inner outline">
              <lr-tree-item id="inner">Inner</lr-tree-item>
            </lr-tree>
          </lr-tree-item>
        </lr-tree>
        <button type="button">Outside</button>
      </div>
    `);
    const tree = wrapper.querySelector<LyraTree>('lr-tree')!;
    await tree.updateComplete;
    const [source, target] = roots(tree);
    const inner = wrapper.querySelector<LyraTreeItem>('[id="inner"]')!;
    await inner.updateComplete;
    const valid = point(part(target!, 'row'), 0.75);
    const inNestedTree = point(part(inner, 'row'));
    const outside = point(wrapper.querySelector('button')!);
    const emitted = requests(tree);

    drag(part(source!, 'row'), valid);
    expect(Boolean(visibleIndicator(tree))).to.equal(true);
    pointer(window, 'pointermove', inNestedTree);
    expect(Boolean(visibleIndicator(tree))).to.equal(false);
    pointer(window, 'pointermove', valid);
    expect(Boolean(visibleIndicator(tree))).to.equal(true);
    pointer(window, 'pointermove', outside);
    expect(Boolean(visibleIndicator(tree))).to.equal(false);
    pointer(window, 'pointerup', outside);
    expect(emitted).to.have.length(0);
  });

  it('suppresses native selection only for the active row and cancels reorder when the window blurs', async () => {
    const tree = await fixture<LyraTree>(html`
      <lr-tree pointer-reorderable label="Outline">
        <lr-tree-item>Alpha <button type="button">Action</button></lr-tree-item>
        <lr-tree-item>Bravo</lr-tree-item>
      </lr-tree>
    `);
    const [first, second] = roots(tree);
    const row = part(first!, 'row');
    const target = point(part(second!, 'row'), 0.75);
    const action = first!.querySelector('button')!;
    const emitted = requests(tree);
    const permitted = (element: HTMLElement, type: string) =>
      element.dispatchEvent(new Event(type, { bubbles: true, composed: true, cancelable: true }));

    drag(row, target);
    expect(Boolean(visibleIndicator(tree))).to.equal(true);
    expect(permitted(row, 'selectstart')).to.equal(false);
    expect(permitted(row, 'dragstart')).to.equal(false);
    expect(permitted(action, 'dragstart')).to.equal(true);
    window.dispatchEvent(new Event('blur'));

    expect(Boolean(visibleIndicator(tree))).to.equal(false);
    expect(permitted(row, 'selectstart')).to.equal(true);
    pointer(window, 'pointerup', target);
    expect(emitted.length).to.equal(0);

    drag(row, target);
    pointer(window, 'pointerup', target);
    expect(emitted.map(result => result.targetNodeId)).to.deep.equal([second!.nodeId]);
  });

  it('scrolls the nearest viewport at a stationary edge and follows the row that moves under the pointer', async () => {
    const rows = Array.from({ length: 20 }, (_, index) => ({
      id: `row-${index}`, label: `Outline row ${index}`,
    }));
    const scroller = await fixture<HTMLElement>(html`
      <div style="block-size: 132px; inline-size: 320px; overflow-y: auto">
        <lr-tree pointer-reorderable label="Scrollable outline" .data=${rows}></lr-tree>
      </div>
    `);
    const tree = scroller.querySelector<LyraTree>('lr-tree')!;
    await tree.updateComplete;
    const items = roots(tree);
    const emitted = requests(tree);
    const bounds = scroller.getBoundingClientRect();
    const edge: PointerPoint = [Math.round(bounds.left + bounds.width / 2), Math.round(bounds.bottom - 10)];
    drag(part(items[0]!, 'row'), edge);
    try {
      await waitUntil(() => scroller.scrollTop >= 88, 'scroll more than two rows without another pointermove');
      const target = items.find(item => {
        const row = part(item, 'row').getBoundingClientRect();
        return edge[1] >= row.top && edge[1] < row.bottom;
      })!;
      expect(target.nodeId).not.to.equal('row-2');
      const row = part(target, 'row').getBoundingClientRect();
      const position = edge[1] < row.top + row.height / 2 ? 'before' : 'after';
      expect(visibleIndicator(tree)?.getBoundingClientRect().top).to.be.closeTo(position === 'before' ? row.top : row.bottom, 1);
      pointer(window, 'pointerup', edge);
      expect(emitted.map(result => [result.targetNodeId, result.position])).to.deep.equal([[target.nodeId, position]]);
      const settled = scroller.scrollTop;
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      expect(scroller.scrollTop).to.equal(settled);
    } finally {
      pointer(window, 'pointercancel', edge);
    }
  });

  it('reserves touch dragging for the grip and clears the indicator on pointercancel', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree pointer-reorderable label="Outline" .data=${data}></lr-tree>`);
    const [first, , last] = roots(tree);
    const row = part(first!, 'row');
    const grip = part(first!, 'reorder-handle');
    const toward = point(part(last!, 'row'), 0.75);
    const emitted = requests(tree);
    expect(getComputedStyle(row).touchAction).to.equal('auto');
    expect(Boolean(grip), 'touch grip is rendered in pointer mode').to.equal(true);
    expect(getComputedStyle(grip).touchAction).to.equal('none');

    drag(part(first!, 'label'), toward, 'touch');
    expect(Boolean(visibleIndicator(tree))).to.equal(false);
    pointer(window, 'pointerup', toward, 'touch');
    expect(emitted.length).to.equal(0);

    drag(grip, toward, 'touch');
    expect(Boolean(visibleIndicator(tree))).to.equal(true);
    pointer(window, 'pointercancel', toward, 'touch');
    expect(Boolean(visibleIndicator(tree))).to.equal(false);
    pointer(window, 'pointerup', toward, 'touch');
    expect(emitted.length).to.equal(0);

    drag(grip, toward, 'touch');
    pointer(window, 'pointerup', toward, 'touch');
    expect(emitted.map(result => result.targetNodeId)).to.deep.equal(['c']);
  });

  it('keeps slotted buttons and branch disclosures independent of row dragging', async () => {
    const tree = await fixture<LyraTree>(html`
      <lr-tree pointer-reorderable label="Outline">
        <lr-tree-item id="a">
          Alpha <button type="button">Action</button>
          <lr-tree-item id="a1" label="Nested"></lr-tree-item>
        </lr-tree-item>
        <lr-tree-item id="b" label="Bravo"></lr-tree-item>
        <lr-tree-item id="c" label="Charlie"></lr-tree-item>
      </lr-tree>
    `);
    const [first, , last] = roots(tree);
    const action = first!.querySelector('button')!;
    const toward = point(part(last!, 'row'), 0.75);
    const emitted = requests(tree);
    let clicks = 0;
    action.addEventListener('click', () => clicks++);
    drag(action, toward);
    expect(Boolean(visibleIndicator(tree))).to.equal(false);
    pointer(window, 'pointerup', toward);

    const toggle = part(first!, 'toggle');
    const capture = toggle.setPointerCapture;
    toggle.setPointerCapture = () => {}; // The synthetic pointer has no native capture state.
    try {
      drag(toggle, toward);
      expect(Boolean(visibleIndicator(tree))).to.equal(false);
    } finally {
      pointer(toggle, 'pointerup', toward);
      toggle.setPointerCapture = capture;
    }
    expect(emitted.length).to.equal(0);
    action.click();
    expect(clicks).to.equal(1);
    expect(tree.selectedItems.length).to.equal(0);

    drag(part(first!, 'row'), toward);
    pointer(window, 'pointerup', toward);
    expect(emitted.map(result => result.targetNodeId)).to.deep.equal([last!.nodeId]);
  });

  it('excludes descendants of inert or disabled parents and accepts them after the parent is enabled', async () => {
    const tree = await fixture<LyraTree>(html`
      <lr-tree pointer-reorderable allow-cross-parent-reorder label="Outline">
        <lr-tree-item id="a" label="Folder" expanded>
          <lr-tree-item id="a1" label="Nested"></lr-tree-item>
        </lr-tree-item>
        <lr-tree-item id="b" label="Bravo"></lr-tree-item>
        <lr-tree-item id="c" label="Charlie"></lr-tree-item>
      </lr-tree>
    `);
    const [folder, , last] = roots(tree);
    const child = folder!.childItems()[0]!;
    await child.updateComplete;
    expect(part(child, 'row').getBoundingClientRect().height).to.be.greaterThan(0);
    const from = part(child, 'row');
    const toward = point(part(last!, 'row'), 0.75);
    const emitted = requests(tree);
    folder!.inert = true;
    drag(from, toward);
    pointer(window, 'pointerup', toward);
    expect(emitted.length).to.equal(0);
    folder!.inert = false;

    // Disabling normally folds the branch on its next update. While the child is still visible,
    // pointer validation must already reject the disabled parent.
    folder!.disabled = true;
    drag(from, toward);
    pointer(window, 'pointerup', toward);
    expect(emitted.length).to.equal(0);
    folder!.disabled = false;

    drag(from, toward);
    pointer(window, 'pointerup', toward);
    expect(emitted.map(result => result.targetNodeId)).to.deep.equal([last!.nodeId]);
  });

  it('rejects throwing, truthy nonboolean, and asynchronous canDrop results', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree pointer-reorderable label="Outline" .data=${data}></lr-tree>`);
    const [first, , last] = roots(tree);
    const emitted = requests(tree);
    const toward = point(part(last!, 'row'), 0.75);
    for (const result of [() => { throw new Error('Policy failed'); }, () => 'yes', () => Promise.resolve(true)]) {
      let checks = 0;
      Reflect.set(tree, 'canDrop', () => { checks++; return result(); });
      drag(part(first!, 'row'), toward);
      expect(Boolean(visibleIndicator(tree))).to.equal(false);
      pointer(window, 'pointerup', toward);
      expect(checks).to.be.greaterThan(0);
      expect(emitted.length).to.equal(0);
    }
  });

  it('rejects release on an identical-looking replacement for the painted target row', async () => {
    const tree = await fixture<LyraTree>(html`
      <lr-tree pointer-reorderable label="Outline">
        <lr-tree-item id="a" label="Alpha"></lr-tree-item>
        <lr-tree-item id="b" label="Bravo"></lr-tree-item>
        <lr-tree-item id="c" label="Charlie"></lr-tree-item>
      </lr-tree>
    `);
    const [first, , last] = roots(tree);
    const emitted = requests(tree);
    const toward = point(part(last!, 'row'), 0.75);
    const replacement = document.createElement('lr-tree-item') as LyraTreeItem;
    replacement.id = last!.id;
    replacement.label = last!.label;
    drag(part(first!, 'row'), toward);
    try {
      expect(Boolean(visibleIndicator(tree))).to.equal(true);
      last!.replaceWith(replacement);
      await replacement.updateComplete;
      await tree.updateComplete;
      expect(point(part(replacement, 'row'), 0.75)).to.deep.equal(toward);
      pointer(window, 'pointerup', toward);
      expect(emitted.length).to.equal(0);
      expect(Boolean(visibleIndicator(tree))).to.equal(false);
      drag(part(first!, 'row'), toward);
      pointer(window, 'pointerup', toward);
      expect(emitted.map(result => result.targetNodeId)).to.deep.equal([replacement.nodeId]);
    } finally {
      pointer(window, 'pointercancel', toward);
    }
  });

  it('rejects a pending request after a data refresh even when the dragged row is reused', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree pointer-reorderable label="Outline" .data=${data}></lr-tree>`);
    const [first, , last] = roots(tree);
    const emitted = requests(tree);
    const toward = point(part(last!, 'row'), 0.75);
    drag(part(first!, 'row'), toward);
    expect(Boolean(visibleIndicator(tree))).to.equal(true);
    tree.data = data.map(node => ({ ...node, label: `${node.label} refreshed` }));
    await tree.updateComplete;
    expect(roots(tree)[0] === first).to.equal(true);
    pointer(window, 'pointerup', toward);
    expect(emitted.length).to.equal(0);
    expect(Boolean(visibleIndicator(tree))).to.equal(false);
    drag(part(first!, 'row'), toward);
    pointer(window, 'pointerup', toward);
    expect(emitted.map(result => result.targetNodeId)).to.deep.equal(['c']);
  });

  it('keeps the visual selection checkbox independent of pointer reordering', async () => {
    const tree = await fixture<LyraTree>(html`
      <lr-tree pointer-reorderable selection="multiple" label="Outline" .data=${data}></lr-tree>
    `);
    const [, middle, last] = roots(tree);
    const checkbox = part(middle!, 'checkbox__control');
    const toward = point(part(last!, 'row'), 0.75);
    const emitted = requests(tree);

    drag(checkbox, toward);
    expect(Boolean(visibleIndicator(tree))).to.equal(false);
    pointer(window, 'pointerup', toward);
    expect(emitted.length).to.equal(0);

    checkbox.click();
    await tree.updateComplete;
    expect(tree.selectedItems.map(item => item.nodeId)).to.deep.equal(['b']);
    drag(part(middle!, 'row'), toward);
    pointer(window, 'pointerup', toward);
    expect(emitted.map(result => result.targetNodeId)).to.deep.equal(['c']);
  });

  for (const role of ['source', 'target'] as const) {
    it(`rejects a painted request after the ${role} row receives a new item object`, async () => {
      const tree = await fixture<LyraTree>(html`
        <lr-tree pointer-reorderable label="Outline" .data=${data}></lr-tree>
      `);
      const [first, , last] = roots(tree);
      const installed = tree.data;
      const changed = role === 'source' ? first! : last!;
      const previousPart = part(changed, 'row');
      const previousItem = changed.item!;
      const revisedItem = { ...previousItem };
      const toward = point(part(last!, 'row'), 0.75);
      const emitted = requests(tree);

      drag(part(first!, 'row'), toward);
      try {
        expect(Boolean(visibleIndicator(tree))).to.equal(true);
        changed.item = revisedItem;
        await changed.updateComplete;
        expect(tree.data === installed).to.equal(true);
        expect(changed.item === revisedItem && changed.item !== previousItem).to.equal(true);
        expect(part(changed, 'row') === previousPart).to.equal(true);
        expect(changed.nodeId).to.equal(previousItem.id);
        pointer(window, 'pointerup', toward);
        expect(emitted.length).to.equal(0);
        expect(Boolean(visibleIndicator(tree))).to.equal(false);

        drag(part(first!, 'row'), toward);
        pointer(window, 'pointerup', toward);
        expect(emitted.map(result => result.targetNodeId)).to.deep.equal(['c']);
      } finally {
        pointer(window, 'pointercancel', toward);
      }
    });
  }

  it('rejects release when the source becomes visibility:hidden without losing its layout', async () => {
    const tree = await fixture<LyraTree>(html`
      <lr-tree pointer-reorderable label="Outline" .data=${data}></lr-tree>
    `);
    const [first, , last] = roots(tree);
    const source = part(first!, 'row');
    const toward = point(part(last!, 'row'), 0.75);
    const emitted = requests(tree);

    drag(source, toward);
    try {
      expect(Boolean(visibleIndicator(tree))).to.equal(true);
      const originalHeight = source.getBoundingClientRect().height;
      first!.style.visibility = 'hidden';
      expect(getComputedStyle(source).visibility).to.equal('hidden');
      expect(source.getBoundingClientRect().height).to.equal(originalHeight);
      pointer(window, 'pointerup', toward);
      expect(emitted.length).to.equal(0);
      expect(Boolean(visibleIndicator(tree))).to.equal(false);

      first!.style.removeProperty('visibility');
      drag(source, toward);
      pointer(window, 'pointerup', toward);
      expect(emitted.map(result => result.targetNodeId)).to.deep.equal(['c']);
    } finally {
      first!.style.removeProperty('visibility');
      pointer(window, 'pointercancel', toward);
    }
  });

  it('ignores and handles a rejected promise returned from canDrop', async () => {
    const tree = await fixture<LyraTree>(html`
      <lr-tree pointer-reorderable label="Outline" .data=${data}></lr-tree>
    `);
    const [first, , last] = roots(tree);
    const toward = point(part(last!, 'row'), 0.75);
    const emitted = requests(tree);
    const rejection = new Error('Asynchronous drop policy rejected');
    let checks = 0;
    let unhandled = 0;
    const onUnhandled = (event: PromiseRejectionEvent): void => {
      if (event.reason !== rejection) return;
      unhandled++;
      event.preventDefault();
    };
    window.addEventListener('unhandledrejection', onUnhandled);
    try {
      Reflect.set(tree, 'canDrop', () => {
        checks++;
        return Promise.reject(rejection);
      });
      drag(part(first!, 'row'), toward);
      expect(Boolean(visibleIndicator(tree))).to.equal(false);
      pointer(window, 'pointerup', toward);
      expect(checks).to.be.greaterThan(0);
      // wait-reason: let the browser report any unhandled promise rejection after microtasks drain.
      await new Promise<void>(resolve => setTimeout(resolve, 20));
      expect(emitted.length).to.equal(0);
      expect(unhandled).to.equal(0);
    } finally {
      pointer(window, 'pointercancel', toward);
      window.removeEventListener('unhandledrejection', onUnhandled);
    }
  });

  it('announces a pointer move only after the host applies its exact requested order', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree pointer-reorderable label="Outline" .data=${data}></lr-tree>`);
    const region = tree.shadowRoot!.querySelector('lr-live-region')!;
    const liveText = (): string => region.shadowRoot!.querySelector('[part="region"]')?.textContent?.trim() ?? '';
    const move = (): void => {
      const rows = roots(tree);
      const destination = point(part(rows[2]!, 'row'), 0.75);
      drag(part(rows[0]!, 'row'), destination);
      pointer(window, 'pointerup', destination);
    };
    const emitted = requests(tree);
    move();
    expect(emitted.length).to.equal(1);
    tree.label = 'Updated outline';
    await tree.updateComplete;
    expect(liveText()).to.equal('');
    // The source remains at index zero, but the host applied another order.
    tree.data = [data[0]!, data[2]!, data[1]!];
    await tree.updateComplete;
    tree.data = [data[1]!, data[2]!, data[0]!];
    await tree.updateComplete;
    expect(liveText()).to.equal('');
    tree.data = data;
    await tree.updateComplete;
    move();
    tree.data = [data[1]!, data[2]!, data[0]!];
    await tree.updateComplete;
    await waitUntil(() => liveText().includes('Alpha'), 'announce confirmed pointer move');
  });

  it('confirms a cross-parent reorder only while the original anchor remains available', async () => {
    const moved = { id: 'moved', label: 'Draft' };
    const anchor = { id: 'anchor', label: 'Published' };
    const left = { id: 'left', label: 'Work in progress', expanded: true, children: [moved] };
    const right = { id: 'right', label: 'Archive', expanded: true, children: [anchor] };
    const original = [left, right];
    const accepted = [{ ...left, children: [] }, { ...right, children: [anchor, moved] }];
    const tree = await fixture<LyraTree>(html`
      <lr-tree pointer-reorderable allow-cross-parent-reorder label="Outline" .data=${original}
        .strings=${{ treeNodeMoved: 'Moved {label} to {index} of {total}' }}></lr-tree>
    `);
    const region = tree.shadowRoot!.querySelector('lr-live-region')!;
    const announcement = () => region.shadowRoot!.querySelector('[part="region"]')?.textContent?.trim() ?? '';
    const emitted = requests(tree);
    tree.canDrop = detail => detail.position === 'after';
    const move = async () => {
      const [source, target] = roots(tree);
      source!.expand();
      target!.expand();
      await tree.updateComplete;
      await waitUntil(() => source!.childItems().length === 1 && target!.childItems().length === 1);
      const child = source!.childItems()[0]!;
      const destination = point(part(target!.childItems()[0]!, 'row'), 0.75);
      const row = part(child, 'row');
      const start = point(row);
      pointer(row, 'pointerdown', start);
      pointer(window, 'pointerup', start);
      expect(Boolean(visibleIndicator(tree))).to.equal(false);

      drag(row, destination);
      const modifier = new KeyboardEvent('keydown', { key: 'Shift', cancelable: true });
      window.dispatchEvent(modifier);
      expect(modifier.defaultPrevented).to.equal(false);
      expect(Boolean(visibleIndicator(tree))).to.equal(true);
      pointer(window, 'pointerup', destination);
    };

    await move();
    expect(emitted).to.deep.equal([{
      nodeId: 'moved', targetNodeId: 'anchor', fromParentNodeId: 'left', toParentNodeId: 'right',
      fromIndex: 0, toIndex: 1, position: 'after',
    }]);
    tree.data = [left, { ...right, children: [] }];
    await tree.updateComplete;
    tree.data = accepted;
    await tree.updateComplete;
    expect(announcement()).to.equal('');

    tree.data = original;
    await tree.updateComplete;
    await move();
    tree.data = accepted;
    await tree.updateComplete;
    await waitUntil(() => announcement() === 'Moved Draft to 2 of 2');
    expect(roots(tree)[1]!.childItems().map(item => item.nodeId)).to.deep.equal(['anchor', 'moved']);
  });

  it('announces an accepted move to the position before its anchor', async () => {
    const [a, b, c] = ['Alpha', 'Bravo', 'Charlie'].map(label => ({ id: label, label }));
    const tree = await fixture<LyraTree>(html`<lr-tree pointer-reorderable label="Outline" .data=${[a!, b!, c!]}
      .strings=${{ treeNodeMoved: 'Moved {label} to {index} of {total}' }}></lr-tree>`);
    const emitted = requests(tree);
    const destination = point(part(roots(tree)[0]!, 'row'), 0.25);
    drag(part(roots(tree)[2]!, 'row'), destination);
    pointer(window, 'pointerup', destination);
    expect(emitted.map(detail => [detail.targetNodeId, detail.position])).to.deep.equal([['Alpha', 'before']]);
    tree.data = [c!, a!, b!];
    await tree.updateComplete;
    const region = tree.shadowRoot!.querySelector('lr-live-region')!;
    await waitUntil(() => region.shadowRoot!.querySelector('[part="region"]')?.textContent?.trim() === 'Moved Charlie to 1 of 3');
  });

  it('aligns the insertion line to RTL indentation and rejects label content outside its row', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree pointer-reorderable dir="rtl" label="Outline">
      <lr-tree-item label="First"></lr-tree-item>
      <lr-tree-item label="Middle"></lr-tree-item>
      <lr-tree-item>Last <span style="position:fixed; left:20px; bottom:10px">Preview</span></lr-tree-item>
    </lr-tree>`);
    const [first, , last] = roots(tree);
    const targetRow = part(last!, 'row');
    const toward = point(targetRow, 0.75);
    const emitted = requests(tree);
    drag(part(first!, 'row'), toward);
    const indicator = visibleIndicator(tree)!.getBoundingClientRect();
    const bounds = targetRow.getBoundingClientRect();
    const indent = parseFloat(getComputedStyle(targetRow).paddingInlineStart);
    expect(indicator.left).to.be.closeTo(bounds.left, 1);
    expect(indicator.right).to.be.closeTo(bounds.right - indent, 1);
    const outside = point(last!.querySelector('span')!);
    expect(outside[1]).to.be.greaterThan(bounds.bottom);
    pointer(window, 'pointermove', outside);
    expect(Boolean(visibleIndicator(tree))).to.equal(false);
    pointer(window, 'pointerup', outside);
    expect(emitted.length).to.equal(0);
  });

  it('scrolls the native tree viewport when its base part owns the overflow', async () => {
    const rows = Array.from({ length: 20 }, (_, index) => ({ id: String(index), label: `Row ${index}` }));
    const tree = await fixture<LyraTree>(html`<lr-tree pointer-reorderable label="Outline" .data=${rows}></lr-tree>`);
    const base = part(tree, 'tree');
    base.style.maxHeight = '132px';
    base.style.overflowY = 'auto';
    const bounds = base.getBoundingClientRect();
    const edge: PointerPoint = [Math.round(bounds.left + bounds.width / 2), Math.round(bounds.bottom - 8)];
    drag(part(roots(tree)[0]!, 'row'), edge);
    try {
      await waitUntil(() => base.scrollTop >= 44, 'scroll under the stationary pointer');
    } finally {
      pointer(window, 'pointercancel', edge);
    }
  });

  it('autoscrolls only while the pointer is inside both the tree column and the scrolling viewport', async () => {
    const rows = Array.from({ length: 20 }, (_, index) => ({ id: `row-${index}`, label: `Row ${index}` }));
    const scroller = await fixture<HTMLElement>(html`
      <div style="block-size: 132px; inline-size: 480px; overflow-y: auto">
        <lr-tree pointer-reorderable label="Narrow outline" style="inline-size: 240px" .data=${rows}></lr-tree>
      </div>
    `);
    const tree = scroller.querySelector<LyraTree>('lr-tree')!;
    await tree.updateComplete;
    const bounds = scroller.getBoundingClientRect();
    const treeBounds = tree.getBoundingClientRect();
    const frames = async (): Promise<void> => {
      for (let i = 0; i < 3; i++) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    };
    const insideTree = Math.round(treeBounds.left + treeBounds.width / 2);
    // Beside the tree, in the scroller's edge band.
    const beside: PointerPoint = [Math.round(treeBounds.right + 40), Math.round(bounds.bottom - 10)];
    // Below the scroller's visible box, within the tree's column.
    const below: PointerPoint = [insideTree, Math.round(bounds.bottom + 20)];
    drag(part(roots(tree)[0]!, 'row'), beside);
    try {
      await frames();
      expect(scroller.scrollTop, 'scrolled from outside the tree column').to.equal(0);
      pointer(window, 'pointermove', below);
      await frames();
      expect(scroller.scrollTop, 'scrolled from below the visible viewport').to.equal(0);
      pointer(window, 'pointermove', [insideTree, Math.round(bounds.bottom - 10)]);
      await waitUntil(() => scroller.scrollTop > 0, 'the same gesture scrolls once inside the edge band');
    } finally {
      pointer(window, 'pointercancel', below);
    }
  });

  it('installs click suppression only on pointer release and clears it on mode toggle or adoption', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree pointer-reorderable label="Outline" .data=${data}></lr-tree>`);
    const [first, , last] = roots(tree);
    const row = part(first!, 'row');
    const target = point(part(last!, 'row'), 0.75);
    const probeClick = (): boolean => {
      let received = false;
      const onClick = (): void => { received = true; };
      row.addEventListener('click', onClick, { once: true });
      row.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, detail: 1 }));
      row.removeEventListener('click', onClick);
      return received;
    };

    // Escape cancel does not leave stale click suppression behind.
    drag(row, target);
    expect(Boolean(visibleIndicator(tree))).to.equal(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
    expect(Boolean(visibleIndicator(tree))).to.equal(false);
    expect(probeClick(), 'Escape cancel must not suppress the next click').to.equal(true);

    // Window blur cancel does not leave stale click suppression behind.
    drag(row, target);
    window.dispatchEvent(new Event('blur'));
    expect(probeClick(), 'blur cancel must not suppress the next click').to.equal(true);

    // Disabling pointerReorderable mid-drag cancels without leaving stale click suppression.
    drag(row, target);
    tree.pointerReorderable = false;
    await tree.updateComplete;
    expect(probeClick(), 'mode toggle cancel must not suppress the next click').to.equal(true);

    // Pointer release after dragging suppresses the follow-up click, and mode toggle clears it if unused.
    tree.pointerReorderable = true;
    await tree.updateComplete;
    drag(row, target);
    pointer(window, 'pointerup', target);
    expect(probeClick(), 'pointer release after drag suppresses the trailing click').to.equal(false);
    expect(probeClick(), 'suppression clears after consuming the trailing click').to.equal(true);

    drag(row, target);
    pointer(window, 'pointerup', target);
    tree.pointerReorderable = false;
    await tree.updateComplete;
    expect(probeClick(), 'disabling pointerReorderable clears pending click suppression').to.equal(true);

    // Document adoption clears active gestures and pending click suppression.
    tree.pointerReorderable = true;
    await tree.updateComplete;
    drag(row, target);
    pointer(window, 'pointerup', target);
    const foreign = document.implementation.createHTMLDocument('foreign');
    foreign.adoptNode(tree);
    expect(probeClick(), 'document adoption clears pending click suppression').to.equal(true);
  });
});

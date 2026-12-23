import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import '../../lr-tree.js';
import type { LyraTree } from '../../lr-tree.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';
import { twoFrames } from '../../../../test/frames.js';

it('reads computed animation style once per expanded branch', async () => {
  const tree = await fixture<LyraTree>(html`
    <lr-tree label="Motion" data-lr-motion="system" style="--show-duration: 20ms">
      <lr-tree-item label="First"><lr-tree-item label="Child"></lr-tree-item></lr-tree-item>
      <lr-tree-item label="Second"><lr-tree-item label="Child"></lr-tree-item></lr-tree-item>
    </lr-tree>
  `);
  const branches = [...tree.children] as LyraTreeItem[];
  await Promise.all(branches.map(branch => branch.updateComplete));
  const reads = [0, 0];
  const original = window.getComputedStyle;
  window.getComputedStyle = (target, pseudo) => {
    const index = branches.findIndex(branch =>
      target === branch || target === branch.shadowRoot!.querySelector('[part="children"]'));
    const computed = original.call(window, target, pseudo);
    if (index < 0) return computed;
    let counted = false;
    const countMotionRead = () => {
      if (counted) return;
      counted = true;
      reads[index] = reads[index]! + 1;
    };
    return new Proxy(computed, {
      get(style, key) {
        if (key === 'animationName') countMotionRead();
        if (key === 'getPropertyValue') return (property: string) => {
          if (property === '--show-duration') countMotionRead();
          return style.getPropertyValue(property);
        };
        return Reflect.get(style, key, style);
      },
    });
  };
  try {
    const after = Promise.all(branches.map(branch => oneEvent(branch, 'lr-after-expand')));
    await tree.expandAll();
    await after;
    expect(reads).to.deep.equal([1, 1]);
  } finally {
    window.getComputedStyle = original;
  }
});

it('preserves separately styled sibling completion deadlines during bulk expansion', async () => {
  const tree = await fixture<LyraTree>(html`<lr-tree label="Motion" data-lr-motion="system">
    <lr-tree-item label="Fast" style="--show-duration:19ms"><lr-tree-item label="Child"></lr-tree-item></lr-tree-item>
    <lr-tree-item label="Slow" style="--show-duration:73ms"><lr-tree-item label="Child"></lr-tree-item></lr-tree-item>
  </lr-tree>`);
  await twoFrames();
  const roots = [...tree.children] as LyraTreeItem[];
  const originalTimeout = window.setTimeout;
  const originalClear = window.clearTimeout;
  const originalMedia = window.matchMedia;
  const callbacks: Array<{delay:number;finish:VoidFunction}> = [];
  const completed: string[] = [];
  roots.forEach(node => node.addEventListener('lr-after-expand',event=>{
    if (event.target === node) completed.push(node.label);
  }));
  window.matchMedia = ((query:string) => query === '(prefers-reduced-motion: reduce)'
    ? {matches:false,media:query} as MediaQueryList : originalMedia.call(window,query)) as typeof window.matchMedia;
  window.setTimeout = ((handler:TimerHandler,delay?:number,...args:unknown[])=>{
    if (typeof handler === 'function' && (delay === 19 || delay === 73)) {
      callbacks.push({delay,finish:handler as VoidFunction});return -callbacks.length;
    }
    return Reflect.apply(originalTimeout, window, [handler,delay,...args]) as number;
  }) as typeof window.setTimeout;
  window.clearTimeout = ((handle?:number)=>{if (handle === undefined || handle >= 0) originalClear.call(window,handle);}) as typeof window.clearTimeout;
  try {
    await tree.expandAll();
    await Promise.resolve();
    expect(callbacks.map(entry=>entry.delay)).to.deep.equal([19,73]);
    callbacks[0]!.finish(); expect(completed).to.deep.equal(['Fast']);
    callbacks[1]!.finish(); expect(completed).to.deep.equal(['Fast','Slow']);
  } finally {
    tree.remove();
    window.setTimeout = originalTimeout;window.clearTimeout=originalClear;window.matchMedia=originalMedia;
  }
});

it('hoists matchMedia across branches during collapseAll()', async () => {
  const tree = await fixture<LyraTree>(html`
    <lr-tree label="Motion" data-lr-motion="system">
      <lr-tree-item label="One" expanded><lr-tree-item label="One A"></lr-tree-item></lr-tree-item>
      <lr-tree-item label="Two" expanded><lr-tree-item label="Two A"></lr-tree-item></lr-tree-item>
      <lr-tree-item label="Three" expanded><lr-tree-item label="Three A"></lr-tree-item></lr-tree-item>
      <lr-tree-item label="Four" expanded><lr-tree-item label="Four A"></lr-tree-item></lr-tree-item>
    </lr-tree>
  `);
  await tree.updateComplete;
  let mediaQueries = 0;
  const originalMedia = window.matchMedia;
  window.matchMedia = ((query: string) => {
    if (query === '(prefers-reduced-motion: reduce)') {
      mediaQueries += 1;
      return { matches: true, media: query } as MediaQueryList;
    }
    return originalMedia.call(window, query);
  }) as typeof window.matchMedia;
  try {
    await tree.collapseAll();
    expect(mediaQueries).to.equal(1);
    const roots = [...tree.children] as LyraTreeItem[];
    expect(roots.every((item) => !item.expanded)).to.equal(true);
  } finally {
    window.matchMedia = originalMedia;
  }
});

it('settles expanded data trees in a single render cascade without allocating label observers or rewriting unchanged host attributes', async () => {
  const data = Array.from({ length: 4 }, (_, rootIndex) => ({
    id: `r-${rootIndex}`,
    label: `Root ${rootIndex}`,
    expanded: true,
    children: Array.from({ length: 3 }, (_, childIndex) => ({
      id: `r-${rootIndex}-c-${childIndex}`,
      label: `Child ${rootIndex}.${childIndex}`,
    })),
  }));
  const tree = await fixture<LyraTree>(html`<lr-tree label="Data" .data=${data}></lr-tree>`);
  await tree.updateComplete;
  const roots = [...tree.querySelectorAll<LyraTreeItem>(':scope > lr-tree-item')];
  expect(roots.length).to.equal(4);
  const firstChild = roots[0]!.shadowRoot!.querySelector<LyraTreeItem>('lr-tree-item')!;
  expect(firstChild.getAttribute('aria-level')).to.equal('2');
  expect(firstChild.getAttribute('aria-setsize')).to.equal('3');
  expect(firstChild.getAttribute('aria-posinset')).to.equal('1');
  expect(firstChild.getAttribute('aria-selected')).to.equal('false');
  expect((firstChild as unknown as { _labelTextObserver?: unknown })._labelTextObserver).to.equal(undefined);

  // Subsequent no-op update skips redundant host setAttribute calls.
  let setAttrCalls = 0;
  const originalSetAttr = firstChild.setAttribute.bind(firstChild);
  firstChild.setAttribute = ((name: string, value: string) => {
    setAttrCalls += 1;
    originalSetAttr(name, value);
  }) as typeof firstChild.setAttribute;
  firstChild.requestUpdate();
  await firstChild.updateComplete;
  expect(setAttrCalls).to.equal(0);
});

it('batches shadow-nested data branch style reads during bulk expandAll()', async () => {
  const data = Array.from({ length: 2 }, (_, rootIndex) => ({
    id: `r-${rootIndex}`,
    label: `Root ${rootIndex}`,
    children: Array.from({ length: 8 }, (_, branchIndex) => ({
      id: `r-${rootIndex}-b-${branchIndex}`,
      label: `Branch ${rootIndex}.${branchIndex}`,
      children: [{ id: `r-${rootIndex}-b-${branchIndex}-l`, label: 'Leaf' }],
    })),
  }));
  const tree = await fixture<LyraTree>(html`<lr-tree label="Nested" data-lr-motion="system" .data=${data}></lr-tree>`);
  await tree.updateComplete;
  const original = window.getComputedStyle;
  let shadowChildrenReads = 0;
  window.getComputedStyle = (target, pseudo) => {
    if (
      target instanceof Element &&
      target.getAttribute('part') === 'children' &&
      target.getRootNode() instanceof ShadowRoot &&
      ((target.getRootNode() as ShadowRoot).host.getRootNode() instanceof ShadowRoot)
    ) {
      shadowChildrenReads += 1;
    }
    return original.call(window, target, pseudo);
  };
  try {
    await tree.expandAll();
    expect(shadowChildrenReads, 'shadow-nested unstyled data branches share one cached read').to.be.at.most(1);
  } finally {
    window.getComputedStyle = original;
  }
});

import { expect, fixture, html } from '@open-wc/testing';
import { RovingTreeFocus } from './roving-tree-focus.js';

function press(target: Element, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

describe('RovingTreeFocus edges', () => {
  let host: HTMLDivElement;
  let tree: HTMLElement | null;
  let dir: 'ltr' | 'rtl';
  let roving: RovingTreeFocus;
  const control = (id: string) => host.querySelector<HTMLElement>('#' + id)!;

  beforeEach(async () => {
    host = await fixture<HTMLDivElement>(html`
      <div>
        <div id="tree">
          <div class="row"><button id="a1" part="x">a1</button><button id="a2" part="y">a2</button></div>
          <div class="row"><button id="b1" part="x" disabled>b1</button><button id="b2" part="y">b2</button></div>
          <div class="row"><button id="c1" part="x">c1</button></div>
        </div>
        <button id="outside">outside</button>
      </div>`);
    tree = host.querySelector<HTMLElement>('#tree');
    dir = 'ltr';
    roving = new RovingTreeFocus({ tree: () => tree, row: '.row', control: 'button', direction: () => dir });
    host.addEventListener('keydown', roving.onKeyDown);
    roving.sync();
  });

  it('keeps one tab stop, moves it on focus and clears it with no tree', () => {
    expect(control('a1').tabIndex).to.equal(0);
    expect(control('a2').tabIndex).to.equal(-1);
    roving.onFocusIn({ target: control('c1') } as unknown as FocusEvent);
    expect(control('c1').tabIndex).to.equal(0);
    expect(control('a1').tabIndex).to.equal(-1);
    roving.onFocusIn({ target: control('outside') } as unknown as FocusEvent);
    roving.onFocusIn({ target: null } as unknown as FocusEvent);
    expect(control('c1').tabIndex).to.equal(0);
    (control('c1') as HTMLButtonElement).disabled = true;
    roving.sync();
    expect(control('a1').tabIndex).to.equal(0);
    tree = null;
    roving.sync();
    roving.onFocusIn({ target: control('a1') } as unknown as FocusEvent);
    expect(press(control('a1'), 'ArrowDown').defaultPrevented).to.equal(false);
  });

  it('moves between rows preferring the same part, and clamps at the ends', () => {
    control('a2').focus();
    expect(press(control('a2'), 'ArrowDown').defaultPrevented).to.equal(true);
    expect(host.ownerDocument.activeElement === control('b2')).to.equal(true);
    press(control('b2'), 'ArrowDown');
    expect(host.ownerDocument.activeElement === control('c1')).to.equal(true);
    expect(press(control('c1'), 'ArrowDown').defaultPrevented).to.equal(true);
    expect(host.ownerDocument.activeElement === control('c1')).to.equal(true);
    press(control('c1'), 'ArrowUp');
    expect(host.ownerDocument.activeElement === control('b2')).to.equal(true);
    press(control('b2'), 'Home');
    expect(host.ownerDocument.activeElement === control('a1')).to.equal(true);
    press(control('a1'), 'End');
    expect(host.ownerDocument.activeElement === control('c1')).to.equal(true);
  });

  it('moves within a row, mirrored under RTL, and stops at the row edge', () => {
    control('a1').focus();
    press(control('a1'), 'ArrowRight');
    expect(host.ownerDocument.activeElement === control('a2')).to.equal(true);
    expect(press(control('a2'), 'ArrowRight').defaultPrevented).to.equal(false);
    dir = 'rtl';
    press(control('a2'), 'ArrowRight');
    expect(host.ownerDocument.activeElement === control('a1')).to.equal(true);
  });

  it('ignores handled events, outside targets and unavailable controls', () => {
    control('a1').focus();
    const handled = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
    handled.preventDefault();
    control('a1').dispatchEvent(handled);
    expect(host.ownerDocument.activeElement?.id).to.equal('a1');
    expect(press(control('outside'), 'ArrowDown').defaultPrevented).to.equal(false);
    expect(press(control('outside'), 'ArrowRight').defaultPrevented).to.equal(false);
    expect(press(control('b1'), 'ArrowDown').defaultPrevented).to.equal(false);
    expect(press(control('b1'), 'ArrowRight').defaultPrevented).to.equal(false);
    expect(press(control('a1'), 'ArrowDown', { ctrlKey: true }).defaultPrevented).to.equal(false);
    expect(press(control('a1'), 'x').defaultPrevented).to.equal(false);
  });

  it('rejects non-navigation keys before querying the DOM', () => {
    const root = tree!;
    let treeLookups = 0;
    const spied = new RovingTreeFocus({
      tree: () => {
        treeLookups += 1;
        return tree;
      },
      row: '.row',
      control: 'button',
      direction: () => dir,
    });
    const origQuery = root.querySelectorAll.bind(root);
    let treeQueries = 0;
    root.querySelectorAll = ((selector: string) => {
      treeQueries += 1;
      return origQuery(selector);
    }) as typeof root.querySelectorAll;
    try {
      control('a1').focus();
      for (const key of ['a', 'Enter', 'Space', 'Tab', 'Escape']) {
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        Object.defineProperty(event, 'target', { value: control('a1') });
        spied.onKeyDown(event);
      }
      expect(treeLookups).to.equal(0);
      expect(treeQueries).to.equal(0);
    } finally {
      root.querySelectorAll = origQuery;
    }
  });

  it('scopes ArrowLeft/ArrowRight to the current row without scanning the whole tree', () => {
    const root = tree!;
    const origQuery = root.querySelectorAll.bind(root);
    let treeQueries = 0;
    root.querySelectorAll = ((selector: string) => {
      treeQueries += 1;
      return origQuery(selector);
    }) as typeof root.querySelectorAll;
    try {
      control('a1').focus();
      const right = press(control('a1'), 'ArrowRight');
      expect(right.defaultPrevented).to.equal(true);
      expect(host.ownerDocument.activeElement?.id).to.equal('a2');
      const left = press(control('a2'), 'ArrowLeft');
      expect(left.defaultPrevented).to.equal(true);
      expect(host.ownerDocument.activeElement?.id).to.equal('a1');
      expect(treeQueries).to.equal(0);
    } finally {
      root.querySelectorAll = origQuery;
    }
  });

  it('avoids redundant tabindex mutations in sync() and short-circuits onFocusIn for the active stop', () => {
    const root = tree!;
    const mutations: MutationRecord[] = [];
    const observer = new MutationObserver((records) => mutations.push(...records));
    observer.observe(root, { attributes: true, attributeFilter: ['tabindex'], subtree: true });
    const origQuery = root.querySelectorAll.bind(root);
    let treeQueries = 0;
    root.querySelectorAll = ((selector: string) => {
      treeQueries += 1;
      return origQuery(selector);
    }) as typeof root.querySelectorAll;
    try {
      roving.sync();
      mutations.push(...observer.takeRecords());
      expect(mutations.length, 'no redundant tabindex writes on unchanged sync').to.equal(0);

      treeQueries = 0;
      roving.onFocusIn({ target: control('a1') } as unknown as FocusEvent);
      expect(treeQueries, 'focusing the existing stop does not rescan the tree').to.equal(0);
    } finally {
      observer.disconnect();
      root.querySelectorAll = origQuery;
    }
  });

  it('treats a row that is itself a control, and a control outside any row, as rows of their own', () => {
    tree!.innerHTML = `<button id="lone">lone</button>
      <div id="self" class="row" role="button" tabindex="-1">self <button id="inner">inner</button></div>`;
    host.removeEventListener('keydown', roving.onKeyDown);
    roving = new RovingTreeFocus({ tree: () => tree, row: '.row', control: 'button, [role="button"]', direction: () => dir });
    host.addEventListener('keydown', roving.onKeyDown);
    roving.sync();
    const focused = (): string | undefined => host.ownerDocument.activeElement?.id;
    control('lone').focus();
    press(control('lone'), 'ArrowRight');
    expect(focused()).to.equal('lone');
    press(control('lone'), 'ArrowDown');
    expect(focused()).to.equal('self');
    press(control('self'), 'ArrowRight');
    expect(focused()).to.equal('inner');
    press(control('inner'), 'ArrowLeft');
    expect(focused()).to.equal('self');
    press(control('self'), 'ArrowUp');
    expect(focused()).to.equal('lone');
  });
});

it('treats a control outside every row as a row of its own and leaves printable keys alone', async () => {
  const tree = await fixture<HTMLElement>(html`<div><button id="loose">Loose</button><div class="row"><button>Row</button></div></div>`);
  const roving = new RovingTreeFocus({ tree: () => tree, row: '.row', control: 'button', direction: () => 'ltr' });
  tree.addEventListener('keydown', roving.onKeyDown);
  const [loose, inRow] = [...tree.querySelectorAll('button')];
  expect([press(loose!, 'ArrowDown'), press(loose!, 'ArrowRight'), press(inRow!, 'a')].map((event) => event.defaultPrevented))
    .to.deep.equal([true, false, false]);
});

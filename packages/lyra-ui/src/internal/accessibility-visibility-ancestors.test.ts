import { expect, fixture, html } from '@open-wc/testing';
import { isAccessibilityVisible } from './accessibility-exposure.js';
import { accessibleTextRecordsMatter, bindAccessibleTextObserver, composedAccessibilityText } from './accessibility-visibility.js';

/** Counts `getComputedStyle()` calls per element while `run` executes. */
function styleReads(run: () => void): Map<Element, number> {
  const counts = new Map<Element, number>();
  const original = window.getComputedStyle;
  window.getComputedStyle = function (this: Window, element: Element, pseudo?: string | null) {
    counts.set(element, (counts.get(element) ?? 0) + 1);
    return original.call(window, element, pseudo);
  } as typeof window.getComputedStyle;
  try {
    run();
  } finally {
    window.getComputedStyle = original;
  }
  return counts;
}
/** WebKit reads every ancestor, see `ancestorsAreRendered()`. */
const readsEveryAncestor = CSS.supports('-webkit-backdrop-filter', 'none');
const total = (counts: Map<Element, number>): number => [...counts.values()].reduce((sum, count) => sum + count, 0);

/** The same walk without the rendered-ancestor shortcut. */
function readingEveryAncestor(node: Node): string {
  return composedAccessibilityText(node, { onElementState: () => {} });
}

const ANCESTOR_STATES: ReadonlyArray<[string, (element: HTMLElement) => void]> = [
  ['plain', () => {}],
  ['hidden attribute', (element) => { element.hidden = true; }],
  ['hidden attribute that still renders', (element) => { element.hidden = true; element.style.display = 'block'; }],
  ['inert', (element) => { element.inert = true; }],
  ['aria-hidden', (element) => element.setAttribute('aria-hidden', 'TRUE')],
  ['display none', (element) => { element.style.display = 'none'; }],
  ['display contents', (element) => { element.style.display = 'contents'; }],
  ['content-visibility hidden', (element) => element.style.setProperty('content-visibility', 'hidden')],
  ['content-visibility auto', (element) => element.style.setProperty('content-visibility', 'auto')],
  ['visibility hidden', (element) => { element.style.visibility = 'hidden'; }],
  ['opacity 0', (element) => { element.style.opacity = '0'; }],
  ['zero size', (element) => { element.style.cssText = 'width:0;height:0;overflow:hidden'; }],
];

describe('composed ancestors of accessible text', () => {
  it('gives the same name with and without reading every ancestor', async () => {
    const root = await fixture<HTMLElement>(html`<div></div>`);
    for (const [outerName, outerState] of ANCESTOR_STATES) {
      for (const [innerName, innerState] of ANCESTOR_STATES) {
        for (const visible of [false, true]) {
          const outer = document.createElement('div');
          const middle = document.createElement('div');
          const inner = document.createElement('div');
          const shadow = middle.attachShadow({ mode: 'open' });
          shadow.innerHTML = '<section><slot></slot></section>';
          outerState(outer);
          innerState(shadow.querySelector('section')!);
          inner.innerHTML = `<b${visible ? ' style="visibility:visible"' : ''}>Bold</b> text`;
          outer.append(middle);
          middle.append(inner);
          root.replaceChildren(outer);
          for (const node of [inner, inner.firstChild!, inner.lastChild!]) {
            expect(composedAccessibilityText(node), `${outerName} / ${innerName} / ${node.nodeName}`)
              .to.equal(readingEveryAncestor(node));
          }
        }
      }
    }
  });

  it('gives the same name inside closed and open details', async () => {
    const root = await fixture<HTMLElement>(html`<details><summary><i>Title</i></summary><p><b>Body</b></p></details>`);
    for (const open of [false, true]) {
      root.toggleAttribute('open', open);
      for (const selector of ['i', 'b']) {
        const node = root.querySelector(selector)!;
        expect(composedAccessibilityText(node), `${selector} ${open}`).to.equal(readingEveryAncestor(node));
      }
    }
  });

  it('reads only the element style for an element root and the parent style for a text root while rendered', async function () {
    if (readsEveryAncestor) this.skip();
    const root = await fixture<HTMLElement>(html`<div><div><div><div><span>Label</span></div></div></div></div>`);
    const span = root.querySelector('span')!;
    const elementCounts = styleReads(() => expect(composedAccessibilityText(span)).to.equal('Label'));
    expect(total(elementCounts), 'the span alone').to.equal(1);
    const textCounts = styleReads(() => expect(composedAccessibilityText(span.firstChild!)).to.equal('Label'));
    expect(total(textCounts), 'the parent of the text node').to.equal(1);
    root.style.display = 'none';
    expect(composedAccessibilityText(span)).to.equal('');
  });

  it('isAccessibilityVisible skips ancestor getComputedStyle when rendered while honoring exclusions and budgets', async function () {
    if (readsEveryAncestor) this.skip();
    const root = await fixture<HTMLElement>(html`<div><div><div><div id="target">Visible</div></div></div></div>`);
    const target = root.querySelector<HTMLElement>('#target')!;
    const counts = styleReads(() => expect(isAccessibilityVisible(target)).to.equal(true));
    expect(total(counts), 'only the target itself reads computed style').to.equal(1);

    expect(isAccessibilityVisible(target, { maxNodes: 0 })).to.equal(false);
    expect(isAccessibilityVisible(target, { maxDepth: 0 })).to.equal(false);
    expect(isAccessibilityVisible(target, { maxNodes: 2 })).to.equal(false);

    root.setAttribute('aria-hidden', 'true');
    expect(isAccessibilityVisible(target)).to.equal(false);
    expect(isAccessibilityVisible(target, { ignorePresentation: (el) => el === root })).to.equal(true);
    root.removeAttribute('aria-hidden');

    root.style.display = 'none';
    expect(isAccessibilityVisible(target)).to.equal(false);
    root.style.display = '';

    target.style.display = 'contents';
    expect(isAccessibilityVisible(target)).to.equal(true);
    root.style.display = 'none';
    expect(isAccessibilityVisible(target)).to.equal(false);
    root.style.display = '';
    target.style.display = '';

    const details = await fixture<HTMLElement>(html`<details><p>Closed body</p></details>`);
    expect(isAccessibilityVisible(details.querySelector('p')!)).to.equal(false);
  });
});

describe('bound ancestor baselines', () => {
  before(function () { if (readsEveryAncestor) this.skip(); });

  async function bound(): Promise<{ root: HTMLElement; host: HTMLElement; observer: MutationObserver }> {
    const root = await fixture<HTMLElement>(html`<section><div><div><div id="host"><span>Label</span></div></div></div></section>`);
    const host = root.querySelector<HTMLElement>('#host')!;
    const observer = new MutationObserver(() => {});
    bindAccessibleTextObserver(observer, host);
    accessibleTextRecordsMatter(observer, []);
    bindAccessibleTextObserver(observer, host);
    return { root, host, observer };
  }

  it('binds without reading ancestor styles while the host renders', async () => {
    const { host, observer } = await bound();
    const counts = styleReads(() => bindAccessibleTextObserver(observer, host));
    expect(total(counts), 'the host and its content').to.equal(2);
    observer.disconnect();
  });

  for (const [name, change] of ANCESTOR_STATES.slice(1)) {
    const matters = !['display contents', 'content-visibility auto', 'opacity 0', 'zero size'].includes(name);
    it(`${matters ? 'reports' : 'ignores'} an ancestor that becomes: ${name}`, async () => {
      const { root, observer } = await bound();
      change(root);
      expect(accessibleTextRecordsMatter(observer, observer.takeRecords())).to.equal(matters);
      observer.disconnect();
    });
  }

  it('reports the way back from a hidden ancestor, also under display: contents', async () => {
    const { root, host, observer } = await bound();
    for (const contents of [false, true]) {
      host.style.display = contents ? 'contents' : '';
      observer.takeRecords();
      for (const [property, value] of [['display', 'none'], ['visibility', 'hidden']] as const) {
        root.style[property] = value;
        expect(accessibleTextRecordsMatter(observer, observer.takeRecords()), `${property} on`).to.equal(true);
        bindAccessibleTextObserver(observer, host);
        root.style[property] = '';
        expect(accessibleTextRecordsMatter(observer, observer.takeRecords()), `${property} off`).to.equal(true);
        bindAccessibleTextObserver(observer, host);
      }
    }
    observer.disconnect();
  });

  it('reports an ancestor hidden behind a transition the host has not followed yet', async () => {
    const { root, host, observer } = await bound();
    host.style.transition = 'visibility 60s';
    void getComputedStyle(host).visibility;
    bindAccessibleTextObserver(observer, host);
    root.style.visibility = 'hidden';
    expect(accessibleTextRecordsMatter(observer, observer.takeRecords())).to.equal(true);
    root.style.left = '1px';
    expect(accessibleTextRecordsMatter(observer, observer.takeRecords()), 'reported once').to.equal(false);
    observer.disconnect();
  });

  it('shares one reading of an ancestor between the hosts of one delivery', async () => {
    const root = await fixture<HTMLElement>(html`<section>${[0, 1, 2, 3].map(() => html`<div class="host"><span>Label</span></div>`)}</section>`);
    const changes: number[] = [];
    const bindings = [...root.querySelectorAll('.host')].map((host, index) => {
      const observer = new MutationObserver(() => {});
      const ancestors = { releases: [], enabled: true, changed: () => { changes.push(index); } };
      const bind = () => bindAccessibleTextObserver(observer, host, [], undefined, undefined, ancestors);
      bind();
      accessibleTextRecordsMatter(observer, []);
      bind();
      return ancestors.releases as unknown as Array<{ (): void; flush(): void }>;
    });
    root.style.left = '2px';
    const counts = styleReads(() => bindings[0]![0]!.flush());
    expect(changes).to.deep.equal([]);
    expect(counts.get(root), 'four hosts, one reading').to.equal(1);
    root.style.visibility = 'hidden';
    bindings[0]![0]!.flush();
    expect(changes).to.deep.equal([0, 1, 2, 3]);
    for (const releases of bindings) for (const release of releases) release();
  });
});

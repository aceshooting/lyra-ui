import { expect, fixture, html } from '@open-wc/testing';
import { composedAccessibilityText, composedAccessibilityTextResult, isHostLayoutRendered, accessibleTextRecordsMatter, bindAccessibleTextObserver, observeAccessibleTextReferences, releaseAccessibleTextReferences } from './accessibility-visibility.js';
import { isAccessibilityVisibilityHidden, isAccessibilitySubtreeExcluded, isAccessibilityVisible } from './accessibility-exposure.js';
import { isAriaTrue } from './aria-values.js';

/** WebKit proves nothing about ancestors, see `ancestorsAreRendered()`. */
const readsEveryAncestor = CSS.supports('-webkit-backdrop-filter', 'none');

describe('isAriaTrue', () => {
  it('recognizes the exact lowercase token "true"', () => {
    expect(isAriaTrue('true')).to.equal(true);
  });

  it('is ASCII case-insensitive', () => {
    expect(isAriaTrue('TRUE')).to.equal(true);
    expect(isAriaTrue('True')).to.equal(true);
  });

  it('trims surrounding whitespace', () => {
    expect(isAriaTrue('  true  ')).to.equal(true);
  });

  it('rejects "false", empty string, and null', () => {
    expect(isAriaTrue('false')).to.equal(false);
    expect(isAriaTrue('')).to.equal(false);
    expect(isAriaTrue(null)).to.equal(false);
  });
});

describe('isAccessibilitySubtreeExcluded', () => {
  it('excludes an element with the hidden attribute', async () => {
    const el = await fixture<HTMLElement>(html`<div hidden>content</div>`);
    expect(isAccessibilitySubtreeExcluded(el)).to.equal(true);
  });

  it('excludes an element with the inert attribute', async () => {
    const el = await fixture<HTMLElement>(html`<div inert>content</div>`);
    expect(isAccessibilitySubtreeExcluded(el)).to.equal(true);
  });

  it('excludes an element with aria-hidden="true"', async () => {
    const el = await fixture<HTMLElement>(html`<div aria-hidden="true">content</div>`);
    expect(isAccessibilitySubtreeExcluded(el)).to.equal(true);
  });

  it('does not exclude aria-hidden="false"', async () => {
    const el = await fixture<HTMLElement>(html`<div aria-hidden="false">content</div>`);
    expect(isAccessibilitySubtreeExcluded(el)).to.equal(false);
  });

  it('excludes an element with display:none', async () => {
    const el = await fixture<HTMLElement>(html`<div style="display:none">content</div>`);
    expect(isAccessibilitySubtreeExcluded(el)).to.equal(true);
  });

  it('excludes an element with content-visibility:hidden', async () => {
    const el = await fixture<HTMLElement>(html`<div style="content-visibility:hidden">content</div>`);
    expect(isAccessibilitySubtreeExcluded(el)).to.equal(true);
  });

  it('does not exclude an ordinary visible connected element', async () => {
    const el = await fixture<HTMLElement>(html`<div>content</div>`);
    expect(isAccessibilitySubtreeExcluded(el)).to.equal(false);
  });
});

describe('isAccessibilityVisibilityHidden', () => {
  it('is true for visibility:hidden', async () => {
    const el = await fixture<HTMLElement>(html`<span style="visibility:hidden">x</span>`);
    expect(isAccessibilityVisibilityHidden(el)).to.equal(true);
  });

  it('is true for visibility:collapse', async () => {
    const el = await fixture<HTMLElement>(html`<span style="visibility:collapse">x</span>`);
    expect(isAccessibilityVisibilityHidden(el)).to.equal(true);
  });

  it('is false for the default visible state', async () => {
    const el = await fixture<HTMLElement>(html`<span>x</span>`);
    expect(isAccessibilityVisibilityHidden(el)).to.equal(false);
  });
});

describe('bindAccessibleTextObserver', () => {
  it('is a no-op when no observer is supplied', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    expect(() => bindAccessibleTextObserver(undefined, host)).to.not.throw();
  });

  it('fires when a watched content attribute changes on the host itself', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    let seen = 0;
    const observer = new MutationObserver(() => {
      seen++;
    });
    bindAccessibleTextObserver(observer, host);
    try {
      host.setAttribute('aria-label', 'changed');
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      expect(seen).to.be.greaterThan(0);
    } finally {
      observer.disconnect();
    }
  });

  it('fires when a watched attribute changes on a composed ancestor', async () => {
    const root = await fixture<HTMLElement>(html`<section><div id="observed-host"></div></section>`);
    const host = root.querySelector<HTMLElement>('#observed-host')!;
    let seen = 0;
    const observer = new MutationObserver(() => {
      seen++;
    });
    bindAccessibleTextObserver(observer, host);
    try {
      root.setAttribute('hidden', '');
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      expect(seen).to.be.greaterThan(0);
    } finally {
      observer.disconnect();
    }
  });

  it('widens the host/content attribute filter via extraAttributes but never the fixed ancestor filter', async () => {
    const root = await fixture<HTMLElement>(html`<section><div id="extra-attr-host"></div></section>`);
    const host = root.querySelector<HTMLElement>('#extra-attr-host')!;
    let seen = 0;
    const observer = new MutationObserver(() => {
      seen++;
    });
    bindAccessibleTextObserver(observer, host, ['data-extra']);
    try {
      host.setAttribute('data-extra', 'x');
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      expect(seen).to.be.greaterThan(0);

      seen = 0;
      root.setAttribute('data-extra', 'y'); // ANCESTOR_ATTRIBUTES stays fixed, unaffected by extraAttributes
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      expect(seen).to.equal(0);
    } finally {
      observer.disconnect();
    }
  });

  it('tells an ancestor style write that cannot change visibility apart from one that can', async () => {
    const root = await fixture<HTMLElement>(html`
      <section style="position: fixed; left: 0; top: 0"><div id="filtered-host">Label</div></section>
    `);
    const host = root.querySelector<HTMLElement>('#filtered-host')!;
    let delivered = 0;
    const observer = new MutationObserver(() => {
      delivered += 1;
    });
    // What an adopting callback does with each batch: skip it, or rebind and recompute.
    const batchMatters = (): boolean => {
      const matters = accessibleTextRecordsMatter(observer, observer.takeRecords());
      if (matters) bindAccessibleTextObserver(observer, host);
      return matters;
    };
    bindAccessibleTextObserver(observer, host);
    try {
      expect(batchMatters(), 'the first batch opts the observer in').to.equal(true);
      root.style.left = '12px';
      root.style.top = '30px';
      root.className = 'repositioned';
      expect(batchMatters(), 'a positioner move changes nothing').to.equal(false);

      root.style.display = 'none';
      expect(batchMatters(), 'hiding the ancestor matters').to.equal(true);
      root.style.display = '';
      expect(batchMatters(), 'and so does showing it again').to.equal(true);

      host.textContent = 'Renamed';
      expect(batchMatters(), 'content changes always matter').to.equal(true);
      expect(delivered, 'every batch was taken synchronously').to.equal(0);
    } finally {
      observer.disconnect();
    }
  });
});

describe('bindAccessibleTextObserver computed-style work', () => {
  /** Counts getComputedStyle() reads per element while `run` executes; restores the global. */
  function countComputedStyle(run: () => void): Map<Element, number> {
    const counts = new Map<Element, number>();
    const original = window.getComputedStyle;
    window.getComputedStyle = function counted(this: Window, element: Element, pseudo?: string | null) {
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
  const total = (counts: Map<Element, number>): number => [...counts.values()].reduce((sum, count) => sum + count, 0);

  it('reads no style of the composed ancestors of a rendered host, whose baselines still notice a hide', async () => {
    const root = await fixture<HTMLElement>(html`
      <section><div><div><div><div id="counted-host"><span>Label</span></div></div></div></div></section>
    `);
    const host = root.querySelector<HTMLElement>('#counted-host')!;
    const ancestors: Element[] = [];
    for (let node = host.parentElement; node; node = node.parentElement) ancestors.push(node);
    const observer = new MutationObserver(() => {});
    try {
      const first = countComputedStyle(() => bindAccessibleTextObserver(observer, host));
      // The initial bind discovers shadow roots/references structurally without forcing getComputedStyle().
      expect(total(first), 'initial bind performs no computed-style reads').to.equal(0);
      // The first batch opts the observer into ancestor baselines, which every later bind records.
      expect(accessibleTextRecordsMatter(observer, [])).to.equal(true);
      const filtered = countComputedStyle(() => bindAccessibleTextObserver(observer, host));
      const reads = readsEveryAncestor ? 1 : undefined;
      expect(total(filtered), 'the host and its content').to.equal(2 + (reads ? ancestors.length : 0));
      for (const ancestor of ancestors) expect(filtered.get(ancestor), ancestor.localName).to.equal(reads);

      // The reused baselines still describe the real state: a hide matters, a move does not.
      root.style.left = '3px';
      expect(accessibleTextRecordsMatter(observer, observer.takeRecords())).to.equal(false);
      root.style.visibility = 'hidden';
      expect(accessibleTextRecordsMatter(observer, observer.takeRecords())).to.equal(true);
    } finally {
      observer.disconnect();
    }
  });

  it('skips computed-style work for plain-text hosts and still observes hidden consumer shadow roots on initial bind', async () => {
    const root = await fixture<HTMLElement>(html`<section><div id="plain-host">Plain label</div><div id="shadow-host"><span hidden></span></div></section>`);
    const plainHost = root.querySelector<HTMLElement>('#plain-host')!;
    const shadowHost = root.querySelector<HTMLElement>('#shadow-host')!;
    const hiddenChild = shadowHost.querySelector('span')!;
    const childShadow = hiddenChild.attachShadow({ mode: 'open' });
    childShadow.innerHTML = '<span>Inner</span>';

    const plainObserver = new MutationObserver(() => {});
    const shadowObserver = new MutationObserver(() => {});
    try {
      expect(total(countComputedStyle(() => bindAccessibleTextObserver(plainObserver, plainHost)))).to.equal(0);
      expect(total(countComputedStyle(() => bindAccessibleTextObserver(shadowObserver, shadowHost)))).to.equal(0);

      // Even though the child was hidden at bind time, its open shadow root is observed immediately.
      childShadow.firstElementChild!.textContent = 'Revealed';
      expect(shadowObserver.takeRecords().length).to.be.greaterThan(0);
    } finally {
      plainObserver.disconnect();
      shadowObserver.disconnect();
    }
  });

  it('reads an ancestor written many times in one batch only once', async () => {
    const root = await fixture<HTMLElement>(html`<section style="position: fixed"><div id="batched-host"><span>Label</span></div></section>`);
    const host = root.querySelector<HTMLElement>('#batched-host')!;
    const observer = new MutationObserver(() => {});
    try {
      bindAccessibleTextObserver(observer, host);
      expect(accessibleTextRecordsMatter(observer, [])).to.equal(true);
      bindAccessibleTextObserver(observer, host);
      for (let step = 0; step < 6; step += 1) root.style.top = `${step}px`;
      const records = observer.takeRecords();
      expect(records.length).to.equal(6);
      let matters: boolean | undefined;
      const counts = countComputedStyle(() => { matters = accessibleTextRecordsMatter(observer, records); });
      expect(matters).to.equal(false);
      expect(counts.get(root), 'six records, one reading').to.equal(1);
      expect(total(counts), 'the ancestor and the host').to.equal(readsEveryAncestor ? 1 : 2);
    } finally {
      observer.disconnect();
    }
  });

  it('checks the content snapshot once per batch and still catches a selector that hides content', async () => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('.hide-labels span { visibility: hidden; }');
    const previous = [...document.adoptedStyleSheets];
    document.adoptedStyleSheets = [...previous, sheet];
    const root = await fixture<HTMLElement>(html`<section><article><div id="snapshot-host"><span>Label</span></div></article></section>`);
    const host = root.querySelector<HTMLElement>('#snapshot-host')!;
    const article = root.querySelector('article')!;
    const span = host.querySelector('span')!;
    const observer = new MutationObserver(() => {});
    try {
      bindAccessibleTextObserver(observer, host);
      expect(accessibleTextRecordsMatter(observer, [])).to.equal(true);
      bindAccessibleTextObserver(observer, host);

      root.className = 'unrelated';
      article.className = 'also-unrelated';
      let matters: boolean | undefined;
      const counts = countComputedStyle(() => { matters = accessibleTextRecordsMatter(observer, observer.takeRecords()); });
      expect(matters, 'presentation-only changes on two ancestors').to.equal(false);
      expect(counts.get(span), 'the content snapshot is read once for the batch').to.equal(1);

      root.className = 'hide-labels';
      expect(accessibleTextRecordsMatter(observer, observer.takeRecords()), 'a selector that hides the label matters').to.equal(true);
    } finally {
      observer.disconnect();
      document.adoptedStyleSheets = previous;
    }
  });
});

describe('composedAccessibilityText / composedAccessibilityTextResult', () => {
  it('joins text that a template split into sibling nodes, and still separates everything else', async () => {
    const host = await fixture(html`<p>${1}. ${'Core'}<b>new</b>${'left'}<i></i>${'right'}</p>`);
    const nodes = [...host.childNodes];
    expect(composedAccessibilityText(nodes)).to.match(/^1\. Core\s+new\s+left\s+right$/);
    // A left-out element between two texts still separates them.
    const texts = nodes.filter((node) => node.nodeType !== Node.ELEMENT_NODE);
    expect(composedAccessibilityText(texts)).to.match(/^1\. Core\s+left\s+right$/);
  });

  it('keeps split text together inside an element and across a slot', async () => {
    const host = await fixture<HTMLElement>(html`<p>Files (${3})</p>`);
    expect(composedAccessibilityText(host)).to.equal('Files (3)');
    const slotted = await fixture<HTMLElement>(html`<div>Files (${3})</div>`);
    slotted.attachShadow({ mode: 'open' }).innerHTML = '<slot></slot>';
    expect(composedAccessibilityText(slotted)).to.equal('Files (3)');
  });

  it('extracts a plain text node', () => {
    const node = document.createTextNode('Hello world');
    expect(composedAccessibilityText(node)).to.equal('Hello world');
  });

  it('extracts text from a plain element with a single text child', async () => {
    const el = await fixture<HTMLElement>(html`<div>Hello world</div>`);
    expect(composedAccessibilityText(el)).to.equal('Hello world');
  });

  it('joins multiple root nodes passed as an iterable', async () => {
    const el = await fixture<HTMLElement>(html`<div><span id="a">Alpha</span><span id="b">Beta</span></div>`);
    const a = el.querySelector('#a')!;
    const b = el.querySelector('#b')!;
    const text = composedAccessibilityText([a, b]);
    expect(text).to.include('Alpha');
    expect(text).to.include('Beta');
    expect(text.indexOf('Alpha')).to.be.lessThan(text.indexOf('Beta'));
  });

  it('prunes an aria-hidden="true" subtree entirely', async () => {
    const el = await fixture<HTMLElement>(html`<div>Visible <span aria-hidden="true">Hidden</span></div>`);
    const text = composedAccessibilityText(el);
    expect(text).to.include('Visible');
    expect(text).to.not.include('Hidden');
  });

  it('prunes a hidden-attribute subtree', async () => {
    const el = await fixture<HTMLElement>(html`<div>Visible <span hidden>Hidden</span></div>`);
    expect(composedAccessibilityText(el)).to.not.include('Hidden');
  });

  it('prunes an inert subtree', async () => {
    const el = await fixture<HTMLElement>(html`<div>Visible <span inert>Hidden</span></div>`);
    expect(composedAccessibilityText(el)).to.not.include('Hidden');
  });

  it('uses aria-label instead of descending into children', async () => {
    const el = await fixture<HTMLElement>(html`<div aria-label="Label text"><span>Child text</span></div>`);
    expect(composedAccessibilityText(el)).to.equal('Label text');
  });

  it('resolves aria-labelledby against another element in the same root and records provenance', async () => {
    const el = await fixture<HTMLElement>(html`
      <div>
        <span id="labelledby-source">Source label</span>
        <button aria-labelledby="labelledby-source">Ignored button text</button>
      </div>
    `);
    const button = el.querySelector('button')!;
    const result = composedAccessibilityTextResult(button);
    expect(result.text).to.equal('Source label');
    expect(result.referencedElements.size).to.equal(1);
    expect([...result.referencedElements][0]!.id).to.equal('labelledby-source');
    expect(result.labelReferenceRoots.size).to.be.greaterThan(0);
  });

  it('uses alt text for an <img>', async () => {
    const el = await fixture<HTMLElement>(html`<img alt="A description" src="data:," />`);
    expect(composedAccessibilityText(el)).to.equal('A description');
  });

  it('resolves slotted content through an open shadow root', async () => {
    const tagName = 'test-a11y-text-slot-host';
    if (!customElements.get(tagName)) {
      customElements.define(
        tagName,
        class extends HTMLElement {
          constructor() {
            super();
            this.attachShadow({ mode: 'open' }).innerHTML = '<div><slot></slot></div>';
          }
        },
      );
    }
    const el = await fixture<HTMLElement>(`<${tagName}>Assigned text</${tagName}>`);
    expect(composedAccessibilityText(el)).to.include('Assigned text');
  });

  it('falls back to a slot\'s own children when nothing is assigned', async () => {
    const tagName = 'test-a11y-text-slot-fallback-host';
    if (!customElements.get(tagName)) {
      customElements.define(
        tagName,
        class extends HTMLElement {
          constructor() {
            super();
            this.attachShadow({ mode: 'open' }).innerHTML = '<div><slot>Fallback text</slot></div>';
          }
        },
      );
    }
    const el = await fixture<HTMLElement>(`<${tagName}></${tagName}>`);
    expect(composedAccessibilityText(el)).to.include('Fallback text');
  });

  it('uses fallback children for a standalone slot outside a shadow root', () => {
    const slot = document.createElement('slot');
    slot.textContent = 'Standalone fallback';

    expect(composedAccessibilityText(slot)).to.equal('Standalone fallback');
  });

  it('exposes only the summary of a closed <details> element', async () => {
    const el = await fixture<HTMLElement>(html`<details><summary>Summary text</summary><p>Body text</p></details>`);
    const text = composedAccessibilityText(el);
    expect(text).to.include('Summary text');
    expect(text).to.not.include('Body text');
  });

  it('exposes both summary and body of an open <details> element', async () => {
    const el = await fixture<HTMLElement>(
      html`<details open><summary>Summary text</summary><p>Body text</p></details>`,
    );
    const text = composedAccessibilityText(el);
    expect(text).to.include('Summary text');
    expect(text).to.include('Body text');
  });

  it('suppresses an element\'s own text when visibility:hidden, but not an overridden-visible descendant', async () => {
    const el = await fixture<HTMLElement>(html`
      <div style="visibility:hidden">Hidden text <span style="visibility:visible">Visible child</span></div>
    `);
    const text = composedAccessibilityText(el);
    expect(text).to.not.include('Hidden text');
    expect(text).to.include('Visible child');
  });

  it('truncates at maxCharacters and reports the reason with a valid text prefix', async () => {
    const el = await fixture<HTMLElement>(html`<div>Hello world</div>`);
    const result = composedAccessibilityTextResult(el, { maxCharacters: 5 });
    expect(result.truncated).to.equal(true);
    expect(result.truncationReasons).to.include('characters');
    expect(result.text).to.equal('Hello');
  });

  it('stops before a later root when the inter-root separator exhausts maxCharacters', () => {
    const first = document.createTextNode('A');
    const second = document.createTextNode('B');

    const result = composedAccessibilityTextResult([first, second], { maxCharacters: 1 });

    expect(result.text).to.equal('A');
    expect(result.truncationReasons).to.include('characters');
    expect(result.visitedNodes).to.equal(1);
  });

  it('truncates at maxNodes and reports the reason', async () => {
    const el = await fixture<HTMLElement>(html`<div><span>a</span><span>b</span><span>c</span></div>`);
    const result = composedAccessibilityTextResult(el, { maxNodes: 2 });
    expect(result.truncated).to.equal(true);
    expect(result.truncationReasons).to.include('nodes');
  });

  it('truncates at maxDepth and reports the reason', async () => {
    const el = await fixture<HTMLElement>(html`<div><div><div><div>Deep text</div></div></div></div>`);
    // skipRootAncestorValidation isolates the descendant-depth ceiling from the separate
    // 'ancestors' truncation reason that the fixture's own real DOM ancestor chain would otherwise
    // also trip at such a small maxDepth.
    const result = composedAccessibilityTextResult(el, { maxDepth: 1, skipRootAncestorValidation: true });
    expect(result.truncated).to.equal(true);
    expect(result.truncationReasons).to.include('depth');
    expect(result.text).to.not.include('Deep text');
  });

  it('shouldPrune excludes matched elements from the extracted text', async () => {
    const el = await fixture<HTMLElement>(html`<div>Keep <span class="drop">Drop</span></div>`);
    const result = composedAccessibilityTextResult(el, {
      shouldPrune: (element) => element.classList.contains('drop'),
    });
    expect(result.text).to.not.include('Drop');
    expect(result.text).to.include('Keep');
  });

  it('leaves out what a shown aria-labelledby target hides, and keeps all of a hidden one', async () => {
    const container = await fixture<HTMLElement>(html`<div></div>`);
    for (const [target, expected] of [
      ['<span id="ref">A<i hidden>B</i><i aria-hidden="true">C</i><i style="visibility: hidden">D</i></span>', 'A'],
      ['<span id="ref" hidden>A<i hidden>B</i></span>', 'AB'],
      ['<span hidden><span id="ref">A<i hidden>B</i></span></span>', 'AB'],
      ['<span aria-hidden="true"><span id="ref">A<i hidden>B</i></span></span>', 'AB'],
      ['<span inert><span id="ref">A<i hidden>B</i></span></span>', 'AB'],
      ['<span hidden><span id="ref" style="display: contents">A<i hidden>B</i></span></span>', 'AB'],
      ['<span style="visibility: hidden"><span id="ref">A<i hidden>B</i></span></span>', 'AB'],
    ]) {
      container.innerHTML = `<b aria-labelledby="ref">own</b>${target}`;
      for (const requireRendered of [true, false]) {
        const text = composedAccessibilityText(container.querySelector('b')!, { requireRendered });
        expect(text.replace(/\s+/g, ''), target).to.equal(expected);
      }
    }
  });

  it('limits the closed popup exception to labels inside the row', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <div hidden><span id="outside">Outer<i hidden>detail</i></span></div>
      <div part="popup" hidden><div>
        <b aria-labelledby="inside outside">fallback</b><span id="inside">Inner<i hidden>detail</i></span>
      </div></div>
    </div>`);
    const row = root.querySelector('b')!;
    const popup = root.querySelector<HTMLElement>('[part="popup"]')!;
    const options = { ancestorBoundary: row.parentElement, ignoreInheritedVisibility: true };
    for (const hidden of [true, false]) {
      popup.hidden = hidden;
      expect(composedAccessibilityText(row, options).replace(/\s+/g, '')).to.equal('InnerOuterdetail');
    }
  });

  it('shouldPruneNode excludes matched nodes from the extracted text', async () => {
    const el = await fixture<HTMLElement>(html`<div>Keep <span>Drop</span></div>`);
    const dropSpan = el.querySelector('span')!;
    const result = composedAccessibilityTextResult(el, {
      shouldPruneNode: (node) => node === dropSpan,
    });
    expect(result.text).to.not.include('Drop');
    expect(result.text).to.include('Keep');
  });

  it('excludes content whose checkVisibility() reports false when requireRendered is true (the default)', async () => {
    const el = await fixture<HTMLElement>(html`<div>Some text</div>`);
    const original = el.checkVisibility?.bind(el);
    (el as unknown as { checkVisibility: () => boolean }).checkVisibility = () => false;
    try {
      const excluded = composedAccessibilityTextResult(el);
      expect(excluded.text).to.equal('');

      const included = composedAccessibilityTextResult(el, { requireRendered: false });
      expect(included.text).to.equal('Some text');
    } finally {
      if (original) (el as unknown as { checkVisibility: () => boolean }).checkVisibility = original;
      else delete (el as unknown as { checkVisibility?: () => boolean }).checkVisibility;
    }
  });

  describe('skipRootAncestorValidation and inherited visibility', () => {
    const squashed = (value: string): string => value.replace(/\s+/g, ' ').trim();

    it('projects an element-wrapped label out of a visibility:hidden container', async () => {
      const el = await fixture<HTMLElement>(
        html`<div style="visibility: hidden"><p><span>Wrapped label</span></p></div>`
      );
      const wrapper = el.querySelector('p')!;

      expect(
        composedAccessibilityText(Array.from(wrapper.childNodes), {
          skipRootAncestorValidation: true,
        })
      ).to.equal('Wrapped label');
    });

    it('projects a bare text label out of a visibility:hidden container', async () => {
      const el = await fixture<HTMLElement>(
        html`<div style="visibility: hidden"><p>Bare label</p></div>`
      );
      const wrapper = el.querySelector('p')!;

      expect(
        composedAccessibilityText(Array.from(wrapper.childNodes), {
          skipRootAncestorValidation: true,
        })
      ).to.equal('Bare label');
    });

    it('projects bare text without reading an unused inherited visibility baseline', async () => {
      const wrapper = await fixture<HTMLElement>(
        html`<p style="visibility: hidden">${'Bare label'}</p>`
      );
      const original = window.getComputedStyle;
      let styleReads = 0;
      window.getComputedStyle = (element, pseudoElement) => {
        if (element === wrapper) styleReads++;
        return original.call(window, element, pseudoElement);
      };
      try {
        expect(squashed(composedAccessibilityText(Array.from(wrapper.childNodes), {
          skipRootAncestorValidation: true,
        }))).to.equal('Bare label');
        expect(styleReads).to.equal(0);
      } finally {
        window.getComputedStyle = original;
      }
    });

    it('normalizes bare text visibility while retaining authored ancestor exclusions', async () => {
      const wrapper = await fixture<HTMLElement>(
        html`<div style="visibility: hidden"><p>${'Bare label'}</p></div>`
      );
      const label = wrapper.querySelector('p')!;
      const options = { ignoreInheritedVisibility: true };
      const roots = Array.from(label.childNodes);
      expect(squashed(composedAccessibilityText(roots, options))).to.equal('Bare label');

      for (const attribute of ['aria-hidden', 'inert', 'hidden']) {
        wrapper.setAttribute(attribute, 'true');
        expect(squashed(composedAccessibilityText(roots, options))).to.equal('');
        wrapper.removeAttribute(attribute);
      }
      wrapper.style.display = 'none';
      expect(squashed(composedAccessibilityText(roots, options))).to.equal('');
    });

    it('still honors a descendant visibility:hidden inside a visible container', async () => {
      const el = await fixture<HTMLElement>(
        html`<div><p>Keep <span style="visibility: hidden">Drop</span></p></div>`
      );
      const wrapper = el.querySelector('p')!;

      const text = composedAccessibilityText(Array.from(wrapper.childNodes), {
        skipRootAncestorValidation: true,
      });
      expect(squashed(text)).to.equal('Keep');
    });

    it('still excludes display:none and aria-hidden branches inside a hidden container', async () => {
      const el = await fixture<HTMLElement>(
        html`<div style="visibility: hidden">
          <p>
            Keep<span style="display: none">DropDisplay</span
            ><span aria-hidden="true">DropAria</span><span inert>DropInert</span>
          </p>
        </div>`
      );
      const wrapper = el.querySelector('p')!;

      const text = composedAccessibilityText(Array.from(wrapper.childNodes), {
        skipRootAncestorValidation: true,
      });
      expect(squashed(text)).to.equal('Keep');
    });

    it('ignoreInheritedVisibility keeps authored ancestor exclusion pruning', async () => {
      const el = await fixture<HTMLElement>(
        html`<div style="visibility: hidden">
          <section aria-hidden="true"><p><span>Excluded</span></p></section>
        </div>`
      );
      const wrapper = el.querySelector('p')!;

      expect(
        composedAccessibilityText(Array.from(wrapper.childNodes), {
          ignoreInheritedVisibility: true,
        })
      ).to.equal('');
      // skipRootAncestorValidation deliberately gives that up; the two options are not aliases.
      expect(
        squashed(
          composedAccessibilityText(Array.from(wrapper.childNodes), {
            skipRootAncestorValidation: true,
          })
        )
      ).to.equal('Excluded');
    });

    it('ignoreInheritedVisibility projects a wrapped label out of a hidden container', async () => {
      const el = await fixture<HTMLElement>(
        html`<div style="visibility: hidden"><p><span>Wrapped label</span></p></div>`
      );
      const wrapper = el.querySelector('p')!;

      expect(
        composedAccessibilityText(Array.from(wrapper.childNodes), {
          ignoreInheritedVisibility: true,
        })
      ).to.equal('Wrapped label');
    });

    it('leaves the default walk unchanged inside a hidden container', async () => {
      const el = await fixture<HTMLElement>(
        html`<div style="visibility: hidden"><p><span>Wrapped label</span></p></div>`
      );
      const wrapper = el.querySelector('p')!;

      expect(composedAccessibilityText(Array.from(wrapper.childNodes))).to.equal('');
    });
  });

  it('the inheritedTextVisible boolean shorthand suppresses a top-level text node when false', () => {
    const node = document.createTextNode('Some text');
    expect(composedAccessibilityText(node, false)).to.equal('');
    expect(composedAccessibilityText(node, true)).to.equal('Some text');
    expect(composedAccessibilityText(node)).to.equal('Some text');
  });

  describe('shadow root and direct shadow text composed ancestry', () => {
    it('validates the shadow host and composed ancestors when given a ShadowRoot directly', async () => {
      const host = await fixture<HTMLElement>(html`<div></div>`);
      const shadow = host.attachShadow({ mode: 'open' });
      const directText = document.createTextNode('Direct');
      const child = document.createElement('span');
      child.textContent = 'Child';
      shadow.append(directText, child);

      expect(composedAccessibilityText(shadow)).to.equal('Direct Child');

      host.setAttribute('aria-hidden', 'true');
      expect(composedAccessibilityText(shadow)).to.equal('');
      expect(composedAccessibilityText(shadow, { ignoreInheritedVisibility: true })).to.equal('');
      host.removeAttribute('aria-hidden');

      host.hidden = true;
      expect(composedAccessibilityText(shadow)).to.equal('');
      host.hidden = false;

      host.style.visibility = 'hidden';
      expect(composedAccessibilityText(shadow).trim()).to.equal('');
      expect(composedAccessibilityText(shadow, { ignoreInheritedVisibility: true })).to.equal('Direct Child');
      expect(composedAccessibilityText(shadow, { skipRootAncestorValidation: true })).to.equal('Direct Child');

      child.style.visibility = 'visible';
      expect(composedAccessibilityText(shadow).trim()).to.equal('Child');
      child.style.visibility = '';
      host.style.visibility = '';
    });

    it('validates the shadow host when given a direct Text child of a ShadowRoot', async () => {
      const details = await fixture<HTMLDetailsElement>(html`<details><summary>Sum</summary><div></div></details>`);
      const host = details.querySelector<HTMLElement>('div')!;
      const shadow = host.attachShadow({ mode: 'open' });
      const directText = document.createTextNode('Shadow text');
      shadow.append(directText);

      // Inside closed <details> body branch, direct shadow text must be pruned via host ancestry.
      expect(composedAccessibilityText(directText)).to.equal('');
      expect(composedAccessibilityText(shadow)).to.equal('');

      details.open = true;
      expect(composedAccessibilityText(directText)).to.equal('Shadow text');

      host.setAttribute('aria-hidden', 'true');
      expect(composedAccessibilityText(directText)).to.equal('');
      expect(composedAccessibilityText(directText, { ignoreInheritedVisibility: true })).to.equal('');
      host.removeAttribute('aria-hidden');

      host.setAttribute('inert', '');
      expect(composedAccessibilityText(directText)).to.equal('');
      host.removeAttribute('inert');

      host.style.visibility = 'hidden';
      expect(composedAccessibilityText(directText)).to.equal('');
      expect(composedAccessibilityText(directText, { ignoreInheritedVisibility: true })).to.equal('Shadow text');
      host.style.visibility = '';
    });

    it('does not treat a plain DocumentFragment with an expando host as a ShadowRoot', async () => {
      const hiddenHost = await fixture<HTMLElement>(html`<div aria-hidden="true"></div>`);
      const fragment = document.createDocumentFragment();
      Object.defineProperty(fragment, 'host', { configurable: true, value: hiddenHost });
      const text = document.createTextNode('Plain fragment text');
      fragment.append(text);

      expect(composedAccessibilityText(fragment)).to.equal('Plain fragment text');
      expect(composedAccessibilityText(text)).to.equal('Plain fragment text');
    });
  });
});

describe('isAccessibilityVisible', () => {
  it('returns false for a disconnected element', () => {
    const el = document.createElement('div');
    expect(isAccessibilityVisible(el)).to.equal(false);
  });

  it('returns true for a normal connected, visible element', async () => {
    const el = await fixture<HTMLElement>(html`<div>content</div>`);
    expect(isAccessibilityVisible(el)).to.equal(true);
  });

  it('returns false when an ancestor is aria-hidden', async () => {
    const root = await fixture<HTMLElement>(html`<div aria-hidden="true"><span id="descendant">x</span></div>`);
    const descendant = root.querySelector('#descendant')!;
    expect(isAccessibilityVisible(descendant)).to.equal(false);
  });

  it('returns false for non-summary content inside a closed <details>', async () => {
    const root = await fixture<HTMLElement>(html`<details><summary>Sum</summary><p id="body">Body</p></details>`);
    const body = root.querySelector('#body')!;
    expect(isAccessibilityVisible(body)).to.equal(false);
  });

  it('returns true for the summary of a closed <details>', async () => {
    const root = await fixture<HTMLElement>(html`<details><summary id="sum">Sum</summary><p>Body</p></details>`);
    const summary = root.querySelector('#sum')!;
    expect(isAccessibilityVisible(summary)).to.equal(true);
  });

  it('returns false for visibility:hidden on the element itself', async () => {
    const el = await fixture<HTMLElement>(html`<div style="visibility:hidden">content</div>`);
    expect(isAccessibilityVisible(el)).to.equal(false);
  });

  it('returns true for display:contents without relying on checkVisibility', async () => {
    const el = await fixture<HTMLElement>(html`<div style="display:contents">content</div>`);
    expect(isAccessibilityVisible(el)).to.equal(true);
  });

  it('ignorePresentation skips a specific presentational ancestor while still honoring real rendering', async () => {
    // The fence itself is the fixture root -- captured directly, not queried for, since a
    // descendant-only querySelector can never find the root element itself.
    const fence = await fixture<HTMLElement>(
      html`<div id="presentation-fence" aria-hidden="true"><span id="target">x</span></div>`,
    );
    const target = fence.querySelector<HTMLElement>('#target')!;
    expect(isAccessibilityVisible(target)).to.equal(false);
    expect(
      isAccessibilityVisible(target, { ignorePresentation: (candidate) => candidate === fence }),
    ).to.equal(true);
  });
});

describe('adversarial accessibility visibility boundaries', () => {
  async function imageMap(): Promise<{ root: HTMLElement; image: HTMLImageElement; area: HTMLAreaElement }> {
    const root = await fixture<HTMLElement>(html`
      <div>
        <div data-image-parent>
          <img alt="Mapped image" usemap="#visibility-budget-map"
            src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==" />
        </div>
        <map name="visibility-budget-map"><area href="#target" alt="Mapped action" /></map>
      </div>
    `);
    return { root, image: root.querySelector('img')!, area: root.querySelector('area')! };
  }

  it('requires visibility on the associated image as well as the area', async () => {
    const { image, area } = await imageMap();
    expect(isAccessibilityVisible(area)).to.equal(true);
    image.style.visibility = 'hidden';
    expect(isAccessibilityVisible(area)).to.equal(false);
    image.style.visibility = 'visible';
    expect(isAccessibilityVisible(area)).to.equal(true);
  });

  for (const attribute of ['aria-hidden', 'inert'] as const) {
    it(`honors ${attribute} on a separate image ancestor`, async () => {
      const { image, area } = await imageMap();
      image.parentElement!.setAttribute(attribute, 'true');
      expect(isAccessibilityVisible(area)).to.equal(false);
      image.parentElement!.removeAttribute(attribute);
      expect(isAccessibilityVisible(area)).to.equal(true);
    });
  }

  it('can ignore an image presentation fence without ignoring another authored fence', async () => {
    const { root, image, area } = await imageMap();
    const fence = image.parentElement!;
    fence.setAttribute('aria-hidden', 'true');
    const options = { ignorePresentation: (candidate: Element) => candidate === fence };
    expect(isAccessibilityVisible(area)).to.equal(false);
    expect(isAccessibilityVisible(area, options)).to.equal(true);
    root.setAttribute('aria-hidden', 'true');
    expect(isAccessibilityVisible(area, options)).to.equal(false);
  });

  it('rejects an image-map action while its associated image is inside closed details', async () => {
    const { root, image, area } = await imageMap();
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'Reveal image';
    details.append(summary, image);
    root.prepend(details);
    expect(isAccessibilityVisible(area)).to.equal(false);
    details.open = true;
    expect(isAccessibilityVisible(area)).to.equal(true);
  });

  it('applies the depth budget independently to the associated image ancestry', async () => {
    const { image, area } = await imageMap();
    for (let depth = 0; depth < 12; depth += 1) {
      const wrapper = document.createElement('div');
      image.replaceWith(wrapper);
      wrapper.append(image);
    }
    expect(isAccessibilityVisible(area, { maxDepth: 8 })).to.equal(false);
    expect(isAccessibilityVisible(area, { maxDepth: 32 })).to.equal(true);
  });

  it('reserves work for the final rendered visibility probe', async () => {
    const target = await fixture<HTMLElement>(html`<div>Visible</div>`);
    let ancestors = 0;
    for (let current: Element | null = target; current; current = current.parentElement) ancestors += 1;
    expect(isAccessibilityVisible(target, { maxNodes: ancestors })).to.equal(false);
    expect(isAccessibilityVisible(target, { maxNodes: ancestors + 1 })).to.equal(true);
  });

  it('falls back to authored state when owner-realm computed style throws', () => {
    const el = document.createElement('div');
    const original = window.getComputedStyle;
    window.getComputedStyle = ((target: Element, pseudo?: string | null) => {
      if (target === el) throw new Error('style unavailable');
      return original.call(window, target, pseudo);
    }) as typeof window.getComputedStyle;
    try {
      expect(isAccessibilitySubtreeExcluded(el)).to.equal(false);
      el.hidden = true;
      expect(isAccessibilitySubtreeExcluded(el)).to.equal(true);
    } finally {
      window.getComputedStyle = original;
    }
  });

  it('rejects a hostile node without invoking beyond the guarded identity probe', () => {
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    const result = composedAccessibilityTextResult([revoked.proxy as unknown as Node]);
    expect(result.text).to.equal('');
    expect(result.visitedNodes).to.equal(0);
  });

  it('reports ancestor and descendant depth ceilings independently', async () => {
    const root = await fixture<HTMLElement>(html`
      <div><div><div><span id="deep-accessible-text">deep</span></div></div></div>
    `);
    const target = root.querySelector('#deep-accessible-text') as HTMLElement;
    const ancestors = composedAccessibilityTextResult(target, { maxDepth: 1 });
    expect(ancestors.truncationReasons).to.include('ancestors');

    const descendants = composedAccessibilityTextResult(root, {
      maxDepth: 1,
      skipRootAncestorValidation: true,
    });
    expect(descendants.truncationReasons).to.include('depth');
  });

  it('returns no text for closed details that has no summary', async () => {
    const details = await fixture<HTMLElement>(html`<details><p>hidden body</p></details>`);
    expect(composedAccessibilityText(details)).to.equal('');
    expect(isAccessibilityVisible(details.querySelector('p')!)).to.equal(false);
  });

  it('uses an empty serialized reflected aria-labelledby relationship and contains getter failures', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div><span id="reflected-label">Reflected label</span><button aria-labelledby="">Button</button></div>
    `);
    const label = wrapper.querySelector('#reflected-label')!;
    const button = wrapper.querySelector('button')!;
    const prototype = window.Element.prototype as Element & {
      ariaLabelledByElements?: readonly Element[];
    };
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'ariaLabelledByElements');
    Object.defineProperty(prototype, 'ariaLabelledByElements', {
      configurable: true,
      get() {
        return this === button ? [label] : descriptor?.get?.call(this);
      },
    });
    try {
      expect(composedAccessibilityText(button)).to.equal('Reflected label');
      Object.defineProperty(prototype, 'ariaLabelledByElements', {
        configurable: true,
        get() {
          throw new Error('relationship unavailable');
        },
      });
      expect(composedAccessibilityText(button)).to.equal('Button');
    } finally {
      if (descriptor) Object.defineProperty(prototype, 'ariaLabelledByElements', descriptor);
      else Reflect.deleteProperty(prototype, 'ariaLabelledByElements');
    }
  });

  it('falls back to element text for an empty reflected relationship in an ownerless document', () => {
    const ownerlessDocument = document.implementation.createHTMLDocument('ownerless relation');
    const button = ownerlessDocument.createElement('button');
    button.setAttribute('aria-labelledby', '');
    button.textContent = 'Ownerless button';
    ownerlessDocument.body.append(button);

    expect(composedAccessibilityText(button, { requireRendered: false })).to.equal('Ownerless button');
  });

  it('fails closed when the final rendered visibility probe throws', async () => {
    const el = await fixture<HTMLElement>(html`<div>content</div>`);
    const original = el.checkVisibility;
    el.checkVisibility = () => {
      throw new Error('visibility unavailable');
    };
    try {
      expect(isAccessibilityVisible(el)).to.equal(false);
      expect(composedAccessibilityText(el)).to.equal('');
    } finally {
      if (original) el.checkVisibility = original;
      else Reflect.deleteProperty(el, 'checkVisibility');
    }
  });

  it('reports depth before scheduling a closed-details summary or assigned slot node', async () => {
    const details = await fixture<HTMLElement>(html`
      <details><summary>Summary</summary><p>Body</p></details>
    `);
    const detailsResult = composedAccessibilityTextResult(details, {
      maxDepth: 0,
      skipRootAncestorValidation: true,
    });
    expect(detailsResult.truncationReasons).to.include('depth');

    const tagName = 'test-a11y-depth-slot-host';
    if (!customElements.get(tagName)) {
      customElements.define(tagName, class extends HTMLElement {
        constructor() {
          super();
          this.attachShadow({ mode: 'open' }).innerHTML = '<slot></slot>';
        }
      });
    }
    const host = await fixture<HTMLElement>(`<${tagName}>Assigned</${tagName}>`);
    const slot = host.shadowRoot!.querySelector('slot')!;
    const slotResult = composedAccessibilityTextResult(slot, {
      maxDepth: 0,
      skipRootAncestorValidation: true,
    });
    expect(slotResult.truncationReasons).to.include('depth');
  });

  it('rejects a referenced branch inside closed details without a summary', async () => {
    const details = await fixture<HTMLElement>(html`<details><p>Hidden</p></details>`);
    const body = details.querySelector('p')!;
    expect(composedAccessibilityText(body)).to.equal('');
  });

  it('accepts a connected box when checkVisibility is unavailable', async () => {
    const el = await fixture<HTMLElement>(html`<div>Visible</div>`);
    const own = Object.getOwnPropertyDescriptor(el, 'checkVisibility');
    Object.defineProperty(el, 'checkVisibility', {
      configurable: true,
      value: undefined,
    });
    try {
      expect(isAccessibilityVisible(el)).to.equal(true);
    } finally {
      if (own) Object.defineProperty(el, 'checkVisibility', own);
      else Reflect.deleteProperty(el, 'checkVisibility');
    }
  });

  it('skips unusable reflected references while preserving a later valid accessible label', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><span>Valid label</span><button aria-labelledby="">Fallback</button></div>`);
    const label = wrapper.querySelector('span')!, button = wrapper.querySelector('button')!;
    const prototype = window.Element.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'ariaLabelledByElements');
    try {
      Object.defineProperty(prototype, 'ariaLabelledByElements', { configurable: true, get() {
        return this === button ? [null, document.createTextNode('Not an element reference'), label] : descriptor?.get?.call(this);
      } });
      const result = composedAccessibilityTextResult(button);
      expect(result.text).to.equal('Valid label');
      expect(result.truncated).to.equal(false);
      expect(result.referencedElements.has(label)).to.equal(true);
    } finally {
      if (descriptor) Object.defineProperty(prototype, 'ariaLabelledByElements', descriptor);
      else Reflect.deleteProperty(prototype, 'ariaLabelledByElements');
    }
  });

  it('bounds reflected relationship reads and resolves the full name when given sufficient work', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><button aria-labelledby="">Fallback</button></div>`);
    const button = wrapper.querySelector('button')!;
    const labels = Array.from({ length: 20 }, (_, index) => {
      const label = document.createElement('span'); label.textContent = `Label ${index}`; wrapper.append(label); return label;
    });
    const reads: number[] = [];
    const references = new Proxy(labels, { get(target, key, receiver) {
      if (typeof key === 'string' && /^\d+$/.test(key)) reads.push(Number(key));
      return Reflect.get(target, key, receiver);
    } });
    const prototype = window.Element.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'ariaLabelledByElements');
    try {
      Object.defineProperty(prototype, 'ariaLabelledByElements', { configurable: true, get() {
        return this === button ? references : descriptor?.get?.call(this);
      } });
      const limited = composedAccessibilityTextResult(button, { maxNodes: 12, skipRootAncestorValidation: true });
      expect(limited.truncationReasons).to.include('nodes');
      expect(limited.text).not.to.include('Fallback');
      expect(reads.length).to.be.greaterThan(0).and.lessThan(labels.length);
      expect(Math.max(...reads)).to.be.lessThan(12);
      reads.length = 0;
      const complete = composedAccessibilityTextResult(button, { maxNodes: 256, skipRootAncestorValidation: true });
      expect(complete.text).to.equal(labels.map(label => label.textContent).join(' '));
      expect(complete.truncated).to.equal(false);
      expect(reads).to.deep.equal(labels.map((_, index) => index));
    } finally {
      if (descriptor) Object.defineProperty(prototype, 'ariaLabelledByElements', descriptor);
      else Reflect.deleteProperty(prototype, 'ariaLabelledByElements');
    }
  });

  it('fails closed when finding a closed-details summary exhausts the available node work', async () => {
    const details = await fixture<HTMLElement>(html`<details></details>`);
    for (let index = 0; index < 20; index++) details.append(document.createElement('span'));
    const summary = document.createElement('summary'); summary.textContent = 'Late summary'; details.append(summary);
    expect(isAccessibilityVisible(summary, { maxNodes: 8 })).to.equal(false);
    expect(isAccessibilityVisible(summary, { maxNodes: 128 })).to.equal(true);
    const limited = composedAccessibilityTextResult(summary, { maxNodes: 8 });
    expect(limited.text).to.equal('');
    expect(limited.truncationReasons).to.include('nodes');
    const complete = composedAccessibilityTextResult(summary, { maxNodes: 128 });
    expect(complete.text).to.equal('Late summary');
    expect(complete.truncated).to.equal(false);
  });

  it('contains an unavailable boundary visibility probe before recovering a closed-popup name', async () => {
    const popup = await fixture<HTMLElement>(html`<div part="popup" hidden><div><span>Popup label</span></div></div>`);
    const boundary = popup.firstElementChild as HTMLElement, label = boundary.firstElementChild!;
    const options = { ancestorBoundary: boundary, ignoreInheritedVisibility: true };
    expect(composedAccessibilityText(label, options)).to.equal('Popup label');
    const descriptor = Object.getOwnPropertyDescriptor(boundary, 'checkVisibility');
    try {
      Object.defineProperty(boundary, 'checkVisibility', { configurable: true, value() { throw new Error('Visibility unavailable'); } });
      expect(composedAccessibilityText(label, options)).to.equal('');
    } finally {
      if (descriptor) Object.defineProperty(boundary, 'checkVisibility', descriptor);
      else Reflect.deleteProperty(boundary, 'checkVisibility');
    }
    expect(composedAccessibilityText(label, options)).to.equal('Popup label');
  });
});

describe('observeAccessibleTextReferences', () => {
  it('accepts any observe-only observer and subscribes to referenced labels', async () => {
    const root = await fixture<HTMLDivElement>(html`<div><span id="ref-label">Name</span><h2 aria-labelledby="ref-label missing-label">x</h2></div>`);
    const heading = root.querySelector('h2')!;
    const observed: Node[] = [];
    let changed = 0;
    const references = { releases: [] as Array<() => void>, changed: () => { changed += 1; } };
    observeAccessibleTextReferences(
      { observe: (node: Node) => { observed.push(node); } },
      heading,
      composedAccessibilityTextResult(heading, { requireRendered: false }),
      references,
    );
    expect(observed.some((node) => node === root.querySelector('#ref-label'))).to.equal(true);
    const late = document.createElement('span');
    late.id = 'missing-label';
    root.append(late);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(changed).to.be.greaterThan(0);
    releaseAccessibleTextReferences(references);
  });
});

it('reports a display: contents host as laid out exactly when its parent is', async () => {
  const root = await fixture<HTMLElement>(html`<div>
    <div><span id="shown" style="display:contents">Shown</span></div>
    <div style="display:none"><span id="hidden" style="display:contents">Hidden</span></div>
  </div>`);
  expect(['shown', 'hidden'].map((id) => isHostLayoutRendered(root.querySelector(`#${id}`)!))).to.deep.equal([true, false]);
});

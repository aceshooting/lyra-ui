import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../components/lr-app-rail-group.js';
import '../components/lr-empty.js';
import '../components/lr-widget.js';
import { hasHeadingSemantics, slotHoldsHeading, slottedElements } from './heading-semantics.js';

function element(markup: string): Element {
  const template = document.createElement('template');
  template.innerHTML = markup;
  return template.content.firstElementChild!;
}

describe('heading-semantics', () => {
  it('recognizes native headings and a leading explicit heading role only', () => {
    for (const markup of ['<h1></h1>', '<h6></h6>', '<div role="heading"></div>', '<span role=" Heading presentation"></span>']) {
      expect(hasHeadingSemantics(element(markup)), markup).to.equal(true);
    }
    for (const markup of ['<h7></h7>', '<header></header>', '<div role="presentation heading"></div>', '<div></div>', '<hgroup></hgroup>']) {
      expect(hasHeadingSemantics(element(markup)), markup).to.equal(false);
    }
  });

  it('reads direct slot children before the slot exists, then the flattened assignment', () => {
    const host = document.createElement('div');
    host.innerHTML = '<h2 slot="title">A</h2><span slot="other">B</span>';
    document.body.append(host);
    try {
      expect(slottedElements(host, 'title').map((el) => el.localName)).to.deep.equal(['h2']);
      expect(slotHoldsHeading(host, 'title')).to.equal(true);
      expect(slotHoldsHeading(host, 'other')).to.equal(false);

      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = '<slot name="other"></slot>';
      expect(slotHoldsHeading(host, 'title'), 'a root not rendering the slot still reads the children').to.equal(true);
      expect(slottedElements(host, 'other').map((el) => el.localName)).to.deep.equal(['span']);
    } finally {
      host.remove();
    }
  });

  it('skips querying shadowRoot slots when no direct child targets that slot', () => {
    const host = document.createElement('div');
    host.innerHTML = '<p>Default message</p>';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<slot name="heading"></slot><slot></slot>';
    document.body.append(host);
    let slotQueries = 0;
    const originalQuery = root.querySelector.bind(root);
    root.querySelector = ((selector: string) => {
      if (selector.includes('slot[name="heading"]')) slotQueries += 1;
      return originalQuery(selector);
    }) as typeof root.querySelector;
    try {
      expect(slottedElements(host, 'heading').length).to.equal(0);
      expect(slotHoldsHeading(host, 'heading')).to.equal(false);
      expect(slotQueries, 'empty heading slot should not query shadowRoot').to.equal(0);

      const added = document.createElement('h2');
      added.slot = 'heading';
      added.textContent = 'Added later';
      host.append(added);
      expect(slotHoldsHeading(host, 'heading')).to.equal(true);
      expect(slotQueries).to.equal(1);
    } finally {
      host.remove();
    }
  });
});

for (const [name, slot] of [['lr-empty', 'heading'], ['lr-app-rail-group', 'heading'], ['lr-widget', 'label']] as const) {
  it(`${name} follows a heading role that changes in place, also after a move`, async () => {
    const root = await fixture<HTMLElement>(html`<div></div>`);
    root.innerHTML = `<${name} heading-level="3"><div slot="${slot}" role="heading" aria-level="2">Reports</div></${name}>`;
    const host = root.firstElementChild!;
    const heading = host.firstElementChild!;
    const wrapped = (): boolean => host.shadowRoot!.querySelector('[role="heading"]') !== null;
    await waitUntil(() => host.shadowRoot?.querySelector(`slot[name="${slot}"]`) && !wrapped(), 'the slotted heading owns the role');
    for (const moved of [false, true]) {
      if (moved) {
        host.remove();
        root.append(host);
      }
      heading.removeAttribute('role');
      await waitUntil(wrapped, 'the wrapper takes the role');
      heading.setAttribute('role', 'heading');
      await waitUntil(() => !wrapped(), 'the wrapper drops the role');
    }
  });
}

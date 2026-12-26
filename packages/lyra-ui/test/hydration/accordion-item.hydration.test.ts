import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';

it('corrects a server-rendered accordion item whose attributes changed before its script ran', async () => {
  const template = html`<lr-accordion-item label="Shipping" appearance="filled" icon-placement="start" heading-level="2">Body</lr-accordion-item>`;
  // Loads the definitions and checks that the unchanged item hydrates cleanly.
  await ssrFixture(template);
  const served = await ssrStaticDocument(template);
  const markup = served.body.getHTML({ shadowRoots: [...served.querySelectorAll('*')].flatMap(node => node.shadowRoot ?? []) });
  const parse = (Document as unknown as { parseHTMLUnsafe(html: string): Document }).parseHTMLUnsafe;
  const item = parse(`<!doctype html><body>${markup}`).querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('lr-accordion-item')!;
  const read = (): string => {
    const root = item.shadowRoot!;
    const base = root.querySelector('[part="accordion-item"]')!;
    return [base.getAttribute('data-appearance'), base.getAttribute('data-icon-placement'),
      root.querySelector('[part="heading"]')?.localName, root.querySelector('[part~="button"]')!.getAttribute('tabindex')].join(' ');
  };
  expect(read()).to.equal('filled start h2 0');
  item.setAttribute('appearance', 'outlined');
  item.setAttribute('icon-placement', 'end');
  item.setAttribute('heading-level', '4');
  item.setAttribute('disabled', '');
  const container = document.createElement('div');
  document.body.append(container);
  try {
    container.append(item);
    await item.updateComplete;
    await waitUntil(() => read() === 'outlined end h4 -1', 'the served presentation was never corrected');
    expect(item.shadowRoot!.querySelectorAll('[part~="button"]').length).to.equal(1);
  } finally {
    container.remove();
  }
});

it('serves a named trigger without a label, and only the slotted label when there is one', async () => {
  for (const [template, name] of [
    [html`<lr-accordion-item>Body</lr-accordion-item>`, 'Details'],
    [html`<lr-accordion-item label="Shipping">Body</lr-accordion-item>`, 'Shipping'],
    [html`<lr-accordion-item label="Shipping"><b slot="label">Returns</b>Body</lr-accordion-item>`, 'Returns'],
  ] as const) {
    const shown = (item: Element): string => {
      const label = item.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
      const slot = label.querySelector('slot')!;
      const slotted = slot.assignedNodes();
      const outside = [...label.childNodes].filter(node => node.nodeType === 3).map(node => node.textContent).join('');
      return `${slotted.length ? slotted.map(node => node.textContent).join('') : slot.textContent}${outside}`.trim();
    };
    const served = (await ssrStaticDocument(template)).querySelector('lr-accordion-item')!;
    expect(shown(served)).to.equal(name);
    expect(served.shadowRoot!.querySelector('#label')!.hasAttribute('hidden')).to.equal(false);
    expect(shown(await ssrFixture(template))).to.equal(name);
  }
});

it('shows its own label after hydration when a forwarded label slot received nothing', async () => {
  const template = html`<lr-accordion-item label="Shipping">Body</lr-accordion-item>`;
  await ssrFixture(template);
  const served = await ssrStaticDocument(template);
  const markup = served.body.getHTML({ shadowRoots: [...served.querySelectorAll('*')].flatMap(node => node.shadowRoot ?? []) });
  const parse = (Document as unknown as { parseHTMLUnsafe(html: string): Document }).parseHTMLUnsafe;
  const item = parse(`<!doctype html><body>${markup}`).querySelector<HTMLElement>('lr-accordion-item')!;
  // A forwarding slot only renders inside a component on the server, so it joins the served item here.
  item.insertAdjacentHTML('afterbegin', '<slot name="label" slot="label"></slot>');
  const container = document.createElement('div');
  document.body.append(container);
  try {
    container.append(item);
    const label = item.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
    const own = (): string => [...label.childNodes].map(node => (node.nodeType === 3 ? node.textContent!.trim() : '')).join('');
    await waitUntil(() => own() === 'Shipping', 'the label of the item is shown');
    expect(label.querySelector('#label')!.getClientRects().length).to.equal(0);
  } finally {
    container.remove();
  }
});

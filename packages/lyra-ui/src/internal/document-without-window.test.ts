import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../components/lr-button.js';
import '../components/lr-checkbox.js';
import '../components/lr-combobox.js';
import '../components/lr-details.js';
import '../components/lr-dropdown.js';
import '../components/lr-heatmap.js';
import '../components/lr-histogram.js';
import '../components/lr-input.js';
import '../components/lr-markdown.js';
import '../components/lr-radio-group.js';
import '../components/lr-scroller.js';
import '../components/lr-select.js';
import '../components/lr-slider.js';
import '../components/lr-sparkline.js';
import '../components/lr-tab-group.js';
import '../components/lr-textarea.js';
import '../components/lr-tooltip.js';
import '../components/lr-tree.js';
import '../components/lr-virtual-list.js';

type Component = HTMLElement & { updateComplete: Promise<unknown>; requestUpdate(): void };

const TAGS = ['button', 'checkbox', 'combobox', 'details', 'dropdown', 'heatmap', 'histogram', 'input', 'markdown',
  'radio-group', 'scroller', 'select', 'slider', 'sparkline', 'tab-group', 'textarea', 'tooltip', 'tree', 'virtual-list'];

async function settled(element: Component): Promise<void> {
  for (let round = 0; round < 3; round++) { await element.updateComplete; await nextFrame(); }
}

describe('components in a document that has no window', () => {
  // A template, a parsed document and an import all hold elements this way until they are shown.
  for (const name of TAGS) {
    it(`lets lr-${name} render there, and work again in a page`, async () => {
      const home = await fixture<HTMLElement>(html`<div></div>`);
      const element = document.createElement(`lr-${name}`) as Component;
      element.textContent = 'Text';
      element.setAttribute('aria-label', 'Name');
      home.append(element);
      await settled(element);
      const inert = document.implementation.createHTMLDocument('');
      inert.body.append(element);
      element.title = 'Moved';
      element.setAttribute('aria-describedby', 'note');
      element.requestUpdate();
      await settled(element);
      expect(element.ownerDocument === inert).to.equal(true);
      expect(element.shadowRoot!.childElementCount).to.be.greaterThan(0);
      home.append(element);
      await settled(element);
      expect(element.isConnected && element.shadowRoot!.childElementCount > 0).to.equal(true);
    });
  }

  it('grows a text field again after it was filled there', async () => {
    const home = await fixture<HTMLElement>(html`<div style="inline-size: 200px"></div>`);
    const element = document.createElement('lr-textarea');
    element.resize = 'auto';
    home.append(element);
    await settled(element);
    const height = (): number => element.shadowRoot!.querySelector('textarea')!.getBoundingClientRect().height;
    const empty = height();
    document.implementation.createHTMLDocument('').body.append(element);
    element.value = 'line\n'.repeat(12);
    await settled(element);
    home.append(element);
    await waitUntil(() => height() > empty * 2, 'grown field');
    expect(element.value).to.equal('line\n'.repeat(12));
  });

  it('keeps the description of a field that moves to another page', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Other page"></iframe>`);
    const home = await fixture<HTMLElement>(html`<div><p id="note">Here</p></div>`);
    const element = document.createElement('lr-input');
    element.setAttribute('aria-describedby', 'note');
    home.append(element);
    await settled(element);
    const other = frame.contentDocument!;
    other.body.innerHTML = '<p id="note">There</p>';
    const text = (): string | undefined => (element.shadowRoot!.querySelector('input') as
      HTMLInputElement & { ariaDescribedByElements?: Element[] | null }).ariaDescribedByElements?.map(({ textContent }) => textContent).join();
    other.body.append(element);
    await settled(element);
    expect(text()).to.include('There');
    home.append(element);
    await settled(element);
    expect(text()).to.include('Here');
  });
});

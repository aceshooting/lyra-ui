import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../components/lr-input.js';
import '../components/lr-number-input.js';
import '../components/lr-textarea.js';
import '../components/lr-select.js';
import '../components/lr-combobox.js';

type Described = HTMLElement & { ariaDescribedByElements?: readonly Element[] | null };

/** Element reflection differs per engine; every assertion below branches on the feature. */
const reflects = Reflect.has(Element.prototype, 'ariaDescribedByElements');

function describedIds(control: Described): string[] {
  if (reflects) return Array.from(control.ariaDescribedByElements ?? []).map(element => element.id);
  return control.getAttribute('aria-describedby')?.match(/\S+/g) ?? [];
}

const controls = [
  { tag: 'lr-input', control: 'input' },
  { tag: 'lr-number-input', control: 'input' },
  { tag: 'lr-textarea', control: 'textarea' },
  // Native-control wrappers share the projection through acquireNativeControlDescription().
  { tag: 'lr-select', control: '[part="trigger"]' },
  { tag: 'lr-combobox', control: '[part="combobox-input"]' },
] as const;

async function settle(el: HTMLElement): Promise<void> {
  await (el as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  await new Promise(resolve => requestAnimationFrame(resolve));
}

for (const { tag, control: selector } of controls) {
  describe(`${tag} host ariaDescribedByElements`, () => {
    it('forwards host element references ahead of the hint and error descriptions', async () => {
      const wrapper = await fixture<HTMLDivElement>(html`<div>
        <span id="external-first">First</span><span id="external-second">Second</span>
      </div>`);
      const el = document.createElement(tag) as Described;
      el.setAttribute('hint', 'Supporting text');
      el.setAttribute('error-text', 'Invalid value');
      wrapper.append(el);
      await settle(el);
      const control = el.shadowRoot!.querySelector<Described>(selector)!;
      const baseline = describedIds(control);
      expect(baseline.length).to.be.greaterThan(0);
      const [first, second] = [...wrapper.querySelectorAll('span')];

      el.ariaDescribedByElements = [first!];
      await settle(el);
      if (!reflects) {
        // Without element reflection nothing crosses the shadow boundary; the hint/error stay.
        expect(describedIds(control)).to.deep.equal(baseline);
        return;
      }
      await waitUntil(() => describedIds(control)[0] === 'external-first', 'first reference projected');
      expect(describedIds(control)).to.deep.equal(['external-first', ...baseline]);

      el.ariaDescribedByElements = [second!, first!];
      await settle(el);
      await waitUntil(() => describedIds(control)[0] === 'external-second', 'replaced references projected');
      expect(describedIds(control)).to.deep.equal(['external-second', 'external-first', ...baseline]);

      el.ariaDescribedByElements = null;
      await settle(el);
      await waitUntil(() => describedIds(control).length === baseline.length, 'cleared references released');
      expect(describedIds(control)).to.deep.equal(baseline);
    });

    it('reaches a description outside an enclosing shadow root, which an IDREF cannot', async () => {
      const wrapper = await fixture<HTMLDivElement>(html`<div><p id="outer-note">Outer note</p><div class="shell"></div></div>`);
      const shell = wrapper.querySelector('.shell')!.attachShadow({ mode: 'open' });
      const el = document.createElement(tag) as Described;
      el.setAttribute('hint', 'Supporting text');
      shell.append(el);
      await settle(el);
      const control = el.shadowRoot!.querySelector<Described>(selector)!;
      const baseline = describedIds(control);
      el.ariaDescribedByElements = [wrapper.querySelector('#outer-note')!];
      await settle(el);
      if (!reflects) {
        expect(describedIds(control)).to.deep.equal(baseline);
        return;
      }
      await waitUntil(() => describedIds(control)[0] === 'outer-note', 'outer reference projected');
      expect(describedIds(control)).to.deep.equal(['outer-note', ...baseline]);

      // An authored IDREF list replaces the element references, as on any element.
      el.setAttribute('aria-describedby', 'missing-id');
      await settle(el);
      await waitUntil(() => describedIds(control).length === baseline.length, 'IDREF write replaced references');
      expect(describedIds(control)).to.deep.equal(baseline);
    });

    it('leaves the inner description alone when no host references are set', async () => {
      const el = await fixture<Described>(html`<div></div>`).then(div => {
        const node = document.createElement(tag) as Described;
        node.setAttribute('hint', 'Supporting text');
        div.append(node);
        return node;
      });
      await settle(el);
      const control = el.shadowRoot!.querySelector<Described>(selector)!;
      expect(el.hasAttribute('aria-describedby')).to.equal(false);
      expect(describedIds(control).length).to.be.greaterThan(0);
    });
  });
}

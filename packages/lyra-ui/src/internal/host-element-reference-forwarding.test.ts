import { fixture, html, waitUntil } from '@open-wc/testing';
import '../components/lr-heatmap.js';
import '../components/lr-push-to-talk.js';
import '../components/lr-model-select.js';
import '../components/lr-button.js';
import '../components/lr-icon-button.js';
import '../components/lr-details.js';
import '../components/lr-accordion-item.js';
import '../components/lr-card.js';

type Relationship = 'ariaDescribedByElements' | 'ariaControlsElements';
type Reflecting = HTMLElement & Partial<Record<Relationship, readonly Element[] | null>>;

/** Element reflection differs per engine; each case skips where the platform lacks it. */
function reflects(relationship: Relationship): boolean {
  return Reflect.has(Element.prototype, relationship);
}

function ids(element: Reflecting, relationship: Relationship): string[] {
  return Array.from(element[relationship] ?? []).map(reference => reference.id);
}

async function settle(el: HTMLElement): Promise<void> {
  await (el as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  await new Promise(resolve => requestAnimationFrame(resolve));
}

const cases: ReadonlyArray<{ tag: string; control: string; relationship: Relationship }> = [
  { tag: 'lr-heatmap', control: 'canvas', relationship: 'ariaDescribedByElements' },
  { tag: 'lr-push-to-talk', control: '[part="trigger"]', relationship: 'ariaDescribedByElements' },
  { tag: 'lr-model-select', control: '[part="trigger"], [part="combobox-input"]', relationship: 'ariaDescribedByElements' },
  { tag: 'lr-button', control: '[part~="base"]', relationship: 'ariaControlsElements' },
  { tag: 'lr-icon-button', control: '[part~="button"]', relationship: 'ariaControlsElements' },
  { tag: 'lr-details', control: '[part="summary"]', relationship: 'ariaDescribedByElements' },
  { tag: 'lr-accordion-item', control: '[part~="button"]', relationship: 'ariaDescribedByElements' },
  { tag: 'lr-card', control: '[part="base"]', relationship: 'ariaDescribedByElements' },
];

for (const { tag, control: selector, relationship } of cases) {
  describe(`${tag} host ${relationship}`, () => {
    it('forwards references set on the host before the first render', async function () {
      if (!reflects(relationship)) this.skip();
      const wrapper = await fixture<HTMLDivElement>(html`<div><span id="early-ref">Early</span></div>`);
      const el = document.createElement(tag) as Reflecting;
      wrapper.append(el);
      el[relationship] = [wrapper.querySelector('#early-ref')!];
      await settle(el);
      const control = el.shadowRoot!.querySelector<Reflecting>(selector)!;
      await waitUntil(() => ids(control, relationship).includes('early-ref'), `${tag}: early reference forwarded`);
    });

    it('re-syncs when a different reference array replaces one already set', async function () {
      if (!reflects(relationship)) this.skip();
      const wrapper = await fixture<HTMLDivElement>(html`<div>
        <span id="first-ref">First</span><span id="second-ref">Second</span>
      </div>`);
      const el = document.createElement(tag) as Reflecting;
      wrapper.append(el);
      await settle(el);
      const control = el.shadowRoot!.querySelector<Reflecting>(selector)!;
      const [first, second] = [...wrapper.querySelectorAll('span')];

      el[relationship] = [first!];
      await settle(el);
      await waitUntil(() => ids(control, relationship).includes('first-ref'), `${tag}: first reference forwarded`);

      // The attribute stays '' across both assignments; only the element array changes.
      el[relationship] = [second!];
      await settle(el);
      await waitUntil(
        () => ids(control, relationship).includes('second-ref') && !ids(control, relationship).includes('first-ref'),
        `${tag}: replacement reference forwarded`,
      );

      el[relationship] = null;
      await settle(el);
      await waitUntil(
        () => !ids(control, relationship).some(id => id === 'first-ref' || id === 'second-ref'),
        `${tag}: cleared references released`,
      );
    });
  });
}

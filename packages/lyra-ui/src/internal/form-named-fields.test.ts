import { expect } from '@open-wc/testing';
import { setAnimation } from '../utilities/animation-registry.js';
import { createScopedRegistry, supportsScopedRegistries } from '../utilities/scoped-registry.js';
import { findUnscopedThemeInputs } from '../utilities/theme-scopes.js';
import { activeFocusFromHost, isFocusLost } from './active-element.js';
import { findDeclarativeAction, isDeclarativeActionInert, registerDeclarativeOverlay } from './declarative-overlay-action.js';
import { ownRegistry, registryForRoot, scopeOf } from './definition-registry.js';
import { observeAncestorFences } from './engine-admission.js';
import { findFixedContainingBlockAncestor } from './fixed-containing-block.js';
import { collectComposedFocusTargets } from './focus-navigation.js';
import { idReferenceRecordsMatter } from './id-reference-records.js';
import { observeReducedMotion } from './motion-observer.js';
import { hasSlotContent, slotContentKindOf } from './slot-content.js';
import { nextNodeWithin } from './text-selection.js';

// A form answers a read of any of these with its field of that name.
const FIELDS = [
  'attributes', 'childElementCount', 'childNodes', 'children', 'closest', 'contains', 'customElementRegistry', 'customElements',
  'firstChild', 'firstElementChild',
  'getAttribute', 'getRootNode', 'id', 'isConnected', 'lastElementChild', 'localName', 'matches', 'namespaceURI', 'nextElementSibling',
  'nextSibling', 'nodeType', 'ownerDocument', 'parentElement', 'parentNode', 'previousElementSibling', 'querySelector',
  'querySelectorAll', 'shadowRoot', 'style', 'tagName', 'textContent',
];

describe('a form with a field named like a member of its node', () => {
  for (const name of FIELDS) {
    it(name, async () => {
      const host = document.createElement('div');
      host.attachShadow({ mode: 'open' }).innerHTML = '<slot></slot>';
      host.innerHTML = `<form data-lr-theme-scope id="order" tabindex="-1" data-dialog="open x" style="transform: translateX(0); --lr-theme-color-focus: red"
        >text<input name="${name}"><button type="button">Save</button></form><b>after</b>`;
      const form = host.querySelector('form')!;
      const button = host.querySelector('button')!;
      const after = host.querySelector('b')!;
      document.body.append(host);
      const added = document.createElement('div');
      let releaseMotion = (): void => {};
      let releaseFences = (): void => {};
      try {
        const records = [{ type: 'childList', addedNodes: [form], removedNodes: [] }] as unknown as MutationRecord[];
        expect(idReferenceRecordsMatter(records, new Set(['none']), new Set([button])), 'holds a reference').to.equal(true);
        expect(idReferenceRecordsMatter(records, new Set(['none']), new Set([after]))).to.equal(false);
        expect(idReferenceRecordsMatter(records, new Set(['order']), new Set())).to.equal(true);

        let fences = 0;
        releaseFences = observeAncestorFences(button, () => { fences += 1; });
        form.toggleAttribute('hidden', true);
        await new Promise((resolve) => setTimeout(resolve));
        form.toggleAttribute('hidden', false);
        expect(fences, 'a change on the form is reported').to.equal(1);

        // A record that adds the form runs through the shared motion observer without an error.
        releaseMotion = observeReducedMotion(button, () => {});
        document.body.append(added);
        added.append(form);
        host.prepend(form);
        await new Promise((resolve) => setTimeout(resolve));

        expect(findFixedContainingBlockAncestor(button) === form, 'containing block').to.equal(true);
        expect(findDeclarativeAction([button, form, window], 'data-dialog') === form, 'action on the path').to.equal(true);
        expect(isDeclarativeActionInert(button), 'an action inside the form').to.equal(false);
        after.id = 'x';
        let opened = 0;
        const releaseOverlay = registerDeclarativeOverlay(after, { kind: () => 'dialog', open: () => { opened += 1; }, close() {} });
        button.click();
        releaseOverlay();
        expect(opened, 'the form as the trigger').to.equal(1);
        expect(collectComposedFocusTargets(host).elements.includes(button), 'focus order').to.equal(true);
        expect(slotContentKindOf([form])).to.equal(1);
        expect(hasSlotContent(host)).to.equal(true);
        expect(nextNodeWithin(host, form, true)?.nodeValue).to.equal('text');
        expect(nextNodeWithin(host, form, false) === after).to.equal(true);
        expect(findUnscopedThemeInputs(form).length, 'a marked theme scope').to.equal(0);
        form.removeAttribute('data-lr-theme-scope');
        expect(findUnscopedThemeInputs(form).length, 'without the marker').to.equal(1);
        expect(registryForRoot(form)).to.equal(customElements);
        expect(ownRegistry(form)).to.equal(customElements);
        expect(scopeOf(form)).to.equal(undefined);
        setAnimation(form, 'test.form', null)();
        HTMLElement.prototype.focus.call(form);
        expect(activeFocusFromHost(form) === form, 'focused form').to.equal(true);
        expect(isFocusLost(form, document)).to.equal(false);
        if (supportsScopedRegistries()) {
          const { creationScope } = createScopedRegistry({});
          const fragment = document.createDocumentFragment();
          fragment.append(form.cloneNode(true));
          expect(creationScope.importNode(fragment, true).childNodes.length).to.equal(1);
          expect(Node.prototype.hasChildNodes.call(creationScope.importNode(form, true))).to.equal(true);
          fragment.append(document.createElement('x-missing'));
          expect(() => creationScope.importNode(fragment, true)).to.throw('x-missing');
        }
      } finally {
        releaseFences();
        releaseMotion();
        host.remove();
        added.remove();
      }
    });
  }
});

import { expect, fixture, html } from '@open-wc/testing';
import { html as litHtml } from 'lit';
import { LyraElement } from '../internal/lyra-element.js';
import { LyraChangeReview } from '../components/agent-tools/change-review/change-review.class.js';
import { LyraDiffView } from '../components/utility/diff-view/diff-view.class.js';
import { createScopedRegistry, supportsScopedRegistries, type LyraScopedAcceptedConstructor, type LyraScopedDefinitions, type LyraScopedElementConstructor, type LyraScopedRegistry } from './scoped-registry.js';
import type { LyraLoadedScopedRegistry } from './scoped-registry-loader.js';
import { isRegisteredLyraElement } from '../internal/prefix.js';
import type {} from '../all.js';
import type { LyraTreeItem } from '../components/data/tree/tree-item.class.js';

// Type contract: a scope accepts the class of every component, and no other element.
type LyraTag = Extract<keyof HTMLElementTagNameMap, `lr-${string}`>;
type ClassOf<T> = { new (): T; readonly prototype: T };
type Refused = { [Tag in LyraTag]: ClassOf<HTMLElementTagNameMap[Tag]> extends LyraScopedAcceptedConstructor ? never : Tag }[LyraTag];
const refusedTags: [Refused] extends [never] ? true : Refused = true;
const treeItemIsAccepted: typeof LyraTreeItem extends LyraScopedAcceptedConstructor ? true : false = true;
const plainElementIsAccepted: typeof HTMLElement extends LyraScopedAcceptedConstructor ? true : false = false;

// Every created element has its own type and is a LyraElement, from classes and from the loader.
// `keyof` rules out `never`, which would match everything.
type Complete<Made, Own> = [Made] extends [Own & LyraElement<any>] ? ('hasUpdated' | 'renderRoot') extends keyof Made ? [Made] extends [never] ? false : true : false : false;
declare const direct: LyraScopedRegistry<{ [Tag in LyraTag]: ClassOf<HTMLElementTagNameMap[Tag]> }>;
declare const loaded: LyraLoadedScopedRegistry;
declare const untyped: LyraScopedRegistry;
type Incomplete = { [Tag in LyraTag]:
  Complete<ReturnType<typeof direct.createElement<Tag>>, HTMLElementTagNameMap[Tag]> extends true
    ? Complete<ReturnType<typeof loaded.createElement<Tag>>, HTMLElementTagNameMap[Tag]> extends true ? never : Tag
    : Tag }[LyraTag];
const incompleteTags: [Incomplete] extends [never] ? true : Incomplete = true;
const unnamedElement: Complete<ReturnType<typeof untyped.createElement<string>>, LyraElement<any>> = true;
const constructed: Complete<InstanceType<LyraScopedElementConstructor>, LyraElement<any>> = true;
const scopesStayAssignable: [typeof direct, typeof loaded] extends [LyraScopedRegistry, LyraScopedRegistry] ? true : false = true;
// Generic callers keep both views of the element.
export function createIn<D extends LyraScopedDefinitions, N extends keyof D & string>(scope: LyraScopedRegistry<D>, name: N): [LyraElement<any>, InstanceType<D[N]>] {
  const element = scope.createElement(name);
  return [element, element];
}
void [refusedTags, treeItemIsAccepted, plainElementIsAccepted, incompleteTags, unnamedElement, constructed, scopesStayAssignable];

class ScopedChild extends LyraElement { override render() { return litHtml`<span>Scoped child</span>`; } }
class ScopedParent extends LyraElement { override render() { return litHtml`<scope-child></scope-child>`; } }

describe('optional scoped registries', () => {
  for (const unavailable of ['missing', 'throwing'] as const) {
    it(`refuses scoped construction when the native registry constructor is ${unavailable}`, () => {
      const original = Object.getOwnPropertyDescriptor(window, 'CustomElementRegistry');
      try {
        Object.defineProperty(window, 'CustomElementRegistry', { configurable: true,
          value: unavailable === 'missing' ? undefined : class { constructor() { throw new TypeError('Native scoped registries unavailable'); } },
        });
        expect(supportsScopedRegistries()).to.equal(false);
        expect(() => createScopedRegistry({ 'scope-child': ScopedChild })).to.throw('not supported');
        expect(customElements.get('scope-child') === undefined).to.equal(true);
      } finally {
        if (original) Object.defineProperty(window, 'CustomElementRegistry', original);
        else Reflect.deleteProperty(window, 'CustomElementRegistry');
      }
    });
  }

  it('rejects non-element definitions before reserving their scoped name', function () {
    if (!supportsScopedRegistries()) this.skip();
    const scope = createScopedRegistry({});
    for (const invalid of [{}, () => {}, class extends HTMLElement {}]) {
      expect(() => scope.define('scope-valid-after-refusal', invalid as unknown as LyraScopedElementConstructor)).to.throw(TypeError);
      expect(scope.registry.get('scope-valid-after-refusal') === undefined).to.equal(true);
    }
    scope.define('scope-valid-after-refusal', ScopedChild);
    expect(scope.createElement('scope-valid-after-refusal') instanceof ScopedChild).to.equal(true);
  });

  it('checks element roots and only the descendants requested by a clone', function () {
    if (!supportsScopedRegistries()) this.skip();
    const scope = createScopedRegistry({ 'scope-child': ScopedChild });
    const template = document.createElement('template');
    template.innerHTML = '<scope-child><scope-missing></scope-missing></scope-child>';
    const original = template.content.firstElementChild!;
    const shallow = scope.creationScope.importNode(original);
    expect(shallow.localName).to.equal('scope-child');
    expect(shallow.children.length).to.equal(0);
    expect(shallow instanceof ScopedChild).to.equal(true);
    expect(() => scope.creationScope.importNode(original, true)).to.throw('scope-missing');
    expect(() => scope.creationScope.importNode(original.firstElementChild!)).to.throw('scope-missing');
    expect(original.children.length).to.equal(1);
    expect(customElements.get('scope-missing') === undefined).to.equal(true);
  });

  it('rejects a foreign-document shadow root after adoption without changing either global registry', function () {
    if (!supportsScopedRegistries()) this.skip();
    const scope = createScopedRegistry({ 'scope-child': ScopedChild });
    const child = scope.createElement('scope-child');
    const foreign = document.implementation.createHTMLDocument('');
    foreign.adoptNode(child);
    expect(() => child.attachShadow({ mode: 'open' })).to.throw('target document');
    expect(child.shadowRoot === null).to.equal(true);
    expect(customElements.get('scope-child') === undefined).to.equal(true);
    document.adoptNode(child);
    expect(child.attachShadow({ mode: 'open' }).host === child).to.equal(true);
  });

  it('reports unsupported native platforms and refuses implicit global fallback', () => {
    expect(typeof supportsScopedRegistries()).to.equal('boolean');
    if (!supportsScopedRegistries()) expect(() => createScopedRegistry({ 'scope-child': ScopedChild })).to.throw('Scoped custom element registries');
  });

  it('keeps nested template children in their own registry without global definitions', async function () {
    if (!supportsScopedRegistries()) this.skip();
    const scope = createScopedRegistry({ 'scope-parent': ScopedParent, 'scope-child': ScopedChild });
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const parent = scope.createElement('scope-parent');
    scope.attachShadow(host).append(parent);
    await parent.updateComplete;
    const child = parent.shadowRoot!.querySelector('scope-child')!;
    expect(child instanceof ScopedChild).to.equal(true);
    expect(customElements.get('scope-child') === undefined).to.equal(true);
    expect((child as ScopedChild).ownerDocument === document).to.equal(true);
  });

  it('leaves an element of the page in the first render of a component to the page', async function () {
    if (!supportsScopedRegistries()) this.skip();
    const made = document.createElement('scope-page-made');
    class Showing extends LyraElement { override render(): unknown { return litHtml`<p>${made}</p>`; } }
    const el = createScopedRegistry({ 'scope-showing': Showing }).createElement('scope-showing');
    document.body.append(el);
    try {
      await el.updateComplete;
      class PageMade extends HTMLElement {}
      customElements.define('scope-page-made', PageMade);
      expect(made.isConnected).to.equal(true);
      expect(made instanceof PageMade).to.equal(true);
    } finally { el.remove(); }
  });

  it('counts scoped definitions as library components, so their roots never take the token layer on demand', async function () {
    if (!supportsScopedRegistries()) this.skip();
    const scope = createScopedRegistry({ 'scope-parent': ScopedParent, 'scope-child': ScopedChild });
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const parent = scope.createElement('scope-parent');
    scope.attachShadow(host).append(parent);
    await parent.updateComplete;
    const child = parent.shadowRoot!.querySelector('scope-child')!;
    expect(isRegisteredLyraElement(parent), 'created by the factory').to.equal(true);
    expect(isRegisteredLyraElement(child), 'cloned from a scoped template').to.equal(true);
    class UnlistedChild extends LyraElement {}
    customElements.define('scope-unlisted-global', UnlistedChild);
    expect(isRegisteredLyraElement(document.createElement('scope-unlisted-global')), 'an application definition stays foreign').to.equal(false);
  });

  it('supports independent versions of a tag and predictable late definitions', async function () {
    if (!supportsScopedRegistries()) this.skip();
    class OtherChild extends LyraElement { override render() { return litHtml`<span>Other child</span>`; } }
    const first = createScopedRegistry({ 'scope-child': ScopedChild });
    const second = createScopedRegistry({ 'scope-child': OtherChild });
    expect(first.createElement('scope-child') instanceof ScopedChild).to.equal(true);
    expect(second.createElement('scope-child') instanceof OtherChild).to.equal(true);
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const shadow = first.attachShadow(host);
    shadow.innerHTML = '<scope-late></scope-late>';
    first.define('scope-late', ScopedChild);
    first.define('scope-late', ScopedChild);
    const late = shadow.querySelector('scope-late')!;
    expect(late instanceof ScopedChild).to.equal(true);
    expect(() => first.define('scope-late', OtherChild)).to.throw();
  });

  it('composes a real Lyra review and diff from class-only definitions', async function () {
    if (!supportsScopedRegistries()) this.skip();
    const scope = createScopedRegistry({ 'lr-change-review': LyraChangeReview, 'lr-diff-view': LyraDiffView });
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const review = scope.createElement('lr-change-review');
    review.files = [{ id: 'file', path: 'file.txt', hunks: [{ id: 'hunk', before: 'before', after: 'after' }] }];
    scope.attachShadow(host).append(review);
    await review.updateComplete;
    expect(review.shadowRoot!.querySelector('lr-diff-view') instanceof LyraDiffView).to.equal(true);
  });

  it('isolates global conflicts and refuses attaching to a foreign document', function () {
    if (!supportsScopedRegistries()) this.skip();
    class GlobalConflict extends HTMLElement {}
    // A retried attempt reuses the first attempt's global definition.
    if (!customElements.get('scope-conflict')) customElements.define('scope-conflict', GlobalConflict);
    const Conflict = customElements.get('scope-conflict');
    const scope = createScopedRegistry({ 'scope-conflict': ScopedChild });
    expect(scope.createElement('scope-conflict') instanceof ScopedChild).to.equal(true);
    expect(customElements.get('scope-conflict') === Conflict).to.equal(true);
    const foreign = document.implementation.createHTMLDocument('');
    expect(() => scope.attachShadow(foreign.createElement('div'))).to.throw('target document');
    const foreignScope = createScopedRegistry({ 'scope-child': ScopedChild }, { document: foreign });
    const foreignChild = foreignScope.createElement('scope-child');
    expect(foreignChild.ownerDocument === foreign).to.equal(true);
    expect(foreignChild instanceof ScopedChild, 'constructed, not left as an unknown element').to.equal(true);
  });

  it('constructs scoped elements for a frame document whose own global registry defines the same tag', async function () {
    if (!supportsScopedRegistries()) this.skip();
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const frameDocument = frame.contentDocument!;
    const frameWindow = frameDocument.defaultView as Window & typeof globalThis;
    frameWindow.customElements.define('scope-child', class extends frameWindow.HTMLElement {});
    const scope = createScopedRegistry({ 'scope-parent': ScopedParent, 'scope-child': ScopedChild }, { document: frameDocument });
    const parent = scope.createElement('scope-parent');
    expect(parent instanceof ScopedParent).to.equal(true);
    expect(parent.ownerDocument === frameDocument).to.equal(true);
    scope.attachShadow(frameDocument.body.appendChild(frameDocument.createElement('div'))).append(parent);
    await parent.updateComplete;
    expect(parent.shadowRoot!.querySelector('scope-child') instanceof ScopedChild).to.equal(true);
  });

  it('rejects missing template dependencies instead of consulting global definitions', function () {
    if (!supportsScopedRegistries()) this.skip();
    const scope = createScopedRegistry({ 'scope-parent': ScopedParent });
    const template = document.createElement('template');
    template.innerHTML = '<scope-child></scope-child>';
    expect(() => scope.creationScope.importNode(template.content, true)).to.throw('scope-child');
    expect(() => scope.createElement('missing-tag')).to.throw('missing-tag');
  });

  describe('a library component whose scope lacks an element', () => {
    class Needy extends LyraElement { override render() { return litHtml`<p>Text</p><lr-scope-part .note=${'kept'}></lr-scope-part>`; } }
    class Part extends LyraElement { declare note: string; override render() { return litHtml`<i>Part</i>`; } }
    async function mounted(scope: ReturnType<typeof createScopedRegistry>, count: number, check: (hosts: LyraElement[], errors: string[]) => Promise<void>): Promise<void> {
      const errors: string[] = [];
      const report = console.error;
      console.error = (...args: unknown[]) => void errors.push(args.map(String).join(' '));
      const hosts = Array.from({ length: count }, () => scope.createElement('lr-scope-needy'));
      try {
        document.body.append(...hosts);
        await Promise.all(hosts.map((host) => host.updateComplete));
        await check(hosts, errors);
      } finally {
        console.error = report;
        for (const host of hosts) host.remove();
      }
    }
    const pause = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 20); });
    before(function () { if (!supportsScopedRegistries()) this.skip(); });

    it('renders without it, reports it once, and takes it once it is defined', async () => {
      const scope = createScopedRegistry({ 'lr-scope-needy': Needy });
      await mounted(scope, 2, async (hosts, errors) => {
        const parts = hosts.map((host) => host.shadowRoot!.querySelector('lr-scope-part')!);
        expect(hosts.map((host) => host.shadowRoot!.textContent)).to.deep.equal(['Text', 'Text']);
        await pause();
        expect(errors.length).to.equal(1);
        expect(errors[0]).to.include('<lr-scope-needy> needs <lr-scope-part>').and.to.include("define('lr-scope-part'");
        scope.define('lr-scope-part', Part);
        for (const [i, part] of parts.entries()) {
          expect(hosts[i]!.shadowRoot!.querySelector('lr-scope-part') === part, 'the same element').to.equal(true);
          expect(part instanceof Part).to.equal(true);
          await (part as Part).updateComplete;
          expect(part.shadowRoot!.textContent).to.equal('Part');
          expect((part as Part).note).to.equal('kept');
        }
        expect(customElements.get('lr-scope-part') === undefined).to.equal(true);
      });
    });

    it('stays silent when the definition follows the render at once', async () => {
      const scope = createScopedRegistry({ 'lr-scope-needy': Needy });
      await mounted(scope, 1, async (_hosts, errors) => {
        scope.define('lr-scope-part', Part);
        await pause();
        expect(errors).to.deep.equal([]);
      });
    });

    it('reports it when the component was away at first and comes back', async () => {
      const scope = createScopedRegistry({ 'lr-scope-needy': Needy });
      await mounted(scope, 1, async ([host], errors) => {
        host!.remove();
        await pause();
        expect(errors, 'nothing while it is away').to.deep.equal([]);
        document.body.append(host!);
        await pause();
        expect(errors.length).to.equal(1);
      });
    });

    it('still throws for a template and an element that the application makes itself', () => {
      const scope = createScopedRegistry({ 'lr-scope-needy': Needy });
      const template = document.createElement('template');
      template.innerHTML = '<lr-scope-part></lr-scope-part>';
      expect(() => scope.creationScope.importNode(template.content, true)).to.throw('lr-scope-part');
      expect(() => scope.createElement('lr-scope-part')).to.throw('lr-scope-part');
    });

    it('still rejects the render of a component of the application', async () => {
      const element = createScopedRegistry({ 'scope-needy': Needy }).createElement('scope-needy');
      document.body.append(element);
      try {
        const failure = await element.updateComplete.then(() => '', String);
        expect(failure).to.include('lr-scope-part');
      } finally { element.remove(); }
    });
  });
});

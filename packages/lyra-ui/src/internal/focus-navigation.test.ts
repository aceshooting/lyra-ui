import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { cancelDeferredFocusReturn, scheduleDeferredFocusReturn } from './deferred-focus-return.js';
import {
  applyComposedFocusRepair,
  captureComposedFocusRepair,
  deferComposedFocusRepair,
  focusFirstAvailable,
  isActionableElement,
  isComposedFocusAvailable,
  isComposedSubtreeAvailable,
  isComposedSubtreeExcluded,
  isSemanticActionElement,
  nextHostUpdateOpportunity,
  repairComposedFocus,
  repairUnavailableControlFocus,
} from './focus-navigation.js';
import {
  collectComposedAutofocusElements,
  collectComposedFocusTargets,
  nearestExternalFocusTarget,
} from './focus-traversal.js';

it('hands focus to a replacement committed while the owner document is hidden', async () => {
  const root = await fixture<HTMLElement>(html`<div><section id="owner"><button id="bridge">Bridge</button></section></div>`);
  const owner = root.querySelector<HTMLElement>('#owner')!;
  const bridge = root.querySelector<HTMLElement>('#bridge')!;
  const replacement = document.createElement('button');
  replacement.textContent = 'Replacement';
  await focusByKeyboard(bridge);
  const hidden = Object.getOwnPropertyDescriptor(document, 'hidden');
  Object.defineProperty(document, 'hidden', { configurable: true, value: true });
  try {
    deferComposedFocusRepair(owner, bridge, () => replacement);
    queueMicrotask(() => { root.append(replacement); });
    await waitUntil(() => document.activeElement === replacement, 'the replacement receives focus without a paint');
  } finally {
    if (hidden) Object.defineProperty(document, 'hidden', hidden);
    else Reflect.deleteProperty(document, 'hidden');
  }
});

it('allows a document without a window to commit its queued DOM update', async () => {
  const owner = document.implementation.createHTMLDocument('Static content');
  const result = nextHostUpdateOpportunity(owner);
  queueMicrotask(() => { owner.body.textContent = 'Replacement'; });
  await result;
  expect(owner.body.textContent).to.equal('Replacement');
});

it('resolves a lazy repair candidate only while focus is inside the owner', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div><section id="owner"><button id="inside">Inside</button></section><button id="candidate">Candidate</button></div>
  `);
  const owner = root.querySelector<HTMLElement>('#owner')!;
  let calls = 0;
  const lazy = (): HTMLElement | null => {
    calls += 1;
    return nearestExternalFocusTarget(owner);
  };

  root.querySelector<HTMLButtonElement>('#candidate')!.focus();
  expect(captureComposedFocusRepair(owner, lazy)).to.equal(null);
  expect(calls).to.equal(0);

  root.querySelector<HTMLButtonElement>('#inside')!.focus();
  const repair = captureComposedFocusRepair(owner, lazy);
  expect(calls).to.equal(1);
  expect(repair?.candidate.id).to.equal('candidate');
});

it('repairs focus after an owned focused branch disappears without overriding newer focus', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div><section id="owner"><button id="inside">Inside</button></section><button id="candidate">Candidate</button><button id="newer">Newer</button></div>
  `);
  const owner = root.querySelector<HTMLElement>('#owner')!;
  const inside = root.querySelector<HTMLButtonElement>('#inside')!;
  const candidate = root.querySelector<HTMLButtonElement>('#candidate')!;
  const newer = root.querySelector<HTMLButtonElement>('#newer')!;

  inside.focus();
  const repair = captureComposedFocusRepair(owner, candidate);
  expect(repair === null).to.equal(false);
  owner.remove();
  expect(applyComposedFocusRepair(repair!)).to.equal(true);
  expect(root.ownerDocument.activeElement?.id).to.equal('candidate');

  root.prepend(owner);
  inside.focus();
  const guarded = captureComposedFocusRepair(owner, candidate)!;
  newer.focus();
  owner.remove();
  expect(applyComposedFocusRepair(guarded)).to.equal(false);
  expect(root.ownerDocument.activeElement?.id).to.equal('newer');
});

it('does not capture unrelated focus and revalidates a repair candidate', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div><section id="owner"><button id="inside">Inside</button></section><button id="candidate">Candidate</button></div>
  `);
  const owner = root.querySelector<HTMLElement>('#owner')!;
  const inside = root.querySelector<HTMLButtonElement>('#inside')!;
  const candidate = root.querySelector<HTMLButtonElement>('#candidate')!;

  candidate.focus();
  expect(captureComposedFocusRepair(owner, candidate)).to.equal(null);
  inside.focus();
  const repair = captureComposedFocusRepair(owner, candidate)!;
  candidate.inert = true;
  expect(applyComposedFocusRepair(repair)).to.equal(false);
  expect(root.ownerDocument.activeElement?.id).to.equal('inside');
});

it('accepts a replacement candidate that only exists when the repair is applied', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div><section id="owner"><button id="inside">Inside</button></section><button id="fallback">Fallback</button></div>
  `);
  const owner = root.querySelector<HTMLElement>('#owner')!;
  const inside = root.querySelector<HTMLButtonElement>('#inside')!;
  const fallback = root.querySelector<HTMLButtonElement>('#fallback')!;
  inside.focus();
  const repair = captureComposedFocusRepair(owner, fallback)!;
  owner.remove();
  const replacement = document.createElement('button');
  replacement.id = 'replacement';
  root.prepend(replacement);

  expect(applyComposedFocusRepair(repair, replacement)).to.equal(true);
  expect(root.ownerDocument.activeElement?.id).to.equal('replacement');
});

it('defers a return-focus thunk until the host has had a chance to react, then applies it', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div><section id="owner"><button id="bridge">Bridge</button></section></div>
  `);
  const owner = root.querySelector<HTMLElement>('#owner')!;
  const bridge = root.querySelector<HTMLButtonElement>('#bridge')!;
  bridge.focus();

  let target: HTMLButtonElement | null = null;
  deferComposedFocusRepair(owner, bridge, () => target);
  // No focus gap: the synchronous park (the caller's job, not this function's) already landed on
  // the bridge, and nothing here moves focus again until the deferred window elapses.
  expect(root.ownerDocument.activeElement?.id).to.equal('bridge');

  // The host creates the real target only after the current task -- the documented motivating
  // case, where a reactive host's own re-render lands asynchronously relative to this call.
  target = document.createElement('button');
  target.id = 'recreated';
  root.appendChild(target);

  await nextHostUpdateOpportunity();
  await nextHostUpdateOpportunity();
  expect(root.ownerDocument.activeElement?.id).to.equal('recreated');
});

it('a deferred return-focus thunk gives up quietly when the target never appears', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div><section id="owner"><button id="bridge">Bridge</button></section></div>
  `);
  const owner = root.querySelector<HTMLElement>('#owner')!;
  const bridge = root.querySelector<HTMLButtonElement>('#bridge')!;
  bridge.focus();

  deferComposedFocusRepair(owner, bridge, () => null);
  await nextHostUpdateOpportunity();
  await nextHostUpdateOpportunity();
  expect(root.ownerDocument.activeElement?.id, 'focus stays on the bridge, not lost to <body>').to.equal(
    'bridge',
  );
});

it('a deferred return-focus thunk never overrides a focus move made in the meantime', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div>
      <section id="owner"><button id="bridge">Bridge</button></section>
      <button id="elsewhere">Elsewhere</button>
    </div>
  `);
  const owner = root.querySelector<HTMLElement>('#owner')!;
  const bridge = root.querySelector<HTMLButtonElement>('#bridge')!;
  const elsewhere = root.querySelector<HTMLButtonElement>('#elsewhere')!;
  bridge.focus();

  const target = document.createElement('button');
  target.id = 'recreated';
  deferComposedFocusRepair(owner, bridge, () => target);
  root.appendChild(target);
  // A genuinely newer focus move -- the host's own autofocus, or the user tabbing away -- before
  // the deferred window elapses.
  elsewhere.focus();

  await nextHostUpdateOpportunity();
  await nextHostUpdateOpportunity();
  expect(root.ownerDocument.activeElement?.id, 'the newer focus move was not overridden').to.equal(
    'elsewhere',
  );
});

it('a deferred return-focus thunk still rescues focus after the bridge\'s own branch is removed', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div><section id="owner"><button id="bridge">Bridge</button></section></div>
  `);
  const owner = root.querySelector<HTMLElement>('#owner')!;
  const bridge = root.querySelector<HTMLButtonElement>('#bridge')!;
  bridge.focus();

  const target = document.createElement('button');
  target.id = 'recreated';
  deferComposedFocusRepair(owner, bridge, () => target);
  // The host removes the bridge's entire branch (the confirm-bar's own unmount, an overlay's own
  // panel teardown, ...), which drops focus to `<body>` synchronously -- not a genuinely newer
  // focus move, so it must not block the rescue.
  owner.remove();
  root.appendChild(target);

  await nextHostUpdateOpportunity();
  await nextHostUpdateOpportunity();
  expect(document.activeElement?.id).to.equal('recreated');
});

it('rediscovers every managed native stop after a roving owner assigns tabindex -1', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div>
      <button id="first-managed" tabindex="-1">First</button>
      <span id="decoration">Decoration</span>
      <button id="second-managed" tabindex="-1">Second</button>
    </div>
  `);

  const result = collectComposedFocusTargets(root, { mode: 'programmatic' });
  expect(result.elements.map((element) => element.id)).to.deep.equal([
    'first-managed',
    'second-managed',
  ]);
  expect(result.truncated).to.equal(false);
});

it('uses owner-realm brands for native and ARIA actionability', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const foreignButton = frame.contentDocument!.createElement('button');
  frame.contentDocument!.body.append(foreignButton);
  const roleAction = frame.contentDocument!.createElement('div');
  roleAction.setAttribute('role', 'menuitemcheckbox');
  frame.contentDocument!.body.append(roleAction);
  const decoration = frame.contentDocument!.createElement('span');

  expect(foreignButton instanceof HTMLElement).to.equal(false);
  expect(isActionableElement(foreignButton)).to.equal(true);
  expect(isActionableElement(roleAction)).to.equal(true);
  expect(isActionableElement(decoration)).to.equal(false);
  expect(collectComposedFocusTargets(frame.contentDocument!.body, { mode: 'programmatic' }).elements.length)
    .to.equal(2);
});

it('classifies realm-neutral sequential tabindex stops while retaining managed actions at -1', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  frame.contentDocument!.body.innerHTML = `
    <span id="zero" tabindex="0">Zero</span>
    <span id="positive" tabindex="3">Positive</span>
    <span id="negative" tabindex="-1">Negative</span>
    <button id="managed-native" tabindex="-1">Native</button>
    <span id="managed-aria" role="button" tabindex="-1">ARIA</span>
  `;
  const element = (id: string): Element => frame.contentDocument!.getElementById(id)!;

  expect(isActionableElement(element('zero'))).to.equal(true);
  expect(isActionableElement(element('positive'))).to.equal(true);
  expect(isActionableElement(element('negative'))).to.equal(false);
  expect(isActionableElement(element('managed-native'))).to.equal(true);
  expect(isActionableElement(element('managed-aria'))).to.equal(true);
});

it('classifies the complete native trigger vocabulary without structural lookalikes', () => {
  const root = document.createElement('div');
  root.innerHTML = `
    <a id="native-anchor" href="#target"></a>
    <map><area id="native-area" href="#target"></map>
    <details><summary id="native-summary"></summary></details>
    <iframe id="native-frame"></iframe><embed id="native-embed">
    <object id="native-object" data="data:text/html,Loaded"></object>
    <audio id="native-audio" controls></audio><video id="native-video" controls></video>
    <input id="native-input"><select id="native-select"></select><textarea id="native-textarea"></textarea>
  `;
  for (const id of [
    'native-anchor',
    'native-area',
    'native-summary',
    'native-frame',
    'native-embed',
    'native-object',
    'native-audio',
    'native-video',
    'native-input',
    'native-select',
    'native-textarea',
  ]) {
    expect(isActionableElement(root.querySelector(`#${id}`)!), id).to.equal(true);
  }
  const orphanArea = document.createElement('area');
  orphanArea.href = '#target';
  const orphanSummary = document.createElement('summary');
  expect(isActionableElement(orphanArea)).to.equal(false);
  expect(isActionableElement(orphanSummary)).to.equal(false);
  expect(isActionableElement({ localName: 'button' } as unknown as Element)).to.equal(false);
});

it('uses resolved native semantics and the first recognized ARIA role', async () => {
  const root = await fixture<HTMLElement>(html`
    <div>
      <embed id="embed-action" src="about:blank" />
      <input id="resolved-text-input" type=" hidden " />
      <span id="invalid-editable" contenteditable=" true ">Invalid editable token</span>
      <span id="valid-editable" contenteditable>Editable</span>
      <span id="non-widget-first" role="note button">Note</span>
      <span id="newer-non-widget-first" role="mark button">Mark</span>
      <span id="widget-after-unknown" role="unknown button">Button</span>
      <span id="progress-widget" role="progressbar">Progress</span>
      <span id="tabpanel-widget" role="tabpanel">Panel</span>
    </div>
  `);
  const element = (id: string): Element => root.querySelector(`#${id}`)!;

  expect(isSemanticActionElement(element('embed-action'))).to.equal(true);
  expect(isSemanticActionElement(element('resolved-text-input'))).to.equal(true);
  expect(isSemanticActionElement(element('invalid-editable'))).to.equal(false);
  expect(isSemanticActionElement(element('valid-editable'))).to.equal(true);
  expect(isSemanticActionElement(element('non-widget-first'))).to.equal(false);
  expect(isSemanticActionElement(element('newer-non-widget-first'))).to.equal(false);
  expect(isSemanticActionElement(element('widget-after-unknown'))).to.equal(true);
  expect(isSemanticActionElement(element('progress-widget'))).to.equal(false);
  expect(isSemanticActionElement(element('tabpanel-widget'))).to.equal(false);
});

it('matches native summary, editing-host, ARIA, SVG-link, and empty-object semantics', async () => {
  const root = await fixture<HTMLElement>(html`
    <div>
      <details open>
        <summary id="first-summary">First summary</summary>
        <summary id="second-summary">Second summary</summary>
      </details>
      <summary id="orphan-summary">Orphan summary</summary>
      <div id="outer-editable" contenteditable>
        <span id="nested-editable" contenteditable>Nested editable</span>
        <span id="invalid-inherited-editable" contenteditable=" true ">Invalid inherited editable</span>
        <span id="managed-nested-editable" contenteditable tabindex="0">Managed nested editable</span>
        <span contenteditable="false">
          <span id="reentered-editable" contenteditable>Re-entered editing host</span>
        </span>
      </div>
      <span id="progress-role" role="progressbar" aria-valuenow="50">Progress</span>
      <span id="tabpanel-role" role="tabpanel">Panel</span>
      <span id="switch-role" role="switch">Switch</span>
      <svg><a id="xlink-action" xlink:href="#target"><text>XLink action</text></a></svg>
      <object id="empty-object"></object>
      <object id="loaded-object" type="text/html" data="data:text/html,Loaded"></object>
      <object id="managed-object" tabindex="0"></object>
    </div>
  `);
  const element = (id: string): Element => root.querySelector(`#${id}`)!;

  expect(isSemanticActionElement(element('first-summary'))).to.equal(true);
  for (const id of [
    'second-summary',
    'orphan-summary',
    'nested-editable',
    'invalid-inherited-editable',
    'managed-nested-editable',
    'progress-role',
    'tabpanel-role',
    'empty-object',
  ]) {
    expect(isSemanticActionElement(element(id)), id).to.equal(false);
  }
  expect(isSemanticActionElement(element('outer-editable'))).to.equal(true);
  expect(isSemanticActionElement(element('reentered-editable'))).to.equal(true);
  expect(isSemanticActionElement(element('switch-role'))).to.equal(true);
  expect(isSemanticActionElement(element('xlink-action'))).to.equal(true);
  expect(isSemanticActionElement(element('loaded-object'))).to.equal(true);
  expect(isActionableElement(element('managed-nested-editable'))).to.equal(true);
  expect(isActionableElement(element('managed-object'))).to.equal(true);
});

it('treats editing hosts, but not nested editable descendants, as independent actions', async () => {
  const root = await fixture<HTMLElement>(html`
    <div>
      <div id="outer-editing-host" contenteditable>
        <span id="inherited-editable">Inherited editable descendant</span>
        <span id="nested-editing-host" contenteditable>Nested editing host</span>
        <span id="nested-tabbable-editing-host" contenteditable tabindex="0">
          Nested sequential editing host
        </span>
      </div>
    </div>
  `);
  const element = (id: string): HTMLElement => root.querySelector(`#${id}`)!;

  expect(isSemanticActionElement(element('outer-editing-host'))).to.equal(true);
  expect(isSemanticActionElement(element('inherited-editable'))).to.equal(false);
  expect(isSemanticActionElement(element('nested-editing-host'))).to.equal(false);
  expect(isSemanticActionElement(element('nested-tabbable-editing-host'))).to.equal(false);
  expect(isActionableElement(element('nested-tabbable-editing-host'))).to.equal(true);
  expect(collectComposedFocusTargets(root).elements.map((candidate) => candidate.id)).to.deep.equal([
    'outer-editing-host',
    'nested-tabbable-editing-host',
  ]);
  expect(
    collectComposedFocusTargets(root, { mode: 'programmatic' }).elements.map((candidate) => candidate.id),
  ).to.deep.equal([
    'outer-editing-host',
    'nested-tabbable-editing-host',
  ]);
});

it('uses native sequential defaults unless an authored negative tabindex opts out', async () => {
  const root = await fixture<HTMLElement>(html`
    <div>
      <embed id="default-embed" src="about:blank" />
      <audio id="default-audio" controls></audio>
      <video id="default-video" controls></video>
      <embed id="excluded-embed" src="about:blank" tabindex="-1" />
    </div>
  `);

  expect(collectComposedFocusTargets(root).elements.map((element) => element.id)).to.deep.equal([
    'default-embed',
    'default-audio',
    'default-video',
  ]);
  expect(collectComposedFocusTargets(root, { mode: 'programmatic' }).elements.map((element) => element.id))
    .to.include('excluded-embed');
});

it('includes SVG links and image-map areas as available composed focus targets', async () => {
  const root = await fixture<HTMLElement>(html`
    <div>
      <svg><a id="svg-link" href="#target"><text>SVG link</text></a></svg>
      <img alt="Map" usemap="#focus-map" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==" />
      <map name="focus-map"><area id="map-area" href="#target" alt="Mapped action" /></map>
    </div>
  `);
  const svgLink = root.querySelector('#svg-link')!;
  const area = root.querySelector('#map-area')!;
  const orphanMap = document.createElement('map');
  orphanMap.name = 'orphan-map';
  const orphanArea = document.createElement('area');
  orphanArea.href = '#target';
  orphanMap.append(orphanArea);
  root.append(orphanMap);

  expect(isActionableElement(svgLink)).to.equal(true);
  expect(isComposedFocusAvailable(svgLink)).to.equal(true);
  expect(isComposedFocusAvailable(area)).to.equal(true);
  expect(isComposedFocusAvailable(orphanArea)).to.equal(false);
  expect(collectComposedFocusTargets(root).elements.map((element) => element.id)).to.include.members([
    'svg-link',
    'map-area',
  ]);
});

it('performs no rendered or consumer work with a zero traversal budget', async () => {
  const root = await fixture<HTMLElement>(html`<div><button>Action</button></div>`);
  const view = root.ownerDocument.defaultView!;
  const original = view.getComputedStyle;
  let styleReads = 0;
  view.getComputedStyle = function (...args: Parameters<typeof getComputedStyle>) {
    styleReads += 1;
    return original.apply(this, args);
  };
  try {
    const result = collectComposedFocusTargets(root, { maxNodes: 0 });
    expect(result.elements.length).to.equal(0);
    expect(result.visitedElements).to.equal(0);
    expect(result.truncationReasons).to.include('nodes');
    expect(styleReads).to.equal(0);
  } finally {
    view.getComputedStyle = original;
  }
});

it('classifies authored sequential focus stops without treating plain tabindex -1 as an action', () => {
  const sequential = document.createElement('span');
  sequential.tabIndex = 0;
  const prioritized = document.createElement('div');
  prioritized.tabIndex = 2;
  const programmaticOnly = document.createElement('span');
  programmaticOnly.tabIndex = -1;
  const managedAction = document.createElement('button');
  managedAction.tabIndex = -1;

  expect(isActionableElement(sequential)).to.equal(true);
  expect(isActionableElement(prioritized)).to.equal(true);
  expect(isActionableElement(programmaticOnly)).to.equal(false);
  expect(isActionableElement(managedAction)).to.equal(true);
});

it('separates semantic actions from manager-authored tabindex across realms', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  frame.contentDocument!.body.innerHTML = `
    <span id="role" role="button" tabindex="0">Role</span>
    <a id="link" href="#target" tabindex="0">Link</a>
    <span id="editable" contenteditable tabindex="-1">Editable</span>
    <button id="native" tabindex="-1">Native</button>
  `;
  const element = (id: string): HTMLElement => frame.contentDocument!.getElementById(id)!;
  const role = element('role');
  const link = element('link');

  expect(isSemanticActionElement(role)).to.equal(true);
  expect(isSemanticActionElement(link)).to.equal(true);
  expect(isSemanticActionElement(element('editable'))).to.equal(true);
  expect(isSemanticActionElement(element('native'))).to.equal(true);
  role.removeAttribute('role');
  link.removeAttribute('href');
  expect(role.tabIndex).to.equal(0);
  expect(link.tabIndex).to.equal(0);
  expect(isSemanticActionElement(role)).to.equal(false);
  expect(isSemanticActionElement(link)).to.equal(false);
  expect(isActionableElement(role)).to.equal(true);
  expect(isActionableElement(link)).to.equal(true);
});

it('normalizes aria-hidden through composed ancestors and rejects inert branches', async () => {
  const tagName = 'test-focus-navigation-hidden-host';
  if (!customElements.get(tagName)) {
    customElements.define(
      tagName,
      class extends HTMLElement {
        constructor() {
          super();
          this.attachShadow({ mode: 'open' }).innerHTML = '<slot></slot>';
        }
      },
    );
  }
  const root = await fixture<HTMLElement>(
    `<div aria-hidden=" TRUE "><${tagName}><button>Hidden</button></${tagName}></div>`,
  );
  const button = root.querySelector('button')!;

  expect(isComposedFocusAvailable(button)).to.equal(false);
  expect(collectComposedFocusTargets(root).elements.length).to.equal(0);

  root.removeAttribute('aria-hidden');
  root.setAttribute('inert', '');
  expect(isComposedFocusAvailable(button)).to.equal(false);
});

it('bounds deep composed traversal without recursive stack growth', () => {
  const root = document.createElement('div');
  let parent: Element = root;
  for (let index = 0; index < 5_000; index += 1) {
    const child = document.createElement('span');
    parent.append(child);
    parent = child;
  }
  const button = document.createElement('button');
  parent.append(button);
  document.body.append(root);
  try {
    const result = collectComposedFocusTargets(root, { maxDepth: 128, maxNodes: 512 });
    expect(result.truncated).to.equal(true);
    expect(result.visitedElements).to.be.at.most(512);
  } finally {
    root.remove();
  }
});

it('spends a tight node budget in composed pre-order instead of reserving it for later siblings', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div><span><button id="first-deep-stop">First</button></span><button id="later-stop">Later</button></div>
  `);
  const result = collectComposedFocusTargets(root, {
    maxNodes: 3,
    skipRootAncestorValidation: true,
  });

  expect(result.elements.map((element) => element.id)).to.deep.equal(['first-deep-stop']);
  expect(result.visitedElements).to.equal(3);
  expect(result.truncationReasons).to.include('nodes');
});

it('orders positive tabindex within each nested shadow navigation scope', async () => {
  const tagName = 'test-focus-navigation-scope-host';
  if (!customElements.get(tagName)) {
    customElements.define(
      tagName,
      class extends HTMLElement {
        constructor() {
          super();
          this.attachShadow({ mode: 'open' }).innerHTML =
            '<button id="shadow-positive" tabindex="1">Shadow</button>';
        }
      },
    );
  }
  const root = await fixture<HTMLElement>(`
    <div>
      <button id="outer-positive" tabindex="2">Outer positive</button>
      <${tagName}></${tagName}>
      <button id="outer-zero">Outer zero</button>
    </div>
  `);

  expect(collectComposedFocusTargets(root).elements.map((element) => element.id)).to.deep.equal([
    'outer-positive',
    'shadow-positive',
    'outer-zero',
  ]);
});

it('returns the delegated inner stop without duplicating its shadow host', async () => {
  const tagName = 'test-focus-navigation-delegates-host';
  if (!customElements.get(tagName)) {
    customElements.define(
      tagName,
      class extends HTMLElement {
        constructor() {
          super();
          this.tabIndex = 0;
          this.attachShadow({ mode: 'open', delegatesFocus: true }).innerHTML =
            '<button id="delegated-inner">Inner</button>';
        }
      },
    );
  }
  const root = await fixture<HTMLElement>(`<div><${tagName} id="delegating-host"></${tagName}></div>`);

  expect(collectComposedFocusTargets(root).elements.map((element) => element.id)).to.deep.equal([
    'delegated-inner',
  ]);
});

it('does not invent a sequential stop for a delegatesFocus host with no inner target', async () => {
  const tagName = 'test-focus-navigation-empty-delegates-host';
  if (!customElements.get(tagName)) {
    customElements.define(
      tagName,
      class extends HTMLElement {
        constructor() {
          super();
          this.tabIndex = 0;
          this.attachShadow({ mode: 'open', delegatesFocus: true }).innerHTML = '<span>No action</span>';
        }
      },
    );
  }
  const root = await fixture<HTMLElement>(
    `<div><${tagName} id="empty-delegating-host"></${tagName}><button id="after-empty-delegate">After</button></div>`,
  );

  expect(collectComposedFocusTargets(root).elements.map((element) => element.id)).to.deep.equal([
    'after-empty-delegate',
  ]);
});

it('removes a shadow navigation scope only for an authored negative host tabindex', async () => {
  const tagName = 'test-focus-navigation-negative-scope-host';
  if (!customElements.get(tagName)) {
    customElements.define(
      tagName,
      class extends HTMLElement {
        constructor() {
          super();
          this.attachShadow({ mode: 'open' }).innerHTML = '<button class="inner">Inner</button>';
        }
      },
    );
  }
  const root = await fixture<HTMLElement>(`
    <div>
      <${tagName} id="default-scope"></${tagName}>
      <${tagName} id="negative-scope" tabindex="-1"></${tagName}>
      <button id="after-negative-scope">After</button>
    </div>
  `);
  const defaultInner = root.querySelector<HTMLElement>('#default-scope')!.shadowRoot!.querySelector('button')!;
  const negativeHost = root.querySelector<HTMLElement>('#negative-scope')!;
  const negativeInner = negativeHost.shadowRoot!.querySelector('button')!;
  const label = (element: HTMLElement): string => {
    if (element === defaultInner) return 'default-inner';
    if (element === negativeInner) return 'negative-inner';
    return element.id;
  };

  expect(collectComposedFocusTargets(root).elements.map(label)).to.deep.equal([
    'default-inner',
    'after-negative-scope',
  ]);
  expect(collectComposedFocusTargets(root, { mode: 'programmatic' }).elements.map(label)).to.deep.equal([
    'default-inner',
    'negative-scope',
    'negative-inner',
    'after-negative-scope',
  ]);
});

it('does not materialize flattened slot assignment arrays after exhausting its node budget', () => {
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = '<slot></slot>';
  for (let index = 0; index < 1_000; index += 1) {
    const button = document.createElement('button');
    button.textContent = `Action ${index}`;
    host.append(button);
  }
  const slot = shadow.querySelector('slot')!;
  let assignmentCalls = 0;
  const assignedNodes = slot.assignedNodes.bind(slot);
  const assignedElements = slot.assignedElements.bind(slot);
  Object.defineProperties(slot, {
    assignedNodes: {
      configurable: true,
      value: (...args: Parameters<HTMLSlotElement['assignedNodes']>) => {
        assignmentCalls += 1;
        return assignedNodes(...args);
      },
    },
    assignedElements: {
      configurable: true,
      value: (...args: Parameters<HTMLSlotElement['assignedElements']>) => {
        assignmentCalls += 1;
        return assignedElements(...args);
      },
    },
  });

  const result = collectComposedFocusTargets(slot, { maxNodes: 2 });

  expect(result.truncationReasons).to.include('nodes');
  expect(assignmentCalls).to.equal(0);
});

it('does not expose slot fallback actions when assigned text suppresses fallback content', () => {
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = '<slot><button id="suppressed-fallback">Fallback</button></slot>';
  host.append(document.createTextNode('Assigned text'));
  document.body.append(host);
  try {
    expect(collectComposedFocusTargets(host).elements.map((element) => element.id)).to.deep.equal([]);
  } finally {
    host.remove();
  }
});

it('charges composed-ancestor availability reads to the shared traversal budget', async () => {
  const outer = await fixture<HTMLElement>(html`<div></div>`);
  let parent = outer;
  for (let depth = 0; depth < 100; depth += 1) {
    const child = document.createElement('div');
    parent.append(child);
    parent = child;
  }
  const button = document.createElement('button');
  parent.append(button);
  const view = outer.ownerDocument.defaultView!;
  const original = view.getComputedStyle;
  let styleReads = 0;
  view.getComputedStyle = function (...args: Parameters<typeof getComputedStyle>) {
    styleReads += 1;
    return original.apply(this, args);
  };
  try {
    const result = collectComposedFocusTargets(button, { maxDepth: 256, maxNodes: 10 });
    expect(result.truncationReasons).to.include('nodes');
    expect(styleReads).to.be.at.most(10);
  } finally {
    view.getComputedStyle = original;
  }
});

it('bounds direct availability and focus-repair containment walks on deep branches', async () => {
  const root = await fixture<HTMLElement>(html`
    <div><section id="owner"></section><button id="candidate">Candidate</button></div>
  `);
  const owner = root.querySelector<HTMLElement>('#owner')!;
  const candidate = root.querySelector<HTMLButtonElement>('#candidate')!;
  let parent = owner;
  for (let depth = 0; depth < 300; depth += 1) {
    const child = document.createElement('div');
    parent.append(child);
    parent = child;
  }
  const active = document.createElement('button');
  parent.append(active);
  active.focus();
  const view = root.ownerDocument.defaultView!;
  const original = view.getComputedStyle;
  let styleReads = 0;
  view.getComputedStyle = function (...args: Parameters<typeof getComputedStyle>) {
    styleReads += 1;
    return original.apply(this, args);
  };
  try {
    expect(isComposedFocusAvailable(active, { maxDepth: 32, maxNodes: 32 })).to.equal(false);
    expect(styleReads).to.be.at.most(32);
    expect(captureComposedFocusRepair(owner, candidate)).to.equal(null);
  } finally {
    view.getComputedStyle = original;
  }
});

it('charges image-map lookup and associated-image ancestry to the focus budget', async () => {
  const root = await fixture<HTMLElement>(html`<div></div>`);
  let imageParent = root;
  for (let depth = 0; depth < 600; depth += 1) {
    const child = document.createElement('div');
    imageParent.append(child);
    imageParent = child;
  }
  const image = document.createElement('img');
  image.useMap = '#bounded-map';
  image.alt = 'Mapped image';
  imageParent.append(image);
  const map = document.createElement('map');
  map.name = 'bounded-map';
  const area = document.createElement('area');
  area.href = '#target';
  area.alt = 'Mapped action';
  map.append(area);
  root.append(map);
  const view = root.ownerDocument.defaultView!;
  const original = view.getComputedStyle;
  let styleReads = 0;
  view.getComputedStyle = function (...args: Parameters<typeof getComputedStyle>) {
    styleReads += 1;
    return original.apply(this, args);
  };
  try {
    const result = collectComposedFocusTargets(area, {
      maxDepth: 1,
      maxNodes: 1,
      skipRootAncestorValidation: true,
    });
    expect(result.elements.map((element) => element.id)).to.deep.equal([]);
    expect(result.truncationReasons).to.include('nodes');
    expect(styleReads).to.be.at.most(1);
  } finally {
    view.getComputedStyle = original;
  }
});

it('chooses an unchecked radio group stop after positive-tabindex ordering', async () => {
  const root = await fixture<HTMLElement>(html`
    <div>
      <input id="radio-two" type="radio" name="ordered-radio" tabindex="2" />
      <input id="radio-one" type="radio" name="ordered-radio" tabindex="1" />
    </div>
  `);

  expect(collectComposedFocusTargets(root).elements.map((element) => element.id)).to.deep.equal([
    'radio-one',
  ]);
});

it('charges a closed-details summary search to the total focus budget', () => {
  const details = document.createElement('details');
  for (let index = 0; index < 1_000; index += 1) details.append(document.createElement('span'));
  const summary = document.createElement('summary');
  const button = document.createElement('button');
  button.textContent = 'Late action';
  summary.append(button);
  details.append(summary);

  const result = collectComposedFocusTargets(details, {
    maxNodes: 10,
    skipRootAncestorValidation: true,
  });

  expect(result.elements.length).to.equal(0);
  expect(result.truncationReasons).to.include('nodes');
  expect(result.visitedElements).to.be.at.most(10);
});

it('excludes disabled native controls from availability and collected focus targets', async () => {
  const root = await fixture<HTMLElement>(html`
    <div>
      <button id="enabled-button">Enabled</button>
      <button id="disabled-button" disabled>Disabled</button>
      <input id="disabled-input" disabled />
    </div>
  `);
  const disabledButton = root.querySelector<HTMLButtonElement>('#disabled-button')!;
  const disabledInput = root.querySelector<HTMLInputElement>('#disabled-input')!;

  expect(isComposedFocusAvailable(disabledButton)).to.equal(false);
  expect(isComposedFocusAvailable(disabledInput)).to.equal(false);
  expect(collectComposedFocusTargets(root).elements.map((element) => element.id)).to.deep.equal([
    'enabled-button',
  ]);
});

it('treats a throwing checkVisibility implementation as unavailable rather than propagating', async () => {
  const root = await fixture<HTMLElement>(html`<div><button id="flaky">Flaky</button></div>`);
  const button = root.querySelector<HTMLButtonElement>('#flaky')!;
  const original = button.checkVisibility;
  button.checkVisibility = () => {
    throw new Error('boom');
  };
  try {
    expect(isComposedFocusAvailable(button)).to.equal(false);
  } finally {
    button.checkVisibility = original;
  }
});

it('prefers a checked radio over an earlier unchecked sibling in the same group', async () => {
  const root = await fixture<HTMLElement>(html`
    <div>
      <input id="radio-first" type="radio" name="preferred-radio" />
      <input id="radio-checked" type="radio" name="preferred-radio" checked />
    </div>
  `);

  expect(collectComposedFocusTargets(root).elements.map((element) => element.id)).to.deep.equal([
    'radio-checked',
  ]);
});

it('collects autofocus targets through nested shadow roots while honoring composed availability', async () => {
  const tagName = 'test-focus-navigation-autofocus-host';
  if (!customElements.get(tagName)) {
    customElements.define(
      tagName,
      class extends HTMLElement {
        constructor() {
          super();
          this.attachShadow({ mode: 'open' }).innerHTML =
            '<button id="shadow-autofocus" autofocus>Shadow autofocus</button>';
        }
      },
    );
  }
  const root = await fixture<HTMLElement>(`
    <div>
      <button id="outer-autofocus" autofocus>Outer</button>
      <button id="hidden-autofocus" autofocus hidden>Hidden</button>
      <${tagName}></${tagName}>
    </div>
  `);

  expect(collectComposedAutofocusElements(root).elements.map((element) => element.id)).to.deep.equal([
    'outer-autofocus',
    'shadow-autofocus',
  ]);
});

it('gates a directly-passed shadow root by its own host availability', async () => {
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = '<button id="shadow-button">Shadow</button>';
  document.body.append(host);
  try {
    expect(collectComposedFocusTargets(shadow).elements.map((element) => element.id)).to.deep.equal([
      'shadow-button',
    ]);
    host.inert = true;
    expect(collectComposedFocusTargets(shadow).elements.length).to.equal(0);
  } finally {
    host.remove();
  }
});

it('treats a whitespace-only object data attribute as having no loaded content', () => {
  const root = document.createElement('div');
  root.innerHTML = '<object id="blank-data-object" data="   "></object>';
  expect(isSemanticActionElement(root.querySelector('#blank-data-object')!)).to.equal(false);
});

it('clamps a negative maxDepth to zero rather than accepting an unbounded value', async () => {
  const root = await fixture<HTMLElement>(html`<div><button id="child">Child</button></div>`);
  const result = collectComposedFocusTargets(root, { maxDepth: -10, includeRoot: false });
  expect(result.elements.length).to.equal(0);
  expect(result.truncationReasons).to.include('depth');
});

it('groups many independent radios without repeated linear Array.find scans', () => {
  const root = document.createElement('div');
  for (let index = 0; index < 250; index += 1) {
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = `choice-${index}`;
    root.append(radio);
  }
  document.body.append(root);
  const descriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'find')!;
  let findCalls = 0;
  Object.defineProperty(Array.prototype, 'find', {
    ...descriptor,
    value(this: unknown[], ...args: Parameters<typeof Array.prototype.find>) {
      findCalls += 1;
      return Reflect.apply(descriptor.value as (...parameters: unknown[]) => unknown, this, args);
    },
  });
  try {
    expect(collectComposedFocusTargets(root).elements.length).to.equal(250);
  } finally {
    Object.defineProperty(Array.prototype, 'find', descriptor);
    root.remove();
  }
  expect(findCalls).to.equal(0);
});

it('walks nested image-map ancestry and rejects a closed details branch with no summary', async () => {
  const map = document.createElement('map');
  const wrapper = document.createElement('span');
  const area = document.createElement('area');
  area.href = '#target';
  wrapper.append(area);
  map.append(wrapper);
  expect(isSemanticActionElement(area)).to.equal(true);

  const details = await fixture<HTMLDetailsElement>(html`
    <details><span><button id="hidden-action">Hidden action</button></span></details>
  `);
  const button = details.querySelector<HTMLButtonElement>('#hidden-action')!;
  expect(isComposedFocusAvailable(button)).to.equal(false);
  expect(collectComposedFocusTargets(details).elements.length).to.equal(0);
});

it('collects fallback actions from a light-DOM slot and a closed details summary', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div>
      <slot><button id="fallback-action">Fallback</button></slot>
      <details><summary id="summary-action">Summary</summary><button>Hidden</button></details>
    </div>
  `);

  expect(collectComposedFocusTargets(root).elements.map((element) => element.id)).to.deep.equal([
    'fallback-action',
    'summary-action',
  ]);
});

it('falls back to authored state while the owner realm cannot compute styles', async () => {
  const button = await fixture<HTMLButtonElement>(html`<button>Action</button>`);
  const view = button.ownerDocument.defaultView!;
  const getComputedStyle = view.getComputedStyle;
  view.getComputedStyle = () => {
    throw new Error('style realm temporarily unavailable');
  };
  try {
    expect(isComposedFocusAvailable(button)).to.equal(true);
  } finally {
    view.getComputedStyle = getComputedStyle;
  }
});

it('reports depth truncation before scheduling an included root', async () => {
  const button = await fixture<HTMLButtonElement>(html`<button>Action</button>`);
  const result = collectComposedFocusTargets(button, { maxDepth: -1 });
  expect(result.elements.length).to.equal(0);
  expect(result.truncationReasons).to.include('depth');
});

it('rejects forged focus objects and an area without a link target', () => {
  const forged = { localName: 'button' } as unknown as Element;
  const area = document.createElement('area');

  expect(isComposedFocusAvailable(forged)).to.equal(false);
  expect(isSemanticActionElement(area)).to.equal(false);
});

it('repairs focus through a candidate whose focus method delegates into its shadow tree', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div><section id="owner"><button id="inside">Inside</button></section></div>
  `);
  const owner = root.querySelector<HTMLElement>('#owner')!;
  const inside = root.querySelector<HTMLButtonElement>('#inside')!;
  const candidate = document.createElement('div');
  candidate.tabIndex = 0;
  const shadow = candidate.attachShadow({ mode: 'open' });
  const delegated = document.createElement('button');
  shadow.append(delegated);
  candidate.focus = () => delegated.focus();
  root.append(candidate);

  inside.focus();
  const repair = captureComposedFocusRepair(owner, candidate)!;
  expect(applyComposedFocusRepair(repair, null)).to.equal(false);
  // An explicitly passed `undefined` means "no target", exactly like `null` -- only an omitted
  // second argument falls back to the captured candidate.
  expect(applyComposedFocusRepair(repair, undefined)).to.equal(false);
  expect(root.ownerDocument.activeElement?.id).to.equal('inside');
  owner.remove();
  expect(applyComposedFocusRepair(repair)).to.equal(true);
  expect(shadow.activeElement === delegated).to.equal(true);
});

it('fails closed for a negative authored tab stop in an ownerless document', () => {
  const ownerless = document.implementation.createHTMLDocument('ownerless-focus');
  const candidate = ownerless.createElement('div');
  candidate.tabIndex = -1;
  candidate.checkVisibility = () => true;
  ownerless.body.append(candidate);

  expect(ownerless.defaultView).to.equal(null);
  expect(collectComposedFocusTargets(candidate).elements.length).to.equal(0);
});

it('retains the first already-checked radio as its group tab stop', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div>
      <input id="first-checked" type="radio" name="first-checked-group" checked />
      <input id="later-unchecked" type="radio" name="first-checked-group" />
    </div>
  `);

  expect(collectComposedFocusTargets(root).elements.map((element) => element.id)).to.deep.equal([
    'first-checked',
  ]);
});

it('leaves focus outside the owner untouched when a fallback repair is requested', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div>
      <section id="owner">
        <button id="row">Row</button>
        <button id="header">Header</button>
      </section>
      <button id="outside">Outside</button>
    </div>
  `);
  const owner = root.querySelector<HTMLElement>('#owner')!;
  const header = root.querySelector<HTMLButtonElement>('#header')!;
  const outside = root.querySelector<HTMLButtonElement>('#outside')!;

  outside.focus();
  expect(repairComposedFocus(owner, header)).to.equal(false);
  expect(root.ownerDocument.activeElement?.id).to.equal('outside');
});

it('repairs to the first focusable non-inert fallback when the focus holder is about to go', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div>
      <section id="owner">
        <button id="row">Row</button>
        <button id="inert-fallback" inert>Inert</button>
        <span id="inert-branch" inert><button id="nested-fallback">Nested</button></span>
        <button id="disabled-fallback" disabled>Disabled</button>
        <button id="header">Header</button>
      </section>
    </div>
  `);
  const owner = root.querySelector<HTMLElement>('#owner')!;
  const row = root.querySelector<HTMLButtonElement>('#row')!;
  const inertFallback = root.querySelector<HTMLButtonElement>('#inert-fallback')!;
  const nestedFallback = root.querySelector<HTMLButtonElement>('#nested-fallback')!;
  const disabledFallback = root.querySelector<HTMLButtonElement>('#disabled-fallback')!;
  const header = root.querySelector<HTMLButtonElement>('#header')!;

  row.focus();
  expect(
    repairComposedFocus(owner, [inertFallback, nestedFallback, disabledFallback, header]),
  ).to.equal(true);
  expect(root.ownerDocument.activeElement?.id).to.equal('header');
});

it('declines a one-shot repair once focus has already fallen back to the body', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div>
      <section id="owner">
        <button id="row">Row</button>
        <button id="header">Header</button>
      </section>
    </div>
  `);
  const owner = root.querySelector<HTMLElement>('#owner')!;
  const row = root.querySelector<HTMLButtonElement>('#row')!;
  const header = root.querySelector<HTMLButtonElement>('#header')!;

  header.focus();
  // Removing the focused node hands focus back to the body, which is outside the owner. Crossing
  // that boundary belongs to the capture-then-apply pair, which recorded where focus was before
  // the removal; the one-shot form has nothing to distinguish it from focus that was never here.
  header.remove();
  expect(repairComposedFocus(owner, row)).to.equal(false);
  expect(root.ownerDocument.activeElement?.id ?? '').to.not.equal('row');
});

it('no-ops without throwing when every fallback target is absent', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div><section id="owner"><button id="inside">Inside</button></section></div>
  `);
  const owner = root.querySelector<HTMLElement>('#owner')!;
  const inside = root.querySelector<HTMLButtonElement>('#inside')!;

  inside.focus();
  expect(repairComposedFocus(owner, [])).to.equal(false);
  expect(repairComposedFocus(owner, [null, undefined])).to.equal(false);
  expect(repairComposedFocus(owner, null)).to.equal(false);
  expect(repairComposedFocus(owner, undefined)).to.equal(false);
  expect(repairComposedFocus(owner, () => [])).to.equal(false);
  expect(repairComposedFocus(owner, () => undefined)).to.equal(false);
  expect(root.ownerDocument.activeElement?.id).to.equal('inside');
});

it('skips a detached fallback target and prefers it again once it reconnects', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div>
      <section id="owner"><button id="inside">Inside</button></section>
      <button id="primary">Primary</button>
      <button id="secondary">Secondary</button>
    </div>
  `);
  const owner = root.querySelector<HTMLElement>('#owner')!;
  const inside = root.querySelector<HTMLButtonElement>('#inside')!;
  const primary = root.querySelector<HTMLButtonElement>('#primary')!;
  const secondary = root.querySelector<HTMLButtonElement>('#secondary')!;

  primary.remove();
  inside.focus();
  expect(repairComposedFocus(owner, [primary, secondary])).to.equal(true);
  expect(root.ownerDocument.activeElement?.id).to.equal('secondary');

  root.append(primary);
  inside.focus();
  expect(repairComposedFocus(owner, [primary, secondary])).to.equal(true);
  expect(root.ownerDocument.activeElement?.id).to.equal('primary');
});

it('applies a captured repair to the first available target of a lazily resolved list', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div>
      <section id="owner"><button id="inside">Inside</button></section>
      <button id="toolbar">Toolbar</button>
    </div>
  `);
  const owner = root.querySelector<HTMLElement>('#owner')!;
  const inside = root.querySelector<HTMLButtonElement>('#inside')!;
  const toolbar = root.querySelector<HTMLButtonElement>('#toolbar')!;

  inside.focus();
  const repair = captureComposedFocusRepair(owner, toolbar)!;
  owner.remove();
  // The survivor only exists after the render that removed the focus holder committed, which is
  // what the thunk form defers for.
  const survivor = document.createElement('button');
  survivor.id = 'survivor';
  survivor.inert = true;
  root.prepend(survivor);

  expect(applyComposedFocusRepair(repair, () => [survivor, toolbar])).to.equal(true);
  expect(root.ownerDocument.activeElement?.id).to.equal('toolbar');
});

it('treats a host slotted light-DOM child as focus inside the owner', async () => {
  const host = await fixture<HTMLDivElement>(html`
    <div><button id="slotted">Slotted</button></div>
  `);
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = '<slot></slot>';
  const slotted = host.querySelector<HTMLButtonElement>('#slotted')!;
  const fallback = document.createElement('button');
  fallback.id = 'shadow-fallback';
  shadow.append(fallback);

  slotted.focus();
  // The slotted child lives in the host's light DOM, so it is not a node-tree descendant of the
  // shadow root -- a `ShadowRoot`-rooted containment test would report focus as elsewhere and
  // decline. Passing the host instead makes composed containment reach it.
  expect(repairComposedFocus(host, fallback)).to.equal(true);
  expect(shadow.activeElement?.id).to.equal('shadow-fallback');
});

it('focuses the first available target regardless of where focus currently is', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div>
      <button id="elsewhere">Elsewhere</button>
      <section id="owner"><button id="inside">Inside</button></section>
      <button id="landing">Landing</button>
    </div>
  `);
  const elsewhere = root.querySelector<HTMLButtonElement>('#elsewhere')!;
  const landing = root.querySelector<HTMLButtonElement>('#landing')!;

  // The difference from repairComposedFocus(): no judgement is made about the current holder, so a
  // component handing focus over on its own terminal action does not have to prove that the control
  // the user just activated was the focused one.
  elsewhere.focus();
  expect(focusFirstAvailable(landing)).to.equal(true);
  expect(root.ownerDocument.activeElement?.id).to.equal('landing');
});

it('skips inert, detached and non-focusable targets before settling on a usable one', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div>
      <button id="inert-target">Inert</button>
      <button id="detached">Detached</button>
      <div id="plain">Not focusable</div>
      <div id="landing" tabindex="-1">Landing</div>
    </div>
  `);
  const inertTarget = root.querySelector<HTMLButtonElement>('#inert-target')!;
  const detached = root.querySelector<HTMLButtonElement>('#detached')!;
  const plain = root.querySelector<HTMLDivElement>('#plain')!;
  const landing = root.querySelector<HTMLDivElement>('#landing')!;

  inertTarget.inert = true;
  detached.remove();

  // `plain` passes the availability predicate -- it is rendered, not inert, not disabled -- and
  // still refuses focus, which is why the read-back after each attempt is load-bearing.
  expect(focusFirstAvailable([inertTarget, detached, plain, landing])).to.equal(true);
  expect(root.ownerDocument.activeElement?.id).to.equal('landing');
});

for (const [name, repair] of [
  ['repairUnavailableControlFocus', (held, targets) => { held.disabled = true; return repairUnavailableControlFocus(held, targets); }],
  ['focusFirstAvailable', (_held, targets) => focusFirstAvailable(targets)],
  ['applyComposedFocusRepair', (held, targets) => {
    const snapshot = captureComposedFocusRepair(held, targets[0])!;
    held.remove();
    return applyComposedFocusRepair(snapshot, targets);
  }],
] as [string, (held: HTMLButtonElement, targets: HTMLElement[]) => boolean][]) {
  it(`${name} leaves the focus where a handler of a target put it`, async () => {
    const root = await fixture<HTMLDivElement>(html`
      <div><button>Held</button><button>First</button><button>Second</button><input aria-label="Outside"></div>
    `);
    const [held, first, second] = root.querySelectorAll('button');
    const outside = root.querySelector('input')!;
    held!.focus();
    first!.addEventListener('focusin', () => outside.focus(), { once: true });
    expect(repair(held!, [first!, second!])).to.equal(true);
    expect(document.activeElement === outside).to.equal(true);
  });
}

it('is a safe no-op for an empty, all-nullish or nullish target list', async () => {
  const root = await fixture<HTMLDivElement>(html`<div><button id="held">Held</button></div>`);
  const held = root.querySelector<HTMLButtonElement>('#held')!;

  held.focus();
  expect(focusFirstAvailable([])).to.equal(false);
  expect(focusFirstAvailable([null, undefined])).to.equal(false);
  expect(focusFirstAvailable(null)).to.equal(false);
  expect(focusFirstAvailable(undefined)).to.equal(false);
  expect(focusFirstAvailable(() => [])).to.equal(false);
  expect(root.ownerDocument.activeElement?.id, 'focus is left exactly where it was').to.equal('held');
});


it('contains a throwing deferred return-focus resolver and keeps the parked focus usable', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div><section id="throw-owner"><button id="throw-bridge">Bridge</button></section><button id="throw-next">Next</button></div>
  `);
  const owner = root.querySelector<HTMLElement>('#throw-owner')!;
  const bridge = root.querySelector<HTMLButtonElement>('#throw-bridge')!;
  const next = root.querySelector<HTMLButtonElement>('#throw-next')!;
  await focusByKeyboard(bridge);
  let calls = 0;
  deferComposedFocusRepair(owner, bridge, () => {
    calls++;
    throw new Error('return target unavailable');
  });
  await waitUntil(() => calls === 1, 'the deferred resolver was actually invoked');
  await nextHostUpdateOpportunity();
  expect(document.activeElement?.id).to.equal('throw-bridge');
  await focusByKeyboard(next);
  expect(document.activeElement?.id).to.equal('throw-next');
  expect(calls).to.equal(1);
});

it('contains a deferred overlay candidate resolver failure and accepts a later focus return', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div><section><button id="deferred-held">Held</button></section><button id="deferred-next">Next</button></div>
  `);
  const host = Object.assign(root.querySelector('section')!, { updateComplete: Promise.resolve(true) });
  const held = root.querySelector<HTMLButtonElement>('#deferred-held')!;
  const next = root.querySelector<HTMLButtonElement>('#deferred-next')!;
  await focusByKeyboard(held);
  let calls = 0, fallbacks = 0;
  try {
    scheduleDeferredFocusReturn({ host, candidates: () => { calls++; throw new Error('Candidate unavailable'); }, fallback: () => { fallbacks++; } });
    await waitUntil(() => calls === 1, 'the candidate resolver was called');
    expect(document.activeElement?.id).to.equal('deferred-held');
    expect(fallbacks).to.equal(0);
    scheduleDeferredFocusReturn({ host, candidates: () => [next] });
    await waitUntil(() => document.activeElement?.id === 'deferred-next', 'a later return still moves focus');
    expect(calls).to.equal(1);
  } finally { cancelDeferredFocusReturn(host); }
});

it('abandons a deferred overlay focus return when its additional validity check changes while settling', async () => {
  const root = await fixture<HTMLDivElement>(html`
    <div><section><button id="validity-held">Held</button></section><button id="validity-next">Next</button></div>
  `);
  const host = Object.assign(root.querySelector('section')!, { updateComplete: Promise.resolve(true) });
  const held = root.querySelector<HTMLButtonElement>('#validity-held')!;
  const next = root.querySelector<HTMLButtonElement>('#validity-next')!;
  await focusByKeyboard(held);
  let finish!: () => void;
  const settled = new Promise<void>(resolve => { finish = resolve; });
  let current = true, calls = 0;
  try {
    scheduleDeferredFocusReturn({ host, settled, isCurrent: () => current, candidates: () => { calls++; return [next]; } });
    current = false;
    finish();
    await nextHostUpdateOpportunity();
    expect(calls).to.equal(0);
    expect(document.activeElement?.id).to.equal('validity-held');
    current = true;
    scheduleDeferredFocusReturn({ host, isCurrent: () => current, candidates: () => [next] });
    await waitUntil(() => document.activeElement?.id === 'validity-next', 'a new valid return moves focus');
  } finally { finish(); cancelDeferredFocusReturn(host); }
});

it('reports a closed details summary beyond the depth bound and includes it when admitted', async () => {
  const details = await fixture<HTMLDetailsElement>(html`
    <details><summary id="bounded-summary">Summary</summary><button id="hidden-detail">Hidden</button></details>
  `);
  const limited = collectComposedFocusTargets(details, { maxDepth: 0, skipRootAncestorValidation: true });
  expect(limited.elements.map(element => element.id)).to.deep.equal([]);
  expect(limited.truncationReasons).to.include('depth');
  const admitted = collectComposedFocusTargets(details, { maxDepth: 1, skipRootAncestorValidation: true });
  expect(admitted.elements.map(element => element.id)).to.deep.equal(['bounded-summary']);
  expect(admitted.truncationReasons).to.not.include('depth');
  expect(details.open).to.equal(false);
});

it('bounds assigned slot traversal before admitting its real focusable child', async () => {
  const host = await fixture<HTMLDivElement>(html`<div><button id="bounded-slotted">Slotted action</button></div>`);
  const shadow = host.attachShadow({ mode: 'open' });
  const slot = document.createElement('slot');
  shadow.append(slot);
  const button = host.querySelector<HTMLButtonElement>('button')!;
  expect(button.assignedSlot === slot).to.equal(true);
  const limited = collectComposedFocusTargets(shadow, { maxDepth: 0, skipRootAncestorValidation: true });
  expect(limited.elements.map(element => element.id)).to.deep.equal([]);
  expect(limited.truncationReasons).to.include('depth');
  const admitted = collectComposedFocusTargets(shadow, { maxDepth: 1, skipRootAncestorValidation: true });
  expect(admitted.elements.map(element => element.id)).to.deep.equal(['bounded-slotted']);
  expect(admitted.truncationReasons).to.not.include('depth');
});

describe('nearestExternalFocusTarget', () => {
  it('returns the next focus target after the owner, else the previous one, and null for an owner with none', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <button id="before">Before</button>
      <section id="owner"><button id="inside">Inside</button></section>
      <section id="empty"><span>No controls</span></section>
      <button id="after">After</button>
    </div>`);
    const owner = root.querySelector('#owner')!;
    expect(nearestExternalFocusTarget(owner)?.id).to.equal('after');
    root.querySelector('#after')!.remove();
    expect(nearestExternalFocusTarget(owner)?.id).to.equal('before');
    expect(nearestExternalFocusTarget(root.querySelector('#empty')!) === null).to.equal(true);
  });
});

it('does not defer a focus repair when focus is outside the owner', async () => {
  const root = await fixture<HTMLElement>(html`<div>
    <button id="outside">Outside</button>
    <section id="owner"><button id="inside">Inside</button></section>
    <button id="bridge">Bridge</button>
  </div>`);
  const outside = root.querySelector<HTMLButtonElement>('#outside')!;
  await focusByKeyboard(outside);
  let resolved = 0;
  deferComposedFocusRepair(root.querySelector('#owner')!, root.querySelector<HTMLElement>('#bridge')!, () => {
    resolved += 1;
    return root.querySelector<HTMLElement>('#bridge');
  });
  await nextHostUpdateOpportunity();
  await nextHostUpdateOpportunity();
  expect(resolved).to.equal(0);
  expect(document.activeElement === outside).to.equal(true);
});

it('orders positive tabindex targets first by value, then zero targets in document order, in either source order', async () => {
  const root = await fixture<HTMLElement>(html`<div>
    <button id="zero-a">A</button>
    <button id="two" tabindex="2">Two</button>
    <button id="zero-b">B</button>
    <button id="one" tabindex="1">One</button>
    <button id="zero-c">C</button>
  </div>`);
  const ids = () => collectComposedFocusTargets(root, { mode: 'tabbable' }).elements.map((element) => element.id);
  expect(ids()).to.deep.equal(['one', 'two', 'zero-a', 'zero-b', 'zero-c']);
  // Reverse the source order: the comparator sees each positive/zero pair the other way round.
  for (const element of [...root.children].reverse()) root.append(element);
  expect(ids()).to.deep.equal(['one', 'two', 'zero-c', 'zero-b', 'zero-a']);
});

it('repairs disabled pager focus past hidden choices and respects a later user focus change', async () => {
  const panel = await fixture<HTMLElement>(html`
    <div><button id="page">Current page</button><div inert><button id="inert">Unavailable</button></div>
      <button id="hidden" style="visibility:hidden">Hidden</button>
      <button id="next">Next page</button><button id="external">Elsewhere</button></div>
  `);
  const button = (id: string) => panel.querySelector<HTMLButtonElement>(`#${id}`)!;
  const page = button('page');
  const next = button('next');
  await focusByKeyboard(page);
  page.disabled = true;
  expect(repairUnavailableControlFocus(page, [button('inert'), button('hidden'), next])).to.equal(true);
  expect(document.activeElement === next).to.equal(true);
  await focusByKeyboard(button('external'));
  expect(repairUnavailableControlFocus(page, [next])).to.equal(false);
  expect(document.activeElement === button('external')).to.equal(true);
});

it('keeps scrollable tabindex=-1 content slotted into a shadow tooltip out of the tab order', () => {
  const tooltip = document.createElement('div');
  const role = document.createElement('div');
  role.setAttribute('role', 'tooltip');
  role.append(document.createElement('slot'));
  tooltip.attachShadow({ mode: 'open' }).append(role);
  const body = document.createElement('div');
  body.tabIndex = -1;
  body.style.setProperty('overflow', 'auto');
  body.style.setProperty('block-size', '20px');
  const tall = document.createElement('div');
  tall.style.setProperty('block-size', '200px');
  body.append(tall);
  tooltip.append(body);
  document.body.append(tooltip);
  try {
    expect(body.scrollHeight > body.clientHeight, 'fixture must overflow').to.equal(true);
    expect(collectComposedFocusTargets(tooltip).elements.includes(body)).to.equal(false);
  } finally {
    tooltip.remove();
  }
});

it('abandons a deferred focus return once its host is adopted into another document', async () => {
  const host = document.createElement('div') as unknown as HTMLElement & { updateComplete: Promise<unknown> };
  host.updateComplete = Promise.resolve();
  const next = document.createElement('button');
  const iframe = document.createElement('iframe');
  document.body.append(host, next, iframe);
  let fallbacks = 0;
  try {
    scheduleDeferredFocusReturn({ host, candidates: () => [next], fallback: () => { fallbacks++; } });
    iframe.contentDocument!.body.append(host);
    for (let frame = 0; frame < 3; frame++) await nextFrame();
    expect([document.activeElement === next, fallbacks]).to.deep.equal([false, 0]);
  } finally {
    host.remove();
    next.remove();
    iframe.remove();
  }
});

describe('isComposedSubtreeAvailable and isComposedSubtreeExcluded', () => {
  it('admits display:contents hosts while excluding hidden, inert, ARIA-excluded, unrendered, and closed-details branches', async () => {
    const root = await fixture<HTMLElement>(html`
      <div>
        <div id="visible"><button>Visible</button></div>
        <div id="contents" style="display: contents"><button>Contents</button></div>
        <div id="hidden" hidden><span>Hidden</span></div>
        <div id="inert" inert><span>Inert</span></div>
        <div id="aria-hidden" aria-hidden="true"><span>Aria hidden</span></div>
        <div id="aria-disabled" aria-disabled="true"><span>Aria disabled</span></div>
        <div id="display-none" style="display: none"><span>Display none</span></div>
        <div id="cv-hidden" style="content-visibility: hidden"><span>Content visibility hidden</span></div>
        <div id="vis-hidden" style="visibility: hidden">
          <span id="vis-inherited">Inherited</span>
          <span id="vis-visible" style="visibility: visible">Visible child</span>
          <span id="vis-contents-visible" style="display: contents; visibility: visible">Contents visible</span>
        </div>
        <div id="vis-collapse" style="visibility: collapse"><span>Collapsed</span></div>
        <details id="closed-details">
          <summary id="closed-summary">Summary</summary>
          <div id="closed-body">Body</div>
        </details>
      </div>
    `);
    const q = (selector: string): HTMLElement => root.querySelector<HTMLElement>(selector)!;

    expect(isComposedSubtreeAvailable(q('#visible'))).to.equal(true);
    expect(isComposedSubtreeAvailable(q('#contents'))).to.equal(true);
    expect(isComposedSubtreeExcluded(q('#contents'))).to.equal(false);

    for (const id of ['#hidden', '#inert', '#aria-hidden', '#aria-disabled', '#display-none', '#cv-hidden']) {
      expect(isComposedSubtreeAvailable(q(id)), id).to.equal(false);
      expect(isComposedSubtreeExcluded(q(id)), `${id} excluded`).to.equal(true);
    }

    expect(isComposedSubtreeExcluded(q('#vis-hidden'))).to.equal(false);
    expect(isComposedSubtreeAvailable(q('#vis-hidden'))).to.equal(false);
    expect(isComposedSubtreeAvailable(q('#vis-inherited'))).to.equal(false);
    expect(isComposedSubtreeAvailable(q('#vis-visible'))).to.equal(true);
    expect(isComposedSubtreeAvailable(q('#vis-contents-visible'))).to.equal(true);
    expect(isComposedSubtreeAvailable(q('#vis-collapse'))).to.equal(false);

    expect(isComposedSubtreeAvailable(q('#closed-summary'))).to.equal(true);
    expect(isComposedSubtreeAvailable(q('#closed-body'))).to.equal(false);
    (q('#closed-details') as HTMLDetailsElement).open = true;
    expect(isComposedSubtreeAvailable(q('#closed-body'))).to.equal(true);

    const detached = document.createElement('div');
    expect(isComposedSubtreeAvailable(detached)).to.equal(false);

    const unslottedHost = document.createElement('div');
    unslottedHost.attachShadow({ mode: 'open' });
    const unslottedContents = document.createElement('div');
    unslottedContents.style.display = 'contents';
    unslottedHost.append(unslottedContents);
    root.append(unslottedHost);
    expect(isComposedSubtreeAvailable(unslottedContents)).to.equal(false);

    const slottedHost = document.createElement('div');
    slottedHost.attachShadow({ mode: 'open' }).append(document.createElement('slot'));
    const slottedContents = document.createElement('div');
    slottedContents.style.display = 'contents';
    slottedHost.append(slottedContents);
    root.append(slottedHost);
    expect(isComposedSubtreeAvailable(slottedContents)).to.equal(true);
  });

  it('forwards optional FocusOptions from focusFirstAvailable and applyComposedFocusRepair without inventing arguments when omitted', async () => {
    const root = await fixture<HTMLDivElement>(html`
      <div>
        <section id="owner"><button id="inside">Inside</button></section>
        <button id="target">Target</button>
      </div>
    `);
    const owner = root.querySelector<HTMLElement>('#owner')!;
    const inside = root.querySelector<HTMLButtonElement>('#inside')!;
    const target = root.querySelector<HTMLButtonElement>('#target')!;
    const nativeFocus = target.focus.bind(target);
    const calls: Array<readonly unknown[]> = [];
    target.focus = function (...args: Parameters<HTMLElement['focus']>) {
      calls.push([...args]);
      return nativeFocus(...args);
    };

    expect(focusFirstAvailable([target])).to.equal(true);
    expect(calls.pop()).to.deep.equal([]);
    expect(focusFirstAvailable([target], { preventScroll: true })).to.equal(true);
    expect(calls.pop()).to.deep.equal([{ preventScroll: true }]);

    inside.focus();
    const repair = captureComposedFocusRepair(owner, target)!;
    owner.remove();
    expect(applyComposedFocusRepair(repair, undefined, { preventScroll: true })).to.equal(false);
    expect(applyComposedFocusRepair(repair, repair.candidate, { preventScroll: true })).to.equal(true);
    expect(calls.pop()).to.deep.equal([{ preventScroll: true }]);
    expect(root.ownerDocument.activeElement?.id).to.equal('target');
  });
});

it('walks display-contents chains within its depth and node budgets', async () => {
  const stage = await fixture<HTMLDivElement>(html`<div>
    <div style="display: contents"><button style="display: contents">Deep</button></div>
    <div><div style="display: contents" id="unslotted">Light</div></div>
    <map name="nowhere"><area href="#x" alt="orphan" /></map>
  </div>`);
  const button = stage.querySelector('button')!;
  const results = [{}, { maxDepth: 1 }, { maxNodes: 2 }].map((options) => isComposedSubtreeAvailable(button, options));
  expect(results).to.deep.equal([true, false, false]);
  const unslotted = stage.querySelector('#unslotted')!;
  unslotted.parentElement!.attachShadow({ mode: 'open' });
  expect(isComposedSubtreeAvailable(unslotted)).to.equal(false);
  expect(isComposedFocusAvailable(stage.querySelector('area')!)).to.equal(false);
});

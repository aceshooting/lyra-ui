#!/usr/bin/env node
// Consumer smoke gate: the public setup helper must support marked application shadow scopes.
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { exposeDomGlobals } from './lib/dom-globals.mjs';

const { installHappyDomShims, installHappyDomResponseBytesShim } = await import('../dist/testing/index.js');
installHappyDomShims();
assert.equal(typeof globalThis.ShadowRoot, 'undefined', 'plain Node gains no DOM globals');

const window = new Window({ url: 'http://localhost/' });
const errors = exposeDomGlobals(window);

try {
  const authorDirection = document.createElement('style');
  authorDirection.textContent = 'div{direction:ltr}';
  document.head.append(authorDirection);
  const beforeDirectionInstall = new Set(document.head.querySelectorAll('style'));
  installHappyDomShims();
  const ownedDirection = [...document.head.querySelectorAll('style')].find((style) => !beforeDirectionInstall.has(style));
  assert.ok(ownedDirection, 'missing direction support installs a stylesheet despite author overrides');
  const descriptor = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'styleSheets');
  const headNodes = document.head.childNodes.length;
  installHappyDomShims();
  assert.equal(document.head.childNodes.length, headNodes, 'installing twice adds no direction stylesheet');
  ownedDirection.remove();
  installHappyDomShims();
  assert.equal(document.head.childNodes.length, headNodes, 'a removed direction stylesheet is replaced exactly once');
  installHappyDomShims();
  assert.equal(document.head.childNodes.length, headNodes, 'the replacement remains idempotent under author overrides');
  authorDirection.remove();
  assert.equal(Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'styleSheets')?.get, descriptor?.get,
    'installing twice preserves the installed getter');

  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  document.body.append(host);
  const { adoptLyraTokens } = await import('../dist/utilities/tokens.js');
  adoptLyraTokens(root);
  const sheets = root.styleSheets;
  assert.equal(sheets.length, 0, 'an application shadow root exposes an empty stylesheet collection');
  assert.equal(sheets.item(0), null, 'item() returns null outside the collection');
  const unloaded = document.createElement('link');
  unloaded.rel = 'stylesheet';
  root.append(unloaded);
  assert.equal(sheets.length, 0, 'a link without a loaded sheet is excluded');

  const style = document.createElement('style');
  style.textContent = ':host{color:red}';
  root.append(style);
  assert.equal(sheets.length, 1, 'the retained collection reflects an appended style');
  assert.equal(sheets[0], style.sheet, 'indexed access returns the owning stylesheet');
  assert.equal(sheets.item(0), style.sheet, 'item() returns the owning stylesheet');
  assert.deepEqual([...sheets], [style.sheet], 'the collection is iterable');
  const link = document.createElement('link');
  link.rel = 'alternate STYLESHEET';
  const linkedSheet = new CSSStyleSheet();
  Object.defineProperty(link, 'sheet', { value: linkedSheet });
  root.insertBefore(link, style);
  assert.deepEqual([...sheets], [linkedSheet, style.sheet], 'stylesheet rel tokens are case-insensitive and sheets follow tree order');
  link.remove();
  const nestedHost = document.createElement('div');
  root.append(nestedHost);
  nestedHost.attachShadow({ mode: 'open' }).append(document.createElement('style'));
  assert.equal(sheets.length, 1, 'nested shadow-root sheets belong to their own scope');
  style.remove();
  assert.equal(sheets.length, 0, 'the retained collection reflects removal');

  // Exercise the real v28 provider scan through its public utility and an actual component.
  adoptLyraTokens(root);
  assert.equal(root.adoptedStyleSheets.length, 1, 'the scope adopts its token provider');
  assert.equal(sheets.length, 0, 'constructed sheets are separate from linked stylesheets');
  await import('../dist/components/lr-card.js');
  const card = document.createElement('lr-card');
  card.setAttribute('data-lr-theme-scope', '');
  root.append(card);
  let timer;
  try {
    await Promise.race([
      card.updateComplete,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('marked card did not render')), 5000); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
  assert.ok(card.shadowRoot?.childNodes.length > 0, 'a scope-marked component renders in an application shadow root');
  assert.equal(root.adoptedStyleSheets.length, 1, 'the component reuses the root token provider');
  // An application's own root with its own adopted sheet around a theme scope takes the full stylesheet scan.
  await import('../dist/internal/document-tokens-fallback.js');
  const appRoot = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' });
  const appSheet = new CSSStyleSheet();
  appSheet.replaceSync('p{color:red}');
  appRoot.adoptedStyleSheets = [appSheet];
  const themeScope = appRoot.appendChild(document.createElement('div'));
  themeScope.setAttribute('data-lr-theme-scope', '');
  const scopedCard = themeScope.appendChild(document.createElement('lr-card'));
  await scopedCard.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual(errors.map(String), [], 'a component renders in a theme scope beside an adopted application sheet');
  const { DOCUMENT_TOKEN_CSS } = await import('../dist/internal/document-token-css.generated.js');
  for (const [media, sheetCount] of [['', 1], ['print', 2]]) {
    const providerRoot = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' });
    const provider = new CSSStyleSheet({ media });
    provider.replaceSync(DOCUMENT_TOKEN_CSS);
    providerRoot.adoptedStyleSheets = [provider];
    adoptLyraTokens(providerRoot);
    assert.equal(providerRoot.adoptedStyleSheets.length, sheetCount, `a token sheet for "${media}" counts only where it applies`);
  }
  const directionHost = document.createElement('div');
  directionHost.dir = 'rtl';
  const directionCard = document.createElement('lr-card');
  directionHost.append(directionCard);
  document.body.append(directionHost);
  await directionCard.updateComplete;
  assert.equal(getComputedStyle(directionHost).direction, 'rtl', 'semantic dir supplies the platform direction hint');
  assert.equal(directionCard.effectiveDirection, 'rtl', 'components inherit semantic RTL direction');
  directionHost.dir = 'ltr';
  assert.equal(getComputedStyle(directionCard).direction, 'ltr', 'direction follows a changed ancestor attribute');
  directionCard.style.direction = 'rtl';
  assert.equal(getComputedStyle(directionCard).direction, 'rtl', 'explicit CSS direction overrides the attribute hint');
  directionCard.style.direction = '';
  directionHost.setAttribute('dir', 'RTL');
  assert.equal(getComputedStyle(directionCard).direction, 'rtl', 'HTML direction values are case-insensitive');
  directionCard.dir = 'ltr';
  assert.equal(getComputedStyle(directionCard).direction, 'ltr', 'a child direction hint overrides inherited direction');
  await import('../dist/components/lr-option.js');
  const labels = document.body.appendChild(document.createElement('div'));
  labels.innerHTML = '<lr-option value="1"><!--binding-->First agent</lr-option><lr-option value="2"><span>Second</span> agent</lr-option>';
  assert.deepEqual([...labels.children].map((option) => option.label), ['First agent', 'Second agent'],
    'names read from text and element content');
  const { FormErrorSummaryController } = await import('../dist/utilities/form-summary.js');
  const summary = new FormErrorSummaryController(document.body.appendChild(document.createElement('form')));
  summary.connect();
  summary.disconnect();
  // Node keeps its own global Response here, so exercise Happy DOM's directly: Shiki's inlined
  // Oniguruma engine calls bytes() at import.
  const HappyResponse = window.Response;
  const removeBytes = installHappyDomResponseBytesShim(HappyResponse.prototype);
  const bytes = await new HappyResponse('ok').bytes();
  assert.ok(bytes instanceof Uint8Array && bytes.length === 2, 'Response.bytes() resolves the body as a Uint8Array');
  removeBytes();

  // An application renders the approval bar conditionally and awaits only its own update: the
  // exported driver must still reach the bar's real action exactly once.
  const { submitConfirmDecision } = await import('../dist/testing/index.js');
  await import('../dist/components/lr-confirm-bar.js');
  const { LitElement, html, nothing } = await import('lit');
  class ConditionalApproval extends LitElement {
    static properties = { pending: { type: Boolean } };
    constructor() {
      super();
      this.pending = false;
    }
    render() {
      return this.pending ? html`<lr-confirm-bar></lr-confirm-bar>` : nothing;
    }
  }
  customElements.define('happy-conditional-approval', ConditionalApproval);
  const approvalView = document.createElement('happy-conditional-approval');
  document.body.append(approvalView);
  await approvalView.updateComplete;
  approvalView.pending = true;
  await approvalView.updateComplete;
  const approvalBar = approvalView.renderRoot.querySelector('lr-confirm-bar');
  assert.ok(approvalBar?.isConnected, 'the conditional bar is connected');
  let approveRequests = 0;
  approvalBar.addEventListener('lr-approve-request', () => { approveRequests++; });
  await submitConfirmDecision(approvalBar, 'approved');
  assert.equal(approveRequests, 1, 'the driver dispatches exactly one approval request on a just-rendered bar');
  assert.equal(approvalBar.decision, 'approved', 'the just-rendered bar settles its decision');

  // Keep the focus checks inside an application shadow root. The active row is found both
  // before a page shift and after the button or its transfer disappears.
  await import('../dist/components/lr-transfer-manager.js');
  const { focusFirstAvailable } = await import('../dist/internal/focus-navigation.js');
  const manager = document.createElement('lr-transfer-manager');
  const queue = ['a', 'b', 'c', 'd', 'e'].map(id => ({ id, name: id, status: 'active', bytesDone: 1 }));
  manager.renderContent = row => html`<div part="panel"><ul part="list"><li part="item" data-id=${row.id}>Preview</li></ul></div>`;
  Object.assign(manager, { embedded: true, withPagination: true, page: 2, pageSize: 2, transfers: queue });
  root.append(manager);
  await manager.updateComplete;
  const pause = manager.shadowRoot.querySelector('[data-id="c"] [data-action="pause"]');
  assert.ok(focusFirstAvailable(pause), 'the row button takes focus');
  manager.transfers = queue.slice(1);
  await manager.updateComplete;
  assert.equal(manager.page, 1, 'the page follows the focused transfer');
  assert.ok(manager.shadowRoot.activeElement === pause, 'the same button retains focus');
  manager.transfers = [queue[1], { ...queue[2], allowedActions: ['cancel'] }, ...queue.slice(3)];
  await manager.updateComplete;
  assert.equal(manager.shadowRoot.activeElement?.dataset.id, 'c', 'focus stays on the row when Pause leaves');
  manager.transfers = [queue[1], ...queue.slice(3)];
  await manager.updateComplete;
  assert.equal(manager.shadowRoot.activeElement?.dataset.id, 'b', 'a surviving neighbor takes focus after removal');
  assert.equal(manager.shadowRoot.activeElement?.getAttribute('aria-posinset'), '1', 'focus stays out of the preview');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(errors.map(String), [], 'no synchronous or deferred Happy DOM errors');
  console.log('check-happy-dom: public shims support live shadow stylesheet lists, marked token scopes and drivers on just-rendered components.');
} finally {
  document.body.innerHTML = '';
  await window.happyDOM.abort();
}

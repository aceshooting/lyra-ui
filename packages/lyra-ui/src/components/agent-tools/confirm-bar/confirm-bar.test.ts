import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import { LitElement, html as litHtml, type PropertyValues } from 'lit';
import { state } from 'lit/decorators.js';
import '../../lr-confirm-bar.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import type { LyraConfirmBar } from '../../lr-confirm-bar.js';
import type { LyraButton } from '../../forms/button/button.class.js';
import { nextHostUpdateOpportunity } from '../../../internal/focus-navigation.js';

// One test intentionally exercises a late waitUntil() call and its documented no-op diagnostic.
expectDevWarning('lyra-confirm-bar-wait-until-after-dispatch');

it('defaults to decision null, pendingAction null, variant neutral, and shows Deny before Approve', async () => {
  const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
  expect(el.decision).to.equal(null);
  expect(el.pendingAction).to.equal(null);
  expect(el.hasAttribute('pending-action')).to.be.false;
  expect(el.variant).to.equal('neutral');
  const buttons = [...el.shadowRoot!.querySelectorAll('lr-button')];
  const denyIndex = buttons.findIndex((b) => b.getAttribute('part') === 'deny-button');
  const approveIndex = buttons.findIndex((b) => b.getAttribute('part') === 'approve-button');
  expect(denyIndex).to.be.greaterThan(-1);
  expect(denyIndex).to.be.lessThan(approveIndex);
});

it('renders the default toolName heading, or the generic-tool fallback when unset', async () => {
  const el = (await fixture(html`<lr-confirm-bar tool-name="run_shell"></lr-confirm-bar>`)) as LyraConfirmBar;
  expect(el.shadowRoot!.querySelector('[part="tool-name"]')!.textContent).to.equal('run_shell');

  const generic = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
  expect(generic.shadowRoot!.querySelector('[part="tool-name"]')!.textContent).to.equal('tool');
});

it('renders repeated heading placeholders and does not append a tool omitted by the translation', async () => {
  const repeated = (await fixture(html`
    <lr-confirm-bar tool-name="search" .strings=${{ toolApprovalHeading: '{tool} then {tool}?' }}></lr-confirm-bar>
  `)) as LyraConfirmBar;
  expect(repeated.shadowRoot!.querySelector('[part="heading"]')!.textContent!.trim()).to.equal('search then search?');
  expect(repeated.shadowRoot!.querySelectorAll('[part="tool-name"]').length).to.equal(2);

  const omitted = (await fixture(html`
    <lr-confirm-bar tool-name="search" .strings=${{ toolApprovalHeading: 'Proceed?' }}></lr-confirm-bar>
  `)) as LyraConfirmBar;
  expect(omitted.shadowRoot!.querySelector('[part="heading"]')!.textContent!.trim()).to.equal('Proceed?');
});

it('moves focus to status before a pending decision is finalized externally', async () => {
  const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
  const approve = el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton;
  el.addEventListener('lr-approve-request', (event) => event.preventDefault(), { once: true });
  approve.click();
  await el.updateComplete;
  approve.focus();
  el.decision = 'approved';
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement!.getAttribute('part')).to.equal('status');
});

it('a free-form heading wins over toolName and renders with no tool-name part', async () => {
  const el = (await fixture(
    html`<lr-confirm-bar tool-name="run_shell" heading="Send this email?"></lr-confirm-bar>`,
  )) as LyraConfirmBar;
  expect(el.shadowRoot!.querySelector('[part="heading"]')!.textContent!.trim()).to.equal('Send this email?');
  expect((el.shadowRoot!.querySelector('[part="tool-name"]')) == null).to.be.true;
});

it('hides the empty body wrapper when no default-slot content is projected, and shows it once content is added', async () => {
  const empty = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
  const emptyBody = empty.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  expect(emptyBody.hasAttribute('hidden')).to.be.true;

  const withBody = (await fixture(
    html`<lr-confirm-bar><p>Proposed diff preview</p></lr-confirm-bar>`,
  )) as LyraConfirmBar;
  const filledBody = withBody.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  expect(filledBody.hasAttribute('hidden')).to.be.false;
});

it('shows initial and dynamically-added text-only default-slot content', async () => {
  const initial = (await fixture(html`<lr-confirm-bar>Proposed diff preview</lr-confirm-bar>`)) as LyraConfirmBar;
  const initialBody = initial.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  expect(initialBody.hasAttribute('hidden')).to.be.false;

  const dynamic = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
  const slot = dynamic.shadowRoot!.querySelector<HTMLSlotElement>('[part="body"] slot')!;
  const added = oneEvent(slot, 'slotchange');
  const text = document.createTextNode('Runtime diff preview');
  dynamic.append(text);
  await added;
  await dynamic.updateComplete;
  const dynamicBody = dynamic.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  expect(dynamicBody.hasAttribute('hidden')).to.be.false;

  const removed = oneEvent(slot, 'slotchange');
  text.remove();
  await removed;
  await dynamic.updateComplete;
  expect(dynamicBody.hasAttribute('hidden')).to.be.true;

  const whitespace = (await fixture(html`<lr-confirm-bar>  \n  </lr-confirm-bar>`)) as LyraConfirmBar;
  const whitespaceBody = whitespace.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  expect(whitespaceBody.hasAttribute('hidden')).to.be.true;
});

it('re-reads body presence after light DOM changes while detached', async () => {
  const el = (await fixture(html`<lr-confirm-bar>Proposed diff preview</lr-confirm-bar>`)) as LyraConfirmBar;
  const parent = el.parentNode!;
  const body = (): HTMLElement => el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
  const text = el.firstChild as Text;
  expect(body().hidden).to.equal(false);

  // Editing a slotted text node's data changes no slot assignment, so no slotchange fires; the
  // reconnect itself must re-read presence.
  el.remove();
  text.data = '   ';
  parent.appendChild(el);
  await el.updateComplete;
  expect(body().hidden).to.equal(true);

  el.remove();
  text.data = 'Edited preview';
  parent.appendChild(el);
  await el.updateComplete;
  expect(body().hidden).to.equal(false);

  el.remove();
  el.replaceChildren();
  parent.appendChild(el);
  await el.updateComplete;
  expect(body().hidden).to.equal(true);

  el.remove();
  el.append('Replacement preview');
  parent.appendChild(el);
  await el.updateComplete;
  expect(body().hidden).to.equal(false);
});

it('shows args read-only inside a collapsed lr-details + lr-json-viewer only when args is defined', async () => {
  const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
  expect((el.shadowRoot!.querySelector('[part="args"]')) == null).to.be.true;

  const withArgs = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
  withArgs.args = { path: '/etc/hosts' };
  await withArgs.updateComplete;
  const details = withArgs.shadowRoot!.querySelector('[part="args"]') as HTMLElement & { open: boolean };
  expect((details) != null).to.equal(true);
  expect(details.open).to.be.false; // collapsed by default
  expect(details.tagName.toLowerCase()).to.equal('lr-details');
  const viewer = details.querySelector('lr-json-viewer') as HTMLElement & { data: unknown };
  expect(viewer.data).to.deep.equal({ path: '/etc/hosts' });
});

it('stops the nested json-viewer\'s lr-copy (and sibling clipboard/search events) from leaking past the host', async () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: () => Promise.resolve() },
  });
  try {
    const el = (await fixture(
      html`<lr-confirm-bar .args=${{ path: '/etc/hosts' }}></lr-confirm-bar>`,
    )) as LyraConfirmBar;
    const details = el.shadowRoot!.querySelector('[part="args"]') as HTMLElement & { open: boolean };
    details.open = true;
    await el.updateComplete;
    const viewer = details.querySelector('lr-json-viewer') as HTMLElement & {
      copyable: boolean;
      updateComplete: Promise<unknown>;
    };
    viewer.copyable = true;
    await viewer.updateComplete;
    const observed: string[] = [];
    for (const type of ['lr-copy', 'lr-error', 'lr-copy-error', 'lr-search-change']) {
      el.addEventListener(type, () => observed.push(type));
    }
    const copyButton = viewer.shadowRoot!.querySelector('[part="copy-button"]') as HTMLButtonElement;
    const viewerCopied = oneEvent(viewer, 'lr-copy');
    copyButton.click();
    await viewerCopied; // proves the copy action completed and the event fired on the viewer itself
    expect(observed).to.deep.equal([]);
  } finally {
    if (original) Object.defineProperty(navigator, 'clipboard', original);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});

it('lr-approve-request carries args as-is; lr-deny-request carries only the resolver; both set decision and remove the buttons', async () => {
  const approveEl = (await fixture(
    html`<lr-confirm-bar .args=${{ x: 1 }}></lr-confirm-bar>`,
  )) as LyraConfirmBar;
  const approvePromise = oneEvent(approveEl, 'lr-approve-request');
  (approveEl.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
  const approveDetail = (await approvePromise).detail as { args: unknown; waitUntil: unknown };
  expect(approveDetail.args, 'args reach the listener unedited').to.deep.equal({ x: 1 });
  expect(typeof approveDetail.waitUntil).to.equal('function');
  await approveEl.updateComplete;
  expect(approveEl.decision).to.equal('approved');
  expect((approveEl.shadowRoot!.querySelector('[part="approve-button"]')) == null).to.be.true;
  expect((approveEl.shadowRoot!.querySelector('[part="deny-button"]')) == null).to.be.true;

  const denyEl = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
  const denyPromise = oneEvent(denyEl, 'lr-deny-request');
  (denyEl.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton).click();
  // lr-deny-request still carries no data of its own -- `waitUntil` is the resolver every decision event
  // carries, not a denial payload -- so a listener reading the detail for deny-specific information
  // finds nothing, exactly as it did when the detail was null and exactly as
  // lr-tool-approval-dialog's own lr-deny-request still behaves.
  const denyDetail = (await denyPromise).detail as { waitUntil: unknown };
  expect(Object.keys(denyDetail)).to.deep.equal(['waitUntil']);
  expect(typeof denyDetail.waitUntil).to.equal('function');
  await denyEl.updateComplete;
  expect(denyEl.decision).to.equal('denied');
});

it('shows visible decided-state text, never color alone, and reflects decision as a host attribute', async () => {
  const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
  (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="status"]')!.textContent!.trim()).to.equal('Approved');
  expect(el.getAttribute('decision')).to.equal('approved');
});

it('moves focus to [part="status"] synchronously on activation, before the buttons unmount', async () => {
  const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
  const approveButton = el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton;
  approveButton.click();
  // Synchronous: no await needed before this assertion.
  expect(el.shadowRoot!.activeElement!.getAttribute('part')).to.equal('status');
});

it('announces the decision via an internal polite live region', async () => {
  const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
  const liveRegion = el.shadowRoot!.querySelector('lr-live-region')!;
  const regionText = () => liveRegion.shadowRoot!.querySelector('[part="region"]')!.textContent ?? '';
  (el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton).click();
  await el.updateComplete;
  await new Promise((r) => requestAnimationFrame(r));
  expect(regionText()).to.equal('Action denied.');
});

it('does not announce an initially supplied decision on mount', async () => {
  const el = (await fixture(html`<lr-confirm-bar decision="approved"></lr-confirm-bar>`)) as LyraConfirmBar;
  const liveRegion = el.shadowRoot!.querySelector('lr-live-region')!;
  const regionText = () => liveRegion.shadowRoot!.querySelector('[part="region"]')!.textContent ?? '';
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  expect(regionText()).to.equal('');
});

it('a host-set decision renders identically but emits nothing itself', async () => {
  const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
  let approveFired = false;
  let denyFired = false;
  el.addEventListener('lr-approve-request', () => (approveFired = true));
  el.addEventListener('lr-deny-request', () => (denyFired = true));
  el.decision = 'approved';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="status"]')!.textContent!.trim()).to.equal('Approved');
  expect(approveFired).to.be.false;
  expect(denyFired).to.be.false;
});

it('routes the decided-state status color through --lr-confirm-bar-approved-color/-denied-color', async () => {
  const approved = (await fixture(
    html`<lr-confirm-bar style="--lr-confirm-bar-approved-color: rgb(1, 2, 3)"></lr-confirm-bar>`,
  )) as LyraConfirmBar;
  (approved.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
  await approved.updateComplete;
  expect(getComputedStyle(approved.shadowRoot!.querySelector('[part="status"]') as HTMLElement).color).to.equal(
    'rgb(1, 2, 3)',
  );

  const denied = (await fixture(
    html`<lr-confirm-bar style="--lr-confirm-bar-denied-color: rgb(4, 5, 6)"></lr-confirm-bar>`,
  )) as LyraConfirmBar;
  (denied.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton).click();
  await denied.updateComplete;
  expect(getComputedStyle(denied.shadowRoot!.querySelector('[part="status"]') as HTMLElement).color).to.equal(
    'rgb(4, 5, 6)',
  );
});

it('reflects variant to a host attribute', async () => {
  const el = (await fixture(html`<lr-confirm-bar variant="danger"></lr-confirm-bar>`)) as LyraConfirmBar;
  expect(el.getAttribute('variant')).to.equal('danger');
});

it('is role="group" labeled by the heading', async () => {
  const el = (await fixture(html`<lr-confirm-bar tool-name="run_shell"></lr-confirm-bar>`)) as LyraConfirmBar;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.getAttribute('role')).to.equal('group');
  const labelledBy = base.getAttribute('aria-labelledby');
  expect(labelledBy).to.be.a('string');
  expect((el.shadowRoot!.getElementById(labelledBy!)) === (el.shadowRoot!.querySelector('[part="heading"]'))).to.equal(true);
});

it('lets a host aria-label override the heading-derived accessible name', async () => {
  const el = (await fixture(
    html`<lr-confirm-bar tool-name="run_shell" aria-label="Destructive command approval"></lr-confirm-bar>`,
  )) as LyraConfirmBar;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.getAttribute('role')).to.equal('group');
  expect(base.getAttribute('aria-label')).to.equal('Destructive command approval');
  expect(base.hasAttribute('aria-labelledby')).to.equal(false);
});

it('is accessible before and after a decision, with and without args', async () => {
  const plain = (await fixture(html`<lr-confirm-bar tool-name="run_shell"></lr-confirm-bar>`)) as LyraConfirmBar;
  await expect(plain).to.be.accessible();

  const withArgs = (await fixture(
    html`<lr-confirm-bar tool-name="run_shell" .args=${{ cmd: 'ls' }}></lr-confirm-bar>`,
  )) as LyraConfirmBar;
  await expect(withArgs).to.be.accessible();

  const decided = (await fixture(html`<lr-confirm-bar decision="approved"></lr-confirm-bar>`)) as LyraConfirmBar;
  await expect(decided).to.be.accessible();
});

it('keeps a default (non-compact) bar from collapsing in a shrink-to-fit flex row', async () => {
  // `container-type: inline-size` strips content-based intrinsic sizing, so an inline-size query
  // container placed in a shrink-to-fit context needs a contain-intrinsic-inline-size fallback or
  // it collapses to a sliver. The compact variant sets `container: none` and is unaffected.
  const wrapper = (await fixture(html`
    <div style="display: flex; align-items: flex-start;">
      <lr-confirm-bar tool-name="run_shell"></lr-confirm-bar>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector('lr-confirm-bar') as LyraConfirmBar;
  await el.updateComplete;
  expect(el.getBoundingClientRect().width).to.be.greaterThan(100);
  const approve = el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton;
  expect(approve.getBoundingClientRect().width).to.be.greaterThan(0);
});

it('chains willUpdate()/updated() to super so a mixin layered under LyraElement would still run', async () => {
  // No shared mixin overrides either hook today, so the only way to prove the chain is live
  // (rather than grepping source text for the call) is to patch the base-class hooks a future
  // mixin would extend and confirm they actually fire.
  const proto = LitElement.prototype as unknown as Record<string, unknown>;
  const hooks = ['willUpdate', 'updated'] as const;
  const saved = hooks.map((hook) => ({
    hook,
    hadOwn: Object.prototype.hasOwnProperty.call(LitElement.prototype, hook),
    original: proto[hook] as ((changed: PropertyValues) => void) | undefined,
  }));
  // Recorded per tag name, never as a bare boolean: this component's own shadow root mounts
  // <lr-button>/<lr-live-region>, which are LitElement subclasses too and would trip a shared flag
  // regardless of whether lr-confirm-bar itself chained anything.
  const calledBy: Record<string, Set<string>> = { willUpdate: new Set(), updated: new Set() };
  for (const { hook, original } of saved) {
    proto[hook] = function (this: LitElement, changed: PropertyValues) {
      calledBy[hook]!.add(this.localName);
      original?.call(this, changed);
    };
  }
  try {
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    await el.updateComplete;
    expect(calledBy['willUpdate']!.has('lr-confirm-bar'), 'willUpdate chained to super').to.equal(true);
    expect(calledBy['updated']!.has('lr-confirm-bar'), 'updated chained to super').to.equal(true);
  } finally {
    for (const { hook, hadOwn, original } of saved) {
      if (hadOwn) proto[hook] = original;
      else delete proto[hook];
    }
  }
});

describe('returnFocusTo against a real conditionally re-rendering Lit host', () => {
  // The documented motivating case, reproduced with a genuine reactive host rather than a fixture
  // that keeps a stable `back` button around for the bar's whole lifetime: a conditional render
  // swaps its own trigger out for `<lr-confirm-bar>`, and swaps a BRAND NEW trigger back in once a
  // decision lands. The host's own re-render runs on Lit's ordinary microtask-batched update
  // cycle -- exactly the same relative ordering every other supported framework's commit has to
  // this bar's own synchronous focus handoff, which is why a plain Lit host is sufficient to
  // reproduce the bug the request described for React/Vue/Svelte hosts too.
  class ConfirmBarSwapHost extends LitElement {
    @state() confirming = false;

    protected override createRenderRoot(): ShadowRoot {
      return this.attachShadow({ mode: 'open' });
    }

    protected override render() {
      if (!this.confirming) {
        return litHtml`<button
          type="button"
          data-action="delete"
          @click=${() => {
            this.confirming = true;
          }}
        >Delete</button>`;
      }
      return litHtml`<lr-confirm-bar
        tool-name="delete"
        .returnFocusTo=${() => this.shadowRoot!.querySelector<HTMLElement>('[data-action="delete"]')}
        @lr-deny-request=${() => {
          this.confirming = false;
        }}
        @lr-approve-request=${(event: CustomEvent<{ waitUntil: (p: Promise<unknown>) => void }>) => {
          event.preventDefault();
        }}
      ></lr-confirm-bar>`;
    }
  }
  customElements.define('confirm-bar-swap-host-test', ConfirmBarSwapHost);

  async function swapHostFixture(): Promise<ConfirmBarSwapHost> {
    const host = await fixture<ConfirmBarSwapHost>(
      html`<confirm-bar-swap-host-test></confirm-bar-swap-host-test>`,
    );
    await host.updateComplete;
    return host;
  }

  it('lands focus on the re-created trigger after an immediate Deny click', async () => {
    const host = await swapHostFixture();
    host.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="delete"]')!.click();
    await host.updateComplete;
    const bar = host.shadowRoot!.querySelector('lr-confirm-bar') as LyraConfirmBar;
    await bar.updateComplete;

    (bar.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton).click();
    // The host's `lr-deny-request` listener clears `confirming` synchronously, inside the bar's own
    // synchronous dispatch -- but the host's own re-render (the thing that removes the bar and
    // re-creates the trigger) is scheduled asynchronously, same as every supported framework.
    await nextHostUpdateOpportunity();
    await nextHostUpdateOpportunity();
    await host.updateComplete;

    const recreatedTrigger = host.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="delete"]');
    expect(recreatedTrigger === null, 'the host swapped the bar back out for a new trigger').to.equal(false);
    expect(
      host.shadowRoot!.querySelector('lr-confirm-bar') === null,
      'the old bar is gone, not merely hidden',
    ).to.equal(true);
    expect(
      host.shadowRoot!.activeElement === recreatedTrigger,
      'focus landed on the re-created trigger, not <body> or [part="status"]',
    ).to.equal(true);
  });

  it('lands focus on the re-created trigger after a deferred decision write', async () => {
    const host = await swapHostFixture();
    host.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="delete"]')!.click();
    await host.updateComplete;
    const bar = host.shadowRoot!.querySelector('lr-confirm-bar') as LyraConfirmBar;
    await bar.updateComplete;

    (bar.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    await bar.updateComplete;
    expect(bar.pendingAction).to.equal('approve');

    // The documented deferred-path shape: the decision lands first, and only afterward does the
    // host clear its own state, both from the same async continuation -- matching the reference's
    // own worked example (`llms/agent-tools.md`'s async `lr-approve-request` handler).
    bar.decision = 'approved';
    host.confirming = false;
    await nextHostUpdateOpportunity();
    await nextHostUpdateOpportunity();
    await host.updateComplete;

    const recreatedTrigger = host.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="delete"]');
    expect(recreatedTrigger === null, 'the host swapped the bar back out for a new trigger').to.equal(false);
    expect(
      host.shadowRoot!.activeElement === recreatedTrigger,
      'focus landed on the re-created trigger, not <body> or [part="status"]',
    ).to.equal(true);
  });

  it('never overrides a focus move the host or user made between park and resolution', async () => {
    const host = await swapHostFixture();
    host.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="delete"]')!.click();
    await host.updateComplete;
    const bar = host.shadowRoot!.querySelector('lr-confirm-bar') as LyraConfirmBar;
    await bar.updateComplete;

    const elsewhere = document.createElement('button');
    elsewhere.textContent = 'Somewhere else entirely';
    document.body.appendChild(elsewhere);
    try {
      (bar.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton).click();
      // Simulate a user tabbing away (or the host explicitly moving focus) before the deferred
      // re-resolution has had its chance to run.
      elsewhere.focus();
      await nextHostUpdateOpportunity();
      await nextHostUpdateOpportunity();
      await host.updateComplete;

      expect(
        document.activeElement === elsewhere,
        'the newer, genuinely different focus move was not overridden',
      ).to.equal(true);
    } finally {
      elsewhere.remove();
    }
  });
});

describe('lr-confirm-bar heading-level', () => {
  const heading = (el: LyraConfirmBar): HTMLElement => el.shadowRoot!.querySelector('[part="heading"]') as HTMLElement;

  it('keeps the heading a plain group label by default and exposes it at the requested level', async () => {
    const plain = await fixture<LyraConfirmBar>(html`<lr-confirm-bar tool-name="run_shell"></lr-confirm-bar>`);
    expect(plain.headingLevel).to.equal('none');
    expect(heading(plain).hasAttribute('role')).to.equal(false);
    expect(heading(plain).hasAttribute('aria-level')).to.equal(false);
    const leveled = await fixture<LyraConfirmBar>(html`<lr-confirm-bar tool-name="run_shell" heading-level="2"></lr-confirm-bar>`);
    expect(heading(leveled).getAttribute('role')).to.equal('heading');
    expect(heading(leveled).getAttribute('aria-level')).to.equal('2');
    expect(leveled.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-labelledby')).to.equal(heading(leveled).id);
    await expect(leveled).to.be.accessible();
  });

  it('returns to the plain group label when the heading-level attribute is removed', async () => {
    const el = await fixture<LyraConfirmBar>(html`<lr-confirm-bar tool-name="run_shell" heading-level="2"></lr-confirm-bar>`);
    expect(heading(el).getAttribute('aria-level')).to.equal('2');
    el.removeAttribute('heading-level');
    await el.updateComplete;
    expect(heading(el).hasAttribute('role')).to.equal(false);
    expect(heading(el).hasAttribute('aria-level')).to.equal(false);
  });
});

it('retires an in-flight waitUntil decision when the proposal is rebound before it settles', async () => {
  const el = (await fixture(html`<lr-confirm-bar tool-name="first" .args=${{ a: 1 }}></lr-confirm-bar>`)) as LyraConfirmBar;
  let release!: () => void;
  el.addEventListener('lr-approve-request', (event) => {
    (event as CustomEvent<{ waitUntil(p: Promise<unknown>): void }>).detail.waitUntil(new Promise<void>((resolve) => { release = resolve; }));
  });
  let settled = 0;
  el.addEventListener('lr-decision-settled', () => { settled++; });
  el.shadowRoot!.querySelector<HTMLElement>('[part="approve-button"]')!.click();
  await el.updateComplete;
  expect(el.pendingAction).to.equal('approve');

  el.toolName = 'second';
  await el.updateComplete;
  expect(el.pendingAction, 'the new proposal starts undecided').to.equal(null);

  release();
  await new Promise((resolve) => setTimeout(resolve, 20));
  await el.updateComplete;
  expect(el.decision, 'the stale save cannot decide the new proposal').to.equal(null);
  expect(settled).to.equal(0);
});

describe('lr-confirm-bar decided footer', () => {
  it('drops the empty decided footer at the default size so it costs no column gap', async () => {
    const el = (await fixture(html`<lr-confirm-bar tool-name="run_shell"></lr-confirm-bar>`)) as LyraConfirmBar;
    el.decision = 'approved';
    await el.updateComplete;
    const root = el.shadowRoot!;
    const base = root.querySelector<HTMLElement>('[part="base"]')!;
    const footer = root.querySelector<HTMLElement>('[part="footer"]')!;
    const heading = root.querySelector<HTMLElement>('[part="heading"]')!;
    const status = root.querySelector<HTMLElement>('[part="status"]')!;
    expect(getComputedStyle(footer).display).to.equal('none');
    const gap = parseFloat(getComputedStyle(base).rowGap);
    const between = status.getBoundingClientRect().top - heading.getBoundingClientRect().bottom;
    expect(Math.abs(between - gap) < 1).to.equal(true);
  });

  it('keeps the decided footer laid out while it carries slotted content', async () => {
    const el = (await fixture(html`<lr-confirm-bar tool-name="run_shell"
      ><label slot="footer"><input type="checkbox" /> Remember</label></lr-confirm-bar
    >`)) as LyraConfirmBar;
    el.decision = 'denied';
    await el.updateComplete;
    const footer = el.shadowRoot!.querySelector<HTMLElement>('[part="footer"]')!;
    expect(getComputedStyle(footer).display).to.equal('flex');
    expect(footer.getBoundingClientRect().height > 0).to.equal(true);
  });

  it('keeps the undecided footer laid out with no slotted content', async () => {
    const el = (await fixture(html`<lr-confirm-bar tool-name="run_shell"></lr-confirm-bar>`)) as LyraConfirmBar;
    const footer = el.shadowRoot!.querySelector<HTMLElement>('[part="footer"]')!;
    expect(getComputedStyle(footer).display).to.equal('flex');
    el.decision = 'approved';
    await el.updateComplete;
    el.decision = null;
    await el.updateComplete;
    expect(getComputedStyle(footer).display).to.equal('flex');
  });
});

it('supports independent button appearances and themed frame and heading styles', async () => {
  const bar = await fixture<LyraConfirmBar>(html`<lr-confirm-bar variant="danger"></lr-confirm-bar>`);
  const root = bar.shadowRoot!;
  const deny = root.querySelector<LyraButton>('[part="deny-button"]')!;
  const approve = root.querySelector<LyraButton>('[part="approve-button"]')!;
  expect([deny.appearance, approve.appearance, approve.variant]).to.deep.equal(['outlined', 'accent', 'danger']);
  bar.setAttribute('deny-appearance', 'plain');
  bar.approveAppearance = 'outlined';
  bar.style.setProperty('--lr-confirm-bar-border-color', 'rgb(25, 30, 35)');
  bar.style.setProperty('--lr-confirm-bar-radius', '7px');
  bar.style.setProperty('--lr-confirm-bar-heading-font-size', '19px');
  bar.style.setProperty('--lr-confirm-bar-heading-font-weight', '500');
  await bar.updateComplete;
  await approve.updateComplete;
  await deny.updateComplete;
  expect([deny.appearance, approve.appearance, approve.variant]).to.deep.equal(['plain', 'outlined', 'danger']);
  const base = getComputedStyle(root.querySelector('[part="base"]')!);
  const heading = getComputedStyle(root.querySelector('[part="heading"]')!);
  expect([base.borderTopColor, base.borderTopLeftRadius, heading.fontSize, heading.fontWeight])
    .to.deep.equal(['rgb(25, 30, 35)', '7px', '19px', '500']);

  bar.removeAttribute('deny-appearance');
  await bar.updateComplete;
  expect(deny.appearance).to.equal('outlined');
});

it('hands focus off when the host writes decision directly while a button is focused and handles throwing returnFocusTo thunks', async () => {
  const bar = await fixture<LyraConfirmBar>(html`<lr-confirm-bar tool-name="run_shell"></lr-confirm-bar>`);
  const approve = bar.shadowRoot!.querySelector<LyraButton>('[part="approve-button"]')!;
  await approve.updateComplete;
  approve.focus();
  bar.returnFocusTo = () => { throw new Error('missing target'); };
  bar.decision = 'approved';
  await bar.updateComplete;
  expect(bar.shadowRoot!.activeElement?.getAttribute('part')).to.equal('status');
});

it('cancels deferred autofocus when autofocus is cleared before the initial focus lands', async () => {
  const outside = await fixture<HTMLButtonElement>(html`<button type="button">Outside</button>`);
  outside.focus();
  const bar = document.createElement('lr-confirm-bar') as LyraConfirmBar;
  bar.autofocus = true;
  document.body.append(bar);
  try {
    bar.autofocus = false;
    await bar.updateComplete;
    await Promise.resolve();
    expect(document.activeElement === outside).to.equal(true);
  } finally {
    bar.remove();
  }
});

it('keeps focus on the activated button when a vetoing listener resolves pendingAction back to null', async () => {
  const el = await fixture<LyraConfirmBar>(html`<lr-confirm-bar tool-name="run_shell"></lr-confirm-bar>`);
  const approve = el.shadowRoot!.querySelector<LyraButton>('[part="approve-button"]')!;
  await approve.updateComplete;
  el.addEventListener('lr-approve-request', (event) => {
    event.preventDefault();
    el.pendingAction = null;
  });
  approve.focus();
  approve.click();
  await el.updateComplete;
  expect(el.pendingAction).to.equal(null);
  expect(el.shadowRoot!.activeElement === approve).to.equal(true);
});

it('parks focus on [part="status"] when pendingAction is written directly while a button is focused', async () => {
  const el = await fixture<LyraConfirmBar>(html`<lr-confirm-bar tool-name="run_shell"></lr-confirm-bar>`);
  const approve = el.shadowRoot!.querySelector<LyraButton>('[part="approve-button"]')!;
  await approve.updateComplete;
  approve.focus();
  expect(el.shadowRoot!.activeElement === approve).to.equal(true);
  el.pendingAction = 'approve';
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('status');
});

it('autofocus falls back to [part="status"] when Deny is loading (pending-action="deny")', async () => {
  const el = await fixture<LyraConfirmBar>(
    html`<lr-confirm-bar autofocus pending-action="deny" tool-name="run_shell"></lr-confirm-bar>`,
  );
  const deny = el.shadowRoot!.querySelector<LyraButton>('[part="deny-button"]')!;
  await deny.updateComplete;
  await el.updateComplete;
  await Promise.resolve();
  expect(deny.loading).to.equal(true);
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('status');
});

it('does not steal focus with autofocus if another external control takes focus before initial focus settles', async () => {
  const other = await fixture<HTMLButtonElement>(html`<button type="button">Other</button>`);
  const bar = document.createElement('lr-confirm-bar') as LyraConfirmBar;
  bar.autofocus = true;
  bar.toolName = 'run_shell';
  document.body.append(bar);
  try {
    await bar.updateComplete;
    other.focus();
    const deny = bar.shadowRoot!.querySelector<LyraButton>('[part="deny-button"]');
    await deny?.updateComplete;
    await Promise.resolve();
    await Promise.resolve();
    expect(document.activeElement === other).to.equal(true);
  } finally {
    bar.remove();
  }
});

it('escape-denies ignores modified Escape and keyCode 229, yet still denies inside expanded args or native details', async () => {
  const el = await fixture<LyraConfirmBar>(html`
    <lr-confirm-bar escape-denies tool-name="run_shell" .args=${{ cmd: 'ls' }}>
      <details open><summary id="native-summary">More info</summary></details>
    </lr-confirm-bar>
  `);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  let denied = 0;
  el.addEventListener('lr-deny-request', () => { denied += 1; });

  for (const init of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }, { keyCode: 229 }]) {
    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true, ...init }));
  }
  expect(denied).to.equal(0);
  expect(el.decision).to.equal(null);

  const argsDetails = el.shadowRoot!.querySelector<HTMLElement & { open: boolean; updateComplete: Promise<unknown> }>('[part="args"]')!;
  argsDetails.open = true;
  await argsDetails.updateComplete;
  expect(argsDetails.hasAttribute('open')).to.equal(true);
  argsDetails.querySelector('lr-json-viewer')!.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }),
  );
  await el.updateComplete;
  expect(denied).to.equal(1);
  expect(el.decision).to.equal('denied');

  el.decision = null;
  await el.updateComplete;
  el.querySelector('#native-summary')!.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }),
  );
  await el.updateComplete;
  expect(denied).to.equal(2);
  expect(el.decision).to.equal('denied');
});

it('escape-denies honors an open popup even when the host is absent from composedPath()', async () => {
  const el = await fixture<LyraConfirmBar>(html`<lr-confirm-bar escape-denies tool-name="run_shell"></lr-confirm-bar>`);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const popup = document.createElement('div');
  popup.setAttribute('open', '');
  base.append(popup);
  try {
    let denied = 0;
    el.addEventListener('lr-deny-request', () => { denied += 1; });
    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    Object.defineProperty(event, 'composedPath', { value: () => [popup] });
    base.dispatchEvent(event);
    expect(denied).to.equal(0);
    expect(el.decision).to.equal(null);
  } finally {
    popup.remove();
  }
});

describe('approve-disabled and approve-disabled-reason', () => {
  it('renders no disabled reason and enables Approve when approve-disabled is unset', async () => {
    const el = await fixture<LyraConfirmBar>(html`
      <lr-confirm-bar tool-name="deploy" approve-disabled-reason="Awaiting checks"></lr-confirm-bar>
    `);
    const approve = el.shadowRoot!.querySelector<HTMLElement & { disabled: boolean }>('[part="approve-button"]')!;
    const reason = el.shadowRoot!.querySelector<HTMLElement>('[part="approve-disabled-reason"]')!;
    expect(el.approveDisabled).to.equal(false);
    expect(approve.disabled).to.equal(false);
    expect(approve.hasAttribute('aria-describedby')).to.equal(false);
    expect(reason.hidden).to.equal(true);
    expect(getComputedStyle(reason).display).to.equal('none');
  });

  it('disables only Approve while keeping Deny, escape-denies, and focus operational, and links reason via aria-describedby', async () => {
    const el = await fixture<LyraConfirmBar>(html`
      <lr-confirm-bar
        tool-name="deploy"
        approve-disabled
        approve-disabled-reason="Complete required checks before approving."
        escape-denies
      ></lr-confirm-bar>
    `);
    const deny = el.shadowRoot!.querySelector<HTMLElement & { disabled: boolean }>('[part="deny-button"]')!;
    const approve = el.shadowRoot!.querySelector<HTMLElement & { disabled: boolean }>('[part="approve-button"]')!;
    const reason = el.shadowRoot!.querySelector<HTMLElement>('[part="approve-disabled-reason"]')!;

    expect(el.hasAttribute('approve-disabled')).to.equal(true);
    expect(deny.disabled).to.equal(false);
    expect(approve.disabled).to.equal(true);
    expect(reason.hidden).to.equal(false);
    expect(reason.textContent?.trim()).to.equal('Complete required checks before approving.');
    expect(approve.getAttribute('aria-describedby')).to.equal(reason.id);
    await expect(el).to.be.accessible();

    let approvals = 0;
    let denials = 0;
    el.addEventListener('lr-approve-request', () => { approvals += 1; });
    el.addEventListener('lr-deny-request', () => { denials += 1; });

    approve.click();
    await el.updateComplete;
    expect(approvals).to.equal(0);
    expect(el.decision).to.equal(null);

    // Escape still denies while approve-disabled is set.
    el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }),
    );
    await el.updateComplete;
    expect(denials).to.equal(1);
    expect(el.decision).to.equal('denied');
    expect(reason.hidden).to.equal(true);
  });

  it('supports slotted approve-disabled-reason and shifts focus to Deny if Approve becomes disabled while focused', async () => {
    const el = await fixture<LyraConfirmBar>(html`
      <lr-confirm-bar tool-name="deploy">
        <span slot="approve-disabled-reason">Budget exhausted</span>
      </lr-confirm-bar>
    `);
    const approve = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('[part="approve-button"]')!;
    const deny = el.shadowRoot!.querySelector<HTMLElement>('[part="deny-button"]')!;
    await approve.updateComplete;
    approve.focus();
    expect(el.shadowRoot!.activeElement === approve).to.equal(true);

    el.approveDisabled = true;
    await el.updateComplete;
    const reason = el.shadowRoot!.querySelector<HTMLElement>('[part="approve-disabled-reason"]')!;
    expect(reason.hidden).to.equal(false);
    expect(approve.getAttribute('aria-describedby')).to.equal(reason.id);
    expect(el.shadowRoot!.activeElement === deny).to.equal(true);

    // Clicking Deny works even when Approve is disabled.
    let denials = 0;
    el.addEventListener('lr-deny-request', () => { denials += 1; });
    deny.click();
    await el.updateComplete;
    expect(denials).to.equal(1);
    expect(el.decision).to.equal('denied');
    expect(reason.hidden).to.equal(true);

    // If Approve becomes disabled while a pending approve bounces back, focus returns to Deny.
    const bounced = await fixture<LyraConfirmBar>(html`<lr-confirm-bar tool-name="deploy"></lr-confirm-bar>`);
    let rejectPending!: () => void;
    bounced.addEventListener('lr-approve-request', (event) => {
      event.detail.waitUntil(new Promise<void>((_, reject) => { rejectPending = reject; }));
    });
    const bouncedApprove = bounced.shadowRoot!.querySelector<HTMLElement>('[part="approve-button"]')!;
    const bouncedDeny = bounced.shadowRoot!.querySelector<HTMLElement>('[part="deny-button"]')!;
    bouncedApprove.focus();
    bouncedApprove.click();
    await bounced.updateComplete;
    bounced.approveDisabled = true;
    rejectPending();
    await bounced.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(bounced.shadowRoot!.activeElement === bouncedDeny).to.equal(true);
  });
});

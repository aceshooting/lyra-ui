import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-confirm-bar.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import type { LyraConfirmBar } from '../../lr-confirm-bar.js';
import type { LyraButton } from '../../forms/button/button.class.js';

// One test intentionally exercises a late waitUntil() call and its documented no-op diagnostic.
expectDevWarning('lyra-confirm-bar-wait-until-after-dispatch');

describe('size and frame', () => {
  const part = (el: LyraConfirmBar, name: string) => el.shadowRoot!.querySelector(`[part="${name}"]`) as HTMLElement;

  it('defaults size to "m", reflects it, and reflects size="s" when set', async () => {
    const plain = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    expect(plain.size).to.equal('m');
    expect(plain.getAttribute('size')).to.equal('m');

    const el = (await fixture(html`<lr-confirm-bar size="s"></lr-confirm-bar>`)) as LyraConfirmBar;
    expect(el.size).to.equal('s');
    expect(el.getAttribute('size')).to.equal('s');
  });

  it('defaults frame to "card" and reflects it, in the shared container-frame vocabulary', async () => {
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    expect(el.frame).to.equal('card');
    expect(el.getAttribute('frame')).to.equal('card');

    el.frame = 'plain';
    await el.updateComplete;
    expect(el.getAttribute('frame')).to.equal('plain');
  });

  it('size="s" is density only — it keeps the card border, radius and background', async () => {
    const regular = (await fixture(html`<lr-confirm-bar tool-name="run_shell"></lr-confirm-bar>`)) as LyraConfirmBar;
    const el = (await fixture(html`<lr-confirm-bar size="s" tool-name="run_shell"></lr-confirm-bar>`)) as LyraConfirmBar;

    const compactStyle = getComputedStyle(part(el, 'base'));
    const regularStyle = getComputedStyle(part(regular, 'base'));

    // Chrome stays exactly as the default card draws it.
    expect(compactStyle.borderTopWidth).to.equal(regularStyle.borderTopWidth);
    expect(compactStyle.borderTopWidth).to.not.equal('0px');
    expect(compactStyle.borderTopLeftRadius).to.equal(regularStyle.borderTopLeftRadius);
    expect(compactStyle.backgroundColor).to.equal(regularStyle.backgroundColor);
    expect(compactStyle.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');

    // Density genuinely tightens: non-zero, but smaller than the full card padding.
    expect(parseFloat(compactStyle.paddingTop)).to.be.greaterThan(0);
    expect(parseFloat(compactStyle.paddingTop)).to.be.lessThan(parseFloat(regularStyle.paddingTop));
  });

  it('retints the resting bar through --lr-confirm-bar-bg', async () => {
    const el = (await fixture(
      html`<lr-confirm-bar tool-name="delete_row" style="--lr-confirm-bar-bg: rgb(1, 2, 3)"></lr-confirm-bar>`,
    )) as LyraConfirmBar;
    expect(getComputedStyle(part(el, 'base')).backgroundColor).to.equal('rgb(1, 2, 3)');
  });

  it('leaves the resting bar on the shared surface token when --lr-confirm-bar-bg is unset', async () => {
    const el = (await fixture(
      html`<lr-confirm-bar data-lr-theme-scope tool-name="delete_row" style="--lr-color-surface: rgb(4, 5, 6)"></lr-confirm-bar>`,
    )) as LyraConfirmBar;
    expect(getComputedStyle(part(el, 'base')).backgroundColor).to.equal('rgb(4, 5, 6)');
  });

  it('keeps frame="plain" transparent regardless of --lr-confirm-bar-bg', async () => {
    const el = (await fixture(
      html`<lr-confirm-bar
        frame="plain"
        tool-name="delete_row"
        style="--lr-confirm-bar-bg: rgb(1, 2, 3)"
      ></lr-confirm-bar>`,
    )) as LyraConfirmBar;
    expect(getComputedStyle(part(el, 'base')).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  });

  it('frame="plain" is the chrome escape — border, radius, padding and background all go', async () => {
    const el = (await fixture(
      html`<lr-confirm-bar frame="plain" variant="danger" tool-name="delete_row"></lr-confirm-bar>`,
    )) as LyraConfirmBar;
    const baseStyle = getComputedStyle(part(el, 'base'));
    expect(baseStyle.borderTopWidth).to.equal('0px');
    expect(baseStyle.borderInlineStartWidth).to.equal('0px');
    expect(baseStyle.borderTopLeftRadius).to.equal('0px');
    expect(baseStyle.paddingTop).to.equal('0px');
    expect(baseStyle.paddingInlineStart).to.equal('0px');
    expect(baseStyle.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  });

  it('size="s" frame="plain" reproduces the pre-9.0.0 compact presentation, even with variant="danger"', async () => {
    const el = (await fixture(
      html`<lr-confirm-bar size="s" frame="plain" variant="danger" tool-name="delete_row"></lr-confirm-bar>`,
    )) as LyraConfirmBar;

    // The host itself must flip too -- restyling only [part='base'] still leaves a
    // `display: block` host that breaks the row it was dropped into.
    expect(getComputedStyle(el).display).to.equal('inline-flex');

    const baseStyle = getComputedStyle(part(el, 'base'));
    expect(baseStyle.flexDirection).to.equal('row');
    expect(baseStyle.borderTopWidth).to.equal('0px');
    expect(baseStyle.borderInlineStartWidth).to.equal('0px');
    expect(baseStyle.paddingTop).to.equal('0px');
    expect(baseStyle.paddingInlineStart).to.equal('0px');
    expect(baseStyle.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  });

  it('drops the compact chrome custom properties — re-chroming is frame="card" now', async () => {
    const el = (await fixture(html`
      <lr-confirm-bar
        size="s"
        frame="plain"
        tool-name="run_shell"
        style="--lr-confirm-bar-compact-background:rgb(1, 2, 3);--lr-confirm-bar-compact-border:2px solid rgb(4, 5, 6);--lr-confirm-bar-compact-radius:9px;"
      ></lr-confirm-bar>
    `)) as LyraConfirmBar;
    const baseStyle = getComputedStyle(part(el, 'base'));
    expect(baseStyle.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    expect(baseStyle.borderTopWidth).to.equal('0px');
    expect(baseStyle.borderTopLeftRadius).to.equal('0px');
  });

  it('neutralizes the narrow-container query so the buttons are not stretched inside a table cell', async () => {
    const wrap = await fixture(html`
      <div style="inline-size:240px;">
        <lr-confirm-bar size="s" tool-name="run_shell"></lr-confirm-bar>
        <lr-confirm-bar tool-name="run_shell"></lr-confirm-bar>
      </div>
    `);
    const compact = wrap.querySelector<LyraConfirmBar>('lr-confirm-bar[size="s"]');
    const regular = wrap.querySelector<LyraConfirmBar>('lr-confirm-bar:not([size="s"])');
    if (!compact || !regular) throw new Error('Expected both compact and regular confirm bars.');

    expect(getComputedStyle(compact).containerType).to.equal('normal');
    expect(getComputedStyle(part(compact, 'deny-button')).flexGrow).to.equal('0');

    // Control: the same 240px allocation *does* trip the query in the default presentation, which
    // is exactly what makes it wrong for a compact bar dropped into a narrow cell.
    expect(getComputedStyle(regular).containerType).to.equal('inline-size');
    expect(getComputedStyle(part(regular, 'deny-button')).flexGrow).to.equal('1');
  });

  it('does not match an unrelated narrow ancestor query container while size="s"', async () => {
    const wrap = await fixture(html`
      <div style="container-type:inline-size;inline-size:240px;">
        <lr-confirm-bar size="s" tool-name="run_shell"></lr-confirm-bar>
      </div>
    `);
    const compact = wrap.querySelector('lr-confirm-bar') as LyraConfirmBar;
    expect(getComputedStyle(part(compact, 'deny-button')).flexGrow).to.equal('0');
  });

  it('keeps the focus-management contract: focus lands on [part="status"] before the buttons unmount', async () => {
    const el = (await fixture(html`<lr-confirm-bar size="s"></lr-confirm-bar>`)) as LyraConfirmBar;
    (part(el, 'approve-button') as LyraButton).click();
    // Synchronous, exactly as in the default presentation.
    expect(el.shadowRoot!.activeElement!.getAttribute('part')).to.equal('status');
    await el.updateComplete;
    expect(part(el, 'status').textContent!.trim()).to.equal('Approved');
  });

  // Regression guard for the trap that `[part='status']:empty { display: none }` sets: that rule
  // never matches (Chromium's `:empty` does not ignore the whitespace-only text nodes lit leaves in
  // the part), and it must stay that way -- `decide()` focuses `[part='status']` synchronously
  // *before* `decision` is set, so an undecided status that were `display: none` would make
  // `.focus()` a no-op and drop focus to `<body>` the instant the buttons unmount.
  it('keeps the undecided [part="status"] rendered-but-zero-sized rather than display:none', async () => {
    const el = (await fixture(html`<lr-confirm-bar size="s"></lr-confirm-bar>`)) as LyraConfirmBar;
    const status = part(el, 'status');
    expect(getComputedStyle(status).display).to.not.equal('none');
    const box = status.getBoundingClientRect();
    expect(box.width).to.equal(0);
    expect(box.height).to.equal(0);

    (part(el, 'deny-button') as LyraButton).click();
    await el.updateComplete;
    expect(part(el, 'status').getBoundingClientRect().width).to.be.greaterThan(0);
  });

  it('fires lr-approve-request/lr-deny-request identically', async () => {
    const approveEl = (await fixture(
      html`<lr-confirm-bar size="s" .args=${{ x: 1 }}></lr-confirm-bar>`,
    )) as LyraConfirmBar;
    const approvePromise = oneEvent(approveEl, 'lr-approve-request');
    (part(approveEl, 'approve-button') as LyraButton).click();
    const approveDetail = (await approvePromise).detail as { args: unknown; waitUntil: unknown };
    expect(approveDetail.args).to.deep.equal({ x: 1 });
    expect(typeof approveDetail.waitUntil).to.equal('function');
    await approveEl.updateComplete;
    expect(approveEl.decision).to.equal('approved');

    const denyEl = (await fixture(html`<lr-confirm-bar size="s"></lr-confirm-bar>`)) as LyraConfirmBar;
    const denyPromise = oneEvent(denyEl, 'lr-deny-request');
    (part(denyEl, 'deny-button') as LyraButton).click();
    const denyDetail = (await denyPromise).detail as { waitUntil: unknown };
    expect(Object.keys(denyDetail)).to.deep.equal(['waitUntil']);
    await denyEl.updateComplete;
    expect(denyEl.decision).to.equal('denied');
  });

  it('leaves the default presentation byte-identical when size is unset', async () => {
    const el = (await fixture(html`<lr-confirm-bar variant="danger"></lr-confirm-bar>`)) as LyraConfirmBar;
    expect(getComputedStyle(el).display).to.equal('block');
    expect(getComputedStyle(el).containerType).to.equal('inline-size');

    const baseStyle = getComputedStyle(part(el, 'base'));
    expect(baseStyle.flexDirection).to.equal('column');
    expect(baseStyle.borderTopWidth).to.not.equal('0px');
    expect(baseStyle.paddingTop).to.not.equal('0px');
    expect(baseStyle.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
  });

  it('is accessible in the dense and chrome-less presentations, before and after a decision', async () => {
    const el = (await fixture(
      html`<lr-confirm-bar
        size="s"
        frame="plain"
        variant="danger"
        tool-name="delete_row"
        .args=${{ id: 7 }}
      ></lr-confirm-bar>`,
    )) as LyraConfirmBar;
    await expect(el).to.be.accessible();

    (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    await el.updateComplete;
    await expect(el).to.be.accessible();

    const dense = (await fixture(
      html`<lr-confirm-bar size="s" tool-name="delete_row" .args=${{ id: 7 }}></lr-confirm-bar>`,
    )) as LyraConfirmBar;
    await expect(dense).to.be.accessible();
  });
});

describe('focus-on-mount and escape-denies', () => {
  it('defaults autofocus and escape-denies to false and reflects them as attributes when set', async () => {
    const plain = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    expect(plain.autofocus).to.be.false;
    expect(plain.escapeDenies).to.be.false;
    expect(plain.hasAttribute('autofocus')).to.be.false;
    expect(plain.hasAttribute('escape-denies')).to.be.false;

    const el = (await fixture(
      html`<lr-confirm-bar autofocus escape-denies></lr-confirm-bar>`,
    )) as LyraConfirmBar;
    expect(el.autofocus).to.be.true;
    expect(el.escapeDenies).to.be.true;
    expect(el.hasAttribute('autofocus')).to.be.true;
    expect(el.hasAttribute('escape-denies')).to.be.true;
  });

  it('does not move focus anywhere when autofocus is unset', async () => {
    const outside = document.createElement('button');
    document.body.append(outside);
    try {
      outside.focus();
      await fixture(html`<lr-confirm-bar tool-name="run_shell"></lr-confirm-bar>`);
      expect(document.activeElement === outside).to.be.true;
    } finally {
      outside.remove();
    }
  });

  it('autofocus moves focus to the Deny control after the bar\'s own first render', async () => {
    const el = (await fixture(
      html`<lr-confirm-bar autofocus tool-name="run_shell"></lr-confirm-bar>`,
    )) as LyraConfirmBar;
    const deny = el.shadowRoot!.querySelector('[part="deny-button"]') as HTMLElement & {
      updateComplete: Promise<unknown>;
    };
    await deny.updateComplete;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === deny).to.be.true;
  });

  it('autofocus falls back to [part="status"] when Deny is unavailable (disabled)', async () => {
    const el = (await fixture(
      html`<lr-confirm-bar autofocus disabled tool-name="run_shell"></lr-confirm-bar>`,
    )) as LyraConfirmBar;
    const deny = el.shadowRoot!.querySelector('[part="deny-button"]') as HTMLElement & {
      updateComplete: Promise<unknown>;
    };
    await deny.updateComplete;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement!.getAttribute('part')).to.equal('status');
  });

  it('autofocus falls back to [part="status"] when already decided (no Deny control rendered)', async () => {
    const el = (await fixture(
      html`<lr-confirm-bar autofocus decision="approved" tool-name="run_shell"></lr-confirm-bar>`,
    )) as LyraConfirmBar;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="deny-button"]') == null).to.be.true;
    expect(el.shadowRoot!.activeElement!.getAttribute('part')).to.equal('status');
  });

  it('escape-denies leaves the proposal alone when Escape closed a slotted popup or is composing', async () => {
    const el = await fixture<LyraConfirmBar>(html`
      <lr-confirm-bar escape-denies tool-name="run_shell">
        <button slot="footer" id="remember">Remember for…</button>
        <div slot="footer" open><button id="option">This session</button></div>
      </lr-confirm-bar>
    `);
    let denied = 0;
    el.addEventListener('lr-deny-request', () => denied++);
    const remember = el.querySelector<HTMLButtonElement>('#remember')!;
    // An open select consumes Escape with preventDefault().
    remember.addEventListener('keydown', (event) => event.preventDefault(), { once: true });
    remember.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
    el.querySelector('#option')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true, isComposing: true }));
    await el.updateComplete;
    expect(denied).to.equal(0);
    expect(el.decision).to.equal(null);
  });

  it('reads unknown decision and pending-action values as unset instead of inerting both actions', async () => {
    const el = await fixture<LyraConfirmBar>(html`<lr-confirm-bar tool-name="run_shell" decision="yes" pending-action="approving"></lr-confirm-bar>`);
    expect(el.decision).to.equal(null);
    expect(el.pendingAction).to.equal(null);
    expect(el.hasAttribute('decision')).to.be.false;
    expect(el.hasAttribute('pending-action')).to.be.false;
    expect(el.shadowRoot!.querySelector('[part="status"]')!.textContent!.trim()).to.equal('');
    const approved = oneEvent(el, 'lr-approve-request');
    (el.shadowRoot!.querySelector('[part="approve-button"]') as HTMLElement).click();
    await approved;
    await el.updateComplete;
    expect(el.decision).to.equal('approved');
    el.decision = 'maybe' as unknown as 'approved';
    expect(el.decision).to.equal(null);
  });

  it('isolates the tool name for bidirectional text in the heading', async () => {
    const el = await fixture<LyraConfirmBar>(html`<lr-confirm-bar tool-name="מחק_קובץ"></lr-confirm-bar>`);
    expect(el.shadowRoot!.querySelector('[part="tool-name"]')!.getAttribute('dir')).to.equal('auto');
  });

  it('escape-denies maps Escape on [part="base"] to the same outcome as clicking Deny', async () => {
    const el = (await fixture(
      html`<lr-confirm-bar escape-denies tool-name="run_shell"></lr-confirm-bar>`,
    )) as LyraConfirmBar;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const denyPromise = oneEvent(el, 'lr-deny-request');
    base.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }),
    );
    await denyPromise;
    await el.updateComplete;
    expect(el.decision).to.equal('denied');
  });

  it('a successful escape-denies deny swallows the Escape, mirroring lr-memory-panel\'s onConfirmKeyDown', async () => {
    // decide() actually changing state here (undecided -> denied) is the "Escape actually denied
    // something" branch documented on onBaseKeyDown -- stopPropagation() there is deliberate so one
    // Escape press does not also dismiss an unrelated enclosing dialog/popover on the same keypress,
    // exactly like lr-memory-panel's own onConfirmKeyDown (`stop propagation only when the cancel
    // actually closed something`). The *ineffectual* Escape cases (disabled, already decided --
    // covered above) are the ones that must keep propagating.
    const wrapper = document.createElement('div');
    const el = (await fixture(
      html`<lr-confirm-bar escape-denies tool-name="run_shell"></lr-confirm-bar>`,
      { parentNode: wrapper },
    )) as LyraConfirmBar;
    let bubbledToWrapper = false;
    wrapper.addEventListener('keydown', () => {
      bubbledToWrapper = true;
    });
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const denyPromise = oneEvent(el, 'lr-deny-request');
    base.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }),
    );
    await denyPromise;
    expect(el.decision, 'sanity: deny actually succeeded').to.equal('denied');
    expect(bubbledToWrapper, 'a successful deny must swallow its own Escape').to.equal(false);
  });

  it('never denies on Escape when escape-denies is unset, and never swallows it either', async () => {
    const wrapper = document.createElement('div');
    const el = (await fixture(html`<lr-confirm-bar tool-name="run_shell"></lr-confirm-bar>`, {
      parentNode: wrapper,
    })) as LyraConfirmBar;
    let bubbledToWrapper = false;
    wrapper.addEventListener('keydown', () => {
      bubbledToWrapper = true;
    });
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    let denyFired = false;
    el.addEventListener('lr-deny-request', () => {
      denyFired = true;
    });
    base.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }),
    );
    await el.updateComplete;
    expect(denyFired).to.be.false;
    expect(el.decision).to.equal(null);
    expect(bubbledToWrapper, 'escape-denies unset: Escape is a complete no-op, never swallowed').to.equal(true);
  });

  it('ignores keys other than Escape even when escape-denies is set', async () => {
    const el = (await fixture(
      html`<lr-confirm-bar escape-denies tool-name="run_shell"></lr-confirm-bar>`,
    )) as LyraConfirmBar;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    let denyFired = false;
    el.addEventListener('lr-deny-request', () => {
      denyFired = true;
    });
    base.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }),
    );
    await el.updateComplete;
    expect(denyFired).to.be.false;
  });

  it('never denies on Escape while disabled, and never swallows an ineffectual Escape', async () => {
    // `parentNode` is an open-wc fixture option -- the fixture wrapper appends it under
    // `document.body` itself and the global afterEach fixtureCleanup removes it, so this test
    // must not append/remove it manually (that would double-remove the node).
    const wrapper = document.createElement('div');
    const el = (await fixture(
      html`<lr-confirm-bar escape-denies disabled tool-name="run_shell"></lr-confirm-bar>`,
      { parentNode: wrapper },
    )) as LyraConfirmBar;
    let denyFired = false;
    el.addEventListener('lr-deny-request', () => {
      denyFired = true;
    });
    let bubbledToWrapper = false;
    wrapper.addEventListener('keydown', () => {
      bubbledToWrapper = true;
    });
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }),
    );
    expect(denyFired).to.be.false;
    expect(el.decision).to.equal(null);
    // decide() was a no-op (disabled), so onBaseKeyDown must not have stopped propagation --
    // otherwise an enclosing dialog listening for its own Escape would never see this event.
    expect(bubbledToWrapper).to.be.true;
  });

  it('never denies on Escape once already decided, and never swallows that ineffectual Escape', async () => {
    const wrapper = document.createElement('div');
    const el = (await fixture(
      html`<lr-confirm-bar escape-denies decision="approved" tool-name="run_shell"></lr-confirm-bar>`,
      { parentNode: wrapper },
    )) as LyraConfirmBar;
    let bubbledToWrapper = false;
    wrapper.addEventListener('keydown', () => {
      bubbledToWrapper = true;
    });
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }),
    );
    expect(el.decision).to.equal('approved');
    expect(bubbledToWrapper).to.be.true;
  });
});

describe('localization', () => {
  it('localizes the heading, generic tool-name fallback, args label, and Deny/Approve labels via this.localize(), reusing lr-tool-approval-dialog\'s own keys', async () => {
    const el = (await fixture(
      html`<lr-confirm-bar
        .args=${{ path: '/etc/hosts' }}
        .strings=${{
          toolApprovalHeading: 'Approuver l’appel {tool} ?',
          toolApprovalGenericTool: 'outil',
          toolApprovalArgsLabel: 'Arguments de l’appel (JSON)',
          deny: 'Refuser',
          approve: 'Approuver',
        }}
      ></lr-confirm-bar>`,
    )) as LyraConfirmBar;

    expect(el.shadowRoot!.querySelector('[part="heading"]')!.textContent!.trim()).to.equal('Approuver l’appel outil ?');
    expect(el.shadowRoot!.querySelector('[part="tool-name"]')!.textContent).to.equal('outil');
    const details = el.shadowRoot!.querySelector('[part="args"]') as HTMLElement & { summary: string };
    expect(details.summary).to.equal('Arguments de l’appel (JSON)');
    expect((el.shadowRoot!.querySelector('[part="deny-button"]') as HTMLElement).textContent!.trim()).to.equal(
      'Refuser',
    );
    expect((el.shadowRoot!.querySelector('[part="approve-button"]') as HTMLElement).textContent!.trim()).to.equal(
      'Approuver',
    );
  });

  it('localizes the decided-state text and the live-region announcement via this.localize()', async () => {
    const el = (await fixture(
      html`<lr-confirm-bar
        .strings=${{
          confirmApproved: 'Approuvé',
          confirmDenied: 'Refusé',
          confirmApprovedAnnounce: 'Action approuvée.',
          confirmDeniedAnnounce: 'Action refusée.',
        }}
      ></lr-confirm-bar>`,
    )) as LyraConfirmBar;
    const liveRegion = el.shadowRoot!.querySelector('lr-live-region')!;
    const regionText = () => liveRegion.shadowRoot!.querySelector('[part="region"]')!.textContent ?? '';

    (el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton).click();
    await el.updateComplete;
    await new Promise((r) => requestAnimationFrame(r));

    expect(el.shadowRoot!.querySelector('[part="status"]')!.textContent!.trim()).to.equal('Approuvé');
    expect(regionText()).to.equal('Action approuvée.');
  });
});

describe('deny/approve as lr-button', () => {
  it('renders Deny/Approve as lr-button with variant="neutral"/"brand" ("danger" under variant="danger")', async () => {
    const neutral = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    const deny = neutral.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton;
    const approve = neutral.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton;
    expect(deny.tagName.toLowerCase()).to.equal('lr-button');
    expect(approve.tagName.toLowerCase()).to.equal('lr-button');
    expect(deny.variant).to.equal('neutral');
    expect(approve.variant).to.equal('brand');
    expect(deny.type).to.equal('button');
    expect(approve.type).to.equal('button');

    const danger = (await fixture(html`<lr-confirm-bar variant="danger"></lr-confirm-bar>`)) as LyraConfirmBar;
    const dangerApprove = danger.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton;
    expect(dangerApprove.variant).to.equal('danger');
    // Deny is not variant-sensitive -- stays neutral even under variant="danger".
    const dangerDeny = danger.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton;
    expect(dangerDeny.variant).to.equal('neutral');
  });

  it('matches the pre-swap Deny/Approve colors via lr-button computed styles (visual-parity regression guard)', async () => {
    const toRgb = (color: string) => {
      const probe = document.createElement('span');
      probe.style.color = color;
      document.body.appendChild(probe);
      const rgb = getComputedStyle(probe).color;
      probe.remove();
      return rgb;
    };

    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    await el.updateComplete;
    const resolve = (token: string) => getComputedStyle(el).getPropertyValue(token).trim();
    const denyBase = (el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton).shadowRoot!.querySelector(
      '[part~="base"]',
    ) as HTMLElement;
    const approveBase = (
      el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton
    ).shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    // Deny is variant="neutral" appearance="outlined": no fill, so it recedes against whatever
    // surface the bar sits on, with --lr-color-text for the label. Both are declared on the button
    // rather than inherited -- when lr-button's default appearance changed to "accent" in 8.0.0, a
    // bar relying on the default would have turned its SAFE action into the loud one.
    expect(getComputedStyle(denyBase).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(denyBase).color).to.equal(toRgb(resolve('--lr-color-text')));
    // Approve (variant="brand"): --lr-color-brand / --lr-color-on-brand.
    expect(getComputedStyle(approveBase).backgroundColor).to.equal(toRgb(resolve('--lr-color-brand')));
    expect(getComputedStyle(approveBase).color).to.equal(toRgb(resolve('--lr-color-on-brand')));

    const danger = (await fixture(html`<lr-confirm-bar variant="danger"></lr-confirm-bar>`)) as LyraConfirmBar;
    await danger.updateComplete;
    const dangerResolve = (token: string) => getComputedStyle(danger).getPropertyValue(token).trim();
    const dangerApproveBase = (
      danger.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton
    ).shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    expect(getComputedStyle(dangerApproveBase).backgroundColor).to.equal(toRgb(dangerResolve('--lr-color-danger')));
    expect(getComputedStyle(dangerApproveBase).color).to.equal(toRgb(dangerResolve('--lr-color-on-danger')));
  });

  it('exposes the internal lr-button parts to a consumer through exportparts', async () => {
    const sheet = document.createElement('style');
    sheet.textContent = `
      lr-confirm-bar.consumer-probe::part(deny-button-base) { letter-spacing: 3px; }
      lr-confirm-bar.consumer-probe::part(approve-button-base) { letter-spacing: 5px; }
    `;
    document.head.append(sheet);
    try {
      const el = (await fixture(
        html`<lr-confirm-bar class="consumer-probe"></lr-confirm-bar>`,
      )) as LyraConfirmBar;
      const denyButton = el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton;
      const approveButton = el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton;
      expect(denyButton.getAttribute('exportparts')).to.include('button:deny-button-base');
      expect(approveButton.getAttribute('exportparts')).to.include('button:approve-button-base');
      denyButton.setAttribute('exportparts', 'button:deny-button-base');
      approveButton.setAttribute('exportparts', 'button:approve-button-base');
      const denyBase = denyButton.shadowRoot!.querySelector('[part~="button"]') as HTMLElement;
      const approveBase = approveButton.shadowRoot!.querySelector('[part~="button"]') as HTMLElement;
      expect(getComputedStyle(denyBase).letterSpacing).to.equal('3px');
      expect(getComputedStyle(approveBase).letterSpacing).to.equal('5px');
    } finally {
      sheet.remove();
    }
  });
});

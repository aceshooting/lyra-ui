import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { expectLabelInName, reviewComponentLabels } from '../../../../test/reviewed-labels.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-tool-call-chip.js';
import type { LyraToolCallChip } from '../../lr-tool-call-chip.js';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { focusAfterPointer, focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';

// The tests below listen for removed events to prove that they are not sent.
expectDevWarning('lyra-retired:lr-tool-call-chip:event:lr-tool-activate');

// Locale formatting and RTL fixtures deliberately retain the unregistered English messages.
expectLocaleFallback('de-DE', [
  'accessibleLabelSeparator',
  'durationSeconds',
  'statusPending',
  'toolCall',
]);

it('defaults to status="pending" with empty name/category/summary/icon/call-id and no duration', async () => {
  const el = (await fixture(html`<lr-tool-call-chip></lr-tool-call-chip>`)) as LyraToolCallChip;
  expect(el.status).to.equal('pending');
  expect(el.getAttribute('status')).to.equal('pending');
  expect(el.name).to.equal('');
  expect(el.category).to.equal('');
  expect(el.summary).to.equal('');
  expect(el.icon).to.equal('');
  expect(el.callId).to.equal('');
  expect(el.durationMs).to.be.undefined;
});

it('reflects status changes onto the host attribute', async () => {
  const el = (await fixture(html`<lr-tool-call-chip></lr-tool-call-chip>`)) as LyraToolCallChip;
  el.status = 'error';
  await el.updateComplete;
  expect(el.getAttribute('status')).to.equal('error');
});

it('formats fractional duration numbers with the effective locale', async () => {
  const el = (await fixture(
    html`<lr-tool-call-chip lang="de-DE" duration-ms="1500"></lr-tool-call-chip>`,
  )) as LyraToolCallChip;
  expect(el.shadowRoot!.querySelector('[part="duration"]')!.textContent!.trim()).to.equal('1,5s');
});

it('is a real <button type="button"> — Enter/Space activation is native, no custom keydown handler needed', async () => {
  const el = (await fixture(html`<lr-tool-call-chip name="web_search"></lr-tool-call-chip>`)) as LyraToolCallChip;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
  expect(base.tagName).to.equal('BUTTON');
  expect(base.type).to.equal('button');
});

it('renders the tool name, falling back to "Tool call" when unset', async () => {
  const withName = (await fixture(html`<lr-tool-call-chip name="web_search"></lr-tool-call-chip>`)) as LyraToolCallChip;
  expect(withName.shadowRoot!.querySelector('[part="name"]')!.textContent).to.equal('web_search');

  const withoutName = (await fixture(html`<lr-tool-call-chip></lr-tool-call-chip>`)) as LyraToolCallChip;
  expect(withoutName.shadowRoot!.querySelector('[part="name"]')!.textContent).to.equal('Tool call');
});

it('hides the category and summary parts when unset, shows them when set', async () => {
  const el = (await fixture(html`<lr-tool-call-chip name="web_search"></lr-tool-call-chip>`)) as LyraToolCallChip;
  const category = el.shadowRoot!.querySelector('[part="category"]') as HTMLElement;
  const summary = el.shadowRoot!.querySelector('[part="summary"]') as HTMLElement;
  expect(category.hidden).to.be.true;
  expect(summary.hidden).to.be.true;

  el.category = 'research';
  el.summary = 'Searching web…';
  await el.updateComplete;
  expect(category.hidden).to.be.false;
  expect(category.textContent).to.equal('research');
  expect(summary.hidden).to.be.false;
  expect(summary.textContent).to.equal('Searching web…');
});

it('shows a visible status label for every status value, not just a color', async () => {
  const statuses = ['pending', 'running', 'success', 'error', 'denied', 'incomplete'] as const;
  const labels = ['Pending', 'Running', 'Success', 'Error', 'Denied', 'Incomplete'];
  for (let i = 0; i < statuses.length; i++) {
    const el = (await fixture(
      html`<lr-tool-call-chip status=${statuses[i]}></lr-tool-call-chip>`,
    )) as LyraToolCallChip;
    expect(el.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal(labels[i]);
  }
});

it('falls back to pending for an out-of-union status attribute', async () => {
  const el = (await fixture(
    html`<lr-tool-call-chip name="web_search" status="bogus"></lr-tool-call-chip>`,
  )) as LyraToolCallChip;

  expect(el.status).to.equal('pending');
  expect(el.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal('Pending');
  expect(el.shadowRoot!.querySelector('slot[name="status-icon"] svg')).to.exist;
  expect((el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement).ariaLabel).to.contain('Pending');
});

it('renders a pending fallback for a direct out-of-union status assignment', async () => {
  const el = (await fixture(
    html`<lr-tool-call-chip name="web_search"></lr-tool-call-chip>`,
  )) as LyraToolCallChip;

  el.status = 'bogus' as LyraToolCallChip['status'];
  await el.updateComplete;

  expect(el.status).to.equal('pending');
  expect(el.getAttribute('status')).to.equal('pending');
  expect(el.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal('Pending');
  expect(el.shadowRoot!.querySelector('slot[name="status-icon"] svg')).to.exist;
  expect((el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement).ariaLabel).to.contain('Pending');
});

it('renders a distinct built-in glyph per status as the status-icon slot fallback content', async () => {
  const statuses = ['pending', 'running', 'success', 'error', 'denied', 'incomplete'] as const;
  const markups = new Set<string>();
  for (const status of statuses) {
    const el = (await fixture(html`<lr-tool-call-chip status=${status}></lr-tool-call-chip>`)) as LyraToolCallChip;
    const slot = el.shadowRoot!.querySelector('slot[name="status-icon"]') as HTMLSlotElement;
    const svg = slot.querySelector('svg');
    expect((svg) != null, `status=${status} should render a built-in svg glyph`).to.equal(true);
    markups.add(svg!.innerHTML);
  }
  expect(markups.size, 'every status should render a visually distinct glyph').to.equal(statuses.length);
});

it('keeps an incomplete status as a neutral, unanimated terminal state with visible and accessible text', async () => {
  await setReducedMotion('no-preference');
  try {
    const el = (await fixture(
      html`<lr-tool-call-chip name="read_file" status="incomplete"></lr-tool-call-chip>`,
    )) as LyraToolCallChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
    expect(el.status).to.equal('incomplete');
    expect(el.getAttribute('status')).to.equal('incomplete');
    expect(el.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal('Incomplete');
    expect(base.getAttribute('aria-label')).to.equal('read_file — Incomplete');
    expect(getComputedStyle(el.shadowRoot!.querySelector('slot[name="status-icon"] svg')!).animationName).to.equal('none');

    const probe = document.createElement('span');
    probe.style.color = 'var(--lr-color-border)';
    probe.style.backgroundColor = 'var(--lr-color-surface)';
    el.shadowRoot!.appendChild(probe);
    const { color: border, backgroundColor: surface } = getComputedStyle(probe);
    probe.remove();
    expect(getComputedStyle(base).borderTopColor).to.equal(border);
    expect(getComputedStyle(base).backgroundColor).to.equal(surface);
    await expect(el).to.be.accessible();

    el.strings = { statusIncomplete: 'Inachevé' };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal('Inachevé');
    expect(base.getAttribute('aria-label')).to.equal('read_file — Inachevé');
  } finally {
    await setReducedMotion('no-preference');
  }
});

it('shows a display name in place of the tool name while the select event keeps the raw name', async () => {
  const el = (await fixture(html`
    <lr-tool-call-chip
      name="read_file"
      display-name="Lecture d’un fichier"
      call-id="c7"
      status="success"
    ></lr-tool-call-chip>
  `)) as LyraToolCallChip;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
  expect(el.displayName).to.equal('Lecture d’un fichier');
  expect(el.shadowRoot!.querySelector('[part="name"]')!.textContent).to.equal('Lecture d’un fichier');
  expect(base.getAttribute('aria-label')).to.equal('Lecture d’un fichier — Success');

  const selected = oneEvent(el, 'lr-tool-call-chip-select');
  base.click();
  const event = (await selected) as CustomEvent;
  expect(event.detail).to.deep.equal({ name: 'read_file', callId: 'c7', invocationId: 'c7' });

  el.setAttribute('display-name', '');
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="name"]')!.textContent).to.equal('read_file');
  expect(base.getAttribute('aria-label')).to.equal('read_file — Success');

  el.removeAttribute('display-name');
  el.name = '';
  await el.updateComplete;
  expect(el.displayName == null).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="name"]')!.textContent).to.equal('Tool call');
});

it('leaves the display name unset by default', async () => {
  const el = (await fixture(html`<lr-tool-call-chip name="web_search"></lr-tool-call-chip>`)) as LyraToolCallChip;
  expect(el.displayName === undefined).to.equal(true);
  expect(el.hasAttribute('display-name')).to.equal(false);
  expect(el.shadowRoot!.querySelector('[part="name"]')!.textContent).to.equal('web_search');
});

it('omits the duration part entirely when duration-ms is unset, formats it once set', async () => {
  const el = (await fixture(html`<lr-tool-call-chip></lr-tool-call-chip>`)) as LyraToolCallChip;
  const duration = el.shadowRoot!.querySelector('[part="duration"]') as HTMLElement;
  expect(duration.hidden).to.be.true;

  el.durationMs = 820;
  await el.updateComplete;
  expect(duration.hidden).to.be.false;
  expect(duration.textContent).to.equal('820ms');

  el.durationMs = 1500;
  await el.updateComplete;
  expect(duration.textContent).to.equal('1.5s');

  el.durationMs = 2000;
  await el.updateComplete;
  expect(duration.textContent).to.equal('2s');
});

it('omits a non-finite duration instead of rendering "NaN ms", and clamps a negative duration to 0', async () => {
  const el = (await fixture(html`<lr-tool-call-chip></lr-tool-call-chip>`)) as LyraToolCallChip;
  const duration = el.shadowRoot!.querySelector('[part="duration"]') as HTMLElement;

  el.durationMs = Number.NaN;
  await el.updateComplete;
  expect(duration.hidden).to.be.true;
  expect(duration.textContent).to.equal('');

  el.durationMs = -20;
  await el.updateComplete;
  expect(duration.hidden).to.be.false;
  expect(duration.textContent).to.equal('0ms');
});

it('interpolates duration values through localized message templates', async () => {
  const el = (await fixture(html`
    <lr-tool-call-chip
      duration-ms="1500"
      .strings=${{
        durationMilliseconds: '{value} millisecondes',
        durationSeconds: '{value} secondes',
      }}
    ></lr-tool-call-chip>
  `)) as LyraToolCallChip;

  expect(el.shadowRoot!.querySelector('[part="duration"]')!.textContent).to.equal('1.5 secondes');
  expect((el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement).ariaLabel).to.contain(
    '1.5 secondes',
  );
});

it('uses themeable motion values for running and pending statuses', async () => {
  const running = (await fixture(html`
    <lr-tool-call-chip
      status="running"
      style="--lr-tool-call-chip-spin: 2.5s linear"
    ></lr-tool-call-chip>
  `)) as LyraToolCallChip;
  const runningGlyph = running.shadowRoot!.querySelector('[part="icon"] svg')!;
  expect(getComputedStyle(runningGlyph).animationName).to.equal('lr-tool-status-spin');
  expect(getComputedStyle(runningGlyph).animationDuration).to.equal('2.5s');

  const pending = (await fixture(html`<lr-tool-call-chip status="pending"></lr-tool-call-chip>`)) as LyraToolCallChip;
  const pendingGlyph = pending.shadowRoot!.querySelector('[part="icon"] svg')!;
  expect(getComputedStyle(pendingGlyph).animationName).to.equal('lr-tool-status-pulse');
  expect(getComputedStyle(pendingGlyph).animationDuration).to.equal('1.8s');
});

it('disables rendered running and pending glyph animations under prefers-reduced-motion: reduce', async () => {
  await setReducedMotion('no-preference');
  try {
    const wrapper = await fixture(html`
      <div>
        <lr-tool-call-chip status="running"></lr-tool-call-chip>
        <lr-tool-call-chip status="pending"></lr-tool-call-chip>
      </div>
    `);
    const glyphs = [...wrapper.querySelectorAll<LyraToolCallChip>('lr-tool-call-chip')].map(
      (chip) => chip.shadowRoot!.querySelector('[part="icon"] svg')!,
    );
    expect(glyphs.map((glyph) => getComputedStyle(glyph).animationName)).to.deep.equal([
      'lr-tool-status-spin',
      'lr-tool-status-pulse',
    ]);

    await setReducedMotion('reduce');
    expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.be.true;
    expect(glyphs.map((glyph) => getComputedStyle(glyph).animationName)).to.deep.equal(['none', 'none']);
  } finally {
    await setReducedMotion('no-preference');
  }
});

it('emits lr-tool-call-chip-select with { name, callId } on click', async () => {
  const el = (await fixture(
    html`<lr-tool-call-chip name="web_search" call-id="call-42"></lr-tool-call-chip>`,
  )) as LyraToolCallChip;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;

  setTimeout(() => base.click());
  const ev = await oneEvent(el, 'lr-tool-call-chip-select');
  expect(ev.detail).to.deep.equal({ name: 'web_search', callId: 'call-42', invocationId: 'call-42' });
  expect(ev.bubbles).to.be.true;
  expect(ev.composed).to.be.true;
});

it('forwards a host click() to the internal base button', async () => {
  const el = (await fixture(
    html`<lr-tool-call-chip name="web_search" call-id="call-42"></lr-tool-call-chip>`,
  )) as LyraToolCallChip;

  setTimeout(() => el.click());
  const ev = await oneEvent(el, 'lr-tool-call-chip-select');
  expect(ev.detail).to.deep.equal({ name: 'web_search', callId: 'call-42', invocationId: 'call-42' });
});

it('forwards host focus() and blur() to the current internal base button', async () => {
  const el = (await fixture(
    html`<lr-tool-call-chip name="web_search"></lr-tool-call-chip>`,
  )) as LyraToolCallChip;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;

  el.focus({ preventScroll: true });
  expect(el.shadowRoot!.activeElement === base).to.be.true;
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.be.true;
});

it('keeps arbitrary status-icon-slot controls inert inside the decorative wrapper', async () => {
  const el = await fixture<LyraToolCallChip>(html`
    <lr-tool-call-chip name="search">
      <button slot="status-icon">Unexpected action</button>
    </lr-tool-call-chip>
  `);
  const wrapper = el.shadowRoot!.querySelector('[part="icon"]') as HTMLElement;
  const assigned = el.querySelector('button')!;
  expect(wrapper.inert).to.be.true;
  assigned.focus();
  expect(document.activeElement === assigned).to.be.false;
});

it('no longer projects the removed icon slot: its content is unassigned and the glyph still renders', async () => {
  const el = await fixture<LyraToolCallChip>(html`
    <lr-tool-call-chip name="search"><span slot="icon">legacy</span></lr-tool-call-chip>
  `);
  expect(el.shadowRoot!.querySelectorAll('slot[name="icon"]').length).to.equal(0);
  const status = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="status-icon"]')!;
  expect(status.assignedNodes().length).to.equal(0);
  expect(status.querySelectorAll('svg').length).to.equal(1);
  expect(el.querySelector('[slot="icon"]')!.assignedSlot === null).to.equal(true);
});

it('emits only lr-tool-call-chip-select for one activation, none of the removed names', async () => {
  const el = (await fixture(
    html`<lr-tool-call-chip name="web_search" call-id="call-42"></lr-tool-call-chip>`,
  )) as LyraToolCallChip;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
  let canonical = 0;
  let removed = 0;
  el.addEventListener('lr-tool-call-chip-select', () => canonical++);
  for (const name of ['lr-tool-chip-select', 'lr-tool-activate']) el.addEventListener(name, () => removed++);

  base.click();
  await el.updateComplete;

  expect(canonical).to.equal(1);
  expect(removed).to.equal(0);
});

it('builds an aria-label from name, summary, status and duration', async () => {
  const el = (await fixture(html`
    <lr-tool-call-chip
      name="web_search"
      summary="Searching web…"
      status="running"
      duration-ms="1500"
    ></lr-tool-call-chip>
  `)) as LyraToolCallChip;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.getAttribute('aria-label')).to.equal('web_search — Searching web… — Running — 1.5s');
});

it('localizes the status labels and the unnamed-tool fallback via .strings', async () => {
  const el = (await fixture(html`
    <lr-tool-call-chip
      status="running"
      .strings=${{ statusRunning: 'En cours', toolCall: 'Appel d’outil' }}
    ></lr-tool-call-chip>
  `)) as LyraToolCallChip;
  expect(el.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal('En cours');
  expect(el.shadowRoot!.querySelector('[part="name"]')!.textContent).to.equal('Appel d’outil');
  expect((el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement).ariaLabel).to.equal(
    'Appel d’outil — En cours',
  );
});

it('names its button from a non-blank host aria-label and keeps the computed name otherwise', async () => {
  const el = (await fixture(
    html`<lr-tool-call-chip name="web_search" aria-label="Custom label"></lr-tool-call-chip>`,
  )) as LyraToolCallChip;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.getAttribute('aria-label')).to.equal('Custom label');

  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(base.getAttribute('aria-label')).to.equal('web_search — Pending');
  el.setAttribute('aria-label', '   ');
  await el.updateComplete;
  expect(base.getAttribute('aria-label')).to.equal('web_search — Pending');
  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(base.getAttribute('aria-label')).to.equal('web_search — Pending');
});

describe('icon override precedence', () => {
  it('falls back to the built-in status glyph when neither the icon slot nor icon prop is set', async () => {
    const el = (await fixture(html`<lr-tool-call-chip status="success"></lr-tool-call-chip>`)) as LyraToolCallChip;
    const slot = el.shadowRoot!.querySelector('slot[name="status-icon"]') as HTMLSlotElement;
    // Plain (non-flattened) assignedElements() reports only real light-DOM
    // assignment, staying empty here -- {flatten: true} would instead report
    // the slot's own fallback content (the built-in svg below) once nothing
    // is actually assigned, per the platform's own slot-fallback semantics.
    expect(slot.assignedElements()).to.have.length(0);
    expect((slot.querySelector('svg')) != null).to.equal(true);
  });

  it('renders the icon prop as literal fallback text when the icon slot is empty', async () => {
    const el = (await fixture(html`<lr-tool-call-chip icon="🔍"></lr-tool-call-chip>`)) as LyraToolCallChip;
    const slot = el.shadowRoot!.querySelector('slot[name="status-icon"]') as HTMLSlotElement;
    expect(slot.assignedElements()).to.have.length(0);
    expect((slot.querySelector('svg')) == null).to.equal(true);
    expect(slot.textContent!.trim()).to.equal('🔍');
  });

  it('lets a slot="status-icon" child override both the built-in glyph and the icon prop', async () => {
    const el = (await fixture(
      html`<lr-tool-call-chip icon="🔍"><span slot="status-icon" id="custom">X</span></lr-tool-call-chip>`,
    )) as LyraToolCallChip;
    const slot = el.shadowRoot!.querySelector('slot[name="status-icon"]') as HTMLSlotElement;
    const assigned = slot.assignedElements({ flatten: true });
    expect(assigned).to.have.length(1);
    expect(assigned[0]!.id).to.equal('custom');
  });
});

describe('detail tooltip', () => {
  it('treats an element with explicit slot="" as default-slot preview content', async () => {
    const el = (await fixture(html`
      <lr-tool-call-chip name="web_search">
        <span id="explicit-default" slot="">Query: solar panel efficiency</span>
        <span slot="status-icon">⌕</span>
      </lr-tool-call-chip>
    `)) as LyraToolCallChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
    const tooltip = el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement;

    await focusByKeyboard(base);
    await el.updateComplete;

    expect(tooltip.hidden).to.be.false;
    const assigned = (tooltip.querySelector('slot') as HTMLSlotElement).assignedElements({ flatten: true });
    expect(assigned.length).to.equal(1);
    expect(assigned[0]!.id).to.equal('explicit-default');
  });

  it('tracks explicit default-slot mutations while continuing to exclude named-slot content', async () => {
    const el = (await fixture(html`
      <lr-tool-call-chip name="web_search"><span id="preview" slot="status-icon">⌕</span></lr-tool-call-chip>
    `)) as LyraToolCallChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const tooltip = el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement;
    const preview = el.querySelector('#preview')!;

    base.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;
    expect(tooltip.hidden).to.be.true;

    preview.setAttribute('slot', '');
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await el.updateComplete;
    base.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;
    expect(tooltip.hidden).to.be.false;

    preview.setAttribute('slot', 'icon');
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await el.updateComplete;
    expect(tooltip.hidden).to.be.true;
  });

  it('accepts bare noninteractive text as preview content without requiring a wrapper element', async () => {
    const el = (await fixture(
      html`<lr-tool-call-chip name="web_search">Query: solar panel efficiency</lr-tool-call-chip>`,
    )) as LyraToolCallChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
    const tooltip = el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement;

    await focusByKeyboard(base);
    await el.updateComplete;

    expect(tooltip.hidden).to.be.false;
    const previewText = (tooltip.querySelector('slot') as HTMLSlotElement)
      .assignedNodes({ flatten: true })
      .map((node) => node.textContent ?? '')
      .join('')
      .trim();
    expect(previewText).to.equal('Query: solar panel efficiency');
  });

  it('enforces the documented tooltip preview as noninteractive when a consumer slots a control', async () => {
    const el = (await fixture(html`
      <lr-tool-call-chip name="web_search"><button id="unsupported-action">Open result</button></lr-tool-call-chip>
    `)) as LyraToolCallChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
    const tooltip = el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement;
    const unsupportedAction = el.querySelector<HTMLButtonElement>('#unsupported-action')!;

    await focusByKeyboard(base);
    await el.updateComplete;
    unsupportedAction.focus();

    expect(tooltip.inert).to.be.true;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
    expect(document.activeElement?.localName).to.equal('lr-tool-call-chip');
  });

  it('does not open the tooltip on hover/focus when the default slot is empty', async () => {
    const el = (await fixture(html`<lr-tool-call-chip name="web_search"></lr-tool-call-chip>`)) as LyraToolCallChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const tooltip = el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement;
    expect(tooltip.hidden).to.be.true;

    base.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;
    expect(tooltip.hidden).to.be.true;
  });

  it('opens the tooltip on mouseenter and closes it on mouseleave when detail content is slotted', async () => {
    const el = (await fixture(
      html`<lr-tool-call-chip name="web_search"><p>Query: solar panel efficiency</p></lr-tool-call-chip>`,
    )) as LyraToolCallChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const tooltip = el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement;
    expect(tooltip.hidden).to.be.true;

    base.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;
    expect(tooltip.hidden).to.be.false;

    base.dispatchEvent(new MouseEvent('mouseleave'));
    await el.updateComplete;
    expect(tooltip.hidden).to.be.true;
  });

  it('opens the tooltip on focus and closes it on blur when detail content is slotted', async () => {
    const el = (await fixture(
      html`<lr-tool-call-chip name="web_search"><p>Query: solar panel efficiency</p></lr-tool-call-chip>`,
    )) as LyraToolCallChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
    const tooltip = el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement;

    await focusByKeyboard(base);
    await el.updateComplete;
    expect(tooltip.hidden).to.be.false;

    base.blur();
    await el.updateComplete;
    expect(tooltip.hidden).to.be.true;
  });

  it('closes an open tooltip on Escape', async () => {
    const el = (await fixture(
      html`<lr-tool-call-chip name="web_search"><p>Detail</p></lr-tool-call-chip>`,
    )) as LyraToolCallChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
    const tooltip = el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement;

    await focusByKeyboard(base);
    await el.updateComplete;
    expect(tooltip.hidden).to.be.false;

    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true, isComposing: true }));
    await el.updateComplete;
    expect(tooltip.hidden).to.be.false;

    base.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    expect(tooltip.hidden).to.be.true;
  });

  it('keeps the tooltip open via focus after the pointer leaves, closing only once focus is also lost', async () => {
    const el = (await fixture(
      html`<lr-tool-call-chip name="web_search"><p>Query: solar panel efficiency</p></lr-tool-call-chip>`,
    )) as LyraToolCallChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
    const tooltip = el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement;

    await focusByKeyboard(base);
    await el.updateComplete;
    expect(tooltip.hidden).to.be.false;

    base.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;
    base.dispatchEvent(new MouseEvent('mouseleave'));
    await el.updateComplete;
    // Still focused -- the pointer leaving shouldn't close a tooltip that's
    // open because of focus, not hover.
    expect(tooltip.hidden).to.be.false;
    expect((el.shadowRoot!.activeElement) === (base)).to.equal(true);

    base.blur();
    await el.updateComplete;
    expect(tooltip.hidden).to.be.true;
  });

  it('keeps the tooltip open via hover after blur, closing only once the pointer also leaves', async () => {
    const el = (await fixture(
      html`<lr-tool-call-chip name="web_search"><p>Query: solar panel efficiency</p></lr-tool-call-chip>`,
    )) as LyraToolCallChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
    const tooltip = el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement;

    base.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;
    await focusByKeyboard(base);
    await el.updateComplete;
    base.blur();
    await el.updateComplete;
    // Still hovered -- blur shouldn't close a tooltip the pointer is still
    // resting on.
    expect(tooltip.hidden).to.be.false;

    base.dispatchEvent(new MouseEvent('mouseleave'));
    await el.updateComplete;
    expect(tooltip.hidden).to.be.true;
  });

  it('closes the tooltip if the slotted detail content is removed while open', async () => {
    const el = (await fixture(
      html`<lr-tool-call-chip name="web_search"><p id="detail">Query: solar panel efficiency</p></lr-tool-call-chip>`,
    )) as LyraToolCallChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const tooltip = el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement;

    base.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;
    expect(tooltip.hidden).to.be.false;

    el.querySelector('#detail')!.remove();
    // slotchange fires asynchronously after the light-DOM mutation.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await el.updateComplete;
    expect(tooltip.hidden).to.be.true;
  });

  it('closes the tooltip (rather than leaving it frozen open with no positioner) after a disconnect+reconnect while open', async () => {
    const el = (await fixture(
      html`<lr-tool-call-chip name="web_search"><p>Query: solar panel efficiency</p></lr-tool-call-chip>`,
    )) as LyraToolCallChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const tooltip = el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement;

    base.dispatchEvent(new MouseEvent('mouseenter'));
    await el.updateComplete;
    expect(tooltip.hidden).to.be.false;

    const parent = el.parentElement!;
    el.remove();
    parent.appendChild(el);
    await el.updateComplete;

    // `disconnectedCallback()` resets `tooltipOpen` to `false` -- asserting
    // that directly is what distinguishes the fix from the pre-fix bug
    // (tearing down `cleanupPositioner` alone leaves the tooltip rendered
    // open at a stale position with no live positioner attached).
    const tooltipAfterReconnect = el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement;
    expect(tooltipAfterReconnect.hidden).to.be.true;
  });

  it('associates the trigger with the tooltip via aria-describedby while focused or open, using a stable id', async () => {
    const el = (await fixture(
      html`<lr-tool-call-chip name="web_search"><p>Query: solar panel efficiency</p></lr-tool-call-chip>`,
    )) as LyraToolCallChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const tooltip = el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement;

    expect(base.hasAttribute('aria-describedby')).to.be.false;

    await focusByKeyboard(base);
    await el.updateComplete;
    expect(tooltip.id).to.not.equal('');
    expect(base.getAttribute('aria-describedby')).to.equal(tooltip.id);

    base.blur();
    await el.updateComplete;
    expect(base.hasAttribute('aria-describedby')).to.be.false;
  });

  it('resolves a host-authored aria-describedby onto the internal button (regression)', async () => {
    const wrapper = (await fixture(html`
      <div>
        <span id="external-chip-note">External note</span>
        <lr-tool-call-chip aria-describedby="external-chip-note" name="web_search"></lr-tool-call-chip>
      </div>
    `)) as HTMLDivElement;
    const el = wrapper.querySelector('lr-tool-call-chip') as LyraToolCallChip;
    await el.updateComplete;
    const external = wrapper.querySelector('#external-chip-note')!;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement & {
      ariaDescribedByElements?: Element[] | null;
    };
    if (Reflect.has(base, 'ariaDescribedByElements')) {
      const ids = (base.ariaDescribedByElements ?? []).map((element) => element.id);
      expect(ids).to.include('external-chip-note');
      expect(base.ariaDescribedByElements?.includes(external)).to.equal(true);
    } else {
      expect(base.getAttribute('aria-describedby') ?? '').to.contain('external-chip-note');
    }
  });

  it('keeps the host-authored aria-describedby merged alongside the open tooltip id (regression)', async () => {
    const wrapper = (await fixture(html`
      <div>
        <span id="external-chip-note-2">External note</span>
        <lr-tool-call-chip aria-describedby="external-chip-note-2" name="web_search"
          ><p>Query: solar panel efficiency</p></lr-tool-call-chip
        >
      </div>
    `)) as HTMLDivElement;
    const el = wrapper.querySelector('lr-tool-call-chip') as LyraToolCallChip;
    await el.updateComplete;
    const external = wrapper.querySelector('#external-chip-note-2')!;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement & {
      ariaDescribedByElements?: Element[] | null;
    };
    const tooltip = el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement;

    await focusByKeyboard(base);
    await el.updateComplete;
    if (Reflect.has(base, 'ariaDescribedByElements')) {
      const described = base.ariaDescribedByElements ?? [];
      expect(described.includes(external)).to.equal(true);
      expect(described.includes(tooltip)).to.equal(true);
    } else {
      const describedBy = base.getAttribute('aria-describedby') ?? '';
      expect(describedBy).to.contain('external-chip-note-2');
      expect(describedBy).to.contain(tooltip.id);
    }
  });

  it('contains unbroken and tall preview content within positioner-published available space', async () => {
    const unbroken = 'PreviewValue'.repeat(500);
    const el = (await fixture(html`
      <lr-tool-call-chip name="web_search">
        <div style="block-size:400px">${unbroken}</div>
      </lr-tool-call-chip>
    `)) as LyraToolCallChip;
    const tooltip = el.shadowRoot!.querySelector('[part="tooltip"]') as HTMLElement;

    tooltip.hidden = false;
    tooltip.style.setProperty('--lr-positioner-available-inline-size', '120px');
    tooltip.style.setProperty('--lr-positioner-available-block-size', '90px');
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    expect(Math.ceil(tooltip.getBoundingClientRect().width)).to.be.at.most(120);
    expect(Math.ceil(tooltip.getBoundingClientRect().height)).to.be.at.most(90);
    expect(tooltip.scrollWidth).to.be.at.most(tooltip.clientWidth + 1);
    expect(tooltip.scrollHeight).to.be.greaterThan(tooltip.clientHeight);
    expect(getComputedStyle(tooltip).overflowY).to.equal('auto');
  });

  it('detects preview content forwarded through a wrapper shadow root named slot', async () => {
    const mountWrapper = async (populated: boolean): Promise<{
      host: HTMLDivElement;
      chip: LyraToolCallChip;
      base: HTMLButtonElement;
      tooltip: HTMLElement;
    }> => {
      const host = await fixture<HTMLDivElement>(
        populated
          ? html`<div><span slot="preview">Query: solar panel efficiency</span></div>`
          : html`<div></div>`,
      );
      const shadow = host.attachShadow({ mode: 'open' });
      const chip = document.createElement('lr-tool-call-chip') as LyraToolCallChip;
      chip.name = 'web_search';
      const forwarded = document.createElement('slot');
      forwarded.name = 'preview';
      chip.append(forwarded);
      shadow.append(chip);
      await chip.updateComplete;
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      await chip.updateComplete;
      return {
        host,
        chip,
        base: chip.shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!,
        tooltip: chip.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!,
      };
    };

    const populated = await mountWrapper(true);
    await focusByKeyboard(populated.base);
    await populated.chip.updateComplete;
    expect(populated.tooltip.hidden).to.equal(false);
    expect(populated.base.getAttribute('aria-describedby')).to.equal(populated.tooltip.id);

    populated.host.querySelector('[slot="preview"]')!.remove();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await populated.chip.updateComplete;
    expect(populated.tooltip.hidden).to.equal(true);
    expect(populated.base.hasAttribute('aria-describedby')).to.equal(false);
    populated.base.blur();

    const empty = await mountWrapper(false);
    await focusByKeyboard(empty.base);
    await empty.chip.updateComplete;
    expect(empty.tooltip.hidden).to.equal(true);
    expect(empty.base.hasAttribute('aria-describedby')).to.equal(false);
    empty.base.dispatchEvent(new MouseEvent('mouseenter'));
    await empty.chip.updateComplete;
    expect(empty.tooltip.hidden).to.equal(true);
    empty.base.blur();
  });
});

it('is accessible in the default (empty, no detail) state', async () => {
  const el = (await fixture(html`<lr-tool-call-chip name="web_search" summary="Searching web…"></lr-tool-call-chip>`)) as LyraToolCallChip;
  await expect(el).to.be.accessible();
});

it('is accessible in a populated state with category, duration, and an open detail tooltip', async () => {
  const el = (await fixture(html`
    <lr-tool-call-chip
      name="web_search"
      category="research"
      status="success"
      summary="Found 8 results"
      duration-ms="1450"
      call-id="call-1"
    >
      <p>Query: solar panel efficiency</p>
    </lr-tool-call-chip>
  `)) as LyraToolCallChip;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLButtonElement;
  await focusByKeyboard(base);
  await el.updateComplete;
  await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
  await expectLabelInName(el, reviewComponentLabels(el, 'lr-tool-call-chip', 'button[part="base"]', '[part="name"]',
    'The tool name labels the action; category, summary, status and timing provide context.'));
});

it('keeps long labels and localized metadata visible inside a 256px allocation', async () => {
  const el = (await fixture(html`
    <div style="inline-size:256px">
      <lr-tool-call-chip
        name="query_customer_database_readonly_with_a_long_identifier"
        category="customer-support-production-tools"
        status="running"
        summary="Searching customer records across every configured regional data source"
        .strings=${{ statusRunning: 'Execution actuellement en cours dans l’environnement sécurisé' }}
      ></lr-tool-call-chip>
    </div>
  `)).querySelector('lr-tool-call-chip') as LyraToolCallChip;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const label = el.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
  const meta = el.shadowRoot!.querySelector<HTMLElement>('[part="meta"]')!;
  expect(Math.ceil(el.getBoundingClientRect().width)).to.be.at.most(256);
  expect(base.scrollWidth).to.be.at.most(Math.ceil(base.getBoundingClientRect().width) + 1);
  expect(label.getBoundingClientRect().width).to.be.greaterThan(0);
  expect(meta.getBoundingClientRect().width).to.be.at.most(base.getBoundingClientRect().width);
});

describe('keyboard-only detail tooltip focus', () => {
  const tooltipOf = (el: LyraToolCallChip) =>
    el.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!;

  it('opens on keyboard focus, describes on pointer focus without opening, and clears on blur', async () => {
    const el = await fixture<LyraToolCallChip>(
      html`<lr-tool-call-chip name="web_search">Query: solar</lr-tool-call-chip>`,
    );
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await focusByKeyboard(base);
    await el.updateComplete;
    expect(tooltipOf(el).hidden, 'keyboard focus opens').to.equal(false);
    base.blur();
    await el.updateComplete;
    expect(tooltipOf(el).hidden).to.equal(true);

    await focusAfterPointer(base);
    await el.updateComplete;
    expect(tooltipOf(el).hidden, 'pointer focus does not open').to.equal(true);
    expect(base.getAttribute('aria-describedby'), 'pointer focus still describes').to.equal(tooltipOf(el).id);
    base.blur();
    await el.updateComplete;
    expect(base.hasAttribute('aria-describedby'), 'blur clears the description').to.equal(false);
  });

  it('closes a hover-opened tooltip on pointer leave even while pointer-focused', async () => {
    const el = await fixture<LyraToolCallChip>(
      html`<lr-tool-call-chip name="web_search">Query: solar</lr-tool-call-chip>`,
    );
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    try {
      await hoverUntilMatched(base, 'the pointer reached the chip');
      await el.updateComplete;
      expect(tooltipOf(el).hidden, 'hover opens').to.equal(false);
      window.dispatchEvent(new PointerEvent('pointerdown'));
      base.focus();
      await el.updateComplete;
      await resetMouse();
      await el.updateComplete;
      expect(tooltipOf(el).hidden, 'pointer leave closes despite pointer focus').to.equal(true);
    } finally {
      base.blur();
      await resetMouse();
    }
  });
});

it('keeps a visible border for every status and distinct hover and active cues under forced colors', async () => {
  const statuses = ['pending', 'running', 'success', 'error', 'denied', 'incomplete'] as const;
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      ${statuses.map((status) => html`<lr-tool-call-chip name="web_search" status=${status}></lr-tool-call-chip>`)}
    </div>
  `);
  const probe = document.createElement('div');
  probe.style.border = '1px solid ButtonText';
  probe.style.backgroundColor = 'Highlight';
  probe.style.color = 'HighlightText';
  wrapper.append(probe);
  try {
    await setForcedColors('active');
  } catch {
    probe.remove();
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const buttonText = getComputedStyle(probe).borderTopColor;
    const highlight = getComputedStyle(probe).backgroundColor;
    const highlightText = getComputedStyle(probe).color;
    const chips = [...wrapper.querySelectorAll<LyraToolCallChip>('lr-tool-call-chip')];
    // The chips rendered before emulation started. Where the emulation only flips the media query
    // (Firefox, WebKit), the interactive border transition eases into the forced colour, so wait
    // for every border to settle before asserting its exact value.
    const borderOf = (chip: LyraToolCallChip): string =>
      getComputedStyle(chip.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!).borderTopColor;
    await waitUntil(
      () => chips.every((chip) => borderOf(chip) === buttonText),
      'forced-colors chip borders never settled on ButtonText',
    ).catch(() => undefined);
    for (let index = 0; index < statuses.length; index += 1) {
      const base = chips[index]!.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      const borderColor = getComputedStyle(base).borderTopColor;
      expect(borderColor, statuses[index]).to.not.equal('rgba(0, 0, 0, 0)');
      expect(borderColor, statuses[index]).to.not.equal('transparent');
      expect(borderColor, statuses[index]).to.equal(buttonText);
    }

    const target = chips[1]!.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await hoverUntilMatched(target, 'forced-colors chip hover');
    await waitUntil(
      () => getComputedStyle(target).borderTopColor === highlight,
      'forced-colors chip hover border never painted Highlight',
    );
    await sendMouse({ type: 'down' });
    await waitUntil(
      () =>
        getComputedStyle(target).backgroundColor === highlight &&
        getComputedStyle(target).color === highlightText,
      'forced-colors chip active state never painted Highlight/HighlightText',
    );
  } finally {
    await resetMouse();
    probe.remove();
    await setForcedColors('none');
  }
});

it('honors direct accessibleLabel property writes and prefers an explicit host aria-label attribute', async () => {
  const el = await fixture<LyraToolCallChip>(html`<lr-tool-call-chip name="web_search"></lr-tool-call-chip>`);
  const base = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!;

  el.accessibleLabel = 'Inspect search invocation';
  await el.updateComplete;
  expect(base.getAttribute('aria-label')).to.equal('Inspect search invocation');

  el.setAttribute('aria-label', 'Host override name');
  await el.updateComplete;
  expect(base.getAttribute('aria-label')).to.equal('Host override name');

  el.removeAttribute('aria-label');
  el.accessibleLabel = '   ';
  await el.updateComplete;
  expect(base.getAttribute('aria-label')).to.contain('web_search');
});

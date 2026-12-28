import { sendKeys } from '@web/test-runner-commands';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import '../../lr-checkpoint.js';
import type { LyraCheckpoint } from '../../lr-checkpoint.js';
import { roundedCenterOf as centerOf } from '../../../../test/geometry.js';

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('de-DE', [
  'checkpointLabel',
  'checkpointRestoreWithContext',
  'checkpointRestore',
]);
it('defaults to checkpointId="", label="", withoutRestore=false, withoutRestoreConfirmation=false, restoring=false', async () => {
  const el = (await fixture(html`<lr-checkpoint></lr-checkpoint>`)) as LyraCheckpoint;
  expect(el.checkpointId).to.equal('');
  expect(el.label).to.equal('');
  expect(el.withoutRestore).to.be.false;
  expect(el.withoutRestoreConfirmation).to.be.false;
  expect(el.restoring).to.be.false;
});

it('falls back to the generic "Checkpoint" label when unset', async () => {
  const el = (await fixture(html`<lr-checkpoint></lr-checkpoint>`)) as LyraCheckpoint;
  expect(el.shadowRoot!.querySelector('[part="label"]')!.textContent!.trim()).to.equal('Checkpoint');
  expect((el.shadowRoot!.querySelector('[part="base"]') as HTMLElement).getAttribute('aria-label')).to.equal(
    'Checkpoint',
  );
});

it('renders a given label, and root role="group" is named by it', async () => {
  const el = (await fixture(html`<lr-checkpoint label="Before refactor"></lr-checkpoint>`)) as LyraCheckpoint;
  expect(el.shadowRoot!.querySelector('[part="label"]')!.textContent!.trim()).to.equal('Before refactor');
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.getAttribute('role')).to.equal('group');
  expect(base.getAttribute('aria-label')).to.equal('Before refactor');
});

it('renders a formatted timestamp, overridable via formatTimestamp, unset for an invalid string', async () => {
  const ts = new Date('2024-01-01T10:30:00Z');
  const withTs = (await fixture(html`<lr-checkpoint .timestamp=${ts}></lr-checkpoint>`)) as LyraCheckpoint;
  const time = withTs.shadowRoot!.querySelector('[part="timestamp"]') as HTMLTimeElement;
  expect((time) != null).to.equal(true);
  expect(time.getAttribute('datetime')).to.equal(ts.toISOString());

  const custom = (await fixture(html`<lr-checkpoint></lr-checkpoint>`)) as LyraCheckpoint;
  custom.formatTimestamp = () => 'CUSTOM';
  custom.timestamp = ts;
  await custom.updateComplete;
  expect(custom.shadowRoot!.querySelector('[part="timestamp"]')!.textContent!.trim()).to.equal('CUSTOM');

  const invalid = (await fixture(html`<lr-checkpoint></lr-checkpoint>`)) as LyraCheckpoint;
  invalid.timestamp = 'not-a-date';
  await invalid.updateComplete;
  expect((invalid.shadowRoot!.querySelector('[part="timestamp"]')) == null).to.be.true;
});

it('formats timestamps with the component locale', async () => {
  const timestamp = new Date('2024-01-01T13:05:00Z');
  const el = (await fixture(html`
    <lr-checkpoint locale="de-DE" .timestamp=${timestamp}></lr-checkpoint>
  `)) as LyraCheckpoint;
  const expected = new Intl.DateTimeFormat('de-DE', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(timestamp);
  expect(el.shadowRoot!.querySelector('[part="timestamp"]')!.textContent).to.equal(expected);
});

it('renders no restore button while without-restore is set, as a plain marker', async () => {
  const el = (await fixture(html`<lr-checkpoint without-restore></lr-checkpoint>`)) as LyraCheckpoint;
  expect(el.withoutRestore).to.be.true;
  expect((el.shadowRoot!.querySelector('[part="restore-button"]')) == null).to.be.true;
  expect((el.shadowRoot!.querySelector('[part="confirm-group"]')) == null).to.be.true;
});

it('has an accessible name with context distinct from its visible text', async () => {
  const el = (await fixture(html`<lr-checkpoint label="Before refactor"></lr-checkpoint>`)) as LyraCheckpoint;
  const button = el.shadowRoot!.querySelector('[part="restore-button"]') as HTMLButtonElement;
  expect(button.textContent!.trim()).to.equal('Restore');
  expect(button.getAttribute('aria-label')).to.equal('Restore conversation to Before refactor');
});

it('preserves an explicitly empty host aria-label on the semantic group', async () => {
  const el = (await fixture(html`<lr-checkpoint aria-label="" label="Visible checkpoint"></lr-checkpoint>`)) as LyraCheckpoint;
  const group = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(group.getAttribute('aria-label')).to.equal('');
});

describe('restoring state', () => {
  it('shows a spinner and "Restoring…" text, and aria-disabled="true", while restoring', async () => {
    const el = (await fixture(html`<lr-checkpoint restoring></lr-checkpoint>`)) as LyraCheckpoint;
    const button = el.shadowRoot!.querySelector('[part="restore-button"]') as HTMLButtonElement;
    expect(button.getAttribute('aria-disabled')).to.equal('true');
    expect(button.textContent!.trim()).to.equal('Restoring…');
    expect((button.querySelector('svg')) != null).to.equal(true);
  });

  it('renders aria-disabled="false" (not omitted) on the restore button when not restoring', async () => {
    const el = (await fixture(html`<lr-checkpoint></lr-checkpoint>`)) as LyraCheckpoint;
    const button = el.shadowRoot!.querySelector('[part="restore-button"]') as HTMLButtonElement;
    expect(button.getAttribute('aria-disabled')).to.equal('false');
  });

  it('ignores a click while restoring', async () => {
    const el = (await fixture(html`<lr-checkpoint restoring></lr-checkpoint>`)) as LyraCheckpoint;
    const button = el.shadowRoot!.querySelector('[part="restore-button"]') as HTMLButtonElement;
    let fired = false;
    el.addEventListener('lr-restore', () => (fired = true));
    button.click();
    await el.updateComplete;
    expect(fired).to.be.false;
    expect((el.shadowRoot!.querySelector('[part="confirm-group"]')) == null).to.be.true;
  });

  it('dims the restore button with the shared disabled-opacity token', async () => {
    const el = (await fixture(html`<lr-checkpoint restoring></lr-checkpoint>`)) as LyraCheckpoint;
    const button = el.shadowRoot!.querySelector('[part="restore-button"]') as HTMLButtonElement;
    const expected = getComputedStyle(el).getPropertyValue('--lr-opacity-disabled').trim();
    expect(expected).to.not.equal('');
    expect(getComputedStyle(button).opacity).to.equal(expected);
  });

  it('exposes --lr-checkpoint-spin-duration to retheme the spinner rotation period', async () => {
    const el = (await fixture(
      html`<lr-checkpoint restoring style="--lr-checkpoint-spin-duration: 3s"></lr-checkpoint>`,
    )) as LyraCheckpoint;
    const svg = el.shadowRoot!.querySelector('.restore-spinner svg') as SVGElement;
    expect(getComputedStyle(svg).animationDuration).to.equal('3s');
  });

  it('inherits the shared ambient timing token when its spinner duration is not overridden', async () => {
    const el = (await fixture(
      html`<lr-checkpoint restoring style="--lr-transition-ambient: 2.4s linear"></lr-checkpoint>`,
    )) as LyraCheckpoint;
    const svg = el.shadowRoot!.querySelector('.restore-spinner svg') as SVGElement;
    const style = getComputedStyle(svg);
    expect(style.animationDuration).to.equal('2.4s');
    expect(style.animationTimingFunction).to.equal('linear');
  });
});

describe('confirm flow (the default)', () => {
  it('swaps to a confirm prompt on Restore click, instead of immediately firing lr-restore', async () => {
    const el = (await fixture(html`<lr-checkpoint checkpoint-id="ck_1" label="Before refactor"></lr-checkpoint>`)) as LyraCheckpoint;
    let fired = false;
    el.addEventListener('lr-restore', () => (fired = true));
    const button = el.shadowRoot!.querySelector('[part="restore-button"]') as HTMLButtonElement;
    button.click();
    await el.updateComplete;
    expect(fired).to.be.false;
    expect((el.shadowRoot!.querySelector('[part="restore-button"]')) == null).to.be.true;
    const group = el.shadowRoot!.querySelector('[part="confirm-group"]') as HTMLElement;
    expect((group) != null).to.equal(true);
    expect(group.querySelector('[part="confirm-prompt"]')!.textContent!.trim()).to.equal(
      'Restore the conversation to this point?',
    );
    expect(group.querySelector('[part="confirm-button"]')!.textContent!.trim()).to.equal('Confirm');
    expect(group.querySelector('[part="cancel-button"]')!.textContent!.trim()).to.equal('Cancel');
  });

  it('moves focus to the confirm button when the prompt appears', async () => {
    const el = (await fixture(html`<lr-checkpoint></lr-checkpoint>`)) as LyraCheckpoint;
    (el.shadowRoot!.querySelector('[part="restore-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    await new Promise((r) => requestAnimationFrame(r));
    const confirmButton = el.shadowRoot!.querySelector('[part="confirm-button"]') as HTMLButtonElement;
    expect((el.shadowRoot!.activeElement) === (confirmButton)).to.equal(true);
    const prompt = el.shadowRoot!.querySelector('[part="confirm-prompt"]') as HTMLElement;
    expect(confirmButton.getAttribute('aria-describedby')).to.equal(prompt.id);
    expect(
      (el.shadowRoot!.querySelector('[part="cancel-button"]') as HTMLButtonElement).getAttribute(
        'aria-describedby',
      ),
    ).to.equal(prompt.id);
  });

  it('abandons confirmation when configuration becomes incompatible', async () => {
    const cases: Array<(element: LyraCheckpoint) => void> = [
      (element) => {
        element.withoutRestore = true;
      },
      (element) => {
        element.withoutRestoreConfirmation = true;
      },
      (element) => {
        element.restoring = true;
      },
    ];

    for (const mutate of cases) {
      const el = (await fixture(html`<lr-checkpoint></lr-checkpoint>`)) as LyraCheckpoint;
      (el.shadowRoot!.querySelector('[part="restore-button"]') as HTMLButtonElement).click();
      await el.updateComplete;
      mutate(el);
      await el.updateComplete;
      expect((el.shadowRoot!.querySelector('[part="confirm-group"]')) == null).to.equal(true);
    }
  });

  it('resets confirmation across disconnect/reconnect and cancels deferred focus', async () => {
    const wrapper = (await fixture(html`<div><lr-checkpoint></lr-checkpoint></div>`)) as HTMLElement;
    const el = wrapper.querySelector('lr-checkpoint') as LyraCheckpoint;
    (el.shadowRoot!.querySelector('[part="restore-button"]') as HTMLButtonElement).click();
    wrapper.removeChild(el);
    wrapper.appendChild(el);
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect((el.shadowRoot!.querySelector('[part="confirm-group"]')) == null).to.equal(true);
    expect((el.shadowRoot!.activeElement) == null).to.equal(true);
  });

  it('does not emit a second restore when restoring becomes true before the confirm handler', async () => {
    const el = (await fixture(html`<lr-checkpoint></lr-checkpoint>`)) as LyraCheckpoint;
    (el.shadowRoot!.querySelector('[part="restore-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    let count = 0;
    el.addEventListener('lr-restore', () => count++);
    const confirm = el.shadowRoot!.querySelector('[part="confirm-button"]') as HTMLButtonElement;
    confirm.addEventListener('click', () => {
      el.restoring = true;
    }, { capture: true });
    confirm.click();
    await el.updateComplete;
    expect(count).to.equal(0);
    expect((el.shadowRoot!.querySelector('[part="confirm-group"]')) == null).to.equal(true);
  });

  it('fires lr-restore with checkpointId/label on confirm, and reverts the group', async () => {
    const el = (await fixture(html`<lr-checkpoint checkpoint-id="ck_1" label="Before refactor"></lr-checkpoint>`)) as LyraCheckpoint;
    (el.shadowRoot!.querySelector('[part="restore-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    const firing = oneEvent(el, 'lr-restore');
    (el.shadowRoot!.querySelector('[part="confirm-button"]') as HTMLButtonElement).click();
    const event = await firing;
    expect((event as CustomEvent).detail).to.deep.equal({ checkpointId: 'ck_1', label: 'Before refactor' });
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="confirm-group"]')) == null).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="restore-button"]')).to.exist;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('part')).to.equal('restore-button');
  });

  it('still refocuses the restore control when a host starts restoring in the same turn', async () => {
    // The confirm group is destroyed by the render this terminal action triggers, so the focused
    // Confirm button disappears with it. The restore button is still rendered while `restoring` --
    // it is `aria-disabled`, not `disabled`, so it is still focusable -- and it is the only stop
    // left in the component. Declining to refocus it because a restore is now in flight drops a
    // keyboard user onto <body> at the exact moment the operation they just authorised begins.
    const el = (await fixture(html`<lr-checkpoint checkpoint-id="ck_1"></lr-checkpoint>`)) as LyraCheckpoint;
    el.addEventListener('lr-restore', () => {
      el.restoring = true;
    });
    const restoreButton = el.shadowRoot!.querySelector('[part="restore-button"]') as HTMLButtonElement;
    restoreButton.focus();
    restoreButton.click();
    await el.updateComplete;
    const confirmButton = el.shadowRoot!.querySelector('[part="confirm-button"]') as HTMLButtonElement;
    confirmButton.focus();
    confirmButton.click();
    await el.updateComplete;
    await new Promise((r) => requestAnimationFrame(r));

    expect(el.restoring, 'sanity: the host really did start restoring').to.equal(true);
    expect((el.shadowRoot!.querySelector('[part="confirm-group"]')) == null).to.be.true;
    expect(
      (el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('part'),
      'focus stays inside the component instead of falling back to <body>',
    ).to.equal('restore-button');
  });

  it('reverts to the restore button and refocuses it on Cancel click', async () => {
    const el = (await fixture(html`<lr-checkpoint></lr-checkpoint>`)) as LyraCheckpoint;
    const restoreButton = el.shadowRoot!.querySelector('[part="restore-button"]') as HTMLButtonElement;
    restoreButton.click();
    await el.updateComplete;
    let fired = false;
    el.addEventListener('lr-restore', () => (fired = true));
    (el.shadowRoot!.querySelector('[part="cancel-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    await new Promise((r) => requestAnimationFrame(r));
    expect(fired).to.be.false;
    expect((el.shadowRoot!.querySelector('[part="confirm-group"]')) == null).to.be.true;
    expect((el.shadowRoot!.activeElement) === (el.shadowRoot!.querySelector('[part="restore-button"]'))).to.equal(true);
  });

  it('reverts to the restore button and refocuses it on Escape', async () => {
    const el = (await fixture(html`<lr-checkpoint></lr-checkpoint>`)) as LyraCheckpoint;
    (el.shadowRoot!.querySelector('[part="restore-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    const group = el.shadowRoot!.querySelector('[part="confirm-group"]') as HTMLElement;
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await el.updateComplete;
    await new Promise((r) => requestAnimationFrame(r));
    expect((el.shadowRoot!.querySelector('[part="confirm-group"]')) == null).to.be.true;
    expect((el.shadowRoot!.activeElement) === (el.shadowRoot!.querySelector('[part="restore-button"]'))).to.equal(true);
  });

  it('reverts silently (no refocus) when focus leaves the confirm group entirely', async () => {
    const el = (await fixture(html`
      <div>
        <lr-checkpoint></lr-checkpoint>
        <button id="outside">Outside</button>
      </div>
    `)) as HTMLElement;
    const checkpoint = el.querySelector('lr-checkpoint') as LyraCheckpoint;
    (checkpoint.shadowRoot!.querySelector('[part="restore-button"]') as HTMLButtonElement).click();
    await checkpoint.updateComplete;
    const group = checkpoint.shadowRoot!.querySelector('[part="confirm-group"]') as HTMLElement;
    const outside = el.querySelector('#outside') as HTMLButtonElement;
    group.dispatchEvent(new FocusEvent('focusout', { relatedTarget: outside }));
    await checkpoint.updateComplete;
    expect((checkpoint.shadowRoot!.querySelector('[part="confirm-group"]')) == null).to.be.true;
    // No forced refocus -- the browser's natural focus target (outside) is left alone.
    expect((checkpoint.shadowRoot!.activeElement) !== (checkpoint.shadowRoot!.querySelector('[part="restore-button"]'))).to.equal(true);
  });

  it('gives confirm-button and cancel-button a visible hover treatment', async () => {
    const el = (await fixture(html`<lr-checkpoint></lr-checkpoint>`)) as LyraCheckpoint;
    (el.shadowRoot!.querySelector('[part="restore-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    const buttons = [
      el.shadowRoot!.querySelector('[part="confirm-button"]') as HTMLButtonElement,
      el.shadowRoot!.querySelector('[part="cancel-button"]') as HTMLButtonElement,
    ];

    try {
      for (const button of buttons) {
        await resetMouse();
        const resting = getComputedStyle(button).backgroundColor;
        const rect = button.getBoundingClientRect();
        expect(rect.width, `${button.textContent!.trim()} has real geometry to point at`).to.be.greaterThan(0);
        await sendMouse({
          type: 'move',
          position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
        });
        // The fill eases, so wait for the hover paint to land.
        await waitUntil(() => getComputedStyle(button).backgroundColor !== resting, `${button.textContent!.trim()} hover changes its fill`);
      }
    } finally {
      await resetMouse();
    }
  });
});

it('keeps a host click of a connected checkpoint until the Restore control renders', async () => {
  const el = document.createElement('lr-checkpoint');
  el.withoutRestoreConfirmation = true;
  el.checkpointId = 'ready';
  const restored: string[] = [];
  el.addEventListener('lr-restore', event => restored.push(event.detail.checkpointId));
  expect(() => el.click()).not.to.throw();

  const container = await fixture<HTMLDivElement>(html`<div></div>`);
  container.append(el);
  expect(() => el.click()).not.to.throw();
  expect(restored).to.deep.equal([]);
  await el.updateComplete;
  expect(restored).to.deep.equal(['ready']);
});

for (const immediate of [false, true]) {
  it(`ignores the old Restore button but acts on the current checkpoint for a host click (immediate: ${immediate})`, async () => {
    const el = await fixture<LyraCheckpoint>(html`<lr-checkpoint checkpoint-id="first" .withoutRestoreConfirmation=${immediate}></lr-checkpoint>`);
    const button = (part: string) => el.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${part}"]`);
    const restored: string[] = [];
    el.addEventListener('lr-restore', event => restored.push(event.detail.checkpointId));
    el.checkpointId = 'second';
    button('restore-button')!.click();
    await el.updateComplete;
    expect(button('confirm-button') === null).to.equal(true);
    expect(restored).to.deep.equal([]);
    el.checkpointId = 'third';
    el.click();
    await el.updateComplete;
    if (!immediate) button('confirm-button')!.click();
    expect(restored).to.deep.equal(['third']);
  });
}

for (const flush of [false, true]) {
  it(`requires a fresh confirmation when the checkpoint changes and stale Confirm is clicked ${flush ? 'after rendering' : 'in the same task'}`, async () => {
    const el = await fixture<LyraCheckpoint>(html`<lr-checkpoint checkpoint-id="first"></lr-checkpoint>`);
    const button = (part: string) => el.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${part}"]`);
    const restored: string[] = [];
    el.addEventListener('lr-restore', event => restored.push(event.detail.checkpointId));
    el.click();
    await el.updateComplete;
    const oldConfirm = button('confirm-button')!;
    expect(el.shadowRoot!.activeElement === oldConfirm).to.equal(true);

    el.checkpointId = 'second';
    if (flush) await el.updateComplete;
    oldConfirm.click();
    expect(restored).to.deep.equal([]);
    await el.updateComplete;
    expect(button('confirm-button') === null).to.equal(true);
    expect(el.shadowRoot!.activeElement === button('restore-button')).to.equal(true);

    el.click();
    await el.updateComplete;
    oldConfirm.click();
    expect(restored).to.deep.equal([]);
    button('confirm-button')!.click();
    expect(restored).to.deep.equal(['second']);
  });
}

it('forwards host click to Restore only while the primary action is available', async () => {
  const immediate = (await fixture(
    html`<lr-checkpoint without-restore-confirmation></lr-checkpoint>`,
  )) as LyraCheckpoint;
  let count = 0;
  immediate.addEventListener('lr-restore', () => count++);
  immediate.click();
  expect(count).to.equal(1);

  immediate.restoring = true;
  immediate.click();
  immediate.restoring = false;
  immediate.withoutRestore = true;
  immediate.click();
  expect(count).to.equal(1);

  const confirming = (await fixture(html`<lr-checkpoint></lr-checkpoint>`)) as LyraCheckpoint;
  confirming.click();
  await confirming.updateComplete;
  expect((confirming.shadowRoot!.querySelector('[part="confirm-group"]')) != null).to.equal(true);
  confirming.click();
  expect(count).to.equal(1);
});

describe('without-restore-confirmation', () => {
  it('fires lr-restore immediately on Restore click, with no confirm swap at all', async () => {
    const el = (await fixture(
      html`<lr-checkpoint checkpoint-id="ck_2" label="Snapshot" without-restore-confirmation></lr-checkpoint>`,
    )) as LyraCheckpoint;
    const firing = oneEvent(el, 'lr-restore');
    (el.shadowRoot!.querySelector('[part="restore-button"]') as HTMLButtonElement).click();
    const event = await firing;
    expect((event as CustomEvent).detail).to.deep.equal({ checkpointId: 'ck_2', label: 'Snapshot' });
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('[part="confirm-group"]')) == null).to.be.true;
  });
});

it('renders default-slotted supplemental content under the marker row', async () => {
  const el = (await fixture(
    html`<lr-checkpoint>Two files changed since this point.</lr-checkpoint>`,
  )) as LyraCheckpoint;
  expect(el.shadowRoot!.querySelector('slot:not([name])')).to.exist;
});

it('honors strings overrides in the visible label and restore controls', async () => {
  const el = (await fixture(html`
    <lr-checkpoint
      .strings=${{
        checkpointLabel: 'Point de reprise',
        checkpointRestore: 'Restaurer',
        checkpointRestoreWithContext: 'Restaurer vers {label}',
      }}
    ></lr-checkpoint>
  `)) as LyraCheckpoint;
  expect(el.shadowRoot!.querySelector('[part="label"]')!.textContent!.trim()).to.equal('Point de reprise');
  const button = el.shadowRoot!.querySelector('[part="restore-button"]') as HTMLButtonElement;
  expect(button.textContent!.trim()).to.equal('Restaurer');
  expect(button.getAttribute('aria-label')).to.equal('Restaurer vers Point de reprise');
});

it('is accessible in the resting state', async () => {
  const el = (await fixture(html`<lr-checkpoint label="Before refactor"></lr-checkpoint>`)) as LyraCheckpoint;
  await expect(el).to.be.accessible();
});

it('is accessible mid-confirm', async () => {
  const el = (await fixture(html`<lr-checkpoint label="Before refactor"></lr-checkpoint>`)) as LyraCheckpoint;
  (el.shadowRoot!.querySelector('[part="restore-button"]') as HTMLButtonElement).click();
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('is accessible non-restorable', async () => {
  const el = (await fixture(html`<lr-checkpoint label="Before refactor" without-restore></lr-checkpoint>`)) as LyraCheckpoint;
  await expect(el).to.be.accessible();
});

it('names the busy restore button by its visible "Restoring…" text', async () => {
  const el = (await fixture(html`<lr-checkpoint label="Before refactor" restoring></lr-checkpoint>`)) as LyraCheckpoint;
  const button = el.shadowRoot!.querySelector('[part="restore-button"]')!;
  expect(button.hasAttribute('aria-label')).to.be.false;
  expect(button.textContent!.trim()).to.equal('Restoring…');
});

it('falls back to the localized name for a whitespace-only label', async () => {
  const el = (await fixture(html`<lr-checkpoint label="   "></lr-checkpoint>`)) as HTMLElement;
  const name = el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label');
  expect((name ?? '').trim()).to.not.equal('');
});

it('keeps the decorative rules aligned when the checkpoint controls wrap', async () => {
  const el = await fixture(html`<lr-checkpoint style="width:150px" label="A rather long checkpoint label" .timestamp=${new Date(2026, 2, 18)}></lr-checkpoint>`);
  const lines = [...el.shadowRoot!.querySelectorAll('[part="line"]')];
  expect(lines.length).to.equal(2);
  expect(lines[0]!.getBoundingClientRect().top).to.equal(lines[1]!.getBoundingClientRect().top);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
});

it('honors component paint and spacing tokens', async () => {
  const el = await fixture(html`<lr-checkpoint  style="
    --lr-checkpoint-button-bg: rgb(1, 2, 3); --lr-checkpoint-button-color: rgb(4, 5, 6);
    --lr-checkpoint-button-border-color: rgb(7, 8, 9); --lr-checkpoint-button-radius: 11px;
    --lr-checkpoint-button-padding-inline: 13px; --lr-checkpoint-gap: 17px"></lr-checkpoint>`);
  const style = getComputedStyle(el.shadowRoot!.querySelector('[part="restore-button"]')!);
  expect([style.backgroundColor, style.color, style.borderTopColor]).to.deep.equal(['rgb(1, 2, 3)', 'rgb(4, 5, 6)', 'rgb(7, 8, 9)']);
  expect([style.borderTopLeftRadius, style.paddingInlineStart, getComputedStyle(el.shadowRoot!.querySelector('[part="base"]')!).columnGap]).to.deep.equal(['11px', '13px', '17px']);
});

it('keeps the visible label as the accessible name when the host override contains only whitespace', async () => {
  const el = await fixture(html`<lr-checkpoint aria-label="   " label="Review complete"></lr-checkpoint>`);
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Review complete');
});

it('floors restore, confirm and cancel at the icon-button hit area and tokenizes their pointer paint', async () => {
  const el = await fixture<LyraCheckpoint>(html`<lr-checkpoint
    style="--lr-icon-button-size: 44px; --lr-checkpoint-confirm-hover-bg: rgb(1, 2, 3); --lr-checkpoint-cancel-hover-bg: rgb(4, 5, 6)"
  ></lr-checkpoint>`);
  const restore = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="restore-button"]')!;
  expect(restore.getBoundingClientRect().height).to.be.at.least(44);
  restore.click();
  await el.updateComplete;
  const confirm = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="confirm-button"]')!;
  const cancel = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="cancel-button"]')!;
  for (const button of [confirm, cancel]) {
    const box = button.getBoundingClientRect();
    expect(box.height, `${button.getAttribute('part')} height`).to.be.at.least(44);
    expect(box.width, `${button.getAttribute('part')} width`).to.be.at.least(44);
  }
  try {
    await hoverUntilMatched(confirm, 'confirm never hovered');
    await waitUntil(() => getComputedStyle(confirm).backgroundColor === 'rgb(1, 2, 3)', 'confirm hover token paints');
    await hoverUntilMatched(cancel, 'cancel never hovered');
    await waitUntil(() => getComputedStyle(cancel).backgroundColor === 'rgb(4, 5, 6)', 'cancel hover token paints');
  } finally {
    await resetMouse();
  }
});

it('keeps the flanking rules visible under forced colors', async () => {
  const el = await fixture<LyraCheckpoint>(html`<lr-checkpoint label="Saved"></lr-checkpoint>`);
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const line = el.shadowRoot!.querySelector<HTMLElement>('[part="line"]')!;
    const canvas = document.createElement('div');
    canvas.style.backgroundColor = 'Canvas';
    el.after(canvas);
    expect(getComputedStyle(line).backgroundColor).not.to.equal(getComputedStyle(canvas).backgroundColor);
    canvas.remove();
  } finally {
    await setForcedColors('none');
  }
});

it('forwards host focus() and blur() to the restore button, including before the first render', async () => {
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-checkpoint') as LyraCheckpoint;
  el.label = 'Draft';
  host.append(el);
  el.focus();
  await el.updateComplete;
  await Promise.resolve();
  const restore = el.shadowRoot!.querySelector('[part="restore-button"]');
  expect(el.shadowRoot!.activeElement === restore, 'restore button focused').to.be.true;
  el.blur();
  expect(el.shadowRoot!.activeElement === null, 'blurred').to.be.true;
});

it('falls back to the default time when formatTimestamp throws', async () => {
  const ts = new Date('2024-01-01T10:30:00Z');
  const el = (await fixture(html`<lr-checkpoint .timestamp=${ts}></lr-checkpoint>`)) as LyraCheckpoint;
  const expected = el.shadowRoot!.querySelector('[part="timestamp"]')!.textContent;
  el.formatTimestamp = () => { throw new Error('formatter failed'); };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="timestamp"]')!.textContent).to.equal(expected);
  expect(expected!.trim().length).to.be.greaterThan(0);
});

it('wraps a long unbroken confirmation prompt in a narrow allocation', async () => {
  const el = await fixture<LyraCheckpoint>(html`
    <lr-checkpoint checkpoint-id="ck" style="inline-size: 180px"
      .strings=${{ checkpointConfirmPrompt: 'Confirm'.repeat(60) }}></lr-checkpoint>
  `);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="restore-button"]')!.click();
  await el.updateComplete;
  const group = el.shadowRoot!.querySelector<HTMLElement>('[part="confirm-group"]')!;
  expect(group.scrollWidth).to.be.at.most(group.clientWidth + 1);
});

it('returns focus to the restore button when restoring or withoutRestoreConfirmation cancels an active confirmation', async () => {
  const el = await fixture<LyraCheckpoint>(html`<lr-checkpoint checkpoint-id="ck-1" label="Saved"></lr-checkpoint>`);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="restore-button"]')!.click();
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="confirm-button"]'));

  el.restoring = true;
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="restore-button"]'));

  el.restoring = false;
  await el.updateComplete;
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="restore-button"]')!.click();
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="confirm-button"]'));

  el.withoutRestoreConfirmation = true;
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="restore-button"]'));
});

it('mixes the restore button active background from --lr-checkpoint-button-bg instead of --lr-color-surface', async () => {
  const baseline = await fixture<LyraCheckpoint>(html`
    <lr-checkpoint style="--lr-checkpoint-button-bg: rgb(10, 120, 220)"></lr-checkpoint>
  `);
  const defaultEl = await fixture<LyraCheckpoint>(html`<lr-checkpoint></lr-checkpoint>`);
  const customBtn = baseline.shadowRoot!.querySelector<HTMLButtonElement>('[part="restore-button"]')!;
  const defaultBtn = defaultEl.shadowRoot!.querySelector<HTMLButtonElement>('[part="restore-button"]')!;
  const press = async (btn: HTMLButtonElement): Promise<string> => {
    await hoverUntilMatched(btn, 'restore button hovered');
    await sendMouse({ type: 'down' });
    await waitUntil(() => btn.matches(':active'), 'restore button active');
    const bg = getComputedStyle(btn).backgroundColor;
    await sendMouse({ type: 'up' });
    return bg;
  };
  try {
    const customActiveBg = await press(customBtn);
    const defaultActiveBg = await press(defaultBtn);
    expect(customActiveBg).to.not.equal(defaultActiveBg);
    expect(customActiveBg).to.not.equal('rgb(10, 120, 220)');
  } finally {
    await resetMouse();
  }
});

it('keeps the confirm group open on primary pointer clicks inside it and dismisses on outside click', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <lr-checkpoint checkpoint-id="ck_ptr" label="Saved point"></lr-checkpoint>
      <button id="outside" type="button">Outside</button>
    </div>
  `);
  const el = wrapper.querySelector<LyraCheckpoint>('lr-checkpoint')!;
  const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
  const clickWithMouse = async (target: Element): Promise<void> => {
    await sendMouse({ type: 'click', position: centerOf(target) });
  };
  const openConfirm = async (): Promise<void> => {
    await clickWithMouse(el.shadowRoot!.querySelector('[part="restore-button"]')!);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="confirm-group"]') !== null);
    await waitUntil(() => el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="confirm-button"]'));
  };

  try {
    await resetMouse();
    let restores = 0;
    el.addEventListener('lr-restore', () => restores++);

    await openConfirm();
    await clickWithMouse(el.shadowRoot!.querySelector('[part="confirm-prompt"]')!);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="confirm-group"]') !== null).to.equal(true);

    await clickWithMouse(el.shadowRoot!.querySelector('[part="cancel-button"]')!);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="confirm-group"]') === null);
    expect(restores).to.equal(0);

    await openConfirm();
    await sendKeys({ press: 'Tab' });
    await waitUntil(() => el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="cancel-button"]'));
    const confirmed = oneEvent(el, 'lr-restore');
    await clickWithMouse(el.shadowRoot!.querySelector('[part="confirm-button"]')!);
    const event = await confirmed;
    expect((event as CustomEvent).detail).to.deep.equal({ checkpointId: 'ck_ptr', label: 'Saved point' });
    await waitUntil(() => el.shadowRoot!.querySelector('[part="confirm-group"]') === null);
    expect(restores).to.equal(1);

    await openConfirm();
    await clickWithMouse(outside);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="confirm-group"]') === null);
    expect(restores).to.equal(1);
  } finally {
    await resetMouse();
  }
});

it('preserves focus when an lr-restore listener moves focus to an external control', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <lr-checkpoint checkpoint-id="ck_ext" label="Saved point"></lr-checkpoint>
      <button id="external" type="button">External target</button>
    </div>
  `);
  const el = wrapper.querySelector<LyraCheckpoint>('lr-checkpoint')!;
  const external = wrapper.querySelector<HTMLButtonElement>('#external')!;
  el.addEventListener('lr-restore', () => external.focus());

  const restore = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="restore-button"]')!;
  restore.focus();
  restore.click();
  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const confirm = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="confirm-button"]')!;
  expect(el.shadowRoot!.activeElement === confirm).to.equal(true);

  confirm.click();
  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(el.shadowRoot!.querySelector('[part="confirm-group"]') === null).to.equal(true);
  expect(document.activeElement === external).to.equal(true);
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
});

it('respects prevented and composing Escape keys and marks handled Escape defaultPrevented', async () => {
  const el = await fixture<LyraCheckpoint>(html`<lr-checkpoint></lr-checkpoint>`);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="restore-button"]')!.click();
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const group = el.shadowRoot!.querySelector<HTMLElement>('[part="confirm-group"]')!;

  const prevented = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  prevented.preventDefault();
  group.dispatchEvent(prevented);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="confirm-group"]') !== null).to.equal(true);

  const composing = new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, cancelable: true });
  group.dispatchEvent(composing);
  await el.updateComplete;
  expect(composing.defaultPrevented).to.equal(false);
  expect(el.shadowRoot!.querySelector('[part="confirm-group"]') !== null).to.equal(true);

  const legacyIme = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  Object.defineProperty(legacyIme, 'keyCode', { value: 229 });
  group.dispatchEvent(legacyIme);
  await el.updateComplete;
  expect(legacyIme.defaultPrevented).to.equal(false);
  expect(el.shadowRoot!.querySelector('[part="confirm-group"]') !== null).to.equal(true);

  let bubbled = false;
  base.addEventListener('keydown', () => {
    bubbled = true;
  });
  const handled = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  group.dispatchEvent(handled);
  expect(handled.defaultPrevented).to.equal(true);
  expect(bubbled).to.equal(false);
  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(el.shadowRoot!.querySelector('[part="confirm-group"]') === null).to.equal(true);
  expect(el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="restore-button"]')).to.equal(true);
});

it('renders no break-shaped template whitespace under inherited white-space: pre-wrap', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre-wrap"
    ><lr-checkpoint label="Before refactor" .timestamp=${new Date('2024-01-01T10:30:00Z')}></lr-checkpoint
  ></div>`);
  const el = wrapper.querySelector<LyraCheckpoint>('lr-checkpoint')!;
  await el.updateComplete;
  expect(renderedTemplateWhitespace(el.shadowRoot!), 'resting state').to.deep.equal([]);

  el.restoring = true;
  await el.updateComplete;
  expect(renderedTemplateWhitespace(el.shadowRoot!), 'restoring state').to.deep.equal([]);

  el.restoring = false;
  await el.updateComplete;
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="restore-button"]')!.click();
  await el.updateComplete;
  expect(renderedTemplateWhitespace(el.shadowRoot!), 'confirming state').to.deep.equal([]);
});

it('focuses the action it currently offers', async () => {
  const el = await fixture<LyraCheckpoint>(html`<lr-checkpoint checkpoint-id="c1"></lr-checkpoint>`);
  const active = (): string | null => el.shadowRoot!.activeElement?.getAttribute('part') ?? null;
  el.focus();
  expect(active()).to.equal('restore-button');
  (el.shadowRoot!.querySelector('[part="restore-button"]') as HTMLButtonElement).click();
  await waitUntil(() => active() === 'confirm-button');
  el.focus();
  expect(active()).to.equal('confirm-button');
  el.blur();
  expect(active()).to.equal(null);
});

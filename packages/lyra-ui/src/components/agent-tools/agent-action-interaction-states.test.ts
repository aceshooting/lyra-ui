import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../test/wtr-mouse.js';
import '../lr-permission-grant.js';
import '../lr-connector-manager.js';
import '../lr-background-runs.js';
import '../lr-message-parts.js';
import '../lr-stream-status.js';
import '../lr-artifact-panel.js';
import '../lr-browser-frame.js';
import '../lr-commit-card.js';
import '../lr-test-results.js';
import type { MessagePart } from '../../ai/types.js';
import { resolvedInShadow } from '../../../test/shadow-style.js';
import { setForcedColors } from '../../../test/wtr-media.js';
import { agentActionButtonStyles } from './agent-action-button.styles.js';

async function assertHoverAndPress(
  button: HTMLButtonElement,
  hoverVariable: string,
  activeVariable: string,
  styleHost: HTMLElement = button,
): Promise<void> {
  // Deterministic fills make this assertion independent of the test runner's active color scheme.
  styleHost.style.setProperty(hoverVariable, 'rgb(220 230 240)');
  styleHost.style.setProperty(activeVariable, 'rgb(200 210 220)');
  const resting = getComputedStyle(button).backgroundColor;
  try {
    await hoverUntilMatched(button, `${button.getAttribute('part')} button receives hover`);
    await waitUntil(() => getComputedStyle(button).backgroundColor !== resting,
      'the hover background is rendered');
    const hovered = getComputedStyle(button).backgroundColor;

    await sendMouse({ type: 'down' });
    await waitUntil(() => button.matches(':active') && getComputedStyle(button).backgroundColor !== hovered,
      'the pressed background is rendered');
  } finally {
    await resetMouse();
  }
}

/** A composed `<lr-button>`: the rendered control is its inner base, themed through `--lr-button-*`. */
async function assertComposedButtonHoverAndPress(host: HTMLElement): Promise<void> {
  await (host as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  const base = host.shadowRoot!.querySelector<HTMLButtonElement>('[part~="base"]')!;
  await assertHoverAndPress(base, '--lr-button-hover-bg', '--lr-button-active-bg', host);
}

describe('agent action interaction states', () => {
  it('renders hover and pressed states for permission, connector, and run actions', async () => {
    const permission = await fixture<HTMLElement>(html`<lr-permission-grant request-id="permission"></lr-permission-grant>`);
    const connector = await fixture<HTMLElement>(html`<lr-connector-manager .connectors=${[
      { id: 'files', name: 'Files', kind: 'mcp', status: 'disconnected' },
    ]}></lr-connector-manager>`);
    const runs = await fixture<HTMLElement>(html`<lr-background-runs .runs=${[
      { id: 'build', label: 'Build', status: 'running' },
    ]}></lr-background-runs>`);

    await assertComposedButtonHoverAndPress(permission.shadowRoot!.querySelector<HTMLElement>('[part="decision"]')!);
    await assertComposedButtonHoverAndPress(connector.shadowRoot!.querySelector<HTMLElement>('[part="action"]')!);
    await assertHoverAndPress(runs.shadowRoot!.querySelector<HTMLButtonElement>('[part="open"]')!, '--_lr-background-runs-action-hover-bg', '--_lr-background-runs-action-active-bg');
  });

  it('renders hover and pressed states for resumable conversation actions', async () => {
    const part: MessagePart = {
      id: 'partial', type: 'text', text: 'Partial answer', state: 'interrupted',
      interruption: { resumable: true, reason: 'Connection interrupted' },
    };
    const message = await fixture<HTMLElement>(html`<lr-message-parts .parts=${[part]}></lr-message-parts>`);
    const stream = await fixture<HTMLElement>(html`<lr-stream-status connection-state="interrupted" resumable></lr-stream-status>`);

    await assertComposedButtonHoverAndPress(message.shadowRoot!.querySelector<HTMLElement>('[part~="resume"]')!);
    await assertComposedButtonHoverAndPress(stream.shadowRoot!.querySelector<HTMLElement>('[part="resume"]')!);
  });
});

it('gives a pressed shared action a system-colour state under forced colors', async () => {
  const root = await fixture<HTMLDivElement>(html`<div>
    <style>${agentActionButtonStyles.cssText}</style>
    <button data-agent-action="filter" aria-pressed="true" id="on">On</button>
    <button data-agent-action="filter" aria-pressed="false" id="off">Off</button>
  </div>`);
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const on = getComputedStyle(root.querySelector('#on')!);
    const off = getComputedStyle(root.querySelector('#off')!);
    // The media query can match before the styles follow it, and the fill eases into the system colour.
    await waitUntil(() => on.outlineStyle === 'solid', 'the pressed action takes a system outline');
    await waitUntil(() => on.backgroundColor !== off.backgroundColor, 'the pressed action takes a system fill');
  } finally {
    await setForcedColors('none');
  }
});

describe('agent actions with a compact font size', () => {
  const style = 'font-size: 20px; --lr-font-size-xs: 11px; --lr-transition-fast: 0s';
  const hostOf = (button: HTMLElement): HTMLElement => (button.getRootNode() as ShadowRoot).host as HTMLElement;
  const compactActions = async (): Promise<Map<string, HTMLButtonElement>> => {
    const artifact = await fixture<HTMLElement>(html`<lr-artifact-panel
      style=${style} copy-text="text" download-src="data:text/plain,a" active-version-id="v1"
      .versions=${[{ id: 'v1', label: 'v1' }, { id: 'v2', label: 'v2' }]}
    ></lr-artifact-panel>`);
    const browser = await fixture<HTMLElement>(html`<lr-browser-frame style=${style}></lr-browser-frame>`);
    const commit = await fixture<HTMLElement>(html`<lr-commit-card style=${style} hash="abc1234" message="Fix"></lr-commit-card>`);
    const tests = await fixture<HTMLElement>(html`<lr-test-results style=${style} .statusFilter=${['failed']} .suites=${[
      { id: 's', name: 'Suite', tests: [{ id: 't', name: 'Test', status: 'failed', message: 'boom' }] },
    ]}></lr-test-results>`);
    const actions = new Map<string, HTMLButtonElement>();
    for (const [owner, parts] of [
      [artifact, ['restore-button', 'copy-button', 'download-button']],
      [browser, ['take-over-button', 'stop-button']],
      [commit, ['copy-button']],
      [tests, ['filter-toggle', 'test-expand-toggle']],
    ] as const) {
      for (const part of parts) {
        const button = owner.shadowRoot!.querySelector<HTMLButtonElement>(`button[part="${part}"]`);
        expect(button !== null, `${owner.localName} renders ${part}`).to.equal(true);
        actions.set(`${owner.localName} ${part}`, button!);
      }
    }
    return actions;
  };

  it('renders each action at its own size rather than the inherited one', async () => {
    const actions = await compactActions();
    const sizes = [...actions].map(([name, button]) => `${name} ${getComputedStyle(button).fontSize}`);
    expect(sizes).to.deep.equal([...actions.keys()].map((name) => `${name} 11px`));
  });

  it('still lets hover, pressed and disabled states win', async () => {
    const actions = await compactActions();
    for (const button of actions.values()) {
      button.scrollIntoView({ block: 'center' });
      await assertHoverAndPress(button, '--lr-button-hover-bg', '--lr-button-active-bg');
    }
    const copy = actions.get('lr-artifact-panel copy-button')!;
    const panel = hostOf(copy) as HTMLElement & { disabled: boolean; updateComplete: Promise<unknown> };
    panel.disabled = true;
    await panel.updateComplete;
    expect(getComputedStyle(copy).cursor).to.equal('not-allowed');
    expect(Number(getComputedStyle(copy).opacity)).to.be.lessThan(1);
  });

  it('still paints a pressed filter with system colors under forced colors', async () => {
    const host = hostOf((await compactActions()).get('lr-test-results filter-toggle')!);
    const pressed = host.shadowRoot!.querySelector<HTMLButtonElement>('[part="filter-toggle"][aria-pressed="true"]')!;
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const highlight = resolvedInShadow(host, 'background-color: Highlight', 'background-color');
      await waitUntil(() => getComputedStyle(pressed).backgroundColor === highlight, 'the pressed filter takes Highlight');
    } finally {
      await setForcedColors('none');
    }
  });
});

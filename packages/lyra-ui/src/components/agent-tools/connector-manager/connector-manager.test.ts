import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-connector-manager.js';
import type { AgentConnector, LyraConnectorManager } from './connector-manager.class.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { sinkTexts } from '../../../../test/announcements.js';

function politeAnnouncements(): string[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"] > div`),
    (node) => node.textContent ?? '',
  );
}

function rowPart(el: LyraConnectorManager, id: string, part: string): HTMLElement | null {
  return el.shadowRoot!.querySelector<HTMLElement>(`[data-connector-id="${id}"] [part="${part}"]`);
}

const connectors: AgentConnector[] = [
  { id: 'files', name: 'Project files', description: 'Read selected project files.', kind: 'mcp', status: 'disconnected' },
  { id: 'calendar', name: 'Calendar', kind: 'connector', status: 'connected' },
  { id: 'broken', name: 'Issue tracker', kind: 'mcp', status: 'error', error: 'Authentication is required.' },
  { id: 'pending', name: 'Mail', kind: 'connector', status: 'connecting' },
];

describe('lr-connector-manager', () => {
  it('keeps a row with a foreign status or kind visible as a neutral unknown row with no action', async () => {
    const foreign = [
      { id: 'next', name: 'Next server', kind: 'mcp', status: 'reconnecting' },
      { id: 'odd', name: 'Odd kind', kind: 'plugin', status: 'connected' },
    ] as unknown as AgentConnector[];
    const el = await fixture<LyraConnectorManager>(html`<lr-connector-manager .connectors=${foreign}></lr-connector-manager>`);
    expect(el.shadowRoot!.querySelector('[part="empty"]') === null).to.equal(true);
    expect(rowPart(el, 'next', 'status')!.textContent).to.equal('Unknown');
    expect(rowPart(el, 'next', 'status')!.dataset['status']).to.equal('unknown');
    expect(rowPart(el, 'next', 'action') === null).to.equal(true);
    expect(rowPart(el, 'odd', 'kind') === null).to.equal(true);
    expect(rowPart(el, 'odd', 'name')!.textContent).to.equal('Odd kind');
    expect(rowPart(el, 'odd', 'action') !== null).to.equal(true);
  });

  it('keeps each action bound to its own connector when the host re-sorts rows', async () => {
    const el = await fixture<LyraConnectorManager>(html`<lr-connector-manager style="--lr-button-radius: 7px" .connectors=${connectors}></lr-connector-manager>`);
    const filesAction = rowPart(el, 'files', 'action')!;
    await (filesAction as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
    expect(getComputedStyle(filesAction.shadowRoot!.querySelector('[part~="base"]')!).borderTopLeftRadius).to.equal('7px');
    el.connectors = [connectors[1]!, connectors[0]!, connectors[2]!, connectors[3]!];
    await el.updateComplete;
    expect(filesAction.getAttribute('aria-label')).to.equal('Connect Project files');
    expect(rowPart(el, 'files', 'action') === filesAction).to.be.true;
  });

  it('keeps focus on the acted connector and announces its status until it settles', async () => {
    const el = await fixture<LyraConnectorManager>(html`<lr-connector-manager .connectors=${connectors}></lr-connector-manager>`);
    const connect = rowPart(el, 'files', 'action')!;
    await focusByKeyboard(connect);
    const before = politeAnnouncements().length;
    el.addEventListener('lr-connector-action', () => {
      void Promise.resolve().then(() => {
        el.connectors = el.connectors.map((item) => (item.id === 'files' ? { ...item, status: 'connecting' as const } : item));
      });
    }, { once: true });
    connect.click();
    await Promise.resolve();
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === rowPart(el, 'files', 'status')).to.be.true;
    expect(politeAnnouncements().slice(before)).to.deep.equal(['Connecting']);

    el.connectors = el.connectors.map((item) => (item.id === 'files' ? { ...item, status: 'connected' as const } : item));
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.activeElement === rowPart(el, 'files', 'action'), 'focus moves on to the returned action');
    expect(rowPart(el, 'files', 'action')?.textContent).to.contain('Disconnect');
    expect(politeAnnouncements().slice(before)).to.deep.equal(['Connecting', 'Connected']);

    // A settled connector's later host-driven reconnect stays silent; a dropped connection or a
    // failure is named, since nothing on screen tells the user which row changed.
    el.connectors = el.connectors.map((item) => (item.id === 'pending' ? { ...item, status: 'connected' as const } : item));
    await el.updateComplete;
    expect(politeAnnouncements().slice(before)).to.deep.equal(['Connecting', 'Connected']);
    el.connectors = el.connectors.map((item) => (item.id === 'files' ? { ...item, status: 'disconnected' as const } : item));
    await el.updateComplete;
    el.connectors = el.connectors.map((item) => (item.id === 'calendar' ? { ...item, status: 'error' as const, error: 'Session expired.' } : item));
    await el.updateComplete;
    expect(politeAnnouncements().slice(before)).to.deep.equal([
      'Connecting', 'Connected', 'Project files: Disconnected', 'Calendar: Session expired.',
    ]);
  });

  it('announces the host-localized error of a failed connection', async () => {
    const el = await fixture<LyraConnectorManager>(html`<lr-connector-manager .connectors=${connectors}></lr-connector-manager>`);
    const before = politeAnnouncements().length;
    rowPart(el, 'broken', 'action')!.click();
    el.connectors = el.connectors.map((item) => (item.id === 'broken' ? { ...item, status: 'error' as const, error: 'Token expired.' } : item));
    await el.updateComplete;
    expect(politeAnnouncements().slice(before)).to.deep.equal(['Token expired.']);
  });

  it('renders connector kind, status, caller-localized error, and status-appropriate actions', async () => {
    const el = await fixture<LyraConnectorManager>(html`<lr-connector-manager .connectors=${connectors}></lr-connector-manager>`);
    expect(el.shadowRoot!.querySelectorAll('[part="connector"]')).to.have.lengthOf(4);
    expect(el.shadowRoot!.textContent).to.contain('MCP server');
    expect(el.shadowRoot!.textContent).to.contain('Authentication is required.');
    expect(Boolean(el.shadowRoot!.querySelector('[data-connector-id="pending"] [part="action"]'))).to.be.false;
    expect(el.shadowRoot!.querySelector('[data-connector-id="broken"] [part="action"]')?.textContent).to.contain('Retry');
  });

  it('emits connect, disconnect, and retry requests with connector identity', async () => {
    const el = await fixture<LyraConnectorManager>(html`<lr-connector-manager .connectors=${connectors}></lr-connector-manager>`);
    const expected = [
      { id: 'files', action: 'connect' },
      { id: 'calendar', action: 'disconnect' },
      { id: 'broken', action: 'retry' },
    ];
    for (const item of expected) {
      const button = el.shadowRoot!.querySelector<HTMLButtonElement>(`[data-connector-id="${item.id}"] [part="action"]`)!;
      const emitted = oneEvent(el, 'lr-connector-action');
      button.click();
      expect((await emitted as CustomEvent).detail).to.deep.equal({ connectorId: item.id, action: item.action });
    }
  });

  it('normalizes identities first-wins and bounds rendered connector rows', async () => {
    const many: AgentConnector[] = Array.from({ length: 103 }, (_, index) => ({
      id: `connector-${index}`,
      name: `Connector ${index}`,
      kind: 'connector' as const,
      status: 'disconnected' as const,
    }));
    const input = [connectors[0]!, { ...connectors[0]!, name: 'duplicate should not render' }, { ...connectors[1]!, id: ' ' }, ...many];
    const el = await fixture<LyraConnectorManager>(html`<lr-connector-manager .connectors=${input}></lr-connector-manager>`);
    expect(el.shadowRoot!.querySelectorAll('[part="connector"]')).to.have.lengthOf(100);
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.contain('100');
    expect(el.shadowRoot!.textContent).not.to.contain('duplicate should not render');
  });

  it('keeps assigned collections detached and renders replaced or shrinking data', async () => {
    const source: AgentConnector[] = [{ ...connectors[0]! }];
    const el = await fixture<LyraConnectorManager>(html`<lr-connector-manager .connectors=${source}></lr-connector-manager>`);
    source[0]!.name = 'Outside mutation';
    await el.updateComplete;
    expect(el.shadowRoot!.textContent).to.contain('Project files');
    el.connectors = [{ id: 'new', name: 'New connector', kind: 'connector', status: 'connected' }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="connector"]')).to.have.lengthOf(1);
    expect(el.shadowRoot!.textContent).to.contain('New connector');
    expect(el.shadowRoot!.textContent).not.to.contain('Project files');
  });

  it('gates every action when disabled and names the semantic group from the host', async () => {
    const el = await fixture<LyraConnectorManager>(html`
      <lr-connector-manager disabled aria-label="Workspace integrations" .connectors=${connectors}></lr-connector-manager>
    `);
    expect(el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-label')).to.equal('Workspace integrations');
    expect([...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="action"]')].every((button) => button.disabled)).to.be.true;
  });

  it('ignores stale actions after a connector starts connecting and after the host disables the control', async () => {
    const el = await fixture<LyraConnectorManager>(html`<lr-connector-manager .connectors=${connectors}></lr-connector-manager>`);
    let requests = 0;
    el.addEventListener('lr-connector-action', () => requests++);
    const stale = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-connector-id="files"] [part="action"]')!;
    el.connectors = [{ ...connectors[0]!, status: 'connecting' }];
    await el.updateComplete;
    stale.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(requests).to.equal(0);
    const current = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-connector-id="files"] [part="action"]');
    expect(Boolean(current)).to.be.false;
    el.connectors = [{ ...connectors[0]! }];
    await el.updateComplete;
    const enabledBeforeDisable = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-connector-id="files"] [part="action"]')!;
    el.disabled = true;
    await el.updateComplete;
    enabledBeforeDisable.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(requests).to.equal(0);
  });

  it('blocks synchronous recursive action requests while allowing a later click', async () => {
    const el = await fixture<LyraConnectorManager>(html`<lr-connector-manager .connectors=${connectors}></lr-connector-manager>`);
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-connector-id="files"] [part="action"]')!;
    let requests = 0;
    el.addEventListener('lr-connector-action', () => {
      requests++;
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    button.click();
    expect(requests).to.equal(1);
    button.click();
    expect(requests).to.equal(2);
  });

  it('is accessible empty and populated at a narrow width with long content', async () => {
    const empty = await fixture<LyraConnectorManager>(html`<lr-connector-manager></lr-connector-manager>`);
    await expect(empty).to.be.accessible();
    const populated = await fixture<LyraConnectorManager>(html`
      <lr-connector-manager dir="rtl" style="inline-size: 320px" .connectors=${[
        { id: 'long', name: 'A connector name '.repeat(8), description: 'Long text '.repeat(15), kind: 'mcp' as const, status: 'error' as const, error: 'An unbroken diagnostic: '.concat('detail'.repeat(16)) },
      ]}></lr-connector-manager>
    `);
    await expect(populated).to.be.accessible();
    expect(getComputedStyle(populated.shadowRoot!.querySelector('[part="name"]')!).overflowWrap).to.equal('anywhere');
    const hostWidth = populated.getBoundingClientRect().width;
    const group = populated.shadowRoot!.querySelector('[part="base"]')!;
    expect(group.getBoundingClientRect().width).to.be.at.most(hostWidth);
    expect(group.scrollWidth).to.be.at.most(group.clientWidth);
    const hostRect = populated.getBoundingClientRect();
    const row = populated.shadowRoot!.querySelector('[part="connector"]')!.getBoundingClientRect();
    const copy = populated.shadowRoot!.querySelector('[part="connector-copy"]')!.getBoundingClientRect();
    const controls = populated.shadowRoot!.querySelector('[part="connector-controls"]')!.getBoundingClientRect();
    expect(populated.scrollWidth).to.be.at.most(populated.clientWidth);
    expect(row.left).to.be.at.least(hostRect.left - 1);
    expect(row.right).to.be.at.most(hostRect.right + 1);
    expect(copy.left).to.be.at.least(controls.right - 1);
    expect(copy.right).to.be.at.most(hostRect.right + 1);
    expect(getComputedStyle(populated.shadowRoot!.querySelector('[part="connector"]')!).direction).to.equal('rtl');
  });

  it('allows a strings override to reach the visible component label', async () => {
    const el = await fixture<LyraConnectorManager>(html`
      <lr-connector-manager .strings=${{ connectorManagerLabel: 'Available integrations' }}></lr-connector-manager>
    `);
    expect(el.shadowRoot!.querySelector('[part="legend"]')?.textContent).to.equal('Available integrations');
  });

  it('restores the localized visible label when the label attribute is removed', async () => {
    const el = await fixture<LyraConnectorManager>(html`<lr-connector-manager label="Custom integrations"></lr-connector-manager>`);
    el.removeAttribute('label');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="legend"]')?.textContent).to.equal('Connectors');
  });
});

it('drops a connector whose fields cannot be read and keeps its valid neighbors', async () => {
  const hostile = { id: 'hostile', kind: 'mcp', status: 'connected', get name(): string { throw new Error('revoked'); } };
  const el = await fixture<LyraConnectorManager>(html`<lr-connector-manager .connectors=${[hostile, connectors[1]!] as AgentConnector[]}></lr-connector-manager>`);
  expect([...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-connector-id]')].map((row) => row.dataset['connectorId'])).to.deep.equal(['calendar']);
});

it('leaves focus alone when the focused connector row is removed by the host', async () => {
  const el = await fixture<LyraConnectorManager>(html`<lr-connector-manager .connectors=${connectors}></lr-connector-manager>`);
  const connect = rowPart(el, 'files', 'action')!;
  await focusByKeyboard(connect);
  el.connectors = connectors.slice(1);
  await el.updateComplete;
  expect(rowPart(el, 'files', 'action') === null).to.equal(true);
  expect(el.shadowRoot!.activeElement === rowPart(el, 'calendar', 'action')).to.equal(false);
  expect(el.shadowRoot!.querySelectorAll('[data-connector-id]').length).to.equal(3);
});

it('reuses admitted connector rows until the assigned collection changes', async () => {
  const el = await fixture<LyraConnectorManager>(html`<lr-connector-manager .connectors=${connectors}></lr-connector-manager>`);
  const model = el as unknown as { readonly normalizedConnectors: AgentConnector[] };
  const initial = model.normalizedConnectors;
  el.label = 'Other connectors';
  await el.updateComplete;
  expect(model.normalizedConnectors === initial).to.equal(true);
  el.connectors = connectors.slice(1);
  await el.updateComplete;
  expect(model.normalizedConnectors === initial).to.equal(false);
  expect(model.normalizedConnectors.map(row => row.id)).to.deep.equal(connectors.slice(1).map(row => row.id));
});

it('does not steal external focus when a previously focused row regains an action, and announces limit and blank-error fallbacks', async () => {
  const outside = await fixture<HTMLButtonElement>(html`<button type="button">Outside</button>`);
  const el = await fixture<LyraConnectorManager>(html`<lr-connector-manager .connectors=${connectors}></lr-connector-manager>`);
  const connect = rowPart(el, 'files', 'action')!;
  await focusByKeyboard(connect);
  el.connectors = connectors.map((item) => (item.id === 'files' ? { ...item, status: 'connecting' as const } : item));
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === rowPart(el, 'files', 'status')).to.equal(true);

  outside.focus();
  el.connectors = connectors.map((item) => (item.id === 'files' ? { ...item, status: 'connected' as const } : item));
  await el.updateComplete;
  expect(document.activeElement === outside).to.equal(true);

  const before = politeAnnouncements().length;
  el.connectors = el.connectors.map((item) => (item.id === 'calendar' ? { ...item, status: 'error' as const, error: '   ' } : item));
  await el.updateComplete;
  expect(politeAnnouncements().slice(before)).to.deep.equal(['Calendar: Error']);

  const beforeLimit = politeAnnouncements().length;
  el.connectors = Array.from({ length: 101 }, (_, index) => ({
    id: `c-${index}`, name: `Connector ${index}`, kind: 'connector' as const, status: 'disconnected' as const,
  }));
  await el.updateComplete;
  const note = el.shadowRoot!.querySelector('[part="limit"]');
  expect(note?.getAttribute('role')).to.equal('note');
  expect(politeAnnouncements().slice(beforeLimit)).to.deep.equal([note!.textContent!]);
});

it('tabs through the actionable rows in order and requests the focused action with Enter and Space', async () => {
  const el = await fixture<LyraConnectorManager>(html`<lr-connector-manager .connectors=${connectors}></lr-connector-manager>`);
  await Promise.all([...el.shadowRoot!.querySelectorAll<HTMLElement & { updateComplete: Promise<unknown> }>('lr-button')]
    .map((button) => button.updateComplete));
  const before = document.createElement('button');
  before.textContent = 'Before';
  el.before(before);
  const requests: string[] = [];
  el.addEventListener('lr-connector-action', (event) => {
    const { connectorId, action } = (event as CustomEvent<{ connectorId: string; action: string }>).detail;
    requests.push(`${connectorId}:${action}`);
  });
  const focusedRow = (): string | undefined =>
    el.shadowRoot!.activeElement?.closest<HTMLElement>('[part~="connector"]')?.dataset['connectorId'];
  try {
    await focusByKeyboard(before);
    const visited: (string | undefined)[] = [];
    for (let step = 0; step < 3; step += 1) {
      await sendKeys({ press: 'Tab' });
      visited.push(focusedRow());
    }
    // The connecting row offers no action, and the status text is not a Tab stop.
    expect(visited).to.deep.equal(['files', 'calendar', 'broken']);
    await sendKeys({ press: 'Enter' });
    await sendKeys({ press: 'Shift+Tab' });
    expect(focusedRow()).to.equal('calendar');
    await sendKeys({ press: 'Space' });
    expect(requests).to.deep.equal(['broken:retry', 'calendar:disconnect']);

    el.disabled = true;
    await el.updateComplete;
    await focusByKeyboard(before);
    await sendKeys({ press: 'Tab' });
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
    expect(requests.length).to.equal(2);
  } finally {
    before.remove();
  }
});

it('names the actions and status announcements of blank-named connectors from their ids', async () => {
  const blank: AgentConnector[] = [
    { id: 'alpha', name: ' ', kind: 'mcp', status: 'disconnected' },
    { id: 'beta', name: '', kind: 'mcp', status: 'connected' },
  ];
  const el = await fixture<LyraConnectorManager>(html`<lr-connector-manager .connectors=${blank}></lr-connector-manager>`);
  expect([rowPart(el, 'alpha', 'action')?.getAttribute('aria-label'), rowPart(el, 'beta', 'action')?.getAttribute('aria-label')])
    .to.deep.equal(['Connect alpha', 'Disconnect beta']);
  el.connectors = [blank[0]!, { ...blank[1]!, status: 'disconnected' }];
  await el.updateComplete;
  await waitUntil(() => politeAnnouncements().some((text) => text.includes('beta')), 'the host-driven loss names the connector id');
});

it('renders the id, isolated left-to-right, as the visible name of a blank-named connector', async () => {
  const el = await fixture<LyraConnectorManager>(html`<lr-connector-manager dir="rtl" .connectors=${[
    { id: 'alpha-1', name: ' ', kind: 'mcp', status: 'disconnected' },
    { id: 'named', name: 'Files', kind: 'mcp', status: 'disconnected' },
  ] as AgentConnector[]}></lr-connector-manager>`);
  const isolate = rowPart(el, 'alpha-1', 'name')!.querySelector('bdi');
  expect(isolate?.getAttribute('dir')).to.equal('ltr');
  expect(isolate?.textContent).to.equal('alpha-1');
  expect(rowPart(el, 'named', 'name')!.textContent).to.equal('Files');
});

it('announces the render cap once and not again when only its localized text changes', async () => {
  const many = (count: number): AgentConnector[] => Array.from({ length: count }, (_, index) => ({
    id: `c-${index}`, name: `Connector ${index}`, kind: 'mcp', status: 'connecting',
  }));
  const el = await fixture<LyraConnectorManager>(html`<lr-connector-manager .connectors=${many(3)}></lr-connector-manager>`);
  el.connectors = many(101);
  await el.updateComplete;
  expect(sinkTexts().filter((text) => text.includes('100'))).to.have.lengthOf(1);
  el.strings = { connectorManagerLimit: 'Only {count} connectors are listed.' };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal('Only 100 connectors are listed.');
  expect(sinkTexts().filter((text) => text.includes('100'))).to.have.lengthOf(1);
});

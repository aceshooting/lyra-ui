import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-command-palette.js';
import '../../lr-dialog.js';
import type { LyraCommandPalette } from '../../lr-command-palette.js';

expectLocaleFallback('tr', ['clear', 'commandPaletteLabel', 'commandPalettePlaceholder', 'commandPaletteResults', 'commandPaletteResultCount']);

it('rejects accessor-backed commands without invoking them while retaining source identity for selection', async () => {
  let labelReads = 0;
  const accessorBacked: Record<string, unknown> = {
    commandId: 'accessor-backed',
    onSelect: () => undefined,
  };
  Object.defineProperty(accessorBacked, 'label', {
    enumerable: true,
    get(): never {
      labelReads += 1;
      throw new Error('do not invoke command accessors');
    },
  });
  const command = { commandId: 'safe', label: 'Safe command', onSelect: () => undefined };
  const el = (await fixture(html`<lr-command-palette></lr-command-palette>`)) as LyraCommandPalette;
  el.commands = [
    accessorBacked as unknown as import('../../lr-command-palette.js').LyraCommand,
    command,
  ];
  el.openPalette();
  await el.updateComplete;

  expect(labelReads).to.equal(0);
  const selected = oneEvent(el, 'lr-select');
  (el.shadowRoot!.querySelector('[part="command"]') as HTMLButtonElement).click();
  expect((await selected as CustomEvent).detail.command).to.equal(command);
});

it("preserves the active command by commandId across replacement/reorder and repairs it after removal", async () => {
  const alpha = { commandId: "a", label: "Alpha" };
  const bravo = { commandId: "b", label: "Bravo" };
  const charlie = { commandId: "c", label: "Charlie" };
  const el = (await fixture(
    html`<lr-command-palette
      .commands=${[alpha, bravo, charlie]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector("input")!;
  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="command"][data-active="true"]')!
      .textContent
  ).to.contain("Bravo");

  el.commands = [
    { commandId: "c", label: "Charlie replacement" },
    { commandId: "a", label: "Alpha replacement" },
    { commandId: "b", label: "Bravo replacement" },
  ];
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="command"][data-active="true"]')!
      .textContent
  ).to.contain("Bravo");
  expect((el.shadowRoot!.getElementById(input.getAttribute("aria-activedescendant")!)) != null, "the reconciled active descendant remains rendered").to.equal(true);

  el.commands = [charlie, alpha];
  await el.updateComplete;
  expect((el.shadowRoot!.getElementById(input.getAttribute("aria-activedescendant")!)) != null).to.equal(true);
});

it("requires unique nonempty commandId values and deterministically keeps the first command", async () => {
  const el = (await fixture(
    html`<lr-command-palette
      .commands=${[
        { commandId: "", label: "Empty" },
        { commandId: "same", label: "First" },
        { commandId: "same", label: "Duplicate" },
        { commandId: "other", label: "Other" },
      ]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;

  el.openPalette();
  await el.updateComplete;
  const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part=command]')];
  expect(rows.map((row) => row.textContent?.trim())).to.deep.equal(["First", "Other"]);

  const selected = oneEvent(el, "lr-select");
  rows[0]!.click();
  expect((await selected).detail.command.commandId).to.equal("same");
});

it('drops commands with empty or whitespace-only labels while retaining an accessible valid row', async () => {
  const el = (await fixture(html`
    <lr-command-palette
      .commands=${[
        { commandId: 'empty', label: '' },
        { commandId: 'blank', label: '   ' },
        { commandId: 'valid', label: 'Valid command' },
      ]}
    ></lr-command-palette>
  `)) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;

  const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="command"]')];
  expect(rows.length).to.equal(1);
  expect(rows[0]!.textContent?.trim()).to.equal('Valid command');
  await expect(el).to.be.accessible();
});

it('omits a command whose identity accessor throws while retaining valid neighbors', async () => {
  const hostile = { label: 'Hostile' } as { label: string; commandId: string };
  Object.defineProperty(hostile, 'commandId', {
    enumerable: true,
    get: () => {
      throw new Error('hostile command identity');
    },
  });
  const el = (await fixture(
    html`<lr-command-palette></lr-command-palette>`
  )) as LyraCommandPalette;

  el.commands = [
    { commandId: 'before', label: 'Before' },
    hostile,
    { commandId: 'after', label: 'After' },
  ];
  el.openPalette();
  await el.updateComplete;

  const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="command"]')];
  expect(rows.map((row) => row.textContent?.trim())).to.deep.equal(['Before', 'After']);
});

it('ignores malformed keyword collections without dropping valid commands or search', async () => {
  const el = (await fixture(
    html`<lr-command-palette></lr-command-palette>`
  )) as LyraCommandPalette;
  el.commands = [
    { commandId: 'number', label: 'Numeric keywords', keywords: 42 },
    { commandId: 'object', label: 'Object keywords', keywords: {} },
    { commandId: 'valid', label: 'Valid keywords', keywords: ['find-me'] },
  ] as unknown as typeof el.commands;

  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
  input.value = 'find-me';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;

  const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="command"]')];
  expect(rows.map((row) => row.textContent?.trim())).to.deep.equal(['Valid keywords']);
});

it('matches commands regardless of accents and Unicode normalization form', async () => {
  const el = (await fixture(
    html`<lr-command-palette></lr-command-palette>`
  )) as LyraCommandPalette;
  el.commands = [
    { commandId: 'cafe', label: 'Caf\u00e9 menu' },
    { commandId: 'uber', label: 'Plain', keywords: ['\u00dcber'] },
    { commandId: 'nfd', label: 'Re\u0301sume\u0301 export' },
    { commandId: 'other', label: 'Other' },
  ];
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector('input') as HTMLInputElement;
  const search = async (query: string) => {
    input.value = query;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    return [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="command"]')]
      .map((row) => row.getAttribute('data-command-id') ?? row.textContent?.trim());
  };
  expect((await search('cafe')).length, 'cafe').to.equal(1);
  expect((await search('uber')).length, 'uber').to.equal(1);
  expect((await search('r\u00e9sum\u00e9')).length, 'NFC query against NFD label').to.equal(1);
  expect((await search('CAF\u00c9')).length, 'accented upper-case query').to.equal(1);
});

it("case-folds command search with the effective locale", async () => {
  const el = (await fixture(
    html`<lr-command-palette
      lang="tr"
      .commands=${[
        { commandId: "istanbul", label: "İstanbul" },
        { commandId: "izmir", label: "İzmir" },
      ]}
    ></lr-command-palette>`
  )) as LyraCommandPalette;
  el.openPalette();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector("input") as HTMLInputElement;
  input.value = "istanbul";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await el.updateComplete;
  const rows = el.shadowRoot!.querySelectorAll('[part="command"]');
  expect(rows).to.have.length(1);
  expect(rows[0]!.textContent).to.contain("İstanbul");
});

function revokedProxy<T extends object>(target: T): T {
  const { proxy, revoke } = Proxy.revocable(target, {});
  revoke();
  return proxy;
}

it('degrades hostile or revoked proxies in the command list, a command, or its keywords without throwing', async () => {
  const el = (await fixture(html`<lr-command-palette></lr-command-palette>`)) as LyraCommandPalette;
  const rows = () => el.shadowRoot!.querySelectorAll('[part="command"]');
  el.commands = new Proxy([], {
    getOwnPropertyDescriptor(): never {
      throw new Error('hostile descriptor');
    },
  }) as unknown as LyraCommandPalette['commands'];
  el.show();
  await el.updateComplete;
  expect(el.open).to.be.true;
  expect(rows().length, 'an array whose descriptor lookup throws is an empty list').to.equal(0);
  el.commands = revokedProxy<unknown[]>([]) as LyraCommandPalette['commands'];
  await el.updateComplete;
  expect(rows().length).to.equal(0);

  el.commands = [
    revokedProxy({ commandId: 'dead', label: 'Dead' }) as unknown as LyraCommandPalette['commands'][number],
    { commandId: 'live', label: 'Live', keywords: revokedProxy<string[]>([]) },
  ];
  await el.updateComplete;
  const labels = [...el.shadowRoot!.querySelectorAll('[part="command"]')].map((row) => row.textContent!.trim());
  expect(labels.length).to.equal(1);
  expect(labels[0]).to.include('Live');
  el.hide();
  await el.updateComplete;
  expect(el.open).to.be.false;
});

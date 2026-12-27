import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import '../lr-agent-workspace.js';
import '../lr-chat-composer.js';
import '../lr-chat-message.js';
import '../lr-code-block.js';
import '../lr-code-block-core.js';
import '../lr-comment-thread.js';
import '../lr-commit-card.js';
import '../lr-artifact-panel.js';
import '../lr-prompt-input.js';
import '../lr-stack-trace.js';
import '../lr-terminal.js';
import '../lr-thread-list.js';
import type { LyraElement } from '../../internal/lyra-element.js';
import { captureDeprecationWarnings } from '../../../test/expected-deprecations.js';

type Host = LyraElement & Record<string, unknown>;
/** Mounts authored markup, so the attribute path runs as it does in a page. */
async function mount(markup: string): Promise<Host> {
  const parent = await fixture<HTMLElement>(html`<div></div>`);
  parent.innerHTML = markup;
  const el = parent.firstElementChild as Host;
  await el.updateComplete;
  return el;
}

// Boolean members whose old attribute and property still work: `inverted` ones have the opposite meaning.
const BOOLEANS = [
  { tag: 'lr-comment-thread', alias: 'allowReply', from: 'allow-reply', name: 'withoutReply', to: 'without-reply', inverted: true },
  { tag: 'lr-chat-message', alias: 'announceStatus', from: 'announce-status', name: 'withoutAnnouncements', to: 'without-announcements', inverted: true },
  ...['lr-code-block', 'lr-code-block-core', 'lr-commit-card', 'lr-stack-trace', 'lr-terminal'].map((tag) =>
    ({ tag, alias: 'withoutCopyButton', from: 'without-copy-button', name: 'withoutCopy', to: 'without-copy', inverted: false })),
  { tag: 'lr-artifact-panel', alias: 'hideRestore', from: 'hide-restore', name: 'withoutRestore', to: 'without-restore', inverted: false },
] as const;

for (const { tag, alias, from, name, to, inverted } of BOOLEANS) {
  const usage = [{ tag, kind: 'property', name: alias }] as const;
  /** The alias value that means the same as `on` for the current name. */
  const old = (on: boolean): boolean => on !== inverted;

  it(`${tag} keeps its default and does not warn for ${to}`, async () => {
    const warnings = await captureDeprecationWarnings(usage, async () => {
      const el = await mount(`<${tag}></${tag}>`);
      expect([el[name], el[alias]]).to.deep.equal([false, old(false)]);
      expect([el.hasAttribute(to), el.hasAttribute(from)]).to.deep.equal([false, false]);
      el.setAttribute(to, '');
      await el.updateComplete;
      expect([el[name], el[alias]]).to.deep.equal([true, old(true)]);
      expect(el.hasAttribute(from), `canonical ${to} never stamps deprecated ${from}`).to.equal(false);
      el[name] = false;
      await el.updateComplete;
      expect([el[alias], el.hasAttribute(to), el.hasAttribute(from)]).to.deep.equal([old(false), false, false]);
      el[name] = true;
      await el.updateComplete;
      expect([el.hasAttribute(to), el.hasAttribute(from)]).to.deep.equal([true, false]);
    });
    expect(warnings.length).to.equal(0);
  });

  it(`${tag} still accepts ${from} and ${alias}, with one warning`, async () => {
    const warnings = await captureDeprecationWarnings(usage, async () => {
      const el = await mount(`<${tag} ${from}="${inverted ? 'false' : ''}"></${tag}>`);
      expect([el[name], el.hasAttribute(to)]).to.deep.equal([true, true]);
      el[alias] = old(false);
      await el.updateComplete;
      expect([el[name], el.hasAttribute(to)]).to.deep.equal([false, false]);
      // Both spellings at once: the last write wins.
      el[alias] = old(true);
      el[name] = false;
      await el.updateComplete;
      expect([el[name], el[alias]]).to.deep.equal([false, old(false)]);
      el[name] = false;
      el[alias] = old(true);
      await el.updateComplete;
      expect([el[name], el[alias]]).to.deep.equal([true, old(true)]);
    });
    expect(warnings.length).to.equal(1);
    expect(warnings[0]!.message).to.contain(to);
  });
}

for (const { tag, alias, from, name, to } of BOOLEANS.filter(({ inverted }) => !inverted)) {
  it(`${tag} keeps ${from} in step once ${alias} or ${from} is used`, async () => {
    const attributes = async (el: Host) => { await el.updateComplete; return [el.hasAttribute(to), el.hasAttribute(from)]; };
    await captureDeprecationWarnings([{ tag, kind: 'property', name: alias }], async () => {
      const assigned = await mount(`<${tag}></${tag}>`);
      assigned[alias] = true;
      expect(await attributes(assigned)).to.deep.equal([true, true]);
      assigned[alias] = false;
      expect(await attributes(assigned)).to.deep.equal([false, false]);
      assigned[name] = true;
      expect(await attributes(assigned)).to.deep.equal([true, true]);
      const authored = await mount(`<${tag} ${from}></${tag}>`);
      expect(await attributes(authored)).to.deep.equal([true, true]);
      authored[name] = false;
      expect(await attributes(authored)).to.deep.equal([false, false]);
      authored.setAttribute(from, '');
      expect(await attributes(authored)).to.deep.equal([true, true]);
      authored.removeAttribute(from);
      expect(await attributes(authored)).to.deep.equal([false, false]);
      const early = document.createElement(tag) as Host;
      early[alias] = true;
      document.body.append(early);
      expect(await attributes(early)).to.deep.equal([true, true]);
      early.remove();
    });
  });
}

// Properties whose attribute was always lowercase: only the camel-case property spelling is deprecated.
const PROPERTIES = [
  ...['lr-chat-composer', 'lr-prompt-input'].flatMap((tag) => [
    { tag, alias: 'readOnly', name: 'readonly', attribute: 'readonly', unset: false, set: true, text: '' },
    { tag, alias: 'minLength', name: 'minlength', attribute: 'minlength', unset: undefined, set: 3, text: '3' },
    { tag, alias: 'maxLength', name: 'maxlength', attribute: 'maxlength', unset: undefined, set: 9, text: '9' },
  ]),
  { tag: 'lr-agent-workspace', alias: 'composerReadOnly', name: 'composerReadonly', attribute: 'composer-readonly', unset: false, set: true, text: '' },
  { tag: 'lr-agent-workspace', alias: 'composerMinLength', name: 'composerMinlength', attribute: 'composer-minlength', unset: undefined, set: 3, text: '3' },
  { tag: 'lr-agent-workspace', alias: 'composerMaxLength', name: 'composerMaxlength', attribute: 'composer-maxlength', unset: undefined, set: 9, text: '9' },
];

for (const { tag, alias, name, attribute, unset, set, text } of PROPERTIES) {
  it(`${tag} reads and writes ${name}; ${alias} is the same state and warns once`, async () => {
    const usage = [{ tag, kind: 'property', name: alias }] as const;
    const el = await mount(`<${tag}></${tag}>`);
    const quiet = await captureDeprecationWarnings(usage, async () => {
      expect([el[name], el[alias]]).to.deep.equal([unset, unset]);
      el.setAttribute(attribute, text);
      expect([el[name], el[alias]]).to.deep.equal([set, set]);
      el[name] = unset;
      expect(el[alias]).to.equal(unset);
      await el.updateComplete;
    });
    expect(quiet.length).to.equal(0);
    const warnings = await captureDeprecationWarnings(usage, async () => {
      el[alias] = set;
      expect(el[name]).to.equal(set);
      el[name] = unset;
      el[alias] = set;
      el[name] = unset;
      expect(el[alias]).to.equal(unset);
      await el.updateComplete;
    });
    expect(warnings.length).to.equal(1);
    expect(warnings[0]!.message).to.contain(name);
  });
}

it('forwards a readOnly write on lr-prompt-input to the native field without a second warning', async () => {
  const warnings = await captureDeprecationWarnings([
    { tag: 'lr-prompt-input', kind: 'property', name: 'readOnly' },
    { tag: 'lr-chat-composer', kind: 'property', name: 'readOnly' },
  ], async () => {
    const el = await mount('<lr-prompt-input></lr-prompt-input>');
    el['readOnly'] = true;
    await el.updateComplete;
    const composer = el.shadowRoot!.querySelector<LyraElement>('lr-chat-composer')!;
    await composer.updateComplete;
    expect(composer.shadowRoot!.querySelector('textarea')!.readOnly).to.equal(true);
    expect(el.hasAttribute('readonly')).to.equal(true);
  });
  expect(warnings.length).to.equal(1);
});

it('repeats query as the deprecated text in both lr-thread-list search events', async () => {
  // Slotted rows, not merely an absent `threads`, put the list in the mode that asks the host to search.
  for (const [content, event] of [
    [html`<lr-thread-list searchable .threads=${[{ id: 'a', title: 'Notes' }]}></lr-thread-list>`, 'lr-filter-change'],
    [html`<lr-thread-list searchable><div>Notes</div></lr-thread-list>`, 'lr-query-change'],
  ] as const) {
    const el = await fixture<Host>(content);
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
    const change = oneEvent(el, event);
    input.value = 'notes';
    input.dispatchEvent(new Event('input'));
    const { detail } = await change as CustomEvent<{ query: string; text: string }>;
    expect([detail.query, detail.text]).to.deep.equal(['notes', 'notes']);
  }
});

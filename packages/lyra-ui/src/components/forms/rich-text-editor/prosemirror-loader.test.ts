import { expect } from '@open-wc/testing';
import * as commands from 'prosemirror-commands';
import * as history from 'prosemirror-history';
import * as inputrules from 'prosemirror-inputrules';
import * as keymap from 'prosemirror-keymap';
import * as model from 'prosemirror-model';
import * as schemaList from 'prosemirror-schema-list';
import * as state from 'prosemirror-state';
import * as view from 'prosemirror-view';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { clearProseMirrorCache, isProseMirrorKit, loadProseMirror, normalizeProseMirrorModules } from './prosemirror-loader.js';

const modules = { model, state, view, commands, history, keymap, inputrules, schemaList };

describe('loadProseMirror', () => {
  afterEach(() => clearProseMirrorCache());

  it('loads the real peers once and shares the kit', async () => {
    const first = await loadProseMirror();
    expect(first !== null).to.equal(true);
    expect(first!.view.EditorView === view.EditorView).to.equal(true);
    expect((await loadProseMirror()) === first).to.equal(true);
  });

  it('normalizes default-export shapes and validates every package', () => {
    const wrapped = Object.fromEntries(Object.entries(modules).map(([key, value]) => [key, { default: { ...value } }]));
    const kit = normalizeProseMirrorModules(wrapped as never);
    expect(kit !== null && isProseMirrorKit(kit)).to.equal(true);
    expect(kit!.model.Schema === model.Schema).to.equal(true);
    expect(normalizeProseMirrorModules({ ...modules, history: { history: () => null } })).to.equal(null);
    expect(normalizeProseMirrorModules({ ...modules, view: {} })).to.equal(null);
  });

  it('resolves null for a missing or incomplete peer set, so callers fail closed', async () => {
    expectDevWarning('lyra-prosemirror-unavailable');
    expect(await loadProseMirror(() => Promise.reject(new Error('missing')))).to.equal(null);
    expect(await loadProseMirror(() => Promise.resolve({ ...modules, keymap: {} }))).to.equal(null);
  });
});

it('accepts only a complete kit', () => {
  for (const value of [null, undefined, 'kit', {}, { model: null }]) expect(isProseMirrorKit(value)).to.equal(false);
});
